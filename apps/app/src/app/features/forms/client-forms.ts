import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RefillReason } from '@nessapp/domain';
import { AuthService } from '../../core/auth.service';
import { FormsStore } from '../../core/forms.store';

const REASONS: Record<RefillReason, string> = {
  never: 'Jamais rempli',
  changed: 'À refaire : le formulaire a changé',
  expired: 'À refaire : trop ancien',
  'each-visit': 'À remplir à chaque rendez-vous',
};

/** Section « Formulaires de santé » du dossier. */
@Component({
  selector: 'ness-client-forms',
  imports: [DatePipe, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-6 block' },
  template: `
    <h2 class="mb-2">Formulaires de santé</h2>
    @if (store.error(); as error) {
      <p class="alert mb-3" role="alert">{{ error }}</p>
    }
    <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
      @for (form of store.statuses(); track form.templateId) {
        <li class="px-4 py-3">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span class="min-w-48 flex-1 font-medium">{{ form.name }}</span>
            @if (form.reason; as reason) {
              <span class="tag bg-rose-light! text-rose-dark!">{{ reasons[reason] }}</span>
            } @else {
              <span class="tag">À jour</span>
            }
            @if (canSend()) {
              <button type="button" class="btn" [disabled]="store.busy()" (click)="store.send(clientId(), form.templateId)">
                {{ form.pendingUntil ? 'Renvoyer' : 'Envoyer' }}
              </button>
            }
          </div>
          @if (form.pendingUntil; as until) {
            <p class="mt-1 text-sm text-muted">En attente du client, lien valide jusqu’au {{ until | date: 'yyyy-MM-dd' }}.</p>
          }
          @if (store.link(); as link) {
            @if (link.templateId === form.templateId) {
              <p class="mt-2 rounded-lg bg-surface-2 p-3 text-sm" role="status">
                {{ link.emailedTo ? 'Le courriel part vers ' + link.emailedTo + '.' : 'Ce client n’a pas de courriel.' }}
                <a class="link" [href]="link.url" target="_blank" rel="noopener">Remplir ici, au salon</a>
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
        <li class="px-4 py-6 text-center text-muted">{{ store.busy() ? 'Chargement…' : 'Aucun formulaire publié.' }}</li>
      }
    </ul>
  `,
})
export class ClientForms {
  readonly clientId = input.required<string>();
  protected readonly store = inject(FormsStore);
  private readonly auth = inject(AuthService);
  protected readonly reasons = REASONS;
  protected readonly canSend = () => this.auth.can('clients:write');

  constructor() {
    effect(() => void this.store.openClient(this.clientId()));
  }
}
