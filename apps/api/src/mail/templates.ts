import type { Locale } from '@nessapp/domain';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Mise en page unique : des paragraphes, puis un ou plusieurs boutons. Le texte est toujours échappé. */
function render(subject: string, paragraphs: readonly string[], ...actions: readonly { readonly label: string; readonly url: string }[]) {
  return {
    subject,
    text: [...paragraphs, ...actions.map((a) => `${a.label} : ${a.url}`)].join('\n\n'),
    html: `<!doctype html><html><body style="margin:0;background:#f6f4f1;font-family:Arial,sans-serif;color:#2f3a3d">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
<h1 style="font-family:Georgia,serif;font-weight:400;font-size:26px">${escapeHtml(subject)}</h1>
${paragraphs.map((p) => `<p style="font-size:16px;line-height:1.5">${escapeHtml(p)}</p>`).join('\n')}
${actions.map((a) => `<p style="margin-top:28px"><a href="${escapeHtml(a.url)}" style="background:#4f6168;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none">${escapeHtml(a.label)}</a></p>`).join('\n')}
</div></body></html>`,
  };
}

export function invitationEmail(locale: Locale, firstName: string, centerName: string, appUrl: string) {
  const url = `${appUrl}/connexion`;
  return locale === 'en'
    ? render(
        `Your NessApp access for ${centerName}`,
        [`Hello ${firstName},`, `${centerName} has given you access to NessApp.`, 'The first time, choose “First visit or forgotten password” to create your password.'],
        { label: 'Sign in', url },
      )
    : render(
        `Votre accès NessApp pour ${centerName}`,
        [`Bonjour ${firstName},`, `${centerName} vous a donné accès à NessApp.`, 'La première fois, choisissez « Première visite ou mot de passe oublié » pour créer votre mot de passe.'],
        { label: 'Me connecter', url },
      );
}

/** Un courriel pour tous les formulaires à remplir. Le soin n'est pas nommé : l'objet s'affiche sur un écran verrouillé. */
export function formRequestsEmail(locale: Locale, firstName: string, centerName: string, urls: readonly string[], days: number) {
  const many = urls.length > 1;
  const label = (text: string, i: number) => (many ? `${text} (${i + 1}/${urls.length})` : text);
  return locale === 'en'
    ? render(
        many ? `Forms to complete for ${centerName}` : `A form to complete for ${centerName}`,
        [
          `Hello ${firstName},`,
          `${centerName} asks you to complete ${many ? `${urls.length} health forms` : 'a health form'} before your care.`,
          `${many ? 'These personal links are' : 'This personal link is'} valid for ${days} days. Please do not forward this email.`,
        ],
        ...urls.map((url, i) => ({ label: label('Complete my form', i), url })),
      )
    : render(
        many ? `Des formulaires à remplir pour ${centerName}` : `Un formulaire à remplir pour ${centerName}`,
        [
          `Bonjour ${firstName},`,
          `${centerName} vous demande de remplir ${many ? `${urls.length} formulaires` : 'un formulaire'} de santé avant votre soin.`,
          `${many ? 'Ces liens personnels sont valides' : 'Ce lien personnel est valide'} ${days} jours. Ne transférez pas ce courriel.`,
        ],
        ...urls.map((url, i) => ({ label: label('Remplir mon formulaire', i), url })),
      );
}

export type AppointmentEmailKind = 'booked' | 'moved' | 'cancelled' | 'reminder';

const APPOINTMENT_TEXTS: Record<Locale, Record<AppointmentEmailKind, { subject: string; line: string }>> = {
  fr: {
    booked: { subject: 'Votre rendez-vous est confirmé', line: 'Votre rendez-vous est confirmé :' },
    moved: { subject: 'Votre rendez-vous a été déplacé', line: 'Votre rendez-vous a été déplacé. Voici la nouvelle date :' },
    cancelled: { subject: 'Votre rendez-vous est annulé', line: 'Ce rendez-vous est annulé :' },
    reminder: { subject: 'Rappel de votre rendez-vous', line: 'Nous vous attendons bientôt :' },
  },
  en: {
    booked: { subject: 'Your appointment is confirmed', line: 'Your appointment is confirmed:' },
    moved: { subject: 'Your appointment has been moved', line: 'Your appointment has been moved. Here is the new date:' },
    cancelled: { subject: 'Your appointment is cancelled', line: 'This appointment is cancelled:' },
    reminder: { subject: 'Reminder of your appointment', line: 'We look forward to seeing you soon:' },
  },
};

/** Le soin n'est jamais nommé : un courriel peut être lu par d'autres. */
export function appointmentEmail(
  locale: Locale,
  kind: AppointmentEmailKind,
  { firstName, center, startsAt, formPending }: { firstName: string; center: { name: string; phone: string | null; address: string | null; timeZone: string }; startsAt: Date; formPending: boolean },
) {
  const { subject, line } = APPOINTMENT_TEXTS[locale][kind];
  const when = new Intl.DateTimeFormat(`${locale}-CA`, { dateStyle: 'full', timeStyle: 'short', timeZone: center.timeZone }).format(startsAt);
  const en = locale === 'en';
  return render(
    `${subject}, ${center.name}`,
    [
      `${en ? 'Hello' : 'Bonjour'} ${firstName},`,
      `${line} ${when}.`,
      ...(formPending ? [en ? 'Please also complete the health form we emailed you before your visit.' : 'Pensez aussi à remplir, avant votre visite, le formulaire de santé reçu par courriel.'] : []),
      [center.name, center.address, center.phone].filter(Boolean).join(', '),
      ...(center.phone && kind !== 'cancelled' ? [en ? `To change or cancel, call us at ${center.phone}.` : `Pour changer ou annuler, appelez-nous au ${center.phone}.`] : []),
    ],
  );
}
