import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { Api, messageOf } from './api';
import type { Member, Person } from './models';

export const TeamStore = signalStore(
  { providedIn: 'root' },
  withState({ members: [] as readonly Member[], busy: false, error: null as string | null }),
  withMethods((store, api = inject(Api)) => {
    /** Exécute, puis relit l'équipe ; vrai si tout a réussi. */
    const run = async (action: () => Promise<unknown>): Promise<boolean> => {
      patchState(store, { busy: true, error: null });
      try {
        await action();
        patchState(store, { members: await api.get<Member[]>('/equipe') });
        return true;
      } catch (e) {
        patchState(store, { error: messageOf(e) });
        return false;
      } finally {
        patchState(store, { busy: false });
      }
    };
    return {
      load: () => run(async () => undefined),
      add: (person: Person) => run(() => api.post('/equipe', person)),
      setDisabled: (id: string, disabled: boolean) => run(() => api.patch(`/equipe/${id}`, { disabled })),
    };
  }),
);
