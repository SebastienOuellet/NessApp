import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { PlanId } from '@nessapp/domain';
import { Api, messageOf } from './api';
import { AuthService } from './auth.service';
import { Browser } from './browser';
import type { MyCenter } from './models';

/** Coordonnées et abonnement du centre courant. */
export const MyCenterStore = signalStore(
  { providedIn: 'root' },
  withState({ center: null as MyCenter | null, busy: false, saved: false, error: null as string | null }),
  withMethods((store, api = inject(Api), auth = inject(AuthService), browser = inject(Browser)) => {
    const run = async (action: () => Promise<unknown>): Promise<void> => {
      patchState(store, { busy: true, saved: false, error: null });
      try {
        await action();
      } catch (e) {
        patchState(store, { error: messageOf(e) });
      } finally {
        patchState(store, { busy: false });
      }
    };
    const read = async () => patchState(store, { center: await api.get<MyCenter>('/centre') });
    const leaveFor = async (path: string, body: unknown) => browser.goTo((await api.post<{ url: string }>(path, body)).url);
    return {
      /** `back` : au retour de Stripe, l'API relit d'abord l'abonnement. */
      load: (back: boolean) =>
        run(async () => {
          if (back) {
            await api.post('/centre/actualiser', {});
            await auth.reload();
          }
          await read();
        }),
      save: (details: Pick<MyCenter, 'name'> & { readonly phone: string; readonly address: string }) =>
        run(async () => {
          await api.put('/centre', details);
          await Promise.all([read(), auth.reload()]);
          patchState(store, { saved: true });
        }),
      subscribe: (plan: PlanId) => run(() => leaveFor('/centre/abonnement', { plan })),
      openPortal: () => run(() => leaveFor('/centre/portail', {})),
    };
  }),
);
