/**
 * LES PACKS MÉTIER (Greg, 24 décembre 2026). Un métier = un pack : sa fiche chantier (les infos à demander), son lexique
 * (mots du métier, abréviations, fautes courantes), ses règles de calcul (pertes, unités de vente, conditionnements) et ses
 * questions types. Ajouter un métier = ajouter un pack au registre, rien d'autre.
 *
 * RÈGLE D'OR : le moteur calcule, l'IA ne fait que remplir la fiche. Rien n'est inventé. Mobiiz ne vérifie ni norme ni DTU.
 * Une référence inconnue reste une désignation générique « à préciser avec ton négoce ».
 */

/** Ce que l'artisan a dit pour un ouvrage : des nombres (dans l'unité du champ) et des choix (la valeur du choix). */
export type Donnees = Readonly<Record<string, number | string | undefined>>;

export interface Choix {
  valeur: string;
  libelle: string;
  /** Les mots qui désignent ce choix dans la bouche de l'artisan (sans accent, en minuscules). */
  mots: string[];
}

/** Une info de la fiche chantier : ce qu'il faut savoir pour calculer, et la question qui la demande. */
export interface ChampDeFiche {
  cle: string;
  libelle: string;
  /** La question posée à l'artisan, courte, au tutoiement. */
  question: string;
  /** « texte » : quelques mots de l'artisan gardés tels quels (une section « 80×80 », une teinte « RAL 7016 »), jamais calculés. */
  type: "nombre" | "choix" | "texte";
  /** L'unité d'un nombre : « m », « m2 », « cm », « mm », « u ». */
  unite?: string;
  choix?: Choix[];
  /** Un compte de pièces : jamais de virgule. */
  entier?: boolean;
  /** Bornes de vraisemblance : hors bornes, l'artisan confirme (« je garde »), on ne bloque pas. */
  min?: number;
  max?: number;
  /** Les mots qui annoncent ce champ dans une phrase (« 12 m de gouttière » : « gouttiere »), pour la lecture sans IA. */
  mots?: string[];
  /** Le champ ne se demande que dans ce cas (ex. le diamètre seulement s'il y a des descentes). */
  si?: (d: Donnees) => boolean;
  /** Jamais demandé : sans lui, les lignes qui en dépendent sortent « à préciser avec ton négoce ». */
  facultatif?: boolean;
}

/** L'unité de vente réelle du négoce : « longueur de 4 m » contient 4 (m). */
export interface Vente {
  contenance: number;
  un: string;
  plusieurs: string;
  /** Vendu au détail sous une unité (béton, sable au m³) : « 0,24 m³ », jamais arrondi à 1. Au-dessus, l'arrondi normal. */
  detailSousUnite?: boolean;
}

/** Une règle de calcul : un besoin (dans son unité), une perte, une unité de vente. Le moteur fait le reste. */
export interface RegleDeBesoin {
  /** Deux besoins de même clé s'additionnent avant l'arrondi à l'unité de vente (deux gouttières du même modèle). */
  cle: string | ((d: Donnees) => string);
  designation: string | ((d: Donnees) => string);
  si?: (d: Donnees) => boolean;
  /** Les champs « nombre » dont le calcul a besoin. S'il en manque un, la ligne sort sans quantité, « à préciser ». */
  depend: string[];
  /** Le besoin, dans `unite`, à partir des nombres dits. Jamais de valeur sortie de nulle part. */
  besoin: (v: Readonly<Record<string, number>>, d: Donnees) => number;
  /** Comment le besoin est obtenu, lisible par l'artisan : « 2 × 12 m ». */
  detail: (v: Readonly<Record<string, number>>, d: Donnees) => string;
  unite: string;
  /**
   * Perte en %, appliquée une seule fois, visible dans le calcul. Une perte fixe doit venir d'une règle tranchée par Greg ;
   * sinon c'est la marge que l'artisan a dite (`(d) => marge(d)`), et rien s'il n'en a pas dit.
   */
  perte?: number | ((d: Donnees) => number);
  vente: Vente | ((d: Donnees) => Vente);
  /** Ce que le négoce doit préciser (modèle, teinte, section) : la désignation reste générique. */
  aPreciser?: string | ((d: Donnees) => string | undefined);
}

export interface OuvrageDePack {
  id: string;
  libelle: string;
  /** Les mots qui déclenchent l'ouvrage (sans accent, en minuscules). */
  mots: string[];
  champs: ChampDeFiche[];
  besoins: RegleDeBesoin[];
  /** « Suggérer sans oublier » : ce qu'on rappelle sans le compter (jamais une ligne de commande). */
  rappels?: string[] | ((d: Donnees) => string[]);
}

/** Un mot du métier, avec ses abréviations, ses fautes courantes et ses formes dictées. */
export interface MotDuMetier {
  mot: string;
  formes: string[];
  sens: string;
}

export interface PackMetier {
  id: string;
  nom: string;
  version: number;
  /** La question d'ouverture quand l'artisan reste vague (« je refais une salle de bain »). */
  accueil: string;
  lexique: MotDuMetier[];
  ouvrages: OuvrageDePack[];
  /** Les questions que le métier pose le plus souvent (documentation, et repère du banc). */
  questionsTypes: string[];
}

/** Un ouvrage sur la fiche du chantier. Une seule fiche peut mêler plusieurs métiers. */
export interface OuvrageDit {
  /** Son numéro sur la fiche, stable. */
  n: number;
  pack: string;
  ouvrage: string;
  /** Ce qui le distingue d'un autre du même genre (« façade nord »). Les mots de l'artisan. */
  nom?: string;
  donnees: Record<string, number | string>;
  /** Les champs auxquels l'artisan a répondu « je ne sais pas » : plus jamais redemandés. */
  inconnus: string[];
  /** Les valeurs hors bornes que l'artisan a confirmées. */
  confirmes: string[];
}

/** Une ligne dite telle quelle par l'artisan (« 3 cartouches de silicone ») : ses mots, sa quantité, aucun calcul. */
export interface LigneDite {
  n: number;
  mots: string;
  quantite: number | null;
  unite: string | null;
}

/** Ce que Mobiiz attend de l'artisan : une seule chose à la fois. */
export type Attente =
  | { genre: "champ"; n: number; cle: string }
  | { genre: "contradiction"; n: number; cle: string; valeurs: (number | string)[] }
  | { genre: "confirmer"; n: number; cle: string; valeur: number }
  | { genre: "travaux"; pack: string | null };

export interface FichePacks {
  ouvrages: OuvrageDit[];
  lignes: LigneDite[];
  attente: Attente | null;
  /** Les contradictions qui attendent leur tour d'être tranchées (un devis qui contredit plusieurs choses dites). */
  doutes?: { n: number; cle: string; valeurs: (number | string)[] }[];
  suivant: number;
}

export const ficheVide = (): FichePacks => ({ ouvrages: [], lignes: [], attente: null, suivant: 1 });

/** Une ligne de la liste, telle que le négoce la lit. */
export interface LigneDeListe {
  cle: string;
  pack: string;
  designation: string;
  /** Le nombre d'unités de vente ; null : pas calculable sans inventer. */
  quantite: number | null;
  /** « longueurs de 4 m ». */
  unite: string;
  /** « 6 longueurs de 4 m ». */
  texte: string;
  /** « Voir le calcul ». */
  calcul: string;
  /** calcule : sorti du moteur ; dit : les mots de l'artisan ; a_preciser : il manque une donnée. */
  etat: "calcule" | "dit" | "a_preciser";
  aPreciser?: string;
  /** Les ouvrages de la fiche d'où vient la ligne. */
  ouvrages: number[];
}

export interface ListeDePacks {
  lignes: LigneDeListe[];
  rappels: string[];
  /** Les ouvrages dont il manque encore une donnée, avec le libellé de ce qui manque. */
  enAttente: { n: number; libelle: string; manque: string[] }[];
}
