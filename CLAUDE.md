# NessApp

Lire `README.md` et `docs/architecture.md` avant de coder.

- Commentaires et commits en français. Tout texte vu par le personnel ou les clients : français ET anglais (`t('…', '…')` dans l'app, `messages.ts` dans l'API). Seuls les écrans du super admin restent en français.
- Règles métier pures dans `packages/domain`, avec tests. L'API et l'app les réutilisent, sans les recopier.
- Toute requête sur des données d'un centre filtre par `actor.center.id`. Un nouveau point d'accès a son test d'isolation.
- Donnée de santé : chiffrée par `FieldCipher`, jamais dans un journal, un titre de page, une adresse ou l'objet d'un courriel.
- Une note de soin se corrige seulement par son auteur, pendant 60 minutes (`noteEditableUntil`) ; ensuite, on en ajoute une autre.
- Les formulaires imposés à un type de soin (`treatment_forms`, super admin) s'ajoutent à ceux du centre : toujours passer par `requiredForms`.
- Une photo passe toujours par `PhotosService` (réencodée, sans position GPS, chiffrée).
- Date et heure : celles du centre (`toInstant`, `toLocalTime`), jamais celles de l'ordinateur.
- Une version publiée d'un formulaire ne change jamais. Relire toute migration générée : l'ordre des contraintes peut être faux.
- L'API tourne en TypeScript directement dans Node : imports en `.ts`, pas de propriétés dans les paramètres du constructeur.
- Ne jamais commiter `.env.keys` ni de vraies données. L'ancienne app est en ligne : ne pas toucher à ses services.
- Avant de pousser : `pnpm build`, `pnpm typecheck`, `pnpm test` ; dans `apps/mobile` : `flutter analyze`, `flutter test`.
