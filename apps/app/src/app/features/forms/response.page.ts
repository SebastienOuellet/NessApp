import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { visibleFieldIds, type AnswerValue, type FormField, type Locale } from '@nessapp/domain';
import { FormsStore } from '../../core/forms.store';
import { locale as staffLocale, t } from '../../core/i18n';

/** Un formulaire signé, avec les questions de sa version. Lecture seule. */
@Component({
  selector: 'ness-response-page',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.error(); as error) {
      <p class="alert" role="alert">{{ error }}</p>
    }
    @if (store.response(); as form) {
      <a [routerLink]="['/clients', form.clientId]" class="link">{{ t('Retour au dossier de', 'Back to the file of') }} {{ form.clientName }}</a>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <h1 class="mr-auto">{{ form.name[locale()] }}</h1>
        <button type="button" class="btn" (click)="chosenLocale.set(locale() === 'fr' ? 'en' : 'fr')">{{ locale() === 'fr' ? t('Voir en anglais', 'View in English') : t('Voir en français', 'View in French') }}</button>
      </div>
      <p class="mt-1 mb-5 text-muted">
        Version {{ form.version }}, {{ t('signée le', 'signed on') }} {{ form.signedAt | date: 'yyyy-MM-dd HH:mm' }}. {{ form.locale === 'en' ? t('Le client l’a lue en anglais.', 'The client read it in English.') : t('Le client l’a lue en français.', 'The client read it in French.') }}
      </p>
      <div class="space-y-5" [attr.lang]="locale()">
        @for (section of sections(); track section.id) {
          <section class="panel">
            <h2 class="mb-3">{{ section.title[locale()] }}</h2>
            <dl class="space-y-4">
              @for (row of section.rows; track row.field.id) {
                <div>
                  <dt class="whitespace-pre-line text-sm text-muted">{{ row.field.label[locale()] }}</dt>
                  @if (row.field.type !== 'info') {
                    <dd class="font-medium whitespace-pre-line" [class.text-rose-dark]="row.text === null">{{ row.text ?? t('Sans réponse', 'No answer') }}</dd>
                  }
                </div>
              }
            </dl>
          </section>
        }
        <section class="panel">
          <h2 class="mb-3">Signature</h2>
          <img [src]="form.signature" [alt]="t('Signature du client', 'Client signature')" class="w-full max-w-md rounded-lg border border-line bg-white" />
        </section>
      </div>
    } @else if (store.busy()) {
      <p class="text-muted">{{ t('Chargement…', 'Loading…') }}</p>
    }
  `,
})
export class ResponsePage {
  protected readonly t = t;
  readonly id = input.required<string>();
  protected readonly store = inject(FormsStore);
  protected readonly chosenLocale = signal<Locale | null>(null);
  protected readonly locale = computed<Locale>(() => this.chosenLocale() ?? staffLocale());
  protected readonly sections = computed(() => {
    const form = this.store.response();
    if (!form) return [];
    const visible = visibleFieldIds(form.definition, form.answers);
    return form.definition.sections.map((section) => ({
      ...section,
      rows: section.fields.filter((f) => visible.has(f.id)).map((field) => ({ field, text: answerText(field, form.answers[field.id], this.locale()) })),
    }));
  });

  constructor() {
    effect(() => void this.store.openResponse(this.id()));
  }
}

function answerText(field: FormField, value: AnswerValue | undefined, locale: Locale): string | null {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return locale === 'en' ? (value ? 'Yes' : 'No') : value ? 'Oui' : 'Non';
  if (!field.options) return String(value);
  const ids = typeof value === 'string' ? [value] : value;
  return field.options.filter((o) => ids.includes(o.id)).map((o) => o.label[locale]).join(', ');
}
