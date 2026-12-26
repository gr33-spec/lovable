import { ROOFING_MOTS } from "./data/roofing-mots.js";

/**
 * LES MOTS DU MÉTIER QUI ATTENDENT UNE PRÉCISION (test réel de Greg, 26 décembre 2026 : « Pattes : c'est quoi ? », « Habillage :
 * c'est quoi ? »). Un artisan ne lit jamais « c'est quoi ? » pour un mot de son métier : Mobiiz comprend d'abord grâce au
 * chantier, dit ce qui est déjà compté, sinon demande ce qui lui manque (combien, quelle matière, laquelle). Les mots, leurs
 * questions et leurs boutons sont une DONNÉE du métier (`data/<métier>-mots.ts`) ; le code commun ne connaît aucun mot.
 */
export interface ArticleDuMetier {
  /** Reconnaît le début d'une ligne dite (minuscules, sans accent). */
  mots: RegExp;
  /** Comment l'article se compte (« u », « ml », « m² », ou son conditionnement : « boîtes », « baguettes »). */
  unite: string;
  /** La question, huit mots au plus. */
  question: string;
  /** Une pièce à part, même quand ses mots nomment un ouvrage (« pattes de gouttière » n'est pas une gouttière). */
  pieceAPart?: true;
  /** Toujours sa ligne dans une dictée (« pointes »), même quand l'ouvrage d'avant le porte. */
  saLigne?: true;
}
export interface MotAmbigu {
  mots: RegExp;
  question: string;
  choix: readonly { label: string; valeur: string }[];
}
/** Un article que le calcul d'un ouvrage compte déjà : il se dit, il ne se redemande pas. */
export interface DejaCompte {
  mots: RegExp;
  /** L'ouvrage du chantier qui le compte. */
  ouvrage: string;
  /** Les articles calculés (début de leur nom) et leur nom court dans la phrase. */
  articles: readonly { nom: RegExp; court: string }[];
  phrase: string;
}
/** Une pièce dont il faut la matière (et la longueur quand le toit ne la donne pas). */
export interface PieceAPreciser {
  mots: RegExp;
  /** Ce qui, dans la ligne, dit que ce n'est pas cette pièce. */
  sauf: RegExp;
  cle: string;
  question: string;
  matieres: readonly { label: string; re: RegExp; /** Calculée par la fiche ; sinon la ligne part telle que dite, mesurée. */ calculee?: true }[];
  longueur: (nom: string) => string;
}
export interface MotsDuMetier {
  articles: readonly ArticleDuMetier[];
  ambigus: readonly MotAmbigu[];
  dejaComptes: readonly DejaCompte[];
  pieces: readonly PieceAPreciser[];
  /** Les articles qui ouvrent leur ligne après « et », « avec » ou une virgule (« liteaux 18x38 avec les pointes »). */
  aPart: string;
  /** Les accessoires d'un ouvrage : dits sans lui (« 6 crochets de gouttière »), ils n'ajoutent jamais l'ouvrage. */
  accessoires: readonly { mots: RegExp; ouvrage: RegExp }[];
  /** Les fautes d'écoute de ces mots (dictée) et leur mot juste. */
  malEntendus: readonly (readonly [RegExp, string])[];
}

const MOTS: Readonly<Record<string, MotsDuMetier>> = { roofing: ROOFING_MOTS };
export const motsDuMetier = (metier: string | null | undefined): MotsDuMetier | null => (metier ? (MOTS[metier] ?? null) : null);
