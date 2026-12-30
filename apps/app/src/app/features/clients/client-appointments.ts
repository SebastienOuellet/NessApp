import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AgendaStore } from '../../core/agenda.store';
import { AuthService } from '../../core/auth.service';
import { t } from '../../core/i18n';
import { AppointmentRow } from '../agenda/appointment-row';

/** Section « Rendez-vous » du dossier. */
@Component({
  selector: 'ness-client-appointments',
  imports: [AppointmentRow, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-6 block' },
  template: `
    <div class="mb-2 flex items-center justify-between gap-3">
      <h2>{{ t('Rendez-vous', 'Appointments') }}</h2>
      @if (auth.can('agenda:write')) {
        <a routerLink="/agenda/nouveau" [queryParams]="{ client: clientId() }" class="btn">{{ t('Nouveau rendez-vous', 'New appointment') }}</a>
      }
    </div>
    @if (store.error(); as error) {
      <p class="alert mb-3" role="alert">{{ error }}</p>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (appointment of store.appointments(); track appointment.id) {
        <li><ness-appointment-row inFile [appointment]="appointment" /></li>
      } @empty {
        <li class="px-4 py-6 text-center text-muted">{{ store.busy() ? t('Chargement…', 'Loading…') : t('Aucun rendez-vous pour l’instant.', 'No appointments yet.') }}</li>
      }
    </ul>
  `,
})
export class ClientAppointments {
  readonly clientId = input.required<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(AgendaStore);
  protected readonly t = t;

  constructor() {
    effect(() => void this.store.openClient(this.clientId()));
  }
}
