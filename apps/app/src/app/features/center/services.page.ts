import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AgendaStore } from '../../core/agenda.store';
import { pick, t } from '../../core/i18n';
import type { FormName, Service } from '../../core/models';
import { CenterTabs } from './center-tabs';
import { formValues } from '../../shared/form-values';

@Component({
  selector: 'ness-services-page',
  imports: [CenterTabs],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ness-center-tabs />
    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    <ul class="mb-6 divide-y divide-line rounded-xl border border-line bg-surface">
      @for (service of store.services(); track service.id) {
        <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span class="min-w-48 flex-1">
            <span class="block font-medium">{{ pick(service.name) }}</span>
            <span class="text-sm text-muted">{{ service.durationMinutes }} min{{ formsOf(service) }}</span>
          </span>
          @if (service.archived) {
            <span class="tag">{{ t('Retiré', 'Removed') }}</span>
          }
          <button type="button" class="btn" (click)="edit(service)">{{ t('Modifier', 'Edit') }}</button>
        </li>
      } @empty {
        <li class="px-4 py-8 text-center text-muted">{{ store.busy() ? t('Chargement…', 'Loading…') : t('Aucun soin pour l’instant.', 'No services yet.') }}</li>
      }
    </ul>

    @for (service of [editing()]; track service) {
      <form class="panel space-y-4" (submit)="save($event)">
        <h2>{{ service ? t('Modifier le soin', 'Edit service') : t('Ajouter un soin', 'Add a service') }}</h2>
        <label class="block">
          <span class="label">{{ t('Type de soin', 'Service type') }}</span>
          <select class="field" name="treatmentId" required #type (change)="chooseType(type.value, nameFr, nameEn)">
            <option value="" [selected]="typeId() === ''">{{ t('Choisir', 'Choose') }}</option>
            @for (type of types(); track type.id) {
              <option [value]="type.id" [selected]="type.id === typeId()">{{ pick(type.name) }}</option>
            }
            <option [value]="other" [selected]="typeId() === other">{{ t('Autre soin', 'Other service') }}</option>
          </select>
        </label>
        <div class="grid gap-4 sm:grid-cols-3">
          <label><span class="label">{{ t('Nom français', 'French name') }}</span><input class="field" name="nameFr" #nameFr required maxlength="200" autocomplete="off" lang="fr" [value]="service?.name?.fr ?? ''" /></label>
          <label><span class="label">{{ t('Nom anglais (facultatif)', 'English name (optional)') }}</span><input class="field" name="nameEn" #nameEn maxlength="200" autocomplete="off" lang="en" [value]="service?.name?.en ?? ''" /></label>
          <label><span class="label">{{ t('Durée (minutes)', 'Length (minutes)') }}</span><input class="field" name="duration" type="number" required min="5" max="720" step="5" [value]="service?.durationMinutes ?? 60" /></label>
        </div>
        <fieldset>
          <legend class="label">{{ t('Formulaires de santé à remplir avant ce soin', 'Health forms to complete before this service') }}</legend>
          @for (form of store.forms(); track form.id) {
            <label class="flex min-h-11 items-center gap-3">
              @if (imposed().includes(form.id)) {
                <input type="checkbox" class="size-5 accent-accent" checked disabled />
                {{ pick(form.name) }} <span class="tag">{{ t('Obligatoire', 'Required') }}</span>
              } @else {
                <input type="checkbox" class="size-5 accent-accent" name="templateId" [value]="form.id" [checked]="service?.templateIds?.includes(form.id)" />
                {{ pick(form.name) }}
              }
            </label>
          } @empty {
            <p class="text-sm text-muted">{{ t('Aucun formulaire publié.', 'No published forms.') }}</p>
          }
        </fieldset>
        @if (service) {
          <label class="flex min-h-11 items-center gap-3">
            <input type="checkbox" class="size-5 accent-accent" name="archived" [checked]="service.archived" />
            {{ t('Retirer de la liste (les rendez-vous existants restent)', 'Remove from the list (existing appointments stay)') }}
          </label>
        }
        <div class="flex gap-3">
          <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ service ? t('Enregistrer', 'Save') : t('Ajouter', 'Add') }}</button>
          @if (service) {
            <button type="button" class="btn" (click)="edit(null)">{{ t('Annuler', 'Cancel') }}</button>
          }
        </div>
      </form>
    }
  `,
})
export class ServicesPage {
  protected readonly store = inject(AgendaStore);
  protected readonly editing = signal<Service | null>(null);
  protected readonly t = t;
  protected readonly pick = pick;
  protected readonly other = 'autre';
  protected readonly typeId = signal('');
  protected readonly types = computed<readonly FormName[]>(() => {
    const [service, types] = [this.editing(), this.store.treatments()];
    // Type retiré par le super admin : le soin qui l'a déjà le garde.
    const kept = service?.treatmentId && !types.some((x) => x.id === service.treatmentId);
    return kept ? [...types, { id: service.treatmentId!, name: service.name }] : types;
  });
  /** Formulaires que le centre ne peut pas décocher. */
  protected readonly imposed = computed(() => {
    const service = this.editing();
    return this.store.treatments().find((x) => x.id === this.typeId())?.templateIds ?? (service?.treatmentId === this.typeId() ? service.imposedTemplateIds : []);
  });

  constructor() {
    void this.store.loadServices();
  }

  protected formsOf(service: Service): string {
    const names = this.store.forms().filter((f) => service.imposedTemplateIds.includes(f.id) || service.templateIds.includes(f.id)).map((f) => pick(f.name));
    return names.length ? `, ${t('formulaire', 'form')} : ${names.join(', ')}` : '';
  }

  protected edit(service: Service | null): void {
    this.editing.set(service);
    this.typeId.set(service ? (service.treatmentId ?? this.other) : '');
  }

  /** Propose le nom du type, sans écraser celui que le centre a écrit. */
  protected chooseType(id: string, ...inputs: [fr: HTMLInputElement, en: HTMLInputElement]): void {
    const name = (type: string) => this.store.treatments().find((x) => x.id === type)?.name;
    const [previous, next] = [name(this.typeId()), name(id)];
    inputs.forEach((input, i) => {
      const lang = i === 0 ? 'fr' : 'en';
      if (!input.value || input.value === previous?.[lang]) input.value = next?.[lang] ?? '';
    });
    this.typeId.set(id);
  }

  protected async save(event: Event): Promise<void> {
    const value = formValues(event);
    const form = event.target as HTMLFormElement;
    const saved = await this.store.saveService(this.editing()?.id ?? null, {
      treatmentId: this.typeId() === this.other ? null : this.typeId(),
      nameFr: value('nameFr'),
      nameEn: value('nameEn'),
      durationMinutes: Number(value('duration')),
      templateIds: new FormData(form).getAll('templateId').map(String),
      archived: value('archived') === 'on',
    });
    if (!saved) return;
    form.reset();
    this.edit(null);
  }
}
