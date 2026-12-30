import { and, asc, count, eq, isNull } from 'drizzle-orm';
import { CENTER_STATUSES, currentPlan, IMPERSONATION_MINUTES, LOCALES } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { Actor } from '../auth/actor.ts';
import type { IdentityProvider } from '../auth/identity.ts';
import type { Db } from '../db/client.ts';
import { centers, clients, impersonations, users } from '../db/schema.ts';
import { NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';
import { personSchema, type TeamService } from '../team/team.service.ts';

export const centerInputSchema = z.object({
  name: z.string().trim().min(1, m('Nom du centre requis')).max(200),
  locale: z.enum(LOCALES).default('fr'),
  owner: personSchema,
});
export const centerUpdateSchema = z.object({ status: z.enum(CENTER_STATUSES) });
export const impersonationInputSchema = z.object({
  userId: z.uuid(),
  reason: z.string().trim().min(3, m('Indiquez la raison')).max(300),
});

/** Super admin : les centres et leurs utilisateurs, jamais le contenu des dossiers. */
export class CentersService {
  private readonly db: Db;
  private readonly identity: IdentityProvider;
  private readonly team: TeamService;

  constructor(db: Db, identity: IdentityProvider, team: TeamService) {
    this.db = db;
    this.identity = identity;
    this.team = team;
  }

  async list() {
    const perCenter = (table: typeof clients | typeof users) =>
      this.db.select({ centerId: table.centerId, n: count() }).from(table).groupBy(table.centerId);
    const [rows, clientCounts, userCounts] = await Promise.all([
      this.db.select().from(centers).orderBy(asc(centers.name)),
      perCenter(clients),
      perCenter(users),
    ]);
    const n = (counts: { centerId: string | null; n: number }[], id: string) => counts.find((c) => c.centerId === id)?.n ?? 0;
    return rows.map((c) => ({ id: c.id, name: c.name, status: c.status, createdAt: c.createdAt, clients: n(clientCounts, c.id), users: n(userCounts, c.id) }));
  }

  async get(id: string) {
    const [center] = await this.db.select().from(centers).where(eq(centers.id, id));
    if (!center) throw new NotFoundError('Centre introuvable');
    const { name, status, createdAt, trialEndsAt, subscriptionStatus } = center;
    return { id, name, status, createdAt, trialEndsAt, subscriptionStatus, plan: currentPlan(center, new Date()), users: await this.team.list(id) };
  }

  async create(actor: Actor, { owner, ...input }: z.output<typeof centerInputSchema>) {
    await this.identity.ensureAccount(owner.email);
    return this.db.transaction(async (tx) => {
      const [center] = await tx.insert(centers).values(input).returning();
      await AuditService.record(tx, actor, 'create', 'center', center!.id, center!.id);
      await this.team.invite(tx, actor, center!, owner, 'owner');
      return { id: center!.id };
    });
  }

  async setStatus(actor: Actor, id: string, status: (typeof CENTER_STATUSES)[number]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const rows = await tx.update(centers).set({ status }).where(eq(centers.id, id)).returning({ id: centers.id });
      if (rows.length === 0) throw new NotFoundError('Centre introuvable');
      await AuditService.record(tx, actor, 'update', 'center', id, id);
    });
  }

  async startImpersonation(actor: Actor, { userId, reason }: z.output<typeof impersonationInputSchema>) {
    return this.db.transaction(async (tx) => {
      // Jointure interne sur le centre : un autre super admin n'est jamais une cible.
      const [target] = await tx
        .select({ centerId: centers.id })
        .from(users)
        .innerJoin(centers, eq(centers.id, users.centerId))
        .where(and(eq(users.id, userId), isNull(users.disabledAt)));
      if (!target) throw new NotFoundError('Utilisateur introuvable ou désactivé');
      const [session] = await tx
        .insert(impersonations)
        .values({ adminId: actor.id, userId, reason, expiresAt: new Date(Date.now() + IMPERSONATION_MINUTES * 60_000) })
        .returning({ id: impersonations.id, expiresAt: impersonations.expiresAt });
      await AuditService.record(tx, actor, 'impersonate', 'user', userId, target.centerId);
      return session!;
    });
  }

  /** Terminer deux fois ne change rien. */
  async endImpersonation(actor: Actor, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [ended] = await tx
        .update(impersonations)
        .set({ endedAt: new Date() })
        .where(and(eq(impersonations.id, id), eq(impersonations.adminId, actor.id), isNull(impersonations.endedAt)))
        .returning({ userId: impersonations.userId });
      if (!ended) return;
      const [user] = await tx.select({ centerId: users.centerId }).from(users).where(eq(users.id, ended.userId));
      await AuditService.record(tx, actor, 'impersonate-end', 'user', ended.userId, user!.centerId);
    });
  }
}
