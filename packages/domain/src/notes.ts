/** Son auteur peut corriger une note de soin pendant une heure ; ensuite, elle est définitive. */
export const NOTE_EDIT_MINUTES = 60;

/** Fin du délai pour cette personne ; `null` = elle ne peut pas (ou plus) la modifier. */
export function noteEditableUntil(note: { readonly authorId: string; readonly createdAt: Date }, personId: string, now: Date): Date | null {
  const until = new Date(note.createdAt.getTime() + NOTE_EDIT_MINUTES * 60_000);
  return note.authorId === personId && now < until ? until : null;
}
