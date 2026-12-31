import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, toInstant, toLocalTime } from '@nessapp/domain';
import { appointments, formResponses, outboxEmails, treatmentNotes } from '../src/db/schema.ts';
import { ADMIN, EMMA, JULIE, MARC, setup } from './helpers.ts';

const QC = 'America/Toronto';
const SIGNATURE = 'data:image/png;base64,iVBORw0KGgo=';
const day = (n: number) => addDays(toLocalTime(new Date(), QC).date, n);
const at = (n: number, time = '09:00') => toInstant({ date: day(n), time }, QC)!;

let t: Awaited<ReturnType<typeof setup>>;
let clientId: string;
let peel: { id: string; imposedTemplateIds: string[] };
let emma: string;
let massage: string;

const book = (date: string, time: string, extra: object = {}, email = JULIE) =>
  t.call('post', '/rendez-vous', email, { clientId, serviceId: peel.id, employeeId: emma, date, time, durationMinutes: 60, ...extra });
const appointment = async (id: string) => (await t.call('get', `/rendez-vous/${id}`, JULIE)).body;
const requestEmails = async () => (await t.db.select().from(outboxEmails)).filter((e) => e.dedupeKey.startsWith('form-request:'));
const tokensOf = (text: string) => [...text.matchAll(/#([\w-]+)/g)].map((x) => x[1]!);
/** Remplit les liens d'un courriel. */
async function fill(text: string) {
  for (const token of tokensOf(text)) {
    const { versionId } = (await t.http.post('/api/public/formulaire/ouvrir').send({ token })).body;
    const answers = { allergies: false, medicaments: false, soleil: 'rare', accord: true, retinol: false };
    expect((await t.http.post('/api/public/formulaire/envoyer').send({ token, versionId, locale: 'fr', answers, signature: SIGNATURE })).status).toBe(204);
  }
}

beforeAll(async () => {
  t = await setup();
  // Seulement les rendez-vous créés ici.
  await t.db.delete(appointments);
  clientId = (await t.clientsOf(JULIE)).find((c) => c.firstName === 'Mélanie')!.id;
  peel = (await t.call('get', '/services', JULIE)).body.find((s: { name: { fr: string } }) => s.name.fr === 'Peeling chimique');
  emma = await t.userId(JULIE, EMMA);
  massage = (await t.call('get', '/services/types', JULIE)).body.find((x: { name: { fr: string } }) => x.name.fr === 'Massage').id;
});

describe('formulaires envoyés tout seuls', () => {
  it('rendez-vous lointain : rien tout de suite, puis un seul courriel la semaine d’avant', async () => {
    const { id } = (await book(day(30), '09:00')).body;
    expect(await requestEmails()).toHaveLength(0);
    expect((await appointment(id)).missingForms).toMatchObject([{ name: { fr: 'Peeling chimique' }, pending: false }]);

    expect(await t.appointmentForms.sendDue(at(22))).toBe(0);
    const passes = await Promise.all([t.appointmentForms.sendDue(at(24)), t.appointmentForms.sendDue(at(24))]);
    expect(passes.sort()).toEqual([0, 1]);
    expect(await t.appointmentForms.sendDue(at(25))).toBe(0);
    await t.db.delete(appointments);
    await t.db.delete(outboxEmails);
  });

  it('rendez-vous proche : envoyé à la réservation ; signé, il ne repart plus ; changé, il repart seul', async () => {
    // Le lien de l'essai précédent est encore valide : on repart avec un autre client.
    clientId = (await t.clientsOf(JULIE)).find((c) => c.firstName === 'Sofia')!.id;
    const { id } = (await book(day(3), '09:00')).body;
    const [email] = await requestEmails();
    expect(await requestEmails()).toHaveLength(1);
    expect((await appointment(id)).missingForms).toMatchObject([{ pending: true }]);
    await fill(email!.text);
    expect((await appointment(id)).missingForms).toEqual([]);
    expect(await t.appointmentForms.sendDue()).toBe(0);

    const template = (await t.call('get', `/admin/formulaires/${peel.imposedTemplateIds[0]}`, ADMIN)).body;
    const definition = { sections: template.versions[0].definition.sections.map((s: object) => ({ ...s, title: { fr: 'Nouveau', en: 'New' } })) };
    await t.call('put', `/admin/formulaires/${template.id}/brouillon`, ADMIN, { definition });
    await t.call('post', `/admin/formulaires/${template.id}/publier`, ADMIN, { requiresRefill: true });
    expect(await t.appointmentForms.sendDue()).toBe(1);
    await fill((await requestEmails()).find((e) => e.id !== email!.id)!.text);
    expect(await t.appointmentForms.sendDue()).toBe(0);
    expect(await t.db.select().from(formResponses)).toHaveLength(2);
  });

  it('à chaque rendez-vous : le suivant attend la fin du premier, puis redemande', async () => {
    const { id } = (await book(day(5), '09:00')).body;
    expect((await appointment(id)).missingForms).toMatchObject([{ pending: false }]);
    expect(await t.appointmentForms.sendDue()).toBe(0);
    expect(await t.appointmentForms.sendDue(at(3, '12:00'))).toBe(1);
  });

  it('annulé, client archivé ou centre suspendu : aucun envoi', async () => {
    clientId = (await t.clientsOf(JULIE)).find((c) => c.firstName === 'Éloïse')!.id;
    const { id } = (await book(day(20), '09:00')).body;
    const soon = at(18);
    const centerId = (await t.call('get', '/admin/centres', ADMIN)).body.find((c: { name: string }) => c.name === 'Esthétique Lilas').id;
    await t.call('patch', `/admin/centres/${centerId}`, ADMIN, { status: 'suspended' });
    expect(await t.appointmentForms.sendDue(soon)).toBe(0);
    await t.call('patch', `/admin/centres/${centerId}`, ADMIN, { status: 'active' });
    await t.call('put', `/clients/${clientId}/archive`, JULIE, { archived: true });
    expect(await t.appointmentForms.sendDue(soon)).toBe(0);
    await t.call('put', `/clients/${clientId}/archive`, JULIE, { archived: false });
    await t.call('patch', `/rendez-vous/${id}`, JULIE, { status: 'cancelled' });
    expect(await t.appointmentForms.sendDue(soon)).toBe(0);
    await t.call('patch', `/rendez-vous/${id}`, JULIE, { status: 'booked' });
    expect(await t.appointmentForms.sendDue(soon)).toBe(1);
  });

  it('deux formulaires exigés : un seul courriel, deux liens', async () => {
    const templateIds = (await t.call('get', '/services/formulaires', JULIE)).body.map((f: { id: string }) => f.id);
    const { id: serviceId } = (await t.call('post', '/services', JULIE, { treatmentId: massage, nameFr: 'Forfait', durationMinutes: 30, templateIds })).body;
    const input = { firstName: 'Ana', lastName: 'Silva', email: 'ana@exemple.test', locale: 'en' };
    const { id } = (await t.call('post', '/clients', JULIE, input)).body;
    await book(day(4), '13:00', { clientId: id, serviceId });
    const mine = (await requestEmails()).filter((e) => e.to === input.email);
    expect(mine).toHaveLength(1);
    expect(tokensOf(mine[0]!.text)).toHaveLength(2);
    expect(mine[0]!.subject).toBe('Forms to complete for Esthétique Lilas');
  });
});

describe('agenda', () => {
  it('à l’heure du centre, un jour à la fois', async () => {
    const { id } = (await book(day(40), '23:30', { durationMinutes: 45 })).body;
    const list = async (date: string) => (await t.call('get', `/rendez-vous?date=${date}`, EMMA)).body.map((a: { id: string }) => a.id);
    expect([await list(day(40)), await list(day(41))]).toEqual([[id], []]);
    expect(await appointment(id)).toMatchObject({ date: day(40), time: '23:30', endTime: '00:15', employee: { name: 'Emma Roy' } });
  });

  it('une semaine ou un mois à la fois', async () => {
    const ids = [(await book(day(80), '00:00')).body.id, (await book(day(86), '23:30', { durationMinutes: 30 })).body.id];
    await book(day(87), '00:00');
    const list = async (days: number, email = EMMA) => (await t.call('get', `/rendez-vous?date=${day(80)}&days=${days}`, email)).body;
    expect((await list(7)).map((a: { id: string }) => a.id)).toEqual(ids);
    expect(await list(42, MARC)).toEqual([]);
    expect((await t.call('get', `/rendez-vous?date=${day(80)}&days=400`, EMMA)).status).toBe(400);
  });

  it('refuse deux rendez-vous en même temps pour la même personne, même simultanés', async () => {
    const both = await Promise.all([book(day(41), '10:00'), book(day(41), '10:30')]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 422]);
    const kept = both.find((r) => r.status === 201)!.body.id;
    expect((await book(day(41), '11:30')).status).toBe(201);
    // Se déplacer sur sa propre plage n'est pas un conflit.
    const move = { clientId, serviceId: peel.id, employeeId: emma, date: day(41), time: '09:45', durationMinutes: 60 };
    expect((await t.call('put', `/rendez-vous/${kept}`, JULIE, move)).status).toBe(200);
    // Une place annulée puis reprise ne se rétablit pas par-dessus l'autre.
    await t.call('patch', `/rendez-vous/${kept}`, JULIE, { status: 'cancelled' });
    expect((await book(day(41), '10:00')).status).toBe(201);
    expect((await t.call('patch', `/rendez-vous/${kept}`, JULIE, { status: 'booked' })).body.code).toBe('slot-taken');
  });

  it('un soin archivé ne se réserve plus, mais garde ses rendez-vous', async () => {
    const { id: serviceId } = (await t.call('post', '/services', JULIE, { treatmentId: massage, nameFr: 'Ancien soin', durationMinutes: 30, templateIds: [] })).body;
    const { id } = (await book(day(42), '09:00', { serviceId })).body;
    await t.call('put', `/services/${serviceId}`, JULIE, { treatmentId: massage, nameFr: 'Ancien soin', durationMinutes: 30, templateIds: [], archived: true });
    expect((await book(day(42), '15:00', { serviceId })).status).toBe(404);
    expect((await appointment(id)).service.name).toEqual({ fr: 'Ancien soin', en: 'Ancien soin' });
  });
});

describe('types de soins', () => {
  type Treatment = { id: string; name: { fr: string; en: string }; templateIds: string[] };
  const types = async (path: string, email: string): Promise<Treatment[]> => (await t.call('get', path, email)).body;

  it('le super admin impose un formulaire, même aux rendez-vous déjà pris ; le centre ne peut pas l’enlever', async () => {
    const facial = (await types('/admin/soins', ADMIN)).find((x) => x.name.fr === 'Soin du visage')!;
    const waxing = (await types('/admin/soins', ADMIN)).find((x) => x.name.fr === 'Épilation à la cire')!.templateIds;
    const { id: serviceId } = (await t.call('post', '/services', JULIE, { treatmentId: facial.id, nameFr: 'Soin éclat', durationMinutes: 30, templateIds: [] })).body;
    const { id } = (await book(day(60), '09:00', { serviceId })).body;
    expect((await appointment(id)).missingForms).toEqual([]);

    const input = { nameFr: facial.name.fr, nameEn: facial.name.en, templateIds: waxing };
    expect((await t.call('put', `/admin/soins/${facial.id}`, ADMIN, input)).status).toBe(200);
    expect((await appointment(id)).missingForms).toMatchObject([{ templateId: waxing[0] }]);
    // Ajouté aussi par le centre : demandé une seule fois. Retiré par le centre : toujours exigé.
    for (const templateIds of [waxing, []]) {
      await t.call('put', `/services/${serviceId}`, JULIE, { treatmentId: facial.id, nameFr: 'Soin éclat', durationMinutes: 30, templateIds });
      expect((await appointment(id)).missingForms).toHaveLength(1);
    }

    await t.call('put', `/admin/soins/${facial.id}`, ADMIN, { ...input, templateIds: [], archived: true });
    expect((await types('/services/types', JULIE)).map((x) => x.id)).not.toContain(facial.id);
    const save = (method: 'post' | 'put', path: string) => t.call(method, path, JULIE, { treatmentId: facial.id, nameFr: 'x', durationMinutes: 30, templateIds: [] });
    expect([(await save('post', '/services')).status, (await save('put', `/services/${serviceId}`)).status]).toEqual([404, 200]);
  });

  it('un centre n’offre que les soins de la liste', async () => {
    const save = (extra: object) => t.call('post', '/services', JULIE, { nameFr: 'Soin maison', durationMinutes: 30, templateIds: [], ...extra });
    expect((await save({})).body.error).toBe('Choisissez un type de soin');
    expect((await save({ treatmentId: null })).status).toBe(400);
    expect((await save({ treatmentId: crypto.randomUUID() })).status).toBe(404);
  });

  it('réservés au super admin', async () => {
    const input = { nameFr: 'x', nameEn: 'x', templateIds: [] };
    for (const email of [JULIE, EMMA]) expect((await t.call('post', '/admin/soins', email, input)).status).toBe(403);
    expect((await t.call('get', '/services/types', EMMA)).status).toBe(403);
  });
});

describe('notes de soin', () => {
  it('un employé ajoute la sienne, chiffrée et signée de son nom, et la corrige pendant 60 minutes', async () => {
    expect((await t.call('post', `/clients/${clientId}/notes`, EMMA, { text: 'Rougeur au front', authorId: 'x' })).status).toBe(204);
    const notes = (await t.call('get', `/clients/${clientId}/notes`, JULIE)).body;
    expect(notes).toMatchObject([{ text: 'Rougeur au front', author: 'Emma Roy' }]);
    expect(JSON.stringify(await t.db.select().from(treatmentNotes))).not.toContain('Rougeur');
    expect(notes[0].editableUntil).toBeNull();

    const path = `/clients/${clientId}/notes/${notes[0].id}`;
    const edit = (email: string, text: string) => t.call('put', path, email, { text });
    const [mine] = (await t.call('get', `/clients/${clientId}/notes`, EMMA)).body;
    expect(Date.parse(mine.editableUntil) - Date.parse(mine.createdAt)).toBe(3_600_000);
    expect((await edit(EMMA, 'Rougeur au menton')).status).toBe(204);
    // Ni sa responsable, ni un autre centre, ni par le dossier d'un autre client.
    const other = (await t.clientsOf(JULIE)).find((c) => c.id !== clientId)!.id;
    expect([(await edit(JULIE, 'x')).status, (await edit(MARC, 'x')).status, (await t.call('put', `/clients/${other}/notes/${notes[0].id}`, EMMA, { text: 'x' })).status]).toEqual([403, 404, 404]);
    await t.db.update(treatmentNotes).set({ createdAt: new Date(Date.now() - 3_600_000) });
    expect((await edit(EMMA, 'Trop tard')).status).toBe(422);
    expect((await t.call('delete', path, EMMA)).status).toBe(404);
    const [final] = (await t.call('get', `/clients/${clientId}/notes`, EMMA)).body;
    expect(final).toMatchObject({ text: 'Rougeur au menton', editableUntil: null, editedAt: expect.any(String) });
    expect((await t.call('get', '/journal', JULIE)).body.filter((e: { action: string }) => e.action === 'edit-note')).toHaveLength(1);
  });
});

describe('isolation et droits', () => {
  it('un autre centre ne voit et n’utilise rien', async () => {
    const [row] = await t.db.select().from(appointments).where(eq(appointments.clientId, clientId));
    const statuses = await Promise.all([
      t.call('get', `/rendez-vous/${row!.id}`, MARC),
      t.call('patch', `/rendez-vous/${row!.id}`, MARC, { status: 'cancelled' }),
      t.call('put', `/services/${peel.id}`, MARC, { treatmentId: massage, nameFr: 'x', durationMinutes: 30, templateIds: [] }),
      t.call('get', `/clients/${clientId}/notes`, MARC),
      t.call('post', `/clients/${clientId}/notes`, MARC, { text: 'x' }),
      book(day(50), '09:00', {}, MARC),
    ]);
    expect(statuses.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect((await t.call('get', `/clients/${clientId}/rendez-vous`, MARC)).body).toEqual([]);
    // Son client à lui, mais le soin et la personne d'un autre centre.
    const mine = (await t.clientsOf(MARC))[0]!.id;
    const service = (await t.call('get', '/services', MARC)).body[0].id;
    expect((await book(day(50), '09:00', { clientId: mine }, MARC)).status).toBe(404);
    expect((await book(day(50), '09:00', { clientId: mine, serviceId: service }, MARC)).status).toBe(404);
  });

  it('un employé consulte l’agenda sans y toucher', async () => {
    expect((await book(day(51), '09:00', {}, EMMA)).status).toBe(403);
    expect((await t.call('post', '/services', EMMA, {})).status).toBe(403);
    const people = (await t.call('get', '/praticiens', EMMA)).body;
    expect(people).toHaveLength(2);
    expect(JSON.stringify(people)).not.toContain('@');
  });
});

describe('langue du personnel', () => {
  it('chacun garde la sienne, et les refus sont traduits', async () => {
    await t.call('put', '/me/langue', EMMA, { locale: 'en' });
    expect((await t.call('get', '/me', EMMA)).body.locale).toBe('en');
    expect((await t.call('get', '/me', JULIE)).body.locale).toBe('fr');
    const missing = `/clients/${crypto.randomUUID()}`;
    expect((await t.call('get', missing, EMMA).set('Accept-Language', 'en')).body.error).toBe('Client not found');
    expect((await t.call('get', missing, EMMA).set('Accept-Language', 'fr')).body.error).toBe('Client introuvable');
    // Un message technique de zod ne sort jamais.
    expect((await t.call('get', '/clients/x', JULIE)).body.error).toBe('Demande invalide');
  });

  it('le soutien ne change pas la langue de la personne', async () => {
    const { id } = (await t.call('post', '/admin/en-tant-que', ADMIN, { userId: emma, reason: 'Essai' })).body;
    await t.call('put', '/me/langue', ADMIN, { locale: 'fr' }, id);
    expect((await t.call('get', '/me', EMMA)).body.locale).toBe('en');
  });
});
