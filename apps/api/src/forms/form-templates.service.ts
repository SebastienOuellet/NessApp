import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, max } from 'drizzle-orm';
import { definitionProblems, FIELD_TYPES, type FormDefinition } from '@nessapp/domain';
import { z } from 'zod';
import type { Db } from '../db/client.ts';
import { formTemplates, formVersions } from '../db/schema.ts';
import { BusinessRuleError, NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';

const idSchema = z.string().regex(/^[a-z0-9-]{1,60}$/, 'Identifiant : minuscules, chiffres et traits d’union seulement');
const localizedSchema = z.strictObject({ fr: z.string().max(5000), en: z.string().max(5000) });
/** Forme seulement ; le sens (doublons, conditions, traductions) est vérifié par `definitionProblems`. */
const definitionSchema = z.strictObject({
  sections: z
    .array(
      z.strictObject({
        id: idSchema,
        title: localizedSchema,
        fields: z
          .array(
            z.strictObject({
              id: idSchema,
              type: z.enum(FIELD_TYPES),
              label: localizedSchema,
              required: z.boolean().optional(),
              options: z.array(z.strictObject({ id: idSchema, label: localizedSchema })).max(100).optional(),
              showIf: z.strictObject({ field: idSchema, equals: z.union([z.string(), z.boolean()]) }).optional(),
            }),
          )
          .max(200),
      }),
    )
    .max(30),
});

export const templateInputSchema = z.object({
  nameFr: z.string().trim().min(1, m('Nom français requis')).max(200),
  nameEn: z.string().trim().min(1, m('Nom anglais requis')).max(200),
  validityMonths: z.number().int().min(1).max(60).nullable(),
});
export const draftSchema = z.object({ definition: definitionSchema });
export const publishSchema = z.object({ requiresRefill: z.boolean() });

/** Versions publiées d'un formulaire : la courante, et la plus vieille encore acceptée. */
export async function publishedVersions(db: Db, templateId: string) {
  const published = and(eq(formVersions.templateId, templateId), isNotNull(formVersions.publishedAt));
  const [[current], [min]] = await Promise.all([
    db.select().from(formVersions).where(published).orderBy(desc(formVersions.number)).limit(1),
    db.select({ number: max(formVersions.number) }).from(formVersions).where(and(published, eq(formVersions.requiresRefill, true))),
  ]);
  return current ? { current, minVersion: min?.number ?? 1 } : null;
}

export const isPublished = (db: Db) =>
  exists(
    db
      .select({ id: formVersions.id })
      .from(formVersions)
      .where(and(eq(formVersions.templateId, formTemplates.id), isNotNull(formVersions.publishedAt))),
  );

/** `ids` sans doublon. */
export async function requirePublished(db: Db, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const known = await db
    .select({ id: formTemplates.id })
    .from(formTemplates)
    .where(and(inArray(formTemplates.id, [...ids]), isPublished(db)));
  if (known.length !== ids.length) throw new NotFoundError('Formulaire introuvable');
}

/** Bibliothèque de formulaires, tenue par le super admin : un brouillon qu'on modifie, des versions qui ne bougent plus. */
export class FormTemplatesService {
  private readonly db: Db;

  constructor(db: Db) {
    this.db = db;
  }

  async list() {
    return this.db.select().from(formTemplates).orderBy(asc(formTemplates.nameFr));
  }

  async get(id: string) {
    const [template] = await this.db.select().from(formTemplates).where(eq(formTemplates.id, id));
    if (!template) throw new NotFoundError('Formulaire introuvable');
    const versions = await this.db.select().from(formVersions).where(eq(formVersions.templateId, id)).orderBy(desc(formVersions.number));
    return {
      ...template,
      draft: versions.find((v) => v.publishedAt === null)?.definition ?? null,
      versions: versions
        .filter((v) => v.publishedAt !== null)
        .map(({ number, publishedAt, requiresRefill, definition }) => ({ number, publishedAt, requiresRefill, definition })),
    };
  }

  async create(input: z.output<typeof templateInputSchema>) {
    const [row] = await this.db.insert(formTemplates).values(input).returning({ id: formTemplates.id });
    return row!;
  }

  /** Le brouillon peut être incomplet : on ne vérifie tout qu'à la publication. */
  async saveDraft(templateId: string, definition: FormDefinition): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.lock(tx, templateId);
      const [last] = await tx.select({ number: max(formVersions.number) }).from(formVersions).where(eq(formVersions.templateId, templateId));
      const updated = await tx.update(formVersions).set({ definition }).where(this.draftOf(templateId)).returning({ id: formVersions.id });
      if (updated.length === 0) await tx.insert(formVersions).values({ templateId, number: (last?.number ?? 0) + 1, definition });
    });
  }

  /** `requiresRefill` faux : simple correction de texte, les formulaires déjà remplis restent valides. */
  async publish(templateId: string, requiresRefill: boolean): Promise<void> {
    await this.db.transaction(async (tx) => {
      await this.lock(tx, templateId);
      const [draft] = await tx.select().from(formVersions).where(this.draftOf(templateId));
      if (!draft) throw new BusinessRuleError('Aucun brouillon à publier');
      const problems = definitionProblems(draft.definition);
      if (problems.length > 0) throw new BusinessRuleError({ untranslated: problems.join('\n') });
      await tx.update(formVersions).set({ publishedAt: new Date(), requiresRefill }).where(eq(formVersions.id, draft.id));
    });
  }

  private draftOf(templateId: string) {
    return and(eq(formVersions.templateId, templateId), isNull(formVersions.publishedAt));
  }

  /** Une modification à la fois par formulaire. */
  private async lock(tx: Db, templateId: string): Promise<void> {
    const [row] = await tx.select({ id: formTemplates.id }).from(formTemplates).where(eq(formTemplates.id, templateId)).for('update');
    if (!row) throw new NotFoundError('Formulaire introuvable');
  }
}
