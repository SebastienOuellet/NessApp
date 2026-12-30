import { describe, expect, it } from 'vitest';
import { addDays, appointmentFormReason, isEarlierVisit, toInstant, toLocalTime } from '../src/index.js';

const QC = 'America/Toronto';

describe('heure du centre', () => {
  it('été et hiver', () => {
    expect(toInstant({ date: '2027-01-15', time: '09:30' }, QC)?.toISOString()).toBe('2027-01-15T14:30:00.000Z');
    expect(toInstant({ date: '2027-07-15', time: '09:30' }, QC)?.toISOString()).toBe('2027-07-15T13:30:00.000Z');
    expect(toLocalTime(new Date('2027-01-16T03:00:00Z'), QC)).toEqual({ date: '2027-01-15', time: '22:00' });
  });

  it('le jour du changement d’heure', () => {
    expect(toInstant({ date: '2027-03-14', time: '02:30' }, QC)).toBeNull();
    expect(toInstant({ date: '2027-03-14', time: '09:00' }, QC)?.toISOString()).toBe('2027-03-14T13:00:00.000Z');
    expect(toInstant({ date: '2027-11-07', time: '09:00' }, QC)?.toISOString()).toBe('2027-11-07T14:00:00.000Z');
  });

  it('dates invalides et jours suivants', () => {
    expect(toInstant({ date: '2027-02-30', time: '09:00' }, QC)).toBeNull();
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
});

describe('formulaire exigé pour un rendez-vous', () => {
  const startsAt = new Date('2027-03-10T15:00:00Z');
  const signed = (date: string, version = 1) => ({ version, signedAt: new Date(date) });
  const eachVisit = { minVersion: 1, validityMonths: null };
  const visit = (previousEnd: string | null) => ({ startsAt, previousEnd: previousEnd ? new Date(previousEnd) : null });

  it('à chaque rendez-vous : signé depuis la visite précédente, et récemment', () => {
    expect(appointmentFormReason(null, eachVisit, visit(null))).toBe('never');
    expect(appointmentFormReason(signed('2027-03-05'), eachVisit, visit(null))).toBeNull();
    expect(appointmentFormReason(signed('2027-03-05'), eachVisit, visit('2027-03-07'))).toBe('each-visit');
    expect(appointmentFormReason(signed('2027-02-01'), eachVisit, visit(null))).toBe('each-visit');
    expect(appointmentFormReason(signed('2027-03-05'), { ...eachVisit, minVersion: 2 }, visit(null))).toBe('changed');
  });

  it('la durée est jugée au jour du soin, pas aujourd’hui', () => {
    const sixMonths = { minVersion: 1, validityMonths: 6 };
    expect(appointmentFormReason(signed('2026-09-09'), sixMonths, visit(null))).toBe('expired');
    expect(appointmentFormReason(signed('2026-09-12'), sixMonths, visit(null))).toBeNull();
  });

  it('deux soins la même journée sont une seule visite', () => {
    expect(isEarlierVisit({ startsAt: new Date('2027-03-10T13:00:00Z') }, { startsAt })).toBe(false);
    expect(isEarlierVisit({ startsAt: new Date('2027-03-09T15:00:00Z') }, { startsAt })).toBe(true);
  });
});
