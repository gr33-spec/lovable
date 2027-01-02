import { MARGE, PIECE, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, Vente } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK MENUISERIE (extérieure et intérieure). Règle du métier (`docs/referentiels/menuiserie-interieure-agencement.md` §2,
 * `referentiels/metiers/menuiserie.md` §1) : une menuiserie se commande À LA PIÈCE, avec ses dimensions, sa matière et son
 * ouverture ; une ligne par dimension différente, quantité = le nombre dit. Mobiiz ne calcule que ce qui est sûr :
 * - fenêtres, portes-fenêtres, baies, portes d'entrée, blocs-portes : un COMPTE (le nombre dit), jamais une cote déduite ;
 * - plinthes et habillages : longueur dite ÷ longueur de barre DITE (2 m, 2,40 m, 2,44 m, 3 m selon les négoces) ;
 * - parquet, stratifié, lambris : surface dite ÷ surface d'un colis DITE (elle change à chaque référence, lue sur l'étiquette).
 * Sans la longueur de barre ou la surface du colis, la ligne sort à l'unité de mesure sûre (m, m²), conditionnement à préciser.
 * Mousse, mastic, vis, cales, colle, quincaillerie : des rappels, jamais comptés (rendements propres à chaque produit).
 *
 * LES MOTS. « fenêtre » seul ne déclenche rien : « fenêtre de toit » est à la couverture. Une fenêtre de façade se reconnaît à
 * ce qui suit le mot (« fenêtre PVC », « fenêtres à changer »…). Le nombre de fenêtres ne se lit, sans IA, qu'au pluriel
 * (« 3 fenêtres ») : au singulier, une cote dite sans unité juste après (« fenêtre PVC 120 par 135 ») serait prise pour un
 * nombre. Le nombre est donc borné à 29 (aucune cote de fenêtre n'est sous 30 cm) et se redemande plutôt que de se deviner.
 */

const pluriel = (n: number, un: string, plusieurs: string): string => `${fr(n)} ${n > 1 ? plusieurs : un}`;
const nombreDit = (d: Donnees, cle: string): number | undefined => (typeof d[cle] === "number" ? (d[cle] as number) : undefined);
const liste = (...x: (string | undefined | false)[]): string | undefined => x.filter(Boolean).join(", ") || undefined;

/** « 120 × 135 cm (largeur × hauteur) », ou ce qui manque dit en clair. */
function cotes(d: Donnees): string {
  const [l, h] = [nombreDit(d, "largeur"), nombreDit(d, "hauteur")];
  if (l !== undefined && h !== undefined) return `${fr(l)} × ${fr(h)} cm (largeur × hauteur)`;
  return `largeur ${l === undefined ? "à préciser" : `${fr(l)} cm`}, hauteur ${h === undefined ? "à préciser" : `${fr(h)} cm`}`;
}

const LARGEUR = (quoi: string, max: number): ChampDeFiche => nb("largeur", "Largeur", `Quelle largeur pour ${quoi}, en centimètres ?`, "cm", { mots: ["largeur", "de large"], min: 30, max });
const HAUTEUR = (quoi: string): ChampDeFiche => nb("hauteur", "Hauteur", `Quelle hauteur pour ${quoi}, en centimètres ?`, "cm", { mots: ["hauteur", "de haut"], min: 30, max: 300 });

const VITRAGE = ch("vitrage", "Vitrage", "Double ou triple vitrage ?", [
  ["double", "Double vitrage", "double vitrage"],
  ["triple", "Triple vitrage", "triple vitrage"],
], { facultatif: true });

const COTES = ch("cotes", "Cotes prises", "Tes cotes sont en tableau ou hors tout ?", [
  ["tableau", "Cotes tableau", "cote tableau", "cotes tableau", "en tableau", "tableau"],
  ["hors-tout", "Cotes hors tout", "hors tout", "cote hors tout", "cotes hors tout", "dos de dormant"],
], { facultatif: true });

const POSE = ch("pose", "Type de pose", "Tu poses en rénovation, en dépose totale ou en neuf ?", [
  ["renovation", "Pose en rénovation", "pose en renovation", "pose renovation", "en renovation", "pose en reno", "en reno", "pose reno", "sur dormant existant", "sur ancien dormant"],
  ["depose-totale", "Pose en dépose totale", "depose totale", "depose complete", "en tunnel", "en feuillure"],
  ["neuf", "Pose en neuf", "en neuf", "pose neuf", "en applique", "construction neuve"],
], { facultatif: true });

/** Ce que le négoce doit encore trancher pour une menuiserie extérieure : seulement ce que l'artisan n'a pas dit. */
const resteExterieur = (d: Donnees, ...plus: (string | undefined | false)[]): string | undefined =>
  liste(d.vitrage === undefined && "vitrage", d.cotes === undefined && "cotes tableau ou hors tout", d.pose === undefined && "type de pose", ...plus, "teinte");

const RAPPELS_EXTERIEUR = [
  "Calfeutrement (mousse imprégnée, mastic, mousse expansive) : à voir avec ton négoce.",
  "Fixations (vis de cadre, pattes, cales) : à voir avec ton négoce, selon ton mur.",
  "Habillages et tapées : dis-moi la longueur si tu en poses, je les compte en barres.",
];

const MATIERES_FENETRE: [string, string, ...string[]][] = [
  ["pvc", "PVC", "pvc"],
  ["alu", "Aluminium", "alu", "aluminium"],
  ["bois", "Bois", "bois"],
  ["mixte", "Mixte bois-alu", "mixte", "bois alu"],
];

/** Les suites de mots qui font d'une « fenêtre » une menuiserie de façade : jamais le mot seul (« fenêtre de toit » est à la couverture). */
const SUITES = ["pvc", "alu", "aluminium", "bois", "en pvc", "en alu", "en aluminium", "en bois", "a poser", "a changer", "a remplacer", "double vitrage", "triple vitrage", "oscillo battante", "2 vantaux", "1 vantail"];
const avecSuites = (...bases: string[]): string[] => bases.flatMap((b) => SUITES.map((s) => `${b} ${s}`));
const MOTS_FENETRE = avecSuites("fenetre", "fenetres");

/** Une fenêtre ou une porte-fenêtre : une ligne par dimension, quantité = le nombre dit. */
function fenetre(id: string, nom: string, pluriels: string, mots: string[], motsDuNombre: string[]): OuvrageDePack {
  const champs: ChampDeFiche[] = [
    ch("matiere", "Matière", "En quelle matière : PVC, alu, bois ou mixte ?", MATIERES_FENETRE),
    ch("ouverture", "Ouverture", "Quelle ouverture ?", [
      ["francaise", "À la française", "a la francaise", "ouvrant a la francaise", "battant", "battante"],
      ["oscillo", "Oscillo-battante", "oscillo battant", "oscillo battante", "oscillo"],
      ["coulissant", "Coulissante", "coulissant", "coulissante"],
      ["fixe", "Fixe", "fixe", "chassis fixe"],
    ]),
    nb("vantaux", "Nombre de vantaux", "Combien de vantaux ?", "u", { mots: ["vantaux", "vantail"], min: 1, max: 4, si: (d) => d.ouverture !== "fixe" }),
    LARGEUR(`une ${nom.toLowerCase()}`, 400),
    HAUTEUR(`une ${nom.toLowerCase()}`),
    nb("nombre", `Nombre de ${pluriels}`, `Combien de ${pluriels} à cette dimension ?`, "u", { mots: motsDuNombre, min: 1, max: 29 }),
    VITRAGE,
    POSE,
    COTES,
    ch("sens", "Sens d'ouverture", "Tirant droit ou tirant gauche, vu de l'intérieur ?", [
      ["droit", "Tirant droit", "tirant droit", "tirant a droite", "ouvrant droit"],
      ["gauche", "Tirant gauche", "tirant gauche", "tirant a gauche", "ouvrant gauche"],
    ], { facultatif: true }),
  ];
  const vantaux = (d: Donnees): string => {
    if (d.ouverture === "fixe") return "";
    const n = nombreDit(d, "vantaux");
    return n === undefined ? ", nombre de vantaux à préciser" : `, ${pluriel(n, "vantail", "vantaux")}`;
  };
  return {
    id,
    libelle: nom,
    mots,
    champs,
    besoins: [
      {
        cle: (d) => `${id}-${d.matiere ?? "?"}-${d.ouverture ?? "?"}-${d.vantaux ?? "?"}-${d.largeur ?? "?"}x${d.hauteur ?? "?"}-${d.vitrage ?? "?"}-${d.pose ?? "?"}-${d.cotes ?? "?"}-${d.sens ?? "?"}`,
        designation: (d) =>
          [
            `${nom} ${choisi(champs, "matiere", d, "matière à préciser").replace("pvc", "PVC")} ${choisi(champs, "ouverture", d, "ouverture à préciser")}${vantaux(d)}`,
            cotes(d),
            d.vitrage && choisi(champs, "vitrage", d, ""),
            d.pose && choisi(champs, "pose", d, ""),
            d.cotes && choisi(champs, "cotes", d, ""),
            d.sens && choisi(champs, "sens", d, ""),
          ].filter(Boolean).join(", "),
        depend: ["nombre"],
        besoin: (v) => v.nombre!,
        detail: () => "le nombre que tu m'as dit",
        unite: "u",
        vente: PIECE,
        aPreciser: (d) => resteExterieur(d, d.sens === undefined && d.ouverture !== "fixe" && d.ouverture !== "coulissant" && "sens d'ouverture"),
      },
    ],
    rappels: RAPPELS_EXTERIEUR,
  };
}

const baieChamps: ChampDeFiche[] = [
  ch("matiere", "Matière", "Ta baie est en alu, en PVC ou en bois ?", [
    ["alu", "Aluminium", "alu", "aluminium"],
    ["pvc", "PVC", "pvc"],
    ["bois", "Bois", "bois"],
  ]),
  nb("vantaux", "Nombre de vantaux", "Combien de vantaux sur ta baie ?", "u", { mots: ["vantaux", "vantail"], min: 2, max: 6 }),
  LARGEUR("une baie", 600),
  HAUTEUR("une baie"),
  nb("nombre", "Nombre de baies", "Combien de baies à cette dimension ?", "u", { mots: ["baie"], min: 1, max: 29 }),
  VITRAGE,
  POSE,
  COTES,
];

const baie: OuvrageDePack = {
  id: "baie-coulissante",
  libelle: "Baie coulissante",
  mots: ["baie coulissante", "baies coulissantes", "baie vitree", "baies vitrees", "baie alu", "baies alu", "coulissant alu", "baie a galandage"],
  champs: baieChamps,
  besoins: [
    {
      cle: (d) => `baie-${d.matiere ?? "?"}-${d.vantaux ?? "?"}-${d.largeur ?? "?"}x${d.hauteur ?? "?"}-${d.vitrage ?? "?"}-${d.pose ?? "?"}-${d.cotes ?? "?"}`,
      designation: (d) =>
        [
          `Baie coulissante ${choisi(baieChamps, "matiere", d, "matière à préciser").replace("pvc", "PVC")}`,
          nombreDit(d, "vantaux") === undefined ? "nombre de vantaux à préciser" : pluriel(nombreDit(d, "vantaux")!, "vantail", "vantaux"),
          cotes(d),
          d.vitrage && choisi(baieChamps, "vitrage", d, ""),
          d.pose && choisi(baieChamps, "pose", d, ""),
          d.cotes && choisi(baieChamps, "cotes", d, ""),
        ].filter(Boolean).join(", "),
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: () => "le nombre que tu m'as dit",
      unite: "u",
      vente: PIECE,
      aPreciser: (d) => resteExterieur(d, "nombre de rails"),
    },
  ],
  rappels: RAPPELS_EXTERIEUR,
};

const SENS_PORTE: [string, string, ...string[]][] = [
  ["poussant-droit", "Poussant droit", "poussant droit", "poussant a droite", "droit poussant"],
  ["poussant-gauche", "Poussant gauche", "poussant gauche", "poussant a gauche", "gauche poussant"],
];

const entreeChamps: ChampDeFiche[] = [
  ch("matiere", "Matière", "Ta porte d'entrée est en alu, en PVC, en bois ou en acier ?", [
    ["alu", "Aluminium", "alu", "aluminium"],
    ["pvc", "PVC", "pvc"],
    ["bois", "Bois", "bois"],
    ["acier", "Acier", "acier"],
  ]),
  LARGEUR("ta porte d'entrée", 300),
  HAUTEUR("ta porte d'entrée"),
  ch("sens", "Sens d'ouverture", "Dans quel sens elle s'ouvre, vue de l'extérieur ?", [
    ...SENS_PORTE,
    ["tirant-droit", "Tirant droit", "tirant droit", "tirant a droite"],
    ["tirant-gauche", "Tirant gauche", "tirant gauche", "tirant a gauche"],
  ]),
  nb("nombre", "Nombre de portes d'entrée", "Combien de portes d'entrée à cette dimension ?", "u", { mots: ["porte"], min: 1, max: 29 }),
  ch("modele", "Pleine ou vitrée", "Ta porte est pleine ou vitrée ?", [
    ["pleine", "Pleine", "pleine"],
    ["vitree", "Vitrée", "vitree", "avec vitrage", "semi vitree"],
  ], { facultatif: true }),
  POSE,
  COTES,
];

const porteEntree: OuvrageDePack = {
  id: "porte-entree",
  libelle: "Porte d'entrée",
  mots: ["porte d entree", "portes d entree", "porte entree", "porte de service", "portes de service"],
  champs: entreeChamps,
  besoins: [
    {
      cle: (d) => `entree-${d.matiere ?? "?"}-${d.largeur ?? "?"}x${d.hauteur ?? "?"}-${d.sens ?? "?"}-${d.modele ?? "?"}-${d.pose ?? "?"}-${d.cotes ?? "?"}`,
      designation: (d) =>
        [
          `Porte d'entrée ${choisi(entreeChamps, "matiere", d, "matière à préciser").replace("pvc", "PVC")}${d.modele ? ` ${choisi(entreeChamps, "modele", d, "")}` : ""}`,
          cotes(d),
          choisi(entreeChamps, "sens", d, "sens d'ouverture à préciser"),
          d.pose && choisi(entreeChamps, "pose", d, ""),
          d.cotes && choisi(entreeChamps, "cotes", d, ""),
        ].filter(Boolean).join(", "),
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: () => "le nombre que tu m'as dit",
      unite: "u",
      vente: PIECE,
      aPreciser: (d) => liste(d.modele === undefined && "pleine ou vitrée", d.cotes === undefined && "cotes tableau ou hors tout", d.pose === undefined && "type de pose", "modèle, serrure et teinte"),
    },
  ],
  rappels: RAPPELS_EXTERIEUR,
};

const blocChamps: ChampDeFiche[] = [
  ch("type", "Bloc-porte ou porte seule", "Tu prends le bloc-porte complet, ou la porte seule ?", [
    ["bloc", "Bloc-porte complet", "bloc porte", "blocs portes", "blocs porte", "avec huisserie", "complet"],
    ["porte", "Porte seule", "porte seule", "portes seules", "sans huisserie", "vantail seul"],
  ]),
  ch("largeur", "Largeur du vantail", "Quelle largeur de porte : 63, 73, 83 ou 93 ?", [
    ["63", "63 cm", "63", "de 63", "630"],
    ["73", "73 cm", "73", "de 73", "730"],
    ["83", "83 cm", "83", "de 83", "830"],
    ["93", "93 cm", "93", "de 93", "930"],
  ]),
  ch("sens", "Sens d'ouverture", "Poussant droit ou poussant gauche ?", SENS_PORTE, { si: (d) => d.type !== "porte" }),
  nb("cloison", "Épaisseur de la cloison", "Quelle épaisseur de cloison finie, en millimètres ?", "mm", { mots: ["cloison", "huisserie", "epaisseur"], min: 40, max: 400, si: (d) => d.type !== "porte" }),
  nb("nombre", "Nombre de portes", "Combien de portes comme celle-là ?", "u", { mots: ["bloc porte", "blocs portes", "blocs porte", "porte"], min: 1, max: 60 }),
  ch("hauteur", "Hauteur", "Ta porte fait 204 de haut, ou c'est une autre hauteur ?", [
    ["204", "204 cm", "204", "2040", "hauteur standard"],
    ["autre", "Hauteur hors standard", "hors standard", "sur mesure", "recoupee"],
  ], { facultatif: true }),
  ch("ame", "Âme de la porte", "Âme alvéolaire ou âme pleine ?", [
    ["alveolaire", "Âme alvéolaire", "alveolaire", "ame alveolaire", "creuse"],
    ["pleine", "Âme pleine", "ame pleine", "pleine"],
  ], { facultatif: true }),
];

const blocPorte: OuvrageDePack = {
  id: "bloc-porte",
  libelle: "Porte intérieure",
  mots: ["bloc porte", "blocs portes", "blocs porte", "porte interieure", "portes interieures", "porte isoplane", "portes isoplanes", "porte de distribution", "portes de distribution", "porte postformee"],
  champs: blocChamps,
  besoins: [
    {
      cle: (d) => `bloc-${d.type ?? "?"}-${d.largeur ?? "?"}-${d.hauteur ?? "?"}-${d.sens ?? "?"}-${d.cloison ?? "?"}-${d.ame ?? "?"}`,
      designation: (d) => {
        const seule = d.type === "porte";
        return [
          `${seule ? "Porte intérieure seule" : d.type === "bloc" ? "Bloc-porte intérieur" : "Porte intérieure (bloc-porte ou porte seule à préciser)"}${d.ame ? ` ${choisi(blocChamps, "ame", d, "")}` : ""}`,
          `largeur de vantail ${choisi(blocChamps, "largeur", d, "à préciser")}`,
          d.hauteur === "204" ? "hauteur 204 cm" : d.hauteur === "autre" ? "hauteur hors standard à préciser" : undefined,
          !seule && choisi(blocChamps, "sens", d, "sens d'ouverture à préciser"),
          !seule && (nombreDit(d, "cloison") === undefined ? "épaisseur de cloison à préciser" : `huisserie pour cloison de ${fr(nombreDit(d, "cloison")!)} mm`),
        ].filter(Boolean).join(", ");
      },
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: () => "le nombre que tu m'as dit",
      unite: "u",
      vente: PIECE,
      aPreciser: (d) => liste(d.hauteur === undefined && "hauteur", d.ame === undefined && "âme", "modèle et finition"),
    },
  ],
  rappels: [
    "Quincaillerie (béquilles, serrure, butées) : à voir avec ton négoce.",
    "Fixation de l'huisserie (vis, cales, mousse) : à voir avec ton négoce.",
    "Couvre-joints : souvent fournis avec le bloc-porte ; sinon dis-moi la longueur, je les compte en barres.",
  ],
};

/** Une barre de la longueur DITE ; sans elle, on vend au mètre et le négoce dit ses longueurs. */
const BARRE = (quoi: string): ChampDeFiche => nb("barre", "Longueur d'une barre", `Tes barres de ${quoi} font quelle longueur, en mètres ?`, "m", { mots: ["barre", "la barre", "longueurs de"], min: 1.5, max: 6.5 });
const AU_METRE: Vente = vente(1, "m", "m");
const enBarres = (d: Donnees): Vente => {
  const b = nombreDit(d, "barre");
  return b === undefined || b <= 0 ? AU_METRE : vente(b, `barre de ${fr(b)} m`, `barres de ${fr(b)} m`);
};
const barreAPreciser = (d: Donnees): string | false => nombreDit(d, "barre") === undefined && "longueur des barres";

const plinthesChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur de plinthes", "Quelle longueur de plinthes en tout, en mètres ?", "m", { mots: ["plinthe", "longueur", "de long", "perimetre", "lineaire"], min: 1, max: 1000 }),
  ch("matiere", "Matière", "Tes plinthes sont en MDF, en bois massif ou en PVC ?", [
    ["mdf", "MDF", "mdf"],
    ["bois", "Bois massif", "bois", "massif", "chene", "sapin", "pin"],
    ["pvc", "PVC", "pvc"],
    ["assortie", "Assortie au sol", "assortie", "assorties", "plaquee", "decor du sol"],
  ]),
  BARRE("plinthe"),
  nb("hauteur", "Hauteur de la plinthe", "Quelle hauteur de plinthe, en millimètres ?", "mm", { mots: ["hauteur", "de haut"], min: 30, max: 300, facultatif: true }),
  MARGE,
];

const plinthes: OuvrageDePack = {
  id: "plinthes",
  libelle: "Plinthes",
  mots: ["plinthe", "plinthe bois", "plinthe mdf", "plinthes bois", "plinthes mdf"],
  champs: plinthesChamps,
  besoins: [
    {
      cle: (d) => `plinthes-${d.matiere ?? "?"}-${d.hauteur ?? "?"}-${d.barre ?? "?"}`,
      designation: (d) => `Plinthe ${choisi(plinthesChamps, "matiere", d, "matière à préciser").replace("mdf", "MDF").replace("pvc", "PVC")}${nombreDit(d, "hauteur") === undefined ? "" : `, hauteur ${fr(nombreDit(d, "hauteur")!)} mm`}`,
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m de plinthes`,
      unite: "m",
      perte: marge,
      vente: enBarres,
      aPreciser: (d) => liste(barreAPreciser(d), nombreDit(d, "hauteur") === undefined ? "hauteur et épaisseur" : "épaisseur", "finition"),
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Colle ou pointes pour plinthes, mastic de finition : à voir avec ton négoce.", "Longueur de plinthes : pense à retirer les passages de porte si ce n'est pas fait."],
};

const habillageChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur d'habillage", "Quelle longueur d'habillage en tout, en mètres ?", "m", { mots: ["habillage", "couvre joint", "champlat", "chambranle", "corniere", "quart de rond", "tapee", "longueur", "de long", "lineaire"], min: 0.5, max: 1000 }),
  ch("type", "Profil", "Quel profil : couvre-joint, cornière, plat, quart-de-rond ou tapée ?", [
    ["couvre-joint", "Couvre-joint", "couvre joint", "champlat", "chambranle"],
    ["corniere", "Cornière", "corniere"],
    ["plat", "Plat d'habillage", "plat", "habillage plat"],
    ["quart-de-rond", "Quart-de-rond", "quart de rond"],
    ["tapee", "Tapée", "tapee", "elargisseur"],
  ]),
  ch("matiere", "Matière", "En quelle matière : PVC, bois, MDF ou alu ?", [
    ["pvc", "PVC", "pvc"],
    ["bois", "Bois", "bois", "chene", "sapin", "pin"],
    ["mdf", "MDF", "mdf"],
    ["alu", "Aluminium", "alu", "aluminium"],
  ]),
  BARRE("profil"),
  MARGE,
];

const habillage: OuvrageDePack = {
  id: "habillage",
  libelle: "Habillage et couvre-joint",
  mots: ["couvre joint", "champlat", "chambranle", "quart de rond", "tapee", "corniere d habillage", "cornieres d habillage", "habillage de menuiserie", "habillages de menuiserie", "habillage de fenetre", "habillages de fenetres", "habillage de fenetres", ...avecSuites("habillage de fenetre", "habillage de fenetres", "habillages de fenetres").filter((m) => /(?:pvc|alu|aluminium|bois)$/.test(m))],
  champs: habillageChamps,
  besoins: [
    {
      cle: (d) => `habillage-${d.type ?? "?"}-${d.matiere ?? "?"}-${d.barre ?? "?"}`,
      designation: (d) => `${choisi(habillageChamps, "type", d, "Profil d'habillage à préciser").replace(/^./, (c) => c.toUpperCase())} ${choisi(habillageChamps, "matiere", d, "matière à préciser").replace("mdf", "MDF").replace("pvc", "PVC")}`,
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m d'habillage`,
      unite: "m",
      perte: marge,
      vente: enBarres,
      aPreciser: (d) => liste(barreAPreciser(d), "section (largeur × épaisseur) et teinte"),
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Colle, pointes ou mastic de fixation des habillages : à voir avec ton négoce."],
};

/** Vendu au colis de la surface DITE (lue sur l'étiquette) ; sans elle, au m² et le négoce dit son colisage. */
const COLIS = (question: string): ChampDeFiche => nb("colis", "Surface d'un colis", question, "m2", { mots: ["colis", "par colis", "le colis", "paquet", "par paquet", "botte", "par botte"], min: 0.5, max: 6 });
const AU_M2: Vente = vente(1, "m²", "m²");
const enColis = (d: Donnees): Vente => {
  const c = nombreDit(d, "colis");
  return c === undefined || c <= 0 ? AU_M2 : vente(c, `colis de ${fr(c)} m²`, `colis de ${fr(c)} m²`);
};
const colisAPreciser = (d: Donnees): string | false => nombreDit(d, "colis") === undefined && "surface par colis";

const parquetChamps: ChampDeFiche[] = [
  nb("surface", "Surface à couvrir", "Quelle surface de sol à couvrir, en m² ?", "m2", { mots: ["parquet", "stratifie", "sol", "surface", "a couvrir", "piece"], min: 1, max: 2000 }),
  ch("type", "Type de sol", "C'est du contrecollé, du stratifié ou du massif ?", [
    ["contrecolle", "Parquet contrecollé", "contrecolle", "contre colle"],
    ["stratifie", "Sol stratifié", "stratifie"],
    ["massif", "Parquet massif", "massif"],
  ]),
  COLIS("Ton sol fait combien de m² par colis (c'est écrit sur le colis) ?"),
  ch("souscouche", "Sous-couche", "Tu poses une sous-couche à part ?", [
    ["oui", "Oui", "oui", "avec sous couche", "sous couche"],
    ["non", "Non", "non", "sans sous couche", "pas de sous couche", "sous couche integree"],
  ]),
  MARGE,
];

const parquet: OuvrageDePack = {
  id: "parquet",
  libelle: "Parquet ou sol stratifié",
  mots: ["parquet", "parquet flottant", "parquet stratifie", "parquet contrecolle", "parquet massif", "sol stratifie", "stratifie"],
  champs: parquetChamps,
  besoins: [
    {
      cle: (d) => `parquet-${d.type ?? "?"}-${d.colis ?? "?"}`,
      designation: (d) => choisi(parquetChamps, "type", d, "Parquet ou sol stratifié, type à préciser").replace(/^./, (c) => c.toUpperCase()),
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² de sol`,
      unite: "m2",
      perte: marge,
      vente: enColis,
      aPreciser: (d) => liste(colisAPreciser(d), "référence (essence ou décor, épaisseur)"),
    },
    {
      cle: "parquet-sous-couche",
      designation: "Sous-couche pour parquet ou stratifié",
      si: (d) => d.souscouche === "oui",
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² de sol`,
      unite: "m2",
      perte: marge,
      vente: AU_M2,
      aPreciser: "taille du rouleau et épaisseur",
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Barres de seuil, profilés de finition et cales de dilatation : à voir avec ton négoce.", "Plinthes : dis-moi la longueur si tu en poses, je les compte en barres."],
};

const lambrisChamps: ChampDeFiche[] = [
  nb("surface", "Surface à habiller", "Quelle surface à habiller en lambris, en m² ?", "m2", { mots: ["lambris", "surface", "a habiller", "mur", "plafond"], min: 1, max: 1000 }),
  ch("matiere", "Matière", "Ton lambris est en bois, en PVC ou en MDF revêtu ?", [
    ["bois", "Bois", "bois", "pin", "sapin", "epicea"],
    ["pvc", "PVC", "pvc"],
    ["mdf", "MDF revêtu", "mdf", "revetu"],
  ]),
  COLIS("Ton lambris fait combien de m² par colis ou par botte (c'est écrit dessus) ?"),
  MARGE,
];

const lambris: OuvrageDePack = {
  id: "lambris",
  libelle: "Lambris",
  mots: ["lambris", "lambris bois", "lambris pvc"],
  champs: lambrisChamps,
  besoins: [
    {
      cle: (d) => `lambris-${d.matiere ?? "?"}-${d.colis ?? "?"}`,
      designation: (d) => `Lambris ${choisi(lambrisChamps, "matiere", d, "matière à préciser").replace("mdf", "MDF").replace("pvc", "PVC")}`,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² à habiller`,
      unite: "m2",
      perte: marge,
      vente: enColis,
      aPreciser: (d) => liste(colisAPreciser(d), "largeur et épaisseur des lames, finition"),
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Tasseaux de support du lambris : à voir avec ton négoce, selon ton entraxe.", "Clips ou pointes, profilés de finition : à voir avec ton négoce."],
};

export const PACK_MENUISERIE: PackMetier = {
  id: "menuiserie",
  nom: "Menuiserie",
  version: 1,
  accueil: "Qu'est-ce que tu as à poser en menuiserie ?",
  lexique: [
    { mot: "porte-fenêtre", formes: ["pf", "porte fenetre", "porte fenêtre"], sens: "fenêtre qui descend jusqu'au sol, par où l'on passe" },
    { mot: "bloc-porte", formes: ["bloc porte", "blocporte", "bloque porte"], sens: "porte intérieure livrée avec son huisserie" },
    { mot: "oscillo-battant", formes: ["ob", "oscillobattant", "oscilo battant", "oscillo battant"], sens: "ouvrant qui s'ouvre à la française et bascule en soufflet" },
    { mot: "ouvrant à la française", formes: ["of", "a la francaise", "ouverture a la francaise"], sens: "ouvrant qui pivote vers l'intérieur" },
    { mot: "vantaux", formes: ["vanteaux", "ventaux", "vantaus"], sens: "parties ouvrantes d'une fenêtre ou d'une porte" },
    { mot: "vantail", formes: ["vanteau", "ventail"], sens: "une partie ouvrante" },
    { mot: "huisserie", formes: ["huiserie", "uisserie", "bati de porte"], sens: "cadre fixé dans la cloison, qui porte la porte" },
    { mot: "dormant", formes: ["cadre dormant", "bati dormant"], sens: "cadre fixe d'une fenêtre, scellé dans le mur" },
    { mot: "double vitrage", formes: ["dv", "double vitre", "double-vitrage"], sens: "vitrage isolant à deux verres" },
    { mot: "baie coulissante", formes: ["baie coulisante", "baie vitree coulissante"], sens: "grande menuiserie vitrée à vantaux coulissants" },
    { mot: "porte d'entrée", formes: ["porte d entre", "porte d'entré"], sens: "porte extérieure principale du logement" },
    { mot: "isoplane", formes: ["isoplan", "isoplanne", "iso plane"], sens: "porte intérieure plane à âme alvéolaire" },
    { mot: "plinthe", formes: ["plinte", "plintes", "plynthe", "plynthes", "plainte", "plaintes"], sens: "bande en bas du mur, à la jonction du sol" },
    { mot: "mdf", formes: ["medium", "médium", "medium mdf"], sens: "panneau de fibres de bois, souvent prépeint" },
    { mot: "stratifié", formes: ["strat", "stratifier", "sol strat"], sens: "revêtement de sol en lames à clipser, décor imprimé" },
    { mot: "contrecollé", formes: ["contre collé", "contre-collé", "contrecole"], sens: "parquet à parement bois noble sur support" },
    { mot: "lambris", formes: ["lambri", "lambrit", "frisette"], sens: "lames d'habillage de mur ou de plafond" },
    { mot: "champlat", formes: ["chant plat", "champ plat"], sens: "baguette plate qui cache un joint" },
    { mot: "couvre-joint", formes: ["couvre joint", "couvrejoint"], sens: "baguette qui cache le joint entre menuiserie et mur" },
    { mot: "chambranle", formes: ["chambrale", "chambranl"], sens: "encadrement décoratif autour d'une porte" },
    { mot: "tapée", formes: ["tapee d isolation", "tapee de doublage"], sens: "pièce qui élargit le dormant à l'épaisseur du doublage" },
    { mot: "quart-de-rond", formes: ["quart de rond", "quart rond", "1/4 de rond"], sens: "baguette d'angle à profil arrondi" },
  ],
  ouvrages: [
    fenetre("fenetre", "Fenêtre", "fenêtres", [...MOTS_FENETRE, "menuiserie exterieure", "menuiseries exterieures"], ["fenetres"]),
    fenetre("porte-fenetre", "Porte-fenêtre", "portes-fenêtres", ["porte fenetre", "portes fenetres", "porte fenetres", ...avecSuites("porte fenetre", "portes fenetres", "porte fenetres")], ["portes fenetres", "porte fenetres"]),
    baie,
    porteEntree,
    blocPorte,
    plinthes,
    parquet,
    lambris,
    habillage,
  ],
  questionsTypes: [
    "En quelle matière : PVC, alu, bois ou mixte ?",
    "Quelle largeur et quelle hauteur, en centimètres ?",
    "Combien à cette dimension ?",
    "Poussant droit ou poussant gauche ?",
    "Tes barres font quelle longueur ?",
    "Ton sol fait combien de m² par colis ?",
  ],
};
