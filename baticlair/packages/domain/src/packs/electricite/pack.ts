import { MARGE, PIECE, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, RegleDeBesoin, Vente } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK ÉLECTRICITÉ (logement). Le pack ne compte que ce qui est sûr :
 * - ce qu'un point CONTIENT en appareillage × le nombre dit (une prise = un appareil et, en encastré, une boîte ; un
 *   va-et-vient = deux interrupteurs, règle tranchée par Greg ; une prise réfrigérateur = une prise 16 A, idem) ;
 * - les longueurs de câble, de fil et de gaine telles que l'artisan les DIT, en couronnes de 100 m arrondies au-dessus,
 *   sans chute ajoutée (règle tranchée par Greg) ; jamais une longueur déduite du nombre de points ;
 * - le tableau et ses modules : uniquement ce que l'artisan dit (rangées, disjoncteurs par calibre, différentiels).
 * Aucun dimensionnement, aucune norme vérifiée ni citée. Gamme et teinte de l'appareillage : à préciser avec le négoce.
 */

const COURONNE: Vente = vente(100, "couronne de 100 m", "couronnes de 100 m");

const POSE = ch("pose", "Pose", "C'est encastré en cloison sèche, encastré en maçonnerie, ou en saillie ?", [
  ["seche", "Encastré en cloison sèche", "cloison seche", "cloisons seches", "placo", "plaque de platre", "plaques de platre", "ba13", "doublage"],
  ["maconnerie", "Encastré en maçonnerie", "maconnerie", "brique", "parpaing", "beton", "mur plein", "a sceller", "saignee"],
  ["saillie", "En saillie", "saillie", "en apparent", "apparente", "apparentes"],
]);

const encastre = (d: Donnees): boolean => d.pose === "seche" || d.pose === "maconnerie";
const suffixePose = (d: Donnees): string => (d.pose === "saillie" ? " en saillie" : encastre(d) ? " à encastrer" : ", pose à préciser");
const GAMME = "gamme et teinte (appareil complet, ou mécanisme et plaque vendus à part selon la gamme)";
const RAPPEL_BOITES = "Boîtes comptées à 1 poste par appareil : dis-le si tu en groupes en double ou en triple.";
const RAPPEL_POSE = "Pose pas dite : les boîtes d'encastrement ne sont pas comptées.";
const rappelsAppareillage = (d: Donnees): string[] => (encastre(d) ? [RAPPEL_BOITES] : d.pose === "saillie" ? [] : [RAPPEL_POSE]);

const s = (n: number): string => (n > 1 ? "s" : "");

/** La boîte d'encastrement d'un appareil courant : une par appareil, seulement en encastré. Même ligne pour tout le chantier. */
function boites(depend: string, parPoint: number, quoi: string): RegleDeBesoin {
  return {
    cle: (d) => `boite-${d.pose ?? "?"}`,
    designation: (d) => `Boîte d'encastrement Ø 67 mm, 1 poste, ${d.pose === "seche" ? "pour cloison sèche" : "à sceller (maçonnerie)"}`,
    si: encastre,
    depend: [depend],
    besoin: (v) => parPoint * v[depend]!,
    detail: (v) => `${parPoint} boîte${s(parPoint)} par ${quoi} × ${fr(v[depend]!)}`,
    unite: "u",
    vente: PIECE,
    aPreciser: "profondeur",
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Prises de courant
// ---------------------------------------------------------------------------------------------------------------------

const prise16 = (depend: string, si?: (d: Donnees) => boolean): RegleDeBesoin => ({
  cle: (d) => `prise-16-${d.pose ?? "?"}`,
  designation: (d) => `Prise de courant 2P+T 16 A${suffixePose(d)}`,
  ...(si ? { si } : {}),
  depend: [depend],
  besoin: (v) => v[depend]!,
  detail: (v) => `${fr(v[depend]!)} prise${s(v[depend]!)}`,
  unite: "u",
  vente: PIECE,
  aPreciser: GAMME,
});

const prise: OuvrageDePack = {
  id: "prise",
  libelle: "Prise de courant 16 A",
  mots: ["prise de courant", "prise 16 a", "prises 16 a", "prise 16a", "prises 16a", "prise encastree", "prises encastrees", "prise murale", "prises murales"],
  champs: [nb("nombre", "Nombre de prises", "Combien de prises de courant 16 A ?", "u", { mots: ["prise"], min: 1, max: 300 }), POSE],
  besoins: [prise16("nombre"), boites("nombre", 1, "prise")],
  rappels: rappelsAppareillage,
};

const specialiseeChamps: ChampDeFiche[] = [
  nb("nombre", "Nombre de prises spécialisées", "Combien de prises ou de sorties de ce type ?", "u", { mots: ["prise", "sortie de cable", "sortie"], min: 1, max: 50 }),
  ch("appareil", "Appareillage", "Tu poses quoi : prise 16 A, 20 A, 32 A, ou une sortie de câble ?", [
    // Tranché par Greg : une prise réfrigérateur est une prise 16 A.
    ["16", "Prise 16 A", "16 a", "16a", "16 amperes", "frigo", "refrigerateur"],
    ["20", "Prise 20 A", "20 a", "20a", "20 amperes"],
    ["32", "Prise 32 A", "32 a", "32a", "32 amperes"],
    ["sortie", "Sortie de câble 16/20 A", "sortie de cable", "sortie cable", "sortie de cable 16 a", "sortie de cable 20 a"],
    ["sortie32", "Sortie de câble 32 A", "sortie de cable 32 a", "sortie de cable 32a", "sortie de cable 32", "sortie cable 32 a", "sortie 32 a"],
  ]),
  POSE,
];

const DESIGNATION_SPECIALISEE: Record<string, string> = {
  "20": "Prise de courant 2P+T 20 A",
  "32": "Prise de courant 2P+T 32 A",
  sortie: "Sortie de câble 16/20 A",
  sortie32: "Sortie de câble 32 A",
};
const gros = (d: Donnees): boolean => d.appareil === "32" || d.appareil === "sortie32";

const priseSpecialisee: OuvrageDePack = {
  id: "prise-specialisee",
  libelle: "Prise spécialisée",
  mots: [
    "prise specialisee", "prises specialisees", "circuit specialise", "circuits specialises", "prise dediee", "prises dediees",
    "prise 20 a", "prises 20 a", "prise 20a", "prises 20a", "prise 32 a", "prises 32 a", "prise 32a", "prises 32a",
    "prise de courant 20 a", "prise de courant 20a", "prise de courant 32 a", "prise de courant 32a",
    "sortie de cable", "sorties de cable",
    "prise lave linge", "prises lave linge", "prise lave vaisselle", "prises lave vaisselle", "prise seche linge", "prises seche linge",
    "prise four", "prises four", "prise plaque", "prises plaque", "prise plaque de cuisson", "prise cuisson",
    "prise frigo", "prises frigo", "prise refrigerateur", "prises refrigerateur", "prise hotte", "prises hotte", "prise chauffe eau",
  ],
  champs: specialiseeChamps,
  besoins: [
    // Une prise 16 A dédiée (réfrigérateur) est le même article que les autres prises 16 A : les lignes s'additionnent.
    prise16("nombre", (d) => d.appareil === "16"),
    {
      cle: (d) => `specialisee-${d.appareil ?? "?"}-${d.pose ?? "?"}`,
      designation: (d) => `${DESIGNATION_SPECIALISEE[String(d.appareil)] ?? "Prise spécialisée"}${suffixePose(d)}${d.appareil === undefined ? ", calibre à préciser" : ""}`,
      si: (d) => d.appareil !== "16",
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: (v) => `${fr(v.nombre!)} point${s(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: (d) => (d.appareil === undefined ? `calibre et appareillage, ${GAMME}` : GAMME),
    },
    { ...boites("nombre", 1, "prise"), si: (d) => encastre(d) && d.appareil !== undefined && !gros(d) },
    {
      // En 32 A, la boîte dépend de l'appareil choisi : on compte les boîtes (une par point), le modèle reste à préciser.
      cle: (d) => `boite-32-${d.pose ?? "?"}`,
      designation: (d) => `Boîte d'encastrement pour appareillage 32 A, ${d.pose === "seche" ? "pour cloison sèche" : "à sceller (maçonnerie)"}`,
      si: (d) => encastre(d) && gros(d),
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: (v) => `1 boîte par point × ${fr(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "diamètre et profondeur, selon l'appareil 32 A choisi",
    },
  ],
  rappels: (d) => [
    ...(d.appareil === undefined && encastre(d) ? ["Appareillage pas dit : les boîtes d'encastrement de tes prises spécialisées ne sont pas comptées."] : rappelsAppareillage(d)),
    "Prises spécialisées : je reprends le calibre que tu dis, je ne le choisis pas à ta place.",
  ],
};

// ---------------------------------------------------------------------------------------------------------------------
// Éclairage
// ---------------------------------------------------------------------------------------------------------------------

const DCL = nb("dcl", "Boîtes DCL", "Combien de boîtes DCL (celle du luminaire), 0 si tu n'en mets pas ?", "u", { mots: ["dcl"], min: 0, max: 300 });

/** Les boîtes DCL : le nombre dit par l'artisan, jamais déduit. Même ligne pour tout le chantier. */
const dcl: RegleDeBesoin = {
  cle: "dcl",
  designation: "Boîte DCL pour point lumineux",
  si: (d) => d.dcl !== 0,
  depend: ["dcl"],
  besoin: (v) => v.dcl!,
  detail: (v) => `${fr(v.dcl!)} boîte${s(v.dcl!)} DCL`,
  unite: "u",
  vente: PIECE,
  aPreciser: "plafond ou applique, pour cloison sèche ou maçonnerie, avec ou sans douille",
};

const RAPPEL_LUMINAIRES = "Luminaires, douilles et ampoules : à voir avec ton négoce.";

const pointLumineux: OuvrageDePack = {
  id: "point-lumineux",
  libelle: "Point lumineux (simple allumage)",
  mots: ["point lumineux", "simple allumage", "interrupteur simple", "point d eclairage", "point eclairage", "point lumiere"],
  champs: [
    nb("nombre", "Nombre de points lumineux", "Combien de points lumineux en simple allumage (1 interrupteur chacun) ?", "u", { mots: ["point lumineux", "point", "interrupteur simple", "simple allumage"], min: 1, max: 300 }),
    POSE,
    DCL,
  ],
  besoins: [
    {
      cle: (d) => `inter-simple-${d.pose ?? "?"}`,
      designation: (d) => `Interrupteur simple allumage${suffixePose(d)}`,
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: (v) => `1 interrupteur par point lumineux × ${fr(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: GAMME,
    },
    boites("nombre", 1, "interrupteur"),
    dcl,
  ],
  rappels: (d) => [...rappelsAppareillage(d), RAPPEL_LUMINAIRES],
};

const vaEtVient: OuvrageDePack = {
  id: "va-et-vient",
  libelle: "Va-et-vient",
  mots: ["va et vient", "interrupteur va et vient"],
  champs: [
    nb("nombre", "Nombre de va-et-vient", "Combien de va-et-vient (2 interrupteurs chacun) ?", "u", { mots: ["va et vient"], min: 1, max: 100 }),
    POSE,
    DCL,
  ],
  besoins: [
    {
      // Tranché par Greg : deux interrupteurs par va-et-vient.
      cle: (d) => `inter-vv-${d.pose ?? "?"}`,
      designation: (d) => `Interrupteur va-et-vient${suffixePose(d)}`,
      depend: ["nombre"],
      besoin: (v) => 2 * v.nombre!,
      detail: (v) => `2 interrupteurs par va-et-vient × ${fr(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: GAMME,
    },
    boites("nombre", 2, "va-et-vient"),
    dcl,
  ],
  rappels: (d) => [...rappelsAppareillage(d), RAPPEL_LUMINAIRES],
};

// ---------------------------------------------------------------------------------------------------------------------
// Prises de communication
// ---------------------------------------------------------------------------------------------------------------------

function priseDeCommunication(id: string, libelle: string, mots: string[], motsDuNombre: string[], question: string, designation: string, aPreciser: string): OuvrageDePack {
  return {
    id,
    libelle,
    mots,
    champs: [nb("nombre", `Nombre de ${libelle.toLowerCase().replace("prise", "prises").replace("rj45", "RJ45").replace("tv", "TV")}`, question, "u", { mots: motsDuNombre, min: 1, max: 200 }), POSE],
    besoins: [
      {
        cle: (d) => `${id}-${d.pose ?? "?"}`,
        designation: (d) => `${designation}${suffixePose(d)}`,
        depend: ["nombre"],
        besoin: (v) => v.nombre!,
        detail: (v) => `${fr(v.nombre!)} prise${s(v.nombre!)}`,
        unite: "u",
        vente: PIECE,
        aPreciser,
      },
      boites("nombre", 1, "prise"),
    ],
    rappels: rappelsAppareillage,
  };
}

const priseRj45 = priseDeCommunication(
  "prise-rj45",
  "Prise RJ45",
  ["rj45", "prise rj45", "prise reseau", "prises reseau", "prise ethernet", "prises ethernet", "prise informatique", "prises informatiques"],
  ["rj45", "prise"],
  "Combien de prises RJ45 ?",
  "Prise RJ45",
  `catégorie (Cat 6, Cat 6a…), ${GAMME}`,
);

const priseTv = priseDeCommunication(
  "prise-tv",
  "Prise TV",
  ["prise tv", "prise television", "prise antenne", "prise coaxiale"],
  ["prise tv", "prise", "tv"],
  "Combien de prises TV ?",
  "Prise TV coaxiale",
  `TV simple ou TV / satellite, ${GAMME}`,
);

// ---------------------------------------------------------------------------------------------------------------------
// Câbles, fils et gaines : les longueurs DITES, en couronnes de 100 m
// ---------------------------------------------------------------------------------------------------------------------

const SECTIONS: [string, string][] = [["1.5", "1,5"], ["2.5", "2,5"], ["6", "6"]];
const AMES: [string, string][] = [["2", "2x"], ["3g", "3g"], ["4g", "4g"], ["5g", "5g"]];

/** Les écritures d'une section : « 2,5 », « 2.5 », « 3g2,5 », « 3 g 2,5 »… Un « 6 » tout seul n'en est pas une (c'est peut-être un nombre). */
const motsDeSection = (texte: string): string[] => [
  ...(texte === "6" ? ["6 mm2", "6mm2", "6 carre", "6 carres", "du 6", "en 6", "section 6"] : [texte, texte.replace(",", "."), `${texte} mm2`, `${texte} carre`]),
  ...AMES.flatMap(([, a]) => [`${a}${texte}`, `${a} ${texte}`, `${a}${texte.replace(",", ".")}`]),
];
const motsDAme = (a: string): string[] => [a, a.replace(/(\d)([gx])/, "$1 $2"), ...SECTIONS.flatMap(([, t]) => [`${a}${t}`, `${a} ${t}`, `${a}${t.replace(",", ".")}`])];

const cableChamps: ChampDeFiche[] = [
  // « 2 couronnes de fil rigide » : il compte en couronnes, on ne lui redemande pas des mètres.
  nb("couronnes", "Nombre de couronnes", "Combien de couronnes de 100 m ?", "u", { mots: ["couronne", "couronnes de 100", "bobine"], min: 1, max: 50, facultatif: true }),
  nb("longueur", "Longueur", "Quelle longueur en tout pour ce câble ou ce fil, en mètres ?", "m", { mots: ["cable", "fil", "longueur", "de long"], min: 1, max: 5000, si: (d) => typeof d.couronnes !== "number" }),
  ch("section", "Section", "Quelle section : 1,5, 2,5 ou 6 mm² ?", SECTIONS.map(([v, t]) => [v, `${t} mm²`, ...motsDeSection(t)] as [string, string, ...string[]])),
  ch("conducteurs", "Nombre de conducteurs", "C'est du fil (1 conducteur) ou du câble : 2, 3G, 4G ou 5G ?", [
    ["fil", "Fil (1 conducteur)", "fil", "1 conducteur", "unifilaire", "h07vu", "h07v u", "h07vk", "h07v k"],
    ["2", "Câble 2 conducteurs", "2 conducteurs", ...motsDAme("2x")],
    ["3g", "Câble 3G", "3 conducteurs", ...motsDAme("3g")],
    ["4g", "Câble 4G", "4 conducteurs", ...motsDAme("4g")],
    ["5g", "Câble 5G", "5 conducteurs", ...motsDAme("5g")],
  ]),
  ch("type", "Type", "C'est du rigide ou du souple ?", [
    ["r2v", "U-1000 R2V", "r2v", "ro2v", "u1000", "u 1000"],
    ["rigide", "Rigide", "rigide", "h07vu", "h07v u"],
    ["souple", "Souple", "souple", "h07vk", "h07v k"],
  ], { facultatif: true }),
  ch("couleur", "Couleur du fil", "Quelle couleur de fil ?", [
    ["bleu", "Bleu", "bleu"],
    ["rouge", "Rouge", "rouge"],
    ["vert-jaune", "Vert / jaune", "vert jaune", "vert et jaune", "vert/jaune", "terre"],
    ["noir", "Noir", "noir"],
    ["marron", "Marron", "marron"],
  ], { facultatif: true, si: (d) => d.conducteurs === "fil" }),
  MARGE,
];

const estFil = (d: Donnees): boolean => d.conducteurs === "fil";
const sectionDite = (d: Donnees): string | undefined => SECTIONS.find(([v]) => v === d.section)?.[1];

function designationCable(d: Donnees): string {
  const sec = sectionDite(d);
  if (estFil(d)) {
    const nature = d.type === "rigide" ? "Fil rigide" : d.type === "souple" ? "Fil souple" : "Fil électrique";
    const couleur = d.couleur ? ` ${choisi(cableChamps, "couleur", d, "")}` : "";
    return `${nature} 1 conducteur ${sec ? `${sec} mm²` : "section à préciser"}${couleur}`;
  }
  const nature = d.type === "r2v" ? "Câble U-1000 R2V" : d.type === "rigide" ? "Câble rigide" : d.type === "souple" ? "Câble souple" : "Câble électrique";
  if (d.conducteurs === undefined) return `${nature}${sec ? ` ${sec} mm²` : ""}, ${sec ? "nombre de conducteurs" : "section et nombre de conducteurs"} à préciser`;
  if (d.conducteurs === "2") return `${nature} 2 conducteurs ${sec ? `× ${sec} mm²` : "section à préciser"}`;
  const ame = String(d.conducteurs).toUpperCase();
  return sec ? `${nature} ${ame}${sec} mm²` : `${nature} ${ame}, section à préciser`;
}

function cableAPreciser(d: Donnees): string | undefined {
  const manque = [
    ...(d.type === undefined || (estFil(d) && d.type === "r2v") ? ["rigide ou souple"] : []),
    ...(d.type === "souple" && !estFil(d) ? ["type de câble souple"] : []),
    ...(estFil(d) && d.couleur === undefined ? ["couleur"] : []),
  ];
  return manque.length ? manque.join(", ") : undefined;
}

const cable: OuvrageDePack = {
  id: "cable",
  libelle: "Câble ou fil électrique",
  mots: [
    "cable electrique", "cables electriques", "fil electrique", "fils electriques", "cable r2v", "r2v", "fil rigide", "fils rigides", "fil h07vu", "h07vu",
    ...SECTIONS.flatMap(([, t]) => [
      ...AMES.flatMap(([, a]) => [`cable ${a}${t}`, `cable ${a} ${t}`, `${a}${t}`]),
      `cable ${t}`, `cable de ${t}`, `cable en ${t}`, `fil ${t}`, `fil de ${t}`, `fil en ${t}`,
    ]),
  ],
  champs: cableChamps,
  besoins: [
    {
      cle: (d) => `cable-${d.conducteurs ?? "?"}-${d.section ?? "?"}-${d.type ?? "?"}-${estFil(d) ? (d.couleur ?? "?") : ""}`,
      designation: designationCable,
      si: (d) => typeof d.couronnes !== "number",
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m dits`,
      unite: "m",
      perte: marge,
      // Tranché par Greg : couronnes de 100 m, arrondies au-dessus, sans chute ajoutée.
      vente: COURONNE,
      aPreciser: cableAPreciser,
    },
    {
      cle: (d) => `cable-${d.conducteurs ?? "?"}-${d.section ?? "?"}-${d.type ?? "?"}-${estFil(d) ? (d.couleur ?? "?") : ""}`,
      designation: designationCable,
      si: (d) => typeof d.couronnes === "number",
      depend: ["couronnes"],
      besoin: (v) => v.couronnes! * COURONNE.contenance,
      detail: (v) => `${fr(v.couronnes!)} couronne${v.couronnes! > 1 ? "s" : ""} dite${v.couronnes! > 1 ? "s" : ""}`,
      unite: "m",
      vente: COURONNE,
      aPreciser: cableAPreciser,
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Câbles, fils et gaines : je reprends tes longueurs, je ne les déduis pas du nombre de points."],
};

const gaineChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur de gaine", "Quelle longueur de gaine ICTA en tout, en mètres ?", "m", { mots: ["gaine", "icta", "longueur", "de long"], min: 1, max: 10000 }),
  ch("diametre", "Diamètre", "Quel diamètre de gaine : 16, 20 ou 25 ?", [
    ["16", "Ø 16", "de 16", "du 16", "en 16", "diametre 16", "icta 16", "o16"],
    ["20", "Ø 20", "de 20", "du 20", "en 20", "diametre 20", "icta 20", "o20"],
    ["25", "Ø 25", "de 25", "du 25", "en 25", "diametre 25", "icta 25", "o25"],
  ]),
  MARGE,
];

const gaine: OuvrageDePack = {
  id: "gaine-icta",
  libelle: "Gaine ICTA",
  mots: ["gaine icta", "icta", "gaine electrique", "gaines electriques", "gaine annelee", "gaines annelees"],
  champs: gaineChamps,
  besoins: [
    {
      cle: (d) => `gaine-icta-${d.diametre ?? "?"}`,
      designation: (d) => `Gaine ICTA ${choisi(gaineChamps, "diametre", d, "diamètre à préciser").replace("ø", "Ø")}${d.diametre ? " mm" : ""}`,
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m dits`,
      unite: "m",
      perte: marge,
      vente: COURONNE,
      aPreciser: "couleur, avec ou sans tire-fil",
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Câbles, fils et gaines : je reprends tes longueurs, je ne les déduis pas du nombre de points."],
};

// ---------------------------------------------------------------------------------------------------------------------
// Tableau et modules : ce que l'artisan dit, rien de plus
// ---------------------------------------------------------------------------------------------------------------------

const tableauChamps: ChampDeFiche[] = [
  nb("rangees", "Nombre de rangées", "Ton tableau fait combien de rangées ?", "u", { mots: ["rangee"], min: 1, max: 6 }),
  ch("modules", "Modules par rangée", "Des rangées de 13 ou de 18 modules ?", [
    ["13", "13 modules", "13 module", "de 13", "en 13"],
    ["18", "18 modules", "18 module", "de 18", "en 18"],
  ]),
];

const tableau: OuvrageDePack = {
  id: "tableau",
  libelle: "Tableau électrique",
  mots: ["tableau electrique", "coffret electrique", "tableau de repartition", "tableau divisionnaire", "coffret de repartition"],
  champs: tableauChamps,
  besoins: [
    {
      cle: (d) => `tableau-${d.rangees ?? "?"}-${d.modules ?? "?"}`,
      designation: (d) => `Coffret électrique ${typeof d.rangees === "number" ? `${fr(d.rangees)} rangée${s(d.rangees)}` : "nombre de rangées à préciser"}${d.modules ? ` de ${choisi(tableauChamps, "modules", d, "")}` : ", modules par rangée à préciser"}`,
      depend: ["rangees"],
      // Un ouvrage « tableau » = un coffret : le nombre de rangées ne change pas le compte, il fait la désignation.
      besoin: () => 1,
      detail: (v) => `1 tableau de ${fr(v.rangees!)} rangée${s(v.rangees!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "nu ou pré-équipé, encastré ou en saillie, avec ou sans porte",
    },
  ],
  rappels: [
    "Disjoncteurs et différentiels : dis-moi combien tu en veux par calibre, je ne dimensionne pas ton tableau.",
    "Peignes, borniers et obturateurs : à voir avec ton négoce.",
  ],
};

const amperes = (a: string): [string, string, ...string[]] => [a, `${a} A`, `${a} a`, `${a}a`, `${a} amperes`, `${a} ampere`, `de ${a}`, `en ${a}`];

const disjoncteurChamps: ChampDeFiche[] = [
  nb("nombre", "Nombre de disjoncteurs", "Combien de disjoncteurs de ce calibre ?", "u", { mots: ["disjoncteur"], min: 1, max: 100 }),
  ch("calibre", "Calibre", "Quel calibre : 2, 10, 16, 20 ou 32 A ?", [amperes("2"), amperes("10"), amperes("16"), amperes("20"), amperes("32")]),
];

const disjoncteur: OuvrageDePack = {
  id: "disjoncteur",
  libelle: "Disjoncteur",
  mots: ["disjoncteur", "disjoncteur divisionnaire"],
  champs: disjoncteurChamps,
  besoins: [
    {
      cle: (d) => `disjoncteur-${d.calibre ?? "?"}`,
      designation: (d) => `Disjoncteur divisionnaire ${choisi(disjoncteurChamps, "calibre", d, "calibre à préciser").replace(/ a$/, " A")}`,
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: (v) => `${fr(v.nombre!)} disjoncteur${s(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "modèle compatible avec ton tableau (phase + neutre, courbe, connexion à vis ou automatique)",
    },
  ],
};

const differentielChamps: ChampDeFiche[] = [
  nb("nombre", "Nombre d'interrupteurs différentiels", "Combien d'interrupteurs différentiels de ce modèle ?", "u", { mots: ["interrupteur differentiel", "differentiel"], min: 1, max: 30 }),
  ch("calibre", "Calibre", "Quel calibre : 25, 40 ou 63 A ?", [amperes("25"), amperes("40"), amperes("63")]),
  ch("type", "Type", "De quel type : AC, A ou F ?", [
    ["ac", "Type AC", "type ac"],
    ["a", "Type A", "type a"],
    ["f", "Type F", "type f"],
  ]),
];

const differentiel: OuvrageDePack = {
  id: "differentiel",
  libelle: "Interrupteur différentiel",
  mots: ["interrupteur differentiel", "differentiel"],
  champs: differentielChamps,
  besoins: [
    {
      cle: (d) => `differentiel-${d.calibre ?? "?"}-${d.type ?? "?"}`,
      designation: (d) => `Interrupteur différentiel ${choisi(differentielChamps, "calibre", d, "calibre à préciser").replace(/ a$/, " A")}${d.type ? ` type ${String(d.type).toUpperCase()}` : ", type à préciser"}`,
      depend: ["nombre"],
      besoin: (v) => v.nombre!,
      detail: (v) => `${fr(v.nombre!)} interrupteur${s(v.nombre!)} différentiel${s(v.nombre!)}`,
      unite: "u",
      vente: PIECE,
      aPreciser: "sensibilité, bipolaire ou tétrapolaire, modèle compatible avec ton tableau",
    },
  ],
};

export const PACK_ELECTRICITE: PackMetier = {
  id: "electricite",
  nom: "Électricité",
  version: 1,
  accueil: "Qu'est-ce que tu as à poser en électricité ?",
  lexique: [
    { mot: "prise de courant", formes: ["prises de courant", "prise de courrant", "prises de courrant", "prise de courants", "prise électrique", "prises électriques", "prise 2p+t", "prises 2p+t"], sens: "prise 2P+T du logement" },
    { mot: "2P+T", formes: ["2p + t", "2 p + t", "2 p+t", "2pt"], sens: "deux pôles plus terre" },
    { mot: "va-et-vient", formes: ["va et vient", "va et viens", "va-et-viens", "vas et vient", "vas-et-vient", "vaetvient", "v et v", "vv"], sens: "une lumière commandée de deux endroits" },
    { mot: "interrupteur va-et-vient", formes: ["interrupteurs va-et-vient", "interrupteurs va et vient", "inter va et vient", "inters va et vient", "inter va-et-vient", "inters va-et-vient"], sens: "interrupteur d'un va-et-vient" },
    { mot: "interrupteur simple", formes: ["interrupteurs simples", "inter simple", "inters simples", "interupteur simple", "interupteurs simples", "interrupteur simple allumage", "interrupteurs simple allumage"], sens: "interrupteur d'un simple allumage" },
    { mot: "point lumineux", formes: ["points lumineux", "point lumineu", "pt lumineux", "pts lumineux", "points lumière", "points d'éclairage", "points éclairage"], sens: "une sortie d'éclairage et sa commande" },
    { mot: "simple allumage", formes: ["simples allumages", "simple alumage", "simple allumages"], sens: "une lumière commandée d'un seul endroit" },
    { mot: "DCL", formes: ["d c l", "boîte dcl", "boîtes dcl", "boitier dcl", "boitiers dcl", "point de centre", "points de centre"], sens: "boîte de connexion du luminaire" },
    { mot: "boîte d'encastrement", formes: ["boîtes d'encastrement", "boite encastrement", "boites encastrement", "boîtier d'encastrement", "boîtiers d'encastrement", "pot d'encastrement", "pots d'encastrement"], sens: "boîte encastrée qui reçoit l'appareillage" },
    { mot: "sortie de câble", formes: ["sorties de câble", "sortie câble", "sorties câble", "sortie de câbles", "sorties de câbles"], sens: "raccordement fixe d'un appareil (plaque, four, radiateur)" },
    { mot: "RJ45", formes: ["rj 45", "rj-45", "r j 45", "rg45", "rg 45"], sens: "prise réseau" },
    { mot: "prise RJ45", formes: ["prises rj45", "prises rj 45", "prise rj 45"], sens: "prise réseau" },
    { mot: "prise TV", formes: ["prises tv", "prise télé", "prises télé", "prise tele", "prises tele", "prises télévision", "prises antenne", "prises coaxiales"], sens: "prise d'antenne" },
    { mot: "câble électrique", formes: ["câbles électriques", "cable elec", "cables elec", "cable electric"], sens: "plusieurs conducteurs sous une même gaine" },
    { mot: "fil électrique", formes: ["fils électriques", "fil elec", "fils elec"], sens: "un seul conducteur isolé" },
    { mot: "R2V", formes: ["r 2 v", "ro2v", "r02v", "u1000 r2v", "u-1000 r2v", "u 1000 r2v"], sens: "câble rigide courant du logement" },
    { mot: "H07VU", formes: ["h07v-u", "h07 vu", "h07v u", "ho7vu", "h07 v u"], sens: "fil rigide à un conducteur" },
    { mot: "gaine ICTA", formes: ["gaines icta", "icta", "gaine ikta", "ikta", "gaine icta 3422", "icta 3422"], sens: "gaine annelée souple pour passer les fils" },
    { mot: "couronne", formes: ["courone", "courones", "courronne", "courronnes"], sens: "rouleau de câble, de fil ou de gaine" },
    { mot: "tableau électrique", formes: ["tableaux électriques", "tableau elec", "tableaux elec", "tablo electrique", "tableau electric"], sens: "coffret qui reçoit les protections" },
    { mot: "disjoncteur", formes: ["disjonteur", "disjonteurs", "dijoncteur", "dijoncteurs", "disjoncteure", "disjoncteurs divisionnaires"], sens: "protection d'un circuit" },
    { mot: "interrupteur différentiel", formes: ["interrupteurs différentiels", "inter différentiel", "inters différentiels", "inter diff", "inters diff", "interrupteur diff", "interrupteurs diff"], sens: "protection des personnes, en tête de rangée" },
    { mot: "différentiel", formes: ["differenciel", "differenciels", "diferentiel", "diferentiels"], sens: "interrupteur différentiel" },
    { mot: "saillie", formes: ["sailli", "saillis", "sayie"], sens: "pose apparente, sans encastrer" },
  ],
  ouvrages: [prise, priseSpecialisee, pointLumineux, vaEtVient, priseRj45, priseTv, cable, gaine, tableau, disjoncteur, differentiel],
  questionsTypes: [
    "Combien de prises de courant ?",
    "Encastré en cloison sèche, en maçonnerie, ou en saillie ?",
    "Combien de va-et-vient ?",
    "Combien de boîtes DCL ?",
    "Quelle longueur de câble, et en quelle section ?",
    "Quel diamètre de gaine ?",
    "Combien de disjoncteurs, et de quel calibre ?",
  ],
};
