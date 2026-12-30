import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { centers, impersonations } from '../src/db/schema.ts';
import { ADMIN, EMMA, JULIE, MARC, setup } from './helpers.ts';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  t = await setup();
});

describe('connexion', () => {
  it('refuse sans jeton, avec un mauvais jeton, un courriel inconnu ou non vérifié', async () => {
    expect((await t.http.get('/api/me')).status).toBe(401);
    expect((await t.http.get('/api/me').set('Authorization', 'Bearer faux:x')).status).toBe(401);
    expect((await t.call('get', '/me', 'inconnu@exemple.test')).body.code).toBe('unknown-user');
    const unverified = await t.http.get('/api/me').set('Authorization', `Bearer non-verifie:${JULIE}`);
    expect([unverified.status, unverified.body.code]).toEqual([403, 'unverified-email']);
  });

  it('les comptes fictifs ne sont pas publiés hors développement', async () => {
    expect((await t.http.get('/api/dev/comptes')).status).toBe(401);
  });

  it('crée le super admin de SUPER_ADMIN_EMAILS à sa première connexion', async () => {
    expect((await t.call('get', '/me', 'fondateur@nessapp.test')).body).toMatchObject({ role: 'superadmin', center: null });
  });
});

describe('isolation entre les centres', () => {
  it('chacun voit seulement ses clients', async () => {
    expect((await t.clientsOf(JULIE)).map((c) => c.firstName).sort()).toEqual(['Mélanie', 'Sofia', 'Éloïse']);
    expect((await t.clientsOf(MARC)).map((c) => c.firstName).sort()).toEqual(['Catherine', 'David']);
  });

  it("le client d'un autre centre est introuvable : lecture, modification, archivage, journal", async () => {
    const id = (await t.clientsOf(MARC))[0]!.id;
    const input = { firstName: 'Pirate', lastName: 'Test' };
    expect((await t.call('get', `/clients/${id}`, JULIE)).status).toBe(404);
    expect((await t.call('put', `/clients/${id}`, JULIE, input)).status).toBe(404);
    expect((await t.call('put', `/clients/${id}/archive`, JULIE, { archived: true })).status).toBe(404);
    expect((await t.call('get', `/journal?dossier=${id}`, JULIE)).body).toEqual([]);
    expect((await t.call('get', `/clients/${id}`, MARC)).body.firstName).not.toBe('Pirate');
  });

  it("un centerId glissé dans la requête est ignoré", async () => {
    const [erable] = await t.db.select().from(centers).where(eq(centers.name, 'Spa de l’Érable'));
    const created = await t.call('post', '/clients', JULIE, { firstName: 'Test', lastName: 'Isolation', centerId: erable!.id });
    expect(created.status).toBe(201);
    expect((await t.clientsOf(MARC)).some((c) => c.id === created.body.id)).toBe(false);
    await t.call('put', `/clients/${created.body.id}/archive`, JULIE, { archived: true });
  });

  it("un responsable ne touche pas à l'équipe d'un autre centre", async () => {
    const emma = await t.userId(JULIE, EMMA);
    expect((await t.call('patch', `/equipe/${emma}`, MARC, { disabled: true })).status).toBe(404);
  });
});

describe('employé', () => {
  it('consulte les clients, mais ne modifie rien', async () => {
    const id = (await t.clientsOf(EMMA))[0]!.id;
    expect((await t.call('get', `/clients/${id}`, EMMA)).status).toBe(200);
    const input = { firstName: 'A', lastName: 'B' };
    const refused = await Promise.all([
      t.call('post', '/clients', EMMA, input),
      t.call('put', `/clients/${id}`, EMMA, input),
      t.call('put', `/clients/${id}/archive`, EMMA, { archived: true }),
      t.call('get', '/equipe', EMMA),
      t.call('get', '/journal', EMMA),
      t.call('get', '/admin/centres', EMMA),
    ]);
    expect(refused.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
  });
});

describe('super admin « en tant que »', () => {
  const open = async (userId: string) => (await t.call('post', '/admin/en-tant-que', ADMIN, { userId, reason: 'Bogue signalé' })).body.id as string;

  it('ne voit aucun dossier sans ouvrir une session', async () => {
    expect((await t.call('get', '/clients', ADMIN)).status).toBe(403);
  });

  it("agit comme l'utilisateur, avec ses droits, et le journal du centre le montre", async () => {
    const session = await open(await t.userId(JULIE, JULIE));
    const me = (await t.call('get', '/me', ADMIN, undefined, session)).body;
    expect(me).toMatchObject({ email: JULIE, role: 'owner', impersonator: { email: ADMIN } });
    const id = (await t.clientsOf(JULIE))[0]!.id;
    expect((await t.call('get', `/clients/${id}`, ADMIN, undefined, session)).status).toBe(200);
    // Pendant la session, il n'a plus ses pouvoirs de super admin.
    expect((await t.call('get', '/admin/centres', ADMIN, undefined, session)).status).toBe(403);
    const [last] = (await t.call('get', `/journal?dossier=${id}`, JULIE)).body;
    expect(last).toMatchObject({ action: 'read', actor: 'Julie Lavoie', support: true });
  });

  it("l'identifiant de session ne sert à personne d'autre", async () => {
    const session = await open(await t.userId(MARC, MARC));
    expect((await t.call('get', '/clients', EMMA, undefined, session)).body.code).toBe('impersonation-ended');
    expect((await t.call('get', '/clients', 'fondateur@nessapp.test', undefined, session)).body.code).toBe('impersonation-ended');
  });

  it('terminée ou expirée, la session ne vaut plus rien', async () => {
    const marc = await t.userId(MARC, MARC);
    const ended = await open(marc);
    expect((await t.call('delete', `/admin/en-tant-que/${ended}`, ADMIN)).status).toBe(204);
    expect((await t.call('get', '/me', ADMIN, undefined, ended)).body.code).toBe('impersonation-ended');
    const expired = await open(marc);
    await t.db.update(impersonations).set({ expiresAt: new Date(0) }).where(eq(impersonations.id, expired));
    expect((await t.call('get', '/me', ADMIN, undefined, expired)).body.code).toBe('impersonation-ended');
  });

  it('jamais vers un autre super admin, ni sans être super admin', async () => {
    const me = (await t.call('get', '/me', ADMIN)).body.id;
    expect((await t.call('post', '/admin/en-tant-que', ADMIN, { userId: me, reason: 'Essai' })).status).toBe(404);
    expect((await t.call('post', '/admin/en-tant-que', JULIE, { userId: me, reason: 'Essai' })).status).toBe(403);
  });
});

it('centre suspendu : ses utilisateurs sont bloqués, le soutien peut encore y entrer', async () => {
  const marc = await t.userId(MARC, MARC);
  const [erable] = await t.db.select().from(centers).where(eq(centers.name, 'Spa de l’Érable'));
  await t.call('patch', `/admin/centres/${erable!.id}`, ADMIN, { status: 'suspended' });
  expect((await t.call('get', '/me', MARC)).body.code).toBe('center-suspended');
  const session = (await t.call('post', '/admin/en-tant-que', ADMIN, { userId: marc, reason: 'Soutien' })).body.id;
  expect((await t.call('get', '/clients', ADMIN, undefined, session)).status).toBe(200);
  await t.call('patch', `/admin/centres/${erable!.id}`, ADMIN, { status: 'active' });
  expect((await t.call('get', '/me', MARC)).status).toBe(200);
});
