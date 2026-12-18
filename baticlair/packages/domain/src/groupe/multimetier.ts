import { normalizeText } from "../trades/trade-profile.js";
import type { LigneDeGrille } from "./commande-du-mois.js";
import { type FamilleGroupe } from "./groupe.js";
import { estSpecialite, specialiteDuMetier, specialiteDuMetierCatalogue, type Specialite } from "./specialites.js";

/**
 * Les mots du comptoir qui rangent une ligne dans sa famille. L'ordre compte : la première famille qui reconnaît la ligne
 * l'emporte (« Mortier pour solin » est de la couverture, « Tube PVC de descente » aussi).
 */
const MOTS_DES_FAMILLES: readonly [FamilleGroupe, RegExp][] = [
  // Greg, 13 novembre 2026 : la zinguerie et l'étanchéité ont leur famille. Un solin ou une noue sans matière dite reste
  // de la couverture (« Mortier pour solin ») : seul ce qui est sûrement de la zinguerie y va.
  ["zinguerie", /\b(gouttieres?|zinc|descentes?|dauphins?|cheneaux?|naissances?|talons?|couvertines?|crochets? de gouttiere)\b/],
  ["etancheite", /\b(membranes? (bitum\w*|epdm|pvc|tpo)|epdm|etancheite liquide|toitures? terrasses?|costieres?)\b/],
  ["couverture", /\b(tuiles?|ardoises?|faitieres?|faitage|zinc|gouttieres?|descentes?|naissances?|liteaux?|voliges?|ecran sous toiture|closoirs?|bac acier|cheneaux?|noues?|solins?|abergements?|fenetres? de toit|velux|chatieres?|rives?|egouts?|couvertines?|crochets? de gouttiere)\b/],
  ["plomberie", /\b(tubes? (per|multicouche|cuivre)|raccords?|robinets?|vannes?|wc|lavabos?|eviers?|siphons?|chauffe eau|ballons?|mitigeurs?|douches?|baignoires?|evacuation)\b/],
  ["electricite", /\b(cables?|gaines?|disjoncteurs?|interrupteurs?|prises?|tableaux? electriques?|boites? d encastrement|dcl|spots?|luminaires?|interrupteurs? differentiels?)\b/],
  ["second_oeuvre", /\b(placo|placoplatre|plaques? de platre|ba ?13|ba ?18|rails?|montants?|fourrures?|bandes? a joints?|enduits? de lissage|peintures?|carrelage|carreaux|faience|colle a carrelage|parquets?|plinthes?|dalles? de plafond)\b/],
  ["charpente", /\b(chevrons?|pannes?|solives?|madriers?|bastaings?|lambourdes?|poutres?|sabots?|connecteurs? bois)\b/],
  ["maconnerie", /\b(parpaings?|ciments?|betons?|sables?|graviers?|mortiers?|agglos?|briques?|linteaux?|treillis|fers? a beton)\b/],
  ["menuiseries_fermetures", /\b(portes?|fenetres?|volets?|portails?)\b/],
];

/**
 * La famille d'une ligne : celle de son lot quand la lecture en a rendu plusieurs (le modèle a nommé le métier de la
 * ligne), sinon celle que ses mots désignent, sinon celle du métier de la liste.
 */
function familleDeLaLigne(designation: string, o: { familleDuLot?: string | null; defaut: string }): string {
  if (o.familleDuLot) return o.familleDuLot;
  const texte = ` ${normalizeText(designation).replace(/[^a-z0-9]+/g, " ")} `;
  return MOTS_DES_FAMILLES.find(([, mots]) => mots.test(texte))?.[0] ?? o.defaut;
}

/** Ce qu'un négoce chiffre : toute la liste (généraliste), ou ses familles cochées (spécialiste). */
interface ProfilNegoce {
  negoceId: string;
  generaliste: boolean;
  familles: readonly string[];
}

/** Une ligne sans famille (commande d'avant le multimétier) prend celle du cycle. */
const familleDe = (l: LigneDeGrille, familleDuCycle: string | null) => l.famille ?? familleDuCycle ?? "";

function chiffreLaFamille(p: Pick<ProfilNegoce, "generaliste" | "familles">, famille: string): boolean {
  return p.generaliste || p.familles.includes(famille);
}

/** Les lignes que ce négoce reçoit : toutes pour un généraliste, seulement les siennes pour un spécialiste. */
function lignesDuNegoce(lignes: readonly LigneDeGrille[], p: Pick<ProfilNegoce, "generaliste" | "familles">, familleDuCycle: string | null = null): LigneDeGrille[] {
  return lignes.filter((l) => chiffreLaFamille(p, familleDe(l, familleDuCycle)));
}

/** Un spécialiste sans aucune ligne de ses familles dans le cycle ne reçoit rien : ni grille, ni e-mail, ni relance. */
export function concerne(lignes: readonly LigneDeGrille[], p: Pick<ProfilNegoce, "generaliste" | "familles">, familleDuCycle: string | null = null): boolean {
  return lignesDuNegoce(lignes, p, familleDuCycle).length > 0;
}

/**
 * La spécialité d'une ligne pour la demande de prix classique (Greg, 14 novembre 2026) : celle que ses mots désignent
 * (« gouttière zinc » → zinguerie, « membrane EPDM » → étanchéité), sinon celle du métier de la liste. Un article pris au
 * catalogue prend d'abord le métier de son catalogue (`metierDuCatalogue`).
 */
export function specialiteDeLaLigne(designation: string, metierDeLaListe: string | null | undefined, metierDuCatalogue?: string | null): Specialite {
  // RÈGLE CHANGÉE (16 novembre 2026, recette n° 2) : avant, le métier d'une ligne était toujours deviné par ses mots ;
  // maintenant, un article qui vient du catalogue prend d'abord le métier du catalogue où il est rangé.
  const duCatalogue = specialiteDuMetierCatalogue(metierDuCatalogue);
  if (duCatalogue) return duCatalogue;
  const famille = familleDeLaLigne(designation, { defaut: "" });
  return estSpecialite(famille) && famille !== "generaliste" && famille !== "autre" ? famille : specialiteDuMetier(metierDeLaListe);
}
