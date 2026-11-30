/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026 : « La V5.2 est validée… reprendre le développement local de la V1 des achats
 * groupés, dans le périmètre strictement défini par la V5.2 »). Un achat groupé = UN produit précis, une zone (le
 * département de l'entreprise), un mode de réception, une période de besoin. Code pur : produits autorisés (liste
 * blanche et caractéristiques indispensables), classement par lot, circuit d'une ligne, cycle d'états de l'achat et du
 * besoin, volumes (indicatif, confirmé, confirmé pour la consultation), règle des 5 entreprises, calcul de l'offre.
 *
 * Hors V1 (états futurs, jamais atteignables ici) : « Offre acceptée », le second tour, toute commande.
 */
import { normalizeText } from "../trades/trade-profile.js";
import { lireReference } from "./reference-stricte.js";

/* --------------------------------------------------------------------------------------------------- les lots */

export const LOTS_V1 = [
  { id: "couverture", libelle: "Couverture" },
  { id: "zinguerie", libelle: "Zinguerie" },
  { id: "isolation", libelle: "Isolation" },
  { id: "bois", libelle: "Bois" },
  { id: "electricite", libelle: "Électricité" },
  { id: "plomberie", libelle: "Plomberie" },
  { id: "maconnerie", libelle: "Maçonnerie" },
  { id: "platrerie", libelle: "Plâtrerie" },
  { id: "menuiserie", libelle: "Menuiserie" },
  { id: "peinture", libelle: "Peinture" },
  { id: "divers", libelle: "Divers" },
] as const;
export type LotV1 = (typeof LOTS_V1)[number]["id"];
export const estLotV1 = (v: string): v is LotV1 => LOTS_V1.some((l) => l.id === v);
export const libelleLot = (lot: LotV1) => LOTS_V1.find((l) => l.id === lot)!.libelle;
/**
 * RÈGLE CHANGÉE (Greg, 13 novembre 2026 : « sépare aussi la zinguerie du filtre Couverture des achats groupés V1 ») :
 * le 12 novembre, le lot « zinguerie » se lisait SOUS la couverture. Il est maintenant un lot à part, comme au catalogue
 * et au routage des négoces. Aucune donnée réécrite : le lot rangé n'a jamais changé. La table reste, vide, pour un
 * éventuel sous-lot futur.
 */
export const LOT_PARENT_V1: Readonly<Partial<Record<LotV1, LotV1>>> = {};
/** Les lots d'un filtre : lui, puis ses sous-lots s'il en a (aucun à ce jour). */
export const lotsComprisV1 = (lot: LotV1): LotV1[] => [lot, ...LOTS_V1.map((l) => l.id).filter((id) => LOT_PARENT_V1[id] === lot)];

/** Les mots qui rangent une ligne dans un lot ; l'ordre compte (« fenêtre de toit » est de la couverture, pas de la menuiserie). */
const MOTS_DES_LOTS: readonly [LotV1, RegExp][] = [
  ["zinguerie", /\b(gouttieres?|zinc|descentes? (ep|eaux pluviales)|dauphins?|cheneaux?|noues?|solins?|naissances?|talons?|crochets? de gouttiere)\b/],
  ["couverture", /\b(ardoises?|tuiles?|faitages?|faitieres?|closoirs?|crochets?|ecrans? (de )?sous ?toiture|velux|fenetres? de toit|chatieres?|rives?|liteaux?|contre ?liteaux?|voliges?|abergements?|sorties? de toit)\b/],
  ["electricite", /\b(cables?|r2v|h07|gaines?|icta|disjoncteurs?|prises?|interrupteurs?|tableaux? electriques?|wago|dominos?|spots?|luminaires?|boites? d.encastrement)\b/],
  ["plomberie", /\b(tubes? (cuivre|per|multicouche)|per|multicouche|robinets?|siphons?|wc|lavabos?|evacuations?|chauffe ?eau|vannes?)\b/],
  ["isolation", /\b(isolants?|laines? (de )?(roche|verre|bois)|polystyrenes?|pir|polyurethane|pare ?vapeur|ouate)\b/],
  ["platrerie", /\b(plaques? de platre|placo|placoplatre|ba ?13|ba ?18|rails?|montants?|bandes? a joint|enduits? a joint)\b/],
  ["maconnerie", /\b(ciments?|parpaings?|mortiers?|sables?|betons?|agglos?|briques?|chaux|graviers?|treillis|fers? a beton|enduits? de facade)\b/],
  ["bois", /\b(chevrons?|bastaings?|madriers?|solives?|pannes?|osb|contreplaques?|bois|lambourdes?)\b/],
  ["menuiserie", /\b(portes?|fenetres?|volets?|plinthes?|parquets?|huisseries?)\b/],
  ["peinture", /\b(peintures?|sous ?couches?|lasures?|vernis|impressions?)\b/],
];

const texteDe = (designation: string) => ` ${normalizeText(designation.replace(/m²/g, "m2")).replace(/[^a-z0-9.,×*]+/g, " ").replace(/\s+/g, " ")} `;

/** Le lot d'une ligne, lu dans sa désignation (saisie manuelle comprise) ; l'artisan le corrige ligne par ligne. */
export function lotDeLaLigne(designation: string): LotV1 {
  const t = texteDe(designation);
  return MOTS_DES_LOTS.find(([, re]) => re.test(t))?.[0] ?? "divers";
}

/* ------------------------------------------------------------------------------ les produits autorisés (V1) */

export interface UniteV1 {
  code: string;
  singulier: string;
  pluriel: string;
  feminin: boolean;
}
const U = {
  piece: { code: "piece", singulier: "pièce", pluriel: "pièces", feminin: true },
  // L'ardoise se compte en ARDOISES (Greg, 30 novembre 2026) : même code que la pièce (les données ne changent pas).
  ardoise: { code: "piece", singulier: "ardoise", pluriel: "ardoises", feminin: true },
  metre: { code: "m", singulier: "m", pluriel: "m", feminin: false },
  m2: { code: "m2", singulier: "m²", pluriel: "m²", feminin: false },
  rouleau: { code: "rouleau", singulier: "rouleau", pluriel: "rouleaux", feminin: false },
  panneau: { code: "panneau", singulier: "panneau", pluriel: "panneaux", feminin: false },
  palette: { code: "palette", singulier: "palette", pluriel: "palettes", feminin: true },
  couronne: { code: "couronne", singulier: "couronne", pluriel: "couronnes", feminin: true },
  botte: { code: "botte", singulier: "botte", pluriel: "bottes", feminin: true },
  paquet: { code: "paquet", singulier: "paquet", pluriel: "paquets", feminin: false },
  longueur: { code: "longueur", singulier: "longueur", pluriel: "longueurs", feminin: true },
  litre: { code: "l", singulier: "L", pluriel: "L", feminin: false },
  pot: { code: "pot", singulier: "pot", pluriel: "pots", feminin: false },
} as const satisfies Record<string, UniteV1>;

export interface OptionV1 {
  valeur: string;
  libelle: string;
}
export interface CaracteristiqueV1 {
  attribut: string;
  libelle: string;
  feminin: boolean;
  options: readonly OptionV1[];
  /** Comment la valeur s'écrit dans le nom du produit (par défaut : le libellé de l'option, ou la valeur). */
  ecrire?: (valeur: string) => string;
  /**
   * Greg, 15 novembre 2026 (lot D) : une caractéristique « recommandée » améliore la précision mais ne bloque jamais ;
   * sans elle, l'article se coche et se publie « à préciser ». Absent : obligatoire (elle identifie le produit).
   */
  importance?: "recommandee";
}

/**
 * Les deux réponses d'une caractéristique recommandée qui ne sont pas une valeur : jamais une valeur « standard »
 * inventée, seulement ce que l'artisan choisit de laisser au fabricant ou de dire plus tard.
 */
export const VALEUR_STANDARD = "standard";
export const VALEUR_A_PRECISER = "apreciser";
const VALEURS_OUVERTES: readonly OptionV1[] = [
  { valeur: VALEUR_STANDARD, libelle: "Standard fabricant" },
  { valeur: VALEUR_A_PRECISER, libelle: "À préciser" },
];
export const estValeurOuverte = (v: string | undefined | null) => v === VALEUR_STANDARD || v === VALEUR_A_PRECISER;
/**
 * AUCUN CONDITIONNEMENT ÉCRIT PAR MOBIIZ (Greg, 30 novembre 2026, capture iPhone « Combien de palettes de 480 pièces ? ») :
 * une palette d'ardoises, une botte de liteaux, un paquet de voliges n'ont pas de taille fixe (carrière, format, négoce).
 * RÈGLE CHANGÉE : avant, des conversions proposées d'office (palette de 480 ardoises, longueur de 4 m, couronne de 100 m,
 * pot de 15 L), sans source → chaque produit se compte dans son unité de base (pièces, m, m², rouleaux, panneaux, L), et
 * c'est le négoce qui indique son conditionnement dans son offre. La liste des produits n'en porte plus aucun.
 */
export interface ConditionnementV1 {
  unite: UniteV1;
  parDefaut: number | null;
}
export interface ProduitV1 {
  type: string;
  libelle: string;
  lot: LotV1;
  unite: UniteV1;
  conditionnements: readonly ConditionnementV1[];
  caracteristiques: readonly CaracteristiqueV1[];
  /** À partir de cette quantité (unité de référence), la ligne est « Recommandée » ; en dessous, « Compatible ». */
  seuilRecommande: number;
  /** Le nom exact, caractéristiques comprises (« Ardoise naturelle 32 × 22 · Espagne · 1er choix · 5 mm »). */
  nom: (valeur: (attribut: string) => string) => string;
}

const mm = (v: string) => `${v.replace(".", ",")} mm`;
const fois = (v: string) => v.replace(/x/g, " × ");
const opt = (valeurs: readonly (readonly [string, string])[]): OptionV1[] => valeurs.map(([valeur, libelle]) => ({ valeur, libelle }));
/** Les options d'une caractéristique recommandée : ses valeurs, puis « Standard fabricant » et « À préciser ». */
const optRecommandee = (valeurs: readonly (readonly [string, string])[]): OptionV1[] => [...opt(valeurs), ...VALEURS_OUVERTES];

/**
 * La LISTE BLANCHE de la V1 : seules ces familles entrent dans un achat groupé ; les autres restent dans le quantitatif
 * (« Pas encore ouvert aux achats groupés »). Chaque famille a ses caractéristiques indispensables, et seulement elles.
 *
 * LOT D (Greg, 15 novembre 2026) : obligatoire = sans elle, on ne sait pas quel produit c'est (format, origine et choix
 * d'une ardoise ; marque, modèle et teinte d'une tuile ; matière et développé d'une gouttière ; matière et épaisseur d'un
 * isolant ; épaisseur et format d'un OSB ; section d'un liteau ou d'un câble). Recommandée = le négoce peut la confirmer :
 * l'épaisseur d'une ardoise (elle suit le format et le choix chez le fabricant), l'essence d'un liteau. Aucune valeur
 * « standard » n'est écrite par Mobiiz : l'artisan choisit une valeur, « Standard fabricant » ou « À préciser ».
 */
export const PRODUITS_V1: readonly ProduitV1[] = [
  {
    type: "ardoise",
    libelle: "Ardoise naturelle",
    lot: "couverture",
    unite: U.ardoise,
    conditionnements: [],
    caracteristiques: [
      { attribut: "format", libelle: "Format", feminin: false, options: opt([["32x22", "32 × 22"], ["35x25", "35 × 25"], ["40x25", "40 × 25"], ["30x20", "30 × 20"], ["30x22", "30 × 22"], ["50x25", "50 × 25"]]), ecrire: fois },
      { attribut: "origine", libelle: "Origine", feminin: true, options: opt([["espagne", "Espagne"], ["france", "France"], ["galles", "Pays de Galles"], ["bresil", "Brésil"], ["portugal", "Portugal"]]) },
      { attribut: "qualite", libelle: "Choix", feminin: false, options: opt([["1", "1er choix"], ["2", "2e choix"], ["3", "3e choix"], ["extra", "Extra"], ["nf", "NF (type Cupa)"]]) },
      { attribut: "epaisseur", libelle: "Épaisseur", feminin: true, options: optRecommandee([["3.5", "3,5 mm"], ["4.5", "4,5 mm"], ["5", "5 mm"], ["5.5", "5,5 mm"], ["7", "7 mm"]]), ecrire: mm, importance: "recommandee" },
    ],
    seuilRecommande: 2000,
    nom: (v) => `Ardoise naturelle ${v("format")} · ${v("origine")} · ${v("qualite")} · ${v("epaisseur")}`,
  },
  {
    type: "tuile",
    libelle: "Tuile",
    lot: "couverture",
    unite: U.piece,
    conditionnements: [],
    caracteristiques: [
      { attribut: "marque", libelle: "Marque", feminin: true, options: opt([["terreal", "Terreal"], ["edilians", "Edilians"], ["monier", "Monier"], ["koramic", "Koramic"], ["wienerberger", "Wienerberger"]]) },
      { attribut: "modele", libelle: "Modèle", feminin: false, options: opt([["romane", "Romane"], ["canal", "Canal"], ["omega", "Oméga"], ["huguenot", "Huguenot"], ["plate", "Plate"], ["marseille", "Marseille"]]) },
      { attribut: "teinte", libelle: "Teinte", feminin: true, options: opt([["rouge", "Rouge"], ["vieilli", "Vieilli"], ["ardoise", "Ardoisé"], ["brun", "Brun"], ["sable", "Sable"], ["noir", "Noir"]]) },
    ],
    seuilRecommande: 2000,
    nom: (v) => `Tuile ${v("marque")} ${v("modele")} · ${v("teinte")}`,
  },
  {
    type: "fenetre-de-toit",
    libelle: "Fenêtre de toit",
    lot: "couverture",
    unite: U.piece,
    conditionnements: [],
    caracteristiques: [
      { attribut: "gamme", libelle: "Gamme", feminin: true, options: opt([["ggl", "GGL"], ["ggu", "GGU"], ["gpl", "GPL"], ["gpu", "GPU"], ["gtl", "GTL"]]), ecrire: (v) => v.toUpperCase() },
      { attribut: "reference", libelle: "Taille", feminin: true, options: opt([["ck02", "CK02"], ["ck04", "CK04"], ["mk04", "MK04"], ["mk06", "MK06"], ["mk08", "MK08"], ["sk06", "SK06"], ["pk08", "PK08"], ["uk04", "UK04"]]), ecrire: (v) => v.toUpperCase() },
    ],
    seuilRecommande: 4,
    nom: (v) => `Fenêtre de toit ${v("gamme")} ${v("reference")}`,
  },
  {
    type: "ecran-sous-toiture",
    libelle: "Écran sous-toiture",
    lot: "couverture",
    unite: U.rouleau,
    conditionnements: [],
    caracteristiques: [{ attribut: "conditionnement", libelle: "Surface du rouleau", feminin: true, options: opt([["75m2", "75 m²"], ["50m2", "50 m²"], ["45m2", "45 m²"]]), ecrire: (v) => v.replace("m2", " m²") }],
    seuilRecommande: 10,
    nom: (v) => `Écran sous-toiture HPV · rouleau ${v("conditionnement")}`,
  },
  {
    type: "gouttiere",
    libelle: "Gouttière",
    lot: "zinguerie",
    unite: U.metre,
    conditionnements: [],
    caracteristiques: [
      { attribut: "matiere", libelle: "Matière", feminin: true, options: opt([["zinc", "zinc"], ["alu", "alu"], ["pvc", "PVC"], ["cuivre", "cuivre"]]) },
      { attribut: "developpe", libelle: "Développé", feminin: false, options: opt([["25", "dév. 25"], ["33", "dév. 33"], ["40", "dév. 40"], ["50", "dév. 50"]]) },
    ],
    seuilRecommande: 30,
    nom: (v) => `Gouttière ${v("matiere")} ${v("developpe")}`,
  },
  {
    type: "isolant",
    libelle: "Isolant",
    lot: "isolation",
    unite: U.m2,
    conditionnements: [],
    caracteristiques: [
      { attribut: "matiere", libelle: "Matière", feminin: true, options: opt([["laine-de-verre", "Laine de verre"], ["laine-de-roche", "Laine de roche"], ["laine-de-bois", "Laine de bois"], ["pir", "PIR"]]) },
      { attribut: "epaisseur", libelle: "Épaisseur", feminin: true, options: opt([["100", "100 mm"], ["120", "120 mm"], ["140", "140 mm"], ["160", "160 mm"], ["200", "200 mm"], ["240", "240 mm"]]), ecrire: mm },
    ],
    seuilRecommande: 200,
    nom: (v) => `${v("matiere")} · ${v("epaisseur")}`,
  },
  {
    type: "liteau",
    libelle: "Liteaux",
    lot: "couverture",
    unite: U.metre,
    conditionnements: [],
    caracteristiques: [
      { attribut: "format", libelle: "Section", feminin: true, options: opt([["27x40", "27 × 40"], ["18x40", "18 × 40"], ["25x38", "25 × 38"], ["30x40", "30 × 40"], ["38x38", "38 × 38"]]), ecrire: fois },
      { attribut: "essence", libelle: "Essence", feminin: true, options: optRecommandee([["sapin", "sapin"], ["epicea", "épicéa"], ["douglas", "douglas"], ["pin", "pin"]]), importance: "recommandee" },
    ],
    seuilRecommande: 600,
    nom: (v) => `Liteaux ${v("format")} · ${v("essence")}`,
  },
  // ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026 : « ardoise tous types, voliges, liteaux, contre-liteaux ») : le
  // vocabulaire dont l'admin tire les références du catalogue. Ce sont des CHOIX proposés, jamais une quantité ni un
  // rendement ; une caractéristique recommandée ne bloque jamais (« Standard fabricant » ou « À préciser »).
  {
    type: "ardoise-fibres-ciment",
    libelle: "Ardoise fibres-ciment",
    lot: "couverture",
    unite: U.ardoise,
    conditionnements: [],
    caracteristiques: [
      { attribut: "format", libelle: "Format", feminin: false, options: opt([["40x24", "40 × 24"], ["60x30", "60 × 30"]]), ecrire: fois },
      { attribut: "teinte", libelle: "Teinte", feminin: true, options: optRecommandee([["noir", "noire"], ["bleu-noir", "bleu-noir"]]), importance: "recommandee" },
    ],
    seuilRecommande: 2000,
    nom: (v) => `Ardoise fibres-ciment ${v("format")} · ${v("teinte")}`,
  },
  {
    type: "contre-liteau",
    libelle: "Contre-liteaux",
    lot: "couverture",
    unite: U.metre,
    conditionnements: [],
    caracteristiques: [
      { attribut: "format", libelle: "Section", feminin: true, options: opt([["27x40", "27 × 40"], ["18x40", "18 × 40"], ["38x38", "38 × 38"]]), ecrire: fois },
      { attribut: "essence", libelle: "Essence", feminin: true, options: optRecommandee([["sapin", "sapin"], ["epicea", "épicéa"], ["douglas", "douglas"], ["pin", "pin"]]), importance: "recommandee" },
    ],
    seuilRecommande: 600,
    nom: (v) => `Contre-liteaux ${v("format")} · ${v("essence")}`,
  },
  {
    type: "volige",
    libelle: "Voliges",
    lot: "couverture",
    unite: U.m2,
    conditionnements: [],
    caracteristiques: [
      { attribut: "format", libelle: "Section", feminin: true, options: opt([["18x200", "18 × 200"], ["18x150", "18 × 150"], ["22x200", "22 × 200"]]), ecrire: fois },
      { attribut: "essence", libelle: "Essence", feminin: true, options: optRecommandee([["sapin", "sapin"], ["epicea", "épicéa"], ["douglas", "douglas"], ["pin", "pin"]]), importance: "recommandee" },
    ],
    seuilRecommande: 100,
    nom: (v) => `Voliges ${v("format")} · ${v("essence")}`,
  },
  {
    type: "osb",
    libelle: "OSB",
    lot: "bois",
    unite: U.panneau,
    conditionnements: [],
    caracteristiques: [
      { attribut: "epaisseur", libelle: "Épaisseur", feminin: true, options: opt([["9", "9 mm"], ["12", "12 mm"], ["15", "15 mm"], ["18", "18 mm"], ["22", "22 mm"]]), ecrire: mm },
      { attribut: "format", libelle: "Format", feminin: false, options: opt([["250x125", "250 × 125"], ["250x67.5", "250 × 67,5"], ["244x122", "244 × 122"]]), ecrire: (v) => fois(v).replace(".", ",") },
    ],
    seuilRecommande: 40,
    nom: (v) => `OSB ${v("epaisseur")} · ${v("format")}`,
  },
  {
    type: "cable-r2v",
    libelle: "Câble R2V",
    lot: "electricite",
    unite: U.metre,
    conditionnements: [],
    caracteristiques: [{ attribut: "section", libelle: "Section", feminin: true, options: opt([["3g1.5", "3G1,5"], ["3g2.5", "3G2,5"], ["3g6", "3G6"], ["5g1.5", "5G1,5"], ["5g2.5", "5G2,5"], ["5g6", "5G6"]]), ecrire: (v) => v.toUpperCase().replace(".", ",") }],
    seuilRecommande: 1000,
    nom: (v) => `Câble R2V ${v("section")}`,
  },
  // LA PEINTURE (Greg, 16 novembre 2026 : « les produits peinture en achat groupé ») : les deux familles les plus
  // courantes du catalogue générique par attributs (`catalogue/donnees/peinture-attributs.ts`), décrites comme au comptoir,
  // sans marque : l'usage, le liant, la finition, la teinte. Rien d'autre que les valeurs du catalogue. La quantité se
  // compte en litres ; le pot (15 L proposé, celui du catalogue) se confirme ou se corrige, jamais garanti.
  {
    type: "peinture-murs",
    libelle: "Peinture murs et plafonds",
    lot: "peinture",
    unite: U.litre,
    conditionnements: [],
    caracteristiques: [
      { attribut: "liant", libelle: "Liant", feminin: false, options: opt([["acrylique", "acrylique"], ["alkyde", "alkyde en phase aqueuse"]]) },
      { attribut: "finition", libelle: "Finition", feminin: true, options: opt([["mat", "mat"], ["mat-profond", "mat profond"], ["velours", "velours"], ["satin", "satin"]]) },
      { attribut: "teinte", libelle: "Teinte", feminin: true, options: opt([["blanc", "blanc"], ["a-teinter", "à teinter"]]) },
    ],
    seuilRecommande: 150,
    nom: (v) => `Peinture murs et plafonds ${v("liant")} · ${v("finition")} · ${v("teinte")}`,
  },
  {
    type: "peinture-facade",
    libelle: "Peinture façade",
    lot: "peinture",
    unite: U.litre,
    conditionnements: [],
    caracteristiques: [
      { attribut: "liant", libelle: "Liant", feminin: false, options: opt([["acrylique", "acrylique"], ["pliolite", "pliolite"], ["siloxane", "siloxane"]]) },
      { attribut: "teinte", libelle: "Teinte", feminin: true, options: opt([["blanc", "blanc"], ["ton-pierre", "ton pierre"], ["a-teinter", "à teinter"]]) },
    ],
    seuilRecommande: 150,
    nom: (v) => `Peinture façade ${v("liant")} mat · ${v("teinte")}`,
  },
];

export const produitV1 = (type: string) => PRODUITS_V1.find((p) => p.type === type) ?? null;

/** Le libellé d'une valeur de caractéristique (option connue, sinon la valeur écrite mise en forme). */
function libelleValeur(c: CaracteristiqueV1, valeur: string): string {
  const o = c.options.find((x) => x.valeur === valeur);
  if (valeur === VALEUR_STANDARD) return `${c.libelle.toLowerCase()} standard fabricant`;
  if (valeur === VALEUR_A_PRECISER) return `${c.libelle.toLowerCase()} à préciser`;
  if (c.ecrire) return c.ecrire(valeur);
  return o?.libelle ?? valeur;
}

/** Le nom exact d'un produit précisé (« Ardoise naturelle 32 × 22 · Espagne · 1er choix · 5 mm »). */
export function nomProduitV1(type: string, attributs: Readonly<Record<string, string>>): string {
  const p = produitV1(type);
  if (!p) return type;
  return p.nom((a) => {
    const c = p.caracteristiques.find((x) => x.attribut === a)!;
    const v = attributs[a] || (c.importance === "recommandee" ? VALEUR_A_PRECISER : "");
    return v ? libelleValeur(c, v) : "…";
  });
}

const normaliserValeur = (v: string) => normalizeText(v).replace(/,/g, ".").replace(/\s+/g, "");

/**
 * La CLÉ d'un produit V1 : le type et ses caractéristiques indispensables, dans l'ordre, normalisées. Deux besoins ne
 * se regroupent que sur une clé IDENTIQUE ; une caractéristique manquante n'a pas de clé (null).
 */
export function cleProduitV1(type: string, attributs: Readonly<Record<string, string | undefined>>): string | null {
  const p = produitV1(type);
  if (!p) return null;
  const parts: string[] = [];
  for (const c of p.caracteristiques) {
    const v = attributs[c.attribut]?.trim() || (c.importance === "recommandee" ? VALEUR_A_PRECISER : "");
    if (!v) return null;
    parts.push(`${c.attribut}=${normaliserValeur(v)}`);
  }
  return `v1:${p.type}|${parts.join("|")}`;
}

/** Les caractéristiques indispensables qui manquent, dans l'ordre du produit. */
export function manquantesV1(type: string, attributs: Readonly<Record<string, string | undefined>>): CaracteristiqueV1[] {
  const p = produitV1(type);
  return p ? p.caracteristiques.filter((c) => c.importance !== "recommandee" && !attributs[c.attribut]?.trim()) : [];
}

/** Une caractéristique recommandée non dite vaut « À préciser » : l'article n'est jamais bloqué pour elle. */
export function completerV1(type: string, attributs: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const p = produitV1(type);
  const propres: Record<string, string> = {};
  for (const [k, v] of Object.entries(attributs)) if (v?.trim()) propres[k] = v.trim();
  if (p) for (const c of p.caracteristiques) if (c.importance === "recommandee" && !propres[c.attribut]) propres[c.attribut] = VALEUR_A_PRECISER;
  return propres;
}

/** Ce qui reste « à préciser » sur un produit publiable : à demander au plus tard avant la commande. */
export function aPreciserPlusTardV1(type: string, attributs: Readonly<Record<string, string | undefined>>): { attribut: string; libelle: string }[] {
  const p = produitV1(type);
  return p ? p.caracteristiques.filter((c) => c.importance === "recommandee" && (!attributs[c.attribut]?.trim() || attributs[c.attribut] === VALEUR_A_PRECISER)).map((c) => ({ attribut: c.attribut, libelle: c.libelle })) : [];
}

/** « À préciser : section et essence manquantes » ; « À préciser : épaisseur manquante ». */
export function phraseAPreciser(manquantes: readonly Pick<CaracteristiqueV1, "libelle" | "feminin">[]): string {
  if (manquantes.length === 0) return "";
  const noms = manquantes.map((m) => m.libelle.toLowerCase());
  const liste = noms.length === 1 ? noms[0]! : `${noms.slice(0, -1).join(", ")} et ${noms.at(-1)}`;
  const feminin = manquantes.every((m) => m.feminin);
  const accord = manquantes.length > 1 ? (feminin ? "manquantes" : "manquants") : feminin ? "manquante" : "manquant";
  return `À préciser : ${liste} ${accord}`;
}

const ESSENCES: readonly [RegExp, string][] = [
  [/\bsapin\b/, "sapin"],
  [/\bepicea\b/, "epicea"],
  [/\bdouglas\b/, "douglas"],
  [/\bpin\b/, "pin"],
];
const ISOLANTS: readonly [RegExp, string][] = [
  [/\blaines? (de )?verre\b/, "laine-de-verre"],
  [/\blaines? (de )?roche\b/, "laine-de-roche"],
  [/\blaines? (de )?bois\b/, "laine-de-bois"],
  [/\b(pir|polyurethane)\b/, "pir"],
];

/**
 * Ce que la V1 lit d'une ligne : le produit autorisé et ses caractéristiques écrites (même incomplètes), ou rien (famille
 * pas encore ouverte, accessoire, ligne ambiguë). Aucune caractéristique n'est inventée.
 */
export function lireProduitV1(designation: string): { type: string; attributs: Record<string, string> } | null {
  const t = texteDe(designation);
  // Le câble R2V : la seule famille électrique de la V1 (section « 3G2,5 »).
  if (/\b(cables?|r2v)\b/.test(t) && /\br2v\b/.test(t)) {
    const s = /\b([35]) ?g ?(\d{1,2}(?:[.,]\d)?)\b/.exec(t);
    return { type: "cable-r2v", attributs: s ? { section: `${s[1]}g${s[2]!.replace(",", ".")}` } : {} };
  }
  // La peinture : murs et plafonds, ou façade ; une laque, une peinture de sol ou une lasure ne sont pas encore ouvertes.
  if (/\bpeintures?\b/.test(t) && !/\b(laques?|sols?|fer|antirouille|toiture|lasures?|vernis)\b/.test(t)) {
    const dit = (paires: readonly (readonly [RegExp, string])[]) => paires.find(([re]) => re.test(t))?.[1];
    const teinte = dit([[/\bton pierre\b/, "ton-pierre"], [/\ba teinter\b/, "a-teinter"], [/\bblanc(he)?s?\b/, "blanc"]]);
    if (/\bfacades?\b/.test(t)) {
      const liant = dit([[/\bpliolite\b/, "pliolite"], [/\bsiloxane\b/, "siloxane"], [/\bacrylique\b/, "acrylique"]]);
      return { type: "peinture-facade", attributs: { ...(liant ? { liant } : {}), ...(teinte ? { teinte } : {}) } };
    }
    if (/\b(murs?|plafonds?)\b/.test(t) && !/\b(humides?|cuisine|salle)\b/.test(t)) {
      const liant = dit([[/\balkyde\b/, "alkyde"], [/\bacrylique\b/, "acrylique"]]);
      const finition = dit([[/\bmat profond\b/, "mat-profond"], [/\bvelours\b/, "velours"], [/\bsatin(e|ee)?\b/, "satin"], [/\bmat(e)?\b/, "mat"]]);
      return { type: "peinture-murs", attributs: { ...(liant ? { liant } : {}), ...(finition ? { finition } : {}), ...(teinte && teinte !== "ton-pierre" ? { teinte } : {}) } };
    }
    return null;
  }
  // Les contre-liteaux (sessions, 29 novembre 2026) : un article à part des liteaux, lu avant eux (« contre-liteaux 27x40 »).
  if (/\bcontre ?(liteaux?|lattes?|lattage)\b/.test(t)) {
    const f = /\b(\d{2}) ?[x×*] ?(\d{2})\b/.exec(t);
    const e = ESSENCES.find(([re]) => re.test(t))?.[1];
    return { type: "contre-liteau", attributs: { ...(f ? { format: `${f[1]}x${f[2]}` } : {}), ...(e ? { essence: e } : {}) } };
  }
  const lu = lireReference(designation);
  if (!lu.ok) return null;
  const p = produitV1(lu.type);
  if (!p) return null;
  const attributs: Record<string, string> = {};
  for (const c of p.caracteristiques) {
    const v = (lu.attributs as Record<string, string | undefined>)[c.attribut];
    if (v) attributs[c.attribut] = v;
  }
  if (p.type === "liteau" || p.type === "volige") {
    const e = ESSENCES.find(([re]) => re.test(t))?.[1];
    if (e) attributs.essence = e;
  }
  // L'ardoise « NF » (type Cupa) : une qualité à part du « 1er choix » (sessions, 29 novembre 2026).
  if (p.type === "ardoise" && !attributs.qualite && /\b(nf|cupa)\b/.test(t)) attributs.qualite = "nf";
  if (p.type === "ardoise-fibres-ciment") {
    const teinte = /\bbleu ?noire?s?\b/.test(t) ? "bleu-noir" : /\bnoire?s?\b/.test(t) ? "noir" : null;
    if (teinte) attributs.teinte = teinte;
  }
  if (p.type === "isolant") {
    const m = ISOLANTS.find(([re]) => re.test(t))?.[1];
    if (m) attributs.matiere = m;
  }
  return { type: p.type, attributs };
}

/* ------------------------------------------------------------------------------------------- les quantités */

const UNITES_LUES: readonly [RegExp, string][] = [
  [/^(u|un|unite|unites|pce|pces|piece|pieces|pc|pcs|ens)$/, "piece"],
  [/^(m|ml|metre|metres|m lineaire|metre lineaire|metres lineaires)$/, "m"],
  [/^(m2|metre carre|metres carres)$/, "m2"],
  [/^(rouleau|rouleaux|rlx|rlx\.|rl)$/, "rouleau"],
  [/^(panneau|panneaux|pnx|pnl)$/, "panneau"],
  [/^(palette|palettes|pal)$/, "palette"],
  [/^(couronne|couronnes|cour)$/, "couronne"],
  [/^(botte|bottes)$/, "botte"],
  [/^(paquet|paquets|pqt)$/, "paquet"],
  [/^(l|litre|litres)$/, "l"],
  [/^(pot|pots|seau|seaux|bidon|bidons)$/, "pot"],
];
/** Le code d'une unité écrite (« Palettes » → palette, « ml » → m, « m² » → m2) ; null si inconnue. */
export function codeUnite(unite: string): string | null {
  return lireUnite(unite)?.code ?? null;
}

/**
 * L'unité écrite et, si elle le dit, son contenu (« longueurs de 4 m » → longueur de 4 ; « couronnes de 100 m » →
 * couronne de 100). Ce contenu reste une proposition : l'artisan le confirme toujours.
 */
export function lireUnite(unite: string): { code: string; contenu: number | null } | null {
  const u = normalizeText(unite.replace(/m²/g, "m2")).replace(/\.$/, "").trim();
  const avec = /^(longueurs?|couronnes?|bottes?|rouleaux?|palettes?|pots?|seaux?|bidons?) de (\d+(?:[.,]\d+)?) ?(m|m2|ml|pieces?|u|l|litres?)?$/.exec(u);
  if (avec) {
    const code = UNITES_LUES.find(([re]) => re.test(avec[1]!))?.[1] ?? (avec[1]!.startsWith("longueur") ? "longueur" : null);
    return code ? { code, contenu: Number(avec[2]!.replace(",", ".")) } : null;
  }
  const code = UNITES_LUES.find(([re]) => re.test(u))?.[1] ?? (/^longueurs?$/.test(u) ? "longueur" : null);
  return code ? { code, contenu: null } : null;
}

/**
 * Une unité qui dit elle-même son contenu dans l'unité du produit (« longueurs de 4 m » pour une gouttière en mètres,
 * « pots de 15 L » pour une peinture en litres) : le contenu ÉCRIT, jamais une taille supposée par Mobiiz (Greg,
 * 30 novembre 2026). « palettes » seul, ou un contenu dans une autre unité, ne se convertit pas : null.
 */
export function contenuEcritDansLUnite(p: ProduitV1, unite: string): number | null {
  const u = normalizeText(unite.replace(/m²/g, "m2")).replace(/\.$/, "").trim();
  const avec = /^[a-z]+ de (\d+(?:[.,]\d+)?) ?([a-z0-9]+)$/.exec(u);
  if (!avec) return null;
  const contenu = Number(avec[1]!.replace(",", "."));
  return contenu > 0 && codeUnite(avec[2]!) === p.unite.code ? contenu : null;
}

/** L'unité écrite est-elle l'unité de référence du produit, un de ses conditionnements, ou aucune des deux ? */
export function uniteDuProduit(p: ProduitV1, unite: string): { sorte: "reference" } | { sorte: "conditionnement"; conditionnement: ConditionnementV1 } | null {
  const code = codeUnite(unite);
  if (!code) return null;
  if (code === p.unite.code) return { sorte: "reference" };
  const c = p.conditionnements.find((x) => x.unite.code === code);
  return c ? { sorte: "conditionnement", conditionnement: c } : null;
}

/** La quantité dans l'unité de référence du produit (un ancien besoin saisi en conditionnement : quantité × contenu). */
export const quantiteReference = (quantite: number, parUnite: number | null) => Math.round(quantite * (parUnite ?? 1) * 1000) / 1000;

const nf = (n: number, decimales = 0) => n.toLocaleString("fr-FR", { minimumFractionDigits: decimales, maximumFractionDigits: Math.max(decimales, 3) }).replace(/ | /g, " ");
const uniteEcrite = (u: Pick<UniteV1, "singulier" | "pluriel">, n: number) => (Math.abs(n) >= 2 ? u.pluriel : u.singulier);
export const quantiteLisible = (n: number, u: Pick<UniteV1, "singulier" | "pluriel">) => `${nf(n)} ${uniteEcrite(u, n)}`;

/** « 10 palettes = 4 800 pièces », ou « 40 m » sans conditionnement. */
export function quantiteAvecConversion(p: ProduitV1, quantite: number, conditionnement: { unite: string; parUnite: number } | null): string {
  if (!conditionnement) return quantiteLisible(quantite, p.unite);
  const c = p.conditionnements.find((x) => x.unite.code === conditionnement.unite);
  if (!c) return quantiteLisible(quantite, p.unite);
  return `${quantiteLisible(quantite, c.unite)} = ${quantiteLisible(quantiteReference(quantite, conditionnement.parUnite), p.unite)}`;
}

/* ------------------------------------------------------------------------- une ligne, un seul circuit */

export const CIRCUITS = ["libre", "surveillee", "demande_individuelle", "achat_groupe", "commandee"] as const;
export type CircuitLigne = (typeof CIRCUITS)[number];

export interface FaitsCircuit {
  demandeEnvoyee: boolean;
  commandee: boolean;
  enRecherche: boolean;
  /** Tenue par un achat groupé (ancien ou V1), besoin actif. */
  dansUnAchatGroupe: boolean;
}

/** Le circuit d'une ligne : une commande l'emporte, puis l'achat groupé, la demande individuelle, la surveillance. */
export function circuitDeLigne(f: FaitsCircuit): CircuitLigne {
  if (f.commandee) return "commandee";
  if (f.dansUnAchatGroupe) return "achat_groupe";
  if (f.demandeEnvoyee) return "demande_individuelle";
  if (f.enRecherche) return "surveillee";
  return "libre";
}

export type ActionCircuit = "rejoindre_achat_groupe" | "envoyer_demande_individuelle";
export type VerdictCircuit = { permis: true; arreterSurveillance?: boolean } | { permis: false; raison: CircuitLigne; message: string; /** Un « oui » de l'artisan suffit à lever ce refus. */ aConfirmer?: boolean };

/** La question posée avant de grouper un article déjà parti en demande de prix (Greg, 16 novembre 2026, mot pour mot). */
export const QUESTION_DEJA_ENVOYE = "Déjà envoyé à tes négoces. Tu veux quand même le mettre en achat groupé ?";

/**
 * Le tableau « Une ligne, un seul circuit » de la V5.2 : une ligne déjà dans un achat groupé n'en rejoint pas un second et
 * ne part pas en même temps en demande individuelle ; une ligne commandée n'a plus aucun autre circuit ; la surveillance
 * est une simple veille (elle s'arrête, expliquée, quand la ligne rejoint un achat groupé).
 * RÈGLE CHANGÉE (Greg, 16 novembre 2026) : avant, une ligne déjà envoyée aux négoces n'entrait jamais dans un achat groupé ;
 * maintenant, elle y entre si l'artisan le confirme (« Déjà envoyé à tes négoces. Tu veux quand même le mettre en achat
 * groupé ? »). Elle reste dans sa demande individuelle et s'ajoute simplement au besoin groupé.
 */
export function peutCircuit(f: FaitsCircuit, action: ActionCircuit, designation = "Cette ligne", o: { /** L'artisan a répondu « oui » à la question ci-dessus. */ dejaEnvoyeConfirme?: boolean } = {}): VerdictCircuit {
  const c = circuitDeLigne(f);
  const nom = `« ${designation} »`;
  if (c === "commandee") return { permis: false, raison: c, message: `${nom} est déjà commandée : plus aucun autre circuit.` };
  if (action === "rejoindre_achat_groupe") {
    if (c === "achat_groupe") return { permis: false, raison: c, message: `${nom} est déjà dans un achat groupé : une ligne ne rejoint qu'un seul achat groupé.` };
    if (c === "demande_individuelle") return o.dejaEnvoyeConfirme ? { permis: true } : { permis: false, raison: c, message: QUESTION_DEJA_ENVOYE, aConfirmer: true };
    return c === "surveillee" ? { permis: true, arreterSurveillance: true } : { permis: true };
  }
  if (c === "achat_groupe") return { permis: false, raison: c, message: `${nom} est dans un achat groupé : elle ne part pas en même temps en demande individuelle. Retire d'abord ton besoin de l'achat groupé.` };
  return { permis: true };
}

/* ---------------------------------------------------------------- le classement des lignes d'un quantitatif */

export type MentionLigneV1 = "recommande" | "compatible" | "a_preciser" | "demande_individuelle" | "deja_groupe" | "commandee" | "non_ouvert";

export const TEXTES_MENTION: Readonly<Record<MentionLigneV1, string>> = {
  recommande: "Recommandé pour un achat groupé",
  compatible: "Compatible avec un achat groupé",
  a_preciser: "À préciser",
  demande_individuelle: "Déjà envoyé à tes négoces",
  deja_groupe: "Déjà dans un achat groupé",
  commandee: "Déjà commandée",
  non_ouvert: "Pas encore ouvert aux achats groupés",
};

export interface LigneClasseeV1 {
  lot: LotV1;
  lotLu: LotV1;
  produit: { type: string; nom: string; cle: string | null; attributs: Record<string, string>; manquantes: { attribut: string; libelle: string }[]; /** Recommandé, pas encore dit : jamais bloquant. */ aPreciser: { attribut: string; libelle: string }[] } | null;
  /** La quantité comprise : dans l'unité de référence, ou un conditionnement (conversion à confirmer). Null : à préciser. */
  quantite: { valeur: number; unite: string; conditionnement: { unite: string; parDefaut: number | null } | null } | null;
  mention: MentionLigneV1;
  texte: string;
  pourquoi: string;
  selectionnable: boolean;
  /** La question à laquelle l'artisan doit répondre « oui » avant que la ligne ne se coche (déjà envoyée aux négoces). */
  confirmation?: string;
}

/**
 * Le classement d'une ligne pour « Depuis un quantitatif » : son lot (lu, ou corrigé par l'artisan), le produit V1 et ce
 * qu'il manque, la mention avec sa raison. Rien n'est coché d'office ; seules « Recommandé » et « Compatible » se cochent.
 */
export function classerLigneV1(l: { designation: string; quantite: number; unite: string; lotChoisi?: LotV1 | null; faits: FaitsCircuit }): LigneClasseeV1 {
  const lotLu = lotDeLaLigne(l.designation);
  const lot = l.lotChoisi ?? lotLu;
  const circuit = circuitDeLigne(l.faits);
  // Déjà envoyée aux négoces (16 novembre 2026) : quelle que soit sa mention, la question est posée avant de la cocher.
  const base = { lot, lotLu, ...(circuit === "demande_individuelle" ? { confirmation: QUESTION_DEJA_ENVOYE } : {}) };
  const lu = lireProduitV1(l.designation);
  const p = lu ? produitV1(lu.type) : null;
  const manquantes = p && lu ? manquantesV1(p.type, lu.attributs) : [];
  const attributs = p && lu ? (manquantes.length ? lu.attributs : completerV1(p.type, lu.attributs)) : {};
  const produit = p && lu ? { type: p.type, nom: nomProduitV1(p.type, attributs), cle: cleProduitV1(p.type, attributs), attributs, manquantes: manquantes.map((m) => ({ attribut: m.attribut, libelle: m.libelle })), aPreciser: aPreciserPlusTardV1(p.type, attributs) } : null;
  const u = p ? uniteDuProduit(p, l.unite) : null;
  const contenu = lireUnite(l.unite)?.contenu ?? null;
  const ecrit = p && !u ? contenuEcritDansLUnite(p, l.unite) : null;
  const quantite =
    p && u && l.quantite > 0
      ? { valeur: l.quantite, unite: codeUnite(l.unite)!, conditionnement: u.sorte === "conditionnement" ? { unite: u.conditionnement.unite.code, parDefaut: contenu ?? u.conditionnement.parDefaut } : null }
      : p && ecrit && l.quantite > 0
        ? { valeur: quantiteReference(l.quantite, ecrit), unite: p.unite.code, conditionnement: null }
        : null;
  const non = (mention: MentionLigneV1, pourquoi: string, texte = TEXTES_MENTION[mention]): LigneClasseeV1 => ({ ...base, produit, quantite, mention, texte, pourquoi, selectionnable: false });
  if (circuit === "commandee") return non("commandee", "Cette ligne est déjà commandée.");
  if (circuit === "achat_groupe") return non("deja_groupe", "Une ligne ne rejoint qu'un seul achat groupé.");
  if (!p || !produit) return non("non_ouvert", "Cette famille n'a pas encore ses caractéristiques indispensables définies : la ligne reste dans ton quantitatif.");
  if (manquantes.length) return non("a_preciser", "Tant qu'une caractéristique indispensable manque, le produit ne peut rejoindre aucun achat groupé.", phraseAPreciser(manquantes));
  if (!quantite) return non("a_preciser", `La quantité doit être en ${p.unite.pluriel}${p.conditionnements.length ? ` ou en ${p.conditionnements.map((c) => c.unite.pluriel).join(", ")}` : ""}.`, `À préciser : quantité en ${p.unite.pluriel}`);
  // Déjà envoyée aux négoces (16 novembre 2026) : elle se coche, après un « oui » à la question ; elle garde sa mention.
  if (circuit === "demande_individuelle")
    return { ...base, produit, quantite, mention: "demande_individuelle", texte: TEXTES_MENTION.demande_individuelle, pourquoi: "Elle reste dans ta demande de prix et s'ajoute simplement à ton besoin groupé.", selectionnable: true };
  const enReference = quantiteReference(quantite.valeur, quantite.conditionnement ? (quantite.conditionnement.parDefaut ?? 0) : 1);
  const recommande = enReference >= p.seuilRecommande;
  return {
    ...base,
    produit,
    quantite,
    mention: recommande ? "recommande" : "compatible",
    texte: TEXTES_MENTION[recommande ? "recommande" : "compatible"],
    pourquoi: recommande ? "Produit suffisamment précis et quantité adaptée à un regroupement." : "Produit précis, mais quantité modeste.",
    selectionnable: true,
  };
}

/* ------------------------------------------------------------------------------- le cycle de l'achat groupé */

export const ETATS_ACHAT_V1 = ["ouvert", "preparation", "consultation", "offre_verification", "offre_a_examiner", "renegociation", "annule"] as const;
export type EtatAchatV1 = (typeof ETATS_ACHAT_V1)[number];

/** « Offre acceptée » et le second tour sont des états FUTURS : absents de la table, donc impossibles à atteindre. */
const TRANSITIONS_ACHAT_V1: Readonly<Record<EtatAchatV1, readonly EtatAchatV1[]>> = {
  ouvert: ["preparation", "annule"],
  preparation: ["consultation", "annule"],
  consultation: ["offre_verification", "renegociation", "annule"],
  offre_verification: ["offre_a_examiner", "renegociation", "annule"],
  offre_a_examiner: ["renegociation", "annule"],
  renegociation: ["offre_verification", "annule"],
  annule: [],
};

export const ETATS_BESOIN_V1 = ["indicatif", "confirme", "reconfirme", "retire"] as const;
export type EtatBesoinV1 = (typeof ETATS_BESOIN_V1)[number];

const TRANSITIONS_BESOIN_V1: Readonly<Record<EtatBesoinV1, readonly EtatBesoinV1[]>> = {
  indicatif: ["confirme", "reconfirme", "retire"],
  confirme: ["reconfirme", "indicatif", "retire"],
  reconfirme: ["retire"],
  retire: [],
};

/** Une transition n'est permise que si elle est dans la table (le serveur refuse tout le reste). */
export function transitionV1(objet: "achat" | "besoin", de: string, vers: string): boolean {
  const table = (objet === "achat" ? TRANSITIONS_ACHAT_V1 : TRANSITIONS_BESOIN_V1) as Record<string, readonly string[]>;
  return (table[de] ?? []).includes(vers);
}

/** Les états où un besoin compte encore (il tient sa ligne de quantitatif). */
export const BESOIN_ACTIF_V1: readonly EtatBesoinV1[] = ["indicatif", "confirme", "reconfirme"];
/** Les états d'achat où la consultation est partie : le volume reconfirmé a été transmis aux négoces. */
export const ACHAT_TRANSMIS_V1: readonly EtatAchatV1[] = ["consultation", "offre_verification", "offre_a_examiner", "renegociation"];

export type ActionBesoinV1 = "modifier_quantite" | "modifier_date" | "retirer" | "reconfirmer" | "confirmer";
export type VerdictBesoinV1 = { permis: true; vers?: EtatBesoinV1; transmis: boolean } | { permis: false; raison: string; message: string };

/**
 * Ce que l'artisan peut faire de son besoin, selon l'état de l'achat et du besoin. Modifier ne retire jamais ; après la
 * consultation, la modification et le retrait sont transmis aux négoces concernés (`transmis`) ; une offre en cours ne
 * se modifie pas (l'offre est calculée sur la quantité) ; reconfirmer seulement pendant la préparation, avant l'heure.
 */
export function peutBesoinV1(a: { statut: EtatAchatV1; reconfirmerAvant: Date | null }, b: { statut: EtatBesoinV1 }, action: ActionBesoinV1, maintenant: Date): VerdictBesoinV1 {
  if (b.statut === "retire") return { permis: false, raison: "besoin_retire", message: "Ce besoin est retiré." };
  if (a.statut === "annule") return { permis: false, raison: "achat_annule", message: "Cet achat groupé est annulé." };
  const transmis = ACHAT_TRANSMIS_V1.includes(a.statut) && b.statut === "reconfirme";
  if (action === "retirer") return { permis: true, vers: "retire", transmis };
  if (action === "modifier_quantite" || action === "modifier_date") {
    if (a.statut === "ouvert" || a.statut === "preparation" || a.statut === "consultation") return { permis: true, transmis };
    return { permis: false, raison: "offre_en_cours", message: "Une offre est en cours sur ta quantité : tu pourras la refuser, mais plus la modifier ici." };
  }
  const avantHeure = !a.reconfirmerAvant || maintenant < a.reconfirmerAvant;
  if (action === "reconfirmer") {
    if (a.statut !== "preparation") return { permis: false, raison: "pas_en_preparation", message: "La reconfirmation n'est demandée que pendant la préparation de la consultation." };
    if (!avantHeure) return { permis: false, raison: "trop_tard", message: "Le délai de reconfirmation est passé : ton besoin reste indicatif pour cette consultation." };
    if (b.statut === "reconfirme") return { permis: true, vers: "reconfirme", transmis: false };
    return { permis: true, vers: "reconfirme", transmis: false };
  }
  // confirmer (un besoin indicatif)
  if (b.statut !== "indicatif") return { permis: false, raison: "deja_confirme", message: "Ce besoin est déjà confirmé." };
  if (a.statut === "ouvert") return { permis: true, vers: "confirme", transmis: false };
  if (a.statut === "preparation" && avantHeure) return { permis: true, vers: "reconfirme", transmis: false };
  return { permis: false, raison: "consultation_partie", message: "La consultation est partie : ton besoin reste indicatif et n'est pas transmis aux négoces." };
}

/** À la clôture des reconfirmations : un besoin confirmé mais pas reconfirmé devient indicatif (jamais transmis). */
export const apresCloture = (statut: EtatBesoinV1): EtatBesoinV1 => (statut === "confirme" ? "indicatif" : statut);

/* -------------------------------------------------------------------------------------- statuts affichés */

export type CodeStatutV1 =
  | "besoin_indicatif"
  | "besoin_confirme"
  | "preparation"
  | "consultation_envoyee"
  | "offre_verification"
  | "offre_a_examiner"
  | "renegociation"
  | "achat_annule"
  | "besoin_retire";

/** Les textes EXACTS du tableau final des statuts (V5.2). « Offre acceptée » n'en fait pas partie en V1. */
export const LIBELLES_STATUT_V1: Readonly<Record<CodeStatutV1, string>> = {
  besoin_indicatif: "Besoin indicatif",
  besoin_confirme: "Besoin confirmé",
  preparation: "Préparation de la consultation",
  consultation_envoyee: "Consultation envoyée",
  offre_verification: "Offre reçue — vérification en cours",
  offre_a_examiner: "Offre à examiner",
  renegociation: "Renégociation nécessaire",
  achat_annule: "Achat groupé annulé",
  besoin_retire: "Besoin retiré",
};

export function statutAfficheV1(a: { statut: EtatAchatV1 }, b: { statut: EtatBesoinV1 }): CodeStatutV1 {
  if (b.statut === "retire") return "besoin_retire";
  if (a.statut === "annule") return "achat_annule";
  if (b.statut === "indicatif") return "besoin_indicatif";
  switch (a.statut) {
    case "ouvert":
      return "besoin_confirme";
    case "preparation":
      return "preparation";
    case "consultation":
      return "consultation_envoyee";
    case "offre_verification":
      return "offre_verification";
    case "offre_a_examiner":
      return "offre_a_examiner";
    default:
      return "renegociation";
  }
}

/* -------------------------------------------------------------------------------------------- les volumes */

// RÈGLE CHANGÉE (Greg, 16 novembre 2026) : tant qu'il y a moins de 3 entreprises, « En cours de regroupement » à la
// place du volume (à une ou deux, le total laisserait deviner la quantité de l'autre). Avant (15 novembre) : dès la
// première publication ; avant encore : 5 entreprises. Le nombre d'entreprises se voit toujours, jamais leurs noms (28 novembre 2026).
export const SEUIL_ENTREPRISES_VOLUMES = 3;
export const PHRASE_REGROUPEMENT = "En cours de regroupement";

/**
 * QUI PARTICIPE : ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : le 16 novembre, les noms se voyaient, sauf
 * case « rester anonyme », retirée). Entre artisans, jamais un nom d'entreprise : le volume total, le nombre d'artisans et
 * la zone. Seul l'admin voit qui participe.
 */

export interface VolumesV1 {
  entreprises: number;
  /** Besoins confirmés (confirmés + reconfirmés), unité de référence. */
  confirmes: number;
  /** Confirmés pour la consultation (reconfirmés) : le seul volume jamais transmis aux négoces. */
  reconfirmes: number;
  indicatifs: number;
  /** Ce qui est transmis aux négoces : le volume reconfirmé, une fois la consultation partie ; 0 avant. */
  transmis: number;
  visibles: boolean;
}

/** Les trois volumes d'un achat ; un besoin retiré sort des totaux. */
export function volumesV1(besoins: readonly { companyId: string; statut: EtatBesoinV1; quantite: number }[], achat: { statut: EtatAchatV1 }): VolumesV1 {
  const somme = (f: (s: EtatBesoinV1) => boolean) => Math.round(besoins.filter((b) => f(b.statut)).reduce((t, b) => t + b.quantite, 0) * 1000) / 1000;
  const entreprises = new Set(besoins.filter((b) => b.statut === "confirme" || b.statut === "reconfirme").map((b) => b.companyId)).size;
  const reconfirmes = somme((s) => s === "reconfirme");
  return {
    entreprises,
    confirmes: somme((s) => s === "confirme" || s === "reconfirme"),
    reconfirmes,
    indicatifs: somme((s) => s === "indicatif"),
    transmis: ACHAT_TRANSMIS_V1.includes(achat.statut) ? reconfirmes : 0,
    visibles: entreprises >= SEUIL_ENTREPRISES_VOLUMES,
  };
}

/** Gardée pour les anciens écrans ; plus jamais affichée : les volumes se voient dès la première entreprise (lot H). */
export const PHRASE_SOUS_5 = "D'autres entreprises se positionnent. Les volumes seront visibles à partir de 5 entreprises.";

/** L'unité d'affichage d'un achat : son conditionnement confirmé (« palettes »), sinon l'unité de référence. */
export interface AffichageV1 {
  unite: Pick<UniteV1, "singulier" | "pluriel" | "feminin">;
  parUnite: number;
}

const enAffichage = (q: number, aff: AffichageV1) => Math.round((q / aff.parUnite) * 10) / 10;

/**
 * Les phrases des volumes, pour les autres entreprises : jamais une quantité individuelle, rien sous 5 entreprises.
 * Ouvert : « 86 palettes de besoins confirmés par 12 entreprises » + « À reconfirmer avant consultation » ; puis
 * « 86 palettes confirmées pour la consultation » ; en second, « 34 palettes supplémentaires encore indicatives ».
 */
export function phrasesVolumesV1(v: VolumesV1, achat: { statut: EtatAchatV1 }, aff: AffichageV1): { principale: string; sous: string | null; indicatif: string | null } {
  if (v.entreprises === 0) return { principale: "Aucune quantité confirmée pour le moment.", sous: null, indicatif: null };
  // Moins de 3 entreprises : jamais un volume (ni confirmé, ni indicatif), il laisserait deviner la quantité d'une autre.
  if (!v.visibles) return { principale: PHRASE_REGROUPEMENT, sous: `${v.entreprises} entreprise${v.entreprises > 1 ? "s" : ""} pour l'instant. Le volume s'affiche à partir de ${SEUIL_ENTREPRISES_VOLUMES}.`, indicatif: null };
  const q = (n: number) => `${nf(enAffichage(n, aff))} ${uniteEcrite(aff.unite, enAffichage(n, aff))}`;
  const e = aff.unite.feminin ? "es" : "s";
  const indicatif = v.indicatifs > 0 ? `${q(v.indicatifs)} supplémentaire${enAffichage(v.indicatifs, aff) >= 2 ? "s" : ""} encore indicati${aff.unite.feminin ? "ve" : "f"}${enAffichage(v.indicatifs, aff) >= 2 ? "s" : ""}` : null;
  if (achat.statut === "ouvert" || achat.statut === "preparation")
    return { principale: `${q(v.confirmes)} de besoins confirmés par ${v.entreprises} entreprise${v.entreprises > 1 ? "s" : ""}`, sous: "À reconfirmer avant consultation", indicatif };
  return { principale: `${q(v.reconfirmes)} confirmé${e} pour la consultation`, sous: null, indicatif };
}

/* ------------------------------------------------------------------------------------ la compatibilité */

/** L'écart de date toléré entre un besoin et la date de l'achat groupé. */
export const TOLERANCE_DATE_JOURS = 14;
/**
 * Le délai minimal entre aujourd'hui et la date de besoin pour ouvrir un achat. RÈGLE CHANGÉE (Greg, 15 novembre 2026,
 * lot E) : avant, 21 jours fixes ; maintenant 7 jours, le temps réel du circuit : 3 jours ouverts aux autres entreprises,
 * 1 jour pour reconfirmer (`PREPARATION_HEURES.min`), puis la consultation des négoces et l'offre. En dessous de
 * `DELAI_CONSEILLE_JOURS`, la demande est dite « urgente », sans promesse.
 */
export const DELAI_MIN_JOURS = 7;
export const DELAI_CONSEILLE_JOURS = 21;
/** L'achat reste ouvert jusqu'à 18 jours avant la date de besoin (le 2 janvier pour un besoin du 20 janvier) ; pour une date plus proche, 3 jours. */
export const OUVERT_AVANT_BESOIN_JOURS = 18;
export const OUVERT_MIN_JOURS = 3;
export const PHRASE_BESOIN_URGENT = "Date proche : les autres entreprises auront peu de temps pour te rejoindre, et une offre n'est pas garantie.";
/** La date de besoin est-elle proche (moins de 21 jours) ? L'achat s'ouvre quand même. */
export const besoinUrgentV1 = (dateBesoin: Date, maintenant: Date) => jour(dateBesoin) - jour(maintenant) < DELAI_CONSEILLE_JOURS;

const JOUR = 86_400_000;
const jour = (d: Date) => Math.floor(d.getTime() / JOUR);

export type DifferenceV1 = "produit" | "zone" | "reception" | "date" | "ferme";
export const RAISONS_NE_CONVIENT_PAS = [
  { id: "date", libelle: "Ma date de besoin est différente" },
  { id: "reception", libelle: "Livraison ou retrait différent" },
  { id: "produit", libelle: "Une caractéristique du produit est différente" },
] as const;
export const PHRASE_BESOIN_IDENTIQUE = "Ce besoin est identique : rejoins cet achat groupé pour ne pas diviser les volumes.";

/** Les différences RÉELLES entre un besoin et un achat ; vide = compatible (il faut le rejoindre, jamais en ouvrir un second). */
export function differencesV1(
  achat: { cle: string; departement: string; reception: string; dateBesoin: Date; statut: EtatAchatV1; ouvertJusquau: Date },
  besoin: { cle: string; departement: string; reception: string; dateBesoin: Date },
  maintenant: Date,
): DifferenceV1[] {
  const d: DifferenceV1[] = [];
  if (achat.cle !== besoin.cle) d.push("produit");
  if (achat.departement !== besoin.departement) d.push("zone");
  if (achat.reception !== besoin.reception) d.push("reception");
  if (Math.abs(jour(achat.dateBesoin) - jour(besoin.dateBesoin)) > TOLERANCE_DATE_JOURS) d.push("date");
  if (achat.statut !== "ouvert" || achat.ouvertJusquau <= maintenant) d.push("ferme");
  return d;
}

/** Jusqu'à quand un nouvel achat reste ouvert, ou la raison du refus (date trop proche). */
export function ouvertureV1(dateBesoin: Date, maintenant: Date): { ok: true; ouvertJusquau: Date } | { ok: false; message: string } {
  const delai = jour(dateBesoin) - jour(maintenant);
  if (delai < DELAI_MIN_JOURS)
    return { ok: false, message: `Pour un achat groupé, choisis une date de besoin au moins ${DELAI_MIN_JOURS} jours après aujourd'hui : il faut le temps de consulter les négoces.` };
  // 18 h, heure de Paris (17 h UTC en hiver), 18 jours avant la date de besoin ; pour une date proche, 3 jours ouverts.
  const avant = Math.min(OUVERT_AVANT_BESOIN_JOURS, delai - OUVERT_MIN_JOURS);
  const fin = new Date((jour(dateBesoin) - avant) * JOUR + 17 * 3_600_000);
  return { ok: true, ouvertJusquau: fin };
}

/* ---------------------------------------------------------------------- la préparation de la consultation */

export const PREPARATION_HEURES = { defaut: 72, min: 24, max: 120 } as const;
export const RAPPEL_AVANT_HEURES = 24;

export function preparationV1(maintenant: Date, heures: number = PREPARATION_HEURES.defaut): { ok: true; reconfirmerAvant: Date; rappelLe: Date } | { ok: false; message: string } {
  if (!Number.isFinite(heures) || heures < PREPARATION_HEURES.min || heures > PREPARATION_HEURES.max)
    return { ok: false, message: `La préparation dure de ${PREPARATION_HEURES.min} heures à ${PREPARATION_HEURES.max / 24} jours.` };
  const reconfirmerAvant = new Date(maintenant.getTime() + heures * 3_600_000);
  return { ok: true, reconfirmerAvant, rappelLe: new Date(reconfirmerAvant.getTime() - RAPPEL_AVANT_HEURES * 3_600_000) };
}

/* --------------------------------------------------------------------------------- modifier et retirer */

export const MOTIFS_V1 = [
  { id: "quantite", libelle: "Quantité modifiée", geste: "modifier" },
  { id: "annule", libelle: "Besoin annulé", geste: "retirer" },
  { id: "autrement", libelle: "Achat réalisé autrement", geste: "retirer" },
  { id: "autre", libelle: "Autre", geste: "retirer" },
] as const;
export type MotifV1 = (typeof MOTIFS_V1)[number]["id"];
export const MOTIFS_RETRAIT_V1 = MOTIFS_V1.filter((m) => m.geste === "retirer").map((m) => m.id);
export const PHRASE_MODIFICATION_TRANSMISE = "Les nouvelles informations seront transmises aux négoces concernés.";
export const PHRASE_RETRAIT_TRANSMIS = "Retirer ton besoin modifiera les volumes déjà transmis.";

/** Bêta : 3 retraits tardifs (après l'envoi de la consultation) → un rappel ; au-delà, une vérification manuelle ; jamais de suspension. */
export function suiviRetraitsTardifs(n: number): "aucun" | "rappel" | "verification_manuelle" {
  if (n > 3) return "verification_manuelle";
  return n === 3 ? "rappel" : "aucun";
}

/* ---------------------------------------------------------------------------------------- les phrases */

export const CASE_UNE_LIGNE = (dateLisible: string) =>
  `Je confirme que cette quantité correspond à un besoin réel de mon entreprise. Je la maintiendrai à jour jusqu'au ${dateLisible}. Ce n'est pas encore une commande : je pourrai accepter ou refuser l'offre finale.`;
export const CASE_PLUSIEURS_LIGNES =
  "Je confirme qu'il s'agit de besoins réels de mon entreprise. Ce n'est pas encore une commande : je pourrai accepter ou refuser séparément chaque offre finale.";
export const HABILITATIONS_V1 = [
  { id: "dirigeant", libelle: "Dirigeant" },
  { id: "autorise", libelle: "Autorisé à agir pour l'entreprise" },
] as const;
export type HabilitationV1 = (typeof HABILITATIONS_V1)[number]["id"];

/* -------------------------------------------------------------------------------------------- l'offre */

export interface OffreV1 {
  fournisseur: string | null;
  prixUnitaireHt: number | null;
  livraisonHt: number | null;
  tvaPct: number;
  delai: string | null;
  lieu: string | null;
  paiement: string | null;
  validite: string | null;
  annulation: string | null;
}
const CHAMPS_OFFRE: readonly [keyof OffreV1, string][] = [
  ["fournisseur", "fournisseur"],
  ["prixUnitaireHt", "prix unitaire"],
  ["livraisonHt", "frais de livraison"],
  ["delai", "délai"],
  ["lieu", "lieu de livraison ou de retrait"],
  ["paiement", "conditions de paiement"],
  ["validite", "validité"],
  ["annulation", "conditions d'annulation"],
];

/** Une offre complète a toutes ses informations obligatoires ; sinon « Offre reçue — vérification en cours ». */
export function manquesOffreV1(o: OffreV1): string[] {
  return CHAMPS_OFFRE.filter(([k]) => {
    const v = o[k];
    return v === null || v === undefined || (typeof v === "string" && !v.trim());
  }).map(([, l]) => l);
}

// Recette du 13 novembre 2026 (G7) : 7 × 1,275 fait 8,93 et non 8,92 (le calcul binaire donnait 8,9249999).
const centimes = (n: number) => Math.round(Number((n * 100).toPrecision(12))) / 100;
export const euros = (n: number) => `${nf(centimes(n), 2)} €`;

/** Le détail calculé pour UNE entreprise (sa quantité) : 4 800 × 0,98 € = 4 704,00 € + 45,00 € = 4 749,00 € HT. */
export function calculOffreV1(quantite: number, o: Pick<OffreV1, "prixUnitaireHt" | "livraisonHt" | "tvaPct">) {
  const prix = o.prixUnitaireHt ?? 0;
  const livraison = o.livraisonHt ?? 0;
  const produits = centimes(quantite * prix);
  const ht = centimes(produits + livraison);
  const tva = centimes((ht * o.tvaPct) / 100);
  const ttc = centimes(ht + tva);
  return {
    produits,
    ht,
    tva,
    ttc,
    lignes: [
      // Le prix unitaire s'écrit avec ses décimales (0,335 €), sinon « 3 × 0,34 = 1,01 » ne tombe pas juste.
      `${nf(quantite)} × ${nf(prix, 2)} € = ${euros(produits)}`,
      `${euros(produits)} + ${euros(livraison)} = ${euros(ht)} HT`,
      `TVA ${nf(o.tvaPct)} % ${euros(tva)}`,
      `${euros(ttc)} TTC`,
    ],
  };
}

/* ------------------------------------------------------------------------------------------- À faire */

export interface ActionAFaireV1 {
  cle: string;
  texte: string;
  href: string;
  avant: Date | null;
}

/** Les actions des achats groupés pour « À faire » (la source de référence ; l'e-mail ne fait que rappeler). */
export function actionsAFaireV1(besoins: readonly { id: string; nom: string; quantite: string; statut: EtatBesoinV1; achat: { statut: EtatAchatV1; reconfirmerAvant: Date | null; offreAvant: Date | null } }[], maintenant: Date): ActionAFaireV1[] {
  const out: ActionAFaireV1[] = [];
  for (const b of besoins) {
    const href = `/achats-groupes/besoins/${b.id}`;
    if (b.statut === "retire" || b.achat.statut === "annule") continue;
    if (b.achat.statut === "preparation" && (b.statut === "confirme" || b.statut === "indicatif") && (!b.achat.reconfirmerAvant || b.achat.reconfirmerAvant > maintenant))
      out.push({ cle: `ag-reconfirmer:${b.id}`, texte: `Reconfirme ta quantité : ${b.nom} · ${b.quantite}`, href, avant: b.achat.reconfirmerAvant });
    else if (b.achat.statut === "offre_a_examiner" && b.statut === "reconfirme") out.push({ cle: `ag-offre:${b.id}`, texte: `Offre à examiner : ${b.nom} · ${b.quantite}`, href, avant: b.achat.offreAvant });
    else if (b.achat.statut === "ouvert" && b.statut === "indicatif") out.push({ cle: `ag-confirmer:${b.id}`, texte: `Confirme ton besoin : ${b.nom} · ${b.quantite}`, href, avant: null });
  }
  return out.sort((x, y) => (x.avant?.getTime() ?? Infinity) - (y.avant?.getTime() ?? Infinity));
}
