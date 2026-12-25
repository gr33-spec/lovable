import { MARGE, ch, choisi, marge, nb, rappelMarge, vente } from "../kit.js";
import type { ChampDeFiche, Donnees, OuvrageDePack, PackMetier, RegleDeBesoin, Vente } from "../modele.js";
import { fr } from "../texte.js";

/**
 * PACK PEINTURE. Rien n'est supposé : le rendement (m² par litre) et la consommation d'un enduit dépendent du produit,
 * ils sont écrits sur le pot ou le sac, donc DEMANDÉS ; le nombre de couches ou de passes est DIT.
 * Calculs : surface × couches ÷ rendement = litres ; surface × passes × consommation = kg ; toile de verre = surface ÷
 * surface du rouleau (25 ou 50 m², `referentiels/metiers/peinture.md` S5) ; papier peint = compte des lés dans des
 * rouleaux de 10,05 m (format courant 10,05 × 0,53 m, même fiche S6), sans raccord de motif supposé.
 * Aucune ouverture (porte, fenêtre) n'est déduite : la surface est celle que dit l'artisan.
 * La contenance des pots varie selon les négoces : dite, la liste sort en pots ; sinon en litres, contenance à préciser.
 */

const COUCHES = nb("couches", "Nombre de couches", "Combien de couches ?", "u", { mots: ["couche"], min: 1, max: 4 });

/** En m² par litre : l'unité « m2 » permet de lire « 10 m² au litre » ; la question et le calcul disent « par litre ». */
const RENDEMENT = nb("rendement", "Rendement du pot (m² couverts par litre)", "Quel rendement sur ton pot, en m² par litre ?", "m2", {
  mots: ["rendement", "au litre", "par litre", "du litre"],
  min: 3,
  max: 20,
});

const FINITION = ch("finition", "Finition", "Quelle finition : mat, velours, satin ou brillant ?", [
  ["mat", "Mat", "mat", "mate"],
  ["velours", "Velours", "velours", "veloute", "veloutee"],
  ["satin", "Satin", "satin", "satine", "satinee"],
  ["brillant", "Brillant", "brillant", "brillante"],
]);

const TEINTE = ch("teinte", "Teinte", "Blanc ou teinté ?", [
  ["blanc", "Blanc", "blanc", "blanche"],
  ["teinte", "Teinté", "teinte", "teintee", "couleur", "en couleur", "ral", "nuancier"],
]);

/** Les contenances courantes, reconnues seulement quand l'artisan les dit. Jamais demandées, jamais supposées. */
const CONTENANCES: readonly number[] = [1, 2.5, 3, 5, 10, 15];
const POT = ch(
  "pot",
  "Contenance des pots",
  "Tu les prends en pots de combien de litres ?",
  CONTENANCES.map((n): [string, string, ...string[]] => {
    const formes = n === 2.5 ? ["2,5", "2.5"] : [String(n)];
    const mots = formes.flatMap((f) => [
      // « 1 litre » se dit aussi pour le rendement (« 10 m² pour 1 litre ») : seul « pot de 1 » compte.
      ...(n === 1 ? [] : [`${f} l`, `${f} litre`, `${f}l`]),
      ...["pot", "pots", "seau", "seaux", "bidon", "bidons"].map((c) => `${c} de ${f}`),
    ]);
    return [`${n}L`, `${fr(n)} L`, ...mots];
  }),
  { facultatif: true },
);

const contenance = (d: Donnees): number | null => CONTENANCES.find((n) => `${n}L` === d.pot) ?? null;

function enPots(d: Donnees): Vente {
  const n = contenance(d);
  if (n === null) return vente(1, "litre", "litres");
  const c = n >= 10 ? "seau" : "pot";
  return vente(n, `${c} de ${fr(n)} L`, `${c}s de ${fr(n)} L`.replace("seaus", "seaux"));
}

const OUTILLAGE = "Rouleaux, pinceaux, bâches et adhésif de masquage : à voir avec ton négoce.";
const FOND = "Litres comptés au rendement de ton pot : un fond qui boit ou une teinte vive en demande plus.";

interface Liquide {
  id: string;
  libelle: string;
  mots: string[];
  /** Le début de la désignation : « Peinture murs intérieurs ». */
  nom: string;
  question: string;
  motsSurface: string[];
  /** Les choix dits qui nomment le produit (finition, teinte, aspect) : demandés, écrits dans la désignation. */
  qualites: ChampDeFiche[];
  /** Ce que le négoce tranche en plus (jamais une question). */
  aPreciser?: (d: Donnees) => string | undefined;
  maxSurface?: number;
  rappels: string[];
}

/** Un produit qui s'applique en couches : surface × couches ÷ rendement du pot = litres. */
function liquide(o: Liquide): OuvrageDePack {
  const champs: ChampDeFiche[] = [
    nb("surface", "Surface", o.question, "m2", { mots: ["surface", "a peindre", "a faire", ...o.motsSurface], min: 1, max: o.maxSurface ?? 2000 }),
    COUCHES,
    RENDEMENT,
    ...o.qualites,
    POT,
    MARGE,
  ];
  const regle: RegleDeBesoin = {
    cle: (d) => `${o.id}-${o.qualites.map((q) => d[q.cle] ?? "?").join("-")}-${d.pot ?? "litres"}`,
    designation: (d) => [o.nom, ...o.qualites.map((q) => choisi(champs, q.cle, d, `${q.libelle.toLowerCase()} à préciser`))].join(", "),
    depend: ["surface", "couches", "rendement"],
    besoin: (v) => (v.rendement! > 0 ? (v.surface! * v.couches!) / v.rendement! : 0),
    detail: (v) => `${fr(v.surface!)} m² × ${fr(v.couches!)} couche${v.couches! > 1 ? "s" : ""} ÷ ${fr(v.rendement!)} m² par litre`,
    unite: "L",
    perte: marge,
    vente: enPots,
    aPreciser: (d) =>
      [d.teinte === "teinte" || d.aspect === "teinte" ? "teinte (référence du nuancier)" : undefined, o.aPreciser?.(d), contenance(d) === null ? "contenance des pots" : undefined]
        .filter(Boolean)
        .join(", ") || undefined,
  };
  return { id: o.id, libelle: o.libelle, mots: o.mots, champs, besoins: [regle], rappels: (d) => [...rappelMarge(d), ...o.rappels].slice(0, 3) };
}

const murs = liquide({
  id: "peinture-murs",
  libelle: "Peinture des murs",
  mots: ["peinture mur", "peinture murale", "peinture des murs", "peinture de mur", "peinture sur mur", "peindre les murs", "murs a peindre", "peinture interieure"],
  nom: "Peinture murs intérieurs",
  question: "Quelle surface de murs à peindre, en m² ?",
  motsSurface: ["mur", "de peinture"],
  qualites: [FINITION, TEINTE],
  rappels: ["Portes et fenêtres : je ne déduis rien, je prends la surface de murs que tu me dis.", OUTILLAGE],
});

const plafond = liquide({
  id: "peinture-plafond",
  libelle: "Peinture du plafond",
  mots: ["peinture plafond", "peinture du plafond", "peinture des plafonds", "peinture de plafond", "peindre le plafond", "peindre les plafonds", "plafond a peindre", "plafonds a peindre"],
  nom: "Peinture plafond",
  question: "Quelle surface de plafond à peindre, en m² ?",
  motsSurface: ["plafond", "de peinture"],
  qualites: [FINITION, TEINTE],
  rappels: [FOND, OUTILLAGE],
});

const boiseries = liquide({
  id: "peinture-boiseries",
  libelle: "Peinture des boiseries",
  mots: ["peinture boiserie", "peinture des boiseries", "peinture bois", "laque", "laque boiserie", "peinture porte", "peinture des portes", "peinture plinthe", "peinture des plinthes", "portes a peindre", "plinthes a peindre", "boiseries a peindre"],
  nom: "Peinture laque pour boiseries",
  question: "Quelle surface de boiseries à peindre, en m² ?",
  motsSurface: ["boiserie", "porte", "plinthe", "laque", "de peinture"],
  qualites: [FINITION, TEINTE],
  aPreciser: () => "acrylique ou glycéro",
  maxSurface: 500,
  rappels: ["Portes et plinthes : je ne convertis pas un nombre de portes en m², donne-moi la surface à peindre.", "Abrasifs et brosses à laquer : à voir avec ton négoce."],
});

const SUPPORT = ch(
  "support",
  "Support",
  "Sur quel support : plaques de plâtre, plâtre, bois ou ancienne peinture ?",
  [
    ["plaque", "Plaques de plâtre", "plaque de platre", "plaque", "ba13", "plaque neuve"],
    ["platre", "Plâtre", "platre", "enduit platre"],
    ["bois", "Bois", "bois", "boiserie"],
    ["ancien", "Ancienne peinture", "ancienne peinture", "deja peint", "fond peint", "vieille peinture"],
  ],
  { facultatif: true },
);

const impression = liquide({
  id: "impression",
  libelle: "Impression (sous-couche)",
  mots: ["impression", "couche d impression", "sous couche", "sous couche d impression", "sous couche peinture"],
  nom: "Impression (sous-couche)",
  question: "Quelle surface à passer en impression, en m² ?",
  motsSurface: ["impression", "sous couche"],
  qualites: [],
  aPreciser: (d) => (d.support ? undefined : "type d'impression selon ton support"),
  rappels: [FOND, OUTILLAGE],
});
impression.champs.splice(3, 0, SUPPORT);
impression.besoins[0]!.cle = (d) => `impression-${d.support ?? "?"}-${d.pot ?? "litres"}`;
impression.besoins[0]!.designation = (d) => (d.support ? `Impression (sous-couche) pour ${choisi(impression.champs, "support", d, "")}` : "Impression (sous-couche)");

const facade = liquide({
  id: "peinture-facade",
  libelle: "Peinture de façade",
  mots: ["peinture facade", "peinture de facade", "peinture des facades", "peinture exterieure", "ravalement peinture", "peinture de ravalement", "facade a peindre", "facade a repeindre"],
  nom: "Peinture de façade",
  question: "Quelle surface de façade à peindre, en m² ?",
  motsSurface: ["facade", "ravalement", "de peinture"],
  qualites: [TEINTE],
  aPreciser: () => "type de peinture de façade selon ton support",
  maxSurface: 5000,
  rappels: ["Fenêtres et portes : je ne déduis rien, je prends la surface de façade que tu me dis.", "Fixateur ou sous-couche de façade : selon ton support, à voir avec ton négoce."],
});

const lasure = liquide({
  id: "lasure",
  libelle: "Lasure",
  mots: ["lasure", "lasurer"],
  nom: "Lasure bois",
  question: "Quelle surface de bois à lasurer, en m² ?",
  motsSurface: ["lasure", "bois", "bardage"],
  qualites: [
    ch("aspect", "Aspect", "Lasure incolore ou teintée ?", [
      ["incolore", "Incolore", "incolore", "transparent", "transparente"],
      ["teinte", "Teintée", "teinte", "teintee", "ton bois", "chene", "couleur"],
    ]),
  ],
  aPreciser: () => "intérieur ou extérieur",
  rappels: [FOND, "Brosses à lasure et abrasifs : à voir avec ton négoce."],
});

const vernis = liquide({
  id: "vernis",
  libelle: "Vernis",
  mots: ["vernis", "vernir", "vitrificateur"],
  nom: "Vernis bois",
  question: "Quelle surface de bois à vernir, en m² ?",
  motsSurface: ["vernis", "bois", "parquet"],
  qualites: [
    ch("finition", "Finition", "Quelle finition : mat, satin ou brillant ?", [
      ["mat", "Mat", "mat", "mate"],
      ["satin", "Satin", "satin", "satine", "satinee"],
      ["brillant", "Brillant", "brillant", "brillante"],
    ]),
  ],
  aPreciser: () => "usage du vernis (meuble, parquet, extérieur)",
  rappels: [FOND, "Abrasifs entre couches : à voir avec ton négoce."],
});

// ENDUIT DE LISSAGE : surface × passes × consommation écrite sur le sac. Le conditionnement varie (sacs, seaux) : vendu au kg.
const enduitChamps: ChampDeFiche[] = [
  nb("surface", "Surface", "Quelle surface à enduire, en m² ?", "m2", { mots: ["surface", "a enduire", "a lisser", "a ratisser", "enduit", "lissage", "ratissage", "de mur"], min: 1, max: 2000 }),
  nb("passes", "Nombre de passes", "Combien de passes d'enduit ?", "u", { mots: ["passe"], min: 1, max: 4 }),
  nb("consommation", "Consommation de l'enduit", "Quelle consommation sur ton sac, en kg par m² et par passe ?", "kg/m²", { mots: ["consommation", "kg par m2", "kg au m2", "kilo au m2", "kilo par m2"], min: 0.05, max: 3 }),
  ch("forme", "Poudre ou pâte", "Enduit en poudre ou en pâte prête à l'emploi ?", [
    ["poudre", "En poudre", "poudre", "en sac", "a gacher"],
    ["pate", "En pâte", "pate", "pret a l emploi", "prete a l emploi", "en seau"],
  ]),
  MARGE,
];

const enduit: OuvrageDePack = {
  id: "enduit-lissage",
  libelle: "Enduit de lissage",
  mots: ["enduit de lissage", "lissage", "ratissage", "enduit de ratissage", "enduit a lisser", "ratisser"],
  champs: enduitChamps,
  besoins: [
    {
      cle: (d) => `enduit-lissage-${d.forme ?? "?"}`,
      designation: (d) => `Enduit de lissage ${d.forme === "poudre" ? "en poudre" : d.forme === "pate" ? "en pâte prêt à l'emploi" : "(poudre ou pâte à préciser)"}`,
      depend: ["surface", "passes", "consommation"],
      besoin: (v) => v.surface! * v.passes! * v.consommation!,
      detail: (v) => `${fr(v.surface!)} m² × ${fr(v.passes!)} passe${v.passes! > 1 ? "s" : ""} × ${fr(v.consommation!)} kg par m²`,
      unite: "kg",
      perte: marge,
      vente: vente(1, "kg", "kg"),
      aPreciser: (d) => (d.forme === "pate" ? "contenance des seaux" : d.forme === "poudre" ? "poids des sacs" : "conditionnement (sacs ou seaux)"),
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Enduit de rebouchage pour les trous et fissures : pas compté, à voir avec ton négoce.", "Abrasifs et couteaux à enduire : à voir avec ton négoce."],
};

// TOILE DE VERRE : surface ÷ surface du rouleau dit (25 ou 50 m²).
const toileChamps: ChampDeFiche[] = [
  nb("surface", "Surface", "Quelle surface de toile de verre à poser, en m² ?", "m2", { mots: ["surface", "toile de verre", "de toile", "a poser", "a entoiler", "de mur"], min: 1, max: 2000 }),
  ch("rouleau", "Format des rouleaux", "Tu prends des rouleaux de 25 m² ou de 50 m² ?", [
    ["r25", "Rouleau de 25 m²", "rouleau de 25", "rouleaux de 25", "en 25", "25"],
    ["r50", "Rouleau de 50 m²", "rouleau de 50", "rouleaux de 50", "en 50", "50"],
  ]),
  MARGE,
];
const tailleToile = (d: Donnees): number | null => (d.rouleau === "r25" ? 25 : d.rouleau === "r50" ? 50 : null);

const toile: OuvrageDePack = {
  id: "toile-de-verre",
  libelle: "Toile de verre",
  mots: ["toile de verre", "toile a peindre", "entoilage"],
  champs: toileChamps,
  besoins: [
    {
      cle: (d) => `toile-de-verre-${d.rouleau ?? "?"}`,
      designation: (d) => (tailleToile(d) === null ? "Toile de verre à peindre" : `Toile de verre à peindre, rouleau de ${tailleToile(d)} m²`),
      depend: ["surface"],
      besoin: (v) => v.surface!,
      detail: (v) => `${fr(v.surface!)} m² de toile`,
      unite: "m2",
      perte: marge,
      // Format non dit : la surface nette, en m², et le négoce donne le rouleau.
      vente: (d) => {
        const t = tailleToile(d);
        return t === null ? vente(1, "m²", "m²") : vente(t, `rouleau de ${t} m²`, `rouleaux de ${t} m²`);
      },
      aPreciser: (d) => (tailleToile(d) === null ? "format des rouleaux, motif et grammage de la toile" : "motif et grammage de la toile"),
    },
  ],
  rappels: (d) => [...rappelMarge(d), "Colle à toile de verre : la consommation dépend du produit, à voir avec ton négoce.", "Peinture sur la toile : dis-le-moi si tu la veux dans la liste."],
};

// PAPIER PEINT : compté en LÉS. Longueur de murs ÷ largeur du rouleau = lés ; un rouleau de 10,05 m donne autant de lés
// entiers que la hauteur y tient de fois. Aucun raccord de motif n'est supposé, aucune ouverture n'est déduite.
const LONGUEUR_ROULEAU = 10.05;
const papierChamps: ChampDeFiche[] = [
  nb("longueur", "Longueur de murs", "Quelle longueur de murs à tapisser en tout, en mètres ?", "m", { mots: ["longueur", "de long", "de mur", "lineaire", "perimetre", "a tapisser"], min: 0.5, max: 300 }),
  nb("hauteur", "Hauteur à tapisser", "Quelle hauteur à tapisser, en mètres ?", "m", { mots: ["hauteur", "de haut", "sous plafond", "de hauteur"], min: 0.5, max: 5 }),
  ch("rouleau", "Format des rouleaux", "Tes rouleaux : 10,05 × 0,53 m (standard) ou 10,05 × 1,06 m ?", [
    ["standard", "10,05 × 0,53 m", "standard", "classique", "normal", "0,53", "0.53", "53 cm", "en 53"],
    ["large", "10,05 × 1,06 m", "grande largeur", "double largeur", "large", "1,06", "1.06", "106 cm", "en 106"],
  ]),
  MARGE,
];
const largeurPapier = (d: Donnees): number | null => (d.rouleau === "standard" ? 0.53 : d.rouleau === "large" ? 1.06 : null);
const les = (longueur: number, largeur: number): number => Math.ceil(longueur / largeur - 1e-9);
const lesParRouleau = (hauteur: number): number => Math.max(1, Math.floor(LONGUEUR_ROULEAU / hauteur + 1e-9));

const papier: OuvrageDePack = {
  id: "papier-peint",
  libelle: "Papier peint",
  mots: ["papier peint", "tapisserie", "tapisser"],
  champs: papierChamps,
  besoins: [
    {
      cle: (d) => `papier-peint-${d.rouleau}`,
      designation: (d) => `Papier peint, rouleau de ${choisi(papierChamps, "rouleau", d, "")}`,
      si: (d) => largeurPapier(d) !== null,
      depend: ["longueur", "hauteur"],
      besoin: (v, d) => Math.ceil(les(v.longueur!, largeurPapier(d)!) / lesParRouleau(v.hauteur!) - 1e-9),
      detail: (v, d) => {
        const n = les(v.longueur!, largeurPapier(d)!);
        const par = lesParRouleau(v.hauteur!);
        const r = Math.ceil(n / par - 1e-9);
        return `${fr(v.longueur!)} m de murs ÷ ${fr(largeurPapier(d)!)} m = ${n} lé${n > 1 ? "s" : ""} de ${fr(v.hauteur!)} m ; ${par} lé${par > 1 ? "s" : ""} par rouleau de 10,05 m ; soit ${r} rouleau${r > 1 ? "x" : ""}`;
      },
      unite: "u",
      perte: marge,
      vente: vente(1, "rouleau", "rouleaux"),
      aPreciser: "référence et motif du papier",
    },
    {
      // Format de rouleau non dit : aucun compte de lés possible. La surface nette, et le négoce donne les rouleaux.
      cle: "papier-peint-format-a-preciser",
      designation: "Papier peint",
      si: (d) => largeurPapier(d) === null,
      depend: ["longueur", "hauteur"],
      besoin: (v) => v.longueur! * v.hauteur!,
      detail: (v) => `${fr(v.longueur!)} m de murs × ${fr(v.hauteur!)} m de haut`,
      unite: "m2",
      perte: marge,
      vente: vente(1, "m²", "m²"),
      aPreciser: "format des rouleaux, référence et motif du papier",
    },
  ],
  rappels: (d) => [
    ...rappelMarge(d),
    "Papier peint : lés comptés à ta hauteur, sans raccord de motif ni coupe en plus. Avec un raccord, dis-moi ta marge.",
    "Colle à papier peint : selon le papier, à voir avec ton négoce.",
  ].slice(0, 3),
};

export const PACK_PEINTURE: PackMetier = {
  id: "peinture",
  nom: "Peinture",
  version: 1,
  accueil: "Qu'est-ce que tu as à peindre ou à préparer ?",
  lexique: [
    { mot: "peinture", formes: ["peintur", "painture", "peinturre", "pinture"], sens: "produit de finition appliqué en couches" },
    { mot: "sous-couche", formes: ["souscouche", "sou couche", "sous-couches", "sous couches"], sens: "première couche qui prépare le fond, aussi appelée impression" },
    { mot: "impression", formes: ["impresion", "inpression", "impressions"], sens: "sous-couche qui bloque et régularise le fond" },
    { mot: "toile de verre", formes: ["tdv", "toile verre", "toile de ver", "toile de vert", "toile de vers", "toiles de verre"], sens: "revêtement en rouleau à coller puis à peindre" },
    { mot: "papier peint", formes: ["papier pein", "papier paint", "papier peind", "papiers peints", "papier-peint"], sens: "revêtement mural en rouleaux, posé en lés" },
    { mot: "tapisserie", formes: ["tapiserie", "tapisseri", "tapisseries"], sens: "autre nom du papier peint" },
    { mot: "lissage", formes: ["lisage", "lissages", "lissaje"], sens: "enduit fin passé sur toute la surface" },
    { mot: "ratissage", formes: ["ratisage", "ratissages", "ratisssage"], sens: "enduit tiré serré sur toute la surface, comme un lissage" },
    { mot: "enduit", formes: ["anduit", "enduie"], sens: "pâte qui rebouche ou lisse le fond avant peinture" },
    { mot: "lasure", formes: ["lazure", "lasur", "lazur", "lasures"], sens: "protection du bois qui laisse voir le veinage" },
    { mot: "vernis", formes: ["verni", "vernit", "vernie"], sens: "film transparent de protection du bois" },
    { mot: "velours", formes: ["velour", "velouté", "veloutée"], sens: "finition entre le mat et le satin" },
    { mot: "rendement", formes: ["rendemant", "rendemment", "pouvoir couvrant"], sens: "surface couverte par un litre, écrite sur le pot" },
    { mot: "boiserie", formes: ["boisserie", "boiseri", "boisseries"], sens: "portes, plinthes, huisseries et autres bois à peindre" },
    { mot: "laque", formes: ["lacque", "lak", "laques"], sens: "peinture tendue pour boiseries" },
    { mot: "façade", formes: ["fassade", "fasade", "façades"], sens: "mur extérieur" },
    { mot: "ravalement", formes: ["ravallement", "raval", "ravalment"], sens: "remise en état d'une façade" },
    { mot: "glycéro", formes: ["glycerophtalique", "glycéro phtalique", "glicero", "glycero"], sens: "peinture en phase solvant" },
    { mot: "acrylique", formes: ["acrilique", "acrylic", "acryl"], sens: "peinture en phase aqueuse" },
    { mot: "monocouche", formes: ["mono couche", "mono-couche"], sens: "peinture donnée pour couvrir en une couche" },
    { mot: "plafond", formes: ["plafon", "plafont"], sens: "surface du dessus d'une pièce" },
    { mot: "plinthe", formes: ["plainte", "plinte", "plaintes", "plintes"], sens: "bande de bois en bas des murs" },
    { mot: "nuancier", formes: ["nuancié", "nuancie"], sens: "carte des teintes du fabricant" },
    { mot: "seau", formes: ["sceau"], sens: "grand pot de peinture" },
  ],
  ouvrages: [murs, plafond, boiseries, impression, enduit, toile, papier, facade, lasure, vernis],
  questionsTypes: [
    "Quelle surface à peindre, en m² ?",
    "Combien de couches ?",
    "Quel rendement sur ton pot, en m² par litre ?",
    "Quelle finition : mat, velours, satin ou brillant ?",
    "Blanc ou teinté ?",
    "Tu prends des rouleaux de 25 m² ou de 50 m² ?",
  ],
};
