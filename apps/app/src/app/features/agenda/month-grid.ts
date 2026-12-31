import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { calendarDays } from '@nessapp/domain';
import { locale, t } from '../../core/i18n';
import type { Appointment } from '../../core/models';

const SHOWN = 3;

/** Vue mois. Sur un téléphone, seulement le nombre de rendez-vous. */
@Component({
  selector: 'ness-month-grid',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block overflow-hidden rounded-xl border border-line bg-surface' },
  template: `
    <div class="grid grid-cols-7">
      @for (day of days().slice(0, 7); track day.date) {
        <div class="border-b border-line py-2 text-center text-sm font-medium" aria-hidden="true">{{ weekday(day.date) }}</div>
      }
      @for (day of days(); track day.date) {
        <div class="min-h-20 min-w-0 border-r border-b border-line p-1 nth-[7n]:border-r-0 sm:min-h-28" [class.bg-bg]="!day.inMonth">
          <a
            class="flex size-8 items-center justify-center rounded-full text-sm tabular-nums hover:bg-surface-2"
            [class.bg-accent!]="day.date === today()"
            [class.text-white]="day.date === today()"
            [class.text-muted]="!day.inMonth && day.date !== today()"
            routerLink="/agenda"
            [queryParams]="{ date: day.date, vue: 'day' }"
            [attr.aria-label]="full(day.date) + ', ' + count(day.items.length)"
            >{{ +day.date.slice(8) }}</a
          >
          @if (day.items.length) {
            <span class="mt-1 block text-center text-sm font-medium sm:hidden" aria-hidden="true">{{ day.items.length }}</span>
          }
          <div class="hidden sm:block">
            @for (a of day.items.slice(0, shown(day.items.length)); track a.id) {
              <button type="button" class="block w-full truncate rounded px-1 py-0.5 text-left text-xs hover:bg-surface-2" [class.opacity-60]="a.status !== 'booked'" (click)="chosen.emit(a.id)">
                <span class="tabular-nums">{{ a.time }}</span> {{ a.client.name }}
              </button>
            }
            @if (day.items.length > shown(day.items.length)) {
              <a class="block px-1 text-xs text-muted hover:underline" routerLink="/agenda" [queryParams]="{ date: day.date, vue: 'day' }">+ {{ day.items.length - shown(day.items.length) }} {{ t('autres', 'more') }}</a>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class MonthGrid {
  readonly date = input.required<string>();
  readonly today = input.required<string>();
  readonly appointments = input.required<readonly Appointment[]>();
  readonly chosen = output<string>();
  protected readonly t = t;

  protected readonly days = computed(() =>
    calendarDays('month', this.date()).map((date) => ({
      date,
      inMonth: date.slice(0, 7) === this.date().slice(0, 7),
      items: this.appointments().filter((a) => a.date === date),
    })),
  );

  /** Jamais « + 1 autre » : la ligne montrerait le rendez-vous lui-même. */
  protected readonly shown = (count: number) => (count > SHOWN + 1 ? SHOWN : SHOWN + 1);
  protected readonly count = (n: number) => `${n} ${t('rendez-vous', n === 1 ? 'appointment' : 'appointments')}`;
  protected readonly weekday = (date: string) => this.format(date, { weekday: 'short' });
  protected readonly full = (date: string) => this.format(date, { weekday: 'long', day: 'numeric', month: 'long' });

  private format(date: string, options: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(`${locale()}-CA`, { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
  }
}
