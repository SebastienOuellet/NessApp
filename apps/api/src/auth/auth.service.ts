import { and, eq, gt, isNull } from 'drizzle-orm';
import type { RequestHandler } from 'express';
import type { Db } from '../db/client.ts';
import { centers, impersonations, users } from '../db/schema.ts';
import type { Actor } from './actor.ts';
import type { Identity, IdentityProvider } from './identity.ts';

/** En-tête d'une session « en tant que » : son identifiant ne sert à rien sans le jeton du super admin qui l'a ouverte. */
export const IMPERSONATION_HEADER = 'x-impersonation';

type Refusal = 'unknown-user' | 'unverified-email' | 'center-suspended' | 'impersonation-ended';
const REFUSALS: Record<Refusal, string> = {
  'unknown-user': 'Ce courriel n’a pas accès à NessApp.',
  'unverified-email': 'Confirmez votre courriel avant de vous connecter.',
  'center-suspended': 'L’accès de votre centre est suspendu.',
  'impersonation-ended': 'La session « en tant que » est terminée.',
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export class AuthService {
  private readonly db: Db;
  private readonly identity: IdentityProvider;
  private readonly superAdminEmails: readonly string[];

  constructor(db: Db, identity: IdentityProvider, superAdminEmails: readonly string[]) {
    this.db = db;
    this.identity = identity;
    this.superAdminEmails = superAdminEmails.map((e) => e.toLowerCase());
  }

  /** 401 = pas connecté ; 403 + `code` = connecté, mais sans accès. */
  readonly authenticate: RequestHandler = async (req, res, next) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      res.status(401).json({ error: 'Connexion requise' });
      return;
    }
    let identity: Identity;
    try {
      identity = await this.identity.verify(token);
    } catch {
      res.status(401).json({ error: 'Session invalide ou expirée' });
      return;
    }
    const result = await this.resolve(identity, req.header(IMPERSONATION_HEADER));
    if (typeof result === 'string') {
      res.status(403).json({ error: REFUSALS[result], code: result });
      return;
    }
    res.locals['actor'] = result;
    next();
  };

  private async resolve(identity: Identity, impersonationId: string | undefined): Promise<Actor | Refusal> {
    const email = identity.email.toLowerCase();
    if (!email) return 'unknown-user';
    if (!identity.emailVerified) return 'unverified-email';

    const self = (await this.find(eq(users.email, email))) ?? (await this.bootstrapSuperAdmin(email));
    if (!self) return 'unknown-user';
    if (impersonationId === undefined) {
      if (self.status === 'suspended') return 'center-suspended';
      return { ...self.actor, impersonator: null };
    }

    if (self.actor.role !== 'superadmin' || !UUID.test(impersonationId)) return 'impersonation-ended';
    const [session] = await this.db
      .select({ userId: impersonations.userId, expiresAt: impersonations.expiresAt })
      .from(impersonations)
      .where(
        and(
          eq(impersonations.id, impersonationId),
          eq(impersonations.adminId, self.actor.id),
          isNull(impersonations.endedAt),
          gt(impersonations.expiresAt, new Date()),
        ),
      );
    // Un centre suspendu reste accessible ici : c'est souvent là qu'on a besoin d'aider.
    const target = session && (await this.find(eq(users.id, session.userId)));
    if (!session || !target) return 'impersonation-ended';
    return { ...target.actor, impersonator: { id: self.actor.id, email, expiresAt: session.expiresAt } };
  }

  /** Utilisateur actif et son centre. */
  private async find(where: ReturnType<typeof eq>) {
    const [row] = await this.db
      .select({ user: users, center: centers })
      .from(users)
      .leftJoin(centers, eq(centers.id, users.centerId))
      .where(and(where, isNull(users.disabledAt)));
    if (!row) return null;
    const { id, email, firstName, lastName, role } = row.user;
    const center = row.center ? { id: row.center.id, name: row.center.name } : null;
    return { actor: { id, email, firstName, lastName, role, center }, status: row.center?.status ?? 'active' };
  }

  /** `SUPER_ADMIN_EMAILS` : le compte est créé à la première connexion. Un compte existant garde son rôle. */
  private async bootstrapSuperAdmin(email: string) {
    if (!this.superAdminEmails.includes(email)) return null;
    await this.db.insert(users).values({ email, role: 'superadmin' }).onConflictDoNothing({ target: users.email });
    return this.find(eq(users.email, email));
  }
}
