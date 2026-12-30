import { inject, Injectable, InjectionToken } from '@angular/core';
import { AUTH_PORT } from './auth.port';
import { Browser } from './browser';
import { locale, t } from './i18n';

/** `fetch` remplaçable dans les tests. */
export const FETCH = new InjectionToken<typeof fetch>('Fetch', {
  providedIn: 'root',
  factory: () => fetch.bind(globalThis),
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string | null = null,
  ) {
    super(message);
  }
}

export const messageOf = (e: unknown): string => (e instanceof ApiError ? e.message : t('Erreur inattendue. Réessayez.', 'Unexpected error. Try again.'));

/** Appels à l'API : jeton et session « en tant que » joints, erreurs normalisées. Seuls les stores s'en servent. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(FETCH);
  private readonly port = inject(AUTH_PORT);
  private readonly browser = inject(Browser);

  get<T>(path: string): Promise<T> {
    return this.request('GET', path);
  }
  post<T>(path: string, body: unknown): Promise<T> {
    return this.request('POST', path, body);
  }
  put<T = void>(path: string, body: unknown): Promise<T> {
    return this.request('PUT', path, body);
  }
  patch<T = void>(path: string, body: unknown): Promise<T> {
    return this.request('PATCH', path, body);
  }
  delete(path: string): Promise<void> {
    return this.request('DELETE', path);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = await this.port.token();
    const impersonation = this.browser.impersonation();
    let res: Response;
    try {
      res = await this.http(`/api${path}`, {
        method,
        headers: {
          'Accept-Language': locale(),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(impersonation ? { 'X-Impersonation': impersonation } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new ApiError(0, t('Le serveur ne répond pas. Vérifiez votre connexion.', 'The server is not responding. Check your connection.'));
    }
    if (res.ok) return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
    const payload = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
    if (payload?.code === 'impersonation-ended') {
      this.browser.setImpersonation(null);
      this.browser.restart('/admin/centres');
    }
    throw new ApiError(res.status, payload?.error ?? `${t('Erreur', 'Error')} ${res.status}`, payload?.code ?? null);
  }
}
