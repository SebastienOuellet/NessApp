import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, type ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { t } from '../../core/i18n';
import type { Photo } from '../../core/models';
import { PhotosStore } from '../../core/photos.store';

/** Section « Photos » du dossier. */
@Component({
  selector: 'ness-client-photos',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mt-6 block' },
  template: `
    <div class="mb-2 flex items-center justify-between gap-3">
      <h2>Photos</h2>
      @if (auth.can('notes:write')) {
        <button type="button" class="btn" [disabled]="store.busy()" (click)="picker.click()">{{ t('Ajouter des photos', 'Add photos') }}</button>
        <input #picker type="file" class="hidden" accept="image/jpeg,image/png,image/webp" multiple (change)="add(picker)" />
      }
    </div>
    @if (store.error(); as error) {
      <p class="alert mb-3" role="alert">{{ error }}</p>
    }
    <ul class="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-4">
      @for (photo of store.photos(); track photo.id) {
        <li>
          <button type="button" class="block w-full text-left" [disabled]="store.busy()" (click)="open(photo)">
            <img [src]="photo.thumbnail" [alt]="t('Agrandir la photo du', 'Enlarge the photo from') + ' ' + (photo.createdAt | date: 'yyyy-MM-dd')" class="aspect-square w-full rounded-lg object-cover" />
            <span class="mt-1 block text-sm text-muted">{{ photo.createdAt | date: 'yyyy-MM-dd' }}, {{ photo.author }}</span>
          </button>
        </li>
      } @empty {
        <li class="col-span-full py-2 text-center text-muted">{{ store.busy() ? t('Chargement…', 'Loading…') : t('Aucune photo pour l’instant.', 'No photos yet.') }}</li>
      }
    </ul>

    <dialog #viewer class="m-auto max-h-[95dvh] w-[min(95vw,60rem)] rounded-xl bg-surface p-4" [attr.aria-label]="t('Photo agrandie', 'Enlarged photo')" (close)="release()">
      @if (shown(); as photo) {
        <img [src]="photo.url" [alt]="t('Photo du', 'Photo from') + ' ' + (photo.createdAt | date: 'yyyy-MM-dd')" class="mx-auto max-h-[75dvh] rounded-lg object-contain" />
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <span class="mr-auto text-sm text-muted">{{ photo.createdAt | date: 'yyyy-MM-dd HH:mm' }}, {{ photo.author }}</span>
          @if (auth.can('clients:write')) {
            @if (confirming()) {
              <span>{{ t('Supprimer pour toujours ?', 'Delete forever?') }}</span>
              <button type="button" class="btn text-rose-dark!" [disabled]="store.busy()" (click)="remove(photo.id)">{{ t('Oui, supprimer', 'Yes, delete') }}</button>
            } @else {
              <button type="button" class="btn" (click)="confirming.set(true)">{{ t('Supprimer', 'Delete') }}</button>
            }
          }
          <button type="button" class="btn-primary" (click)="viewer.close()">{{ t('Fermer', 'Close') }}</button>
        </div>
      }
    </dialog>
  `,
})
export class ClientPhotos {
  readonly clientId = input.required<string>();
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(PhotosStore);
  protected readonly t = t;
  private readonly viewer = viewChild.required<ElementRef<HTMLDialogElement>>('viewer');
  protected readonly shown = signal<(Photo & { readonly url: string }) | null>(null);
  protected readonly confirming = signal(false);

  constructor() {
    effect(() => void this.store.open(this.clientId()));
    inject(DestroyRef).onDestroy(() => this.release());
  }

  protected async add(picker: HTMLInputElement): Promise<void> {
    const files = [...(picker.files ?? [])];
    picker.value = '';
    if (files.length) await this.store.add(this.clientId(), files);
  }

  protected async open(photo: Photo): Promise<void> {
    const blob = await this.store.full(photo.id);
    if (!blob) return;
    this.release();
    this.shown.set({ ...photo, url: URL.createObjectURL(blob) });
    this.viewer().nativeElement.showModal();
  }

  protected async remove(id: string): Promise<void> {
    await this.store.remove(id);
    this.viewer().nativeElement.close();
  }

  /** La photo ne reste pas en mémoire une fois fermée. */
  protected release(): void {
    const photo = this.shown();
    if (photo) URL.revokeObjectURL(photo.url);
    this.shown.set(null);
    this.confirming.set(false);
  }
}
