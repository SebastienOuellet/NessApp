import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { visibleFieldIds, type AnswerError, type AnswerValue, type Answers, type FormDefinition, type FormField, type Locale } from '@nessapp/domain';

const TEXTS = {
  fr: { yes: 'Oui', no: 'Non', optional: '(facultatif)', required: 'Réponse requise', invalid: 'Réponse invalide' },
  en: { yes: 'Yes', no: 'No', optional: '(optional)', required: 'Answer required', invalid: 'Invalid answer' },
} as const;

/** Dessine n'importe quelle version d'un formulaire de santé. Rien n'est coché d'avance : un oubli ne ressemble jamais à un « non ». */
@Component({
  selector: 'ness-form-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block space-y-5', '[attr.lang]': 'locale()' },
  template: `
    @for (section of definition().sections; track section.id) {
      <section class="panel space-y-6">
        <h2>{{ section.title[locale()] }}</h2>
        @for (field of section.fields; track field.id) {
          @if (visible().has(field.id)) {
            @let error = errors()[field.id];
            @let id = prefix() + field.id;
            <div [attr.data-field]="field.id">
              @switch (field.type) {
                @case ('info') {
                  <p class="whitespace-pre-line text-muted">{{ field.label[locale()] }}</p>
                }
                @case ('consent') {
                  <label class="flex min-h-11 items-start gap-3">
                    <input type="checkbox" class="mt-0.5 size-6 shrink-0 accent-accent" [checked]="answers()[field.id] === true" [attr.aria-invalid]="!!error" (change)="set(field, checked($event))" />
                    <span class="whitespace-pre-line">{{ field.label[locale()] }} @if (!field.required) {<span class="text-muted">{{ t().optional }}</span>}</span>
                  </label>
                }
                @case ('yesno') {
                  <fieldset>
                    <legend class="mb-2 font-medium">{{ field.label[locale()] }} @if (!field.required) {<span class="font-normal text-muted">{{ t().optional }}</span>}</legend>
                    <div class="flex gap-3">
                      @for (choice of [true, false]; track choice) {
                        <label class="btn min-w-24 gap-2 has-checked:border-accent has-checked:bg-surface-2">
                          <input type="radio" class="size-5 accent-accent" [name]="id" [checked]="answers()[field.id] === choice" (change)="set(field, choice)" />
                          {{ choice ? t().yes : t().no }}
                        </label>
                      }
                    </div>
                  </fieldset>
                }
                @case ('choice') {
                  <fieldset>
                    <legend class="mb-1 font-medium">{{ field.label[locale()] }} @if (!field.required) {<span class="font-normal text-muted">{{ t().optional }}</span>}</legend>
                    @for (option of field.options; track option.id) {
                      <label class="flex min-h-11 items-center gap-3">
                        <input type="radio" class="size-5 shrink-0 accent-accent" [name]="id" [checked]="answers()[field.id] === option.id" (change)="set(field, option.id)" />
                        {{ option.label[locale()] }}
                      </label>
                    }
                  </fieldset>
                }
                @case ('choices') {
                  <fieldset>
                    <legend class="mb-1 font-medium">{{ field.label[locale()] }} @if (!field.required) {<span class="font-normal text-muted">{{ t().optional }}</span>}</legend>
                    @for (option of field.options; track option.id) {
                      <label class="flex min-h-11 items-center gap-3">
                        <input type="checkbox" class="size-5 shrink-0 accent-accent" [checked]="chosen(field).includes(option.id)" (change)="toggle(field, option.id, checked($event))" />
                        {{ option.label[locale()] }}
                      </label>
                    }
                  </fieldset>
                }
                @default {
                  <label class="mb-1 block font-medium" [attr.for]="id">{{ field.label[locale()] }} @if (!field.required) {<span class="font-normal text-muted">{{ t().optional }}</span>}</label>
                  @if (field.type === 'textarea') {
                    <textarea class="field" rows="3" maxlength="5000" [id]="id" [value]="text(field)" [attr.aria-invalid]="!!error" (input)="set(field, value($event))"></textarea>
                  } @else {
                    <input class="field" maxlength="5000" autocomplete="off" [class.max-w-52]="field.type === 'date'" [type]="field.type" [id]="id" [value]="text(field)" [attr.aria-invalid]="!!error" (input)="set(field, value($event))" />
                  }
                }
              }
              @if (error) {
                <p class="mt-1 text-sm font-medium text-rose-dark">{{ t()[error] }}</p>
              }
            </div>
          }
        }
      </section>
    }
  `,
})
export class FormFields {
  readonly definition = input.required<FormDefinition>();
  readonly locale = input.required<Locale>();
  readonly errors = input<Readonly<Record<string, AnswerError>>>({});
  /** Distingue deux formulaires affichés sur la même page. */
  readonly prefix = input('champ-');
  readonly answers = model<Answers>({});

  protected readonly t = computed(() => TEXTS[this.locale()]);
  protected readonly visible = computed(() => visibleFieldIds(this.definition(), this.answers()));

  protected readonly value = (event: Event) => (event.target as HTMLInputElement).value;
  protected readonly checked = (event: Event) => (event.target as HTMLInputElement).checked;

  protected set(field: FormField, value: AnswerValue): void {
    this.answers.update((answers) => ({ ...answers, [field.id]: value }));
  }

  protected text(field: FormField): string {
    const value = this.answers()[field.id];
    return typeof value === 'string' ? value : '';
  }

  protected chosen(field: FormField): readonly string[] {
    const value = this.answers()[field.id];
    return Array.isArray(value) ? value : [];
  }

  protected toggle(field: FormField, option: string, on: boolean): void {
    this.set(field, on ? [...this.chosen(field), option] : this.chosen(field).filter((id) => id !== option));
  }
}
