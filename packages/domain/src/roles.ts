/**
 * Rôles :
 * - `superadmin` : l'équipe NessApp. Gère les centres, n'appartient à aucun ; pour voir un dossier, il doit ouvrir
 *   une session « en tant que » un utilisateur (tracée dans le journal).
 * - `owner` : responsable d'un centre. Gère tout ce qui appartient à SON centre.
 * - `employee` : fait les soins. Consulte l'agenda et les clients de son centre, ajoute ses notes de soin ; ne modifie rien d'autre.
 */
export const ROLES = ['superadmin', 'owner', 'employee'] as const;
export type Role = (typeof ROLES)[number];

export const LOCALES = ['fr', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** `suspended` : le centre n'a plus accès (abonnement terminé, demande du super admin), ses données restent. */
export const CENTER_STATUSES = ['active', 'suspended'] as const;
export type CenterStatus = (typeof CENTER_STATUSES)[number];

export const PERMISSIONS = ['clients:read', 'clients:write', 'notes:write', 'agenda:read', 'agenda:write', 'team:manage', 'center:manage', 'journal:read', 'centers:manage'] as const;
export type Permission = (typeof PERMISSIONS)[number];

const GRANTED: Readonly<Record<Role, readonly Permission[]>> = {
  superadmin: ['centers:manage'],
  owner: ['clients:read', 'clients:write', 'notes:write', 'agenda:read', 'agenda:write', 'team:manage', 'center:manage', 'journal:read'],
  employee: ['clients:read', 'notes:write', 'agenda:read'],
};

/** Seule source des droits : l'API l'applique, l'app s'en sert pour cacher ce qui ne servirait à rien. */
export const can = (role: Role, permission: Permission): boolean => GRANTED[role].includes(permission);

/** Refusés à un centre sans abonnement ni essai. Retirer un accès et s'abonner restent possibles. */
export const WRITE_PERMISSIONS: readonly Permission[] = ['clients:write', 'notes:write', 'agenda:write'];

/** Durée d'une session « en tant que » : courte, à rouvrir au besoin. */
export const IMPERSONATION_MINUTES = 60;
