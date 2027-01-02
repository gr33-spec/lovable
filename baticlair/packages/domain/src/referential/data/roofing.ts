import type { Fact, ParamDef, Product, Provenance, Referential } from "../model.js";
import { rule, todo } from "./kit.js";
import { TAILLES_COURANTES, TAILLES_DE_FENETRE } from "../tailles-de-fenetre.js";
import { WITHOUT_SUPPLY_UNITS } from "../../takeoff/supply.js";
import { baseDuMetier, constanteDe, tableDe } from "../base/index.js";
import type { LookupTable } from "../model.js";

/**
 * Référentiel COUVERTURE.
 *
 * Statut des données (2026-10-03) :
 *  - caractéristiques Edilians HP 10 et Soprema SOP'ÉCRAN HPV R2 : confirmées
 *    par le fondateur sur la documentation officielle des fabricants ;
 *  - règles de calcul, tableau de recouvrement de l'ardoise, pertes,
 *    conditionnements courants et HYPOTHÈSES PAR DÉFAUT (zone
 *    littorale, entraxe 60 cm) : référentiel quantitatif
 *    rédigé et validé par le fondateur (couvreur) ;
 *  - produits GÉNÉRIQUES (« faîtière standard », « écran HPV standard ») :
 *    pièces par défaut quand le devis ne nomme rien, données tirées du même
 *    référentiel ; le fournisseur propose la marque.
 *
 * Principe produit : l'artisan dépose son devis, BatiClair sort la liste
 * d'achats. Une donnée que le devis ne dit pas prend son hypothèse par défaut,
 * DITE et modifiable ; une question n'est posée que si rien ne permet de
 * calculer et que la réponse change la commande.
 */
/** Joint entre deux ardoises fibres-ciment, tiré des deux bornes du manuel Eternit (40×24 : 24,6 et 29 au m² à 70 et 120 mm). */
const JOINT_ARDOISE_FC = 0.0063;
const DRAFT = { status: "draft" } as const;
/** Réponses du fondateur aux partiels (2026-10-04). */
const FOUNDER_REPLY = { status: "verified", verifiedAt: "2026-10-04", verifiedBy: "Fondateur (couvreur)" } as const;
const FR_REPLY = "fondateur-reponses-2026-10-04";
/** Réponses du fondateur du 2026-10-05 (descentes, plomb, cuivre). */
const FR_REPLY_DESCENTES = "fondateur-reponses-2026-10-05";
const FOUNDER_REPLY_DESCENTES = { status: "verified", verifiedAt: "2026-10-05", verifiedBy: "Fondateur (couvreur)" } as const;
/** Référentiel quantitatif couverture écrit par le fondateur (couvreur), validé par lui le 2026-10-03. */
const FOUNDER_DOC = {
  status: "verified",
  verifiedAt: "2026-10-03",
  verifiedBy: "Fondateur (couvreur)",
  note: "Référentiel quantitatif couverture rédigé et validé par le fondateur.",
} as const;
/**
 * Règles présentées une par une au fondateur (couvreur), avec formule et
 * exemple chiffré, et validées par lui le 2026-10-02 (« Oui » aux 10 règles).
 */
const FOUNDER_VALIDATED = {
  status: "verified",
  verifiedAt: "2026-10-02",
  verifiedBy: "Fondateur (couvreur)",
  note: "Validée sur présentation de la formule et d'un exemple chiffré (D-2026-015).",
} as const;
const FOUNDER_CHECKED = {
  status: "verified",
  verifiedAt: "2026-10-01",
  verifiedBy: "Fondateur (documentation officielle du fabricant)",
  note: "Page et version exactes à compléter à réception du PDF.",
} as const;

const spec = (value: string, unit: string, source: string, verification: Provenance["verification"], note?: string): Fact => ({
  kind: "manufacturer_spec",
  value,
  unit,
  source,
  verification,
  version: 1,
  ...(note ? { note } : {}),
});
const packaging = (value: string, unit: string, source: string, verification: Provenance["verification"], note?: string): Fact => ({
  ...spec(value, unit, source, verification, note),
  kind: "packaging",
});
const condition = (value: string, unit: string, source: string, verification: Provenance["verification"], note?: string): Fact => ({
  ...spec(value, unit, source, verification, note),
  kind: "installation_condition",
});

/** « 1 pièce contient 1 pièce » : une définition, pas une donnée à prouver. */
const ONE_PIECE: Fact = packaging("1", "u", "definition", { status: "verified", verifiedAt: "2026-10-01", verifiedBy: "BatiClair (définition)" });
const ONE_METRE: Fact = packaging("1", "m", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (définition)" });
const BY_PIECE: Product["sellingUnits"] = [{ id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true }];
/** Liteaux : commandés au mètre ; la botte de 50 ml donne l'ordre de grandeur (référentiel du fondateur). */
const BATTEN_UNITS: Product["sellingUnits"] = [
  { id: "ml", label: { one: "ml", many: "ml" }, contains: ONE_METRE, primary: true },
  { id: "botte", label: { one: "botte de 50 ml", many: "bottes de 50 ml" }, contains: packaging("50", "m", "fondateur-referentiel-2026-10-03", FOUNDER_DOC) },
];
/** Produit GÉNÉRIQUE : la pièce par défaut quand le devis ne nomme rien (le fournisseur propose la marque). */
const generic = (id: string, family: string, label: string, shortLabel: string, extra: Partial<Product> = {}): Product => ({
  id,
  family,
  label,
  shortLabel,
  aliases: [],
  generic: true,
  attributes: {},
  sellingUnits: BY_PIECE,
  ...extra,
});
const F = "fondateur-referentiel-2026-10-03";

/**
 * BASCULE VERS LA FICHE COUVERTURE (décision du fondateur, 2026-11-19 : « le code lit cette fiche et rien d'autre »,
 * par étapes, tests verts à chaque pas). Une constante passée dans la fiche (`referentiels/couverture/constantes.json`,
 * prouvée par des chiffres confirmés de `fiche-couverture.json`) se lit ici par sa clé, jamais recopiée.
 */
const FICHE = "fiche-couverture";
/** Greg, 12 décembre 2026 : fiches officielles des fabricants relevées en ligne, une à une, le 12/12/2026. */
const FICHES_RELEVEES_14_DEC = { status: "verified", verifiedAt: "2026-12-14", verifiedBy: "Fiche officielle du fabricant relue en ligne par Mobiiz (14 décembre 2026)" } as const;
const FICHES_RELEVEES_12_DEC = { status: "verified", verifiedAt: "2026-12-12", verifiedBy: "Fiche officielle du fabricant relue en ligne par Mobiiz (12 décembre 2026)" } as const;
/** Données produit de la fiche (longueurs vendues, conditionnements) : relevées chez les fabricants et les négoces. */
const FICHE_PRODUITS = "fiche-couverture-produits";
const FICHE_VERIFIEE = {
  status: "verified",
  verifiedAt: "2026-11-19",
  verifiedBy: "Fondateur (couvreur), règle confirmée par la recherche du 19/11/2026",
} as const;
const constanteFiche = (cle: string) => constanteDe(baseDuMetier("couverture")!.base, cle);
/** Une table de calcul lue dans la fiche (axes : données du chantier ; valeurs prouvées par des chiffres confirmés). */
const tableFiche = (cle: string): LookupTable => {
  const t = tableDe(baseDuMetier("couverture")!.base, cle);
  return {
    label: t.libelle,
    unit: t.unite,
    axes: t.axes.map((a) => ({ param: a.donnee, thresholds: a.seuils })),
    values: t.valeurs,
    source: FICHE,
    verification: FICHE_VERIFIEE,
    version: 1,
    note: t.decision,
  };
};
/** Une donnée produit lue dans la fiche (caractéristique d'un article générique). */
const specFiche = (cle: string): Fact => {
  const k = constanteFiche(cle);
  return spec(k.valeur, k.unite, FICHE_PRODUITS, FICHE_VERIFIEE, `${k.libelle}. ${k.decision}`);
};
/** Une longueur de vente lue dans la fiche (conditionnement d'un produit). */
const longueurFiche = (cle: string): Fact => {
  const k = constanteFiche(cle);
  return packaging(k.valeur, k.unite, FICHE_PRODUITS, FICHE_VERIFIEE, `${k.libelle}. ${k.decision}`);
};
const deFiche = (cle: string): Fact => {
  const k = constanteFiche(cle);
  return condition(k.valeur, k.unite, FICHE, FICHE_VERIFIEE, `${k.libelle}. ${k.decision}`);
};

/**
 * VALEURS PAR DÉFAUT PAR RÉGION (Greg, 6 décembre 2026 : « moins de questions, des valeurs par défaut logiques » ; « des
 * réglages par région ou département dans la fiche métier, jamais en dur »). Une valeur prise ici n'est jamais demandée :
 * elle est dite par une ⓘ sur la ligne et se change d'un toucher (recalcul aussitôt). Ce que l'artisan a dit (devis, voix,
 * texte) passe toujours devant. Pour l'instant seule la Bretagne est renseignée : elle sert de valeur pour tous les
 * départements tant qu'aucune autre région n'est saisie (le lancement est en Côtes-d'Armor).
 */
export const DEFAUTS_PAR_REGION_COUVERTURE: readonly { region: string; nom: string; departements: readonly string[]; valeurs: Readonly<Record<string, { value: string; note: string }>> }[] = [
  {
    region: "bretagne",
    nom: "Bretagne",
    departements: ["22", "29", "35", "56"],
    valeurs: {
      // NF DTU 40.5 : un crochet tous les 50 cm au plus (aucun chiffre réglementaire pour la neige ; 40 cm est un usage).
      espacement_crochets: { value: "0.5", note: "un crochet tous les 50 cm (NF DTU 40.5 : 50 cm au plus)" },
      // §7 du référentiel du fondateur : 0,65 mm standard.
      epaisseur_zinc: { value: "0.65", note: "zinc 0,65 mm, l'épaisseur courante (§7)" },
    },
  },
];
/** La valeur par défaut d'une donnée, lue dans la région (seule la Bretagne est renseignée). */
const defautRegional = (cle: string) => {
  const v = DEFAUTS_PAR_REGION_COUVERTURE[0]!.valeurs[cle];
  if (!v) throw new Error(`Valeur par défaut régionale absente : ${cle}`);
  return v;
};

// PLUS AUCUNE PENTE (Greg, 25 décembre 2026 : « Mobiiz ne demande, n'affiche et n'invente jamais de pente. Le calcul se fait sur
// la surface ou les dimensions des pans »). RÈGLE CHANGÉE : avant, « Pente du toit » était une donnée de la fiche, 45° par défaut
// en Bretagne ; elle réglait le recouvrement des ardoises, l'écran, les chatières et la fixation des tuiles.
/** Zone climatique (1 intérieur, 2 intermédiaire, 3 littoral et montagne) : déduite du code postal, sinon le bord de mer. */
const ZONE_PARAM: ParamDef = {
  key: "zone",
  label: "Zone climatique",
  unit: "u",
  kind: "site_data",
  question: "Le chantier est plutôt…",
  default: { value: "3", source: F, verification: FOUNDER_DOC, version: 1, note: "bord de mer ou montagne (zone 3), à défaut de code postal" },
  choices: [
    { label: "Intérieur des terres", value: "1" },
    { label: "À 20–40 km de la mer, ou 200–500 m d'altitude", value: "2" },
    { label: "Bord de mer, ou plus de 500 m", value: "3" },
  ],
};
/**
 * Région ardoise (DTU 40.11, I / II / III, §26) : elle fixe le recouvrement. Même valeur que la zone
 * climatique tant que la table par département des régions ardoise n'est pas saisie (§37, « à vérifier ») ;
 * dite « région ardoise III », pas « zone 3 » (découpage des tuiles).
 */
const REGION_ARDOISE_PARAM: ParamDef = {
  ...ZONE_PARAM,
  label: "Région ardoise",
  display: { "1": "I", "2": "II", "3": "III" },
  estimate: "Prise égale à la zone climatique du département, en attendant la liste des régions du DTU 40.11.",
};
/**
 * Situation du chantier (NF DTU 40.11 : protégée / normale / exposée). Exposée : littoral sur environ 5 km, îles,
 * presqu'îles, falaises, rives d'estuaire près de l'embouchure. Lue dans la carte des régions par commune (fiche
 * couverture), sinon normale ; un défaut affiché, modifiable, jamais une question (comme la zone).
 */
const SITUATION_PARAM: ParamDef = {
  key: "situation",
  label: "Situation du chantier",
  unit: "u",
  kind: "site_data",
  question: "Le chantier est-il en situation exposée (bord de mer à moins de 5 km, île, falaise) ?",
  default: { value: "1", source: FICHE, verification: FICHE_VERIFIEE, version: 1, note: "situation normale, à défaut de commune au bord de mer" },
  choices: [
    { label: "Normale", value: "1" },
    { label: "Exposée (bord de mer, île)", value: "2" },
  ],
  display: { "1": "normale", "2": "exposée" },
};
/**
 * Table officielle Cupa (§34) : ardoises au m² par format (hauteur × largeur, cm) et recouvrement (mm).
 * Elle fait foi ; hors table seulement, la formule Cupa (avec le diamètre du crochet) calcule.
 */
const CUPA_ARDOISES_M2 = {
  label: "Ardoises au m²",
  unit: "u/m2",
  keys: [
    { variable: "ardoise.longueur", unit: "cm" },
    { variable: "ardoise.largeur", unit: "cm" },
    // Le recouvrement POSÉ (hauteur − 2 × pureau) : un pureau choisi par l'artisan change la ligne lue.
    { variable: "recouvrement_pose", unit: "mm" },
  ],
  otherwise: "1 / (pureau * (ardoise.largeur + diametre_crochet))",
  // « Un R hors des bornes du format = format non admissible pour cette pente/région → proposer le format voisin » (§34).
  admissible: { slot: "ardoise" },
  source: "cupa-pureau-ardoises-m2",
  verification: FOUNDER_DOC,
  version: 1,
  note: "Table Cupa, 194 lignes (§34) ; « quand le R calculé n'est pas dans la table, interpoler avec les formules, jamais prendre la ligne voisine ».",
  rows: [
      ["50", "25", "153", "22.7"],
      ["46", "30", "153", "21.4"],
      ["46", "25", "153", "25.6"],
      ["50", "25", "147", "22.3"],
      ["46", "30", "147", "21.0"],
      ["46", "25", "147", "25.1"],
      ["50", "25", "142", "22.0"],
      ["46", "30", "142", "20.6"],
      ["46", "25", "142", "24.7"],
      ["50", "25", "137", "21.7"],
      ["46", "30", "137", "20.3"],
      ["46", "25", "137", "24.3"],
      ["50", "25", "133", "21.4"],
      ["46", "30", "133", "20.1"],
      ["46", "25", "133", "24.0"],
      ["40", "25", "133", "29.4"],
      ["40", "22", "133", "33.4"],
      ["50", "25", "130", "21.3"],
      ["46", "30", "130", "19.9"],
      ["46", "25", "130", "23.8"],
      ["40", "25", "130", "29.1"],
      ["40", "22", "130", "33.1"],
      ["40", "20", "130", "36.3"],
      ["40", "25", "127", "28.8"],
      ["40", "22", "127", "32.7"],
      ["40", "20", "127", "35.9"],
      ["40", "25", "123", "28.4"],
      ["40", "22", "123", "32.2"],
      ["40", "20", "123", "35.3"],
      ["40", "25", "119", "28.0"],
      ["40", "22", "119", "31.8"],
      ["40", "20", "119", "34.8"],
      ["40", "25", "117", "27.8"],
      ["40", "22", "117", "31.5"],
      ["40", "20", "117", "34.6"],
      ["35", "25", "117", "33.9"],
      ["35", "22", "117", "38.5"],
      ["40", "22", "116", "31.4"],
      ["35", "25", "116", "33.6"],
      ["35", "22", "116", "38.1"],
      ["40", "25", "113", "27.4"],
      ["40", "22", "113", "31.1"],
      ["40", "20", "113", "34.1"],
      ["35", "25", "113", "33.2"],
      ["35", "22", "113", "37.6"],
      ["35", "20", "113", "41.4"],
      ["40", "25", "110", "27.1"],
      ["40", "22", "110", "30.8"],
      ["40", "20", "110", "33.8"],
      ["35", "25", "110", "32.8"],
      ["35", "22", "110", "37.2"],
      ["35", "20", "110", "40.8"],
      ["33", "23", "110", "38.8"],
      ["40", "22", "107", "30.6"],
      ["40", "20", "107", "33.6"],
      ["35", "25", "107", "32.5"],
      ["35", "22", "107", "36.9"],
      ["35", "20", "107", "40.5"],
      ["33", "23", "107", "38.4"],
      ["40", "22", "103", "30.2"],
      ["40", "20", "103", "33.1"],
      ["35", "25", "103", "32.0"],
      ["35", "22", "103", "36.3"],
      ["35", "20", "103", "39.9"],
      ["33", "23", "103", "37.8"],
      ["32", "22", "103", "41.3"],
      ["40", "22", "100", "29.9"],
      ["40", "20", "100", "32.8"],
      ["35", "25", "100", "31.6"],
      ["35", "22", "100", "35.9"],
      ["35", "20", "100", "39.4"],
      ["33", "23", "100", "37.3"],
      ["32", "22", "100", "40.7"],
      ["30", "22", "100", "44.8"],
      ["30", "20", "100", "49.2"],
      ["30", "18", "100", "54.6"],
      ["40", "22", "97", "29.6"],
      ["40", "20", "97", "32.5"],
      ["35", "25", "97", "31.2"],
      ["35", "22", "97", "35.4"],
      ["35", "20", "97", "38.9"],
      ["33", "23", "97", "36.8"],
      ["32", "22", "97", "40.2"],
      ["30", "22", "97", "44.1"],
      ["30", "20", "97", "48.5"],
      ["30", "18", "97", "53.8"],
      ["40", "22", "94", "29.3"],
      ["40", "20", "94", "32.1"],
      ["35", "25", "94", "30.8"],
      ["35", "22", "94", "35.0"],
      ["35", "20", "94", "38.5"],
      ["33", "23", "94", "36.3"],
      ["32", "22", "94", "39.6"],
      ["30", "22", "94", "43.5"],
      ["30", "20", "94", "47.8"],
      ["30", "18", "94", "53.0"],
      ["40", "22", "92", "29.1"],
      ["40", "20", "92", "31.9"],
      ["35", "25", "92", "30.6"],
      ["35", "22", "92", "34.7"],
      ["35", "20", "92", "38.1"],
      ["33", "23", "92", "36.0"],
      ["32", "22", "92", "39.3"],
      ["30", "22", "92", "43.1"],
      ["30", "20", "92", "47.3"],
      ["30", "18", "92", "52.5"],
      ["35", "25", "89", "30.2"],
      ["35", "22", "89", "34.3"],
      ["35", "20", "89", "37.7"],
      ["33", "23", "89", "35.6"],
      ["32", "22", "89", "38.8"],
      ["30", "22", "89", "42.5"],
      ["30", "20", "89", "46.6"],
      ["30", "18", "89", "51.7"],
      ["27", "18", "89", "60.3"],
      ["27", "16", "89", "67.7"],
      ["35", "20", "87", "37.5"],
      ["33", "23", "87", "35.3"],
      ["32", "22", "87", "38.4"],
      ["30", "22", "87", "42.1"],
      ["30", "20", "87", "46.2"],
      ["30", "18", "87", "51.3"],
      ["27", "18", "87", "59.7"],
      ["27", "16", "87", "67.0"],
      ["32", "22", "83", "37.8"],
      ["30", "22", "83", "41.3"],
      ["30", "20", "83", "45.4"],
      ["30", "18", "83", "50.3"],
      ["27", "18", "83", "58.4"],
      ["27", "16", "83", "65.6"],
      ["25", "18", "83", "65.4"],
      ["25", "15", "83", "78.2"],
      ["32", "22", "80", "37.3"],
      ["30", "22", "80", "40.7"],
      ["30", "20", "80", "44.7"],
      ["30", "18", "80", "49.6"],
      ["27", "18", "80", "57.5"],
      ["27", "16", "80", "64.5"],
      ["25", "18", "80", "64.2"],
      ["25", "15", "80", "76.8"],
      ["32", "22", "77", "36.9"],
      ["30", "22", "77", "40.2"],
      ["30", "20", "77", "44.1"],
      ["30", "18", "77", "49.0"],
      ["27", "18", "77", "56.6"],
      ["27", "16", "77", "63.5"],
      ["25", "18", "77", "63.1"],
      ["25", "15", "77", "75.5"],
      ["32", "22", "73", "36.3"],
      ["30", "22", "73", "39.5"],
      ["30", "20", "73", "43.4"],
      ["30", "18", "73", "48.1"],
      ["27", "18", "73", "55.4"],
      ["27", "16", "73", "62.2"],
      ["25", "18", "73", "61.7"],
      ["25", "15", "73", "73.8"],
      ["22", "16", "73", "83.4"],
      ["32", "22", "69", "35.7"],
      ["30", "22", "69", "38.8"],
      ["30", "20", "69", "42.6"],
      ["30", "18", "69", "47.3"],
      ["27", "18", "69", "54.3"],
      ["27", "16", "69", "61.0"],
      ["25", "18", "69", "60.3"],
      ["25", "15", "69", "72.2"],
      ["22", "16", "69", "81.2"],
      ["30", "20", "67", "42.2"],
      ["30", "18", "67", "46.9"],
      ["27", "18", "67", "53.8"],
      ["27", "16", "67", "60.4"],
      ["25", "18", "67", "59.7"],
      ["25", "15", "67", "71.4"],
      ["22", "16", "67", "80.1"],
      ["30", "20", "65", "41.9"],
      ["30", "18", "65", "46.5"],
      ["27", "18", "65", "53.3"],
      ["27", "16", "65", "59.8"],
      ["25", "18", "65", "59.0"],
      ["25", "15", "65", "70.6"],
      ["22", "16", "65", "79.1"],
      ["30", "20", "63", "41.5"],
      ["30", "18", "63", "46.1"],
      ["27", "18", "63", "52.7"],
      ["27", "16", "63", "59.2"],
      ["25", "18", "63", "58.4"],
      ["25", "15", "63", "69.9"],
      ["22", "16", "63", "78.1"],
      ["30", "20", "60", "41.0"],
      ["30", "18", "60", "45.5"],
      ["27", "18", "60", "52.0"],
      ["27", "16", "60", "58.4"],
      ["25", "18", "60", "57.5"],
      ["25", "15", "60", "68.7"],
      ["22", "16", "60", "76.6"],
  ],
};
/**
 * LE CROCHET DONNE LA LIGNE DE LA TABLE (Greg, 14 décembre 2026, D-2026-020). Pour un format, chaque ligne Cupa (§34) a
 * sa longueur de crochet : recouvrement + 3 mm, arrondi au centimètre supérieur (R 87 → 9 cm, R 97 → 10, R 103 → 11). Un
 * crochet donné (écrit, dit, choisi, sinon tiré du DTU) prend le PLUS GRAND recouvrement de ce format qu'il couvre (32×22 :
 * 9 cm → 87 mm, 11 cm → 103 mm). Hors table seulement : crochet − 3 mm (formule Cupa), dit comme tel.
 */
const RECOUVREMENT_DU_CROCHET = {
  label: "Recouvrement du crochet",
  unit: "mm",
  keys: [
    { variable: "ardoise.longueur", unit: "cm" },
    { variable: "ardoise.largeur", unit: "cm" },
    { variable: "longueur_crochet", unit: "cm" },
  ],
  otherwise: "longueur_crochet - regle.marge_crochet",
  source: "cupa-pureau-ardoises-m2",
  verification: FOUNDER_DOC,
  version: 1,
  note: "Tirée de la table Cupa (§34) : pour un format et une longueur de crochet, le plus grand recouvrement que ce crochet couvre.",
  rows: (() => {
    const max = new Map<string, number>();
    for (const [h, l, r] of CUPA_ARDOISES_M2.rows) {
      const crochet = Math.ceil((Number(r) + 3) / 10);
      const cle = `${h}|${l}|${crochet}`;
      max.set(cle, Math.max(max.get(cle) ?? 0, Number(r)));
    }
    return [...max].map(([cle, r]) => [...cle.split("|"), String(r)]);
  })(),
};
/** Diamètre du crochet dans la formule Cupa (§34) : 1 mm, inox 2,7 mm sur un département littoral (posé d'office). */
const DIAMETRE_CROCHET_PARAM: ParamDef = {
  key: "diametre_crochet",
  // Juge du faux couvreur (G2, 30 novembre 2026) : « Valeur par défaut à confirmer : diamètre du crochet standard » est du
  // jargon → « crochets standard ».
  label: "Crochets",
  unit: "mm",
  kind: "site_data",
  question: "Quel crochet ?",
  default: { value: "1", source: "cupa-pureau-ardoises-m2", verification: FOUNDER_DOC, version: 1, note: "crochet courant ; inox 2,7 mm en bord de mer" },
  choices: [
    // Jamais « 1 mm » à l'écran (retour du fondateur, 2026-10-06 : « un crochet de 1 mm, ça n'existe pas ») : le 1 mm est le
    // jeu de la formule Cupa (§34), pas un crochet que l'on commande.
    { label: "Standard", value: "1" },
    { label: "Inox 2,7 mm (bord de mer)", value: "2.7" },
  ],
  // Dans une désignation : « crochets d'ardoise inox standard » ou « inox Ø 2,7 mm ».
  display: { "1": "standard", "2.7": "Ø 2,7" },
};
/**
 * Rampant, partagé par les tuiles. RÈGLE CHANGÉE (Greg, 8 décembre 2026, check UX point 9 : « Rampant à 5,5 m par défaut :
 * interdit. Une mesure n'est jamais devinée : on la demande, et rien d'incertain ne part dans le PDF. ») : avant, 5,5 m
 * supposés quand le devis ne disait rien ; maintenant lu au devis ou à la voix, sinon demandé.
 */
const RAMPANT_PARAM: ParamDef = {
  key: "longueur_rampant",
  label: "Longueur du rampant",
  unit: "m",
  kind: "site_data",
  question: "Longueur du rampant (de l'égout au faîtage) ?",
  textLabels: ["rampant"],
  // Une vraie longueur, en mètres (Greg, 25 décembre 2026 : elle donne la surface d'un toit dit au sol) ; avant : des fourchettes
  // (« Jusqu'à 5,5 m »), qui ne servaient qu'au recouvrement tiré de la pente.
};
/**
 * Le rampant d'une couverture en bacs de zinc (joint debout, tasseaux) : un bac va de l'égout au faîtage, sa longueur EST
 * celle du rampant (« Bacs façonnés à la longueur du rampant », §7). Retour de Greg du 18 novembre 2026 (D-2026-024) : le
 * devis disait « bacs de 4 m » et la longueur du rampant était demandée quand même. Les mots du devis sont ici.
 */
// Règle changée (18 novembre 2026) : avant, 5,5 m supposés en silence quand le devis ne disait rien. Pour des bacs, la
// longueur commandée EST le rampant : une supposition donne une mauvaise commande. Écrite au devis, elle est prise ; sinon
// elle se demande, en mètres (plus de boutons « jusqu'à 5,5 m », qui ne disent pas une longueur de bac).
const RAMPANT_BACS_PARAM: ParamDef = {
  key: RAMPANT_PARAM.key,
  label: RAMPANT_PARAM.label,
  unit: "m",
  kind: "site_data",
  question: "Longueur des bacs (le rampant, de l'égout au faîtage) ?",
  textLabels: ["rampant", "longueur des bacs", "longueur de bac", "longueur bac", "bac"],
};
/** Réponses du fondateur du 2026-11-18 (couverture zinc à tasseaux). */
const FR_REPLY_TASSEAUX = "fondateur-reponses-2026-11-18";
/** Recherche « fixations » du 20/11/2026 (`referentiels/couverture/recherche/fixations.json`). */
const RECH_FIXATIONS = "recherche-fixations-2026-11-20";
/**
 * BANDE DE ZINC DU COMPTOIR (Greg, 26 décembre 2026 : « le moteur calcule ») : la bande courante se vend en 333 mm de
 * développé, 2 m, 0,65 mm (Rheinzink, fiche bande de doublis, catalogue Chausson ; Edilians, bande doublis 333 en 2 m),
 * soit trois bandes dans la largeur d'une feuille de 1 m. Règle de Greg du 13 décembre 2026 : 33 cm par défaut.
 */
const BANDE_COMPTOIR_333 = "rheinzink-edilians-bande-333-2026-12-26";
/** Bande de faîtage VMZINC : 333 mm de large, 1 ou 2 m, 0,65 mm (Batiproduits, fiche VMZINC « Bandes de faîtage »). L'arêtier
 * zinc se couvre de la même bande (aucune référence d'arêtier à part chez les fabricants). */
const FAITAGE_VMZINC_333 = "vmzinc-bande-faitage-333-2026-12-27";
/** Bande de solin à biseau, développé 100 mm, 2 m, 0,65 mm (Rheinzink, VMZINC, Edilians chez Point.P et Chausson) ; porte-solin
 * avec pli zinc, développé 100, 2 m (LAHERA, Point.P). */
const SOLIN_100 = "rheinzink-vmzinc-lahera-solin-100-2026-12-27";
const CATALOGUES_VERIFIES = { status: "verified", verifiedAt: "2026-12-27", verifiedBy: "Catalogues fabricants et négoces (Point.P, Chausson, Batiproduits) : au moins deux références" } as const;
const BANDE_COMPTOIR_VERIFIEE = { status: "verified", verifiedAt: "2026-12-26", verifiedBy: "Rheinzink (fiche bande de doublis, cdn.chausson.fr) et Edilians (bande doublis 333, 2 m, 0,65 mm) : deux sources indépendantes" } as const;
const RECH_ACCESSOIRES_TUILES = "recherche-accessoires-tuiles-2026-11-20";
const RECH_ABERGEMENT = "recherche-abergement-cheminee-2026-11-23";
/** Fiche technique Edilians « Abergements de cheminée, fixes et réglables » (2024) : les cotes extérieures courantes des souches. */
const EDILIANS_ABERGEMENTS = "edilians-abergements-cheminee-2024";
const EDILIANS_ABERGEMENTS_VERIFIE = { status: "verified", verifiedAt: "2027-01-01", verifiedBy: "Fiche technique Edilians lue le 1er janvier 2027 (cotes extérieures des boisseaux, 26 × 26 à 60 × 40 cm) ; la feuille par cheminée est déduite de ces cotes et de celles de la recherche du 23 novembre 2026" } as const;
/** Cotes déduites des minimums des règles de l'art : la ligne reste une estimation (orange, − / +), à confirmer par Greg. */
const ABERGEMENT_DEDUIT = { status: "verified", verifiedAt: "2026-11-23", verifiedBy: "Recherche base couverture : valeur déduite des minimums (DTU, guides du ministère de la Culture), à confirmer par Greg" } as const;
const ACCESSOIRES_TUILES_VERIFIE = { status: "verified", verifiedAt: "2026-11-20", verifiedBy: "Recherche base couverture (accessoires-tuiles.json) : fiches fabricant 2025-2026" } as const;
const FIXATIONS_VERIFIE = { status: "verified", verifiedAt: "2026-11-20", verifiedBy: "Recherche base couverture (fixations.json) : deux sources indépendantes" } as const;
/** Le skill « regles-metier » du fondateur (interview du 18/11/2026). */
const SKILL_FONDATEUR = "fondateur-skill-regles-metier-2026-11-18";
const VELUX_RACCORDS = "velux-raccords-2026-12-07";
const VELUX_TAILLES = "velux-tailles-2026-12-07";
const VELUX_FAQ_RACCORDS = "velux-faq-raccords-2026-12-07";
/** Greg, 7 décembre 2026 : « toute fenêtre Velux entraîne automatiquement son raccord d'étanchéité, de la même taille ». */
const GREG_VELUX = { status: "verified", verifiedAt: "2026-12-07", verifiedBy: "Greg (couvreur)" } as const;
/** Greg, 8 décembre 2026 : « Raccord sur bac acier : à voir avec ton négoce (raccord EDW au-delà de 15°, ou pièce du fabricant du bac) ». */
const GREG_VELUX_BAC = { status: "verified", verifiedAt: "2026-12-08", verifiedBy: "Greg (couvreur)" } as const;
const FOUNDER_SKILL = { status: "verified", verifiedAt: "2026-11-18", verifiedBy: "Fondateur (couvreur), interview du skill regles-metier" } as const;
const FOUNDER_REPLY_TASSEAUX = { status: "verified", verifiedAt: "2026-11-18", verifiedBy: "Fondateur (couvreur)" } as const;
/**
 * Greg, 20 novembre 2026 : « Pour les tasseaux : ne compte pas sur moi, vérifie-le toi-même […] Croise au moins deux
 * sources. » Recoupé dans trois guides de pose : RHEINZINK §1.15, VMZINC (Delta, « rive à tasseau »), NedZink (« Rive »).
 */
const GUIDES_TASSEAUX = {
  status: "verified",
  verifiedAt: "2026-11-20",
  verifiedBy: "BatiClair (trois guides de pose recoupés : RHEINZINK, VMZINC, NedZink)",
  note: "Une rive a son tasseau de rive, coiffé d'un couvre-joint ; contre un mur, le bac se relève (90 mm), sans tasseau.",
} as const;
/**
 * Zinc à tasseaux : ce qui finit le pan de chaque côté. Une rive a son tasseau de rive (RHEINZINK §1.15, VMZINC Delta,
 * NedZink) ; contre un mur, le bac se relève sans tasseau (RHEINZINK §1.6.5). D'où les rangs : un entre deux bacs, plus
 * un par rive. Écrit au devis (« bandes de rive pour les 2 côtés »), il est pris ; sinon, une question à boutons.
 */
/**
 * Le développé d'un chéneau encaissé : sa largeur de zinc avant façonnage, qui choisit la largeur du bobineau. Référentiel
 * du fondateur : « Chéneau encaissé | ml × 1,05, dév. selon section (50 à 80 cm) » : aucune valeur courante, il se demande.
 */
const DEVELOPPE_CHENEAU_PARAM: ParamDef = {
  key: "developpe_cheneau",
  label: "Développé du chéneau",
  unit: "mm",
  kind: "site_data",
  question: "Ton chéneau fait quel développé ?",
  hint: "La largeur de zinc avant façonnage : elle choisit la largeur du bobineau (500, 650 ou 1 000 mm).",
  textLabels: ["developpe du cheneau", "developpe"],
  choices: [
    { label: "Jusqu'à 50 cm", value: "500" },
    { label: "Jusqu'à 65 cm", value: "650" },
    { label: "Jusqu'à 1 m", value: "1000" },
  ],
  // Recette de lancement (Greg, 12 décembre 2026, R17 : « Chéneau encaissé zinc dév. 50 » écrit, la question posée quand même) :
  // un développé écrit en centimètres sans unité (« dév. 50 ») se range sur le bobineau qui le contient.
  textValues: [
    { value: "500", keywords: ["dev 30", "developpe 30", "dev de 30", "dev 33", "developpe 33", "dev de 33", "dev 35", "developpe 35", "dev de 35", "dev 40", "developpe 40", "dev de 40", "dev 45", "developpe 45", "dev de 45", "dev 50", "developpe 50", "dev de 50", "dev 500", "developpe 500", "dev de 500"] },
    { value: "650", keywords: ["dev 55", "developpe 55", "dev de 55", "dev 60", "developpe 60", "dev de 60", "dev 65", "developpe 65", "dev de 65", "dev 650", "developpe 650", "dev de 650"] },
    { value: "1000", keywords: ["dev 70", "developpe 70", "dev de 70", "dev 75", "developpe 75", "dev de 75", "dev 80", "developpe 80", "dev de 80", "dev 90", "developpe 90", "dev de 90", "dev 100", "developpe 100", "dev de 100", "dev 1000", "developpe 1000", "dev de 1000"] },
  ],
};
/**
 * Joint debout (Greg, 5 décembre 2026) : la case « Bandes de rive » cochée, les rives se comptent pan par pan, au rampant ;
 * comme au zinc à tasseaux, chaque pan finit en rive ou contre un mur, de chaque côté. Demandée seulement si la case est
 * cochée (sans elle, aucune ligne ne s'en sert).
 */
const RIVES_JOINT_DEBOUT_PARAM: ParamDef = {
  key: "nb_rives_jd",
  label: "Rives par pan",
  unit: "u",
  kind: "site_data",
  question: "Tes pans finissent comment, de chaque côté ?",
  hint: "Une rive de chaque côté (pignon) : deux bandes de rive par pan ; contre un mur, le bac se relève, sans bande de rive.",
  textLabels: ["rives", "rive"],
  textValues: [
    { value: "2", keywords: ["2 cotes", "deux cotes", "2 rives", "deux rives", "chaque cote"] },
    { value: "1", keywords: ["1 cote", "un cote", "une rive", "1 rive"] },
  ],
  choices: [
    { label: "Une rive de chaque côté", value: "2" },
    { label: "Une rive et un mur", value: "1" },
    { label: "Un mur de chaque côté", value: "0" },
  ],
};
/** Le développé de la bande de rive du joint debout : ni VMZINC ni RHEINZINK ne le chiffrent, il se demande (§36.4 : 250 à 400). */
const RIVES_TASSEAUX_PARAM: ParamDef = {
  key: "nb_rives_tasseau",
  label: "Rives sur tasseau",
  unit: "u",
  kind: "site_data",
  question: "Ton pan finit comment, de chaque côté ?",
  hint: "Une rive a son tasseau de rive et son couvre-joint ; contre un mur, le bac se relève sans tasseau.",
  textLabels: ["rives", "rive"],
  textValues: [
    { value: "2", keywords: ["2 cotes", "deux cotes", "2 rives", "deux rives", "chaque cote"] },
    { value: "1", keywords: ["1 cote", "un cote", "une rive", "1 rive"] },
  ],
  choices: [
    { label: "Une rive de chaque côté", value: "2" },
    { label: "Une rive et un mur", value: "1" },
    { label: "Un mur de chaque côté", value: "0" },
  ],
};
/**
 * Zinc à tasseaux : la largeur de la bobine. Greg, 18 novembre 2026 : « En général : bobine de 65 cm de largeur […] Parfois
 * les bacs sont faits dans des bobines de 50 cm de large ». La valeur courante est dite (hypothèse modifiable), jamais
 * demandée ; écrite au devis, elle est prise.
 */
const LARGEUR_BOBINE_TASSEAUX_PARAM: ParamDef = {
  key: "largeur_bobine_tasseaux",
  label: "Largeur de la bobine",
  unit: "mm",
  kind: "artisan_preference",
  question: "Tes bacs : dans de la bobine de 650 ou de 500 ?",
  // Recette en ligne du 19 novembre 2026 : le modèle posait cette question et la couverture restait en attente. Greg : « en
  // général 65 cm » : la valeur courante est dite et se change dans la liste, elle ne se demande jamais.
  neverAsk: true,
  textLabels: ["largeur de bobine", "largeur bobine", "bobine", "largeur developpee", "developpe des bacs"],
  default: { value: "650", source: FR_REPLY_TASSEAUX, verification: FOUNDER_REPLY_TASSEAUX, version: 1, note: "bobine de 65 cm en général ; parfois 50 cm" },
  choices: [
    { label: "Bobine de 650 mm", value: "650" },
    { label: "Bobine de 500 mm", value: "500" },
  ],
};
/**
 * Métal façonné (§40.2, §41.2) : « tu façonnes toi-même ou tu commandes façonné ? ». La réponse change
 * tout : bobines au mètre linéaire d'un côté, pièces aux dimensions de l'autre. Pas de défaut : on demande.
 */
/** Les mots de l'artisan pour le façonnage (Greg, 16 novembre 2026 : « J'achète tout fait », « ou je pli »). */
const DIT_JE_FACONNE = ["pli", "plie", "plis", "plies", "plier", "pliage", "je plie", "je le plie", "je les plie", "je la plie", "moi meme", "je fais", "je le fais", "je les fais", "je la fais", "je faconne", "je le faconne", "je les faconne", "je la faconne"];
const DIT_JE_COMMANDE = ["tout fait", "tout faits", "toute faite", "toutes faites", "tout pret", "tout prets", "toute prete", "toutes pretes", "achete", "deja faconne", "deja faconnes", "deja faconnee", "deja faconnees", "commande", "commandes", "commandee", "commandees"];
const FACONNAGE_PARAM: ParamDef = {
  key: "faconnage",
  // §48.6 : une question par ouvrage, jamais une réponse prêtée d'une pièce à l'autre.
  ownOnly: true,
  label: "Façonnage",
  unit: "u",
  kind: "artisan_preference",
  question: "Tu façonnes tes bacs toi-même, ou tu les commandes façonnés ?",
  hint: "Bobine de zinc au mètre linéaire si tu façonnes ; bacs à la longueur du rampant sinon.",
  choices: [
    { label: "Je façonne (bobines)", value: "1", dit: DIT_JE_FACONNE },
    { label: "Je commande façonné (bacs)", value: "2", dit: DIT_JE_COMMANDE },
  ],
  // Faux couvreur G1-r15 : le bref du PDF se lit par le négoce, jamais à la première personne (avant : « je façonne »).
  display: { "1": "sur place, en bobines", "2": "bacs commandés façonnés" },
};
/**
 * Rampant de plus de 10 m en bacs (§7 : « bacs profilés à longueur (max 10 à 15 m) ») : soit la bobine est
 * profilée sur place (bobine au mètre linéaire), soit les bacs viennent en plusieurs longueurs. Pas de défaut : on demande.
 */
const BACS_LONGS_PARAM: ParamDef = {
  key: "bacs_longs",
  label: "Rampant de plus de 10 m",
  unit: "u",
  kind: "artisan_preference",
  question: "Rampant de plus de 10 m : bobine profilée sur place, ou bacs en plusieurs longueurs ?",
  hint: "Profilée sur place : zinc en bobine au mètre linéaire. Plusieurs longueurs : un bac tous les 10 m, avec jonction transversale.",
  choices: [
    { label: "Bobine profilée sur place", value: "1" },
    { label: "Bacs en plusieurs longueurs", value: "2" },
  ],
  display: { "1": "bobine profilée sur place", "2": "bacs en plusieurs longueurs" },
};
/** Épaisseur du zinc (§36.1) : 0,65 mm standard, 0,70 au-delà de 900 m ou bacs > 10 m, 0,80 mm. */
const EPAISSEUR_ZINC_PARAM: ParamDef = {
  key: "epaisseur_zinc",
  label: "Épaisseur du zinc",
  unit: "mm",
  kind: "artisan_preference",
  question: "Épaisseur du zinc ?",
  textLabels: ["epaisseur", "ep"],
  // « zinc naturel 0,65 » : dite comme au comptoir, sans le mot (passe du 24 décembre 2026, T04, P08 : redemandée).
  textValues: [
    { value: "0.65", keywords: ["0,65 mm", "0.65 mm", "0,65", "0.65", "65/100"] },
    { value: "0.7", keywords: ["0,70 mm", "0.70 mm", "0,7 mm", "0.7 mm", "0,70", "0.70", "70/100"] },
    { value: "0.8", keywords: ["0,80 mm", "0.80 mm", "0,8 mm", "0.8 mm", "0,80", "0.80", "80/100"] },
  ],
  default: { value: defautRegional("epaisseur_zinc").value, source: F, verification: FOUNDER_DOC, version: 1, note: defautRegional("epaisseur_zinc").note },
  choices: [
    { label: "0,65 mm", value: "0.65" },
    { label: "0,70 mm", value: "0.7" },
    { label: "0,80 mm", value: "0.8" },
  ],
  // Écrite comme au comptoir dans une désignation (« bobineau 650 × 31 m, 0,65 »).
  display: { "0.65": "0,65", "0.7": "0,70", "0.8": "0,80" },
};
/**
 * LE COUVREUR CHOISIT, MOBIIZ CALCULE (Greg, 30 novembre 2026). RÈGLE CHANGÉE : avant, la largeur de bobine du joint debout
 * se déduisait de la zone (500 dès la zone 3, 650 ailleurs) → elle se demande : « Bobine de 500 ou de 650 ? » s'il façonne,
 * la largeur de ses bacs s'il les fait faire. La règle de zone (VMZINC, prise dès la zone 3 du NF DTU 40.11) ne sert que
 * sur « Je ne sais pas », et c'est alors seulement que l'exposition se demande. Les pattes suivent la bobine choisie.
 */
const LARGEUR_BOBINE_PARAM: ParamDef = {
  key: "largeur_bobine",
  label: "Largeur de bobine",
  unit: "mm",
  kind: "artisan_preference",
  question: "Tes bacs font quelle largeur : 500 ou 650 ?",
  questionSelon: { param: "faconnage", textes: { "1": "Bobine de 500 ou de 650 ?", "2": "Tes bacs font quelle largeur : 500 ou 650 ?" } },
  demandee: true,
  remplaceExposition: true,
  choices: [
    { label: "500 mm", value: "500" },
    { label: "650 mm", value: "650" },
  ],
  // Seulement « bobine » : « largeur de 13 m » au devis est celle du toit (D-2026-018), jamais la bobine.
  textLabels: ["bobine"],
  // « … en bobine 650 » (banc T09 à la vraie IA, 26 décembre 2026 : le « de » perdu, puis une bobine de 500).
  textValues: [
    { value: "500", keywords: ["bobine 500"] },
    { value: "650", keywords: ["bobine 650"] },
  ],
  textRange: { min: "400", max: "700" },
  bareNumber: true,
  default: { formula: "si(zone >= regle.zone_littorale, regle.largeur_littoral, regle.largeur_courante)", source: "vmzinc-joint-debout", verification: FOUNDER_DOC, version: 1, aVerifier: true, note: "prise faute de réponse (650 ; 500 en zone 3)" },
};
/** L'épaisseur du joint debout (Greg, 30 novembre 2026 : « Épaisseur 0,65 ou 0,80 ? ») : demandée ; 0,65 sur « Je ne sais pas ». */
const EPAISSEUR_JOINT_DEBOUT_PARAM: ParamDef = {
  ...EPAISSEUR_ZINC_PARAM,
  question: "Épaisseur du zinc : 0,65 ou 0,80 ?",
  demandee: true,
  choices: [
    { label: "0,65 mm", value: "0.65" },
    { label: "0,80 mm", value: "0.8" },
  ],
};
// Greg, 14 décembre 2026 : « 2 talons par tronçon de gouttière » ; « Longueur : 2 x 10 m » = deux tronçons.
const NB_LIGNES_GOUTTIERE_PARAM: ParamDef = {
  key: "nb_lignes",
  label: "Lignes de gouttière",
  unit: "u",
  kind: "site_data",
  question: "Combien de lignes de gouttière ?",
  // « Noues (2 x 5 m) » sur une autre ligne ne fait pas deux côtés de gouttière.
  ownOnly: true,
  choices: [
    { label: "1 côté", value: "1" },
    { label: "2 côtés", value: "2" },
    { label: "3 côtés", value: "3" },
  ],
  default: { value: "1", source: F, verification: FOUNDER_DOC, version: 1, note: "une ligne de gouttière", sur: true },
  // « Longueur : 2 x 10 m » : deux lignes de 10 m (deux fois les talons).
  textValues: [
    { value: "2", keywords: ["2 x", "2 ×", "2 lignes", "deux lignes", "2 troncons", "deux troncons", "2 pans", "deux pans", "2 faces", "deux faces"] },
    { value: "3", keywords: ["3 x", "3 ×", "3 lignes", "trois lignes", "3 troncons", "trois troncons"] },
    { value: "4", keywords: ["4 x", "4 ×", "4 lignes", "quatre lignes"] },
  ],
};

/** Deux côtés inégaux (« 10 m d'un côté, 6 m de l'autre ») : la longueur du premier ; posée par le code, jamais demandée. */
const PREMIER_COTE_GOUTTIERE_PARAM: ParamDef = { key: "premier_cote_gouttiere", label: "Longueur du premier côté", unit: "m", kind: "site_data", question: "Longueur du premier côté ?", neverAsk: true, default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "côtés égaux", sur: true } };

/**
 * L'espacement des crochets de gouttière (Greg, 30 novembre 2026, « on DEMANDE au lieu de déduire »). RÈGLE CHANGÉE : avant,
 * 50 cm, ou 40 cm en zone 3 (déduit de la zone) → demandé ; la règle de zone ne sert que sur « Je ne sais pas ».
 */
const ESPACEMENT_CROCHETS_PARAM: ParamDef = {
  key: "espacement_crochets",
  label: "Espacement des crochets",
  unit: "m",
  kind: "artisan_preference",
  question: "Tes crochets de gouttière : un tous les 50 cm, ou tous les 40 cm ?",
  siEmplacement: ["crochet"],
  neverAsk: true,
  // La valeur de la région tient lieu de zone : une gouttière seule ne fait jamais demander l'exposition. Avant (30 novembre),
  // « Je ne sais pas » → 40 cm (retiré : la question n'existe plus).
  remplaceExposition: true,
  display: { "0.5": "un tous les 50 cm", "0.4": "un tous les 40 cm" },
  choices: [
    { label: "Tous les 50 cm", value: "0.5" },
    { label: "Tous les 40 cm", value: "0.4" },
  ],
  // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, demandé (30 novembre), et 40 cm en zone 3 sur « Je ne sais pas » → jamais
  // demandé : la valeur de la région (Bretagne : 50 cm), dite par une ⓘ ; « 40 cm » d'un toucher recalcule.
  default: { value: defautRegional("espacement_crochets").value, source: F, verification: FOUNDER_DOC, version: 1, note: defautRegional("espacement_crochets").note },
};
/** Même clé « faconnage » que le joint debout : une seule réponse, et une seule habitude, pour tout le métal façonné. */
/**
 * RÈGLE DU COMPTOIR (§47.8) : une question n'existe que si le vendeur du négoce la poserait pour chiffrer. Les données
 * ci-dessous changent l'ARTICLE servi au comptoir (teinte du zinc, développé et sortie de la gouttière, crochets) :
 * lues dans le devis, sinon une hypothèse dite, sinon demandées avec les mots du comptoir.
 */
/** Aspect du zinc : naturel quand le devis ne dit rien ; « prépatiné » sans teinte → on demande (quartz ou anthra). */
const ASPECT_ZINC_PARAM: ParamDef = {
  key: "aspect_zinc",
  label: "Aspect du zinc",
  unit: "u",
  kind: "site_data",
  question: "Zinc prépatiné : Quartz-Zinc (gris) ou Anthra-Zinc (noir) ?",
  hint: "Le devis dit « prépatiné » sans la teinte : le comptoir sert l'un ou l'autre.",
  default: { value: "1", source: F, verification: FOUNDER_DOC, version: 1, note: "zinc naturel : le devis ne dit pas prépatiné", unlessText: ["prepatine", "pre patine", "pre-patine"] },
  choices: [
    { label: "Zinc naturel", value: "1" },
    { label: "Quartz-Zinc (prépatiné gris)", value: "2" },
    { label: "Anthra-Zinc (prépatiné noir)", value: "3" },
  ],
  textValues: [
    { value: "2", keywords: ["quartz", "quartz zinc", "quartz-zinc"] },
    // « zinc anthracite » (D-2026-024) : le prépatiné noir, l'Anthra-Zinc.
    { value: "3", keywords: ["anthra", "anthra zinc", "anthra-zinc", "anthracite"] },
    { value: "4", keywords: ["pigmento"] },
    { value: "1", keywords: ["zinc naturel"] },
  ],
  display: { "1": "zinc naturel", "2": "Quartz-Zinc", "3": "Anthra-Zinc", "4": "Pigmento" },
  named: true,
  onlyFromPrincipal: true,
};
/** Développé de la gouttière : le comptoir sert « de 25 », « de 33 »… (dév. 250 / 285 / 333 / 400, §11). */
const DEVELOPPE_GOUTTIERE_PARAM: ParamDef = {
  key: "developpe_gouttiere",
  label: "Développé de la gouttière",
  unit: "cm",
  kind: "site_data",
  question: "Gouttière de 25, de 28, de 33 ou de 40 ?",
  hint: "Le développé : la largeur de la feuille avant façonnage.",
  choices: [
    { label: "De 25", value: "25" },
    { label: "De 28", value: "28" },
    { label: "De 33", value: "33" },
    { label: "De 40", value: "40" },
  ],
  textValues: [
    { value: "25", keywords: ["demi ronde 25", "demi-ronde 25", "nantaise 25", "havraise 25", "pendante 25", "zinc 25", "zinc de 25", "gouttiere 25", "gouttiere de 25", "pvc 25", "pvc de 25", "alu 25", "alu de 25", "dev 25", "dev. 25", "developpe 25", "developpe 250", "dev 250", "de 25"] },
    { value: "28", keywords: ["demi ronde 28", "demi-ronde 28", "nantaise 28", "havraise 28", "pendante 28", "zinc 28", "zinc de 28", "gouttiere 28", "gouttiere de 28", "pvc 28", "pvc de 28", "alu 28", "alu de 28", "dev 28", "dev. 28", "developpe 28", "developpe 285", "dev 285", "de 28"] },
    { value: "33", keywords: ["demi ronde 33", "demi-ronde 33", "nantaise 33", "havraise 33", "pendante 33", "zinc 33", "zinc de 33", "gouttiere 33", "gouttiere de 33", "pvc 33", "pvc de 33", "alu 33", "alu de 33", "dev 33", "dev. 33", "developpe 33", "developpe 330", "developpe 333", "dev 333", "dev 330", "de 33"] },
    { value: "40", keywords: ["demi ronde 40", "demi-ronde 40", "nantaise 40", "havraise 40", "pendante 40", "zinc 40", "zinc de 40", "gouttiere 40", "gouttiere de 40", "pvc 40", "pvc de 40", "alu 40", "alu de 40", "dev 40", "dev. 40", "developpe 40", "developpe 400", "dev 400", "de 40"] },
  ],
};
/** Crochets de gouttière : sur les chevrons, ou vissés en façade (« crochet bandeau ») : deux articles au comptoir. */
const FIXATION_CROCHET_PARAM: ParamDef = {
  key: "fixation_crochet",
  label: "Pose des crochets de gouttière",
  unit: "u",
  kind: "site_data",
  question: "Crochets de gouttière : sur les chevrons ou en façade (bandeau) ?",
  choices: [
    { label: "Sur les chevrons", value: "1" },
    { label: "En façade (bandeau)", value: "2" },
  ],
  textValues: [
    { value: "2", keywords: ["bandeau", "planche de rive", "en facade"] },
    { value: "1", keywords: ["sur chevron", "sur chevrons"] },
  ],
  display: { "1": "sur chevron", "2": "bandeau" },
};
/** Diamètre des descentes : Ø 80 jusqu'à ≈ 70 m² de toit par descente, Ø 100 jusqu'à ≈ 113 m² (NF DTU 40.5 via VMZinc, fiche couverture). */
const DIAMETRE_DESCENTE_PARAM: ParamDef = {
  key: "diametre_descente",
  label: "Diamètre des descentes",
  unit: "mm",
  kind: "site_data",
  question: "Descentes en Ø 80, Ø 100 ou Ø 120 ?",
  hint: "Ø 80 jusqu'à environ 70 m² de toit par descente, Ø 100 jusqu'à 113 m², Ø 120 jusqu'à 160 m².",
  choices: [
    { label: "Ø 80", value: "80" },
    { label: "Ø 100", value: "100" },
    { label: "Ø 120", value: "120" },
  ],
  // « diam. 80mm », « diamètre 100 mm », « diamètre 80 » : lus, jamais demandés (D-2026-020).
  textLabels: ["diametre", "diam"],
  textValues: [
    { value: "80", keywords: ["ø80", "ø 80", "diametre 80", "descente 80", "descente de 80", "descentes de 80"] },
    { value: "100", keywords: ["ø100", "ø 100", "diametre 100", "descente 100", "descente de 100", "descentes de 100"] },
    { value: "120", keywords: ["ø120", "ø 120", "diametre 120", "descente 120", "descente de 120"] },
  ],
};
/**
 * Qualité de l'ardoise naturelle : le comptoir ne chiffre pas « ardoise 30×22 » sans elle (le prix va du simple au
 * double). Habitude d'entreprise : demandée une fois, retenue ensuite (§41, habitudes).
 */
const QUALITE_ARDOISE_PARAM: ParamDef = {
  key: "qualite_ardoise",
  label: "Qualité de l'ardoise",
  unit: "u",
  kind: "artisan_preference",
  // Greg, 30 novembre 2026 (« le choix, 1er ou 2e ») : avant, Espagne 1er choix ou NF → plus Espagne 2e choix.
  question: "Ton ardoise : 1er choix, 2e choix, ou NF (type Cupa) ?",
  choices: [
    { label: "Espagne 1er choix", value: "1" },
    { label: "Espagne 2e choix", value: "3" },
    { label: "Ardoise NF (type Cupa)", value: "2" },
  ],
  textValues: [
    { value: "2", keywords: ["cupa", "nf", "marque nf"] },
    { value: "3", keywords: ["2e choix", "2eme choix", "deuxieme choix", "second choix"] },
    { value: "1", keywords: ["espagne", "1er choix", "premier choix"] },
    // Greg, 7 décembre 2026 : l'ardoise d'Angers n'est plus produite (Trélazé fermé en 2014) ; lue sur un devis, Mobiiz
    // propose l'équivalent en ardoise d'Espagne 1er choix et le dit sur la ligne. Avant « espagne » : « Angers » l'emporte.
    { value: "4", keywords: ["angers", "trelaze"] },
  ],
  display: { "1": "Espagne 1er choix", "2": "NF (type Cupa)", "3": "Espagne 2e choix", "4": "Espagne 1er choix (équivalent de l'ardoise d'Angers, plus produite)" },
  named: true,
};
const FACONNAGE_BANDES_PARAM: ParamDef = {
  ...FACONNAGE_PARAM,
  // Greg, 17 novembre 2026 : « une seule réponse pour tout le devis, plus jamais pièce par pièce ». S'il plie : des
  // feuilles, comptées d'après les développés et les longueurs. S'il achète tout fait : des longueurs de pièces façonnées.
  // Il peut ensuite changer ce choix pour une pièce.
  groupe: {
    id: "pieces-pliees",
    question: "Tes pièces pliées (rive, bandes, noue, faîtage…) : tu les plies toi-même, ou tu les achètes toutes faites ?",
    hint: "Je plie : des feuilles 2 × 1 m, comptées d'après les développés et les longueurs. Tout fait : des longueurs de pièces façonnées. Gouttières, descentes, naissances et crochets ne sont pas concernés.",
  },
  question: "Abergements, solins, bandes zinc : tu les façonnes toi-même ou tu les commandes façonnés ?",
  hint: "Je façonne : feuilles de zinc 2 × 1 m, bobineau au-delà de 6 ml. Commandé façonné : bandes en longueurs de 2 m. Gouttières et descentes ne sont pas concernées.",
  choices: [
    { label: "Je façonne (feuilles ou bobineau)", value: "1", dit: DIT_JE_FACONNE },
    { label: "Je commande façonné", value: "2", dit: DIT_JE_COMMANDE },
  ],
  display: { "1": "sur place, en feuilles", "2": "pièces commandées façonnées" },
  // « Façonnage et pose des bandes de rive » (D-2026-020), « comprend le pliage » (D-2026-018) : l'artisan les façonne
  // lui-même. « Bandes de ventilation perforées pliées en Z » (D-2026-018) : la pièce s'achète déjà pliée. §48.6 : une
  // pièce dont le devis dit le façonnage n'a pas de question.
  textValues: [
    { value: "1", keywords: ["faconnage et pose", "faconnage des", "faconnees sur place", "faconne sur place", "faconnage sur place", "comprend le pliage", "pliage sur place"] },
    { value: "2", keywords: ["pliee en z", "pliees en z", "plie en z", "plies en z", "prefaconnee", "prefaconnees", "prefaconne", "prefaconnes"] },
  ],
};
/**
 * Développé d'une bande zinc (§36.4) : 100 mm (solin à biseau, couvre-joint), 250 à 400 mm (rive), 200 à 330 mm
 * (faîtage). Pas de défaut : le développé change le poids et la pièce, on demande (ce n'est pas une quantité).
 */
const DEVELOPPE_PARAM: ParamDef = {
  // Greg, 23 novembre 2026 : « Je ne sais pas » au développé → « Combien de feuilles ? » (0 = inconnu), quand l'artisan
  // plie lui-même. La question naît au calcul : le serveur ramène l'écran des questions avec elle, sans bloquer.
  inconnu: { valeur: "0", si: { param: "faconnage", value: "1" } },
  key: "developpe",
  label: "Développé de la bande",
  unit: "mm",
  kind: "site_data",
  question: "Développé de la bande zinc ?",
  // LE MOTEUR CALCULE (Greg, 26 décembre 2026) : avant, sans réponse, le développé se demandait hors du parcours de l'appli
  // (banc conversationnel : 10 cm, le premier bouton, 1 feuille) et valait 33 cm dans l'appli (2 feuilles). Il vit ici, une fois.
  default: { value: "330", note: "bande de 33 cm, la bande courante du comptoir (3 par feuille de 1 m)", source: BANDE_COMPTOIR_333, verification: BANDE_COMPTOIR_VERIFIEE, version: 1 },
  textLabels: ["developpe", "dev", "dev."],
  // Le développé du faîtage n'est pas celui des bandes de rive : chaque bande a le sien (D-2026-020).
  onlyFromPrincipal: true,
  withinChoices: true,
  // « dév. 33 » : le devis écrit le développé en centimètres, comme le comptoir (« bande de 33 »).
  textValues: [
    { value: "100", keywords: ["dev 10", "dev. 10", "developpe 10"] },
    { value: "200", keywords: ["dev 20", "dev. 20", "developpe 20"] },
    { value: "250", keywords: ["dev 25", "dev. 25", "developpe 25"] },
    { value: "330", keywords: ["dev 33", "dev. 33", "developpe 33"] },
    { value: "400", keywords: ["dev 40", "dev. 40", "developpe 40"] },
  ],
  choices: [
    { label: "100 mm (solin, couvre-joint)", value: "100" },
    // §36.4 : « 200 à 330 mm » ; D-2026-018 : « Habillage de rive … Dév. 200 », lu, jamais redemandé.
    { label: "200 mm", value: "200" },
    { label: "250 mm", value: "250" },
    { label: "330 mm", value: "330" },
    { label: "400 mm", value: "400" },
  ],
};
/** Même clé « faconnage » : une réponse vaut pour tout le métal façonné ; la question dit la noue quand c'est elle. */
const FACONNAGE_NOUE_PARAM: ParamDef = {
  ...FACONNAGE_BANDES_PARAM,
  question: "Noue zinc : tu la façonnes toi-même ou tu la commandes façonnée ?",
  hint: "Je façonne : feuilles de zinc 2 × 1 m, bobineau au-delà de 6 ml. Commandée façonnée : noue en longueurs de 2 m.",
};
/**
 * Développé de la noue (§3 : 50 à 60 cm ; §7 : 50 à 66 cm ; §25.2 : noue préformée de 500 mm). Lu au devis ; sinon la
 * noue préformée de 50, dite et modifiable : c'est celle que le comptoir sert sans rien demander.
 */
const DEVELOPPE_NOUE_PARAM: ParamDef = {
  // Greg, 23 novembre 2026 : « Je ne sais pas » au développé → « Combien de feuilles ? » (0 = inconnu), quand l'artisan
  // plie lui-même. La question naît au calcul : le serveur ramène l'écran des questions avec elle, sans bloquer.
  inconnu: { valeur: "0", si: { param: "faconnage", value: "1" } },
  key: "developpe_noue",
  label: "Développé de la noue",
  unit: "mm",
  kind: "site_data",
  question: "Noue de 50 ou de 66 ?",
  hint: "Le développé : la largeur de la feuille avant façonnage.",
  default: { value: "500", source: F, verification: FOUNDER_DOC, version: 1, note: "noue préformée de 50 (§25.2)" },
  choices: [
    { label: "De 50", value: "500" },
    { label: "De 66", value: "660" },
  ],
  textValues: [
    { value: "500", keywords: ["dev 50", "dev. 50", "developpe 50", "developpe 500", "dev 500", "noue de 50", "noue 50"] },
    { value: "600", keywords: ["dev 60", "dev. 60", "developpe 60", "developpe 600", "dev 600", "noue de 60", "noue 60"] },
    { value: "660", keywords: ["dev 66", "dev. 66", "developpe 66", "developpe 660", "dev 660", "noue de 66", "noue 66", "encaissee"] },
  ],
};
/**
 * Arêtier en tuiles (arêtières, la pièce de la faîtière) ou en bande zinc (§3, §5) : deux articles au comptoir. Lu dans
 * la ligne ; sur un toit de tuiles, des arêtières ; sinon on demande, avec les mots du comptoir.
 */
/**
 * Greg, 21 novembre 2026 (soir) : « Faîtière sur HP 10 sans modèle écrit : demi-ronde par défaut (2,5 au mètre), sans
 * question, marquée par défaut et modifiable. » Le mot « HP 10 » se lit sur la ligne des tuiles et vaut pour le faîtage du
 * même devis ; jamais demandé. Edilians : faîtière demi-ronde 2,5 au mètre, angulaire 3 au mètre (documentation HP 10).
 */
const TUILE_HP10_PARAM: ParamDef = {
  key: "tuile_hp10",
  label: "Tuile HP 10",
  unit: "u",
  kind: "site_data",
  question: "La tuile posée est une HP 10 ?",
  neverAsk: true,
  textValues: [{ value: "1", keywords: ["hp10", "hp 10"] }],
  silentDefault: true,
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "pas une HP 10" },
};
/**
 * ARDOISES : LES OUVRAGES AU MÈTRE (Greg, 21 novembre 2026, soir). « Surface × ardoises au m², PLUS ce que consomment les
 * ouvrages au mètre écrits au devis, puis la perte. » Leurs longueurs sont celles de leurs propres lignes (arêtier, noue,
 * faîtage, gouttière), lues sur le même devis ; jamais demandées, zéro quand le devis n'en parle pas.
 * Chiffres : manuel du CAP couvreur (`referentiels/couverture/recherche/ardoise-ouvrages-au-metre.md`), tranchés par Greg :
 * arêtier 0,66 m² par mètre (26 ardoises 32×22), noue 0,50 m² par mètre, faîtage et égout un rang d'ardoises.
 */
const longueurLue = (key: string, label: string): ParamDef => ({
  key,
  label,
  unit: "m",
  kind: "site_data",
  question: `${label} ?`,
  neverAsk: true,
  silentDefault: true,
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "le devis n'en parle pas" },
});
/**
 * TOIT COMPLIQUÉ (Greg, 29 novembre 2026 : « "Toit compliqué" : applique 10 % de perte au lieu de 5 %, et ne mets plus ces
 * mots dans la ligne envoyée » ; règles du fondateur : « perte 5 % toit simple, 10 % toit compliqué (croupes, noues,
 * lucarnes) »). Lu quand le devis ou la dictée le dit ; jamais demandé (§49.4.3 : la perte n'est pas une question).
 */
const TOIT_COMPLIQUE_PARAM: ParamDef = {
  key: "toit_complique",
  label: "Toit compliqué",
  unit: "u",
  kind: "site_data",
  question: "Le toit est-il compliqué (croupes, noues, lucarnes) ?",
  neverAsk: true,
  silentDefault: true,
  textValues: [{ value: "1", keywords: ["toit complique", "toiture compliquee", "toit tres complique", "complique"] }],
  // « croupe », « lucarne » ne rendent pas le toit compliqué d'office : le couvreur le dit (règles du fondateur : « on ne le déduit pas seul »).
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "toit simple" },
};
const OUVRAGES_AU_METRE_ARDOISE: ParamDef[] = [
  // Des arêtiers dits sans leur longueur (« avec une demi-croupe ») : la longueur se demande, une fois (Greg, 5 décembre 2026).
  { ...longueurLue("longueur_aretier", "Longueur d'arêtier"), question: "Tes arêtiers font combien de mètres, en tout ?", demandee: true, siOuvrage: ["aretier"] },
  longueurLue("longueur_noue", "Longueur de noue"),
  // La case « Faîtage en faîtières » cochée : sa longueur fait aussi le rang d'ardoises du faîtage.
  { ...longueurLue("longueur_faitage", "Longueur du faîtage"), default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "le devis n'en parle pas", whenGiven: { param: "longueur_faitiere", formula: "longueur_faitiere", note: "la longueur de ton faîtage" } } },
  longueurLue("longueur_gouttiere", "Longueur de gouttière"),
  {
    // Greg, 21 novembre 2026 (soir) : l'égout fait la longueur de la gouttière si elle est écrite ; sinon une seule question.
    key: "egout_compris",
    label: "Égout et coupes compris dans les m²",
    unit: "u",
    kind: "site_data",
    question: "Tes m² d'ardoise comprennent déjà l'égout et les coupes ?",
    // Greg, 29 novembre 2026 : « "Je ne sais pas" : prends la valeur courante, calcule les ardoises et marque la ligne
    // "À vérifier". Le négoce ne reçoit jamais des m² à la place d'ardoises. » La valeur courante : compris (rien en plus).
    inconnu: { valeur: "1", aVerifier: true },
    // Greg, 22 novembre 2026 : « Jouées de lucarne : pas de question d'égout, elles n'en ont pas. »
    textValues: [{ value: "1", keywords: ["jouee", "jouees"] }],
    ownOnly: true,
    choices: [
      { label: "Oui", value: "1" },
      { label: "Non", value: "2" },
    ],
    display: { "1": "oui", "2": "non" },
  },
  {
    // Règle changée (Greg, 21 novembre 2026) : cette longueur se demande, seulement après « Non » à la question d'avant.
    key: "egout_a_ajouter",
    label: "Égout à ajouter",
    unit: "m",
    kind: "site_data",
    question: "Quelle longueur d'égout ?",
    askOnlyAfter: { param: "egout_compris", value: "2" },
  },
];
/**
 * FAÎTIÈRE D'UN TOIT EN ARDOISES FIBRES-CIMENT (Greg, 22 novembre 2026 : « oui, pose Quelle faîtière ? avec des boutons
 * (demi-ronde, angulaire, d'aération) »). Le faîtage est sur fibres-ciment quand le devis a cette couverture (lu par le
 * code sur les autres ouvrages) ; jamais demandé. Longueurs utiles : manuel de pose Cedral du 15 avril 2026 et fiche Cedral
 * (`recherche/bac-acier-canal-fibres-ciment-2026-11-21.md`) : demi-ronde 330 mm, angulaire 1 100 mm, d'aération 490 mm.
 */
const FAITAGE_SUR_FC_PARAM: ParamDef = {
  key: "faitage_sur_fc",
  label: "Faîtage sur ardoises fibres-ciment",
  unit: "u",
  kind: "site_data",
  question: "Le faîtage est-il sur des ardoises fibres-ciment ?",
  neverAsk: true,
  silentDefault: true,
  fromWorks: [{ value: "1", workItems: ["couverture-ardoises-fibres-ciment"] }],
  // Ce que la ligne écrit passe devant (vérificateur, 2 janvier 2027, D03 : maison en ardoise et garage en fibres-ciment, le faîtage
  // « en faîtières terre cuite » sortait en faîtières fibres-ciment).
  textValues: [
    { value: "0", keywords: ["terre cuite", "faitieres terre cuite", "faîtières terre cuite"] },
    { value: "1", keywords: ["faitieres fibres-ciment", "faitieres fibres ciment", "faîtières fibres-ciment", "faitiere fibres-ciment", "faitiere fibres ciment"] },
  ],
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "pas de fibres-ciment au devis" },
};
const FAITIERE_FC_PARAM: ParamDef = {
  key: "faitiere_fc",
  label: "Faîtière fibres-ciment",
  unit: "u",
  kind: "site_data",
  question: "Quelle faîtière ?",
  choices: [
    { label: "Demi-ronde", value: "1" },
    { label: "Angulaire", value: "2" },
    { label: "D'aération", value: "3" },
  ],
  textValues: [
    { value: "1", keywords: ["demi ronde", "demi-ronde", "ronde"] },
    { value: "2", keywords: ["angulaire", "bords plats"] },
    { value: "3", keywords: ["aeration", "d aeration", "ventilee", "ventilation"] },
  ],
  display: { "1": "demi-ronde", "2": "angulaire", "3": "d'aération" },
};
/**
 * Arêtier d'un toit d'ardoises : fermé en ardoises biaises (Greg, 21 novembre : 26 ardoises au mètre, 0,66 m²) ou en bande
 * zinc (Greg, 22 novembre : « compté comme la noue, 0,50 m² par mètre »). Lu sur la ligne de l'arêtier (« biaises »,
 * « fermé », « zinc »).
 * RÈGLE CHANGÉE (Greg, 5 décembre 2026, « arêtiers de croupe ») : avant, jamais demandé (zinc par défaut, et la ligne partait
 * « À préciser ») → « Tes arêtiers : en ardoise ou en zinc ? », seulement quand le devis ne le dit pas et qu'un arêtier est
 * écrit (sans arêtier, la réponse ne change rien : la question n'existe pas).
 */
const ARETIER_FERME_PARAM: ParamDef = {
  key: "aretier_ferme",
  label: "Arêtier",
  unit: "u",
  kind: "site_data",
  question: "Tes arêtiers : en ardoise ou en zinc ?",
  // Le couvreur choisit (demandée seulement s'il y a des arêtiers).
  neverAsk: true,
  demandee: true,
  siOuvrage: ["aretier"],
  retient: ["developpe_aretier", "faconnage"],
  silentDefault: true,
  // Sans réponse : la bande zinc, l'arêtier le plus courant sur l'ardoise (§3, §4 : « presque toujours en zinc ») ; un devis
  // qui écrit « Arêtier zinc » n'a donc jamais rien à redire.
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "arêtier en bande zinc, le plus courant, en attendant ta réponse" },
  choices: [
    { label: "En ardoise", value: "1" },
    { label: "En zinc", value: "0" },
  ],
  textValues: [
    // Les mots de l'ARÊTIER seulement : « couverture en ardoises » ne dit rien de l'arêtier.
    { value: "1", keywords: ["biaise", "biaises", "aretier ferme", "aretiers fermes", "ardoises biaises", "aretier en ardoise", "aretiers en ardoise", "aretier en ardoises", "aretiers en ardoises"] },
    // Le zinc de l'ARÊTIER seulement : « gouttière zinc » ne dit rien de l'arêtier (Greg, 5 décembre 2026).
    // « arêtiers fermés en zinc » (banc à la vraie IA, 11 décembre 2026, V2) : le zinc dit l'emporte sur « fermés ».
    { value: "0", keywords: ["aretier ferme en zinc", "aretiers fermes en zinc", "aretier ferme zinc", "aretiers fermes zinc", "aretier zinc", "aretiers zinc", "aretier en zinc", "aretiers en zinc", "aretiers de croupe zinc", "aretiers de croupe en zinc", "aretier bande zinc", "aretiere zinc"] },
  ],
  display: { "1": "en ardoise", "0": "en zinc" },
};
/**
 * Arêtier fermé en ardoises : à 2 ou 3 biaises (Greg, 5 décembre 2026). Le guide du ministère de la Culture (« Ouvrages de
 * couverture : ardoises ») choisit selon l'angle : 4 biaises de 35 à 45°, 3 de 45 à 60°, 2 de 60 à 68° ; demandé, jamais
 * deviné.
 */
const BIAISES_ARETIER_PARAM: ParamDef = {
  key: "biaises_aretier",
  label: "Biaises de l'arêtier",
  unit: "u",
  kind: "site_data",
  question: "Arêtier à 2 ou 3 biaises ?",
  neverAsk: true,
  demandee: true,
  siOuvrage: ["aretier"],
  askOnlyAfter: { param: "aretier_ferme", value: "1" },
  silentDefault: true,
  default: { value: "3", source: F, verification: FOUNDER_DOC, version: 1, note: "3 biaises (règle du fondateur), en attendant ta réponse" },
  hint: "Repère : 3 biaises de 45 à 60°, 2 biaises de 60 à 68° (guide du ministère de la Culture).",
  choices: [
    { label: "3 biaises", value: "3" },
    { label: "2 biaises", value: "2" },
  ],
  textValues: [
    { value: "2", keywords: ["2 biaises", "deux biaises"] },
    { value: "3", keywords: ["3 biaises", "trois biaises"] },
  ],
  // 2 biaises : aucun ratio au mètre publié (recherche du 5 décembre 2026) ; 2/3 de l'arêtier à 3 biaises (2 biaises par rang au lieu de 3), à vérifier par un couvreur.
  display: { "2": "à 2 biaises (2/3 des ardoises d'un 3 biaises, à vérifier)", "3": "à 3 biaises" },
};
/**
 * CROCHETS D'ARDOISE : À AGRAFE OU À POINTE (Greg, 22 novembre 2026 : « quand le devis ne le dit pas, pose Agrafe ou
 * pointe ? En pose à agrafe, ajoute quand même quelques crochets à pointe pour ceux qui tombent sur les chevrons »). Les
 * mots du devis : recherche `referentiels/couverture/recherche/crochets-pointe-et-agrafe-2026-11-22.md`. « Tige droite »,
 * « tige ondulée » ne disent que la forme de la tige, pas le type.
 */
const TYPE_CROCHET_PARAM: ParamDef = {
  key: "type_crochet",
  label: "Type de crochet",
  unit: "u",
  kind: "site_data",
  // La lecture d'un devis ne choisit pas le crochet à la place de l'artisan (P12 : « à pointe » déduit de « sur volige »,
  // 17 boîtes à pointe et aucune à agrafe) : seulement ce que le devis écrit ; sinon la valeur par défaut, ⓘ modifiable.
  jamaisDeduite: true,
  question: "Agrafe ou pointe ?",
  hint: "À agrafe : le crochet s'agrafe sur le liteau. À pointe : il se plante (volige, ou au droit des chevrons).",
  // Une seule réponse pour tout le devis (le toit et ses jouées de lucarne), comme le pliage ; elle se change par pièce.
  groupe: { id: "crochets-ardoise", question: "Tes crochets d'ardoise : à agrafe ou à pointe ?", hint: "À agrafe : on ajoute 1 crochet à pointe sur 5, pour ceux qui tombent sur les chevrons." },
  choices: [
    { label: "À agrafe", value: "1" },
    { label: "À pointe", value: "2" },
  ],
  textValues: [
    { value: "1.5", keywords: ["que a agrafe", "qu a agrafe", "tout a agrafe", "uniquement a agrafe", "seulement a agrafe", "sans pointe", "pas de pointe", "aucun a pointe"] },
    { value: "1", keywords: ["agrafe", "a agrafe", "a agrafer", "tige agrafe", "crochet agrafe", "crochets agrafe", "pression", "ressort"] },
    { value: "2", keywords: ["a pointe", "crochet pointe", "crochets pointe", "crochet a pointe", "crochets a pointe", "a piquer", "a pic", "passe chevron", "pour volige", "crochet double"] },
  ],
  display: { "1": "à agrafe", "1.5": "tout à agrafe", "2": "à pointe" },
  // Faux couvreur G2-r14 (5 décembre 2026) : « enlève ceux à pointe, j'en veux qu'à agrafe » : le couvreur choisit son matériel.
  // Tout à agrafe : un crochet à agrafe par ardoise, aucune ligne à pointe (la règle du 1 sur 5 reste la valeur courante).
  parRetrait: { besoin: "crochets-ardoise-pointe", valeur: "1.5", dire: "tout à agrafe (plus de 1 sur 5 à pointe) : un crochet à agrafe par ardoise", pourquoi: "Je les avais mis pour les ardoises qui tombent au droit des chevrons, 1 sur 5 en pose à agrafe." },
  // Greg, 4 décembre 2026 : « Je ne sais pas » → à agrafe, avec 1 crochet à pointe sur 5, « À vérifier » ; la question
  // n'est JAMAIS reposée après « Je ne sais pas ».
  inconnu: { valeur: "1", aVerifier: true },
};
const ARETIER_PARAM: ParamDef = {
  key: "aretier_matiere",
  label: "Arêtier",
  unit: "u",
  kind: "site_data",
  question: "Arêtier en tuiles (arêtières) ou en bande zinc ?",
  choices: [
    { label: "En tuiles (arêtières)", value: "1" },
    { label: "En bande zinc", value: "2" },
  ],
  textValues: [
    { value: "2", keywords: ["zinc"] },
    { value: "1", keywords: ["aretiere", "aretieres", "tuile", "tuiles", "terre cuite", "scelle", "a sec"] },
  ],
  // Sur un toit d'ardoises, l'arêtier acheté est une bande zinc (§3, §4 : « presque toujours en zinc ») : l'arêtier fermé
  // en ardoises se taille dans les ardoises de la surface.
  fromWorks: [
    { value: "1", workItems: ["couverture-tuiles-emboitement", "couverture-tuiles-canal"] },
    { value: "2", workItems: ["couverture-ardoises-crochet", "couverture-zinc-joint-debout"] },
  ],
  display: { "1": "en tuiles", "2": "en zinc" },
};
/** Arêtier zinc : « bande zinc dév. 25 à 33 cm » (§3) ; le comptoir sert « de 25 » ou « de 33 », il ne le devine pas. */
/**
 * CALCULATEUR DE FEUILLES (Greg, 22 novembre 2026) : une feuille de zinc fait 2 × 1 m ; une pièce pliée se coupe en bandes
 * de 2 m (une pièce de 2 m) ou de 1 m (deux pièces par bande). Pièces = ml ÷ longueur, arrondi au-dessus ; bandes par
 * feuille = 100 cm ÷ développé, arrondi en dessous ; feuilles = bandes ÷ bandes par feuille. Pas de recouvrement ajouté.
 * Demandée une fois pour toutes les pièces (comme le pliage), changeable pièce par pièce ; 2 m par défaut, la longueur de la
 * feuille (prudence de la nuit du 22 novembre : à confirmer par Greg, qui la voulait « par pièce »).
 */
const LONGUEUR_PIECES_PARAM: ParamDef = {
  key: "longueur_pieces",
  label: "Longueur des pièces pliées",
  unit: "m",
  kind: "site_data",
  question: "Tes pièces pliées : en longueurs de 2 m ou de 1 m ?",
  hint: "Une feuille fait 2 × 1 m : une bande de 2 m, ou deux pièces de 1 m.",
  groupe: { id: "longueur-pieces-pliees", question: "Tes pièces pliées : en longueurs de 2 m ou de 1 m ?", hint: "Une feuille fait 2 × 1 m : une bande de 2 m, ou deux pièces de 1 m." },
  default: { value: "2", source: "greg-calculateur-feuilles-2026-11-22", verification: { status: "verified", verifiedAt: "2026-11-22", verifiedBy: "Greg (couvreur) : calculateur de feuilles" }, version: 1, note: "pièces de 2 m, la longueur de la feuille" },
  choices: [
    { label: "2 m", value: "2" },
    { label: "1 m", value: "1" },
  ],
  textValues: [
    { value: "1", keywords: ["longueurs de 1 m", "pieces de 1 m", "elements de 1 m"] },
    { value: "2", keywords: ["longueurs de 2 m", "pieces de 2 m", "elements de 2 m"] },
  ],
};
/** Développé de l'abergement (§7 : « dév. 33 à 40 cm ») : lu au devis, sinon 33, dit et modifiable (calculateur de feuilles). */
const DEVELOPPE_ABERGEMENT_PARAM: ParamDef = {
  // Greg, 23 novembre 2026 : « Je ne sais pas » au développé → « Combien de feuilles ? » (0 = inconnu), quand l'artisan
  // plie lui-même. La question naît au calcul : le serveur ramène l'écran des questions avec elle, sans bloquer.
  inconnu: { valeur: "0", si: { param: "faconnage", value: "1" } },
  key: "developpe_abergement",
  label: "Développé de l'abergement",
  unit: "mm",
  kind: "site_data",
  question: "Abergement : bande de 25, de 33 ou de 40 ?",
  hint: "Le développé : la largeur de la feuille avant façonnage.",
  default: { value: "330", source: F, verification: FOUNDER_DOC, version: 1, note: "« dév. 33 à 40 cm » (§7) : 33 retenu" },
  choices: [
    { label: "De 25", value: "250" },
    { label: "De 33", value: "330" },
    { label: "De 40", value: "400" },
  ],
  textValues: [
    { value: "250", keywords: ["dev 25", "dev. 25", "developpe 25"] },
    { value: "330", keywords: ["dev 33", "dev. 33", "developpe 33"] },
    { value: "400", keywords: ["dev 40", "dev. 40", "developpe 40"] },
  ],
};
/** Le détail sous la flèche : « 4 pièces de 2 m, 8 ml, développé 25 cm, 4 par feuille » ; la longueur se corrige. */
const postesDeFeuille = (ml: string, dev: string, dites: string, piece: string) => [
  {
    id: "pieces",
    // Faux couvreur D46-r19 (5 décembre 2026) : la pièce se nomme (« Faîtage : 9 pièces de 2 m… ») ; sans son nom, l'artisan ne
    // retrouvait pas son faîtage dans les feuilles de zinc.
    libelle: `${piece} : {= arrondi_sup(${ml} / longueur_pieces)} pièces de {longueur_pieces|m} ({${ml}|ml}), développé {${dev}|cm}, {= max(1, arrondi_inf(regle.largeur_feuille / ${dev}))} par feuille`,
    formule: siFeuillesDites(dev, calculDeFeuille(ml, dev), "0"),
    cle: ml,
  },
  // Greg, 13 décembre 2026 : sous la ligne qui réunit les feuilles, chaque pièce dit son nom (« Noue : 2 feuilles, ta réponse »).
  { id: "dites", libelle: `${piece} : {${dites}|pluriel:feuille:feuilles}, ta réponse`, formule: siFeuillesDites(dev, "0", dites), cle: dites },
];
/** La part de feuille d'une pièce (voir `LONGUEUR_PIECES_PARAM`) : additionnée sur la liste, arrondie une fois. */
const calculDeFeuille = (ml: string, dev: string) =>
  `arrondi_sup(arrondi_sup(${ml} / longueur_pieces) / max(1, arrondi_inf(regle.longueur_feuille / longueur_pieces))) / max(1, arrondi_inf(regle.largeur_feuille / ${dev}))`;
/**
 * Greg, 23 novembre 2026 : « Combien de feuilles ? » quand le développé dépasse la largeur de la feuille (1 m) ou n'est pas
 * connu (« Je ne sais pas » : le développé vaut 0, `inconnu`). Le nombre dit par l'artisan remplace le calcul.
 */
const siFeuillesDites = (dev: string, calcul: string, dites: string) => `si(${dev} / regle.largeur_feuille > 1, ${dites}, si(${dev} / regle.largeur_feuille > 0, ${calcul}, ${dites}))`;
const partDeFeuille = (ml: string, dev: string, dites: string) => siFeuillesDites(dev, calculDeFeuille(ml, dev), dites);
/** Une bande pliée de longueur `len`, dans la largeur de la feuille : sa part de feuille (bandes de 2 m, `dev` de large). */
const partDeBande = (len: string, dev: string) => `arrondi_sup(${len} / regle.longueur_feuille) / max(1, arrondi_inf(regle.largeur_feuille / ${dev}))`;
const ABERG_DEVANT = `nb_cheminees * ${partDeBande("(largeur_cheminee + 2 * regle.retour_devant)", "regle.developpe_devant")}`;
/**
 * LES CÔTÉS DANS LE RESTE DE LA BANDE DU DERRIÈRE (2 janvier 2027 ; RÈGLE CHANGÉE : avant, chaque pièce prenait une bande entière
 * de 2 m, et une souche de 40 × 40 comptait 2 feuilles quand « Je ne sais pas » en comptait 1). Derrière et côté bout à bout dans
 * 2 m (moins la chute de coupe) : les deux côtés de 25 cm se coupent l'un au-dessus de l'autre dans la bande de 50 cm du derrière.
 */
const ABERG_LONG_DERRIERE = "(largeur_cheminee + 2 * regle.retour_derriere)";
const ABERG_LONG_COTE = "(profondeur_cheminee + regle.allonge_cote)";
const siCotesDansLeReste = (oui: string, non: string) => `si((${ABERG_LONG_DERRIERE} + ${ABERG_LONG_COTE} + regle.chute_coupe) / regle.longueur_feuille <= 1, ${oui}, ${non})`;
const ABERG_DERRIERE = `nb_cheminees * ${partDeBande(ABERG_LONG_DERRIERE, "regle.developpe_derriere")}`;
const ABERG_COTES = siCotesDansLeReste("0", `nb_cheminees * 2 * ${partDeBande(ABERG_LONG_COTE, "regle.developpe_cote")}`);
const ABERGEMENT_CALCULE = `${ABERG_DEVANT} + ${ABERG_DERRIERE} + ${ABERG_COTES}`;
/** « Combien de feuilles de zinc pour … ? » : 1, 2, 3, 4 et « Autre ». Propre à sa pièce. */
const feuillesDites = (quoi: string, key: string): ParamDef => ({
  key,
  label: `Feuilles de zinc pour ${quoi}`,
  unit: "u",
  kind: "site_data",
  question: `Pour ${quoi}, combien de feuilles de zinc te faut-il ?`,
  hint: "Le développé dépasse la feuille ou n'est pas connu : dis le nombre de feuilles de 2 × 1 m.",
  ownOnly: true,
  toujoursDemandee: true,
  choices: [
    { label: "1", value: "1" },
    { label: "2", value: "2" },
    { label: "3", value: "3" },
    { label: "4", value: "4" },
  ],
});
const DEVELOPPE_ARETIER_PARAM: ParamDef = {
  // Greg, 23 novembre 2026 : « Je ne sais pas » au développé → « Combien de feuilles ? » (0 = inconnu), quand l'artisan
  // plie lui-même. La question naît au calcul : le serveur ramène l'écran des questions avec elle, sans bloquer.
  inconnu: { valeur: "0", si: { param: "faconnage", value: "1" } },
  key: "developpe_aretier",
  label: "Développé de l'arêtier zinc",
  unit: "mm",
  kind: "site_data",
  question: "Arêtier zinc : bande de 25 ou de 33 ?",
  hint: "Le développé : la largeur de la feuille avant façonnage.",
  // Greg, 27 décembre 2026 : la bande de faîtage du catalogue (VMZINC, 333 mm) couvre l'arêtier ; jamais demandée, modifiable.
  default: { value: "330", note: "bande de 33 cm, celle du faîtage dans les catalogues (VMZINC 333 mm)", source: FAITAGE_VMZINC_333, verification: CATALOGUES_VERIFIES, version: 1 },
  choices: [
    { label: "De 25", value: "250" },
    { label: "De 33", value: "330" },
  ],
  textValues: [
    { value: "250", keywords: ["dev 25", "dev. 25", "developpe 25", "developpe 250", "dev 250", "de 25"] },
    { value: "330", keywords: ["dev 33", "dev. 33", "developpe 33", "developpe 330", "dev 330", "de 33"] },
  ],
};
/** Abouts d'arêtier : « 1 par arêtier » (§5) ; le nombre d'arêtiers se lit au devis, sinon le comptoir le demande. */
const NB_ARETIERS_PARAM: ParamDef = {
  key: "nb_aretiers",
  label: "Nombre d'arêtiers",
  unit: "u",
  kind: "site_data",
  question: "Combien d'arêtiers sur ce toit ?",
  hint: "Un about par arêtier.",
  choices: [
    { label: "1", value: "1" },
    { label: "2", value: "2" },
    { label: "4", value: "4" },
  ],
  textValues: [
    { value: "1", keywords: ["1 aretier", "un aretier"] },
    { value: "2", keywords: ["2 aretiers", "deux aretiers"] },
    { value: "3", keywords: ["3 aretiers", "trois aretiers"] },
    { value: "4", keywords: ["4 aretiers", "quatre aretiers", "4 pans", "quatre pans"] },
  ],
};
/**
 * Raccord d'étanchéité d'une fenêtre de toit (§11) : un article par couverture au comptoir. Lu dans la ligne ou sur la
 * couverture du devis ; sinon demandé avec les mots du comptoir.
 */
const RACCORD_COUVERTURE_PARAM: ParamDef = {
  key: "raccord_couverture",
  label: "Raccord de la fenêtre de toit",
  unit: "u",
  kind: "site_data",
  question: "Raccord de fenêtre de toit : pour tuiles, pour ardoises ou pour tuiles plates ?",
  // Une seule question pour toutes les fenêtres du chantier (Greg, 7 décembre 2026 : « sinon, une seule question »).
  groupe: { id: "couverture-des-fenetres", question: "Ton toit est en tuiles, en ardoises ou en tuiles plates ? (pour le raccord de tes fenêtres de toit)" },
  choices: [
    { label: "Pour tuiles (mécaniques, canal)", value: "1" },
    { label: "Pour ardoises", value: "2" },
    { label: "Pour tuiles plates", value: "3" },
  ],
  textValues: [
    { value: "3", keywords: ["tuile plate", "tuiles plates", "petit moule"] },
    { value: "2", keywords: ["ardoise", "ardoises", "pour materiau plat"] },
    { value: "1", keywords: ["tuile mecanique", "tuiles mecaniques", "pour tuiles", "pour tuile", "tuile a emboitement", "tuiles a emboitement", "tuiles canal", "tuile canal"] },
  ],
  fromWorks: [
    { value: "1", workItems: ["couverture-tuiles-emboitement", "couverture-tuiles-canal"] },
    { value: "2", workItems: ["couverture-ardoises-crochet", "couverture-ardoises-fibres-ciment"] },
    // Couverture métallique (bac acier, zinc) : VELUX ne liste aucun raccord simple pour elle (documentation.velux.fr,
    // raccords EDW tuiles, EDL ardoises) ; jamais « pour tuiles ou pour ardoises ? » sur un toit déjà connu (Greg,
    // 7 décembre 2026). Aucun raccord d'office : l'étanchéité se fait au chantier (D-2022-071 : tôles au-dessus du velux).
    // Bac acier : VELUX donne trois voies (zinc façonné avec profilés ZWC, costière du fabricant du bac, EDW au-delà de 15°,
    // FAQ VELUX) ; tranché par Greg le 8 décembre 2026 : une ligne « à voir avec ton négoce », jamais de question.
    { value: "4", workItems: ["couverture-bac-acier"] },
    // Zinc (joint debout, tasseaux) : « façonnage intégral », le jeu de profilés de dormant ZWC à commander (FAQ VELUX).
    { value: "5", workItems: ["couverture-zinc-joint-debout", "couverture-zinc-tasseaux"] },
  ],
  display: { "1": "pour tuiles", "2": "pour ardoises", "3": "pour tuiles plates", "4": "pour bac acier", "5": "pour zinc" },
};
/**
 * Fenêtres posées ensemble (Greg, 7 décembre 2026) : deux fenêtres côte à côte ou superposées prennent UN raccord combiné
 * (VELUX EKW pour tuiles, EKL pour ardoises : « combinaison de 2 fenêtres … raccord JUMO », « superposition … raccord DUO »).
 * Lu dans la ligne ; jamais demandé (sans un mot, chaque fenêtre a son raccord simple).
 */
const POSE_FENETRES_PARAM: ParamDef = {
  key: "pose_fenetres",
  label: "Fenêtres de toit posées ensemble",
  unit: "u",
  kind: "site_data",
  question: "Tes fenêtres de toit : séparées, côte à côte ou l'une au-dessus de l'autre ?",
  neverAsk: true,
  default: { value: "0", source: VELUX_RACCORDS, verification: GREG_VELUX, version: 1, note: "sans un mot du devis, chaque fenêtre de toit a son raccord" },
  choices: [
    { label: "Séparées", value: "0" },
    { label: "Côte à côte", value: "1" },
    { label: "L'une au-dessus de l'autre", value: "2" },
  ],
  textValues: [
    { value: "1", keywords: ["cote a cote", "cote-a-cote", "jumelee", "jumelees", "jumele", "jumeles", "jumo", "accolee", "accolees", "en batterie"] },
    { value: "2", keywords: ["superposee", "superposees", "superpose", "superposes", "l une au dessus", "l'une au-dessus", "duo"] },
  ],
  display: { "0": "séparées", "1": "côte à côte", "2": "superposées" },
};
/**
 * Taille de la fenêtre (§11 : « dimensions nominales ex. 78×98, 78×118, 114×118 ») : lue dans la ligne, en cm ou par la
 * référence du fabricant. Sinon le raccord est « à la taille de la fenêtre » : la taille est demandée une fois, sur la ligne
 * de la fenêtre (question du comptoir), et le vendeur assortit le raccord.
 * Greg, 7 décembre 2026 : Mobiiz connaît toutes les tailles Velux, et les anciens codes encore cités sur les devis.
 *  - Tailles : grille « Tailles disponibles » de la fiche VELUX GGL (Velux France, velux.fr, créée le 03/12/2026) ; largeurs
 *    472 / 550 / 660 / 780 / 942 / 1140 / 1340 mm (B, C, F, M, P, S, U), hauteurs 550 / 624 / 698 / 778 / 978 / 1178 /
 *    1398 / 1600 / 1800 mm (25, 27, 01, 02, 04, 06, 08, 10, 12) ; le nom commercial arrondit au cm (78 × 98 pour 780 × 978).
 *  - Anciens codes : brochure Velux France « Quand, comment et pourquoi remplacer votre ancienne fenêtre de toit VELUX ? »
 *    (tableau « de 1991 à 2001 » et « de 2001 à 2012 » → nouvelle génération : 304 et M04 → MK04…). Les codes d'avant 1991
 *    (« GGL - 1 », « GGL - 6 ») ne sont pas lus : un chiffre seul se confond avec un nombre de fenêtres.
 */
const TAILLE_FENETRE_PARAM: ParamDef = {
  key: "taille_fenetre",
  label: "Taille de la fenêtre de toit",
  unit: "u",
  kind: "site_data",
  question: "Fenêtre de toit : quelle taille ?",
  hint: "Sa surface se retire du toit. Le code (MK04) ou la taille en cm.",
  // Demandée une fois quand sa surface se retire d'un toit et que rien ne la dit (`lesFenetresDuToit`).
  toujoursDemandee: true,
  autre: "Autre taille",
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "le raccord suit la taille de la fenêtre de toit commandée" },
  choices: TAILLES_COURANTES.map((c) => TAILLES_DE_FENETRE.find((t) => t.code === c)!).map((t) => ({ label: `${t.code} (${t.largeur} × ${t.hauteur})`, value: t.valeur })),
  textValues: TAILLES_DE_FENETRE.map((t) => {
    const [l, h] = [t.largeur, t.hauteur];
    return { value: t.valeur, keywords: [`${l}x${h}`, `${l} x ${h}`, `${l}*${h}`, `${l} × ${h}`, `${l}×${h}`, `${l} par ${h}`, t.code.toLowerCase(), ...t.anciens] };
  }),
  display: { "0": "à la taille de la fenêtre de toit", ...Object.fromEntries(TAILLES_DE_FENETRE.map((t) => [t.valeur, `${t.code} (${t.largeur} × ${t.hauteur})`])) },
};
/** La surface des fenêtres de toit, retirée de tout ce qui se compte au m² (Greg, 26 décembre 2026) ; posée par `lesFenetresDuToit`. */
const SURFACE_FENETRES_PARAM: ParamDef = {
  key: "surface_fenetres",
  label: "Surface des fenêtres de toit",
  unit: "m2",
  kind: "site_data",
  question: "Surface des fenêtres de toit ?",
  neverAsk: true,
  ownOnly: true,
  silentDefault: true,
  default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "aucune fenêtre de toit à retirer" },
};
/** Le toit moins ses fenêtres : la surface qui se couvre. */
const SURFACE_COUVERTE = { key: "surface_couverte", label: "Surface couverte (fenêtres de toit retirées)", unit: "m2", formula: "surface - surface_fenetres", source: F, verification: FOUNDER_DOC, version: 1 };
/** Gouttière PVC ou aluminium (§15) : la matière se lit dans la ligne (c'est elle qui choisit l'ouvrage). */
const MATIERE_GOUTTIERE_PARAM: ParamDef = {
  key: "matiere_gouttiere",
  label: "Matière de la gouttière",
  unit: "u",
  kind: "site_data",
  question: "Gouttière en PVC ou en aluminium ?",
  choices: [
    { label: "PVC", value: "1" },
    { label: "Aluminium", value: "2" },
  ],
  textValues: [
    { value: "1", keywords: ["pvc"] },
    { value: "2", keywords: ["alu", "aluminium"] },
  ],
  display: { "1": "PVC", "2": "alu" },
};
/** La teinte d'une gouttière PVC ou alu : le comptoir ne sert pas sans elle (grise, blanche, sable, brune, anthracite). */
const TEINTE_GOUTTIERE_PARAM: ParamDef = {
  key: "teinte_gouttiere",
  label: "Teinte de la gouttière",
  unit: "u",
  kind: "site_data",
  question: "Gouttière : grise, blanche, sable, brune ou anthracite ?",
  choices: [
    { label: "Grise", value: "1" },
    { label: "Blanche", value: "2" },
    { label: "Sable", value: "3" },
    { label: "Brune", value: "4" },
    { label: "Anthracite", value: "5" },
  ],
  textValues: [
    { value: "1", keywords: ["grise", "grises", "gris clair", "gris"] },
    { value: "2", keywords: ["blanc", "blanche", "blanches"] },
    { value: "3", keywords: ["sable"] },
    { value: "4", keywords: ["brun", "brune", "marron"] },
    { value: "5", keywords: ["anthracite", "7016", "gris anthracite"] },
  ],
  display: { "1": "grise", "2": "blanche", "3": "sable", "4": "brune", "5": "anthracite" },
  named: true,
};
/** Angles de la ligne de gouttière (§15 : « 1 angle par angle ») : le comptoir les compte, le devis les dit rarement. */
const NB_ANGLES_PARAM: ParamDef = {
  key: "nb_angles",
  label: "Angles de la gouttière",
  unit: "u",
  kind: "site_data",
  question: "Combien d'angles sur cette gouttière ?",
  choices: [
    { label: "Aucun", value: "0" },
    { label: "1", value: "1" },
    { label: "2", value: "2" },
    { label: "3", value: "3" },
  ],
  textValues: [
    { value: "0", keywords: ["sans angle", "ligne droite"] },
    { value: "1", keywords: ["1 angle", "un angle"] },
    { value: "2", keywords: ["2 angles", "deux angles"] },
    { value: "3", keywords: ["3 angles", "trois angles"] },
    // Une gouttière sur le pourtour d'un toit à quatre pans (banc du calcul, C11) : écrit au devis, jamais redemandé.
    { value: "4", keywords: ["4 angles", "quatre angles"] },
    { value: "5", keywords: ["5 angles", "cinq angles"] },
    { value: "6", keywords: ["6 angles", "six angles"] },
  ],
};
/**
 * Bac acier (§8) : simple peau ou panneau sandwich, lu dans la ligne (« sandwich ») ; la teinte et le feutre
 * anti-condensation sont ce que le comptoir demande ; la longueur des plaques est celle du rampant (+ 5 cm de débord).
 */
const TYPE_BAC_PARAM: ParamDef = {
  key: "type_bac",
  label: "Bac acier",
  unit: "u",
  kind: "site_data",
  question: "Bac acier simple peau ou panneau sandwich ?",
  default: { value: "1", source: F, verification: FOUNDER_DOC, version: 1, note: "simple peau : le devis ne dit pas sandwich" },
  choices: [
    { label: "Simple peau", value: "1" },
    { label: "Panneau sandwich", value: "2" },
  ],
  textValues: [{ value: "2", keywords: ["sandwich", "isole", "isolant"] }],
  display: { "1": "simple peau", "2": "panneau sandwich" },
};
const TEINTE_BAC_PARAM: ParamDef = {
  key: "teinte_bac",
  label: "Teinte du bac acier",
  unit: "u",
  kind: "site_data",
  question: "Bac acier : quelle teinte ?",
  choices: [
    { label: "Gris anthracite (RAL 7016)", value: "7016" },
    { label: "Gris ardoise (RAL 7022)", value: "7022" },
    { label: "Rouge tuile (RAL 8012)", value: "8012" },
    { label: "Noir (RAL 9005)", value: "9005" },
  ],
  textValues: [
    { value: "7016", keywords: ["7016", "anthracite"] },
    { value: "7022", keywords: ["7022", "gris ardoise"] },
    { value: "8012", keywords: ["8012", "rouge tuile", "tuile rouge"] },
    { value: "9005", keywords: ["9005", "noir"] },
  ],
  display: { "7016": "RAL 7016", "7022": "RAL 7022", "8012": "RAL 8012", "9005": "RAL 9005" },
};
const FEUTRE_BAC_PARAM: ParamDef = {
  key: "feutre_bac",
  label: "Feutre anti-condensation",
  unit: "u",
  kind: "site_data",
  question: "Bac acier : avec ou sans feutre anti-condensation ?",
  choices: [
    { label: "Avec feutre", value: "1" },
    { label: "Sans feutre", value: "2" },
  ],
  textValues: [
    { value: "2", keywords: ["sans feutre", "sans anti condensation", "sans anticondensation"] },
    { value: "1", keywords: ["anti condensation", "anticondensation", "anti-condensation", "avec feutre", "feutre"] },
  ],
  display: { "1": "avec feutre anti-condensation", "2": "sans feutre" },
};
// Même clé que le rampant de l'ardoise (la note « rampant 6 m » vaut pour les deux) ; ici sans hypothèse : la plaque de
// bac se fabrique à cette longueur, le comptoir la demande (§47.8).
const LONGUEUR_PLAQUES_PARAM: ParamDef = {
  key: "longueur_rampant",
  label: "Longueur de rampant (plaques)",
  unit: "m",
  kind: "site_data",
  question: "Bac acier : longueur du rampant (longueur des plaques) ?",
  hint: "Les plaques se commandent à la longueur du rampant, débord de 5 cm compris.",
  textLabels: ["rampant", "rampants", "longueur des plaques"],
  choices: [
    { label: "4 m", value: "4" },
    { label: "5 m", value: "5" },
    { label: "6 m", value: "6" },
    { label: "7 m", value: "7" },
  ],
};
/**
 * LA GÉOMÉTRIE DU TOIT (Greg, 22 décembre 2026, chantier de Paimpol comparé à ChatGPT : « 2 pans de 12 m, rampant 6 m », puis
 * « Longueur de gouttière ? » et « Longueur du faîtage ? » redemandées) : la longueur du toit (surface ÷ pans ÷ rampant,
 * `geometrieDuToit`) donne par défaut la gouttière (une à chaque égout, une seule quand la ligne dit « un côté ») et le faîtage
 * (deux pans), avec une ⓘ, modifiables. Rien sur un toit à croupes, à noues ou à plus de deux pans, ni sur un seul pan pour le
 * faîtage : la question se pose comme avant.
 */
const GOUTTIERE_TOIT_PARAM: ParamDef = { key: "gouttiere_du_toit", label: "Gouttière d'après le toit", unit: "m", kind: "site_data", question: "Longueur de gouttière ?", neverAsk: true };
const FAITAGE_TOIT_PARAM: ParamDef = { key: "faitage_du_toit", label: "Faîtage d'après le toit", unit: "m", kind: "site_data", question: "Longueur du faîtage ?", neverAsk: true };
const GOUTTIERE_DU_TOIT = { whenGiven: { param: "gouttiere_du_toit", formula: "gouttiere_du_toit", note: "déduite de la longueur du pan, à chaque égout" } };
const FAITAGE_DU_TOIT = { whenGiven: { param: "faitage_du_toit", formula: "faitage_du_toit", note: "déduit de la longueur du pan" } };
const PANS_BAC_PARAM: ParamDef = {
  key: "nb_pans",
  label: "Pans",
  unit: "u",
  kind: "site_data",
  question: "Toit à un pan ou à deux pans ?",
  default: { value: "2", source: F, verification: FOUNDER_DOC, version: 1, note: "deux pans, un faîtage" },
  choices: [
    { label: "Un pan (monopente)", value: "1" },
    { label: "Deux pans", value: "2" },
  ],
  textValues: [
    { value: "1", keywords: ["monopente", "mono pente", "1 pan", "un pan", "appentis"] },
    { value: "2", keywords: ["2 pans", "deux pans", "double pente", "bipente"] },
  ],
};
/** Plomb en bandes : 10 m jusqu'à 30 cm de large, 5 m au-delà (Le Plomb Français, D'Huart Industrie ; recherche du 20/11/2026). */
const PLOMB_VERIFIE: Provenance["verification"] = {
  status: "verified",
  verifiedAt: "2026-11-20",
  verifiedBy: "Recherche base couverture : Le Plomb Français, D'Huart Industrie",
  note: "Bandes de plomb vendues en 10, 5 et 2 m ; aucun rouleau de 3 ou 6 m trouvé. Avant : 6 m, à confirmer.",
};
/** Teinte de l'ardoise fibres-ciment : le comptoir ne la sert pas sans elle. */
const TEINTE_FC_PARAM: ParamDef = {
  key: "teinte_fc",
  label: "Teinte de l'ardoise fibres-ciment",
  unit: "u",
  kind: "site_data",
  // Recherche du 20/11/2026 (Cedral, Cembrit) : anthracite / noir et brun ; « bleu-noir » n'existe chez aucun des deux.
  // Écrit au devis, il reste lu tel quel (valeur 1), jamais proposé en bouton.
  question: "Ardoises fibres-ciment : anthracite (noir) ou brun ?",
  choices: [
    { label: "Anthracite / noir", value: "2" },
    { label: "Brun", value: "3" },
  ],
  textValues: [
    { value: "1", keywords: ["bleu noir", "bleu-noir", "bleue noire"] },
    { value: "2", keywords: ["noire", "noires", "teinte noir", "coloris noir"] },
    { value: "3", keywords: ["brun", "brune", "brunes"] },
    // Les mots du devis ne sont pas transformés (vérificateur, 2 janvier 2027, D03 : « anthracite » écrit, « noir » sur la ligne).
    { value: "4", keywords: ["anthracite"] },
  ],
  display: { "1": "bleu-noir", "2": "noir", "3": "brun", "4": "anthracite" },
  named: true,
};
/** §12 : largeur de la bande de plomb, lue au devis (« largeur 40 cm », « bande de 33 ») ; sinon 30 cm (réponse du fondateur). */
const LARGEUR_PLOMB_PARAM: ParamDef = {
  key: "largeur_plomb",
  label: "Largeur de la bande de plomb",
  unit: "cm",
  kind: "site_data",
  question: "Plomb : bande de quelle largeur ?",
  textLabels: ["largeur", "bande de", "laize"],
  default: { value: "30", source: FR_REPLY_DESCENTES, verification: FOUNDER_REPLY_DESCENTES, version: 1, note: "bande de 30 cm" },
  choices: [
    { label: "20 cm", value: "20" },
    { label: "30 cm", value: "30" },
    { label: "40 cm", value: "40" },
    { label: "50 cm", value: "50" },
  ],
};
/** §12 : plomb 1,5 / 2 / 2,5 mm (17 / 22,7 / 28,4 kg/m²) ; 1,5 mm par défaut (réponse du fondateur). */
const EPAISSEUR_PLOMB_PARAM: ParamDef = {
  key: "epaisseur_plomb",
  label: "Épaisseur du plomb",
  unit: "mm",
  kind: "site_data",
  question: "Plomb : 1,5, 2 ou 2,5 mm ?",
  // Ses propres valeurs seulement : « ép. 0,65 mm » d'une note est l'épaisseur du zinc, jamais celle du plomb.
  textValues: [
    { value: "1.5", keywords: ["1,5 mm", "1.5 mm", "1,5mm"] },
    { value: "2", keywords: ["2 mm", "2mm"] },
    { value: "2.5", keywords: ["2,5 mm", "2.5 mm", "2,5mm"] },
  ],
  default: { value: "1.5", source: FR_REPLY_DESCENTES, verification: FOUNDER_REPLY_DESCENTES, version: 1, note: "plomb 1,5 mm" },
  choices: [
    { label: "1,5 mm", value: "1.5" },
    { label: "2 mm", value: "2" },
    { label: "2,5 mm", value: "2.5" },
  ],
  display: { "1.5": "1,5", "2": "2", "2.5": "2,5" },
};
/** Le développé d'une bande cuivre : la même lecture que le zinc, sa propre clé (une bande zinc et une bande cuivre du même devis n'ont pas forcément le même). */
const DEVELOPPE_CUIVRE_PARAM: ParamDef = { ...(({ default: _zinc, ...p }) => p)(DEVELOPPE_PARAM), key: "developpe_cuivre", label: "Développé de la bande cuivre", question: "Développé de la bande cuivre ?" };
const FACONNAGE_CUIVRE_PARAM: ParamDef = {
  ...FACONNAGE_BANDES_PARAM,
  question: "Bandes cuivre : tu les façonnes toi-même ou tu les commandes façonnées ?",
  choices: [
    { label: "Je façonne (feuilles ou bobine)", value: "1", dit: DIT_JE_FACONNE },
    { label: "Je commande façonné", value: "2", dit: DIT_JE_COMMANDE },
  ],
  hint: "Je façonne : feuilles de cuivre 2 × 1 m, bobine au mètre au-delà de 6 ml. Commandées façonnées : longueurs de 2 m.",
};
/** §12 : cuivre 0,6 mm (5,4 kg/m²) par défaut. */
const EPAISSEUR_CUIVRE_PARAM: ParamDef = {
  key: "epaisseur_cuivre",
  label: "Épaisseur du cuivre",
  unit: "mm",
  kind: "site_data",
  question: "Cuivre : 0,6 ou 0,7 mm ?",
  textValues: [
    { value: "0.6", keywords: ["0,6 mm", "0.6 mm", "0,60 mm"] },
    { value: "0.7", keywords: ["0,7 mm", "0.7 mm", "0,70 mm"] },
  ],
  default: { value: "0.6", source: F, verification: FOUNDER_DOC, version: 1, note: "cuivre 0,6 mm (§12)" },
  choices: [
    { label: "0,6 mm", value: "0.6" },
    { label: "0,7 mm", value: "0.7" },
  ],
  display: { "0.6": "0,6", "0.7": "0,7" },
};
/** Poids d'une bande zinc plate : 4,7 kg/m² en 0,65 mm (§7) ; 7,2 kg/m² par mm d'épaisseur pour 0,70 et 0,80 (masse volumique du zinc). */
const ZINC_PLAT_CONSTANTS = {
  poids_plat_065: condition("4.7", "kg/m2", F, FOUNDER_DOC, "« kg ≈ m² dév. × 4,7 (ép. 0,65) » (§7)."),
  poids_plat_070: condition("5.04", "kg/m2", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (7,2 kg/m² par mm, masse volumique du zinc)" }),
  poids_plat_080: condition("5.76", "kg/m2", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (7,2 kg/m² par mm, masse volumique du zinc)" }),
  seuil_070: condition("0.7", "mm", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (définition)" }),
  seuil_080: condition("0.8", "mm", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (définition)" }),
  // Retour du fondateur (2026-10-10, D-2026-018) : « 13 ml en longueurs de 2 m ferait 7, pas 8 ».
  longueur_bande_2m: condition("2", "m", F, FOUNDER_DOC, "« bande de 2 m = ml / 2 arrondi sup. » (§1)."),
  // §48.6 : la feuille de 2 × 1 m se découpe en bandes de 2 m dans le mètre de largeur.
  longueur_feuille: condition("2", "m", F, FOUNDER_DOC, "Feuille de zinc 2 × 1 m (§48.6)."),
  largeur_feuille: condition("1", "m", F, FOUNDER_DOC, "Feuille de zinc 2 × 1 m (§48.6)."),
  marge_bandes: condition("1.1", "u", F, FOUNDER_DOC, "« Solin / abergement : ml × 1,1 » (§7) ; plomb et cuivre « ml × 1,1 » (§12)."),
  // Réponse du fondateur (2026-10-04) : « Bobineau : largeurs 500, 650 et 1 000 mm ; longueurs 17, 21, 31 m (40 m en
  // 500) ; épaisseurs 0,65 par défaut, 0,70 et 0,80. Je le prends pour les bandes façonnées à la place des feuilles
  // 2 × 1 m dès que la longueur dépasse 6 ml. »
  seuil_bobineau: condition("6", "m", FR_REPLY, FOUNDER_REPLY, "Au-delà de 6 ml de bande : bobineau au lieu de feuilles 2 × 1 m."),
  bobineau_500: condition("500", "mm", FR_REPLY, FOUNDER_REPLY),
  bobineau_650: condition("650", "mm", FR_REPLY, FOUNDER_REPLY),
  bobineau_1000: condition("1000", "mm", FR_REPLY, FOUNDER_REPLY),
  bobineau_17: condition("17", "m", FR_REPLY, FOUNDER_REPLY),
  bobineau_21: condition("21", "m", FR_REPLY, FOUNDER_REPLY),
  bobineau_31: condition("31", "m", FR_REPLY, FOUNDER_REPLY),
  bobineau_40: condition("40", "m", FR_REPLY, FOUNDER_REPLY, "40 m seulement en largeur 500."),
};
/**
 * Audit du 2026-10-10 (« aucune règle de calcul en double ») : une règle partagée par plusieurs ouvrages s'écrit une fois.
 */
const ZONE_LITTORALE = condition("3", "u", F, FOUNDER_DOC, "Zone 3 : bord de mer (§36.6, §15).");
const PATTES_PAR_METRE = condition("3", "u/m", F, FOUNDER_DOC, "« pattes de fixation 3/ml » (§1, §3).");
const MORTIER_SOLIN_PAR_ML = condition("2", "kg/m", F, FOUNDER_DOC, "« sacs de 25 kg = arrondi sup. de (ml de porte-solin × 2 kg) / 25 » (§49.7).");
/** §7 : « ml noue × 1,05 », « ml égout × 1,05 », « ml faîtage × 1,05 » : une seule marge pour le zinc linéaire. */
const MARGE_ZINC_LINEAIRE = condition("1.05", "u", F, FOUNDER_DOC, "« ml noue × 1,05 », « ml égout × 1,05 », « ml faîtage × 1,05 » (§7).");
const CROCHETS_GOUTTIERE = {
  espacement_crochet: condition("0.5", "m", F, FOUNDER_DOC, "« 1 tous les 50 cm » (§15)."),
  zone_littorale: ZONE_LITTORALE,
};
/**
 * Le bobineau qui suffit : la plus petite largeur qui contient le développé, puis la plus courte longueur qui couvre
 * le zinc à façonner (40 m seulement en 500) ; au-delà, plusieurs bobineaux de la plus grande longueur.
 */
const bobineauDerived = (developpe: string) => [
  {
    key: "largeur_bobineau",
    label: "Largeur du bobineau",
    unit: "mm",
    formula: `si(${developpe} <= regle.bobineau_500, regle.bobineau_500, si(${developpe} <= regle.bobineau_650, regle.bobineau_650, regle.bobineau_1000))`,
    source: FR_REPLY,
    verification: FOUNDER_REPLY,
    version: 1,
  },
  {
    key: "longueur_bobineau",
    label: "Longueur du bobineau",
    unit: "m",
    formula: "si(ml_zinc <= regle.bobineau_17, regle.bobineau_17, si(ml_zinc <= regle.bobineau_21, regle.bobineau_21, si(ml_zinc <= regle.bobineau_31, regle.bobineau_31, si(largeur_bobineau <= regle.bobineau_500, regle.bobineau_40, regle.bobineau_31))))",
    source: FR_REPLY,
    verification: FOUNDER_REPLY,
    version: 1,
  },
];
const POIDS_PLAT_DERIVED = {
  key: "poids_zinc_plat",
  label: "Poids du zinc (bande plate)",
  unit: "kg/m2",
  formula: "si(epaisseur_zinc >= regle.seuil_080, regle.poids_plat_080, si(epaisseur_zinc >= regle.seuil_070, regle.poids_plat_070, regle.poids_plat_065))",
  shown: true,
  source: F,
  verification: FOUNDER_DOC,
  version: 1,
};
const ENTRAXE_PARAM: ParamDef = {
  key: "entraxe_supports",
  label: "Entraxe des chevrons ou fermettes",
  unit: "cm",
  kind: "site_data",
  question: "Entraxe des chevrons (ou fermettes) ?",
  textLabels: ["entraxe"],
  default: { value: "60", source: F, verification: FOUNDER_DOC, version: 1, note: "entraxe courant en rénovation" },
  choices: [
    { label: "45 cm", value: "45" },
    { label: "60 cm", value: "60" },
    { label: "90 cm (fermettes)", value: "90" },
  ],
};
// Jamais « quelle quantité ? » : si le devis ne donne pas la surface, une question courte à boutons (« autre » = saisie).
/**
 * LA SURFACE DU TOIT D'APRÈS LE SOL (Greg, 25 décembre 2026 : « si l'artisan donne une surface au sol, Mobiiz demande la longueur du
 * rampant, jamais la pente ») : surface = longueur du toit × rampant × pans. Demandés seulement quand des m² au sol sont dits.
 */
const SURFACE_AU_SOL_PARAM: ParamDef = { key: "surface_au_sol", label: "Surface au sol", unit: "m2", kind: "site_data", question: "Surface au sol ?", neverAsk: true };
const LONGUEUR_TOIT_PARAM: ParamDef = { key: "longueur_toit", label: "Longueur du toit", unit: "m", kind: "site_data", question: "Longueur du toit (à l'égout) ?" };
const PANS_TOIT_PARAM: ParamDef = {
  key: "pans_du_toit", label: "Pans du toit", unit: "u", kind: "site_data", question: "Combien de pans ?",
  choices: [{ label: "Un pan", value: "1" }, { label: "Deux pans", value: "2" }],
};
/** Le rampant et la longueur d'égout en tout (longueur × pans), posés par le code quand le toit est dit par ses côtés (`geometrie-du-toit`). */
const ECRAN_RAMPANT_PARAM: ParamDef = { key: "ecran_rampant", label: "Rampant (lés d'écran)", unit: "m", kind: "site_data", question: "Longueur du rampant ?", neverAsk: true, default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "toit dit par sa surface", sur: true } };
const ECRAN_LONGUEUR_PARAM: ParamDef = { key: "ecran_longueur", label: "Longueur d'égout en tout (lés d'écran)", unit: "m", kind: "site_data", question: "Longueur du toit ?", neverAsk: true, default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "toit dit par sa surface", sur: true } };
const D_APRES_LE_SOL = [SURFACE_AU_SOL_PARAM, LONGUEUR_TOIT_PARAM, PANS_TOIT_PARAM, ECRAN_RAMPANT_PARAM, ECRAN_LONGUEUR_PARAM];
const SURFACE_PARAM: ParamDef = {
  key: "surface",
  label: "Surface de toiture",
  unit: "m2",
  kind: "site_data",
  question: "Surface du toit ?",
  fromLineQuantity: true,
  default: { source: F, verification: FOUNDER_DOC, version: 1, whenGiven: { param: "surface_au_sol", formula: "longueur_rampant * longueur_toit * pans_du_toit", note: "longueur du toit × rampant × pans" } },
  choices: [
    { label: "50 m²", value: "50" },
    { label: "100 m²", value: "100" },
    { label: "150 m²", value: "150" },
    { label: "200 m²", value: "200" },
  ],
};
const USUAL_LITEAU_TUILE = { text: "Liteaux 27×40 pour la tuile (section courante).", source: F, productShort: "Liteaux 27×40", productId: "liteau-sapin-27x40" };
// Faux couvreur G2-r12 : le négoce lisait « Liteaux 27×40 » pour des contre-liteaux.
const USUAL_CONTRE_LITEAU = { text: "Contre-liteaux 27×40 sur chevrons (section courante).", source: F, productShort: "Contre-liteaux 27×40", productId: "liteau-sapin-27x40" };
const USUAL_ECRAN = { text: "Écran HPV courant en rouleau de 1,5 × 50 m (75 m²).", source: F, productId: "ecran-hpv-standard" };
// m² d'écran = surface × 1,10, toujours (la règle du fondateur ; RÈGLE CHANGÉE, Greg, 25 décembre 2026 : avant, × 1,20 quand la
// pente était de 30 % et moins ; Mobiiz ne regarde plus la pente).
const ECRAN_CONSTANTS = {
  coef_ecran: condition("1.10", "u", F, FOUNDER_DOC, "Écran : la surface du toit + 10 % (règle du fondateur : recouvrement des lés, abouts et faîtage)."),
  largeur_le_ecran: condition("1.5", "m", "soprema-sop-ecran-hpv-r2", FOUNDER_CHECKED, "Lé de 1,5 m (fiche Soprema)."),
  // RÈGLE CHANGÉE (Greg, 28 décembre 2026, examen final : « par rouleaux entiers, en arrondissant au-dessus, 4 rouleaux au test 2 ») :
  // quand la longueur du toit et le rampant sont connus, l'écran se compte par lés entiers (1,40 m utile), plus à la surface + 10 %.
  recouvrement_le_ecran: condition("0.10", "m", "soprema-sop-ecran-hpv-r2", FOUNDER_DOC, "Recouvrement de 10 cm entre lés (valeur du vérificateur de l'examen final, validée par Greg le 28 décembre 2026 ; à recouper sur la fiche du fabricant)."),
};
/** Adhésif d'écran : une bande par jonction de lés, m² d'écran ÷ largeur du lé (1,5 m, fiche Soprema). */
const ADHESIF_ECRAN_NEED = {
  id: "adhesif-ecran",
  slot: "adhesif_ecran",
  formula: "surface_couverte * regle.coef_ecran / regle.largeur_le_ecran",
  unit: "ml",
  core: false,
  precision: "une bande par jonction de lés de 1,5 m",
  exclusions: "Hors raccords autour des sorties et fenêtres.",
  source: "adhesif-ecran-60x25",
  verification: FICHES_RELEVEES_14_DEC,
  version: 1,
};
const ECRAN_FORMULA = "si(ecran_rampant / regle.largeur_le_ecran > 0, arrondi_sup(ecran_rampant / (regle.largeur_le_ecran - regle.recouvrement_le_ecran)) * ecran_longueur * regle.largeur_le_ecran, surface_couverte * regle.coef_ecran)";
// Le comptoir sert l'écran en rouleaux entiers (§40, test du fournisseur) ; les m² à couvrir se disent sur la ligne.

/** Formats d'ardoise naturelle (hauteur × largeur, cm) du tableau du référentiel du fondateur (§3). */
const SLATE_FORMATS: [number, number][] = [[40, 25], [40, 22], [35, 25], [35, 22], [33, 23], [32, 22], [30, 22], [30, 20], [30, 18]];
function slate(h: number, l: number): Product {
  return {
    id: `ardoise-${h}x${l}`,
    family: "roof_slate",
    label: `Ardoise ${h} × ${l} cm`,
    shortLabel: `Ardoises ${h}×${l}`,
    aliases: [`${h}x${l}`, `${h} x ${l}`, `${h}*${l}`, `${h}/${l}`, `${h}-${l}`, `${h} × ${l}`, `${h}×${l}`],
    generic: true,
    attributes: {
      longueur: spec((h / 100).toFixed(2), "m", "format-ardoise", FOUNDER_VALIDATED),
      largeur: spec((l / 100).toFixed(2), "m", "format-ardoise", FOUNDER_VALIDATED),
    },
    sellingUnits: [{ id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true }],
  };
}

/**
 * SUGGESTION « SORTIE DE VENTILATION » (Greg, 21 novembre 2026, soir). « Sur toute réfection de toiture (ardoise, tuile,
 * zinc…), si le devis n'en parle pas, propose en Suggestions : Sortie de ventilation (VMC, extraction d'air). Le même mot
 * partout pour l'artisan ; l'article commandé s'adapte au matériau. » Une case de l'étape « Suggestions », jamais d'office ;
 * pas proposée quand le devis écrit déjà une sortie de toit. Cochée : une pièce, modifiable.
 */
const SORTIE_VENTILATION_LABEL = "Sortie de ventilation (VMC, extraction d'air)";
const SORTIE_VENTILATION_PAR_COUVERTURE: Record<string, string> = {
  "couverture-tuiles-emboitement": "sortie-ventilation-tuile",
  "couverture-tuiles-canal": "sortie-ventilation-tuile",
  "couverture-ardoises-crochet": "sortie-ventilation-ardoise",
  "couverture-ardoises-fibres-ciment": "sortie-ventilation-ardoise",
  "couverture-zinc-tasseaux": "sortie-ventilation-zinc",
  "couverture-zinc-joint-debout": "sortie-ventilation-zinc",
  "couverture-bac-acier": "sortie-ventilation-bac-acier",
};
function avecSortieDeVentilation(works: Referential["workItems"]): Referential["workItems"] {
  return works.map((w) => {
    const productId = SORTIE_VENTILATION_PAR_COUVERTURE[w.id];
    if (!productId) return w;
    return {
      ...w,
      slots: [
        ...w.slots,
        { key: "sortie_ventilation", family: "outlet_vent", label: "Sortie de ventilation", keywords: ["ventilation", "vmc", "extraction"], usual: { text: "Une sortie de ventilation adaptée à la couverture.", source: F, productId }, suggested: { label: SORTIE_VENTILATION_LABEL, unlessWorks: ["sortie-de-toit"], onlyOnMeasuredWork: true } },
      ],
      needs: [
        ...w.needs,
        {
          id: "sortie-ventilation",
          slot: "sortie_ventilation",
          // Une pièce quand la case est cochée ; le nombre se corrige d'un toucher.
          formula: "1",
          unit: "u",
          core: true,
          exclusions: "Une sortie de ventilation, seulement si la case « Suggestions » est cochée ; le nombre se corrige d'un toucher.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    };
  });
}
export const ROOFING_REFERENTIAL: Referential = {
  id: "roofing",
  version: "roofing-2027.01.02-128",
  writtenOnly: true,
  // §49.9 : une unité h, fft ou jour n'est jamais une fourniture (la même liste que la lecture du code).
  withoutSupplyUnits: [...WITHOUT_SUPPLY_UNITS],
  trade: "roofing",
  sources: [
    { id: "definition", kind: "definition", title: "Définition", retrievedAt: "2026-10-01" },
    {
      id: FICHE,
      kind: "baticlair_rule",
      title: "Fiche couverture Mobiiz (base de référence, constantes de calcul)",
      documentRef: "referentiels/couverture/fiche-couverture.json, constantes.json",
      retrievedAt: "2026-11-19",
      note: "Chaque constante renvoie aux chiffres confirmés de la recherche du 19/11/2026 qui la prouvent (règle du fondateur ou deux sources).",
    },
    {
      id: FICHE_PRODUITS,
      kind: "retailer",
      title: "Fiche couverture Mobiiz : données produit relevées chez les fabricants et les négoces",
      documentRef: "referentiels/couverture/fiche-couverture.json (sources de chaque chiffre)",
      retrievedAt: "2026-11-19",
      note: "Longueurs vendues et conditionnements confirmés par un fabricant et des négoces (bretons d'abord).",
    },
    {
      id: "edilians-canal",
      kind: "manufacturer",
      title: "Tuiles canal Poudenx (Edilians)",
      publisher: "Edilians",
      url: "https://edilians.com/media/wysiwyg/Encyclopedie/canal-tuiles-edilians.pdf",
      note: "Nombres au m² (couvert seul) et liteaux au m² par recouvrement, relevés par le fondateur (référentiel §35.3).",
      retrievedAt: "2026-10-04",
    },
    {
      id: "terreal-volnay-pv",
      kind: "manufacturer",
      title: "Fiche produit Volnay PV (Terreal, Wienerberger)",
      publisher: "Terreal",
      url: "https://www.wienerberger.fr/content/dam/wienerberger/france/marketing/documents-magazines/commercial/commercial-product-info-sheet/roof/terreal/FR_MKT_DOC_TRL_Fiche_Produit_Volnay_PV_001.pdf",
      note: "Fiche de mars 2025, relevée dans la base couverture (S84) : 10 tuiles au m², pureau 340 à 408 mm, largeur utile 251 mm. Fabricant seul ; contrôlé par le calcul 1 / (largeur utile × pureau).",
      retrievedAt: "2026-11-19",
    },
    {
      id: "edilians-hp10",
      kind: "manufacturer",
      title: "Documentation HP 10 Huguenot (Edilians)",
      publisher: "Edilians",
      url: "https://edilians.com/media/productattach/2/0/205_fag_hp_10_huguenot_19042024_bd.pdf",
      note: "Version du 19/04/2024, relue le 12/12/2026 : largeur utile ≈ 268 mm ; pureau 310 à 376 mm ; 9,9 à 12 tuiles au m² selon le recouvrement ; liteaux 3,22 / 2,91 / 2,66 ml au m² (pureau 310 / 343 / 376) ; faîtière 1/2 ronde et losangée 2,5 au ml, angulaire 3 au ml ; rive universelle 3 au ml ; chatière 50 cm² ; palette de 240.",
      retrievedAt: "2026-12-12",
    },
    {
      id: "edilians-romane-sans",
      kind: "manufacturer",
      title: "Documentation Romane Sans, réf. 110 (Edilians)",
      publisher: "Edilians",
      url: "https://cdn.chausson.fr/catalog-document/84edf372-474c-4efa-ae1e-d7caa1ad1372/110-fog-romane-sans-20012023-bd.pdf",
      note: "Document Edilians de décembre 2022 (fichier du 20/01/2023, diffusé par Chausson), relu le 12/12/2026 : largeur utile ≈ 209 mm ; pureau de 355 mm ; 13,2 à 13,8 tuiles au m² selon le recouvrement ; liteaux 2,82 ml au m² ; faîtière à bourrelet 2,5 au ml.",
      retrievedAt: "2026-12-12",
    },
    {
      id: "koramic-alegra-10",
      kind: "manufacturer",
      title: "Fiche technique Alegra 10 TE (Koramic, Wienerberger)",
      publisher: "Wienerberger",
      url: "https://www.wienerberger.be/content/dam/wienerberger/belgium/marketing/documents-magazines/commercial/Alegra%2010%20TE_FR.pdf",
      note: "Fiche Wienerberger (Belgique), relue le 12/12/2026 : largeur utile ± 254 mm ; distance de lattage ± 333 à 370 mm ; ± 10,6 à 11,8 pièces au m² (EN 1024).",
      retrievedAt: "2026-12-12",
    },
    {
      id: "edilians-plate-17x27",
      kind: "manufacturer",
      title: "Plate 17×27 Phalempin et Plate pressée 17×27 Ste Foy (Edilians)",
      publisher: "Edilians",
      url: "https://edilians.eu/media/productattach/5/0/500_plate-17x27_phalempin_23012023_bd.pdf",
      note: "Fiches Edilians (Plate 17×27 Phalempin, 23/01/2023 ; Plate pressée 17×27 Ste Foy), relues le 13/12/2026 par leurs reprises Batiproduits et Batiweb : 268 × 168 mm hors tout ; pureau 90, 95 ou 100 mm ; 59 à 65 tuiles au m² selon le recouvrement. Pose jointive : largeur utile = largeur (168 mm), contrôlé par 1 ÷ (0,168 × pureau) = 59,5 à 66,1.",
      retrievedAt: "2026-12-13",
    },
    {
      // Greg, 14 décembre 2026 : l'adhésif des jonctions de lés de l'écran, en Suggestion.
      id: "adhesif-ecran-60x25",
      kind: "manufacturer",
      title: "Fiches techniques ADHEO COVEO Universel HD et Noir UV HD (Edilians), adhésif 820315 (Ubbink)",
      publisher: "Edilians, Ubbink",
      url: "https://edilians.com/media/productattach/a/d/adheo_coveo_universel_hd_2017.pdf",
      retrievedAt: "2026-12-14",
      note: "Adhésif simple face pour les recouvrements des lés d'écran de sous-toiture, rouleau de 60 mm × 25 m (Edilians ADHEO COVEO ; Ubbink 820315, https://cdn-blob.ubbink.com/syncforce/f9dd9904-f325-4ce6-aee0-96c781496dce/F0014276_0001.pdf).",
    },
    {
      id: "soprema-sop-ecran-hpv-r2",
      kind: "manufacturer",
      title: "Fiche technique SOP'ÉCRAN HPV R2 (Soprema)",
      publisher: "Soprema",
      url: "https://www.bricoman.fr/pub/media/catalog/product/1/f/2/a/ecran_de_sous_toiture_et_pare_pluie_hpv_r_rouleau_de_l_x_l_m_sop_ecran_soprema_910070_techsheet.pdf",
      retrievedAt: "2026-10-01",
      note: "Fiche officielle Soprema diffusée par un distributeur ; à remplacer par l'adresse Soprema à réception du PDF.",
    },
    {
      id: "baticlair-geometrie-couverture",
      kind: "baticlair_rule",
      title: "Règle BatiClair : rangs au pureau, files de contre-liteaux par chevron, tuiles par m² couvert, surface d'écran avec recouvrements",
      retrievedAt: "2026-10-01",
      note: "Redonne le tableau Edilians « ml de liteaux par m² » et les 9,9 à 12 tuiles/m² (tests). Validée par le fondateur (couvreur) le 2026-10-02.",
    },
    {
      id: "baticlair-pratique-accessoires",
      kind: "baticlair_rule",
      title: "Règle de pratique BatiClair : faîtage, gouttière, descente",
      retrievedAt: "2026-10-01",
      note: "Closoir = longueur de faîtage, profil = longueur de gouttière, 1 naissance par descente, tubes = nombre × hauteur… Validée comme pratique métier par le fondateur (couvreur) le 2026-10-02 ; crochets de gouttière, coudes et colliers restent à sourcer.",
    },
    {
      id: "fondateur-pratique-2026-10-02",
      kind: "baticlair_rule",
      title: "Pratique déclarée par le fondateur (couvreur)",
      retrievedAt: "2026-10-02",
      note: "« Les liteaux pour ardoise, c'est souvent du 18/40 » : section par défaut quand le devis ne la précise pas, validée le 2026-10-02. Le devis l'emporte toujours.",
    },
    {
      id: "baticlair-geometrie-ardoise",
      kind: "baticlair_rule",
      title: "Règle BatiClair : ardoises au crochet (ardoises par m² couvert, un crochet par ardoise, une file de liteaux par rang)",
      retrievedAt: "2026-10-02",
      note: "Même géométrie que les tuiles (largeur × pureau) ; un crochet par ardoise. Validée par le fondateur (couvreur) le 2026-10-02.",
    },
    {
      id: "designation-liteau",
      kind: "definition",
      title: "Section nominale d'un liteau, écrite dans sa désignation commerciale (« 18 × 40 » = 18 mm × 40 mm)",
      retrievedAt: "2026-10-02",
    },
    {
      id: "format-ardoise",
      kind: "definition",
      title: "Format commercial d'une ardoise « L × l » (en cm), écrit dans le devis",
      retrievedAt: "2026-10-02",
      note: "Convention « longueur × largeur » (30×22 = 30 cm de long, 22 cm de large), confirmée par le fondateur le 2026-10-02.",
    },
    {
      id: "greg-calculateur-feuilles-2026-11-22",
      kind: "trade_practice",
      title: "Calculateur de feuilles de zinc (Greg, couvreur)",
      documentRef: "Message de Greg dans la conversation du banc du calcul, 2026-11-22",
      retrievedAt: "2026-11-22",
      note: "Feuilles 2 × 1 m. Par pièce : développé (20, 25, 33, 40 cm, autre) et longueur des pièces (1 m ou 2 m). Pièces = ml ÷ longueur, arrondi au-dessus ; bandes par feuille = 100 cm ÷ développé, arrondi en dessous ; feuilles = pièces ÷ bandes par feuille, arrondi au-dessus ; pièces de même longueur regroupées sur les mêmes feuilles ; pas de recouvrement ajouté. Exemple : 10 ml, pièces de 2 m, dév. 20 → 5 pièces, 5 bandes par feuille → 1 feuille.",
    },
    {
      id: "fondateur-reponses-2026-10-04",
      kind: "trade_practice",
      title: "Réponses du fondateur (couvreur) aux partiels du référentiel",
      documentRef: "Message du fondateur dans la conversation de travail, 2026-10-04 (réponses aux partiels : sortie de toit, bobineau, surlongueur, bâche)",
      retrievedAt: "2026-10-04",
      note: "Sortie de toit : une embase par sortie adaptée à la couverture (plomb pour ardoise et tuile, platine zinc soudée pour zinc), au diamètre du conduit, plus un chapeau ; collerette d'étanchéité seulement pour un conduit de fumée. Surlongueur de bobine 15 cm par bac. Bâche : fourniture. Bobineau : largeurs 500, 650, 1 000 mm, longueurs 17, 21, 31 m (40 m en 500), épaisseurs 0,65 (défaut), 0,70, 0,80.",
    },
    {
      id: RECH_ABERGEMENT,
      kind: "trade_practice",
      title: "Abergement de souche en zinc : minimums des règles de l'art (NF DTU 40.11, 40.21, 40.211, 40.41 ; guides du ministère de la Culture ; Le Plomb Français)",
      documentRef: "referentiels/couverture/recherche/abergement-cheminee-2026-11-23.md",
      retrievedAt: "2026-11-23",
      note: "Aucune source ne chiffre la consommation de zinc ni le développé complet d'une pièce. Devant L + 10 à 12 cm de chaque côté, relevé 90 mm min. ; derrière L + 12 à 15 cm de chaque côté, relevé 90 mm min. ; couloir latéral 10 cm min., relevé 9 cm ; noquets un tous les deux rangs. Développés déduits, à confirmer.",
    },
    {
      id: EDILIANS_ABERGEMENTS,
      kind: "manufacturer",
      title: "Edilians, « Abergements de cheminée, fixes et réglables » (fiche technique, 2024)",
      url: "https://edilians.eu/media/productattach/f/t/ft_-_abergements_-_cheminee.pdf",
      retrievedAt: "2027-01-01",
      note: "Abergements fixes, cotes extérieures du boisseau : 26 × 26, 30 × 30, 30 × 50, 35 × 35, 35 × 60, 38 × 38, 40 × 40, 40 × 60, 43 × 43, 45 × 45, 50 × 30, 60 × 35, 60 × 40 cm ; réglables : 30 à 60 cm et 60 à 110 cm. La fiche ne chiffre pas le zinc à plat. Déduit : avec les cotes de la recherche du 23 novembre 2026 (devant, derrière, deux côtés), la plus grande souche standard (60 × 40) demande environ 1 m² de zinc, soit une feuille de 2 × 1 m.",
    },
    {
      id: RECH_ACCESSOIRES_TUILES,
      kind: "manufacturer",
      title: "Chatières : section par modèle (Edilians, Monier, Koramic, Terreal) et section de ventilation à atteindre (NF DTU 40.11 §4.5.2, DTU 40.23 tableau 6, FFB, Ubbink)",
      documentRef: "referentiels/couverture/recherche/accessoires-tuiles.json",
      retrievedAt: "2026-11-20",
      note: "1/5000 de la surface projetée (comble perdu ou au-dessus d'un écran, 2 cm² par m²) ; 1/3000 sans écran (3,3 cm² par m²). HP 10 et PV 10 : 50 cm² ; Signy 33 ; Actua 26 ; Alpha 10 : 19 ; Romane Canal 18 ; Volnay PV (613 VPV) : 35 cm² avec grille (catalogue Terreal, DTA CSTB 5.1/17-2546_V3), recherche du 23/11/2026 (`recherche/chatiere-volnay-et-clous-2026-11-23.md`).",
    },
    {
      id: FAITAGE_VMZINC_333,
      kind: "manufacturer",
      title: "Bande de faîtage VMZINC : largeur 333 mm, longueur 1 ou 2 m, épaisseur 0,65 mm ; la même bande couvre l'arêtier",
      url: "https://www.batiproduits.com/fiche/produits/bandes-de-faitage-en-zinc-bandes-de-faitage-p68907858.html",
      retrievedAt: "2026-12-27",
    },
    {
      id: SOLIN_100,
      kind: "manufacturer",
      title: "Bande de solin à biseau zinc, développé 100 mm, 2 m, 0,65 mm (Rheinzink, VMZINC, Edilians) ; porte-solin avec pli zinc, développé 100, 2 m (LAHERA)",
      url: "https://www.pointp.fr/p/couverture/bande-solin-a-biseau-zinc-naturel-devt-100mm-epaiss-0-65-long-A1121817",
      retrievedAt: "2026-12-27",
    },
    {
      id: BANDE_COMPTOIR_333,
      kind: "manufacturer",
      title: "Bande de zinc du comptoir : développé 333 mm, 2 m, 0,65 mm (Rheinzink, fiche technique bande de doublis ; Edilians, bande doublis 333), trois bandes dans la largeur d'une feuille de 1 m",
      url: "https://cdn.chausson.fr/catalog-document/10e8e2d6-e81c-473d-82c7-87eefae6d9d9/fiche-technique-bande-doublis-rheinzink.pdf",
      retrievedAt: "2026-12-26",
    },
    {
      id: RECH_FIXATIONS,
      kind: "manufacturer",
      title: "Pointes de liteaux : une par croisement avec le chevron (NF DTU 40.11 §4.2.1.4, DTU 40.21, Koramic, guide du ministère de la Culture) ; pointes au kg (Alsafix, ArcelorMittal)",
      documentRef: "referentiels/couverture/recherche/fixations.json",
      retrievedAt: "2026-11-20",
    },
    {
      id: VELUX_RACCORDS,
      kind: "manufacturer",
      title: "Raccords d'étanchéité VELUX : EDW « Raccord simple pour tuiles - Pose standard » (tuiles jusqu'à 120 mm d'épaisseur), EDL « Raccord simple pour ardoises - Pose standard » (ardoises jusqu'à 8 mm), EKW et EKL « Raccord combinaison » pour tuiles et pour ardoises (JUMO côte à côte, DUO superposées)",
      publisher: "VELUX France",
      url: "https://documentation.velux.fr/produits/raccords-combinaisons-et-produits-dinstallation/",
      retrievedAt: "2026-12-07",
    },
    {
      id: VELUX_FAQ_RACCORDS,
      kind: "manufacturer",
      title: "FAQ VELUX « Raccords et habillage » et « Plans ardoises et zinc » : EDP pour tuile plate de pays (pose standard) ; sur zinc, « façonnage intégral », pose sur zinc à joint debout avec EDE comme modèle de façonnage, « penser à commander le jeu de profilés dormant ZWC » ; sur bac acier, trois voies : zinc façonné avec les profilés ZWC, costière du fabricant du bac, ou EDW au-delà de 27 % (15°) avec la notice complémentaire",
      publisher: "VELUX France",
      url: "https://tools.velux.fr/faq/categories/ed61fd3c-4c31-44f1-856e-f8abcc34a8e1",
      retrievedAt: "2026-12-07",
    },
    {
      id: VELUX_TAILLES,
      kind: "manufacturer",
      title: "Fenêtre de toit GGL VELUX, « Tailles disponibles » (grille des codes BK04 à UK10, en mm) ; anciens codes : brochure « Quand, comment et pourquoi remplacer votre ancienne fenêtre de toit VELUX ? » (304 et M04 → MK04…)",
      publisher: "VELUX France",
      url: "https://contenthub.velux.com/api/public/content/d98f2-6f25c-aa41c_downloadOriginal",
      documentRef: "Brochure remplacement VELUX France (anciens codes, adresse ci-dessus) ; fiche GGL triple vitrage, « Tailles disponibles », téléchargée depuis velux.fr (créée le 03/12/2026)",
      retrievedAt: "2026-12-07",
    },
    {
      id: SKILL_FONDATEUR,
      kind: "trade_practice",
      title: "Règles métier du fondateur (couvreur, 20-25 ans de terrain) : skill regles-metier, interview du 18/11/2026",
      documentRef: ".claude/skills/regles-metier/SKILL.md (§ Velux, § Oublis probables)",
      retrievedAt: "2026-11-18",
      note: "« En Suggestion : kit d'isolation (BDX), pare-vapeur (BBX), volet roulant, store, habillage intérieur. » Un par fenêtre de toit, à sa taille ; la collerette d'écran (BFX) ajoutée d'après le tarif Velux France 2024 (vendue à part du raccord), recherche du 20/11/2026.",
    },
    {
      id: "fondateur-reponses-2026-11-18",
      kind: "trade_practice",
      title: "Réponses du fondateur (couvreur) : couverture zinc à tasseaux",
      documentRef: "Message du fondateur dans la conversation de travail, 2026-11-18, après son devis D-2026-024",
      retrievedAt: "2026-11-18",
      note: "« En général : bobine de 65 cm de largeur, hauteur de tasseau 50 mm, entraxe 62, les pattes sont souvent faites avec des chutes de zinc (4 cm par 15 cm environ). Parfois les bacs sont faits dans des bobines de 50 cm de large. »",
    },
    {
      id: "vmzinc-tasseaux",
      kind: "manufacturer",
      title: "VMZINC, « Couverture à tasseaux », descriptif type (DTU 40.41)",
      publisher: "VMZINC",
      url: "https://www.vmzinc.com/getmedia/53fd3606-92a5-440e-9110-1377f96be36e/couv-tasseau-14-03-2022.doc",
      retrievedAt: "2026-11-18",
      note: "Largeur développée 650 mm : entraxe des tasseaux 630 mm (tasseaux de 40) ou 620 mm (tasseaux de 50) ; 500 mm : 480 ou 470 mm, imposée en région 3 site exposé et en région 4. Tasseaux de 40 mm si la projection horizontale du rampant est inférieure à 8 m, de 50 mm sinon. Reliefs latéraux 35 / 45 mm. Pattes à tasseaux en zinc de 40 mm de large, tous les 50 cm. Couvre-joints en éléments de 1 m, recouvrement de 50 mm au moins. Pointes Ø 3,4 ou vis Ø 4, longueur 70 mm (tasseaux de 40) ou 80 mm (tasseaux de 50).",
    },
    {
      id: "fondateur-reponses-2026-10-05",
      kind: "trade_practice",
      title: "Réponses du fondateur (couvreur) aux partiels du référentiel",
      documentRef: "Message du fondateur dans la conversation de travail, 2026-10-05 (descentes en longueurs, colliers, dauphin ; plomb et cuivre)",
      retrievedAt: "2026-10-05",
      note: "Descentes PVC et zinc en longueurs de 4 m (2 m si le devis le dit), 2 coudes par descente par défaut, colliers tous les 2 m, dauphin : question du comptoir. Plomb en rouleaux, largeur lue sinon 30 cm, épaisseur 1,5 mm par défaut. Cuivre : comme le zinc, avec ses propres largeurs.",
    },
    {
      id: "fondateur-referentiel-2026-10-03",
      kind: "trade_practice",
      title: "Référentiel quantitatif couverture (document du fondateur, couvreur)",
      documentRef: "Document « Référentiel quantitatif couverture-étanchéité », rédigé par le fondateur, 2026-10-03",
      retrievedAt: "2026-10-03",
      note: "Formules, tableau de recouvrement de l'ardoise (pente × zone), pertes, conditionnements courants, hypothèses par défaut. Les chiffres qu'il cite comme « valeurs courantes des DTU et fiches fabricants » restent à retrouver dans un document public : jusque-là, ils valent comme pratique validée par le fondateur (docs/ratios-a-valider.md).",
    },
    {
      id: "eternit-manuel-pose-ardoises",
      kind: "manufacturer",
      title: "Eternit, manuel de pose des ardoises fibres-ciment",
      publisher: "Eternit",
      url: "https://www.distriartisan.fr/media/wysiwyg/documents/FK_ardoises/Eternit_Manuel-de-pose-Ardoises.pdf",
      retrievedAt: "2026-12-13",
      note: "40×24 : de 24,6 à 29 ardoises au m² selon le recouvrement (70 à 120 mm), relevé par Greg le 13 décembre 2026 ; à 45°, recouvrement de 80 à 90 mm, environ 26 au m². Les deux bornes donnent la même largeur utile (240 + 6,3 mm de joint) : ardoises au m² = 1 ÷ [(longueur − recouvrement) ÷ 2 × (largeur + 6,3 mm)], appliqué aux autres formats (PDF non relu ici : le site refuse la lecture automatique).",
    },
    {
      id: "cedral-manuel-pose-ardoises",
      kind: "manufacturer",
      title: "Cedral (Etex), manuel de pose des ardoises fibres-ciment",
      publisher: "Cedral",
      url: "https://media.cedral.world/doc_1140309_fr/original/-293360529/cedral-ardoises-manuel-de-pose-pt.pdf?brand=cedral&market=fr",
      retrievedAt: "2026-12-13",
      note: "Pose en diagonale 40 × 40 losangée (§4.3 à §4.5, p. 57-58) : standard 10,20 au m², crochet 120 mm, liteaux 5,18 m/m² ; n°1 10,32 au m², crochet 130 mm, liteaux 5,26 m/m² ; n°5 11,20 au m², 2 clous et 1 crampon tempête ; recouvrement 84 mm (100 mm en n°5). Palette : 1 080 ardoises (§1.3).",
    },
    {
      id: "cupa-pureau-ardoises-m2",
      kind: "manufacturer",
      title: "Cupa Pizarras, FAQ « Pureau et nombre d'ardoises au m² »",
      publisher: "Cupa Pizarras",
      url: "https://www.cupapizarras.com/fr/centre-ressources/faqs/pureau-ardoises-au-m2/",
      retrievedAt: "2026-10-03",
      note: "Mise à jour septembre 2026 (référentiel du fondateur, §34) : ardoises/m² = 1 / [pureau × (largeur + Ø crochet)], Ø 1 mm, inox 2,7 mm en zone littorale.",
    },
    {
      id: "rheinzink-tasseau-pose-pliage",
      kind: "manufacturer",
      title: "RHEINZINK, « Tasseau, pose et pliage : schémas détaillés et cotés à usage professionnel »",
      publisher: "RHEINZINK",
      url: "https://www.rheinzink.fr/fileadmin/redaktion/RHEINZINK_FR/Downloads/Documents-Techniques/guides-de-pose-tasseau-pose-pliage-v09201-fr-fr.pdf",
      retrievedAt: "2026-11-20",
      note: "§1.6.4 : entraxe 620 mm (feuille 650, tasseau 50), 470 mm (500, 50). §1.6.5 : relevé du bac 45 mm contre un tasseau de 50, 90 mm contre un mur. §1.12.4 : couvre-joints de partie courante en éléments de 1 m au plus ; 1,50 m de tasseau au m² (650 / 50). §1.15 « Habillage de rive » : « rive droite avec tasseau de rive […] On pose ensuite un couvre-joint pour recouvrir le bac et l'habillage de la rive ».",
    },
    {
      id: "vmzinc-joint-debout-descriptif",
      kind: "manufacturer",
      title: "VMZINC, « Couverture à joint debout VMZINC® – Descriptif type » (14/03/2022)",
      publisher: "VMZINC",
      url: "https://vmzinc.com/getmedia/a54eb294-b172-4436-a195-fcf7dd0a7806/Couv-joint-debout-14-03-2022.doc",
      retrievedAt: "2026-12-05",
      note: "§ Support : sur voligeage bois compatible (sapin, épicéa, pin sylvestre, peuplier), pas de natte ; sur un support non compatible, « interposer une membrane Delta VMZINC® ». § Ventilation : toiture froide ventilée seulement ; entrée d'air par la bande d'égout ventilée, sortie au faîtage (faîtages ventilés VM 941 / 942 ou G3).",
    },
    {
      id: "vmzinc-delta-dit-520p23",
      kind: "manufacturer",
      title: "IETcc, « DIT 520p23 VM Delta » (évaluation technique de la natte structurée VMZINC)",
      publisher: "IETcc / VMZINC",
      url: "https://memoria.ietcc.csic.es/memoria2023/wp-content/uploads/2024/05/DIT-520p23-VM-Delta.pdf",
      retrievedAt: "2026-12-05",
      note: "§ 3.2 (p. 6) : rouleau de 2 × 20 m (40 m²) ; § 7.2.2 (p. 8) : recouvrement entre lés de 12 à 14 cm. Tableau 3 (p. 5) : bande d'égout et faîtages ventilés VM 941 / 942 / 943 en longueurs de 2 000 mm au plus.",
    },
    {
      id: "vmzinc-g3-pose",
      kind: "manufacturer",
      title: "VMZINC, « Standing seam G3 – Installation guide » (édition 2012)",
      publisher: "VMZINC",
      url: "https://camdocs.camden.gov.uk/CMWebDrawer/Record/9739986/file/document",
      retrievedAt: "2026-12-05",
      note: "p. 4 : bandes d'égout sur pattes tous les 500 mm, recouvrement de 50 mm entre bandes ; p. 5 : rive (« verge ») sur pattes, recouvrement de 50 mm entre éléments.",
    },
    {
      id: "rheinzink-joint-debout-guide",
      kind: "manufacturer",
      title: "RHEINZINK, « Standing Seam Technology – Installation Guideline » (2e édition, 2010)",
      publisher: "RHEINZINK",
      url: "https://www.urbanrealm.com/images/brochures/brochure_933.pdf",
      retrievedAt: "2026-12-05",
      note: "§ 3.1.3 (p. 30) : sur volige bois, pas de sous-couche ; sur contreplaqué ou panneaux, et en toiture non ventilée, natte structurée obligatoire. § 3.4.2 (p. 54-56) : profil de rive ; § 3.4.6.3 (p. 63) : bandes de 3 m au plus, recouvrement 3 à 5 cm.",
    },
    {
      id: "vmzinc-delta-guide",
      kind: "manufacturer",
      title: "VMZINC, « Toiture Delta VMZINC, guide de prescription et de pose », traitement des finitions",
      publisher: "VMZINC",
      url: "https://assets.fedrusinternational.be/gen/VMZINC/Documentation/France/Solutions%20couverture/Delta%20VMZINC/Guide%20Delta%20VMZINC%20FR.pdf",
      retrievedAt: "2026-11-20",
      note: "« Rives latérales, rive à tasseau : placer et fixer un tasseau bois […], réaliser une rive de couverture identique à celle d'une couverture à tasseaux » ; repères : 1 couvre-joint, 2 tasseau de rive, 3 patte à tasseau, 4 bande de rive.",
    },
    {
      id: "nedzink-cahier-technique",
      kind: "manufacturer",
      title: "NedZink, « Conseils de zinc, cahier technique » (techguide FR, novembre 2013)",
      publisher: "NedZink",
      url: "https://www.nedzink.com/wp-content/uploads/2019/07/13426-fr-v1-techn-advboek-volledig.pdf",
      retrievedAt: "2026-11-20",
      note: "« Rive : pour la finition latérale, le zinc du premier et du dernier bac est relevé contre un rebord en bois, par exemple un tasseau […] Le tasseau est recouvert d'un profil au choix. » Chapitre 6 : « bacs relevés de chaque côté et séparés par des tasseaux […] recouverts de couvre-joints ».",
    },
    {
      id: "vmzinc-joint-debout",
      kind: "manufacturer",
      title: "VMZINC / Umicore, « Joint debout, couverture froide ventilée, dossier technique » (DTU 40.41)",
      publisher: "VMZINC",
      url: "https://www.soluzinc.com/documents/1570113828_Dossier-technique-JDB.pdf",
      retrievedAt: "2026-10-03",
      note: "Référentiel du fondateur, §36 : poids posé 5,5 / 6 / 7 kg/m² (0,65 / 0,70 / 0,80), largeur 500 → entraxe 430, 650 → 580, pattes par m² selon le rampant (36.2).",
    },
    {
      id: "negoce-liteau-27x40",
      kind: "retailer",
      title: "Fiche article liteau sapin traité 27 × 40 (négoce)",
      documentRef: "Fiche article du négoce à fournir (longueur vendue, botte)",
      retrievedAt: "2026-10-01",
    },
  ],
  families: [
    {
      code: "ridge_tile",
      label: "Faîtière",
      needUnit: "u",
      attributes: [{ key: "pieces_par_ml", label: "Pièces au mètre", unit: "u/m" }, { key: "pieces_par_ml_hp10", label: "Pièces au mètre sur une tuile HP 10", unit: "u/m" }],
      keyAttributes: [],
      keywords: ["faitiere", "faitage"],
    },
    { code: "ridge_closure", label: "Closoir de faîtage", needUnit: "ml", attributes: [], keyAttributes: [], keywords: ["closoir"] },
    { code: "ridge_fixing", label: "Fixation de faîtière", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["fixation de faitiere", "agrafe de faitiere", "crochet de faitiere"] },
    { code: "ridge_end", label: "About de faîtage", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["about de faitage", "about"] },
    // Un faîtage EN ZINC est une bande, jamais des faîtières en terre cuite : le mot « zinc » le départage.
    { code: "zinc_ridge", label: "Faîtage zinc (bande)", needUnit: "ml", attributes: [], keyAttributes: [], keywords: ["faitage zinc", "faitage en zinc", "faitiere zinc", "faitiere en zinc", "bande de faitage zinc", "bande de faitage"] },
    { code: "zinc_clip", label: "Patte de fixation zinc", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["patte de fixation", "patte zinc"] },
    // §36.2 : les pattes se fixent à part (2 fixations par patte) ; le fournisseur sert les pointes séparément (§45.5).
    // Joint debout : pattes coulissantes et pattes fixes, deux articles distincts au comptoir (§45.5).
    { code: "seam_clip_sliding", label: "Patte coulissante de joint debout", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["patte coulissante", "pattes coulissantes"] },
    { code: "seam_clip_fixed", label: "Patte fixe de joint debout", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["patte fixe", "pattes fixes"] },
    // Bande d'égout à ourlet du joint debout (§7).
    { code: "eaves_strip", label: "Bande d'égout zinc", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["bande d'egout", "bande egout"] },
    // Joint debout (Greg, 5 décembre 2026) : la bande de rive et la natte, proposées en Suggestions. Sans mots-clés : une
    // ligne « bande de rive » du devis reste aux bandes zinc, pièce par pièce.
    { code: "verge_strip", label: "Bande de rive zinc", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "seam_underlay", label: "Natte structurée sous zinc", needUnit: "m2", attributes: [], keyAttributes: [] },
    // §45.8 : consommables SUGGÉRÉS (« On ajoute ? »), jamais ajoutés d'office : l'artisan répond oui ou non d'un tap.
    // Sans mots-clés : une ligne « mastic » du devis reste une ligne du devis, jamais rattachée à un ouvrage par eux.
    { code: "sealant", label: "Mastic, silicone", needUnit: "ml", attributes: [], keyAttributes: [], consumable: true },
    { code: "solder", label: "Étain à souder", needUnit: "kg", attributes: [], keyAttributes: [], consumable: true },
    { code: "flux", label: "Décapant zinc", needUnit: "u", attributes: [], keyAttributes: [], consumable: true },
    { code: "strip_screw", label: "Vis de bande", needUnit: "u", attributes: [], keyAttributes: [], consumable: true },
    { code: "clip_fixing", label: "Fixation de patte", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["pointe annelee", "pointes annelees", "vis de patte", "fixation de patte"], consumable: true },
    // Joint debout (§7, §36) : la ligne du devis est une SURFACE ; ce qui se commande, ce sont des bobines (au mètre linéaire) ou des bacs.
    { code: "standing_seam", label: "Couverture zinc joint debout", needUnit: "m2", attributes: [], keyAttributes: [], keywords: ["joint debout", "couverture zinc", "zinc a joint debout", "jdb"] },
    // Zinc à tasseaux (Greg, 18 novembre 2026 ; VMZINC) : la ligne du devis est une SURFACE ; ce qui se commande, c'est de la
    // bobine au mètre linéaire, et, quand le devis les écrit, les tasseaux de bois et les couvre-joints.
    { code: "batten_seam", label: "Couverture zinc à tasseaux", needUnit: "m2", attributes: [], keyAttributes: [], keywords: ["zinc a tasseaux", "couverture a tasseaux", "zinc sur tasseaux", "a tasseaux", "sur tasseaux"] },
    { code: "zinc_batten", label: "Tasseau bois pour couverture zinc", needUnit: "m", attributes: [], keyAttributes: [], keywords: ["tasseau trapezoidal", "tasseaux trapezoidaux", "tasseau zinc", "tasseaux bois"] },
    { code: "zinc_batten_fixing", label: "Fixation de tasseau (couverture zinc)", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["fixations des tasseaux", "fixation des tasseaux", "fixations de tasseaux", "vis de tasseaux", "pointes de tasseaux"] },
    { code: "batten_cap", label: "Couvre-joint zinc de tasseau", needUnit: "m", attributes: [], keyAttributes: [], keywords: ["couvre-joint de tasseau", "couvre-joints de tasseaux", "couvre joint tasseau"] },
    { code: "zinc_coil", label: "Bobine de zinc", needUnit: "m", attributes: [], keyAttributes: [], keywords: ["bobine de zinc", "bobine zinc", "zinc en bobine"] },
    { code: "zinc_panel", label: "Bac joint debout", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["bac joint debout", "bac zinc", "bacs zinc"] },
    // Bandes zinc au ml (§7, §36.4) : solin, rive, égout, ventilation, couvre-joint. Jamais commandées en « ml de zinc » nu.
    {
      code: "zinc_strip",
      label: "Bande zinc façonnée",
      needUnit: "u",
      attributes: [],
      keyAttributes: [],
      keywords: ["bande de ventilation", "bande zinc", "bande en zinc", "bande de solin", "bande solin", "bande de rive zinc", "bande de rive en zinc", "bande d'egout", "bande egout", "couvre-joint zinc", "bavette zinc", "habillage de rive en zinc", "habillage de rive zinc", "rive zinc", "rive en zinc",
        // Greg, 12 décembre 2026 (dictée zinc Z-Greg-1) : un solin et un habillage de bandeau en zinc sont des bandes zinc.
        "solin zinc", "solin en zinc", "habillage bandeau", "habillage de bandeau", "habillage du bandeau", "habillage zinc", "habillage en zinc", "habillage de rive"],
    },
    { code: "zinc_sheet", label: "Feuille de zinc", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["feuille de zinc", "feuille zinc"] },
    { code: "zinc_narrow_coil", label: "Bobineau de zinc", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["bobineau"] },
    // Référentiel du fondateur : « "chéneau" = encaissé, pas une gouttière ». En zinc seulement : un chéneau en membrane
    // (EPDM, PVC, DE00000071) n'est pas cet ouvrage.
    { code: "box_gutter", label: "Chéneau encaissé", needUnit: "m", attributes: [], keyAttributes: [], keywords: ["cheneau encaisse", "cheneau zinc", "cheneau en zinc"] },
    // Le mortier du solin (« bande porte-solin zinc et mortier ciment », D-2026-020) : jamais supprimé ; mortier d'étanchéité en sacs de 25 kg (§49.7).
    { code: "solin_mortar", label: "Mortier de solin", needUnit: "kg", attributes: [], keyAttributes: [], keywords: ["mortier"] },
    { code: "ridge_mortar", label: "Mortier de faîtage", needUnit: "kg", attributes: [], keyAttributes: [], keywords: ["mortier de faitage"] },
    { code: "solin_support", label: "Bande porte-solin", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["porte-solin", "porte solin"] },
    // Abergement (entourage de cheminée) : un ouvrage compté, converti en bandes zinc façonnées ou en bobine (§7 « Abergement de cheminée »).
    { code: "chimney_flashing", label: "Abergement de cheminée", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["abergement", "entourage de cheminee", "entourage cheminee", "solin de cheminee", "habillage de cheminee"] },
    { code: "sheathing", label: "Volige", needUnit: "m2", attributes: [], keyAttributes: [], keywords: ["volige", "voligeage", "planche de volige", "osb", "panneau osb", "panneaux osb", "contreplaque", "ctbx"] },
    { code: "verge_tile", label: "Tuile de rive", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["tuile de rive", "rive"] },
    { code: "gutter", label: "Gouttière (profil)", needUnit: "ml", attributes: [], keyAttributes: [], keywords: ["gouttiere"] },
    // §15 : la gouttière PVC ou aluminium précise « gouttière » (le mot de la matière, n'importe où dans la ligne).
    { code: "gutter_plastic", label: "Gouttière PVC ou aluminium", needUnit: "ml", attributes: [], keyAttributes: [], refines: "gutter", keywords: ["pvc", "alu", "aluminium"] },
    { code: "gutter_joint", label: "Jonction de gouttière", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "gutter_end", label: "Talon de gouttière", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "gutter_angle", label: "Angle de gouttière", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "gutter_expansion", label: "Joint de dilatation de gouttière", needUnit: "u", attributes: [], keyAttributes: [] },
    {
      code: "gutter_hook",
      label: "Crochet de gouttière",
      needUnit: "u",
      attributes: [{ key: "espacement_max", label: "Espacement maximal", unit: "m" }],
      keyAttributes: [],
      keywords: ["crochet de gouttiere"],
    },
    { code: "gutter_outlet", label: "Naissance", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["naissance"] },
    { code: "downpipe", label: "Tube de descente", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["descente", "tuyau de descente", "dep", "desc ep", "descente ep"] }, // « DEP », « desc. EP » : les abréviations des couvreurs (banc du calcul, C07, C15)
    { code: "downpipe_shoe", label: "Dauphin", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["dauphin", "dauphins"] },
    // Greg, 12 décembre 2026 : « jambon » = la cuvette (boîte à eau) qui reçoit l'eau en tête de descente ; jamais un dauphin.
    { code: "downpipe_hopper", label: "Cuvette de descente (jambon)", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["jambon", "jambons", "cuvette", "cuvettes", "boite a eau", "boites a eau"] },
    { code: "downpipe_elbow", label: "Coude de descente", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["coude"] },
    {
      code: "downpipe_clamp",
      label: "Collier de descente",
      needUnit: "u",
      attributes: [{ key: "espacement_max", label: "Espacement maximal", unit: "m" }],
      keyAttributes: [],
      keywords: ["collier"],
    },
    {
      code: "roof_tile",
      label: "Tuile",
      needUnit: "u",
      attributes: [
        { key: "largeur_utile", label: "Largeur utile", unit: "m" },
        { key: "pureau_min", label: "Pureau minimal", unit: "m" },
        { key: "pureau_max", label: "Pureau maximal", unit: "m" },
        { key: "section_chatiere", label: "Section de la chatière du modèle", unit: "cm2" },
      ],
      keyAttributes: ["largeur_utile"],
      keywords: ["tuile"],
    },
    // Tuile canal (§35.3, DTU 40.22) : couvert + courant, nombre au m² selon le recouvrement. « Romane canal » reste
    // une tuile à emboîtement grand moule (§5) : seuls les mots ci-dessous désignent une vraie tuile canal.
    // Les deux articles d'une tuile canal au comptoir : le courant et le couvert (Greg, 21 novembre 2026).
    { code: "roof_tile_canal_part", label: "Tuile canal, courant ou couvert", needUnit: "u", attributes: [], keyAttributes: [] },
    {
      code: "roof_tile_canal",
      label: "Tuile canal",
      needUnit: "u",
      refines: "roof_tile",
      attributes: [
        { key: "nb_r140", label: "Tuiles couvert au m² à R 140", unit: "u/m2" },
        { key: "nb_r150", label: "Tuiles couvert au m² à R 150", unit: "u/m2" },
        { key: "nb_r160", label: "Tuiles couvert au m² à R 160", unit: "u/m2" },
        { key: "nb_r170", label: "Tuiles couvert au m² à R 170", unit: "u/m2" },
        { key: "lit_r140", label: "Liteaux au m² à R 140", unit: "m/m2" },
        { key: "lit_r150", label: "Liteaux au m² à R 150", unit: "m/m2" },
        { key: "lit_r160", label: "Liteaux au m² à R 160", unit: "m/m2" },
        { key: "lit_r170", label: "Liteaux au m² à R 170", unit: "m/m2" },
      ],
      keyAttributes: [],
      keywords: ["tuile canal", "tuiles canal", "canal gironde", "canal charentaise", "canal lyonnaise", "canal 50"],
    },
    {
      code: "batten",
      label: "Liteau et contre-liteau",
      needUnit: "ml",
      attributes: [
        { key: "epaisseur", label: "Épaisseur", unit: "mm" },
        { key: "largeur", label: "Largeur", unit: "mm" },
      ],
      keyAttributes: ["epaisseur", "largeur"],
      keywords: ["liteau", "latte", "lattage", "contre latte", "contre lattage", "contre liteau"],
    },
    {
      code: "underlay",
      label: "Écran sous-toiture / pare-pluie",
      needUnit: "m2",
      attributes: [
        { key: "largeur_rouleau", label: "Largeur du rouleau", unit: "m" },
        { key: "longueur_rouleau", label: "Longueur du rouleau", unit: "m" },
      ],
      keyAttributes: ["largeur_rouleau"],
      keywords: ["ecran", "pare pluie", "membrane respirante", "membrane sous toiture", "sous toiture"],
    },
    {
      code: "roof_slate",
      label: "Ardoise",
      needUnit: "u",
      attributes: [
        { key: "largeur", label: "Largeur", unit: "m" },
        { key: "longueur", label: "Longueur", unit: "m" },
      ],
      keyAttributes: ["largeur", "longueur"],
      keywords: ["ardoise"],
    },
    // Greg, 21 novembre 2026 (soir) : « Remaniage : aucune ardoise d'office. » Les ardoises d'un remaniage sont celles que
    // l'artisan dit ; aucune marge (ce qu'il dit est ce qu'il commande).
    // Greg, 13 décembre 2026 : « X ml de reprise du rang d'égout » = 2 rangs d'ardoises (doublis + premier rang).
    { code: "roof_slate_eaves", label: "Rang d'égout en ardoises", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["rang d egout", "rang d'egout", "rang d'égout", "rangs d egout", "rangs d'egout", "rangs d'égout", "doublis"] },
    { code: "roof_slate_rework", label: "Ardoises de remaniage", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["remaniage", "remaniage ardoise", "remaniage ardoises", "remaniage d'ardoise", "remaniage d'ardoises", "remaniement"] },
    // §4 : l'ardoise fibres-ciment précise « ardoise » ; même calcul, ses formats, ses clous et ses crochets d'antivent.
    {
      code: "roof_slate_fc",
      label: "Ardoise fibres-ciment",
      needUnit: "u",
      refines: "roof_slate",
      attributes: [
        { key: "largeur", label: "Largeur", unit: "m" },
        { key: "longueur", label: "Longueur", unit: "m" },
        { key: "ardoises_par_m2", label: "Ardoises au m²", unit: "u/m2" },
        { key: "liteaux_par_m2", label: "Liteaux au m²", unit: "m/m2" },
        { key: "ardoises_par_m2_min", label: "Ardoises au m², fourchette basse", unit: "u/m2" },
        { key: "ardoises_par_m2_max", label: "Ardoises au m², fourchette haute", unit: "u/m2" },
      ],
      keyAttributes: ["largeur", "longueur"],
      keywords: ["fibres ciment", "fibre ciment", "fibres-ciment", "fibre-ciment", "fibrociment", "fibro", "fibro ciment", "fibro-ciment", "artificielle", "artificielles", "eternit"],
    },
    { code: "slate_nail", label: "Clou d'ardoise", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "slate_wind_hook", label: "Crochet d'antivent", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "slate_hook", label: "Crochet d'ardoise", needUnit: "u", attributes: [], keyAttributes: [], keywords: [
        "crochet d ardoise",
        "crochet ardoise",
        "crochet pour ardoise",
        // « Crochet inox ardoise 100 mm » : la matière s'intercale, c'est toujours un crochet.
        "crochet inox ardoise",
        "crochet cuivre ardoise",
        "crochet galva ardoise",
        "crochet galvanise ardoise",
        "crochet teinte ardoise",
      ],
    },    // Greg, 22 novembre 2026 : le crochet à pointe, une autre pièce au comptoir (boîtes de 700).
    { code: "slate_hook_pointe", label: "Crochet d'ardoise à pointe", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["crochet a pointe", "crochets a pointe", "crochet pointe", "crochets pointe"] },

    // Familles de VOCABULAIRE seulement (aucun produit ni règle encore) : elles évitent qu'une
    // « tuile chatière » ou un « solin adapté à la tuile HP10 » soit pris pour une tuile.
    { code: "vent_tile", label: "Tuile chatière", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["chatiere", "tuile chatiere", "tuile de ventilation"] },
    // Sortie de toit : un ouvrage compté (réponse du fondateur, 2026-10-04) ; la ligne du devis en est la mesure.
    { code: "outlet_vent", label: "Sortie de ventilation", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["sortie de ventilation"] },
    { code: "outlet_tile", label: "Tuile à douille", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["tuile a douille"] },
    { code: "outlet_lantern", label: "Lanterne", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["lanterne"] },
    { code: "roof_outlet", label: "Sortie de toit", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["sortie de toit"] },
    { code: "outlet_base", label: "Embase de sortie de toit (plomb)", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "outlet_plate", label: "Platine zinc de sortie de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "outlet_cap", label: "Chapeau de sortie de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "outlet_collar", label: "Collerette d'étanchéité de conduit de fumée", needUnit: "u", attributes: [], keyAttributes: [] },
    // §5 : « Arêtier (même pièce que faîtière en général) : ml arêtier / 0,35 ≈ 2,9 pièces/ml » ; en zinc, une bande (§3).
    // §14 : sécurité définitive et accès ; reconnus, ils partent tels que le devis les écrit (modèle, norme, longueur).
    {
      code: "roof_safety",
      label: "Sécurité et accès (crochets de sécurité, échelle de toit, ligne de vie)",
      needUnit: "u",
      attributes: [],
      keyAttributes: [],
      keywords: [
        "crochet de securite",
        "crochets de securite",
        "crochet de service",
        "crochets de service",
        "crochet d'echelle",
        "crochets d'echelle",
        "echelle de toit",
        "echelles de toit",
        "echelle de couvreur",
        "ligne de vie",
        "lignes de vie",
        "point d'ancrage",
        "points d'ancrage",
        "garde corps",
        "garde-corps",
        "passerelle",
        "chemin de circulation",
      ],
    },
    // §18 : un couvreur sans certification SS3 ne retire pas l'amiante ; le poste part tel qu'écrit, chiffré par un tiers,
    // et l'artisan est averti. Il l'emporte sur toute autre famille de la ligne (« plaques fibres-ciment amiantées »).
    {
      code: "asbestos_removal",
      label: "Désamiantage",
      needUnit: "u",
      attributes: [],
      keyAttributes: [],
      keywords: ["desamiantage", "amiante", "amiantee", "amiantees", "amiante ciment", "amiante-ciment"],
      dominant: true,
      warning:
        "Amiante : le retrait se fait par une entreprise certifiée (SS3), après un repérage avant travaux et un plan de retrait déclaré un mois avant le chantier. BatiClair ne compte aucun matériau pour ce poste : il part tel qu'écrit (§18).",
    },
    // §12 : plomb en bande (bavettes, solins), commandé en rouleaux ; cuivre en bande, comme le zinc.
    { code: "lead_strip", label: "Bande de plomb", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["plomb", "bande de plomb", "bandes de plomb", "bavette plomb", "solin plomb"] },
    { code: "copper_strip", label: "Bande cuivre", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["cuivre", "bande cuivre", "bandes cuivre", "bande de cuivre", "solin cuivre", "couvertine cuivre"] },
    { code: "copper_sheet", label: "Feuille de cuivre", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "copper_coil", label: "Bobine de cuivre", needUnit: "m", attributes: [], keyAttributes: [] },
    // §8 : bac acier, commandé en plaques à longueur (jamais en m²), vis, closoirs, faîtière.
    {
      code: "steel_tray",
      label: "Couverture bac acier",
      needUnit: "m2",
      attributes: [],
      keyAttributes: [],
      // « couv. BA 63/100 », « faîtière BA » : l'abréviation des couvreurs (banc du calcul, C07, 21 novembre 2026).
      keywords: ["bac acier", "bacs acier", "bacs aciers", "tole nervuree", "toles nervurees", "panneau sandwich", "panneaux sandwich", "bac sec", "couverture acier", "ba", "couv ba"],
    },
    { code: "steel_sheet", label: "Plaque bac acier", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "steel_screw", label: "Vis de bac acier", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "steel_closure", label: "Closoir de bac acier", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "steel_ridge", label: "Faîtière de bac acier", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "hip", label: "Arêtier", needUnit: "u", attributes: [{ key: "pieces_par_ml", label: "Pièces au mètre", unit: "u/m" }], keyAttributes: [], keywords: ["aretier", "aretiers", "aretiere", "aretieres"] },
    // §3 : « Arêtier ou faîtage en zinc : bande zinc dév. 25 à 33 cm, longueurs 3 m ». Un article à part de la bande de faîtage.
    { code: "hip_closure", label: "Closoir d'arêtier", needUnit: "ml", attributes: [], keyAttributes: [] },
    { code: "hip_fixing", label: "Crochet d'arêtier", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "hip_end", label: "About d'arêtier", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "hip_strip", label: "Arêtier zinc (bande)", needUnit: "ml", attributes: [], keyAttributes: [] },
    // §7, §25.2 : noue zinc, commandée façonnée (longueurs de 2 m) ou façonnée sur place (feuilles, bobineau).
    { code: "valley", label: "Noue", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["noue", "noues"] },
    { code: "flashing", label: "Solin, abergement", needUnit: "ml", attributes: [], keyAttributes: [], keywords: ["solin", "abergement"] },
    // §11 : la fenêtre se commande telle que le devis l'écrit ; sans sa taille, le comptoir la demande (réponse en précision).
    {
      code: "roof_window",
      label: "Fenêtre de toit",
      needUnit: "u",
      attributes: [],
      keyAttributes: [],
      keywords: ["fenetre de toit", "fenetres de toit", "velux", "chassis de toit", "fenetre de toiture", "fenetres de toiture", "integra"],
      ask: {
        question: "Fenêtre de toit : quelle taille ?",
        hint: "La référence du fabricant (MK04, SK06…) ou la taille en cm.",
        choices: [
          { label: "55 × 78", value: "55 × 78" },
          { label: "78 × 98", value: "78 × 98" },
          { label: "78 × 118", value: "78 × 118" },
          { label: "114 × 118", value: "114 × 118" },
        ],
        answered: "\\b\\d{2,3} ?[x×*] ?\\d{2,3}\\b|\\b[a-z]k ?\\d{2}\\b",
      },
    },
    // §11 : « Raccord d'étanchéité : 1 par fenêtre ; type tuile (ondulée, pureau > 45 mm), ardoise ou matériau plat ».
    { code: "roof_window_insulation", label: "Kit d'isolation de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "roof_window_vapour", label: "Pare-vapeur de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "roof_window_collar", label: "Collerette d'écran de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "roof_window_shutter", label: "Volet roulant de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "roof_window_blind", label: "Store de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "roof_window_lining", label: "Habillage intérieur de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "batten_nail", label: "Pointes de liteaux", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "underlay_tape", label: "Adhésif d'écran sous-toiture", needUnit: "ml", attributes: [], keyAttributes: [], keywords: ["adhesif", "scotch", "bande adhesive"] },
    { code: "tile_clip", label: "Crochet de fixation de tuile", needUnit: "u", attributes: [], keyAttributes: [] },
    { code: "roof_window_flashing", label: "Raccord d'étanchéité de fenêtre de toit", needUnit: "u", attributes: [], keyAttributes: [], keywords: ["raccord d'etancheite", "raccord etancheite"] },
  ],
  products: [
    {
      id: "edilians-hp10-huguenot",
      family: "roof_tile",
      label: "Tuile terre cuite HP 10 Huguenot, réf. 205 (Edilians)",
      shortLabel: "Tuiles HP10",
      manufacturer: "Edilians",
      aliases: ["hp10", "hp 10", "hp10 huguenot", "hp 10 huguenot"],
      attributes: {
        largeur_utile: spec("0.268", "m", "edilians-hp10", FOUNDER_CHECKED, "≈ 268 mm selon la documentation."),
        pureau_min: spec("0.310", "m", "edilians-hp10", FOUNDER_CHECKED),
        pureau_max: spec("0.376", "m", "edilians-hp10", FOUNDER_CHECKED),
        // A-INTEGRER §1 : chatière HP 10 réf. 205.20, 50 cm² (fiche Edilians, `recherche/accessoires-tuiles.json`).
        section_chatiere: spec("50", "cm2", RECH_ACCESSOIRES_TUILES, ACCESSOIRES_TUILES_VERIFIE, "Chatière 205.20 : 50 cm² (Edilians)."),
      },
      sellingUnits: [
        { id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true },
        { id: "palette", label: { one: "palette", many: "palettes" }, contains: packaging("240", "u", "edilians-hp10", FOUNDER_CHECKED) },
      ],
    },
    {
      id: "liteau-sapin-27x40",
      family: "batten",
      label: "Liteau sapin traité 27 × 40 mm",
      shortLabel: "Liteaux 27×40",
      aliases: ["27x40", "27 x 40", "27*40", "27 40"],
      generic: true,
      attributes: {
        epaisseur: spec("27", "mm", "negoce-liteau-27x40", DRAFT, "Section nominale (désignation commerciale)."),
        largeur: spec("40", "mm", "negoce-liteau-27x40", DRAFT, "Section nominale (désignation commerciale)."),
      },
      sellingUnits: BATTEN_UNITS,
    },
    {
      id: "liteau-sapin-18x40",
      family: "batten",
      label: "Liteau 18 × 40 mm",
      shortLabel: "Liteaux 18×40",
      aliases: ["18x40", "18 x 40", "18*40", "18 40", "18/40"],
      generic: true,
      attributes: {
        epaisseur: spec("18", "mm", "designation-liteau", FOUNDER_VALIDATED, "Section nominale (désignation commerciale)."),
        largeur: spec("40", "mm", "designation-liteau", FOUNDER_VALIDATED, "Section nominale (désignation commerciale)."),
      },
      sellingUnits: BATTEN_UNITS,
    },
    // Formats d'ardoise naturelle du référentiel (§3, tableau par format). Les petits formats (27, 25, 22 cm)
    // n'y sont pas : leur recouvrement de référence est plus faible que celui du tableau pente × zone.
    ...SLATE_FORMATS.map(([h, l]) => slate(h, l)),
    {
      id: "soprema-sop-ecran-hpv-r2-150x50",
      family: "underlay",
      label: "SOP'ÉCRAN HPV R2, rouleau 1,50 × 50 m (Soprema)",
      shortLabel: "Écran HPV Soprema R2, rouleau 1,50 × 50 m",
      manufacturer: "Soprema",
      // Uniquement des appellations de MARQUE : « écran HPV » ou « membrane respirante » désignent la famille,
      // pas ce produit (le devis ne dit pas quel rouleau, donc BatiClair demande).
      aliases: ["sop ecran", "sop ecran hpv", "sop ecran hpv r2", "soprema hpv"],
      attributes: {
        largeur_rouleau: spec("1.5", "m", "soprema-sop-ecran-hpv-r2", FOUNDER_CHECKED),
        longueur_rouleau: spec("50", "m", "soprema-sop-ecran-hpv-r2", FOUNDER_CHECKED),
      },
      sellingUnits: [{ id: "rouleau", label: { one: "rouleau", many: "rouleaux" }, contains: packaging("75", "m2", "soprema-sop-ecran-hpv-r2", FOUNDER_CHECKED), primary: true }],
    },
    // ---- Tuiles canal Poudenx (Edilians, §35.3) : couvert seul au m² par recouvrement ; ×2 pour couvert + courant.
    {
      id: "edilians-canal-50",
      family: "roof_tile_canal",
      label: "Tuile canal 50 Poudenx, réf. 414 / 454 (Edilians)",
      shortLabel: "Tuiles canal 50",
      manufacturer: "Edilians",
      aliases: ["canal 50", "canal 50 reabilis", "canal 50 restauration"],
      attributes: {
        nb_r140: spec("10.3", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r150: spec("11.1", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r160: spec("11.8", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r170: spec("12.6", "u/m2", "edilians-canal", FOUNDER_DOC),
        lit_r140: spec("2.78", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r150: spec("2.86", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r160: spec("2.94", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r170: spec("3.03", "m/m2", "edilians-canal", FOUNDER_DOC),
      },
      sellingUnits: BY_PIECE,
    },
    {
      id: "edilians-canal-gironde-50",
      family: "roof_tile_canal",
      label: "Tuile Canal Gironde 50 Poudenx, réf. 406 / 456 (Edilians)",
      shortLabel: "Tuiles Canal Gironde 50",
      manufacturer: "Edilians",
      aliases: ["canal gironde", "canal gironde 50", "quintescia"],
      attributes: {
        nb_r140: spec("12.4", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r150: spec("12.7", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r160: spec("13.1", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r170: spec("13.5", "u/m2", "edilians-canal", FOUNDER_DOC),
        lit_r140: spec("2.83", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r150: spec("2.92", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r160: spec("3.01", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r170: spec("3.10", "m/m2", "edilians-canal", FOUNDER_DOC),
      },
      sellingUnits: BY_PIECE,
    },
    {
      id: "edilians-canal-gironde-blocage",
      family: "roof_tile_canal",
      label: "Tuile Canal Gironde à blocage Poudenx, réf. 409 / 459 (Edilians)",
      shortLabel: "Tuiles Canal Gironde à blocage",
      manufacturer: "Edilians",
      aliases: ["canal gironde a blocage", "gironde a blocage"],
      attributes: {
        nb_r140: spec("12.7", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        nb_r150: spec("12.7", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        nb_r160: spec("12.7", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        nb_r170: spec("12.7", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        lit_r140: spec("2.92", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r150: spec("2.92", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r160: spec("2.92", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r170: spec("2.92", "m/m2", "edilians-canal", FOUNDER_DOC),
      },
      sellingUnits: BY_PIECE,
    },
    {
      id: "edilians-canal-lyonnaise-40",
      family: "roof_tile_canal",
      label: "Tuile Canal Lyonnaise 40 Poudenx, réf. 401 / 451 (Edilians)",
      shortLabel: "Tuiles Canal Lyonnaise 40",
      manufacturer: "Edilians",
      aliases: ["canal lyonnaise", "lyonnaise 40", "restorial"],
      attributes: {
        nb_r140: spec("14.2", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r150: spec("14.8", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r160: spec("15.4", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r170: spec("16.1", "u/m2", "edilians-canal", FOUNDER_DOC),
        lit_r140: spec("3.85", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r150: spec("4.00", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r160: spec("4.17", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r170: spec("4.35", "m/m2", "edilians-canal", FOUNDER_DOC),
      },
      sellingUnits: BY_PIECE,
    },
    {
      id: "edilians-canal-charentaise",
      family: "roof_tile_canal",
      label: "Tuile Canal Charentaise Poudenx, réf. 405 / 455 (Edilians)",
      shortLabel: "Tuiles Canal Charentaise",
      manufacturer: "Edilians",
      aliases: ["canal charentaise", "charentaise"],
      attributes: {
        nb_r140: spec("16.7", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r150: spec("17.4", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r160: spec("18.1", "u/m2", "edilians-canal", FOUNDER_DOC),
        nb_r170: spec("18.9", "u/m2", "edilians-canal", FOUNDER_DOC),
        lit_r140: spec("3.85", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r150: spec("4.00", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r160: spec("4.17", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r170: spec("4.35", "m/m2", "edilians-canal", FOUNDER_DOC),
      },
      sellingUnits: BY_PIECE,
    },
    {
      id: "edilians-canal-charentaise-blocage",
      family: "roof_tile_canal",
      label: "Tuile Canal Charentaise à blocage Poudenx, réf. 410 / 460 (Edilians)",
      shortLabel: "Tuiles Canal Charentaise à blocage",
      manufacturer: "Edilians",
      aliases: ["canal charentaise a blocage", "charentaise a blocage"],
      attributes: {
        nb_r140: spec("17.4", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        nb_r150: spec("17.4", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        nb_r160: spec("17.4", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        nb_r170: spec("17.4", "u/m2", "edilians-canal", FOUNDER_DOC, "Recouvrement fixe 150 mm (tuile à blocage)."),
        lit_r140: spec("4.00", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r150: spec("4.00", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r160: spec("4.00", "m/m2", "edilians-canal", FOUNDER_DOC),
        lit_r170: spec("4.00", "m/m2", "edilians-canal", FOUNDER_DOC),
      },
      sellingUnits: BY_PIECE,
    },
    {
      id: "edilians-faitiere-angulaire-710",
      family: "ridge_tile",
      label: "Faîtière/arêtier angulaire à emboîtement réf. 710 (Edilians)",
      shortLabel: "Faîtières angulaires 710",
      manufacturer: "Edilians",
      // Appellations de CE modèle seulement : « faîtières ventilées » n'est pas une preuve que c'est lui.
      aliases: ["faitiere angulaire", "faitiere angulaire a emboitement", "faitiere 710", "ref 710"],
      attributes: {
        pieces_par_ml: spec("3", "u/m", "edilians-hp10", FOUNDER_CHECKED, "« 3 pièces/ml » (documentation HP 10, 19/04/2024)."),
        pieces_par_ml_hp10: spec("3", "u/m", "edilians-hp10", FOUNDER_CHECKED, "« 3 pièces/ml » (documentation HP 10, 19/04/2024)."),
      },
      sellingUnits: [{ id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true }],
    },
    // ---- Produits génériques (référentiel du fondateur) : utilisés par défaut, dits comme hypothèse.
    generic("faitiere-standard", "ridge_tile", "Faîtière 40 à 42 cm, recouvrement 5 à 7 cm (modèle à préciser)", "Faîtières", {
      // Fiche couverture (2026-11-19) : 3 au ml sans modèle connu (avant 2,9, « ml ÷ 0,35 »).
      // Sur une HP 10, sans modèle écrit : la demi-ronde, 2,5 au mètre (Greg, 21 novembre 2026 ; documentation HP 10 Edilians).
      attributes: { pieces_par_ml: specFiche("faitage.faitieres_par_ml_sans_modele"), pieces_par_ml_hp10: spec("2.5", "u/m", "edilians-hp10", FOUNDER_CHECKED, "Faîtière demi-ronde : 2,5 au mètre (documentation HP 10).") },
    }),
    generic("closoir-standard-5m", "ridge_closure", "Closoir ventilé de faîtage, rouleau de 5 m (modèle à préciser)", "Closoir", {
      sellingUnits: [{ id: "rouleau", label: { one: "rouleau de 5 m", many: "rouleaux de 5 m" }, contains: packaging("5", "m", F, FOUNDER_DOC), primary: true }],
    }),
    generic("crochet-faitiere-standard", "ridge_fixing", "Crochet de faîtière à sec (modèle à préciser)", "Crochets de faîtière"),
    generic("about-faitage-standard", "ridge_end", "About de faîtage (modèle à préciser)", "Abouts de faîtage"),
    generic("adhesif-ecran-60x25", "underlay_tape", "Adhésif pour recouvrement d'écran sous-toiture, rouleau de 60 mm × 25 m", "Adhésif d'écran, rouleau 60 mm × 25 m", {
      sellingUnits: [{ id: "rouleau", label: { one: "rouleau de 25 m", many: "rouleaux de 25 m" }, contains: packaging("25", "m", "adhesif-ecran-60x25", FICHES_RELEVEES_14_DEC, "Rouleau de 60 mm × 25 m (Edilians ADHEO COVEO, Ubbink 820315)."), primary: true }],
    }),
    generic("ecran-hpv-standard", "underlay", "Écran de sous-toiture HPV, rouleau 1,5 × 50 m (modèle à préciser)", "Écran HPV, rouleau 1,50 × 50 m", {
      attributes: {
        largeur_rouleau: spec("1.5", "m", F, FOUNDER_DOC),
        longueur_rouleau: spec("50", "m", F, FOUNDER_DOC),
      },
      sellingUnits: [{ id: "rouleau", label: { one: "rouleau", many: "rouleaux" }, contains: packaging("75", "m2", F, FOUNDER_DOC, "1,5 × 50 m = 75 m²."), primary: true }],
    }),
    // Greg, 13 décembre 2026 : ardoise fibres-ciment d'après le manuel de pose Eternit (avant : recouvrement de 100 mm sans
    // joint, 27,1 au m² en 40×24). 40×24 : de 24,6 à 29 au m² selon le recouvrement (70 à 120 mm). Les deux bornes donnent la
    // même largeur utile, l'ardoise plus un joint de 6,3 mm : au m² = 1 ÷ [(longueur − recouvrement) ÷ 2 × (largeur + 6,3 mm)].
    // Valeur retenue : à 45° (défaut de la Bretagne), recouvrement de 80 à 90 mm, soit 85 mm (milieu) ; liteaux = 1 ÷ pureau.
    // Même méthode pour chaque format ; la fourchette 70 à 120 mm s'affiche dans la ⓘ de la ligne.
    ...([[40, 24], [40, 22], [40, 27], [45, 30], [60, 30], [60, 40], [32, 23], [33, 23], [33, 24], [32, 22], [30, 20]] as const).map(([h, l]): Product => {
      const parM2 = (r: number) => (1 / ((((h * 10 - r) / 2) / 1000) * (l / 100 + JOINT_ARDOISE_FC))).toFixed(1);
      return {
        id: `ardoise-fc-${h}x${l}`,
        family: "roof_slate_fc",
        label: `Ardoise fibres-ciment ${h} × ${l} cm`,
        shortLabel: `Ardoises fibres-ciment ${h}×${l}`,
        aliases: [`${h}x${l}`, `${h} x ${l}`, `${h}*${l}`, `${h} × ${l}`, `${h}×${l}`, `${h}/${l}`, `${h}-${l}`],
        generic: true,
        attributes: {
          longueur: spec((h / 100).toFixed(2), "m", F, FOUNDER_DOC),
          largeur: spec((l / 100).toFixed(2), "m", F, FOUNDER_DOC),
          ardoises_par_m2: spec(parM2(85), "u/m2", "eternit-manuel-pose-ardoises", FOUNDER_CHECKED, "Recouvrement 85 mm (45°), joint de 6,3 mm."),
          ardoises_par_m2_min: spec(parM2(70), "u/m2", "eternit-manuel-pose-ardoises", FOUNDER_CHECKED, "Recouvrement 70 mm."),
          ardoises_par_m2_max: spec(parM2(120), "u/m2", "eternit-manuel-pose-ardoises", FOUNDER_CHECKED, "Recouvrement 120 mm."),
          liteaux_par_m2: spec((2000 / (h * 10 - 85)).toFixed(2), "m/m2", "eternit-manuel-pose-ardoises", FOUNDER_CHECKED, "Une file par pureau."),
        },
        sellingUnits: BY_PIECE,
      };
    }),
    // ARDOISE FIBRES-CIMENT LOSANGÉE 40 × 40 (Greg, 13 décembre 2026 : « un format courant, et il manque »). Manuel de pose
    // Cedral (Etex, 2024), §4.3 à §4.5, pose en diagonale : standard 10,20 au m² (2 clous + 1 crochet de 120 mm), n°1 10,32 au
    // m² (crochet de 130 mm), n°5 11,20 au m² (2 clous + 1 crampon tempête) ; recouvrement 84 mm (100 mm en n°5) ; liteaux
    // 5,18 à 5,26 m au m². Palette de 1 080 ardoises (même manuel, §1.3). Valeur retenue : la n°1 (Artoit), la plus vendue.
    {
      id: "ardoise-fc-40x40-losange",
      family: "roof_slate_fc",
      label: "Ardoise fibres-ciment losangée 40 × 40 cm",
      shortLabel: "Ardoises fibres-ciment losangées 40×40",
      aliases: ["40x40", "40 x 40", "40*40", "40 × 40", "40×40", "40/40", "40-40", "losange", "losangee", "losangée", "losangées", "artoit", "alterna"],
      generic: true,
      attributes: {
        longueur: spec("0.40", "m", F, FOUNDER_DOC),
        largeur: spec("0.40", "m", F, FOUNDER_DOC),
        ardoises_par_m2: spec("10.32", "u/m2", "cedral-manuel-pose-ardoises", FOUNDER_CHECKED, "Pose en diagonale, n°1, recouvrement 84 mm (§4.4)."),
        ardoises_par_m2_min: spec("10.20", "u/m2", "cedral-manuel-pose-ardoises", FOUNDER_CHECKED, "Losangée standard (§4.3)."),
        ardoises_par_m2_max: spec("11.20", "u/m2", "cedral-manuel-pose-ardoises", FOUNDER_CHECKED, "Losangée n°5, recouvrement 100 mm (§4.5)."),
        liteaux_par_m2: spec("5.26", "m/m2", "cedral-manuel-pose-ardoises", FOUNDER_CHECKED, "Pose en diagonale (§4.4)."),
      },
      sellingUnits: BY_PIECE,
    },
    generic("ardoise-remaniage", "roof_slate_rework", "Ardoises identiques à l'existant, pour remaniage", "Ardoises pour remaniage"),
    generic("clou-ardoise-fc", "slate_nail", "Clou inox pour ardoise fibres-ciment", "Clous inox d'ardoise"),
    generic("antivent-ardoise-fc", "slate_wind_hook", "Crochet d'antivent inox pour ardoise fibres-ciment", "Crochets d'antivent"),
    // Greg, 21 novembre 2026 : « Crochets d'ardoise : en boîtes, avec le nombre de pièces écrit sur la ligne. » Boîte de 500
    // (base couverture, crochets à agrafe de 7 à 14 cm ; règles métier : « vendus en boîte de 500 »). Avant : à la pièce.
    // Greg, 22 novembre 2026 : boîtes de 700 pour le crochet à pointe Ø 2,7 de 7 à 14 cm (Chausson, Frénéhard ; recherche du
    // 22 novembre). Le nombre de pièces s'écrit sur la ligne.
    generic("crochet-ardoise-pointe", "slate_hook_pointe", "Crochet d'ardoise inox à pointe", "Crochets d'ardoise à pointe", {
      // RÈGLE CHANGÉE (Greg, 14 décembre 2026 : « même présentation que les crochets à agrafe ») : en boîtes de 500,
      // arrondi à la boîte. Avant (7 décembre 2026) : en pièces, arrondi à la centaine ; avant encore : boîtes de 700.
      sellingUnits: [{ id: "boite", label: { one: "boîte de 500", many: "boîtes de 500" }, contains: packaging("500", "u", F, FOUNDER_DOC, "Crochets d'ardoise à pointe en boîtes de 500, comme à agrafe (Greg, 14 décembre 2026)."), primary: true }],
    }),
    generic("crochet-ardoise-standard", "slate_hook", "Crochet d'ardoise inox (longueur = pureau + 10 à 20 mm)", "Crochets d'ardoise", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 500", many: "boîtes de 500" }, contains: packaging("500", "u", F, FOUNDER_DOC, "Crochets d'ardoise en boîtes de 500 (Greg, 21 novembre 2026)."), primary: true }],
    }),
    // Banc du calcul (C15, 21 novembre 2026) : la Volnay PV de la base couverture entre au catalogue du moteur. Avant : un
    // modèle inconnu, « à chiffrer » sans question.
    {
      id: "terreal-volnay-pv",
      family: "roof_tile",
      label: "Tuile terre cuite Volnay PV (Terreal)",
      shortLabel: "Tuiles Volnay PV",
      manufacturer: "Terreal",
      aliases: ["volnay", "volnay pv", "terreal volnay", "terreal volnay pv"],
      attributes: {
        largeur_utile: spec("0.251", "m", "terreal-volnay-pv", FOUNDER_CHECKED, "251 mm (fiche Terreal 03/2025)."),
        pureau_min: spec("0.340", "m", "terreal-volnay-pv", FOUNDER_CHECKED),
        pureau_max: spec("0.408", "m", "terreal-volnay-pv", FOUNDER_CHECKED),
        // Greg, 23 novembre 2026 : chatière 613 VPV, 35 cm² avec grille (catalogue Terreal des accessoires Volnay PV ; DTA CSTB
        // 5.1/17-2546_V3 §2.4.2 : « 52 cm² sans grille et 35 cm² avec grille »).
        section_chatiere: spec("35", "cm2", RECH_ACCESSOIRES_TUILES, ACCESSOIRES_TUILES_VERIFIE, "Chatière 613 VPV : 35 cm² avec grille (Terreal ; DTA CSTB 5.1/17-2546_V3)."),
      },
      sellingUnits: [
        { id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true },
        { id: "palette", label: { one: "palette", many: "palettes" }, contains: packaging("240", "u", "terreal-volnay-pv", FOUNDER_CHECKED) },
      ],
    },
    // Greg, 12 décembre 2026 : « les quantités viennent des fiches techniques des fabricants ». Relevées en ligne le 12/12/2026.
    {
      id: "edilians-romane-sans",
      family: "roof_tile",
      label: "Tuile terre cuite Romane Sans, réf. 110 (Edilians)",
      shortLabel: "Tuiles Romane Sans",
      manufacturer: "Edilians",
      aliases: ["romane sans", "romane-sans"],
      attributes: {
        largeur_utile: spec("0.209", "m", "edilians-romane-sans", FICHES_RELEVEES_12_DEC, "≈ 209 mm (Edilians)."),
        pureau_min: spec("0.355", "m", "edilians-romane-sans", FICHES_RELEVEES_12_DEC, "Pureau de 355 mm (Edilians)."),
        pureau_max: spec("0.355", "m", "edilians-romane-sans", FICHES_RELEVEES_12_DEC, "Pureau de 355 mm (Edilians)."),
      },
      sellingUnits: [{ id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true }],
    },
    {
      id: "koramic-alegra-10",
      family: "roof_tile",
      label: "Tuile terre cuite Alegra 10 (Koramic, Wienerberger)",
      shortLabel: "Tuiles Alegra 10",
      manufacturer: "Wienerberger",
      aliases: ["alegra 10", "alegra", "koramic alegra"],
      attributes: {
        largeur_utile: spec("0.254", "m", "koramic-alegra-10", FICHES_RELEVEES_12_DEC, "± 254 mm (EN 1024)."),
        pureau_min: spec("0.333", "m", "koramic-alegra-10", FICHES_RELEVEES_12_DEC, "Distance de lattage ± 333 mm."),
        pureau_max: spec("0.370", "m", "koramic-alegra-10", FICHES_RELEVEES_12_DEC, "Distance de lattage ± 370 mm."),
      },
      sellingUnits: [{ id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true }],
    },
    // TUILE PLATE (recette du 13 décembre 2026, Greg : « elle ne doit plus partir à chiffrer ; fourchette → moyenne, avec une ⓘ ») :
    // le petit moule 17×27, le format courant (Edilians Phalempin et Ste Foy) ; une tuile plate sans format écrit prend ses
    // valeurs, dites par l'ⓘ de la fiche. Avant : la ligne partait « à chiffrer » (aucune table sourcée).
    {
      id: "edilians-plate-17x27",
      family: "roof_tile",
      label: "Tuile plate terre cuite 17 × 27 (petit moule)",
      shortLabel: "Tuiles plates 17×27",
      manufacturer: "Edilians",
      aliases: ["17x27", "17 x 27", "17×27", "tuile plate", "tuiles plates", "petit moule", "plate 17x27"],
      attributes: {
        largeur_utile: spec("0.168", "m", "edilians-plate-17x27", FICHES_RELEVEES_12_DEC, "168 mm, pose jointive."),
        pureau_min: spec("0.090", "m", "edilians-plate-17x27", FICHES_RELEVEES_12_DEC, "Pureau de 90 mm."),
        pureau_max: spec("0.100", "m", "edilians-plate-17x27", FICHES_RELEVEES_12_DEC, "Pureau de 100 mm."),
      },
      sellingUnits: [{ id: "piece", label: { one: "pièce", many: "pièces" }, contains: ONE_PIECE, primary: true }],
    },
    generic("tuile-rive-standard", "verge_tile", "Tuile de rive (modèle de la tuile)", "Tuiles de rive"),
    generic("tuile-rive-gauche-standard", "verge_tile", "Tuile de rive gauche (modèle de la tuile)", "Tuiles de rive gauches"),
    generic("tuile-rive-droite-standard", "verge_tile", "Tuile de rive droite (modèle de la tuile)", "Tuiles de rive droites"),
    generic("gouttiere-standard-4m", "gutter", "Gouttière, longueurs de 4 m (profil à préciser)", "Gouttière", {
      sellingUnits: [
        { id: "longueur", label: { one: "longueur de 4 m", many: "longueurs de 4 m" }, contains: packaging("4", "m", F, FOUNDER_DOC), primary: true },
      ],
    }),
    // §15 : « Gouttière PVC demi-ronde 25 ou 33 (longueur 4 m) » ; aluminium laqué « longueurs 4 à 6 m » : 4 m retenus.
    generic("gouttiere-pvc-alu-4m", "gutter_plastic", "Gouttière PVC ou aluminium, longueurs de 4 m (profil et teinte à préciser)", "Gouttière PVC / alu", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 4 m", many: "longueurs de 4 m" }, contains: packaging("4", "m", F, FOUNDER_DOC, "« longueur 4 m » (§15)."), primary: true }],
    }),
    // §8 : « plaque à longueur » ; vis autoperceuses avec rondelle EPDM en boîtes de 100 ; closoirs mousse ; faîtière 2 m.
    generic("plaque-bac-acier", "steel_sheet", "Plaque bac acier à la longueur du rampant (type, teinte et largeur utile du chantier)", "Plaques bac acier"),
    generic("vis-bac-acier", "steel_screw", "Vis autoperceuses avec rondelle EPDM pour bac acier, boîte de 100", "Vis de bac acier", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 100", many: "boîtes de 100" }, contains: packaging("100", "u", F, FOUNDER_DOC, "« boîte de 100 » (§8)."), primary: true }],
    }),
    generic("closoir-bac-acier", "steel_closure", "Closoir mousse profilé au bac acier", "Closoirs mousse"),
    generic("faitiere-bac-acier", "steel_ridge", "Faîtière de bac acier, longueur 2 m (teinte du bac)", "Faîtières bac acier"),
    // §12 : plomb laminé en rouleaux ; cuivre « comme le zinc » : bandes façonnées de 2 m, feuilles 2 × 1 m, bobine au mètre.
    generic("plomb-rouleau", "lead_strip", "Plomb laminé en rouleau (largeur et épaisseur du chantier)", "Plomb en rouleau", {
      sellingUnits: [{ id: "rouleau", label: { one: "rouleau", many: "rouleaux" }, contains: ONE_PIECE, primary: true }],
    }),
    generic("bande-cuivre-faconnee", "copper_strip", "Bande cuivre façonnée, longueurs de 2 m (développé et épaisseur du chantier)", "Bandes cuivre façonnées", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: ONE_PIECE, primary: true }],
    }),
    generic("feuille-cuivre-2x1", "copper_sheet", "Feuille de cuivre 2 × 1 m (épaisseur du chantier)", "Feuilles cuivre 2 × 1 m"),
    generic("bobine-cuivre", "copper_coil", "Cuivre en bobine, au mètre linéaire (largeur et épaisseur du chantier)", "Cuivre en bobine", {
      sellingUnits: [{ id: "ml", label: { one: "ml", many: "ml" }, contains: ONE_METRE, primary: true }],
    }),
    // RÈGLE CHANGÉE (Greg, 17 novembre 2026 : « Ne transforme pas mes mots : "mortier de ciment" est devenu "mortier
    // d'étanchéité" ») : le mortier garde le nom que le devis lui donne ; le code ne compte que les sacs de 25 kg.
    // Avant (§49.7) : « Mortier d'étanchéité pour solin, prêt à gâcher ».
    generic("mortier-solin-25", "solin_mortar", "Mortier pour solin", "Mortier pour solin", {
      sellingUnits: [{ id: "sac", label: { one: "sac de 25 kg", many: "sacs de 25 kg" }, contains: packaging("25", "kg", F, FOUNDER_DOC, "« sac de 25 kg » (§49.7)."), primary: true }],
    }),
    generic("mortier-faitage-25", "ridge_mortar", "Mortier de faîtage", "Mortier de faîtage", {
      sellingUnits: [{ id: "sac", label: { one: "sac de 25 kg", many: "sacs de 25 kg" }, contains: packaging("25", "kg", F, FOUNDER_DOC, "Sac de 25 kg."), primary: true }],
    }),
    generic("jonction-gouttiere", "gutter_joint", "Jonction de gouttière (système de la gouttière)", "Jonctions de gouttière"),
    generic("talon-gouttiere", "gutter_end", "Talon (fond) de gouttière (système de la gouttière)", "Talons de gouttière"),
    generic("angle-gouttiere", "gutter_angle", "Angle de gouttière 90° (système de la gouttière)", "Angles de gouttière"),
    generic("dilatation-gouttiere", "gutter_expansion", "Joint de dilatation de gouttière PVC", "Joints de dilatation"),
    generic("crochet-gouttiere-standard", "gutter_hook", "Crochet de gouttière (modèle à préciser)", "Crochets de gouttière"),
    generic("naissance-standard", "gutter_outlet", "Naissance de gouttière (modèle à préciser)", "Naissances"),
    // Réponse du fondateur (2026-10-05) : tubes de descente PVC et zinc en longueurs de 4 m (2 m si le devis le dit).
    generic("tube-descente-standard", "downpipe", "Tube de descente (longueur du chantier)", "Tubes de descente"),
    generic("dauphin-standard", "downpipe_shoe", "Dauphin de pied de descente, 1 m", "Dauphins"),
    generic("coude-descente-standard", "downpipe_elbow", "Coude de descente (modèle à préciser)", "Coudes"),
    generic("cuvette-descente-standard", "downpipe_hopper", "Cuvette de descente (jambon), au diamètre de la descente", "Cuvettes (jambons)"),
    // Fiche couverture (2026-11-19) : faîtage et arêtier zinc façonnés vendus en longueurs de 2 m (avant 3 m, §3).
    generic("bande-faitage-zinc-standard", "zinc_ridge", "Bande de faîtage zinc, développé 25 à 33 cm, longueurs de 2 m", "Faîtage zinc (bande)", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: longueurFiche("zinguerie.longueur_faitage_aretier_faconne"), primary: true }],
    }),
    generic("patte-zinc-standard", "zinc_clip", "Patte de fixation pour bande zinc", "Pattes de fixation pour bande zinc"),
    // §5 : l'arêtier est en général la même pièce que la faîtière (≈ 2,9 pièces/ml), son closoir fait 23 cm de large.
    generic("aretiere-standard", "hip", "Arêtier 40 à 42 cm, recouvrement 5 à 7 cm (modèle de la tuile posée)", "Arêtiers", {
      // Fiche couverture (2026-11-19) : même pièce que la faîtière, 3 au ml sans modèle connu (avant 2,9).
      attributes: { pieces_par_ml: specFiche("faitage.faitieres_par_ml_sans_modele") },
    }),
    generic("closoir-aretier-5m", "hip_closure", "Closoir ventilé d'arêtier, largeur 23 cm, rouleau de 5 m", "Closoir d'arêtier", {
      sellingUnits: [{ id: "rouleau", label: { one: "rouleau de 5 m", many: "rouleaux de 5 m" }, contains: packaging("5", "m", F, FOUNDER_DOC, "« arêtier : largeur 23 cm », rouleau de 5 m (§5)."), primary: true }],
    }),
    generic("crochet-aretier-standard", "hip_fixing", "Crochet d'arêtier à sec (modèle de l'arêtier)", "Crochets d'arêtier"),
    generic("bande-aretier-zinc-standard", "hip_strip", "Bande d'arêtier zinc, développé 25 à 33 cm, longueurs de 2 m", "Arêtier zinc (bande)", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: longueurFiche("zinguerie.longueur_faitage_aretier_faconne"), primary: true }],
    }),
    generic("kit-isolation-fenetre", "roof_window_insulation", "Kit d'isolation de fenêtre de toit, à la taille de la fenêtre", "Kits d'isolation (type BDX)"),
    generic("pare-vapeur-fenetre", "roof_window_vapour", "Pare-vapeur de fenêtre de toit, à la taille de la fenêtre", "Pare-vapeur de fenêtre (type BBX)"),
    generic("collerette-ecran-fenetre", "roof_window_collar", "Collerette d'écran de fenêtre de toit, à la taille de la fenêtre", "Collerettes d'écran (type BFX)"),
    generic("volet-fenetre-toit", "roof_window_shutter", "Volet roulant de fenêtre de toit, à la taille de la fenêtre", "Volets roulants de fenêtre de toit"),
    generic("store-fenetre-toit", "roof_window_blind", "Store de fenêtre de toit, à la taille de la fenêtre", "Stores de fenêtre de toit"),
    generic("habillage-fenetre-toit", "roof_window_lining", "Habillage intérieur de fenêtre de toit, à la taille de la fenêtre", "Habillages intérieurs de fenêtre de toit"),
    // Pointes galva annelées, longueur ≈ 2 × épaisseur du liteau + ancrage : 2,8 × 60 sous liteau de 18 (ardoise ; Ø 2,7
    // au moins, NF DTU 40.11 2020), 3,1 × 70 sous liteau de 27 (tuile). Boîtes de 1 kg : 335 et 230 pointes (Alsafix, ArcelorMittal).
    generic("pointes-liteau-28x60", "batten_nail", "Pointes galva annelées 2,8 × 60 pour liteaux, boîte de 1 kg", "Pointes galva 2,8 × 60", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 1 kg", many: "boîtes de 1 kg" }, contains: packaging("335", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "2,8 × 60 : ≈ 335 pointes au kg (Alsafix, ArcelorMittal)."), primary: true }],
    }),
    // A-INTEGRER §3 : clous d'ardoise apparents en cuivre (ou inox), 3 × 30 : ≈ 418 au kg (Alsafix, ArcelorMittal), cartons de 1 kg.
    generic("clou-ardoise-galva-27x30", "slate_nail", "Clous galvanisés 2,7 × 30 pour ardoise, boîte de 1 kg", "Clous d'ardoise galva 2,7 × 30", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 1 kg", many: "boîtes de 1 kg" }, contains: packaging("653", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "Galva 2,7 × 30 : ≈ 653 clous au kg (Alsafix, ArcelorMittal)."), primary: true }],
    }),
    generic("clou-ardoise-cuivre-3x30", "slate_nail", "Clous cuivre 3 × 30 pour ardoise, boîte de 1 kg", "Clous cuivre 3 × 30", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 1 kg", many: "boîtes de 1 kg" }, contains: packaging("418", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "Cuivre 3 × 30 : ≈ 418 clous au kg (Alsafix, ArcelorMittal)."), primary: true }],
    }),
    // A-INTEGRER §1 : la chatière du modèle de tuile posé (le comptoir la sert d'après la tuile).
    // A-INTEGRER §2 : crochets de fixation de tuiles en boîtes de 400 (Dimos, Frénéhard ; une source chacun).
    generic("crochet-fixation-tuile", "tile_clip", "Crochets de fixation de tuile (modèle de la tuile posée), boîte de 400", "Crochets de fixation de tuiles", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 400", many: "boîtes de 400" }, contains: packaging("400", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "Boîtes de 400 (Dimos, Frénéhard)."), primary: true }],
    }),
    generic("chatiere-standard", "vent_tile", "Tuile chatière du modèle de tuile posé", "Chatières"),
    generic("pointes-liteau-31x70", "batten_nail", "Pointes galva annelées 3,1 × 70 pour liteaux, boîte de 1 kg", "Pointes galva 3,1 × 70", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 1 kg", many: "boîtes de 1 kg" }, contains: packaging("230", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "3,1 × 70 : ≈ 230 pointes au kg (Alsafix, ArcelorMittal)."), primary: true }],
    }),
    generic("raccord-fenetre-toit", "roof_window_flashing", "Raccord d'étanchéité de fenêtre de toit, adapté à la couverture et à la taille de la fenêtre", "Raccords d'étanchéité"),
    generic("about-aretier-standard", "hip_end", "About d'arêtier (modèle de la tuile posée)", "Abouts d'arêtier"),
    // §25.2 : « Noue préformée : développé 500 mm, L 2 m ou 3 m ; recouvrement 150 mm → longueur utile 1,85 m pour 2 m ».
    generic("noue-zinc-faconnee", "valley", "Noue zinc façonnée, longueurs de 2 m (développé et épaisseur du chantier)", "Noues zinc façonnées", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: ONE_PIECE, primary: true }],
    }),
    // §45.5 : pattes fixes et pattes coulissantes sont deux articles au comptoir, les pointes un troisième.
    generic("sortie-ventilation-tuile", "outlet_vent", "Tuile à douille et sa lanterne (modèle de la tuile posée)", "Tuile à douille et lanterne (sortie de ventilation)"),
    generic("sortie-ventilation-ardoise", "outlet_vent", "Sortie de ventilation pour couverture en ardoise", "Sortie de ventilation pour ardoise"),
    generic("sortie-ventilation-zinc", "outlet_vent", "Sortie de ventilation pour couverture zinc", "Sortie de ventilation pour zinc"),
    generic("sortie-ventilation-bac-acier", "outlet_vent", "Sortie de ventilation pour bac acier", "Sortie de ventilation pour bac acier"),
    generic("tuile-a-douille", "outlet_tile", "Tuile à douille (modèle de la tuile posée), au diamètre du conduit", "Tuile à douille"),
    generic("lanterne-sortie", "outlet_lantern", "Lanterne de ventilation pour tuile à douille", "Lanterne de sortie de toit"),
    generic("embase-plomb-sortie", "outlet_base", "Embase plomb pour sortie de toit, au diamètre du conduit", "Embase plomb de sortie de toit"),
    generic("platine-zinc-sortie", "outlet_plate", "Platine zinc soudée pour sortie de toit, au diamètre du conduit", "Platine zinc de sortie de toit"),
    generic("chapeau-sortie", "outlet_cap", "Chapeau de sortie de toit, au diamètre du conduit", "Chapeau de sortie de toit"),
    generic("collerette-sortie", "outlet_collar", "Collerette d'étanchéité (solin) pour conduit de fumée", "Collerette d'étanchéité"),
    generic("patte-coulissante-joint-debout", "seam_clip_sliding", "Patte coulissante pour joint debout (largeur de bobine du chantier)", "Pattes coulissantes joint debout"),
    generic("patte-fixe-joint-debout", "seam_clip_fixed", "Patte fixe pour joint debout (largeur de bobine du chantier)", "Pattes fixes joint debout"),
    // §36.2 : « 18 mm → pointe annelée 2,5×28 » (volige 18 mm, §7).
    generic("pointe-annelee-2-5x28", "clip_fixing", "Pointe annelée 2,5 × 28 mm pour patte sur volige 18 mm", "Pointes annelées 2,5 × 28 mm pour pattes de joint debout"),
    // §25.6 : « Mastic PU / silicone neutre : 1 cartouche par 8 ml de joint (solins, couvertines, pénétrations) ».
    generic("cartouche-silicone-zinc", "sealant", "Cartouche de silicone neutre (ou mastic PU) compatible zinc", "Cartouches de silicone zinc", {
      sellingUnits: [{ id: "cartouche", label: { one: "cartouche", many: "cartouches" }, contains: packaging("8", "m", F, FOUNDER_DOC, "« 1 cartouche par 8 ml de joint » (§25.6)."), primary: true }],
    }),
    // §25.3 : « Baguette de soudure étain 33 % (ou sans plomb SnZn), 220-250 g » ; « Décapant pour zinc : 1 flacon 250 ml ».
    generic("baguette-etain-250", "solder", "Baguette d'étain 33 % pour soudure du zinc, 250 g", "Étain à souder en baguettes de 250 g", {
      sellingUnits: [{ id: "baguette", label: { one: "baguette de 250 g", many: "baguettes de 250 g" }, contains: packaging("0.25", "kg", F, FOUNDER_DOC, "« Baguette de soudure étain 33 %, 220-250 g » (§25.3)."), primary: true }],
    }),
    generic("decapant-zinc-250", "flux", "Décapant pour soudure du zinc, flacon de 250 ml", "Décapant zinc, flacon de 250 ml", {
      sellingUnits: [{ id: "flacon", label: { one: "flacon de 250 ml", many: "flacons de 250 ml" }, contains: ONE_PIECE, primary: true }],
    }),
    // §25.5 : « Vis autoforeuses bandes de rive alu/zinc : 4/ml » ; la boîte de 200 : exemple du fondateur (§45.8).
    generic("vis-inox-4x40", "strip_screw", "Vis inox 4 × 40 mm pour bandes zinc", "Vis inox 4 × 40", {
      sellingUnits: [{ id: "boite", label: { one: "boîte de 200", many: "boîtes de 200" }, contains: packaging("200", "u", F, FOUNDER_DOC, "« Vis inox 4 × 40 : 1 boîte de 200 » (§45.8)."), primary: true }],
    }),
    // §7 : bande d'égout + ourlet, développé 25 à 33 cm, bandes de 2 m (33 cm retenu, comme les abergements).
    generic("bande-egout-zinc-330", "eaves_strip", "Bande d'égout zinc à ourlet, développé 33 cm, longueurs de 2 m (épaisseur du chantier)", "Bandes d'égout zinc dév. 33 cm", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: ONE_PIECE, primary: true }],
    }),
    // Joint debout (Greg, 5 décembre 2026) : bande de rive en longueurs de 2 m, comme les autres pièces façonnées (§1).
    generic("bande-rive-zinc-jd", "verge_strip", "Bande de rive zinc, longueurs de 2 m (développé et épaisseur du chantier)", "Bandes de rive zinc", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: ONE_PIECE, primary: true }],
    }),
    // Natte structurée sous le zinc (VMZINC Delta, RHEINZINK AIR-Z) : comptée en m², le modèle reste au choix du couvreur.
    generic("natte-structuree-zinc", "seam_underlay", "Natte structurée sous zinc, au m² (modèle à préciser)", "Natte structurée sous zinc", {
      sellingUnits: [{ id: "m2", label: { one: "m²", many: "m²" }, contains: packaging("1", "m2", "definition", { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (définition)" }), primary: true }],
    }),
    // Retour du fondateur (2026-10-04) : une bobine de zinc se commande au MÈTRE LINÉAIRE, jamais au kg ; la largeur
    // (500 mm en bord de mer, 650 mm ailleurs) et l'épaisseur partent avec la ligne, dans « Le chantier en bref ».
    ...(["650", "500"] as const).map((w) =>
      generic(w === "650" ? "bobine-zinc-standard" : "bobine-zinc-500", "zinc_coil", `Zinc en bobine largeur ${w} mm, au mètre linéaire (aspect et épaisseur du chantier)`, `Zinc en bobine ${w} mm`, {
        sellingUnits: [{ id: "ml", label: { one: "ml", many: "ml" }, contains: packaging("1", "m", "definition", { status: "verified", verifiedAt: "2026-10-04", verifiedBy: "BatiClair (définition)" }), primary: true }],
      }),
    ),
    generic("tasseau-zinc-50", "zinc_batten", "Tasseau bois trapézoïdal de 50 mm pour couverture zinc, au mètre linéaire", "Tasseaux bois trapézoïdaux de 50 mm", {
      sellingUnits: [{ id: "ml", label: { one: "ml", many: "ml" }, contains: ONE_METRE, primary: true }],
    }),
    // VMZINC, « Couverture à tasseaux » : pointes Ø 3,4 ou vis Ø 4, longueur 80 mm pour des tasseaux de 50 (70 mm pour ceux de 40).
    generic("fixation-tasseau-80", "zinc_batten_fixing", "Pointes Ø 3,4 ou vis Ø 4 de 80 mm pour tasseaux de 50 mm (couverture zinc à tasseaux)", "Fixations des tasseaux, pointes Ø 3,4 ou vis Ø 4 de 80 mm"),
    generic("couvre-joint-tasseau-zinc", "batten_cap", "Couvre-joint zinc pour tasseau de 50 mm, au mètre linéaire (aspect et épaisseur du chantier)", "Couvre-joints zinc de tasseaux", {
      sellingUnits: [{ id: "ml", label: { one: "ml", many: "ml" }, contains: ONE_METRE, primary: true }],
    }),
    generic("bac-joint-debout-standard", "zinc_panel", "Bac joint debout zinc naturel, façonné à la longueur du rampant (largeur utile 430 ou 580 mm)", "Bacs joint debout zinc", {
      // §50.7 : « 31 bacs », la longueur dans le nom (« longueur 7,15 m »).
      sellingUnits: [{ id: "bac", label: { one: "bac", many: "bacs" }, contains: ONE_PIECE, primary: true }],
    }),
generic("tuile-canal-courant", "roof_tile_canal_part", "Tuile canal, courant (modèle de la tuile posée)", "Tuiles canal, courants"),
    generic("tuile-canal-couvert", "roof_tile_canal_part", "Tuile canal, couvert (modèle de la tuile posée)", "Tuiles canal, couverts"),
        generic("bardelis-standard", "verge_tile", "Bardelis (tuile de rive canal), modèle de la tuile posée", "Bardelis"),
    generic("bardelis-gauche-standard", "verge_tile", "Bardelis gauche (tuile de rive canal), modèle de la tuile posée", "Bardelis gauches"),
    generic("bardelis-droit-standard", "verge_tile", "Bardelis droit (tuile de rive canal), modèle de la tuile posée", "Bardelis droits"),
    // Zinc façonné sur place (§25.2) : feuilles de 2 × 1 m, épaisseur du chantier ; jamais au kg pour un abergement ou une bande.
    generic("feuille-zinc-2x1", "zinc_sheet", "Feuille zinc naturel 2 × 1 m (épaisseur du chantier)", "Feuilles zinc 2 × 1 m"),
    // Réponse du fondateur (2026-10-04) : bobineau vendu à la pièce, désignation « bobineau 650 × 31 m, 0,65 ».
    generic("bobineau-zinc", "zinc_narrow_coil", "Bobineau de zinc naturel (largeur, longueur et épaisseur du chantier)", "Bobineau zinc"),
    // Retour du fondateur (§45.5) : une bande zinc se sert en longueurs de 2 m, dites comme telles (« 8 longueurs de 2 m »).
    generic("bande-zinc-faconnee-standard", "zinc_strip", "Bande zinc façonnée, longueurs de 2 m (développé et épaisseur du chantier)", "Bandes zinc façonnées", {
      sellingUnits: [{ id: "longueur", label: { one: "longueur de 2 m", many: "longueurs de 2 m" }, contains: ONE_PIECE, primary: true }],
    }),
    generic("porte-solin-standard", "solin_support", "Bande porte-solin, longueurs de 2 m", "Bandes porte-solin 2 m"),
    // §7 : « Panneaux OSB 3 / contreplaqué CTBX : m² × 1,05 / surface panneau (2,50 × 1,25 = 3,125 m²) ». Le m² est
    // admis pour un panneau (§40.3) ; le nombre de panneaux est donné à côté dès que le conditionnement est connu.
    generic("panneau-osb-standard", "sheathing", "Panneau OSB 3 (ou contreplaqué CTBX) 2,50 × 1,25 m, épaisseur selon le chantier", "Panneaux OSB", {
      aliases: ["osb", "osb 3", "osb3", "panneau osb", "contreplaque", "ctbx"],
      sellingUnits: [
        { id: "m2", label: { one: "m²", many: "m²" }, contains: packaging("1", "m2", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (définition)" }), primary: true },
        { id: "panneau", label: { one: "panneau de 2,50 × 1,25 m", many: "panneaux de 2,50 × 1,25 m" }, contains: packaging("3.125", "m2", F, FOUNDER_DOC, "2,50 × 1,25 = 3,125 m².") },
      ],
    }),
    generic("volige-sapin-standard", "sheathing", "Volige sapin traité 18 mm", "Voliges sapin 18 mm", {
      sellingUnits: [{ id: "m2", label: { one: "m²", many: "m²" }, contains: packaging("1", "m2", "definition", { status: "verified", verifiedAt: "2026-10-03", verifiedBy: "BatiClair (définition)" }), primary: true }],
    }),
    generic("collier-descente-standard", "downpipe_clamp", "Collier de descente (modèle à préciser)", "Colliers"),
  ],
  workItems: avecSortieDeVentilation([
    {
      id: "couverture-tuiles-emboitement",
      trade: "roofing",
      section: "principal",
      label: "Couverture en tuiles à emboîtement",
      triggers: ["roof_tile"],
      params: [
        SURFACE_PARAM, SURFACE_FENETRES_PARAM, ...D_APRES_LE_SOL,
        TUILE_HP10_PARAM,
        {
          key: "pureau",
          label: "Pureau",
          unit: "cm",
          kind: "site_data",
          question: "À quel pureau posez-vous ces tuiles ?",
          hint: "Il change le nombre de tuiles et de liteaux.",
          range: { min: "tuile.pureau_min", max: "tuile.pureau_max" },
          textLabels: ["pureau"],
          // Fiche couverture (2026-11-19 ; Edilians, Koramic, Terreal) : le couvreur partage le rampant en un nombre ENTIER de
          // rangs, au pureau le plus long admis par le fabricant ; aucune source ne lie le pureau à la zone ou à la pente
          // (avant : pureau mini en zone 3 ou sous 19,3°, sinon maxi). Dit comme hypothèse, modifiable.
          // RÈGLE CHANGÉE (Greg, 11 décembre 2026 : « toit en tuiles dicté sans rampant → ne pas demander ») : avant, le rampant
          // se demandait pour partager le pan en rangs entiers ; sans lui, le plus long pureau du fabricant (le nombre au m² de
          // sa fiche, règle du fondateur), dit sur la ligne ; le rampant dit ou écrit refait le partage en rangs entiers.
          // RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « quand une fiche fabricant donne une fourchette, Mobiiz prend la valeur du
          // milieu, arrondie simplement, sauf si le devis ou la dictée donne le pureau ou l'entraxe ») : avant, le plus long
          // pureau de la fiche, et le rampant dit partageait le pan en rangs entiers → le milieu de la fourchette des tuiles au m²
          // de la fiche (1 / (largeur utile × pureau maxi) à 1 / (largeur utile × pureau mini)), arrondi au dixième (HP 10 :
          // 9,9 à 12 → 11 au m², pureau 33,9 cm), gardé dans les bornes du fabricant. Le rampant ne change plus rien : un même
          // devis donne toujours la même liste. Un pureau dit (devis, voix, ⓘ « Modifier ») l'emporte.
          default: {
            formula: "max(tuile.pureau_min, min(tuile.pureau_max, regle.un_m2 * 10 / (tuile.largeur_utile * arrondi_inf(5 * regle.un_m2 * (1 / (tuile.largeur_utile * tuile.pureau_min) + 1 / (tuile.largeur_utile * tuile.pureau_max)) + 0.5))))",
            source: FICHE,
            verification: FICHE_VERIFIEE,
            version: 4,
            note: "milieu de la fourchette de la fiche du fabricant",
          },
        },
        ENTRAXE_PARAM,
        ZONE_PARAM,
        // A-INTEGRER §1 et §2 (Greg, 22 novembre 2026) : une seule question, et seulement si le devis ne le dit pas.
        // A-INTEGRER §2 (Greg, 23 novembre 2026 : « la Bretagne d'abord ») : la zone de vent vient du département du chantier
        // (22, 29, 56 : vent 3 ; 35 : vent 2), jamais demandée ; hors Bretagne, inconnue : la fixation reste « à chiffrer ».
        { key: "zone_vent", label: "Zone de vent", unit: "u", kind: "site_data", question: "Zone de vent ?", neverAsk: true },
        SITUATION_PARAM,
        { key: "ecran_sous_toiture", label: "Écran sous toiture", unit: "u", kind: "site_data", question: "Écran sous toiture ?", textValues: [{ value: "1", keywords: ["ecran", "hpv", "sous toiture", "sous-toiture"] }], choices: [{ label: "Oui", value: "1" }, { label: "Non", value: "2" }], display: { "1": "oui", "2": "non" } },
        RAMPANT_PARAM,
        { key: "longueur_rives", label: "Longueur de rives", unit: "m", kind: "site_data", question: "Longueur totale des rives ?", fromLineQuantity: true, forSlots: ["rive"] },
      ],
      slots: [
        { key: "tuile", family: "roof_tile", label: "Tuiles", ask: "Quel modèle de tuile ?" },
        { key: "liteau", family: "batten", label: "Liteaux", keywords: ["lattage", "liteau", "latte"], usual: USUAL_LITEAU_TUILE },
        { key: "contre_liteau", family: "batten", label: "Contre-liteaux", keywords: ["contre lattage", "contre latte", "contre liteau"], usual: USUAL_CONTRE_LITEAU },
        { key: "ecran", family: "underlay", label: "Écran sous-toiture", usual: USUAL_ECRAN },
        { key: "adhesif_ecran", family: "underlay_tape", label: "Adhésif d'écran", keywords: ["adhesif"], usual: { text: "Une bande d'adhésif par jonction de lés (lés de 1,5 m), rouleaux de 25 m.", source: "adhesif-ecran-60x25", productId: "adhesif-ecran-60x25" }, suggested: { label: "Adhésif pour l'écran sous-toiture", onlyWith: ["ecran"] } },
        { key: "pointe", family: "batten_nail", label: "Pointes de liteaux", keywords: ["pointes associees", "pointes de liteaux", "pointes des liteaux", "pointes liteaux"], usual: { text: "Une pointe par croisement liteau / chevron (DTU 40.21, Koramic).", source: RECH_FIXATIONS, productId: "pointes-liteau-31x70" } },
        // A-INTEGRER §1 : les chatières se comptent d'après le modèle et la surface, jamais demandées ; proposées en Suggestion.
        { key: "fixation", family: "tile_clip", label: "Crochets de fixation des tuiles", usual: { text: "Crochet de fixation de tuile (boîtes de 400).", source: RECH_FIXATIONS, productId: "crochet-fixation-tuile" }, suggested: { label: "Fixation des tuiles (crochets)", onlyOnMeasuredWork: true } },
        { key: "chatiere", family: "vent_tile", label: "Chatières", keywords: ["chatiere"], usual: { text: "Chatière du modèle de tuile posé.", source: RECH_ACCESSOIRES_TUILES, productId: "chatiere-standard" }, suggested: { label: "Chatières (ventilation de la toiture)", onlyOnMeasuredWork: true } },
        { key: "rive", family: "verge_tile", label: "Tuiles de rive", keywords: ["rive"], usual: { text: "Tuile de rive du modèle de tuile posé.", source: F, productId: "tuile-rive-standard" }, suggested: { label: "Tuiles de rive" } },
        // Greg, 21 novembre 2026 : « Tuiles de rive : deux lignes, gauches et droites » (ce ne sont pas les mêmes pièces).
        { key: "rive_gauche", family: "verge_tile", label: "Tuiles de rive gauches", usual: { text: "Tuile de rive gauche du modèle de tuile posé.", source: F, productId: "tuile-rive-gauche-standard" }, formOf: "rive" },
        { key: "rive_droite", family: "verge_tile", label: "Tuiles de rive droites", usual: { text: "Tuile de rive droite du modèle de tuile posé.", source: F, productId: "tuile-rive-droite-standard" }, formOf: "rive" },
      ],
      constants: {
        ventilation_avec_ecran: condition("0.0002", "u", RECH_ACCESSOIRES_TUILES, ACCESSOIRES_TUILES_VERIFIE, "1/5000 de la surface projetée, au-dessus d'un écran ou en comble perdu (NF DTU 40.11 §4.5.2) : 2 cm² par m²."),
        ventilation_sans_ecran: condition("0.000333", "u", RECH_ACCESSOIRES_TUILES, ACCESSOIRES_TUILES_VERIFIE, "1/3000 de la surface projetée, sans écran (DTU 40.23 tableau 6) : 3,3 cm² par m²."),
        // Recherche fixations du 20/11/2026 : liteaux vendus en 4 m en Bretagne (bois.json) ; une pointe de plus par bout de liteau.
        liteau_vendu: rule("4", "m", RECH_FIXATIONS, FIXATIONS_VERIFIE, "liteau de {v} : une pointe de plus à chaque bout"),
        // Un mètre carré, pour lire « tuiles au m² » en nombre dans la règle du milieu de la fourchette (conversion d'unité).
        un_m2: condition("1", "m2", "baticlair-geometrie-couverture", FOUNDER_VALIDATED, "1 m²"),
        ...ECRAN_CONSTANTS,
        zone_littorale: ZONE_LITTORALE,
      },
      derived: [SURFACE_COUVERTE],
      needs: [
        {
          id: "tuiles",
          slot: "tuile",
          formula: "surface_couverte / (tuile.largeur_utile * pureau)",
          unit: "u",
          core: true,
          // Greg, 12 décembre 2026 : « la ⓘ de la ligne dit : Moyenne de la fiche [fabricant] (de 9,9 à 12 au m²). Ajuste selon
          // ton pureau. » Seulement quand le pureau est celui de la fiche (`{sidefaut:pureau}`) ; « Modifier » rouvre le pureau.
          hypothese: "{sidefaut:pureau}Moyenne du modèle : {~ regle.un_m2 / (tuile.largeur_utile * pureau)} tuiles au m² ({fiche:tuile}, de {~ regle.un_m2 / (tuile.largeur_utile * tuile.pureau_max)} à {~ regle.un_m2 / (tuile.largeur_utile * tuile.pureau_min)}). Ajoute quelques paquets si besoin.",
          hypotheseCle: "pureau",
          hypotheseVisible: true,
          exclusions: "Hors tuiles de rive, faîtières et accessoires (calculés à part).",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "liteaux",
          slot: "liteau",
          // Greg, 22 novembre 2026 : 10 % de chute au total sur les liteaux (aboutage compris) : la marge de l'emplacement « liteau ».
          formula: "surface_couverte / pureau",
          unit: "ml",
          precision: "lattage {surface_couverte|m2}, une file tous les {pureau|cm}",
          core: true,
          hypothese: "{sidefaut:pureau}Moyenne {fiche:tuile} (de {~ regle.un_m2 / tuile.pureau_max} à {~ regle.un_m2 / tuile.pureau_min} ml au m²). Ajuste selon ton pureau.",
          hypotheseCle: "pureau",
          exclusions: "Hors doublage du liteau d'égout et liteaux de faîtage.",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "pointes-liteaux",
          slot: "pointe",
          formula: "surface_couverte / pureau * (1 / entraxe_supports + 1 / regle.liteau_vendu)",
          unit: "u",
          core: false,
          precision: "une pointe par croisement avec un chevron, plus une par bout de liteau",
          exclusions: "Pointes de contre-liteaux et de voliges à part.",
          source: RECH_FIXATIONS,
          verification: FIXATIONS_VERIFIE,
          version: 1,
        },
        {
          // A-INTEGRER §1 : surface projetée × 1/5000 (écran) ou 1/3000 (sans écran) ÷ section de la chatière du modèle,
          // arrondi au nombre pair au-dessus (moitié en bas, moitié près du faîtage). 100 m² sans écran, HP 10 : 333 ÷ 50 = 6,7
          // → 8. Modèle sans section connue : pas de nombre, la ligne reste à chiffrer (jamais inventé).
          id: "chatieres",
          slot: "chatiere",
          formula: "2 * arrondi_sup(surface_couverte * si(ecran_sous_toiture < 2, regle.ventilation_avec_ecran, regle.ventilation_sans_ecran) / (2 * tuile.section_chatiere))",
          unit: "u",
          core: false,
          precision: "ventilation de la sous-face : surface × section à atteindre ÷ section d'une chatière, en nombre pair",
          exclusions: "Moitié en partie basse, moitié près du faîtage.",
          source: RECH_ACCESSOIRES_TUILES,
          verification: ACCESSOIRES_TUILES_VERIFIE,
          version: 1,
        },
        {
          // A-INTEGRER §2 : tuiles du 1er rang d'égout et tuiles de rive toujours fixées ; partie courante selon le tableau du
          // NF DTU 40.21 §5.4 (Edilians, Koramic), Bretagne seulement : vent 3 (22, 29, 56) sans écran 1 sur 3 (pente ≤ 100 %) ou
          // 1 sur 2 (100 à 175 %), toutes en site exposé, 1 sur 5 avec écran ; vent 2 (35) sans écran 1 sur 5 / 1 sur 3, avec
          // écran aucune (site normal, ≤ 100 %) ou 1 sur 5 ; au-delà de 175 % toutes. Faîtières et arêtières : avec leur ouvrage.
          id: "fixation-tuiles",
          slot: "fixation",
          formula: "arrondi_sup((surface_couverte / (tuile.largeur_utile * pureau) - surface / longueur_rampant / tuile.largeur_utile) * si(zone_vent > 2.5, si(ecran_sous_toiture < 2, 1 / 5, si(situation > 1, 1, 1 / 3)), si(ecran_sous_toiture < 2, si(situation > 1, 1 / 5, 0), si(situation > 1, 1 / 3, 1 / 5)))) + surface / longueur_rampant / tuile.largeur_utile + longueur_rives / pureau",
          postes: [
            { id: "courante", libelle: "Partie courante : {= arrondi_sup(surface_couverte / (tuile.largeur_utile * pureau) - surface / longueur_rampant / tuile.largeur_utile)} tuiles, fixées selon le vent et l'écran", formule: "arrondi_sup((surface_couverte / (tuile.largeur_utile * pureau) - surface / longueur_rampant / tuile.largeur_utile) * si(zone_vent > 2.5, si(ecran_sous_toiture < 2, 1 / 5, si(situation > 1, 1, 1 / 3)), si(ecran_sous_toiture < 2, si(situation > 1, 1 / 5, 0), si(situation > 1, 1 / 3, 1 / 5))))" },
            { id: "egout", libelle: "1er rang d'égout : toutes", formule: "surface / longueur_rampant / tuile.largeur_utile" },
            { id: "rives", libelle: "Rives {longueur_rives|ml} : toutes", formule: "longueur_rives / pureau", cle: "longueur_rives" },
          ],
          unit: "u",
          core: false,
          precision: "égout et rives toujours fixés ; partie courante selon la zone de vent et l'écran",
          source: RECH_FIXATIONS,
          verification: FIXATIONS_VERIFIE,
          version: 1,
        },
        {
          id: "contre-liteaux",
          slot: "contre_liteau",
          // Revue du 22 décembre 2026 (Q1 à la vraie IA) : sans son nom, il sortait « Liteaux 27×40 » et se fondait aux liteaux.
          designation: "Contre-liteaux 27×40",
          formula: "surface_couverte / entraxe_supports",
          unit: "ml",
          precision: "contre-lattage {surface_couverte|m2}, une file tous les {entraxe_supports|cm}",
          core: true,
          exclusions: "Une file par chevron ou fermette ; suppose un entraxe régulier sur toute la surface.",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "ecran",
          slot: "ecran",
          formula: ECRAN_FORMULA,
          unit: "m2",
          core: true,
          exclusions: "Hors recouvrements en bout de rouleau (10 cm au droit d'un support), relevés et chutes.",
          // Les recouvrements viennent de Soprema ; la formule qui en tire la surface d'écran est une règle BatiClair.
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        ADHESIF_ECRAN_NEED,
        {
          id: "tuiles-de-rive-gauches",
          slot: "rive_gauche",
          formula: "longueur_rives / 2 / pureau",
          unit: "u",
          core: true,
          requires: ["longueur_rives"],
          exclusions: "Une tuile de rive par rang ; la moitié de la longueur des rives du devis est à gauche, l'autre à droite ; hors abouts.",
          source: F,
          verification: FOUNDER_DOC,
          version: 2,
        },
        {
          id: "tuiles-de-rive-droites",
          slot: "rive_droite",
          formula: "longueur_rives / 2 / pureau",
          unit: "u",
          core: true,
          requires: ["longueur_rives"],
          exclusions: "Une tuile de rive par rang ; la moitié de la longueur des rives du devis est à gauche, l'autre à droite ; hors abouts.",
          source: F,
          verification: FOUNDER_DOC,
          version: 2,
        },
      ],
    },
    {
      id: "couverture-tuiles-canal",
      trade: "roofing",
      section: "principal",
      label: "Couverture en tuiles canal",
      triggers: ["roof_tile_canal"],
      params: [
        SURFACE_PARAM, SURFACE_FENETRES_PARAM, ...D_APRES_LE_SOL,
        {
          key: "recouvrement_canal",
          label: "Recouvrement des tuiles canal",
          unit: "mm",
          kind: "site_data",
          question: "Recouvrement des tuiles canal ?",
          hint: "Sans effet pour une tuile à blocage (150 mm fixe).",
          textLabels: ["recouvrement"],
          choices: [
            { label: "140 mm", value: "140" },
            { label: "150 mm", value: "150" },
            { label: "160 mm", value: "160" },
            { label: "170 mm", value: "170" },
          ],
        },
        { key: "longueur_rives", label: "Longueur de rives", unit: "m", kind: "site_data", question: "Longueur totale des rives ?", fromLineQuantity: true, forSlots: ["rive"] },
      ],
      slots: [
        { key: "tuile", family: "roof_tile_canal", label: "Tuiles canal" },
        // Greg, 21 novembre 2026 : « Tuile canal : deux lignes, courants et couverts. » Deux articles au comptoir (le couvert et
        // le courant à tenons), autant de l'un que de l'autre : Edilians (Canal 50, réf. 414 et 454) et Terreal, recherche du
        // 21 novembre 2026 (`referentiels/couverture/recherche/bac-acier-canal-fibres-ciment-2026-11-21.md`).
        { key: "courant", family: "roof_tile_canal_part", label: "Tuiles canal, courants", usual: { text: "Le courant du modèle de tuile canal posé.", source: "edilians-canal", productId: "tuile-canal-courant" }, formOf: "tuile" },
        { key: "couvert", family: "roof_tile_canal_part", label: "Tuiles canal, couverts", usual: { text: "Le couvert du modèle de tuile canal posé.", source: "edilians-canal", productId: "tuile-canal-couvert" }, formOf: "tuile" },
        { key: "liteau", family: "batten", label: "Liteaux", keywords: ["lattage", "liteau", "latte", "liteaunage"], usual: USUAL_LITEAU_TUILE },
        { key: "rive", family: "verge_tile", label: "Bardelis (rives)", keywords: ["rive", "bardelis"], usual: { text: "Bardelis du modèle de tuile, 2,7 au ml (Edilians, §35.3).", source: F, productId: "bardelis-standard" }, suggested: { label: "Bardelis (tuiles de rive)" } },
        { key: "rive_gauche", family: "verge_tile", label: "Bardelis gauches", usual: { text: "Bardelis gauche du modèle de tuile, 2,7 au ml (Edilians, §35.3).", source: F, productId: "bardelis-gauche-standard" }, formOf: "rive" },
        { key: "rive_droite", family: "verge_tile", label: "Bardelis droits", usual: { text: "Bardelis droit du modèle de tuile, 2,7 au ml (Edilians, §35.3).", source: F, productId: "bardelis-droit-standard" }, formOf: "rive" },
      ],
      constants: {
        couvert_et_courant: condition("2", "u", "edilians-canal", FOUNDER_DOC, "« multiplier par 2 pour couvert + courant » (règle Edilians, §35.3)."),
        r150: condition("150", "mm", "edilians-canal", FOUNDER_DOC),
        r160: condition("160", "mm", "edilians-canal", FOUNDER_DOC),
        r170: condition("170", "mm", "edilians-canal", FOUNDER_DOC),
        bardelis_par_ml: condition("2.7", "u/m", "edilians-canal", FOUNDER_DOC, "« bardelis S 2,7/ml » (§35.3)."),
      },
      derived: [SURFACE_COUVERTE],
      needs: [
        {
          id: "tuiles-canal-courants",
          slot: "courant",
          formula: "surface_couverte * si(recouvrement_canal >= regle.r170, tuile.nb_r170, si(recouvrement_canal >= regle.r160, tuile.nb_r160, si(recouvrement_canal >= regle.r150, tuile.nb_r150, tuile.nb_r140)))",
          unit: "u",
          core: true,
          exclusions: "Les courants seuls (autant que de couverts) ; hors faîtières, bardelis de rive et tuiles d'égout (comptés à part).",
          source: "edilians-canal",
          verification: FOUNDER_DOC,
          version: 2,
        },
        {
          id: "tuiles-canal-couverts",
          slot: "couvert",
          formula: "surface_couverte * si(recouvrement_canal >= regle.r170, tuile.nb_r170, si(recouvrement_canal >= regle.r160, tuile.nb_r160, si(recouvrement_canal >= regle.r150, tuile.nb_r150, tuile.nb_r140)))",
          unit: "u",
          core: true,
          exclusions: "Les couverts seuls (autant que de courants) ; hors faîtières, bardelis de rive et tuiles d'égout (comptés à part).",
          source: "edilians-canal",
          verification: FOUNDER_DOC,
          version: 2,
        },
        {
          id: "liteaux-canal",
          slot: "liteau",
          // Greg, 22 novembre 2026 : 10 % de chute au total sur les liteaux (aboutage compris) : la marge de l'emplacement « liteau ».
          formula: "surface_couverte * si(recouvrement_canal >= regle.r170, tuile.lit_r170, si(recouvrement_canal >= regle.r160, tuile.lit_r160, si(recouvrement_canal >= regle.r150, tuile.lit_r150, tuile.lit_r140)))",
          unit: "ml",
          core: false,
          exclusions: "Pose sur liteaux seulement (la tuile canal se pose aussi sur plaques support) ; hors liteau d'égout doublé.",
          source: "edilians-canal",
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "bardelis-gauches",
          slot: "rive_gauche",
          formula: "longueur_rives / 2 * regle.bardelis_par_ml",
          unit: "u",
          core: true,
          requires: ["longueur_rives"],
          exclusions: "La moitié de la longueur des rives du devis est à gauche, l'autre à droite ; mortier de scellement à part.",
          source: "edilians-canal",
          verification: FOUNDER_DOC,
          version: 2,
        },
        {
          id: "bardelis-droits",
          slot: "rive_droite",
          formula: "longueur_rives / 2 * regle.bardelis_par_ml",
          unit: "u",
          core: true,
          requires: ["longueur_rives"],
          exclusions: "La moitié de la longueur des rives du devis est à gauche, l'autre à droite ; mortier de scellement à part.",
          source: "edilians-canal",
          verification: FOUNDER_DOC,
          version: 2,
        },
      ],
    },
    {
      // Greg, 21 novembre 2026 (soir) : « Remaniage : aucune ardoise d'office. Question : Tu vas remanier. Je te prévois des
      // ardoises ? Si oui, combien ? Ça dépend de l'état de la toiture. » Avant : la surface remaniée comptée en ardoises
      // neuves (12 m² : 489 ardoises). La surface écrite est celle du travail, jamais une quantité d'ardoises.
      id: "remaniage-ardoises",
      trade: "roofing",
      section: "principal",
      label: "Remaniage d'ardoises",
      triggers: ["roof_slate_rework"],
      params: [
        { key: "surface_remaniee", label: "Surface remaniée", unit: "m2", kind: "site_data", question: "Surface remaniée ?", fromLineQuantity: true, neverAsk: true },
        { key: "ardoises_a_prevoir", label: "Ardoises à prévoir", unit: "u", kind: "site_data", question: "Tu vas remanier. Je te prévois des ardoises ? Si oui, combien ?", hint: "Ça dépend de l'état de la toiture. Zéro si tu n'en veux pas." },
      ],
      slots: [{ key: "ardoise", family: "roof_slate_rework", label: "Ardoises pour remaniage", usual: { text: "Ardoises identiques à l'existant.", source: F, productId: "ardoise-remaniage" } }],
      constants: {},
      needs: [
        {
          id: "ardoises-remaniage",
          slot: "ardoise",
          formula: "ardoises_a_prevoir",
          unit: "u",
          core: true,
          exclusions: "Le nombre d'ardoises dit par l'artisan ; aucune marge, aucun crochet d'office.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      id: "couverture-ardoises-crochet",
      trade: "roofing",
      section: "principal",
      label: "Couverture en ardoises au crochet",
      triggers: ["roof_slate"],
      params: [
        SURFACE_PARAM, SURFACE_FENETRES_PARAM, ...D_APRES_LE_SOL,
        // L'ordre de Greg (30 novembre 2026) : le format (l'article), le choix, puis la taille des crochets.
        QUALITE_ARDOISE_PARAM,
        {
          key: "pureau",
          label: "Pureau",
          unit: "cm",
          kind: "site_data",
          question: "À quel pureau posez-vous ces ardoises ?",
          hint: "Il change le nombre d'ardoises, de crochets et de liteaux.",
          textLabels: ["pureau"],
          // RÈGLE CHANGÉE (Greg, 17 novembre 2026) : « Ne me demande jamais le pureau : demande seulement le format de
          // l'ardoise et la taille des crochets. » Le pureau se CALCULE toujours : (hauteur de l'ardoise − recouvrement) ÷ 2.
          // Des crochets écrits au devis disent le recouvrement de l'artisan : crochet − 5 mm de jeu de tête (règle du
          // fondateur, confirmée le 2026-11-19 : manuel CAP, ministère de la Culture, Cupa ; fiche couverture), jamais
          // contredits (D-2026-020) ; sans crochets écrits, le recouvrement vient du tableau du NF DTU 40.11 (fiche).
          neverAsk: true,
          // Un crochet que la table n'a pas pour ce format : le pureau se déduit du format et du crochet, ⓘ modifiable.
          horsTable: {
            dit: "Pureau {v} cm, d'après le format et les crochets de {crochet} cm",
            modifier: "longueur_crochet",
            depuis: { param: "longueur_crochet", formula: "(ardoise.longueur - (longueur_crochet - regle.jeu_tete_crochet)) / 2", note: "(hauteur de l'ardoise − crochet + jeu de tête) ÷ 2" },
          },
          default: {
            // RÈGLE CHANGÉE (Greg, 14 décembre 2026, devis D-2026-020 : « le moteur prend TOUJOURS le nombre au m² dans la
            // table, à partir du format et du crochet ») : avant, pureau = (hauteur − recouvrement du DTU) ÷ 2, même quand
            // l'artisan avait choisi ses crochets (9 cm à 30° : 47,9 ardoises au m² au lieu de 38,4, +36 %). Maintenant le
            // crochet (écrit, dit, choisi, sinon tiré du recouvrement du DTU) donne le recouvrement posé, crochet − 3 mm, la
            // ligne de la table Cupa (32×22, crochet 9 → recouvrement 87, pureau 116,5 mm, 38,4 au m², 8,58 ml de liteaux).
            formula: "(ardoise.longueur - points.recouvrement_crochet) / 2",
            // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : le pureau ne se tire JAMAIS de la taille du crochet (le crochet découle du
            // pureau). Avant : des crochets écrits fixaient le recouvrement (crochet − 5 mm). Un crochet écrit qui ne va pas
            // avec ce pureau fait UNE question (`crochetIncoherent`, fiche chantier).
            source: F,
            verification: FOUNDER_DOC,
            version: 1,
            note: "(hauteur de l'ardoise − recouvrement) ÷ 2",
          },
        },
        {
          // Le comptoir sert un crochet à sa longueur : celle du devis s'il l'écrit, sinon recouvrement + 3 mm arrondi au cm
          // supérieur (fiche couverture, 2026-11-19 : Cupa, Frénéhard, NF DTU 40.11).
          key: "longueur_crochet",
          label: "Taille des crochets",
          unit: "cm",
          kind: "artisan_preference",
          // LE COUVREUR CHOISIT, MOBIIZ CALCULE (Greg, 30 novembre 2026). RÈGLE CHANGÉE : avant, la taille du crochet se
          // déduisait de la pente et de la zone (jamais demandée) → elle se demande, en boutons ; format + crochet donnent le
          // pureau (règle du 17 novembre). La règle du DTU (ci-dessous) ne sert que sur « Je ne sais pas », et c'est alors
          // seulement que l'exposition du chantier se demande.
          // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : jamais demandée quand elle n'est pas écrite ; tirée du pureau (DTU), dite
          // par une ⓘ sur la ligne, modifiable d'un toucher. Avant (30 novembre) : demandée en boutons.
          question: "Tes crochets d'ardoise font quelle taille ?",
          choices: [
            { label: "8 cm", value: "8" },
            { label: "9 cm", value: "9" },
            { label: "10 cm", value: "10" },
            { label: "11 cm", value: "11" },
            { label: "13 cm", value: "13" },
          ],
          textLabels: ["crochet"],
          labelGap: 5,
          textRange: { min: "5", max: "20" },
          // « crochets de 11 » (devis D-2026-020) : la longueur en cm, comme au comptoir.
          bareNumber: true,
          default: {
            // RÈGLE CHANGÉE (Greg, 25 décembre 2026 : « Mobiiz n'invente jamais de pente, aucun calcul n'en dépend ») : avant, le
            // recouvrement du NF DTU 40.11 (pente 45° supposée, zone, rampant) + 3 mm → les crochets courants du fondateur (90, 100,
            // 110) selon la zone de la commune et l'exposition : 9 cm, 10 cm en zone 3, 11 cm en zone 3 exposée (la valeur prudente
            // tant que la commune n'est pas dite). Les mêmes tailles qu'avant sur les cas validés. ⓘ, modifiable d'un toucher.
            formula: "si(zone >= 3, si(situation >= 2, regle.crochet_zone_3_expose, regle.crochet_zone_3), regle.crochet_courant)",
            source: F,
            verification: FOUNDER_DOC,
            version: 2,
            note: "crochet courant : 9 cm, 10 cm en zone 3, 11 cm en zone 3 exposée",
            // Faux couvreur G2-r20 (5 décembre 2026, juge : « Je ne sais pas » à la taille, et la ligne restait « calculé ») :
            // la taille prise sur « Je ne sais pas » est une hypothèse : la ligne la dit.
            aVerifierSiInconnu: true,
          },
        },
        ENTRAXE_PARAM,
        REGION_ARDOISE_PARAM,
        SITUATION_PARAM,
        DIAMETRE_CROCHET_PARAM,
        ...OUVRAGES_AU_METRE_ARDOISE,
        ARETIER_FERME_PARAM,
        BIAISES_ARETIER_PARAM,
        TYPE_CROCHET_PARAM,
        TOIT_COMPLIQUE_PARAM,
        // Les rives (clous d'ardoise) : lues au devis ; demandées seulement si la case des clous est cochée.
        { key: "longueur_rives", label: "Longueur des rives", unit: "m", kind: "site_data", question: "Pour les clous : longueur totale de tes rives (en mètres) ?", textLabels: ["rive", "rives"], ownOnly: true },
        // La case « Faîtage en faîtières » cochée : la longueur du faîtage se demande (lue au devis ou dans la dictée sinon).
        { key: "longueur_faitiere", label: "Longueur du faîtage", unit: "m", kind: "site_data", question: "Ton faîtage fait combien de mètres ?", textLabels: ["faitage"], forSlots: ["faitiere"], ownOnly: true, default: { source: F, verification: FOUNDER_DOC, version: 1, ...FAITAGE_DU_TOIT } },
        FAITAGE_TOIT_PARAM,
        {
          key: "longueur_rampant",
          label: "Longueur du rampant",
          unit: "m",
          kind: "site_data",
          question: "Longueur du rampant (de l'égout au faîtage) ?",
          textLabels: ["rampant"],
          // Une vraie longueur, en mètres (Greg, 25 décembre 2026), demandée seulement pour un toit dit par sa surface au sol.
        },
      ],
      slots: [
        // Banc du calcul (C08, « ardoises identiques à l'existant ») : sans format écrit, le comptoir demande l'ardoise.
        { key: "ardoise", family: "roof_slate", label: "Ardoises", ask: "Quelle ardoise ? Donne son format." },
        { key: "crochet", family: "slate_hook", label: "Crochets d'ardoise", keywords: ["crochet"], dicteAvec: true, usual: { text: "Un crochet inox par ardoise.", source: F, productId: "crochet-ardoise-standard" }, suggested: { label: "Crochets d'ardoise (un par ardoise)" } },
        // Les crochets à pointe : une autre pièce au comptoir (boîtes de 700), forme d'achat des crochets écrits.
        { key: "crochet_pointe", family: "slate_hook_pointe", label: "Crochets d'ardoise à pointe", usual: { text: "Crochets à pointe : au droit des chevrons en pose à agrafe, tous sur volige.", source: F, productId: "crochet-ardoise-pointe" }, formOf: "crochet" },
        {
          key: "liteau",
          family: "batten",
          label: "Liteaux",
          keywords: ["lattage", "liteau", "latte"],
          usual: { text: "Section 18×40 par défaut : le devis ne la précise pas (règle validée par le fondateur).", source: "fondateur-pratique-2026-10-02", productShort: "Liteaux 18×40", productId: "liteau-sapin-18x40", sur: true },
          // Réponse B de Greg (faux couvreur G2-r12 : « j'ai pas vu les liteaux… et le contre-lattage ») : proposés en cases.
          suggested: { label: "Liteaux" },
        },
        { key: "contre_liteau", family: "batten", label: "Contre-liteaux", keywords: ["contre lattage", "contre latte", "contre liteau"], usual: USUAL_CONTRE_LITEAU, suggested: { label: "Contre-liteaux (sous l'écran)" } },
        // Greg, réponse B (5 décembre 2026) : « même logique pour les autres couvertures quand c'est pertinent » : l'écran et
        // le faîtage d'une ardoise dictée sans eux sont proposés en cases décochées (faux couvreur G2-r11 : l'artisan devait
        // les réclamer). Le skill du fondateur dit « écran : jamais en Suggestion » : la réponse B de Greg l'emporte.
        { key: "ecran", family: "underlay", label: "Écran sous-toiture", usual: USUAL_ECRAN, suggested: { label: "Écran sous-toiture" } },
        { key: "adhesif_ecran", family: "underlay_tape", label: "Adhésif d'écran", keywords: ["adhesif"], usual: { text: "Une bande d'adhésif par jonction de lés (lés de 1,5 m), rouleaux de 25 m.", source: "adhesif-ecran-60x25", productId: "adhesif-ecran-60x25" }, suggested: { label: "Adhésif pour l'écran sous-toiture", onlyWith: ["ecran"] } },
        { key: "faitiere", family: "ridge_tile", label: "Faîtières", usual: { text: "Faîtière courante (40 à 42 cm) : le modèle suit l'ardoise posée.", source: F, productId: "faitiere-standard" }, suggested: { label: "Faîtage en faîtières", unlessWorks: ["faitage", "faitage-zinc"] } },
        { key: "pointe", family: "batten_nail", label: "Pointes de liteaux", keywords: ["pointes associees", "pointes de liteaux", "pointes des liteaux", "pointes liteaux"], usual: { text: "Une pointe par croisement liteau / chevron (NF DTU 40.11).", source: RECH_FIXATIONS, productId: "pointes-liteau-28x60" } },
        // A-INTEGRER §3 (Greg, 22 novembre 2026) : clous d'ardoise naturelle en Suggestion ; cochée, 2 clous par ardoise au
        // doublis et au 1er rang d'égout, aux rives et au dernier rang sous le faîtage (NF DTU 40.11 P1-1 2020 §5.1.3).
        // Greg, 23 novembre 2026 : en galva par défaut (avant : cuivre). Un clou APPARENT doit être inox ou cuivre (NF DTU 40.11
        // P1-2 2020, annexe B) : dit à Greg, la règle ne change pas.
        { key: "clou", family: "slate_nail", label: "Clous d'ardoise", usual: { text: "Clous galvanisés 2,7 × 30 (un clou apparent : inox ou cuivre, NF DTU 40.11 2020, annexe B).", source: RECH_FIXATIONS, productId: "clou-ardoise-galva-27x30" }, suggested: { label: "Clous d'ardoise (égout, rives, faîtage)" } },
      ],
      constants: {
        // Recherche fixations du 20/11/2026 : liteaux vendus en 4 m en Bretagne (bois.json) ; une pointe de plus par bout de liteau.
        liteau_vendu: rule("4", "m", RECH_FIXATIONS, FIXATIONS_VERIFIE, "liteau de {v} : une pointe de plus à chaque bout"),
        ...ECRAN_CONSTANTS,
        marge_crochet: deFiche("ardoise.marge_choix_crochet"),
        crochet_courant: condition("9", "cm", F, FOUNDER_DOC, "Crochet courant hors zone 3 (le fondateur : 90, 100, 110)."),
        crochet_zone_3: condition("10", "cm", F, FOUNDER_DOC, "Crochet courant en zone 3 (le fondateur : 90, 100, 110)."),
        crochet_zone_3_expose: condition("11", "cm", F, FOUNDER_DOC, "Crochet courant en zone 3 exposée (le fondateur : 90, 100, 110)."),
        jeu_tete_crochet: deFiche("ardoise.jeu_de_tete_crochet"),
        // Greg, 21 novembre 2026 (soir), d'après le manuel du CAP couvreur : arêtier fermé 0,66 m² par mètre, les deux côtés
        // (26 ardoises 32×22 : « seulement le surplus ») ; noue zinc 0,50 m² par mètre (deux tranchis biais).
        part_crochets_pointe: condition("0.2", "u", F, FOUNDER_DOC, "Pose à agrafe : 1 crochet à pointe sur 5 (manuel du CAP couvreur, ch. 21 ; une seule source chiffrée)."),
        sans_gouttiere: condition("0", "m", "definition", { status: "verified", verifiedAt: "2026-11-21", verifiedBy: "Mobiiz (définition)" }, "Aucune gouttière écrite au devis."),
        clous_bord_ardoise: condition("2", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "2 clous par ardoise au doublis, au 1er rang d'égout, aux rives et au dernier rang du faîtage (NF DTU 40.11 P1-1 2020 §5.1.3, ministère de la Culture, CAPEB)."),
        rangs_egout_cloues: condition("2", "u", RECH_FIXATIONS, FIXATIONS_VERIFIE, "Doublis et 1er rang d'égout cloués (NF DTU 40.11 P1-1 2020 §5.1.3)."),
        aretier_zinc_m2_par_ml: condition("0.50", "m2/m", F, FOUNDER_DOC, "Arêtier en bande zinc : 0,50 m² d'ardoise par mètre, comme la noue (Greg, 22 novembre 2026 ; deux tranchis biais, manuel du CAP couvreur)."),
        aretier_m2_par_ml: condition("0.66", "m2/m", F, FOUNDER_DOC, "Arêtier à 3 biaises : 0,66 m² d'ardoise par mètre, soit 26 ardoises 32×22 au mètre (manuel du CAP couvreur ; Greg, 21 novembre et 5 décembre 2026)."),
        // Greg, 5 décembre 2026 : « cherche la valeur sourcée pour 2 biaises ». Aucune source publiée ne donne un ratio au mètre
        // (recherche du 5 décembre : guide du ministère de la Culture, toiture.pro, calepins BTS) : 2 biaises au lieu de 3 par
        // rang, soit les deux tiers de 0,66. À CONFIRMER (la ligne reste « Quantité à confirmer » jusqu'au « C'est bon »).
        noue_m2_par_ml: condition("0.50", "m2/m", F, FOUNDER_DOC, "Noue : 0,50 m² d'ardoise par mètre (manuel du CAP couvreur ; Greg, 21 novembre 2026)."),
      },
      points: { ardoises_m2: CUPA_ARDOISES_M2, recouvrement_crochet: RECOUVREMENT_DU_CROCHET },
      // (constantes des ouvrages au mètre : voir OUVRAGES_AU_METRE_ARDOISE)
      derived: [
        SURFACE_COUVERTE,
        {
          key: "recouvrement_pose",
          label: "Recouvrement posé",
          unit: "mm",
          // Pose au crochet, double recouvrement : pureau = (hauteur − recouvrement) / 2, donc recouvrement = hauteur − 2 × pureau.
          formula: "ardoise.longueur - 2 * pureau",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
      needs: [
        {
          id: "ardoises",
          slot: "ardoise",
          // Table Cupa (§34) : elle fait foi ; la formule Cupa ne calcule que hors table.
          formula: "(surface_couverte + si(aretier_ferme > 0, regle.aretier_m2_par_ml * si(biaises_aretier < 3, 2, 3) / 3, regle.aretier_zinc_m2_par_ml) * longueur_aretier + regle.noue_m2_par_ml * longueur_noue) * points.ardoises_m2 + (longueur_faitage + si(longueur_gouttiere > regle.sans_gouttiere, longueur_gouttiere, si(egout_compris < 2, regle.sans_gouttiere, egout_a_ajouter))) / ardoise.largeur",
          unit: "u",
          core: true,
          exclusions: "Surface, plus les ouvrages au mètre écrits au devis (arêtier, noue, un rang au faîtage et à l'égout), puis la perte. Hors rives.",
          // Greg, 5 décembre 2026 (point 1) : la part des arêtiers se dit sous l'article, « dont 260 ardoises pour 10 m
          // d'arêtiers » (le poste « aretiers » ci-dessous, arrondi au-dessus) ; sans arêtier, rien.
          hypothese: "dont {= arrondi_sup(si(aretier_ferme > 0, regle.aretier_m2_par_ml * si(biaises_aretier < 3, 2, 3) / 3, regle.aretier_zinc_m2_par_ml) * longueur_aretier * points.ardoises_m2)} ardoises pour {longueur_aretier|m} d'arêtiers",
          // Le détail sous la flèche (Greg, 22 novembre 2026) : les mêmes termes que la formule, un par ligne.
          postes: [
            { id: "surface", libelle: "Surface {surface_couverte|m2} × {points.ardoises_m2|u/m2#} au m² (table Cupa, crochet {longueur_crochet|cm})", formule: "surface_couverte * points.ardoises_m2", cle: "surface" },
            { id: "aretiers", libelle: "Arêtiers {longueur_aretier|ml}", formule: "si(aretier_ferme > 0, regle.aretier_m2_par_ml * si(biaises_aretier < 3, 2, 3) / 3, regle.aretier_zinc_m2_par_ml) * longueur_aretier * points.ardoises_m2", cle: "longueur_aretier" },
            { id: "noues", libelle: "Noues {longueur_noue|ml}", formule: "regle.noue_m2_par_ml * longueur_noue * points.ardoises_m2", cle: "longueur_noue" },
            { id: "faitage", libelle: "Faîtage {longueur_faitage|ml}, 1 rang", formule: "longueur_faitage / ardoise.largeur", cle: "longueur_faitage" },
            { id: "egout-gouttiere", libelle: "Égout {longueur_gouttiere|ml} (la gouttière), 1 rang", formule: "si(longueur_gouttiere > regle.sans_gouttiere, longueur_gouttiere, regle.sans_gouttiere) / ardoise.largeur", cle: "longueur_gouttiere" },
            { id: "egout-reponse", libelle: "Égout {egout_a_ajouter|ml} (ta réponse), 1 rang", formule: "si(longueur_gouttiere > regle.sans_gouttiere, regle.sans_gouttiere, si(egout_compris < 2, regle.sans_gouttiere, egout_a_ajouter)) / ardoise.largeur", cle: "egout_a_ajouter" },
          ],
          // Le comptoir ne chiffre pas une ardoise sans sa qualité (§47.8) ; le format suit l'ardoise du devis.
          designation: "Ardoises naturelles {qualite_ardoise} {ardoise.longueur|cm#}×{ardoise.largeur|cm#}",
          // §49.3.4 : la phrase d'hypothèse, la marge du tiroir écrite (§49.2.4).
          precision: "{surface_couverte|m2} × {points.ardoises_m2|u/m2#} ardoises/m² (crochet {longueur_crochet|cm}), arêtiers, noues, faîtage et égout du devis compris, + {marge} de marge",
          precisionRequires: ["qualite_ardoise"],
          source: "cupa-pureau-ardoises-m2",
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "crochets-ardoise",
          slot: "crochet",
          // Un crochet par ardoise COMMANDÉE (après sa marge), sans perte en plus (règle du fondateur, confirmée le 2026-11-19 :
          // fiche couverture, ardoise.perte_crochets). En pose à agrafe (Greg, 22 novembre 2026) : 4 sur 5 à agrafe, le
          // cinquième à pointe (ligne à part) ; en pose à pointe, tous à pointe (ligne à part), aucun ici.
          when: "type_crochet < 2",
          formula: "si(type_crochet < 1.5, arrondi_sup(commande.ardoises * (1 - regle.part_crochets_pointe)), commande.ardoises)",
          unit: "u",
          core: true,
          exclusions: "Un crochet par ardoise commandée (règle du fondateur) ; en pose à agrafe, 1 sur 5 à pointe au droit des chevrons.",
          precision: "4 ardoises sur 5 (la cinquième au crochet à pointe)",
          // Le comptoir sert un crochet à sa longueur (recouvrement + 3 mm arrondi au cm, fiche couverture) et à son diamètre.
          designation: "Crochets d'ardoise inox à agrafe {diametre_crochet}, longueur {longueur_crochet|cm}",
          source: "baticlair-geometrie-ardoise",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          // Tant que « Agrafe ou pointe ? » attend sa réponse : la ligne des crochets reste, un par ardoise commandée, orange,
          // avec sa question (une ligne écrite ne disparaît jamais) ; la réponse la partage en agrafes et pointes.
          id: "crochets-ardoise-a-preciser",
          slot: "crochet",
          when: "type_crochet < 1",
          ligneEnAttente: true,
          formula: "commande.ardoises",
          unit: "u",
          core: true,
          exclusions: "Un crochet par ardoise commandée ; à agrafe ou à pointe selon la réponse.",
          precision: "un par ardoise commandée",
          designation: "Crochets d'ardoise inox {type_crochet} {diametre_crochet}, longueur {longueur_crochet|cm}",
          precisionRequires: ["type_crochet"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "crochets-ardoise-pointe",
          slot: "crochet_pointe",
          // Greg, 22 novembre 2026. Pose à agrafe : 1 crochet à pointe sur 5 ardoises (manuel du CAP couvreur, ch. 21 :
          // « 4/5 de crochets-agrafes ; 1/5 de crochets-pointes » ; UNE source chiffrée, la base couverture redit la même).
          // Pose à pointe : un par ardoise commandée.
          // Tout à agrafe (1,5, l'artisan a retiré les pointes) : aucun, et pas de ligne.
          absentSiNul: true,
          formula: "si(type_crochet < 1.5, arrondi_sup(commande.ardoises * regle.part_crochets_pointe), si(type_crochet < 2, 0, commande.ardoises))",
          unit: "u",
          core: true,
          exclusions: "Pose à agrafe : 1 ardoise sur 5, au droit des chevrons ; pose à pointe : une par ardoise commandée.",
          // Faux couvreur G2-r12 : l'explication disait les deux poses à la fois (« pose à agrafe… ; pose à pointe… ») ; elle dit
          // maintenant celle du chantier.
          postes: [
            { id: "agrafe", libelle: "1 ardoise sur 5, au droit des chevrons (les 4 autres sont à agrafe)", formule: "si(type_crochet < 1.5, arrondi_sup(commande.ardoises * regle.part_crochets_pointe), 0)" },
            { id: "pointe", libelle: "un crochet à pointe par ardoise", formule: "si(type_crochet < 2, 0, commande.ardoises)" },
          ],
          // Greg, 8 décembre 2026 (check UX, point 6) : la règle se lit sur la ligne, sans l'ouvrir (même source : manuel du CAP
          // couvreur, ch. 21, `part_crochets_pointe`). « Modifier » rouvre « Agrafe ou pointe ? ». En pose à pointe, rien à dire.
          // La division par zéro (pose à pointe) laisse la phrase muette.
          hypothese: "1 crochet à pointe pour {= 1 / regle.part_crochets_pointe / si(type_crochet < 1.5, 1, 0)}, au droit des chevrons",
          hypotheseCle: "type_crochet",
          hypotheseVisible: true,
          designation: "Crochets d'ardoise inox à pointe {diametre_crochet}, longueur {longueur_crochet|cm}",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "liteaux-ardoise",
          slot: "liteau",
          // Greg, 22 novembre 2026 : 10 % de chute au total sur les liteaux (aboutage compris) : la marge de l'emplacement « liteau ».
          formula: "surface_couverte / pureau",
          unit: "ml",
          precision: "lattage {surface_couverte|m2}, une file tous les {pureau|cm} (pureau de la table Cupa, crochet {longueur_crochet|cm})",
          core: true,
          exclusions: "Une file par rang ; hors doublis à l'égout et liteaux de faîtage.",
          source: "baticlair-geometrie-ardoise",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "pointes-liteaux",
          slot: "pointe",
          formula: "surface_couverte / pureau * (1 / entraxe_supports + 1 / regle.liteau_vendu)",
          unit: "u",
          core: false,
          precision: "une pointe par croisement avec un chevron, plus une par bout de liteau",
          exclusions: "Pointes de contre-liteaux et de voliges à part.",
          source: RECH_FIXATIONS,
          verification: FIXATIONS_VERIFIE,
          version: 1,
        },
        {
          // A-INTEGRER §3 : égout 2 rangs (doublis + 1er rang) × ardoises au mètre × 2 ; faîtage 1 rang × 2 (au moins 2 clous
          // au dernier rang, Greg, 22 novembre 2026 : avant, 1) ; rives (rampant ÷ pureau) × 2. Exemple : 32×22, 10 m
          // d'égout : 2 × 45,5 × 2 = 182 clous.
          id: "clous-ardoise",
          slot: "clou",
          formula: "regle.clous_bord_ardoise * (regle.rangs_egout_cloues * si(longueur_gouttiere > regle.sans_gouttiere, longueur_gouttiere, si(egout_compris < 2, regle.sans_gouttiere, egout_a_ajouter)) / ardoise.largeur + longueur_faitage / ardoise.largeur + longueur_rives / pureau)",
          postes: [
            { id: "egout", libelle: "Égout : 2 rangs × 2 clous", formule: "regle.clous_bord_ardoise * regle.rangs_egout_cloues * si(longueur_gouttiere > regle.sans_gouttiere, longueur_gouttiere, si(egout_compris < 2, regle.sans_gouttiere, egout_a_ajouter)) / ardoise.largeur" },
            { id: "faitage", libelle: "Faîtage {longueur_faitage|ml} : dernier rang × 2 clous", formule: "regle.clous_bord_ardoise * longueur_faitage / ardoise.largeur", cle: "longueur_faitage" },
            { id: "rives", libelle: "Rives {longueur_rives|ml} × 2 clous", formule: "regle.clous_bord_ardoise * longueur_rives / pureau", cle: "longueur_rives" },
          ],
          unit: "u",
          core: false,
          precision: "2 clous par ardoise : doublis et 1er rang d'égout, rives, dernier rang du faîtage",
          exclusions: "Pose au crochet : la partie courante n'est pas clouée.",
          source: RECH_FIXATIONS,
          verification: FIXATIONS_VERIFIE,
          version: 1,
        },
        {
          id: "contre-liteaux-ardoise",
          slot: "contre_liteau",
          // Faux couvreur G2-r14 (5 décembre 2026) : la case « Contre-liteaux » sortait « Liteaux 27×40 », lue comme des liteaux.
          designation: "Contre-liteaux 27×40",
          formula: "surface_couverte / entraxe_supports",
          unit: "ml",
          precision: "contre-lattage {surface_couverte|m2}, une file tous les {entraxe_supports|cm}",
          core: true,
          exclusions: "Une file par chevron ; suppose un entraxe régulier.",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          // La case cochée : les faîtières de l'ardoise, au nombre de pièces au mètre du fabricant (3 au mètre sans modèle).
          id: "faitieres-ardoise",
          slot: "faitiere",
          formula: "longueur_faitiere * faitiere.pieces_par_ml",
          unit: "u",
          core: false,
          exclusions: "Hors abouts et rencontres d'arêtiers.",
          precision: "pour {longueur_faitiere|ml} de faîtage, au nombre de pièces au mètre du fabricant",
          source: "definition",
          verification: { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (définition d'un ratio au mètre)" },
          version: 1,
        },
        {
          id: "ecran-ardoise",
          slot: "ecran",
          formula: ECRAN_FORMULA,
          unit: "m2",
          core: true,
          exclusions: "Hors recouvrements en bout de rouleau, relevés et chutes.",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        ADHESIF_ECRAN_NEED,
      ],
    },
    {
      // §4 : « Mêmes formules que l'ardoise naturelle, avec des formats et recouvrements propres » ; « clous = 2,1 ×
      // ardoises, antivents = 1,05 × ardoises ». Liteaux, contre-liteaux et écran : les règles de l'ardoise naturelle.
      id: "couverture-ardoises-fibres-ciment",
      trade: "roofing",
      section: "principal",
      label: "Couverture en ardoises fibres-ciment",
      triggers: ["roof_slate_fc"],
      params: [SURFACE_PARAM, SURFACE_FENETRES_PARAM, ...D_APRES_LE_SOL, TEINTE_FC_PARAM, ENTRAXE_PARAM, RAMPANT_PARAM, TOIT_COMPLIQUE_PARAM],
      slots: [
        { key: "ardoise", family: "roof_slate_fc", label: "Ardoises fibres-ciment", ask: "Format des ardoises fibres-ciment ?" },
        // RÈGLE CHANGÉE (Greg, 13 décembre 2026 : « rien de ce que l'artisan n'a pas dit n'entre dans la liste ; une fixation liée
        // au modèle devient une SUGGESTION à cocher, déjà calculée ») : avant (12 décembre), clous et crochets d'antivent d'office.
        { key: "clou", family: "slate_nail", label: "Clous", keywords: ["clou"], usual: { text: "Deux clous inox par ardoise (§4).", source: F, productId: "clou-ardoise-fc" }, suggested: { label: "Clous inox (2 par ardoise)" } },
        // Greg, 12 décembre 2026 : « ardoises fibres-ciment : crochets inox ajoutés automatiquement (quantité selon la fiche),
        // plus clous si la fiche les prévoit ». Avant : les clous en case « Suggestions », les crochets seulement écrits.
        { key: "antivent", family: "slate_wind_hook", label: "Crochets d'antivent", keywords: ["antivent", "crochet", "cosinus"], usual: { text: "Un crochet d'antivent par ardoise (§4).", source: F, productId: "antivent-ardoise-fc" }, suggested: { label: "Crochets (1 par ardoise)" } },
        {
          key: "liteau",
          family: "batten",
          label: "Liteaux",
          keywords: ["lattage", "liteau", "latte"],
          usual: { text: "Section 18×40 par défaut, comme l'ardoise naturelle.", source: "fondateur-pratique-2026-10-02", productShort: "Liteaux 18×40", productId: "liteau-sapin-18x40", sur: true },
        },
        { key: "contre_liteau", family: "batten", label: "Contre-liteaux", keywords: ["contre lattage", "contre latte", "contre liteau"], usual: USUAL_CONTRE_LITEAU },
        { key: "ecran", family: "underlay", label: "Écran sous-toiture", usual: USUAL_ECRAN },
        { key: "adhesif_ecran", family: "underlay_tape", label: "Adhésif d'écran", keywords: ["adhesif"], usual: { text: "Une bande d'adhésif par jonction de lés (lés de 1,5 m), rouleaux de 25 m.", source: "adhesif-ecran-60x25", productId: "adhesif-ecran-60x25" }, suggested: { label: "Adhésif pour l'écran sous-toiture", onlyWith: ["ecran"] } },
      ],
      constants: {
        ...ECRAN_CONSTANTS,
        clous_par_ardoise: condition("2.1", "u", F, FOUNDER_DOC, "« commander clous = 2,1 × ardoises » (§4)."),
        antivents_par_ardoise: condition("1.05", "u", F, FOUNDER_DOC, "« antivents = 1,05 × ardoises » (§4)."),
      },
      derived: [SURFACE_COUVERTE],
      needs: [
        {
          id: "ardoises",
          slot: "ardoise",
          formula: "surface_couverte * ardoise.ardoises_par_m2",
          unit: "u",
          core: true,
          exclusions: "Recouvrement de 85 mm à 45° (manuel Eternit) ; hors rives, doublis et coupes de noue (la perte de 5 % couvre un pan simple).",
          hypothese: "Fiche du fabricant (Eternit, Cedral) : de {~ ardoise.ardoises_par_m2_min} à {~ ardoise.ardoises_par_m2_max} au m² selon la pose ; {~ ardoise.ardoises_par_m2} au m² retenu. Ajuste selon ta pose.",
          designation: "Ardoises fibres-ciment {teinte_fc} {ardoise.longueur|cm#}×{ardoise.largeur|cm#}",
          precisionRequires: ["teinte_fc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        { id: "clous", slot: "clou", formula: "commande.ardoises * regle.clous_par_ardoise", unit: "u", core: true, exclusions: "Deux clous par ardoise commandée, + 5 %.", source: F, verification: FOUNDER_DOC, version: 1 },
        { id: "antivents", slot: "antivent", formula: "commande.ardoises * regle.antivents_par_ardoise", unit: "u", core: true, exclusions: "Un crochet d'antivent par ardoise commandée, + 5 %.", source: F, verification: FOUNDER_DOC, version: 1 },
        {
          id: "liteaux-ardoise",
          slot: "liteau",
          // Greg, 22 novembre 2026 : 10 % de chute au total sur les liteaux (aboutage compris) : la marge de l'emplacement « liteau ».
          formula: "surface_couverte * ardoise.liteaux_par_m2",
          unit: "ml",
          precision: "lattage {surface_couverte|m2}",
          core: true,
          exclusions: "Une file par rang (§4) ; hors doublis à l'égout et liteaux de faîtage.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "contre-liteaux-ardoise",
          slot: "contre_liteau",
          formula: "surface_couverte / entraxe_supports",
          unit: "ml",
          precision: "contre-lattage {surface_couverte|m2}, une file tous les {entraxe_supports|cm}",
          core: true,
          exclusions: "Une file par chevron ; suppose un entraxe régulier.",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "ecran-ardoise",
          slot: "ecran",
          formula: ECRAN_FORMULA,
          unit: "m2",
          core: true,
          exclusions: "Hors recouvrements en bout de rouleau, relevés et chutes.",
          source: "baticlair-geometrie-couverture",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        ADHESIF_ECRAN_NEED,
      ],
    },
    {
      id: "faitage",
      trade: "roofing",
      label: "Faîtage (faîtières, closoir, abouts, fixations)",
      triggers: ["ridge_tile"],
      params: [{ key: "longueur_faitage", label: "Longueur du faîtage", unit: "m", kind: "site_data", question: "Longueur du faîtage ?", fromLineQuantity: true, textLabels: ["faitage"], default: { source: F, verification: FOUNDER_DOC, version: 1, ...FAITAGE_DU_TOIT } }, FAITAGE_TOIT_PARAM, TUILE_HP10_PARAM, FAITAGE_SUR_FC_PARAM, FAITIERE_FC_PARAM],
      slots: [
        { key: "faitiere", family: "ridge_tile", label: "Faîtières", usual: { text: "Faîtière courante (40 à 42 cm) : le modèle suit la tuile ou l'ardoise posée.", source: F, productId: "faitiere-standard" } },
        { key: "closoir", family: "ridge_closure", label: "Closoir", usual: { text: "Closoir ventilé en rouleau de 5 m.", source: F, productId: "closoir-standard-5m" } },
        { key: "fixation_faitiere", family: "ridge_fixing", label: "Crochets de faîtière", keywords: ["fixation", "crochet"], usual: { text: "Faîtage à sec : un crochet par faîtière.", source: F, productId: "crochet-faitiere-standard" } },
        { key: "about", family: "ridge_end", label: "Abouts de faîtage", usual: { text: "Un about à chaque extrémité du faîtage.", source: F, productId: "about-faitage-standard" } },
        { key: "mortier", family: "ridge_mortar", label: "Mortier de faîtage", keywords: ["mortier"], usual: { text: "Mortier de faîtage, en sacs de 25 kg.", source: F, productId: "mortier-faitage-25" } },
      ],
      constants: {
        // Greg, 21 novembre 2026 (soir) : « 7,5 kg au mètre par défaut, en sacs, modifiable. » Weber et VPI : 5 à 10 kg au mètre.
        utile_fc_demi_ronde: condition("0.33", "m", F, FOUNDER_DOC, "Faîtière demi-ronde fibres-ciment : longueur utile 330 mm (Cedral)."),
        utile_fc_angulaire: condition("1.10", "m", F, FOUNDER_DOC, "Faîtière angulaire fibres-ciment : longueur utile 1 100 mm (Cedral)."),
        utile_fc_aeration: condition("0.49", "m", F, FOUNDER_DOC, "Faîtière d'aération fibres-ciment : longueur utile 490 mm (Cedral)."),
        mortier_faitage_par_ml: condition("7.5", "kg/m", F, FOUNDER_DOC, "7,5 kg de mortier par mètre de faîtage scellé (Greg, 21 novembre 2026 ; Weber et VPI : 5 à 10 kg)."),
        abouts_par_faitage: condition("2", "u", F, FOUNDER_DOC, "Deux extrémités libres par ligne de faîtage (une seule ligne supposée)."),
      },
      needs: [
        {
          id: "faitieres",
          slot: "faitiere",
          when: "faitage_sur_fc < 1",
          // Le ratio « pièces au mètre » du fabricant, appliqué à la longueur : c'est sa définition.
          formula: "longueur_faitage * si(tuile_hp10 > 0, faitiere.pieces_par_ml_hp10, faitiere.pieces_par_ml)",
          // Greg, 28 décembre 2026 : sans modèle de tuile, les faîtières se chiffrent avec la moyenne de la base, et la ligne le dit.
          hypothese: "{sidefaut:tuile_hp10}Moyenne, à ajuster selon le modèle",
          hypotheseVisible: true,
          unit: "u",
          core: true,
          exclusions: "Hors abouts (comptés à part) et rencontres d'arêtiers.",
          // Faux couvreur G2 (4 décembre 2026) : la ligne dit sur quoi elle est comptée (3 au mètre sans modèle, Edilians,
          // Terreal, Monier ; CHANGELOG « Faîtières et arêtiers sans modèle »).
          precision: "pour {longueur_faitage|ml} de faîtage, au nombre de pièces au mètre du fabricant",
          source: "definition",
          verification: { status: "verified", verifiedAt: "2026-10-01", verifiedBy: "BatiClair (définition d'un ratio au mètre)" },
          version: 1,
        },
        {
          id: "faitieres-fibres-ciment",
          slot: "faitiere",
          when: "faitage_sur_fc > 0",
          // Sur fibres-ciment : la longueur du faîtage ÷ la longueur utile du modèle choisi, arrondi à la pièce au-dessus.
          formula: "arrondi_sup(longueur_faitage / si(faitiere_fc < 2, regle.utile_fc_demi_ronde, si(faitiere_fc < 3, regle.utile_fc_angulaire, regle.utile_fc_aeration)))",
          unit: "u",
          core: true,
          exclusions: "Faîtières fibres-ciment au modèle choisi ; recouvrement compris dans la longueur utile.",
          designation: "Faîtières fibres-ciment {faitiere_fc}",
          precisionRequires: ["faitiere_fc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "closoir",
          slot: "closoir",
          formula: "longueur_faitage",
          unit: "ml",
          core: true,
          exclusions: "Closoir sur toute la longueur du faîtage ; recouvrements selon le produit.",
          source: "baticlair-pratique-accessoires",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "crochets-faitiere",
          slot: "fixation_faitiere",
          when: "faitage_sur_fc < 1",
          formula: "longueur_faitage * si(tuile_hp10 > 0, faitiere.pieces_par_ml_hp10, faitiere.pieces_par_ml)",
          // Greg, 28 décembre 2026 : sans modèle de tuile, les faîtières se chiffrent avec la moyenne de la base, et la ligne le dit.
          hypothese: "{sidefaut:tuile_hp10}Moyenne, à ajuster selon le modèle",
          hypotheseVisible: true,
          unit: "u",
          core: true,
          exclusions: "Un crochet par faîtière (faîtage à sec).",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "abouts",
          slot: "about",
          formula: "regle.abouts_par_faitage",
          unit: "u",
          core: true,
          exclusions: "Deux abouts pour une ligne de faîtage ; un faîtage en plusieurs lignes en demande davantage.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        // Seulement quand le devis dit le mortier (« faîtage scellé au mortier ») : jamais d'office.
        {
          id: "mortier-faitage",
          slot: "mortier",
          formula: "longueur_faitage * regle.mortier_faitage_par_ml",
          unit: "kg",
          core: false,
          exclusions: "Mortier du faîtage scellé : 7,5 kg par mètre, par défaut (5 à 10 kg selon la faîtière).",
          precision: "{longueur_faitage|ml} × {regle.mortier_faitage_par_ml|kg/m#} kg/ml, par défaut",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      id: "faitage-zinc",
      trade: "roofing",
      label: "Faîtage en bande zinc",
      triggers: ["zinc_ridge"],
      params: [
        LONGUEUR_PIECES_PARAM, feuillesDites("le faîtage", "feuilles_faitage"),
        { key: "longueur_faitage", label: "Longueur du faîtage", unit: "m", kind: "site_data", question: "Longueur du faîtage ?", fromLineQuantity: true, textLabels: ["faitage"], default: { source: F, verification: FOUNDER_DOC, version: 1, ...FAITAGE_DU_TOIT } },
        FAITAGE_TOIT_PARAM,
        // Greg, 27 décembre 2026 : la bande de faîtage du catalogue (VMZINC, 333 mm), jamais demandée, modifiable.
        { ...DEVELOPPE_PARAM, default: { value: "330", note: "bande de faîtage de 33 cm, celle des catalogues (VMZINC 333 mm)", source: FAITAGE_VMZINC_333, verification: CATALOGUES_VERIFIES, version: 1 } },
        // §48.6 : « tu le façonnes toi-même ? », pour le faîtage seul.
        { ...FACONNAGE_BANDES_PARAM, question: "Faîtage zinc : tu le façonnes toi-même ou tu le commandes façonné ?", hint: "Je façonne : feuilles de zinc 2 × 1 m, estimées d'après le développé. Commandé façonné : bandes de faîtage en longueurs de 2 m." },
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "bande", family: "zinc_ridge", label: "Faîtage zinc (bande)", usual: { text: "Bande zinc en longueurs de 2 m (développé 25 à 33 cm).", source: F, productId: "bande-faitage-zinc-standard" } },
        { key: "patte", family: "zinc_clip", label: "Pattes de fixation du faîtage zinc", keywords: ["patte"], usual: { text: "Trois pattes par mètre.", source: F, productId: "patte-zinc-standard" } },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§48.6).", source: F, productId: "feuille-zinc-2x1" }, formOf: "bande" },
      ],
      constants: { ...ZINC_PLAT_CONSTANTS, pattes_par_metre: PATTES_PAR_METRE },
      needs: [
        {
          id: "bande-faitage-zinc",
          slot: "bande",
          when: "faconnage >= 2",
          formula: "longueur_faitage",
          unit: "ml",
          core: true,
          exclusions: "Recouvrements des longueurs couverts par la perte de 5 %.",
          precision: "{longueur_faitage|ml} de faîtage à couvrir. Longueur du devis reprise telle quelle, sans recouvrement.",
          // Le comptoir sert une bande à un développé (§7 : « dév. 25 à 33 cm ») : il ne le devine pas.
          designation: "Faîtage {aspect_zinc} {epaisseur_zinc} mm, bande dév. {developpe|cm}",
          precisionRequires: ["developpe", "aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-faitage-zinc",
          slot: "feuille",
          when: "faconnage < 2",
          formula: partDeFeuille("longueur_faitage", "developpe", "feuilles_faitage"),
          partage: true,
          postes: postesDeFeuille("longueur_faitage", "developpe", "feuilles_faitage", "Faîtage"),
          unit: "u",
          core: true,
          exclusions: "Zinc plat découpé dans des feuilles de 2 × 1 m (§48.6) ; chutes non réemployées.",
          precision: "pour {longueur_faitage|ml} de faîtage, développé {developpe|cm}",
          estimate: "Estimation d'après le développé : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          // Faux couvreur D46-r20 (juge : les feuilles disaient seulement la cheminée) : chaque pièce de la ligne dit sa part.
          hypothese: "Faîtage : {longueur_faitage|m} en bande de {developpe|cm}",
          hypotheseCle: "developpe",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "pattes-faitage-zinc",
          slot: "patte",
          formula: "longueur_faitage * regle.pattes_par_metre",
          unit: "u",
          core: true,
          // §49.1 point 4 : « pattes si du zinc façonné est écrit », sur le « oui » consommables seulement.
          consumable: true,
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §7 « Noue : ml noue × 1,05, dév. 50 à 66 cm » ; §25.2 noue préformée (longueur utile 1,85 m pour 2 m). Comme les
      // bandes : commandée façonnée en longueurs de 2 m, ou façonnée sur place (feuilles 2 × 1 m, bobineau au-delà de 6 ml).
      id: "noue",
      trade: "roofing",
      label: "Noue zinc (façonnée ou à façonner)",
      triggers: ["valley"],
      params: [
        LONGUEUR_PIECES_PARAM, feuillesDites("la noue", "feuilles_noue"),
        { key: "longueur_noue", label: "Longueur de noue", unit: "m", kind: "site_data", question: "Longueur de noue ?", fromLineQuantity: true, textLabels: ["noue"] },
        DEVELOPPE_NOUE_PARAM,
        FACONNAGE_NOUE_PARAM,
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "noue", family: "valley", label: "Noues zinc façonnées", usual: { text: "Noue façonnée en longueurs de 2 m, recouvrement 15 cm (§25.2).", source: F, productId: "noue-zinc-faconnee" } },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§25.2).", source: F, productId: "feuille-zinc-2x1" }, formOf: "noue" },
        { key: "bobineau", family: "zinc_narrow_coil", label: "Bobineau zinc", usual: { text: "Bobineau de zinc au-delà de 6 ml (réponse du fondateur).", source: FR_REPLY, productId: "bobineau-zinc" }, formOf: "noue" },
      ],
      constants: {
        ...ZINC_PLAT_CONSTANTS,
        marge_zinc_lineaire: MARGE_ZINC_LINEAIRE,
        longueur_utile_noue: condition("1.85", "m", F, FOUNDER_DOC, "« recouvrement 150 mm entre éléments → longueur utile 1,85 m pour 2 m » (§25.2)."),
      },
      derived: [
        { key: "ml_zinc", label: "Longueur de zinc, marge comprise", unit: "m", formula: "longueur_noue * regle.marge_zinc_lineaire", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        ...bobineauDerived("developpe_noue"),
      ],
      needs: [
        {
          id: "noues-faconnees",
          slot: "noue",
          when: "faconnage >= 2",
          formula: "arrondi_sup(longueur_noue / regle.longueur_utile_noue)",
          unit: "u",
          core: true,
          exclusions: "Longueurs de 2 m, recouvrement 15 cm entre éléments (§25.2).",
          precision: "{longueur_noue|ml} de noue à couvrir",
          designation: "Noues {aspect_zinc} {epaisseur_zinc} mm, dév. {developpe_noue|cm#}",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-noue",
          slot: "feuille",
          when: "faconnage < 2",
          // §48.6 : feuilles 2 × 1 m (jamais de bobineau hors joint debout, terrasse, chéneaux), estimées d'après le développé.
          formula: partDeFeuille("longueur_noue", "developpe_noue", "feuilles_noue"),
          partage: true,
          postes: postesDeFeuille("longueur_noue", "developpe_noue", "feuilles_noue", "Noue"),
          unit: "u",
          core: true,
          exclusions: "Zinc plat, développé × longueur, découpé dans des feuilles de 2 × 1 m (§25.2).",
          precision: "pour {longueur_noue|ml} de noue, développé {developpe_noue|cm}",
          estimate: "Estimation d'après le développé : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §5 : arêtières (≈ 2,9 pièces/ml), un about par arêtier, closoir d'arêtier de 23 cm, un crochet par pièce à sec ;
      // §3 : en zinc, bande dév. 25 à 33 cm en longueurs de 3 m, ml × 1,05, pattes 3/ml.
      id: "aretier",
      trade: "roofing",
      label: "Arêtier (arêtières et closoir, ou bande zinc)",
      triggers: ["hip"],
      params: [
        LONGUEUR_PIECES_PARAM, feuillesDites("l'arêtier", "feuilles_aretier"),
        { key: "longueur_aretier", label: "Longueur d'arêtier", unit: "m", kind: "site_data", question: "Longueur d'arêtier ?", fromLineQuantity: true, textLabels: ["aretier", "aretiers"] },
        ARETIER_PARAM,
        ARETIER_FERME_PARAM,
        NB_ARETIERS_PARAM,
        DEVELOPPE_ARETIER_PARAM,
        // Banc du calcul (C11, 21 novembre 2026) : un arêtier en bande zinc est une pièce pliée comme les autres ; la réponse
        // « je plie » donnée une fois pour le devis vaut pour lui (des feuilles 2 × 1 m), sinon des bandes façonnées.
        FACONNAGE_BANDES_PARAM,
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "aretiere", family: "hip", label: "Arêtiers", usual: { text: "Arêtier courant (40 à 42 cm) : le modèle suit la tuile posée.", source: F, productId: "aretiere-standard" } },
        { key: "closoir", family: "hip_closure", label: "Closoir d'arêtier", usual: { text: "Closoir ventilé d'arêtier, 23 cm, rouleau de 5 m (§5).", source: F, productId: "closoir-aretier-5m" } },
        { key: "crochet", family: "hip_fixing", label: "Crochets d'arêtier", keywords: ["crochet"], usual: { text: "Pose à sec : un crochet par arêtier (§5).", source: F, productId: "crochet-aretier-standard" } },
        { key: "about", family: "hip_end", label: "Abouts d'arêtier", usual: { text: "Un about par arêtier (§5).", source: F, productId: "about-aretier-standard" } },
        // Greg, 5 décembre 2026 : « Arêtiers 13 m » sur un toit d'ardoises, répondu « en zinc », est une bande de zinc : la bande
        // est une forme d'achat de l'arêtier écrit (avant : rien de calculé, la ligne partait « À préciser »).
        { key: "bande", family: "hip_strip", label: "Arêtier zinc (bande)", formOf: "aretiere", keywords: ["en bande", "bande d'aretier", "bande aretier", "aretier zinc"], usual: { text: "Bande zinc en longueurs de 2 m (développé 25 à 33 cm, fiche couverture).", source: F, productId: "bande-aretier-zinc-standard" } },
        { key: "patte", family: "zinc_clip", label: "Pattes de fixation de l'arêtier zinc", keywords: ["patte"], usual: { text: "Trois pattes par mètre (§3).", source: F, productId: "patte-zinc-standard" } },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§48.6).", source: F, productId: "feuille-zinc-2x1" }, formOf: "bande" },
      ],
      constants: { ...ZINC_PLAT_CONSTANTS, pattes_par_metre: PATTES_PAR_METRE },
      needs: [
        {
          id: "aretieres",
          slot: "aretiere",
          when: "aretier_matiere < 2",
          formula: "longueur_aretier * aretiere.pieces_par_ml",
          unit: "u",
          core: true,
          exclusions: "Hors abouts (comptés à part) et rencontres avec le faîtage.",
          source: "definition",
          verification: { status: "verified", verifiedAt: "2026-10-01", verifiedBy: "BatiClair (définition d'un ratio au mètre)" },
          version: 1,
        },
        {
          id: "closoir-aretier",
          slot: "closoir",
          when: "aretier_matiere < 2",
          formula: "longueur_aretier",
          unit: "ml",
          core: true,
          exclusions: "Closoir sur toute la longueur de l'arêtier.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "crochets-aretier",
          slot: "crochet",
          when: "aretier_matiere < 2",
          formula: "longueur_aretier * aretiere.pieces_par_ml",
          unit: "u",
          core: true,
          exclusions: "Un crochet par arêtier posé à sec.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "abouts-aretier",
          slot: "about",
          when: "aretier_matiere < 2",
          formula: "nb_aretiers",
          unit: "u",
          core: true,
          exclusions: "Un about par arêtier (§5).",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-aretier-zinc",
          slot: "feuille",
          when: "si(aretier_matiere < 2, 9, si(aretier_ferme > 0, 9, faconnage)) < 2",
          formula: partDeFeuille("longueur_aretier", "developpe_aretier", "feuilles_aretier"),
          partage: true,
          postes: postesDeFeuille("longueur_aretier", "developpe_aretier", "feuilles_aretier", "Arêtier"),
          unit: "u",
          core: true,
          exclusions: "Zinc plat découpé dans des feuilles de 2 × 1 m (§48.6) ; chutes non réemployées.",
          precision: "pour {longueur_aretier|ml} d'arêtier, développé {developpe_aretier|cm}",
          // Les feuilles se partagent avec le faîtage : l'ⓘ nomme aussi l'arêtier (banc à la vraie IA, 11 décembre 2026, V2).
          hypothese: "Arêtier : {longueur_aretier|m} en bande de {developpe_aretier|cm}",
          estimate: "Estimation d'après le développé : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "bande-aretier-zinc",
          slot: "bande",
          when: "si(aretier_matiere < 2, 0, si(aretier_ferme > 0, 0, faconnage)) >= 2",
          formula: "longueur_aretier",
          unit: "ml",
          core: true,
          exclusions: "Recouvrements des longueurs couverts par la perte de 5 %.",
          precision: "{longueur_aretier|ml} d'arêtier à couvrir. Longueur du devis reprise telle quelle, sans recouvrement.",
          designation: "Arêtier {aspect_zinc} {epaisseur_zinc} mm, bande dév. {developpe_aretier|cm#}",
          precisionRequires: ["developpe_aretier", "aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "pattes-aretier-zinc",
          slot: "patte",
          when: "aretier_matiere >= 2",
          formula: "longueur_aretier * regle.pattes_par_metre",
          unit: "u",
          core: true,
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §11 : la fenêtre telle que le devis l'écrit (marque, taille), plus un raccord d'étanchéité par fenêtre, adapté à la
      // couverture (tuiles, ardoises, tuiles plates) et à la taille de la fenêtre.
      id: "fenetre-de-toit",
      trade: "roofing",
      label: "Fenêtre de toit et raccord d'étanchéité",
      triggers: ["roof_window"],
      // Retour du fondateur (2026-10-11) : deux fenêtres écrites sur deux lignes sont deux fenêtres, chacune sa taille et
      // son raccord, jamais une contradiction (« 114x118 » et « MK04 » sur le même devis).
      perLine: true,
      params: [
        { key: "nb_fenetres", label: "Nombre de fenêtres de toit", unit: "u", kind: "site_data", question: "Combien de fenêtres de toit ?", fromLineQuantity: true },
        RACCORD_COUVERTURE_PARAM,
        TAILLE_FENETRE_PARAM,
        POSE_FENETRES_PARAM,
      ],
      slots: [
        { key: "fenetre", family: "roof_window", label: "Fenêtres de toit", measureOnly: true, orderedAsWritten: true },
        { key: "raccord", family: "roof_window_flashing", keywords: ["raccord", "raccords"], label: "Raccords d'étanchéité", indissociable: true, usual: { text: "Un raccord par fenêtre de toit, adapté à la couverture (§11).", source: F, productId: "raccord-fenetre-toit" } },        { key: "isolation", family: "roof_window_insulation", label: "Kits d'isolation (type BDX)", usual: { text: "Un par fenêtre de toit, à sa taille (skill du fondateur).", source: SKILL_FONDATEUR, productId: "kit-isolation-fenetre" }, suggested: { label: "Kits d'isolation de fenêtre de toit (type BDX)" } },
        { key: "pare_vapeur", family: "roof_window_vapour", label: "Pare-vapeur de fenêtre de toit (type BBX)", usual: { text: "Un par fenêtre de toit, à sa taille (skill du fondateur).", source: SKILL_FONDATEUR, productId: "pare-vapeur-fenetre" }, suggested: { label: "Pare-vapeur de fenêtre de toit (type BBX)" } },
        { key: "collerette", family: "roof_window_collar", label: "Collerettes d'écran (type BFX)", usual: { text: "Un par fenêtre de toit, à sa taille (skill du fondateur).", source: SKILL_FONDATEUR, productId: "collerette-ecran-fenetre" }, suggested: { label: "Collerettes d'écran de fenêtre de toit (type BFX)" } },
        { key: "volet", family: "roof_window_shutter", label: "Volets roulants de fenêtre de toit", usual: { text: "Un par fenêtre de toit, à sa taille (skill du fondateur).", source: SKILL_FONDATEUR, productId: "volet-fenetre-toit" }, suggested: { label: "Volets roulants de fenêtre de toit" } },
        { key: "store", family: "roof_window_blind", label: "Stores de fenêtre de toit", usual: { text: "Un par fenêtre de toit, à sa taille (skill du fondateur).", source: SKILL_FONDATEUR, productId: "store-fenetre-toit" }, suggested: { label: "Stores de fenêtre de toit" } },
        { key: "habillage", family: "roof_window_lining", label: "Habillages intérieurs de fenêtre de toit", usual: { text: "Un par fenêtre de toit, à sa taille (skill du fondateur).", source: SKILL_FONDATEUR, productId: "habillage-fenetre-toit" }, suggested: { label: "Habillages intérieurs de fenêtre de toit" } },
      ],
      constants: {},
      needs: [
        // Greg, 7 décembre 2026 : le raccord d'étanchéité vient d'office avec la fenêtre (indissociable), à sa taille, choisi
        // selon la couverture du chantier (VELUX : EDW pour tuiles, EDL pour ardoises ; EKW / EKL combinés). Couverture inconnue :
        // la ligne reste, orange, avec UNE question (« pour tuiles, pour ardoises ou pour tuiles plates ? »).
        {
          id: "raccords",
          slot: "raccord",
          when: "raccord_couverture < 1",
          ligneEnAttente: true,
          formula: "si(pose_fenetres > 0, arrondi_sup(nb_fenetres / 2), nb_fenetres)",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre de toit, à sa taille ; deux fenêtres de toit côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords d'étanchéité {raccord_couverture}, {taille_fenetre}",
          hypothese: "Raccord ajouté avec la fenêtre de toit : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "raccords-tuiles",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(raccord_couverture + 10 * min(pose_fenetres, 1) - 0.5, 1.5 - (raccord_couverture + 10 * min(pose_fenetres, 1))) > 0",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre de toit, à sa taille ; deux fenêtres de toit côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords d'étanchéité pour tuiles (type EDW), {taille_fenetre}",
          hypothese: "Raccord tuile ajouté avec la fenêtre de toit : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "raccords-ardoises",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(raccord_couverture + 10 * min(pose_fenetres, 1) - 1.5, 2.5 - (raccord_couverture + 10 * min(pose_fenetres, 1))) > 0",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre, à sa taille ; deux fenêtres côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords d'étanchéité pour ardoises (type EDL), {taille_fenetre}",
          hypothese: "Raccord ardoise ajouté avec la fenêtre : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "raccords-tuiles-plates",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(raccord_couverture + 10 * min(pose_fenetres, 1) - 2.5, 3.5 - (raccord_couverture + 10 * min(pose_fenetres, 1))) > 0",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre, à sa taille ; deux fenêtres côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords d'étanchéité pour tuiles plates (type EDP), {taille_fenetre}",
          hypothese: "Raccord tuile plate ajouté avec la fenêtre : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_FAQ_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "raccords-combines-tuiles",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(min(raccord_couverture + 10 * min(pose_fenetres, 1) - 10.5, 11.5 - (raccord_couverture + 10 * min(pose_fenetres, 1))), 2.5 - nb_fenetres) > 0",
          formula: "arrondi_sup(nb_fenetres / 2)",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre, à sa taille ; deux fenêtres côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords combinés pour tuiles (type EKW), {taille_fenetre}",
          hypothese: "Un raccord combiné pour 2 fenêtres {pose_fenetres} : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "raccords-combines-ardoises",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(min(raccord_couverture + 10 * min(pose_fenetres, 1) - 11.5, 12.5 - (raccord_couverture + 10 * min(pose_fenetres, 1))), 2.5 - nb_fenetres) > 0",
          formula: "arrondi_sup(nb_fenetres / 2)",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre, à sa taille ; deux fenêtres côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords combinés pour ardoises (type EKL), {taille_fenetre}",
          hypothese: "Un raccord combiné pour 2 fenêtres {pose_fenetres} : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "raccords-combines-tuiles-plates",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(min(raccord_couverture + 10 * min(pose_fenetres, 1) - 12.5, 13.5 - (raccord_couverture + 10 * min(pose_fenetres, 1))), 2.5 - nb_fenetres) > 0",
          formula: "arrondi_sup(nb_fenetres / 2)",
          unit: "u",
          core: true,
          exclusions: "Un raccord par fenêtre, à sa taille ; deux fenêtres côte à côte ou superposées : un raccord combiné.",
          designation: "Raccords combinés pour tuiles plates, {taille_fenetre}",
          hypothese: "Un raccord combiné pour 2 fenêtres {pose_fenetres} : {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: F,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          // Zinc (joint debout, tasseaux) : VELUX ne vend pas de raccord tout fait, le raccord se façonne ; « penser à commander
          // le jeu de profilés dormant ZWC » (FAQ VELUX, pose sur zinc à joint debout avec EDE comme modèle). Un par fenêtre.
          id: "profiles-dormant-zinc",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(raccord_couverture - 4.5, 5.5 - raccord_couverture) > 0",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Sur zinc, le raccord se façonne au chantier : un jeu de profilés de dormant par fenêtre, à sa taille.",
          designation: "Jeux de profilés de dormant (type ZWC), {taille_fenetre}",
          hypothese: "Sur zinc, le raccord se façonne : profilés ZWC ajoutés avec la fenêtre, {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_FAQ_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          // Bac acier : VELUX donne trois voies (zinc façonné avec profilés ZWC, costière du fabricant du bac, EDW au-delà de
          // 15°, FAQ VELUX) ; tranché par Greg le 8 décembre 2026 : une ligne par fenêtre, à voir avec le négoce, sans calcul.
          id: "raccord-bac-acier",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(raccord_couverture - 3.5, 4.5 - raccord_couverture) > 0",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Sur bac acier, le raccord se choisit avec le négoce : EDW au-delà de 15°, ou la pièce du fabricant du bac.",
          designation: "Raccord sur bac acier : à voir avec ton négoce (raccord EDW au-delà de 15°, ou pièce du fabricant du bac), {taille_fenetre}",
          hypothese: "Sur bac acier, le raccord se choisit avec ton négoce, {taille_fenetre}",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_FAQ_RACCORDS,
          verification: GREG_VELUX_BAC,
          version: 1,
        },
        {
          // Plus de deux fenêtres posées ensemble (QUATTRO et autres combinaisons) : trop rare pour un calcul sûr ; une ligne,
          // à voir avec le négoce (Greg, 7 décembre 2026 : « pas de calcul, une ligne À voir avec ton négoce »).
          id: "raccords-combines-plus-de-deux",
          slot: "raccord",
          requires: ["raccord_couverture"],
          when: "min(min(pose_fenetres, 1) - 0.5, min(nb_fenetres - 2.5, 3.5 - raccord_couverture)) > 0",
          formula: "1",
          unit: "u",
          core: true,
          exclusions: "Plus de deux fenêtres posées ensemble : le raccord combiné se choisit avec le négoce.",
          designation: "Raccords combinés {raccord_couverture} (plus de 2 fenêtres posées ensemble) : à voir avec ton négoce, {taille_fenetre}",
          hypothese: "Plus de 2 fenêtres posées ensemble : le raccord se choisit avec ton négoce",
          hypotheseCle: "raccord_couverture",
          precisionRequires: ["raccord_couverture"],
          source: VELUX_RACCORDS,
          verification: GREG_VELUX,
          version: 1,
        },
        {
          id: "kit-isolation-fenetre",
          slot: "isolation",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un par fenêtre, à la taille de la fenêtre.",
          designation: "Kits d'isolation (type BDX), {taille_fenetre}",
          source: SKILL_FONDATEUR,
          verification: FOUNDER_SKILL,
          version: 1,
        },
        {
          id: "pare-vapeur-fenetre",
          slot: "pare_vapeur",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un par fenêtre, à la taille de la fenêtre.",
          designation: "Pare-vapeur de fenêtre (type BBX), {taille_fenetre}",
          source: SKILL_FONDATEUR,
          verification: FOUNDER_SKILL,
          version: 1,
        },
        {
          id: "collerette-ecran-fenetre",
          slot: "collerette",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un par fenêtre, à la taille de la fenêtre.",
          designation: "Collerettes d'écran (type BFX), {taille_fenetre}",
          source: SKILL_FONDATEUR,
          verification: FOUNDER_SKILL,
          version: 1,
        },
        {
          id: "volet-fenetre-toit",
          slot: "volet",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un par fenêtre, à la taille de la fenêtre.",
          designation: "Volets roulants de fenêtre de toit, {taille_fenetre}",
          source: SKILL_FONDATEUR,
          verification: FOUNDER_SKILL,
          version: 1,
        },
        {
          id: "store-fenetre-toit",
          slot: "store",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un par fenêtre, à la taille de la fenêtre.",
          designation: "Stores de fenêtre de toit, {taille_fenetre}",
          source: SKILL_FONDATEUR,
          verification: FOUNDER_SKILL,
          version: 1,
        },
        {
          id: "habillage-fenetre-toit",
          slot: "habillage",
          formula: "nb_fenetres",
          unit: "u",
          core: true,
          exclusions: "Un par fenêtre, à la taille de la fenêtre.",
          designation: "Habillages intérieurs de fenêtre de toit, {taille_fenetre}",
          source: SKILL_FONDATEUR,
          verification: FOUNDER_SKILL,
          version: 1,
        },
      ],
    },
    {
      id: "bandes-zinc",
      trade: "roofing",
      label: "Bandes zinc (solin, rive, égout, ventilation, couvre-joint)",
      triggers: ["zinc_strip"],
      // §48.6 : une pièce écrite = sa question (« Bande de ventilation en Z : tu façonnes ? »), jamais « Bandes zinc (…) ».
      perLine: true,
      params: [
        LONGUEUR_PIECES_PARAM, feuillesDites("cette bande", "feuilles_bande"),
        { key: "longueur_bande", label: "Longueur de bande", unit: "m", kind: "site_data", question: "Longueur de bande zinc ?", fromLineQuantity: true },
        DEVELOPPE_PARAM,
        FACONNAGE_BANDES_PARAM,
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "bande", family: "zinc_strip", label: "Bandes zinc façonnées", usual: { text: "Bandes façonnées par le fournisseur, longueurs de 2 m (§36.4).", source: F, productId: "bande-zinc-faconnee-standard" } },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§25.2).", source: F, productId: "feuille-zinc-2x1" }, formOf: "bande" },
        { key: "bobineau", family: "zinc_narrow_coil", label: "Bobineau zinc", usual: { text: "Bobineau de zinc au-delà de 6 ml de bande (réponse du fondateur).", source: FR_REPLY, productId: "bobineau-zinc" }, formOf: "bande" },
        { key: "mastic", family: "sealant", label: "Silicone ou mastic", usual: { text: "Silicone neutre compatible zinc, 1 cartouche par 8 ml de joint (§25.6).", source: F, productId: "cartouche-silicone-zinc" } },
        { key: "vis", family: "strip_screw", label: "Vis de bandes", usual: { text: "Vis inox 4 × 40, 4 par mètre (§25.5).", source: F, productId: "vis-inox-4x40" } },
        { key: "mortier", family: "solin_mortar", label: "Mortier de solin", keywords: ["mortier"], usual: { text: "Mortier pour solin, en sacs de 25 kg (§49.7).", source: F, productId: "mortier-solin-25" } },
      ],
      constants: {
        ...ZINC_PLAT_CONSTANTS,
        vis_par_ml: condition("4", "u/m", F, FOUNDER_DOC, "« Vis autoforeuses bandes de rive alu/zinc : 4/ml » (§25.5)."),
        // Retour du fondateur (2026-10-06) : « estimation indicative acceptable : 1 sac de ciment 35 kg + sable, à confirmer ».
        // §49.7 : « 1,5 à 2 kg par mètre linéaire de solin (Remmers ≈ 1,7 kg/ml, Technichem 1,5 à 2 kg/ml) » ; 2 kg retenus.
        mortier_solin_par_ml: MORTIER_SOLIN_PAR_ML,
      },
      derived: [
        POIDS_PLAT_DERIVED,
        { key: "ml_zinc", label: "Longueur de zinc, marge comprise", unit: "m", formula: "longueur_bande * regle.marge_bandes", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        ...bobineauDerived("developpe"),
      ],
      needs: [
        {
          id: "bandes-faconnees",
          slot: "bande",
          when: "faconnage >= 2",
          formula: "arrondi_sup(longueur_bande / regle.longueur_bande_2m)",
          unit: "u",
          core: true,
          exclusions: "Longueurs de 2 m, ml ÷ 2 arrondi sup. (§1) ; fixations à part.",
          // Greg, 21 novembre 2026 : ml du devis ÷ 2, arrondi au-dessus, rien pour les jonctions ; la ligne le dit.
          precision: "{longueur_bande|ml} à couvrir, développé {developpe|cm}. Longueur du devis reprise telle quelle, sans recouvrement.",
          // §50.7 : la pièce porte son nom d'ouvrage, tel que le devis l'écrit (« Bande de ventilation en Z… »).
          // G1 (4 décembre 2026) : le développé fait l'article au comptoir ; il est écrit sur la ligne, jamais en double
          // quand le devis le dit déjà dans le nom de la pièce.
          designation: "{piece}, {aspect_zinc} {epaisseur_zinc} mm, dév. {developpe|cm}",
          // Une bande commandée façonnée se fabrique à son développé : le fournisseur ne peut pas le deviner.
          precisionRequires: ["developpe", "aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-bandes",
          slot: "feuille",
          when: "faconnage < 2",
          // §48.6 : « 1 feuille 2 × 1 m, développé 25 cm → 4 bandes de 2 m = 8 m par feuille ; 8 m de porte-solin ⇒ 1 feuille ».
          formula: partDeFeuille("longueur_bande", "developpe", "feuilles_bande"),
          partage: true,
          postes: postesDeFeuille("longueur_bande", "developpe", "feuilles_bande", "{piece}"),
          unit: "u",
          core: true,
          exclusions: "Zinc plat, développé × longueur, découpé dans des feuilles de 2 × 1 m (§25.2) ; chutes non réemployées.",
          // §45.5 : une feuille dont on ne sait pas à quoi elle sert n'a rien à faire dans la liste.
          precision: "pour {longueur_bande|ml} de bande, développé {developpe|cm}",
          estimate: "Estimation d'après le développé : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        // §45.8 : suggérés (« On ajoute ? »), jamais d'office : non « cœur » de l'ouvrage.
        {
          id: "mastic-bandes",
          slot: "mastic",
          formula: "longueur_bande",
          unit: "ml",
          core: false,
          exclusions: "Un joint sur toute la longueur des bandes (solins, couvertines) ; 1 cartouche par 8 ml.",
          precision: "pour {longueur_bande|ml} de joint",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "vis-bandes",
          slot: "vis",
          formula: "longueur_bande * regle.vis_par_ml",
          unit: "u",
          core: false,
          exclusions: "4 vis par mètre de bande (§25.5).",
          precision: "4 par mètre, {longueur_bande|ml} de bande",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        // Seulement quand le devis cite le mortier (non « cœur ») : la ligne sort orange, « Quantité à confirmer ».
        {
          id: "mortier-solin",
          slot: "mortier",
          // §49.7 : 2 kg de mortier d'étanchéité par mètre de solin, en sacs de 25 kg.
          formula: "longueur_bande * regle.mortier_solin_par_ml",
          unit: "kg",
          core: false,
          exclusions: "Mortier du solin cité au devis : 2 kg par mètre linéaire de solin (§49.7).",
          precision: "{longueur_bande|ml} × {regle.mortier_solin_par_ml|kg/m#} kg/ml",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §48.7 : la bande porte-solin peut être achetée toute prête ou façonnée : sa propre question « tu la façonnes ? »
      // (§48.6, pièce par pièce), jamais la réponse des bandes de rive. Son mortier, s'il est écrit, la suit (orange).
      id: "bande-porte-solin",
      trade: "roofing",
      label: "Bande porte-solin zinc",
      triggers: ["solin_support"],
      params: [
        LONGUEUR_PIECES_PARAM, feuillesDites("le porte-solin", "feuilles_porte_solin"),
        { key: "longueur_bande", label: "Longueur de bande", unit: "m", kind: "site_data", question: "Longueur de bande porte-solin ?", fromLineQuantity: true, ownOnly: true },
        // Greg, 27 décembre 2026 : le porte-solin du catalogue (LAHERA, développé 100) est posé par la lecture sur une ligne de
        // porte-solin seule (`lecture.ts`, « le solin du catalogue ») ; une autre pièce rangée ici garde la bande de 33 cm.
        DEVELOPPE_PARAM,
        FACONNAGE_BANDES_PARAM,
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "porte_solin", family: "solin_support", label: "Bandes porte-solin", usual: { text: "Bande porte-solin, longueurs de 2 m (§7).", source: F, productId: "porte-solin-standard" } },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§25.2).", source: F, productId: "feuille-zinc-2x1" }, formOf: "porte_solin" },
        { key: "mortier", family: "solin_mortar", label: "Mortier de solin", keywords: ["mortier"], usual: { text: "Mortier pour solin, en sacs de 25 kg (§49.7).", source: F, productId: "mortier-solin-25" } },
        { key: "mastic", family: "sealant", label: "Silicone ou mastic", usual: { text: "Silicone neutre compatible zinc, 1 cartouche par 8 ml de joint (§25.6).", source: F, productId: "cartouche-silicone-zinc" } },
      ],
      constants: {
        ...ZINC_PLAT_CONSTANTS,
        // §49.7 : « 1,5 à 2 kg par mètre linéaire de solin (Remmers ≈ 1,7 kg/ml, Technichem 1,5 à 2 kg/ml) » ; 2 kg retenus.
        mortier_solin_par_ml: MORTIER_SOLIN_PAR_ML,
      },
      derived: [{ key: "ml_zinc", label: "Longueur de zinc, marge comprise", unit: "m", formula: "longueur_bande * regle.marge_bandes", shown: true, source: F, verification: FOUNDER_DOC, version: 1 }],
      needs: [
        {
          id: "porte-solin-faconnees",
          slot: "porte_solin",
          when: "faconnage >= 2",
          formula: "arrondi_sup(longueur_bande / regle.longueur_bande_2m)",
          unit: "u",
          core: true,
          exclusions: "Longueurs de 2 m, ml ÷ 2 arrondi sup. (§1).",
          // Greg, 21 novembre 2026 : ml du devis ÷ 2, arrondi au-dessus, rien pour les jonctions ; la ligne le dit.
          precision: "{longueur_bande|ml} à couvrir, développé {developpe|cm}. Longueur du devis reprise telle quelle, sans recouvrement.",
          designation: "Bandes porte-solin {aspect_zinc} {epaisseur_zinc} mm",
          precisionRequires: ["developpe", "aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-porte-solin",
          slot: "feuille",
          when: "faconnage < 2",
          formula: partDeFeuille("longueur_bande", "developpe", "feuilles_porte_solin"),
          partage: true,
          postes: postesDeFeuille("longueur_bande", "developpe", "feuilles_porte_solin", "Bande porte-solin"),
          unit: "u",
          core: true,
          exclusions: "Zinc plat découpé dans des feuilles de 2 × 1 m (§48.6) ; chutes non réemployées.",
          precision: "pour {longueur_bande|ml} de porte-solin, développé {developpe|cm}",
          estimate: "Estimation d'après le développé : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "mortier-porte-solin",
          slot: "mortier",
          // §49.7 : 2 kg de mortier d'étanchéité par mètre de solin, en sacs de 25 kg.
          formula: "longueur_bande * regle.mortier_solin_par_ml",
          unit: "kg",
          core: false,
          exclusions: "Mortier du solin cité au devis : 2 kg par mètre linéaire de solin (§49.7).",
          precision: "{longueur_bande|ml} × {regle.mortier_solin_par_ml|kg/m#} kg/ml",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        // §49.1 point 4 : « silicone si des solins ou abergements sont écrits », seulement sur le « oui » consommables.
        {
          id: "mastic-porte-solin",
          slot: "mastic",
          formula: "longueur_bande",
          unit: "ml",
          core: false,
          consumable: true,
          consumableFor: "porte_solin",
          exclusions: "Un joint sur toute la longueur du porte-solin ; 1 cartouche par 8 ml (§25.6).",
          precision: "pour {longueur_bande|ml} de joint de solin",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §12 : « Bavettes et solins plomb : ml × 1,1 » ; commandé en rouleaux (réponse du fondateur), largeur lue sinon
      // 30 cm, épaisseur 1,5 mm par défaut. La longueur du rouleau (§12 : « 3 à 6 m ») reste à confirmer.
      id: "bandes-plomb",
      trade: "roofing",
      label: "Bandes de plomb (rouleaux)",
      triggers: ["lead_strip"],
      params: [
        { key: "longueur_plomb", label: "Longueur de bande de plomb", unit: "m", kind: "site_data", question: "Longueur de bande de plomb ?", fromLineQuantity: true },
        LARGEUR_PLOMB_PARAM,
        EPAISSEUR_PLOMB_PARAM,
      ],
      slots: [{ key: "plomb", family: "lead_strip", label: "Plomb en rouleau", usual: { text: "Plomb laminé en rouleau (§12).", source: FR_REPLY_DESCENTES, productId: "plomb-rouleau" } }],
      constants: {
        marge_bandes: ZINC_PLAT_CONSTANTS.marge_bandes,
        // Recherche du 20/11/2026 : bandes de plomb jusqu'à 30 cm vendues en 10 m (aussi 5 et 2 m), Le Plomb Français et
        // D'Huart Industrie ; aucun rouleau de 3 ou 6 m trouvé. Avant : 6 m, à confirmer.
        rouleau_plomb: rule("10", "m", F, PLOMB_VERIFIE, "rouleau de plomb de {v} (bande jusqu'à 30 cm)"),
        rouleau_plomb_large: rule("5", "m", F, PLOMB_VERIFIE, "rouleau de plomb de {v} (bande de plus de 30 cm)"),
        largeur_bande_plomb_max: rule("30", "cm", F, PLOMB_VERIFIE, "bande de plomb en rouleau de 10 m jusqu'à {v} de large"),
      },
      needs: [
        {
          id: "rouleaux-plomb",
          slot: "plomb",
          when: "largeur_plomb <= regle.largeur_bande_plomb_max",
          formula: "arrondi_sup(longueur_plomb * regle.marge_bandes / regle.rouleau_plomb)",
          unit: "u",
          core: true,
          exclusions: "Bande à la longueur du devis, + 10 % de recouvrements et de façon.",
          designation: "Plomb laminé {epaisseur_plomb} mm, rouleau largeur {largeur_plomb|cm#} cm × 10 m",
          precision: "{longueur_plomb|ml} de bande",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "rouleaux-plomb-larges",
          slot: "plomb",
          when: "largeur_plomb > regle.largeur_bande_plomb_max",
          formula: "arrondi_sup(longueur_plomb * regle.marge_bandes / regle.rouleau_plomb_large)",
          unit: "u",
          core: true,
          exclusions: "Bande à la longueur du devis, + 10 % de recouvrements et de façon.",
          designation: "Plomb laminé {epaisseur_plomb} mm, rouleau largeur {largeur_plomb|cm#} cm × 5 m",
          precision: "{longueur_plomb|ml} de bande",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §12 : « Cuivre en bande (0,6 mm) : mêmes règles que le zinc (section 7) ». Commandé façonné : longueurs de 2 m ;
      // façonné sur place : feuilles 2 × 1 m jusqu'à 6 ml, bobine au mètre au-delà, à la largeur du cuivre qui contient
      // le développé (largeurs courantes 500, 600, 670 mm : à confirmer).
      id: "bandes-cuivre",
      trade: "roofing",
      label: "Bandes cuivre (façonnées, feuilles ou bobine)",
      triggers: ["copper_strip"],
      params: [
        LONGUEUR_PIECES_PARAM, feuillesDites("le cuivre", "feuilles_cuivre"),
        { key: "longueur_bande", label: "Longueur de bande", unit: "m", kind: "site_data", question: "Longueur de bande cuivre ?", fromLineQuantity: true },
        DEVELOPPE_CUIVRE_PARAM,
        FACONNAGE_CUIVRE_PARAM,
        EPAISSEUR_CUIVRE_PARAM,
      ],
      slots: [
        { key: "bande", family: "copper_strip", label: "Bandes cuivre façonnées", usual: { text: "Bandes façonnées par le fournisseur, longueurs de 2 m (comme le zinc).", source: F, productId: "bande-cuivre-faconnee" } },
        { key: "feuille", family: "copper_sheet", label: "Feuilles cuivre 2 × 1 m", usual: { text: "Feuilles de cuivre 2 × 1 m, façonnées sur place.", source: F, productId: "feuille-cuivre-2x1" }, formOf: "bande" },
        { key: "bobine", family: "copper_coil", label: "Cuivre en bobine", usual: { text: "Cuivre en bobine au mètre au-delà de 6 ml.", source: FR_REPLY, productId: "bobine-cuivre" }, formOf: "bande" },
      ],
      constants: {
        marge_bandes: ZINC_PLAT_CONSTANTS.marge_bandes,
        // Audit 2026-10-10 : une seule règle par calcul, celles du zinc (longueurs de 2 m §1, feuilles §48.6, bobine au-delà de 6 ml).
        longueur_bande_2m: ZINC_PLAT_CONSTANTS.longueur_bande_2m,
        longueur_feuille: ZINC_PLAT_CONSTANTS.longueur_feuille,
        largeur_feuille: ZINC_PLAT_CONSTANTS.largeur_feuille,
        seuil_bobineau: ZINC_PLAT_CONSTANTS.seuil_bobineau,
        cuivre_500: rule("500", "mm", F, todo("Largeurs courantes du cuivre en bobine : 500, 600, 670 mm, à confirmer."), "bobine de cuivre de {v}"),
        cuivre_600: rule("600", "mm", F, todo("Largeurs courantes du cuivre en bobine : 500, 600, 670 mm, à confirmer."), "bobine de cuivre de {v}"),
        cuivre_670: rule("670", "mm", F, todo("Largeurs courantes du cuivre en bobine : 500, 600, 670 mm, à confirmer."), "bobine de cuivre de {v}"),
      },
      derived: [
        { key: "ml_cuivre", label: "Longueur de cuivre, marge comprise", unit: "m", formula: "longueur_bande * regle.marge_bandes", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        {
          key: "largeur_bobine_cuivre",
          label: "Largeur de la bobine de cuivre",
          unit: "mm",
          formula: "si(developpe_cuivre <= regle.cuivre_500, regle.cuivre_500, si(developpe_cuivre <= regle.cuivre_600, regle.cuivre_600, regle.cuivre_670))",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
      needs: [
        {
          id: "bandes-cuivre-faconnees",
          slot: "bande",
          when: "faconnage >= 2",
          formula: "arrondi_sup(ml_cuivre / regle.longueur_bande_2m)",
          unit: "u",
          core: true,
          exclusions: "Longueurs de 2 m, ml ÷ 2 arrondi sup. (§1).",
          precision: "{longueur_bande|ml} à couvrir, développé {developpe_cuivre|cm}",
          designation: "Bandes cuivre façonnées {epaisseur_cuivre} mm",
          precisionRequires: ["developpe_cuivre"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-cuivre",
          slot: "feuille",
          when: "si(faconnage < 2, si(longueur_bande > regle.seuil_bobineau, 0, 1), 0)",
          formula: partDeFeuille("ml_cuivre", "developpe_cuivre", "feuilles_cuivre"),
          partage: true,
          postes: postesDeFeuille("ml_cuivre", "developpe_cuivre", "feuilles_cuivre", "Cuivre"),
          unit: "u",
          core: true,
          exclusions: "Cuivre plat, développé × longueur, découpé dans des feuilles de 2 × 1 m.",
          precision: "pour façonner {longueur_bande|ml} de bande, développé {developpe_cuivre|cm}",
          designation: "Feuilles cuivre 2 × 1 m, {epaisseur_cuivre} mm",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "bobine-cuivre",
          slot: "bobine",
          when: "si(faconnage < 2, si(longueur_bande > regle.seuil_bobineau, 1, 0), 0)",
          formula: "ml_cuivre",
          unit: "m",
          core: true,
          exclusions: "La plus petite largeur qui contient le développé ; la longueur de bande, marge comprise.",
          precision: "pour façonner {longueur_bande|ml} de bande",
          designation: "Cuivre en bobine largeur {largeur_bobine_cuivre|mm#} mm, {epaisseur_cuivre} mm",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      id: "abergement-cheminee",
      trade: "roofing",
      label: "Abergement de cheminée (zinc + porte-solin)",
      triggers: ["chimney_flashing"],
      params: [
        {
          key: "perimetre_cheminee",
          label: "Périmètre d'une cheminée",
          unit: "m",
          kind: "site_data",
          // HYPOTHÈSE = QUESTION (Greg, 5 décembre 2026) : « J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ? »,
          // « Oui, 1 × 1 m » ou « Non, je donne les dimensions ». La cheminée moyenne de 1 × 1 m est la valeur de Greg. Avant : le
          // périmètre en boutons (2, 3, 4, 5 m), puis le nombre de feuilles de l'entourage.
          question: "J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ?",
          // Faux couvreur D46-r19 (5 décembre 2026, juge : « une cheminée » à la question, « 2 cheminées » sur la ligne) : la question dit
          // le nombre que le devis écrit.
          questionSelon: { param: "nb_cheminees", textes: Object.fromEntries([2, 3, 4, 5, 6, 7, 8, 9].map((n) => [String(n), `J'ai vu ${n} cheminées. J'ai pris 1 m × 1 m en moyenne pour chacune, ça te va ?`])) },
          textLabels: ["perimetre", "perimetre de cheminee"],
          choices: [{ label: "Oui, 1 × 1 m", value: "4", dit: ["oui", "ok", "ca me va", "ça me va", "1 x 1", "1 × 1"] }],
          autre: "Non, je donne les dimensions",
          rectangle: { largeur: "largeur_cheminee", profondeur: "profondeur_cheminee", oui: { perimetre: "4", largeur: "1", profondeur: "1" } },
          toujoursDemandee: true,
          // Greg, 13 décembre 2026 : le nombre de feuilles dit, la taille de la cheminée ne se demande plus (1 × 1 m, ⓘ).
          parDefautAvec: { param: "feuilles_cheminee", valeur: "4" },
          hint: "Largeur × profondeur de la souche, par exemple 1,2 × 0,8.",
        },
        {
          // UNE VALEUR TECHNIQUE SE CHERCHE, UN DOUTE SE DEMANDE (Greg, 1er janvier 2027) : l'entourage que l'artisan façonne, dit sans
          // dimensions, fait UNE question à boutons pour toutes les cheminées. Les boutons sont des cotes de la fiche Edilians ; une
          // taille donnée est comptée par la règle des feuilles (devant, derrière, côtés) ; « Je ne sais pas » ou question passée :
          // une feuille par cheminée (`regle.feuilles_par_cheminee`), dite sur la ligne et modifiable. Jamais demandée par le
          // moteur lui-même : posée par l'écran de lecture, à la place de « combien de feuilles ? ».
          key: "souche_cheminee",
          label: "Dimensions de la souche de cheminée",
          unit: "m",
          kind: "site_data",
          question: "Souche de cheminée : quelles dimensions ?",
          hint: "Largeur × profondeur de la souche, par exemple 50 × 40.",
          choices: [
            { label: "30 × 30 cm", value: "1.2", dit: ["30 par 30", "30 x 30", "30 sur 30"] },
            { label: "40 × 40 cm", value: "1.6", dit: ["40 par 40", "40 x 40", "40 sur 40"] },
            { label: "45 × 45 cm", value: "1.8", dit: ["45 par 45", "45 x 45", "45 sur 45"] },
            { label: "60 × 40 cm", value: "2", dit: ["60 par 40", "60 x 40", "60 sur 40"] },
          ],
          autre: "Autre",
          rectangle: {
            largeur: "largeur_cheminee",
            profondeur: "profondeur_cheminee",
            oui: { perimetre: "1.6", largeur: "0.4", profondeur: "0.4" },
            tailles: [
              { perimetre: "1.2", largeur: "0.3", profondeur: "0.3" },
              { perimetre: "1.8", largeur: "0.45", profondeur: "0.45" },
              { perimetre: "2", largeur: "0.6", profondeur: "0.4" },
            ],
            inconnu: { param: "feuilles_cheminee", regle: "feuilles_par_cheminee", dire: "1 feuille par cheminée, par défaut : ajuste selon la taille de la souche" },
          },
          toujoursDemandee: true,
          neverAsk: true,
        },
        LONGUEUR_PIECES_PARAM, feuillesDites("l'entourage de ta cheminée", "feuilles_cheminee"),
        // Greg, 23 novembre 2026 : « c'est du sur-mesure (un devant, un derrière, des noquets) ». La taille de la souche se lit
        // au devis ; sans elle, ni calcul ni question de taille : « combien de feuilles de zinc te faut-il ? ».
        longueurLue("largeur_cheminee", "Largeur de la cheminée"),
        longueurLue("profondeur_cheminee", "Profondeur de la cheminée"),
        { key: "nb_cheminees", label: "Nombre de cheminées", unit: "u", kind: "site_data", question: "Combien de cheminées ?", fromLineQuantity: true, textLabels: ["cheminee"] },
        FACONNAGE_BANDES_PARAM,
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "abergement", family: "chimney_flashing", label: "Abergement de cheminée", measureOnly: true },
        { key: "bande", family: "zinc_strip", label: "Bandes zinc façonnées (dév. 330 mm)", usual: { text: "Bandes façonnées par le fournisseur, longueurs de 2 m, développé 33 cm (§7).", source: F, productId: "bande-zinc-faconnee-standard" }, formOf: "abergement" },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§25.2).", source: F, productId: "feuille-zinc-2x1" }, formOf: "abergement" },
        { key: "bobineau", family: "zinc_narrow_coil", label: "Bobineau zinc", usual: { text: "Bobineau de zinc au-delà de 6 ml de zinc (réponse du fondateur).", source: FR_REPLY, productId: "bobineau-zinc" }, formOf: "abergement" },
        { key: "porte_solin", family: "solin_support", label: "Bandes porte-solin", keywords: ["solin", "porte-solin"], usual: { text: "Bande porte-solin au périmètre, longueurs de 2 m (§7).", source: F, productId: "porte-solin-standard" }, suggested: { label: "Bandes porte-solin de l'abergement" } }, // Greg, 21 novembre 2026 : non dite au devis, elle ne sort plus d'office (avant : forme d'achat de l'abergement), elle est proposée en suggestion
      ],
      constants: {
        ...ZINC_PLAT_CONSTANTS,
        coef_abergement: condition("1.3", "u", F, FOUNDER_DOC, "« périmètre cheminée × 1,3 en ml de zinc » (§7)."),
        // Greg, 1er janvier 2027 : taille de la souche inconnue (« Je ne sais pas »), une feuille de 2 × 1 m par cheminée.
        feuilles_par_cheminee: condition("1", "u", EDILIANS_ABERGEMENTS, EDILIANS_ABERGEMENTS_VERIFIE, "Souches standard de 26 × 26 à 60 × 40 cm (Edilians) : devant, derrière et deux côtés tiennent dans une feuille de 2 × 1 m (environ 1 m² pour une 60 × 40)."),
        // Abergement sur mesure (Greg, 23 novembre 2026 ; recherche `recherche/abergement-cheminee-2026-11-23.md`). Aucune source
        // ne chiffre la consommation : les cotes sont déduites des minimums des règles de l'art, à confirmer par Greg.
        retour_devant: condition("0.11", "m", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Devant : largeur de la souche + 10 à 12 cm de chaque côté (guides du ministère de la Culture, ardoises et tuiles plates)."),
        retour_derriere: condition("0.135", "m", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Derrière : largeur de la souche + 12 à 15 cm de chaque côté (guides du ministère de la Culture)."),
        developpe_devant: condition("300", "mm", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Relevé 9 à 10 cm (NF DTU 40.11, 40.41) + bavette 15 à 20 cm sur la couverture : environ 30 cm (déduit)."),
        developpe_derriere: condition("500", "mm", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Relevé 10 à 15 cm + fond de 3 à 4 pureaux + recouvrement 6 cm : environ 50 cm (déduit ; Le Plomb Français : coupé ≈ 500 mm)."),
        developpe_cote: condition("250", "mm", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Côté : couloir de 10 cm + relevé de 9 cm + pince (NF DTU 40.211 §5.5.8.1.1), ou noquets découpés dans une bande de 25 : environ 25 cm (déduit)."),
        allonge_cote: condition("0.2", "m", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Côté : profondeur de la souche + recouvrement de la bavette en bas + retour de la besace en haut (déduit)."),
        chute_coupe: condition("0.1", "m", RECH_ABERGEMENT, ABERGEMENT_DEDUIT, "Chute de coupe gardée entre deux pièces tirées de la même bande de 2 m (déduit)."),
        developpe_abergement: condition("330", "mm", F, FOUNDER_DOC, "« dév. 33 à 40 cm » (§7) : 33 cm retenu."),
      },
      derived: [
        POIDS_PLAT_DERIVED,
        { key: "ml_zinc", label: "Longueur de zinc façonné", unit: "m", formula: "nb_cheminees * perimetre_cheminee * regle.coef_abergement", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        { key: "ml_solin", label: "Longueur de solin", unit: "m", formula: "nb_cheminees * perimetre_cheminee", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        ...bobineauDerived("regle.developpe_abergement"),
      ],
      needs: [
        {
          id: "bandes-abergement",
          slot: "bande",
          when: "faconnage >= 2",
          formula: "arrondi_sup(ml_zinc / regle.longueur_bande_2m)",
          // Faux couvreur D46-r28 (5 décembre 2026, juge : « 12 m d'abergement pour 8 m de solin, d'où ? ») : le calcul se dit
          // sur la ligne (périmètre × 1,3 du §7, pour les recouvrements et retours).
          postes: [{ id: "abergement", libelle: "{= ml_zinc} m de zinc (tour des cheminées × 1,3 pour les retours, §7) ÷ 2 m : {= arrondi_sup(ml_zinc / regle.longueur_bande_2m)} bandes", formule: "arrondi_sup(ml_zinc / regle.longueur_bande_2m)" }],
          hypothese: ["Compté pour {nb_cheminees|pluriel:cheminée:cheminées} de {largeur_cheminee|m} × {profondeur_cheminee|m}, tour × 1,3 pour les retours", "Compté pour {nb_cheminees|pluriel:cheminée:cheminées} de {perimetre_cheminee|m} de tour, × 1,3 pour les retours"],
          hypotheseCle: "perimetre_cheminee",
          hypotheseSupposee: true,
          unit: "u",
          core: true,
          exclusions: "Quatre côtés, développé 33 cm ; longueurs de 2 m, ml ÷ 2 arrondi sup. (§1).",
          designation: "Bandes d'abergement {aspect_zinc} {epaisseur_zinc} mm, dév. 33 cm",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "feuilles-abergement",
          slot: "feuille",
          when: "faconnage < 2",
          // Greg, 23 novembre 2026 : taille de la souche au devis → devant + derrière + côtés, en bandes de 2 m dans la largeur de
          // la feuille (comme toute pièce pliée) ; sinon le nombre de feuilles dit par l'artisan.
          formula: `si(largeur_cheminee / regle.longueur_feuille > 0, si(profondeur_cheminee / regle.longueur_feuille > 0, ${ABERGEMENT_CALCULE}, feuilles_cheminee), feuilles_cheminee)`,
          partage: true,
          postes: [
            { id: "devant", libelle: "Cheminée, devant : {largeur_cheminee|m} + 2 retours de 11 cm, bande de 30 cm", formule: `si(largeur_cheminee / regle.longueur_feuille > 0, si(profondeur_cheminee / regle.longueur_feuille > 0, ${ABERG_DEVANT}, 0), 0)`, cle: "largeur_cheminee" },
            { id: "derriere", libelle: "Cheminée, derrière : {largeur_cheminee|m} + 2 retours de 13,5 cm, bande de 50 cm", formule: `si(largeur_cheminee / regle.longueur_feuille > 0, si(profondeur_cheminee / regle.longueur_feuille > 0, ${siCotesDansLeReste("0", ABERG_DERRIERE)}, 0), 0)` },
            { id: "derriere_cotes", libelle: "Cheminée, derrière ({largeur_cheminee|m} + 2 retours de 13,5 cm) et les deux côtés ({profondeur_cheminee|m} + 20 cm) dans la même bande de 50 cm", formule: `si(largeur_cheminee / regle.longueur_feuille > 0, si(profondeur_cheminee / regle.longueur_feuille > 0, ${siCotesDansLeReste(ABERG_DERRIERE, "0")}, 0), 0)`, cle: "profondeur_cheminee" },
            { id: "cotes", libelle: "Cheminée, côtés : 2 × ({profondeur_cheminee|m} + 20 cm), bandes de 25 cm", formule: `si(largeur_cheminee / regle.longueur_feuille > 0, si(profondeur_cheminee / regle.longueur_feuille > 0, ${ABERG_COTES}, 0), 0)`, cle: "profondeur_cheminee" },
            { id: "dites", libelle: "Tour de cheminée : {feuilles_cheminee|pluriel:feuille:feuilles}", formule: "si(largeur_cheminee / regle.longueur_feuille > 0, si(profondeur_cheminee / regle.longueur_feuille > 0, 0, feuilles_cheminee), feuilles_cheminee)", cle: "feuilles_cheminee" },
          ],
          unit: "u",
          core: true,
          exclusions: "Zinc plat, développé 33 cm × longueur, découpé dans des feuilles de 2 × 1 m (§25.2).",
          precision: "pour façonner l'entourage de la cheminée (devant, derrière, côtés)",
          estimate: "Estimation d'après les minimums des règles de l'art : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          hypothese: "Compté pour {nb_cheminees|pluriel:cheminée:cheminées} de {largeur_cheminee|m} × {profondeur_cheminee|m}",
          hypotheseCle: "perimetre_cheminee",
          hypotheseSupposee: true,
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "porte-solin-abergement",
          slot: "porte_solin",
          formula: "arrondi_sup(ml_solin / regle.longueur_bande_2m)",
          // Faux couvreur D46-r13 (5 décembre 2026, juge : « 4 bandes pour 4 m de périmètre ? ») : le calcul se dit sur la ligne.
          postes: [{ id: "solin", libelle: "{= ml_solin} m de solin (périmètre × nombre de cheminées) ÷ 2 m : {= arrondi_sup(ml_solin / regle.longueur_bande_2m)} bandes", formule: "arrondi_sup(ml_solin / regle.longueur_bande_2m)" }],
          // HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : la dimension retenue, sous l'article.
          hypothese: ["Compté pour {nb_cheminees|pluriel:cheminée:cheminées} de {largeur_cheminee|m} × {profondeur_cheminee|m}, soit {= ml_solin} m de solin", "Compté pour {nb_cheminees|pluriel:cheminée:cheminées} de {perimetre_cheminee|m} de tour, soit {= ml_solin} m de solin"],
          hypotheseCle: "perimetre_cheminee",
          hypotheseSupposee: true,
          unit: "u",
          core: true,
          exclusions: "Bande porte-solin au périmètre ; vis et chevilles à part (3 par ml, §7).",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // Réponse du fondateur (2026-10-04) : « une embase par sortie, adaptée à la couverture (embase plomb pour ardoise et
      // tuile, platine zinc soudée pour zinc), au diamètre du conduit, plus un chapeau. Collerette d'étanchéité seulement
      // pour un conduit de fumée (solin). Question à boutons Ø 80 / 100 / 125 / 150 / 180 ou VMC, plus fumée / ventilation. »
      id: "sortie-de-toit",
      trade: "roofing",
      section: "singulier",
      label: "Sortie de toit",
      triggers: ["roof_outlet"],
      params: [
        // Greg, 12 décembre 2026 : « on commande des fournitures, jamais du travail ». Une sortie que l'artisan façonne
        // lui-même (« sortie Ø125 que je façonne ») se commande en zinc : sa part de feuille, réunie aux autres feuilles.
        {
          key: "sortie_faconnee",
          label: "Sortie façonnée par l'artisan",
          unit: "u",
          kind: "site_data",
          question: "Ta sortie de toit : tu la façonnes ?",
          neverAsk: true,
          default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "façonnage non dit", sur: true },
          choices: [
            { label: "Oui", value: "1" },
            { label: "Non", value: "0" },
          ],
          textValues: [{ value: "1", keywords: ["faconne", "faconnee", "faconner", "faconnes", "faconnage", "que je fais", "fabrique", "fabriquee"] }],
        },
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
        { key: "nb_sorties", label: "Nombre de sorties de toit", unit: "u", kind: "site_data", question: "Combien de sorties de toit ?", fromLineQuantity: true },
        {
          key: "diametre_sortie",
          label: "Diamètre du conduit",
          unit: "mm",
          kind: "site_data",
          question: "Sortie de toit : quel diamètre ?",
          hint: "Le fournisseur en a besoin pour chiffrer la bonne embase et le bon chapeau.",
          textLabels: ["diametre", "diam", "ø"],
          textValues: [{ value: "0", keywords: ["vmc"] }],
          choices: [
            { label: "Ø 80", value: "80" },
            { label: "Ø 100", value: "100" },
            { label: "Ø 125", value: "125" },
            { label: "Ø 150", value: "150" },
            { label: "Ø 180", value: "180" },
            { label: "VMC", value: "0" },
          ],
          display: { "80": "Ø 80", "100": "Ø 100", "125": "Ø 125", "150": "Ø 150", "180": "Ø 180", "0": "VMC" },
        },
        {
          key: "usage_sortie",
          label: "Usage du conduit",
          unit: "u",
          kind: "site_data",
          question: "Sortie de toit : conduit de fumée ou ventilation ?",
          hint: "Un conduit de fumée demande une collerette d'étanchéité (solin).",
          textValues: [
            { value: "1", keywords: ["fumee", "conduit de fumee", "poele", "insert", "chaudiere"] },
            // « pour VMC », « pour chute/évent » (D-2026-024) : une ventilation (VMC, ventilation primaire des eaux usées).
            { value: "2", keywords: ["ventilation", "extraction", "aeration", "vmc", "event", "chute event", "ventilation primaire"] },
          ],
          choices: [
            { label: "Conduit de fumée", value: "1" },
            { label: "Ventilation", value: "2" },
          ],
          display: { "1": "conduit de fumée", "2": "ventilation" },
        },
        {
          key: "support_sortie",
          label: "Couverture autour de la sortie",
          unit: "u",
          kind: "site_data",
          question: "Sortie de toit : sur quelle couverture ?",
          textValues: [
            { value: "1", keywords: ["ardoise", "ardoises"] },
            { value: "2", keywords: ["zinc"] },
            { value: "3", keywords: ["tuile", "tuiles"] },
          ],
          // Greg, 21 novembre 2026 (soir) : l'article s'adapte au matériau. Sur tuile, une sortie de ventilation est une tuile
          // à douille et sa lanterne (Edilians, gamme HP 10) ; sur ardoise, l'embase plomb ; sur zinc, la platine soudée.
          // Avant : « ardoise ou tuile », une seule réponse, l'embase plomb pour les deux.
          fromWorks: [
            { value: "2", workItems: ["couverture-zinc-joint-debout", "couverture-zinc-tasseaux"] },
            { value: "1", workItems: ["couverture-ardoises-crochet", "couverture-ardoises-fibres-ciment"] },
            { value: "3", workItems: ["couverture-tuiles-emboitement", "couverture-tuiles-canal"] },
          ],
          choices: [
            { label: "Ardoise", value: "1" },
            { label: "Tuile", value: "3" },
            { label: "Zinc", value: "2" },
          ],
          display: { "1": "ardoise", "2": "zinc", "3": "tuile" },
        },
      ],
      slots: [
        { key: "sortie", family: "roof_outlet", label: "Sortie de toit", measureOnly: true },
        { key: "feuille", family: "zinc_sheet", label: "Feuilles zinc 2 × 1 m", usual: { text: "Feuilles de zinc naturel 2 × 1 m, façonnées sur place (§48.6).", source: F, productId: "feuille-zinc-2x1" }, formOf: "sortie" },
        { key: "embase", family: "outlet_base", label: "Embase plomb", usual: { text: "Embase plomb au diamètre du conduit, pour ardoise et tuile.", source: FR_REPLY, productId: "embase-plomb-sortie" }, formOf: "sortie" },
        { key: "platine", family: "outlet_plate", label: "Platine zinc soudée", usual: { text: "Platine zinc soudée au diamètre du conduit, pour couverture zinc.", source: FR_REPLY, productId: "platine-zinc-sortie" }, formOf: "sortie" },
        { key: "chapeau", family: "outlet_cap", label: "Chapeau", usual: { text: "Un chapeau par sortie, au diamètre du conduit.", source: FR_REPLY, productId: "chapeau-sortie" }, formOf: "sortie" },
        { key: "douille", family: "outlet_tile", label: "Tuile à douille", usual: { text: "Tuile à douille au modèle de la tuile posée, au diamètre du conduit.", source: "edilians-hp10", productId: "tuile-a-douille" }, formOf: "sortie" },
        { key: "lanterne", family: "outlet_lantern", label: "Lanterne", usual: { text: "Une lanterne par tuile à douille.", source: "edilians-hp10", productId: "lanterne-sortie" }, formOf: "sortie" },
        { key: "collerette", family: "outlet_collar", label: "Collerette d'étanchéité", usual: { text: "Collerette d'étanchéité (solin), seulement pour un conduit de fumée.", source: FR_REPLY, productId: "collerette-sortie" }, formOf: "sortie" },
      ],
      constants: {
        // « VMC » se répond 0 mm : une sortie VMC n'a pas de collerette.
        // Une demi-feuille par sortie façonnée (fût et platine) : estimation de Mobiiz, à valider par Greg.
        feuille_par_sortie: condition("0.5", "u", F, FOUNDER_DOC, "Estimation : une demi-feuille 2 × 1 m par sortie façonnée (fût et platine)."),
        vmc: condition("0", "mm", "definition", { status: "verified", verifiedAt: "2026-10-04", verifiedBy: "BatiClair (définition)" }),
      },
      needs: [
        {
          id: "feuilles-sortie",
          slot: "feuille",
          when: "sortie_faconnee > 0",
          formula: "nb_sorties * regle.feuille_par_sortie",
          partage: true,
          postes: [{ id: "sorties", libelle: "Sortie de toit {diametre_sortie} : {= nb_sorties} à façonner, une demi-feuille chacune", formule: "nb_sorties * regle.feuille_par_sortie", cle: "nb_sorties" }],
          unit: "u",
          core: true,
          exclusions: "Zinc plat pour le fût et la platine d'une sortie façonnée sur place.",
          precision: "pour {nb_sorties} sortie de toit {diametre_sortie}",
          estimate: "Estimation : ajuste selon ton façonnage",
          designation: "Feuilles {aspect_zinc} 2 × 1 m, {epaisseur_zinc} mm",
          precisionRequires: ["aspect_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "embase-sortie",
          slot: "embase",
          // Ardoise, ou conduit de fumée sur tuile : l'embase plomb. Ventilation sur tuile : la tuile à douille (plus bas).
          when: "si(sortie_faconnee > 0, 0, si(support_sortie >= 3, si(usage_sortie >= 2, 0, 1), si(support_sortie < 2, 1, 0)))",
          formula: "nb_sorties",
          designation: "Embase plomb de sortie de toit {diametre_sortie}",
          unit: "u",
          core: true,
          exclusions: "Une embase par sortie, au diamètre du conduit.",
          precision: "{diametre_sortie}, pour ardoise ou tuile",
          hypothese: "Pièce de ta sortie de toit : l'embase et son chapeau vont ensemble",
          precisionRequires: ["diametre_sortie"],
          source: FR_REPLY,
          verification: FOUNDER_REPLY,
          version: 1,
        },
        {
          id: "platine-sortie",
          slot: "platine",
          when: "si(sortie_faconnee > 0, 0, si(support_sortie >= 2, si(support_sortie < 3, 1, 0), 0))",
          formula: "nb_sorties",
          designation: "Platine zinc de sortie de toit {diametre_sortie}",
          unit: "u",
          core: true,
          exclusions: "Une platine zinc soudée par sortie, au diamètre du conduit.",
          precision: "{diametre_sortie}, soudée sur la couverture zinc",
          hypothese: "Pièce de ta sortie de toit : la platine et son chapeau vont ensemble",
          precisionRequires: ["diametre_sortie"],
          source: FR_REPLY,
          verification: FOUNDER_REPLY,
          version: 1,
        },
        {
          id: "chapeau-sortie",
          slot: "chapeau",
          when: "si(sortie_faconnee > 0, 0, si(si(support_sortie >= 3, si(usage_sortie >= 2, 1, 0), 0), 0, 1))",
          formula: "nb_sorties",
          designation: "Chapeau de sortie de toit {diametre_sortie}",
          unit: "u",
          core: true,
          exclusions: "Un chapeau par sortie.",
          precision: "{diametre_sortie}",
          hypothese: "Pièce de ta sortie de toit, comptée avec elle",
          precisionRequires: ["diametre_sortie"],
          source: FR_REPLY,
          verification: FOUNDER_REPLY,
          version: 1,
        },
        {
          id: "tuile-a-douille",
          slot: "douille",
          when: "si(sortie_faconnee > 0, 0, si(support_sortie >= 3, si(usage_sortie >= 2, 1, 0), 0))",
          formula: "nb_sorties",
          designation: "Tuile à douille {diametre_sortie}",
          unit: "u",
          core: true,
          exclusions: "Une tuile à douille par sortie de ventilation, au modèle de la tuile posée.",
          precision: "{diametre_sortie}",
          hypothese: "Pièce de ta sortie de toit : la tuile à douille et sa lanterne vont ensemble",
          precisionRequires: ["diametre_sortie"],
          source: "edilians-hp10",
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "lanterne-sortie",
          slot: "lanterne",
          when: "si(sortie_faconnee > 0, 0, si(support_sortie >= 3, si(usage_sortie >= 2, 1, 0), 0))",
          formula: "nb_sorties",
          designation: "Lanterne de sortie de toit {diametre_sortie}",
          unit: "u",
          core: true,
          exclusions: "Une lanterne par tuile à douille.",
          precision: "{diametre_sortie}",
          hypothese: "Pièce de ta sortie de toit, comptée avec elle",
          precisionRequires: ["diametre_sortie"],
          source: "edilians-hp10",
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "collerette-sortie",
          slot: "collerette",
          // Seulement pour un conduit de fumée ; une sortie VMC n'en a pas.
          when: "si(sortie_faconnee > 0, 0, si(diametre_sortie > regle.vmc, si(usage_sortie < 2, 1, 0), 0))",
          formula: "nb_sorties",
          designation: "Collerette d'étanchéité {diametre_sortie}",
          unit: "u",
          core: true,
          exclusions: "Une collerette par conduit de fumée ; aucune pour une ventilation.",
          precision: "{diametre_sortie}, solin du conduit de fumée",
          precisionRequires: ["diametre_sortie"],
          source: FR_REPLY,
          verification: FOUNDER_REPLY,
          version: 1,
        },
      ],
    },
    {
      // Greg, 18 novembre 2026 (devis D-2026-024) : « Tu dois TOUT connaître sur la couverture ». Le zinc à tasseaux manquait :
      // 32 m² de couverture sortaient sans aucune fourniture. Ses chiffres (bobine de 650, tasseaux de 50, entraxe 62) sont
      // ceux du descriptif VMZINC. Les pattes sont faites dans les chutes : aucune ligne à commander.
      id: "couverture-zinc-tasseaux",
      trade: "roofing",
      section: "principal",
      label: "Couverture zinc à tasseaux",
      triggers: ["batten_seam"],
      params: [SURFACE_PARAM, ...D_APRES_LE_SOL, EPAISSEUR_ZINC_PARAM, ASPECT_ZINC_PARAM, RAMPANT_BACS_PARAM, LARGEUR_BOBINE_TASSEAUX_PARAM, RIVES_TASSEAUX_PARAM],
      slots: [
        { key: "couverture", family: "batten_seam", label: "Couverture zinc à tasseaux", measureOnly: true },
        { key: "bobine", family: "zinc_coil", label: "Zinc en bobine", keywords: ["bobine"], usual: { text: "Zinc en bobine de 650 mm (500 mm parfois), commandé au mètre linéaire.", source: FR_REPLY_TASSEAUX, productId: "bobine-zinc-standard", sur: true }, formOf: "couverture" },
        { key: "tasseau", family: "zinc_batten", label: "Tasseaux bois", keywords: ["tasseau", "tasseaux"], usual: { text: "Tasseaux de bois trapézoïdaux de 50 mm, un rang entre deux bacs.", source: FR_REPLY_TASSEAUX, productId: "tasseau-zinc-50" } },
        // Passe du 31 décembre 2026 (examen E05 : « Fixations des tasseaux = ? ») : seulement quand l'artisan les dit (règle numéro un).
        { key: "fixation_tasseau", family: "zinc_batten_fixing", label: "Fixations des tasseaux", keywords: ["fixations des tasseaux", "fixation des tasseaux", "fixations de tasseaux", "vis de tasseaux", "pointes de tasseaux"], usual: { text: "Une fixation tous les 50 cm sur chaque tasseau, au droit de chaque patte (VMZINC).", source: "vmzinc-tasseaux", productId: "fixation-tasseau-80" } },
        { key: "couvre_joint", family: "batten_cap", label: "Couvre-joints zinc", keywords: ["couvre-joint", "couvre-joints", "couvre joint", "couvre joints"], usual: { text: "Un couvre-joint zinc sur chaque rang de tasseaux, en éléments de 1 m (VMZINC).", source: "vmzinc-tasseaux", productId: "couvre-joint-tasseau-zinc" } },
      ],
      constants: {
        largeur_etroite: condition("500", "mm", "vmzinc-tasseaux", FOUNDER_REPLY_TASSEAUX, "Bobine de 500 : « parfois » (Greg) ; imposée en région 3 site exposé et en région 4 (VMZINC)."),
        entraxe_650: condition("620", "mm", FR_REPLY_TASSEAUX, FOUNDER_REPLY_TASSEAUX, "« entraxe 62 » (Greg) ; VMZINC : 620 mm pour une bobine de 650 et des tasseaux de 50."),
        pas_fixation_tasseau: condition("0.5", "m", "vmzinc-tasseaux", GUIDES_TASSEAUX, "Confirmé le 1er janvier 2027 sur deux fabricants. RHEINZINK, « Pose et pliage tasseau » v1226, §1.7.2.1 : pattes « tous les 50 cm en partie courante » ; §1.7.3 : pointes Ø 3,4 ou vis Ø 4, 80 mm pour un tasseau de 50, 70 mm pour un de 40. VMZINC, « Tasseaux VMZINC » 2022, p. 7 : mêmes diamètres et longueurs. Des fixations en biais entre les pattes existent (VMZINC Delta) : non chiffrées, non comptées."),
        entraxe_500: condition("470", "mm", "vmzinc-tasseaux", FOUNDER_REPLY_TASSEAUX, "VMZINC : 470 mm pour une bobine de 500 et des tasseaux de 50."),
        seuil_070: ZINC_PLAT_CONSTANTS.seuil_070,
        surlongueur_bac: condition("0.15", "m", FR_REPLY, FOUNDER_REPLY, "Comme le joint debout : « 15 cm par bac (10 en égout, 5 en faîtage) » (réponse du fondateur, 2026-10-04)."),
      },
      derived: [
        { key: "entraxe_tasseaux", label: "Entraxe des tasseaux", unit: "mm", formula: "si(largeur_bobine_tasseaux <= regle.largeur_etroite, regle.entraxe_500, regle.entraxe_650)", shown: true, source: "vmzinc-tasseaux", verification: FOUNDER_REPLY_TASSEAUX, version: 1 },
        { key: "largeur_pan", label: "Largeur du pan", unit: "m", formula: "surface / longueur_rampant", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        { key: "nb_bacs", label: "Nombre de bacs", unit: "u", formula: "arrondi_sup(largeur_pan / entraxe_tasseaux)", source: "vmzinc-tasseaux", verification: FOUNDER_REPLY_TASSEAUX, version: 1 },
        { key: "longueur_bac", label: "Longueur de bobine par bac", unit: "m", formula: "longueur_rampant + regle.surlongueur_bac", source: FR_REPLY, verification: FOUNDER_REPLY, version: 1 },
        // Un rang entre deux bacs (nb_bacs − 1), plus le tasseau de chaque rive ; contre un mur, aucun (le bac se relève).
        // Recoupé le 20 novembre 2026 : RHEINZINK §1.15 et §1.6.5, VMZINC Delta « rive à tasseau », NedZink « Rive ».
        { key: "nb_rangs", label: "Rangs de tasseaux", unit: "u", formula: "nb_bacs - 1 + nb_rives_tasseau", source: "rheinzink-tasseau-pose-pliage", verification: GUIDES_TASSEAUX, version: 2 },
      ],
      needs: [
        {
          id: "zinc-bobine-tasseaux",
          slot: "bobine",
          // Une bande de bobine par bac : nombre de bacs (largeur du pan ÷ entraxe des tasseaux) × (rampant + 15 cm).
          // L'épaisseur ne change pas la longueur mais l'article : le facteur 1 la garde dans le calcul (comme le joint debout).
          formula: "nb_bacs * longueur_bac * si(epaisseur_zinc >= regle.seuil_070, 1, 1)",
          unit: "m",
          core: true,
          exclusions: "Une longueur de rampant par bac plus 15 cm de surlongueur ; hors couvre-joints, bandes d'égout, de rive et de faîtage, comptés à part. Les pattes à tasseaux se font dans les chutes.",
          precision: "{nb_bacs} bacs × {longueur_bac|m}",
          designation: "Bobine {aspect_zinc} {epaisseur_zinc} mm, largeur {largeur_bobine_tasseaux|mm}",
          precisionRequires: ["aspect_zinc"],
          source: FR_REPLY_TASSEAUX,
          verification: FOUNDER_REPLY_TASSEAUX,
          version: 1,
        },
        {
          id: "tasseaux-zinc",
          slot: "tasseau",
          formula: "nb_rangs * longueur_rampant",
          unit: "m",
          core: true,
          exclusions: "Un rang entre deux bacs et un tasseau de rive par rive, sur la longueur du rampant ; aucun contre un mur. Pointes ou vis de 80 mm à part.",
          precision: "{nb_rangs} rangs × {longueur_rampant|m}",
          // 2 janvier 2027 (B20) : comptés avec le toit sans que l'artisan les redise, la ligne dit pourquoi.
          hypothese: "Un tasseau entre deux bacs, plus un par rive : compté avec ta couverture à tasseaux",
          source: "rheinzink-tasseau-pose-pliage",
          verification: GUIDES_TASSEAUX,
          version: 2,
        },
        {
          id: "fixations-tasseaux",
          slot: "fixation_tasseau",
          // VMZINC : une patte à tasseau tous les 50 cm, prise sous le tasseau ; une fixation du tasseau à chaque patte, plus une en bout de rang.
          formula: "nb_rangs * (arrondi_sup(longueur_rampant / regle.pas_fixation_tasseau) + 1)",
          unit: "u",
          core: false,
          exclusions: "Une fixation tous les 50 cm sur chaque rang de tasseaux, plus une en bout ; pointes ou vis au choix du couvreur.",
          precision: "{nb_rangs} rangs × une tous les 50 cm",
          hypothese: "Une fixation tous les 50 cm sur chaque tasseau (RHEINZINK, VMZINC), plus une en bout de rang, modifiable",
          source: "vmzinc-tasseaux",
          verification: GUIDES_TASSEAUX,
          version: 1,
        },
        {
          id: "couvre-joints-tasseaux",
          slot: "couvre_joint",
          formula: "nb_rangs * longueur_rampant",
          unit: "m",
          core: true,
          exclusions: "Un couvre-joint par rang de tasseaux, tasseaux de rive compris (RHEINZINK §1.15) ; le recouvrement de 5 cm entre éléments de 1 m n'est pas ajouté.",
          precision: "{nb_rangs} rangs × {longueur_rampant|m}",
          designation: "Couvre-joints {aspect_zinc} {epaisseur_zinc} mm pour tasseaux de 50 mm",
          precisionRequires: ["aspect_zinc"],
          source: "rheinzink-tasseau-pose-pliage",
          verification: GUIDES_TASSEAUX,
          version: 2,
        },
      ],
    },
    {
      id: "couverture-zinc-joint-debout",
      trade: "roofing",
      section: "principal",
      label: "Couverture zinc à joint debout",
      triggers: ["standing_seam"],
      params: [
        SURFACE_PARAM, ...D_APRES_LE_SOL, FACONNAGE_PARAM, LARGEUR_BOBINE_PARAM, EPAISSEUR_JOINT_DEBOUT_PARAM, ASPECT_ZINC_PARAM, RAMPANT_BACS_PARAM, BACS_LONGS_PARAM, ZONE_PARAM,
        // G1 (4 décembre 2026) : « deux pans, un seul faîtage ». La surface couvre tous les pans ; le faîtage, lui, ne court
        // qu'une fois. Jamais demandé : un seul pan tant que l'artisan ne dit pas « deux pans » (comme avant).
        { ...PANS_BAC_PARAM, question: "Toit à un pan ou à deux pans ?", neverAsk: true, default: { value: "1", source: F, verification: FOUNDER_DOC, version: 1, note: "un pan tant que l'artisan ne dit pas deux pans" } },
        // Greg, 12 décembre 2026 (dictée zinc Z-Greg-1) : « un seul pan → aucun faîtage ». Un pan DIT (dictée, réponse « Un
        // pan ») n'a pas de faîtage : il n'est ni calculé, ni proposé. Sans pans dits, rien ne change (le faîtage se propose).
        {
          key: "monopente",
          label: "Toit à un seul pan",
          unit: "u",
          kind: "site_data",
          question: "Ton toit n'a qu'un seul pan ?",
          neverAsk: true,
          default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "pans non dits", sur: true },
          choices: [
            { label: "Oui", value: "1" },
            { label: "Non", value: "0" },
          ],
          textValues: [
            { value: "1", keywords: ["monopente", "mono pente", "1 pan", "un pan", "un seul pan", "1 seul pan", "appentis"] },
            { value: "0", keywords: ["2 pans", "deux pans", "double pente", "bipente"] },
          ],
        },
        RIVES_JOINT_DEBOUT_PARAM,
      ],
      slots: [
        { key: "couverture", family: "standing_seam", label: "Couverture zinc joint debout", measureOnly: true },
        { key: "bobine", family: "zinc_coil", label: "Zinc en bobine", keywords: ["bobine"], usual: { text: "Zinc en bobine largeur 650 mm (naturel ou prépatiné selon le devis), commandé au mètre linéaire.", source: "vmzinc-joint-debout", productId: "bobine-zinc-standard" }, formOf: "couverture" },
        { key: "bobine_littoral", family: "zinc_coil", label: "Zinc en bobine 500 mm", keywords: ["bord de mer", "littoral"], usual: { text: "Zinc en bobine largeur 500 mm, commandé au mètre linéaire (VMZINC).", source: "vmzinc-joint-debout", productId: "bobine-zinc-500" }, formOf: "couverture" },
        { key: "bac", family: "zinc_panel", label: "Bacs joint debout", usual: { text: "Bacs façonnés par le fournisseur à la longueur du rampant.", source: F, productId: "bac-joint-debout-standard" }, formOf: "couverture" },
        // §45.5 : pattes coulissantes, pattes fixes et pointes sont trois lignes (le fournisseur les sert séparément).
        // « pattes en inox fixes et coulissantes » (D-2026-018) : deux articles écrits, deux lignes (§49.1).
        // Greg, 30 novembre 2026 (§49.1 point 3, sa décision) : « Joint debout : ajoute les pattes fixes et coulissantes » :
        // indissociables de la couverture, comptées au tableau VMZINC 36.2, à vérifier tant qu'il n'a pas validé la règle.
        { key: "patte_coulissante", family: "seam_clip_sliding", label: "Pattes coulissantes", keywords: ["coulissante", "coulissantes"], usual: { text: "Pattes coulissantes, selon le rampant (VMZINC 36.2).", source: "vmzinc-joint-debout", productId: "patte-coulissante-joint-debout" }, indissociable: true },
        { key: "patte_fixe", family: "seam_clip_fixed", label: "Pattes fixes", keywords: ["patte fixe", "pattes fixes", "fixes"], usual: { text: "Pattes fixes, selon le rampant (VMZINC 36.2).", source: "vmzinc-joint-debout", productId: "patte-fixe-joint-debout" }, indissociable: true },
        { key: "fixation_patte", family: "clip_fixing", label: "Fixations des pattes", keywords: ["pointe", "pointes"], usual: { text: "Pointes annelées 2,5 × 28 mm sur volige 18 mm, 2 par patte (VMZINC 36.2).", source: "vmzinc-joint-debout", productId: "pointe-annelee-2-5x28" } },
        // Greg, 5 décembre 2026 (réponse B) : faîtage, rives, égout et natte d'un joint debout dicté sans eux sont proposés en
        // Suggestions, décochés ; cochés, ils se calculent (longueurs tirées de la largeur, du rampant et des pans).
        { key: "egout", family: "eaves_strip", label: "Bandes d'égout", keywords: ["egout"], usual: { text: "Bande d'égout à ourlet, développé 33 cm, longueurs de 2 m (§7).", source: F, productId: "bande-egout-zinc-330" }, suggested: { label: "Bandes d'égout zinc" } },
        { key: "faitage", family: "zinc_ridge", label: "Faîtage zinc", usual: { text: "Bande de faîtage zinc en longueurs de 2 m (fiche couverture).", source: F, productId: "bande-faitage-zinc-standard" }, suggested: { label: "Faîtage zinc", unlessParam: { key: "monopente", value: "1" } } },
        { key: "rive", family: "verge_strip", label: "Bandes de rive", usual: { text: "Bande de rive zinc sur pattes, recouvrement de 50 mm, longueurs de 2 m (VMZINC G3).", source: "vmzinc-g3-pose", productId: "bande-rive-zinc-jd" }, suggested: { label: "Bandes de rive zinc", unlessPiece: ["rive", "rives"] } },
        { key: "natte", family: "seam_underlay", label: "Natte structurée", usual: { text: "Natte structurée entre le support et le zinc, lés recouverts de 12 à 14 cm (VMZINC Delta).", source: "vmzinc-delta-dit-520p23", productId: "natte-structuree-zinc" }, suggested: { label: "Natte structurée sous le zinc (sur panneaux ou toiture non ventilée)" } },
        { key: "volige", family: "sheathing", label: "Voliges", keywords: ["volige"], usual: { text: "Volige sapin 18 mm sous le zinc (§7).", source: F, productId: "volige-sapin-standard" } },
      ],
      constants: {
        zone_littorale: ZONE_LITTORALE,
        largeur_courante: condition("650", "mm", "vmzinc-joint-debout", FOUNDER_DOC, "Bobine 650 → entraxe des joints 580 mm."),
        // DEUX CARTES À NE JAMAIS MÉLANGER (Greg, 30 novembre 2026) : VMZINC impose la bobine de 500 selon les ZONES DE VENT
        // (NV65 / Eurocode 1, « zone de vent 3 exposée et 4 »), qui ne sont pas les ZONES ARDOISE du NF DTU 40.11 (annexe B,
        // distance à la côte), celles de la question d'exposition. Décision de Greg : 500 dès la zone 3 du DTU 40.11, en site
        // exposé et si l'exposition n'est pas dite (le plus prudent), 650 ailleurs ; « à vérifier » sur la ligne.
        largeur_littoral: condition("500", "mm", "vmzinc-joint-debout", FOUNDER_DOC, "Bobine 500 → entraxe 430 mm (VMZINC). Sur « Je ne sais pas » seulement : prise en zone 3, en site exposé ou sans exposition dite, au sens de la question d'exposition du NF DTU 40.11 (choix prudent de Greg, 5 décembre 2026, à vérifier). VMZINC raisonne en régions de vent NV65 / Eurocode 1 : une autre carte, jamais confondue avec celle du NF DTU 40.11."),
        entraxe_courant: condition("580", "mm", "vmzinc-joint-debout", FOUNDER_DOC),
        entraxe_littoral: condition("430", "mm", "vmzinc-joint-debout", FOUNDER_DOC),
        poids_065: condition("5.5", "kg/m2", "vmzinc-joint-debout", FOUNDER_DOC, "Zinc posé, joints compris, 0,65 mm."),
        poids_070: condition("6", "kg/m2", "vmzinc-joint-debout", FOUNDER_DOC),
        poids_080: condition("7", "kg/m2", "vmzinc-joint-debout", FOUNDER_DOC),
        seuil_070: ZINC_PLAT_CONSTANTS.seuil_070,
        seuil_080: ZINC_PLAT_CONSTANTS.seuil_080,
        rampant_max_bac: condition("10", "m", F, FOUNDER_DOC, "« bacs profilés à longueur (max 10 à 15 m) » (§7) : 10 m retenu."),
        surlongueur_bac: condition("0.15", "m", F, { status: "verified", verifiedAt: "2026-10-04", verifiedBy: "Fondateur (couvreur)" }, "« 15 cm par bac (10 en égout, 5 en faîtage), ajoutés au rampant avant de multiplier par le nombre de bacs » (réponse du fondateur, 2026-10-04)."),
        fixations_par_patte: condition("2", "u", "vmzinc-joint-debout", FOUNDER_DOC, "« 2 fixations par patte » (§36.2)."),
        marge_zinc_lineaire: MARGE_ZINC_LINEAIRE,
        longueur_bande_2m: ZINC_PLAT_CONSTANTS.longueur_bande_2m,
        recouvrement_bandes: condition("0.05", "m", "vmzinc-g3-pose", { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (guide de pose VMZINC G3, p. 4-5)" }, "Recouvrement de 50 mm entre deux bandes d'égout ou de rive (VMZINC G3) ; RHEINZINK : 3 à 5 cm."),
        largeur_le_natte: condition("2", "m", "vmzinc-delta-dit-520p23", { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (DIT 520p23, § 3.2)" }, "Rouleau VMZINC Delta de 2 × 20 m."),
        recouvrement_natte: condition("0.13", "m", "vmzinc-delta-dit-520p23", { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (VMZINC Delta, DIT 520p23 § 7.2.2 : 12 à 14 cm ; milieu retenu, la ligne reste « à vérifier »)" }, "Recouvrement entre lés de 12 à 14 cm (VMZINC Delta) : 13 cm retenu."),
      },
      tables: {
        // VMZINC 36.2 : pattes coulissantes et fixes par m², selon le rampant (lignes 0,5-1,5 … 13-15 m), comptées à part (§45.5).
        coulissantes_500: {
          label: "Pattes coulissantes par m² (bobine 500)",
          unit: "u/m2",
          axes: [{ param: "longueur_rampant", thresholds: ["0", "1.5", "2", "3.5", "5.5", "7.5", "10.5", "13"] }],
          values: [["7.1"], ["6.3"], ["4.7"], ["5.2"], ["5.7"], ["6.1"], ["6.4"], ["6.8"]],
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          version: 1,
        },
        fixes_500: {
          label: "Pattes fixes par m² (bobine 500)",
          unit: "u/m2",
          axes: [{ param: "longueur_rampant", thresholds: ["0", "1.5", "2", "3.5", "5.5", "7.5", "10.5", "13"] }],
          values: [["2.4"], ["3.2"], ["3.7"], ["2.9"], ["1.9"], ["1.5"], ["1"], ["0.9"]],
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          version: 1,
        },
        coulissantes_650: {
          label: "Pattes coulissantes par m² (bobine 650)",
          unit: "u/m2",
          axes: [{ param: "longueur_rampant", thresholds: ["0", "1.5", "2", "3.5", "5.5", "7.5", "10.5", "13"] }],
          values: [["5.2"], ["4.7"], ["3.5"], ["3.8"], ["4.2"], ["4.5"], ["4.7"], ["5.1"]],
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          version: 1,
        },
        fixes_650: {
          label: "Pattes fixes par m² (bobine 650)",
          unit: "u/m2",
          axes: [{ param: "longueur_rampant", thresholds: ["0", "1.5", "2", "3.5", "5.5", "7.5", "10.5", "13"] }],
          values: [["1.8"], ["2.3"], ["2.9"], ["2.2"], ["1.4"], ["1.1"], ["0.8"], ["0.7"]],
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          version: 1,
        },
      },
      derived: [
        { key: "entraxe_joints", label: "Largeur utile du bac (entraxe des joints)", unit: "mm", formula: "si(largeur_bobine <= regle.largeur_littoral, regle.entraxe_littoral, regle.entraxe_courant)", shown: true, source: "vmzinc-joint-debout", verification: FOUNDER_DOC, version: 1 },
        { key: "poids_zinc", label: "Poids du zinc posé", unit: "kg/m2", formula: "si(epaisseur_zinc >= regle.seuil_080, regle.poids_080, si(epaisseur_zinc >= regle.seuil_070, regle.poids_070, regle.poids_065))", shown: true, source: "vmzinc-joint-debout", verification: FOUNDER_DOC, version: 1 },
        { key: "largeur_pan", label: "Largeur du pan", unit: "m", formula: "surface / longueur_rampant", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        { key: "longueur_faitage_jd", label: "Longueur du faîtage", unit: "m", formula: "largeur_pan / nb_pans", source: F, verification: FOUNDER_DOC, version: 1 },
        // Faux couvreur G1-r9 (4 décembre 2026) : un bac va de l'égout au faîtage d'UN pan, il ne passe jamais sur l'autre ;
        // les bacs se comptent donc pan par pan, arrondis au-dessus sur chaque pan (comme les plaques du bac acier, même
        // fiche). Avant : sur la largeur des deux pans additionnés (2 × 17 m → 59 bacs au lieu de 2 × 30).
        { key: "nb_bacs", label: "Nombre de bacs", unit: "u", formula: "nb_pans * arrondi_sup(largeur_pan / nb_pans / entraxe_joints)", source: "vmzinc-joint-debout", verification: FOUNDER_DOC, version: 2 },
        { key: "longueur_bac", label: "Longueur de bobine par bac", unit: "m", formula: "longueur_rampant + regle.surlongueur_bac", source: F, verification: FOUNDER_REPLY, version: 1 },
        // Un bac commandé façonné : le rampant (partagé en longueurs de 10 m au plus au-delà) + la surlongueur (§50.7).
        { key: "longueur_bac_commande", label: "Longueur d'un bac commandé", unit: "m", formula: "si(longueur_rampant > regle.rampant_max_bac, longueur_rampant / arrondi_sup(longueur_rampant / regle.rampant_max_bac), longueur_rampant) + regle.surlongueur_bac", source: F, verification: FOUNDER_REPLY, version: 1 },
        { key: "coulissantes_m2", label: "Pattes coulissantes par m²", unit: "u/m2", formula: "si(largeur_bobine <= regle.largeur_littoral, table.coulissantes_500, table.coulissantes_650)", source: "vmzinc-joint-debout", verification: FOUNDER_DOC, version: 1 },
        { key: "fixes_m2", label: "Pattes fixes par m²", unit: "u/m2", formula: "si(largeur_bobine <= regle.largeur_littoral, table.fixes_500, table.fixes_650)", source: "vmzinc-joint-debout", verification: FOUNDER_DOC, version: 1 },
      ],
      needs: [
        {
          id: "zinc-bobines",
          slot: "bobine",
          // Je façonne ; ou bien je commande façonné mais le rampant dépasse 10 m et je profile la bobine sur place.
          when: "si(largeur_bobine <= regle.largeur_littoral, 0, si(faconnage < 2, 1, si(longueur_rampant > regle.rampant_max_bac, si(bacs_longs < 2, 1, 0), 0)))",
          // Une bande de bobine par bac : nombre de bacs (largeur du pan ÷ largeur utile) × (rampant + 15 cm de surlongueur).
          // L'épaisseur ne change pas la longueur mais l'article : le facteur 1 la garde dans le calcul, donc dite
          // (hypothèse modifiable) et transmise au fournisseur dans « Le chantier en bref ».
          formula: "nb_bacs * longueur_bac * si(epaisseur_zinc >= regle.seuil_070, 1, 1)",
          unit: "m",
          core: true,
          exclusions: "Une longueur de rampant par bac plus 15 cm de surlongueur (10 en égout, 5 en faîtage) ; hors bandes d'égout, de rive, de faîtage et de noue, comptées à part.",
          // Ce qui se calcule en longueurs dit d'où vient la longueur (retour du fondateur, 2026-10-04).
          precision: "{nb_bacs} bacs × {longueur_bac|m}",
          // Comme au comptoir : « Bobine Quartz-Zinc 0,65 mm, largeur 500 mm » (aspect lu au devis, épaisseur, largeur).
          designation: "Bobine {aspect_zinc} {epaisseur_zinc} mm, largeur {largeur_bobine|mm}",
          // L'épaisseur fait l'article (Greg, 30 novembre 2026 : demandée après la bobine).
          precisionRequires: ["aspect_zinc", "epaisseur_zinc"],
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "zinc-bobines-littoral",
          slot: "bobine_littoral",
          // Je façonne ; ou bien je commande façonné mais le rampant dépasse 10 m et je profile la bobine sur place.
          when: "si(largeur_bobine <= regle.largeur_littoral, si(faconnage < 2, 1, si(longueur_rampant > regle.rampant_max_bac, si(bacs_longs < 2, 1, 0), 0)), 0)",
          // Une bande de bobine par bac : nombre de bacs (largeur du pan ÷ largeur utile) × (rampant + 15 cm de surlongueur).
          // L'épaisseur ne change pas la longueur mais l'article : le facteur 1 la garde dans le calcul, donc dite
          // (hypothèse modifiable) et transmise au fournisseur dans « Le chantier en bref ».
          formula: "nb_bacs * longueur_bac * si(epaisseur_zinc >= regle.seuil_070, 1, 1)",
          unit: "m",
          core: true,
          exclusions: "Une longueur de rampant par bac plus 15 cm de surlongueur (10 en égout, 5 en faîtage) ; hors bandes d'égout, de rive, de faîtage et de noue, comptées à part.",
          // Ce qui se calcule en longueurs dit d'où vient la longueur (retour du fondateur, 2026-10-04).
          precision: "{nb_bacs} bacs × {longueur_bac|m}",
          // Comme au comptoir : « Bobine Quartz-Zinc 0,65 mm, largeur 500 mm » (aspect lu au devis, épaisseur, largeur).
          designation: "Bobine {aspect_zinc} {epaisseur_zinc} mm, largeur {largeur_bobine|mm}",
          // L'épaisseur fait l'article (Greg, 30 novembre 2026 : demandée après la bobine).
          precisionRequires: ["aspect_zinc", "epaisseur_zinc"],
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "zinc-bacs",
          slot: "bac",
          // Commandé façonné ; au-delà de 10 m de rampant, seulement si l'artisan veut des bacs en plusieurs longueurs.
          when: "si(faconnage >= 2, si(longueur_rampant > regle.rampant_max_bac, si(bacs_longs >= 2, 1, 0), 1), 0)",
          formula: "nb_bacs * si(longueur_rampant > regle.rampant_max_bac, arrondi_sup(longueur_rampant / regle.rampant_max_bac), 1)",
          unit: "u",
          core: true,
          exclusions: "Un pan rectangulaire ; chaque bac fait la longueur du rampant, ou 10 m au plus avec jonction transversale au-delà. Hors bandes d'égout, de rive, de faîtage et de noue.",
          designation: "Bacs joint debout {aspect_zinc} {epaisseur_zinc} mm, largeur {largeur_bobine|mm}, longueur {longueur_bac_commande|m}",
          precisionRequires: ["aspect_zinc", "epaisseur_zinc"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "pattes_coulissantes",
          slot: "patte_coulissante",
          formula: "surface * coulissantes_m2",
          unit: "u",
          core: true,
          exclusions: "Pattes classiques (VMZINC 36.2) ; les pattes monovis demandent moins.",
          precision: "{surface|m2} × {coulissantes_m2|u/m2#} au m² (tableau VMZINC : bobine {largeur_bobine|mm}, rampant {longueur_rampant|m})",
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          // Seulement le rampant connu (il se demande pour les bacs) : en attente, elles bloqueraient les questions des autres ouvrages.
          requires: ["longueur_rampant"],
          // Faux couvreur G1-r22 (5 décembre 2026, juge : trois « C'est bon » à taper pour des valeurs du fabricant) : le tableau
          // VMZINC n'est pas un doute que l'artisan tranche ; le compte se dit sur la ligne (ⓘ, modifiable), sans écran de plus.
          // G1-r24 : la phrase garde « à vérifier sur un vrai chantier » (décision de Greg du 5 décembre, point 2).
          hypothese: "Compté d'après le tableau du fabricant : bobine {largeur_bobine|mm}, rampant {longueur_rampant|m} ; à vérifier sur un vrai chantier",
          // Greg, 30 novembre 2026 : les pattes se comptent au m² (rampant, largeur de bobine), sans attendre le façonnage.
          version: 1,
        },
        {
          id: "pattes_fixes",
          slot: "patte_fixe",
          formula: "surface * fixes_m2",
          unit: "u",
          core: true,
          exclusions: "Pattes classiques (VMZINC 36.2) ; les pattes monovis demandent moins.",
          precision: "{surface|m2} × {fixes_m2|u/m2#} au m² (tableau VMZINC : bobine {largeur_bobine|mm}, rampant {longueur_rampant|m}), zone fixe de chaque bac",
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          // Seulement le rampant connu (il se demande pour les bacs) : en attente, elles bloqueraient les questions des autres ouvrages.
          requires: ["longueur_rampant"],
          // Faux couvreur G1-r22 (5 décembre 2026, juge : trois « C'est bon » à taper pour des valeurs du fabricant) : le tableau
          // VMZINC n'est pas un doute que l'artisan tranche ; le compte se dit sur la ligne (ⓘ, modifiable), sans écran de plus.
          // G1-r24 : la phrase garde « à vérifier sur un vrai chantier » (décision de Greg du 5 décembre, point 2).
          hypothese: "Compté d'après le tableau du fabricant : bobine {largeur_bobine|mm}, rampant {longueur_rampant|m} ; à vérifier sur un vrai chantier",
          // Greg, 30 novembre 2026 : les pattes se comptent au m² (rampant, largeur de bobine), sans attendre le façonnage.
          version: 1,
        },
        {
          id: "fixations-pattes-joint-debout",
          slot: "fixation_patte",
          formula: "(commande.pattes_coulissantes + commande.pattes_fixes) * regle.fixations_par_patte",
          unit: "u",
          core: true,
          exclusions: "Deux fixations par patte, à vérifier sur le modèle de patte (VMZINC 36.2) ; volige 18 mm.",
          precision: "2 par patte, sur volige 18 mm",
          // Faux couvreur G1-r21 (5 décembre 2026) : le nombre de pointes se dit sur la ligne (VMZINC 36.2 : 2 par patte).
          hypothese: "2 pointes par patte, pour {= commande.pattes_coulissantes + commande.pattes_fixes} pattes",
          source: "vmzinc-joint-debout",
          verification: FOUNDER_DOC,
          // Faux couvreur G1-r18 (5 décembre 2026) : 2 par patte est la règle VMZINC 36.2 ; le seul doute est le nombre de pattes,
          // que l'artisan vérifie sur leur ligne. Avant : un second « C'est bon », sur les pointes, qui redisait le même.
          version: 1,
        },
        {
          id: "egout-joint-debout",
          slot: "egout",
          // Règle du comptoir (§47.8) : « on les ajoute ? » n'est pas une question de vendeur. Proposé dans
          // « On ajoute ? » (§45.8), sauf si le devis cite déjà l'égout.
          // Faux couvreur G1-r14 (5 décembre 2026) : longueurs de 2 m recouvertes de 5 cm (VMZINC G3), comme les rives ;
          // avant, ml × 1,05 puis ÷ 2.
          formula: "arrondi_sup(largeur_pan / (regle.longueur_bande_2m - regle.recouvrement_bandes))",
          unit: "u",
          core: false,
          offer: { unlessQuoteSays: ["egout"] },
          designation: "Bandes d'égout {aspect_zinc} {epaisseur_zinc} mm, dév. 33 cm",
          exclusions: "Égout sur toute la largeur du pan ; longueurs de 2 m recouvertes de 5 cm, arrondi au-dessus (VMZINC G3).",
          precision: "{largeur_pan|ml} d'égout à couvrir",
          source: "vmzinc-g3-pose",
          verification: { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (VMZINC G3, p. 4-5 : recouvrement de 50 mm entre deux bandes)" },
          aVerifier: "Développé 33 cm retenu : à vérifier sur ton pliage",
          version: 1,
        },
        {
          id: "faitage-joint-debout",
          slot: "faitage",
          // Comme l'égout : proposé dans « On ajoute ? », sauf si le devis cite déjà le faîtage. Développé 33 cm, le
          // haut de la fourchette du §7 (« dév. 25 à 33 cm »), comme la bande d'égout.
          core: false,
          when: "monopente < 1",
          offer: { unlessQuoteSays: ["faitage"] },
          designation: "Faîtage {aspect_zinc} {epaisseur_zinc} mm, bande dév. 33 cm",
          // Faux couvreur G1-r14 : 17 m de faîtage → 9 longueurs de 2 m. Les 5 % de recouvrement des bandes façonnées sont
          // la marge de la famille (règle du fondateur : « faîtage + 5 % ») ; avant, ils étaient comptés deux fois (10 longueurs).
          formula: "largeur_pan / nb_pans",
          unit: "ml",
          exclusions: "Un seul faîtage, de la largeur d'un pan : deux pans qui se rejoignent n'en font qu'un ; + 5 % pour les recouvrements.",
          precision: "{longueur_faitage_jd|ml} de faîtage à couvrir",
          source: F,
          verification: FOUNDER_DOC,
          aVerifier: "Développé 33 cm retenu : à vérifier sur ton pliage",
          version: 1,
        },
        {
          // Greg, 5 décembre 2026 : la case cochée, les rives se comptent pan par pan au rampant (« Tes pans finissent comment,
          // de chaque côté ? ») ; longueurs de 2 m, recouvrement de 50 mm entre deux (VMZINC G3), arrondi au-dessus.
          id: "rives-joint-debout",
          slot: "rive",
          core: false,
          formula: "arrondi_sup(nb_pans * nb_rives_jd * longueur_rampant / (regle.longueur_bande_2m - regle.recouvrement_bandes))",
          unit: "u",
          when: "si(nb_rives_jd > 0, 1, 0)",
          // Développé 33 cm, comme l'égout et le faîtage (haut de la fourchette du §7, « dév. 25 à 33 cm »).
          designation: "Bandes de rive {aspect_zinc} {epaisseur_zinc} mm, dév. 33 cm",
          precisionRequires: ["aspect_zinc", "epaisseur_zinc"],
          precision: "{nb_pans} pan(s) × {nb_rives_jd} rive(s) × {longueur_rampant|m}, longueurs de 2 m recouvertes de 5 cm",
          exclusions: "Une bande de rive par rive, au rampant ; contre un mur, le bac se relève, sans bande de rive (RHEINZINK § 3.4.2).",
          source: "vmzinc-g3-pose",
          verification: { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (VMZINC G3, RHEINZINK 2010)" },
          aVerifier: "Développé 33 cm retenu : à vérifier sur ton pliage",
          version: 1,
        },
        {
          // Natte structurée : la surface, lés de 2 m recouverts de 13 cm (VMZINC Delta) ; prescrite sur panneaux ou en toiture
          // non ventilée, inutile sur volige bois compatible (VMZINC, RHEINZINK) : c'est le couvreur qui coche.
          id: "natte-joint-debout",
          slot: "natte",
          core: false,
          formula: "surface * regle.largeur_le_natte / (regle.largeur_le_natte - regle.recouvrement_natte)",
          unit: "m2",
          precision: "{surface|m2} de toiture, lés de 2 m recouverts de 13 cm",
          exclusions: "Inutile sur volige bois compatible (sapin, épicéa, pin, peuplier) ; prescrite sur panneaux ou en toiture non ventilée (VMZINC, RHEINZINK § 3.1.3).",
          source: "vmzinc-delta-dit-520p23",
          // La règle est celle du fabricant (surface + recouvrement des lés) ; seul le chiffre du recouvrement reste à vérifier
          // (constante « à vérifier » : la ligne sort orange « Quantité à confirmer »).
          verification: { status: "verified", verifiedAt: "2026-12-05", verifiedBy: "BatiClair (VMZINC Delta, DIT 520p23 ; RHEINZINK 2010, § 3.1.3)" },
          // G1-r22 : le recouvrement est celui du fabricant (VMZINC Delta) : dit sur la ligne, sans « C'est bon » de plus.
          hypothese: "Compté avec 13 cm de recouvrement entre lés (fabricant)",
          version: 1,
        },
        {
          id: "voliges-joint-debout",
          slot: "volige",
          formula: "surface",
          unit: "m2",
          core: true,
          exclusions: "Support bois massif (§36.4) ; la marge de 5 % couvre les chutes. Pointes à part.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §8 : « nb = largeur pan / 1,00 arrondi sup. × nb de plaques par rampant ; longueur = rampant + 5 cm de débord » ;
      // la largeur des pans se déduit de la surface et du rampant. Vis 7/m² + 3/ml de rive ; closoirs 1 en bas et 1 en
      // haut par plaque ; faîtière « ml / 2 arrondi sup., +1 ».
      id: "couverture-bac-acier",
      trade: "roofing",
      section: "principal",
      label: "Couverture bac acier (plaques à longueur, vis, closoirs, faîtière)",
      triggers: ["steel_tray"],
      params: [
        SURFACE_PARAM, ...D_APRES_LE_SOL,
        LONGUEUR_PLAQUES_PARAM,
        TYPE_BAC_PARAM,
        TEINTE_BAC_PARAM,
        FEUTRE_BAC_PARAM,
        PANS_BAC_PARAM,
        // Banc du calcul (C07, « faîtière BA, lg 12,50 m », 12,5 ML) : la longueur de faîtage écrite sur la ligne de la faîtière
        // fait foi ; sans elle, c'est la largeur d'un pan, comme avant. Jamais demandée.
        { key: "longueur_faitage", label: "Longueur du faîtage", unit: "m", kind: "site_data", question: "Longueur du faîtage ?", fromLineQuantity: true, forSlots: ["faitiere"], neverAsk: true, default: { formula: "largeur_pan", source: F, verification: FOUNDER_DOC, version: 1, note: "le faîtage fait la largeur d'un pan" } },
        { key: "longueur_rive_bac", label: "Longueur des rives", unit: "m", kind: "site_data", question: "Longueur des rives ?", fromLineQuantity: true, forSlots: ["rive"], neverAsk: true, default: { formula: "nb_pans * 2 * longueur_rampant", source: F, verification: FOUNDER_DOC, version: 1, note: "deux rives par pan, au rampant" } },
      ],
      slots: [
        { key: "couverture", family: "steel_tray", label: "Bac acier", measureOnly: true },
        { key: "plaque", family: "steel_sheet", label: "Plaques bac acier", usual: { text: "Bac de largeur utile 1,00 m, une plaque par rampant (§8).", source: F, productId: "plaque-bac-acier" }, formOf: "couverture" },
        { key: "vis", family: "steel_screw", label: "Vis", keywords: ["vis"], usual: { text: "Vis autoperceuses avec rondelle EPDM (§8).", source: F, productId: "vis-bac-acier" } },
        { key: "closoir", family: "steel_closure", label: "Closoirs", keywords: ["closoir", "closoirs"], usual: { text: "Closoirs mousse profilés, en bas et en haut de chaque plaque (§8).", source: F, productId: "closoir-bac-acier" } },
        { key: "faitiere", family: "steel_ridge", label: "Faîtières", keywords: ["faitiere", "faitieres", "faitage"], usual: { text: "Faîtière de bac en longueurs de 2 m (§8).", source: F, productId: "faitiere-bac-acier" } },        // Greg, 13 décembre 2026 (recette R12 : « Rives bac acier 18 ml » partait « à chiffrer ») : la rive de bac se vend comme la
        // faîtière, en longueurs de 2 m utiles (Bacacier, Joris Ide) ; seulement quand le devis l'écrit (règle numéro un).
        { key: "rive", family: "steel_ridge", label: "Rives bac acier", keywords: ["rive", "rives"], usual: { text: "Rive de bac en longueurs de 2 m, comme la faîtière (§8).", source: F, productId: "faitiere-bac-acier" } },
      ],
      constants: {
        largeur_utile: condition("1", "m", F, FOUNDER_DOC, "« Largeur utile courante 1,00 m (bac 1000) » (§8)."),
        debord: condition("0.05", "m", F, FOUNDER_DOC, "« longueur = rampant + 5 cm de débord » (§8)."),
        vis_par_m2: condition("7", "u/m2", F, FOUNDER_DOC, "« m² × 7 » (§8)."),
        vis_par_ml_rive: condition("3", "u/m", F, FOUNDER_DOC, "« + ml rives × 3 » (§8)."),
        closoirs_par_plaque: condition("2", "u", F, FOUNDER_DOC, "« 1 par plaque en bas, 1 par plaque en haut » (§8)."),
        faitiere: condition("2", "m", F, FOUNDER_DOC, "« ml / 2 ou 3 arrondi sup., +1 » (§8), longueurs de 2 m."),
      },
      derived: [
        { key: "longueur_commande", label: "Longueur des plaques commandées", unit: "m", formula: "longueur_rampant + regle.debord", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        { key: "largeur_pan", label: "Largeur d'un pan", unit: "m", formula: "surface / nb_pans / longueur_rampant", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
      ],
      needs: [
        {
          id: "plaques",
          slot: "plaque",
          when: "type_bac < 2",
          formula: "nb_pans * arrondi_sup(largeur_pan / regle.largeur_utile)",
          unit: "u",
          core: true,
          exclusions: "Une plaque par rampant (jusqu'à 12 m) ; au-delà, deux longueurs avec recouvrement de 15 à 20 cm.",
          designation: "Plaques bac acier simple peau {teinte_bac} {feutre_bac}, longueur {longueur_commande|m}",
          precision: "{surface|m2} de toiture, largeur utile 1,00 m",
          precisionRequires: ["teinte_bac", "feutre_bac"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          // Le panneau sandwich est isolé : pas de feutre anti-condensation à demander (§8, « option intégrée au bac »).
          id: "panneaux-sandwich",
          slot: "plaque",
          when: "type_bac >= 2",
          formula: "nb_pans * arrondi_sup(largeur_pan / regle.largeur_utile)",
          unit: "u",
          core: true,
          exclusions: "Un panneau par rampant (jusqu'à 12 m).",
          designation: "Panneaux sandwich {teinte_bac}, longueur {longueur_commande|m}",
          precision: "{surface|m2} de toiture, largeur utile 1,00 m",
          precisionRequires: ["teinte_bac"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "vis",
          slot: "vis",
          formula: "arrondi_sup(surface * regle.vis_par_m2 + nb_pans * 2 * longueur_rampant * regle.vis_par_ml_rive)",
          unit: "u",
          core: true,
          exclusions: "7 vis par m² et 3 par mètre de rive (deux rives par pan).",
          designation: "Vis autoperceuses bac acier avec rondelle EPDM",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "closoirs",
          slot: "closoir",
          formula: "nb_pans * arrondi_sup(largeur_pan / regle.largeur_utile) * regle.closoirs_par_plaque",
          unit: "u",
          core: true,
          exclusions: "Un closoir en bas et un en haut de chaque plaque.",
          designation: "Closoirs mousse profilés au bac acier",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "faitieres",
          slot: "faitiere",
          when: "nb_pans >= 2",
          // Greg, 21 novembre 2026 (soir) : « 7 pour 12,50 m, comme les fabricants. Plus de + 1. » Bacacier et Joris Ide :
          // faîtière de 2,10 m hors tout, 2,00 m utile (le recouvrement est dans la pièce). Avant : ml ÷ 2 arrondi au-dessus, + 1.
          formula: "arrondi_sup(longueur_faitage / regle.faitiere)",
          unit: "u",
          core: true,
          exclusions: "Faîtage de la largeur d'un pan, longueurs de 2 m utiles (recouvrement compris dans la pièce).",
          designation: "Faîtières bac acier {teinte_bac}, longueur 2 m",
          precision: "{largeur_pan|ml} de faîtage",
          precisionRequires: ["teinte_bac"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "rives-bac",
          slot: "rive",
          core: false,
          formula: "arrondi_sup(longueur_rive_bac / regle.faitiere)",
          unit: "u",
          exclusions: "Rives au rampant, longueurs de 2 m utiles comme la faîtière, arrondi au-dessus.",
          designation: "Rives bac acier {teinte_bac}, longueur 2 m",
          precision: "{longueur_rive_bac|ml} de rive",
          precisionRequires: ["teinte_bac"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // Référentiel du fondateur : « Chéneau encaissé | ml × 1,05, dév. selon section (50 à 80 cm) » ; « Bobineau (grandes
      // longueurs) uniquement pour les ouvrages continus : joint debout, terrasse à tasseaux, chéneaux. Automatique, pas de
      // question » ; « "chéneau" = encaissé, pas une gouttière ». D-2026-024 (8 ml) sortait « à chiffrer » (20 novembre 2026).
      id: "cheneau-encaisse",
      trade: "roofing",
      section: "evacuation",
      label: "Chéneau encaissé zinc",
      triggers: ["box_gutter"],
      params: [
        { key: "longueur_cheneau", label: "Longueur de chéneau", unit: "m", kind: "site_data", question: "Longueur du chéneau ?", fromLineQuantity: true, textLabels: ["cheneau"] },
        DEVELOPPE_CHENEAU_PARAM,
        EPAISSEUR_ZINC_PARAM,
        ASPECT_ZINC_PARAM,
      ],
      slots: [
        { key: "cheneau", family: "box_gutter", label: "Chéneau encaissé", measureOnly: true },
        { key: "bobineau", family: "zinc_narrow_coil", label: "Bobineau zinc", keywords: ["bobineau"], usual: { text: "Bobineau de zinc, façonné et soudé sur place (référentiel du fondateur : chéneaux en bobineau).", source: F, productId: "bobineau-zinc" }, formOf: "cheneau" },
      ],
      constants: {
        ...ZINC_PLAT_CONSTANTS,
        marge_zinc_lineaire: MARGE_ZINC_LINEAIRE,
      },
      derived: [
        { key: "ml_zinc", label: "Longueur de zinc façonné", unit: "m", formula: "longueur_cheneau * regle.marge_zinc_lineaire", shown: true, source: F, verification: FOUNDER_DOC, version: 1 },
        ...bobineauDerived("developpe_cheneau"),
      ],
      needs: [
        {
          id: "bobineau-cheneau",
          slot: "bobineau",
          formula: "arrondi_sup(ml_zinc / longueur_bobineau)",
          unit: "u",
          core: true,
          exclusions: "Longueur du chéneau × 1,05, en bobineau de la largeur du développé ; joints de dilatation (tous les 12 m) et naissances à part.",
          precision: "pour {longueur_cheneau|m} de chéneau, marge 5 % comprise",
          designation: "Bobineau {aspect_zinc} {epaisseur_zinc} mm, {largeur_bobineau|mm} × {longueur_bobineau|m}",
          precisionRequires: ["aspect_zinc", "developpe_cheneau"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      id: "gouttiere",
      trade: "roofing",
      section: "evacuation",
      label: "Gouttière (profil, crochets, naissances)",
      triggers: ["gutter"],
      params: [
        { key: "longueur_gouttiere", label: "Longueur de gouttière", unit: "m", kind: "site_data", question: "Longueur de gouttière ?", fromLineQuantity: true, textLabels: ["gouttiere", "egout"], default: { source: F, verification: FOUNDER_DOC, version: 1, ...GOUTTIERE_DU_TOIT } },
        GOUTTIERE_TOIT_PARAM,
        {
          // Faux couvreur G2-r21 (5 décembre 2026, juge : « Gouttière dév. 25 » au négoce, sans matière ni modèle) : le comptoir
          // sert une gouttière à sa matière et à son modèle (règles du fondateur : « si ce n'est pas au devis, on demande :
          // matière, modèle, développé »). Cet ouvrage est la gouttière zinc (PVC et alu ont le leur) : lu au devis ou dans la
          // dictée, sinon demandé ; « Je ne sais pas » laisse le modèle au négoce (rien d'écrit).
          key: "modele_gouttiere",
          label: "Modèle de la gouttière",
          unit: "u",
          kind: "site_data",
          question: "Ta gouttière : zinc demi-ronde, zinc nantaise, zinc havraise ou PVC ?",
          demandee: true,
          luDansLesMots: true,
          // Greg, 5 décembre 2026 : « PVC » et « Autre (je précise) » en plus de « Je ne sais pas ». PVC passe la gouttière à son
          // ouvrage (jonctions, dilatation, teinte : §15) ; ce qui s'écrit sous « Autre » part tel quel sur la ligne (`named`).
          choices: [
            { label: "Zinc demi-ronde", value: "1" },
            { label: "Zinc nantaise", value: "2" },
            { label: "Zinc havraise", value: "3" },
            { label: "PVC", value: "4" },
          ],
          named: true,
          autre: "Autre (je précise)",
          basculeVers: { valeur: "4", ouvrage: "gouttiere-pvc-alu", donnees: { matiere_gouttiere: "1" } },
          textValues: [
            // Greg, 12 décembre 2026 : « gouttière pendante » (sur bandeau ou sur chevrons) : la demi-ronde ; nantaise et havraise se posent sur le toit.
            { value: "1", keywords: ["demi-ronde", "demi ronde", "1/2 ronde", "demi-rondes", "demi rondes", "pendante", "pendantes"] },
            { value: "2", keywords: ["nantaise", "nantaises"] },
            { value: "3", keywords: ["havraise", "havraises"] },
          ],
          display: { "0": "", "1": "zinc demi-ronde", "2": "zinc nantaise", "3": "zinc havraise", "4": "PVC" },
          default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "modèle laissé au négoce", sur: true },
        },
        {
          key: "nb_descentes",
          label: "Nombre de descentes",
          unit: "u",
          kind: "site_data",
          question: "Combien de descentes pour cette gouttière ?",
          textLabels: ["descente"],
          choices: [
            { label: "1", value: "1" },
            { label: "2", value: "2" },
            { label: "3", value: "3" },
            { label: "4", value: "4" },
          ],
          // « avec 2 descentes Ø80 » : le nombre écrit avant le mot.
          textValues: [
            { value: "1", keywords: ["1 descente", "une descente"] },
            { value: "2", keywords: ["2 descentes", "deux descentes"] },
            { value: "3", keywords: ["3 descentes", "trois descentes"] },
            { value: "4", keywords: ["4 descentes", "quatre descentes"] },
          ],
        },
        ZONE_PARAM,
        NB_LIGNES_GOUTTIERE_PARAM,
        PREMIER_COTE_GOUTTIERE_PARAM,
        ESPACEMENT_CROCHETS_PARAM,
        NB_ANGLES_PARAM,
        DEVELOPPE_GOUTTIERE_PARAM,
        FIXATION_CROCHET_PARAM,
        DIAMETRE_DESCENTE_PARAM,
      ],
      slots: [
        { key: "profil", family: "gutter", label: "Gouttière", usual: { text: "Longueurs de 4 m ; le profil (demi-ronde de 25, de 33…) suit le devis.", source: F, productId: "gouttiere-standard-4m" } },
        { key: "crochet", family: "gutter_hook", label: "Crochets", keywords: ["crochet"], usual: { text: "Un crochet tous les 50 cm (40 cm en bord de mer).", source: F, productId: "crochet-gouttiere-standard" }, suggested: { label: "Crochets de gouttière" } },
        { key: "naissance", family: "gutter_outlet", label: "Naissances", charsFrom: "profil", usual: { text: "Une naissance par descente.", source: F, productId: "naissance-standard" }, indissociable: true, suggested: { label: "Naissances (une par descente)" } },
        // Greg, 17 novembre 2026 (point 13) : talons et angles, des lignes à part, proposées seulement à l'étape « Suggestions ».
        { key: "talon", family: "gutter_end", label: "Talons", keywords: ["talon", "fond"], usual: { text: "Deux talons par ligne droite (§15).", source: F, productId: "talon-gouttiere" }, suggested: { label: "Talons (fonds) de gouttière, 2 par tronçon" } },
        { key: "angle", family: "gutter_angle", label: "Angles", keywords: ["angle"], usual: { text: "Un angle par angle de façade (§15).", source: F, productId: "angle-gouttiere" }, suggested: { label: "Angles de gouttière (si tu ne les fabriques pas)" } },
        // §49.1 point 4 : « étain et décapant si du zinc à souder est écrit » (« réalisation des soudures » à la pose).
        { key: "etain", family: "solder", label: "Étain à souder", citedBy: ["soudure", "soudures", "souder"], usual: { text: "Baguettes d'étain 33 % de 250 g (§25.3).", source: F, productId: "baguette-etain-250" } },
        { key: "decapant", family: "flux", label: "Décapant zinc", usual: { text: "Décapant pour zinc, flacon de 250 ml (§25.3).", source: F, productId: "decapant-zinc-250" } },
      ],
      constants: {
        // §2 : « Jonctions (soudure) : nb longueurs − 1 par ligne ; étain + décapant ≈ 15 g/jonction » (à valider, §25.7).
        etain_par_jonction: rule("0.015", "kg", F, todo("§2 et §25.3 : ≈ 15 g d'étain par jonction, à valider par un couvreur (§25.7)."), "étain {v} par jonction"),
        longueur_barre_gouttiere: condition("4", "m", F, FOUNDER_DOC, "Gouttière zinc en longueurs de 4 m (§25.2)."),
        // Base couverture, « gouttières zinc » (confirmé) : « ml de gouttière + 30 mm par jonction soudée, arrondi aux
        // longueurs de 4 m ; pas de % en plus ». Banc du calcul, 21 novembre 2026 : 2 × 8 m = 5 longueurs, pas 4.
        recouvrement_jonction: condition("0.03", "m", F, FOUNDER_DOC, "Gouttière zinc : 30 mm de recouvrement par jonction soudée (base couverture, gouttières zinc)."),
        flacons_decapant: rule("1", "u", F, todo("§25.3 : 1 flacon de 250 ml pour ≈ 40 ml de soudure, à valider (§25.7)."), "décapant {v} flacon pour les soudures"),
        ...CROCHETS_GOUTTIERE,
        talons_par_ligne: condition("2", "u", F, FOUNDER_DOC, "« 2 talons par ligne droite » (§15, « même logique que le zinc »)."),
      },
      derived: [],
      needs: [
        {
          id: "profil",
          slot: "profil",
          // RÈGLE CHANGÉE (Greg, 4 décembre 2026) : avant, ml + 3 cm par jonction soudée (12 m → 4 longueurs, sans que
          // l'artisan comprenne pourquoi) → les longueurs de 4 m arrondies au-dessus, plus une si le total tombe juste
          // (12 m → 4 longueurs ; 13 m → 4), marqué « À vérifier ».
          // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : sur deux côtés, avant une longueur de plus sur le total (24 m → 7) → une par
          // côté (2 × 12 m → 4 + 4 = 8) ; un seul côté ne change pas.
          formula: "(si(premier_cote_gouttiere / regle.longueur_barre_gouttiere > 0, arrondi_inf(premier_cote_gouttiere / regle.longueur_barre_gouttiere) + 1 + arrondi_inf((longueur_gouttiere - premier_cote_gouttiere) / regle.longueur_barre_gouttiere) + 1, nb_lignes * (arrondi_inf(longueur_gouttiere / nb_lignes / regle.longueur_barre_gouttiere) + 1))) * regle.longueur_barre_gouttiere",
          unit: "ml",
          core: true,
          exclusions: "Longueurs de 4 m arrondies au-dessus, une de plus quand le total tombe juste (règle de Greg, 4 décembre 2026).",
          // RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « la liste arrive prête, aucune ligne à valider ») : avant, la ligne sortait
          // « À vérifier » → la ⓘ seule dit le calcul, modifiable d'un toucher ; le compte ne change pas.
          // Faux couvreur D46-r20 (juge : « ⓘ Hypothèse à confirmer » sans dire d'où vient la longueur).
          // Greg, 27 décembre 2026 : deux côtés, une seule ligne qui dit le calcul (« 2 × 10 m = 20 m »), jamais deux lignes
          // identiques ni la question des doublons ; un seul côté garde la phrase courte.
          hypothese: ["Calculé sur {= premier_cote_gouttiere / si(premier_cote_gouttiere / regle.longueur_barre_gouttiere > 0, 1, 0)} m + {= longueur_gouttiere - premier_cote_gouttiere} m = {longueur_gouttiere|m} de gouttière, en longueurs de 4 m arrondies au-dessus", "Calculé sur {= nb_lignes} × {= longueur_gouttiere / si(nb_lignes > 1, nb_lignes, 0)} m = {longueur_gouttiere|m} de gouttière, en longueurs de 4 m arrondies au-dessus", "Calculé sur {longueur_gouttiere|m} de gouttière, en longueurs de 4 m arrondies au-dessus"],
          hypotheseCle: "longueur_gouttiere",
          covers: "longueur_gouttiere",
          // Greg, 22 novembre 2026 : sous la flèche, en clair, « 5 longueurs couvrent 19,88 m » (pour repasser à 5 d'un toucher).
          postes: [
            { id: "longueur", libelle: "Gouttière {longueur_gouttiere|ml}", formule: "longueur_gouttiere", cle: "longueur_gouttiere" },
            { id: "pile", libelle: "{longueur_gouttiere|ml} ÷ 4 m = {= longueur_gouttiere / regle.longueur_barre_gouttiere} longueurs pile : le compte tombe juste, donc une longueur de plus : {= arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere) + 1} longueurs (à vérifier ; dis « mets {= arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere)} » si tu n'en veux pas)", formule: "si(nb_lignes > 1, 0, si(longueur_gouttiere / regle.longueur_barre_gouttiere - arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere) < 0.001, (arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere) + 1) * regle.longueur_barre_gouttiere - longueur_gouttiere, 0))" },
            { id: "arrondi", libelle: "{longueur_gouttiere|ml} ÷ 4 m = {= longueur_gouttiere / regle.longueur_barre_gouttiere} longueurs : arrondi au-dessus : {= arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere) + 1} longueurs", formule: "si(nb_lignes > 1, 0, si(longueur_gouttiere / regle.longueur_barre_gouttiere - arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere) < 0.001, 0, (arrondi_inf(longueur_gouttiere / regle.longueur_barre_gouttiere) + 1) * regle.longueur_barre_gouttiere - longueur_gouttiere))" },
            { id: "cotes", libelle: "{nb_lignes} côtés : une longueur de chute par côté : {= si(premier_cote_gouttiere / regle.longueur_barre_gouttiere > 0, arrondi_inf(premier_cote_gouttiere / regle.longueur_barre_gouttiere) + 1 + arrondi_inf((longueur_gouttiere - premier_cote_gouttiere) / regle.longueur_barre_gouttiere) + 1, nb_lignes * (arrondi_inf(longueur_gouttiere / nb_lignes / regle.longueur_barre_gouttiere) + 1))} longueurs de 4 m", formule: "si(nb_lignes > 1, (si(premier_cote_gouttiere / regle.longueur_barre_gouttiere > 0, arrondi_inf(premier_cote_gouttiere / regle.longueur_barre_gouttiere) + 1 + arrondi_inf((longueur_gouttiere - premier_cote_gouttiere) / regle.longueur_barre_gouttiere) + 1, nb_lignes * (arrondi_inf(longueur_gouttiere / nb_lignes / regle.longueur_barre_gouttiere) + 1))) * regle.longueur_barre_gouttiere - longueur_gouttiere, 0)", cle: "nb_lignes" },
          ],
          // Comme au comptoir : « Gouttière zinc demi-ronde dév. 33 » ; le développé, il ne le devine pas.
          designation: "Gouttière {modele_gouttiere} {devis} dév. {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere"],
          source: "baticlair-pratique-accessoires",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "crochets",
          slot: "crochet",
          // Un tous les 50 cm (40 en zone 3), plus un en bout (fondateur, D-2026-020 : « 21 calculés pour 10 m à 50 cm »).
          formula: "arrondi_sup(longueur_gouttiere / espacement_crochets) + nb_lignes",
          unit: "u",
          core: true,
          exclusions: "Un crochet en bout de chaque côté compris.",
          basis: "pour {longueur_gouttiere|ml} de gouttière, un tous les {espacement_crochets|cm} + 1 en bout par côté",
          // Deux articles au comptoir : crochet sur chevron ou crochet bandeau, au développé de la gouttière.
          designation: "Crochets de gouttière {fixation_crochet} dév. {developpe_gouttiere|cm#}",
          precisionRequires: ["fixation_crochet", "developpe_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "naissances",
          slot: "naissance",
          formula: "nb_descentes",
          unit: "u",
          core: true,
          exclusions: "Une naissance par descente.",
          designation: "Naissances {modele_gouttiere} {devis} dév. {developpe_gouttiere|cm#} Ø{diametre_descente|mm#}",
          precisionRequires: ["developpe_gouttiere", "diametre_descente"],
          source: "baticlair-pratique-accessoires",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          id: "talons",
          slot: "talon",
          formula: "regle.talons_par_ligne * nb_lignes",
          unit: "u",
          core: true,
          exclusions: "Deux talons pour une ligne droite (une ligne finissant en angle n'en a qu'un : à corriger d'un toucher).",
          designation: "Talons de gouttière {modele_gouttiere} {devis} dév. {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "angles",
          slot: "angle",
          when: "nb_angles > 0",
          formula: "nb_angles",
          unit: "u",
          core: true,
          exclusions: "Angles extérieurs à 90° ; un angle intérieur se corrige d'un toucher.",
          designation: "Angles de gouttière {modele_gouttiere} {devis} dév. {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "etain-gouttiere",
          slot: "etain",
          formula: "(arrondi_sup(longueur_gouttiere / regle.longueur_barre_gouttiere) - 1 + nb_descentes) * regle.etain_par_jonction",
          unit: "kg",
          core: false,
          consumable: true,
          consumableFor: "etain",
          exclusions: "Une jonction soudée par longueur de 4 m après la première, plus une par naissance.",
          precision: "pour les soudures de {longueur_gouttiere|ml} de gouttière",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "decapant-gouttiere",
          slot: "decapant",
          formula: "regle.flacons_decapant",
          unit: "u",
          core: false,
          consumable: true,
          consumableFor: "etain",
          exclusions: "Un flacon pour les soudures de la gouttière.",
          precision: "pour les soudures de la gouttière",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // §15 : « même logique que le zinc » ; longueurs de 4 m, crochets tous les 50 cm (40 en zone 3) + 1 par extrémité,
      // jonctions = longueurs − 1, 2 talons par ligne droite, 1 angle par angle, 1 naissance par descente, joint de
      // dilatation PVC tous les 12 m. Une ligne de gouttière par défaut ; « 2 x 10 m » en dit deux.
      id: "gouttiere-pvc-alu",
      trade: "roofing",
      section: "evacuation",
      label: "Gouttière PVC ou alu (longueurs, crochets, jonctions, talons, angles, naissances)",
      triggers: ["gutter_plastic"],
      params: [
        { key: "longueur_gouttiere", label: "Longueur de gouttière", unit: "m", kind: "site_data", question: "Longueur de gouttière ?", fromLineQuantity: true, textLabels: ["gouttiere", "egout"], default: { source: F, verification: FOUNDER_DOC, version: 1, ...GOUTTIERE_DU_TOIT } },
        GOUTTIERE_TOIT_PARAM,
        {
          key: "nb_descentes",
          label: "Nombre de descentes",
          unit: "u",
          kind: "site_data",
          question: "Combien de descentes pour cette gouttière ?",
          textLabels: ["descente"],
          choices: [
            { label: "1", value: "1" },
            { label: "2", value: "2" },
            { label: "3", value: "3" },
            { label: "4", value: "4" },
          ],
          textValues: [
            { value: "1", keywords: ["1 descente", "une descente"] },
            { value: "2", keywords: ["2 descentes", "deux descentes"] },
            { value: "3", keywords: ["3 descentes", "trois descentes"] },
            { value: "4", keywords: ["4 descentes", "quatre descentes"] },
          ],
        },
        MATIERE_GOUTTIERE_PARAM,
        TEINTE_GOUTTIERE_PARAM,
        NB_LIGNES_GOUTTIERE_PARAM,
        NB_ANGLES_PARAM,
        ZONE_PARAM,
        ESPACEMENT_CROCHETS_PARAM,
        DEVELOPPE_GOUTTIERE_PARAM,
        FIXATION_CROCHET_PARAM,
        DIAMETRE_DESCENTE_PARAM,
      ],
      slots: [
        { key: "profil", family: "gutter_plastic", label: "Gouttière", usual: { text: "Longueurs de 4 m (§15).", source: F, productId: "gouttiere-pvc-alu-4m" } },
        { key: "crochet", family: "gutter_hook", label: "Crochets", keywords: ["crochet"], usual: { text: "Un crochet tous les 50 cm (40 cm en bord de mer), plus un en bout (§15).", source: F, productId: "crochet-gouttiere-standard" } },
        { key: "jonction", family: "gutter_joint", label: "Jonctions", usual: { text: "Une jonction entre deux longueurs (§15).", source: F, productId: "jonction-gouttiere" }, suggested: { label: "Jonctions de gouttière" } },
        { key: "talon", family: "gutter_end", label: "Talons", usual: { text: "Deux talons par ligne droite (§15).", source: F, productId: "talon-gouttiere" }, suggested: { label: "Talons (fonds) de gouttière, 2 par tronçon" } },
        { key: "angle", family: "gutter_angle", label: "Angles", usual: { text: "Un angle par angle de façade (§15).", source: F, productId: "angle-gouttiere" }, suggested: { label: "Angles de gouttière" } },
        { key: "naissance", family: "gutter_outlet", label: "Naissances", charsFrom: "profil", usual: { text: "Une naissance par descente.", source: F, productId: "naissance-standard" }, indissociable: true, suggested: { label: "Naissances (une par descente)" } },
        { key: "dilatation", family: "gutter_expansion", label: "Joints de dilatation", usual: { text: "Un joint de dilatation tous les 12 m de ligne droite en PVC (§15).", source: F, productId: "dilatation-gouttiere" } },
      ],
      constants: {
        ...CROCHETS_GOUTTIERE,
        longueur_profil: condition("4", "m", F, FOUNDER_DOC, "« longueur 4 m » (§15)."),
        talons_par_ligne: condition("2", "u", F, FOUNDER_DOC, "« 2 talons par ligne droite » (§15)."),
        dilatation_tous_les: condition("12", "m", F, FOUNDER_DOC, "« Joints de dilatation PVC : 1 tous les 12 m de ligne droite » (§15)."),
      },
      needs: [
        {
          id: "profil",
          slot: "profil",
          formula: "longueur_gouttiere",
          unit: "ml",
          core: true,
          designation: "Gouttière {matiere_gouttiere} {devis} {teinte_gouttiere} de {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere", "teinte_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "crochets",
          slot: "crochet",
          formula: "arrondi_sup(longueur_gouttiere / espacement_crochets) + nb_lignes",
          unit: "u",
          core: true,
          exclusions: "Un crochet en bout de chaque ligne compris.",
          designation: "Crochets de gouttière {matiere_gouttiere} {fixation_crochet} de {developpe_gouttiere|cm#}",
          precisionRequires: ["fixation_crochet", "developpe_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "jonctions",
          slot: "jonction",
          when: "longueur_gouttiere > regle.longueur_profil * nb_lignes",
          formula: "nb_lignes * (arrondi_sup(longueur_gouttiere / nb_lignes / regle.longueur_profil) - 1)",
          unit: "u",
          core: true,
          exclusions: "Une jonction entre deux longueurs de 4 m, sur chaque ligne.",
          designation: "Jonctions de gouttière {matiere_gouttiere} {teinte_gouttiere} de {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere", "teinte_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "talons",
          slot: "talon",
          formula: "regle.talons_par_ligne * nb_lignes",
          unit: "u",
          core: true,
          exclusions: "Deux talons par ligne droite (une ligne finissant en angle n'en a qu'un : à corriger d'un tap).",
          designation: "Talons de gouttière {matiere_gouttiere} {teinte_gouttiere} de {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere", "teinte_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "angles",
          slot: "angle",
          when: "nb_angles > 0",
          formula: "nb_angles",
          unit: "u",
          core: true,
          exclusions: "Angles extérieurs à 90° ; un angle intérieur se corrige d'un tap.",
          designation: "Angles extérieurs 90° {matiere_gouttiere} {teinte_gouttiere} de {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere", "teinte_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "naissances",
          slot: "naissance",
          formula: "nb_descentes",
          unit: "u",
          core: true,
          exclusions: "Une naissance par descente.",
          designation: "Naissances {matiere_gouttiere} {devis} {teinte_gouttiere} de {developpe_gouttiere|cm#} Ø{diametre_descente|mm#}",
          precisionRequires: ["developpe_gouttiere", "diametre_descente", "teinte_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "dilatation",
          slot: "dilatation",
          when: "si(matiere_gouttiere < 2, si(longueur_gouttiere / nb_lignes > regle.dilatation_tous_les, 1, 0), 0)",
          formula: "nb_lignes * (arrondi_sup(longueur_gouttiere / nb_lignes / regle.dilatation_tous_les) - 1)",
          unit: "u",
          core: true,
          exclusions: "PVC seulement : un joint tous les 12 m de ligne droite.",
          designation: "Joints de dilatation de gouttière PVC {teinte_gouttiere} de {developpe_gouttiere|cm#}",
          precisionRequires: ["developpe_gouttiere", "teinte_gouttiere"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      id: "descente",
      trade: "roofing",
      section: "evacuation",
      label: "Descente d'eau pluviale (tubes, coudes, colliers)",
      triggers: ["downpipe"],
      params: [
        // Le nombre d'une ligne de TUBES (ou de descentes) ; « 4 coudes » ne fait jamais 4 descentes (D-2026-020). « 2 descentes
        // de 3 m » écrit dans une ligne le dit aussi.
        { key: "nb_descentes", label: "Nombre de descentes", unit: "u", kind: "site_data", question: "Combien de descentes ?", fromLineQuantity: true, forSlots: ["tube"], textCount: ["descente"] },
        DIAMETRE_DESCENTE_PARAM,
        {
          // Faux couvreur D46-r26 (5 décembre 2026, juge : « Tubes de descente Ø80 », le négoce devine la matière) : règles du
          // fondateur, « si ce n'est pas au devis, on demande : matière, diamètre… ». Lue dans les mots de la ligne (devis ou
          // dictée), sinon demandée ; « Je ne sais pas » la laisse au négoce (rien d'écrit).
          key: "matiere_descente",
          label: "Matière de la descente",
          unit: "u",
          kind: "site_data",
          question: "Tes descentes : en zinc, en PVC ou en alu ?",
          demandee: true,
          luDansLesMots: true,
          choices: [
            { label: "Zinc", value: "1" },
            { label: "PVC", value: "2" },
            { label: "Alu", value: "3" },
          ],
          textValues: [
            { value: "1", keywords: ["zinc"] },
            { value: "2", keywords: ["pvc"] },
            { value: "3", keywords: ["alu", "aluminium"] },
          ],
          display: { "0": "", "1": "zinc", "2": "PVC", "3": "alu" },
          default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "matière laissée au négoce", sur: true },
        },
        // « hauteur 4 m », et « 2 descentes de 3 m » (D-2026-020) ; « descente 100 mm » n'est pas une hauteur (textRange).
        { key: "hauteur_descente", label: "Hauteur d'une descente", unit: "m", kind: "site_data", question: "Hauteur d'une descente ?", textLabels: ["hauteur", "descente", "ht", "haut"], textRange: { min: "1", max: "30" }, labelGap: 2 },
        {
          key: "longueur_tube",
          label: "Longueur des tubes",
          unit: "m",
          kind: "site_data",
          question: "Tubes de descente en longueurs de 2 m ou de 4 m ?",
          // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : « les tuyaux de descente en zinc sont en 2 ml, jamais en 3 ml ; en PVC,
          // généralement 4 ml ». Avant : 2 m pour tout (fiche du 19 novembre), et la hauteur écrite au devis (« 2 tubes de 3 m »).
          default: {
            sur: true,
            formula: "si(matiere_descente > 1.5, si(matiere_descente < 2.5, regle.tube_pvc, regle.tube_zinc), regle.tube_zinc)",
            source: FICHE,
            verification: FICHE_VERIFIEE,
            version: 3,
            note: "longueurs de 2 m en zinc, de 4 m en PVC",
          },
          choices: [
            { label: "2 m", value: "2" },
            { label: "4 m", value: "4" },
          ],
          textValues: [
            { value: "2", keywords: ["longueur de 2 m", "longueurs de 2 m", "tube de 2 m", "tubes de 2 m", "en 2 m", "barres de 2 m"] },
            { value: "4", keywords: ["longueur de 4 m", "longueurs de 4 m", "tube de 4 m", "tubes de 4 m", "en 4 m", "barres de 4 m"] },
          ],
        },
        // Greg, 24 décembre 2026 : « dauphin fonte de 1 m : retiré de la longueur des tubes de la descente concernée ». Compté par
        // le code d'après les dauphins du chantier (dits, écrits ou cochés), jamais demandé.
        { key: "longueur_dauphins", label: "Longueur des dauphins", unit: "m", kind: "site_data", question: "Longueur totale des dauphins ?", neverAsk: true, default: { value: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "aucun dauphin", sur: true } },
        {
          key: "dauphin",
          label: "Dauphin",
          unit: "u",
          kind: "site_data",
          question: "Un dauphin en pied de chaque descente ?",
          hint: "Le dauphin protège le bas de la descente (fonte ou acier, 1 m).",
          choices: [
            { label: "Oui", value: "1" },
            { label: "Non", value: "0" },
          ],
          // « sans dauphin » contient « dauphin » : le « oui » ne se lit qu'avec ses propres mots.
          textValues: [
            { value: "0", keywords: ["sans dauphin", "sans dauphins", "pas de dauphin"] },
            { value: "1", keywords: ["avec dauphin", "avec dauphins", "et dauphin", "et dauphins", "+ dauphin", "dauphin fonte", "dauphins fonte", "dauphin acier", "dauphins acier"] },
          ],
          display: { "0": "sans dauphin", "1": "avec dauphin" },
        },
        {
          // RÈGLE CHANGÉE (Greg, 12 décembre 2026, D-2026-015 : deux lignes « Coudes de descente » et « Jeux de coudes », la
          // question des coudes posée deux fois, puis « jeux de coudes avec dévoiement ? » à la fin) : UNE question pour toutes
          // les descentes, posée une fois quand il y a des coudes, boutons 2 · 3 · 4 (« Autre » pour un autre nombre) ;
          // quantité = coudes par descente × nombre de descentes, sur UNE ligne. Écrit au devis ou dit (« 3 coudes par
          // descente ») : jamais demandé. Avant : « Aucun / 2 (un dévoiement) / 4 (deux dévoiements) », jamais posée d'office.
          // « Je ne sais pas » : 2 (règle du fondateur, un dévoiement sous la gouttière).
          key: "coudes_par_descente",
          label: "Coudes par descente",
          unit: "u",
          kind: "site_data",
          question: "Combien de coudes par descente ?",
          // RÈGLE CHANGÉE (Greg, 26 décembre 2026) : avant, posée à chaque descente (`demandee`) → 2 par défaut, ⓘ modifiable ;
          // seul ce que l'artisan dit d'une descente particulière (« 3 coudes par descente ») la change.
          siEmplacement: ["coude"],
          // Les mots d'une question du modèle sur cette donnée (« jeux de coudes », « dévoiement ») : c'est elle, posée une fois.
          textLabels: ["coudes par descente", "jeux de coudes", "jeu de coudes", "nombre de coudes", "dévoiement", "dévoiements"],
          default: { value: "2", source: F, verification: FOUNDER_DOC, version: 1, note: "un dévoiement sous la gouttière = 2 coudes" },
          choices: [
            { label: "2", value: "2" },
            { label: "3", value: "3" },
            { label: "4", value: "4" },
          ],
          textValues: [
            // Greg, 12 décembre 2026 : « il y a aucun jeu de coude » : dit, jamais demandé, aucune ligne de coudes.
            { value: "0", keywords: ["aucun coude", "aucun jeu de coude", "aucun jeu de coudes", "sans coude", "sans coudes", "sans jeu de coude", "sans jeu de coudes", "pas de coude", "pas de coudes", "pas de jeu de coude", "pas de jeu de coudes"] },
            { value: "2", keywords: ["2 coudes par descente", "deux coudes par descente", "2 coudes chacune", "deux coudes chacune", "2 coudes chacun", "deux coudes chacun", "2 coudes a chaque descente", "deux coudes a chaque descente"] },
            { value: "3", keywords: ["3 coudes par descente", "trois coudes par descente", "3 coudes chacune", "trois coudes chacune", "3 coudes chacun", "trois coudes chacun", "3 coudes a chaque descente", "trois coudes a chaque descente"] },
            { value: "4", keywords: ["4 coudes par descente", "quatre coudes par descente", "4 coudes chacune", "quatre coudes chacune", "4 coudes chacun", "quatre coudes chacun", "4 coudes a chaque descente", "quatre coudes a chaque descente"] },
          ],
        },
      ],
      slots: [
        { key: "tube", family: "downpipe", label: "Tubes de descente", usual: { text: "Le diamètre et la matière suivent le devis.", source: F, productId: "tube-descente-standard" }, piecesFrom: { count: "nb_descentes", length: "hauteur_descente", piece: { one: "tube", many: "tubes" } }, suggested: { label: "Tuyaux de descente", avecOuvrage: ["gouttiere", "gouttiere-pvc-alu"] } },
        { key: "coude", family: "downpipe_elbow", label: "Coudes", charsFrom: "tube", usual: { text: "Coudes du même système que la descente.", source: F, productId: "coude-descente-standard" }, suggested: { label: "Coudes de descente", unlessParam: { key: "coudes_par_descente", value: "0" } } },
        // §49.6 : « fixation … des tuyaux de descente » sur la ligne de pose cite les colliers sans les chiffrer.
        { key: "collier", family: "downpipe_clamp", label: "Colliers", citedBy: ["fixation", "fixations"], usual: { text: "Un collier tous les 2 m, plus un.", source: FR_REPLY_DESCENTES, productId: "collier-descente-standard" }, suggested: { label: "Colliers de descente", avecOuvrage: ["gouttiere", "gouttiere-pvc-alu"] } },
        { key: "dauphin", family: "downpipe_shoe", label: "Dauphins", usual: { text: "Un dauphin par descente, 1 m (§15).", source: F, productId: "dauphin-standard" }, suggested: { label: "Dauphins (pied de descente)", vaut: { dauphin: "1" } } },
        // Greg, 14 décembre 2026 (« naissances, une par descente ») : des descentes sans gouttière au chantier gardent la case
        // « Naissances » ; avec une gouttière, c'est la sienne qui la propose (jamais deux fois).
        { key: "naissance", family: "gutter_outlet", label: "Naissances", charsFrom: "tube", usual: { text: "Une naissance par descente.", source: F, productId: "naissance-standard" }, suggested: { label: "Naissances (une par descente)", unlessWorks: ["gouttiere", "gouttiere-pvc-alu"] } },
        { key: "cuvette", family: "downpipe_hopper", label: "Cuvettes", charsFrom: "tube", usual: { text: "Une cuvette (jambon) en tête de chaque descente, au diamètre de la descente.", source: F, productId: "cuvette-descente-standard" }, suggested: { label: "Cuvettes (jambons) en tête de descente" } },
      ],
      constants: {
        // Greg, 13 décembre 2026 : « les tuyaux de descente en zinc sont en 2 ml, jamais en 3 ml ; en PVC, généralement 4 ml ».
        tube_zinc: condition(constanteFiche("evacuation.longueur_tube_descente").valeur, "m", F, FOUNDER_DOC, "Tube de descente zinc : longueurs de 2 m (Greg, 13 décembre 2026)."),
        tube_pvc: condition("4", "m", F, FOUNDER_DOC, "Tube de descente PVC : généralement 4 m (Greg, 13 décembre 2026)."),
        espacement_collier: condition("2", "m", FR_REPLY_DESCENTES, FOUNDER_REPLY_DESCENTES, "« colliers tous les 2 m » (réponse du fondateur, 2026-10-05)."),
      },
      needs: [
        {
          id: "tubes",
          slot: "tube",
          // RÈGLE CHANGÉE (Greg, 14 décembre 2026 : « 6 m → 3 tubes de 2 m ») : la longueur totale des descentes en tubes de
          // vente, arrondie au-dessus (les chutes se raboutent). Avant : arrondi descente par descente (2 × 3 m = 4 tubes).
          // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : les dauphins (1 m) sont retirés de cette longueur ; avant, non déduits.
          formula: "arrondi_sup((nb_descentes * hauteur_descente - longueur_dauphins) / longueur_tube)",
          postes: [
            { id: "descentes", libelle: "{= nb_descentes * hauteur_descente} m de descente en tubes de {longueur_tube|m}", formule: "si(longueur_dauphins / longueur_tube > 0, 0, arrondi_sup(nb_descentes * hauteur_descente / longueur_tube))", cle: "hauteur_descente" },
            { id: "sans-dauphins", libelle: "{= nb_descentes * hauteur_descente} m de descente, moins {longueur_dauphins|m} de dauphin = {= nb_descentes * hauteur_descente - longueur_dauphins} m en tubes de {longueur_tube|m}", formule: "si(longueur_dauphins / longueur_tube > 0, arrondi_sup((nb_descentes * hauteur_descente - longueur_dauphins) / longueur_tube), 0)", cle: "hauteur_descente" },
          ],
          unit: "u",
          precision: "{nb_descentes|pluriel:descente:descentes} × {hauteur_descente|m}",
          pieceUnit: { one: "tube de {longueur_tube|m}", many: "tubes de {longueur_tube|m}" },
          designation: "Tubes de descente {matiere_descente} {devis} Ø{diametre_descente|mm#}, longueur {longueur_tube|m}",
          precisionRequires: ["diametre_descente"],
          core: true,
          exclusions: "Longueur totale des descentes, moins les dauphins, en tubes entiers, sans déduire les coudes.",
          source: FR_REPLY_DESCENTES,
          verification: FOUNDER_REPLY_DESCENTES,
          version: 1,
        },
        {
          id: "coudes",
          slot: "coude",
          when: "coudes_par_descente > 0",
          formula: "nb_descentes * coudes_par_descente",
          unit: "u",
          core: true,
          exclusions: "Hors dauphin ou bague de pied.",
          designation: "Coudes de descente {matiere_descente} {devis} Ø{diametre_descente|mm#}",
          precisionRequires: ["diametre_descente"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "colliers",
          slot: "collier",
          formula: "nb_descentes * (arrondi_sup(hauteur_descente / regle.espacement_collier) + 1)",
          unit: "u",
          core: true,
          exclusions: "Un collier tous les 2 m plus un par descente.",
          designation: "Colliers de descente {matiere_descente} Ø{diametre_descente|mm#}",
          precisionRequires: ["diametre_descente"],
          source: FR_REPLY_DESCENTES,
          verification: FOUNDER_REPLY_DESCENTES,
          version: 1,
        },
        {
          id: "naissances-descente",
          slot: "naissance",
          formula: "nb_descentes",
          unit: "u",
          core: false,
          exclusions: "Une naissance par descente.",
          designation: "Naissances {matiere_descente} Ø{diametre_descente|mm#}",
          precisionRequires: ["diametre_descente"],
          source: "baticlair-pratique-accessoires",
          verification: FOUNDER_VALIDATED,
          version: 1,
        },
        {
          // Greg, 12 décembre 2026 : « 1 descente avec un jambon » : une cuvette par descente, au diamètre de la descente.
          id: "cuvettes",
          slot: "cuvette",
          formula: "nb_descentes",
          unit: "u",
          core: true,
          exclusions: "Une cuvette (jambon) en tête de chaque descente.",
          designation: "Cuvettes de descente (jambons) {matiere_descente} Ø{diametre_descente|mm#}",
          precisionRequires: ["diametre_descente"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        {
          id: "dauphins",
          slot: "dauphin",
          when: "dauphin >= 1",
          formula: "nb_descentes",
          unit: "u",
          core: true,
          exclusions: "Un dauphin d'1 m par descente (§15).",
          designation: "Dauphins Ø{diametre_descente|mm#}, 1 m",
          precisionRequires: ["diametre_descente"],
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // Une ligne « voligeage » seule (sous ardoises, tuiles ou bac) : §7 « Support voligeage : m² rampant × 1,05 ».
      // Placé en DERNIER : dans un devis de zinc à joint debout, la volige reste à l'ouvrage zinc (pas de double compte).
      id: "voligeage",
      trade: "roofing",
      section: "principal",
      label: "Voligeage (voliges ou panneaux)",
      triggers: ["sheathing"],
      params: [SURFACE_PARAM, SURFACE_FENETRES_PARAM],
      slots: [{ key: "volige", family: "sheathing", label: "Voliges", keywords: ["volige", "voligeage", "osb", "contreplaque"], usual: { text: "Volige sapin 18 mm (§7).", source: F, productId: "volige-sapin-standard" } }],
      constants: {},
      derived: [SURFACE_COUVERTE],
      needs: [
        {
          id: "voliges",
          slot: "volige",
          formula: "surface_couverte",
          unit: "m2",
          core: true,
          exclusions: "Surface du devis ; la perte de 5 % (§7, « m² rampant × 1,05 ») s'ajoute.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
      ],
    },
    {
      // RANG D'ÉGOUT (Greg, 13 décembre 2026) : « X ml de reprise du rang d'égout » = 2 rangs d'ardoises (doublis + premier
      // rang). Ardoises = arrondi_sup(ml × rangs ÷ largeur), un crochet par ardoise. Avant : la ligne partait en mètres
      // (« Ardoises pour reprise du rang d'égout · 10 ml »), illisible au comptoir.
      id: "rang-egout-ardoises",
      trade: "roofing",
      section: "principal",
      label: "Rang d'égout en ardoises",
      triggers: ["roof_slate_eaves"],
      params: [
        { key: "longueur_egout_ardoise", label: "Longueur du rang d'égout", unit: "m", kind: "site_data", question: "Longueur du rang d'égout ?", fromLineQuantity: true, neverAsk: true, textLabels: ["rang d egout", "doublis"] },
        {
          key: "rangs_egout",
          label: "Rangs à l'égout",
          unit: "u",
          kind: "site_data",
          question: "Combien de rangs à l'égout ?",
          choices: [
            { label: "1 rang", value: "1" },
            { label: "2 rangs (doublis + 1er rang)", value: "2" },
            { label: "3 rangs", value: "3" },
          ],
          default: { value: "2", source: F, verification: FOUNDER_DOC, version: 1, note: "Doublis + premier rang (Greg, 13 décembre 2026)." },
          neverAsk: true,
        },
      ],
      slots: [
        { key: "ardoise", family: "roof_slate", label: "Ardoises", ask: "Quelle ardoise ? Donne son format." },
        { key: "crochet", family: "slate_hook", label: "Crochets d'ardoise", keywords: ["crochet"], usual: { text: "Un crochet inox par ardoise.", source: F, productId: "crochet-ardoise-standard" }, indissociable: true },
      ],
      constants: {},
      needs: [
        {
          id: "ardoises",
          slot: "ardoise",
          formula: "arrondi_sup(longueur_egout_ardoise * rangs_egout / ardoise.largeur)",
          unit: "u",
          core: true,
          exclusions: "Rangs entiers sur la longueur de l'égout, arrondis à l'ardoise au-dessus ; aucune perte en plus.",
          source: F,
          verification: FOUNDER_DOC,
          version: 1,
        },
        { id: "crochets", slot: "crochet", formula: "commande.ardoises", unit: "u", core: true, exclusions: "Un crochet par ardoise du rang d'égout.", source: F, verification: FOUNDER_DOC, version: 1 },
      ],
    },
  ]),
  wasteRules: [
    // Pertes du référentiel du fondateur (pan simple) : appliquées après le calcul, avant l'arrondi au conditionnement.
    // Rang d'égout (Greg, 13 décembre 2026) : rangs entiers arrondis à l'ardoise au-dessus, aucune perte en plus.
    { family: "roof_slate", workItem: "rang-egout-ardoises", slot: "ardoise", rate: "0", source: F, verification: FOUNDER_DOC, version: 1, note: "Rang d'égout : ml × rangs ÷ largeur, arrondi au-dessus (Greg, 13 décembre 2026)." },
    { family: "roof_slate", rate: "5", source: F, verification: FOUNDER_DOC, version: 1, note: "Casse et coupes de rive, pans rectangulaires simples." },
    { family: "roof_slate_fc", rate: "5", source: F, verification: FOUNDER_DOC, version: 1, note: "Comme l'ardoise naturelle (§4 : « mêmes formules »)." },
    // Greg, 29 novembre 2026 : un toit compliqué (dit au devis ou à la voix) prend 10 % de perte au lieu de 5 %.
    { family: "roof_slate", when: { param: "toit_complique", value: "1" }, rate: "10", source: F, verification: FOUNDER_DOC, version: 1, note: "Toit compliqué (croupes, noues, lucarnes) : 10 % (Greg, 29 novembre 2026)." },
    { family: "roof_slate_fc", when: { param: "toit_complique", value: "1" }, rate: "10", source: F, verification: FOUNDER_DOC, version: 1, note: "Toit compliqué : 10 %, comme l'ardoise naturelle (Greg, 29 novembre 2026)." },
    // Un crochet par ardoise commandée (fiche couverture, ardoise.perte_crochets) : une perte nulle n'est pas une marge à dire.
    ...(Number(constanteFiche("ardoise.perte_crochets").valeur) > 0
      ? [{ family: "slate_hook", rate: constanteFiche("ardoise.perte_crochets").valeur, source: FICHE, verification: FICHE_VERIFIEE, version: 2, note: "Perte sur les crochets (fiche couverture)." }]
      : []),
    // Greg, 21 novembre 2026 : « Tuiles à emboîtement : 5 % de casse. » Avant : 3 %.
    { family: "roof_tile", rate: "5", source: F, verification: FOUNDER_DOC, version: 2, note: "Tuiles à emboîtement : 5 % de casse (Greg, 21 novembre 2026)." },
    // Fiche couverture (2026-11-20) : la tuile canal a sa marge, jamais 0 % (casse à la pose 1 %, CTMNC ; coupes en plus).
    { family: "roof_tile_canal", rate: constanteFiche("tuile.perte_canal").valeur, source: FICHE, verification: FICHE_VERIFIEE, version: 1, note: "Tuile canal, couverts et courants (fiche couverture, tuile.perte_canal)." },
    { family: "roof_tile_canal_part", rate: constanteFiche("tuile.perte_canal").valeur, source: FICHE, verification: FICHE_VERIFIEE, version: 1, note: "Tuile canal, couverts et courants (fiche couverture, tuile.perte_canal)." },
    { family: "batten", rate: "5", source: F, verification: FOUNDER_DOC, version: 1, note: "Chutes des contre-liteaux (et des liteaux d'un ouvrage sans règle propre)." },
    // Greg, 22 novembre 2026 : « Liteaux : 10 % de chute au total (pas 10 % en plus des 5 %) » : casse, coupes et aboutage
    // (liteaux de 4 m sur chevrons à 60 cm). Avant : 5 %. Les contre-liteaux restent à 5 %.
    { family: "batten", slot: "liteau", rate: "10", source: F, verification: FOUNDER_DOC, version: 1, note: "Liteaux : 10 % de chute au total, aboutage compris (Greg, 22 novembre 2026)." },
    { family: "zinc_ridge", rate: "5", source: F, verification: FOUNDER_DOC, version: 1, note: "Recouvrements des bandes façonnées." },
    { family: "hip_strip", rate: "5", source: F, verification: FOUNDER_DOC, version: 1, note: "« Zinc en bande (faîtage, noue, rive) : 5 % » (§2), arêtier « ml × 1,05 » (§3)." },
    { family: "sheathing", rate: "5", source: F, verification: FOUNDER_DOC, version: 1, note: "« Support voligeage : m² rampant × 1,05 » (§7)." },
  ],
  // Ouvrages que les devis de couverture comptent à l'unité (vocabulaire seulement).
  countedWorks: [
    { key: "jouee", label: { one: "jouée", many: "jouées" }, keywords: ["jouee", "jouees"] },
    { key: "lucarne", label: { one: "lucarne", many: "lucarnes" }, keywords: ["lucarne"] },
    { key: "cheminee", label: { one: "cheminée", many: "cheminées" }, keywords: ["cheminee", "souche"] },
    { key: "chien_assis", label: { one: "chien-assis", many: "chiens-assis" }, keywords: ["chien assis"] },
  ],
};
