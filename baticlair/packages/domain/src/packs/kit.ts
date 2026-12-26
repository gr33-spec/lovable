import type { ChampDeFiche, Choix, Donnees, Vente } from "./modele.js";

/** Un champ « nombre » : `nb("longueur", "Longueur de gouttière", "Quelle longueur de gouttière ?", "m", { mots: ["gouttiere"] })`. */
export function nb(cle: string, libelle: string, question: string, unite: string, plus: Partial<ChampDeFiche> = {}): ChampDeFiche {
  return { cle, libelle, question, type: "nombre", unite, ...(unite === "u" ? { entier: true } : {}), ...plus };
}

/** Un champ « texte » : les mots de l'artisan, recopiés sur la désignation (section libre, teinte, référence dite). */
export function tx(cle: string, libelle: string, question: string, plus: Partial<ChampDeFiche> = {}): ChampDeFiche {
  return { cle, libelle, question, type: "texte", ...plus };
}

/** Un champ « choix » : chaque choix est [valeur, libellé, ...mots dits par l'artisan]. */
export function ch(cle: string, libelle: string, question: string, choix: [string, string, ...string[]][], plus: Partial<ChampDeFiche> = {}): ChampDeFiche {
  return { cle, libelle, question, type: "choix", choix: choix.map(([valeur, lib, ...mots]): Choix => ({ valeur, libelle: lib, mots })), ...plus };
}

/** Le libellé du choix dit, en minuscules ; `sinon` quand l'artisan ne l'a pas dit (« matière à préciser »). */
export function choisi(champs: readonly ChampDeFiche[], cle: string, d: Donnees, sinon: string): string {
  const v = d[cle];
  const c = champs.find((x) => x.cle === cle)?.choix?.find((x) => x.valeur === v);
  return c ? c.libelle.toLowerCase() : sinon;
}

/** Une unité de vente : `vente(4, "longueur de 4 m", "longueurs de 4 m")`. */
export function vente(contenance: number, un: string, plusieurs: string): Vente {
  return { contenance, un, plusieurs };
}

/** Vendu à la pièce. */
export const PIECE: Vente = { contenance: 1, un: "pièce", plusieurs: "pièces" };

/** Oui / Non, avec les mots courants. */
export const OUI_NON: [string, string, ...string[]][] = [
  ["oui", "Oui", "oui", "avec"],
  ["non", "Non", "non", "sans", "pas de", "aucun", "aucune"],
];

/**
 * LA MARGE DE CHUTE DITE PAR L'ARTISAN (« avec 10 % de chute »). Jamais demandée, jamais supposée : sans elle, les
 * quantités sont nettes et le rappel `RAPPEL_MARGE` le dit.
 */
export const MARGE: ChampDeFiche = { cle: "marge", libelle: "Marge de chute", question: "Tu veux quelle marge de chute, en % ?", type: "nombre", unite: "%", facultatif: true, mots: ["chute", "chutes", "perte", "pertes", "marge", "casse", "de plus", "en plus"], min: 0, max: 30 };
export const marge = (d: Donnees): number => (typeof d.marge === "number" ? d.marge : 0);
export const RAPPEL_MARGE = "Quantités nettes, sans marge de chute ni de casse : dis-moi ton pourcentage si tu en veux une.";
export const rappelMarge = (d: Donnees): string[] => (typeof d.marge === "number" ? [] : [RAPPEL_MARGE]);
