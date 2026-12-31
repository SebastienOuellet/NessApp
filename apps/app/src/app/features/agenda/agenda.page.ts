import { ChangeDetectionStrategy, Component, computed, effect, type ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CALENDAR_VIEWS, calendarDays, type CalendarView, moveCalendar } from '@nessapp/domain';
import { AgendaStore } from '../../core/agenda.store';
import { AuthService } from '../../core/auth.service';
import { locale, t } from '../../core/i18n';
import type { Appointment } from '../../core/models';
import { AppointmentRow } from './appointment-row';
import { MonthGrid } from './month-grid';
import { type GridColumn, TimeGrid } from './time-grid';

const VIEW_KEY = 'nessapp.agenda';
const isView = (value: unknown): value is CalendarView => CALENDAR_VIEWS.includes(value as CalendarView);
const savedView = (): CalendarView => {
  const saved = localStorage.getItem(VIEW_KEY);
  return isView(saved) ? saved : 'week';
};

@Component({
  selector: 'ness-agenda-page',
  imports: [AppointmentRow, MonthGrid, RouterLink, TimeGrid],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 class="first-letter:uppercase">{{ title() }}</h1>
      @if (auth.can('agenda:write')) {
        <a routerLink="/agenda/nouveau" [queryParams]="{ date: day() }" class="btn-primary">{{ t('Nouveau rendez-vous', 'New appointment') }}</a>
      }
    </div>

    <div class="mb-4 flex flex-wrap items-end gap-3">
      <button type="button" class="btn" [attr.aria-label]="t('Précédent', 'Previous')" (click)="open(move(view(), day(), -1))">←</button>
      <button type="button" class="btn" (click)="open(today())">{{ t('Aujourd’hui', 'Today') }}</button>
      <button type="button" class="btn" [attr.aria-label]="t('Suivant', 'Next')" (click)="open(move(view(), day(), 1))">→</button>
      <div class="flex rounded-lg border border-line bg-surface p-1" role="group" [attr.aria-label]="t('Vue', 'View')">
        @for (v of views; track v) {
          <button type="button" class="min-h-9 rounded-md px-3 font-medium text-muted" [class.bg-accent]="v === view()" [class.text-white!]="v === view()" [attr.aria-pressed]="v === view()" (click)="open(day(), v)">
            {{ v === 'day' ? t('Jour', 'Day') : v === 'week' ? t('Semaine', 'Week') : t('Mois', 'Month') }}
          </button>
        }
      </div>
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
    <p class="mb-2 text-sm text-muted" role="status">
      {{ store.appointments() ? (visible().length ? '' : t('Aucun rendez-vous.', 'No appointments.')) : store.busy() ? t('Chargement…', 'Loading…') : '' }}
    </p>
    @if (view() === 'month') {
      <ness-month-grid [date]="day()" [today]="today()" [appointments]="visible()" (chosen)="show($event)" />
    } @else {
      <ness-time-grid [columns]="columns()" [team]="team()" (chosen)="show($event)" />
    }

    <dialog #details class="m-auto w-full max-w-2xl rounded-xl border border-line bg-surface p-0 backdrop:bg-black/40" [attr.aria-label]="t('Rendez-vous', 'Appointment')">
      @if (selected(); as a) {
        <p class="px-4 pt-4 text-sm text-muted first-letter:uppercase">{{ format(a.date, { weekday: 'long', day: 'numeric', month: 'long' }) }}</p>
        @if (store.error(); as error) {
          <p class="alert mx-4 mt-3" role="alert">{{ error }}</p>
        }
        <ness-appointment-row [appointment]="a" />
      }
      <div class="flex justify-end border-t border-line p-4"><button type="button" class="btn" (click)="details.close()">{{ t('Fermer', 'Close') }}</button></div>
    </dialog>
  `,
})
export class AgendaPage {
  /** `?date=AAAA-MM-JJ` ; aujourd'hui par défaut. */
  readonly date = input<string>();
  /** `?vue=day|week|month` ; la dernière utilisée par défaut. */
  readonly vue = input<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(AgendaStore);
  private readonly router = inject(Router);
  protected readonly t = t;
  protected readonly views = CALENDAR_VIEWS;
  protected readonly move = moveCalendar;

  protected readonly today = this.auth.today;
  protected readonly day = computed(() => this.date() ?? this.today());
  protected readonly view = computed<CalendarView>(() => {
    const vue = this.vue();
    return isView(vue) ? vue : savedView();
  });
  private readonly days = computed(() => calendarDays(this.view(), this.day()));
  protected readonly title = computed(() => {
    if (this.view() === 'day') return this.format(this.day(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (this.view() === 'month') return this.format(this.day(), { month: 'long', year: 'numeric' });
    const [first, last] = [this.days()[0]!, this.days().at(-1)!];
    const long = { day: 'numeric', month: 'long', year: 'numeric' } as const;
    return `${this.format(first, long)} ${t('au', 'to')} ${this.format(last, long)}`;
  });

  /** `null` = pas encore choisi : un employé voit d'abord ses rendez-vous, un responsable toute l'équipe. */
  protected readonly chosen = signal<string | null>(null);
  protected readonly person = computed(() => this.chosen() ?? (this.auth.profile()?.role === 'employee' ? this.auth.profile()!.id : ''));
  /** Les annulés seulement dans la vue jour, où on peut les rétablir. */
  protected readonly visible = computed(() =>
    (this.store.appointments() ?? []).filter((a) => (!this.person() || a.employee.id === this.person()) && (this.view() === 'day' || a.status !== 'cancelled')),
  );
  protected readonly team = computed(() => this.store.practitioners().map((p) => p.id));
  protected readonly columns = computed<GridColumn[]>(() => {
    const items = this.visible();
    if (this.view() === 'week')
      return this.days().map((date) => ({
        key: date,
        label: this.format(date, { weekday: 'short', day: 'numeric' }),
        date,
        employeeId: null,
        today: date === this.today(),
        linked: true,
        items: items.filter((a) => a.date === date),
      }));
    // Une personne partie garde sa colonne les jours où elle avait des rendez-vous.
    const people = new Map([...this.store.practitioners().map((p) => [p.id, `${p.firstName} ${p.lastName}`.trim()] as const), ...items.map((a) => [a.employee.id, a.employee.name] as const)]);
    return [...people]
      .filter(([id]) => !this.person() || id === this.person())
      .map(([id, label]) => ({ key: id, label, date: this.day(), employeeId: id, today: false, linked: false, items: items.filter((a: Appointment) => a.employee.id === id) }));
  });

  private readonly details = viewChild.required<ElementRef<HTMLDialogElement>>('details');
  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(() => this.store.appointments()?.find((a) => a.id === this.selectedId()) ?? null);

  constructor() {
    void this.store.loadPractitioners();
    effect(() => void this.store.openDays(this.days()[0]!, this.days().length));
    effect(() => localStorage.setItem(VIEW_KEY, this.view()));
  }

  protected open(date: string, vue = this.view()): void {
    void this.router.navigate([], { queryParams: { date, vue } });
  }

  protected show(id: string): void {
    this.selectedId.set(id);
    this.details().nativeElement.showModal();
  }

  protected format(date: string, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(`${locale()}-CA`, { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  }
}
