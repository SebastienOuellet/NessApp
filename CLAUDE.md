# NessApp

Lire `README.md` et `docs/architecture.md` avant de coder.

- Interface, commentaires et commits en français. Textes vus par les clients des centres : français ET anglais.
- Règles métier pures dans `packages/domain`, avec tests. L'API et l'app les réutilisent, sans les recopier.
- Toute requête sur des données d'un centre filtre par `actor.center.id`. Un nouveau point d'accès a son test d'isolation.
- Donnée de santé : chiffrée par `FieldCipher`, jamais dans un journal, un titre de page, une adresse ou l'objet d'un courriel.
- Une version publiée d'un formulaire ne change jamais. Relire toute migration générée : l'ordre des contraintes peut être faux.
- L'API tourne en TypeScript directement dans Node : imports en `.ts`, pas de propriétés dans les paramètres du constructeur.
- Ne jamais commiter `.env.keys` ni de vraies données. L'ancienne app est en ligne : ne pas toucher à ses services.
- Avant de pousser : `pnpm build`, `pnpm typecheck`, `pnpm test`.
