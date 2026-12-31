import type { Locale } from '@nessapp/domain';

/** Tout message montré au personnel, avec sa traduction. Le français sert de clé : en oublier une ne compile pas. */
const ENGLISH = {
  'Abonnement requis pour modifier': 'A subscription is required to make changes',
  'Accès réservé': 'Restricted access',
  'Adresse inconnue': 'Unknown address',
  'Aucun abonnement pour l’instant': 'No subscription yet',
  'Aucun brouillon à publier': 'No draft to publish',
  'Ce courriel est déjà utilisé dans NessApp': 'This email is already used in NessApp',
  'Ce courriel n’a pas accès à NessApp.': 'This email does not have access to NessApp.',
  'Ce formulaire est déjà rempli.': 'This form has already been completed.',
  'Ce forfait est trop petit pour votre centre': 'This plan is too small for your centre',
  'Ce lien n’est plus valide. Demandez-en un nouveau à votre centre.': 'This link is no longer valid. Please ask your centre for a new one.',
  'Centre introuvable': 'Centre not found',
  'Cette date ou cette heure n’existe pas': 'This date or time does not exist',
  'Cette personne a déjà un rendez-vous à ce moment': 'This person already has an appointment at that time',
  'Cette image ne peut pas être lue. Utilisez une photo JPEG, PNG ou WebP.': 'This image cannot be read. Use a JPEG, PNG or WebP photo.',
  'Client introuvable': 'Client not found',
  'Confirmez votre courriel avant de vous connecter.': 'Confirm your email before signing in.',
  'Connexion requise': 'Sign-in required',
  'Courriel invalide': 'Invalid email',
  'Demande invalide': 'Invalid request',
  'Des réponses manquent ou sont invalides.': 'Some answers are missing or invalid.',
  'Durée : de 5 minutes à 12 heures': 'Duration: from 5 minutes to 12 hours',
  'Employé introuvable': 'Employee not found',
  'Erreur inattendue': 'Unexpected error',
  'Formulaire introuvable': 'Form not found',
  'Indiquez la raison': 'Enter the reason',
  'L’accès de votre centre est suspendu.': 'Your centre’s access is suspended.',
  'La note est vide': 'The note is empty',
  'La session « en tant que » est terminée.': 'The “acting as” session has ended.',
  'Le formulaire a changé. Rechargez la page.': 'The form has changed. Reload the page.',
  'Les abonnements ne sont pas configurés': 'Subscriptions are not set up',
  'Limite d’utilisateurs de votre forfait atteinte': 'Your plan’s user limit has been reached',
  'Limite de dossiers de votre forfait atteinte': 'Your plan’s client file limit has been reached',
  'Choisissez un type de soin': 'Choose a service type',
  'Cette note a plus de 60 minutes. Ajoutez-en une autre.': 'This note is more than 60 minutes old. Add another one.',
  'Note introuvable': 'Note not found',
  'Seul l’auteur d’une note peut la modifier': 'Only the author of a note can edit it',
  'Type de soin introuvable': 'Service type not found',
  'Nom anglais requis': 'English name required',
  'Nom du centre requis': 'Centre name required',
  'Nom du soin requis': 'Service name required',
  'Nom français requis': 'French name required',
  'Nom requis': 'Last name required',
  'Prénom requis': 'First name required',
  'Rendez-vous introuvable': 'Appointment not found',
  'Réservé aux utilisateurs d’un centre': 'Only for users of a centre',
  'Fichier trop lourd': 'File too large',
  'Photo introuvable': 'Photo not found',
  'Service introuvable': 'Service not found',
  'Session invalide ou expirée': 'Invalid or expired session',
  'Signature requise': 'Signature required',
  'Votre centre a déjà un abonnement': 'Your centre already has a subscription',
  'Utilisateur introuvable ou désactivé': 'User not found or disabled',
} as const;

export type Message = keyof typeof ENGLISH;

export const isMessage = (text: string): text is Message => Object.hasOwn(ENGLISH, text);

/** Un texte inconnu ressort tel quel. */
export const translate = (text: string, locale: Locale): string => (locale === 'en' && isMessage(text) ? ENGLISH[text] : text);

/** Message d'un schéma zod : vérifié à la compilation, traduit au moment de répondre. */
export const m = (message: Message): Message => message;
