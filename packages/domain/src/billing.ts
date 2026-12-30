import type { Localized } from './forms.js';

/** Forfaits de l'ancienne app. Le prix affiché vient d'ici ; `pnpm stripe:setup` crée le même dans Stripe. */
export interface Plan {
  readonly name: Localized;
  /** Par mois, en cents canadiens, avant taxes. */
  readonly priceCents: number;
  /** `null` = sans limite. */
  readonly maxUsers: number | null;
  /** Dossiers actifs ; un dossier archivé ne compte pas. */
  readonly maxClients: number;
}

export const PLAN_IDS = ['individual', 'standard', 'superior', 'premium'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const PLANS: Readonly<Record<PlanId, Plan>> = {
  individual: { name: { fr: 'Individuel', en: 'Individual' }, priceCents: 999, maxUsers: 1, maxClients: 300 },
  standard: { name: { fr: 'Standard', en: 'Standard' }, priceCents: 2999, maxUsers: 10, maxClients: 2500 },
  superior: { name: { fr: 'Supérieur', en: 'Superior' }, priceCents: 4999, maxUsers: 25, maxClients: 7500 },
  premium: { name: { fr: 'Premium', en: 'Premium' }, priceCents: 6999, maxUsers: null, maxClients: 50_000 },
};

/** Essai gratuit d'un nouveau centre, avec les limites du forfait Standard. */
export const TRIAL_DAYS = 7;
const TRIAL_PLAN: PlanId = 'standard';

/** États de Stripe qui donnent accès. `past_due` : un paiement a échoué, Stripe réessaie encore ; on ne bloque pas un salon pour ça. */
const LIVE_STATUSES: readonly string[] = ['active', 'trialing', 'past_due'];
export const isLiveSubscription = (status: string | null): boolean => status !== null && LIVE_STATUSES.includes(status);

/**
 * Forfait en vigueur ; `null` = ni abonnement ni essai. Le centre passe alors en lecture seule : ses dossiers de santé
 * restent consultables, jamais coupés ni effacés.
 */
export function currentPlan(
  center: { readonly plan: PlanId | null; readonly subscriptionStatus: string | null; readonly trialEndsAt: Date },
  now: Date,
): PlanId | null {
  if (isLiveSubscription(center.subscriptionStatus)) return center.plan ?? TRIAL_PLAN;
  return now < center.trialEndsAt ? TRIAL_PLAN : null;
}
