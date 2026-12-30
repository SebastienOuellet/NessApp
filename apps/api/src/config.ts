import { DevIdentity, FirebaseIdentity } from './auth/identity.ts';
import { StripeGateway } from './billing/gateway.ts';
import { DEV_ENCRYPTION_KEY, FieldCipher } from './crypto/field-cipher.ts';
import { ConsoleMailer, RedirectMailer, SmtpMailer, type Mailer } from './mail/mailer.ts';

/**
 * Configuration lue de l'environnement (dotenvx). En développement, tout ce qui manque a un remplaçant local ; en
 * production, l'API refuse de démarrer.
 */
export function readConfig(source: NodeJS.ProcessEnv = process.env) {
  const env = (name: string) => {
    const value = source[name]?.trim() ?? '';
    if (value.startsWith('encrypted:')) throw new Error(`${name} est encore chiffré : clé dotenvx absente (voir docs/secrets.md)`);
    return value;
  };
  const production = env('NODE_ENV') === 'production';
  const required = (name: string) => {
    const value = env(name);
    if (!value && production) throw new Error(`${name} manquant`);
    return value;
  };

  const serviceAccount = required('FIREBASE_SERVICE_ACCOUNT');
  const encryptionKey = required('DATA_ENCRYPTION_KEY') || DEV_ENCRYPTION_KEY;
  if (production && encryptionKey === DEV_ENCRYPTION_KEY) throw new Error('DATA_ENCRYPTION_KEY : clé de développement interdite en production');

  return {
    production,
    port: Number(env('PORT') || 3400),
    databaseUrl: required('DATABASE_URL'),
    databaseCaCert: env('DATABASE_CA_CERT'),
    pgliteDir: env('PGLITE_DIR') || '.pglite/local',
    appUrl: (required('APP_URL') || 'http://localhost:4400').replace(/\/$/, ''),
    superAdminEmails: env('SUPER_ADMIN_EMAILS')
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean),
    identity: serviceAccount ? new FirebaseIdentity(serviceAccount) : new DevIdentity(),
    cipher: new FieldCipher(encryptionKey),
    mailer: readMailer(production, required),
    billing: readBilling(production, env),
  };
}

/** Facultatif, même en production : sans Stripe, aucun abonnement n'est exigé. */
function readBilling(production: boolean, env: (name: string) => string) {
  const key = env('STRIPE_SECRET_KEY');
  if (!key) return null;
  if (!production && !/^(sk|rk)_test_/.test(key)) throw new Error('STRIPE_SECRET_KEY : clé de test obligatoire hors production, aucune vraie carte ne doit être débitée');
  const webhookSecret = env('STRIPE_WEBHOOK_SECRET');
  if (!webhookSecret) throw new Error('STRIPE_WEBHOOK_SECRET obligatoire avec STRIPE_SECRET_KEY');
  return new StripeGateway(key, webhookSecret);
}

function readMailer(production: boolean, required: (name: string) => string): Mailer {
  const host = required('SMTP_HOST');
  if (!host) return new ConsoleMailer();
  const smtp = new SmtpMailer({
    host,
    port: Number(required('SMTP_PORT') || 2525),
    user: required('SMTP_USER'),
    password: required('SMTP_PASSWORD'),
    from: required('MAIL_FROM'),
  });
  if (production) return smtp;
  const redirectTo = required('MAIL_REDIRECT_TO');
  if (!redirectTo) throw new Error('MAIL_REDIRECT_TO obligatoire avec SMTP_HOST hors production : aucun vrai client ne doit recevoir un essai');
  return new RedirectMailer(smtp, redirectTo);
}
