import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AgendaStore } from '../../core/agenda.store';
import { AuthService } from '../../core/auth.service';
import { ClientsStore } from '../../core/clients.store';
import { pick, t } from '../../core/i18n';
import { formValues } from '../../shared/form-values';

/** Réserver (`/agenda/nouveau`) et déplacer (`/agenda/:id/modifier`). */
@Component({
  selector: 'ness-appointment-form-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-5">{{ id() ? t('Déplacer le rendez-vous', 'Reschedule appointment') : t('Nouveau rendez-vous', 'New appointment') }}</h1>
    @if (store.error() ?? clients.error(); as error) {
      <p class="alert mb-4" role="alert">{{ error }}</p>
    }

    @if (!selected() && !id()) {
      <section class="panel space-y-3">
        <label class="block">
          <span class="label">{{ t('Client : rechercher par nom, courriel ou téléphone', 'Client: search by name, email or phone') }}</span>
          <input class="field" type="search" #box [value]="q()" (input)="q.set(box.value)" />
        </label>
        <ul class="divide-y divide-line">
          @for (c of clients.clients(); track c.id) {
            <li>
              <button type="button" class="flex min-h-11 w-full items-center justify-between gap-3 text-left hover:text-accent" (click)="picked.set({ id: c.id, name: c.firstName + ' ' + c.lastName })">
                <span class="font-medium">{{ c.lastName }}, {{ c.firstName }}</span><span class="text-sm text-muted">{{ c.phone }}</span>
              </button>
            </li>
          } @empty {
            <li class="py-3 text-muted">{{ clients.loading() ? t('Chargement…', 'Loading…') : t('Aucun client ne correspond.', 'No matching client.') }}</li>
          }
        </ul>
      </section>
    } @else if (ready()) {
      <form class="panel grid gap-4 sm:grid-cols-2" (submit)="save($event)">
        <p class="flex items-center gap-3 sm:col-span-2">
          <span class="font-medium">{{ selected()?.name }}</span>
          @if (!id()) {
            <button type="button" class="link" (click)="changeClient()">{{ t('Changer de client', 'Change client') }}</button>
          }
        </p>
        <label>
          <span class="label">{{ t('Soin', 'Service') }}</span>
          <select class="field" name="serviceId" required #service (change)="serviceId.set(service.value)">
            <option value="">{{ t('Choisir', 'Choose') }}</option>
            @for (s of services(); track s.id) {
              <option [value]="s.id" [selected]="s.id === current()?.service?.id">{{ pick(s.name) }}</option>
            }
          </select>
        </label>
        <label>
          <span class="label">{{ t('Avec', 'With') }}</span>
          <select class="field" name="employeeId" required>
            <option value="">{{ t('Choisir', 'Choose') }}</option>
            @for (p of store.practitioners(); track p.id) {
              <option [value]="p.id" [selected]="p.id === (current()?.employee?.id ?? employee())">{{ p.firstName }} {{ p.lastName }}</option>
            }
          </select>
        </label>
        <label><span class="label">Date</span><input class="field" name="date" type="date" required [value]="current()?.date ?? date() ?? auth.today()" /></label>
        <label><span class="label">{{ t('Heure', 'Time') }}</span><input class="field" name="time" type="time" required [value]="current()?.time ?? time() ?? ''" /></label>
        <label>
          <span class="label">{{ t('Durée (minutes)', 'Length (minutes)') }}</span>
          <input class="field" name="duration" type="number" required min="5" max="720" step="5" [value]="duration()" />
        </label>
        <p class="self-end text-sm text-muted">
          {{ t('Les formulaires de santé exigés partent au client par courriel, une semaine avant.', 'Required health forms are emailed to the client one week before.') }}
        </p>
        <div class="flex gap-3 sm:col-span-2">
          <button type="submit" class="btn-primary" [disabled]="store.busy()">{{ t('Enregistrer', 'Save') }}</button>
          <a routerLink="/agenda" [queryParams]="{ date: current()?.date ?? date() }" class="btn">{{ t('Retour', 'Back') }}</a>
        </div>
      </form>
    } @else if (store.busy()) {
      <p class="text-muted">{{ t('Chargement…', 'Loading…') }}</p>
    }
  `,
})
export class AppointmentFormPage {
  readonly id = input<string>();
  /** `?date=` et `?client=` */
  readonly date = input<string>();
  readonly client = input<string>();
  /** `?time=` et `?employee=` : la case choisie dans le calendrier. */
  readonly time = input<string>();
  readonly employee = input<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(AgendaStore);
  protected readonly clients = inject(ClientsStore);
  private readonly router = inject(Router);
  protected readonly t = t;
  protected readonly pick = pick;

  protected readonly q = signal('');
  protected readonly picked = signal<{ readonly id: string; readonly name: string } | null>(null);
  protected readonly serviceId = signal('');
  protected readonly loaded = signal(false);

  protected readonly current = computed(() => (this.store.current()?.id === this.id() ? this.store.current() : null));
  protected readonly selected = computed(() => {
    const file = this.clients.current();
    return this.current()?.client ?? this.picked() ?? (file && file.id === this.client() ? { id: file.id, name: `${file.firstName} ${file.lastName}` } : null);
  });
  protected readonly ready = computed(() => this.loaded() && this.selected() !== null);
  /** Un soin archivé reste offert seulement au rendez-vous qui l'a déjà. */
  protected readonly services = computed(() => this.store.services().filter((s) => !s.archived || s.id === this.current()?.service.id));
  /** Durée du soin choisi ; celle du rendez-vous tant qu'on ne change pas de soin. */
  protected readonly duration = computed(() => this.store.services().find((s) => s.id === this.serviceId())?.durationMinutes ?? this.current()?.durationMinutes ?? 60);

  constructor() {
    effect(() => void this.store.openForm(this.id()).then((ok) => this.loaded.set(ok)));
    effect((onCleanup) => {
      const [client, q] = [this.client(), this.q()];
      if (this.id()) return;
      if (client) return void this.clients.open(client);
      const timer = setTimeout(() => void this.clients.search(q, false), q ? 200 : 0);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected changeClient(): void {
    this.picked.set(null);
    if (this.client()) void this.router.navigate([], { queryParams: { date: this.date() } });
  }

  protected async save(event: Event): Promise<void> {
    const value = formValues(event);
    const date = value('date');
    const saved = await this.store.save(this.id(), {
      clientId: this.selected()!.id,
      serviceId: value('serviceId'),
      employeeId: value('employeeId'),
      date,
      time: value('time').slice(0, 5),
      durationMinutes: Number(value('duration')),
    });
    if (saved) await this.router.navigate(['/agenda'], { queryParams: { date } });
  }
}
