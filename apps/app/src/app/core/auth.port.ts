import { InjectionToken } from '@angular/core';
import type { Locale } from '@nessapp/domain';
import type { FirebaseOptions } from 'firebase/app';
import { environment } from '../../environments/environment';

/** Fournisseur de connexion, réduit à ce dont l'app a besoin (remplaçable dans les tests). */
export interface AuthPort {
  /** `dev` : comptes fictifs, sans mot de passe. */
  readonly kind: 'firebase' | 'dev';
  /** Appelé tout de suite avec l'état courant, puis à chaque changement. */
  onChange(callback: (signedIn: boolean) => void): void;
  signIn(email: string, password: string): Promise<void>;
  sendPasswordReset(email: string, locale: Locale): Promise<void>;
  signOut(): Promise<void>;
  token(): Promise<string | null>;
}

export const AUTH_PORT = new InjectionToken<AuthPort>('AuthPort', {
  providedIn: 'root',
  factory: () => (environment.firebase ? firebasePort(environment.firebase) : devPort()),
});

/** Firebase chargé à part : le SDK reste hors du paquet initial. */
function firebasePort(options: FirebaseOptions): AuthPort {
  const sdk = (async () => {
    const [{ initializeApp }, fb] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const auth = fb.getAuth(initializeApp(options));
    return { auth, fb };
  })();
  return {
    kind: 'firebase',
    onChange: (callback) => void sdk.then(({ auth, fb }) => fb.onAuthStateChanged(auth, (user) => callback(user !== null))),
    signIn: async (email, password) => {
      const { auth, fb } = await sdk;
      await fb.signInWithEmailAndPassword(auth, email, password);
    },
    sendPasswordReset: async (email, locale) => {
      const { auth, fb } = await sdk;
      auth.languageCode = locale;
      await fb.sendPasswordResetEmail(auth, email);
    },
    signOut: async () => {
      const { auth, fb } = await sdk;
      await fb.signOut(auth);
    },
    token: async () => (await sdk).auth.currentUser?.getIdToken() ?? null,
  };
}

const DEV_KEY = 'nessapp.dev';

function devPort(): AuthPort {
  let notify: (signedIn: boolean) => void = () => undefined;
  const email = () => sessionStorage.getItem(DEV_KEY);
  return {
    kind: 'dev',
    onChange: (callback) => {
      notify = callback;
      callback(email() !== null);
    },
    signIn: async (value) => {
      sessionStorage.setItem(DEV_KEY, value);
      notify(true);
    },
    sendPasswordReset: async () => undefined,
    signOut: async () => sessionStorage.removeItem(DEV_KEY),
    token: async () => (email() ? `dev:${email()}` : null),
  };
}
