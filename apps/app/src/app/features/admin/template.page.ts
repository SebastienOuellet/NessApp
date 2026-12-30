import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { definitionProblems, FIELD_TYPES, type Answers, type FieldType, type FormDefinition, type FormField, type FormOption, type FormSection, type Locale } from '@nessapp/domain';
import { TemplatesStore } from '../../core/templates.store';
import { FormFields } from '../../shared/form-fields';

const TYPES: Record<FieldType, string> = {
  yesno: 'Oui ou non',
  choice: 'Un seul choix',
  choices: 'Plusieurs choix',
  text: 'Texte court',
  textarea: 'Texte long',
  date: 'Date',
  consent: 'Case d’accord',
  info: 'Texte à lire',
};

const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
const EMPTY = { fr: '', en: '' };
const newSection = (): FormSection => ({ id: newId('s'), title: EMPTY, fields: [] });
const newOption = (): FormOption => ({ id: newId('c'), label: EMPTY });
const hasOptions = (type: FieldType) => type === 'choice' || type === 'choices';
const replaceAt = <T>(list: readonly T[], index: number, change: (item: T) => T) => list.map((item, i) => (i === index ? change(item) : item));

/** Éditeur d'un formulaire : un brouillon à gauche, ce que verra le client à droite. Publier crée une version figée. */
@Component({
  selector: 'ness-template-page',
  imports: [DatePipe, FormFields, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/formulaires" class="link">Retour aux formulaires</a>
    @if (store.error(); as error) {
      <p class="alert mt-4 whitespace-pre-line" role="alert">{{ error }}</p>
    }
    @if (store.current(); as template) {
      <div class="mt-3 mb-5 flex flex-wrap items-center gap-3">
        <h1 class="mr-auto">{{ template.nameFr }}</h1>
        <span class="text-sm text-muted" role="status">{{ dirty() ? 'Modifications non enregistrées' : saved() ? 'Brouillon enregistré' : '' }}</span>
        <button type="button" class="btn" [disabled]="store.busy() || !dirty()" (click)="save()">Enregistrer le brouillon</button>
      </div>

      <div class="grid items-start gap-6 lg:grid-cols-2">
        <div class="space-y-5">
          @for (section of definition().sections; track section.id; let s = $index) {
            <section class="panel space-y-4">
              <div class="grid gap-3 sm:grid-cols-2">
                <label><span class="label">Titre de la section {{ s + 1 }}</span><input class="field" [value]="section.title.fr" (input)="setTitle(s, 'fr', value($event))" /></label>
                <label><span class="label">En anglais</span><input class="field" lang="en" [value]="section.title.en" (input)="setTitle(s, 'en', value($event))" /></label>
              </div>
              @for (field of section.fields; track field.id; let f = $index) {
                <fieldset class="space-y-3 border-t border-line pt-4">
                  <legend class="sr-only">Question {{ f + 1 }}</legend>
                  <p class="font-medium" aria-hidden="true">Question {{ f + 1 }}</p>
                  <div class="flex flex-wrap items-center gap-2">
                    <select class="field w-auto! flex-1" aria-label="Type de question" (change)="setType(s, f, value($event))">
                      @for (type of types; track type) {
                        <option [value]="type" [selected]="type === field.type">{{ typeLabels[type] }}</option>
                      }
                    </select>
                    @if (field.type !== 'info') {
                      <label class="flex min-h-11 items-center gap-2"><input type="checkbox" class="size-5 accent-accent" [checked]="field.required" (change)="patchField(s, f, { required: checked($event) })" />Obligatoire</label>
                    }
                    <button type="button" class="btn px-3!" aria-label="Monter la question" [disabled]="f === 0" (click)="moveUp(s, f)">↑</button>
                    <button type="button" class="btn px-3!" (click)="removeField(s, f)">Retirer</button>
                  </div>
                  <div class="grid gap-3 sm:grid-cols-2">
                    <label><span class="label">Français</span><textarea class="field" rows="2" [value]="field.label.fr" (input)="setLabel(s, f, 'fr', value($event))"></textarea></label>
                    <label><span class="label">Anglais</span><textarea class="field" rows="2" lang="en" [value]="field.label.en" (input)="setLabel(s, f, 'en', value($event))"></textarea></label>
                  </div>
                  @if (field.options; as options) {
                    @for (option of options; track option.id; let o = $index) {
                      <div class="flex gap-2">
                        <input class="field" placeholder="Choix" [attr.aria-label]="'Choix ' + (o + 1) + ', français'" [value]="option.label.fr" (input)="setOption(s, f, o, 'fr', value($event))" />
                        <input class="field" placeholder="En anglais" lang="en" [attr.aria-label]="'Choix ' + (o + 1) + ', anglais'" [value]="option.label.en" (input)="setOption(s, f, o, 'en', value($event))" />
                        <button type="button" class="btn px-3!" [attr.aria-label]="'Retirer le choix ' + (o + 1)" (click)="patchField(s, f, { options: without(options, o) })">×</button>
                      </div>
                    }
                    <button type="button" class="link" (click)="patchField(s, f, { options: options.concat(newOption()) })">Ajouter un choix</button>
                  }
                  <label class="block">
                    <span class="label">Afficher</span>
                    <select class="field" (change)="setCondition(s, f, value($event))">
                      <option value="" [selected]="!field.showIf">Toujours</option>
                      @for (condition of conditionsFor(field.id); track condition.key) {
                        <option [value]="condition.key" [selected]="condition.key === keyOf(field.showIf)">{{ condition.label }}</option>
                      }
                    </select>
                  </label>
                </fieldset>
              }
              <div class="flex flex-wrap gap-3 border-t border-line pt-4">
                <button type="button" class="btn" (click)="addField(s)">Ajouter une question</button>
                @if (section.fields.length === 0) {
                  <button type="button" class="btn" (click)="removeSection(s)">Retirer la section</button>
                }
              </div>
            </section>
          }
          <button type="button" class="btn" (click)="addSection()">Ajouter une section</button>
        </div>

        <div class="space-y-5 lg:sticky lg:top-24">
          <div class="flex items-center justify-between gap-3">
            <h2>Aperçu</h2>
            <button type="button" class="btn" (click)="locale.set(locale() === 'fr' ? 'en' : 'fr')">{{ locale() === 'fr' ? 'Voir en anglais' : 'Voir en français' }}</button>
          </div>
          <div class="max-h-[60vh] overflow-y-auto">
            <ness-form-fields prefix="apercu-" [definition]="definition()" [locale]="locale()" [(answers)]="preview" />
          </div>

          <section class="panel space-y-3">
            <h2>Publier</h2>
            @if (problems().length > 0) {
              <ul class="list-disc space-y-1 pl-5 text-sm text-rose-dark">
                @for (problem of problems(); track $index) {
                  <li>{{ problem }}</li>
                }
              </ul>
            }
            <label class="flex items-start gap-3"><input type="radio" name="refill" class="mt-1 size-5 accent-accent" [checked]="requiresRefill()" (change)="requiresRefill.set(true)" />Les clients doivent remplir la nouvelle version</label>
            <label class="flex items-start gap-3"><input type="radio" name="refill" class="mt-1 size-5 accent-accent" [checked]="!requiresRefill()" (change)="requiresRefill.set(false)" />Simple correction de texte : les formulaires déjà remplis restent valides</label>
            <button type="button" class="btn-primary" [disabled]="store.busy() || problems().length > 0 || !changed()" (click)="publish()">Publier la version {{ (template.versions[0]?.number ?? 0) + 1 }}</button>
            @if (template.versions.length > 0) {
              <ul class="border-t border-line pt-3 text-sm text-muted">
                @for (version of template.versions; track version.number) {
                  <li>Version {{ version.number }}, publiée le {{ version.publishedAt | date: 'yyyy-MM-dd HH:mm' }}{{ version.requiresRefill ? '' : ' (correction de texte)' }}</li>
                }
              </ul>
            }
          </section>
        </div>
      </div>
    } @else if (store.busy()) {
      <p class="mt-4 text-muted">Chargement…</p>
    }
  `,
})
export class TemplatePage {
  readonly id = input.required<string>();
  protected readonly store = inject(TemplatesStore);
  protected readonly types = FIELD_TYPES;
  protected readonly typeLabels = TYPES;
  protected readonly newOption = newOption;

  /** Le brouillon, sinon la dernière version publiée comme point de départ. */
  protected readonly definition = linkedSignal<FormDefinition>(() => {
    const template = this.store.current();
    return template?.draft ?? template?.versions[0]?.definition ?? { sections: [newSection()] };
  });
  protected readonly dirty = linkedSignal(() => (this.store.current(), false));
  protected readonly saved = linkedSignal(() => (this.store.current(), false));
  /** Différent de la version publiée : publier deux fois la même chose ferait tout remplir à nouveau pour rien. */
  protected readonly changed = computed(() => JSON.stringify(this.definition()) !== JSON.stringify(this.store.current()?.versions[0]?.definition));
  protected readonly requiresRefill = signal(true);
  protected readonly locale = signal<Locale>('fr');
  protected readonly preview = signal<Answers>({});
  protected readonly problems = computed(() => definitionProblems(this.definition()));

  constructor() {
    effect(() => void this.store.open(this.id()));
  }

  protected readonly value = (event: Event) => (event.target as HTMLInputElement).value;
  protected readonly checked = (event: Event) => (event.target as HTMLInputElement).checked;
  protected readonly without = <T>(list: readonly T[], index: number) => list.filter((_, i) => i !== index);
  protected readonly keyOf = (condition: FormField['showIf']) => (condition ? JSON.stringify([condition.field, condition.equals]) : '');

  /** Réponses des questions précédentes qui peuvent faire apparaître celle-ci. */
  protected conditionsFor(fieldId: string): { key: string; label: string }[] {
    const all = this.definition().sections.flatMap((s) => s.fields);
    return all.slice(0, all.findIndex((f) => f.id === fieldId)).flatMap((field) => {
      const answers: [string | boolean, string][] = field.options
        ? field.options.map((o) => [o.id, o.label.fr])
        : field.type === 'yesno'
          ? [[true, 'Oui'], [false, 'Non']]
          : field.type === 'consent'
            ? [[true, 'coché']]
            : [];
      return answers.map(([equals, label]) => ({ key: this.keyOf({ field: field.id, equals }), label: `Si « ${field.label.fr} » : ${label}` }));
    });
  }

  protected setCondition(s: number, f: number, key: string): void {
    const [field, equals] = key ? (JSON.parse(key) as [string, string | boolean]) : [];
    this.patchField(s, f, { showIf: field === undefined || equals === undefined ? undefined : { field, equals } });
  }

  protected setType(s: number, f: number, value: string): void {
    const type = value as FieldType;
    const options = hasOptions(type) ? (this.definition().sections[s]?.fields[f]?.options ?? [newOption(), newOption()]) : undefined;
    this.patchField(s, f, { type, options, ...(type === 'info' ? { required: undefined } : {}) });
  }

  // Une seule langue à la fois, à partir de l'état actuel : reprendre l'autre depuis l'écran pourrait effacer une saisie toute récente.
  protected setLabel(s: number, f: number, locale: Locale, text: string): void {
    this.editFields(s, (fields) => replaceAt(fields, f, (field) => ({ ...field, label: { ...field.label, [locale]: text } })));
  }

  protected setOption(s: number, f: number, o: number, locale: Locale, text: string): void {
    this.editFields(s, (fields) =>
      replaceAt(fields, f, (field) => ({
        ...field,
        options: replaceAt(field.options ?? [], o, (option) => ({ ...option, label: { ...option.label, [locale]: text } })),
      })),
    );
  }

  protected setTitle(s: number, locale: Locale, text: string): void {
    this.edit((sections) => replaceAt(sections, s, (section) => ({ ...section, title: { ...section.title, [locale]: text } })));
  }

  protected patchField(s: number, f: number, patch: Partial<FormField>): void {
    this.editFields(s, (fields) => replaceAt(fields, f, (field) => ({ ...field, ...patch })));
  }

  protected addField(s: number): void {
    this.editFields(s, (fields) => [...fields, { id: newId('q'), type: 'yesno', label: EMPTY, required: true }]);
  }

  protected removeField(s: number, f: number): void {
    this.editFields(s, (fields) => this.without(fields, f));
  }

  protected moveUp(s: number, f: number): void {
    this.editFields(s, (fields) => fields.map((field, i) => (i === f - 1 ? fields[f]! : i === f ? fields[f - 1]! : field)));
  }

  protected addSection(): void {
    this.edit((sections) => [...sections, newSection()]);
  }

  protected removeSection(s: number): void {
    this.edit((sections) => this.without(sections, s));
  }

  protected async save(): Promise<void> {
    if (!(await this.store.saveDraft(this.id(), this.definition()))) return;
    this.dirty.set(false);
    this.saved.set(true);
  }

  protected async publish(): Promise<void> {
    if (await this.store.publish(this.id(), this.definition(), this.requiresRefill())) this.requiresRefill.set(true);
  }

  private editFields(s: number, change: (fields: readonly FormField[]) => readonly FormField[]): void {
    this.edit((sections) => replaceAt(sections, s, (section) => ({ ...section, fields: change(section.fields) })));
  }

  private edit(change: (sections: readonly FormSection[]) => readonly FormSection[]): void {
    this.definition.update(({ sections }) => ({ sections: change(sections) }));
    this.dirty.set(true);
  }
}
