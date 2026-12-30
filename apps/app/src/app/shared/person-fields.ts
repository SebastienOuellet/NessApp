import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { Person } from '../core/models';

/** Prénom, nom et courriel d'une personne à inviter ; lus avec `personOf`. */
@Component({
  selector: 'ness-person-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid gap-4 sm:grid-cols-3' },
  template: `
    <label><span class="label">Prénom</span><input class="field" name="firstName" required maxlength="100" autocomplete="off" /></label>
    <label><span class="label">Nom</span><input class="field" name="lastName" required maxlength="100" autocomplete="off" /></label>
    <label><span class="label">Courriel</span><input class="field" name="email" type="email" required maxlength="254" autocomplete="off" /></label>
  `,
})
export class PersonFields {}

export const personOf = (value: (name: string) => string): Person => ({
  firstName: value('firstName'),
  lastName: value('lastName'),
  email: value('email'),
});
