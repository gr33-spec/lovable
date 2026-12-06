/**
 * LE VOCABULAIRE DU COUVREUR (Greg, 5 décembre 2026 : « Mobiiz n'a pas compris "arêtiers de croupe", et au lieu de demander,
 * il a écrit "À préciser" dans le PDF. L'IA doit être intelligente : quand elle ne comprend pas, elle demande, comme un
 * collègue couvreur »).
 *
 * Chaque mot : son sens, ce qu'il entraîne dans la liste, et sa source. Trois usages :
 * 1. la dictée ne « corrige » jamais un de ces mots (avant : « croupe » devenait « coupe », un mot du catalogue au même son) ;
 * 2. le modèle (lecture d'un devis, compréhension d'une phrase) reçoit ce lexique ;
 * 3. un mot qui laisse plusieurs possibilités devient UNE question à boutons au moment où il est dit (`question`), jamais une
 *    ligne « À préciser ».
 *
 * Sources :
 * - S1 Ministère de la Culture, « Ouvrages de couverture : ardoises », guide de maîtrise d'ouvrage et de maîtrise d'œuvre
 *   (arêtiers fermés à 2, 3 ou 4 ardoises biaises selon l'angle ; noues, doublis, tranchis, approches).
 * - S2 toiture.pro, lexique (« Arêtier », « Approche ») : arêtier fermé à 2, 3 ou 4 biaises.
 * - S3 OQLF, Grand dictionnaire terminologique : « toit à demi-croupes », « arêtier », « coyau ».
 * - S4 CAUE Occitanie, glossaire des systèmes constructifs (brisis) ; Les Matériaux, fiche « Couvreur-zingueur » (noue,
 *   coyau, terrasson).
 * - S5 Règles du fondateur (skill « regles-metier ») : doublis à l'égout, perte 10 % pour un toit compliqué (croupes, noues,
 *   lucarnes).
 * Le texte des DTU (NF DTU 40.11, 40.41) est payant : non recopié.
 */
export interface MotDuCouvreur {
  /** Le mot, tel qu'on l'écrit au comptoir. */
  mot: string;
  /** Les autres formes dites ou écrites (pluriel, sans accent, tiret). */
  formes: readonly string[];
  /** Le sens, en une phrase. */
  sens: string;
  /** Ce que le mot entraîne dans la liste. */
  entraine: string;
  source: string;
  /**
   * Plusieurs possibilités : la question, au moment où le mot est dit. `choix` : le libellé du bouton et le texte qui remplace
   * le mot dans la dictée (ce que le moteur sait calculer).
   */
  question?: { texte: string; choix: readonly { label: string; ecrit: string }[] };
}

export const VOCABULAIRE_COUVREUR: readonly MotDuCouvreur[] = [
  {
    mot: "croupe",
    formes: ["croupes"],
    sens: "Pan de toiture en triangle ou en trapèze au bout d'un toit, qui rejoint les grands pans par des arêtiers (le plus souvent 2, du bout du faîtage jusqu'aux angles de l'égout).",
    entraine: "Des arêtiers (longueur, en ardoise ou en zinc) ; le couvreur dit lui-même si son toit est compliqué (10 % de perte sur l'ardoise), jamais déduit.",
    source: "S3, S5",
  },
  {
    mot: "demi-croupe",
    formes: ["demi-croupes", "demi croupe", "demi croupes"],
    sens: "Petite croupe en haut d'un pignon, qui ne descend pas jusqu'à l'égout : deux arêtiers courts.",
    entraine: "Deux arêtiers courts (longueur, en ardoise ou en zinc).",
    source: "S3",
  },
  {
    mot: "arêtier",
    formes: ["arêtiers", "aretier", "aretiers", "arêtière", "arêtières"],
    sens: "Arête saillante où deux pans se rencontrent (au bord d'une croupe).",
    entraine: "Ardoise : arêtier fermé en ardoises biaises (2, 3 ou 4 biaises selon l'angle) ou bande de zinc ; tuile : arêtières et closoir.",
    source: "S1, S2",
  },
  {
    mot: "biaise",
    formes: ["biaises"],
    sens: "Ardoise taillée en biais pour fermer un arêtier ou une noue.",
    entraine: "Des ardoises en plus, taillées dans la même ardoise que le toit.",
    source: "S1, S2",
  },
  {
    mot: "noue",
    formes: ["noues"],
    sens: "Angle rentrant où deux pans se rencontrent et où l'eau se rassemble (l'inverse de l'arêtier).",
    entraine: "Une noue zinc (façonnée ou en feuilles) ou ardoisée.",
    source: "S4",
  },
  {
    mot: "faîtage",
    formes: ["faitage", "faîtages"],
    sens: "Ligne du haut du toit, où les deux grands pans se rejoignent.",
    entraine: "Faîtières (à sec ou scellées) ou bande de zinc, en mètres ; un rang d'ardoises au faîtage.",
    source: "S1",
  },
  {
    mot: "égout",
    formes: ["egout", "égouts"],
    sens: "Bas du pan de toiture, au-dessus de la gouttière.",
    entraine: "Un rang d'ardoises en plus (le doublis) ; bande d'égout.",
    source: "S1, S5",
  },
  {
    mot: "rive",
    formes: ["rives"],
    sens: "Bord latéral d'un pan de toiture, du côté du pignon.",
    entraine: "Rive zinc, tuiles de rive ou rive scellée, en mètres.",
    source: "S1",
  },
  {
    mot: "doublis",
    formes: [],
    sens: "Premier rang d'ardoises, doublé, au bas du pan (à l'égout).",
    entraine: "Un rang d'ardoises en plus sur la longueur de l'égout.",
    source: "S1, S5",
  },
  {
    mot: "tranchis",
    formes: [],
    sens: "Ardoises coupées en biais le long d'une noue ou d'une rive biaise.",
    entraine: "Des coupes, comprises dans la perte du toit.",
    source: "S1",
  },
  {
    mot: "abergement",
    formes: ["abergements"],
    sens: "Habillage étanche en zinc ou en plomb autour d'une cheminée, d'une fenêtre de toit ou d'une sortie.",
    entraine: "Des bandes ou des feuilles de zinc (ou du plomb).",
    source: "S1",
  },
  {
    mot: "chatière",
    formes: ["chatières", "chatiere", "chatieres"],
    sens: "Petite ouverture de ventilation posée dans la couverture.",
    entraine: "Des chatières du modèle de la couverture (ardoise ou tuile).",
    source: "S1",
  },
  {
    mot: "solin",
    formes: ["solins"],
    sens: "Raccord étanche entre la couverture et un mur qui la dépasse.",
    entraine: "Du mortier, ou une bande porte-solin en zinc.",
    source: "S1",
  },
  {
    mot: "porte-solin",
    formes: ["porte-solins", "porte solin"],
    sens: "Bande métallique fixée au mur, qui couvre le haut du solin.",
    entraine: "Une bande de zinc façonnée, en mètres.",
    source: "S1",
  },
  {
    mot: "lucarne",
    formes: ["lucarnes"],
    sens: "Ouvrage qui dépasse du toit pour porter une fenêtre verticale.",
    entraine: "Ses jouées et sa petite couverture.",
    source: "S1",
  },
  {
    mot: "jacobine",
    formes: ["jacobines"],
    sens: "Lucarne à deux pans, avec un petit faîtage.",
    entraine: "Deux petits pans, deux noues, un faîtage, deux jouées.",
    source: "S1",
  },
  {
    mot: "capucine",
    formes: ["capucines"],
    sens: "Lucarne à trois pans (une croupe à l'avant).",
    entraine: "Trois petits pans, deux arêtiers, deux noues, deux jouées.",
    source: "S1",
  },
  {
    mot: "rampante",
    formes: ["rampantes"],
    sens: "Lucarne à un seul pan, moins pentu que le toit.",
    entraine: "Un petit pan, deux jouées.",
    source: "S1",
  },
  {
    mot: "chien-assis",
    formes: ["chien assis", "chiens-assis", "chiens assis"],
    sens: "Lucarne à un pan dont la pente est inverse ou plus faible que celle du toit.",
    entraine: "Un petit pan, deux jouées.",
    source: "S1",
  },
  {
    mot: "brisis",
    formes: [],
    sens: "Partie basse et raide d'un toit à la Mansart.",
    entraine: "Le plus souvent de l'ardoise ; souvent un arêtier ou une ligne de bris entre brisis et terrasson.",
    source: "S4",
  },
  {
    mot: "terrasson",
    formes: ["terrassons"],
    sens: "Partie haute et peu pentue d'un toit à la Mansart.",
    entraine: "Selon sa pente : ardoise, zinc à joint debout ou à tasseaux.",
    source: "S4",
    question: {
      texte: "Ton terrasson en zinc : à joint debout ou à tasseaux ?",
      choix: [
        { label: "À joint debout", ecrit: "terrasson zinc joint debout" },
        { label: "À tasseaux", ecrit: "terrasson zinc à tasseaux" },
      ],
    },
  },
  {
    mot: "mansart",
    formes: ["mansarde", "mansardé", "mansardée"],
    sens: "Toit brisé : un brisis raide en bas, un terrasson peu pentu en haut.",
    entraine: "Deux surfaces (brisis et terrasson), souvent deux matériaux.",
    source: "S4",
  },
  {
    mot: "coyau",
    formes: ["coyaux"],
    sens: "Pièce de bois qui adoucit la pente au bas du toit, juste avant l'égout.",
    entraine: "Rien de plus côté couverture : la surface du toit le comprend.",
    source: "S3, S4",
  },
];

const sansAccent = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Tous les mots et leurs formes (minuscules, sans accent) : jamais pris pour un mot mal entendu. */
export function motsDuCouvreur(): string[] {
  return VOCABULAIRE_COUVREUR.flatMap((m) => [m.mot, ...m.formes]).flatMap((w) => w.split(/[\s-]+/)).map(sansAccent);
}

/** Le lexique en texte, pour le modèle : « croupe : sens. Entraîne : … ». */
export function lexiqueDuCouvreur(): string {
  return VOCABULAIRE_COUVREUR.map((m) => `- ${m.mot}${m.formes.length ? ` (${m.formes.join(", ")})` : ""} : ${m.sens} Entraîne : ${m.entraine}${m.question ? ` Plusieurs possibilités : demande « ${m.question.texte} ».` : ""}`).join("\n");
}

/**
 * LE LEXIQUE DANS LES CONSIGNES DES IA (Greg, 6 décembre 2026 : « donne le vocabulaire du couvreur aux IA qui lisent le
 * devis et les phrases ») : un bloc commun à la lecture du devis, à la fiche chantier et à la conversation. Il sert à
 * COMPRENDRE les mots ; il n'ajoute jamais un article absent du devis ou de ce que l'artisan a dit (règle numéro un), et une
 * question n'est posée que si le mot laisse vraiment plusieurs possibilités.
 */
export function blocLexiqueDuCouvreur(): string {
  return [
    "VOCABULAIRE DU COUVREUR (pour comprendre les mots ; jamais pour ajouter un article que le devis ou l'artisan n'a pas nommé) :",
    lexiqueDuCouvreur(),
    "Une croupe ou une lucarne ne rend jamais le toit « compliqué » à elle seule : c'est l'artisan qui le dit.",
  ].join("\n");
}
