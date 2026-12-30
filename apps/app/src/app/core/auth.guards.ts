import { inject } from '@angular/core';
import { Router, type CanMatchFn } from '@angular/router';
import type { Permission } from '@nessapp/domain';
import { AuthService } from './auth.service';

/** `inject()` toujours AVANT le premier `await` : après, on n'est plus dans le contexte d'injection. */
export const signedInOnly: CanMatchFn = async (_route, segments) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady;
  if (auth.signedIn()) return true;
  const target = '/' + segments.map((s) => s.path).join('/');
  return router.createUrlTree(['/connexion'], target === '/' ? {} : { queryParams: { retour: target } });
};

export const guestOnly: CanMatchFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.whenReady;
  return !auth.signedIn() || router.parseUrl(auth.home());
};

export const allowed =
  (permission: Permission): CanMatchFn =>
  () => {
    const auth = inject(AuthService);
    return auth.can(permission) || inject(Router).parseUrl(auth.home());
  };

/** Retour après la connexion : une page de l'app seulement, jamais une autre adresse. */
export const safeReturnUrl = (value: string | undefined, fallback: string): string =>
  value && /^\/(?![/\\])/.test(value) && !value.startsWith('/connexion') ? value : fallback;
