import { signal } from '@angular/core';
import type { Locale, Localized } from '@nessapp/domain';

const KEY = 'nessapp.langue';

const initial = (): Locale => {
  const saved = localStorage.getItem(KEY);
  return saved === 'fr' || saved === 'en' ? saved : navigator.language.startsWith('en') ? 'en' : 'fr';
};

/** Langue de l'interface. Les écrans la lisent par `t`, donc ils changent tout de suite, sans rechargement. */
export const locale = signal<Locale>(initial());

/** Les deux langues côte à côte dans le code : impossible d'en oublier une, aucun fichier de clés à tenir. */
export const t = (fr: string, en: string): string => (locale() === 'en' ? en : fr);
export const pick = (text: Localized): string => text[locale()];

/** `remember` : pour la page de connexion, la prochaine fois. */
export function setLocale(value: Locale, remember = true): void {
  locale.set(value);
  document.documentElement.lang = `${value}-CA`;
  if (remember) localStorage.setItem(KEY, value);
}
