import { and, desc, eq } from 'drizzle-orm';
import { noteEditableUntil } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from '../db/client.ts';
import { clients, treatmentNotes, users } from '../db/schema.ts';
import { BusinessRuleError, ForbiddenError, NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';

export const noteInputSchema = z.object({ text: z.string().trim().min(1, m('La note est vide')).max(10_000) });

const cipherContext = (noteId: string) => `treatment_notes.content:${noteId}`;

/** Notes de soin. L'auteur corrige la sienne pendant 60 minutes ; ensuite, une correction est une nouvelle note. */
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
      .select({ note: treatmentNotes, firstName: users.firstName, lastName: users.lastName })
      .from(treatmentNotes)
      .innerJoin(users, eq(users.id, treatmentNotes.authorId))
      .where(and(eq(treatmentNotes.clientId, clientId), eq(treatmentNotes.centerId, actor.center.id)))
      .orderBy(desc(treatmentNotes.createdAt));
    const now = new Date();
    return rows.map(({ note, firstName, lastName }) => ({
      id: note.id,
      createdAt: note.createdAt,
      editedAt: note.editedAt,
      /** Pour la personne connectée ; `null` = plus de changement possible. */
      editableUntil: noteEditableUntil(note, actor.id, now),
      author: `${firstName} ${lastName}`.trim(),
      text: this.cipher.decrypt(note.contentEncrypted, cipherContext(note.id)),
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

  async edit(actor: CenterActor, clientId: string, id: string, text: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [note] = await tx
        .select()
        .from(treatmentNotes)
        .where(and(eq(treatmentNotes.id, id), eq(treatmentNotes.clientId, clientId), eq(treatmentNotes.centerId, actor.center.id)))
        .for('update');
      if (!note) throw new NotFoundError('Note introuvable');
      if (note.authorId !== actor.id) throw new ForbiddenError('Seul l’auteur d’une note peut la modifier');
      const now = new Date();
      if (!noteEditableUntil(note, actor.id, now)) throw new BusinessRuleError('Cette note a plus de 60 minutes. Ajoutez-en une autre.');
      await tx.update(treatmentNotes).set({ contentEncrypted: this.cipher.encrypt(text, cipherContext(id)), editedAt: now }).where(eq(treatmentNotes.id, id));
      await AuditService.record(tx, actor, 'edit-note', 'client', clientId, actor.center.id);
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
