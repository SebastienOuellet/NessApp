import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TemplatesStore } from '../../core/templates.store';
import { formValues } from '../../shared/form-values';

@Component({
  selector: 'ness-templates-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-5">Formulaires de santé</h1>
    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    <ul class="mb-6 divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      @for (template of store.templates(); track template.id) {
        <li>
          <a [routerLink]="['/admin/formulaires', template.id]" class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-bg">
            <span class="min-w-48 flex-1 font-medium">{{ template.nameFr }}</span>
            <span class="text-sm text-muted">{{ template.validityMonths ? 'Valide ' + template.validityMonths + ' mois' : 'À chaque rendez-vous' }}</span>
          </a>
        </li>
      } @empty {
        <li class="px-4 py-8 text-center text-muted">{{ store.busy() ? 'Chargement…' : 'Aucun formulaire pour l’instant.' }}</li>
      }
    </ul>

    <form class="panel space-y-4" (submit)="create($event)">
      <h2>Ajouter un formulaire</h2>
      <div class="grid gap-4 sm:grid-cols-2">
        <label><span class="label">Nom français</span><input class="field" name="nameFr" required maxlength="200" autocomplete="off" /></label>
        <label><span class="label">Nom anglais</span><input class="field" name="nameEn" required maxlength="200" autocomplete="off" lang="en" /></label>
      </div>
      <label class="block">
        <span class="label">À remplir</span>
        <select class="field" name="validity">
          <option value="">À chaque rendez-vous</option>
          <option value="3">Aux 3 mois</option>
          <option value="6" selected>Aux 6 mois</option>
          <option value="12">Aux 12 mois</option>
        </select>
      </label>
      <button type="submit" class="btn-primary" [disabled]="store.busy()">Créer</button>
    </form>
  `,
})
export class TemplatesPage {
  protected readonly store = inject(TemplatesStore);
  private readonly router = inject(Router);

  constructor() {
    void this.store.load();
  }

  protected async create(event: Event): Promise<void> {
    const value = formValues(event);
    const id = await this.store.create({ nameFr: value('nameFr'), nameEn: value('nameEn'), validityMonths: Number(value('validity')) || null });
    if (id) await this.router.navigate(['/admin/formulaires', id]);
  }
}
