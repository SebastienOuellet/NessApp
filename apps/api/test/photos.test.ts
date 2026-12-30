import sharp from 'sharp';
import { beforeAll, expect, it } from 'vitest';
import { clientPhotos } from '../src/db/schema.ts';
import { EMMA, JULIE, MARC, setup } from './helpers.ts';

let t: Awaited<ReturnType<typeof setup>>;
let client: string;
let picture: Buffer;

const upload = (email: string, clientId: string, body: Buffer, type = 'image/jpeg') =>
  t.http.post(`/api/clients/${clientId}/photos`).set('Authorization', `Bearer ok:${email}`).set('Content-Type', type).send(body);
const list = async () => (await t.call('get', `/clients/${client}/photos`, JULIE)).body as { id: string; author: string; thumbnail: string }[];

beforeAll(async () => {
  t = await setup();
  client = (await t.clientsOf(JULIE))[0]!.id;
  // Photo de téléphone : couchée (orientation 6), avec une position GPS.
  picture = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: '#a66' } })
    .jpeg()
    .withExif({ IFD0: { Make: 'TelephoneSecret' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '45/1 30/1 0/1' } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
});

it('un employé ajoute une photo : redressée, réduite, sans données cachées, chiffrée', async () => {
  expect((await sharp(picture).metadata()).exif?.toString('latin1')).toContain('TelephoneSecret');
  const added = await upload(EMMA, client, picture);
  expect(added.status).toBe(201);
  const [photo] = await list();
  expect(photo).toMatchObject({ id: added.body.id, author: 'Emma Roy' });
  expect(photo!.thumbnail).toMatch(/^data:image\/jpeg;base64,/);

  const full = await t.call('get', `/photos/${photo!.id}`, EMMA);
  expect([full.status, full.headers['content-type'], full.headers['cache-control']]).toEqual([200, 'image/jpeg', 'no-store']);
  const meta = await sharp(full.body as Buffer).metadata();
  expect([meta.width, meta.height, meta.exif, meta.orientation]).toEqual([1000, 2000, undefined, undefined]);

  const [row] = await t.db.select().from(clientPhotos);
  for (const stored of [row!.contentEncrypted, row!.thumbnailEncrypted]) await expect(sharp(stored).metadata()).rejects.toThrow();
  // Une photo déplacée dans la base vers une autre est refusée.
  expect(() => t.cipher.decryptBytes(row!.contentEncrypted, 'client_photos.full:autre')).toThrow();

  const actions = ((await t.call('get', `/journal?dossier=${client}`, JULIE)).body as { action: string }[]).map((e) => e.action);
  expect(actions).toEqual(expect.arrayContaining(['add-photo', 'read-photo']));
});

it('refuse ce qui n’est pas une photo', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
  for (const [body, type] of [[Buffer.from('bonjour'), 'image/jpeg'], [svg, 'image/svg+xml'], [svg, 'image/png'], [picture.subarray(0, 60), 'image/jpeg'], [picture, 'text/plain']] as const)
    expect((await upload(JULIE, client, body, type)).status).toBe(422);
  expect((await upload(JULIE, client, Buffer.alloc(21 * 1024 * 1024))).status).toBe(413);
  expect(await list()).toHaveLength(1);
});

it('isolation : un autre centre ne voit, n’ajoute et ne supprime rien', async () => {
  const [photo] = await list();
  expect((await t.call('get', `/clients/${client}/photos`, MARC)).status).toBe(404);
  expect((await upload(MARC, client, picture)).status).toBe(404);
  expect((await t.call('get', `/photos/${photo!.id}`, MARC)).status).toBe(404);
  expect((await t.call('delete', `/photos/${photo!.id}`, MARC)).status).toBe(404);
  expect(await list()).toHaveLength(1);
});

it('seul le responsable supprime', async () => {
  const [photo] = await list();
  expect((await t.call('delete', `/photos/${photo!.id}`, EMMA)).status).toBe(403);
  expect((await t.call('delete', `/photos/${photo!.id}`, JULIE)).status).toBe(204);
  expect(await list()).toEqual([]);
  expect((await t.call('get', `/photos/${photo!.id}`, JULIE)).status).toBe(404);
});
