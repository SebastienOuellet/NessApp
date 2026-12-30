import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

/** Identité prouvée par un jeton. */
export interface Identity {
  readonly email: string;
  /** Exigé : sinon n'importe qui créerait un compte Firebase au courriel d'un employé invité. */
  readonly emailVerified: boolean;
}

/** Qui est-ce ? (Firebase). Ce que la personne peut faire est décidé par l'API, jamais par le fournisseur. */
export interface IdentityProvider {
  /** Lève une erreur si le jeton est invalide, expiré ou révoqué. */
  verify(token: string): Promise<Identity>;
  /** Crée le compte, sans mot de passe, s'il n'existe pas : la personne choisit le sien par « mot de passe oublié ». */
  ensureAccount(email: string): Promise<void>;
}

export class FirebaseIdentity implements IdentityProvider {
  private readonly auth: Auth;

  /** `serviceAccount` : JSON du compte de service, en base64 (PowerShell enlève les guillemets d'un JSON brut). */
  constructor(serviceAccount: string) {
    this.auth = getAuth(initializeApp({ credential: cert(parseServiceAccount(serviceAccount)) }));
  }

  async verify(token: string): Promise<Identity> {
    const decoded = await this.auth.verifyIdToken(token, true);
    return { email: decoded.email ?? '', emailVerified: decoded.email_verified === true };
  }

  async ensureAccount(email: string): Promise<void> {
    try {
      await this.auth.createUser({ email });
    } catch (e) {
      if ((e as { code?: string }).code !== 'auth/email-already-exists') throw e;
    }
  }
}

function parseServiceAccount(value: string) {
  try {
    const json = JSON.parse(value.startsWith('{') ? value : Buffer.from(value, 'base64').toString('utf8')) as Record<string, string>;
    const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = json;
    if (projectId && clientEmail && privateKey) return { projectId, clientEmail, privateKey };
  } catch {
    // Même message que « incomplet » : ne JAMAIS reprendre la valeur, elle contient la clé privée.
  }
  throw new Error('FIREBASE_SERVICE_ACCOUNT illisible ou incomplet (JSON en base64 attendu, voir docs/secrets.md)');
}

/**
 * Développement sans Firebase : le jeton est `dev:<courriel>`. Permet d'essayer chaque rôle avec les comptes fictifs.
 * `readConfig` l'interdit en production.
 */
export class DevIdentity implements IdentityProvider {
  async verify(token: string): Promise<Identity> {
    if (!token.startsWith('dev:')) throw new Error('jeton invalide');
    return { email: token.slice(4), emailVerified: true };
  }

  async ensureAccount(): Promise<void> {}
}
