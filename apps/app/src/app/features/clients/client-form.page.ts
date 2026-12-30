import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ClientsStore } from '../../core/clients.store';
import { formValues } from '../../shared/form-values';
import { t } from '../../core/i18n';

/** Création (`/clients/nouveau`) et modification (`/clients/:id/modifier`). */
@Component({
  selector: 'ness-client-form-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-5">{{ id() ? t('Modifier le dossier', 'Edit file') : t('Nouveau client', 'New client') }}</h1>
    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    @if (!id() || client()) {
      <form class="panel grid gap-4 sm:grid-cols-2" autocomplete="off" (submit)="save($event)">
        <label><span class="label">{{ t('Prénom', 'First name') }}</span><input class="field" name="firstName" required maxlength="100" [value]="client()?.firstName ?? ''" /></label>
        <label><span class="label">{{ t('Nom', 'Last name') }}</span><input class="field" name="lastName" required maxlength="100" [value]="client()?.lastName ?? ''" /></label>
        <label><span class="label">{{ t('Téléphone', 'Phone') }}</span><input class="field" name="phone" type="tel" maxlength="40" [value]="client()?.phone ?? ''" /></label>
        <label><span class="label">{{ t('Courriel', 'Email') }}</span><input class="field" name="email" type="email" maxlength="254" [value]="client()?.email ?? ''" /></label>
        <label><span class="label">{{ t('Adresse', 'Address') }}</span><input class="field" name="address" maxlength="300" [value]="client()?.address ?? ''" /></label>
        <label>
          <span class="label">{{ t('Langue des courriels', 'Email language') }}</span>
          <select class="field" name="locale">
            <option value="fr" [selected]="client()?.locale !== 'en'">{{ t('Français', 'French') }}</option>
            <option value="en" [selected]="client()?.locale === 'en'">{{ t('Anglais', 'English') }}</option>
          </select>
        </label>
        <label class="sm:col-span-2">
          <span class="label">{{ t('Alerte santé (allergies, grossesse, médication à surveiller)', 'Health alert (allergies, pregnancy, medication to watch)') }}</span>
          <textarea class="field" name="healthAlert" rows="3" maxlength="2000" [value]="client()?.healthAlert ?? ''"></textarea>
        </label>
        <div class="flex gap-3 sm:col-span-2">
          <button type="submit" class="btn-primary" [disabled]="store.loading()">{{ t('Enregistrer', 'Save') }}</button>
          <a [routerLink]="id() ? ['/clients', id()] : '/clients'" class="btn">{{ t('Annuler', 'Cancel') }}</a>
        </div>
      </form>
    }
  `,
})
export class ClientFormPage {
  protected readonly t = t;
  readonly id = input<string>();
  protected readonly store = inject(ClientsStore);
  private readonly router = inject(Router);
  /** Jamais le dossier précédent, encore dans le store pendant le chargement. */
  protected readonly client = computed(() => {
    const current = this.store.current();
    return current && current.id === this.id() ? current : null;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      if (id) void this.store.open(id);
    });
  }

  protected async save(event: Event): Promise<void> {
    const value = formValues(event);
    const saved = await this.store.save(this.id() ?? null, {
      firstName: value('firstName'),
      lastName: value('lastName'),
      email: value('email') || null,
      phone: value('phone') || null,
      address: value('address') || null,
      locale: value('locale') === 'en' ? 'en' : 'fr',
      healthAlert: value('healthAlert') || null,
    });
    if (saved) await this.router.navigate(['/clients', saved]);
  }
}
