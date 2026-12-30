import { computed, inject, Injectable, signal } from '@angular/core';
import { can, type Permission } from '@nessapp/domain';
import { Api, messageOf } from './api';
import { AUTH_PORT } from './auth.port';
import { Browser } from './browser';
import type { Profile } from './models';

export interface DevAccount {
  readonly email: string;
  readonly role: Profile['role'];
  readonly center: string | null;
}

/** Connexion et identité courante. L'API décide de l'accès ; les droits ici ne servent qu'à l'affichage. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly port = inject(AUTH_PORT);
  private readonly api = inject(Api);
  private readonly browser = inject(Browser);

  readonly kind = this.port.kind;
  readonly profile = signal<Profile | null>(null);
  readonly signedIn = computed(() => this.profile() !== null);
  readonly home = computed(() => (this.profile()?.role === 'superadmin' ? '/admin/centres' : '/clients'));
  /** Pourquoi l'accès est refusé, malgré un mot de passe valide (centre suspendu, courriel inconnu…). */
  readonly error = signal<string | null>(null);

  private markReady!: () => void;
  readonly whenReady = new Promise<void>((resolve) => (this.markReady = resolve));

  constructor() {
    this.port.onChange((signedIn) => void this.refresh(signedIn).finally(() => this.markReady()));
  }

  can(permission: Permission): boolean {
    const profile = this.profile();
    return profile !== null && can(profile.role, permission);
  }

  /** Vrai si la personne est entrée ; sinon `error` dit pourquoi. */
  async signIn(email: string, password: string): Promise<boolean> {
    this.error.set(null);
    try {
      await this.port.signIn(email.trim().toLowerCase(), password);
    } catch (e) {
      this.error.set(signInError(e));
      return false;
    }
    await this.refresh(true);
    return this.signedIn();
  }

  /** Même réponse que le compte existe ou non. */
  async sendPasswordReset(email: string): Promise<void> {
    await this.port.sendPasswordReset(email.trim().toLowerCase()).catch(() => undefined);
  }

  async signOut(): Promise<void> {
    this.browser.setImpersonation(null);
    await this.port.signOut();
    this.browser.restart('/connexion');
  }

  async impersonate(userId: string, reason: string): Promise<void> {
    const { id } = await this.api.post<{ id: string }>('/admin/en-tant-que', { userId, reason });
    this.browser.setImpersonation(id);
    this.browser.restart();
  }

  async stopImpersonating(): Promise<void> {
    const id = this.browser.impersonation();
    this.browser.setImpersonation(null);
    // Déjà expirée ou serveur injoignable : on sort quand même, elle expire seule.
    if (id) await this.api.delete(`/admin/en-tant-que/${id}`).catch(() => undefined);
    this.browser.restart('/admin/centres');
  }

  devAccounts(): Promise<readonly DevAccount[]> {
    return this.api.get<readonly DevAccount[]>('/dev/comptes').catch(() => []);
  }

  private async refresh(signedIn: boolean): Promise<void> {
    if (!signedIn) {
      this.profile.set(null);
      return;
    }
    try {
      this.profile.set(await this.api.get<Profile>('/me'));
    } catch (e) {
      this.profile.set(null);
      this.error.set(messageOf(e));
    }
  }
}

function signInError(e: unknown): string {
  const code = (e as { code?: string } | null)?.code ?? '';
  if (code === 'auth/network-request-failed') return 'Réseau indisponible. Réessayez.';
  if (code === 'auth/too-many-requests') return 'Trop d’essais. Attendez quelques minutes ou réinitialisez votre mot de passe.';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email|user-disabled/.test(code)) return 'Courriel ou mot de passe invalide.';
  console.error('Connexion', e);
  return 'La connexion a échoué. Réessayez.';
}
