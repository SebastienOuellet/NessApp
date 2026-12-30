import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { JournalStore } from '../../core/journal.store';
import type { JournalEntry } from '../../core/models';

const VERBS: Record<string, string> = {
  read: 'a consulté',
  create: 'a créé',
  update: 'a modifié',
  archive: 'a archivé',
  'send-form': 'a envoyé un formulaire à',
  'read-form': 'a consulté un formulaire de',
  restore: 'a restauré',
  impersonate: 'a ouvert une session de soutien en tant que',
  'impersonate-end': 'a terminé la session de soutien en tant que',
};
const OBJECTS: Record<string, string> = { client: 'le dossier de', user: 'l’accès de', center: 'le centre' };

export function sentenceOf({ action, entity, label }: JournalEntry): string {
  const verb = VERBS[action] ?? action;
  return [verb, /impersonate|-form$/.test(action) ? '' : (OBJECTS[entity] ?? entity), label ?? ''].filter(Boolean).join(' ');
}

@Component({
  selector: 'ness-journal-page',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>Journal d’accès</h1>
    <p class="mt-1 mb-5 text-muted">
      @if (dossier(); as id) {
        Un seul dossier. <a [routerLink]="['/clients', id]" class="link">Retour au dossier</a>
      } @else {
        Qui a consulté ou modifié quoi : les 200 dernières actions.
      }
    </p>
    @if (store.error(); as error) {
      <p class="alert" role="alert">{{ error }}</p>
    } @else {
      <ol class="divide-y divide-line rounded-xl border border-line bg-surface">
        @for (entry of store.entries(); track entry.id) {
          <li class="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3">
            <time class="w-36 text-sm text-muted tabular-nums" [attr.datetime]="entry.at">{{ entry.at | date: 'yyyy-MM-dd HH:mm' }}</time>
            <span class="flex-1"><span class="font-medium">{{ entry.actor }}</span> {{ sentence(entry) }}</span>
            @if (entry.support) {
              <span class="tag bg-rose-light! text-rose-dark!">Soutien NessApp</span>
            }
          </li>
        } @empty {
          <li class="px-4 py-8 text-center text-muted">{{ store.loading() ? 'Chargement…' : 'Aucune action pour l’instant.' }}</li>
        }
      </ol>
    }
  `,
})
export class JournalPage {
  /** `?dossier=<id du client>` */
  readonly dossier = input<string>();
  protected readonly store = inject(JournalStore);
  protected readonly sentence = sentenceOf;

  constructor() {
    effect(() => void this.store.load(this.dossier()));
  }
}
