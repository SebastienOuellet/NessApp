import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { Api, messageOf } from './api';
import type { Client, ClientInput, ClientSummary } from './models';

interface ClientsState {
  readonly clients: readonly ClientSummary[];
  /** La liste est coupée : préciser la recherche. */
  readonly more: boolean;
  readonly current: Client | null;
  readonly loading: boolean;
  readonly error: string | null;
}

export const ClientsStore = signalStore(
  { providedIn: 'root' },
  withState<ClientsState>({ clients: [], more: false, current: null, loading: false, error: null }),
  withMethods((store, api = inject(Api)) => {
    /** La dernière demande gagne : une réponse lente ne remplace pas une recherche plus récente. */
    let latest = 0;
    return {
      async search(q: string, archived: boolean): Promise<void> {
        const request = ++latest;
        patchState(store, { loading: true, error: null });
        try {
          const result = await api.get<Pick<ClientsState, 'clients' | 'more'>>(`/clients?${new URLSearchParams({ q, archived: String(archived) })}`);
          if (request === latest) patchState(store, { ...result, loading: false });
        } catch (e) {
          if (request === latest) patchState(store, { clients: [], more: false, loading: false, error: messageOf(e) });
        }
      },

      async open(id: string): Promise<void> {
        const request = ++latest;
        patchState(store, { current: null, loading: true, error: null });
        try {
          const current = await api.get<Client>(`/clients/${id}`);
          if (request === latest) patchState(store, { current, loading: false });
        } catch (e) {
          if (request === latest) patchState(store, { loading: false, error: messageOf(e) });
        }
      },

      /** Crée (`id` nul) ou modifie. Retourne l'identifiant, ou `null` si refusé (voir `error`). */
      async save(id: string | null, input: ClientInput): Promise<string | null> {
        patchState(store, { loading: true, error: null });
        try {
          const current = id ? await api.put<Client>(`/clients/${id}`, input) : await api.post<Client>('/clients', input);
          patchState(store, { current, loading: false });
          return current.id;
        } catch (e) {
          patchState(store, { loading: false, error: messageOf(e) });
          return null;
        }
      },

      async setArchived(id: string, archived: boolean): Promise<boolean> {
        patchState(store, { error: null });
        try {
          await api.put(`/clients/${id}/archive`, { archived });
          return true;
        } catch (e) {
          patchState(store, { error: messageOf(e) });
          return false;
        }
      },
    };
  }),
);
