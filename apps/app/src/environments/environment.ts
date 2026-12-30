import type { FirebaseOptions } from 'firebase/app';

/**
 * Configuration web Firebase (non secrète). `null` = comptes fictifs, si l'API est elle aussi en mode développement ;
 * en production, l'API refuse ces comptes. À remplir quand le projet Firebase de NessApp existera (docs/secrets.md).
 */
export const environment: { readonly firebase: FirebaseOptions | null } = { firebase: null };
