import { and, asc, eq, isNull, lt, lte } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { outboxEmails } from '../db/schema.ts';
import type { Email, Mailer } from './mailer.ts';

/** Au-delà, le courriel reste en erreur pour qu'un humain regarde. */
const MAX_ATTEMPTS = 5;

export class OutboxService {
  private readonly db: Db;
  private readonly mailer: Mailer;

  constructor(db: Db, mailer: Mailer) {
    this.db = db;
    this.mailer = mailer;
  }

  /** À appeler DANS la transaction métier : l'action et son courriel existent ensemble, ou pas du tout. */
  static async enqueue(tx: Db, dedupeKey: string, email: Email, sendAfter = new Date()): Promise<void> {
    await tx.insert(outboxEmails).values({ dedupeKey, ...email, sendAfter }).onConflictDoNothing({ target: outboxEmails.dedupeKey });
  }

  /** Envoie ce qui est dû ; un échec est réessayé au prochain passage. */
  async flush(limit = 20): Promise<{ sent: number; failed: number }> {
    const result = { sent: 0, failed: 0 };
    const due = await this.db
      .select()
      .from(outboxEmails)
      .where(and(isNull(outboxEmails.sentAt), lte(outboxEmails.sendAfter, new Date()), lt(outboxEmails.attempts, MAX_ATTEMPTS)))
      .orderBy(asc(outboxEmails.sendAfter))
      .limit(limit);
    for (const email of due) {
      // Réservation atomique : pendant un déploiement, deux instances tournent en même temps ; une seule envoie.
      const claimed = await this.db
        .update(outboxEmails)
        .set({ attempts: email.attempts + 1 })
        .where(and(eq(outboxEmails.id, email.id), eq(outboxEmails.attempts, email.attempts), isNull(outboxEmails.sentAt)))
        .returning({ id: outboxEmails.id });
      if (claimed.length === 0) continue;
      try {
        await this.mailer.send(email);
        // Le contenu ne sert plus, et peut porter un lien d'accès personnel : on garde seulement la trace de l'envoi.
        await this.db.update(outboxEmails).set({ sentAt: new Date(), lastError: null, text: '', html: '' }).where(eq(outboxEmails.id, email.id));
        result.sent++;
      } catch (e) {
        const lastError = (e instanceof Error ? e.message : String(e)).slice(0, 500);
        await this.db.update(outboxEmails).set({ lastError }).where(eq(outboxEmails.id, email.id));
        result.failed++;
      }
    }
    return result;
  }
}
