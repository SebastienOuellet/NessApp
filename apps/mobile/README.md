# NessApp mobile

App Flutter (3.50) du personnel des centres. Voir « App mobile » dans `docs/architecture.md`.

Démarrer l'API à la racine du dépôt (`pnpm api`), puis, dans `apps/mobile` :

- Sans téléphone : `flutter run -d chrome` (http://localhost:4500).
- Téléphone Android branché : `adb reverse tcp:3400 tcp:3400`, puis `flutter run`.
- Autre API : `flutter run --dart-define=API_URL=https://exemple.ca/api`.

Avant de pousser : `flutter analyze` et `flutter test`.
