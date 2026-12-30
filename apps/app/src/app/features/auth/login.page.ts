import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { Role } from '@nessapp/domain';
import { safeReturnUrl } from '../../core/auth.guards';
import { AuthService, type DevAccount } from '../../core/auth.service';
import { formValues } from '../../shared/form-values';

const ROLE_LABELS: Record<Role, string> = { superadmin: 'Super admin', owner: 'Responsable', employee: 'Employé' };

@Component({
  selector: 'ness-login-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto mt-8 max-w-sm space-y-6">
      <header class="text-center">
        <img src="logo.png" alt="" width="99" height="175" class="mx-auto h-24 w-auto" />
        <h1 class="mt-3">NessApp</h1>
      </header>

      @if (auth.error(); as error) {
        <p class="alert" role="alert">{{ error }}</p>
      }

      @if (auth.kind === 'dev') {
        <section class="panel space-y-3">
          <h2>Comptes fictifs</h2>
          @for (account of devAccounts(); track account.email) {
            <button type="button" class="btn w-full justify-between! gap-3" [disabled]="busy()" (click)="enter(account.email, '')">
              <span>{{ labels[account.role] }}</span>
              <span class="truncate text-sm text-muted">{{ account.center ?? account.email }}</span>
            </button>
          } @empty {
            <p class="text-muted">La connexion n’est pas configurée, ou l’API de développement est arrêtée.</p>
          }
        </section>
      } @else if (resetting()) {
        <form class="panel space-y-4" (submit)="reset($event)">
          <h2>Créer ou changer mon mot de passe</h2>
          @if (resetSent()) {
            <p role="status">Si ce courriel a un accès, un lien vient d’y être envoyé.</p>
          } @else {
            <label class="block"><span class="label">Courriel</span><input class="field" name="email" type="email" required autocomplete="email" /></label>
            <button type="submit" class="btn-primary w-full" [disabled]="busy()">M’envoyer un lien</button>
          }
          <button type="button" class="link" (click)="resetting.set(false)">Retour à la connexion</button>
        </form>
      } @else {
        <form class="panel space-y-4" (submit)="submit($event)">
          <label class="block"><span class="label">Courriel</span><input class="field" name="email" type="email" required autocomplete="username" /></label>
          <label class="block"><span class="label">Mot de passe</span><input class="field" name="password" type="password" required autocomplete="current-password" /></label>
          <button type="submit" class="btn-primary w-full" [disabled]="busy()">Me connecter</button>
          <button type="button" class="link" (click)="resetting.set(true); resetSent.set(false)">Première visite ou mot de passe oublié</button>
        </form>
      }
    </div>
  `,
})
export class LoginPage {
  /** Page demandée avant la connexion (`?retour=`). */
  readonly retour = input<string>();
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly labels = ROLE_LABELS;
  protected readonly busy = signal(false);
  protected readonly resetting = signal(false);
  protected readonly resetSent = signal(false);
  protected readonly devAccounts = signal<readonly DevAccount[]>([]);

  constructor() {
    if (this.auth.kind === 'dev') void this.auth.devAccounts().then((accounts) => this.devAccounts.set(accounts));
  }

  protected submit(event: Event): void {
    const value = formValues(event);
    void this.enter(value('email'), String(new FormData(event.target as HTMLFormElement).get('password')));
  }

  protected async enter(email: string, password: string): Promise<void> {
    this.busy.set(true);
    if (await this.auth.signIn(email, password)) await this.router.navigateByUrl(safeReturnUrl(this.retour(), this.auth.home()));
    this.busy.set(false);
  }

  protected async reset(event: Event): Promise<void> {
    const value = formValues(event);
    this.busy.set(true);
    await this.auth.sendPasswordReset(value('email'));
    this.resetSent.set(true);
    this.busy.set(false);
  }
}
