import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from '../db/client.ts';
import { clients, treatmentNotes, users } from '../db/schema.ts';
import { NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';

export const noteInputSchema = z.object({ text: z.string().trim().min(1, m('La note est vide')).max(10_000) });

const cipherContext = (noteId: string) => `treatment_notes.content:${noteId}`;

/** Notes de soin. On ajoute, on ne modifie jamais : une correction est une nouvelle note. */
export class NotesService {
  private readonly db: Db;
  private readonly cipher: FieldCipher;

  constructor(db: Db, cipher: FieldCipher) {
    this.db = db;
    this.cipher = cipher;
  }

  /** Plus récente d'abord. La lecture est couverte par l'entrée « a consulté » du dossier, où elles s'affichent. */
  async list(actor: CenterActor, clientId: string) {
    await this.requireClient(this.db, actor, clientId);
    const rows = await this.db
      .select({ id: treatmentNotes.id, createdAt: treatmentNotes.createdAt, content: treatmentNotes.contentEncrypted, firstName: users.firstName, lastName: users.lastName })
      .from(treatmentNotes)
      .innerJoin(users, eq(users.id, treatmentNotes.authorId))
      .where(and(eq(treatmentNotes.clientId, clientId), eq(treatmentNotes.centerId, actor.center.id)))
      .orderBy(desc(treatmentNotes.createdAt));
    return rows.map(({ id, createdAt, content, firstName, lastName }) => ({
      id,
      createdAt,
      author: `${firstName} ${lastName}`.trim(),
      text: this.cipher.decrypt(content, cipherContext(id)),
    }));
  }

  /** L'auteur est toujours la personne connectée. */
  async add(actor: CenterActor, clientId: string, text: string): Promise<void> {
    const id = crypto.randomUUID();
    await this.db.transaction(async (tx) => {
      await this.requireClient(tx, actor, clientId);
      await tx.insert(treatmentNotes).values({ id, centerId: actor.center.id, clientId, authorId: actor.id, contentEncrypted: this.cipher.encrypt(text, cipherContext(id)) });
      await AuditService.record(tx, actor, 'add-note', 'client', clientId, actor.center.id);
    });
  }

  private async requireClient(db: Db, actor: CenterActor, id: string): Promise<void> {
    const rows = await db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, id), eq(clients.centerId, actor.center.id)));
    if (rows.length === 0) throw new NotFoundError('Client introuvable');
  }
}
