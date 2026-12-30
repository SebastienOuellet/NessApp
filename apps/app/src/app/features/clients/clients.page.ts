import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ClientsStore } from '../../core/clients.store';
import { t } from '../../core/i18n';

@Component({
  selector: 'ness-clients-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1>{{ archived() ? t('Clients archivés', 'Archived clients') : 'Clients' }}</h1>
      @if (auth.can('clients:write')) {
        <a routerLink="/clients/nouveau" class="btn-primary">{{ t('Ajouter un client', 'Add a client') }}</a>
      }
    </div>

    <div class="mb-4 flex flex-wrap items-end gap-4">
      <label class="min-w-60 flex-1">
        <span class="label">{{ t('Rechercher par nom, courriel ou téléphone', 'Search by name, email or phone') }}</span>
        <input class="field" type="search" #box [value]="q()" (input)="q.set(box.value)" />
      </label>
      <button type="button" class="btn" (click)="archived.set(!archived())">{{ archived() ? t('Voir les clients actifs', 'Show active clients') : t('Voir les archivés', 'Show archived') }}</button>
    </div>

    @if (store.error(); as error) {
      <p class="alert" role="alert">{{ error }}</p>
    } @else {
      <ul class="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        @for (client of store.clients(); track client.id) {
          <li>
            <a [routerLink]="['/clients', client.id]" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-bg">
              <span class="min-w-48 flex-1 font-medium">{{ client.lastName }}, {{ client.firstName }}</span>
              @if (client.hasHealthAlert) {
                <span class="tag bg-rose-light! text-rose-dark!">{{ t('Alerte santé', 'Health alert') }}</span>
              }
              <span class="text-sm text-muted">{{ client.phone ?? client.email }}</span>
            </a>
          </li>
        } @empty {
          <li class="px-4 py-8 text-center text-muted">
            {{ store.loading() ? t('Chargement…', 'Loading…') : q() ? t('Aucun client ne correspond à cette recherche.', 'No client matches this search.') : archived() ? t('Aucun client archivé.', 'No archived clients.') : t('Aucun client pour l’instant.', 'No clients yet.') }}
          </li>
        }
      </ul>
      @if (store.more()) {
        <p class="mt-3 text-sm text-muted">{{ t('Seuls les 100 premiers sont affichés. Précisez la recherche pour voir les autres.', 'Only the first 100 are shown. Refine the search to see others.') }}</p>
      }
    }
  `,
})
export class ClientsPage {
  protected readonly t = t;
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ClientsStore);
  protected readonly q = signal('');
  protected readonly archived = signal(false);

  constructor() {
    effect((onCleanup) => {
      const [q, archived] = [this.q(), this.archived()];
      // Une courte pause pendant la frappe, aucune attente au premier affichage.
      const timer = setTimeout(() => void this.store.search(q, archived), q ? 200 : 0);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
