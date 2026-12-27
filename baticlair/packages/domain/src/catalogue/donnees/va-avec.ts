/**
 * « VA AVEC » : LES LIENS MATÉRIAU → COMPLÉMENTS (Greg, 27 décembre 2026 : « une ardoise a forcément besoin de crochets :
 * Mobiiz devrait le savoir et le proposer »). Ici, seulement QUI va avec QUOI. Aucune quantité ni dimension : elles viennent
 * du moteur, par l'emplacement de la fiche couverture (« couverture-ardoises-crochet/crochet »), avec ses règles et ses
 * sources (table Cupa, NF DTU 40.11, 40.13, 40.21, 40.35, 40.41 et 40.5, fiches Edilians, VMZINC, VELUX, table des fixations).
 * Un complément que la fiche ne calcule pas est un article du catalogue : sa quantité se met à la main, jamais inventée.
 */
export type GroupeVaAvec = "Fixations" | "Support" | "Écran" | "Faîtage et rives" | "Accessoires" | "Descentes" | "Zinguerie";
/** Les cotes que le panneau peut demander : jamais plus que ce que les compléments du lien utilisent. */
export type CoteVaAvec = "surface" | "longueur" | "pans" | "descentes" | "hauteur";

export interface ComplementDef {
  cle: string;
  /** Le nom court, au comptoir (« Crochets d'ardoise »). */
  nom: string;
  groupe: GroupeVaAvec;
  /** Vrai : le matériau ne se pose pas sans ; « Tout ajouter » le prend. Sinon : souvent oublié, à cocher. */
  necessaire: boolean;
  /** Une ligne de la liste qui répond à ce besoin : le complément se dit « déjà dans ta liste ». */
  reconnait: RegExp;
  /** L'emplacement de la fiche qui le calcule. */
  slot?: string;
  /** Le nom de comptoir que garde la ligne, quand celui de l'emplacement ne suffit pas. */
  nomLu?: string;
  /** Hors de l'ouvrage du matériau : la ligne que le moteur lit, et la cote qui la mesure. */
  ligne?: { designation: string; cote: "faitage" | "rives" | "egout" | "surface" | "descentes" };
  /** Hors de la fiche : l'article du catalogue, tel qu'il s'y écrit. */
  article?: { designation: string; unite: string };
  /** À quoi il sert, en une phrase courte ; absent quand le nom suffit. */
  pourquoi?: string;
  /** L'unité de la case quand la quantité se met à la main. */
  unite?: string;
  /** Prend la place d'un autre complément (voliges ou liteaux) : dit sur la ligne. */
  remplace?: string;
}

export interface LienVaAvec {
  id: string;
  /** « Va avec tes ardoises ». */
  titre: string;
  /** Le matériau principal, d'après sa désignation (à plat, sans accent). */
  pour: RegExp;
  sauf?: RegExp;
  ouvrage?: string;
  principal?: string;
  /** Ce que mesure la quantité du matériau : le toit (m²), une longueur (m) ou un nombre. */
  mesure: "surface" | "longueur" | "nombre";
  cotes: readonly CoteVaAvec[];
  complements: readonly ComplementDef[];
}

const c = (cle: string, nom: string, groupe: GroupeVaAvec, necessaire: boolean, reconnait: RegExp, o: Pick<ComplementDef, "slot" | "ligne" | "article" | "pourquoi" | "remplace" | "unite" | "nomLu"> = {}): ComplementDef => ({ cle, nom, groupe, necessaire, reconnait, ...o });

const LITEAUX = /^(?:liteaux?|lattes?)\b/;
const CONTRE = /^contre[ -]?(?:liteaux?|lattes?)/;
const ECRAN = /^ecrans? (?:sous|hpv|de sous)|^ecran\b(?!.*adhesif)/;
const ADHESIF = /adhesif/;
const VOLIGE = /^voliges?\b/;
const POINTES_BOIS = /^pointes?\b(?!.*(?:patte|zinc|bardeau|plaque))/;
const DESCENTE_TUBE = /^(?:tubes?|tuyaux?) de descente/;

/** Le bois et l'écran sous une couverture à liteaux : les mêmes emplacements dans chaque fiche. */
const support = (o: string, adhesif = true): ComplementDef[] => [
  c("liteau", "Liteaux", "Support", true, LITEAUX, { slot: `${o}/liteau`, unite: "m" }),
  c("pointes", "Pointes pour liteaux", "Fixations", true, /^pointes?\b.*(?:liteau)|^pointes? (?:tete|galva|annelee|torsadee)/, { slot: "bois/pointes-liteau", unite: "boîtes de 1 kg" }),
  c("ecran", "Écran sous-toiture", "Écran", true, ECRAN, { slot: `${o}/ecran`, unite: "rouleaux" }),
  c("contre-liteau", "Contre-liteaux", "Support", true, CONTRE, { slot: `${o}/contre_liteau`, unite: "m", pourquoi: "Sous les liteaux, dès qu'il y a un écran" }),
  c("pointes-contre", "Pointes pour contre-liteaux", "Fixations", true, /^pointes?\b.*contre/, { slot: "bois/pointes-contre-liteau", unite: "boîtes de 1 kg" }),
  ...(adhesif ? [c("adhesif", "Adhésif pour l'écran", "Écran", false, ADHESIF, { slot: `${o}/adhesif_ecran` })] : []),
];
const VENTILATION = (o: string): ComplementDef => c("sortie", "Sortie de ventilation (VMC)", "Accessoires", false, /^sorties?\b.*ventilation|douille|lanterne/, { slot: `${o}/sortie_ventilation`, ...(/tuiles/.test(o) ? { nomLu: "Tuile à douille et lanterne" } : {}) });
const RIVES_ZINC = c("rives", "Rives en zinc", "Faîtage et rives", true, /\brives?\b/, { slot: "bandes-zinc/bande", ligne: { designation: "Bande de rive zinc", cote: "rives" } });
const FAITAGE_TUILE: ComplementDef[] = [
  c("faitiere", "Faîtières", "Faîtage et rives", true, /^faitieres?\b/, { slot: "faitage/faitiere", ligne: { designation: "Faîtières", cote: "faitage" } }),
  c("closoir", "Closoir de faîtage", "Faîtage et rives", true, /^closoirs?\b/, { slot: "faitage/closoir", ligne: { designation: "Faîtières", cote: "faitage" }, pourquoi: "Pour un faîtage à sec" }),
  c("about", "Abouts de faîtage", "Faîtage et rives", false, /^(?:abouts?|frontons?)\b/, { slot: "faitage/about", ligne: { designation: "Faîtières", cote: "faitage" } }),
  c("crochet-faitiere", "Crochets de faîtière", "Fixations", false, /(?:crochets?|clips?|fixations?).*faitiere/, { slot: "faitage/fixation_faitiere", ligne: { designation: "Faîtières", cote: "faitage" } }),
];
const DESCENTES: ComplementDef[] = [
  c("tube", "Tuyaux de descente", "Descentes", false, DESCENTE_TUBE, { slot: "descente/tube", ligne: { designation: "Descente", cote: "descentes" } }),
  c("coude", "Coudes de descente", "Descentes", false, /^coudes?\b/, { slot: "descente/coude", ligne: { designation: "Descente", cote: "descentes" } }),
  c("collier", "Colliers de descente", "Descentes", false, /^colliers?\b/, { slot: "descente/collier", ligne: { designation: "Descente", cote: "descentes" } }),
  c("dauphin", "Dauphins (pied de descente)", "Descentes", false, /^dauphins?\b/, { slot: "descente/dauphin", pourquoi: "Il remplace 1 m de tuyau", ligne: { designation: "Descente", cote: "descentes" } }),
];

export const LIENS_VA_AVEC: readonly LienVaAvec[] = [
  {
    id: "ardoise-fibres-ciment",
    titre: "Va avec tes ardoises fibres-ciment",
    pour: /^ardoises? fibres? ?ciment/,
    ouvrage: "couverture-ardoises-fibres-ciment",
    principal: "ardoise",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      c("clou", "Clous inox", "Fixations", true, /^clous?\b/, { slot: "couverture-ardoises-fibres-ciment/clou" }),
      c("crochet", "Crochets d'antivent", "Fixations", true, /^crochets?\b(?!.*goutti)/, { slot: "couverture-ardoises-fibres-ciment/antivent" }),
      ...support("couverture-ardoises-fibres-ciment"),
      c("faitiere", "Faîtières", "Faîtage et rives", true, /^faitieres?\b|^faitage/, { slot: "faitage/faitiere", ligne: { designation: "Faîtières pour ardoises fibres-ciment", cote: "faitage" } }),
      RIVES_ZINC,
      VENTILATION("couverture-ardoises-fibres-ciment"),
    ],
  },
  {
    id: "ardoise",
    titre: "Va avec tes ardoises",
    pour: /^ardoises?\b/,
    sauf: /faitage|lignolet|biaise|crochet/,
    ouvrage: "couverture-ardoises-crochet",
    principal: "ardoise",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      c("crochet", "Crochets d'ardoise", "Fixations", true, /^crochets? (?:d['’ ]?)?ardoise/, { slot: "couverture-ardoises-crochet/crochet" }),
      ...support("couverture-ardoises-crochet"),
      c("faitiere", "Faîtières", "Faîtage et rives", true, /^faitieres?\b|^faitage|lignolet/, { slot: "couverture-ardoises-crochet/faitiere" }),
      c("mortier", "Mortier de faîtage", "Accessoires", false, /^mortiers?\b/, { slot: "faitage/mortier", ligne: { designation: "Faîtières", cote: "faitage" }, pourquoi: "Pour un faîtage scellé" }),
      RIVES_ZINC,
      c("volige", "Voliges", "Support", false, VOLIGE, { slot: "voligeage/volige", ligne: { designation: "Voliges", cote: "surface" }, remplace: "À la place des liteaux" }),
      c("clou", "Clous d'ardoise", "Fixations", false, /^clous?\b/, { slot: "couverture-ardoises-crochet/clou", pourquoi: "Pour l'égout, les rives et le faîtage" }),
      c("chatiere", "Chatières pour ardoise", "Accessoires", false, /^chatieres?\b/, { article: { designation: "Chatière pour ardoise zinc noir", unite: "pièces" } }),
      VENTILATION("couverture-ardoises-crochet"),
    ],
  },
  {
    id: "tuile-canal",
    titre: "Va avec tes tuiles canal",
    pour: /^tuiles? .*canal|^tuiles? canal/,
    ouvrage: "couverture-tuiles-canal",
    principal: "tuile",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      c("liteau", "Liteaux", "Support", true, LITEAUX, { slot: "couverture-tuiles-canal/liteau", unite: "m" }),
      c("pointes", "Pointes pour liteaux", "Fixations", true, POINTES_BOIS, { slot: "bois/pointes-liteau", unite: "boîtes de 1 kg" }),
      c("rive", "Bardelis (tuiles de rive)", "Faîtage et rives", true, /bardelis|tuiles? (?:de|d about de) rive/, { slot: "couverture-tuiles-canal/rive" }),
      ...FAITAGE_TUILE.slice(0, 2),
      c("crochet-tuile", "Crochets de tuile", "Fixations", false, /^crochets? de tuile/, { article: { designation: "Crochet de tuile à pince", unite: "boîtes de 400" } }),
      VENTILATION("couverture-tuiles-canal"),
    ],
  },
  {
    id: "tuile",
    titre: "Va avec tes tuiles",
    pour: /^tuiles?\b/,
    sauf: /rive|faitage|chatiere|douille|verre|egout|ventilation|about|metallique/,
    ouvrage: "couverture-tuiles-emboitement",
    principal: "tuile",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      ...support("couverture-tuiles-emboitement"),
      ...FAITAGE_TUILE,
      c("rive", "Tuiles de rive", "Faîtage et rives", true, /tuiles? (?:de|d about de) rive|^rives?\b/, { slot: "couverture-tuiles-emboitement/rive" }),
      c("fixation", "Crochets de fixation des tuiles", "Fixations", false, /^crochets? (?:de tuile|pare)|^vis de fixation de tuile|fixation des tuiles/, { slot: "couverture-tuiles-emboitement/fixation", unite: "boîtes de 400" }),
      c("chatiere", "Chatières", "Accessoires", false, /chatiere/, { slot: "couverture-tuiles-emboitement/chatiere", pourquoi: "La ventilation du toit" }),
      VENTILATION("couverture-tuiles-emboitement"),
    ],
  },
  {
    id: "joint-debout",
    titre: "Va avec ton zinc à joint debout",
    pour: /^bobines? (?:de )?zinc\b|^bacs? (?:zinc|joint debout)|^zinc joint debout|^couverture zinc joint debout/,
    sauf: /largeur (?:250|330|400|1000)/,
    ouvrage: "couverture-zinc-joint-debout",
    principal: "couverture",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      c("patte-coulissante", "Pattes coulissantes", "Fixations", true, /pattes?.*coulissante/, { slot: "couverture-zinc-joint-debout/patte_coulissante" }),
      c("patte-fixe", "Pattes fixes", "Fixations", true, /pattes?.*fixe/, { slot: "couverture-zinc-joint-debout/patte_fixe" }),
      c("fixation-patte", "Pointes pour les pattes", "Fixations", true, /^pointes?\b.*patte/, { slot: "couverture-zinc-joint-debout/fixation_patte" }),
      c("faitage", "Faîtage zinc", "Faîtage et rives", true, /^faitages?\b/, { slot: "couverture-zinc-joint-debout/faitage" }),
      c("rives", "Bandes de rive zinc", "Faîtage et rives", true, /\brives?\b/, { slot: "couverture-zinc-joint-debout/rive" }),
      c("egout", "Bandes d'égout zinc", "Faîtage et rives", true, /egout/, { slot: "couverture-zinc-joint-debout/egout" }),
      c("volige", "Voliges", "Support", false, VOLIGE, { slot: "couverture-zinc-joint-debout/volige", pourquoi: "Si le support est à refaire" }),
      c("natte", "Natte sous le zinc", "Écran", false, /natte/, { slot: "couverture-zinc-joint-debout/natte", pourquoi: "Sur panneaux ou toiture non ventilée" }),
      VENTILATION("couverture-zinc-joint-debout"),
    ],
  },
  {
    id: "tasseaux",
    titre: "Va avec ton zinc à tasseaux",
    pour: /^couvre ?joints? zinc|^tasseaux? bois|^couverture zinc a tasseaux/,
    ouvrage: "couverture-zinc-tasseaux",
    principal: "couverture",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      c("bobine", "Zinc en bobine", "Zinguerie", true, /^bobine/, { slot: "couverture-zinc-tasseaux/bobine" }),
      c("tasseau", "Tasseaux bois", "Support", true, /^tasseau/, { slot: "couverture-zinc-tasseaux/tasseau" }),
      c("couvre-joint", "Couvre-joints zinc", "Zinguerie", true, /couvre ?joint/, { slot: "couverture-zinc-tasseaux/couvre_joint" }),
      c("patte", "Pattes à tasseau", "Fixations", true, /pattes? a tasseau/, { article: { designation: "Patte à tasseau", unite: "pièces" } }),
      VENTILATION("couverture-zinc-tasseaux"),
    ],
  },
  {
    id: "bac-acier",
    titre: "Va avec ton bac acier",
    pour: /^(?:plaques? )?bacs? acier/,
    sauf: /faitiere|rive|solin|egout|vis|closoir/,
    ouvrage: "couverture-bac-acier",
    principal: "couverture",
    mesure: "surface",
    cotes: ["surface", "longueur", "pans"],
    complements: [
      c("vis", "Vis autoperceuses", "Fixations", true, /^vis\b/, { slot: "couverture-bac-acier/vis" }),
      c("faitiere", "Faîtière bac acier", "Faîtage et rives", true, /^faitieres?\b/, { slot: "couverture-bac-acier/faitiere" }),
      c("rive", "Rives bac acier", "Faîtage et rives", true, /^rives?\b/, { slot: "couverture-bac-acier/rive" }),
      c("closoir", "Closoirs mousse", "Accessoires", true, /^closoirs?\b/, { slot: "couverture-bac-acier/closoir" }),
      VENTILATION("couverture-bac-acier"),
    ],
  },
  {
    id: "gouttiere-pvc-alu",
    titre: "Va avec ta gouttière",
    pour: /^gouttieres? (?:pvc|alu)|^gouttieres?.*\b(?:pvc|aluminium|alu)\b/,
    ouvrage: "gouttiere-pvc-alu",
    principal: "profil",
    mesure: "longueur",
    cotes: ["longueur", "descentes", "hauteur"],
    complements: [
      c("crochet", "Crochets de gouttière", "Fixations", true, /^crochets? (?:de )?goutt/, { slot: "gouttiere-pvc-alu/crochet" }),
      c("jonction", "Jonctions de gouttière", "Accessoires", true, /^jonctions?\b/, { slot: "gouttiere-pvc-alu/jonction" }),
      c("talon", "Talons (fonds)", "Accessoires", true, /^(?:talons?|fonds?)\b/, { slot: "gouttiere-pvc-alu/talon" }),
      c("naissance", "Naissances", "Accessoires", true, /^(?:naissances?|moignons?)\b/, { slot: "gouttiere-pvc-alu/naissance" }),
      ...DESCENTES.filter((x) => x.cle !== "dauphin"),
    ],
  },
  {
    id: "gouttiere",
    titre: "Va avec ta gouttière",
    pour: /^gouttieres?\b/,
    ouvrage: "gouttiere",
    principal: "profil",
    mesure: "longueur",
    cotes: ["longueur", "descentes", "hauteur"],
    complements: [
      c("crochet", "Crochets de gouttière", "Fixations", true, /^crochets? (?:de )?goutt/, { slot: "gouttiere/crochet" }),
      c("talon", "Talons (fonds)", "Accessoires", true, /^(?:talons?|fonds?)\b/, { slot: "gouttiere/talon" }),
      c("naissance", "Naissances", "Accessoires", true, /^(?:naissances?|moignons?)\b/, { slot: "gouttiere/naissance" }),
      c("etain", "Étain à souder", "Accessoires", false, /^etain/, { article: { designation: "Étain à souder 28 %", unite: "barres" } }),
      c("decapant", "Décapant pour zinc", "Accessoires", false, /^decapant/, { article: { designation: "Décapant pour zinc 1 L", unite: "flacons" } }),
      ...DESCENTES,
    ],
  },
  {
    id: "descente",
    titre: "Va avec tes descentes",
    pour: DESCENTE_TUBE,
    ouvrage: "descente",
    principal: "tube",
    mesure: "longueur",
    cotes: ["descentes", "hauteur"],
    complements: [
      c("collier", "Colliers de descente", "Fixations", true, /^colliers?\b/, { slot: "descente/collier" }),
      c("coude", "Coudes de descente", "Accessoires", true, /^coudes?\b/, { slot: "descente/coude" }),
      c("naissance", "Naissances", "Accessoires", false, /^(?:naissances?|moignons?)\b/, { slot: "descente/naissance" }),
      c("cuvette", "Cuvettes (jambons)", "Accessoires", false, /^(?:cuvettes?|jambons?|boites? a eau)\b/, { slot: "descente/cuvette" }),
      c("dauphin", "Dauphins (pied de descente)", "Accessoires", false, /^dauphins?\b/, { slot: "descente/dauphin", pourquoi: "Il remplace 1 m de tuyau" }),
    ],
  },
  {
    id: "fenetre-de-toit",
    titre: "Va avec ta fenêtre de toit",
    pour: /^(?:fenetres? de toit|velux|chassis de toit)\b/,
    sauf: /tabatiere|raccord|volet|store|collerette|habillage/,
    ouvrage: "fenetre-de-toit",
    principal: "fenetre",
    mesure: "nombre",
    cotes: [],
    complements: [
      c("raccord", "Raccord d'étanchéité", "Accessoires", true, /raccord|jeux? de profiles/, { slot: "fenetre-de-toit/raccord" }),
      c("collerette", "Collerette d'écran (BFX)", "Écran", false, /collerette/, { slot: "fenetre-de-toit/collerette" }),
      c("isolation", "Kit d'isolation (BDX)", "Accessoires", false, /isolation/, { slot: "fenetre-de-toit/isolation" }),
      c("pare-vapeur", "Pare-vapeur (BBX)", "Écran", false, /pare ?vapeur/, { slot: "fenetre-de-toit/pare_vapeur" }),
      c("volet", "Volet roulant", "Accessoires", false, /volet/, { slot: "fenetre-de-toit/volet" }),
      c("store", "Store d'occultation", "Accessoires", false, /store/, { slot: "fenetre-de-toit/store" }),
      c("habillage", "Habillage intérieur", "Accessoires", false, /habillage/, { slot: "fenetre-de-toit/habillage" }),
    ],
  },
  {
    id: "faitiere",
    titre: "Va avec ton faîtage",
    pour: /^faitieres?\b(?!.*(?:bac|plaque|bardeau))/,
    ouvrage: "faitage",
    principal: "faitiere",
    mesure: "longueur",
    cotes: ["longueur"],
    complements: [
      ...FAITAGE_TUILE.slice(1).map(({ ligne: _ligne, ...x }): ComplementDef => ({ ...x, necessaire: x.cle !== "about" })),
      c("mortier", "Mortier de faîtage", "Accessoires", false, /^mortiers?\b/, { slot: "faitage/mortier", remplace: "Pour un faîtage scellé, à la place du closoir" }),
    ],
  },
  {
    id: "liteaux",
    titre: "Va avec tes liteaux",
    pour: LITEAUX,
    mesure: "longueur",
    cotes: [],
    complements: [c("pointes", "Pointes pour liteaux", "Fixations", true, POINTES_BOIS, { slot: "bois/pointes-liteau", unite: "boîtes de 1 kg" })],
  },
  {
    id: "contre-liteaux",
    titre: "Va avec tes contre-liteaux",
    pour: CONTRE,
    mesure: "longueur",
    cotes: [],
    complements: [c("pointes", "Pointes pour contre-liteaux", "Fixations", true, /^pointes?\b.*contre/, { slot: "bois/pointes-contre-liteau", unite: "boîtes de 1 kg" })],
  },
  {
    id: "voliges",
    titre: "Va avec tes voliges",
    pour: VOLIGE,
    mesure: "surface",
    cotes: [],
    complements: [c("pointes", "Pointes pour voliges", "Fixations", true, POINTES_BOIS, { slot: "bois/pointes-volige", unite: "boîtes de 1 kg" })],
  },
  {
    id: "solin",
    titre: "Va avec ton solin",
    pour: /^(?:bandes? porte ?solins?|solins? zinc)/,
    ouvrage: "bande-porte-solin",
    principal: "porte_solin",
    mesure: "longueur",
    cotes: [],
    complements: [
      c("mortier", "Mortier de solin", "Accessoires", true, /^mortiers?\b/, { slot: "bande-porte-solin/mortier" }),
      c("mastic", "Mastic d'étanchéité", "Accessoires", false, /mastic|silicone/, { slot: "bande-porte-solin/mastic", remplace: "À la place du mortier" }),
    ],
  },
  {
    id: "plaque-fibres-ciment",
    titre: "Va avec tes plaques ondulées",
    pour: /^plaques? fibres ?ciment|^plaques? polycarbonate|^toles? ondulees?/,
    mesure: "nombre",
    cotes: [],
    complements: [
      c("fixation", "Tire-fonds pour plaque ondulée", "Fixations", true, /tire ?fond/, { article: { designation: "Tire-fond pour plaque ondulée", unite: "boîtes de 100" } }),
      c("mousse", "Bande mousse d'étanchéité", "Accessoires", false, /bande.*mousse|closoir/, { article: { designation: "Bande d'étanchéité mousse pour plaque ondulée", unite: "m" } }),
      c("faitiere", "Faîtières pour plaque", "Faîtage et rives", true, /^faitieres?\b/, { article: { designation: "Faîtière pour plaque fibres-ciment", unite: "pièces" } }),
    ],
  },
  {
    id: "plaque-bitumee",
    titre: "Va avec tes plaques bitumées",
    pour: /^plaques? bitumees? ondulees?/,
    mesure: "nombre",
    cotes: [],
    complements: [
      c("fixation", "Pointes à tête plastique", "Fixations", true, /pointes?.*plastique/, { article: { designation: "Pointe à tête plastique pour plaque bitumée noir", unite: "pièces" } }),
      c("faitiere", "Faîtières pour plaque bitumée", "Faîtage et rives", true, /^faitieres?\b/, { article: { designation: "Faîtière pour plaque bitumée noir", unite: "pièces" } }),
    ],
  },
  {
    id: "bardeau",
    titre: "Va avec tes bardeaux bitumés",
    pour: /^bardeaux? bitumes?/,
    mesure: "nombre",
    cotes: [],
    complements: [
      c("pointes", "Pointes à tête large", "Fixations", true, /pointes?.*tete large/, { article: { designation: "Pointe à tête large galvanisée", unite: "boîtes" } }),
      c("sous-couche", "Sous-couche bitumée", "Écran", true, /sous couche/, { article: { designation: "Sous-couche bitumée pour bardeaux", unite: "rouleaux" } }),
      c("faitiere", "Faîtières pour bardeaux", "Faîtage et rives", true, /^faitieres?\b/, { article: { designation: "Faîtière pour bardeaux bitumés", unite: "paquets" } }),
      c("colle", "Colle bitume", "Accessoires", false, /colle/, { article: { designation: "Colle bitume pour bardeaux 310 ml", unite: "cartouches" } }),
    ],
  },
  {
    id: "zinc-a-plier",
    titre: "Va avec ton zinc",
    pour: /^feuilles? de zinc|^cheneaux? zinc|^noues? zinc/,
    mesure: "nombre",
    cotes: [],
    complements: [
      c("etain", "Étain à souder", "Accessoires", false, /^etain/, { article: { designation: "Étain à souder 28 %", unite: "barres" } }),
      c("decapant", "Décapant pour zinc", "Accessoires", false, /^decapant/, { article: { designation: "Décapant pour zinc 1 L", unite: "flacons" } }),
    ],
  },
];
