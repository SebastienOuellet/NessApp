import express, { type ErrorRequestHandler, type Express } from 'express';
import { asc, eq, isNull } from 'drizzle-orm';
import type { Locale } from '@nessapp/domain';
import { z } from 'zod';
import { centerInputSchema, CentersService, centerUpdateSchema, impersonationInputSchema } from './admin/centers.service.ts';
import { AuditService } from './audit/audit.service.ts';
import { actorOf, centerActorOf, requirePermission } from './auth/actor.ts';
import { AuthService, localeOf, localeSchema } from './auth/auth.service.ts';
import { DevIdentity, type IdentityProvider } from './auth/identity.ts';
import { clientInputSchema, clientListSchema, ClientsService } from './clients/clients.service.ts';
import { BillingService, centerDetailsSchema, checkoutSchema } from './billing/billing.service.ts';
import type { BillingGateway } from './billing/gateway.ts';
import type { FieldCipher } from './crypto/field-cipher.ts';
import type { Db } from './db/client.ts';
import { centers, users } from './db/schema.ts';
import { BusinessRuleError, ForbiddenError, NotFoundError } from './errors.ts';
import { answerInputSchema, ClientFormsService, tokenSchema } from './forms/client-forms.service.ts';
import { draftSchema, FormTemplatesService, publishSchema, templateInputSchema } from './forms/form-templates.service.ts';
import { AppointmentFormsService } from './agenda/appointment-forms.service.ts';
import { agendaQuerySchema, appointmentInputSchema, AppointmentsService, appointmentStatusSchema } from './agenda/appointments.service.ts';
import { RemindersService } from './agenda/reminders.service.ts';
import { serviceInputSchema, ServicesService } from './agenda/services.service.ts';
import { treatmentInputSchema, TreatmentsService } from './agenda/treatments.service.ts';
import { NotesService, noteInputSchema } from './clients/notes.service.ts';
import { PHOTO_LIMIT, PhotosService } from './clients/photos.service.ts';
import { isMessage, translate } from './messages.ts';
import type { Mailer } from './mail/mailer.ts';
import { OutboxService } from './mail/outbox.service.ts';
import { memberUpdateSchema, personSchema, TeamService } from './team/team.service.ts';

export interface AppOptions {
  readonly db: Db;
  readonly identity: IdentityProvider;
  readonly mailer: Mailer;
  readonly cipher: FieldCipher;
  /** Adresse publique de l'app web (liens dans les courriels). */
  readonly appUrl: string;
  readonly superAdminEmails: readonly string[];
  /** `null` : abonnements désactivés, aucune limite. */
  readonly billing: BillingGateway | null;
}

const uuidOf = (value: unknown) => z.uuid().parse(value);

/** Contrôleurs minces : validation à l'entrée, droit exigé, puis un service. */
export function createApp({ db, identity, mailer, cipher, appUrl, superAdminEmails, billing: gateway }: AppOptions): { app: Express; outbox: OutboxService; appointmentForms: AppointmentFormsService; reminders: RemindersService } {
  const auth = new AuthService(db, identity, superAdminEmails, gateway !== null);
  const billing = new BillingService(db, gateway, appUrl);
  const audit = new AuditService(db);
  const clients = new ClientsService(db, cipher, billing);
  const team = new TeamService(db, identity, appUrl, billing);
  const centersService = new CentersService(db, identity, team);
  const templates = new FormTemplatesService(db);
  const forms = new ClientFormsService(db, cipher, appUrl);
  const notes = new NotesService(db, cipher);
  const photos = new PhotosService(db, cipher);
  const services = new ServicesService(db);
  const treatments = new TreatmentsService(db);
  const appointmentForms = new AppointmentFormsService(db, appUrl);
  const appointments = new AppointmentsService(db, appointmentForms);
  const reminders = new RemindersService(db);
  const outbox = new OutboxService(db, mailer);

  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => void res.json({ ok: true }));

  const api = express.Router();
  app.use('/api', api);
  api.use((_req, res, next) => {
    // Dossiers de santé : rien dans le cache du navigateur ni d'un intermédiaire.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Avant `express.json` : la signature de Stripe porte sur les octets exacts.
  api.post('/stripe/avis', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    await billing.handleEvent(req.body as Buffer, req.header('stripe-signature') ?? '');
    res.sendStatus(204);
  });
  api.use(express.json({ limit: '1mb' }));

  // Comptes fictifs offerts par la page de connexion ; n'existe qu'avec l'identité de développement.
  if (identity instanceof DevIdentity)
    api.get('/dev/comptes', async (_req, res) => {
      res.json(
        await db
          .select({ email: users.email, role: users.role, center: centers.name })
          .from(users)
          .leftJoin(centers, eq(centers.id, users.centerId))
          .where(isNull(users.disabledAt))
          .orderBy(asc(centers.name), asc(users.role)),
      );
    });

  // Client sans compte : le jeton du lien est l'accès. Il voyage dans le corps, jamais dans une adresse (journaux, historique).
  api.post('/public/formulaire/ouvrir', async (req, res) => void res.json(await forms.openLink(tokenSchema.parse(req.body).token)));
  api.post('/public/formulaire/envoyer', async (req, res) => {
    await forms.submit(answerInputSchema.parse(req.body));
    res.sendStatus(204);
  });

  api.use(auth.authenticate);
  api.get('/me', (_req, res) => void res.json(actorOf(res)));
  api.put('/me/langue', async (req, res) => {
    await auth.setLocale(actorOf(res), localeSchema.parse(req.body).locale);
    res.sendStatus(204);
  });

  api
    .route('/clients')
    .get(requirePermission('clients:read'), async (req, res) => void res.json(await clients.list(centerActorOf(res), clientListSchema.parse(req.query))))
    .post(requirePermission('clients:write'), async (req, res) => void res.status(201).json(await clients.create(centerActorOf(res), clientInputSchema.parse(req.body))));
  api
    .route('/clients/:id')
    .get(requirePermission('clients:read'), async (req, res) => void res.json(await clients.get(centerActorOf(res), uuidOf(req.params['id']))))
    .put(requirePermission('clients:write'), async (req, res) => void res.json(await clients.update(centerActorOf(res), uuidOf(req.params['id']), clientInputSchema.parse(req.body))));
  api.put('/clients/:id/archive', requirePermission('clients:write'), async (req, res) => {
    await clients.setArchived(centerActorOf(res), uuidOf(req.params['id']), z.object({ archived: z.boolean() }).parse(req.body).archived);
    res.sendStatus(204);
  });

  api
    .route('/clients/:id/formulaires')
    .get(requirePermission('clients:read'), async (req, res) => void res.json(await forms.listForClient(centerActorOf(res), uuidOf(req.params['id']))))
    .post(requirePermission('clients:write'), async (req, res) => {
      const { templateId } = z.object({ templateId: z.uuid() }).parse(req.body);
      res.status(201).json(await forms.request(centerActorOf(res), uuidOf(req.params['id']), templateId));
    });
  api.get('/formulaires-remplis/:id', requirePermission('clients:read'), async (req, res) => {
    res.json(await forms.getResponse(centerActorOf(res), uuidOf(req.params['id'])));
  });

  api
    .route('/clients/:id/notes')
    .get(requirePermission('clients:read'), async (req, res) => void res.json(await notes.list(centerActorOf(res), uuidOf(req.params['id']))))
    .post(requirePermission('notes:write'), async (req, res) => {
      await notes.add(centerActorOf(res), uuidOf(req.params['id']), noteInputSchema.parse(req.body).text);
      res.sendStatus(204);
    });
  api.put('/clients/:id/notes/:noteId', requirePermission('notes:write'), async (req, res) => {
    await notes.edit(centerActorOf(res), uuidOf(req.params['id']), uuidOf(req.params['noteId']), noteInputSchema.parse(req.body).text);
    res.sendStatus(204);
  });
  // `notes:write` : qui fait le soin prend aussi les photos.
  api
    .route('/clients/:id/photos')
    .get(requirePermission('clients:read'), async (req, res) => void res.json(await photos.list(centerActorOf(res), uuidOf(req.params['id']))))
    .post(requirePermission('notes:write'), express.raw({ type: 'image/*', limit: PHOTO_LIMIT }), async (req, res) => {
      res.status(201).json(await photos.add(centerActorOf(res), uuidOf(req.params['id']), req.body));
    });
  api
    .route('/photos/:id')
    .get(requirePermission('clients:read'), async (req, res) => void res.type('jpeg').send(await photos.read(centerActorOf(res), uuidOf(req.params['id']))))
    .delete(requirePermission('clients:write'), async (req, res) => {
      await photos.remove(centerActorOf(res), uuidOf(req.params['id']));
      res.sendStatus(204);
    });
  api.get('/clients/:id/rendez-vous', requirePermission('agenda:read'), async (req, res) => {
    res.json(await appointments.listForClient(centerActorOf(res), uuidOf(req.params['id'])));
  });

  api.get('/praticiens', requirePermission('agenda:read'), async (_req, res) => void res.json(await team.practitioners(centerActorOf(res))));
  api
    .route('/services')
    .get(requirePermission('agenda:read'), async (_req, res) => void res.json(await services.list(centerActorOf(res))))
    .post(requirePermission('agenda:write'), async (req, res) => void res.status(201).json(await services.save(centerActorOf(res), null, serviceInputSchema.parse(req.body))));
  api.get('/services/formulaires', requirePermission('agenda:write'), async (_req, res) => void res.json(await services.availableForms()));
  api.get('/services/types', requirePermission('agenda:write'), async (_req, res) => void res.json(await treatments.list(false)));
  api.put('/services/:id', requirePermission('agenda:write'), async (req, res) => {
    res.json(await services.save(centerActorOf(res), uuidOf(req.params['id']), serviceInputSchema.parse(req.body)));
  });

  api
    .route('/rendez-vous')
    .get(requirePermission('agenda:read'), async (req, res) => void res.json(await appointments.listDays(centerActorOf(res), agendaQuerySchema.parse(req.query))))
    .post(requirePermission('agenda:write'), async (req, res) => void res.status(201).json(await appointments.save(centerActorOf(res), null, appointmentInputSchema.parse(req.body))));
  api
    .route('/rendez-vous/:id')
    .get(requirePermission('agenda:read'), async (req, res) => void res.json(await appointments.get(centerActorOf(res), uuidOf(req.params['id']))))
    .put(requirePermission('agenda:write'), async (req, res) => void res.json(await appointments.save(centerActorOf(res), uuidOf(req.params['id']), appointmentInputSchema.parse(req.body))))
    .patch(requirePermission('agenda:write'), async (req, res) => {
      await appointments.setStatus(centerActorOf(res), uuidOf(req.params['id']), appointmentStatusSchema.parse(req.body).status);
      res.sendStatus(204);
    });

  api
    .route('/equipe')
    .all(requirePermission('team:manage'))
    .get(async (_req, res) => void res.json(await team.list(centerActorOf(res).center.id)))
    .post(async (req, res) => void res.status(201).json(await team.addEmployee(centerActorOf(res), personSchema.parse(req.body))));
  api.patch('/equipe/:id', requirePermission('team:manage'), async (req, res) => {
    await team.setDisabled(centerActorOf(res), uuidOf(req.params['id']), memberUpdateSchema.parse(req.body).disabled);
    res.sendStatus(204);
  });

  api
    .route('/centre')
    .all(requirePermission('center:manage'))
    .get(async (_req, res) => void res.json(await billing.get(centerActorOf(res))))
    .put(async (req, res) => {
      await billing.updateDetails(centerActorOf(res), centerDetailsSchema.parse(req.body));
      res.sendStatus(204);
    });
  api.post('/centre/abonnement', requirePermission('center:manage'), async (req, res) => void res.json(await billing.checkout(centerActorOf(res), checkoutSchema.parse(req.body).plan)));
  api.post('/centre/portail', requirePermission('center:manage'), async (_req, res) => void res.json(await billing.portal(centerActorOf(res))));
  api.post('/centre/actualiser', requirePermission('center:manage'), async (_req, res) => {
    await billing.refresh(centerActorOf(res));
    res.sendStatus(204);
  });

  api.get('/journal', requirePermission('journal:read'), async (req, res) => {
    res.json(await audit.list(centerActorOf(res), z.uuid().optional().parse(req.query['dossier'])));
  });

  const admin = express.Router();
  api.use('/admin', requirePermission('centers:manage'), admin);
  admin.get('/centres', async (_req, res) => void res.json(await centersService.list()));
  admin.post('/centres', async (req, res) => void res.status(201).json(await centersService.create(actorOf(res), centerInputSchema.parse(req.body))));
  admin.get('/centres/:id', async (req, res) => void res.json(await centersService.get(uuidOf(req.params.id))));
  admin.patch('/centres/:id', async (req, res) => {
    await centersService.setStatus(actorOf(res), uuidOf(req.params.id), centerUpdateSchema.parse(req.body).status);
    res.sendStatus(204);
  });
  admin.post('/en-tant-que', async (req, res) => void res.status(201).json(await centersService.startImpersonation(actorOf(res), impersonationInputSchema.parse(req.body))));
  admin.delete('/en-tant-que/:id', async (req, res) => {
    await centersService.endImpersonation(actorOf(res), uuidOf(req.params.id));
    res.sendStatus(204);
  });

  admin.get('/formulaires', async (_req, res) => void res.json(await templates.list()));
  admin.post('/formulaires', async (req, res) => void res.status(201).json(await templates.create(templateInputSchema.parse(req.body))));
  admin.get('/formulaires/publies', async (_req, res) => void res.json(await services.availableForms()));
  admin.get('/formulaires/:id', async (req, res) => void res.json(await templates.get(uuidOf(req.params.id))));
  admin.put('/formulaires/:id/brouillon', async (req, res) => {
    await templates.saveDraft(uuidOf(req.params.id), draftSchema.parse(req.body).definition);
    res.sendStatus(204);
  });
  admin.post('/formulaires/:id/publier', async (req, res) => {
    await templates.publish(uuidOf(req.params.id), publishSchema.parse(req.body).requiresRefill);
    res.sendStatus(204);
  });

  admin.get('/soins', async (_req, res) => void res.json(await treatments.list(true)));
  admin.post('/soins', async (req, res) => void res.status(201).json(await treatments.save(null, treatmentInputSchema.parse(req.body))));
  admin.put('/soins/:id', async (req, res) => void res.json(await treatments.save(uuidOf(req.params.id), treatmentInputSchema.parse(req.body))));

  api.use((_req, _res, next) => next(new NotFoundError('Adresse inconnue')));
  app.use(errorHandler);
  return { app, outbox, appointmentForms, reminders };
}

/** Nos messages seulement : ceux de zod sont techniques, et en anglais. */
const invalidInput = (error: z.ZodError, locale: Locale) => {
  const message = error.issues[0]?.message ?? '';
  return translate(isMessage(message) ? message : 'Demande invalide', locale);
};

const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) return next(error);
  const t = (message: string) => translate(message, localeOf(req));
  if (error instanceof z.ZodError) res.status(400).json({ error: invalidInput(error, localeOf(req)) });
  else if (error instanceof ForbiddenError) res.status(403).json({ error: t(error.message) });
  else if (error instanceof NotFoundError) res.status(404).json({ error: t(error.message) });
  else if (error instanceof BusinessRuleError) res.status(422).json({ error: t(error.message), code: error.code });
  else if (isHttpError(error)) res.status(error.status).json({ error: t(error.status === 413 ? 'Fichier trop lourd' : 'Demande invalide') });
  else {
    // Le détail reste dans les journaux du serveur : une erreur SQL peut contenir des données.
    console.error(error);
    res.status(500).json({ error: t('Erreur inattendue') });
  }
};

/** Erreurs 4xx d'Express (JSON illisible, corps trop gros). */
const isHttpError = (e: unknown): e is { status: number } => {
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500;
};
