import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { CenterActor } from '../auth/actor.ts';
import type { Db } from '../db/client.ts';
import { formTemplates, serviceForms, services, treatmentForms } from '../db/schema.ts';
import { NotFoundError } from '../errors.ts';
import { isPublished, requirePublished } from '../forms/form-templates.service.ts';
import { m } from '../messages.ts';
import { TreatmentsService } from './treatments.service.ts';

export const durationSchema = z.number().int().min(5, m('Durée : de 5 minutes à 12 heures')).max(720, m('Durée : de 5 minutes à 12 heures'));

export const serviceInputSchema = z
  .object({
    /** Type de la liste du super admin ; `null` = autre soin. */
    treatmentId: z.uuid().nullable().default(null),
    nameFr: z.string().trim().min(1, m('Nom du soin requis')).max(200),
    /** Vide = même nom qu'en français. */
    nameEn: z.string().trim().max(200).default(''),
    durationMinutes: durationSchema,
    /** Formulaires ajoutés par le centre, en plus de ceux que le type impose. */
    templateIds: z.array(z.uuid()).max(20),
    archived: z.boolean().default(false),
  })
  .transform((s) => ({ ...s, nameEn: s.nameEn || s.nameFr, templateIds: [...new Set(s.templateIds)] }));

/** Soins offerts par un centre, et formulaires que chacun exige. */
export class ServicesService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  /** Les soins archivés aussi : d'anciens rendez-vous s'en servent. */
  async list(actor: CenterActor) {
    const rows = await this.db.select().from(services).where(eq(services.centerId, actor.center.id)).orderBy(asc(services.nameFr));
    const imposed = await this.db
      .select({ serviceId: services.id, templateId: treatmentForms.templateId })
      .from(treatmentForms)
      .innerJoin(services, eq(services.treatmentId, treatmentForms.treatmentId))
      .where(eq(services.centerId, actor.center.id));
    const forms = await this.db
      .select({ serviceId: serviceForms.serviceId, templateId: serviceForms.templateId })
      .from(serviceForms)
      .innerJoin(services, eq(services.id, serviceForms.serviceId))
      .where(eq(services.centerId, actor.center.id));
    return rows.map((s) => ({
      id: s.id,
      treatmentId: s.treatmentId,
      name: { fr: s.nameFr, en: s.nameEn },
      durationMinutes: s.durationMinutes,
      archived: s.archivedAt !== null,
      imposedTemplateIds: imposed.filter((f) => f.serviceId === s.id).map((f) => f.templateId),
      templateIds: forms.filter((f) => f.serviceId === s.id).map((f) => f.templateId),
    }));
  }

  /** Formulaires publiés de la bibliothèque. */
  async availableForms() {
    const rows = await this.db.select().from(formTemplates).where(isPublished(this.db)).orderBy(asc(formTemplates.nameFr));
    return rows.map((t) => ({ id: t.id, name: { fr: t.nameFr, en: t.nameEn } }));
  }

  async save(actor: CenterActor, id: string | null, { templateIds, archived, ...input }: z.output<typeof serviceInputSchema>) {
    return this.db.transaction(async (tx) => {
      await requirePublished(tx, templateIds);
      if (input.treatmentId) {
        const [current] = id ? await tx.select({ treatmentId: services.treatmentId }).from(services).where(and(eq(services.id, id), eq(services.centerId, actor.center.id))) : [];
        await TreatmentsService.requireUsable(tx, input.treatmentId, current?.treatmentId ?? null);
      }
      const columns = { ...input, archivedAt: archived ? new Date() : null };
      const [row] = id
        ? await tx
            .update(services)
            .set(columns)
            .where(and(eq(services.id, id), eq(services.centerId, actor.center.id)))
            .returning({ id: services.id })
        : await tx
            .insert(services)
            .values({ centerId: actor.center.id, ...columns })
            .returning({ id: services.id });
      if (!row) throw new NotFoundError('Service introuvable');
      await tx.delete(serviceForms).where(eq(serviceForms.serviceId, row.id));
      if (templateIds.length > 0) await tx.insert(serviceForms).values(templateIds.map((templateId) => ({ serviceId: row.id, templateId })));
      return row;
    });
  }
}
