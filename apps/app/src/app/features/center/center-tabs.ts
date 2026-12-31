import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { t } from '../../core/i18n';

/** Sous-menu de « Centre » : ce qui concerne le centre lui-même, et les soins qu'il offre. */
@Component({
  selector: 'ness-center-tabs',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-6 block' },
  template: `
    <h1 class="mb-3">{{ t('Mon centre', 'My centre') }}</h1>
    <nav class="flex gap-6 border-b border-line" [attr.aria-label]="t('Sections du centre', 'Centre sections')">
      @if (auth.can('center:manage')) {
        <a routerLink="/centre" [class]="tab" routerLinkActive="border-accent! text-fg!" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">{{ t('Coordonnées et abonnement', 'Details and subscription') }}</a>
      }
      <a routerLink="/centre/soins" [class]="tab" routerLinkActive="border-accent! text-fg!" ariaCurrentWhenActive="page">{{ t('Soins offerts', 'Services') }}</a>
    </nav>
  `,
})
export class CenterTabs {
  protected readonly auth = inject(AuthService);
  protected readonly t = t;
  protected readonly tab = '-mb-px flex min-h-11 items-center border-b-2 border-transparent font-medium text-muted hover:text-fg';
}
