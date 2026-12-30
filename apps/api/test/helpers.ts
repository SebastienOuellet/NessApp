import supertest from 'supertest';
import { createApp } from '../src/app.ts';
import type { BillingGateway } from '../src/billing/gateway.ts';
import type { IdentityProvider } from '../src/auth/identity.ts';
import { DEV_ENCRYPTION_KEY, FieldCipher } from '../src/crypto/field-cipher.ts';
import { connectPglite } from '../src/db/client.ts';
import { seedDev } from '../src/db/seed.ts';
import type { Email } from '../src/mail/mailer.ts';

export const ADMIN = 'admin@nessapp.test';
export const JULIE = 'julie@lilas.test';
export const EMMA = 'emma@lilas.test';
export const MARC = 'marc@erable.test';

/** « ok:<courriel> » = courriel vérifié ; « non-verifie:<courriel> » = compte dont le courriel n'est pas prouvé. */
const fakeIdentity: IdentityProvider = {
  async verify(token) {
    const [kind, email = ''] = token.split(':');
    if (kind !== 'ok' && kind !== 'non-verifie') throw new Error('jeton invalide');
    return { email, emailVerified: kind === 'ok' };
  },
  async ensureAccount() {},
};

/** API complète sur une base en mémoire, avec les deux centres fictifs. */
export async function setup(billing: BillingGateway | null = null) {
  const db = await connectPglite();
  const cipher = new FieldCipher(DEV_ENCRYPTION_KEY);
  await seedDev(db, cipher);
  const sent: Email[] = [];
  const { app, outbox, appointmentForms, reminders } = createApp({
    db,
    cipher,
    identity: fakeIdentity,
    mailer: { send: async (email) => void sent.push(email) },
    appUrl: 'https://app.nessapp.test',
    billing,
    superAdminEmails: ['Fondateur@nessapp.test'],
  });
  const http = supertest(app);
  const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, email: string, body?: object, impersonation?: string) => {
    const req = http[method](`/api${path}`).set('Authorization', `Bearer ok:${email}`);
    if (impersonation) void req.set('X-Impersonation', impersonation);
    return body ? req.send(body) : req;
  };
  const clientsOf = async (email: string): Promise<{ id: string; firstName: string }[]> => (await call('get', '/clients', email)).body.clients;
  const userId = async (centerEmail: string, email: string): Promise<string> =>
    (await call('get', '/equipe', centerEmail)).body.find((u: { email: string }) => u.email === email).id;
  return { db, cipher, http, call, sent, outbox, appointmentForms, reminders, clientsOf, userId };
}
