import { and, asc, eq, isNotNull, isNull, like } from 'drizzle-orm';
import { LOCALES, searchKey } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { BillingService } from '../billing/billing.service.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from '../db/client.ts';
import { clients, type ClientRow } from '../db/schema.ts';
import { NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const clientInputSchema = z.object({
  firstName: z.string().trim().min(1, m('Prénom requis')).max(100),
  lastName: z.string().trim().min(1, m('Nom requis')).max(100),
  email: z
    .union([z.literal(''), z.email(m('Courriel invalide')).max(254)])
    .nullish()
    .transform((v) => v?.toLowerCase() || null),
  phone: optionalText(40),
  address: optionalText(300),
  locale: z.enum(LOCALES).default('fr'),
  healthAlert: optionalText(2000),
});
export type ClientInput = z.output<typeof clientInputSchema>;

export const clientListSchema = z.object({
  q: z.string().max(100).default(''),
  archived: z.stringbool().default(false),
});

const PAGE = 100;
export const cipherContext = (clientId: string) => `clients.health_alert:${clientId}`;

/** Dossiers clients. Chaque requête est limitée au centre de l'acteur (`scope`). */
export class ClientsService {
  private readonly db: Db;
  private readonly cipher: FieldCipher;
  private readonly billing: BillingService;

  constructor(db: Db, cipher: FieldCipher, billing: BillingService) {
    this.db = db;
    this.billing = billing;
    this.cipher = cipher;
  }

  /** Liste sans renseignement de santé : seulement un indicateur, le détail demande d'ouvrir (et de journaliser) le dossier. */
  async list(actor: CenterActor, { q, archived }: z.output<typeof clientListSchema>) {
    const words = searchKey(q).split(' ').filter(Boolean);
    const rows = await this.db
      .select()
      .from(clients)
      .where(
        and(
          eq(clients.centerId, actor.center.id),
          archived ? isNotNull(clients.archivedAt) : isNull(clients.archivedAt),
          ...words.map((w) => like(clients.search, `%${w.replace(/[\\%_]/g, '\\$&')}%`)),
        ),
      )
      .orderBy(asc(clients.lastName), asc(clients.firstName))
      .limit(PAGE + 1);
    return {
      clients: rows.slice(0, PAGE).map(({ id, firstName, lastName, email, phone, healthAlertEncrypted }) => ({
        id,
        firstName,
        lastName,
        email,
        phone,
        hasHealthAlert: healthAlertEncrypted !== null,
      })),
      /** Il y en a d'autres : préciser la recherche. */
      more: rows.length > PAGE,
    };
  }

  async get(actor: CenterActor, id: string) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select().from(clients).where(this.scope(actor, id));
      if (!row) throw new NotFoundError('Client introuvable');
      await AuditService.record(tx, actor, 'read', 'client', id, actor.center.id);
      return this.present(row);
    });
  }

  async create(actor: CenterActor, input: ClientInput) {
    const id = crypto.randomUUID();
    return this.db.transaction(async (tx) => {
      await this.billing.requireRoom(tx, actor, 'clients');
      const [row] = await tx
        .insert(clients)
        .values({ id, centerId: actor.center.id, ...this.columns(id, input) })
        .returning();
      await AuditService.record(tx, actor, 'create', 'client', id, actor.center.id);
      return this.present(row!);
    });
  }

  async update(actor: CenterActor, id: string, input: ClientInput) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(clients)
        .set({ ...this.columns(id, input), updatedAt: new Date() })
        .where(this.scope(actor, id))
        .returning();
      if (!row) throw new NotFoundError('Client introuvable');
      await AuditService.record(tx, actor, 'update', 'client', id, actor.center.id);
      return this.present(row);
    });
  }

  /** Jamais de suppression ici : le dossier sort de la liste, son historique reste. */
  async setArchived(actor: CenterActor, id: string, archived: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (!archived) await this.billing.requireRoom(tx, actor, 'clients');
      const rows = await tx
        .update(clients)
        .set({ archivedAt: archived ? new Date() : null })
        .where(this.scope(actor, id))
        .returning({ id: clients.id });
      if (rows.length === 0) throw new NotFoundError('Client introuvable');
      await AuditService.record(tx, actor, archived ? 'archive' : 'restore', 'client', id, actor.center.id);
    });
  }

  private scope(actor: CenterActor, id: string) {
    return and(eq(clients.id, id), eq(clients.centerId, actor.center.id));
  }

  private columns(id: string, { healthAlert, ...input }: ClientInput) {
    return {
      ...input,
      search: searchKey([input.firstName, input.lastName, input.email, input.phone].filter(Boolean).join(' ')),
      healthAlertEncrypted: healthAlert === null ? null : this.cipher.encrypt(healthAlert, cipherContext(id)),
    };
  }

  private present({ centerId: _c, search: _s, healthAlertEncrypted, ...row }: ClientRow) {
    return { ...row, healthAlert: healthAlertEncrypted === null ? null : this.cipher.decrypt(healthAlertEncrypted, cipherContext(row.id)) };
  }
}
