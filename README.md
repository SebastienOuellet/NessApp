# NessApp

Gestion de salons d'esthétique : agenda, dossiers clients, formulaires de santé, notes de soin, équipe. Chaque centre voit seulement ses données.

## Démarrer

Il faut Node 26 et pnpm.

```
pnpm install
pnpm api        # API sur http://localhost:3400
pnpm start      # app sur http://localhost:4400
```

`pnpm api` lit `apps/api/.env.development`, chiffré par dotenvx : il faut le fichier `apps/api/.env.keys` (voir
[docs/secrets.md](docs/secrets.md)). Sans lui, `pnpm api:local` fonctionne avec une clé de développement.

En développement : base PGlite locale (`apps/api/.pglite`), données fictives, connexion en un clic sans mot de passe,
courriels écrits dans la console. Pour repartir des données fictives du départ : supprimer `apps/api/.pglite`.

## Vérifier

```
pnpm build
pnpm typecheck
pnpm test
```

## Où trouver quoi

| Dossier | Rôle |
| --- | --- |
| `packages/domain` | Règles pures, partagées : rôles, formulaires de santé, dates des rendez-vous |
| `apps/api` | API Express, PostgreSQL (Drizzle), pour le web et le futur mobile |
| `apps/app` | App web Angular 22 |
| `apps/mobile` | App mobile Flutter du personnel (voir son README) |

Les choix d'architecture sont dans [docs/architecture.md](docs/architecture.md).
