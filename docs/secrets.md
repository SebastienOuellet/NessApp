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
