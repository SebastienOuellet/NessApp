import { booleanAttribute, ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AgendaStore } from '../../core/agenda.store';
import { AuthService } from '../../core/auth.service';
import { pick, t } from '../../core/i18n';
import type { Appointment } from '../../core/models';

/** Un rendez-vous, dans l'agenda (avec le client) ou dans le dossier (avec la date). */
@Component({
  selector: 'ness-appointment-row',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3' },
  template: `
    @let a = appointment();
    <span class="tabular-nums" [class.line-through]="a.status === 'cancelled'">
      @if (inFile()) {
        <span class="block text-sm text-muted">{{ a.date }}</span>
      }
      <span class="font-medium">{{ a.time }}</span><span class="text-muted">–{{ a.endTime }}</span>
    </span>
    <span class="min-w-48 flex-1">
      @if (!inFile()) {
        <a class="link" [routerLink]="['/clients', a.client.id]">{{ a.client.name }}</a>
      }
      <span class="block" [class.text-sm]="!inFile()">{{ pick(a.service.name) }}, {{ t('avec', 'with') }} {{ a.employee.name }}</span>
    </span>
    @if (a.status === 'cancelled') {
      <span class="tag">{{ t('Annulé', 'Cancelled') }}</span>
    } @else if (a.status === 'no-show') {
      <span class="tag bg-rose-light! text-rose-dark!">{{ t('Absent', 'No-show') }}</span>
    } @else {
      @if (!inFile() && a.client.hasHealthAlert) {
        <span class="tag bg-rose-light! text-rose-dark!">{{ t('Alerte santé', 'Health alert') }}</span>
      }
      @for (form of a.missingForms; track form.templateId) {
        <span class="tag" [class.bg-rose-light!]="!form.pending" [class.text-rose-dark!]="!form.pending">
          {{ form.pending ? t('En attente du client :', 'Waiting for client:') : t('À remplir :', 'To complete:') }} {{ pick(form.name) }}
        </span>
      }
    }
    @if (auth.can('agenda:write')) {
      <span class="flex gap-2">
        @if (a.status === 'booked') {
          @if (a.past) {
            <button type="button" class="btn" [disabled]="store.busy()" (click)="store.setStatus(a.id, 'no-show')">{{ t('Marquer absent', 'Mark no-show') }}</button>
          } @else {
            <a class="btn" [routerLink]="['/agenda', a.id, 'modifier']">{{ t('Déplacer', 'Reschedule') }}</a>
            <button type="button" class="btn" [disabled]="store.busy()" (click)="store.setStatus(a.id, 'cancelled')">{{ t('Annuler', 'Cancel') }}</button>
          }
        } @else {
          <button type="button" class="btn" [disabled]="store.busy()" (click)="store.setStatus(a.id, 'booked')">{{ t('Rétablir', 'Restore') }}</button>
        }
      </span>
    }
  `,
})
export class AppointmentRow {
  readonly appointment = input.required<Appointment>();
  readonly inFile = input(false, { transform: booleanAttribute });
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(AgendaStore);
  protected readonly t = t;
  protected readonly pick = pick;
}
