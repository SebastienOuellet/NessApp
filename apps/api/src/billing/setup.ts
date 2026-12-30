import { PLAN_IDS, PLANS } from '@nessapp/domain';
import Stripe from 'stripe';
import { lookupKey, PORTAL_TAG } from './gateway.ts';

/**
 * Crée ou met à jour les forfaits et le portail client dans le compte Stripe de `STRIPE_SECRET_KEY`. Sans danger à relancer.
 * Un prix changé dans `PLANS` devient un NOUVEAU prix : les abonnés actuels gardent l'ancien.
 */
const key = process.env['STRIPE_SECRET_KEY']?.trim() ?? '';
if (!key || key.startsWith('encrypted:')) throw new Error('STRIPE_SECRET_KEY absente ou encore chiffrée (voir docs/secrets.md)');
if (!/^(sk|rk)_test_/.test(key) && !process.argv.includes('--production')) throw new Error('Clé de production : relancer avec --production pour confirmer');

const stripe = new Stripe(key);
const products: { product: string; prices: string[] }[] = [];

for (const plan of PLAN_IDS) {
  const { name, priceCents } = PLANS[plan];
  const id = `nessapp_${plan}`;
  const details = { name: `NessApp ${name.fr}`, metadata: { plan } };
  const exists = await stripe.products.retrieve(id).then(
    () => true,
    (e: unknown) => {
      if (e instanceof Stripe.errors.StripeInvalidRequestError && e.code === 'resource_missing') return false;
      throw e;
    },
  );
  await (exists ? stripe.products.update(id, details) : stripe.products.create({ id, ...details }));
  const [current] = (await stripe.prices.list({ lookup_keys: [lookupKey(plan)], active: true })).data;
  const price =
    current?.unit_amount === priceCents
      ? current
      : await stripe.prices.create({
          product: id,
          currency: 'cad',
          unit_amount: priceCents,
          recurring: { interval: 'month' },
          tax_behavior: 'exclusive',
          lookup_key: lookupKey(plan),
          transfer_lookup_key: true,
          metadata: { plan },
        });
  products.push({ product: id, prices: [price.id] });
  console.log(`${name.fr} : ${(priceCents / 100).toFixed(2)} $ (${price.id})`);
}

const features: Stripe.BillingPortal.ConfigurationCreateParams.Features = {
  customer_update: { enabled: true, allowed_updates: ['address', 'email', 'name', 'tax_id'] },
  invoice_history: { enabled: true },
  payment_method_update: { enabled: true },
  subscription_cancel: { enabled: true, mode: 'at_period_end' },
  subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'create_prorations', products },
};
let portal: string | undefined;
for await (const c of stripe.billingPortal.configurations.list({ active: true })) if (c.metadata?.['app'] === PORTAL_TAG) portal = c.id;
await (portal ? stripe.billingPortal.configurations.update(portal, { features }) : stripe.billingPortal.configurations.create({ features, metadata: { app: PORTAL_TAG } }));
console.log('Portail client prêt');

const tax = await stripe.tax.settings.retrieve();
if (tax.status !== 'active') console.warn('Attention : Stripe Tax n’est pas activé, donc le paiement sera refusé. L’activer dans Stripe, sous « Tax ».');
