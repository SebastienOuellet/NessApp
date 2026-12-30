/** Valeurs d'un formulaire natif au moment de l'envoi, par `name`. */
export function formValues(event: Event): (name: string) => string {
  event.preventDefault();
  const data = new FormData(event.target as HTMLFormElement);
  return (name) => String(data.get(name) ?? '').trim();
}
