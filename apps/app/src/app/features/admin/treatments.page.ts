import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import type { TreatmentType } from '../../core/models';
import { TemplatesStore } from '../../core/templates.store';
import { TreatmentsStore } from '../../core/treatments.store';
import { formValues } from '../../shared/form-values';

@Component({
  selector: 'ness-treatments-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Types de soins</h1>
    <p class="mt-1 mb-5 text-muted">Les formulaires cochés ici sont obligatoires dans tous les centres. Un changement vaut aussi pour les rendez-vous à venir.</p>
    @if (store.error() ?? templates.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    @for (type of [editing()]; track type) {
      <form class="panel mb-6 space-y-4" (submit)="save($event)">
        <h2>{{ type ? 'Modifier « ' + type.name.fr + ' »' : 'Ajouter un type de soin' }}</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <label><span class="label">Nom français</span><input class="field" name="nameFr" required maxlength="200" autocomplete="off" [value]="type?.name?.fr ?? ''" /></label>
          <label><span class="label">Nom anglais</span><input class="field" name="nameEn" required maxlength="200" autocomplete="off" lang="en" [value]="type?.name?.en ?? ''" /></label>
        </div>
        <fieldset>
          <legend class="label">Formulaires obligatoires</legend>
          @for (form of templates.published(); track form.id) {
            <label class="flex min-h-11 items-center gap-3">
              <input type="checkbox" class="size-5 accent-accent" name="templateId" [value]="form.id" [checked]="type?.templateIds?.includes(form.id)" />
              {{ form.name.fr }}
            </label>
          } @empty {
            <p class="text-sm text-muted">Aucun formulaire publié.</p>
          }
        </fieldset>
        @if (type) {
          <label class="flex min-h-11 items-center gap-3">
            <input type="checkbox" class="size-5 accent-accent" name="archived" [checked]="type.archived" />
            Ne plus offrir aux centres (les soins existants gardent leurs formulaires)
          </label>
        }
        <div class="flex gap-3">
          <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ type ? 'Enregistrer' : 'Ajouter' }}</button>
          @if (type) {
            <button type="button" class="btn" (click)="editing.set(null)">Annuler</button>
          }
        </div>
      </form>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (type of store.treatments(); track type.id) {
        <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span class="min-w-48 flex-1">
            <span class="block font-medium">{{ type.name.fr }}</span>
            <span class="text-sm text-muted">{{ formsOf(type) || 'Aucun formulaire' }}</span>
          </span>
          @if (type.archived) {
            <span class="tag">Retiré</span>
          }
          <button type="button" class="btn" (click)="edit(type)">Modifier</button>
        </li>
      } @empty {
        <li class="px-4 py-8 text-center text-muted">{{ store.busy() ? 'Chargement…' : 'Aucun type de soin pour l’instant.' }}</li>
      }
    </ul>
  `,
})
export class TreatmentsPage {
  protected readonly store = inject(TreatmentsStore);
  protected readonly templates = inject(TemplatesStore);
  protected readonly editing = signal<TreatmentType | null>(null);

  constructor() {
    void this.store.load();
    void this.templates.loadPublished();
  }

  protected formsOf(type: TreatmentType): string {
    return this.templates.published().filter((f) => type.templateIds.includes(f.id)).map((f) => f.name.fr).join(', ');
  }

  protected edit(type: TreatmentType): void {
    this.editing.set(type);
    scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected async save(event: Event): Promise<void> {
    const value = formValues(event);
    const form = event.target as HTMLFormElement;
    const saved = await this.store.save(this.editing()?.id ?? null, {
      nameFr: value('nameFr'),
      nameEn: value('nameEn'),
      templateIds: new FormData(form).getAll('templateId').map(String),
      archived: value('archived') === 'on',
    });
    if (!saved) return;
    form.reset();
    this.editing.set(null);
  }
}
