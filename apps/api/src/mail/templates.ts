import type { Locale } from '@nessapp/domain';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Mise en page unique : des paragraphes, puis un bouton. Le texte est toujours échappé. */
function render(subject: string, paragraphs: readonly string[], action: { readonly label: string; readonly url: string }) {
  return {
    subject,
    text: [...paragraphs, `${action.label} : ${action.url}`].join('\n\n'),
    html: `<!doctype html><html><body style="margin:0;background:#f6f4f1;font-family:Arial,sans-serif;color:#2f3a3d">
<div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#ffffff">
<h1 style="font-family:Georgia,serif;font-weight:400;font-size:26px">${escapeHtml(subject)}</h1>
${paragraphs.map((p) => `<p style="font-size:16px;line-height:1.5">${escapeHtml(p)}</p>`).join('\n')}
<p style="margin-top:28px"><a href="${escapeHtml(action.url)}" style="background:#4f6168;color:#ffffff;padding:12px 24px;border-radius:8px;text-decoration:none">${escapeHtml(action.label)}</a></p>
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
