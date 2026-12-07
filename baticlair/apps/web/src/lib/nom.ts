/**
 * Le nom du regroupement : la constante unique vit dans le domaine (`packages/domain/src/groupe/nom.ts`), le site
 * la lit telle quelle (fichier sans dépendance, compilé avec le site). `NOM` pour un titre, `nom` dans une phrase.
 */
export { NOM_COMMANDE_COMMUNE, NOM_COMMANDE_COMMUNE_PLURIEL, nomCommun } from "../../../../packages/domain/src/groupe/nom";
import { NOM_COMMANDE_COMMUNE, NOM_COMMANDE_COMMUNE_PLURIEL } from "../../../../packages/domain/src/groupe/nom";

/**
 * Dans l'application, on dit « le groupé » partout (Greg, 7 décembre 2026 ; avant : « le regroupement »). Le domaine garde
 * sa constante pour les textes des négoces et leurs conditions (texte juridique, jamais changé en douce).
 */
export const NOM = "Groupé";
export const nom = "groupé";
/** Au pluriel, dans une phrase (« Mes groupés »). */
export const noms = "groupés";
/** Au pluriel, pour un titre (« Groupés »). */
export const NOM_PLURIEL = "Groupés";
void NOM_COMMANDE_COMMUNE;
void NOM_COMMANDE_COMMUNE_PLURIEL;

/** La marque (24 octobre 2026) : le nom de l'application, l'accroche, le slogan, l'éditeur. Une seule source, le domaine. */
export { NOM_APP, ACCROCHE_APP, SLOGAN_APP, SIGNATURE_APP, EDITEUR_APP, COULEURS_APP } from "../../../../packages/domain/src/groupe/marque";
