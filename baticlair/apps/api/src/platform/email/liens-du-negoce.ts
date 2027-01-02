/**
 * LES LIENS PERSONNELS D'UN NÉGOCE NE SONT JAMAIS MONTRÉS À L'ARTISAN (recette du 1er janvier 2027). Dans « Envoyés », la
 * copie du bon de commande montrait, cliquables, le lien « Confirmez la commande » du négoce et son lien « Ne plus recevoir
 * ces e-mails » : l'artisan pouvait confirmer la commande ou désinscrire le négoce à sa place. La copie gardée et la copie
 * affichée ne portent plus ces liens : le lien de la demande (dépôt du devis, chiffrage, confirmation, accès à l'espace
 * négoce) devient une mention neutre, la ligne de désinscription disparaît. L'e-mail parti au négoce, lui, ne change pas.
 */
export const MENTION_LIEN_NEGOCE = "(lien personnel du négoce, non affiché ici)";

const LIEN_NEGOCE = /https?:\/\/[^\s<>"')\]]+\/(?:chiffrer|negoce)\/[^\s<>"')\]]*/gi;
const LIGNE_STOP = /^\s*Ne plus recevoir ces e-mails\s*:/i;

export function sansLiensDuNegoce(texte: string): string {
  return texte
    .split("\n")
    .filter((l) => !LIGNE_STOP.test(l))
    .join("\n")
    .replace(LIEN_NEGOCE, MENTION_LIEN_NEGOCE)
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
}
