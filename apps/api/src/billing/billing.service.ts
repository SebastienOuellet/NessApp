import { and, count, eq, isNull } from 'drizzle-orm';
import { currentPlan, isLiveSubscription, PLAN_IDS, PLANS } from '@nessapp/domain';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.ts';
import type { CenterActor } from '../auth/actor.ts';
import type { Db } from '../db/client.ts';
import { centers, clients, users } from '../db/schema.ts';
import { BusinessRuleError, NotFoundError } from '../errors.ts';
import { m } from '../messages.ts';
import type { BillingGateway } from './gateway.ts';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

export const centerDetailsSchema = z.object({
  name: z.string().trim().min(1, m('Nom du centre requis')).max(200),
  phone: optionalText(40),
  address: optionalText(300),
});
export const checkoutSchema = z.object({ plan: z.enum(PLAN_IDS) });

/** Coordonnées d'un centre, abonnement et limites du forfait. Sans Stripe configuré, rien n'est limité. */
export class BillingService {
  private readonly db: Db;
  private readonly gateway: BillingGateway | null;
  private readonly appUrl: string;

  constructor(db: Db, gateway: BillingGateway | null, appUrl: string) {
    this.db = db;
    this.gateway = gateway;
    this.appUrl = appUrl;
  }

  async get(actor: CenterActor) {
    const center = await this.find(this.db, actor);
    const usage = await this.usage(this.db, center.id);
    return {
      name: center.name,
      phone: center.phone,
      address: center.address,
      usage,
      subscription: this.gateway && {
        plan: currentPlan(center, new Date()),
        live: isLiveSubscription(center.subscriptionStatus),
        pastDue: center.subscriptionStatus === 'past_due',
        trialEndsAt: center.trialEndsAt,
        renewsAt: center.subscriptionRenewsAt,
        endsAt: center.subscriptionEndsAt,
        /** Le portail Stripe (factures, carte) n'existe qu'après un premier passage au paiement. */
        hasCustomer: center.stripeCustomerId !== null,
      },
    };
  }

  async updateDetails(actor: CenterActor, details: z.output<typeof centerDetailsSchema>): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.update(centers).set(details).where(eq(centers.id, actor.center.id));
      await AuditService.record(tx, actor, 'update', 'center', actor.center.id, actor.center.id);
    });
  }

  async checkout(actor: CenterActor, plan: (typeof PLAN_IDS)[number]): Promise<{ url: string }> {
    const gateway = this.requireGateway();
    const customerId = await this.db.transaction(async (tx) => {
      const center = await this.find(tx, actor, true);
      if (center.stripeCustomerId) return center.stripeCustomerId;
      const id = await gateway.createCustomer(center.id, center.name, actor.email);
      await tx.update(centers).set({ stripeCustomerId: id }).where(eq(centers.id, center.id));
      return id;
    });
    // L'avis de Stripe a pu se perdre : on demande à la source avant d'offrir un deuxième abonnement.
    await this.sync(customerId);
    const center = await this.find(this.db, actor);
    if (isLiveSubscription(center.subscriptionStatus)) throw new BusinessRuleError('Votre centre a déjà un abonnement');
    const usage = await this.usage(this.db, center.id);
    const { maxUsers, maxClients } = PLANS[plan];
    if ((maxUsers !== null && usage.users > maxUsers) || usage.clients > maxClients) throw new BusinessRuleError('Ce forfait est trop petit pour votre centre');
    return { url: await gateway.checkoutUrl({ customerId, plan, locale: actor.locale, returnUrl: this.returnUrl() }) };
  }

  async portal(actor: CenterActor): Promise<{ url: string }> {
    const { stripeCustomerId } = await this.find(this.db, actor);
    if (!stripeCustomerId) throw new BusinessRuleError('Aucun abonnement pour l’instant');
    return { url: await this.requireGateway().portalUrl({ customerId: stripeCustomerId, locale: actor.locale, returnUrl: this.returnUrl() }) };
  }

  /** Au retour de Stripe, sans attendre son avis. */
  async refresh(actor: CenterActor): Promise<void> {
    const { stripeCustomerId } = await this.find(this.db, actor);
    if (stripeCustomerId) await this.sync(stripeCustomerId);
  }

  /** Avis de Stripe : seulement un signal. L'état est toujours relu à la source, donc l'ordre et les doublons n'ont pas d'effet. */
  async handleEvent(body: Buffer, signature: string): Promise<void> {
    let customerId: string | null;
    try {
      customerId = this.requireGateway().customerOfEvent(body, signature);
    } catch {
      throw new BusinessRuleError('Demande invalide', 'bad-signature');
    }
    if (customerId) await this.sync(customerId);
  }

  /**
   * À appeler avant d'ajouter un client ou un accès, DANS la même transaction. Le verrou sur le centre empêche deux
   * ajouts simultanés de dépasser la limite.
   */
  async requireRoom(tx: Db, actor: CenterActor, kind: 'clients' | 'users'): Promise<void> {
    if (!this.gateway) return;
    const center = await this.find(tx, actor, true);
    const plan = currentPlan(center, new Date());
    if (!plan) throw new BusinessRuleError('Abonnement requis pour modifier', 'read-only');
    const max = kind === 'clients' ? PLANS[plan].maxClients : PLANS[plan].maxUsers;
    if (max !== null && (await this.usage(tx, center.id))[kind] >= max)
      throw new BusinessRuleError(kind === 'clients' ? 'Limite de dossiers de votre forfait atteinte' : 'Limite d’utilisateurs de votre forfait atteinte', 'plan-limit');
  }

  private async sync(customerId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Verrou AVANT la lecture chez Stripe : de deux avis simultanés, le dernier à écrire a lu l'état le plus récent.
      const [center] = await tx.select({ id: centers.id }).from(centers).where(eq(centers.stripeCustomerId, customerId)).for('update');
      if (!center) return;
      const subscription = await this.requireGateway().subscriptionOf(customerId);
      await tx
        .update(centers)
        .set({
          plan: subscription?.plan ?? null,
          subscriptionStatus: subscription?.status ?? null,
          subscriptionRenewsAt: subscription?.renewsAt ?? null,
          subscriptionEndsAt: subscription?.endsAt ?? null,
        })
        .where(eq(centers.id, center.id));
    });
  }

  private async usage(db: Db, centerId: string): Promise<{ clients: number; users: number }> {
    const [clientRows, userRows] = [
      await db.select({ n: count() }).from(clients).where(and(eq(clients.centerId, centerId), isNull(clients.archivedAt))),
      await db.select({ n: count() }).from(users).where(and(eq(users.centerId, centerId), isNull(users.disabledAt))),
    ];
    return { clients: clientRows[0]!.n, users: userRows[0]!.n };
  }

  private async find(db: Db, actor: CenterActor, lock = false) {
    const query = db.select().from(centers).where(eq(centers.id, actor.center.id));
    const [center] = lock ? await query.for('update') : await query;
    if (!center) throw new NotFoundError('Centre introuvable');
    return center;
  }

  private requireGateway(): BillingGateway {
    if (!this.gateway) throw new BusinessRuleError('Les abonnements ne sont pas configurés');
    return this.gateway;
  }

  private returnUrl(): string {
    return `${this.appUrl}/centre?retour=stripe`;
  }
}
