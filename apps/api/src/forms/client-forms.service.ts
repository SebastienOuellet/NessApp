import { createHash, randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gt, isNull } from 'drizzle-orm';
import { checkAnswers, LOCALES, refillReason, type Answers } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { FieldCipher } from '../crypto/field-cipher.ts';
import type { Db } from '../db/client.ts';
import { centers, clients, formRequests, formResponses, formTemplates, formVersions, type ClientRow } from '../db/schema.ts';
import { BusinessRuleError, NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';
import { OutboxService } from '../mail/outbox.service.ts';
import { formRequestsEmail } from '../mail/templates.ts';
import { publishedVersions } from './form-templates.service.ts';

export const LINK_DAYS = 14;

export const tokenSchema = z.object({ token: z.string().min(20).max(100) });
export const answerInputSchema = tokenSchema.extend({
  versionId: z.uuid(),
  locale: z.enum(LOCALES),
  answers: z.record(z.string(), z.unknown()),
  /** Dessin de la signature. PNG seulement : un SVG pourrait contenir du code. */
  signature: z.string().max(300_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, m('Signature requise')),
});

interface Content {
  readonly answers: Answers;
  readonly signature: string;
}

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');
const cipherContext = (responseId: string) => `form_responses.content:${responseId}`;

/** Crée le lien d'un client pour un formulaire ; un lien précédent encore bon ne vaut plus rien. */
export async function issueLink(tx: Db, client: Pick<ClientRow, 'id' | 'centerId'>, templateId: string, appUrl: string, now: Date) {
  const token = randomBytes(32).toString('base64url');
  await tx
    .update(formRequests)
    .set({ expiresAt: now })
    .where(and(eq(formRequests.clientId, client.id), eq(formRequests.templateId, templateId), isNull(formRequests.completedAt), gt(formRequests.expiresAt, now)));
  const [request] = await tx
    .insert(formRequests)
    .values({ centerId: client.centerId, clientId: client.id, templateId, tokenHash: hashOf(token), expiresAt: new Date(now.getTime() + LINK_DAYS * 86_400_000) })
    .returning({ id: formRequests.id });
  // Après le « # » : le navigateur ne l'envoie à aucun serveur, il n'apparaît donc dans aucun journal.
  return { id: request!.id, url: `${appUrl}/formulaire#${token}` };
}

/** Formulaires d'un client : ce qui manque, les liens envoyés, les réponses signées. */
export class ClientFormsService {
  private readonly db: Db;
  private readonly cipher: FieldCipher;
  private readonly appUrl: string;

  constructor(db: Db, cipher: FieldCipher, appUrl: string) {
    this.db = db;
    this.cipher = cipher;
    this.appUrl = appUrl;
  }

  /** Chaque formulaire publié : à remplir ou non (et pourquoi), et toutes les réponses déjà signées. */
  async listForClient(actor: CenterActor, clientId: string) {
    await this.requireClient(actor, clientId);
    const now = new Date();
    const mine = <T extends typeof formResponses | typeof formRequests>(table: T) => and(eq(table.clientId, clientId), eq(table.centerId, actor.center.id));
    const [templates, responses, requests] = await Promise.all([
      this.db.select().from(formTemplates).orderBy(asc(formTemplates.nameFr)),
      this.db
        .select({ id: formResponses.id, templateId: formResponses.templateId, signedAt: formResponses.signedAt, version: formVersions.number })
        .from(formResponses)
        .innerJoin(formVersions, eq(formVersions.id, formResponses.versionId))
        .where(mine(formResponses))
        .orderBy(desc(formResponses.signedAt)),
      this.db
        .select({ templateId: formRequests.templateId, expiresAt: formRequests.expiresAt })
        .from(formRequests)
        .where(and(mine(formRequests), isNull(formRequests.completedAt), gt(formRequests.expiresAt, now))),
    ]);
    const rows = await Promise.all(
      templates.map(async (template) => {
        const versions = await publishedVersions(this.db, template.id);
        if (!versions) return null;
        const signed = responses.filter((r) => r.templateId === template.id);
        return {
          templateId: template.id,
          name: { fr: template.nameFr, en: template.nameEn },
          reason: refillReason(signed[0] ?? null, { minVersion: versions.minVersion, validityMonths: template.validityMonths }, now),
          pendingUntil: requests.find((r) => r.templateId === template.id)?.expiresAt ?? null,
          responses: signed.map(({ id, signedAt, version }) => ({ id, signedAt, version })),
        };
      }),
    );
    return rows.filter((r) => r !== null);
  }

  /**
   * Nouveau lien, envoyé par courriel si le client en a un, et rendu à l'écran (tablette au salon). Le lien précédent
   * pour le même formulaire ne vaut plus rien.
   */
  async request(actor: CenterActor, clientId: string, templateId: string) {
    const client = await this.requireClient(actor, clientId);
    if (!(await publishedVersions(this.db, templateId))) throw new NotFoundError('Formulaire introuvable');
    const url = await this.db.transaction(async (tx) => {
      const request = await issueLink(tx, client, templateId, this.appUrl, new Date());
      await AuditService.record(tx, actor, 'send-form', 'client', clientId, actor.center.id);
      if (client.email)
        await OutboxService.enqueue(tx, `form-request:${request.id}`, {
          to: client.email,
          ...formRequestsEmail(client.locale, client.firstName, actor.center.name, [request.url], LINK_DAYS),
        });
      return request.url;
    });
    return { url, emailedTo: client.email };
  }

  /** Une réponse signée, avec les questions telles qu'elles étaient ce jour-là. */
  async getResponse(actor: CenterActor, id: string) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ response: formResponses, version: formVersions, template: formTemplates, firstName: clients.firstName, lastName: clients.lastName })
        .from(formResponses)
        .innerJoin(formVersions, eq(formVersions.id, formResponses.versionId))
        .innerJoin(formTemplates, eq(formTemplates.id, formResponses.templateId))
        .innerJoin(clients, eq(clients.id, formResponses.clientId))
        .where(and(eq(formResponses.id, id), eq(formResponses.centerId, actor.center.id)));
      if (!row) throw new NotFoundError('Formulaire introuvable');
      const { response, version, template } = row;
      await AuditService.record(tx, actor, 'read-form', 'client', response.clientId, actor.center.id);
      const content = JSON.parse(this.cipher.decrypt(response.contentEncrypted, cipherContext(id))) as Content;
      return {
        id,
        clientId: response.clientId,
        clientName: `${row.firstName} ${row.lastName}`,
        name: { fr: template.nameFr, en: template.nameEn },
        version: version.number,
        definition: version.definition,
        locale: response.locale,
        signedAt: response.signedAt,
        ...content,
      };
    });
  }

  /** Ouverture du lien : toujours la version courante. Aucune ancienne réponse n'est montrée, le lien pourrait être transféré. */
  async openLink(token: string) {
    const { request, client, center, template } = await this.findOpen(token);
    const versions = await publishedVersions(this.db, request.templateId);
    if (!versions) throw new NotFoundError('Formulaire introuvable');
    if (request.versionId !== versions.current.id) await this.db.update(formRequests).set({ versionId: versions.current.id }).where(eq(formRequests.id, request.id));
    return {
      centerName: center.name,
      firstName: client.firstName,
      locale: client.locale,
      name: { fr: template.nameFr, en: template.nameEn },
      versionId: versions.current.id,
      definition: versions.current.definition,
    };
  }

  /**
   * Le client signe ce qu'il a lu. Si une nouvelle version sort pendant qu'il remplit, sa réponse est gardée, liée à la
   * version qu'il avait à l'écran, et le dossier indiquera que la nouvelle est à remplir.
   */
  async submit({ token, versionId, locale, answers: input, signature }: z.output<typeof answerInputSchema>): Promise<void> {
    const { request } = await this.findOpen(token);
    if (request.versionId !== versionId) throw new BusinessRuleError('Le formulaire a changé. Rechargez la page.', 'form-changed');
    const [version] = await this.db.select().from(formVersions).where(eq(formVersions.id, versionId));
    const { answers, errors } = checkAnswers(version!.definition, input);
    if (Object.keys(errors).length > 0) throw new BusinessRuleError('Des réponses manquent ou sont invalides.', 'form-invalid');

    const id = crypto.randomUUID();
    const content: Content = { answers, signature };
    await this.db.transaction(async (tx) => {
      // Un seul envoi gagne, même avec un double clic.
      const claimed = await tx
        .update(formRequests)
        .set({ completedAt: new Date() })
        .where(and(eq(formRequests.id, request.id), isNull(formRequests.completedAt)))
        .returning({ id: formRequests.id });
      if (claimed.length === 0) throw new BusinessRuleError('Ce formulaire est déjà rempli.', 'form-completed');
      await tx.insert(formResponses).values({
        id,
        centerId: request.centerId,
        clientId: request.clientId,
        templateId: request.templateId,
        versionId,
        requestId: request.id,
        locale,
        contentEncrypted: this.cipher.encrypt(JSON.stringify(content), cipherContext(id)),
      });
      await AuditService.recordFilledForm(tx, request);
    });
  }

  private async findOpen(token: string) {
    const [row] = await this.db
      .select({ request: formRequests, client: clients, center: centers, template: formTemplates })
      .from(formRequests)
      .innerJoin(clients, eq(clients.id, formRequests.clientId))
      .innerJoin(centers, eq(centers.id, formRequests.centerId))
      .innerJoin(formTemplates, eq(formTemplates.id, formRequests.templateId))
      .where(eq(formRequests.tokenHash, hashOf(token)));
    if (row?.request.completedAt) throw new BusinessRuleError('Ce formulaire est déjà rempli.', 'form-completed');
    if (!row || row.request.expiresAt <= new Date() || row.center.status === 'suspended')
      throw new BusinessRuleError('Ce lien n’est plus valide. Demandez-en un nouveau à votre centre.', 'form-expired');
    return row;
  }

  private async requireClient(actor: CenterActor, id: string) {
    const [client] = await this.db
      .select()
      .from(clients)
      .where(and(eq(clients.id, id), eq(clients.centerId, actor.center.id)));
    if (!client) throw new NotFoundError('Client introuvable');
    return client;
  }
}
