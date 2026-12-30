import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ClientsStore } from '../../core/clients.store';
import { ClientForms } from '../forms/client-forms';
import { ClientAppointments } from './client-appointments';
import { ClientNotes } from './client-notes';
import { ClientPhotos } from './client-photos';
import { t } from '../../core/i18n';

@Component({
  selector: 'ness-client-page',
  imports: [ClientAppointments, ClientForms, ClientNotes, ClientPhotos, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/clients" class="link">{{ t('Retour aux clients', 'Back to clients') }}</a>
    @if (store.error(); as error) {
      <p class="alert mt-4" role="alert">{{ error }}</p>
    }
    @if (store.current(); as client) {
      <div class="mt-3 mb-5 flex flex-wrap items-center gap-3">
        <h1 class="mr-auto">{{ client.firstName }} {{ client.lastName }}</h1>
        @if (client.archivedAt) {
          <span class="tag">{{ t('Archivé', 'Archived') }}</span>
        }
        @if (auth.can('journal:read')) {
          <a routerLink="/journal" [queryParams]="{ dossier: client.id }" class="btn">{{ t('Qui a vu ce dossier', 'Who viewed this file') }}</a>
        }
        @if (auth.can('clients:write')) {
          <button type="button" class="btn" (click)="setArchived(!client.archivedAt)">{{ client.archivedAt ? t('Restaurer', 'Restore') : t('Archiver', 'Archive') }}</button>
          <a [routerLink]="['/clients', client.id, 'modifier']" class="btn-primary">{{ t('Modifier', 'Edit') }}</a>
        }
      </div>

      @if (client.healthAlert) {
        <section class="mb-4 rounded-xl border border-rose bg-rose-light p-5 text-rose-dark">
          <h2>{{ t('Alerte santé', 'Health alert') }}</h2>
          <p class="mt-1 whitespace-pre-line">{{ client.healthAlert }}</p>
        </section>
      }

      <dl class="panel grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div><dt class="label">{{ t('Téléphone', 'Phone') }}</dt><dd>{{ client.phone ?? t('Non fourni', 'Not provided') }}</dd></div>
        <div><dt class="label">{{ t('Courriel', 'Email') }}</dt><dd class="break-words">{{ client.email ?? t('Non fourni', 'Not provided') }}</dd></div>
        <div><dt class="label">{{ t('Adresse', 'Address') }}</dt><dd>{{ client.address ?? t('Non fournie', 'Not provided') }}</dd></div>
        <div><dt class="label">{{ t('Langue des courriels', 'Email language') }}</dt><dd>{{ client.locale === 'en' ? t('Anglais', 'English') : t('Français', 'French') }}</dd></div>
      </dl>
      <ness-client-appointments [clientId]="client.id" />
      <ness-client-notes [clientId]="client.id" />
      <ness-client-photos [clientId]="client.id" />
      <ness-client-forms [clientId]="client.id" />
    } @else if (store.loading()) {
      <p class="mt-4 text-muted">{{ t('Chargement…', 'Loading…') }}</p>
    }
  `,
})
export class ClientPage {
  protected readonly t = t;
  readonly id = input.required<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ClientsStore);

  constructor() {
    effect(() => void this.store.open(this.id()));
  }

  protected async setArchived(archived: boolean): Promise<void> {
    if (await this.store.setArchived(this.id(), archived)) await this.store.open(this.id());
  }
}
