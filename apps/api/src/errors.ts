/** Ressource absente, ou qui appartient à un autre centre (même réponse : on ne révèle pas qu'elle existe) → 404. */
export class NotFoundError extends Error {}

/** Demande valide en forme mais refusée par une règle métier → 422 (message affichable tel quel). */
export class BusinessRuleError extends Error {}

/** Action réservée → 403. */
export class ForbiddenError extends Error {}
