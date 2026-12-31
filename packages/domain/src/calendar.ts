import { addMonths } from './forms.js';
import { addDays } from './schedule.js';

export const CALENDAR_VIEWS = ['day', 'week', 'month'] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const sundayOf = (date: string) => addDays(date, -utc(date).getUTCDay());
const monthsLater = (date: string, months: number) => addMonths(utc(date), months).toISOString().slice(0, 10);
const range = (first: string, count: number) => Array.from({ length: count }, (_, i) => addDays(first, i));

/** Jours affichés autour de `date`. Semaines du dimanche au samedi ; un mois montre ses semaines complètes. */
export function calendarDays(view: CalendarView, date: string): string[] {
  if (view === 'day') return [date];
  if (view === 'week') return range(sundayOf(date), 7);
  const first = `${date.slice(0, 7)}-01`;
  const last = addDays(monthsLater(first, 1), -1);
  const start = sundayOf(first);
  const days = (utc(sundayOf(last)).getTime() - utc(start).getTime()) / 86_400_000 + 7;
  return range(start, days);
}

/** Jour, semaine ou mois suivant (`1`) ou précédent (`-1`). */
export const moveCalendar = (view: CalendarView, date: string, step: 1 | -1): string =>
  view === 'month' ? monthsLater(date, step) : addDays(date, step * (view === 'week' ? 7 : 1));

export const minutesOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export interface Placed<T> {
  readonly item: T;
  readonly start: number;
  readonly end: number;
  readonly lane: number;
  /** Nombre de couloirs du groupe : la largeur est 1/lanes. */
  readonly lanes: number;
}

/** Rendez-vous d'une même colonne : ceux qui se chevauchent se partagent la largeur. */
export function placeInLanes<T extends { readonly time: string; readonly durationMinutes: number }>(items: readonly T[]): Placed<T>[] {
  const sorted = items
    .map((item) => ({ item, start: minutesOf(item.time), end: Math.min(minutesOf(item.time) + item.durationMinutes, 1440) }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: Placed<T>[] = [];
  let group: Omit<Placed<T>, 'lanes'>[] = [];
  let laneEnds: number[] = [];
  const close = () => {
    placed.push(...group.map((g) => ({ ...g, lanes: laneEnds.length })));
    group = [];
    laneEnds = [];
  };
  for (const entry of sorted) {
    if (group.length > 0 && entry.start >= Math.max(...laneEnds)) close();
    const free = laneEnds.findIndex((end) => end <= entry.start);
    const lane = free < 0 ? laneEnds.length : free;
    laneEnds[lane] = entry.end;
    group.push({ ...entry, lane });
  }
  close();
  return placed;
}
