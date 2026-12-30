import { Injectable } from '@angular/core';

const IMPERSONATION_KEY = 'nessapp.impersonation';

/** Effets de navigateur, remplaçables dans les tests. */
@Injectable({ providedIn: 'root' })
export class Browser {
  /** Session « en tant que » : par onglet, pour garder l'admin ouvert dans un autre. */
  impersonation(): string | null {
    return sessionStorage.getItem(IMPERSONATION_KEY);
  }

  setImpersonation(id: string | null): void {
    if (id) sessionStorage.setItem(IMPERSONATION_KEY, id);
    else sessionStorage.removeItem(IMPERSONATION_KEY);
  }

  /** Vers un autre site (page de paiement Stripe). */
  goTo(url: string): void {
    location.assign(url);
  }

  /**
   * Recharge l'app au complet. Obligatoire à chaque changement d'identité : les stores repartent vides, donc les
   * données d'un centre ne peuvent pas rester à l'écran sous l'identité d'un autre.
   */
  restart(path = '/'): void {
    location.assign(path);
  }
}
