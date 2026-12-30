import { createApp } from './app.ts';
import { DevIdentity } from './auth/identity.ts';
import { readConfig } from './config.ts';
import { connectPglite, connectPostgres } from './db/client.ts';
import { seedDev } from './db/seed.ts';

const config = readConfig();
const db = config.databaseUrl ? await connectPostgres(config.databaseUrl, config.databaseCaCert) : await connectPglite(config.pgliteDir);
if (!config.databaseUrl) await seedDev(db, config.cipher);

const { app, outbox, appointmentForms, reminders } = createApp({ db, ...config });

// Une seule instance d'API : une minuterie suffit. À plusieurs, la réservation atomique évite déjà les doublons.
let flushing = false;
setInterval(async () => {
  if (flushing) return;
  flushing = true;
  try {
    const { failed } = await outbox.flush();
    if (failed > 0) console.error(`${failed} courriel(s) en échec (voir outbox_emails.last_error)`);
  } catch (e) {
    console.error('Envoi des courriels', e);
  } finally {
    flushing = false;
  }
}, 15_000);

// Formulaires une semaine avant chaque rendez-vous, rappel la veille. Repasser souvent ne crée pas de doublon.
const sendDue = () => {
  void appointmentForms.sendDue().catch((e) => console.error('Formulaires des rendez-vous', e));
  void reminders.sendDue().catch((e) => console.error('Rappels des rendez-vous', e));
};
sendDue();
setInterval(sendDue, 5 * 60_000);

app.listen(config.port, () => {
  const identity = config.identity instanceof DevIdentity ? 'comptes fictifs, sans mot de passe' : 'connexion Firebase';
  console.log(`API NessApp sur http://localhost:${config.port} (${config.databaseUrl ? 'PostgreSQL' : `PGlite ${config.pgliteDir}`}, ${identity})`);
});
