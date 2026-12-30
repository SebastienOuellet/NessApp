import { ChangeDetectionStrategy, Component } from '@angular/core';
import type { Person } from '../core/models';
import { t } from '../core/i18n';

/** Prénom, nom et courriel d'une personne à inviter ; lus avec `personOf`. */
@Component({
  selector: 'ness-person-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid gap-4 sm:grid-cols-3' },
  template: `
    <label><span class="label">{{ t('Prénom', 'First name') }}</span><input class="field" name="firstName" required maxlength="100" autocomplete="off" /></label>
    <label><span class="label">{{ t('Nom', 'Last name') }}</span><input class="field" name="lastName" required maxlength="100" autocomplete="off" /></label>
    <label><span class="label">{{ t('Courriel', 'Email') }}</span><input class="field" name="email" type="email" required maxlength="254" autocomplete="off" /></label>
  `,
})
export class PersonFields {
  protected readonly t = t;
}

export const personOf = (value: (name: string) => string): Person => ({
  firstName: value('firstName'),
  lastName: value('lastName'),
  email: value('email'),
});
