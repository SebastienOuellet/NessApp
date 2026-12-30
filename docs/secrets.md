# Secrets

- `apps/api/.env.development` et `.env.production` sont commités, valeurs **chiffrées** par dotenvx.
- `apps/api/.env.keys` contient les clés qui les déchiffrent. Il n'est **jamais** commité : le garder dans un gestionnaire
  de mots de passe, une copie par personne qui développe.
- Les noms des variables sont dans `apps/api/.env.example`.

## Ajouter ou changer une valeur

Depuis `apps/api` :

```
pnpm exec dotenvx set NOM "valeur" -f .env.development
```

## Clé des données de santé

`DATA_ENCRYPTION_KEY` (32 octets en base64) chiffre les alertes santé et les formulaires remplis. Elle doit être
différente en production. **La perdre, c'est perdre ces données pour toujours** ; la garder ailleurs que les sauvegardes
de la base. Pour en créer une :

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Firebase (à créer)

1. Créer un projet Firebase pour NessApp et activer la connexion par courriel et mot de passe.
2. Compte de service : encoder le JSON en base64 dans `FIREBASE_SERVICE_ACCOUNT`.
3. Configuration web (publique) : la mettre dans `apps/app/src/environments/environment.ts`.

En production, l'API refuse de démarrer sans Firebase, base de données, clé de chiffrement et SMTP.

## Stripe (à configurer)

1. Dans Stripe, en mode test, activer « Tax ». Mettre la clé secrète de test dans `STRIPE_SECRET_KEY`.
2. Créer les forfaits et le portail client : `pnpm stripe:setup` (sans danger à relancer).
3. Ajouter un point de réception des avis vers `https://…/api/stripe/avis`, avec les événements
   `customer.subscription.created`, `.updated` et `.deleted`. Mettre son secret dans `STRIPE_WEBHOOK_SECRET`.
   En local : `stripe listen --forward-to localhost:3400/api/stripe/avis` affiche ce secret.

Hors production, l'API refuse une vraie clé. Dès que Stripe est configuré, un centre dont l'essai est terminé passe en
lecture seule : prolonger d'abord `centers.trial_ends_at` des centres existants.
