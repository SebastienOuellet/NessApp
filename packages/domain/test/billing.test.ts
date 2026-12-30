import { expect, it } from 'vitest';
import { currentPlan } from '../src/index.js';

it('essai, abonnement, paiement en retard, puis lecture seule', () => {
  const trialEndsAt = new Date('2027-01-10T00:00:00Z');
  const plan = (day: string, subscriptionStatus: string | null) => currentPlan({ plan: subscriptionStatus ? 'premium' : null, subscriptionStatus, trialEndsAt }, new Date(day));
  expect(plan('2027-01-05', null)).toBe('standard');
  expect(plan('2027-01-11', null)).toBeNull();
  expect(plan('2027-06-01', 'active')).toBe('premium');
  expect(plan('2027-06-01', 'past_due')).toBe('premium');
  for (const status of ['canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']) expect(plan('2027-06-01', status)).toBeNull();
  // Un paiement abandonné ne coupe pas l'essai en cours.
  expect(plan('2027-01-05', 'incomplete')).toBe('standard');
});
