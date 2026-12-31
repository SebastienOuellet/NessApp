import { describe, expect, it } from 'vitest';
import { calendarDays, moveCalendar, noteEditableUntil, placeInLanes } from '../src/index.js';

describe('calendrier', () => {
  it('semaine du dimanche au samedi ; mois en semaines complètes', () => {
    expect(calendarDays('day', '2026-12-30')).toEqual(['2026-12-30']);
    const week = calendarDays('week', '2026-12-30');
    expect([week.length, week[0], week[6]]).toEqual([7, '2026-12-27', '2027-01-02']);
    const month = calendarDays('month', '2026-12-30');
    expect([month.length, month[0], month.at(-1)]).toEqual([35, '2026-11-29', '2027-01-02']);
    // Février 2026 : exactement quatre semaines. Mai 2026 : six.
    expect(calendarDays('month', '2026-02-10')).toHaveLength(28);
    expect(calendarDays('month', '2026-05-10')).toHaveLength(42);
  });

  it('avance d’un jour, d’une semaine ou d’un mois', () => {
    expect(moveCalendar('month', '2027-01-31', 1)).toBe('2027-02-28');
    expect(moveCalendar('month', '2027-01-15', -1)).toBe('2026-12-15');
    expect([moveCalendar('day', '2026-12-31', 1), moveCalendar('week', '2026-12-30', -1), moveCalendar('month', '2026-12-30', 1)]).toEqual(['2027-01-01', '2026-12-23', '2027-01-30']);
  });

  it('partage la largeur seulement entre rendez-vous qui se chevauchent', () => {
    const at = (time: string, durationMinutes: number) => ({ time, durationMinutes });
    const placed = placeInLanes([at('11:00', 30), at('09:00', 60), at('09:30', 60), at('10:00', 30), at('23:30', 60)]);
    expect(placed.map((p) => [p.item.time, p.lane, p.lanes])).toEqual([
      ['09:00', 0, 2],
      ['09:30', 1, 2],
      ['10:00', 0, 2],
      ['11:00', 0, 1],
      ['23:30', 0, 1],
    ]);
    expect(placed.at(-1)!.end).toBe(1440);
  });
});

it('note de soin : modifiable 60 minutes, par son auteur seulement', () => {
  const note = { authorId: 'emma', createdAt: new Date('2026-12-30T15:00:00Z') };
  expect(noteEditableUntil(note, 'emma', new Date('2026-12-30T15:59:59Z'))).toEqual(new Date('2026-12-30T16:00:00Z'));
  expect(noteEditableUntil(note, 'emma', new Date('2026-12-30T16:00:00Z'))).toBeNull();
  expect(noteEditableUntil(note, 'julie', new Date('2026-12-30T15:01:00Z'))).toBeNull();
});
