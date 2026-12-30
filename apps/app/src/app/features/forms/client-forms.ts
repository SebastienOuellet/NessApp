import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Localized, RefillReason } from '@nessapp/domain';
import { AuthService } from '../../core/auth.service';
import { FormsStore } from '../../core/forms.store';
import { pick, t } from '../../core/i18n';

const REASONS: Record<RefillReason, Localized> = {
  never: { fr: 'Jamais rempli', en: 'Never completed' },
  changed: { fr: 'À refaire : le formulaire a changé', en: 'To redo: the form has changed' },
  expired: { fr: 'À refaire : trop ancien', en: 'To redo: too old' },
  'each-visit': { fr: 'À remplir à chaque rendez-vous', en: 'To complete at every appointment' },
};

/** Section « Formulaires de santé » du dossier. */
@Component({
  selector: 'ness-client-forms',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-6 block' },
  template: `
    <h2 class="mb-2">{{ t('Formulaires de santé', 'Health forms') }}</h2>
    @if (store.error(); as error) {
      <p class="alert mb-3" role="alert">{{ error }}</p>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (form of store.statuses(); track form.templateId) {
        <li class="px-4 py-3">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span class="min-w-48 flex-1 font-medium">{{ pick(form.name) }}</span>
            @if (form.reason; as reason) {
              <span class="tag bg-rose-light! text-rose-dark!">{{ pick(reasons[reason]) }}</span>
            } @else {
              <span class="tag">{{ t('À jour', 'Up to date') }}</span>
            }
            @if (canSend()) {
              <button type="button" class="btn" [disabled]="store.busy()" (click)="store.send(clientId(), form.templateId)">
                {{ form.pendingUntil ? t('Renvoyer', 'Resend') : t('Envoyer', 'Send') }}
              </button>
            }
          </div>
          @if (form.pendingUntil; as until) {
            <p class="mt-1 text-sm text-muted">{{ t('En attente du client, lien valide jusqu’au', 'Waiting for the client, link valid until') }} {{ until | date: 'yyyy-MM-dd' }}.</p>
          }
          @if (store.link(); as link) {
            @if (link.templateId === form.templateId) {
              <p class="mt-2 rounded-lg bg-surface-2 p-3 text-sm" role="status">
                {{ link.emailedTo ? t('Le courriel part vers', 'The email is on its way to') + ' ' + link.emailedTo + '.' : t('Ce client n’a pas de courriel.', 'This client has no email.') }}
                <a class="link" [href]="link.url" target="_blank" rel="noopener">{{ t('Remplir ici, au salon', 'Complete it here') }}</a>
              </p>
            }
          }
          @if (form.responses.length > 0) {
            <ul class="mt-1 flex flex-wrap gap-x-5 text-sm">
              @for (response of form.responses; track response.id) {
                <li>
                  <a class="link inline-flex min-h-9 items-center" [routerLink]="['/formulaires', response.id]">{{ response.signedAt | date: 'yyyy-MM-dd HH:mm' }}, version {{ response.version }}</a>
                </li>
              }
            </ul>
          }
        </li>
      } @empty {
        <li class="px-4 py-6 text-center text-muted">{{ store.busy() ? t('Chargement…', 'Loading…') : t('Aucun formulaire publié.', 'No published forms.') }}</li>
      }
    </ul>
  `,
})
export class ClientForms {
  protected readonly t = t;
  protected readonly pick = pick;
  readonly clientId = input.required<string>();
  protected readonly store = inject(FormsStore);
  private readonly auth = inject(AuthService);
  protected readonly reasons = REASONS;
  protected readonly canSend = () => this.auth.can('clients:write');

  constructor() {
    effect(() => void this.store.openClient(this.clientId()));
  }
}
