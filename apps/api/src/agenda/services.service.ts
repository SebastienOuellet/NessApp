import { and, asc, eq, exists, inArray, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import type { CenterActor } from '../auth/actor.ts';
import type { Db } from '../db/client.ts';
import { formTemplates, formVersions, serviceForms, services } from '../db/schema.ts';
import { NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';

export const durationSchema = z.number().int().min(5, m('Durée : de 5 minutes à 12 heures')).max(720, m('Durée : de 5 minutes à 12 heures'));

export const serviceInputSchema = z
  .object({
    nameFr: z.string().trim().min(1, m('Nom du soin requis')).max(200),
    /** Vide = même nom qu'en français. */
    nameEn: z.string().trim().max(200).default(''),
    durationMinutes: durationSchema,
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
    const forms = await this.db
      .select({ serviceId: serviceForms.serviceId, templateId: serviceForms.templateId })
      .from(serviceForms)
      .innerJoin(services, eq(services.id, serviceForms.serviceId))
      .where(eq(services.centerId, actor.center.id));
    return rows.map((s) => ({
      id: s.id,
      name: { fr: s.nameFr, en: s.nameEn },
      durationMinutes: s.durationMinutes,
      archived: s.archivedAt !== null,
      templateIds: forms.filter((f) => f.serviceId === s.id).map((f) => f.templateId),
    }));
  }

  /** Formulaires publiés de la bibliothèque. */
  async availableForms() {
    const rows = await this.db.select().from(formTemplates).where(this.published()).orderBy(asc(formTemplates.nameFr));
    return rows.map((t) => ({ id: t.id, name: { fr: t.nameFr, en: t.nameEn } }));
  }

  async save(actor: CenterActor, id: string | null, { templateIds, archived, ...input }: z.output<typeof serviceInputSchema>) {
    return this.db.transaction(async (tx) => {
      if (templateIds.length > 0) {
        const known = await tx.select({ id: formTemplates.id }).from(formTemplates).where(and(inArray(formTemplates.id, templateIds), this.published()));
        if (known.length !== templateIds.length) throw new NotFoundError('Formulaire introuvable');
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

  private published() {
    return exists(
      this.db
        .select({ id: formVersions.id })
        .from(formVersions)
        .where(and(eq(formVersions.templateId, formTemplates.id), isNotNull(formVersions.publishedAt))),
    );
  }
}
