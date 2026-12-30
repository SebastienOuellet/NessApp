import type { Locale } from './roles.js';

/**
 * Formulaires de santé. Trois choses séparées, que l'ancienne app mélangeait :
 * - la DÉFINITION (questions, textes français et anglais) : une version publiée ne change plus jamais ;
 * - les RÉPONSES : des identifiants et des valeurs, sans texte ni langue, liées à LA version remplie ;
 * - l'AFFICHAGE : un seul moteur dessine n'importe quelle définition, web et mobile.
 */
export type Localized = Readonly<Record<Locale, string>>;

export const FIELD_TYPES = ['yesno', 'choice', 'choices', 'text', 'textarea', 'date', 'consent', 'info'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FormOption {
  readonly id: string;
  readonly label: Localized;
}

export interface FormField {
  /** Stable d'une version à l'autre tant que la question garde le même sens. */
  readonly id: string;
  /**
   * `yesno` oui/non · `choice` un seul choix · `choices` plusieurs · `text`, `textarea`, `date` ·
   * `consent` case à cocher · `info` texte à lire, sans réponse.
   */
  readonly type: FieldType;
  readonly label: Localized;
  readonly required?: boolean | undefined;
  /** `choice` et `choices` seulement. */
  readonly options?: readonly FormOption[] | undefined;
  /** Affiché seulement si une question précédente a cette réponse (« Si oui, lesquels ? »). */
  readonly showIf?: { readonly field: string; readonly equals: string | boolean } | undefined;
}

export interface FormSection {
  readonly id: string;
  readonly title: Localized;
  readonly fields: readonly FormField[];
}

export interface FormDefinition {
  readonly sections: readonly FormSection[];
}

/** Oui/non et consentement : booléen ; choix multiple : liste d'identifiants ; le reste : texte (date `AAAA-MM-JJ`). */
export type AnswerValue = string | boolean | readonly string[];
export type Answers = Readonly<Record<string, AnswerValue>>;

export const MAX_ANSWER_LENGTH = 5000;

const fieldsOf = (definition: FormDefinition): readonly FormField[] => definition.sections.flatMap((s) => s.fields);
const hasOptions = (field: FormField) => field.type === 'choice' || field.type === 'choices';

/** Problèmes qui empêchent de publier. Une traduction oubliée est bloquante : le client ne la verrait qu'après. */
export function definitionProblems(definition: FormDefinition): string[] {
  const problems: string[] = [];
  const checkText = (text: Localized, where: string) => {
    if (!text.fr.trim()) problems.push(`${where} : texte français manquant`);
    if (!text.en.trim()) problems.push(`${where} : texte anglais manquant`);
  };
  if (fieldsOf(definition).length === 0) problems.push('Le formulaire n’a aucun champ');

  const seen = new Map<string, FormField>();
  for (const [s, section] of definition.sections.entries()) {
    checkText(section.title, `Section ${s + 1}, titre`);
    for (const [f, field] of section.fields.entries()) {
      const where = `Section ${s + 1}, question ${f + 1}`;
      if (seen.has(field.id)) problems.push(`${where} : identifiant utilisé deux fois`);
      checkText(field.label, where);

      const options = field.options ?? [];
      if (hasOptions(field) && options.length === 0) problems.push(`${where} : aucun choix`);
      if (!hasOptions(field) && options.length > 0) problems.push(`${where} : ce type n’a pas de choix`);
      if (new Set(options.map((o) => o.id)).size !== options.length) problems.push(`${where} : choix en double`);
      for (const [o, option] of options.entries()) checkText(option.label, `${where}, choix ${o + 1}`);

      if (field.showIf) {
        const source = seen.get(field.showIf.field);
        const { equals } = field.showIf;
        // Une question précédente seulement : aucune boucle possible, et rien n'apparaît plus haut dans la page.
        if (!source) problems.push(`${where} : dépend d’une question qui n’est pas une question précédente`);
        else if (hasOptions(source) ? !source.options?.some((o) => o.id === equals) : !['yesno', 'consent'].includes(source.type) || typeof equals !== 'boolean')
          problems.push(`${where} : la réponse qui doit l’afficher n’existe pas`);
      }
      seen.set(field.id, field);
    }
  }
  return problems;
}

/** Champs à montrer pour ces réponses. Un champ caché ne compte pas comme condition d'un autre. */
export function visibleFieldIds(definition: FormDefinition, answers: Answers): ReadonlySet<string> {
  const visible = new Set<string>();
  for (const { id, showIf } of fieldsOf(definition)) {
    if (!showIf) visible.add(id);
    else if (visible.has(showIf.field)) {
      const value = answers[showIf.field];
      if (Array.isArray(value) ? value.includes(showIf.equals) : value === showIf.equals) visible.add(id);
    }
  }
  return visible;
}

export type AnswerError = 'required' | 'invalid';

/**
 * Vérifie des réponses contre LEUR version. La même fonction sert à l'écran et à l'API.
 * `answers` : seulement les réponses des questions affichées. Une question sans réponse reste sans réponse : on
 * n'écrit jamais « non » à la place du client.
 */
export function checkAnswers(definition: FormDefinition, input: Readonly<Record<string, unknown>>) {
  const answers: Record<string, AnswerValue> = {};
  const errors: Record<string, AnswerError> = {};
  for (const field of fieldsOf(definition)) {
    if (field.type === 'info' || !visibleFieldIds(definition, answers).has(field.id)) continue;
    const value = Object.hasOwn(input, field.id) ? input[field.id] : undefined;
    if (isEmpty(field, value)) {
      if (field.required) errors[field.id] = 'required';
    } else if (isValid(field, value)) answers[field.id] = typeof value === 'string' ? value.trim() : value;
    else errors[field.id] = 'invalid';
  }
  return { answers: answers as Answers, errors: errors as Readonly<Record<string, AnswerError>> };
}

function isEmpty(field: FormField, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  // Consentement non coché = pas donné ; à une question oui/non, `false` est une vraie réponse.
  return field.type === 'consent' && value === false;
}

function isValid(field: FormField, value: unknown): value is AnswerValue {
  const known = (id: unknown) => field.options?.some((o) => o.id === id) ?? false;
  switch (field.type) {
    case 'yesno':
    case 'consent':
      return typeof value === 'boolean';
    case 'choice':
      return known(value);
    case 'choices':
      return Array.isArray(value) && value.every(known) && new Set(value).size === value.length;
    case 'date':
      return typeof value === 'string' && isRealDate(value);
    case 'text':
    case 'textarea':
      return typeof value === 'string' && value.length <= MAX_ANSWER_LENGTH;
    case 'info':
      return false;
  }
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * Pourquoi le client doit remplir le formulaire maintenant ; `null` = son dernier formulaire est encore bon.
 * - `never` : jamais rempli ; `changed` : une version plus récente exige de recommencer ;
 * - `expired` : la durée de validité est passée ; `each-visit` : à remplir à chaque rendez-vous.
 */
export type RefillReason = 'never' | 'changed' | 'expired' | 'each-visit';

export function refillReason(
  last: { readonly version: number; readonly signedAt: Date } | null,
  /** `minVersion` : la dernière version publiée qui exige de recommencer (une simple correction de texte ne l'exige pas). */
  form: { readonly minVersion: number; /** `null` = à chaque rendez-vous. */ readonly validityMonths: number | null },
  now: Date,
): RefillReason | null {
  if (!last) return 'never';
  if (last.version < form.minVersion) return 'changed';
  if (form.validityMonths === null) return 'each-visit';
  return addMonths(last.signedAt, form.validityMonths) <= now ? 'expired' : null;
}

/** 31 août + 6 mois = 28 (ou 29) février, pas le 3 mars. */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}
