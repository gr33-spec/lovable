/**
 * LES ACHATS GROUPÉS S'OUVRENT DÉPARTEMENT PAR DÉPARTEMENT (Greg, 26 décembre 2026 : « un groupé n'a de sens qu'à partir
 * de 3 couvreurs du même secteur en même temps ; le quantitatif d'abord, le site en bonus Pro ») : au lancement, seules
 * les Côtes-d'Armor ; l'admin ouvre (ou ferme) un département à la main, jamais tout seul. Ailleurs, le quantitatif,
 * l'envoi aux négoces, la messagerie et le site marchent sans aucune restriction ; seul le groupé dit « bientôt ».
 */
import { departement } from "./geographie.js";
import { zoneDuCodePostal } from "./groupe.js";

/** Les départements ouverts au lancement, tant que l'admin n'a rien décidé pour eux. */
export const DEPARTEMENTS_GROUPE_DE_DEPART: readonly string[] = ["22"];

/** Le nombre de couvreurs inscrits dans un département fermé qui prévient Greg (réglable dans l'admin). */
export const SEUIL_OUVERTURE_DEFAUT = 10;
export const SEUIL_OUVERTURE_MIN = 2;
export const SEUIL_OUVERTURE_MAX = 500;

/** Le métier dont on compte les inscrits (le groupé se lance par les couvreurs). */
export const METIER_OUVERTURE_GROUPE = "roofing";

/** L'état d'un département : la décision de l'admin s'il en a pris une, sinon la liste de départ. */
export function departementGroupeOuvert(code: string, decision: { ouvert: boolean } | null | undefined): boolean {
  return decision ? decision.ouvert : DEPARTEMENTS_GROUPE_DE_DEPART.includes(code);
}

/** Le nom d'un département (« Côtes-d'Armor »), ou son code s'il est inconnu. */
export const nomDuDepartement = (code: string): string => departement(code)?.nom ?? code;

/**
 * Le département d'un artisan pour le groupé (Greg, 26 décembre 2026) : celui de l'ADRESSE de son entreprise ; sans code
 * postal lisible, le département choisi à l'inscription. RÈGLE CHANGÉE : avant, le département choisi d'abord.
 */
export function departementDeLArtisan(c: { address?: string | null; departement?: string | null }): string | null {
  return zoneDuCodePostal(c.address) ?? departement(c.departement)?.code ?? null;
}

/** Le département d'un lieu de livraison (« Paimpol (22500) », « 22500 ») ; null sans code postal. */
export const departementDuLieu = (lieu: string | null | undefined): string | null => zoneDuCodePostal(lieu);

/** « Côtes-d'Armor », « Côtes-d'Armor et Finistère », « Côtes-d'Armor, Finistère et Morbihan ». */
export function listeDesDepartements(codes: readonly string[]): string {
  const noms = codes.map(nomDuDepartement);
  if (noms.length <= 1) return noms[0] ?? "";
  return `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;
}

/** Les mots de l'onglet Groupés dans un département fermé (Greg, 26 décembre 2026, mot pour mot). */
export function phraseGroupeBientot(ouverts: readonly string[]): { titre: string; texte: string; pourLInstant: string } {
  return {
    titre: "Les achats groupés arrivent bientôt dans ton département.",
    texte: "On ouvre département par département, dès qu'on est assez de couvreurs.",
    pourLInstant: ouverts.length ? `Pour l'instant : ${listeDesDepartements(ouverts)}.` : "Pour l'instant, aucun département n'est ouvert.",
  };
}

/** L'étiquette discrète d'une ligne du quantitatif qui pourrait se grouper, dans un département fermé. */
export const ETIQUETTE_GROUPE_BIENTOT = "Groupé bientôt dans ton département";

/** L'état du groupé, dit court (accueil, guide). */
export const etatGroupeCourt = (ouvert: boolean): string => (ouvert ? "Ouvert dans ton département" : "Bientôt dans ton département");

/** Le refus d'une demande groupée hors d'un département ouvert. */
export const PHRASE_GROUPE_FERME = "Les achats groupés ne sont pas encore ouverts dans ce département. On te prévient dès l'ouverture.";

/** L'alerte à Greg (une fois par département) quand un département fermé atteint le seuil. */
export function alerteSeuilAtteint(code: string, couvreurs: number, seuil: number): string {
  return `${couvreurs} couvreurs sont inscrits dans le ${code} (${nomDuDepartement(code)}), seuil ${seuil} atteint. Le groupé n'y est pas ouvert : à décider dans l'admin, Achats groupés par département. Rien ne s'ouvre tout seul.`;
}

/** Le message aux artisans en attente quand l'admin ouvre leur département. */
export function messageOuverture(code: string): { titre: string; detail: string; objet: string; lignes: string[] } {
  const nom = nomDuDepartement(code);
  return {
    titre: "Les achats groupés sont ouverts dans ton département",
    detail: `${nom} : tu peux ajouter tes articles au prochain achat groupé.`,
    objet: `Les achats groupés sont ouverts : ${nom}`,
    lignes: ["Bonjour,", "", `Les achats groupés sont maintenant ouverts dans ton département (${nom}).`, "Tu peux ajouter tes articles au prochain achat groupé depuis l'onglet Groupés."],
  };
}
