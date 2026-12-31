import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import type { Permission } from '@nessapp/domain';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth.service';
import { locale, t } from './core/i18n';

const NAV: readonly { readonly path: string; readonly fr: string; readonly en: string; readonly permission: Permission }[] = [
  { path: '/agenda', fr: 'Agenda', en: 'Schedule', permission: 'agenda:read' },
  { path: '/clients', fr: 'Clients', en: 'Clients', permission: 'clients:read' },
  { path: '/equipe', fr: 'Équipe', en: 'Team', permission: 'team:manage' },
  { path: '/centre', fr: 'Centre', en: 'Centre', permission: 'center:manage' },
  { path: '/journal', fr: 'Journal', en: 'Access log', permission: 'journal:read' },
  { path: '/admin/centres', fr: 'Centres', en: 'Centres', permission: 'centers:manage' },
  { path: '/admin/formulaires', fr: 'Formulaires', en: 'Forms', permission: 'centers:manage' },
  { path: '/admin/soins', fr: 'Soins', en: 'Services', permission: 'centers:manage' },
];

@Component({
  selector: 'ness-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (staffPage() && auth.profile(); as me) {
      <div class="sticky top-0 z-10">
        @if (me.impersonator; as admin) {
          <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-rose-dark px-4 py-2 text-sm text-white" role="status">
            <span>
              {{ t('Vous agissez en tant que', 'You are acting as') }} <strong>{{ name() }}</strong> ({{ me.center?.name }}), {{ t('jusqu’à', 'until') }} {{ admin.expiresAt | date: 'HH:mm' }}.
            </span>
            <button type="button" class="min-h-9 rounded-lg border border-white/60 px-3 font-medium hover:bg-white/15" (click)="auth.stopImpersonating()">
              {{ t('Revenir à mon compte', 'Back to my account') }}
            </button>
          </div>
        }
        @if (me.center?.writable === false) {
          <p class="bg-rose-light px-4 py-2 text-center text-sm text-rose-dark" role="status">
            {{ t('Lecture seule : votre centre n’a pas d’abonnement actif.', 'Read-only: your centre has no active subscription.') }}
            @if (auth.can('center:manage')) {
              <a routerLink="/centre" class="font-medium underline">{{ t('Choisir un forfait', 'Choose a plan') }}</a>
            }
          </p>
        }
        <header class="border-b border-line bg-surface">
          <div class="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2">
            <a [routerLink]="auth.home()" class="flex items-center gap-2 font-display text-2xl">
              <img src="logo.png" alt="" width="99" height="175" class="h-9 w-auto" />
              NessApp
            </a>
            <nav class="order-last -mx-2 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto sm:flex-1" [attr.aria-label]="t('Menu principal', 'Main menu')">
              @for (item of nav(); track item.path) {
                <a
                  [routerLink]="item.path"
                  routerLinkActive="bg-surface-2 text-fg!"
                  ariaCurrentWhenActive="page"
                  class="flex min-h-11 items-center whitespace-nowrap rounded-lg px-3 font-medium text-muted hover:text-fg"
                  >{{ t(item.fr, item.en) }}</a
                >
              }
            </nav>
            <div class="ml-auto flex items-center gap-3 text-sm sm:ml-0">
              <span class="text-right leading-tight">
                <span class="block font-medium">{{ name() }}</span>
                <span class="text-muted">{{ me.center?.name ?? 'Super admin' }}</span>
              </span>
              @if (me.role !== 'superadmin') {
                <button type="button" class="btn" [attr.lang]="t('en', 'fr')" (click)="auth.changeLocale(locale() === 'fr' ? 'en' : 'fr')">{{ t('English', 'Français') }}</button>
              }
              <button type="button" class="btn" (click)="auth.signOut()">{{ t('Quitter', 'Sign out') }}</button>
            </div>
          </div>
        </header>
      </div>
    }
    <main class="mx-auto max-w-5xl px-4 py-6"><router-outlet /></main>
  `,
})
export class App {
  protected readonly t = t;
  protected readonly locale = locale;
  protected readonly auth = inject(AuthService);
  /** Pas de menu sur la page du client : au salon, il remplit son formulaire sur la tablette de l'employé. */
  protected readonly staffPage = toSignal(
    inject(Router).events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map((e) => !/^\/formulaire([?#]|$)/.test(e.urlAfterRedirects)),
    ),
    { initialValue: false },
  );
  protected readonly nav = computed(() => NAV.filter((item) => this.auth.can(item.permission)));
  protected readonly name = computed(() => {
    const me = this.auth.profile();
    return me ? `${me.firstName} ${me.lastName}`.trim() || me.email : '';
  });
}
