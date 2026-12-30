import { sql } from 'drizzle-orm';
import { check, index, pgTable, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { CENTER_STATUSES, LOCALES, ROLES } from '@nessapp/domain';

/**
 * Règle d'or : toute table qui contient les données d'un centre a une colonne `center_id` NOT NULL, et les services
 * la filtrent avec le centre de l'utilisateur connecté, jamais avec un identifiant reçu dans la requête.
 */

const id = () => uuid('id').primaryKey().defaultRandom();
const at = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => at('created_at').notNull().defaultNow();

export const centers = pgTable('centers', {
  id: id(),
  name: text('name').notNull(),
  phone: text('phone'),
  address: text('address'),
  locale: text('locale', { enum: LOCALES }).notNull().default('fr'),
  status: text('status', { enum: CENTER_STATUSES }).notNull().default('active'),
  createdAt: createdAt(),
});

export const users = pgTable(
  'users',
  {
    id: id(),
    /** Toujours en minuscules. */
    email: text('email').notNull().unique(),
    role: text('role', { enum: ROLES }).notNull(),
    centerId: uuid('center_id').references(() => centers.id),
    firstName: text('first_name').notNull().default(''),
    lastName: text('last_name').notNull().default(''),
    disabledAt: at('disabled_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('users_center_idx').on(t.centerId),
    // Un super admin n'a pas de centre ; tous les autres en ont exactement un.
    check('users_center_ck', sql`(${t.role} = 'superadmin') = (${t.centerId} is null)`),
  ],
);

export const clients = pgTable(
  'clients',
  {
    id: id(),
    centerId: uuid('center_id')
      .notNull()
      .references(() => centers.id),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    /** Prénom, nom, courriel et téléphone normalisés (`searchKey`). */
    search: text('search').notNull(),
    email: text('email'),
    phone: text('phone'),
    address: text('address'),
    /** Langue des courriels et des formulaires envoyés à ce client. */
    locale: text('locale', { enum: LOCALES }).notNull().default('fr'),
    /** Allergies, grossesse, médication à surveiller… Chiffré (`FieldCipher`). */
    healthAlertEncrypted: text('health_alert_encrypted'),
    archivedAt: at('archived_at'),
    createdAt: createdAt(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('clients_center_name_idx').on(t.centerId, t.lastName, t.firstName)],
);

/** Sessions « en tant que » : un super admin agit comme un utilisateur, sans son mot de passe, pour un temps limité. */
export const impersonations = pgTable('impersonations', {
  id: id(),
  adminId: uuid('admin_id')
    .notNull()
    .references(() => users.id),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  reason: text('reason').notNull(),
  startedAt: at('started_at').notNull().defaultNow(),
  expiresAt: at('expires_at').notNull(),
  endedAt: at('ended_at'),
});

/** Journal d'accès : qui a consulté ou modifié quoi. Identifiants seulement, jamais le contenu. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    at: at('at').notNull().defaultNow(),
    /** Centre touché ; `null` = action de plateforme. */
    centerId: uuid('center_id').references(() => centers.id),
    /** Utilisateur au nom de qui l'action est faite. */
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    /** Super admin derrière l'action, si elle vient d'une session « en tant que ». */
    impersonatorId: uuid('impersonator_id').references(() => users.id),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: uuid('entity_id').notNull(),
  },
  (t) => [index('audit_log_center_at_idx').on(t.centerId, t.at), index('audit_log_entity_idx').on(t.entityId)],
);

/** Boîte d'envoi : le courriel est écrit dans la même transaction que ce qui le cause, puis envoyé par le worker. */
export const outboxEmails = pgTable(
  'outbox_emails',
  {
    id: id(),
    /** Même clé = même courriel : jamais envoyé deux fois. */
    dedupeKey: text('dedupe_key').notNull().unique(),
    to: text('to').notNull(),
    subject: text('subject').notNull(),
    text: text('text').notNull(),
    html: text('html').notNull(),
    sendAfter: at('send_after').notNull().defaultNow(),
    attempts: smallint('attempts').notNull().default(0),
    sentAt: at('sent_at'),
    lastError: text('last_error'),
    createdAt: createdAt(),
  },
  (t) => [index('outbox_emails_due_idx').on(t.sendAfter).where(sql`${t.sentAt} is null`)],
);

export type UserRow = typeof users.$inferSelect;
export type CenterRow = typeof centers.$inferSelect;
export type ClientRow = typeof clients.$inferSelect;
