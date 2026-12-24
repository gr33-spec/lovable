import { MARGE, OUI_NON, PIECE, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, RegleDeBesoin, Vente } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK PLOMBERIE SANITAIRE. Ce qui est compté, et seulement ça :
 * - un tube : la longueur DITE par l'artisan pour un diamètre, ÷ la longueur de barre (cuivre écroui et PVC d'évacuation
 *   en barres de 4 m : `referentiels/metiers/plomberie.md` § 4 et `referentiels/plomberie/tiroir.json`) ; un tube en
 *   couronne sort au mètre tant que l'artisan n'a pas dit sa longueur de couronne (elle varie selon les négoces) ;
 * - les coudes, tés, manchons, culottes : le nombre DIT, jamais déduit d'une longueur ou d'un nombre d'appareils ;
 * - un appareil : une ligne à sa description, à la quantité dite ; ce qui l'accompagne (pipe de WC, groupe de sécurité)
 *   n'est compté que si l'artisan répond oui.
 * Les ratios « à vérifier » de la fiche métier (longueur de tube par appareil, raccords par tube, colle) ne sont PAS repris.
 */

type C = [string, string, ...string[]];

/** Un diamètre : ce que l'artisan dit vraiment (« de 16 », « en 16 », « 14/16 », « 16x2 »). */
const diam = (d: string, ...autres: string[]): C => [d, `Ø ${d}`, d, `de ${d}`, `du ${d}`, `en ${d}`, `diametre ${d}`, ...autres.flatMap((a) => [a, `de ${a}`, `du ${a}`, `en ${a}`])];

/** Une longueur de couronne dite. Jamais un nombre seul : « 25 coudes » n'est pas une couronne de 25 m. */
const couronne = (m: string): C => [m, `${m} m`, `couronne de ${m}`, `couronnes de ${m}`, `rouleau de ${m}`, `rouleaux de ${m}`, `torche de ${m}`];

const dit = (d: Donnees, cle: string): boolean => typeof d[cle] === "number" && (d[cle] as number) > 0;
const pl = (n: number): string => (n > 1 ? "s" : "");
const liste = (...xs: (string | undefined | false)[]): string | undefined => xs.filter(Boolean).join(", ") || undefined;

const AU_METRE: Vente = vente(1, "m", "m");
const BARRE_4: Vente = vente(4, "barre de 4 m", "barres de 4 m");

interface Tube {
  id: string;
  libelle: string;
  mots: string[];
  /** Les mots qui annoncent la longueur (« 12 m de PER »). */
  motsLongueur: string[];
  diametres: C[];
  question: string;
  /** Le tube, pour la désignation et les raccords : « tube PER ». */
  nom: string;
  /** Ce qui suit le diamètre dans la désignation. */
  suite?: string;
  /** Toujours en barres de 4 m (PVC). */
  barres?: boolean;
  /** Barres ou couronne, au choix de l'artisan (cuivre). */
  presentation?: boolean;
  couronnes?: string[];
  gaine?: boolean;
  /** Les pièces comptées telles que dites : [clé, libellé au pluriel, singulier, ...mots]. */
  pieces: [string, string, string, ...string[]][];
  raccordAPreciser: string;
  rappel: string;
}

function tube(t: Tube): OuvrageDePack {
  const champs: ChampDeFiche[] = [
    ch("diametre", "Diamètre", t.question, t.diametres),
    nb("longueur", "Longueur de tube", "Quelle longueur de tube dans ce diamètre, en mètres ?", "m", { mots: ["longueur", "de long", ...t.motsLongueur], min: 0.5, max: 500 }),
    ...(t.presentation
      ? [
          ch("presentation", "Barres ou couronne", "Tu le prends en barres de 4 m (écroui) ou en couronne (recuit) ?", [
            ["barre", "Barres de 4 m", "barre", "en barre", "ecroui", "rigide"],
            ["couronne", "Couronne", "couronne", "en couronne", "recuit", "rouleau", "torche"],
          ]),
        ]
      : []),
    ...(t.gaine
      ? [
          ch("gaine", "Nu ou gainé", "Tu le veux nu ou gainé ?", [
            ["nu", "Nu", "nu", "non gaine", "sans gaine"],
            ["bleu", "Gainé bleu", "bleu", "gaine bleu", "gaine bleue"],
            ["rouge", "Gainé rouge", "rouge", "gaine rouge"],
            ["gaine", "Gainé", "gaine", "pre gaine", "pregaine"],
          ], { facultatif: true }),
        ]
      : []),
    ...(t.couronnes ? [ch("couronne", "Longueur de couronne", "Tu prends des couronnes de quelle longueur ?", t.couronnes.map(couronne), { facultatif: true })] : []),
    ...t.pieces.map(([cle, libelle, , ...mots]) => nb(cle, `Nombre de ${libelle}`, `Combien de ${libelle} ?`, "u", { mots, min: 0, max: 300, facultatif: true })),
    MARGE,
  ];
  const o = (d: Donnees): string => (typeof d.diametre === "string" ? `Ø ${d.diametre}` : "Ø à préciser");
  const enCouronne = (d: Donnees): boolean => (t.presentation ? d.presentation === "couronne" : !t.barres);
  const enBarres = (d: Donnees): boolean => (t.presentation ? d.presentation === "barre" : t.barres === true);
  const etat = (d: Donnees): string => (t.presentation ? (d.presentation === "barre" ? " écroui" : d.presentation === "couronne" ? " recuit" : "") : "");
  const gaine = (d: Donnees): string => (t.gaine && typeof d.gaine === "string" ? ` ${choisi(champs, "gaine", d, "")}` : "");
  const couronneDite = (d: Donnees): number | null => (enCouronne(d) && typeof d.couronne === "string" ? Number(d.couronne) : null);
  const k = (d: Donnees): string => `${d.diametre ?? "?"}`;
  const besoins: RegleDeBesoin[] = [
    {
      cle: (d) => `${t.id}-${k(d)}-${t.presentation ? (d.presentation ?? "?") : ""}-${t.gaine ? (d.gaine ?? "?") : ""}-${couronneDite(d) ?? ""}`,
      designation: (d) => `${t.nom.charAt(0).toUpperCase()}${t.nom.slice(1)}${etat(d)} ${o(d)}${t.suite ?? ""}${gaine(d)}`,
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m de tube, comme tu l'as dit`,
      unite: "m",
      perte: marge,
      vente: (d) => {
        const c = couronneDite(d);
        if (c) return vente(c, `couronne de ${fr(c)} m`, `couronnes de ${fr(c)} m`);
        return enBarres(d) ? BARRE_4 : AU_METRE;
      },
      aPreciser: (d) =>
        liste(
          t.presentation && d.presentation === undefined && "écroui en barres ou recuit en couronne",
          t.gaine && d.gaine === undefined && "nu ou gainé (bleu, rouge)",
          t.gaine && d.gaine === "gaine" && "couleur de la gaine",
          enCouronne(d) && couronneDite(d) === null && "longueur de couronne",
        ),
    },
    ...t.pieces.map(
      ([cle, libelle, singulier]): RegleDeBesoin => ({
        cle: (d) => `${t.id}-${cle}-${k(d)}`,
        designation: (d) => `${libelle.charAt(0).toUpperCase()}${libelle.slice(1)} pour ${t.nom} ${o(d)}`,
        si: (d) => dit(d, cle),
        depend: [cle],
        besoin: (v) => v[cle]!,
        detail: (v) => `${fr(v[cle]!)} ${singulier}${pl(v[cle]!)}, comme tu l'as dit`,
        unite: "u",
        vente: PIECE,
        aPreciser: t.raccordAPreciser,
      }),
    ),
  ];
  return {
    id: t.id,
    libelle: t.libelle,
    mots: t.mots,
    champs,
    besoins,
    rappels: (d) => [...(t.pieces.some(([cle]) => dit(d, cle)) ? [] : ["Coudes, tés, manchons et raccords : je ne compte que ceux que tu me dis."]), t.rappel, ...rappelMarge(d)],
  };
}

const RACCORDS: [string, string, string, ...string[]][] = [
  ["coudes", "coudes", "coude", "coude"],
  ["tes", "tés", "té", "te"],
  ["manchons", "manchons", "manchon", "manchon"],
];

const tubeCuivre = tube({
  id: "tube-cuivre",
  libelle: "Tube cuivre",
  mots: ["tube cuivre", "tube de cuivre", "tube en cuivre", "tuyau cuivre", "tuyau de cuivre", "tuyau en cuivre", "cuivre ecroui", "cuivre recuit", "alimentation cuivre", "alimentation en cuivre"],
  motsLongueur: ["tube", "tuyau", "cuivre"],
  // Le diamètre dit est le diamètre extérieur : « du 14 » et « du 12/14 » sont le même tube.
  diametres: [
    diam("12", "10/12", "10 12", "10x12", "12x1"),
    diam("14", "12/14", "12 14", "12x14", "14x1"),
    diam("16", "14/16", "14 16", "14x16", "16x1"),
    diam("18", "16/18", "16 18", "16x18", "18x1"),
    diam("22", "20/22", "20 22", "20x22", "22x1"),
  ],
  question: "Quel diamètre de cuivre : 12, 14, 16, 18 ou 22 ?",
  nom: "tube cuivre",
  suite: " (diamètre extérieur)",
  presentation: true,
  couronnes: ["10", "25", "50"],
  pieces: RACCORDS,
  raccordAPreciser: "angle ou réduction, et type de raccord (à souder, à sertir, à visser)",
  rappel: "Brasure, décapant et colliers de fixation : à voir avec ton négoce.",
});

const tubePer = tube({
  id: "tube-per",
  libelle: "Tube PER",
  mots: ["per", "tube per", "tuyau per", "per gaine", "per nu", "alimentation per", "alimentation en per"],
  motsLongueur: ["tube", "tuyau", "per"],
  diametres: [diam("12", "12x1,1", "12x1.1"), diam("16", "16x1,5", "16x1.5"), diam("20", "20x1,9", "20x1.9")],
  question: "Quel diamètre de PER : 12, 16 ou 20 ?",
  nom: "tube PER",
  couronnes: ["25", "50", "100", "120", "240"],
  gaine: true,
  pieces: RACCORDS,
  raccordAPreciser: "angle ou réduction, et type de raccord (à sertir, à glissement, à compression)",
  rappel: "Colliers, fourreaux et raccords de bout de ligne : à voir avec ton négoce.",
});

const tubeMulticouche = tube({
  id: "tube-multicouche",
  libelle: "Tube multicouche",
  mots: ["multicouche", "tube multicouche", "tuyau multicouche", "alimentation multicouche", "alimentation en multicouche"],
  motsLongueur: ["tube", "tuyau", "multicouche"],
  diametres: [diam("16", "16x2"), diam("20", "20x2"), diam("26", "26x3")],
  question: "Quel diamètre de multicouche : 16, 20 ou 26 ?",
  nom: "tube multicouche",
  couronnes: ["25", "50", "100"],
  gaine: true,
  pieces: RACCORDS,
  raccordAPreciser: "angle ou réduction, et type de raccord (à sertir, à visser)",
  rappel: "Colliers, fourreaux et raccords de bout de ligne : à voir avec ton négoce.",
});

const evacuationPvc = tube({
  id: "evacuation-pvc",
  libelle: "Évacuation PVC",
  mots: ["evacuation pvc", "evacuation en pvc", "tube pvc", "tuyau pvc", "tube d evacuation", "tuyau d evacuation", "pvc evacuation", "pvc d evacuation", "evacuation eaux usees", "evacuation des eaux usees"],
  motsLongueur: ["tube", "tuyau", "pvc", "evacuation"],
  diametres: [diam("32"), diam("40"), diam("50"), diam("100")],
  question: "Quel diamètre de PVC : 32, 40, 50 ou 100 ?",
  nom: "tube PVC d'évacuation",
  barres: true,
  pieces: [
    ["coudes", "coudes", "coude", "coude"],
    ["culottes", "culottes", "culotte", "culotte"],
    ["tes", "tés", "té", "te"],
    ["manchons", "manchons", "manchon", "manchon"],
  ],
  raccordAPreciser: "angle (87°30, 45°…) et emboîtures (mâle-femelle ou femelle-femelle)",
  rappel: "Colle PVC, décapant et colliers : à voir avec ton négoce.",
});

/** Une ligne « autant que dit » : un appareil, à la quantité dite. */
function compte(cle: RegleDeBesoin["cle"], designation: RegleDeBesoin["designation"], quoi: string, plus: Partial<RegleDeBesoin> = {}): RegleDeBesoin {
  return { cle, designation, depend: ["nombre"], besoin: (v) => v.nombre!, detail: (v) => `${fr(v.nombre!)} ${quoi}, comme tu l'as dit`, unite: "u", vente: PIECE, ...plus };
}

/** Oui / Non pour un accessoire : « avec pipe », « sans pipe ». */
const ouiNon = (...mots: string[]): C[] => OUI_NON.map(([v, l]) => (v === "oui" ? [v, l, "oui", ...mots.map((m) => `avec ${m}`)] : [v, l, "non", ...mots.flatMap((m) => [`sans ${m}`, `pas de ${m}`])]) as C);

const wcChamps: ChampDeFiche[] = [
  nb("nombre", "Nombre de WC", "Combien de WC ?", "u", { mots: ["wc"], min: 1, max: 30 }),
  ch("type", "À poser ou suspendu", "WC à poser ou suspendu ?", [
    ["poser", "À poser", "a poser", "au sol", "pose au sol", "sur pied", "pack wc"],
    ["suspendu", "Suspendu", "suspendu", "suspendue", "bati support", "sur bati"],
  ]),
  ch("pipe", "Pipe de WC", "Tu prends aussi la pipe de raccordement du WC ?", ouiNon("pipe", "pipe de wc", "la pipe"), { si: (d) => d.type === "poser" }),
];

const wc: OuvrageDePack = {
  id: "wc",
  libelle: "WC",
  mots: ["wc", "toilette", "cuvette de wc", "pack wc"],
  champs: wcChamps,
  besoins: [
    compte(
      (d) => `wc-${d.type ?? "?"}`,
      (d) => (d.type === "poser" ? "WC à poser (cuvette et réservoir)" : d.type === "suspendu" ? "WC suspendu (bâti-support, cuvette, plaque de commande)" : "WC, à poser ou suspendu : à préciser"),
      "WC",
      {
        aPreciser: (d) =>
          d.type === "suspendu" ? "modèle ; bâti-support, cuvette et plaque vendus en pack ou séparément" : d.type === "poser" ? "modèle, sortie horizontale ou verticale, abattant fourni ou non" : "modèle",
      },
    ),
    compte("wc-pipe", "Pipe de raccordement de WC", "pipe, une par WC", { si: (d) => d.type === "poser" && d.pipe === "oui", aPreciser: "diamètre, droite ou coudée, longueur" }),
  ],
  rappels: (d) => [d.type === "suspendu" ? "WC suspendu : manchons de raccordement et fixations du bâti à voir avec ton négoce." : "WC à poser : robinet d'arrêt, flexible et fixations au sol à voir avec ton négoce."],
};

const lavaboChamps: ChampDeFiche[] = [
  // Pas de mots : « vasque de 80 » est une largeur, pas un nombre de vasques. Le nombre se demande.
  nb("nombre", "Nombre", "Combien tu en poses ?", "u", { min: 1, max: 30 }),
  ch("genre", "Lavabo, vasque ou lave-mains", "C'est un lavabo, une vasque ou un lave-mains ?", [
    ["lavabo", "Lavabo", "lavabo"],
    ["vasque", "Vasque", "vasque"],
    ["lave-mains", "Lave-mains", "lave mains"],
  ]),
];

const lavabo: OuvrageDePack = {
  id: "lavabo",
  libelle: "Lavabo ou vasque",
  mots: ["lavabo", "vasque", "lave mains"],
  champs: lavaboChamps,
  besoins: [compte((d) => `lavabo-${d.genre ?? "?"}`, (d) => (typeof d.genre === "string" ? choisi(lavaboChamps, "genre", d, "").replace(/^./, (c) => c.toUpperCase()) : "Lavabo ou vasque : à préciser"), "appareil", { aPreciser: "modèle et dimensions" })],
  rappels: ["Robinetterie, bonde, siphon, robinets d'arrêt et flexibles : à voir avec ton négoce s'ils ne sont pas livrés avec."],
};

/** Un appareil commandé à ses dimensions (receveur, baignoire) : rien n'est calculé, les dimensions font la désignation. */
function aDimensions(id: string, libelle: string, nom: string, mots: string[], bornes: [number, number, number, number], aPreciser: string, rappel: string): OuvrageDePack {
  const champs: ChampDeFiche[] = [
    // Pas de mots : « receveur 90 par 90 » donne des dimensions, pas un nombre. Le nombre se demande.
    nb("nombre", `Nombre de ${nom}s`, `Combien de ${nom}s ?`, "u", { min: 1, max: 30 }),
    nb("longueur", "Longueur", `Quelle longueur pour ${id === "baignoire" ? "la baignoire" : "le receveur"}, en centimètres ?`, "cm", { mots: ["longueur", "de long"], min: bornes[0], max: bornes[1] }),
    nb("largeur", "Largeur", "Et quelle largeur, en centimètres ?", "cm", { mots: ["largeur", "de large"], min: bornes[2], max: bornes[3] }),
  ];
  // « 90 × 120 » et « 120 × 90 » sont le même article.
  const dims = (d: Donnees): [number, number] | null => (typeof d.longueur === "number" && typeof d.largeur === "number" ? [Math.max(d.longueur, d.largeur), Math.min(d.longueur, d.largeur)] : null);
  return {
    id,
    libelle,
    mots,
    champs,
    besoins: [
      compte(
        (d) => `${id}-${dims(d)?.join("x") ?? "?"}`,
        (d) => {
          const x = dims(d);
          return x ? `${libelle} ${fr(x[0])} × ${fr(x[1])} cm` : `${libelle}, dimensions à préciser`;
        },
        nom,
        { aPreciser },
      ),
    ],
    rappels: [rappel],
  };
}

const receveur = aDimensions(
  "receveur",
  "Receveur de douche",
  "receveur",
  ["receveur", "receveur de douche", "bac a douche", "bac de douche", "bac douche"],
  [60, 200, 60, 140],
  "matière et hauteur (extra-plat ou à poser)",
  "Bonde de douche, pieds ou supports, paroi et robinetterie : à voir avec ton négoce. Douche à l'italienne sans receveur : à voir avec lui aussi.",
);

const baignoire = aDimensions(
  "baignoire",
  "Baignoire",
  "baignoire",
  ["baignoire"],
  [100, 220, 60, 150],
  "modèle (droite, d'angle, îlot) et matière",
  "Vidage, pieds, tablier et robinetterie de la baignoire : à voir avec ton négoce s'ils ne sont pas livrés avec.",
);

const evierChamps: ChampDeFiche[] = [
  nb("nombre", "Nombre d'éviers", "Combien d'éviers ?", "u", { mots: ["evier"], min: 1, max: 30 }),
  ch("bacs", "Nombre de bacs", "Évier 1 bac ou 2 bacs ?", [
    ["1", "1 bac", "1 bac", "un bac", "simple bac", "bac simple"],
    ["2", "2 bacs", "2 bacs", "2 bac", "double bac", "bac double"],
  ], { facultatif: true }),
];

const evier: OuvrageDePack = {
  id: "evier",
  libelle: "Évier",
  mots: ["evier"],
  champs: evierChamps,
  besoins: [
    compte((d) => `evier-${d.bacs ?? "?"}`, (d) => (typeof d.bacs === "string" ? `Évier ${choisi(evierChamps, "bacs", d, "")}` : "Évier"), "évier", {
      aPreciser: (d) => liste(d.bacs === undefined && "nombre de bacs", "matière", "dimensions", "à poser ou à encastrer"),
    }),
  ],
  rappels: ["Robinetterie, bonde et siphon d'évier, robinets d'arrêt et flexibles : à voir avec ton négoce s'ils ne sont pas livrés avec."],
};

const chauffeEauChamps: ChampDeFiche[] = [
  // Pas de mots : « chauffe-eau de 200 » est une capacité, pas un nombre d'appareils. Le nombre se demande.
  nb("nombre", "Nombre de chauffe-eau", "Combien de chauffe-eau ?", "u", { min: 1, max: 20 }),
  ch("type", "Type de chauffe-eau", "Chauffe-eau électrique ou thermodynamique ?", [
    ["electrique", "Électrique", "electrique", "elec", "cumulus"],
    ["thermodynamique", "Thermodynamique", "thermodynamique", "thermo", "cet"],
  ]),
  nb("capacite", "Capacité", "Quelle capacité, en litres ?", "L", { mots: ["litre", "l", "capacite"], min: 10, max: 500 }),
  ch("groupe", "Groupe de sécurité", "Tu prends aussi le groupe de sécurité ?", ouiNon("groupe", "groupe de securite", "le groupe", "le groupe de securite")),
  ch("pose", "Pose", "Vertical mural, horizontal ou sur socle ?", [
    ["vertical", "Vertical mural", "vertical", "mural"],
    ["horizontal", "Horizontal", "horizontal"],
    ["socle", "Vertical sur socle", "sur socle", "socle", "stable", "pose au sol"],
  ], { facultatif: true }),
];

const chauffeEau: OuvrageDePack = {
  id: "chauffe-eau",
  libelle: "Chauffe-eau",
  mots: ["chauffe-eau", "chauffe eau", "cumulus", "ballon thermodynamique", "ballon electrique"],
  champs: chauffeEauChamps,
  besoins: [
    compte(
      (d) => `chauffe-eau-${d.type ?? "?"}-${d.capacite ?? "?"}-${d.pose ?? "?"}`,
      (d) =>
        `Chauffe-eau ${choisi(chauffeEauChamps, "type", d, "(électrique ou thermodynamique : à préciser)")}, ${typeof d.capacite === "number" ? `${fr(d.capacite)} L` : "capacité à préciser"}${typeof d.pose === "string" ? `, ${choisi(chauffeEauChamps, "pose", d, "")}` : ""}`,
      "chauffe-eau",
      { aPreciser: (d) => liste("modèle", d.pose === undefined && "pose (vertical mural, horizontal ou sur socle)") },
    ),
    compte("chauffe-eau-groupe", "Groupe de sécurité pour chauffe-eau", "groupe de sécurité, un par chauffe-eau", { si: (d) => d.groupe === "oui", aPreciser: "diamètre de raccordement, droit ou coudé" }),
  ],
  rappels: ["Siphon du groupe de sécurité, raccords diélectriques, flexibles et fixations du chauffe-eau : à voir avec ton négoce."],
};

const nourriceChamps: ChampDeFiche[] = [
  // Les départs d'abord : « nourrice 4 départs » dit un nombre de départs, pas 4 nourrices.
  nb("departs", "Nombre de départs", "Combien de départs par nourrice ?", "u", { mots: ["depart", "sortie", "voie"], min: 2, max: 16 }),
  nb("nombre", "Nombre de nourrices", "Combien de nourrices ?", "u", { mots: ["nourrice", "collecteur", "clarinette"], min: 1, max: 30 }),
];

const nourrice: OuvrageDePack = {
  id: "nourrice",
  libelle: "Nourrice",
  mots: ["nourrice", "collecteur sanitaire", "collecteur per", "collecteur multicouche", "clarinette"],
  champs: nourriceChamps,
  besoins: [
    compte((d) => `nourrice-${d.departs ?? "?"}`, (d) => `Nourrice (collecteur) ${typeof d.departs === "number" ? `${fr(d.departs)} départs` : "nombre de départs à préciser"}`, "nourrice", {
      aPreciser: "diamètres de l'entrée et des départs, avec ou sans vannes",
    }),
  ],
  rappels: ["Raccords des départs, bouchons et fixations de la nourrice : à voir avec ton négoce."],
};

const vanne: OuvrageDePack = {
  id: "vanne-arret",
  libelle: "Vanne d'arrêt",
  mots: ["vanne d arret", "vanne", "vanne quart de tour", "vanne 1/4 de tour"],
  // Pas de mots : « vanne 20/27 » ou « vanne de 16 » dit une taille, pas un nombre. Le nombre se demande.
  champs: [nb("nombre", "Nombre de vannes", "Combien de vannes d'arrêt ?", "u", { min: 1, max: 100 })],
  besoins: [compte("vanne-arret", "Vanne d'arrêt", "vanne", { aPreciser: "diamètre, raccordement (à visser, à sertir, à souder) et modèle (quart de tour…)" })],
};

export const PACK_PLOMBERIE: PackMetier = {
  id: "plomberie",
  nom: "Plomberie sanitaire",
  version: 1,
  accueil: "Qu'est-ce que tu as à poser en plomberie ?",
  lexique: [
    { mot: "multicouche", formes: ["multi couche", "multi-couche", "multicouches", "multicouch", "multi couches", "mlc"], sens: "tube d'alimentation en plastique et aluminium" },
    { mot: "PER", formes: ["pex", "p.e.r", "p.e.r.", "pe-r"], sens: "tube d'alimentation en polyéthylène réticulé, nu ou gainé" },
    { mot: "cuivre", formes: ["cuivr", "cuivvre", "quivre", "cuivres"], sens: "tube d'alimentation en cuivre, écroui (barres) ou recuit (couronne)" },
    { mot: "écroui", formes: ["ecrouit", "ecrouie", "ecrouis"], sens: "cuivre rigide, en barres" },
    { mot: "recuit", formes: ["recui", "recuits", "recuie"], sens: "cuivre souple, en couronne" },
    { mot: "couronne", formes: ["courone", "courronne", "courrone"], sens: "tube vendu enroulé" },
    { mot: "évacuation", formes: ["evac", "évac", "evacuations", "évacuations", "evacuassion"], sens: "tuyau qui emmène les eaux usées" },
    { mot: "WC", formes: ["w.c.", "w.c", "w-c", "toilette", "toilettes", "water", "waters"], sens: "cuvette de toilettes, à poser ou suspendue" },
    { mot: "bâti-support", formes: ["bati support", "batis support", "bati-supports", "batti support"], sens: "châssis d'un WC suspendu" },
    { mot: "pipe de WC", formes: ["pipe wc", "pipe de toilette", "pipe de toilettes", "pipe de raccordement", "pipe w.c"], sens: "pièce qui relie la sortie du WC à l'évacuation" },
    { mot: "lavabo", formes: ["lavabos", "lavabeau", "lavabot"], sens: "appareil pour se laver les mains, sur colonne ou mural" },
    { mot: "vasque", formes: ["vasques", "vask"], sens: "cuvette posée ou encastrée sur un meuble ou un plan" },
    { mot: "lave-mains", formes: ["lave main", "lave-main", "lavemains", "lavemain", "lave mains"], sens: "petit lavabo de WC" },
    { mot: "receveur", formes: ["receveurs", "bac à douche", "bac de douche", "bac douche", "bacs à douche", "receuveur"], sens: "bac qui reçoit l'eau de la douche" },
    { mot: "baignoire", formes: ["baignoires", "baignoir", "bagnoire", "beignoire"], sens: "cuve de bain" },
    { mot: "évier", formes: ["éviers", "evié", "eviers"], sens: "bac de cuisine" },
    { mot: "chauffe-eau", formes: ["chauffe eau", "chauffeau", "chauffe-eaux", "chauffe eaux", "ballon d'eau chaude", "ballon eau chaude", "ballon d eau chaude"], sens: "appareil qui chauffe et stocke l'eau chaude sanitaire" },
    { mot: "groupe de sécurité", formes: ["gs", "groupe secu", "groupe de secu", "groupe sécu", "groupe de sécu", "groupe securite"], sens: "organe de sécurité à l'entrée d'eau froide du chauffe-eau" },
    { mot: "nourrice", formes: ["nourice", "nourisse", "nourrisse", "nourrices", "nourices"], sens: "collecteur qui répartit l'eau vers chaque appareil" },
    { mot: "vanne d'arrêt", formes: ["vannes d'arrêt", "vanne arret", "vanne d'arret", "robinet d'arrêt", "robinets d'arrêt", "robinet d'arret"], sens: "robinet qui coupe l'eau sur une ligne" },
    { mot: "manchon", formes: ["manchons", "manchont"], sens: "raccord droit entre deux tubes" },
    { mot: "culotte", formes: ["culottes", "culote", "culotes"], sens: "embranchement PVC" },
    { mot: "eau froide", formes: ["ef", "efs"], sens: "alimentation en eau froide" },
    { mot: "eau chaude sanitaire", formes: ["ecs"], sens: "alimentation en eau chaude" },
  ],
  ouvrages: [tubeCuivre, tubePer, tubeMulticouche, evacuationPvc, wc, lavabo, receveur, baignoire, evier, chauffeEau, nourrice, vanne],
  questionsTypes: [
    "Quel diamètre de tube ?",
    "Quelle longueur de tube dans ce diamètre, en mètres ?",
    "En barres de 4 m ou en couronne ?",
    "Combien de WC, à poser ou suspendus ?",
    "Quelles dimensions pour le receveur ou la baignoire ?",
    "Quelle capacité de chauffe-eau, en litres ?",
    "Tu prends aussi le groupe de sécurité ?",
  ],
};
