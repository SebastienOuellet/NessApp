import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { readConfig } from '../src/config.ts';
import { DEV_ENCRYPTION_KEY } from '../src/crypto/field-cipher.ts';
import { auditLog, clients } from '../src/db/schema.ts';
import { ADMIN, JULIE, setup } from './helpers.ts';

let t: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  t = await setup();
});

const lea = { firstName: ' Léa ', lastName: 'Bouchard', email: 'Lea@Exemple.test', phone: '', healthAlert: 'Allergie aux noix' };

describe('dossier client', () => {
  it('nettoie la saisie, chiffre la santé en base et la rend lisible au centre', async () => {
    const { body, status } = await t.call('post', '/clients', JULIE, lea);
    expect(status).toBe(201);
    expect(body).toMatchObject({ firstName: 'Léa', email: 'lea@exemple.test', phone: null, healthAlert: 'Allergie aux noix' });
    const [row] = await t.db.select().from(clients).where(eq(clients.id, body.id));
    expect(row!.healthAlertEncrypted).toMatch(/^v1\./);
    expect(JSON.stringify(row)).not.toContain('noix');
  });

  it('la liste cherche sans accents et ne donne aucun détail de santé', async () => {
    const { body } = await t.call('get', '/clients?q=COTE%20eloi', JULIE);
    expect(body.clients).toHaveLength(1);
    expect(body.clients[0]).toMatchObject({ firstName: 'Éloïse', hasHealthAlert: true });
    expect(JSON.stringify(body)).not.toContain('latex');
    expect((await t.call('get', '/clients?q=%25', JULIE)).body.clients).toEqual([]);
  });

  it('une valeur chiffrée copiée dans un autre dossier est refusée', async () => {
    const [a, b] = await t.db.select().from(clients).limit(2);
    const stored = t.cipher.encrypt('secret', `clients.health_alert:${a!.id}`);
    expect(t.cipher.decrypt(stored, `clients.health_alert:${a!.id}`)).toBe('secret');
    expect(() => t.cipher.decrypt(stored, `clients.health_alert:${b!.id}`)).toThrow();
  });

  it('archive et restaure', async () => {
    const id = (await t.clientsOf(JULIE))[0]!.id;
    await t.call('put', `/clients/${id}/archive`, JULIE, { archived: true });
    expect((await t.clientsOf(JULIE)).some((c) => c.id === id)).toBe(false);
    expect((await t.call('get', '/clients?archived=true', JULIE)).body.clients).toHaveLength(1);
    await t.call('put', `/clients/${id}/archive`, JULIE, { archived: false });
    expect((await t.clientsOf(JULIE)).some((c) => c.id === id)).toBe(true);
  });

  it('saisie invalide : 400 avec un message affichable', async () => {
    const res = await t.call('post', '/clients', JULIE, { ...lea, firstName: ' ' });
    expect([res.status, res.body.error]).toEqual([400, 'Prénom requis']);
    expect((await t.call('get', '/clients/pas-un-uuid', JULIE)).status).toBe(400);
  });
});

describe('équipe et centres', () => {
  const zoe = { firstName: 'Zoé', lastName: 'Morin', email: 'Zoe@lilas.test' };

  it("ajoute un employé, l'invite une seule fois, puis lui retire l'accès", async () => {
    const { body, status } = await t.call('post', '/equipe', JULIE, zoe);
    expect([status, body.role, body.email]).toEqual([201, 'employee', 'zoe@lilas.test']);
    await t.outbox.flush();
    await t.outbox.flush();
    expect(t.sent.map((e) => e.to)).toEqual(['zoe@lilas.test']);
    expect(t.sent[0]!.text).toContain('https://app.nessapp.test/connexion');

    expect((await t.call('get', '/me', zoe.email)).status).toBe(200);
    await t.call('patch', `/equipe/${body.id}`, JULIE, { disabled: true });
    expect((await t.call('get', '/me', zoe.email)).status).toBe(403);
  });

  it('refuse un courriel déjà utilisé, sans laisser de centre à moitié créé', async () => {
    expect((await t.call('post', '/equipe', JULIE, { ...zoe, email: JULIE })).status).toBe(422);
    const before = (await t.call('get', '/admin/centres', ADMIN)).body.length;
    expect((await t.call('post', '/admin/centres', ADMIN, { name: 'Doublon', owner: { ...zoe, email: JULIE } })).status).toBe(422);
    expect((await t.call('get', '/admin/centres', ADMIN)).body).toHaveLength(before);
  });

  it("un responsable ne peut pas se retirer l'accès", async () => {
    const julie = await t.userId(JULIE, JULIE);
    expect((await t.call('patch', `/equipe/${julie}`, JULIE, { disabled: true })).status).toBe(404);
  });

  it('crée un centre et son responsable, qui voit une liste vide', async () => {
    const owner = { firstName: 'Nadia', lastName: 'Roy', email: 'nadia@neuf.test' };
    expect((await t.call('post', '/admin/centres', ADMIN, { name: 'Centre neuf', owner })).status).toBe(201);
    expect(await t.clientsOf(owner.email)).toEqual([]);
  });
});

it('le journal garde des identifiants, jamais de contenu', async () => {
  const rows = await t.db.select().from(auditLog);
  expect(rows.length).toBeGreaterThan(0);
  expect(JSON.stringify(rows)).not.toMatch(/Léa|noix|latex/);
});

describe('configuration', () => {
  const complete = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgres://x',
    APP_URL: 'https://app.nessapp.test',
    SMTP_HOST: 'smtp.test',
    DATA_ENCRYPTION_KEY: DEV_ENCRYPTION_KEY,
    FIREBASE_SERVICE_ACCOUNT: 'x',
  };

  it('la production refuse de démarrer sans Firebase ou avec la clé de développement', () => {
    expect(() => readConfig({ ...complete, FIREBASE_SERVICE_ACCOUNT: '' })).toThrow('FIREBASE_SERVICE_ACCOUNT manquant');
    expect(() => readConfig(complete)).toThrow('clé de développement');
  });

  it('un secret resté chiffré arrête tout avec une explication', () => {
    expect(() => readConfig({ DATA_ENCRYPTION_KEY: 'encrypted:abc' })).toThrow('clé dotenvx absente');
  });

  it("hors production, SMTP exige l'adresse de redirection", () => {
    expect(() => readConfig({ SMTP_HOST: 'smtp.test' })).toThrow('MAIL_REDIRECT_TO');
  });
});
