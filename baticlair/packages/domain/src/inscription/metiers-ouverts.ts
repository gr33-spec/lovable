/**
 * L'INSCRIPTION PAR MÉTIER, les mots et les métiers du lancement (Greg, 19 novembre 2026). RÈGLE CHANGÉE (25 décembre 2026) :
 * avant, tous les métiers s'affichaient ; maintenant seuls les ouverts (`metiers-visibles.ts` décide, compte par compte).
 * Code pur, sans import (le site l'importe directement).
 */

/** Les métiers ouverts à l'inscription dès le lancement (identifiants de `TRADES`). */
export const METIERS_INSCRIPTION_OUVERTS: readonly string[] = ["roofing"];

export const metierInscriptionOuvert = (id: string): boolean => METIERS_INSCRIPTION_OUVERTS.includes(id);

/** Tout ce que lit un artisan dont le métier n'est pas encore ouvert (Greg, 25 décembre 2026). */
export const PHRASE_METIER_BIENTOT = "Ce métier arrive bientôt sur Mobiiz.";
