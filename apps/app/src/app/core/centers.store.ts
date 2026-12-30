import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { CenterStatus } from '@nessapp/domain';
import { Api, messageOf } from './api';
import type { CenterDetail, CenterSummary, Person } from './models';

/** Super admin : les centres et leurs utilisateurs. */
export const CentersStore = signalStore(
  { providedIn: 'root' },
  withState({
    centers: [] as readonly CenterSummary[],
    current: null as CenterDetail | null,
    busy: false,
    error: null as string | null,
  }),
  withMethods((store, api = inject(Api)) => {
    const run = async <T>(action: () => Promise<T>): Promise<T | null> => {
      patchState(store, { busy: true, error: null });
      try {
        return await action();
      } catch (e) {
        patchState(store, { error: messageOf(e) });
        return null;
      } finally {
        patchState(store, { busy: false });
      }
    };
    const read = async (id: string) => patchState(store, { current: await api.get<CenterDetail>(`/admin/centres/${id}`) });
    return {
      load: () => run(async () => patchState(store, { centers: await api.get<CenterSummary[]>('/admin/centres') })),
      open: (id: string) => {
        patchState(store, { current: null });
        return run(() => read(id));
      },
      create: (name: string, owner: Person) => run(async () => (await api.post<{ id: string }>('/admin/centres', { name, owner })).id),
      setStatus: (id: string, status: CenterStatus) =>
        run(async () => {
          await api.patch(`/admin/centres/${id}`, { status });
          await read(id);
        }),
    };
  }),
);
