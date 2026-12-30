import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { beforeEach, describe, expect, it } from 'vitest';
import { PLANS } from '@nessapp/domain';
import { type BillingGateway, presentSubscription, StripeGateway, type Subscription } from '../src/billing/gateway.ts';
import { readConfig } from '../src/config.ts';
import { centers, clients } from '../src/db/schema.ts';
import { ADMIN, EMMA, JULIE, MARC, setup } from './helpers.ts';

/** Stripe en mémoire. L'avis est signé « bon ». */
class FakeStripe implements BillingGateway {
  readonly subscriptions = new Map<string, Subscription>();
  customers = 0;
  async createCustomer() {
    return `cus_${++this.customers}`;
  }
  async checkoutUrl({ customerId, plan }: { customerId: string; plan: string }) {
    return `https://stripe.test/${customerId}/${plan}`;
  }
  async portalUrl({ customerId }: { customerId: string }) {
    return `https://stripe.test/portail/${customerId}`;
  }
  async subscriptionOf(customerId: string) {
    return this.subscriptions.get(customerId) ?? null;
  }
  customerOfEvent(body: Buffer, signature: string) {
    if (signature !== 'bon') throw new Error('signature');
    return (JSON.parse(body.toString()) as { customer: string }).customer;
  }
}

const active = (plan: Subscription['plan'], status = 'active'): Subscription => ({ status, plan, renewsAt: new Date('2027-02-01'), endsAt: null });
const lilas = eq(centers.name, 'Esthétique Lilas');

let t: Awaited<ReturnType<typeof setup>>;
let stripe: FakeStripe;
const notice = (customer: string, signature = 'bon') =>
  t.http.post('/api/stripe/avis').set('Content-Type', 'application/json').set('stripe-signature', signature).send(JSON.stringify({ customer }));
const endTrial = () => t.db.update(centers).set({ trialEndsAt: new Date('2020-01-01') }).where(lilas);
const subscribe = async (plan: Subscription['plan']) => {
  await t.call('post', '/centre/abonnement', JULIE, { plan: 'premium' });
  stripe.subscriptions.set('cus_1', active(plan));
  await notice('cus_1');
};

beforeEach(async () => {
  stripe = new FakeStripe();
  t = await setup(stripe);
});

describe('abonnement', () => {
  it('essai, fin de l’essai en lecture seule, puis abonnement', async () => {
    expect((await t.call('get', '/centre', JULIE)).body).toMatchObject({ usage: { clients: 3, users: 2 }, subscription: { plan: 'standard', live: false } });
    await endTrial();
    const [client] = await t.clientsOf(JULIE);
    expect((await t.call('get', `/clients/${client!.id}`, EMMA)).status).toBe(200);
    expect((await t.call('post', `/clients/${client!.id}/notes`, EMMA, { text: 'x' })).status).toBe(403);
    expect((await t.call('post', '/clients', JULIE, { firstName: 'A', lastName: 'B' })).body.error).toBe('Abonnement requis pour modifier');
    expect((await t.call('get', '/me', JULIE)).body.center.writable).toBe(false);
    // Les autres centres ne sont pas touchés, et retirer un accès reste possible.
    expect((await t.call('post', '/clients', MARC, { firstName: 'A', lastName: 'B' })).status).toBe(201);
    const emma = await t.userId(JULIE, EMMA);
    expect((await t.call('patch', `/equipe/${emma}`, JULIE, { disabled: true })).status).toBe(204);
    expect((await t.call('patch', `/equipe/${emma}`, JULIE, { disabled: false })).body.code).toBe('read-only');

    expect((await t.call('post', '/centre/abonnement', JULIE, { plan: 'standard' })).body.url).toBe('https://stripe.test/cus_1/standard');
    stripe.subscriptions.set('cus_1', active('standard'));
    expect((await notice('cus_1')).status).toBe(204);
    expect((await t.call('post', '/clients', JULIE, { firstName: 'A', lastName: 'B' })).status).toBe(201);
  });

  it('désabonnement : accès jusqu’à la fin, puis lecture seule ; jamais deux abonnements', async () => {
    await endTrial();
    await subscribe('standard');
    expect((await t.call('post', '/centre/abonnement', JULIE, { plan: 'premium' })).status).toBe(422);
    expect(stripe.customers).toBe(1);
    stripe.subscriptions.set('cus_1', { ...active('standard'), endsAt: new Date('2027-02-01') });
    await t.call('post', '/centre/actualiser', JULIE);
    expect((await t.call('get', '/centre', JULIE)).body.subscription).toMatchObject({ live: true, endsAt: '2027-02-01T00:00:00.000Z' });
    stripe.subscriptions.set('cus_1', active('standard', 'canceled'));
    await notice('cus_1');
    expect((await t.call('get', '/me', JULIE)).body.center.writable).toBe(false);
    expect((await t.call('post', '/centre/portail', JULIE)).body.url).toContain('/portail/cus_1');
  });

  it('un avis mal signé, ou d’un client inconnu, ne change rien', async () => {
    await t.call('post', '/centre/abonnement', JULIE, { plan: 'premium' });
    stripe.subscriptions.set('cus_1', active('premium'));
    expect((await notice('cus_1', 'faux')).status).toBe(422);
    expect((await notice('cus_inconnu')).status).toBe(204);
    expect((await t.call('get', '/centre', JULIE)).body.subscription.live).toBe(false);
  });

  it('limites du forfait : utilisateurs et dossiers', async () => {
    expect((await t.call('post', '/centre/abonnement', JULIE, { plan: 'individual' })).body.error).toContain('trop petit');
    await subscribe('individual');
    const person = { firstName: 'Zoé', lastName: 'Morin', email: 'zoe@lilas.test' };
    expect((await t.call('post', '/equipe', JULIE, person)).body.code).toBe('plan-limit');
    const [center] = await t.db.select().from(centers).where(lilas);
    const many = Array.from({ length: PLANS.individual.maxClients - 4 }, () => ({ centerId: center!.id, firstName: 'x', lastName: 'x', search: 'x' }));
    await t.db.insert(clients).values(many);
    const add = () => t.call('post', '/clients', JULIE, { firstName: 'Une', lastName: 'Place' });
    expect((await Promise.all([add(), add()])).map((r) => r.status).sort()).toEqual([201, 422]);
    // Archiver libère une place.
    await t.call('put', `/clients/${(await t.clientsOf(JULIE))[0]!.id}/archive`, JULIE, { archived: true });
    expect((await add()).status).toBe(201);
  });

  it('réservé au responsable ; le super admin voit l’état', async () => {
    for (const [method, path] of [['get', '/centre'], ['put', '/centre'], ['post', '/centre/abonnement'], ['post', '/centre/portail']] as const)
      expect((await t.call(method, path, EMMA, { plan: 'premium' })).status).toBe(403);
    await subscribe('premium');
    const id = (await t.call('get', '/admin/centres', ADMIN)).body.find((c: { name: string }) => c.name === 'Esthétique Lilas').id;
    const { body } = await t.call('get', `/admin/centres/${id}`, ADMIN);
    expect(body).toMatchObject({ plan: 'premium', subscriptionStatus: 'active' });
    expect(JSON.stringify(body)).not.toContain('cus_1');
  });
});

it('sans Stripe : aucune limite, aucun abonnement', async () => {
  t = await setup();
  await endTrial();
  expect((await t.call('post', '/clients', JULIE, { firstName: 'A', lastName: 'B' })).status).toBe(201);
  expect((await t.call('get', '/centre', JULIE)).body.subscription).toBeNull();
});

describe('StripeGateway', () => {
  const gateway = new StripeGateway('sk_test_x', 'whsec_essai');
  const event = (type: string) => JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object: { customer: 'cus_9' } } });
  const sign = (payload: string, secret = 'whsec_essai') => new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload, secret });

  it('vérifie la vraie signature de Stripe', () => {
    const payload = event('customer.subscription.updated');
    expect(gateway.customerOfEvent(Buffer.from(payload), sign(payload))).toBe('cus_9');
    expect(() => gateway.customerOfEvent(Buffer.from(payload), sign(payload, 'whsec_autre'))).toThrow();
    expect(() => gateway.customerOfEvent(Buffer.from(payload.replace('cus_9', 'cus_8')), sign(payload))).toThrow();
    const other = event('invoice.paid');
    expect(gateway.customerOfEvent(Buffer.from(other), sign(other))).toBeNull();
  });

  it('choisit l’abonnement en vigueur et comprend les deux façons d’annuler', () => {
    const row = (status: string, plan: string, extra: object = {}) =>
      ({ status, cancel_at: null, cancel_at_period_end: false, items: { data: [{ current_period_end: 1_800_000_000, price: { metadata: { plan } } }] }, ...extra }) as unknown as Stripe.Subscription;
    const end = new Date(1_800_000_000_000);
    expect(presentSubscription([row('incomplete_expired', 'premium'), row('active', 'standard')])).toEqual({ status: 'active', plan: 'standard', renewsAt: end, endsAt: null });
    expect(presentSubscription([row('active', 'autre', { cancel_at_period_end: true })])).toMatchObject({ plan: null, endsAt: end });
    expect(presentSubscription([row('active', 'standard', { cancel_at: 1_790_000_000 })])!.endsAt).toEqual(new Date(1_790_000_000_000));
    expect(presentSubscription([])).toBeNull();
  });

  it('refuse une vraie clé hors production', () => {
    expect(() => readConfig({ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'x' })).toThrow('clé de test obligatoire');
    expect(() => readConfig({ STRIPE_SECRET_KEY: 'sk_test_x' })).toThrow('STRIPE_WEBHOOK_SECRET');
  });
});
