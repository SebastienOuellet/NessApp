import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { JournalStore } from '../../core/journal.store';
import type { Localized } from '@nessapp/domain';
import type { JournalEntry } from '../../core/models';
import { pick, t } from '../../core/i18n';
import { CenterTime } from '../../shared/center-time';

/** Verbe, avec son objet quand il en a un (« a modifié » + « le dossier de »). */
const VERBS: Record<string, Localized> = {
  read: { fr: 'a consulté', en: 'viewed' },
  create: { fr: 'a créé', en: 'created' },
  update: { fr: 'a modifié', en: 'changed' },
  archive: { fr: 'a archivé', en: 'archived' },
  restore: { fr: 'a restauré', en: 'restored' },
};
const OBJECTS: Record<string, Localized> = {
  client: { fr: 'le dossier de', en: 'the file of' },
  user: { fr: 'l’accès de', en: 'the access of' },
  center: { fr: 'le centre', en: 'the centre' },
};
const SENTENCES: Record<string, Localized> = {
  'send-form': { fr: 'a envoyé un formulaire à', en: 'sent a form to' },
  'read-form': { fr: 'a consulté un formulaire de', en: 'viewed a form from' },
  'add-note': { fr: 'a ajouté une note au dossier de', en: 'added a note to the file of' },
  'edit-note': { fr: 'a corrigé une note au dossier de', en: 'corrected a note in the file of' },
  'add-photo': { fr: 'a ajouté une photo au dossier de', en: 'added a photo to the file of' },
  'read-photo': { fr: 'a agrandi une photo du dossier de', en: 'enlarged a photo from the file of' },
  'delete-photo': { fr: 'a supprimé une photo du dossier de', en: 'deleted a photo from the file of' },
  book: { fr: 'a donné un rendez-vous à', en: 'booked an appointment for' },
  reschedule: { fr: 'a déplacé un rendez-vous de', en: 'rescheduled an appointment of' },
  'cancel-appointment': { fr: 'a annulé un rendez-vous de', en: 'cancelled an appointment of' },
  'restore-appointment': { fr: 'a rétabli un rendez-vous de', en: 'restored an appointment of' },
  'no-show': { fr: 'a noté l’absence de', en: 'marked as a no-show:' },
  impersonate: { fr: 'a ouvert une session de soutien en tant que', en: 'opened a support session as' },
  'impersonate-end': { fr: 'a terminé la session de soutien en tant que', en: 'ended the support session as' },
};

export function sentenceOf({ action, entity, label }: JournalEntry): string {
  if (action === 'fill-form') return t('a rempli un formulaire de santé', 'completed a health form');
  const sentence = SENTENCES[action];
  const [verb, object] = [VERBS[action], OBJECTS[entity]];
  return [...(sentence ? [pick(sentence)] : [verb ? pick(verb) : action, object ? pick(object) : entity]), label ?? ''].filter(Boolean).join(' ');
}

@Component({
  selector: 'ness-journal-page',
  imports: [CenterTime, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t('Journal d’accès', 'Access log') }}</h1>
    <p class="mt-1 mb-5 text-muted">
      @if (dossier(); as id) {
        {{ t('Un seul dossier.', 'One file only.') }} <a [routerLink]="['/clients', id]" class="link">{{ t('Retour au dossier', 'Back to file') }}</a>
      } @else {
        {{ t('Qui a consulté, modifié ou rempli quoi : les 200 dernières actions.', 'Who viewed, changed or completed what: the last 200 actions.') }}
      }
    </p>
    @if (store.error(); as error) {
      <p class="alert" role="alert">{{ error }}</p>
    } @else {
      <ol class="divide-y divide-line rounded-xl border border-line bg-surface">
        @for (entry of store.entries(); track entry.id) {
          <li class="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3">
            <time class="w-36 text-sm text-muted tabular-nums" [attr.datetime]="entry.at">{{ entry.at | centerTime }}</time>
            <span class="flex-1"><span class="font-medium">{{ entry.actor ?? entry.label ?? t('Client', 'Client') }}</span> {{ sentence(entry) }}</span>
            @if (entry.support) {
              <span class="tag bg-rose-light! text-rose-dark!">{{ t('Soutien NessApp', 'NessApp support') }}</span>
            }
          </li>
        } @empty {
          <li class="px-4 py-8 text-center text-muted">{{ store.loading() ? t('Chargement…', 'Loading…') : t('Aucune action pour l’instant.', 'No activity yet.') }}</li>
        }
      </ol>
    }
  `,
})
export class JournalPage {
  protected readonly t = t;
  /** `?dossier=<id du client>` */
  readonly dossier = input<string>();
  protected readonly store = inject(JournalStore);
  protected readonly sentence = sentenceOf;

  constructor() {
    effect(() => void this.store.load(this.dossier()));
  }
}
