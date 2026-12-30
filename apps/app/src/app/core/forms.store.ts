import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { Answers, Locale } from '@nessapp/domain';
import { Api, ApiError, messageOf } from './api';
import type { ClientFormStatus, FormResponse, OpenedForm } from './models';

/** Formulaires de santé : au dossier du client, et remplis par le client depuis son lien. */
export const FormsStore = signalStore(
  { providedIn: 'root' },
  withState({
    statuses: null as readonly ClientFormStatus[] | null,
    /** Dernier lien créé, pour l'ouvrir au salon. */
    link: null as { readonly templateId: string; readonly url: string; readonly emailedTo: string | null } | null,
    response: null as FormResponse | null,
    opened: null as OpenedForm | null,
    busy: false,
    error: null as string | null,
    errorCode: null as string | null,
  }),
  withMethods((store, api = inject(Api)) => {
    const run = async (action: () => Promise<void>): Promise<boolean> => {
      patchState(store, { busy: true, error: null, errorCode: null });
      try {
        await action();
        return true;
      } catch (e) {
        patchState(store, { error: messageOf(e), errorCode: e instanceof ApiError ? e.code : null });
        return false;
      } finally {
        patchState(store, { busy: false });
      }
    };
    /** Dossier affiché : la réponse d'un dossier quitté entre-temps est ignorée. */
    let clientId = '';
    const read = async (id: string) => {
      const statuses = await api.get<ClientFormStatus[]>(`/clients/${id}/formulaires`);
      if (id === clientId) patchState(store, { statuses });
    };
    return {
      openClient: (id: string) => {
        clientId = id;
        patchState(store, { statuses: null, link: null });
        return run(() => read(id));
      },
      send: (id: string, templateId: string) =>
        run(async () => {
          const link = await api.post<{ url: string; emailedTo: string | null }>(`/clients/${id}/formulaires`, { templateId });
          if (id === clientId) patchState(store, { link: { templateId, ...link } });
          await read(id);
        }),
      openResponse: (id: string) => {
        patchState(store, { response: null });
        return run(async () => patchState(store, { response: await api.get<FormResponse>(`/formulaires-remplis/${id}`) }));
      },
      openLink: (token: string) => run(async () => patchState(store, { opened: await api.post<OpenedForm>('/public/formulaire/ouvrir', { token }) })),
      submit: (input: { token: string; versionId: string; locale: Locale; answers: Answers; signature: string }) => run(() => api.post('/public/formulaire/envoyer', input)),
    };
  }),
);
