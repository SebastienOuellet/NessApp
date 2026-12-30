import { can, WRITE_PERMISSIONS, type Locale, type Permission, type Role } from '@nessapp/domain';
import type { RequestHandler, Response } from 'express';
import { ForbiddenError } from '../errors.ts';

/** Au nom de qui la requête est faite. */
export interface Actor {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly role: Role;
  /** Langue de l'interface. */
  readonly locale: Locale;
  readonly center: { readonly id: string; readonly name: string; readonly timeZone: string; /** Faux : ni abonnement ni essai, lecture seule. */ readonly writable: boolean } | null;
  /** Super admin derrière une session « en tant que ». */
  readonly impersonator: { readonly id: string; readonly email: string; readonly expiresAt: Date } | null;
}

/** Acteur rattaché à un centre : le seul type accepté par les services qui touchent aux données d'un centre. */
export type CenterActor = Actor & { readonly center: NonNullable<Actor['center']> };

export const actorOf = (res: Response): Actor => res.locals['actor'] as Actor;

export function centerActorOf(res: Response): CenterActor {
  const actor = actorOf(res);
  if (!actor.center) throw new ForbiddenError('Réservé aux utilisateurs d’un centre');
  return actor as CenterActor;
}

export const requirePermission =
  (permission: Permission): RequestHandler =>
  (_req, res, next) => {
    const { role, center } = actorOf(res);
    if (!can(role, permission)) throw new ForbiddenError('Accès réservé');
    if (center && !center.writable && WRITE_PERMISSIONS.includes(permission)) throw new ForbiddenError('Abonnement requis pour modifier');
    next();
  };
