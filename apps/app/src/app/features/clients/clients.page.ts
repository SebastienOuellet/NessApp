import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ClientsStore } from '../../core/clients.store';

@Component({
  selector: 'ness-clients-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1>{{ archived() ? 'Clients archivés' : 'Clients' }}</h1>
      @if (auth.can('clients:write')) {
        <a routerLink="/clients/nouveau" class="btn-primary">Ajouter un client</a>
      }
    </div>

    <div class="mb-4 flex flex-wrap items-end gap-4">
      <label class="min-w-60 flex-1">
        <span class="label">Rechercher par nom, courriel ou téléphone</span>
        <input class="field" type="search" #box [value]="q()" (input)="q.set(box.value)" />
      </label>
      <button type="button" class="btn" (click)="archived.set(!archived())">{{ archived() ? 'Voir les clients actifs' : 'Voir les archivés' }}</button>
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
                <span class="tag bg-rose-light! text-rose-dark!">Alerte santé</span>
              }
              <span class="text-sm text-muted">{{ client.phone ?? client.email }}</span>
            </a>
          </li>
        } @empty {
          <li class="px-4 py-8 text-center text-muted">
            {{ store.loading() ? 'Chargement…' : q() ? 'Aucun client ne correspond à cette recherche.' : archived() ? 'Aucun client archivé.' : 'Aucun client pour l’instant.' }}
          </li>
        }
      </ul>
      @if (store.more()) {
        <p class="mt-3 text-sm text-muted">Seuls les 100 premiers sont affichés. Précisez la recherche pour voir les autres.</p>
      }
    }
  `,
})
export class ClientsPage {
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
