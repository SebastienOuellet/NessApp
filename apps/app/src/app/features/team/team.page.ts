import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TeamStore } from '../../core/team.store';
import { formValues } from '../../shared/form-values';
import { PersonFields, personOf } from '../../shared/person-fields';

@Component({
  selector: 'ness-team-page',
  imports: [PersonFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-5">Équipe</h1>
    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    } @else if (added(); as email) {
      <p class="mb-4 rounded-lg bg-surface-2 p-3 text-sm" role="status">Accès créé. Une invitation part vers {{ email }}.</p>
    }

    <ul class="mb-6 divide-y divide-line rounded-xl border border-line bg-surface">
      @for (member of store.members(); track member.id) {
        <li class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span class="min-w-48 flex-1">
            <span class="block font-medium">{{ member.firstName }} {{ member.lastName }}</span>
            <span class="text-sm text-muted">{{ member.email }}</span>
          </span>
          <span class="tag">{{ member.disabled ? 'Accès retiré' : member.role === 'owner' ? 'Responsable' : 'Employé' }}</span>
          @if (member.role === 'employee') {
            <button type="button" class="btn" [disabled]="store.busy()" (click)="store.setDisabled(member.id, !member.disabled)">
              {{ member.disabled ? 'Redonner l’accès' : 'Retirer l’accès' }}
            </button>
          }
        </li>
      }
    </ul>

    <form class="panel space-y-4" (submit)="add($event)">
      <div>
        <h2>Ajouter un employé</h2>
        <p class="text-sm text-muted">Il consulte les dossiers clients, sans pouvoir les modifier.</p>
      </div>
      <ness-person-fields />
      <button type="submit" class="btn-primary" [disabled]="store.busy()">Ajouter et inviter</button>
    </form>
  `,
})
export class TeamPage {
  protected readonly store = inject(TeamStore);
  /** Courriel du dernier employé ajouté. */
  protected readonly added = signal<string | null>(null);

  constructor() {
    void this.store.load();
  }

  protected async add(event: Event): Promise<void> {
    const person = personOf(formValues(event));
    this.added.set(null);
    if (!(await this.store.add(person))) return;
    this.added.set(person.email);
    (event.target as HTMLFormElement).reset();
  }
}
