import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PLANS } from '@nessapp/domain';
import { messageOf } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import { CentersStore } from '../../core/centers.store';
import type { Member } from '../../core/models';
import { formValues } from '../../shared/form-values';

@Component({
  selector: 'ness-center-page',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/centres" class="link">Retour aux centres</a>
    @if (store.error() ?? error(); as message) {
      <p class="alert mt-4" role="alert">{{ message }}</p>
    }
    @if (store.current(); as center) {
      <div class="mt-3 mb-5 flex flex-wrap items-center gap-3">
        <h1 class="mr-auto">{{ center.name }}</h1>
        @if (center.status === 'suspended') {
          <span class="tag bg-rose-light! text-rose-dark!">Suspendu</span>
        }
        <button type="button" class="btn" [disabled]="store.busy()" (click)="store.setStatus(center.id, center.status === 'active' ? 'suspended' : 'active')">
          {{ center.status === 'active' ? 'Suspendre l’accès' : 'Réactiver l’accès' }}
        </button>
      </div>

      <p class="mb-5 text-muted">
        Forfait : {{ center.plan ? plans[center.plan].name.fr : 'aucun, lecture seule si Stripe est configuré' }}.
        {{ center.subscriptionStatus ? 'État chez Stripe : ' + center.subscriptionStatus : 'Essai jusqu’au ' + (center.trialEndsAt | date: 'yyyy-MM-dd') }}.
      </p>

      <h2 class="mb-2">Utilisateurs</h2>
      <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
        @for (member of center.users; track member.id) {
          <li class="px-4 py-3">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span class="min-w-48 flex-1">
                <span class="block font-medium">{{ member.firstName }} {{ member.lastName }}</span>
                <span class="text-sm text-muted">{{ member.email }}</span>
              </span>
              <span class="tag">{{ member.disabled ? 'Accès retiré' : member.role === 'owner' ? 'Responsable' : 'Employé' }}</span>
              @if (!member.disabled && target()?.id !== member.id) {
                <button type="button" class="btn" (click)="target.set(member)">Agir en tant que</button>
              }
            </div>
            @if (target()?.id === member.id) {
              <form class="mt-3 flex flex-wrap items-end gap-3" (submit)="impersonate($event, member)">
                <label class="min-w-60 flex-1">
                  <span class="label">Raison (gardée au dossier ; le centre voit la session dans son journal)</span>
                  <input class="field" name="reason" required minlength="3" maxlength="300" placeholder="Ex. : la recherche de clients ne marche pas" />
                </label>
                <button type="submit" class="btn-primary">Ouvrir la session</button>
                <button type="button" class="btn" (click)="target.set(null)">Annuler</button>
              </form>
            }
          </li>
        }
      </ul>
    } @else if (store.busy()) {
      <p class="mt-4 text-muted">Chargement…</p>
    }
  `,
})
export class CenterPage {
  readonly id = input.required<string>();
  protected readonly plans = PLANS;
  protected readonly store = inject(CentersStore);
  private readonly auth = inject(AuthService);
  protected readonly target = signal<Member | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => void this.store.open(this.id()));
  }

  protected async impersonate(event: Event, member: Member): Promise<void> {
    const value = formValues(event);
    try {
      await this.auth.impersonate(member.id, value('reason'));
    } catch (e) {
      this.error.set(messageOf(e));
    }
  }
}
