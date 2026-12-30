import { TestBed } from '@angular/core/testing';
import { FETCH } from './api';
import { safeReturnUrl } from './auth.guards';
import { AUTH_PORT, type AuthPort } from './auth.port';
import { AuthService } from './auth.service';
import { Browser } from './browser';
import { ClientsStore } from './clients.store';
import { locale, setLocale, t } from './i18n';

type Reply = { status?: number; body?: unknown };

/** Remplace le réseau, la connexion et le navigateur ; garde la trace de ce qui est parti. */
function setup(reply: (path: string) => Reply | Promise<Reply>, impersonation: string | null = null) {
  const calls: { path: string; headers: Record<string, string> }[] = [];
  const restarts: string[] = [];
  const browser = {
    id: impersonation,
    impersonation: () => browser.id,
    setImpersonation: (id: string | null) => void (browser.id = id),
    restart: (path = '/') => void restarts.push(path),
  };
  const port: AuthPort = {
    kind: 'firebase',
    onChange: (callback) => callback(true),
    signIn: async () => undefined,
    sendPasswordReset: async () => undefined,
    signOut: async () => undefined,
    token: async () => 'jeton',
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AUTH_PORT, useValue: port },
      { provide: Browser, useValue: browser },
      {
        provide: FETCH,
        useValue: async (path: string, init: { headers: Record<string, string> }) => {
          calls.push({ path, headers: init.headers });
          const { status = 200, body = {} } = await reply(path);
          return new Response(status === 204 ? null : JSON.stringify(body), { status });
        },
      },
    ],
  });
  return { calls, restarts, browser };
}

describe('AuthService', () => {
  it('donne les droits du rôle reçu de l’API', async () => {
    setup(() => ({ body: { role: 'employee', locale: 'fr' } }));
    const auth = TestBed.inject(AuthService);
    await auth.whenReady;
    expect([auth.can('clients:read'), auth.can('clients:write'), auth.home()]).toEqual([true, false, '/agenda']);
  });

  it('accès refusé : pas connecté, avec la raison', async () => {
    setup(() => ({ status: 403, body: { error: 'Centre suspendu', code: 'center-suspended' } }));
    const auth = TestBed.inject(AuthService);
    await auth.whenReady;
    expect([auth.signedIn(), auth.error()]).toEqual([false, 'Centre suspendu']);
  });

  it('« en tant que » : recharge l’app à l’entrée et à la sortie', async () => {
    const { calls, restarts, browser } = setup((path) => ({ body: path === '/api/admin/en-tant-que' ? { id: 's1' } : { role: 'superadmin', locale: 'fr' } }));
    const auth = TestBed.inject(AuthService);
    await auth.whenReady;
    await auth.impersonate('u1', 'Bogue');
    expect([browser.id, restarts]).toEqual(['s1', ['/']]);
    await auth.stopImpersonating();
    // La fermeture se fait avec l'identité du super admin, donc sans l'en-tête.
    expect(calls.at(-1)).toMatchObject({ path: '/api/admin/en-tant-que/s1' });
    expect(calls.at(-1)!.headers['X-Impersonation']).toBeUndefined();
    expect([browser.id, restarts.at(-1)]).toEqual([null, '/admin/centres']);
  });

  it('session « en tant que » expirée : retour au compte du super admin', async () => {
    const { calls, restarts, browser } = setup(() => ({ status: 403, body: { error: 'Terminée', code: 'impersonation-ended' } }), 's1');
    await TestBed.inject(AuthService).whenReady;
    expect(calls[0]!.headers['X-Impersonation']).toBe('s1');
    expect([browser.id, restarts]).toEqual([null, ['/admin/centres']]);
  });
});

describe('centre sans abonnement', () => {
  it('cache les modifications, garde la consultation et l’abonnement', async () => {
    setup(() => ({ body: { role: 'owner', locale: 'fr', center: { writable: false } } }));
    const auth = TestBed.inject(AuthService);
    await auth.whenReady;
    expect((['clients:read', 'clients:write', 'agenda:write', 'center:manage'] as const).map((p) => auth.can(p))).toEqual([true, false, false, true]);
  });
});

describe('langue', () => {
  it('suit le profil, est envoyée à l’API, et change sans rechargement', async () => {
    setLocale('fr');
    const { calls, restarts } = setup(() => ({ body: { role: 'owner', locale: 'en' } }));
    const auth = TestBed.inject(AuthService);
    await auth.whenReady;
    expect([locale(), t('Oui', 'Yes')]).toEqual(['en', 'Yes']);
    await auth.changeLocale('fr');
    expect([t('Oui', 'Yes'), document.documentElement.lang, restarts]).toEqual(['Oui', 'fr-CA', []]);
    expect(calls.map((c) => [c.path, c.headers['Accept-Language']])).toEqual([['/api/me', 'fr'], ['/api/me/langue', 'fr']]);
  });
});

describe('ClientsStore', () => {
  it('une réponse lente ne remplace pas une recherche plus récente', async () => {
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    setup(async (path) => {
      if (path.includes('q=a&')) await slow;
      return { body: { clients: [{ id: path }], more: false } };
    });
    const store = TestBed.inject(ClientsStore);
    const first = store.search('a', false);
    await store.search('ab', false);
    release();
    await first;
    expect(store.clients()[0]!.id).toContain('q=ab');
  });

  it('refus de l’API : message affichable, rien d’enregistré', async () => {
    setup(() => ({ status: 400, body: { error: 'Prénom requis' } }));
    const store = TestBed.inject(ClientsStore);
    const input = { firstName: '', lastName: '', email: null, phone: null, address: null, locale: 'fr', healthAlert: null } as const;
    expect(await store.save(null, input)).toBeNull();
    expect(store.error()).toBe('Prénom requis');
  });
});

it('retour après connexion : pages de l’app seulement', () => {
  const back = (url?: string) => safeReturnUrl(url, '/clients');
  expect(back('/equipe')).toBe('/equipe');
  for (const url of [undefined, '//mechant.test', '/\\mechant.test', 'https://mechant.test', '/connexion']) expect(back(url)).toBe('/clients');
});
