import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { minutesOf, placeInLanes } from '@nessapp/domain';
import { AuthService } from '../../core/auth.service';
import { pick, t } from '../../core/i18n';
import type { Appointment } from '../../core/models';

/** Une colonne : une personne (vue jour) ou un jour (vue semaine). */
export interface GridColumn {
  readonly key: string;
  readonly label: string;
  readonly date: string;
  readonly employeeId: string | null;
  readonly today: boolean;
  /** Le titre mène à la vue de ce jour. */
  readonly linked: boolean;
  readonly items: readonly Appointment[];
}

const HOUR_HEIGHT = 72;
/** Une teinte par personne, dans les couleurs de NessApp. */
const TINTS = ['#e3ebee', '#e7ece3', '#f3e6d8', '#ebe4ef', '#f1e2e1', '#e8e4d2'];

/** Grille horaire des vues jour et semaine. */
@Component({
  selector: 'ness-time-grid',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block overflow-x-auto rounded-xl border border-line bg-surface' },
  template: `
    <div class="grid" [style.grid-template-columns]="'3.5rem repeat(' + columns().length + ', minmax(7rem, 1fr))'">
      <div class="sticky left-0 z-2 border-b border-line bg-surface"></div>
      @for (column of columns(); track column.key) {
        <div class="border-b border-l border-line px-2 py-2 text-center text-sm font-medium" [class.bg-surface-2]="column.today">
          @if (column.linked) {
            <a class="hover:underline" routerLink="/agenda" [queryParams]="{ date: column.date, vue: 'day' }">{{ column.label }}</a>
          } @else {
            {{ column.label }}
          }
        </div>
      }
      <div class="sticky left-0 z-2 bg-surface text-right text-xs text-muted tabular-nums" aria-hidden="true">
        @for (hour of hours(); track hour) {
          <div class="pt-1 pr-2" [style.height.px]="hourHeight">{{ clock(hour) }}</div>
        }
      </div>
      @for (column of columns(); track column.key) {
        <div class="relative border-l border-line">
          <!-- Raccourci à la souris ; au clavier, le bouton « Nouveau rendez-vous ». -->
          @for (hour of hours(); track hour) {
            @if (auth.can('agenda:write')) {
              <a
                class="block border-b border-line/60 hover:bg-surface-2/60"
                tabindex="-1"
                aria-hidden="true"
                [style.height.px]="hourHeight"
                routerLink="/agenda/nouveau"
                [queryParams]="{ date: column.date, time: clock(hour), employee: column.employeeId }"
              ></a>
            } @else {
              <div class="border-b border-line/60" [style.height.px]="hourHeight"></div>
            }
          }
          @for (p of placed().get(column.key); track p.item.id) {
            @let a = p.item;
            <button
              type="button"
              class="absolute flex flex-col overflow-hidden rounded-md border border-black/10 px-1.5 py-0.5 text-left text-xs leading-tight hover:border-accent"
              [class.opacity-60]="a.status !== 'booked'"
              [class.line-through]="a.status === 'cancelled'"
              [style.background]="tint(a.employee.id)"
              [style.top.px]="top(p.start)"
              [style.height.px]="height(p.start, p.end)"
              [style.left.%]="(p.lane * 100) / p.lanes"
              [style.width.%]="100 / p.lanes"
              (click)="chosen.emit(a.id)"
            >
              @if (a.status === 'booked' && needsAttention(a); as why) {
                <span class="absolute top-1 right-1 size-2 rounded-full bg-rose-dark" [title]="why"><span class="sr-only">{{ why }}</span></span>
              }
              <span class="pr-2"><span class="tabular-nums">{{ a.time }}</span>&ngsp;<span class="font-medium">{{ a.client.name }}</span></span>
              <span class="block">{{ pick(a.service.name) }}@if (column.employeeId === null) {, {{ a.employee.name }}}</span>
              @if (a.status === 'no-show') {
                <span class="block">{{ t('Absent', 'No-show') }}</span>
              }
            </button>
          }
        </div>
      }
    </div>
  `,
})
export class TimeGrid {
  readonly columns = input.required<readonly GridColumn[]>();
  /** Toute l'équipe, dans l'ordre : garde la même teinte à chacun d'une vue à l'autre. */
  readonly team = input.required<readonly string[]>();
  readonly chosen = output<string>();
  protected readonly auth = inject(AuthService);
  protected readonly t = t;
  protected readonly pick = pick;
  protected readonly hourHeight = HOUR_HEIGHT;

  protected readonly placed = computed(() => new Map(this.columns().map((c) => [c.key, placeInLanes(c.items)])));
  /** De 8 h à 18 h, étirée pour montrer tous les rendez-vous. */
  protected readonly hours = computed(() => {
    const items = this.columns().flatMap((c) => c.items);
    const first = Math.min(8, ...items.map((a) => Math.floor(minutesOf(a.time) / 60)));
    const last = Math.min(24, Math.max(18, ...items.map((a) => Math.ceil((minutesOf(a.time) + a.durationMinutes) / 60))));
    return Array.from({ length: last - first }, (_, i) => first + i);
  });

  protected readonly clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  protected readonly top = (minutes: number) => ((minutes - this.hours()[0]! * 60) * HOUR_HEIGHT) / 60;
  /** Au moins une ligne lisible, même pour un soin de 5 minutes. */
  protected readonly height = (start: number, end: number) => Math.max(((end - start) * HOUR_HEIGHT) / 60 - 2, 18);
  protected readonly tint = (employeeId: string) => TINTS[Math.max(this.team().indexOf(employeeId), 0) % TINTS.length];

  protected needsAttention(a: Appointment): string {
    return [a.client.hasHealthAlert ? t('Alerte santé', 'Health alert') : '', a.missingForms.length ? t('Formulaire à remplir', 'Form to complete') : ''].filter(Boolean).join(', ');
  }
}
