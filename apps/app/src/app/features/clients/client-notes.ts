import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { t } from '../../core/i18n';
import { NotesStore } from '../../core/notes.store';
import { formValues } from '../../shared/form-values';

/** Section « Notes de soin » du dossier. */
@Component({
  selector: 'ness-client-notes',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-6 block' },
  template: `
    <h2 class="mb-2">{{ t('Notes de soin', 'Treatment notes') }}</h2>
    @if (store.error(); as error) {
      <p class="alert mb-3" role="alert">{{ error }}</p>
    }
    @if (auth.can('notes:write')) {
      <form class="panel mb-3 space-y-3" (submit)="add($event)">
        <label class="block">
          <span class="label">{{ t('Nouvelle note. Elle ne pourra plus être modifiée : pour corriger, ajoutez-en une autre.', 'New note. It cannot be edited later: to correct it, add another one.') }}</span>
          <textarea class="field" name="text" rows="3" required maxlength="10000"></textarea>
        </label>
        <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ t('Ajouter la note', 'Add note') }}</button>
      </form>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (note of store.notes(); track note.id) {
        <li class="px-4 py-3">
          <p class="text-sm text-muted">{{ note.createdAt | date: 'yyyy-MM-dd HH:mm' }}, {{ note.author }}</p>
          <p class="mt-1 break-words whitespace-pre-line">{{ note.text }}</p>
        </li>
      } @empty {
        <li class="px-4 py-6 text-center text-muted">{{ store.busy() ? t('Chargement…', 'Loading…') : t('Aucune note pour l’instant.', 'No notes yet.') }}</li>
      }
    </ul>
  `,
})
export class ClientNotes {
  readonly clientId = input.required<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(NotesStore);
  protected readonly t = t;

  constructor() {
    effect(() => void this.store.open(this.clientId()));
  }

  protected async add(event: Event): Promise<void> {
    const text = formValues(event)('text');
    if (await this.store.add(this.clientId(), text)) (event.target as HTMLFormElement).reset();
  }
}
