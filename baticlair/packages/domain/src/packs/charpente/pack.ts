import { MARGE, PIECE, ch, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, Vente } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK CHARPENTE (bois, traditionnelle et courante). Rien n'est supposé : la section, l'entraxe et la longueur des pièces
 * sont DITS par l'artisan (champs) ou laissés au négoce. Les seuls calculs sont de la géométrie et des comptes :
 * - des pièces réparties à un entraxe dit : longueur ÷ entraxe, arrondi au-dessus, + 1 (les deux bouts) ;
 * - des pièces mises bout à bout sur un appui continu (sablière, planche de rive) : longueur ÷ longueur de pièce dite ;
 * - des panneaux : surface ÷ surface du format choisi ;
 * - des pièces comptées par l'artisan (pannes, bastaings) : son compte, tel quel ;
 * - 2 sabots par solive, seulement quand l'artisan dit qu'il pose sur sabots.
 * Le bois se vend à la pièce, dans la longueur dite ; la volige au m² (largeur et conditionnement au négoce).
 * Visserie, pointes, ancrages, traitement : rappelés, jamais comptés (leur nombre dépend du produit et de l'habitude).
 */

const BOIS = "essence et traitement du bois";

/** Un choix de section : les sections courantes en boutons, et « Autre section » qui laisse la section au négoce. */
function section(question: string, sections: [number, number, ...string[]][]): ChampDeFiche {
  return ch("section", "Section", question, [
    ...sections.map(([a, b, ...mots]): [string, string, ...string[]] => [`${a}x${b}`, `${a} × ${b} mm`, `${a}x${b}`, `${a} x ${b}`, `${a} ${b}`, `${a} par ${b}`, `${a}/${b}`, ...mots]),
    ["autre", "Autre section", "autre", "autre section"],
  ]);
}

const sectionDite = (d: Donnees): boolean => typeof d.section === "string" && d.section !== "autre";
const sec = (d: Donnees): string => (sectionDite(d) ? `${String(d.section).replace("x", " × ")} mm` : "section à préciser");
const lg = (d: Donnees, cle = "longueur_piece"): string => (typeof d[cle] === "number" ? `longueur ${fr(d[cle] as number)} m` : "longueur à préciser");
const boisAPreciser = (d: Donnees): string => [sectionDite(d) ? null : "section", BOIS].filter(Boolean).join(", ");
/** La clé d'un bois : sa section et sa longueur de pièce. */
const bk = (d: Donnees, cle = "longueur_piece"): string => `${d.section ?? "?"}-${d[cle] ?? "?"}`;

/** Le nombre de pièces réparties à un entraxe sur une longueur : un intervalle entamé compte, plus la pièce du bout. */
const files = (longueurM: number, entraxeCm: number): number => Math.ceil((longueurM * 100) / entraxeCm - 1e-9) + 1;
const filesDetail = (longueurM: number, entraxeCm: number): string => `${fr(longueurM)} m ÷ ${fr(entraxeCm / 100)} m = ${Math.ceil((longueurM * 100) / entraxeCm - 1e-9)} intervalles, + 1 en bout`;

const ENTRAXE = (quoi: string): ChampDeFiche => nb("entraxe", "Entraxe", `Quel entraxe entre tes ${quoi}, en centimètres ?`, "cm", { mots: ["entraxe", "tous les", "espacement", "espaces de"], min: 20, max: 120 });
const LONGUEUR_PIECE = (quoi: string, mots: string[]): ChampDeFiche => nb("longueur_piece", `Longueur des ${quoi}`, `Tes ${quoi}, tu les prends en quelle longueur, en mètres ?`, "m", { mots: [...mots, "piece", "barre"], min: 1, max: 13 });

const SECTIONS_CHEVRON: [number, number, ...string[]][] = [[50, 75], [63, 75, "6/8", "6x8"], [75, 100, "8/10", "8x10"]];
const SECTIONS_PORTEUR: [number, number, ...string[]][] = [[63, 150], [63, 175], [75, 200], [75, 225]];
const SECTIONS_SABLIERE: [number, number, ...string[]][] = [[75, 100], [100, 100], [63, 175], [75, 225]];
const SECTIONS_OSSATURE: [number, number, ...string[]][] = [[45, 95], [45, 120], [45, 145], [45, 220]];

const RAPPEL_FIXATIONS = "Vis, pointes et connecteurs de charpente : à voir avec ton négoce.";

// ───────────────────────── Chevronnage ─────────────────────────

const chevronnageChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur du versant", "Quelle longueur fait ton versant le long de l'égout, en mètres ?", "m", { mots: ["de long", "longueur", "egout"], min: 1, max: 80 }),
  nb("versants", "Nombre de versants", "Combien de versants de cette longueur à chevronner ?", "u", { mots: ["versant", "pan"], min: 1, max: 8 }),
  ENTRAXE("chevrons"),
  LONGUEUR_PIECE("chevrons", ["chevron"]),
  section("Quelle section pour tes chevrons ?", SECTIONS_CHEVRON),
  MARGE,
];

const chevronnage: OuvrageDePack = {
  id: "chevronnage",
  libelle: "Chevronnage",
  mots: ["chevronnage", "chevron"],
  champs: chevronnageChamps,
  besoins: [
    {
      cle: (d) => `chevron-${bk(d)}`,
      designation: (d) => `Chevron bois ${sec(d)}, ${lg(d)}`,
      depend: ["longueur", "versants", "entraxe"],
      besoin: (v) => files(v.longueur!, v.entraxe!) * v.versants!,
      detail: (v) => `${filesDetail(v.longueur!, v.entraxe!)}, soit ${files(v.longueur!, v.entraxe!)} chevrons par versant × ${fr(v.versants!)} versant${v.versants! > 1 ? "s" : ""} = ${files(v.longueur!, v.entraxe!) * v.versants!}`,
      unite: "u",
      perte: marge,
      vente: PIECE,
      aPreciser: boisAPreciser,
    },
  ],
  rappels: (d) => ["Chevrons comptés à une pièce par file : si tu raboutes sur une panne, ajoute les pièces en plus.", RAPPEL_FIXATIONS, ...rappelMarge(d)],
};

// ───────────────────────── Pièces comptées par l'artisan ─────────────────────────

/** Des pièces que l'artisan compte lui-même (pannes, bastaings, poutres) : son compte, sa longueur, sa section. Aucun calcul. */
function piecesDites(id: string, libelle: string, nom: string, pluriel: string, mots: string[], sections: [number, number, ...string[]][]): OuvrageDePack {
  const champs: ChampDeFiche[] = [
    nb("nombre", `Nombre de ${pluriel}`, `Combien de ${pluriel} ?`, "u", { mots: [...mots, "piece"], min: 1, max: 300 }),
    nb("longueur", "Longueur d'une pièce", `Quelle longueur pour chaque pièce, en mètres ?`, "m", { mots: ["de long", "longueur", "chacun", "chacune"], min: 0.5, max: 15 }),
    section(`Quelle section pour tes ${pluriel} ?`, sections),
  ];
  return {
    id,
    libelle,
    mots,
    champs,
    besoins: [
      {
        cle: (d) => `${id}-${bk(d, "longueur")}`,
        designation: (d) => `${nom} ${sec(d)}, ${lg(d, "longueur")}`,
        depend: ["nombre"],
        besoin: (v) => v.nombre!,
        detail: (v) => `${fr(v.nombre!)} pièce${v.nombre! > 1 ? "s" : ""}, le compte que tu m'as donné`,
        unite: "u",
        vente: PIECE,
        aPreciser: (d) => `${boisAPreciser(d)}, longueur du commerce juste au-dessus si la tienne n'existe pas`,
      },
    ],
    rappels: [RAPPEL_FIXATIONS],
  };
}

// ───────────────────────── Pièces bout à bout sur un appui continu ─────────────────────────

const piecesDe = (d: Donnees): Vente => (typeof d.longueur_piece === "number" && d.longueur_piece > 0 ? vente(d.longueur_piece, `pièce de ${fr(d.longueur_piece)} m`, `pièces de ${fr(d.longueur_piece)} m`) : PIECE);

const sabliereChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur à poser", "Quelle longueur de sablière ou de lisse en tout, en mètres ?", "m", { mots: ["sabliere", "lisse", "de long", "longueur", "en tout"], min: 1, max: 300 }),
  LONGUEUR_PIECE("pièces", ["longueurs de"]),
  section("Quelle section pour ta sablière ?", SECTIONS_SABLIERE),
  MARGE,
];

const sabliere: OuvrageDePack = {
  id: "sabliere",
  libelle: "Sablière ou lisse",
  mots: ["sabliere", "panne sabliere", "lisse basse", "lisse haute", "lisse d assise", "lisse d ossature"],
  champs: sabliereChamps,
  besoins: [
    {
      cle: (d) => `sabliere-${bk(d)}`,
      designation: (d) => `Sablière ou lisse bois ${sec(d)}`,
      depend: ["longueur", "longueur_piece"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m à poser bout à bout`,
      unite: "m",
      perte: marge,
      vente: piecesDe,
      aPreciser: boisAPreciser,
    },
  ],
  rappels: (d) => ["Ancrages de la sablière dans la maçonnerie et bande d'arase : à voir avec ton négoce.", ...rappelMarge(d)],
};

const riveChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur de rive", "Quelle longueur de planche de rive en tout, en mètres ?", "m", { mots: ["planche de rive", "de rive", "de long", "longueur", "en tout"], min: 1, max: 200 }),
  LONGUEUR_PIECE("planches", ["planches de", "longueurs de"]),
  nb("largeur", "Largeur de la planche", "Quelle largeur de planche, en millimètres ?", "mm", { mots: ["largeur", "de large", "de haut"], min: 80, max: 400, facultatif: true }),
  nb("epaisseur", "Épaisseur de la planche", "Quelle épaisseur de planche, en millimètres ?", "mm", { mots: ["epaisseur", "d epaisseur", "epais"], min: 12, max: 50, facultatif: true }),
  MARGE,
];

const mm = (d: Donnees, cle: string, nom: string): string | null => (typeof d[cle] === "number" ? `${nom} ${fr(d[cle] as number)} mm` : null);

const planchesDeRive: OuvrageDePack = {
  id: "planche-de-rive",
  libelle: "Planche de rive",
  mots: ["planche de rive", "planches de rive"],
  champs: riveChamps,
  besoins: [
    {
      cle: (d) => `rive-${d.largeur ?? "?"}-${d.epaisseur ?? "?"}-${d.longueur_piece ?? "?"}`,
      designation: (d) => ["Planche de rive bois", mm(d, "largeur", "largeur"), mm(d, "epaisseur", "épaisseur")].filter(Boolean).join(", "),
      depend: ["longueur", "longueur_piece"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m de rive, planches bout à bout`,
      unite: "m",
      perte: marge,
      vente: piecesDe,
      aPreciser: (d) => [typeof d.largeur === "number" ? null : "largeur", typeof d.epaisseur === "number" ? null : "épaisseur", BOIS].filter(Boolean).join(", "),
    },
  ],
  rappels: (d) => ["Pointes ou vis inox des planches de rive : à voir avec ton négoce.", ...rappelMarge(d)],
};

// ───────────────────────── Solivage ─────────────────────────

const solivageChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur à couvrir", "Sur quelle longueur tu répartis tes solives, en mètres ?", "m", { mots: ["de long", "longueur", "a couvrir", "a repartir"], min: 0.5, max: 60 }),
  ENTRAXE("solives"),
  LONGUEUR_PIECE("solives", ["solive"]),
  section("Quelle section pour tes solives ?", SECTIONS_PORTEUR),
  ch("sabots", "Pose sur sabots", "Tes solives sont posées sur sabots ?", [
    ["oui", "Oui, sur sabots", "oui", "sur sabot", "avec sabot", "sabot", "en sabot"],
    ["non", "Non, sans sabots", "non", "sans sabot", "pas de sabot", "aucun sabot", "encastrees", "sur muraliere"],
  ]),
  MARGE,
];

const solivage: OuvrageDePack = {
  id: "solivage",
  libelle: "Solivage",
  mots: ["solivage", "solive"],
  champs: solivageChamps,
  besoins: [
    {
      cle: (d) => `solive-${bk(d)}`,
      designation: (d) => `Solive bois ${sec(d)}, ${lg(d)}`,
      depend: ["longueur", "entraxe"],
      besoin: (v) => files(v.longueur!, v.entraxe!),
      detail: (v) => `${filesDetail(v.longueur!, v.entraxe!)}, soit ${files(v.longueur!, v.entraxe!)} solives`,
      unite: "u",
      perte: marge,
      vente: PIECE,
      aPreciser: boisAPreciser,
    },
    {
      cle: (d) => `sabot-solive-${d.section ?? "?"}`,
      designation: (d) => `Sabot de charpente pour solive ${sec(d)}`,
      si: (d) => d.sabots === "oui",
      depend: ["longueur", "entraxe"],
      besoin: (v) => 2 * files(v.longueur!, v.entraxe!),
      detail: (v) => `2 par solive × ${files(v.longueur!, v.entraxe!)} solives = ${2 * files(v.longueur!, v.entraxe!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "modèle du sabot (ailes intérieures ou extérieures) et ses fixations",
    },
  ],
  rappels: (d) => ["Solives comptées à une pièce par file, sur une seule travée : ajoute tes chevêtres et tes pièces doublées.", RAPPEL_FIXATIONS, ...rappelMarge(d)],
};

// ───────────────────────── Voligeage ─────────────────────────

const voligeChamps: ChampDeFiche[] = [
  nb("surface", "Surface à voliger", "Quelle surface à voliger, en m² ?", "m2", { mots: ["voligeage", "volige", "surface"], min: 1, max: 2000 }),
  nb("epaisseur", "Épaisseur de la volige", "Quelle épaisseur de volige, en millimètres ?", "mm", { mots: ["epaisseur", "d epaisseur", "epais", "volige de"], min: 10, max: 40 }),
  nb("largeur", "Largeur de la volige", "Quelle largeur de volige, en millimètres ?", "mm", { mots: ["largeur", "de large"], min: 60, max: 300, facultatif: true }),
  MARGE,
];

const voligeage: OuvrageDePack = {
  id: "voligeage",
  libelle: "Voligeage",
  mots: ["voligeage", "volige"],
  champs: voligeChamps,
  besoins: [
    {
      cle: (d) => `volige-${d.epaisseur ?? "?"}-${d.largeur ?? "?"}`,
      designation: (d) => ["Volige bois", mm(d, "epaisseur", "épaisseur") ?? "épaisseur à préciser", mm(d, "largeur", "largeur")].filter(Boolean).join(", "),
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² à voliger`,
      unite: "m2",
      perte: marge,
      vente: vente(1, "m²", "m²"),
      aPreciser: (d) => [typeof d.largeur === "number" ? null : "largeur", "longueur des voliges et conditionnement (à la pièce ou au paquet)", BOIS].filter(Boolean).join(", "),
    },
  ],
  rappels: (d) => ["Pointes de voligeage : à voir avec ton négoce.", ...rappelMarge(d)],
};

// ───────────────────────── Panneaux OSB ─────────────────────────

/** Les deux formats courants du négoce : le panneau à bords droits et la dalle rainurée. Surface = longueur × largeur du format. */
const FORMATS_OSB: Record<string, { surface: number; aire: string; cotes: string; nom: string; un: string; plusieurs: string }> = {
  "250x125": { surface: 2.5 * 1.25, aire: "3,125", cotes: "2,50 × 1,25", nom: "2,50 × 1,25 m, bords droits", un: "panneau de 2,50 × 1,25 m", plusieurs: "panneaux de 2,50 × 1,25 m" },
  "250x67.5": { surface: 2.5 * 0.675, aire: "1,6875", cotes: "2,50 × 0,675", nom: "2,50 × 0,675 m, rainuré", un: "dalle de 2,50 × 0,675 m", plusieurs: "dalles de 2,50 × 0,675 m" },
};
const formatOsb = (d: Donnees): (typeof FORMATS_OSB)[string] | undefined => (typeof d.format === "string" ? FORMATS_OSB[d.format] : undefined);

const osbChamps: ChampDeFiche[] = [
  nb("surface", "Surface à couvrir", "Quelle surface à couvrir en OSB, en m² ?", "m2", { mots: ["osb", "surface", "plancher", "platelage"], min: 1, max: 2000 }),
  ch("format", "Format des panneaux", "Quel format : grands panneaux à bords droits, ou dalles rainurées ?", [
    ["250x125", "Panneaux 2,50 × 1,25 m", "bords droits", "bord droit", "grands panneaux", "grand panneau", "250x125", "2500x1250", "125"],
    ["250x67.5", "Dalles rainurées 2,50 × 0,675 m", "dalle", "rainure", "rainuree", "rainurees", "bouvete", "bouvetee", "bouvetees", "250x67,5", "2500x675", "675"],
  ]),
  nb("epaisseur", "Épaisseur", "Quelle épaisseur d'OSB, en millimètres ?", "mm", { mots: ["epaisseur", "d epaisseur", "epais", "osb de", "osb en"], min: 6, max: 40 }),
  MARGE,
];

const panneauxOsb: OuvrageDePack = {
  id: "panneaux-osb",
  libelle: "Panneaux OSB",
  mots: ["osb", "panneau osb", "panneaux osb", "dalle osb", "dalles osb", "plancher osb", "platelage osb"],
  champs: osbChamps,
  besoins: [
    {
      cle: (d) => `osb-${d.format ?? "?"}-${d.epaisseur ?? "?"}`,
      designation: (d) => `Panneau OSB ${mm(d, "epaisseur", "épaisseur") ?? "épaisseur à préciser"}, ${formatOsb(d)?.nom ?? "format à préciser"}`,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v, d) => {
        const f = formatOsb(d);
        return f ? `${fr(v.surface!)} m² à couvrir (un panneau de ${f.cotes} m couvre ${f.aire} m²)` : `${fr(v.surface!)} m² à couvrir`;
      },
      unite: "m2",
      perte: marge,
      // Sans format dit, on ne suppose pas de panneau : la surface nette, le négoce donne le nombre.
      vente: (d) => {
        const f = formatOsb(d);
        return f ? vente(f.surface, f.un, f.plusieurs) : vente(1, "m²", "m²");
      },
      aPreciser: (d) => [formatOsb(d) ? null : "format des panneaux", "classe d'OSB selon ton usage"].filter(Boolean).join(", "),
    },
  ],
  rappels: (d) => ["Vis ou pointes des panneaux, colle des rainures : à voir avec ton négoce.", ...rappelMarge(d)],
};

// ───────────────────────── Ossature bois (montants) ─────────────────────────

const ossatureChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur du mur", "Quelle longueur de mur à ossature, en mètres ?", "m", { mots: ["de long", "longueur", "de mur", "mur de"], min: 0.5, max: 100 }),
  ENTRAXE("montants"),
  LONGUEUR_PIECE("montants", ["montant"]),
  section("Quelle section pour tes montants ?", SECTIONS_OSSATURE),
  MARGE,
];

const ossature: OuvrageDePack = {
  id: "ossature-bois",
  libelle: "Mur à ossature bois",
  mots: ["ossature bois", "mur ossature bois", "mur a ossature bois", "mur en ossature bois", "montant d ossature", "montants d ossature"],
  champs: ossatureChamps,
  besoins: [
    {
      cle: (d) => `montant-${bk(d)}`,
      designation: (d) => `Montant d'ossature bois ${sec(d)}, ${lg(d)}`,
      depend: ["longueur", "entraxe"],
      besoin: (v) => files(v.longueur!, v.entraxe!),
      detail: (v) => `${filesDetail(v.longueur!, v.entraxe!)}, soit ${files(v.longueur!, v.entraxe!)} montants`,
      unite: "u",
      perte: marge,
      vente: PIECE,
      aPreciser: boisAPreciser,
    },
  ],
  rappels: (d) => ["Montants comptés en partie courante : ajoute ceux des angles et des ouvertures.", "Lisses basses et hautes : dis-moi « lisse basse » ou « lisse haute » avec ta longueur, je les compte à part.", ...rappelMarge(d)],
};

export const PACK_CHARPENTE: PackMetier = {
  id: "charpente",
  nom: "Charpente",
  version: 1,
  accueil: "Qu'est-ce que tu as à poser en charpente ?",
  lexique: [
    { mot: "chevron", formes: ["chevrond", "chevront", "chevrron", "cheuvron"], sens: "pièce posée dans le sens de la pente, sur les pannes" },
    { mot: "chevronnage", formes: ["chevronage", "chevronnages", "chevronages"], sens: "pose de l'ensemble des chevrons d'un versant" },
    { mot: "panne", formes: ["pane", "panes"], sens: "pièce horizontale qui porte les chevrons" },
    { mot: "panne faîtière", formes: ["panne faitiaire", "panne de faitage", "panne faitage"], sens: "panne du haut du toit" },
    { mot: "sablière", formes: ["sabliaire", "sablierre", "sabliaires"], sens: "pièce posée sur le mur, en bas du toit ou d'un mur à ossature" },
    { mot: "lisse basse", formes: ["lice basse", "lisses basses", "lisse du bas"], sens: "pièce horizontale sous les montants d'un mur à ossature" },
    { mot: "lisse haute", formes: ["lice haute", "lisses hautes", "lisse du haut"], sens: "pièce horizontale sur les montants d'un mur à ossature" },
    { mot: "solive", formes: ["sollive", "sollives", "solive de plancher", "solives de plancher"], sens: "pièce porteuse d'un plancher" },
    { mot: "solivage", formes: ["sollivage", "solivages"], sens: "ensemble des solives d'un plancher" },
    { mot: "volige", formes: ["vollige", "volliges"], sens: "planche mince clouée sur les chevrons" },
    { mot: "voligeage", formes: ["volligeage", "voligage", "volligage"], sens: "pose des voliges sur un versant" },
    { mot: "OSB", formes: ["o s b", "o.s.b", "o.s.b."], sens: "panneau de lamelles de bois orientées" },
    { mot: "dalle OSB", formes: ["dalle d osb", "dalles d osb", "dalle en osb", "dalles en osb"], sens: "panneau OSB rainuré pour plancher" },
    { mot: "entraxe", formes: ["entre axe", "entre-axe", "entre axes", "entraxes", "entr axe"], sens: "distance d'axe en axe entre deux pièces" },
    { mot: "bastaing", formes: ["basting", "bastin", "bastaings", "bastings", "bastins"], sens: "pièce de bois de section moyenne, à la pièce" },
    { mot: "madrier", formes: ["madriers", "madrie", "madriet", "madrillet"], sens: "pièce de bois de forte section, à la pièce" },
    { mot: "poutre bois", formes: ["poutre en bois", "poutres en bois", "poutres bois"], sens: "pièce porteuse en bois, à la pièce" },
    { mot: "poteau bois", formes: ["poteau en bois", "poteaux en bois", "poteaux bois"], sens: "pièce verticale porteuse en bois" },
    { mot: "sabot", formes: ["sabots de charpente", "sabot de charpente", "sabot de solive", "sabots de solive"], sens: "connecteur métallique qui porte le bout d'une solive" },
    { mot: "planche de rive", formes: ["planche de rives", "planches de rives", "planche rive"], sens: "planche qui ferme le bout des chevrons ou le bord du toit" },
    { mot: "ossature bois", formes: ["ossature en bois", "ossatures bois", "mob", "m.o.b", "m.o.b."], sens: "mur fait de montants en bois entre deux lisses" },
    { mot: "montant", formes: ["montan", "montand"], sens: "pièce verticale d'un mur à ossature" },
  ],
  ouvrages: [
    chevronnage,
    piecesDites("pannes", "Pannes", "Panne bois", "pannes", ["panne", "panne faitiere", "panne intermediaire", "panne ventriere"], SECTIONS_PORTEUR),
    piecesDites("bois-a-la-piece", "Bois de charpente à la pièce", "Bois de charpente", "pièces de bois", ["bastaing", "madrier", "poutre bois", "poteau bois", "piece de bois", "pieces de bois"], SECTIONS_PORTEUR),
    sabliere,
    solivage,
    voligeage,
    panneauxOsb,
    planchesDeRive,
    ossature,
  ],
  questionsTypes: [
    "Quelle section pour tes chevrons ?",
    "Quel entraxe, en centimètres ?",
    "Tu les prends en quelle longueur, en mètres ?",
    "Combien de pannes, et de quelle longueur ?",
    "Tes solives sont posées sur sabots ?",
    "Quel format de panneaux OSB, et quelle épaisseur ?",
  ],
};
