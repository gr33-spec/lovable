import { MARGE, PIECE, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, RegleDeBesoin, Vente } from "../modele.js";
import { avecUnite, fr } from "../texte.js";

/**
 * PACK ISOLATION ET PLAQUISTE. Tout ce qui est compté vient de la géométrie et de ce que l'artisan a dit :
 * - plaques posées debout : une largeur de 1,20 m (format de vente courant, `referentiels/metiers/platrerie.md` S1) ;
 *   le nombre de plaques d'un mur = sa longueur ÷ 1,20 m, par face ; au plafond, surface ÷ surface d'une plaque ;
 * - rails, lisses, cornières et fourrures de plafond en barres de 3 m (même fiche, S3 et S8) ;
 * - montants et fourrures verticales : un tous les « entraxe » DIT par l'artisan, plus un par pan ;
 * - isolants, pare-vapeur : la surface dite ; le rouleau ou le sac change d'un produit à l'autre, donc il n'est compté
 *   que si l'artisan dit ce qu'il couvre, sinon la ligne part au m², « conditionnement à préciser avec ton négoce ».
 * Rien d'autre n'est compté (vis, bande, enduit, mortier adhésif, appuis, éclisses) : c'est rappelé.
 * Aucune marque, aucune norme : l'entraxe, l'épaisseur et la résistance sont ceux que l'artisan dit.
 */

const M2: Vente = vente(1, "m²", "m²");
const BARRE_3M: Vente = vente(3, "barre de 3 m", "barres de 3 m");
const PLAQUE: Vente = vente(1, "plaque", "plaques");
const LARGEUR_PLAQUE = 1.2;

/** 2.5 → « 2,50 ». */
const m2d = (n: number): string => n.toFixed(2).replace(".", ",");
const arrondiSup = (x: number): number => Math.ceil(x - 1e-9);
const nombre = (d: Donnees, cle: string): number | undefined => (typeof d[cle] === "number" ? (d[cle] as number) : undefined);

// ───────────────────────────── Champs communs ─────────────────────────────

const HAUTEUR = (quoi: string): ChampDeFiche =>
  nb("hauteur", "Hauteur sous plafond", `Quelle hauteur sous plafond pour ${quoi}, en mètres ?`, "m", { mots: ["hauteur", "de haut", "hauteur sous plafond", "sous plafond"], min: 1.8, max: 3.5 });

const PANS = (quoi: string): ChampDeFiche =>
  nb("pans", "Nombre de pans", `${quoi} en combien de pans séparés (1 si c'est un seul mur droit) ?`, "u", { mots: ["pan", "mur", "troncon", "partie"], min: 1, max: 30 });

const ENTRAXE_VERTICAL = (quoi: string): ChampDeFiche =>
  nb("entraxe", `Entraxe des ${quoi}`, `Tes ${quoi}, tu les mets à quel entraxe, en cm : 40 ou 60 ?`, "cm", { mots: ["entraxe", "tous les", "d axe"], min: 30, max: 60 });

const EPAISSEUR_PLAQUE = ch("epaisseur_plaque", "Épaisseur de plaque", "Quelle épaisseur de plaque : BA13, BA15 ou BA18 ?", [
  ["ba13", "BA13", "ba13", "ba 13"],
  ["ba15", "BA15", "ba15", "ba 15"],
  ["ba18", "BA18", "ba18", "ba 18"],
], { facultatif: true });

const TYPE_PLAQUE = ch("type_plaque", "Type de plaque", "Quel type de plaque : standard, hydrofuge, feu ou phonique ?", [
  ["standard", "Standard", "standard", "normale", "classique"],
  ["hydrofuge", "Hydrofuge", "hydrofuge", "verte"],
  ["feu", "Feu", "plaque feu", "coupe feu", "rose"],
  ["phonique", "Phonique", "phonique", "acoustique", "bleue"],
], { facultatif: true });

const LONGUEUR_PLAQUE = ch("longueur_plaque", "Longueur des plaques", "Tu prends des plaques de quelle longueur ?", [
  ["2.5", "2,50 m", "placo de 2,50", "plaque de 2,50", "plaque de 250", "plaque de 2m50", "platre de 2,50", "ba13 de 2,50"],
  ["2.6", "2,60 m", "placo de 2,60", "plaque de 2,60", "plaque de 260", "plaque de 2m60", "platre de 2,60", "ba13 de 2,60"],
  ["2.8", "2,80 m", "placo de 2,80", "plaque de 2,80", "plaque de 280", "plaque de 2m80", "platre de 2,80", "ba13 de 2,80"],
  ["3", "3,00 m", "placo de 3 m", "plaque de 3 m", "plaque de 3,00", "plaque de 300", "platre de 3 m", "ba13 de 3 m"],
], { facultatif: true });

const PAREMENT = ch("parement", "Nombre de plaques par face", "Une plaque par face, ou deux (double peau) ?", [
  ["simple", "Une plaque par face", "simple peau", "une plaque par face", "une peau"],
  ["double", "Deux plaques par face", "double peau", "deux plaques par face", "2 plaques par face", "deux peaux", "2 peaux", "doublee"],
], { facultatif: true });

const LARGEUR_OSSATURE = ch("largeur", "Largeur de l'ossature", "Rails et montants de quelle largeur : 48, 70 ou 90 mm ?", [
  ["48", "48 mm", "en 48", "de 48", "m48", "r48", "72/48", "72 48"],
  ["70", "70 mm", "en 70", "de 70", "m70", "r70", "98/70", "98 70"],
  ["90", "90 mm", "en 90", "de 90", "m90", "r90", "120/90", "120 90"],
]);

const MATIERE_ISOLANT = ch("matiere", "Isolant", "Quel isolant : laine de verre, laine de roche, ouate ou fibre de bois ?", [
  ["verre", "Laine de verre", "laine de verre", "verre"],
  ["roche", "Laine de roche", "laine de roche", "roche"],
  ["ouate", "Ouate de cellulose", "ouate de cellulose", "cellulose"],
  ["bois", "Fibre de bois", "fibre de bois", "laine de bois"],
]);

/** Ce que couvre un rouleau (ou un paquet) : écrit sur l'étiquette, jamais supposé. Jamais demandé. */
const ROULEAU = (quoi: string): ChampDeFiche =>
  nb("rouleau", `Surface d'un ${quoi}`, `Un ${quoi} couvre combien, en m² ?`, "m2", { mots: ["par rouleau", "le rouleau", "rouleau de", "rouleaux de", "par paquet", "le paquet", "paquet de", "par colis", "colis de"], min: 1, max: 100, facultatif: true });

// ───────────────────────────── Plaques ─────────────────────────────

const longueurDite = (d: Donnees): number | undefined => (typeof d.longueur_plaque === "string" ? Number(d.longueur_plaque) : undefined);

/** Plaques posées debout, d'un seul tenant : jusqu'à 3 m de haut, et jamais avec une plaque dite plus courte que le mur. */
const debout = (d: Donnees): boolean => {
  const h = nombre(d, "hauteur");
  if (h === undefined) return true;
  const lp = longueurDite(d);
  return h <= 3 + 1e-9 && (lp === undefined || lp >= h - 0.011);
};

const quellePlaque = (champs: readonly ChampDeFiche[], d: Donnees): string => {
  const ep = choisi(champs, "epaisseur_plaque", d, "ba13").toUpperCase();
  const type = d.type_plaque === undefined || d.type_plaque === "standard" ? "" : ` ${choisi(champs, "type_plaque", d, "")}`;
  return `Plaque de plâtre ${ep}${type}`;
};
const clePlaque = (d: Donnees): string => `${d.epaisseur_plaque ?? "ba13"}-${d.type_plaque ?? "standard"}`;

/** La longueur de plaque d'un mur : celle que l'artisan dit ; sinon 2,50 m (le standard) quand le mur fait 2,50 m au plus. */
const longueurPourMur = (d: Donnees): number | undefined => {
  const h = nombre(d, "hauteur");
  return longueurDite(d) ?? (h !== undefined && h <= 2.5 + 1e-9 ? 2.5 : undefined);
};
const formatPourMur = (d: Donnees): string => {
  const lp = longueurPourMur(d);
  const h = nombre(d, "hauteur");
  if (lp !== undefined) return `1,20 × ${m2d(lp)} m`;
  return h === undefined ? "largeur 1,20 m, longueur à préciser" : `largeur 1,20 m, pour une hauteur de ${m2d(h)} m`;
};

const peaux = (d: Donnees): number => (d.parement === "double" ? 2 : 1);

/** Les plaques d'un mur (cloison : 2 faces ; doublage : 1 face). Les mêmes plaques de deux ouvrages s'additionnent. */
function plaquesDeMur(champs: readonly ChampDeFiche[], faces: number, si: (d: Donnees) => boolean): RegleDeBesoin[] {
  const combien = (d: Donnees): string => `${faces} face${faces > 1 ? "s" : ""}${peaux(d) > 1 ? " × 2 plaques par face" : ""}`;
  return [
    {
      cle: (d) => `plaque-${clePlaque(d)}-${longueurPourMur(d) ?? `h${d.hauteur ?? "?"}`}`,
      designation: (d) => `${quellePlaque(champs, d)}, ${formatPourMur(d)}`,
      si: (d) => si(d) && debout(d),
      depend: ["longueur", "hauteur"],
      // Plaques debout, 1,20 m de large : la longueur du mur ÷ 1,20 m, par face.
      besoin: (v, d) => (faces * peaux(d) * v.longueur!) / LARGEUR_PLAQUE,
      detail: (v, d) => `${combien(d)} × ${fr(v.longueur!)} m de mur ÷ 1,20 m de large`,
      unite: "plaques",
      perte: marge,
      vente: PLAQUE,
      aPreciser: (d) => (longueurPourMur(d) === undefined ? "longueur des plaques" : undefined),
    },
    {
      cle: (d) => `plaque-m2-${clePlaque(d)}`,
      designation: (d) => quellePlaque(champs, d),
      si: (d) => si(d) && !debout(d),
      depend: ["longueur", "hauteur"],
      besoin: (v, d) => faces * peaux(d) * v.longueur! * v.hauteur!,
      detail: (v, d) => `${combien(d)} × ${fr(v.longueur!)} m × ${fr(v.hauteur!)} m de haut`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "format des plaques (mur de plus de 3 m de haut, ou plus haut que tes plaques)",
    },
  ];
}

/** Rails haut et bas : deux fois la longueur du mur, en barres de 3 m. */
const railsDe = (largeur: (d: Donnees) => string, si: (d: Donnees) => boolean): RegleDeBesoin => ({
  cle: (d) => `rail-${d.largeur ?? "?"}`,
  designation: (d) => `Rail métallique de ${largeur(d)}`,
  si,
  depend: ["longueur"],
  besoin: (v) => 2 * v.longueur!,
  detail: (v) => `haut et bas, 2 × ${fr(v.longueur!)} m`,
  unite: "m",
  perte: marge,
  vente: BARRE_3M,
});

const nbVerticaux = (v: Readonly<Record<string, number>>): number => arrondiSup(v.longueur! / (v.entraxe! / 100)) + v.pans!;
const detailVerticaux = (v: Readonly<Record<string, number>>): string =>
  `${fr(v.longueur!)} m ÷ ${fr(v.entraxe! / 100)} m d'entraxe, arrondi à ${arrondiSup(v.longueur! / (v.entraxe! / 100))}, + 1 par pan (${fr(v.pans!)})`;

const montantsDe = (largeur: (d: Donnees) => string, si: (d: Donnees) => boolean): RegleDeBesoin => ({
  cle: (d) => `montant-${d.largeur ?? "?"}-${d.hauteur ?? "?"}`,
  designation: (d) => `Montant métallique de ${largeur(d)}, ${nombre(d, "hauteur") === undefined ? "hauteur à préciser" : `pour une hauteur de ${m2d(d.hauteur as number)} m`}`,
  si,
  depend: ["longueur", "entraxe", "pans"],
  besoin: nbVerticaux,
  detail: detailVerticaux,
  unite: "u",
  vente: PIECE,
  aPreciser: "longueur des montants",
});

const RAPPEL_FINITIONS = "Vis, bande à joint et enduit : à voir avec ton négoce.";

// ───────────────────────────── Cloison ─────────────────────────────

const cloisonChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur de cloison", "Quelle longueur de cloison en tout, en mètres ?", "m", { mots: ["de long", "longueur", "cloison", "lineaire"], min: 0.5, max: 300 }),
  HAUTEUR("ta cloison"),
  LARGEUR_OSSATURE,
  ENTRAXE_VERTICAL("montants"),
  PANS("Ta cloison est"),
  ch("isolant", "Laine dans la cloison", "Tu mets de la laine dans la cloison ?", [
    ["oui", "Oui", "avec laine", "avec isolant", "avec de la laine", "avec de l isolant", "isolee"],
    ["non", "Non", "sans laine", "sans isolant", "non isolee", "pas de laine", "pas d isolant"],
  ], { facultatif: true }),
  PAREMENT,
  EPAISSEUR_PLAQUE,
  TYPE_PLAQUE,
  LONGUEUR_PLAQUE,
  MARGE,
];

const largeurCloison = (d: Donnees): string => choisi(cloisonChamps, "largeur", d, "largeur à préciser");

const cloison: OuvrageDePack = {
  id: "cloison",
  libelle: "Cloison sur ossature métallique",
  mots: ["cloison placo", "cloison en placo", "cloison de placo", "cloison plaque de platre", "cloison en plaque de platre", "cloison de plaque de platre", "cloison ba13", "cloison en ba13", "cloison sur ossature", "cloison sur rail", "cloison 72/48", "cloison 72 48", "cloison 98/70", "cloison de 72", "cloison distributive"],
  champs: cloisonChamps,
  besoins: [
    ...plaquesDeMur(cloisonChamps, 2, () => true),
    railsDe(largeurCloison, () => true),
    montantsDe(largeurCloison, () => true),
    {
      cle: (d) => `isolant-cloison-${d.largeur ?? "?"}`,
      designation: (d) => `Isolant en laine pour cloison sur ossature de ${largeurCloison(d)}`,
      si: (d) => d.isolant === "oui",
      depend: ["longueur", "hauteur"],
      besoin: (v) => v.longueur! * v.hauteur!,
      detail: (v) => `${fr(v.longueur!)} m × ${fr(v.hauteur!)} m de haut`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "matière, épaisseur et conditionnement (rouleau ou panneau)",
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    RAPPEL_FINITIONS,
    d.isolant === undefined ? "Portes (montants en plus) et laine dans la cloison : non comptés, dis-le-moi ou vois avec ton négoce." : "Portes : montants en plus autour des huisseries, non comptés, à voir avec ton négoce.",
  ],
};

// ───────────────────────────── Doublage ─────────────────────────────

const doublageChamps: ChampDeFiche[] = [
  ch("pose", "Pose du doublage", "Ton doublage, tu le colles ou tu le montes sur ossature ?", [
    ["colle", "Collé", "colle", "a coller", "collage", "complexe de doublage", "plots de colle"],
    ["ossature", "Sur ossature", "sur ossature", "ossature", "sur rail", "sur montant", "sur fourrure", "visse", "contre cloison", "contre-cloison"],
  ]),
  nb("longueur", "Longueur de mur à doubler", "Quelle longueur de mur à doubler en tout, en mètres ?", "m", { mots: ["de long", "longueur", "de mur", "doublage", "lineaire"], min: 0.5, max: 300 }),
  HAUTEUR("ton doublage"),
  nb("epaisseur", "Épaisseur de l'isolant du complexe", "Quelle épaisseur d'isolant sur ton complexe de doublage, en mm ?", "mm", { mots: ["d isolant", "isolant", "epaisseur", "d epaisseur"], min: 20, max: 200, si: (d) => d.pose === "colle" }),
  ch("isolant_complexe", "Isolant du complexe", "Quel isolant sur ton complexe : polystyrène, laine ou polyuréthane ?", [
    ["polystyrene", "Polystyrène", "polystyrene", "poly"],
    ["laine", "Laine minérale", "laine", "laine de verre", "laine de roche"],
    ["polyurethane", "Polyuréthane", "polyurethane", "pu", "pur"],
  ], { facultatif: true, si: (d) => d.pose === "colle" }),
  ch("ossature", "Ossature du doublage", "Ton ossature : montants et rails de 48, ou fourrures et lisses ?", [
    ["montants", "Montants et rails de 48 mm", "montant", "rail", "en 48", "de 48", "m48"],
    ["fourrures", "Fourrures et lisses", "fourrure", "lisse", "appui"],
  ], { si: (d) => d.pose === "ossature" }),
  { ...ENTRAXE_VERTICAL("montants ou fourrures"), si: (d) => d.pose === "ossature" },
  { ...PANS("Ton doublage est"), si: (d) => d.pose === "ossature" },
  nb("isolant", "Épaisseur de laine derrière le doublage", "Quelle épaisseur de laine derrière ton doublage, en mm ?", "mm", { mots: ["de laine", "laine de", "d isolant", "isolant de"], min: 20, max: 300, facultatif: true, si: (d) => d.pose === "ossature" }),
  { ...EPAISSEUR_PLAQUE, si: (d) => d.pose !== "colle" },
  { ...TYPE_PLAQUE, si: (d) => d.pose !== "colle" },
  LONGUEUR_PLAQUE,
  MARGE,
];

const surOssature = (d: Donnees): boolean => d.pose === "ossature";
const complexe = (d: Donnees): string =>
  `Complexe de doublage à coller, plaque de plâtre + isolant ${d.isolant_complexe ? `${choisi(doublageChamps, "isolant_complexe", d, "")} ` : ""}${nombre(d, "epaisseur") === undefined ? "épaisseur à préciser" : `${fr(d.epaisseur as number)} mm`}`;
const cleComplexe = (d: Donnees): string => `${d.isolant_complexe ?? "?"}-${d.epaisseur ?? "?"}`;

const doublage: OuvrageDePack = {
  id: "doublage",
  libelle: "Doublage de mur",
  mots: ["doublage", "doublage colle", "doublage sur ossature", "doublage sur rail", "doublage sur fourrure", "complexe de doublage", "contre cloison", "contre-cloison"],
  champs: doublageChamps,
  besoins: [
    {
      cle: "doublage-a-preciser",
      designation: "Doublage de mur (collé ou sur ossature)",
      si: (d) => d.pose === undefined,
      depend: ["longueur", "hauteur"],
      besoin: (v) => v.longueur! * v.hauteur!,
      detail: (v) => `${fr(v.longueur!)} m de mur × ${fr(v.hauteur!)} m de haut`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "pose (collé ou sur ossature) et matériaux",
    },
    // Collé : des complexes de 1,20 m de large posés debout.
    {
      cle: (d) => `complexe-${cleComplexe(d)}-${longueurPourMur(d) ?? `h${d.hauteur ?? "?"}`}`,
      designation: (d) => `${complexe(d)}, ${formatPourMur(d)}`,
      si: (d) => d.pose === "colle" && debout(d),
      depend: ["longueur", "hauteur"],
      besoin: (v) => v.longueur! / LARGEUR_PLAQUE,
      detail: (v) => `${fr(v.longueur!)} m de mur ÷ 1,20 m de large`,
      unite: "panneaux",
      perte: marge,
      vente: vente(1, "panneau", "panneaux"),
      aPreciser: (d) => [d.isolant_complexe ? undefined : "nature de l'isolant", longueurPourMur(d) === undefined ? "longueur des panneaux" : undefined].filter(Boolean).join(", ") || undefined,
    },
    {
      cle: (d) => `complexe-m2-${cleComplexe(d)}`,
      designation: complexe,
      si: (d) => d.pose === "colle" && !debout(d),
      depend: ["longueur", "hauteur"],
      besoin: (v) => v.longueur! * v.hauteur!,
      detail: (v) => `${fr(v.longueur!)} m de mur × ${fr(v.hauteur!)} m de haut`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "format des panneaux (mur de plus de 3 m de haut, ou plus haut que tes panneaux)",
    },
    // Sur ossature : une face de plaques, des rails ou lisses haut et bas, un montant ou une fourrure par entraxe.
    ...plaquesDeMur(doublageChamps, 1, surOssature),
    { ...railsDe(() => "48 mm", (d) => surOssature(d) && d.ossature === "montants"), cle: "rail-48" },
    {
      ...montantsDe(() => "48 mm", (d) => surOssature(d) && d.ossature === "montants"),
      cle: (d) => `montant-48-${d.hauteur ?? "?"}`,
    },
    {
      cle: "lisse-fourrure",
      designation: "Lisse métallique pour fourrures (haut et bas)",
      si: (d) => surOssature(d) && d.ossature === "fourrures",
      depend: ["longueur"],
      besoin: (v) => 2 * v.longueur!,
      detail: (v) => `haut et bas, 2 × ${fr(v.longueur!)} m`,
      unite: "m",
      perte: marge,
      vente: BARRE_3M,
    },
    {
      cle: (d) => `fourrure-verticale-${d.hauteur ?? "?"}`,
      designation: (d) => `Fourrure métallique verticale, ${nombre(d, "hauteur") === undefined ? "hauteur à préciser" : `pour une hauteur de ${m2d(d.hauteur as number)} m`}`,
      si: (d) => surOssature(d) && d.ossature === "fourrures",
      depend: ["longueur", "entraxe", "pans"],
      besoin: nbVerticaux,
      detail: detailVerticaux,
      unite: "u",
      vente: PIECE,
      aPreciser: "longueur des fourrures",
    },
    {
      cle: "ossature-doublage-a-preciser",
      designation: "Ossature métallique du doublage (montants et rails, ou fourrures et lisses)",
      si: (d) => surOssature(d) && d.ossature === undefined,
      depend: ["longueur"],
      besoin: (v) => 2 * v.longueur!,
      detail: (v) => `haut et bas, 2 × ${fr(v.longueur!)} m`,
      unite: "m",
      perte: marge,
      vente: BARRE_3M,
      aPreciser: "type d'ossature, et les montants ou fourrures qui vont avec",
    },
    {
      cle: (d) => `isolant-doublage-${d.isolant ?? "?"}`,
      designation: (d) => `Isolant en laine derrière doublage, épaisseur ${fr(d.isolant as number)} mm`,
      si: (d) => surOssature(d) && typeof d.isolant === "number",
      depend: ["longueur", "hauteur"],
      besoin: (v) => v.longueur! * v.hauteur!,
      detail: (v) => `${fr(v.longueur!)} m de mur × ${fr(v.hauteur!)} m de haut`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "matière et conditionnement (rouleau ou panneau)",
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    d.pose === "colle" ? "Mortier adhésif, bande à joint et enduit : à voir avec ton négoce." : RAPPEL_FINITIONS,
    ...(d.pose === "ossature" ? [d.isolant === undefined ? "Laine derrière le doublage et appuis intermédiaires : non comptés, dis-le-moi ou vois avec ton négoce." : "Appuis intermédiaires des fourrures ou des montants : à voir avec ton négoce."] : []),
  ],
};

// ───────────────────────────── Plafond ─────────────────────────────

const plafondChamps: ChampDeFiche[] = [
  // Le sens des fourrures est dit par les deux mesures : aucune question de plus, et rien de supposé.
  nb("longueur", "Longueur dans le sens des fourrures", "Ton plafond fait combien dans le sens des fourrures, en mètres ?", "m", { mots: ["de long", "longueur", "sens des fourrures"], min: 0.5, max: 50 }),
  nb("largeur", "Largeur en travers des fourrures", "Et dans l'autre sens, en travers des fourrures, en mètres ?", "m", { mots: ["de large", "largeur", "en travers"], min: 0.5, max: 50 }),
  nb("entraxe", "Entraxe des fourrures", "Tes fourrures, tu les mets à quel entraxe, en cm : 50 ou 60 ?", "cm", { mots: ["entraxe", "tous les", "d axe"], min: 30, max: 60 }),
  nb("suspentes", "Écart entre suspentes", "Tu mets une suspente tous les combien, en cm ?", "cm", { mots: ["suspente tous les", "suspentes tous les", "entre suspentes"], min: 40, max: 150, facultatif: true }),
  ch("rive", "Cornière de rive", "Tu poses une cornière de rive en périphérie ?", [
    ["oui", "Oui", "avec corniere", "corniere de rive", "corniere peripherique", "corniere en peripherie"],
    ["non", "Non", "sans corniere de rive", "pas de corniere de rive", "sans corniere", "pas de corniere", "sans rive"],
  ], { facultatif: true }),
  EPAISSEUR_PLAQUE,
  TYPE_PLAQUE,
  LONGUEUR_PLAQUE,
  MARGE,
];

const lignesDeFourrures = (v: Readonly<Record<string, number>>): number => arrondiSup(v.largeur! / (v.entraxe! / 100)) + 1;
const longueurPlafond = (d: Donnees): number => longueurDite(d) ?? 2.5;

const plafond: OuvrageDePack = {
  id: "plafond",
  libelle: "Plafond sur fourrures",
  mots: ["plafond placo", "plafond en placo", "faux plafond placo", "faux plafond en placo", "plafond suspendu placo", "plafond suspendu en placo", "plafond sur fourrure", "plafond sur ossature", "plafond suspendu en plaque de platre", "plafond plaque de platre", "plafond en plaque de platre", "plafond ba13", "plafond en ba13", "faux plafond plaque de platre", "faux plafond en plaque de platre", "faux plafond ba13", "faux plafond en ba13", "faux plafond sur fourrure"],
  champs: plafondChamps,
  besoins: [
    {
      cle: (d) => `plaque-${clePlaque(d)}-${longueurPlafond(d)}`,
      designation: (d) => `${quellePlaque(plafondChamps, d)}, 1,20 × ${m2d(longueurPlafond(d))} m`,
      depend: ["longueur", "largeur"],
      // Au plafond les chutes se reprennent d'une rangée à l'autre : surface ÷ surface d'une plaque.
      besoin: (v, d) => (v.longueur! * v.largeur!) / (LARGEUR_PLAQUE * longueurPlafond(d)),
      detail: (v, d) => `${fr(v.longueur!)} m × ${fr(v.largeur!)} m ÷ ${fr(LARGEUR_PLAQUE * longueurPlafond(d))} m² par plaque`,
      unite: "plaques",
      perte: marge,
      vente: PLAQUE,
    },
    {
      cle: "fourrure-plafond",
      designation: "Fourrure métallique de plafond",
      depend: ["longueur", "largeur", "entraxe"],
      // Une ligne de fourrures par entraxe en travers, plus une en rive ; chaque ligne fait la longueur du plafond.
      besoin: (v) => lignesDeFourrures(v) * v.longueur!,
      detail: (v) => `${fr(v.largeur!)} m ÷ ${fr(v.entraxe! / 100)} m d'entraxe, arrondi à ${lignesDeFourrures(v) - 1}, + 1 : ${lignesDeFourrures(v)} lignes de ${fr(v.longueur!)} m`,
      unite: "m",
      perte: marge,
      vente: BARRE_3M,
    },
    {
      cle: "suspente-plafond",
      designation: "Suspente pour fourrure de plafond",
      depend: ["longueur", "largeur", "entraxe", "suspentes"],
      besoin: (v) => lignesDeFourrures(v) * (arrondiSup(v.longueur! / (v.suspentes! / 100)) + 1),
      detail: (v) => `${lignesDeFourrures(v)} lignes × (${fr(v.longueur!)} m ÷ ${fr(v.suspentes! / 100)} m, arrondi à ${arrondiSup(v.longueur! / (v.suspentes! / 100))}, + 1)`,
      unite: "u",
      vente: PIECE,
      aPreciser: "modèle selon ton support (bois, béton) et la hauteur à descendre",
    },
    {
      cle: "corniere-rive",
      designation: "Cornière de rive pour plafond",
      si: (d) => d.rive === "oui",
      depend: ["longueur", "largeur"],
      besoin: (v) => 2 * (v.longueur! + v.largeur!),
      detail: (v) => `le tour du plafond, 2 × (${fr(v.longueur!)} m + ${fr(v.largeur!)} m)`,
      unite: "m",
      perte: marge,
      vente: BARRE_3M,
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    "Vis, bande à joint, enduit et éclisses de fourrures : à voir avec ton négoce.",
    ...(d.rive === undefined ? ["Cornière de rive en périphérie : dis-le-moi si tu en poses."] : []),
  ],
};

// ───────────────────────────── Isolants ─────────────────────────────

const matiere = (champs: readonly ChampDeFiche[], d: Donnees): string => choisi(champs, "matiere", d, "matière à préciser");
const epaisseurLue = (x: number | string | undefined): string => (typeof x === "number" ? `${fr(x)} mm` : "à préciser");

/** Un isolant posé en rouleaux ou en panneaux : la surface dite, une ou deux couches ; en rouleaux seulement si l'artisan dit ce que couvre un rouleau. */
function couches(champs: readonly ChampDeFiche[], ou: string, si: (d: Donnees) => boolean): RegleDeBesoin[] {
  const regles = (cleEp: "epaisseur" | "epaisseur2", couche: string, quand: (d: Donnees) => boolean): RegleDeBesoin[] => {
    const nom = (d: Donnees): string => `Isolant ${matiere(champs, d)} pour ${ou}${couche}, épaisseur ${epaisseurLue(d[cleEp])}`;
    const cle = (d: Donnees): string => `isolant-${ou}-${d.matiere ?? "?"}-${d[cleEp] ?? "?"}`;
    const base = { depend: ["surface"], besoin: (v: Readonly<Record<string, number>>) => v.surface!, detail: (v: Readonly<Record<string, number>>) => `surface à isoler = ${avecUnite(v.surface!, "m2")}`, unite: "m2", perte: marge };
    return [
      {
        ...base,
        cle: (d) => `${cle(d)}-m2`,
        designation: nom,
        si: (d) => si(d) && quand(d) && nombre(d, "rouleau") === undefined,
        vente: M2,
        aPreciser: "résistance thermique (R) et conditionnement (surface d'un rouleau ou d'un paquet)",
      },
      {
        ...base,
        cle: (d) => `${cle(d)}-r${d.rouleau ?? "?"}`,
        designation: nom,
        si: (d) => si(d) && quand(d) && nombre(d, "rouleau") !== undefined,
        vente: (d) => vente(d.rouleau as number, `rouleau ou paquet de ${fr(d.rouleau as number)} m²`, `rouleaux ou paquets de ${fr(d.rouleau as number)} m²`),
        aPreciser: "résistance thermique (R)",
      },
    ];
  };
  return [...regles("epaisseur", "", () => true), ...regles("epaisseur2", ", deuxième couche", (d) => typeof d.epaisseur2 === "number")];
}

const EPAISSEUR_ISOLANT = (si?: (d: Donnees) => boolean): ChampDeFiche =>
  nb("epaisseur", "Épaisseur de l'isolant", "Quelle épaisseur d'isolant, en mm ?", "mm", { mots: ["epaisseur", "d epaisseur", "d epais", "isolant de", "laine de"], min: 40, max: 500, ...(si ? { si } : {}) });
const EPAISSEUR_2 = (si?: (d: Donnees) => boolean): ChampDeFiche =>
  nb("epaisseur2", "Épaisseur de la deuxième couche", "Quelle épaisseur pour la deuxième couche, en mm ?", "mm", { mots: ["deuxieme couche", "seconde couche", "couche croisee", "2e couche"], min: 40, max: 500, facultatif: true, ...(si ? { si } : {}) });

const enRouleaux = (d: Donnees): boolean => d.technique === "rouleaux";
const souffle = (d: Donnees): boolean => d.technique === "souffle";

const comblesChamps: ChampDeFiche[] = [
  nb("surface", "Surface des combles", "Quelle surface de combles à isoler, en m² ?", "m2", { mots: ["combles", "surface", "a isoler", "au sol"], min: 5, max: 1000 }),
  ch("technique", "Technique", "Tu isoles en rouleaux à dérouler, ou en soufflé ?", [
    ["rouleaux", "En rouleaux ou panneaux", "rouleau", "a derouler", "deroule", "panneau"],
    ["souffle", "Soufflé", "souffle", "soufflee", "soufflage", "a souffler", "en vrac"],
  ]),
  MATIERE_ISOLANT,
  EPAISSEUR_ISOLANT(enRouleaux),
  EPAISSEUR_2(enRouleaux),
  { ...ROULEAU("rouleau"), si: enRouleaux },
  nb("resistance", "Résistance thermique visée", "Tu vises quelle résistance thermique (le R) ?", "m².K/W", { mots: ["resistance thermique", "r"], min: 2, max: 15, si: souffle }),
  nb("sac", "Surface couverte par un sac", "Un sac couvre combien de m² à cette résistance (c'est écrit sur le sac) ?", "m2", { mots: ["par sac", "le sac", "sac couvre"], min: 0.5, max: 50, facultatif: true, si: souffle }),
  MARGE,
];

const soufflant = (d: Donnees): string => `Isolant ${matiere(comblesChamps, d)} à souffler pour combles perdus, résistance thermique ${nombre(d, "resistance") === undefined ? "à préciser" : `R = ${fr(d.resistance as number)}`}`;

const combles: OuvrageDePack = {
  id: "combles-perdus",
  libelle: "Isolation des combles perdus",
  mots: ["isolation des combles", "isolation de combles", "isolation combles", "isolation du comble", "combles perdus", "combles a isoler", "isoler des combles", "isoler les combles", "isoler mes combles", "soufflage"],
  champs: comblesChamps,
  besoins: [
    {
      cle: (d) => `isolant-combles-a-preciser-${d.matiere ?? "?"}`,
      designation: (d) => `Isolant ${matiere(comblesChamps, d)} pour combles perdus`,
      si: (d) => d.technique === undefined,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `surface à isoler = ${avecUnite(v.surface!, "m2")}`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "technique (rouleaux ou soufflé), épaisseur ou résistance thermique",
    },
    ...couches(comblesChamps, "combles perdus", enRouleaux),
    {
      cle: (d) => `souffle-${d.matiere ?? "?"}-${d.resistance ?? "?"}-m2`,
      designation: soufflant,
      si: (d) => souffle(d) && nombre(d, "sac") === undefined,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `surface à couvrir = ${avecUnite(v.surface!, "m2")}`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "nombre de sacs, selon la fiche du produit pour cette résistance",
    },
    {
      cle: (d) => `souffle-${d.matiere ?? "?"}-${d.resistance ?? "?"}-s${d.sac ?? "?"}`,
      designation: soufflant,
      si: (d) => souffle(d) && nombre(d, "sac") !== undefined,
      depend: ["surface", "sac"],
      besoin: (v) => v.surface! / v.sac!,
      detail: (v) => `${fr(v.surface!)} m² ÷ ${fr(v.sac!)} m² couverts par sac`,
      unite: "sacs",
      perte: marge,
      vente: vente(1, "sac", "sacs"),
      aPreciser: "poids du sac",
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    souffle(d) ? "Repères de hauteur, tour de trappe et protection des spots ou des conduits : à voir avec ton négoce." : "Pare-vapeur sous l'isolant : dis-le-moi si tu en poses.",
  ],
};

const rampantsChamps: ChampDeFiche[] = [
  nb("surface", "Surface des rampants", "Quelle surface de rampants à isoler, en m² ?", "m2", { mots: ["rampant", "surface", "a isoler", "sous toiture"], min: 2, max: 1000 }),
  MATIERE_ISOLANT,
  EPAISSEUR_ISOLANT(),
  EPAISSEUR_2(),
  ROULEAU("rouleau"),
  MARGE,
];

const rampants: OuvrageDePack = {
  id: "rampants",
  libelle: "Isolation des rampants",
  mots: ["isolation des rampants", "isolation de rampant", "isolation du rampant", "isolation rampant", "isolation sous rampant", "isolation en rampant", "isolation sous toiture", "isoler des rampants", "isoler les rampants", "rampants a isoler", "combles amenages"],
  champs: rampantsChamps,
  besoins: couches(rampantsChamps, "rampants", () => true),
  rappels: (d) => [...rappelMarge(d), "Suspentes et fourrures sous rampants : non comptées, à voir avec ton négoce.", "Pare-vapeur et plaques de finition : dis-le-moi si tu en poses."],
};

// ───────────────────────────── Pare-vapeur ─────────────────────────────

const pareVapeurChamps: ChampDeFiche[] = [
  nb("surface", "Surface à couvrir", "Quelle surface à couvrir en pare-vapeur, en m² ?", "m2", { mots: ["pare-vapeur", "frein-vapeur", "membrane", "surface", "a couvrir"], min: 2, max: 1000 }),
  ch("type", "Type de membrane", "Pare-vapeur classique, ou frein-vapeur ?", [
    ["pare-vapeur", "Pare-vapeur", "pare-vapeur"],
    ["frein-vapeur", "Frein-vapeur", "frein-vapeur", "hygroregulant", "hygrovariable"],
  ], { facultatif: true }),
  ROULEAU("rouleau"),
  MARGE,
];

const membrane = (d: Donnees): string => (d.type === "frein-vapeur" ? "Membrane frein-vapeur" : "Membrane pare-vapeur");

const pareVapeur: OuvrageDePack = {
  id: "pare-vapeur",
  libelle: "Pare-vapeur",
  mots: ["pare-vapeur", "frein-vapeur", "membrane d etancheite a l air"],
  champs: pareVapeurChamps,
  besoins: [
    {
      cle: (d) => `membrane-${d.type ?? "pare-vapeur"}-m2`,
      designation: membrane,
      si: (d) => nombre(d, "rouleau") === undefined,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `surface à couvrir = ${avecUnite(v.surface!, "m2")}`,
      unite: "m2",
      perte: marge,
      vente: M2,
      aPreciser: "conditionnement (surface d'un rouleau)",
    },
    {
      cle: (d) => `membrane-${d.type ?? "pare-vapeur"}-r${d.rouleau ?? "?"}`,
      designation: membrane,
      si: (d) => nombre(d, "rouleau") !== undefined,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `surface à couvrir = ${avecUnite(v.surface!, "m2")}`,
      unite: "m2",
      perte: marge,
      vente: (d) => vente(d.rouleau as number, `rouleau de ${fr(d.rouleau as number)} m²`, `rouleaux de ${fr(d.rouleau as number)} m²`),
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Recouvrements entre lés, adhésif et mastic du pare-vapeur : non comptés, à voir avec ton négoce."],
};

export const PACK_ISOLATION_PLAQUISTE: PackMetier = {
  id: "isolation-plaquiste",
  nom: "Isolation et plaquiste",
  version: 1,
  accueil: "Qu'est-ce que tu as à faire en plâtrerie ou en isolation ?",
  lexique: [
    { mot: "plaque de plâtre", formes: ["placoplatre", "placo platre", "plaquo", "placot", "plaque de placo", "plaques de placo", "plaque placo", "plaques placo"], sens: "plaque de plâtre cartonnée, vissée sur ossature ou collée" },
    { mot: "BA13", formes: ["ba 13", "b a 13", "ba treize", "béa 13"], sens: "plaque de plâtre à bords amincis, épaisseur 12,5 mm" },
    { mot: "hydrofuge", formes: ["hydro", "idro", "hydrofugée", "hydrofuges", "idrofuge"], sens: "plaque pour pièce humide" },
    { mot: "rail", formes: ["raille", "railles"], sens: "profilé horizontal, au sol et au plafond" },
    { mot: "montant", formes: ["montan", "montans"], sens: "profilé vertical de l'ossature" },
    { mot: "fourrure", formes: ["fourure", "fourures", "furrure", "f530", "f 530"], sens: "profilé d'ossature de plafond ou de doublage" },
    { mot: "suspente", formes: ["suspante", "suspantes", "suspende"], sens: "pièce qui porte la fourrure sous le plancher ou la charpente" },
    { mot: "entraxe", formes: ["entre axe", "entre axes", "entre-axe", "entraxes", "entrax"], sens: "distance d'axe en axe entre deux montants ou deux fourrures" },
    { mot: "doublage", formes: ["doublages", "doublag", "dooblage"], sens: "habillage isolant d'un mur, collé ou sur ossature" },
    { mot: "complexe de doublage", formes: ["placomur", "doublissimo", "complexe isolant", "panneau de doublage", "panneaux de doublage", "complexes de doublage"], sens: "plaque de plâtre et isolant collés en usine" },
    { mot: "cornière de rive", formes: ["cornieres de rive", "corniere rive", "corniere de rives"], sens: "profilé en périphérie du plafond" },
    { mot: "hauteur sous plafond", formes: ["hsp", "h s p", "hauteur sous plafon", "hauteur sous plafonds"], sens: "hauteur du sol fini au plafond" },
    { mot: "laine de verre", formes: ["ldv", "laine verre", "laine de vert", "laine de vers", "lene de verre"], sens: "isolant minéral en rouleaux, panneaux ou à souffler" },
    { mot: "laine de roche", formes: ["ldr", "laine roche", "laine de roches"], sens: "isolant minéral en rouleaux, panneaux ou à souffler" },
    { mot: "ouate de cellulose", formes: ["ouate", "ouatte", "ouatte de cellulose", "watt de cellulose", "ouate cellulose"], sens: "isolant en vrac à souffler" },
    { mot: "polystyrène", formes: ["pse", "polystirene", "polystyrene expanse", "polistyrene"], sens: "isolant des complexes de doublage" },
    { mot: "pare-vapeur", formes: ["pare vapeur", "parvapeur", "par vapeur", "part vapeur", "pare-vapeurs", "pare vapeurs"], sens: "membrane posée côté chaud de l'isolant" },
    { mot: "frein-vapeur", formes: ["frein vapeur", "freine vapeur", "frein-vapeurs", "frein vapeurs"], sens: "membrane qui laisse passer plus ou moins la vapeur" },
    { mot: "combles perdus", formes: ["comble perdu", "combles perdu", "comble perdus", "conbles perdus", "combles non amenages"], sens: "combles où l'on ne vit pas, isolés au sol" },
    { mot: "soufflage", formes: ["souflage", "soufflages", "isolation soufflee", "laine soufflee"], sens: "isolant en vrac projeté à la machine" },
    { mot: "rampant", formes: ["rempant", "rempants"], sens: "partie inclinée sous la toiture" },
    { mot: "épaisseur", formes: ["epaiseur", "epesseur", "epaisseure", "epaisseurs"], sens: "épaisseur de l'isolant ou de la plaque, en mm" },
    { mot: "résistance thermique", formes: ["r thermique", "resistance therm", "resistances thermiques"], sens: "le R de l'isolant : plus il est grand, plus ça isole" },
    { mot: "double peau", formes: ["double peaux", "doubles peaux", "double parement"], sens: "deux plaques par face" },
  ],
  ouvrages: [cloison, doublage, plafond, combles, rampants, pareVapeur],
  questionsTypes: [
    "Quelle longueur de cloison en tout, en mètres ?",
    "Quelle hauteur sous plafond ?",
    "Rails et montants de quelle largeur : 48, 70 ou 90 mm ?",
    "Tes montants, tu les mets à quel entraxe : 40 ou 60 ?",
    "Ton doublage, tu le colles ou tu le montes sur ossature ?",
    "Tes fourrures vont dans le sens de la longueur ou de la largeur ?",
    "Tu isoles en rouleaux à dérouler, ou en soufflé ?",
    "Quelle épaisseur d'isolant, en mm ?",
  ],
};
