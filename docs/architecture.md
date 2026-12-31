# Architecture

## Accès

- `centerId` vient toujours de l'utilisateur connecté, jamais de la requête. La ressource d'un autre centre répond 404.
- Employé : consulte l'agenda et les dossiers, ajoute ses notes de soin et les corrige pendant 60 minutes,
  ne modifie rien d'autre. Responsable : agenda,
  soins, clients, équipe, journal. Super admin : centres, formulaires et types de soins.
- « En tant que » : le super admin ouvre une session de 60 minutes, avec une raison, sans mot de passe. Chaque action est
  marquée « Soutien NessApp » dans le journal du centre.
- Le journal est écrit dans la même transaction que l'action, avec des identifiants seulement. Un formulaire rempli par
  le client y figure aussi (`actor_id` nul).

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
- Le super admin tient la liste des types de soins (`treatments`) et leurs formulaires obligatoires, pour tous les centres.
  Un centre choisit un type, peut ajouter d'autres formulaires, mais pas enlever ceux du type. `requiredForms` réunit les
  deux ; un changement vaut tout de suite, aussi pour les rendez-vous déjà pris. Un centre ne peut pas offrir un soin hors de la liste.
- L'agenda s'affiche par jour, semaine ou mois (`calendarDays`, `placeInLanes` dans le domaine ; l'app mobile a sa copie de
  `calendarDays` en Dart, avec les mêmes cas de test). Les rendez-vous annulés n'apparaissent que dans la vue jour.
- `AppointmentFormsService.sendDue` passe toutes les 5 minutes, et à chaque
  réservation : une semaine avant le rendez-vous, il envoie en un seul courriel ce que le client doit remplir. Il ne renvoie
  rien si le client a déjà un lien valide. Si un formulaire change après avoir été signé, le nouveau repart tout seul.
- Formulaire « à chaque rendez-vous » : il doit être signé après la visite précédente et dans les 14 jours avant le soin.
- Client sans courriel : rien ne part, l'agenda montre « À remplir » et le responsable l'ouvre au salon depuis le dossier.

- Le client reçoit une confirmation, un avis si l'heure change ou si le rendez-vous est annulé, et un rappel 24 heures avant
  (sauf s'il a réservé à moins de 36 heures). Le soin n'est jamais nommé dans ces courriels.

## Abonnements

- Forfaits et limites : `PLANS` dans `packages/domain/src/billing.ts`. Aucun numéro de carte ne passe par NessApp : le
  paiement, les factures et le désabonnement se font sur les pages de Stripe.
- Un avis de Stripe est seulement un signal : `BillingService.sync` relit toujours l'abonnement chez Stripe, sous verrou.
  L'ordre et les doublons n'ont donc pas d'effet.
- Essai de 7 jours, puis lecture seule (`WRITE_PERMISSIONS`). Les dossiers restent consultables, rien n'est effacé, et les
  rappels des rendez-vous déjà pris partent encore. Un paiement en retard ne bloque rien tant que Stripe réessaie.
- Sans `STRIPE_SECRET_KEY`, tout ceci est désactivé et rien n'est limité.

## Photos

- Jointes au dossier par la personne qui fait le soin ; seul le responsable en supprime, définitivement.
- L'API redresse, réduit (2000 px) et réencode chaque photo : la position GPS et les données du téléphone disparaissent.
- Chiffrées dans la base (`client_photos`), environ 0,5 Mo chacune. Si la base devient trop lourde, déplacer
  `content_encrypted` vers un stockage de fichiers : le contenu y resterait chiffré.

## App mobile

- `apps/mobile`, en Flutter, pour le personnel : agenda du jour, recherche, dossier, notes de soin, photos. Même API et
  mêmes droits que l'app web ; réserver, envoyer un formulaire et gérer le centre se font dans l'app web.
- Rien n'est gardé sur le téléphone : pas de cache, pas de sauvegarde Android, copies temporaires des photos supprimées.
- Connexion : comptes fictifs seulement (`DevAuth`) tant que Firebase n'existe pas. Une version publiable refuse de démarrer.
- La version web sert seulement à essayer l'app sans téléphone.

## Langues

- Le personnel choisit sa langue (`users.locale`) ; un nouvel employé reçoit celle de son centre. Pendant une session « en
  tant que », le choix ne vaut que pour l'onglet.
- Dans l'app, les deux textes sont côte à côte dans le code. L'API traduit ses messages selon `Accept-Language`.

## Pas encore fait

Inscription en ligne d'un nouveau centre, connexion Firebase et réservation dans l'app mobile, transfert des données de l'ancienne app (pas pour
l'instant).
