import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { Api, messageOf } from './api';
import type { TreatmentInput, TreatmentType } from './models';

/** Super admin : les types de soins et les formulaires qu'ils imposent. */
export const TreatmentsStore = signalStore(
  { providedIn: 'root' },
  withState({ treatments: [] as readonly TreatmentType[], busy: false, error: null as string | null }),
  withMethods((store, api = inject(Api)) => {
    const run = async (action: () => Promise<unknown>): Promise<boolean> => {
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
    const read = async () => patchState(store, { treatments: await api.get<TreatmentType[]>('/admin/soins') });
    return {
      load: () => run(read),
      save: (id: string | null, input: TreatmentInput) =>
        run(async () => {
          await (id ? api.put(`/admin/soins/${id}`, input) : api.post('/admin/soins', input));
          await read();
        }),
    };
  }),
);
