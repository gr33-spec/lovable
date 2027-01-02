import { referentialFor } from "../referential/registry.js";

/**
 * L'APPRENTISSAGE VALIDÉ DES RÉPONSES (Greg, 30 novembre 2026) : « note les réponses des artisans. Quand plusieurs donnent la
 * même réponse à une même question, propose-la dans l'admin comme nouvelle règle ; je valide en un clic avant qu'elle
 * s'applique à tous. Jamais d'apprentissage automatique sans ma validation. »
 *
 * Même chemin que les corrections de lignes (`habitudes.ts`, champ « reponse ») : la même réponse chez 3 entreprises
 * (`SEUIL_REGLE_GLOBALE`) est proposée à l'admin. Seuls les CHOIX de l'artisan comptent (une donnée `artisan_preference`
 * de la fiche du métier : taille des crochets, bobine, épaisseur, choix de l'ardoise…), jamais une mesure de chantier ;
 * « Je ne sais pas » ne compte pas. Validée, la règle ne répond à la place de personne : sa réponse est proposée sur son
 * bouton (« le plus courant ») ; l'artisan choisit toujours.
 */

/** « engine:param:longueur_crochet@crochets-ardoise » → « param:longueur_crochet ». */
export function questionDeLaReponse(cle: string): string {
  return cle.replace(/^engine:/, "").replace(/@.*$/, "");
}

/** La valeur d'une réponse (« 11 », { value: "11", unit: "cm" }) ; « Je ne sais pas » (null) ne compte pas. */
export function valeurNotee(valeur: unknown): string | null {
  if (typeof valeur === "string" && valeur.trim() !== "") return valeur.trim();
  if (valeur && typeof valeur === "object" && typeof (valeur as { value?: unknown }).value === "string") return ((valeur as { value: string }).value || "").trim() || null;
  return null;
}

/** La donnée de la fiche qui porte ce choix de l'artisan (`artisan_preference`, à boutons), ou `null`. */
export function choixDeLArtisan(metier: string, cle: string) {
  const ref = referentialFor(metier);
  const q = questionDeLaReponse(cle);
  if (!ref || !q.startsWith("param:")) return null;
  const nom = q.slice("param:".length);
  return ref.workItems.flatMap((w) => w.params).find((p) => p.key === nom && p.kind === "artisan_preference" && (p.choices?.length ?? 0) > 0) ?? null;
}

/** La phrase de l'admin : « Taille des crochets : 11 cm ». */
export function phraseDeReponse(r: { metier: string; cle: string; valeur: string }): string {
  const def = choixDeLArtisan(r.metier, r.cle);
  if (!def) return `« ${r.cle} » : ${r.valeur}`;
  return `${def.label} : ${def.choices?.find((c) => c.value === r.valeur)?.label ?? r.valeur}`;
}

/** La réponse validée par l'admin pour cette question de ce métier (proposée sur son bouton), ou `null`. */
export function reponseCourante(validees: readonly { metier: string; cle: string; valeur: string }[], metier: string, cle: string): string | null {
  const c = questionDeLaReponse(cle);
  return validees.find((v) => v.metier === metier && v.cle === c)?.valeur ?? null;
}
