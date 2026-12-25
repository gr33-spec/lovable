/**
 * LA QUANTITÉ D'UN ACHAT GROUPÉ (recette du 25 décembre 2026, testeur « artisan en achat groupé »). UN SEUL lecteur de
 * nombre et UN SEUL contrôle, pour l'écran et pour le serveur (aperçu, publication, modification sur place).
 * RÈGLES CHANGÉES : avant, « 0,0001 » et « 12,5 ardoises » étaient acceptés (« 0 ardoise » comptait comme un participant),
 * et « 1.000 » se lisait 1 → ce qui se compte (ardoises, pièces, rouleaux, panneaux…) est un ENTIER d'au moins 1 ; ce qui
 * se mesure (m, m², litres) est un nombre positif à 2 décimales au plus ; « 1.000 » et « 1 000 » se lisent 1000 (le point
 * et l'espace sont les séparateurs de milliers français).
 */

/** Au-delà, ce n'est plus une quantité de chantier : une faute de frappe (« 1e9 », un zéro de trop). */
export const QUANTITE_MAX_GROUPE = 10_000_000;

/** Les unités qui se mesurent : 2 décimales au plus. Tout le reste se compte : entier. */
const UNITES_MESUREES: ReadonlySet<string> = new Set(["m", "m2", "l"]);
export const uniteSeCompte = (codeUnite: string) => !UNITES_MESUREES.has(codeUnite);

/**
 * Lit un nombre écrit à la française : « 1 000 », « 1.000 », « 1 000,5 », « 12,5 », « 12.5 ». Le point suivi de groupes
 * de trois chiffres est un séparateur de milliers (« 1.000 » = 1000, jamais 1) ; sinon c'est une virgule. Rien d'autre que
 * des chiffres et ces séparateurs : « 1e9 », « -5 », « abc » ne sont pas des nombres (null).
 */
export function lireNombreFr(saisie: string): number | null {
  const s = saisie.replace(/[\s\u00a0\u202f\u2009']/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  let propre: string;
  if (s.includes(",")) {
    // Une seule virgule, et les points avant elle sont des milliers (« 1.000,50 »).
    const [entier, decimales, ...reste] = s.split(",");
    if (reste.length || (decimales ?? "").includes(".")) return null;
    if (entier!.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(entier!)) return null;
    propre = `${entier!.replace(/\./g, "")}.${decimales || "0"}`;
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) propre = s.replace(/\./g, "");
  else if ((s.match(/\./g) ?? []).length > 1) return null;
  else propre = s.replace(/\.$/, "");
  const n = Number(propre);
  return Number.isFinite(n) ? n : null;
}

/** L'élision : « d'ardoises », « de rouleaux ». */
const deOuD = (mot: string) => (/^[aeiouyhàâäéèêëîïôöùûü]/i.test(mot) ? `d'${mot}` : `de ${mot}`);

export type RefusQuantite = "vide" | "nulle" | "entier" | "decimales" | "trop_grande";
/** Un seul type, sans union : `raison` et `phrase` sont vides quand la quantité est bonne. */
export interface VerdictQuantiteGroupe {
  ok: boolean;
  raison: RefusQuantite | null;
  phrase: string;
}
const BON: VerdictQuantiteGroupe = { ok: true, raison: null, phrase: "" };

/**
 * La quantité d'un groupé est-elle acceptable dans cette unité de base ? `null` = rien de lisible. La phrase est celle que
 * lit l'artisan, à l'écran comme dans le refus du serveur.
 */
export function verdictQuantiteGroupe(quantite: number | null, unite: { code: string; singulier: string; pluriel: string }): VerdictQuantiteGroupe {
  const refus = (raison: RefusQuantite, phrase: string): VerdictQuantiteGroupe => ({ ok: false, raison, phrase });
  if (quantite === null || !Number.isFinite(quantite)) return refus("vide", "Écris ta quantité en chiffres.");
  if (quantite > QUANTITE_MAX_GROUPE) return refus("trop_grande", "Quantité trop grande : vérifie le nombre.");
  if (uniteSeCompte(unite.code)) {
    if (quantite < 1) return refus("nulle", `Il faut au moins 1 ${unite.singulier}.`);
    if (!Number.isInteger(quantite)) return refus("entier", `Écris un nombre entier ${deOuD(unite.pluriel)}, sans virgule.`);
    return BON;
  }
  if (!(quantite > 0)) return refus("nulle", `Écris une quantité de plus de 0 ${unite.singulier}.`);
  // 2 décimales au plus (l'arrondi au centième ne change rien), donc jamais moins de 0,01.
  if (Math.abs(Math.round(quantite * 100) - quantite * 100) > 1e-6) return refus("decimales", `Deux chiffres après la virgule au plus (ex. : 12,50 ${unite.singulier}).`);
  return BON;
}

/** Le nombre en clair, à la française, avec des espaces simples : « 10 053 ». */
export function nombreEnClair(n: number): string {
  return n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/[\u00a0\u202f]/g, " ");
}
