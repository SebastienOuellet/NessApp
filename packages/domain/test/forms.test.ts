import { describe, expect, it } from 'vitest';
import { addMonths, checkAnswers, definitionProblems, refillReason, visibleFieldIds, type FormDefinition, type FormField } from '../src/index.js';

const t = (fr: string, en = `${fr} (en)`) => ({ fr, en });
const form = (...fields: FormField[]): FormDefinition => ({ sections: [{ id: 's', title: t('Santé'), fields }] });
const allergies: FormField = { id: 'allergies', type: 'yesno', label: t('Des allergies ?'), required: true };
const which: FormField = { id: 'lesquelles', type: 'text', label: t('Lesquelles ?'), required: true, showIf: { field: 'allergies', equals: true } };
const skin: FormField = { id: 'peau', type: 'choices', label: t('Peau'), options: [{ id: 'seche', label: t('Sèche') }, { id: 'grasse', label: t('Grasse') }] };

describe('définition', () => {
  it('acceptée quand tout est là', () => {
    expect(definitionProblems(form(allergies, which, skin))).toEqual([]);
  });

  it.each([
    ['vide', form(), 'aucun champ'],
    ['traduction manquante', form({ ...allergies, label: t('Oui ?', ' ') }), 'texte anglais manquant'],
    ['identifiant en double', form(allergies, allergies), 'utilisé deux fois'],
    ['choix absents', form({ ...skin, options: [] }), 'aucun choix'],
    ['condition sur une question suivante', form(which, allergies), 'pas une question précédente'],
    ['condition impossible', form(skin, { ...which, showIf: { field: 'peau', equals: 'mixte' } }), 'n’existe pas'],
  ])('refusée : %s', (_name, definition, message) => {
    expect(definitionProblems(definition).join()).toContain(message);
  });
});

describe('réponses', () => {
  const definition = form(allergies, which, skin);

  it('« Lesquelles ? » apparaît, et devient obligatoire, seulement après un oui', () => {
    expect(visibleFieldIds(definition, { allergies: false }).has('lesquelles')).toBe(false);
    expect(checkAnswers(definition, { allergies: false }).errors).toEqual({});
    expect(checkAnswers(definition, { allergies: true }).errors).toEqual({ lesquelles: 'required' });
  });

  it('une question sans réponse n’est jamais enregistrée comme un non', () => {
    const optional = form({ ...allergies, required: false });
    expect(checkAnswers(optional, {})).toEqual({ answers: {}, errors: {} });
    expect(checkAnswers(definition, {}).errors).toEqual({ allergies: 'required' });
  });

  it('oublie la réponse d’une question redevenue cachée, et tout champ inconnu', () => {
    expect(checkAnswers(definition, { allergies: false, lesquelles: 'Latex', pirate: 1 }).answers).toEqual({ allergies: false });
  });

  it('refuse les valeurs qui ne vont pas avec le type', () => {
    const date: FormField = { id: 'd', type: 'date', label: t('Date') };
    const errors = (field: FormField, value: unknown) => checkAnswers(form(field), { [field.id]: value }).errors[field.id];
    expect(errors(allergies, 'oui')).toBe('invalid');
    expect(errors(skin, ['mixte'])).toBe('invalid');
    expect(errors(skin, ['seche', 'seche'])).toBe('invalid');
    expect(errors(date, '2027-02-30')).toBe('invalid');
    expect(errors(date, '2027-02-28')).toBeUndefined();
  });

  it('un consentement obligatoire doit être coché', () => {
    const consent = form({ id: 'ok', type: 'consent', label: t('J’accepte'), required: true });
    expect(checkAnswers(consent, { ok: false }).errors).toEqual({ ok: 'required' });
    expect(checkAnswers(consent, { ok: true }).answers).toEqual({ ok: true });
  });
});

describe('faut-il remplir à nouveau ?', () => {
  const signedAt = new Date('2026-07-01T15:00:00Z');
  const now = new Date('2026-12-30T15:00:00Z');
  const sixMonths = { minVersion: 1, validityMonths: 6 };

  it('jamais rempli, à jour, puis expiré après 6 mois', () => {
    expect(refillReason(null, sixMonths, now)).toBe('never');
    expect(refillReason({ version: 1, signedAt }, sixMonths, now)).toBeNull();
    expect(refillReason({ version: 1, signedAt }, sixMonths, new Date('2027-01-01T15:00:00Z'))).toBe('expired');
  });

  it('le formulaire a changé, même si la durée n’est pas passée', () => {
    expect(refillReason({ version: 1, signedAt }, { ...sixMonths, minVersion: 2 }, now)).toBe('changed');
    expect(refillReason({ version: 2, signedAt }, { ...sixMonths, minVersion: 2 }, now)).toBeNull();
  });

  it('à chaque rendez-vous', () => {
    expect(refillReason({ version: 1, signedAt }, { minVersion: 1, validityMonths: null }, now)).toBe('each-visit');
  });

  it('fin de mois', () => {
    expect(addMonths(new Date('2026-08-31T12:00:00Z'), 6).toISOString()).toBe('2027-02-28T12:00:00.000Z');
  });
});
