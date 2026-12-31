import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { appointmentFormReason, FORM_SEND_DAYS, isEarlierVisit, type Localized, type RefillReason } from '@nessapp/domain';
import type { Db } from '../db/client.ts';
import { appointments, centers, clients, formRequests, formResponses, formTemplates, formVersions } from '../db/schema.ts';
import { issueLink, LINK_DAYS } from '../forms/client-forms.service.ts';
import { publishedVersions } from '../forms/form-templates.service.ts';
import { requiredForms } from './treatments.service.ts';
import { OutboxService } from '../mail/outbox.service.ts';
import { formRequestsEmail } from '../mail/templates.ts';

type AppointmentRow = Pick<typeof appointments.$inferSelect, 'id' | 'clientId' | 'serviceId' | 'startsAt'>;

export interface DueForm {
  readonly templateId: string;
  readonly name: Localized;
  readonly reason: RefillReason;
  /** Le client a déjà un lien valide. */
  readonly pending: boolean;
  /** Fin de la visite précédente : avant, un formulaire « à chaque rendez-vous » serait signé trop tôt. */
  readonly previousEnd: Date | null;
}

/** Formulaires qui manquent à chaque rendez-vous, par identifiant de rendez-vous. */
export async function dueForms(db: Db, rows: readonly AppointmentRow[], now: Date): Promise<Map<string, DueForm[]>> {
  const due = new Map<string, DueForm[]>(rows.map((r) => [r.id, []]));
  const required = requiredForms(db);
  const needs = rows.length
    ? await db
        .select({ serviceId: required.serviceId, template: formTemplates })
        .from(required)
        .innerJoin(formTemplates, eq(formTemplates.id, required.templateId))
        .where(inArray(required.serviceId, [...new Set(rows.map((r) => r.serviceId))]))
    : [];
  if (needs.length === 0) return due;

  const clientIds = [...new Set(rows.map((r) => r.clientId))];
  const templateIds = [...new Set(needs.map((n) => n.template.id))];
  const [versions, responses, requests, visits] = await Promise.all([
    Promise.all(templateIds.map(async (id) => [id, await publishedVersions(db, id)] as const)).then((entries) => new Map(entries)),
    db
      .select({ clientId: formResponses.clientId, templateId: formResponses.templateId, signedAt: formResponses.signedAt, version: formVersions.number })
      .from(formResponses)
      .innerJoin(formVersions, eq(formVersions.id, formResponses.versionId))
      .where(and(inArray(formResponses.clientId, clientIds), inArray(formResponses.templateId, templateIds)))
      .orderBy(desc(formResponses.signedAt)),
    db
      .select({ clientId: formRequests.clientId, templateId: formRequests.templateId })
      .from(formRequests)
      .where(and(inArray(formRequests.clientId, clientIds), isNull(formRequests.completedAt), gt(formRequests.expiresAt, now))),
    // Visites qui exigeaient un des mêmes formulaires.
    db
      .select({ clientId: appointments.clientId, templateId: required.templateId, startsAt: appointments.startsAt, endsAt: appointments.endsAt })
      .from(appointments)
      .innerJoin(required, eq(required.serviceId, appointments.serviceId))
      .where(and(inArray(appointments.clientId, clientIds), inArray(required.templateId, templateIds), eq(appointments.status, 'booked')))
      .orderBy(desc(appointments.startsAt)),
  ]);

  for (const row of rows)
    for (const { template } of needs.filter((n) => n.serviceId === row.serviceId)) {
      const published = versions.get(template.id);
      if (!published) continue;
      const mine = (x: { clientId: string; templateId: string }) => x.clientId === row.clientId && x.templateId === template.id;
      const previousEnd = visits.find((v) => mine(v) && isEarlierVisit(v, row))?.endsAt ?? null;
      const reason = appointmentFormReason(
        responses.find(mine) ?? null,
        { minVersion: published.minVersion, validityMonths: template.validityMonths },
        { startsAt: row.startsAt, previousEnd },
      );
      if (reason) due.get(row.id)!.push({ templateId: template.id, name: { fr: template.nameFr, en: template.nameEn }, reason, pending: requests.some(mine), previousEnd });
    }
  return due;
}

/** Envoi automatique, sans que personne clique : les formulaires qui manquent aux rendez-vous des prochains jours. */
export class AppointmentFormsService {
  private readonly db: Db;
  private readonly appUrl: string;

  constructor(db: Db, appUrl: string) {
    this.db = db;
    this.appUrl = appUrl;
  }

  /** Sans danger à répéter : un formulaire signé, ou déjà envoyé et encore valide, ne repart pas. Retourne le nombre de courriels. */
  async sendDue(now = new Date(), appointmentId?: string): Promise<number> {
    const upcoming = await this.db
      .select({ id: appointments.id, clientId: appointments.clientId })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(centers, eq(centers.id, appointments.centerId))
      .where(
        and(
          this.upcoming(now),
          eq(centers.status, 'active'),
          isNull(clients.archivedAt),
          isNotNull(clients.email),
          appointmentId ? eq(appointments.id, appointmentId) : undefined,
        ),
      );
    const missing = await dueForms(this.db, await this.rows(this.db, now, upcoming.map((a) => a.id)), now);
    const toSend = new Set(upcoming.filter((a) => missing.get(a.id)?.some((f) => sendable(f, now))).map((a) => a.clientId));
    let sent = 0;
    // Un client en erreur ne doit pas priver les autres de leur formulaire.
    for (const clientId of toSend)
      try {
        if (await this.sendToClient(clientId, now)) sent++;
      } catch (e) {
        console.error('Formulaires du rendez-vous', clientId, e);
      }
    return sent;
  }

  /** Un seul courriel par client, même pour plusieurs rendez-vous ou formulaires. */
  private async sendToClient(clientId: string, now: Date): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Verrou, puis nouveau calcul : deux passages en même temps n'envoient qu'une fois.
      const [client] = await tx.select().from(clients).where(eq(clients.id, clientId)).for('update');
      const [center] = await tx.select({ name: centers.name }).from(centers).where(eq(centers.id, client!.centerId));
      const ids = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(and(eq(appointments.clientId, clientId), this.upcoming(now)));
      const missing = await dueForms(tx, await this.rows(tx, now, ids.map((a) => a.id)), now);
      const templateIds = [...new Set([...missing.values()].flat().filter((f) => sendable(f, now)).map((f) => f.templateId))];
      if (templateIds.length === 0 || !client!.email) return false;
      const links: { id: string; url: string }[] = [];
      for (const templateId of templateIds) links.push(await issueLink(tx, client!, templateId, this.appUrl, now));
      await OutboxService.enqueue(tx, `form-request:${links[0]!.id}`, {
        to: client!.email,
        ...formRequestsEmail(client!.locale, client!.firstName, center!.name, links.map((l) => l.url), LINK_DAYS),
      });
      return true;
    });
  }

  private rows(db: Db, now: Date, ids: readonly string[]): Promise<AppointmentRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return db
      .select({ id: appointments.id, clientId: appointments.clientId, serviceId: appointments.serviceId, startsAt: appointments.startsAt })
      .from(appointments)
      .where(and(inArray(appointments.id, [...ids]), this.upcoming(now)))
      .orderBy(asc(appointments.startsAt));
  }

  private upcoming(now: Date) {
    return and(eq(appointments.status, 'booked'), gt(appointments.startsAt, now), lte(appointments.startsAt, new Date(now.getTime() + FORM_SEND_DAYS * 86_400_000)));
  }
}

/** Rien avant la fin de la visite précédente : signé avant, le formulaire serait redemandé après. */
const sendable = (form: DueForm, now: Date) => !form.pending && (form.previousEnd === null || form.previousEnd <= now);
