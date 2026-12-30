import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ClientsStore } from '../../core/clients.store';
import { ClientForms } from '../forms/client-forms';

@Component({
  selector: 'ness-client-page',
  imports: [ClientForms, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/clients" class="link">Retour aux clients</a>
    @if (store.error(); as error) {
      <p class="alert mt-4" role="alert">{{ error }}</p>
    }
    @if (store.current(); as client) {
      <div class="mt-3 mb-5 flex flex-wrap items-center gap-3">
        <h1 class="mr-auto">{{ client.firstName }} {{ client.lastName }}</h1>
        @if (client.archivedAt) {
          <span class="tag">Archivé</span>
        }
        @if (auth.can('journal:read')) {
          <a routerLink="/journal" [queryParams]="{ dossier: client.id }" class="btn">Qui a vu ce dossier</a>
        }
        @if (auth.can('clients:write')) {
          <button type="button" class="btn" (click)="setArchived(!client.archivedAt)">{{ client.archivedAt ? 'Restaurer' : 'Archiver' }}</button>
          <a [routerLink]="['/clients', client.id, 'modifier']" class="btn-primary">Modifier</a>
        }
      </div>

      @if (client.healthAlert) {
        <section class="mb-4 rounded-xl border border-rose bg-rose-light p-5 text-rose-dark">
          <h2>Alerte santé</h2>
          <p class="mt-1 whitespace-pre-line">{{ client.healthAlert }}</p>
        </section>
      }

      <dl class="panel grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div><dt class="label">Téléphone</dt><dd>{{ client.phone ?? 'Non fourni' }}</dd></div>
        <div><dt class="label">Courriel</dt><dd class="break-words">{{ client.email ?? 'Non fourni' }}</dd></div>
        <div><dt class="label">Adresse</dt><dd>{{ client.address ?? 'Non fournie' }}</dd></div>
        <div><dt class="label">Langue des courriels</dt><dd>{{ client.locale === 'en' ? 'Anglais' : 'Français' }}</dd></div>
      </dl>
      <ness-client-forms [clientId]="client.id" />
    } @else if (store.loading()) {
      <p class="mt-4 text-muted">Chargement…</p>
    }
  `,
})
export class ClientPage {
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
