import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CentersStore } from '../../core/centers.store';
import { formValues } from '../../shared/form-values';
import { PersonFields, personOf } from '../../shared/person-fields';

@Component({
  selector: 'ness-centers-page',
  imports: [RouterLink, PersonFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-5">Centres</h1>
    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    <ul class="mb-6 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      @for (center of store.centers(); track center.id) {
        <li>
          <a [routerLink]="['/admin/centres', center.id]" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-bg">
            <span class="min-w-48 flex-1 font-medium">{{ center.name }}</span>
            @if (center.status === 'suspended') {
              <span class="tag bg-rose-light! text-rose-dark!">Suspendu</span>
            }
            <span class="text-sm text-muted">Clients : {{ center.clients }}, utilisateurs : {{ center.users }}</span>
          </a>
        </li>
      } @empty {
        <li class="px-4 py-8 text-center text-muted">{{ store.busy() ? 'Chargement…' : 'Aucun centre pour l’instant.' }}</li>
      }
    </ul>

    <form class="panel space-y-4" (submit)="create($event)">
      <h2>Ajouter un centre</h2>
      <label class="block"><span class="label">Nom du centre</span><input class="field" name="center" required maxlength="200" autocomplete="off" /></label>
      <h3 class="font-medium">Responsable</h3>
      <ness-person-fields />
      <button type="submit" class="btn-primary" [disabled]="store.busy()">Créer et inviter</button>
    </form>
  `,
})
export class CentersPage {
  protected readonly store = inject(CentersStore);
  private readonly router = inject(Router);

  constructor() {
    void this.store.load();
  }

  protected async create(event: Event): Promise<void> {
    const value = formValues(event);
    const id = await this.store.create(value('center'), personOf(value));
    if (id) await this.router.navigate(['/admin/centres', id]);
  }
}
