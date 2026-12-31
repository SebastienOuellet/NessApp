import { and, desc, eq, inArray, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Actor, CenterActor } from '../auth/actor.ts';
import type { Db } from '../db/client.ts';
import { auditLog, clients, users } from '../db/schema.ts';

export type AuditAction = 'book' | 'reschedule' | 'cancel-appointment' | 'no-show' | 'restore-appointment' | 'add-note' | 'edit-note' | 'add-photo' | 'read-photo' | 'delete-photo' | 'read' | 'create' | 'update' | 'archive' | 'restore' | 'send-form' | 'read-form' | 'fill-form' | 'impersonate' | 'impersonate-end';
export type AuditEntity = 'client' | 'user' | 'center';

const LIMIT = 200;

export class AuditService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /** `tx` : la même transaction que l'action. Pas de journal = pas d'action. */
  static async record(tx: Db, actor: Actor, action: AuditAction, entity: AuditEntity, entityId: string, centerId: string | null): Promise<void> {
    await tx.insert(auditLog).values({ actorId: actor.id, impersonatorId: actor.impersonator?.id ?? null, action, entity, entityId, centerId });
  }

  /** Formulaire rempli par le client, sans compte. */
  static async recordFilledForm(tx: Db, request: { readonly clientId: string; readonly centerId: string }): Promise<void> {
    const action: AuditAction = 'fill-form';
    await tx.insert(auditLog).values({ actorId: null, action, entity: 'client', entityId: request.clientId, centerId: request.centerId });
  }

  /** Journal du centre de l'acteur, plus récent d'abord ; `entityId` : l'historique d'un seul dossier. */
  async list(actor: CenterActor, entityId?: string) {
    const where: SQL[] = [eq(auditLog.centerId, actor.center.id)];
    if (entityId) where.push(eq(auditLog.entityId, entityId));
    const author = alias(users, 'author');
    const rows = await this.db
      .select({
        id: auditLog.id,
        at: auditLog.at,
        action: auditLog.action,
        entity: auditLog.entity,
        entityId: auditLog.entityId,
        impersonatorId: auditLog.impersonatorId,
        firstName: author.firstName,
        lastName: author.lastName,
        email: author.email,
      })
      .from(auditLog)
      .leftJoin(author, eq(author.id, auditLog.actorId))
      .where(and(...where))
      .orderBy(desc(auditLog.at))
      .limit(LIMIT);

    const labels = await this.labels(actor, rows.map((r) => r.entityId));
    return rows.map(({ firstName, lastName, email, impersonatorId, ...r }) => ({
      ...r,
      label: labels.get(r.entityId) ?? null,
      /** `null` : le client nommé dans `label`. */
      actor: email === null ? null : `${firstName} ${lastName}`.trim() || email,
      /** Le centre voit que le soutien NessApp a agi, sans le nom de la personne. */
      support: impersonatorId !== null,
    }));
  }

  private async labels(actor: CenterActor, ids: readonly string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const [clientRows, userRows] = await Promise.all(
      [clients, users].map((table) =>
        this.db
          .select({ id: table.id, firstName: table.firstName, lastName: table.lastName })
          .from(table)
          .where(and(eq(table.centerId, actor.center.id), inArray(table.id, unique))),
      ),
    );
    return new Map([...clientRows!, ...userRows!].map((r) => [r.id, `${r.firstName} ${r.lastName}`.trim()]));
  }
}
