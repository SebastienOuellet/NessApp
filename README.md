# NessApp

Gestion de salons d'esthétique : dossiers clients, formulaires de santé, équipe. Chaque centre voit seulement ses données.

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
courriels écrits dans la console.

## Vérifier

```
pnpm build
pnpm typecheck
pnpm test
```

## Où trouver quoi

| Dossier | Rôle |
| --- | --- |
| `packages/domain` | Règles pures, partagées : rôles, formulaires de santé |
| `apps/api` | API Express, PostgreSQL (Drizzle), pour le web et le futur mobile |
| `apps/app` | App web Angular 22 |

Les choix d'architecture sont dans [docs/architecture.md](docs/architecture.md).
