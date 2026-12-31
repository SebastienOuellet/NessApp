import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { FormDefinition } from '@nessapp/domain';
import { formResponses, formVersions, outboxEmails } from '../src/db/schema.ts';
import { ADMIN, EMMA, JULIE, MARC, setup } from './helpers.ts';

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgo=';

let t: Awaited<ReturnType<typeof setup>>;
let clientId: string;
let templateId: string;
let definition: FormDefinition;

const formsOf = async () => (await t.call('get', `/clients/${clientId}/formulaires`, JULIE)).body;
const waxing = async () => (await formsOf()).find((f: { templateId: string }) => f.templateId === templateId);
/** Envoie le formulaire et retourne le jeton du lien. */
const send = async () => ((await t.call('post', `/clients/${clientId}/formulaires`, JULIE, { templateId })).body.url as string).split('#')[1]!;
const open = (token: string) => t.http.post('/api/public/formulaire/ouvrir').send({ token });
const submit = (token: string, versionId: string, answers: object, signature = SIGNATURE) =>
  t.http.post('/api/public/formulaire/envoyer').send({ token, versionId, locale: 'en', answers, signature });
const publish = async (change: (d: FormDefinition) => FormDefinition, requiresRefill: boolean) => {
  await t.call('put', `/admin/formulaires/${templateId}/brouillon`, ADMIN, { definition: change(definition) });
  return t.call('post', `/admin/formulaires/${templateId}/publier`, ADMIN, { requiresRefill });
};
const renamed = (fr: string) => (d: FormDefinition) => ({ sections: d.sections.map((s) => ({ ...s, title: { fr, en: `${fr} EN` } })) });

beforeAll(async () => {
  t = await setup();
  clientId = (await t.clientsOf(JULIE)).find((c) => c.firstName === 'Mélanie')!.id;
  const list = (await t.call('get', '/admin/formulaires', ADMIN)).body;
  templateId = list.find((f: { nameFr: string }) => f.nameFr === 'Épilation').id;
  definition = (await t.call('get', `/admin/formulaires/${templateId}`, ADMIN)).body.versions[0].definition;
});

describe('un formulaire change', () => {
  let first: string;

  it('rempli par le lien, chiffré en base, relu par le centre', async () => {
    expect((await waxing()).reason).toBe('never');
    const token = await send();
    const opened = (await open(token)).body;
    expect(opened).toMatchObject({ firstName: 'Mélanie', centerName: 'Esthétique Lilas' });
    expect((await submit(token, opened.versionId, { retinol: true, remarques: 'Peau très sensible' })).status).toBe(204);

    const state = await waxing();
    expect(state).toMatchObject({ reason: null, pendingUntil: null, responses: [{ version: 1 }] });
    first = state.responses[0].id;
    expect(JSON.stringify(await t.db.select().from(formResponses))).not.toContain('sensible');
    expect((await t.call('get', `/formulaires-remplis/${first}`, JULIE)).body).toMatchObject({ locale: 'en', answers: { retinol: true, remarques: 'Peau très sensible' }, signature: SIGNATURE });
  });

  it('correction de texte : la réponse signée reste valide', async () => {
    expect((await publish(renamed('Votre peau (corrigé)'), false)).status).toBe(204);
    expect((await waxing()).reason).toBeNull();
  });

  it('vrai changement : à remplir à nouveau, et l’ancienne réponse garde ses questions', async () => {
    expect((await publish(renamed('Nouvelles questions'), true)).status).toBe(204);
    const state = await waxing();
    expect([state.reason, state.responses.length]).toEqual(['changed', 1]);
    const old = (await t.call('get', `/formulaires-remplis/${first}`, JULIE)).body;
    expect([old.version, old.definition.sections[0].title.fr]).toEqual([1, 'Votre peau']);

    const token = await send();
    const opened = (await open(token)).body;
    expect(opened.definition.sections[0].title.fr).toBe('Nouvelles questions');
    await submit(token, opened.versionId, { retinol: false });
    expect((await waxing()).responses.map((r: { version: number }) => r.version)).toEqual([3, 1]);
    expect((await waxing()).reason).toBeNull();
  });

  it('publié pendant qu’un client remplit : sa réponse est acceptée, puis la nouvelle version est demandée', async () => {
    const token = await send();
    const opened = (await open(token)).body;
    await publish(renamed('Encore nouveau'), true);
    expect((await submit(token, opened.versionId, { retinol: false })).status).toBe(204);
    expect((await waxing()).reason).toBe('changed');
  });

  it('la base elle-même refuse de toucher à une version publiée', async () => {
    const mine = eq(formVersions.templateId, templateId);
    await expect(t.db.update(formVersions).set({ definition: { sections: [] } }).where(mine)).rejects.toThrow();
    await expect(t.db.delete(formVersions).where(mine)).rejects.toThrow();
  });

  it('un brouillon invalide ne se publie pas', async () => {
    const res = await publish((d) => ({ sections: [...d.sections, ...d.sections] }), true);
    expect([res.status, res.body.error]).toEqual([422, expect.stringContaining('utilisé deux fois')]);
  });
});

describe('lien du client', () => {
  it('réponses incomplètes ou signature absente : refusées, le lien reste bon', async () => {
    const token = await send();
    const { versionId } = (await open(token)).body;
    expect((await submit(token, versionId, {})).body.code).toBe('form-invalid');
    expect((await submit(token, versionId, { retinol: true }, 'data:image/svg+xml;base64,AAAA')).status).toBe(400);
    expect((await submit(token, versionId, { retinol: true })).status).toBe(204);
  });

  it('un double envoi ne crée qu’une réponse', async () => {
    const before = (await waxing()).responses.length;
    const token = await send();
    const { versionId } = (await open(token)).body;
    const results = await Promise.all([1, 2].map(() => submit(token, versionId, { retinol: true })));
    expect(results.map((r) => r.status).sort()).toEqual([204, 422]);
    expect((await waxing()).responses).toHaveLength(before + 1);
    // Au journal du centre, une fois par envoi réussi, sans utilisateur : c'est le client qui l'a rempli.
    const filled = async (email: string) => (await t.call('get', '/journal', email)).body.filter((e: { action: string }) => e.action === 'fill-form');
    const entries = await filled(JULIE);
    expect(entries).toHaveLength((await t.db.select().from(formResponses)).length);
    expect(entries[0]).toMatchObject({ actor: null, label: 'Mélanie Gagnon', support: false });
    expect(await filled(MARC)).toEqual([]);
    expect((await open(token)).body.code).toBe('form-completed');
  });

  it('un nouveau lien annule le précédent ; un jeton inventé ne donne rien', async () => {
    const old = await send();
    await send();
    expect((await open(old)).body.code).toBe('form-expired');
    expect((await open('x'.repeat(43))).body.code).toBe('form-expired');
  });

  it('le jeton disparaît de la base après l’envoi du courriel, qui ne nomme pas le soin', async () => {
    const token = await send();
    await t.outbox.flush(100);
    const email = t.sent.find((e) => e.text.includes(token))!;
    expect(email.subject + email.text).not.toMatch(/pilation/);
    expect(JSON.stringify(await t.db.select().from(outboxEmails))).not.toContain(token);
  });
});

it('isolation et droits', async () => {
  const id = (await waxing()).responses[0].id;
  expect((await t.call('get', `/formulaires-remplis/${id}`, MARC)).status).toBe(404);
  expect((await t.call('get', `/clients/${clientId}/formulaires`, MARC)).status).toBe(404);
  expect((await t.call('post', `/clients/${clientId}/formulaires`, MARC, { templateId })).status).toBe(404);
  expect((await t.call('get', `/formulaires-remplis/${id}`, EMMA)).status).toBe(200);
  expect((await t.call('post', `/clients/${clientId}/formulaires`, EMMA, { templateId })).status).toBe(403);
  expect((await t.call('get', '/admin/formulaires', JULIE)).status).toBe(403);
});
