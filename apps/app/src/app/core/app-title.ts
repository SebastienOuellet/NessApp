import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TitleStrategy, type RouterStateSnapshot } from '@angular/router';
import { t } from './i18n';

/** « Clients · NessApp ». Jamais le nom d'un client : un titre reste dans l'historique du navigateur. */
@Injectable({ providedIn: 'root' })
export class AppTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly page = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const [fr = '', en = fr] = this.page()?.split(' | ') ?? [];
      const page = t(fr, en);
      this.title.setTitle(page ? `${page} · NessApp` : 'NessApp');
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.page.set(this.buildTitle(snapshot));
  }
}
