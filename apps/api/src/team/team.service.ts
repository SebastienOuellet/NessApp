import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Locale, Role } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { Actor, CenterActor } from '../auth/actor.ts';
import type { IdentityProvider } from '../auth/identity.ts';
import type { BillingService } from '../billing/billing.service.ts';
import type { Db } from '../db/client.ts';
import { centers, users, type UserRow } from '../db/schema.ts';
import { BusinessRuleError, NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';
import { OutboxService } from '../mail/outbox.service.ts';
import { invitationEmail } from '../mail/templates.ts';

export const personSchema = z.object({
  firstName: z.string().trim().min(1, m('Prénom requis')).max(100),
  lastName: z.string().trim().min(1, m('Nom requis')).max(100),
  email: z.email(m('Courriel invalide')).max(254).toLowerCase(),
});
export type Person = z.output<typeof personSchema>;

export const memberUpdateSchema = z.object({ disabled: z.boolean() });

export const presentMember = ({ id, email, firstName, lastName, role, disabledAt }: UserRow) => ({
  id,
  email,
  firstName,
  lastName,
  role,
  disabled: disabledAt !== null,
});

/** Équipe d'un centre : le responsable donne et retire l'accès à ses employés. */
export class TeamService {
  private readonly db: Db;
  private readonly identity: IdentityProvider;
  private readonly appUrl: string;
  private readonly billing: BillingService;

  constructor(db: Db, identity: IdentityProvider, appUrl: string, billing: BillingService) {
    this.db = db;
    this.billing = billing;
    this.identity = identity;
    this.appUrl = appUrl;
  }

  async list(centerId: string) {
    const rows = await this.db.select().from(users).where(eq(users.centerId, centerId)).orderBy(asc(users.lastName), asc(users.firstName));
    return rows.map(presentMember);
  }

  /** Qui peut faire un soin : toute personne active du centre. Sans courriel ni rôle, l'employé le voit aussi. */
  async practitioners(actor: CenterActor) {
    return this.db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(and(eq(users.centerId, actor.center.id), isNull(users.disabledAt)))
      .orderBy(asc(users.firstName), asc(users.lastName));
  }

  async addEmployee(actor: CenterActor, person: Person) {
    await this.identity.ensureAccount(person.email);
    return this.db.transaction(async (tx) => {
      await this.billing.requireRoom(tx, actor, 'users');
      const [center] = await tx.select({ name: centers.name, locale: centers.locale }).from(centers).where(eq(centers.id, actor.center.id));
      return this.invite(tx, actor, { id: actor.center.id, ...center! }, person, 'employee');
    });
  }

  /** Crée l'utilisateur et son courriel d'invitation. Le compte de connexion doit déjà exister (`ensureAccount`). */
  async invite(tx: Db, actor: Actor, center: { id: string; name: string; locale: Locale }, person: Person, role: Exclude<Role, 'superadmin'>) {
    const [row] = await tx
      .insert(users)
      .values({ ...person, role, locale: center.locale, centerId: center.id })
      .onConflictDoNothing({ target: users.email })
      .returning();
    if (!row) throw new BusinessRuleError('Ce courriel est déjà utilisé dans NessApp');
    await AuditService.record(tx, actor, 'create', 'user', row.id, center.id);
    await OutboxService.enqueue(tx, `invitation:${row.id}`, { to: row.email, ...invitationEmail(center.locale, row.firstName, center.name, this.appUrl) });
    return presentMember(row);
  }

  /** Accès retiré ou redonné ; effectif à la requête suivante. Seulement les employés : un responsable ne se bloque pas lui-même. */
  async setDisabled(actor: CenterActor, userId: string, disabled: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (!disabled) await this.billing.requireRoom(tx, actor, 'users');
      const rows = await tx
        .update(users)
        .set({ disabledAt: disabled ? new Date() : null })
        .where(and(eq(users.id, userId), eq(users.centerId, actor.center.id), eq(users.role, 'employee')))
        .returning({ id: users.id });
      if (rows.length === 0) throw new NotFoundError('Employé introuvable');
      await AuditService.record(tx, actor, disabled ? 'archive' : 'restore', 'user', userId, actor.center.id);
    });
  }
}
