import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { FormDefinition } from '@nessapp/domain';
import { Api, messageOf } from './api';
import type { FormName, TemplateDetail, TemplateInput, TemplateSummary } from './models';

/** Super admin : la bibliothèque de formulaires et leurs versions. */
export const TemplatesStore = signalStore(
  { providedIn: 'root' },
  withState({
    templates: [] as readonly TemplateSummary[],
    /** Ceux qu'on peut imposer à un soin. */
    published: [] as readonly FormName[],
    current: null as TemplateDetail | null,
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
    const read = async (id: string) => patchState(store, { current: await api.get<TemplateDetail>(`/admin/formulaires/${id}`) });
    return {
      load: () => run(async () => patchState(store, { templates: await api.get<TemplateSummary[]>('/admin/formulaires') })),
      loadPublished: () => run(async () => patchState(store, { published: await api.get<FormName[]>('/admin/formulaires/publies') })),
      open: (id: string) => {
        patchState(store, { current: null });
        return run(() => read(id));
      },
      create: (input: TemplateInput) => run(async () => (await api.post<{ id: string }>('/admin/formulaires', input)).id),
      saveDraft: (id: string, definition: FormDefinition) =>
        run(async () => {
          await api.put(`/admin/formulaires/${id}/brouillon`, { definition });
          return true;
        }),
      /** Enregistre le brouillon affiché, puis le publie : on publie toujours ce qu'on voit. */
      publish: (id: string, definition: FormDefinition, requiresRefill: boolean) =>
        run(async () => {
          await api.put(`/admin/formulaires/${id}/brouillon`, { definition });
          await api.post(`/admin/formulaires/${id}/publier`, { requiresRefill });
          await read(id);
          return true;
        }),
    };
  }),
);
