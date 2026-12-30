import type { Message } from './messages.ts';

/** Ressource absente, ou qui appartient à un autre centre (même réponse : on ne révèle pas qu'elle existe) → 404. */
export class NotFoundError extends Error {
  constructor(message: Message) {
    super(message);
  }
}

/** Demande valide en forme mais refusée par une règle métier → 422 (message affichable tel quel). */
export class BusinessRuleError extends Error {
  /** Pour l'app, quand elle doit réagir autrement qu'en affichant le message. */
  readonly code: string | undefined;

  /** `untranslated` : texte pour le super admin seulement, dont les écrans sont en français. */
  constructor(message: Message | { readonly untranslated: string }, code?: string) {
    super(typeof message === 'string' ? message : message.untranslated);
    this.code = code;
  }
}

/** Action réservée → 403. */
export class ForbiddenError extends Error {
  constructor(message: Message) {
    super(message);
  }
}
