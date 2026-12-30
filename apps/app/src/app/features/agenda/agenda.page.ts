import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { addDays } from '@nessapp/domain';
import { AgendaStore } from '../../core/agenda.store';
import { AuthService } from '../../core/auth.service';
import { locale, t } from '../../core/i18n';
import { AppointmentRow } from './appointment-row';

@Component({
  selector: 'ness-agenda-page',
  imports: [AppointmentRow, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 class="first-letter:uppercase">{{ title() }}</h1>
      @if (auth.can('agenda:write')) {
        <a routerLink="/agenda/nouveau" [queryParams]="{ date: day() }" class="btn-primary">{{ t('Nouveau rendez-vous', 'New appointment') }}</a>
      }
    </div>

    <div class="mb-4 flex flex-wrap items-end gap-3">
      <button type="button" class="btn" [attr.aria-label]="t('Jour précédent', 'Previous day')" (click)="go(-1)">←</button>
      <button type="button" class="btn" (click)="open(today())">{{ t('Aujourd’hui', 'Today') }}</button>
      <button type="button" class="btn" [attr.aria-label]="t('Jour suivant', 'Next day')" (click)="go(1)">→</button>
      <label><span class="label">Date</span><input class="field" type="date" #picker [value]="day()" (change)="picker.value && open(picker.value)" /></label>
      <label class="min-w-48">
        <span class="label">{{ t('Personne', 'Person') }}</span>
        <select class="field" #who (change)="chosen.set(who.value)">
          <option value="" [selected]="person() === ''">{{ t('Toute l’équipe', 'Whole team') }}</option>
          @for (p of store.practitioners(); track p.id) {
            <option [value]="p.id" [selected]="p.id === person()">{{ p.firstName }} {{ p.lastName }}</option>
          }
        </select>
      </label>
    </div>

    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (appointment of visible(); track appointment.id) {
        <li><ness-appointment-row [appointment]="appointment" /></li>
      } @empty {
        <li class="px-4 py-8 text-center text-muted">
          {{ store.busy() ? t('Chargement…', 'Loading…') : t('Aucun rendez-vous ce jour-là.', 'No appointments that day.') }}
        </li>
      }
    </ul>
  `,
})
export class AgendaPage {
  /** `?date=AAAA-MM-JJ` ; aujourd'hui par défaut. */
  readonly date = input<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(AgendaStore);
  private readonly router = inject(Router);
  protected readonly t = t;

  protected readonly today = this.auth.today;
  protected readonly day = computed(() => this.date() ?? this.today());
  protected readonly title = computed(() =>
    new Intl.DateTimeFormat(`${locale()}-CA`, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${this.day()}T00:00:00Z`)),
  );
  /** `null` = pas encore choisi : un employé voit d'abord sa journée, un responsable toute l'équipe. */
  protected readonly chosen = signal<string | null>(null);
  protected readonly person = computed(() => this.chosen() ?? (this.auth.profile()?.role === 'employee' ? this.auth.profile()!.id : ''));
  protected readonly visible = computed(() => (this.store.appointments() ?? []).filter((a) => !this.person() || a.employee.id === this.person()));

  constructor() {
    void this.store.loadPractitioners();
    effect(() => void this.store.openDay(this.day()));
  }

  protected go(days: number): void {
    this.open(addDays(this.day(), days));
  }

  protected open(date: string): void {
    void this.router.navigate([], { queryParams: { date } });
  }
}
