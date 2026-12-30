import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { Api, messageOf } from './api';
import type { JournalEntry } from './models';

export const JournalStore = signalStore(
  { providedIn: 'root' },
  withState({ entries: [] as readonly JournalEntry[], loading: false, error: null as string | null }),
  withMethods((store, api = inject(Api)) => ({
    /** `clientId` : l'historique d'un seul dossier. */
    async load(clientId?: string): Promise<void> {
      patchState(store, { entries: [], loading: true, error: null });
      try {
        patchState(store, { entries: await api.get<JournalEntry[]>(`/journal${clientId ? `?dossier=${clientId}` : ''}`) });
      } catch (e) {
        patchState(store, { error: messageOf(e) });
      } finally {
        patchState(store, { loading: false });
      }
    },
  })),
);
