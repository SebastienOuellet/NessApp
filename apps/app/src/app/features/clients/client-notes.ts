import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { t } from '../../core/i18n';
import { NotesStore } from '../../core/notes.store';
import { formValues } from '../../shared/form-values';
import { CenterTime } from '../../shared/center-time';

/** Section « Notes de soin » du dossier. */
@Component({
  selector: 'ness-client-notes',
  imports: [CenterTime],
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
          <span class="label">{{ t('Nouvelle note. Vous pourrez la corriger pendant 60 minutes.', 'New note. You can correct it for 60 minutes.') }}</span>
          <textarea class="field" name="text" rows="3" required maxlength="10000"></textarea>
        </label>
        <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ t('Ajouter la note', 'Add note') }}</button>
      </form>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (note of store.notes(); track note.id) {
        <li class="px-4 py-3">
          <p class="text-sm text-muted">
            {{ note.createdAt | centerTime }}, {{ note.author }}
            @if (note.editedAt) {
              ({{ t('corrigée le', 'corrected') }} {{ note.editedAt | centerTime }})
            }
          </p>
          @if (editing() === note.id) {
            <form class="mt-2 space-y-3" (submit)="save($event, note.id)">
              <textarea class="field" name="text" rows="4" required maxlength="10000" [attr.aria-label]="t('Corriger la note', 'Correct the note')" [value]="note.text"></textarea>
              <div class="flex gap-3">
                <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ t('Enregistrer', 'Save') }}</button>
                <button type="button" class="btn" (click)="editing.set(null)">{{ t('Annuler', 'Cancel') }}</button>
              </div>
            </form>
          } @else {
            <p class="mt-1 break-words whitespace-pre-line">{{ note.text }}</p>
            @if (note.editableUntil && auth.can('notes:write')) {
              <button type="button" class="link mt-1 min-h-11 text-sm" (click)="editing.set(note.id)">{{ t('Corriger, jusqu’à', 'Correct, until') }} {{ note.editableUntil | centerTime: 'time' }}</button>
            }
          }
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
  protected readonly editing = signal<string | null>(null);

  constructor() {
    effect(() => void this.store.open(this.clientId()));
  }

  protected async save(event: Event, id: string): Promise<void> {
    if (await this.store.edit(this.clientId(), id, formValues(event)('text'))) this.editing.set(null);
  }

  protected async add(event: Event): Promise<void> {
    const text = formValues(event)('text');
    if (await this.store.add(this.clientId(), text)) (event.target as HTMLFormElement).reset();
  }
}
