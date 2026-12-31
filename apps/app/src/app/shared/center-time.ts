import { inject, Pipe, type PipeTransform } from '@angular/core';
import { toLocalTime } from '@nessapp/domain';
import { AuthService } from '../core/auth.service';

/** `AAAA-MM-JJ HH:mm` (ou la date, ou l'heure, seule) à l'heure du centre, jamais celle de l'ordinateur. */
@Pipe({ name: 'centerTime' })
export class CenterTime implements PipeTransform {
  private readonly auth = inject(AuthService);

  transform(instant: string | null, part: 'full' | 'date' | 'time' = 'full'): string {
    if (!instant) return '';
    const { date, time } = toLocalTime(new Date(instant), this.auth.profile()?.center?.timeZone ?? 'America/Toronto');
    return part === 'date' ? date : part === 'time' ? time : `${date} ${time}`;
  }
}
