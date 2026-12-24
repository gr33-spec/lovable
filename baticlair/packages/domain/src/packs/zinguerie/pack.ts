import { MARGE, PIECE, OUI_NON, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, RegleDeBesoin } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK ZINGUERIE. Sources des règles : celles déjà tranchées par Greg pour la couverture (CLAUDE.md : gouttières en
 * longueurs de 4 m, un crochet tous les 50 cm plus un en bout, tubes de descente en 2 m pour le zinc et 4 m pour le PVC,
 * 2 coudes par descente, un collier tous les 2 m plus un, pièces pliées en longueurs de 2 m ou feuilles 2 × 1 m).
 * Rien d'autre n'est compté : le reste est rappelé, « à préciser avec ton négoce ».
 */

const MATIERE = ch("matiere", "Matière", "En quelle matière : zinc, cuivre, PVC ou alu ?", [
  ["zinc", "Zinc", "zinc", "zn"],
  ["cuivre", "Cuivre", "cuivre"],
  ["pvc", "PVC", "pvc", "plastique"],
  ["alu", "Aluminium", "alu", "aluminium"],
]);

const METAL = ch("matiere", "Matière", "En quelle matière : zinc ou cuivre ?", [
  ["zinc", "Zinc", "zinc", "zn"],
  ["cuivre", "Cuivre", "cuivre"],
]);

const FORME = ch("forme", "Forme de la gouttière", "Quelle forme de gouttière ?", [
  ["demi-ronde", "Demi-ronde", "demi ronde", "demi-ronde", "ronde", "pendante"],
  ["carree", "Carrée", "carree", "corniche"],
  ["havraise", "Havraise", "havraise"],
  ["nantaise", "Nantaise", "nantaise"],
]);

const DEVELOPPE_G = ch("developpe", "Développé de la gouttière", "Quel développé : 16, 25, 33 ou 40 ?", [
  ["16", "16", "16", "de 16", "dev 16"],
  ["25", "25", "25", "de 25", "dev 25"],
  ["33", "33", "33", "de 33", "dev 33"],
  ["40", "40", "40", "de 40", "dev 40"],
]);

const gouttiereChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur de gouttière", "Quelle longueur de gouttière en tout, en mètres ?", "m", { mots: ["gouttiere", "longueur", "de long"], min: 1, max: 200 }),
  MATIERE,
  FORME,
  DEVELOPPE_G,
  nb("troncons", "Nombre de tronçons", "Ta gouttière est en combien de tronçons séparés (un par façade, en général) ?", "u", { mots: ["troncon", "facade", "pan", "cote"], min: 1, max: 20 }),
  nb("naissances", "Nombre de naissances", "Combien de naissances (une par descente) ?", "u", { mots: ["naissance", "descente"], min: 0, max: 20 }),
  nb("angles", "Nombre d'angles", "Combien d'angles sur la gouttière (0 s'il n'y en a pas) ?", "u", { mots: ["angle", "equerre"], min: 0, max: 20 }),
  MARGE,
];

const gout = (d: Donnees): string => `Gouttière ${choisi(gouttiereChamps, "forme", d, "forme à préciser")} ${choisi(gouttiereChamps, "matiere", d, "matière à préciser")}, développé ${choisi(gouttiereChamps, "developpe", d, "à préciser")}`;
const gk = (d: Donnees): string => `${d.matiere ?? "?"}-${d.forme ?? "?"}-${d.developpe ?? "?"}`;

const gouttiere: OuvrageDePack = {
  id: "gouttiere",
  libelle: "Gouttière",
  mots: ["gouttiere", "gouttiere pendante", "cheneau pendant"],
  champs: gouttiereChamps,
  besoins: [
    {
      cle: (d) => `gouttiere-${gk(d)}`,
      designation: gout,
      perte: marge,
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m de gouttière`,
      unite: "m",
      vente: vente(4, "longueur de 4 m", "longueurs de 4 m"),
    },
    {
      cle: (d) => `crochets-${gk(d)}`,
      designation: (d) => `Crochets pour ${gout(d).toLowerCase()}`,
      depend: ["longueur", "troncons"],
      // Un crochet tous les 50 cm, plus un en bout de chaque tronçon.
      besoin: (v) => Math.ceil(v.longueur! / 0.5 - 1e-9) + v.troncons!,
      detail: (v) => `${fr(v.longueur!)} m ÷ 0,50 m = ${Math.ceil(v.longueur! / 0.5 - 1e-9)}, + 1 en bout par tronçon (${fr(v.troncons!)})`,
      unite: "u",
      vente: PIECE,
      aPreciser: "modèle de crochet (pose sur chevron ou sur bandeau)",
    },
    {
      cle: (d) => `naissances-${gk(d)}`,
      designation: (d) => `Naissances pour ${gout(d).toLowerCase()}`,
      si: (d) => d.naissances !== 0,
      depend: ["naissances"],
      besoin: (v) => v.naissances!,
      detail: (v) => `${fr(v.naissances!)} naissance${v.naissances! > 1 ? "s" : ""}, une par descente`,
      unite: "u",
      vente: PIECE,
      aPreciser: "diamètre de sortie (celui de ta descente)",
    },
    {
      cle: (d) => `fonds-${gk(d)}`,
      designation: (d) => `Fonds (talons) pour ${gout(d).toLowerCase()}`,
      depend: ["troncons"],
      besoin: (v) => 2 * v.troncons!,
      detail: (v) => `2 par tronçon × ${fr(v.troncons!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "gauche et droite, selon le sens de ta pente",
    },
    {
      cle: (d) => `angles-${gk(d)}`,
      designation: (d) => `Angles pour ${gout(d).toLowerCase()}`,
      si: (d) => d.angles !== 0,
      depend: ["angles"],
      besoin: (v) => v.angles!,
      detail: (v) => `${fr(v.angles!)} angle${v.angles! > 1 ? "s" : ""}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "intérieur ou extérieur",
    },
  ],
  rappels: (d) => (d.matiere === "pvc" || d.matiere === "alu" ? ["Gouttière PVC ou alu : jonctions et colle à voir avec ton négoce, selon la marque."] : ["Gouttière zinc ou cuivre : soudure (étain, décapant) à voir avec ton négoce."]),
};

const descenteChamps: ChampDeFiche[] = [
  nb("nombre", "Nombre de descentes", "Combien de descentes ?", "u", { mots: ["descente", "tuyau"], min: 1, max: 20 }),
  nb("hauteur", "Hauteur d'une descente", "Quelle hauteur pour une descente, en mètres ?", "m", { mots: ["hauteur", "de haut", "chacune"], min: 1, max: 15 }),
  ch("matiere", "Matière", "Tes descentes sont en zinc, en cuivre ou en PVC ?", [
    ["zinc", "Zinc", "zinc", "zn"],
    ["cuivre", "Cuivre", "cuivre"],
    ["pvc", "PVC", "pvc", "plastique"],
  ]),
  ch("diametre", "Diamètre", "Quel diamètre : 80 ou 100 ?", [
    ["80", "Ø 80", "80", "de 80", "diametre 80"],
    ["100", "Ø 100", "100", "de 100", "diametre 100"],
  ]),
  ch("dauphin", "Dauphin", "Tu mets un dauphin en pied de descente ?", OUI_NON.map(([v, l, ...m]) => [v, l, ...m.map((x) => (x === "oui" || x === "non" ? x : `${x} dauphin`)), ...(v === "oui" ? ["dauphin"] : [])] as [string, string, ...string[]])),
  MARGE,
];

const desc = (d: Donnees): string => `${choisi(descenteChamps, "matiere", d, "matière à préciser")} ${choisi(descenteChamps, "diametre", d, "Ø à préciser").replace("ø", "Ø")}`;
const dk = (d: Donnees): string => `${d.matiere ?? "?"}-${d.diametre ?? "?"}`;

const descente: OuvrageDePack = {
  id: "descente",
  libelle: "Descente d'eaux pluviales",
  mots: ["descente", "descente d eau", "tuyau de descente", "descente ep"],
  champs: descenteChamps,
  besoins: [
    {
      cle: (d) => `tubes-${dk(d)}`,
      designation: (d) => `Tuyau de descente ${desc(d)}`,
      perte: marge,
      depend: ["nombre", "hauteur"],
      besoin: (v) => v.nombre! * v.hauteur!,
      detail: (v) => `${fr(v.nombre!)} descente${v.nombre! > 1 ? "s" : ""} × ${fr(v.hauteur!)} m`,
      unite: "m",
      // Zinc et cuivre en longueurs de 2 m, PVC en 4 m.
      vente: (d) => (d.matiere === "pvc" ? vente(4, "longueur de 4 m", "longueurs de 4 m") : vente(2, "longueur de 2 m", "longueurs de 2 m")),
    },
    {
      cle: (d) => `coudes-${dk(d)}`,
      designation: (d) => `Coudes ${desc(d)}`,
      depend: ["nombre"],
      besoin: (v) => 2 * v.nombre!,
      detail: (v) => `2 par descente × ${fr(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "angle des coudes",
    },
    {
      cle: (d) => `colliers-${dk(d)}`,
      designation: (d) => `Colliers de descente ${desc(d)}`,
      depend: ["nombre", "hauteur"],
      // Un collier tous les 2 m, plus un, par descente.
      besoin: (v) => v.nombre! * (Math.ceil(v.hauteur! / 2 - 1e-9) + 1),
      detail: (v) => `(${fr(v.hauteur!)} m ÷ 2 m = ${Math.ceil(v.hauteur! / 2 - 1e-9)}, + 1) × ${fr(v.nombre!)} descente${v.nombre! > 1 ? "s" : ""}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "type de fixation selon ton mur",
    },
    {
      cle: (d) => `dauphins-${d.diametre ?? "?"}`,
      designation: (d) => `Dauphin ${choisi(descenteChamps, "diametre", d, "Ø à préciser").replace("ø", "Ø")}`,
      si: (d) => d.dauphin === "oui",
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: (v) => `1 par descente × ${fr(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "matière et hauteur du dauphin",
    },
  ],
};

/** Une pièce pliée (rive, solin, noue, couvertine…) : achetée façonnée en longueurs de 2 m, ou pliée dans des feuilles de 2 × 1 m. */
function piecePliee(id: string, libelle: string, mots: string[]): OuvrageDePack {
  const champs: ChampDeFiche[] = [
    nb("longueur", "Longueur", `Quelle longueur de ${libelle.toLowerCase()}, en mètres ?`, "m", { mots: ["longueur", "de long", ...mots], min: 0.5, max: 300 }),
    METAL,
    nb("developpe", "Développé", "Quel développé, en centimètres ?", "cm", { mots: ["developpe", "dev"], min: 5, max: 100 }),
    ch("faconnage", "Façonnage", "Tu la plies toi-même, ou tu l'achètes toute faite ?", [
      ["feuilles", "Je plie moi-même", "je plie", "je faconne", "moi meme", "plie moi", "feuille", "feuilles"],
      ["fait", "Achetée toute faite", "toute faite", "tout fait", "toutes faites", "j achete", "faconnee", "faconne par le negoce"],
    ]),
    ch("epaisseur", "Épaisseur", "Quelle épaisseur ?", [
      ["0.65", "0,65 mm", "0,65", "0.65", "65 centiemes"],
      ["0.7", "0,7 mm", "0,7", "0.7", "0,70", "70 centiemes"],
      ["0.8", "0,8 mm", "0,8", "0.8", "0,80", "80 centiemes"],
    ], { facultatif: true }),
    MARGE,
  ];
  const quoi = (d: Donnees): string => `${choisi(champs, "matiere", d, "matière à préciser")}${d.epaisseur ? ` ${choisi(champs, "epaisseur", d, "")}` : ""}`;
  const epaisseur = (d: Donnees): string | undefined => (d.epaisseur ? undefined : "épaisseur");
  const regles: RegleDeBesoin[] = [
    {
      cle: (d) => `${id}-fait-${d.matiere ?? "?"}-${d.developpe ?? "?"}-${d.epaisseur ?? "?"}`,
      designation: (d) => `${libelle} ${quoi(d)} façonnée, développé ${d.developpe === undefined ? "à préciser" : `${fr(d.developpe as number)} cm`}`,
      si: (d) => d.faconnage !== "feuilles",
      perte: marge,
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m`,
      unite: "m",
      vente: vente(2, "longueur de 2 m", "longueurs de 2 m"),
      aPreciser: (d) => [epaisseur(d), "profil des plis (croquis)"].filter(Boolean).join(", "),
    },
    {
      // Les feuilles de toutes les pièces pliées d'un même métal s'additionnent chez le négoce, mais chaque pièce a son
      // développé : on compte les feuilles pièce par pièce (une bande ne se finit pas dans la chute d'une autre).
      cle: (d) => `${id}-feuilles-${d.matiere ?? "?"}-${d.epaisseur ?? "?"}-${d.developpe ?? "?"}`,
      designation: (d) => `Feuilles ${quoi(d)} 2 × 1 m, pour ${libelle.toLowerCase()} (développé ${d.developpe === undefined ? "à préciser" : `${fr(d.developpe as number)} cm`})`,
      si: (d) => d.faconnage === "feuilles",
      perte: marge,
      depend: ["longueur", "developpe"],
      // Dans une feuille de 1 m de large : autant de bandes de 2 m que le développé y tient de fois.
      besoin: (v) => v.longueur! / (Math.max(1, Math.floor(100 / v.developpe! + 1e-9)) * 2),
      detail: (v) => {
        const bandes = Math.max(1, Math.floor(100 / v.developpe! + 1e-9));
        return `développé ${fr(v.developpe!)} cm : ${bandes} bande${bandes > 1 ? "s" : ""} de 2 m par feuille, soit ${fr(bandes * 2)} m par feuille ; ${fr(v.longueur!)} m ÷ ${fr(bandes * 2)} m`;
      },
      unite: "feuille",
      vente: vente(1, "feuille de 2 × 1 m", "feuilles de 2 × 1 m"),
      aPreciser: epaisseur,
    },
  ];
  return {
    id,
    libelle,
    mots,
    champs,
    besoins: regles,
    rappels: (d) => ["Pattes de fixation et pointes des pièces pliées : à voir avec ton négoce.", ...rappelMarge(d)],
  };
}

export const PACK_ZINGUERIE: PackMetier = {
  id: "zinguerie",
  nom: "Zinguerie",
  version: 1,
  accueil: "Qu'est-ce que tu as à poser en zinguerie ?",
  lexique: [
    { mot: "gouttière", formes: ["goutiere", "goutière", "gouttiere", "goutierre", "gouttierre"], sens: "canal qui recueille l'eau en bas du toit" },
    { mot: "descente", formes: ["descente ep", "dep", "tuyau de descente", "descente d'eau pluviale", "descente d'eaux pluviales", "tuyaux de descente"], sens: "tuyau vertical d'eaux pluviales" },
    { mot: "développé", formes: ["dev", "dév", "dev.", "developpe", "dvp", "developpement"], sens: "largeur de la bande à plat, avant pliage" },
    { mot: "naissance", formes: ["moignon", "naissances", "sortie de gouttiere"], sens: "pièce qui relie la gouttière à la descente" },
    { mot: "fond", formes: ["talon", "talons", "fonds de gouttiere"], sens: "pièce qui ferme le bout de la gouttière" },
    { mot: "solin", formes: ["solins", "bande solin"], sens: "bande d'étanchéité contre un mur" },
    { mot: "porte-solin", formes: ["porte solin", "bande porte solin", "bande porte-solin", "bonne porte"], sens: "bande engravée qui recouvre le solin" },
    { mot: "noue", formes: ["noues", "nou"], sens: "ligne rentrante entre deux pans" },
    { mot: "couvertine", formes: ["couvertines", "couvre mur", "couvre-mur", "chaperon"], sens: "habillage du dessus d'un mur ou d'un acrotère" },
    { mot: "bande de rive", formes: ["bande de rives", "bandes de rive", "bandes de rives"], sens: "bande pliée en bord de toit" },
    { mot: "zinc", formes: ["zing", "zn", "zinque"], sens: "métal en feuille ou façonné" },
    { mot: "dauphin", formes: ["dauphins", "pied de chute"], sens: "pied de descente renforcé, souvent en fonte" },
  ],
  ouvrages: [
    gouttiere,
    descente,
    piecePliee("bande-de-rive", "Bande de rive", ["bande de rive", "rive"]),
    piecePliee("solin", "Bande de solin", ["solin", "bande de solin"]),
    piecePliee("porte-solin", "Bande porte-solin", ["porte-solin", "bande porte-solin"]),
    piecePliee("noue", "Noue", ["noue"]),
    piecePliee("couvertine", "Couvertine", ["couvertine"]),
    piecePliee("bande-egout", "Bande d'égout", ["bande d egout", "egout"]),
  ],
  questionsTypes: [
    "Quelle longueur de gouttière en tout ?",
    "Zinc, cuivre, PVC ou alu ?",
    "Quel développé ?",
    "Combien de descentes, et de quelle hauteur ?",
    "Tu plies toi-même ou tu achètes tout fait ?",
  ],
};
