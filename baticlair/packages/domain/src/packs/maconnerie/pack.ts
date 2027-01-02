import { MARGE, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, RegleDeBesoin, Vente } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK MAÇONNERIE. Uniquement de la géométrie et des comptes :
 * - blocs = surface du mur ÷ surface d'un bloc, joint compris (c'est le FORMAT du bloc qui donne le nombre au m² :
 *   20 × 50 cm de face = 10 au m², 25 × 50 = 8 ; béton cellulaire 62,5 × 25 = 6,4, 60 × 25 = 6,67) ;
 * - béton, chape, hérisson = surface × épaisseur dite (ou longueur × largeur × hauteur), en m³ ;
 * - treillis = surface ÷ surface du panneau, film = surface ÷ surface du rouleau, SANS recouvrement (dit dans le calcul) ;
 * - chaînage = longueur ÷ 6 m (armatures) et ÷ 0,50 m (blocs en U).
 * Formats relevés dans `referentiels/metiers/maconnerie.md` (S1 blocs 50 × 20 et bloc U 2 au mètre, S4 béton cellulaire
 * 62,5 × 25, S6 treillis 6 × 2,40 m et 3,60 × 2,40 m, S9 armatures en 6 m, S13 film 6 × 25 m).
 * Ce qui dépend du produit ou de l'habitude n'est JAMAIS supposé : dosage du ciment, consommation d'un mortier en sacs,
 * nombre de briques au m² (demandés à l'artisan) ; mortier de montage, colle, aciers, sable et gravier (rappelés).
 */

const BLOC: Vente = vente(1, "bloc", "blocs");
const M3: Vente = { ...vente(1, "m³", "m³"), detailSousUnite: true };
const KG: Vente = vente(1, "kg", "kg");

const surface = (question: string, mots: string[], max = 1000): ChampDeFiche => nb("surface", "Surface", question, "m2", { mots: [...mots, "surface"], min: 1, max });
const epaisseurCm = (question: string, min: number, max: number): ChampDeFiche => nb("epaisseur", "Épaisseur", question, "cm", { mots: ["epaisseur", "epais", "d epaisseur"], min, max });

/** Sans marge dite, les quantités sont nettes : le rappel le dit, avec ce que le calcul ne compte pas. */
const net = (quoi: string) => (d: Donnees): string[] => (typeof d.marge === "number" ? [] : [`${quoi} : dis-moi ton pourcentage de marge si tu en veux une.`]);

// ───────────────────────────── Murs ─────────────────────────────

/** Les façons de dire l'épaisseur d'un parpaing (« parpaings de 20 », « en 20 », « 20 20 50 »). Jamais « de 20 » seul : ce peut être une longueur. */
const epaisseurDite = (n: string): string[] => [
  ...["parpaing", "parpaings", "bloc", "blocs", "agglo", "agglos", "creux", "plein", "pleins", "beton", "bancher"].map((m) => `${m} de ${n}`),
  `en ${n}`,
  `epaisseur ${n}`,
  `epaisseur de ${n}`,
  `${n} 20 50`,
  `${n}x20x50`,
  `${n} x 20 x 50`,
];

const blocsChamps: ChampDeFiche[] = [
  surface("Quelle surface de mur en parpaings, en m² (ouvertures déduites) ?", ["mur", "de mur", "parpaing"], 500),
  ch("epaisseur", "Épaisseur des parpaings", "Quelle épaisseur de parpaing : 10, 15, 20 ou 25 cm ?", [
    ["10", "10 cm", ...epaisseurDite("10")],
    ["15", "15 cm", ...epaisseurDite("15")],
    ["20", "20 cm", ...epaisseurDite("20")],
    ["25", "25 cm", ...epaisseurDite("25")],
  ]),
  ch("format", "Format des parpaings", "Tes parpaings : face de 20 × 50 (10 au m²) ou de 25 × 50 (8 au m²) ?", [
    ["20x50", "20 × 50 (10 au m²)", "20 x 50", "20x50", "50 x 20", "50x20", "20 par 50", "10 au m2", "10 au metre carre", "standard", "classique", "20 50", "10x20x50", "15x20x50", "20x20x50"],
    ["25x50", "25 × 50 (8 au m²)", "25 x 50", "25x50", "50 x 25", "50x25", "25 par 50", "8 au m2", "8 au metre carre", "25 de haut"],
  ]),
  ch("type", "Type de bloc", "Tes blocs sont creux, pleins ou à bancher ?", [
    ["creux", "Creux", "creux"],
    ["plein", "Plein", "plein", "pleins"],
    ["bancher", "À bancher", "a bancher", "bloc a bancher", "bancher"],
  ], { facultatif: true }),
  MARGE,
];

const AU_M2: Record<string, number> = { "20x50": 10, "25x50": 8 };
const blocNom = (d: Donnees): string => `Bloc béton${d.type ? ` ${choisi(blocsChamps, "type", d, "")}` : ""}, épaisseur ${choisi(blocsChamps, "epaisseur", d, "à préciser")}`;
const blocCle = (d: Donnees): string => `${d.type ?? "?"}-${d.epaisseur ?? "?"}-${d.format ?? "?"}-${marge(d)}`;
const blocPrecision = (d: Donnees): string => [d.type ? "" : "creux ou plein", "à la palette ou au détail"].filter(Boolean).join(", ");

const murBlocs: OuvrageDePack = {
  id: "mur-blocs-beton",
  libelle: "Mur en parpaings",
  mots: ["parpaing", "mur en parpaing", "mur de parpaing", "bloc beton", "blocs beton", "mur en bloc beton", "mur en blocs beton", "bloc creux", "blocs creux", "bloc a bancher", "mur en agglo", "mur en agglos", "agglo creux", "agglos creux"],
  champs: blocsChamps,
  besoins: [
    {
      cle: (d) => `blocs-${blocCle(d)}`,
      designation: (d) => `${blocNom(d)}, face ${d.format === "25x50" ? "25 × 50" : "20 × 50"} cm`,
      si: (d) => typeof d.format === "string" && AU_M2[d.format] !== undefined,
      depend: ["surface"],
      // Géométrie : un bloc de 20 × 50 cm de face, joint compris, couvre 0,10 m².
      besoin: (v, d) => v.surface! * AU_M2[d.format as string]!,
      detail: (v, d) => `${fr(v.surface!)} m² × ${AU_M2[d.format as string]} blocs par m² (face ${d.format === "25x50" ? "25 × 50" : "20 × 50"} cm, joint compris)`,
      unite: "u",
      perte: marge,
      vente: BLOC,
      aPreciser: blocPrecision,
    },
    {
      // Format non dit : on ne suppose pas le nombre de blocs au m², on donne la surface à monter.
      cle: (d) => `blocs-${blocCle(d)}`,
      designation: (d) => `${blocNom(d)}, format à préciser`,
      si: (d) => typeof d.format !== "string" || AU_M2[d.format] === undefined,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² de mur à monter`,
      unite: "m2",
      perte: marge,
      vente: vente(1, "m² de mur", "m² de mur"),
      aPreciser: (d) => ["format du bloc (le nombre de blocs en dépend)", blocPrecision(d)].join(", "),
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    d.type === "bancher" ? "Blocs à bancher : béton de remplissage et aciers à voir avec ton négoce." : "Mortier de montage (ou ciment et sable) : à voir avec ton négoce.",
    "Blocs d'angle, blocs en U, linteaux : dis-les moi si tu en veux.",
  ],
};

const briquesChamps: ChampDeFiche[] = [
  surface("Quelle surface de mur en briques, en m² (ouvertures déduites) ?", ["mur", "de mur", "brique"], 500),
  ch("pose", "Type de brique", "Briques à coller (rectifiées) ou à maçonner au mortier ?", [
    ["collee", "À coller (rectifiée)", "brique rectifiee", "rectifiee", "rectifiees", "a coller", "collee", "collees", "joint mince"],
    ["maconnee", "À maçonner", "a maconner", "maconnee", "maconnees", "au mortier", "traditionnelle", "traditionnelles", "joint epais"],
  ]),
  epaisseurCm("Quelle épaisseur de brique, en centimètres ?", 3, 50),
  nb("par_m2", "Nombre de briques au m²", "Combien de briques au m² (c'est écrit sur la fiche de ta brique) ?", "par m²", { mots: ["au m2", "au metre carre", "par m2"], min: 4, max: 150 }),
  MARGE,
];

const briqueNom = (d: Donnees): string => `Brique de mur ${d.pose === "collee" ? "rectifiée à coller" : d.pose === "maconnee" ? "à maçonner" : "(à coller ou à maçonner : à préciser)"}, épaisseur ${typeof d.epaisseur === "number" ? `${fr(d.epaisseur)} cm` : "à préciser"}`;

const murBriques: OuvrageDePack = {
  id: "mur-briques",
  libelle: "Mur en briques",
  mots: ["mur en brique", "mur de brique", "brique", "brique rectifiee", "brique de mur", "monomur"],
  champs: briquesChamps,
  besoins: [
    {
      cle: (d) => `briques-${d.pose ?? "?"}-${d.epaisseur ?? "?"}-${d.par_m2 ?? "?"}-${marge(d)}`,
      designation: (d) => `${briqueNom(d)}${typeof d.par_m2 === "number" ? ` (${fr(d.par_m2)} au m²)` : ""}`,
      // Le nombre au m² vient de la fiche de la brique, dit par l'artisan : sans lui, pas de quantité.
      depend: ["surface", "par_m2"],
      besoin: (v) => v.surface! * v.par_m2!,
      detail: (v) => `${fr(v.surface!)} m² × ${fr(v.par_m2!)} briques par m² (dit par toi)`,
      unite: "u",
      perte: marge,
      vente: vente(1, "brique", "briques"),
      aPreciser: "modèle et dimensions de la brique, à la palette ou au détail",
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    d.pose === "collee" ? "Mortier-colle à joint mince et rouleau applicateur : à voir avec ton négoce." : "Mortier de montage (ou ciment et sable) : à voir avec ton négoce.",
    "Briques d'angle, linteaux, briques de chaînage : dis-les moi si tu en veux.",
  ],
};

/** Surface de face d'un bloc de béton cellulaire, en m² : 0,625 × 0,25 et 0,60 × 0,25. */
const CELLULAIRE: Record<string, { m2: number; face: string; m2Dit: string }> = {
  "62.5x25": { m2: 0.15625, face: "62,5 × 25", m2Dit: "0,15625" },
  "60x25": { m2: 0.15, face: "60 × 25", m2Dit: "0,15" },
};

const cellulaireChamps: ChampDeFiche[] = [
  surface("Quelle surface de mur en béton cellulaire, en m² (ouvertures déduites) ?", ["mur", "de mur", "beton cellulaire"], 500),
  epaisseurCm("Quelle épaisseur de bloc, en centimètres ?", 5, 50),
  ch("format", "Format des blocs", "Quel format de bloc (longueur × hauteur) : 62,5 × 25 ou 60 × 25 ?", [
    ["62.5x25", "62,5 × 25 cm", "62,5 x 25", "62,5x25", "62.5 x 25", "62.5x25", "62,5 par 25", "625 x 250", "625x250"],
    ["60x25", "60 × 25 cm", "60 x 25", "60x25", "60 par 25", "600 x 250", "600x250"],
  ]),
  MARGE,
];

const cellulaireNom = (d: Donnees): string => `Bloc de béton cellulaire, épaisseur ${typeof d.epaisseur === "number" ? `${fr(d.epaisseur)} cm` : "à préciser"}`;
const cellulaireCle = (d: Donnees): string => `cellulaire-${d.epaisseur ?? "?"}-${d.format ?? "?"}-${marge(d)}`;
const cellulaireConnu = (d: Donnees): boolean => typeof d.format === "string" && CELLULAIRE[d.format] !== undefined;

const murCellulaire: OuvrageDePack = {
  id: "mur-beton-cellulaire",
  libelle: "Mur en béton cellulaire",
  mots: ["beton cellulaire", "mur en beton cellulaire", "bloc beton cellulaire", "blocs beton cellulaire", "bloc de beton cellulaire", "blocs de beton cellulaire", "mur en bloc beton cellulaire", "mur en blocs beton cellulaire", "mur en bloc de beton cellulaire", "mur en blocs de beton cellulaire", "bloc cellulaire", "blocs cellulaires"],
  champs: cellulaireChamps,
  besoins: [
    {
      cle: cellulaireCle,
      designation: (d) => `${cellulaireNom(d)}, format ${CELLULAIRE[d.format as string]!.face} cm`,
      si: cellulaireConnu,
      depend: ["surface"],
      besoin: (v, d) => v.surface! / CELLULAIRE[d.format as string]!.m2,
      detail: (v, d) => `${fr(v.surface!)} m² ÷ ${CELLULAIRE[d.format as string]!.m2Dit} m² par bloc (${CELLULAIRE[d.format as string]!.face} cm)`,
      unite: "u",
      perte: marge,
      vente: BLOC,
      aPreciser: "à la palette ou au détail",
    },
    {
      cle: cellulaireCle,
      designation: (d) => `${cellulaireNom(d)}, format à préciser`,
      si: (d) => !cellulaireConnu(d),
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² de mur à monter`,
      unite: "m2",
      perte: marge,
      vente: vente(1, "m² de mur", "m² de mur"),
      aPreciser: "format du bloc (le nombre de blocs en dépend)",
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Mortier-colle pour béton cellulaire : à voir avec ton négoce.", "Blocs en U, linteaux, blocs d'angle : dis-les moi si tu en veux."],
};

// ───────────────────────────── Béton : dalle, semelle ─────────────────────────────

const BETON = ch("beton", "Béton", "Béton livré en toupie, ou tu le gâches toi-même ?", [
  ["pret", "Livré en toupie", "toupie", "pret a l emploi", "livre", "centrale", "camion"],
  ["gache", "Je le gâche moi-même", "gache", "je gache", "je le gache", "betonniere", "moi meme", "sur place", "a la main"],
]);

const DOSAGE = nb("dosage", "Dosage en ciment", "Tu doses à combien de kg de ciment par m³ de béton ?", "kg/m³", { mots: ["dose a", "dosage", "dosee a", "kg de ciment"], min: 150, max: 500, si: (d) => d.beton === "gache" });

/** Les deux lignes d'un béton coulé : le béton livré au m³, ou le ciment du béton gâché (au dosage DIT). */
function reglesBeton(usage: string, cle: string, depend: string[], volume: (v: Readonly<Record<string, number>>) => number, cotes: (v: Readonly<Record<string, number>>) => string): RegleDeBesoin[] {
  return [
    {
      cle: (d) => `beton-${cle}-${d.beton ?? "?"}-${marge(d)}`,
      designation: (d) => (d.beton === "pret" ? `Béton prêt à l'emploi pour ${usage}` : `Béton pour ${usage} (livré ou à gâcher : à préciser)`),
      si: (d) => d.beton !== "gache",
      depend,
      besoin: volume,
      detail: cotes,
      unite: "m3",
      perte: marge,
      vente: M3,
      aPreciser: "classe du béton (résistance, consistance) et accès du camion",
    },
    {
      cle: (d) => `ciment-${cle}-${d.dosage ?? "?"}-${marge(d)}`,
      designation: (d) => `Ciment pour béton de ${usage}${typeof d.dosage === "number" ? `, dosé à ${fr(d.dosage)} kg par m³` : ""}`,
      si: (d) => d.beton === "gache",
      depend: [...depend, "dosage"],
      besoin: (v) => volume(v) * v.dosage!,
      detail: (v) => `${fr(volume(v))} m³ de béton (${cotes(v)}) × ${fr(v.dosage!)} kg de ciment par m³ (dit par toi)`,
      unite: "kg",
      perte: marge,
      vente: KG,
      aPreciser: "type de ciment et taille des sacs (25 ou 35 kg)",
    },
  ];
}

/** Béton gâché : le volume est sûr, les proportions de sable et de gravier ne se supposent pas. */
const rappelGache = (d: Donnees, vol: number | null): string[] => (d.beton === "gache" ? [`Béton gâché sur place${vol === null ? "" : ` (${fr(vol)} m³)`} : sable et gravier, ou mélange à béton, à voir avec ton négoce.`] : []);
const num = (d: Donnees, ...cles: string[]): number[] | null => (cles.every((c) => typeof d[c] === "number") ? cles.map((c) => d[c] as number) : null);

const dalle: OuvrageDePack = {
  id: "dalle-beton",
  libelle: "Dalle béton",
  mots: ["dalle beton", "dalle beton arme", "dallage", "couler une dalle", "coule une dalle", "dalle a couler", "dalle de garage", "dalle de terrasse beton"],
  champs: [
    surface("Quelle surface de dalle, en m² ?", ["dalle", "de dalle", "dallage"], 2000),
    epaisseurCm("Quelle épaisseur de dalle, en centimètres ?", 5, 40),
    BETON,
    DOSAGE,
    MARGE,
  ],
  besoins: reglesBeton("dalle", "dalle", ["surface", "epaisseur"], (v) => (v.surface! * v.epaisseur!) / 100, (v) => `${fr(v.surface!)} m² × ${fr(v.epaisseur!)} cm d'épaisseur`),
  rappels: (d) => {
    const n = num(d, "surface", "epaisseur");
    return [...rappelMarge(d), ...rappelGache(d, n ? (n[0]! * n[1]!) / 100 : null), "Treillis soudé, film polyane, hérisson : dis-les moi si tu en veux, je les compte."];
  },
};

const semelle: OuvrageDePack = {
  id: "semelle-filante",
  libelle: "Semelle de fondation",
  mots: ["semelle filante", "semelle de fondation", "semelle beton", "fondation", "fondation filante"],
  champs: [
    nb("longueur", "Longueur de semelle", "Quelle longueur de semelle en tout, en mètres ?", "m", { mots: ["semelle", "fondation", "longueur", "de long", "lineaire"], min: 1, max: 500 }),
    nb("largeur", "Largeur de semelle", "Quelle largeur de semelle, en centimètres ?", "cm", { mots: ["largeur", "de large", "large"], min: 20, max: 200 }),
    nb("hauteur", "Hauteur de béton", "Quelle hauteur de béton dans la semelle, en centimètres ?", "cm", { mots: ["hauteur", "de haut", "haut", "epaisseur", "epais"], min: 10, max: 150 }),
    BETON,
    DOSAGE,
    MARGE,
  ],
  besoins: reglesBeton("semelles de fondation", "semelle", ["longueur", "largeur", "hauteur"], (v) => (v.longueur! * v.largeur! * v.hauteur!) / 10000, (v) => `${fr(v.longueur!)} m × ${fr(v.largeur!)} cm × ${fr(v.hauteur!)} cm`),
  rappels: (d) => {
    const n = num(d, "longueur", "largeur", "hauteur");
    return [...rappelMarge(d), ...rappelGache(d, n ? (n[0]! * n[1]! * n[2]!) / 10000 : null), "Armatures de semelle et attentes : à voir avec ton négoce."];
  },
};

// ───────────────────────────── Chaînage ─────────────────────────────

const chainage: OuvrageDePack = {
  id: "chainage",
  libelle: "Chaînage",
  mots: ["chainage", "chainage horizontal", "ceinture beton"],
  champs: [
    nb("longueur", "Longueur de chaînage", "Quelle longueur de chaînage en tout, en mètres ?", "m", { mots: ["chainage", "longueur", "de long", "lineaire"], min: 1, max: 500 }),
    ch("armature", "Armatures toutes faites", "Tu prends des armatures toutes faites, en longueurs de 6 m ?", [
      ["oui", "Oui", "oui", "armature", "avec armature", "armature toute faite", "armatures toutes faites", "prefabriquee", "prefabriquees"],
      ["non", "Non", "non", "sans armature", "pas d armature", "armature deja", "j ai les armatures"],
    ]),
    ch("blocs_u", "Blocs en U", "Tu le coules dans des blocs en U ?", [
      ["oui", "Oui", "oui", "bloc en u", "avec bloc en u", "dans des bloc en u"],
      ["non", "Non", "non", "sans bloc en u", "pas de bloc en u", "coffrage", "coffre", "planche de coffrage"],
    ]),
    MARGE,
  ],
  besoins: [
    {
      cle: (d) => `armature-chainage-${marge(d)}`,
      designation: "Armature de chaînage toute faite",
      si: (d) => d.armature === "oui",
      depend: ["longueur"],
      besoin: (v) => v.longueur!,
      detail: (v) => `${fr(v.longueur!)} m de chaînage, recouvrements non comptés`,
      unite: "m",
      perte: marge,
      vente: vente(6, "longueur de 6 m", "longueurs de 6 m"),
      aPreciser: "section de l'armature (nombre et diamètre des fers)",
    },
    {
      cle: (d) => `blocs-u-${marge(d)}`,
      designation: "Bloc béton en U pour chaînage, longueur 50 cm",
      si: (d) => d.blocs_u === "oui",
      depend: ["longueur"],
      besoin: (v) => v.longueur! / 0.5,
      detail: (v) => `${fr(v.longueur!)} m ÷ 0,50 m par bloc`,
      unite: "u",
      perte: marge,
      vente: BLOC,
      aPreciser: "épaisseur du bloc en U (celle de ton mur)",
    },
  ],
  rappels: (d) => [...net("Longueurs nettes, sans recouvrement des armatures ni coupe")(d), "Béton de remplissage du chaînage et équerres d'angle : à voir avec ton négoce."],
};

// ───────────────────────────── Sous la dalle : treillis, film, hérisson ─────────────────────────────

const PANNEAU: Record<string, { m2: number; nom: string }> = {
  "6x2.4": { m2: 14.4, nom: "6 × 2,40 m" },
  "3.6x2.4": { m2: 8.64, nom: "3,60 × 2,40 m" },
};

const treillisChamps: ChampDeFiche[] = [
  surface("Quelle surface à couvrir en treillis soudé, en m² ?", ["treillis", "de treillis", "treillis soude", "a couvrir"], 2000),
  ch("panneau", "Format des panneaux", "Quel format de panneau : 6 × 2,40 m ou 3,60 × 2,40 m ?", [
    ["6x2.4", "6 × 2,40 m", "6 x 2,40", "6x2,40", "6 x 2.40", "6 par 2,40", "6 x 2,4", "6x2,4", "grand panneau", "grands panneaux", "st25c"],
    ["3.6x2.4", "3,60 × 2,40 m", "3,60 x 2,40", "3,60x2,40", "3,6 x 2,4", "3.60 x 2.40", "3,60 par 2,40", "petit panneau", "petits panneaux"],
  ]),
  MARGE,
];

const panneauConnu = (d: Donnees): boolean => typeof d.panneau === "string" && PANNEAU[d.panneau] !== undefined;

const treillis: OuvrageDePack = {
  id: "treillis-soude",
  libelle: "Treillis soudé",
  mots: ["treillis soude", "treillis", "panneau de treillis", "panneaux de treillis"],
  champs: treillisChamps,
  besoins: [
    {
      cle: (d) => `treillis-${d.panneau ?? "?"}-${marge(d)}`,
      designation: (d) => `Treillis soudé en panneaux de ${PANNEAU[d.panneau as string]!.nom}`,
      si: panneauConnu,
      depend: ["surface"],
      besoin: (v, d) => v.surface! / PANNEAU[d.panneau as string]!.m2,
      detail: (v, d) => `${fr(v.surface!)} m² ÷ ${fr(PANNEAU[d.panneau as string]!.m2)} m² par panneau, recouvrements non comptés`,
      unite: "panneau",
      perte: marge,
      vente: (d) => vente(1, `panneau de ${PANNEAU[d.panneau as string]!.nom}`, `panneaux de ${PANNEAU[d.panneau as string]!.nom}`),
      aPreciser: "type de treillis (maille et diamètre des fils)",
    },
    {
      cle: (d) => `treillis-?-${marge(d)}`,
      designation: "Treillis soudé, format de panneau à préciser",
      si: (d) => !panneauConnu(d),
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² à couvrir, recouvrements non comptés`,
      unite: "m2",
      perte: marge,
      vente: vente(1, "m² à couvrir", "m² à couvrir"),
      aPreciser: "format des panneaux, type de treillis (maille et diamètre des fils)",
    },
  ],
  rappels: (d) => [...net("Treillis compté net, sans recouvrement entre panneaux ni chute")(d), "Cales (distanciers) et fil à ligaturer : à voir avec ton négoce."],
};

const ROULEAU: Record<string, { m2: number; nom: string }> = {
  "150": { m2: 150, nom: "150 m² (6 × 25 m)" },
  "100": { m2: 100, nom: "100 m² (4 × 25 m)" },
};

const polyaneChamps: ChampDeFiche[] = [
  surface("Quelle surface à couvrir en film polyane, en m² ?", ["polyane", "de polyane", "film", "de film", "a couvrir"], 2000),
  ch("rouleau", "Format du rouleau", "Quel rouleau : 150 m² (6 × 25 m) ou 100 m² (4 × 25 m) ?", [
    ["150", "150 m² (6 × 25 m)", "rouleau de 150", "rouleaux de 150", "6 x 25", "6x25", "6 par 25"],
    ["100", "100 m² (4 × 25 m)", "rouleau de 100", "rouleaux de 100", "4 x 25", "4x25", "4 par 25"],
  ]),
  ch("micron", "Épaisseur du film", "Quelle épaisseur de film : 150 ou 200 microns ?", [
    ["150", "150 microns", "150 micron", "150 mu", "150 µ", "150µ"],
    ["200", "200 microns", "200 micron", "200 mu", "200 µ", "200µ"],
  ], { facultatif: true }),
  MARGE,
];

const rouleauConnu = (d: Donnees): boolean => typeof d.rouleau === "string" && ROULEAU[d.rouleau] !== undefined;
const filmNom = (d: Donnees): string => `Film polyane (polyéthylène)${d.micron ? ` ${choisi(polyaneChamps, "micron", d, "")}` : ""}`;
const filmPrecision = (d: Donnees): string | undefined => (d.micron ? undefined : "épaisseur du film (en microns)");

const polyane: OuvrageDePack = {
  id: "film-polyane",
  libelle: "Film polyane",
  mots: ["polyane", "film polyane", "film sous dalle", "film sous dallage"],
  champs: polyaneChamps,
  besoins: [
    {
      cle: (d) => `polyane-${d.rouleau ?? "?"}-${d.micron ?? "?"}-${marge(d)}`,
      designation: filmNom,
      si: rouleauConnu,
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² à couvrir, recouvrements et relevés non comptés`,
      unite: "m2",
      perte: marge,
      vente: (d) => {
        const r = ROULEAU[d.rouleau as string]!;
        return vente(r.m2, `rouleau de ${r.nom}`, `rouleaux de ${r.nom}`);
      },
      aPreciser: filmPrecision,
    },
    {
      cle: (d) => `polyane-?-${d.micron ?? "?"}-${marge(d)}`,
      designation: (d) => `${filmNom(d)}, format de rouleau à préciser`,
      si: (d) => !rouleauConnu(d),
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² à couvrir, recouvrements et relevés non comptés`,
      unite: "m2",
      perte: marge,
      vente: vente(1, "m² à couvrir", "m² à couvrir"),
      aPreciser: (d) => ["format du rouleau", filmPrecision(d)].filter(Boolean).join(", "),
    },
  ],
  rappels: (d) => [...net("Film compté net, sans recouvrement entre lés ni relevé en rive")(d), "Adhésif de jonction des lés : à voir avec ton négoce."],
};

const herisson: OuvrageDePack = {
  id: "herisson",
  libelle: "Hérisson",
  mots: ["herisson", "herisson sous dalle", "herisson sous dallage"],
  champs: [
    surface("Quelle surface de hérisson, en m² ?", ["herisson", "de herisson", "d herisson"], 2000),
    epaisseurCm("Quelle épaisseur de hérisson, en centimètres ?", 5, 60),
    MARGE,
  ],
  besoins: [
    {
      cle: (d) => `herisson-${marge(d)}`,
      designation: "Cailloux (pierre concassée) pour hérisson",
      depend: ["surface", "epaisseur"],
      besoin: (v) => (v.surface! * v.epaisseur!) / 100,
      detail: (v) => `${fr(v.surface!)} m² × ${fr(v.epaisseur!)} cm d'épaisseur, volume en place`,
      unite: "m3",
      perte: marge,
      vente: M3,
      aPreciser: "calibre des cailloux, vente au m³, à la tonne ou en big bag",
    },
  ],
  rappels: (d) => [...net("Volume en place, sans tassement ni perte")(d), "Sable de réglage ou géotextile : dis-les moi si tu en veux."],
};

// ───────────────────────────── Chape ─────────────────────────────

const chapeChamps: ChampDeFiche[] = [
  surface("Quelle surface de chape, en m² ?", ["chape", "de chape"], 2000),
  epaisseurCm("Quelle épaisseur de chape, en centimètres ?", 1, 15),
  ch("type", "Type de chape", "Quelle chape : fluide livrée en toupie, mortier en sacs, ou gâchée sur place ?", [
    ["fluide", "Fluide, en toupie", "fluide", "liquide", "toupie", "livree", "anhydrite"],
    ["sacs", "Mortier en sacs", "en sac", "en sacs", "sac", "mortier en sac", "pret a gacher"],
    ["gache", "Gâchée sur place", "gachee", "gache", "je gache", "betonniere", "sur place", "ciment et sable", "sable et ciment", "traditionnelle"],
  ]),
  nb("conso", "Consommation du mortier en sacs", "Ton mortier en sacs : combien de kg par m² et par cm d'épaisseur (lu sur le sac) ?", "kg par m² et par cm", { mots: ["kg par m2", "kg au m2", "kilos par m2", "kilos au m2"], min: 10, max: 30, si: (d) => d.type === "sacs" }),
  nb("dosage", "Dosage en ciment", "Tu doses à combien de kg de ciment par m³ de mortier ?", "kg/m³", { mots: ["dose a", "dosage", "dosee a", "kg de ciment"], min: 150, max: 600, si: (d) => d.type === "gache" }),
  MARGE,
];

const volChape = (v: Readonly<Record<string, number>>): number => (v.surface! * v.epaisseur!) / 100;
const cotesChape = (v: Readonly<Record<string, number>>): string => `${fr(v.surface!)} m² × ${fr(v.epaisseur!)} cm d'épaisseur`;

const chape: OuvrageDePack = {
  id: "chape",
  libelle: "Chape",
  mots: ["une chape", "chape ciment", "chape de ciment", "chape mortier", "chape traditionnelle", "chape fluide", "chape liquide", "chape maigre"],
  champs: chapeChamps,
  besoins: [
    {
      cle: (d) => `chape-${d.type ?? "?"}-${marge(d)}`,
      designation: (d) => (d.type === "fluide" ? "Chape fluide livrée en toupie" : "Mortier de chape (fluide, en sacs ou à gâcher : à préciser)"),
      si: (d) => d.type !== "sacs" && d.type !== "gache",
      depend: ["surface", "epaisseur"],
      besoin: volChape,
      detail: cotesChape,
      unite: "m3",
      perte: marge,
      vente: M3,
      aPreciser: (d) => (d.type === "fluide" ? "nature de la chape fluide (ciment ou anhydrite) et accès du camion" : undefined),
    },
    {
      cle: (d) => `chape-sacs-${d.conso ?? "?"}-${marge(d)}`,
      designation: "Mortier de chape prêt à gâcher, en sacs",
      si: (d) => d.type === "sacs",
      depend: ["surface", "epaisseur", "conso"],
      besoin: (v) => v.surface! * v.epaisseur! * v.conso!,
      detail: (v) => `${cotesChape(v)} × ${fr(v.conso!)} kg par m² et par cm (lu sur le sac)`,
      unite: "kg",
      perte: marge,
      vente: KG,
      aPreciser: "taille des sacs (25, 30 ou 35 kg)",
    },
    {
      cle: (d) => `chape-ciment-${d.dosage ?? "?"}-${marge(d)}`,
      designation: (d) => `Ciment pour chape${typeof d.dosage === "number" ? `, dosée à ${fr(d.dosage)} kg par m³` : ""}`,
      si: (d) => d.type === "gache",
      depend: ["surface", "epaisseur", "dosage"],
      besoin: (v) => volChape(v) * v.dosage!,
      detail: (v) => `${fr(volChape(v))} m³ de mortier (${cotesChape(v)}) × ${fr(v.dosage!)} kg de ciment par m³ (dit par toi)`,
      unite: "kg",
      perte: marge,
      vente: KG,
      aPreciser: "type de ciment et taille des sacs (25 ou 35 kg)",
    },
  ],
  rappels: (d) => {
    const n = num(d, "surface", "epaisseur");
    return [
      ...rappelMarge(d),
      ...(d.type === "gache" ? [`Chape gâchée sur place${n ? ` (${fr((n[0]! * n[1]!) / 100)} m³)` : ""} : sable à chape à voir avec ton négoce.`] : []),
      "Bande de rive, film polyane, treillis de chape : dis-les moi si tu en veux.",
    ];
  },
};

export const PACK_MACONNERIE: PackMetier = {
  id: "maconnerie",
  nom: "Maçonnerie",
  version: 1,
  accueil: "Qu'est-ce que tu as à faire en maçonnerie ?",
  lexique: [
    { mot: "parpaing", formes: ["parpin", "parpins", "parpain", "parpains", "perpaing", "perpaings", "parping", "parpaing beton", "parpaings beton"], sens: "bloc de béton à maçonner (aussi appelé agglo)" },
    { mot: "bloc à bancher", formes: ["blocs a bancher", "bloc banche", "blocs banches", "bloc de coffrage", "blocs de coffrage", "bloc coffrant", "blocs coffrants"], sens: "bloc creux que l'on remplit de béton" },
    { mot: "béton cellulaire", formes: ["beton celulaire", "beton cellullaire", "betons cellulaires", "beton cellulaires"], sens: "bloc léger et isolant, posé à la colle" },
    { mot: "dalle béton", formes: ["dalle en beton", "dalle de beton", "dale beton", "dalle betton", "dalle en beton arme"], sens: "dalle coulée en béton, sur terre-plein" },
    { mot: "semelle filante", formes: ["semelle filente", "semelles filantes", "semele filante", "semelle fillante", "semelle fil ente"], sens: "fondation continue sous un mur" },
    { mot: "fondation", formes: ["fondasion", "fondassion", "fondacion"], sens: "béton coulé en fouille, qui porte le mur" },
    { mot: "chaînage", formes: ["chenage", "chainnage", "chaynage", "chainages"], sens: "ceinture en béton armé qui relie les murs" },
    { mot: "bloc en U", formes: ["bloc u", "blocs u", "blocs en u", "bloc de chainage", "blocs de chainage"], sens: "bloc en forme de U, coffrage du chaînage ou du linteau" },
    { mot: "armature", formes: ["ferraille", "ferrailles", "feraille", "ferraillage", "armatures"], sens: "aciers du béton armé" },
    { mot: "treillis soudé", formes: ["treilli soude", "treillis soudes", "trellis soude", "treilli", "trellis"], sens: "panneau de fils d'acier soudés, pour armer une dalle" },
    { mot: "polyane", formes: ["polyanne", "poliane", "polianne", "polyan", "film polyethylene", "film polyetylene", "film plastique sous dalle"], sens: "film plastique posé sous la dalle" },
    { mot: "hérisson", formes: ["erisson", "herison", "herrisson", "herissonnage", "herissonage"], sens: "couche de cailloux sous la dalle" },
    { mot: "chape", formes: ["chappe", "chappes"], sens: "couche de mortier qui met le sol à niveau" },
    { mot: "toupie", formes: ["toupi", "camion toupie", "camion malaxeur", "bpe"], sens: "camion qui livre le béton prêt à l'emploi" },
    { mot: "bétonnière", formes: ["betoniere", "betonierre", "betonneuse", "betoneuse"], sens: "machine pour gâcher le béton sur place" },
    { mot: "brique rectifiée", formes: ["brique rectifie", "briques rectifiees", "brique a coller", "briques a coller", "brique collee", "briques collees"], sens: "brique aux faces planes, posée à la colle en joint mince" },
    { mot: "épaisseur", formes: ["epaiseur", "epesseur", "eppaisseur", "epaisseure"], sens: "épaisseur du bloc, de la dalle ou de la chape" },
  ],
  ouvrages: [murBlocs, murBriques, murCellulaire, dalle, semelle, chainage, treillis, polyane, herisson, chape],
  questionsTypes: [
    "Quelle surface de mur, ouvertures déduites ?",
    "Quelle épaisseur de parpaing ?",
    "Quelle surface de dalle, et quelle épaisseur ?",
    "Béton livré en toupie, ou tu le gâches toi-même ?",
    "Quelle longueur de semelle, quelle largeur, quelle hauteur ?",
    "Quel format de panneau de treillis ?",
  ],
};
