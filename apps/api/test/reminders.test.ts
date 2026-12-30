import { beforeAll, expect, it } from 'vitest';
import { addDays, toInstant, toLocalTime } from '@nessapp/domain';
import { appointments, centers, outboxEmails } from '../src/db/schema.ts';
import { EMMA, JULIE, setup } from './helpers.ts';

const QC = 'America/Toronto';
const day = (n: number) => addDays(toLocalTime(new Date(), QC).date, n);
const at = (n: number, time: string) => toInstant({ date: day(n), time }, QC)!;

let t: Awaited<ReturnType<typeof setup>>;
let base: object;

/** Courriels de rendez-vous préparés depuis le dernier appel. */
async function emails() {
  const rows = (await t.db.select().from(outboxEmails)).filter((e) => e.dedupeKey.startsWith('appointment:'));
  await t.db.delete(outboxEmails);
  return rows;
}

beforeAll(async () => {
  t = await setup();
  await t.db.delete(appointments);
  await t.call('put', '/centre', JULIE, { name: 'Esthétique Lilas', phone: '819 555-0100', address: '12, rue des Pins' });
  const services = (await t.call('get', '/services', JULIE)).body as { id: string; name: { fr: string } }[];
  base = {
    clientId: (await t.call('post', '/clients', JULIE, { firstName: 'Ana', lastName: 'Silva', email: 'ana@exemple.test', locale: 'en' })).body.id,
    serviceId: services.find((s) => s.name.fr === 'Peeling chimique')!.id,
    employeeId: await t.userId(JULIE, EMMA),
    durationMinutes: 60,
  };
});

const save = (id: string | null, date: string, time: string, extra: object = {}) =>
  t.call(id ? 'put' : 'post', id ? `/rendez-vous/${id}` : '/rendez-vous', JULIE, { ...base, date, time, ...extra });

it('confirmation, déplacement, annulation et rétablissement ; rien si l’heure ne change pas', async () => {
  const { id } = (await save(null, day(10), '14:30')).body;
  const [confirmation] = await emails();
  expect(confirmation).toMatchObject({ to: 'ana@exemple.test', subject: 'Your appointment is confirmed, Esthétique Lilas' });
  expect(confirmation!.text).toMatch(/2:30\sp\.m\..*12, rue des Pins, 819 555-0100/s);
  // Le soin n'est jamais nommé.
  expect(confirmation!.text + confirmation!.html).not.toMatch(/peel/i);

  await save(id, day(10), '14:30', { durationMinutes: 45 });
  expect(await emails()).toEqual([]);
  await save(id, day(11), '09:00');
  expect((await emails()).map((e) => e.subject)).toEqual(['Your appointment has been moved, Esthétique Lilas']);
  await t.call('patch', `/rendez-vous/${id}`, JULIE, { status: 'cancelled' });
  await t.call('patch', `/rendez-vous/${id}`, JULIE, { status: 'cancelled' });
  expect((await emails()).map((e) => e.subject)).toEqual(['Your appointment is cancelled, Esthétique Lilas']);
  await t.call('patch', `/rendez-vous/${id}`, JULIE, { status: 'booked' });
  expect(await emails()).toHaveLength(1);
});

it('un seul rappel, 24 heures avant, qui suit un déplacement', async () => {
  expect(await t.reminders.sendDue(at(10, '08:00'))).toBe(0);
  const passes = await Promise.all([t.reminders.sendDue(at(10, '10:00')), t.reminders.sendDue(at(10, '10:00'))]);
  expect(passes.sort()).toEqual([0, 1]);
  expect((await emails()).map((e) => e.subject)).toEqual(['Reminder of your appointment, Esthétique Lilas']);

  const [row] = await t.db.select().from(appointments);
  await save(row!.id, day(15), '09:00');
  await emails();
  expect(await t.reminders.sendDue(at(14, '10:00'))).toBe(1);
  expect(await t.reminders.sendDue(at(14, '11:00'))).toBe(0);
});

it('le rappel parle du formulaire encore à remplir', async () => {
  await save(null, day(6), '10:00');
  await emails();
  await t.reminders.sendDue(at(5, '12:00'));
  expect((await emails())[0]!.text).toContain('complete the health form');
});

it('pas de rappel : réservé la veille, annulé, ou centre suspendu', async () => {
  await t.db.delete(appointments);
  await save(null, day(1), '00:30');
  expect(await t.reminders.sendDue(new Date())).toBe(0);
  const { id } = (await save(null, day(20), '10:00')).body;
  await save(null, day(20), '15:00');
  await t.call('patch', `/rendez-vous/${id}`, JULIE, { status: 'cancelled' });
  await t.db.update(centers).set({ status: 'suspended' });
  expect(await t.reminders.sendDue(at(19, '16:00'))).toBe(0);
  await t.db.update(centers).set({ status: 'active' });
  expect(await t.reminders.sendDue(at(19, '16:00'))).toBe(1);
});

it('rendez-vous passé noté après coup : aucun courriel', async () => {
  await emails();
  expect((await save(null, day(-2), '10:00')).status).toBe(201);
  expect(await emails()).toEqual([]);
});
