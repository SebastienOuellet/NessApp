import type { FormDefinition } from '@nessapp/domain';

/** Deux formulaires d'exemple, un par type de champ au moins. Textes de démonstration, à remplacer par les vrais. */
export const PEELING: FormDefinition = {
  sections: [
    {
      id: 'sante',
      title: { fr: 'Questionnaire santé', en: 'Health questionnaire' },
      fields: [
        { id: 'allergies', type: 'yesno', required: true, label: { fr: 'Avez-vous des allergies ?', en: 'Do you have any allergies?' } },
        { id: 'allergies-details', type: 'text', required: true, showIf: { field: 'allergies', equals: true }, label: { fr: 'Lesquelles ?', en: 'Which ones?' } },
        { id: 'medicaments', type: 'yesno', required: true, label: { fr: 'Prenez-vous des médicaments ?', en: 'Do you take any medication?' } },
        { id: 'medicaments-details', type: 'textarea', required: true, showIf: { field: 'medicaments', equals: true }, label: { fr: 'Lesquels, et depuis quand ?', en: 'Which ones, and since when?' } },
        { id: 'enceinte', type: 'yesno', label: { fr: 'Êtes-vous enceinte ou allaitez-vous ?', en: 'Are you pregnant or breastfeeding?' } },
        {
          id: 'situation',
          type: 'choices',
          label: { fr: 'Cochez tout ce qui s’applique à vous', en: 'Check everything that applies to you' },
          options: [
            { id: 'herpes', label: { fr: 'Feux sauvages', en: 'Cold sores' } },
            { id: 'eczema', label: { fr: 'Eczéma ou psoriasis', en: 'Eczema or psoriasis' } },
            { id: 'diabete', label: { fr: 'Diabète', en: 'Diabetes' } },
          ],
        },
        {
          id: 'soleil',
          type: 'choice',
          required: true,
          label: { fr: 'Votre exposition au soleil', en: 'Your sun exposure' },
          options: [
            { id: 'rare', label: { fr: 'Rare', en: 'Rare' } },
            { id: 'moyenne', label: { fr: 'Moyenne', en: 'Moderate' } },
            { id: 'frequente', label: { fr: 'Fréquente', en: 'Frequent' } },
          ],
        },
        { id: 'dernier-peeling', type: 'date', label: { fr: 'Date de votre dernier peeling, s’il y a lieu', en: 'Date of your last peel, if any' } },
      ],
    },
    {
      id: 'consentement',
      title: { fr: 'Consentement', en: 'Consent' },
      fields: [
        {
          id: 'explication',
          type: 'info',
          label: {
            fr: 'La peau est plus sensible au soleil après ce soin. Appliquez un écran solaire tous les jours pendant 3 semaines.',
            en: 'Your skin is more sensitive to the sun after this treatment. Apply sunscreen every day for 3 weeks.',
          },
        },
        { id: 'accord', type: 'consent', required: true, label: { fr: 'J’ai lu ces explications et j’accepte de recevoir le soin.', en: 'I have read this information and agree to the treatment.' } },
      ],
    },
  ],
};

export const WAXING: FormDefinition = {
  sections: [
    {
      id: 'sante',
      title: { fr: 'Votre peau', en: 'Your skin' },
      fields: [
        { id: 'retinol', type: 'yesno', required: true, label: { fr: 'Utilisez-vous une crème au rétinol ou à l’acide ?', en: 'Do you use a retinol or acid cream?' } },
        { id: 'remarques', type: 'textarea', label: { fr: 'Autre chose à nous dire ?', en: 'Anything else we should know?' } },
      ],
    },
  ],
};
