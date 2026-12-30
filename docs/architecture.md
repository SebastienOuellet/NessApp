# Architecture

## Accès

- `centerId` vient toujours de l'utilisateur connecté, jamais de la requête. La ressource d'un autre centre répond 404.
- Employé : consultation seulement. Responsable : clients, équipe, journal. Super admin : centres et formulaires.
- « En tant que » : le super admin ouvre une session de 60 minutes, avec une raison, sans mot de passe. Chaque action est
  marquée « Soutien NessApp » dans le journal du centre.
- Le journal est écrit dans la même transaction que l'action, avec des identifiants seulement.

## Formulaires de santé

- Un formulaire a des **versions**. Modifier = préparer un brouillon ; publier = figer une nouvelle version. Un trigger de
  la base refuse de changer ou de supprimer une version publiée.
- Le français et l'anglais sont dans la version. Il est impossible de publier s'il manque une traduction.
- Une réponse garde l'identifiant de SA version, des valeurs sans texte, et la signature, chiffrées ensemble. Une ancienne
  réponse s'affiche donc toujours avec les questions d'origine, dans les deux langues.
- `refillReason` dit si le client doit recommencer : jamais rempli, formulaire changé, trop ancien, ou à chaque
  rendez-vous. À la publication, « simple correction de texte » évite de tout redemander.
- `checkAnswers` valide les réponses, à l'écran comme dans l'API. Rien n'est coché d'avance.
- Le client répond par un lien personnel, sans compte (14 jours, un seul usage). Seule l'empreinte du jeton est gardée ; le
  courriel est vidé de la base après l'envoi.

## Pas encore fait

Services, rendez-vous, notes de soin, photos, rappels, abonnements Stripe, app Flutter. L'envoi automatique du formulaire
viendra avec les rendez-vous : pour l'instant, le dossier indique qu'il est à refaire et le responsable clique « Envoyer ».
