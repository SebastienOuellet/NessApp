import { ChangeDetectionStrategy, Component, inject, input, type OnInit } from '@angular/core';
import { PLAN_IDS, PLANS, type Plan } from '@nessapp/domain';
import { locale, pick, t } from '../../core/i18n';
import type { MyCenter } from '../../core/models';
import { MyCenterStore } from '../../core/my-center.store';
import { formValues } from '../../shared/form-values';
import { CenterTabs } from './center-tabs';
import { CenterTime } from '../../shared/center-time';

@Component({
  selector: 'ness-my-center-page',
  imports: [CenterTabs, CenterTime],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ness-center-tabs />
    @if (store.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }
    @if (store.center(); as center) {
      <form class="panel mb-6 grid gap-4 sm:grid-cols-2" (submit)="save($event)">
        <p class="text-sm text-muted sm:col-span-2">
          {{ t('Vos clients voient ces coordonnées dans les courriels de rendez-vous.', 'Your clients see these details in appointment emails.') }}
        </p>
        <label><span class="label">{{ t('Nom du centre', 'Centre name') }}</span><input class="field" name="name" required maxlength="200" [value]="center.name" /></label>
        <label><span class="label">{{ t('Téléphone', 'Phone') }}</span><input class="field" name="phone" type="tel" maxlength="40" [value]="center.phone ?? ''" /></label>
        <label class="sm:col-span-2"><span class="label">{{ t('Adresse', 'Address') }}</span><input class="field" name="address" maxlength="300" [value]="center.address ?? ''" /></label>
        <div class="flex items-center gap-3 sm:col-span-2">
          <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ t('Enregistrer', 'Save') }}</button>
          <span role="status">{{ store.saved() ? t('Enregistré.', 'Saved.') : '' }}</span>
        </div>
      </form>

      @if (center.subscription; as subscription) {
        <h2 class="mb-2">{{ t('Abonnement', 'Subscription') }}</h2>
        <div class="mb-4 space-y-2">
          <p>
            @if (subscription.live) {
              {{ t('Forfait :', 'Plan:') }} <strong>{{ subscription.plan ? pick(plans[subscription.plan].name) : '' }}</strong>.
              @if (subscription.endsAt) {
                {{ t('Désabonnement demandé. Accès complet jusqu’au', 'Cancellation requested. Full access until') }} {{ subscription.endsAt | centerTime: 'date' }}.
              } @else {
                {{ t('Prochain paiement le', 'Next payment on') }} {{ subscription.renewsAt | centerTime: 'date' }}.
              }
            } @else if (subscription.plan) {
              {{ t('Essai gratuit jusqu’au', 'Free trial until') }} {{ subscription.trialEndsAt | centerTime }}.
            } @else {
              {{ t('Aucun abonnement actif. Vos dossiers restent consultables, mais rien ne peut être ajouté.', 'No active subscription. Your files can still be viewed, but nothing can be added.') }}
            }
          </p>
          @if (subscription.pastDue) {
            <p class="alert" role="alert">{{ t('Le dernier paiement a échoué. Mettez votre carte à jour.', 'The last payment failed. Update your card.') }}</p>
          }
          <p class="text-muted">
            {{ t('Dossiers clients actifs :', 'Active client files:') }} {{ center.usage.clients }}. {{ t('Utilisateurs :', 'Users:') }} {{ center.usage.users }}.
          </p>
          @if (subscription.hasCustomer) {
            <button type="button" class="btn" [disabled]="store.busy()" (click)="store.openPortal()">
              {{ subscription.live ? t('Changer de forfait, de carte, ou se désabonner', 'Change plan or card, or cancel') : t('Voir mes factures', 'View my invoices') }}
            </button>
          }
        </div>
        @if (!subscription.live) {
          <ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            @for (id of planIds; track id) {
              @let plan = plans[id];
              <li class="panel flex flex-col gap-2">
                <h3 class="font-medium">{{ pick(plan.name) }}</h3>
                <p><span class="block font-display text-2xl">{{ price(plan) }}</span><span class="text-sm text-muted">{{ t('par mois, plus taxes', 'per month, plus tax') }}</span></p>
                <p class="mb-2 flex-1 text-sm text-muted">
                  {{ plan.maxUsers === null ? t('Utilisateurs illimités', 'Unlimited users') : plan.maxUsers + ' ' + (plan.maxUsers === 1 ? t('utilisateur', 'user') : t('utilisateurs', 'users')) }}<br />
                  {{ count(plan.maxClients) }} {{ t('dossiers clients', 'client files') }}
                </p>
                <button type="button" class="btn-primary" [disabled]="store.busy() || !fits(plan, center)" (click)="store.subscribe(id)">
                  {{ fits(plan, center) ? t('Choisir', 'Choose') : t('Trop petit', 'Too small') }}<span class="sr-only"> {{ pick(plan.name) }}</span>
                </button>
              </li>
            }
          </ul>
          <p class="mt-3 text-sm text-muted">
            {{ t('Le paiement se fait chez Stripe. Le premier mois est facturé dès l’abonnement, même s’il reste des jours d’essai.', 'Payment is handled by Stripe. The first month is charged when you subscribe, even if trial days remain.') }}
          </p>
        }
      }
    } @else if (store.busy()) {
      <p class="text-muted">{{ t('Chargement…', 'Loading…') }}</p>
    }
  `,
})
export class MyCenterPage implements OnInit {
  /** `?retour=stripe` */
  readonly retour = input<string>();
  protected readonly store = inject(MyCenterStore);
  protected readonly planIds = PLAN_IDS;
  protected readonly plans = PLANS;
  protected readonly t = t;
  protected readonly pick = pick;

  ngOnInit(): void {
    void this.store.load(this.retour() === 'stripe');
  }

  protected fits(plan: Plan, { usage }: MyCenter): boolean {
    return (plan.maxUsers === null || usage.users <= plan.maxUsers) && usage.clients <= plan.maxClients;
  }

  protected price(plan: Plan): string {
    return new Intl.NumberFormat(`${locale()}-CA`, { style: 'currency', currency: 'CAD' }).format(plan.priceCents / 100);
  }

  protected count(n: number): string {
    return new Intl.NumberFormat(`${locale()}-CA`).format(n);
  }

  protected save(event: Event): void {
    const value = formValues(event);
    void this.store.save({ name: value('name'), phone: value('phone'), address: value('address') });
  }
}
