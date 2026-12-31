import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { Api, messageOf } from './api';
import type { Note } from './models';

/** Notes de soin du dossier affiché. */
export const NotesStore = signalStore(
  { providedIn: 'root' },
  withState({ notes: null as readonly Note[] | null, busy: false, error: null as string | null }),
  withMethods((store, api = inject(Api)) => {
    let clientId = '';
    const run = async (action: () => Promise<void>): Promise<boolean> => {
      patchState(store, { busy: true, error: null });
      try {
        await action();
        return true;
      } catch (e) {
        patchState(store, { error: messageOf(e) });
        return false;
      } finally {
        patchState(store, { busy: false });
      }
    };
    const read = async (id: string) => {
      const notes = await api.get<Note[]>(`/clients/${id}/notes`);
      if (id === clientId) patchState(store, { notes });
    };
    return {
      open: (id: string) => {
        clientId = id;
        patchState(store, { notes: null });
        return run(() => read(id));
      },
      add: (id: string, text: string) =>
        run(async () => {
          await api.post(`/clients/${id}/notes`, { text });
          await read(id);
        }),
      edit: (id: string, noteId: string, text: string) =>
        run(async () => {
          await api.put(`/clients/${id}/notes/${noteId}`, { text });
          await read(id);
        }),
    };
  }),
);
