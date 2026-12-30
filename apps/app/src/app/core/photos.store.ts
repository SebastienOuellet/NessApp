import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { Api, messageOf } from './api';
import type { Photo } from './models';

/** Photos du dossier affiché. */
export const PhotosStore = signalStore(
  { providedIn: 'root' },
  withState({ photos: null as readonly Photo[] | null, busy: false, error: null as string | null }),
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
      const photos = await api.get<Photo[]>(`/clients/${id}/photos`);
      if (id === clientId) patchState(store, { photos });
    };
    return {
      open: (id: string) => {
        clientId = id;
        patchState(store, { photos: null });
        return run(() => read(id));
      },
      /** Une à la fois ; celles déjà reçues restent, même si une suivante est refusée. */
      add: (id: string, files: readonly File[]) =>
        run(async () => {
          try {
            for (const file of files) await api.post(`/clients/${id}/photos`, file);
          } finally {
            await read(id);
          }
        }),
      remove: (photoId: string) =>
        run(async () => {
          await api.delete(`/photos/${photoId}`);
          await read(clientId);
        }),
      /** Photo complète ; `null` si elle ne peut pas être lue. */
      full: async (photoId: string): Promise<Blob | null> => {
        let blob: Blob | null = null;
        await run(async () => void (blob = await api.getBlob(`/photos/${photoId}`)));
        return blob;
      },
    };
  }),
);
