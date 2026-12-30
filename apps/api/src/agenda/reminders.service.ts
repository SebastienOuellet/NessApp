import { and, eq, gt, isNotNull, isNull, lte } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { appointments, centers, clients } from '../db/schema.ts';
import { OutboxService } from '../mail/outbox.service.ts';
import { appointmentEmail, type AppointmentEmailKind } from '../mail/templates.ts';
import { dueForms } from './appointment-forms.service.ts';

const HOUR = 3_600_000;
/** Le rappel part 24 heures avant. */
const REMINDER_HOURS = 24;

/** Réservé à moins de 36 heures : la confirmation vient d'arriver, un rappel de plus dérangerait. */
export const needsReminder = (startsAt: Date, now: Date): boolean => startsAt.getTime() - now.getTime() > 36 * HOUR;

type AppointmentRow = typeof appointments.$inferSelect;

/** Écrit au client, s'il a un courriel et que le rendez-vous est à venir. À appeler dans la transaction qui change le rendez-vous. */
export async function notifyClient(tx: Db, kind: AppointmentEmailKind, appointment: AppointmentRow, now = new Date()): Promise<void> {
  if (appointment.startsAt <= now) return;
  const [row] = await tx
    .select({ client: clients, center: centers })
    .from(clients)
    .innerJoin(centers, eq(centers.id, clients.centerId))
    .where(eq(clients.id, appointment.clientId));
  if (!row?.client.email) return;
  const forms = kind === 'reminder' ? (await dueForms(tx, [appointment], now)).get(appointment.id)! : [];
  const { email, locale, firstName } = row.client;
  await OutboxService.enqueue(tx, `appointment:${appointment.id}:${kind}:${now.getTime()}`, {
    to: email,
    ...appointmentEmail(locale, kind, { firstName, center: row.center, startsAt: appointment.startsAt, formPending: forms.some((f) => f.pending) }),
  });
}

/** Rappel la veille de chaque rendez-vous. */
export class RemindersService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /** Sans danger à répéter. Retourne le nombre de rappels préparés. */
  async sendDue(now = new Date()): Promise<number> {
    const due = await this.db
      .select({ id: appointments.id })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(centers, eq(centers.id, appointments.centerId))
      .where(and(this.pending(now), eq(centers.status, 'active'), isNull(clients.archivedAt), isNotNull(clients.email)));
    let sent = 0;
    for (const { id } of due)
      try {
        await this.db.transaction(async (tx) => {
          // Réservation atomique : une seule instance envoie, et pas si le rendez-vous vient d'être annulé ou déplacé.
          const [row] = await tx
            .update(appointments)
            .set({ remindedAt: now })
            .where(and(eq(appointments.id, id), this.pending(now)))
            .returning();
          if (!row) return;
          await notifyClient(tx, 'reminder', row, now);
          sent++;
        });
      } catch (e) {
        console.error('Rappel du rendez-vous', id, e);
      }
    return sent;
  }

  private pending(now: Date) {
    return and(
      eq(appointments.status, 'booked'),
      isNull(appointments.remindedAt),
      gt(appointments.startsAt, now),
      lte(appointments.startsAt, new Date(now.getTime() + REMINDER_HOURS * HOUR)),
    );
  }
}
