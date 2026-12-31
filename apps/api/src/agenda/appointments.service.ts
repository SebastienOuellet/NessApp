import { and, asc, desc, eq, gt, gte, isNull, lt, ne } from 'drizzle-orm';
import { addDays, APPOINTMENT_STATUSES, toInstant, toLocalTime } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService, type AuditAction } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { Db } from '../db/client.ts';
import { appointments, clients, services, users } from '../db/schema.ts';
import { BusinessRuleError, NotFoundError } from '../errors.ts';
import { type AppointmentFormsService, dueForms } from './appointment-forms.service.ts';
import { needsReminder, notifyClient } from './reminders.service.ts';
import { durationSchema } from './services.service.ts';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** `days` : 1 pour un jour, 7 pour une semaine, 42 au plus pour un mois affiché en semaines complètes. */
export const agendaQuerySchema = z.object({ date: dateSchema, days: z.coerce.number().int().min(1).max(42).default(1) });
/** Date et heure du centre, jamais celles de l'ordinateur. */
export const appointmentInputSchema = z.object({
  clientId: z.uuid(),
  serviceId: z.uuid(),
  employeeId: z.uuid(),
  date: dateSchema,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  durationMinutes: durationSchema,
});
export const appointmentStatusSchema = z.object({ status: z.enum(APPOINTMENT_STATUSES) });

const STATUS_ACTIONS: Record<(typeof APPOINTMENT_STATUSES)[number], AuditAction> = {
  booked: 'restore-appointment',
  cancelled: 'cancel-appointment',
  'no-show': 'no-show',
};

/** Agenda d'un centre. */
export class AppointmentsService {
  private readonly db: Db;
  private readonly forms: AppointmentFormsService;

  constructor(db: Db, forms: AppointmentFormsService) {
    this.db = db;
    this.forms = forms;
  }

  async listDays(actor: CenterActor, { date, days }: z.output<typeof agendaQuerySchema>) {
    const { timeZone } = actor.center;
    const [from, to] = [toInstant({ date, time: '00:00' }, timeZone), toInstant({ date: addDays(date, days), time: '00:00' }, timeZone)];
    if (!from || !to) throw new BusinessRuleError('Cette date ou cette heure n’existe pas');
    return this.present(actor, await this.select(actor, gte(appointments.startsAt, from), lt(appointments.startsAt, to)).orderBy(asc(appointments.startsAt)));
  }

  async listForClient(actor: CenterActor, clientId: string) {
    return this.present(actor, await this.select(actor, eq(appointments.clientId, clientId)).orderBy(desc(appointments.startsAt)).limit(50));
  }

  async get(actor: CenterActor, id: string) {
    const [row] = await this.present(actor, await this.select(actor, eq(appointments.id, id)));
    if (!row) throw new NotFoundError('Rendez-vous introuvable');
    return row;
  }

  /** Crée (`id` nul) ou déplace. Les formulaires à remplir partent tout de suite si le rendez-vous est proche. */
  async save(actor: CenterActor, id: string | null, { date, time, durationMinutes, ...input }: z.output<typeof appointmentInputSchema>) {
    const startsAt = toInstant({ date, time }, actor.center.timeZone);
    if (!startsAt) throw new BusinessRuleError('Cette date ou cette heure n’existe pas');
    const columns = { ...input, startsAt, endsAt: new Date(startsAt.getTime() + durationMinutes * 60_000) };
    const saved = await this.db.transaction(async (tx) => {
      const [current] = id ? await tx.select().from(appointments).where(this.scope(actor, id)).for('update') : [];
      if (id && !current) throw new NotFoundError('Rendez-vous introuvable');
      await this.requireSameCenter(tx, actor, input, current?.serviceId);
      await this.requireFree(tx, input.employeeId, columns, id);
      const [row] = id
        ? await tx.update(appointments).set({ ...columns, status: 'booked' }).where(this.scope(actor, id)).returning()
        : await tx.insert(appointments).values({ centerId: actor.center.id, ...columns, ...this.reminder(startsAt) }).returning();
      await AuditService.record(tx, actor, id ? 'reschedule' : 'book', 'client', input.clientId, actor.center.id);
      const moved = current && current.startsAt.getTime() !== startsAt.getTime();
      if (moved) await tx.update(appointments).set(this.reminder(startsAt)).where(eq(appointments.id, row!.id));
      if (!current || current.status !== 'booked') await notifyClient(tx, 'booked', row!);
      else if (moved) await notifyClient(tx, 'moved', row!);
      return { id: row!.id };
    });
    await this.sendForms(saved.id);
    return saved;
  }

  async setStatus(actor: CenterActor, id: string, status: (typeof APPOINTMENT_STATUSES)[number]): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [current] = await tx.select().from(appointments).where(this.scope(actor, id)).for('update');
      if (!current) throw new NotFoundError('Rendez-vous introuvable');
      // La place a pu être prise pendant que le rendez-vous était annulé.
      if (status === 'booked') await this.requireFree(tx, current.employeeId, current, id);
      await tx
        .update(appointments)
        .set({ status, ...(status === 'booked' ? this.reminder(current.startsAt) : {}) })
        .where(eq(appointments.id, id));
      if (status === 'cancelled' && current.status === 'booked') await notifyClient(tx, 'cancelled', current);
      if (status === 'booked' && current.status === 'cancelled') await notifyClient(tx, 'booked', current);
      await AuditService.record(tx, actor, STATUS_ACTIONS[status], 'client', current.clientId, actor.center.id);
    });
    if (status === 'booked') await this.sendForms(id);
  }

  private reminder(startsAt: Date) {
    const now = new Date();
    return { remindedAt: needsReminder(startsAt, now) ? null : now };
  }

  /** Le rendez-vous est déjà enregistré : un envoi raté sera repris au prochain passage automatique. */
  private async sendForms(id: string): Promise<void> {
    await this.forms.sendDue(new Date(), id).catch((e) => console.error('Formulaires du rendez-vous', id, e));
  }

  private async requireSameCenter(tx: Db, actor: CenterActor, input: { clientId: string; serviceId: string; employeeId: string }, currentServiceId: string | undefined) {
    const center = actor.center.id;
    const [client] = await tx.select({ id: clients.id }).from(clients).where(and(eq(clients.id, input.clientId), eq(clients.centerId, center)));
    if (!client) throw new NotFoundError('Client introuvable');
    const [service] = await tx.select().from(services).where(and(eq(services.id, input.serviceId), eq(services.centerId, center)));
    // Un soin archivé reste permis pour un rendez-vous qui l'avait déjà.
    if (!service || (service.archivedAt && service.id !== currentServiceId)) throw new NotFoundError('Service introuvable');
    const [employee] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, input.employeeId), eq(users.centerId, center), isNull(users.disabledAt)));
    if (!employee) throw new NotFoundError('Employé introuvable');
  }

  private async requireFree(tx: Db, employeeId: string, slot: { startsAt: Date; endsAt: Date }, exceptId: string | null): Promise<void> {
    // Verrou : deux réservations simultanées pour la même personne passent l'une après l'autre.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, employeeId)).for('update');
    const [clash] = await tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.employeeId, employeeId),
          eq(appointments.status, 'booked'),
          lt(appointments.startsAt, slot.endsAt),
          gt(appointments.endsAt, slot.startsAt),
          exceptId ? ne(appointments.id, exceptId) : undefined,
        ),
      )
      .limit(1);
    if (clash) throw new BusinessRuleError('Cette personne a déjà un rendez-vous à ce moment', 'slot-taken');
  }

  private scope(actor: CenterActor, id: string) {
    return and(eq(appointments.id, id), eq(appointments.centerId, actor.center.id));
  }

  private select(actor: CenterActor, ...where: Parameters<typeof and>) {
    return this.db
      .select({ appointment: appointments, client: clients, service: services, employee: users })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(users, eq(users.id, appointments.employeeId))
      .where(and(eq(appointments.centerId, actor.center.id), ...where))
      .$dynamic();
  }

  private async present(actor: CenterActor, rows: Awaited<ReturnType<AppointmentsService['select']>>) {
    const now = new Date();
    const missing = await dueForms(this.db, rows.map((r) => r.appointment).filter((a) => a.status === 'booked' && a.endsAt > now), now);
    return rows.map(({ appointment: a, client, service, employee }) => ({
      id: a.id,
      ...toLocalTime(a.startsAt, actor.center.timeZone),
      endTime: toLocalTime(a.endsAt, actor.center.timeZone).time,
      durationMinutes: Math.round((a.endsAt.getTime() - a.startsAt.getTime()) / 60_000),
      past: a.endsAt <= now,
      status: a.status,
      client: { id: client.id, name: `${client.firstName} ${client.lastName}`, hasHealthAlert: client.healthAlertEncrypted !== null },
      service: { id: service.id, name: { fr: service.nameFr, en: service.nameEn } },
      employee: { id: employee.id, name: `${employee.firstName} ${employee.lastName}`.trim() },
      missingForms: (missing.get(a.id) ?? []).map(({ templateId, name, pending }) => ({ templateId, name, pending })),
    }));
  }
}
