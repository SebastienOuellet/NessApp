# Architecture

## Accès

- `centerId` vient toujours de l'utilisateur connecté, jamais de la requête. La ressource d'un autre centre répond 404.
- Employé : consulte l'agenda et les dossiers, ajoute ses notes de soin, ne modifie rien d'autre. Responsable : agenda,
  soins, clients, équipe, journal. Super admin : centres et formulaires.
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

## Rendez-vous

- La base vérifie que client, soin et personne sont du même centre. Une personne n'a jamais deux rendez-vous en même temps.
- Les heures sont enregistrées en UTC et affichées dans le fuseau du centre (`centers.time_zone`).
- Un soin peut exiger des formulaires. `AppointmentFormsService.sendDue` passe toutes les 5 minutes, et à chaque
  réservation : une semaine avant le rendez-vous, il envoie en un seul courriel ce que le client doit remplir. Il ne renvoie
  rien si le client a déjà un lien valide. Si un formulaire change après avoir été signé, le nouveau repart tout seul.
- Formulaire « à chaque rendez-vous » : il doit être signé après la visite précédente et dans les 14 jours avant le soin.
- Client sans courriel : rien ne part, l'agenda montre « À remplir » et le responsable l'ouvre au salon depuis le dossier.

## Langues

- Le personnel choisit sa langue (`users.locale`) ; un nouvel employé reçoit celle de son centre. Pendant une session « en
  tant que », le choix ne vaut que pour l'onglet.
- Dans l'app, les deux textes sont côte à côte dans le code. L'API traduit ses messages selon `Accept-Language`.

## Pas encore fait

Rappels de rendez-vous, photos, abonnements Stripe, app Flutter, transfert des données de l'ancienne app (pas pour
l'instant).
