import { and, asc, eq, isNull } from 'drizzle-orm';
import { union } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { serviceForms, services, treatmentForms, treatments } from '../db/schema.ts';
import { NotFoundError } from '../errors.ts';
import { requirePublished } from '../forms/form-templates.service.ts';

export const treatmentInputSchema = z
  .object({
    nameFr: z.string().trim().min(1).max(200),
    nameEn: z.string().trim().min(1).max(200),
    templateIds: z.array(z.uuid()).max(20),
    archived: z.boolean().default(false),
  })
  .transform((s) => ({ ...s, templateIds: [...new Set(s.templateIds)] }));

/** Formulaires exigés par chaque soin d'un centre : ceux que le super admin impose à son type, et ceux que le centre ajoute. */
export const requiredForms = (db: Db) =>
  union(
    db.select({ serviceId: serviceForms.serviceId, templateId: serviceForms.templateId }).from(serviceForms),
    db
      .select({ serviceId: services.id, templateId: treatmentForms.templateId })
      .from(services)
      .innerJoin(treatmentForms, eq(treatmentForms.treatmentId, services.treatmentId)),
  ).as('required_forms');

/** Types de soins, gérés par le super admin. Changer leurs formulaires vaut tout de suite pour tous les centres. */
export class TreatmentsService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async list(includeArchived: boolean) {
    const [rows, forms] = await Promise.all([
      this.db
        .select()
        .from(treatments)
        .where(includeArchived ? undefined : isNull(treatments.archivedAt))
        .orderBy(asc(treatments.nameFr)),
      this.db.select().from(treatmentForms),
    ]);
    return rows.map((r) => ({
      id: r.id,
      name: { fr: r.nameFr, en: r.nameEn },
      archived: r.archivedAt !== null,
      templateIds: forms.filter((f) => f.treatmentId === r.id).map((f) => f.templateId),
    }));
  }

  async save(id: string | null, { templateIds, archived, ...input }: z.output<typeof treatmentInputSchema>) {
    return this.db.transaction(async (tx) => {
      await requirePublished(tx, templateIds);
      const columns = { ...input, archivedAt: archived ? new Date() : null };
      const [row] = id
        ? await tx.update(treatments).set(columns).where(eq(treatments.id, id)).returning({ id: treatments.id })
        : await tx.insert(treatments).values(columns).returning({ id: treatments.id });
      if (!row) throw new NotFoundError('Type de soin introuvable');
      await tx.delete(treatmentForms).where(eq(treatmentForms.treatmentId, row.id));
      if (templateIds.length > 0) await tx.insert(treatmentForms).values(templateIds.map((templateId) => ({ treatmentId: row.id, templateId })));
      return row;
    });
  }

  /** Un type archivé reste permis pour un soin qui l'avait déjà. */
  static async requireUsable(tx: Db, id: string, currentId: string | null): Promise<void> {
    if (id === currentId) return;
    const [row] = await tx
      .select({ id: treatments.id })
      .from(treatments)
      .where(and(eq(treatments.id, id), isNull(treatments.archivedAt)));
    if (!row) throw new NotFoundError('Type de soin introuvable');
  }
}
