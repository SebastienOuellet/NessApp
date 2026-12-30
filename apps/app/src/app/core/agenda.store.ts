import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import type { AppointmentStatus } from '@nessapp/domain';
import { Api, messageOf } from './api';
import type { Appointment, AppointmentInput, FormName, Practitioner, Service, ServiceInput } from './models';

export const AgendaStore = signalStore(
  { providedIn: 'root' },
  withState({
    /** Le jour, ou le client, affiché. */
    appointments: null as readonly Appointment[] | null,
    current: null as Appointment | null,
    services: [] as readonly Service[],
    practitioners: [] as readonly Practitioner[],
    /** Formulaires de la bibliothèque, pour les associer à un soin. */
    forms: [] as readonly FormName[],
    busy: false,
    error: null as string | null,
  }),
  withMethods((store, api = inject(Api)) => {
    /** Liste affichée : une réponse arrivée après un changement de jour est ignorée. */
    let shown = '';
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
    const read = async (path = shown) => {
      const appointments = await api.get<Appointment[]>(path);
      if (path === shown) patchState(store, { appointments });
    };
    const show = (path: string) => {
      shown = path;
      patchState(store, { appointments: null });
      return run(() => read(path));
    };
    const readServices = async () => patchState(store, { services: await api.get<Service[]>('/services') });
    const readPractitioners = async () => patchState(store, { practitioners: await api.get<Practitioner[]>('/praticiens') });
    return {
      openDay: (date: string) => show(`/rendez-vous?date=${date}`),
      openClient: (id: string) => show(`/clients/${id}/rendez-vous`),
      loadPractitioners: () => run(readPractitioners),
      loadServices: () => run(async () => Promise.all([readServices(), api.get<FormName[]>('/services/formulaires').then((forms) => patchState(store, { forms }))])),
      /** Ce qu'il faut pour réserver ; `id` : le rendez-vous à déplacer. */
      openForm: (id: string | undefined) => {
        patchState(store, { current: null });
        return run(async () => {
          await Promise.all([readServices(), readPractitioners()]);
          if (id) patchState(store, { current: await api.get<Appointment>(`/rendez-vous/${id}`) });
        });
      },
      save: (id: string | undefined, input: AppointmentInput) => run(() => (id ? api.put(`/rendez-vous/${id}`, input) : api.post('/rendez-vous', input))),
      setStatus: (id: string, status: AppointmentStatus) =>
        run(async () => {
          await api.patch(`/rendez-vous/${id}`, { status });
          await read();
        }),
      saveService: (id: string | null, input: ServiceInput) =>
        run(async () => {
          await (id ? api.put(`/services/${id}`, input) : api.post('/services', input));
          await readServices();
        }),
    };
  }),
);
