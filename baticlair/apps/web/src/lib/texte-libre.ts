/**
 * Un champ de texte libre (e-mail au négoce, réponse, note, message) n'est jamais pris pour un formulaire de connexion
 * (Greg, 25 décembre 2026, iPhone : au-dessus du clavier, Safari proposait mots de passe, cartes et adresses dans
 * « Modifier l'e-mail »). Pas de remplissage automatique ; la correction, les majuscules et la dictée du clavier restent.
 * Les gestionnaires de mots de passe (1Password, LastPass, Dashlane) ignorent aussi le champ.
 */
export const TEXTE_LIBRE = {
  autoComplete: "off",
  autoCorrect: "on",
  autoCapitalize: "sentences",
  spellCheck: true,
  inputMode: "text",
  enterKeyHint: "enter",
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-form-type": "other",
} as const;
