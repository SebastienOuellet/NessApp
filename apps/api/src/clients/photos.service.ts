import { and, desc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { AuditService } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from '../db/client.ts';
import { clientPhotos, clients, users } from '../db/schema.ts';
import { BusinessRuleError, NotFoundError } from '../errors.ts';

/** Taille maximale d'un envoi. */
export const PHOTO_LIMIT = '20mb';
const FORMATS: readonly string[] = ['jpeg', 'png', 'webp'];
const MAX_PIXELS = 100_000_000;

const cipherContext = (id: string, size: 'full' | 'thumbnail') => `client_photos.${size}:${id}`;

/** Photos d'un dossier, chiffrées dans la base : elles suivent ses transactions, ses sauvegardes et son isolation. */
export class PhotosService {
  private readonly db: Db;
  private readonly cipher: FieldCipher;

  constructor(db: Db, cipher: FieldCipher) {
    this.db = db;
    this.cipher = cipher;
  }

  /** Plus récente d'abord, en vignettes. La lecture est couverte par l'entrée « a consulté » du dossier. */
  async list(actor: CenterActor, clientId: string) {
    await this.requireClient(this.db, actor, clientId);
    const rows = await this.db
      .select({ id: clientPhotos.id, createdAt: clientPhotos.createdAt, thumbnail: clientPhotos.thumbnailEncrypted, firstName: users.firstName, lastName: users.lastName })
      .from(clientPhotos)
      .innerJoin(users, eq(users.id, clientPhotos.authorId))
      .where(and(eq(clientPhotos.clientId, clientId), eq(clientPhotos.centerId, actor.center.id)))
      .orderBy(desc(clientPhotos.createdAt));
    return rows.map(({ id, createdAt, thumbnail, firstName, lastName }) => ({
      id,
      createdAt,
      author: `${firstName} ${lastName}`.trim(),
      thumbnail: `data:image/jpeg;base64,${this.cipher.decryptBytes(thumbnail, cipherContext(id, 'thumbnail')).toString('base64')}`,
    }));
  }

  /** Photo complète (JPEG). Chaque ouverture est au journal. */
  async read(actor: CenterActor, id: string): Promise<Buffer> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.select({ clientId: clientPhotos.clientId, content: clientPhotos.contentEncrypted }).from(clientPhotos).where(this.scope(actor, id));
      if (!row) throw new NotFoundError('Photo introuvable');
      await AuditService.record(tx, actor, 'read-photo', 'client', row.clientId, actor.center.id);
      return this.cipher.decryptBytes(row.content, cipherContext(id, 'full'));
    });
  }

  async add(actor: CenterActor, clientId: string, upload: unknown): Promise<{ id: string }> {
    await this.requireClient(this.db, actor, clientId);
    const { full, thumbnail } = await normalize(upload);
    const id = crypto.randomUUID();
    await this.db.transaction(async (tx) => {
      await this.requireClient(tx, actor, clientId);
      await tx.insert(clientPhotos).values({
        id,
        centerId: actor.center.id,
        clientId,
        authorId: actor.id,
        contentEncrypted: this.cipher.encryptBytes(full, cipherContext(id, 'full')),
        thumbnailEncrypted: this.cipher.encryptBytes(thumbnail, cipherContext(id, 'thumbnail')),
      });
      await AuditService.record(tx, actor, 'add-photo', 'client', clientId, actor.center.id);
    });
    return { id };
  }

  /** Définitif : photo prise par erreur, ou client qui retire son accord. */
  async remove(actor: CenterActor, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.delete(clientPhotos).where(this.scope(actor, id)).returning({ clientId: clientPhotos.clientId });
      if (!row) throw new NotFoundError('Photo introuvable');
      await AuditService.record(tx, actor, 'delete-photo', 'client', row.clientId, actor.center.id);
    });
  }

  private scope(actor: CenterActor, id: string) {
    return and(eq(clientPhotos.id, id), eq(clientPhotos.centerId, actor.center.id));
  }

  private async requireClient(db: Db, actor: CenterActor, id: string): Promise<void> {
    const rows = await db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, id), eq(clients.centerId, actor.center.id)));
    if (rows.length === 0) throw new NotFoundError('Client introuvable');
  }
}

/** Redresse, réduit et réencode : la position GPS et les autres données cachées du téléphone disparaissent. */
async function normalize(upload: unknown): Promise<{ full: Buffer; thumbnail: Buffer }> {
  try {
    if (!Buffer.isBuffer(upload)) throw new Error('aucune image');
    const image = sharp(upload, { limitInputPixels: MAX_PIXELS });
    if (!FORMATS.includes((await image.metadata()).format)) throw new Error('format');
    const resized = (side: number, quality: number) =>
      image.clone().rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality }).toBuffer();
    return { full: await resized(2000, 82), thumbnail: await resized(320, 70) };
  } catch {
    throw new BusinessRuleError('Cette image ne peut pas être lue. Utilisez une photo JPEG, PNG ou WebP.');
  }
}
