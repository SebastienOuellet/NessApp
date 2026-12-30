/** « Éloïse  CÔTÉ » → « eloise cote » : recherche sans accents ni majuscules, la même en base et à l'écran. */
export const searchKey = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
