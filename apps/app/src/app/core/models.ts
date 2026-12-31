import type { Answers, AppointmentStatus, CenterStatus, FormDefinition, Locale, Localized, PlanId, RefillReason, Role } from '@nessapp/domain';

export interface Profile {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  readonly locale: Locale;
  readonly center: { readonly id: string; readonly name: string; readonly timeZone: string; /** Faux : ni abonnement ni essai, lecture seule. */ readonly writable: boolean } | null;
  readonly impersonator: { readonly email: string; readonly expiresAt: string } | null;
}

export interface ClientSummary {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly hasHealthAlert: boolean;
}

export interface ClientInput {
  readonly firstName: string;
  readonly lastName: string;
  readonly email: string | null;
  readonly phone: string | null;
  readonly address: string | null;
  readonly locale: Locale;
  readonly healthAlert: string | null;
}

export interface Client extends ClientInput {
  readonly id: string;
  readonly createdAt: string;
  readonly archivedAt: string | null;
}

export interface Member {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  readonly disabled: boolean;
}

export type Person = Pick<Member, 'firstName' | 'lastName' | 'email'>;

export interface CenterSummary {
  readonly id: string;
  readonly name: string;
  readonly status: CenterStatus;
  readonly createdAt: string;
  readonly clients: number;
  readonly users: number;
}

export interface CenterDetail extends Pick<CenterSummary, 'id' | 'name' | 'status' | 'createdAt'> {
  readonly plan: PlanId | null;
  readonly trialEndsAt: string;
  /** État chez Stripe ; `null` = jamais abonné. */
  readonly subscriptionStatus: string | null;
  readonly users: readonly Member[];
}

export interface JournalEntry {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  readonly entity: string;
  readonly entityId: string;
  readonly label: string | null;
  /** `null` : le client nommé dans `label`. */
  readonly actor: string | null;
  readonly support: boolean;
}

/** Un formulaire publié, vu du dossier d'un client. */
export interface ClientFormStatus {
  readonly templateId: string;
  readonly name: Localized;
  readonly reason: RefillReason | null;
  /** Un lien est déjà envoyé, et bon jusqu'à cette date. */
  readonly pendingUntil: string | null;
  readonly responses: readonly { readonly id: string; readonly signedAt: string; readonly version: number }[];
}

export interface FormResponse {
  readonly id: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly name: Localized;
  readonly version: number;
  readonly definition: FormDefinition;
  readonly locale: Locale;
  readonly signedAt: string;
  readonly answers: Answers;
  readonly signature: string;
}

/** Ce que voit le client qui ouvre son lien. */
export interface OpenedForm {
  readonly centerName: string;
  readonly firstName: string;
  readonly locale: Locale;
  readonly name: Localized;
  readonly versionId: string;
  readonly definition: FormDefinition;
}

export interface TemplateInput {
  readonly nameFr: string;
  readonly nameEn: string;
  /** `null` = à chaque rendez-vous. */
  readonly validityMonths: number | null;
}

export interface TemplateSummary extends TemplateInput {
  readonly id: string;
}

export interface TemplateDetail extends TemplateSummary {
  readonly draft: FormDefinition | null;
  readonly versions: readonly { readonly number: number; readonly publishedAt: string; readonly requiresRefill: boolean; readonly definition: FormDefinition }[];
}

export interface FormName {
  readonly id: string;
  readonly name: Localized;
}

/** Type de soin du super admin, avec les formulaires qu'il impose. */
export interface TreatmentType extends FormName {
  readonly archived: boolean;
  readonly templateIds: readonly string[];
}

export interface TreatmentInput {
  readonly nameFr: string;
  readonly nameEn: string;
  readonly templateIds: readonly string[];
  readonly archived: boolean;
}

export interface Service {
  readonly id: string;
  readonly name: Localized;
  readonly durationMinutes: number;
  readonly archived: boolean;
  /** `null` : créé avant la liste des types ; à choisir pour l'enregistrer. */
  readonly treatmentId: string | null;
  readonly imposedTemplateIds: readonly string[];
  /** Ajoutés par le centre. */
  readonly templateIds: readonly string[];
}

export interface ServiceInput {
  readonly treatmentId: string;
  readonly nameFr: string;
  readonly nameEn: string;
  readonly durationMinutes: number;
  readonly templateIds: readonly string[];
  readonly archived: boolean;
}

export type Practitioner = Pick<Member, 'id' | 'firstName' | 'lastName'>;

/** Dates et heures : celles du centre. */
export interface Appointment {
  readonly id: string;
  readonly date: string;
  readonly time: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly past: boolean;
  readonly status: AppointmentStatus;
  readonly client: { readonly id: string; readonly name: string; readonly hasHealthAlert: boolean };
  readonly service: FormName;
  readonly employee: { readonly id: string; readonly name: string };
  readonly missingForms: readonly { readonly templateId: string; readonly name: Localized; readonly pending: boolean }[];
}

export interface AppointmentInput {
  readonly clientId: string;
  readonly serviceId: string;
  readonly employeeId: string;
  readonly date: string;
  readonly time: string;
  readonly durationMinutes: number;
}

export interface Photo {
  readonly id: string;
  readonly createdAt: string;
  readonly author: string;
  /** Vignette, en adresse `data:`. */
  readonly thumbnail: string;
}

export interface Note {
  readonly id: string;
  readonly createdAt: string;
  readonly editedAt: string | null;
  /** Pour la personne connectée ; `null` = définitive. */
  readonly editableUntil: string | null;
  readonly author: string;
  readonly text: string;
}

/** « Mon centre », pour le responsable. */
export interface MyCenter {
  readonly name: string;
  readonly phone: string | null;
  readonly address: string | null;
  readonly usage: { readonly clients: number; readonly users: number };
  /** `null` : abonnements désactivés. */
  readonly subscription: {
    readonly plan: PlanId | null;
    readonly live: boolean;
    readonly pastDue: boolean;
    readonly trialEndsAt: string;
    readonly renewsAt: string | null;
    readonly endsAt: string | null;
    readonly hasCustomer: boolean;
  } | null;
}
