import { sql } from 'drizzle-orm';
import { boolean, check, customType, foreignKey, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { APPOINTMENT_STATUSES, CENTER_STATUSES, LOCALES, PLAN_IDS, ROLES, type FormDefinition } from '@nessapp/domain';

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
  /** Les rendez-vous s'affichent à l'heure du centre. */
  timeZone: text('time_zone').notNull().default('America/Toronto'),
  status: text('status', { enum: CENTER_STATUSES }).notNull().default('active'),
  /** Essai gratuit : `TRIAL_DAYS` jours. */
  trialEndsAt: at('trial_ends_at')
    .notNull()
    .default(sql`now() + interval '7 days'`),
  /** Copie de l'état chez Stripe, écrite seulement par `BillingService.sync`. */
  stripeCustomerId: text('stripe_customer_id').unique(),
  plan: text('plan', { enum: PLAN_IDS }),
  subscriptionStatus: text('subscription_status'),
  subscriptionRenewsAt: at('subscription_renews_at'),
  subscriptionEndsAt: at('subscription_ends_at'),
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
    /** Langue de l'interface. */
    locale: text('locale', { enum: LOCALES }).notNull().default('fr'),
    disabledAt: at('disabled_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('users_center_idx').on(t.centerId),
    unique('users_id_center_uq').on(t.id, t.centerId),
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
  (t) => [
    index('clients_center_name_idx').on(t.centerId, t.lastName, t.firstName),
    // Cible des clés étrangères (client, centre) : la base refuse un formulaire rattaché au client d'un autre centre.
    unique('clients_id_center_uq').on(t.id, t.centerId),
  ],
);

/** Formulaire de santé (ex. « Peeling chimique »). Son contenu est dans ses versions. */
export const formTemplates = pgTable('form_templates', {
  id: id(),
  nameFr: text('name_fr').notNull(),
  nameEn: text('name_en').notNull(),
  /** Durée de validité d'une réponse ; `null` = à remplir à chaque rendez-vous. */
  validityMonths: smallint('validity_months'),
  createdAt: createdAt(),
});

/**
 * Versions d'un formulaire. Un trigger (migration 0001) refuse de modifier ou de supprimer une version publiée : une
 * réponse signée en 2027 s'affichera toujours avec les questions de 2027.
 */
export const formVersions = pgTable(
  'form_versions',
  {
    id: id(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => formTemplates.id),
    number: integer('number').notNull(),
    definition: jsonb('definition').$type<FormDefinition>().notNull(),
    /** Les clients qui ont rempli une version précédente doivent recommencer. Faux = simple correction de texte. */
    requiresRefill: boolean('requires_refill').notNull().default(true),
    /** `null` = brouillon. */
    publishedAt: at('published_at'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('form_versions_number_uq').on(t.templateId, t.number),
    uniqueIndex('form_versions_draft_uq').on(t.templateId).where(sql`${t.publishedAt} is null`),
  ],
);

/** Lien envoyé à un client pour remplir un formulaire. Le jeton n'est jamais gardé, seulement son empreinte. */
export const formRequests = pgTable(
  'form_requests',
  {
    id: id(),
    centerId: uuid('center_id').notNull(),
    clientId: uuid('client_id').notNull(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => formTemplates.id),
    /** Version montrée à la dernière ouverture du lien : c'est elle que le client remplit. */
    versionId: uuid('version_id').references(() => formVersions.id),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: at('expires_at').notNull(),
    completedAt: at('completed_at'),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.clientId, t.centerId], foreignColumns: [clients.id, clients.centerId] }),
    index('form_requests_client_idx').on(t.clientId),
  ],
);

/** Formulaire rempli et signé. Jamais modifié : une correction du client est une nouvelle réponse. */
export const formResponses = pgTable(
  'form_responses',
  {
    id: id(),
    centerId: uuid('center_id').notNull(),
    clientId: uuid('client_id').notNull(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => formTemplates.id),
    versionId: uuid('version_id')
      .notNull()
      .references(() => formVersions.id),
    requestId: uuid('request_id')
      .notNull()
      .unique()
      .references(() => formRequests.id),
    /** Langue dans laquelle le client a lu et signé. */
    locale: text('locale', { enum: LOCALES }).notNull(),
    /** Réponses et signature, chiffrées ensemble (`FieldCipher`). */
    contentEncrypted: text('content_encrypted').notNull(),
    signedAt: at('signed_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.clientId, t.centerId], foreignColumns: [clients.id, clients.centerId] }),
    index('form_responses_client_idx').on(t.clientId, t.templateId, t.signedAt),
  ],
);

/** Type de soin, commun à tous les centres : c'est lui qui impose les formulaires. */
export const treatments = pgTable('treatments', {
  id: id(),
  nameFr: text('name_fr').notNull(),
  nameEn: text('name_en').notNull(),
  archivedAt: at('archived_at'),
  createdAt: createdAt(),
});

/** Formulaires imposés par le super admin à un type de soin. */
export const treatmentForms = pgTable(
  'treatment_forms',
  {
    treatmentId: uuid('treatment_id')
      .notNull()
      .references(() => treatments.id),
    templateId: uuid('template_id')
      .notNull()
      .references(() => formTemplates.id),
  },
  (t) => [primaryKey({ columns: [t.treatmentId, t.templateId] })],
);

/** Soin offert par un centre. */
export const services = pgTable(
  'services',
  {
    id: id(),
    centerId: uuid('center_id')
      .notNull()
      .references(() => centers.id),
    /** `null` : soin créé avant la liste des types ; il en faut un pour l'enregistrer à nouveau. */
    treatmentId: uuid('treatment_id').references(() => treatments.id),
    nameFr: text('name_fr').notNull(),
    nameEn: text('name_en').notNull(),
    durationMinutes: smallint('duration_minutes').notNull(),
    archivedAt: at('archived_at'),
    createdAt: createdAt(),
  },
  (t) => [index('services_center_idx').on(t.centerId), unique('services_id_center_uq').on(t.id, t.centerId)],
);

/** Formulaires qu'un centre ajoute lui-même à un de ses soins, en plus de ceux du type. */
export const serviceForms = pgTable(
  'service_forms',
  {
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id),
    templateId: uuid('template_id')
      .notNull()
      .references(() => formTemplates.id),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.templateId] })],
);

/** Client, soin et praticien sont du même centre : la base elle-même le vérifie. */
export const appointments = pgTable(
  'appointments',
  {
    id: id(),
    centerId: uuid('center_id').notNull(),
    clientId: uuid('client_id').notNull(),
    serviceId: uuid('service_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    startsAt: at('starts_at').notNull(),
    endsAt: at('ends_at').notNull(),
    status: text('status', { enum: APPOINTMENT_STATUSES }).notNull().default('booked'),
    /** Rappel de la veille envoyé, ou inutile (réservé trop près du rendez-vous). */
    remindedAt: at('reminded_at'),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.clientId, t.centerId], foreignColumns: [clients.id, clients.centerId] }),
    foreignKey({ columns: [t.serviceId, t.centerId], foreignColumns: [services.id, services.centerId] }),
    foreignKey({ columns: [t.employeeId, t.centerId], foreignColumns: [users.id, users.centerId] }),
    check('appointments_order_ck', sql`${t.endsAt} > ${t.startsAt}`),
    index('appointments_center_start_idx').on(t.centerId, t.startsAt),
    index('appointments_client_idx').on(t.clientId, t.startsAt),
    index('appointments_employee_idx').on(t.employeeId, t.startsAt),
  ],
);

/** Note de soin, chiffrée. Jamais modifiée ni supprimée : une correction est une nouvelle note. */
export const treatmentNotes = pgTable(
  'treatment_notes',
  {
    id: id(),
    centerId: uuid('center_id').notNull(),
    clientId: uuid('client_id').notNull(),
    authorId: uuid('author_id').notNull(),
    contentEncrypted: text('content_encrypted').notNull(),
    createdAt: createdAt(),
    editedAt: at('edited_at'),
  },
  (t) => [
    foreignKey({ columns: [t.clientId, t.centerId], foreignColumns: [clients.id, clients.centerId] }),
    foreignKey({ columns: [t.authorId, t.centerId], foreignColumns: [users.id, users.centerId] }),
    index('treatment_notes_client_idx').on(t.clientId, t.createdAt),
  ],
);

const bytes = customType<{ data: Buffer; driverData: Uint8Array }>({ dataType: () => 'bytea', fromDriver: (value) => Buffer.from(value) });

/** Photo d'un dossier (JPEG), chiffrée. */
export const clientPhotos = pgTable(
  'client_photos',
  {
    id: id(),
    centerId: uuid('center_id').notNull(),
    clientId: uuid('client_id').notNull(),
    authorId: uuid('author_id').notNull(),
    contentEncrypted: bytes('content_encrypted').notNull(),
    thumbnailEncrypted: bytes('thumbnail_encrypted').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.clientId, t.centerId], foreignColumns: [clients.id, clients.centerId] }),
    foreignKey({ columns: [t.authorId, t.centerId], foreignColumns: [users.id, users.centerId] }),
    index('client_photos_client_idx').on(t.clientId, t.createdAt),
  ],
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
    /** Utilisateur au nom de qui l'action est faite ; `null` = le client lui-même, par son lien. */
    actorId: uuid('actor_id').references(() => users.id),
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
