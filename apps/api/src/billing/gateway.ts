import { PLAN_IDS, type Locale, type PlanId } from '@nessapp/domain';
import Stripe from 'stripe';

export interface Subscription {
  readonly status: string;
  /** `null` : prix qui n'est pas un de nos forfaits. */
  readonly plan: PlanId | null;
  readonly renewsAt: Date | null;
  /** Désabonnement demandé : l'accès dure jusque-là. */
  readonly endsAt: Date | null;
}

/** Ce que NessApp attend de Stripe (remplaçable dans les tests). Aucun numéro de carte ne passe par nous. */
export interface BillingGateway {
  createCustomer(centerId: string, name: string, email: string): Promise<string>;
  /** Page de paiement Stripe pour un nouvel abonnement. */
  checkoutUrl(input: { customerId: string; plan: PlanId; locale: Locale; returnUrl: string }): Promise<string>;
  /** Page Stripe : changer de forfait ou de carte, factures, se désabonner. */
  portalUrl(input: { customerId: string; locale: Locale; returnUrl: string }): Promise<string>;
  subscriptionOf(customerId: string): Promise<Subscription | null>;
  /** Client concerné par un avis de Stripe, `null` si l'avis ne nous intéresse pas. Lance une erreur si la signature est fausse. */
  customerOfEvent(body: Buffer, signature: string): string | null;
}

/** Étiquette du prix en vigueur d'un forfait. Un abonné à un ancien prix se reconnaît, lui, à `metadata.plan`. */
export const lookupKey = (plan: PlanId) => `nessapp_${plan}_monthly`;
/** Repère la configuration du portail créée par `pnpm stripe:setup`. */
export const PORTAL_TAG = 'nessapp';

const LIVE_FIRST = ['active', 'trialing', 'past_due'];
const dateOf = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null);
const localeOf = (locale: Locale) => (locale === 'en' ? 'en' : 'fr-CA');

export class StripeGateway implements BillingGateway {
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;

  constructor(secretKey: string, webhookSecret: string) {
    this.stripe = new Stripe(secretKey);
    this.webhookSecret = webhookSecret;
  }

  async createCustomer(centerId: string, name: string, email: string): Promise<string> {
    // Même clé = même client, si l'appel est refait après une coupure.
    const customer = await this.stripe.customers.create({ name, email, metadata: { centerId } }, { idempotencyKey: `nessapp-center-${centerId}` });
    return customer.id;
  }

  async checkoutUrl({ customerId, plan, locale, returnUrl }: Parameters<BillingGateway['checkoutUrl']>[0]): Promise<string> {
    // Une page de paiement ouverte dans un autre onglet mènerait à deux abonnements.
    for await (const open of this.stripe.checkout.sessions.list({ customer: customerId, status: 'open' })) await this.stripe.checkout.sessions.expire(open.id);
    const { data } = await this.stripe.prices.list({ lookup_keys: [lookupKey(plan)], active: true });
    if (!data[0]) throw new Error(`Prix ${lookupKey(plan)} absent de Stripe : lancer « pnpm stripe:setup »`);
    const session = await this.stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: data[0].id, quantity: 1 }],
      // L'adresse donnée au paiement détermine les taxes.
      automatic_tax: { enabled: true },
      billing_address_collection: 'required',
      customer_update: { address: 'auto', name: 'auto' },
      allow_promotion_codes: true,
      locale: localeOf(locale),
      success_url: returnUrl,
      cancel_url: returnUrl,
    });
    return session.url!;
  }

  async portalUrl({ customerId, locale, returnUrl }: Parameters<BillingGateway['portalUrl']>[0]): Promise<string> {
    let configuration: string | undefined;
    for await (const c of this.stripe.billingPortal.configurations.list({ active: true }))
      if (c.metadata?.['app'] === PORTAL_TAG) {
        configuration = c.id;
        break;
      }
    const session = await this.stripe.billingPortal.sessions.create({ customer: customerId, locale: localeOf(locale), return_url: returnUrl, ...(configuration ? { configuration } : {}) });
    return session.url;
  }

  async subscriptionOf(customerId: string): Promise<Subscription | null> {
    const { data } = await this.stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
    return presentSubscription(data);
  }

  customerOfEvent(body: Buffer, signature: string): string | null {
    const event = this.stripe.webhooks.constructEvent(body, signature, this.webhookSecret);
    if (!event.type.startsWith('customer.subscription.')) return null;
    const { customer } = event.data.object as Stripe.Subscription;
    return typeof customer === 'string' ? customer : customer.id;
  }
}

/** L'abonnement en vigueur, sinon le plus récent (Stripe les donne du plus récent au plus ancien). */
export function presentSubscription(list: readonly Pick<Stripe.Subscription, 'status' | 'items' | 'cancel_at' | 'cancel_at_period_end'>[]): Subscription | null {
  const found = list.find((s) => LIVE_FIRST.includes(s.status)) ?? list[0];
  if (!found) return null;
  const item = found.items.data[0];
  const renewsAt = dateOf(item?.current_period_end);
  return {
    status: found.status,
    plan: PLAN_IDS.find((p) => p === item?.price.metadata['plan']) ?? null,
    renewsAt,
    endsAt: dateOf(found.cancel_at) ?? (found.cancel_at_period_end ? renewsAt : null),
  };
}
