import { refillReason, type RefillReason } from './forms.js';

/** `booked` et déjà passé = le soin a eu lieu. */
export const APPOINTMENT_STATUSES = ['booked', 'cancelled', 'no-show'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Heure murale d'un centre : `date` AAAA-MM-JJ, `time` HH:MM. */
export interface LocalTime {
  readonly date: string;
  readonly time: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Heure affichée dans ce fuseau, peu importe celui de l'ordinateur. */
export function toLocalTime(instant: Date, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const of = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return { date: `${of('year')}-${of('month')}-${of('day')}`, time: `${of('hour')}:${of('minute')}` };
}

/** Instant de cette heure murale ; `null` si elle n'existe pas (date invalide, ou heure sautée au printemps). */
export function toInstant({ date, time }: LocalTime, timeZone: string): Date | null {
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(wall)) return null;
  // Le décalage du fuseau dépend de l'instant cherché : on essaie ceux de la veille et du lendemain.
  for (const probe of [wall - DAY, wall + DAY]) {
    const seen = toLocalTime(new Date(probe), timeZone);
    const candidate = new Date(wall - (Date.parse(`${seen.date}T${seen.time}:00Z`) - probe));
    const back = toLocalTime(candidate, timeZone);
    if (back.date === date && back.time === time) return candidate;
  }
  return null;
}

/** `date` + n jours. */
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** Le formulaire part au client une semaine avant : assez tôt pour répondre, assez tard pour être encore vrai au soin. */
export const FORM_SEND_DAYS = 7;
/** Un formulaire « à chaque rendez-vous » signé plus tôt que ça ne compte plus pour ce rendez-vous. */
const VISIT_FORM_DAYS = 14;

/** Deux rendez-vous à moins de 12 heures sont la même visite : un seul formulaire suffit. */
export const isEarlierVisit = (other: { readonly startsAt: Date }, appointment: { readonly startsAt: Date }): boolean =>
  appointment.startsAt.getTime() - other.startsAt.getTime() >= 12 * HOUR;

/**
 * Pourquoi le client doit remplir un formulaire pour CE rendez-vous ; `null` = rien à faire.
 * Diffère de `refillReason` sur deux points : la validité est jugée au jour du soin, et un formulaire « à chaque
 * rendez-vous » signé depuis la visite précédente suffit.
 */
export function appointmentFormReason(
  last: { readonly version: number; readonly signedAt: Date } | null,
  form: { readonly minVersion: number; readonly validityMonths: number | null },
  appointment: { readonly startsAt: Date; /** Fin de la visite précédente du client. */ readonly previousEnd: Date | null },
): RefillReason | null {
  const reason = refillReason(last, form, appointment.startsAt);
  if (reason !== 'each-visit') return reason;
  const since = Math.max(appointment.previousEnd?.getTime() ?? 0, appointment.startsAt.getTime() - VISIT_FORM_DAYS * DAY);
  return last!.signedAt.getTime() >= since ? null : 'each-visit';
}
