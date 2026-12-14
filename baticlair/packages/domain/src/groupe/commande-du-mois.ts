import { type PaliersLivraison } from "./espace-negoce.js";

/**
 * La clé d'une commande : LE JOUR DE SA CLÔTURE, « AAAA-MM-JJ » (« 2026-10-15 » : la commande du 15 octobre). Le nom
 * `Mois` reste celui du code écrit quand il n'y avait qu'une commande par mois (22 octobre).
 */
export type Mois = string;

const MOIS_NOMS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"] as const;

/** « 15 octobre », « 1er novembre » pour « 2026-10-15 », « 2026-11-01 ». */
function moisEnLettres(cle: Mois): string {
  const nom = MOIS_NOMS[Number(cle.slice(5, 7)) - 1] ?? cle;
  const jour = Number(cle.slice(8, 10));
  if (!jour) return nom;
  return `${jour === 1 ? "1er" : jour} ${nom}`;
}

/** « du 15 octobre », « du 1er novembre » : le complément de « Commande ». */
export function deMois(cle: Mois): string {
  return `du ${moisEnLettres(cle)}`;
}

/** « Clôture dans 9 j 4 h » : le temps qui reste, en mots courts (jamais négatif). */
export function chrono(maintenant: Date, echeance: Date): string {
  const minutes = Math.max(0, Math.floor((echeance.getTime() - maintenant.getTime()) / 60_000));
  if (minutes < 1) return "moins d'une minute";
  const j = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const min = minutes % 60;
  if (j > 0) return h > 0 ? `${j} j ${h} h` : `${j} j`;
  if (h > 0) return min > 0 ? `${h} h ${min} min` : `${h} h`;
  return `${min} min`;
}

/** Ce qui entre : un chantier signé (devis validé) ou du stock. Les deux dans la même commande. */
export const NATURES = ["chantier", "stock"] as const;
export type Nature = (typeof NATURES)[number];

/** Une ligne de la grille du mois : produits identiques fusionnés, quantités additionnées. */
export interface LigneDeGrille {
  /** La clé de fusion : la clé de référence et l'unité (on n'additionne jamais des pièces et des palettes). */
  cle: string;
  designation: string;
  quantite: number;
  unite: string;
  /** La famille de la ligne ; absente sur une commande d'avant le multimétier (une seule famille, celle du cycle). */
  famille?: string;
}

/**
 * La grille chiffrée d'un négoce : un prix unitaire HT par ligne (le MÊME pour tous), ses paliers de livraison (espace
 * négoce, 23 octobre 2026) et les articles au prix « non garanti » (indicatifs : hors total, hors garantie).
 */
export interface GrilleChiffree {
  negoceId: string;
  /** Prix unitaire HT par clé de ligne ; une ligne absente n'est pas chiffrée. */
  prix: Readonly<Record<string, number>>;
  livraison: PaliersLivraison;
  nonGarantis?: readonly string[];
}

/** Les lignes de la grille que ce négoce n'a pas chiffrées. */
export function lignesManquantes(grille: GrilleChiffree, lignes: readonly LigneDeGrille[]): LigneDeGrille[] {
  return lignes.filter((l) => !(grille.prix[l.cle] !== undefined && grille.prix[l.cle]! >= 0));
}

/** Ce qu'un artisan doit livrer : ses lignes (déjà fusionnées pour lui) et la distance de chacun de ses chantiers. */
export interface CommandeDArtisan {
  companyId: string;
  lignes: readonly LigneDeGrille[];
  /** Le nombre de chantiers (adresses de livraison distinctes) : une livraison chacun. */
  chantiers: number;
  /**
   * Par négoce, la distance (km) de son dépôt à chaque chantier ; `null` = adresse introuvable, comptée au-delà du franco
   * (on n'annonce jamais une livraison gratuite qu'on n'a pas vérifiée). Un négoce absent : toutes inconnues.
   */
  distances: Readonly<Record<string, readonly (number | null)[]>>;
}
