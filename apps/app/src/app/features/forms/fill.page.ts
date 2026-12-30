import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { checkAnswers, type Answers, type Locale } from '@nessapp/domain';
import { FormsStore } from '../../core/forms.store';
import { FormFields } from '../../shared/form-fields';
import { SignaturePad } from '../../shared/signature-pad';

const TEXTS = {
  fr: {
    hello: 'Bonjour',
    intro: 'vous demande de remplir ce formulaire avant votre soin. Vos réponses sont chiffrées et visibles seulement par votre centre.',
    signature: 'Votre signature',
    clear: 'Effacer',
    signatureMissing: 'Signature requise',
    submit: 'Signer et envoyer',
    missing: 'Il manque des réponses. Elles sont indiquées dans le formulaire.',
    loading: 'Chargement…',
    thanks: 'Merci, votre formulaire est envoyé.',
    close: 'Vous pouvez fermer cette page.',
    completed: 'Ce formulaire est déjà rempli. Merci !',
    expired: 'Ce lien n’est plus valide. Demandez-en un nouveau à votre centre.',
    changed: 'Le formulaire vient d’être mis à jour. Vos réponses sont gardées : vérifiez-les, puis signez.',
    failed: 'L’envoi n’a pas fonctionné. Vérifiez votre connexion et réessayez.',
    other: 'English',
  },
  en: {
    hello: 'Hello',
    intro: 'asks you to complete this form before your care. Your answers are encrypted and only your centre can see them.',
    signature: 'Your signature',
    clear: 'Clear',
    signatureMissing: 'Signature required',
    submit: 'Sign and send',
    missing: 'Some answers are missing. They are marked in the form.',
    loading: 'Loading…',
    thanks: 'Thank you, your form has been sent.',
    close: 'You can close this page.',
    completed: 'This form has already been completed. Thank you!',
    expired: 'This link is no longer valid. Please ask your centre for a new one.',
    changed: 'The form has just been updated. Your answers were kept: please check them, then sign.',
    failed: 'Sending failed. Check your connection and try again.',
    other: 'Français',
  },
} as const;

/** Page du client, sans compte. Le jeton du lien est après le « # » : il n'arrive dans aucun journal de serveur. */
@Component({
  selector: 'ness-fill-page',
  imports: [FormFields, SignaturePad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mx-auto block max-w-2xl', '[attr.lang]': 'locale()' },
  template: `
    <div class="mb-5 flex items-center justify-between gap-3">
      <span class="font-display text-xl">{{ store.opened()?.centerName }}</span>
      <button type="button" class="btn" [attr.lang]="other()" (click)="chosenLocale.set(other())">{{ t().other }}</button>
    </div>
    @if (done()) {
      <div class="panel text-center" role="status">
        <h1>{{ t().thanks }}</h1>
        <p class="mt-2 text-muted">{{ t().close }}</p>
      </div>
    } @else if (closed(); as message) {
      <p class="panel text-center" role="alert">{{ message }}</p>
    } @else if (store.opened(); as form) {
      <h1>{{ form.name[locale()] }}</h1>
      <p class="mt-2 mb-5 text-muted">{{ t().hello }} {{ form.firstName }}, {{ form.centerName }} {{ t().intro }}</p>
      <form novalidate (submit)="submit($event)">
        <ness-form-fields [definition]="form.definition" [locale]="locale()" [errors]="attempted() ? result().errors : {}" [(answers)]="answers" />
        <section class="panel mt-5">
          <div class="mb-2 flex items-center justify-between gap-3">
            <h2>{{ t().signature }}</h2>
            <button type="button" class="btn" (click)="pad.clear()">{{ t().clear }}</button>
          </div>
          <ness-signature-pad #pad [(signature)]="signature" />
          @if (attempted() && !signature()) {
            <p class="mt-1 text-sm font-medium text-rose-dark">{{ t().signatureMissing }}</p>
          }
        </section>
        @if (message(); as text) {
          <p class="alert mt-5" role="alert">{{ t()[text] }}</p>
        }
        <button type="submit" class="btn-primary mt-5 w-full" [disabled]="store.busy()">{{ t().submit }}</button>
      </form>
    } @else if (store.busy()) {
      <p class="text-muted">{{ t().loading }}</p>
    }
  `,
})
export class FillPage {
  protected readonly store = inject(FormsStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly token = inject(ActivatedRoute).snapshot.fragment ?? '';

  /** Langue du dossier au départ ; le client peut en changer sans perdre ses réponses. */
  protected readonly chosenLocale = signal<Locale | null>(null);
  protected readonly locale = computed<Locale>(() => this.chosenLocale() ?? this.store.opened()?.locale ?? (navigator.language.startsWith('en') ? 'en' : 'fr'));
  protected readonly other = computed<Locale>(() => (this.locale() === 'fr' ? 'en' : 'fr'));
  protected readonly t = computed(() => TEXTS[this.locale()]);

  protected readonly answers = signal<Answers>({});
  protected readonly signature = signal<string | null>(null);
  protected readonly attempted = signal(false);
  protected readonly done = signal(false);
  protected readonly message = signal<'missing' | 'changed' | 'failed' | null>(null);
  protected readonly result = computed(() => checkAnswers(this.store.opened()!.definition, this.answers()));
  /** Lien qui ne sert plus. */
  protected readonly closed = computed(() => {
    const code = this.store.errorCode();
    if (code === 'form-completed') return this.t().completed;
    if (code === 'form-expired' || !this.token) return this.t().expired;
    return this.store.error() && !this.store.opened() ? this.t().failed : null;
  });

  constructor() {
    if (this.token) void this.store.openLink(this.token);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.attempted.set(true);
    this.message.set(null);
    const { answers, errors } = this.result();
    const signature = this.signature();
    const [firstError] = Object.keys(errors);
    if (firstError || !signature) {
      this.message.set('missing');
      if (firstError) this.host.nativeElement.querySelector<HTMLElement>(`[data-field="${firstError}"] :is(input, textarea)`)?.focus();
      return;
    }
    const { versionId } = this.store.opened()!;
    if (await this.store.submit({ token: this.token, versionId, locale: this.locale(), answers, signature })) this.done.set(true);
    else if (this.store.errorCode() === 'form-changed') {
      if (await this.store.openLink(this.token)) this.message.set('changed');
    } else this.message.set('failed');
  }
}
