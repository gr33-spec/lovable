import type { Comprehension, EngineAnswer, LectureDevis } from "../../src/index.js";

/**
 * LE BANC CONVERSATIONNEL (Greg, 29 novembre 2026 : « un quantitatif TOUJOURS parfait, quelle que soit l'entrée et quel que
 * soit le nombre de corrections »). Chaque conversation : une entrée (devis, texte, voix avec ses fautes), des corrections
 * en cours de route, les réponses de l'artisan aux questions, puis LA LISTE ATTENDUE, ligne par ligne. Elle doit être la
 * même que celle de la fiche corrigée donnée directement (`direct`).
 *
 * Chaque tour porte aussi `ia` : la compréhension que le modèle rend pour cette phrase, écrite à l'avance comme les lectures
 * de devis enregistrées (aucun appel IA en test). Le banc passe deux fois : par le lecteur en code, et par l'IA enregistrée
 * relue par le code.
 */
export interface Tour {
  dit: string;
  /** Ce que le modèle rend pour cette phrase (la vue de la fiche lui donne les éléments et les clés). */
  ia: Comprehension;
  /** Ce que Mobiiz doit redire (le début de sa phrase). */
  compris: string;
}

export type Entree = { voix: string } | { texte: string } | { devis: { designation: string; quantite: string | null; unite: string | null }[] };

export interface Conversation {
  id: string;
  titre: string;
  entree: Entree;
  tours: Tour[];
  /** Les réponses de l'artisan aux questions (motif de la clé → réponse) ; sans motif : le premier bouton. */
  reponses?: [RegExp, EngineAnswer][];
  /** La fiche corrigée, donnée directement : même entrée réécrite, données dites en plus. */
  direct: { entree: Entree; donnees?: Record<string, EngineAnswer> };
  /** La liste finale, ligne par ligne (« désignation = quantité »). */
  attendu: string[];
  /** Les questions qui ne doivent JAMAIS se poser (une donnée déjà dite ou déductible de la fiche chantier). */
  jamais?: RegExp[];
}

const donnee = (cle: string, valeur: string, unite: string | null = null) => ({ type: "donnee" as const, cle, valeur, unite });
const rien = (question: string): Comprehension => ({ modifications: [], doute: { question, boutons: [] } });
export type { LectureDevis };

/** La dictée de Greg du 26 décembre 2026, telle qu'il l'a écrite. */
const G34 = "Couverture ardoise 32x22, 50 m², longueur 10 m, rampant 5 m\nCrochets inox 11 cm, crochets standard\nGouttière dév. 25 sur bandeau zinc, avec crochets\n1 descente 3 m\n1 jeu de coudes\n1 dauphin coudé\nLiteaux\nContre-liteaux\nÉcran de sous-toiture\nPointes associées";

export const CONVERSATIONS: Conversation[] = [
  {
    id: "C01",
    titre: "La dictée de Greg du 29 novembre : pente 30°, puis « finalement, la pente est à 45° »",
    entree: { voix: "je dois environ 50 m² d'ardoise 32x22 la pente est à 30° j'ai une gouttière bandeau avec les crochets gouttière bandeau de 25 sur 12 mètres et je dois prévoir également deux châtia" },
    tours: [{ dit: "finalement la pente est à 45°", ia: { modifications: [donnee("pente", "45", "°")], doute: null }, compris: "Pas besoin de ça pour ta liste, on continue." }],
    direct: { entree: { voix: "je dois environ 50 m² d'ardoise 32x22 la pente est à 45° j'ai une gouttière bandeau avec les crochets gouttière bandeau de 25 sur 12 mètres et je dois prévoir également deux chatières" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 168 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Gouttière zinc dév. 25 = 4 longueurs de 4 m",
      "Crochets de gouttière bandeau dév. 25 = 25 pièces",
      "Chatières = 2 pièces",
    ],
  },
  {
    id: "C02",
    titre: "Une pente dite, puis une autre : elles ne changent plus rien (Greg, 25 décembre 2026)",
    entree: { voix: "60 m² d'ardoise 32 22 avec une pente de 20°" },
    tours: [{ dit: "non la pente c'est 35 degrés", ia: { modifications: [donnee("pente", "35", "°")], doute: null }, compris: "Pas besoin de ça pour ta liste, on continue." }],
    direct: { entree: { voix: "60 m² d'ardoise 32x22 avec une pente de 35°" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 533 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
    ],
  },
  {
    id: "C03",
    titre: "Enlève les chatières, ajoute un Velux",
    entree: { voix: "80 m² d'ardoise 30 par 20, 3 chatières, 12 mètres de fêtage en zinc" },
    tours: [
      { dit: "enlève les chatières", ia: { modifications: [{ type: "retirer", element: "voix:2" }], doute: null }, compris: "Compris : je retire « Chatières »." },
      { dit: "ajoute un Velux 78x98", ia: { modifications: [{ type: "ajouter", texte: "un Velux 78x98" }], doute: null }, compris: "Compris : j'ajoute « un Velux 78x98 »." },
    ],
    direct: { entree: { voix: "80 m² d'ardoise 30x20, 12 mètres de faîtage en zinc, un Velux 78x98" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 30×20 = 4 099 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
      "Velux 78x98 = 1 pièce",
      "Raccords d'étanchéité pour ardoises (type EDL), MK04 (78 × 98) = 1 pièce",
    ],
  },
  {
    id: "C04",
    titre: "« Je me suis trompé, 7 m pas 5 m » sur le rampant d'un joint debout",
    entree: { texte: "40 m² de zinc joint debout, rampant 5 m" },
    tours: [{ dit: "je me suis trompé, 7 m pas 5 m", ia: { modifications: [donnee("longueur_rampant", "7", "m")], doute: null }, compris: "Compris : rampant 7 m au lieu de 5 m." }],
    reponses: [[/faconnage/, { value: "1", unit: "u" }]],
    direct: { entree: { texte: "40 m² de zinc joint debout, rampant 7 m" } },
    attendu: [
      "Bobine zinc naturel 0,65 mm, largeur 500 mm = 101 ml",
      // Greg, 30 novembre 2026 : les pattes du joint debout sortent d'office (tableau VMZINC, à vérifier).
      "Pattes coulissantes joint debout = 228 pièces",
      "Pattes fixes joint debout = 76 pièces",
    ],
  },
  {
    id: "C05",
    titre: "« Garde l'ardoise mais en 2e choix »",
    entree: { voix: "70 m² d'ardoise 32x22" },
    tours: [{ dit: "garde l'ardoise mais en 2e choix", ia: { modifications: [donnee("qualite_ardoise", "Espagne 2e choix")], doute: null }, compris: "Compris : qualité de l'ardoise Espagne 2e choix au lieu de Espagne 1er choix." }],
    reponses: [[/qualite_ardoise/, { value: "1", unit: "u" }]],
    direct: { entree: { voix: "70 m² d'ardoise 32x22" }, donnees: { "param:qualite_ardoise": "Espagne 2e choix" } },
    attendu: [
      "Ardoises naturelles Espagne 2e choix 32×22 = 2 955 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
    ],
  },
  {
    id: "C06",
    titre: "Changement de format : « finalement du 40x22 »",
    entree: { texte: "50 m² d'ardoise 32x22, 10 m de faîtage zinc" },
    tours: [{ dit: "finalement du 40x22", ia: { modifications: [{ type: "mots", element: "voix:1", mots: "Ardoise 40x22" }], doute: null }, compris: "Compris : ardoise 40x22 au lieu de 32x22." }],
    direct: { entree: { texte: "50 m² d'ardoise 40x22, 10 m de faîtage zinc" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 40×22 = 1 602 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 3 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
    ],
  },
  {
    id: "C07",
    titre: "Fautes de dictée, puis « la gouttière fait 18 m »",
    entree: { voix: "60 m² de tuiles, une goutière de 33 sur 15 mètres avec crocher sur chevrons, deux descentes de 5 mètres" },
    tours: [{ dit: "la goutière fait 18 mètres", ia: { modifications: [{ type: "mesure", element: "voix:2", quantite: "18", unite: "ml" }], doute: null }, compris: "Compris : gouttière de 33 avec crochet sur chevrons : 18 m au lieu de 15 m." }],
    direct: { entree: { voix: "60 m² de tuiles, une gouttière de 33 sur 18 mètres avec crochet sur chevrons, deux descentes de 5 mètres" } },
    attendu: [
      // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : modèle non dit → valeur moyenne de la table (avant : HP10 au premier bouton, 626).
      "Tuiles HP10 = 693 pièces",
      "Gouttière zinc dév. 33 = 5 longueurs de 4 m",
      // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : 18 m ÷ 0,5 + 1 = 37 (avant 40 cm en zone 3 : 46).
      "Crochets de gouttière sur chevron dév. 33 = 37 pièces",
      "Tubes de descente Ø80, longueur 2 m = 5 tubes de 2 m",
    ],
  },
  {
    id: "C08",
    titre: "Par le devis : enlève les chatières, et la pente est à 40°",
    entree: { devis: [{ designation: "Fourniture et pose ardoises naturelles 32x22", quantite: "100", unite: "m²" }, { designation: "Faîtage en zinc", quantite: "10", unite: "ml" }, { designation: "Chatières", quantite: "2", unite: "u" }] },
    tours: [
      { dit: "enlève les chatières", ia: { modifications: [{ type: "retirer", element: "3" }], doute: null }, compris: "Compris : je retire « Chatières »." },
      { dit: "et la pente est à 40°", ia: { modifications: [donnee("pente", "40", "°")], doute: null }, compris: "Pas besoin de ça pour ta liste, on continue." },
    ],
    direct: { entree: { devis: [{ designation: "Fourniture et pose ardoises naturelles 32x22", quantite: "100", unite: "m²" }, { designation: "Faîtage en zinc", quantite: "10", unite: "ml" }] }, donnees: { "param:pente": { value: "40", unit: "°" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 4 269 pièces",
      // Greg, 4 décembre 2026 : crochets d'office sur une ardoise naturelle (pas au clou), même non écrits au devis.
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
    ],
  },
  {
    id: "C09",
    titre: "« Ajoute 20 m² d'ardoise » : en plus ou à la place ? Une question, jamais deux surfaces",
    entree: { texte: "50 m² d'ardoise 32x22" },
    tours: [
      {
        dit: "ajoute 20 m² d'ardoise",
        ia: {
          modifications: [],
          doute: {
            question: "Tu as déjà 50 m² pour « Ardoise 32x22 » : c'est 20 m² en plus, ou à la place ?",
            boutons: [
              { label: "En plus (70 m² en tout)", modifications: [{ type: "mesure", element: "voix:1", quantite: "70", unite: "m²" }] },
              { label: "À la place (20 m²)", modifications: [{ type: "mesure", element: "voix:1", quantite: "20", unite: "m²" }] },
            ],
          },
        },
        compris: "Tu as déjà 50 m² pour « Ardoise 32x22 » : c'est 20 m² en plus, ou à la place ?",
      },
      { dit: "En plus (70 m² en tout)", ia: { modifications: [], doute: null }, compris: "Compris : ardoise 32x22 : 70 m² au lieu de 50 m²." },
    ],
    direct: { entree: { texte: "70 m² d'ardoise 32x22" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 955 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
    ],
  },
  {
    id: "C10",
    titre: "« Le chantier est à l'intérieur des terres » (la zone change les crochets)",
    entree: { voix: "50 m² d'ardoise 32x22 pente 30°" },
    tours: [{ dit: "le chantier est à l'intérieur des terres", ia: { modifications: [donnee("zone", "1", "u")], doute: null }, compris: "Compris : chantier à l'intérieur des terres (et non en bord de mer (ou en montagne))." }],
    direct: { entree: { voix: "50 m² d'ardoise 32x22 pente 30°" }, donnees: { "param:zone": { value: "1", unit: "u" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 016 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 9 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 9 cm = 1 boîte de 500",
    ],
  },
  {
    id: "C11",
    titre: "« Finalement, crochets à pointe »",
    entree: { texte: "45 m² d'ardoise 32x22" },
    tours: [{ dit: "finalement crochets à pointe", ia: { modifications: [donnee("param:type_crochet@crochets-ardoise", "2", "u")], doute: null }, compris: "Compris : type de crochet à pointe au lieu de à agrafe." }],
    direct: { entree: { texte: "45 m² d'ardoise 32x22" }, donnees: { "param:type_crochet@crochets-ardoise": { value: "2", unit: "u" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 1 900 pièces",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 4 boîtes de 500",
    ],
  },
  {
    id: "C12",
    titre: "Deux corrections dans la même phrase",
    entree: { voix: "60 m² d'ardoise 32x22, 10 mètres de gouttière de 25" },
    tours: [{ dit: "enlève la gouttière et la pente est à 35°", ia: { modifications: [{ type: "retirer", element: "voix:2" }, donnee("pente", "35", "°")], doute: null }, compris: "Compris : je retire « Gouttière de 25 »." }],
    direct: { entree: { voix: "60 m² d'ardoise 32x22 pente 35°" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 533 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
    ],
  },
  {
    id: "C13",
    titre: "Par le devis : ajoute 2 chatières, puis « 100 m² pas 90 »",
    entree: { devis: [{ designation: "Couverture en ardoises naturelles 32x22", quantite: "90", unite: "m²" }, { designation: "Noue en zinc", quantite: "6", unite: "ml" }] },
    tours: [
      { dit: "ajoute 2 chatières", ia: { modifications: [{ type: "ajouter", texte: "2 chatières" }], doute: null }, compris: "Compris : j'ajoute « 2 chatières »." },
      { dit: "je me suis trompé c'est 100 m² pas 90", ia: { modifications: [{ type: "mesure", element: "1", quantite: "100", unite: "m²" }], doute: null }, compris: "Compris : couverture en ardoises naturelles 32x22 : 100 m² au lieu de 90 m²." },
    ],
    direct: { entree: { devis: [{ designation: "Couverture en ardoises naturelles 32x22", quantite: "100", unite: "m²" }, { designation: "Noue en zinc", quantite: "6", unite: "ml" }, { designation: "Chatières", quantite: "2", unite: "u" }] } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 4 348 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
      "Chatières = 2 pièces",
    ],
  },
  {
    id: "C14",
    titre: "Fautes de dictée, puis « rajoute deux châtières »",
    entree: { voix: "il me faut 40 m² d'ardoize 32x22 et 8 mètres de fétage zinc" },
    tours: [{ dit: "rajoute deux châtières", ia: { modifications: [{ type: "ajouter", texte: "deux chatières" }], doute: null }, compris: "Compris : j'ajoute « deux chatières »." }],
    direct: { entree: { voix: "il me faut 40 m² d'ardoise 32x22 et 8 mètres de faîtage zinc et deux chatières" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 1 727 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 3 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
      "Chatières = 2 pièces",
    ],
  },
  {
    id: "C15",
    titre: "« Enlève les crochets » : lesquels ? Une question, puis le bouton",
    entree: { texte: "50 m² d'ardoise 32x22" },
    tours: [
      { dit: "enlève les crochets", ia: { modifications: [], doute: { question: "Je retire lequel ?", boutons: [] } }, compris: "Je retire lequel ?" },
      { dit: "enlève les crochets à pointe", ia: { modifications: [{ type: "retirer_article", article: "product:Crochets d'ardoise inox à pointe standard, longueur 10 cm" }], doute: null }, compris: "Compris : je retire « Crochets d'ardoise inox à pointe standard, longueur 10 cm »" },
    ],
    // Faux couvreur G2-r14 (5 décembre 2026) : retirer les crochets à pointe, c'est choisir « tout à agrafe » : un crochet à
    // agrafe par ardoise (avant : les 4 sur 5 restaient, et 1 ardoise sur 5 n'avait plus de crochet).
    direct: { entree: { texte: "50 m² d'ardoise 32x22" }, donnees: { "retire:product:Crochets d'ardoise inox à pointe standard, longueur 10 cm": "oui", "param:type_crochet": { value: "1.5", unit: "u" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
    ],
  },
  {
    id: "C16",
    titre: "Une phrase qui ne dit rien : Mobiiz demande, rien n'est ajouté",
    entree: { voix: "50 m² d'ardoise 32x22" },
    tours: [{ dit: "bon ben voilà quoi", ia: rien("Je n'ai pas compris « bon ben voilà quoi ». Tu peux me le dire autrement ?"), compris: "Je n'ai pas compris « bon ben voilà quoi »." }],
    direct: { entree: { voix: "50 m² d'ardoise 32x22" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
    ],
  },
  {
    id: "C17",
    titre: "« Le toit est compliqué » : 10 % de perte",
    entree: { voix: "80 m² d'ardoise 32x22" },
    tours: [{ dit: "le toit est compliqué, il y a des noues", ia: { modifications: [donnee("toit_complique", "1", "u")], doute: null }, compris: "Compris : toit compliqué" }],
    direct: { entree: { voix: "80 m² d'ardoise 32x22, toit compliqué" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 3 538 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 6 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
    ],
  },
  {
    id: "C18",
    titre: "« 54 mètres carrés » écrit en toutes lettres par la dictée : la surface est lue, jamais redemandée",
    entree: { voix: "j'ai 54 mètres carrés d'ardoise 32x22" },
    tours: [{ dit: "ajoute 2 chatières", ia: { modifications: [{ type: "ajouter", texte: "2 chatières" }], doute: null }, compris: "Compris : j'ajoute « 2 chatières »." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22, 2 chatières" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 280 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Chatières = 2 pièces",
    ],
  },
  {
    id: "C19",
    titre: "« une couverture ardoise 32x22, environ 54 m2 » : la mesure dite après la virgule est celle de la couverture",
    entree: { voix: "une couverture ardoise 32x22, environ 54 m2" },
    tours: [{ dit: "la pente est à 35°", ia: { modifications: [donnee("pente", "35", "°")], doute: null }, compris: "Pas besoin de ça pour ta liste, on continue." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22, pente 35°" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 280 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
    ],
  },
  {
    id: "C20",
    titre: "« 54 m² d'ardoise avec une gouttière de 25 sur 10 mètres » : deux ouvrages, chacun sa mesure",
    entree: { voix: "54 m² d'ardoise 32x22 avec une gouttière de 25 sur 10 mètres" },
    tours: [{ dit: "en fait la gouttière fait 12 mètres", ia: { modifications: [{ type: "mesure", element: "voix:2", quantite: "12", unite: "ml" }], doute: null }, compris: "Compris : gouttière de 25 : 12 m au lieu de 10 m." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22, une gouttière de 25 sur 12 mètres" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 337 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Gouttière zinc dév. 25 = 4 longueurs de 4 m",
    ],
  },
  {
    id: "C21",
    titre: "« En fait c'est 54 m² pas 50 » : la surface corrigée, jamais redemandée",
    entree: { texte: "50 m² d'ardoise 32x22" },
    tours: [{ dit: "en fait c'est 54 m² pas 50", ia: { modifications: [{ type: "mesure", element: "voix:1", quantite: "54", unite: "m²" }], doute: null }, compris: "Compris : ardoise 32x22 : 54 m² au lieu de 50 m²." }],
    direct: { entree: { texte: "54 m² d'ardoise 32x22" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 280 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
    ],
  },

  {
    id: "C22",
    titre: "« Mets 600 crochets à pointe » : la quantité d'un article calculé, ajustée à la main (« Dit par toi »)",
    entree: { voix: "50 m² d'ardoise 32x22" },
    tours: [{ dit: "mets 600 crochets à pointe", ia: { modifications: [{ type: "quantite_article", article: "product:Crochets d'ardoise inox à pointe standard, longueur 10 cm", quantite: "600", unite: "crochets" }], doute: null }, compris: "Compris : « Crochets d'ardoise inox à pointe standard, longueur 10 cm » : 600 crochets au lieu de 1 boîte de 500 (dit par toi)." }],
    direct: { entree: { voix: "50 m² d'ardoise 32x22" }, donnees: { "quantite:product:Crochets d'ardoise inox à pointe standard, longueur 10 cm": { value: "600", unit: "crochets" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 600 crochets",
    ],
  },
  {
    id: "C23",
    titre: "« Mets 3 chatières » : la mesure de l'élément dit, le moteur recalcule",
    entree: { voix: "50 m² d'ardoise 32x22 et deux chatières" },
    tours: [{ dit: "mets 3 chatières", ia: { modifications: [{ type: "mesure", element: "voix:2", quantite: "3", unite: "u" }], doute: null }, compris: "Compris : chatières : 3 au lieu de 2." }],
    direct: { entree: { voix: "50 m² d'ardoise 32x22 et trois chatières" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Chatières = 3 pièces",
    ],
  },

  // LE VOCABULAIRE DU COUVREUR (Greg, 5 décembre 2026) : cinq dictées, chaque doute réglé d'un bouton avant d'entrer ici
  // (« 13 m, c'est par arêtier ou pour les deux ? », « à joint debout ou à tasseaux ? » : test vocabulaire-couvreur).
  {
    id: "C24",
    titre: "Croupe : 2 croupes, 4 arêtiers de 13 m, en ardoise (premier bouton)",
    entree: { voix: "toiture ardoise 32x22 de 120 m² avec 2 croupes et arêtiers 13 m en tout" },
    tours: [],
    direct: { entree: { voix: "toiture ardoise 32x22 de 120 m² avec 2 croupes et arêtiers 13 m en tout" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 5 340 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 9 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 3 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 3 pièces",
    ],
  },
  {
    id: "C25",
    titre: "Demi-croupe : « Tes arêtiers font combien de mètres, en tout ? », 6 m",
    entree: { voix: "80 m² d'ardoise 32x22 avec une demi-croupe" },
    reponses: [[/longueur_aretier/, { value: "6", unit: "m" }]],
    tours: [],
    direct: { entree: { voix: "80 m² d'ardoise 32x22 avec une demi-croupe" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 3 504 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 6 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 1 pièce",
    ],
  },
  {
    id: "C26",
    titre: "Noue : « deux noues de 6 m » font 12 m",
    entree: { voix: "60 m² d'ardoise 32x22 avec deux noues de 6 m" },
    tours: [],
    direct: { entree: { voix: "60 m² d'ardoise 32x22 avec 12 m de noue" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 786 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 3 pièces",
    ],
  },
  {
    id: "C27",
    titre: "Brisis en ardoise et terrasson en zinc à joint debout",
    entree: { voix: "brisis en ardoise 30x20 de 40 m² et terrasson zinc joint debout de 30 m²" },
    reponses: [[/rampant/, { value: "4", unit: "m" }]],
    tours: [],
    direct: { entree: { voix: "brisis en ardoise 30x20 de 40 m² et terrasson zinc joint debout de 30 m²" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 30×20 = 2 037 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Bobine zinc naturel 0,65 mm, largeur 500 mm = 75 ml",
      "Pattes coulissantes joint debout = 156 pièces",
      "Pattes fixes joint debout = 87 pièces",
    ],
  },
  {
    id: "C28",
    titre: "Lucarne jacobine : ni ligne « À préciser », ni toit compliqué deviné",
    entree: { voix: "50 m² d'ardoise 32x22 et une lucarne jacobine" },
    tours: [],
    direct: { entree: { voix: "50 m² d'ardoise 32x22 et une lucarne jacobine" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
    ],
  },
  {
    id: "C29",
    titre: "« à Paimpol » dans la dictée, puis une correction écrite : la commune ne revient jamais",
    entree: { voix: "50 m² d'ardoise 32x22 à Paimpol" },
    tours: [{ dit: "en fait c'est 54 m² pas 50", ia: { modifications: [{ type: "mesure", element: "voix:1", quantite: "54", unite: "m²" }], doute: null }, compris: "Compris : ardoise 32x22 : 54 m² au lieu de 50 m²." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22 à Paimpol" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 280 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
    ],
  },

  // CHANTIERS TÉMOINS (Greg, 6 décembre 2026) : tuile, ardoise avec croupe, réparation, gouttières seules.
  {
    id: "C30",
    titre: "Témoin tuile : 90 m² de tuiles mécaniques et 10 m de faîtage, à la voix",
    entree: { voix: "toiture en tuiles mécaniques de 90 m² avec 10 m de faîtage" },
    tours: [],
    direct: { entree: { voix: "toiture en tuiles mécaniques de 90 m² avec 10 m de faîtage" } },
    attendu: [
      // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : modèle non dit → valeur moyenne de la table (avant : HP10 au premier bouton, 938).
      "Tuiles HP10 = 1 040 pièces",
      "Faîtières = 30 pièces",
    ],
  },
  {
    id: "C31",
    titre: "Témoin ardoise avec croupe, par le devis",
    entree: { devis: [{ designation: "Fourniture et pose couverture ardoise naturelle 32x22, toiture à croupe", quantite: "95", unite: "m²" }, { designation: "Arêtiers", quantite: "14", unite: "m" }] },
    tours: [],
    direct: { entree: { devis: [{ designation: "Fourniture et pose couverture ardoise naturelle 32x22, toiture à croupe", quantite: "95", unite: "m²" }, { designation: "Arêtiers", quantite: "14", unite: "m" }] } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 4 306 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 3 pièces",
    ],
  },
  {
    id: "C32",
    titre: "Témoin réparation : 15 ardoises cassées et 3 m de faîtage, au texte",
    entree: { texte: "remplacement de 15 ardoises 32x22 cassées et 3 m de faîtage" },
    tours: [],
    direct: { entree: { texte: "remplacement de 15 ardoises 32x22 cassées et 3 m de faîtage" } },
    attendu: [
      "Ardoises 32x22 = 15 pièces",
      // Greg, 13 décembre 2026 : dans une dictée de réparation, les crochets suivent les ardoises (1 par ardoise), à la boîte (24 décembre).
      "Crochets d'ardoise = 1 boîte de 500",
      "Faîtières = 9 pièces",
    ],
  },
  {
    id: "C33",
    titre: "Témoin gouttières seules : 18 m de demi-ronde de 25, 2 descentes de 5 m en 80",
    entree: { voix: "18 mètres de gouttière zinc demi-ronde de 25 avec 2 descentes de 5 m en 80" },
    tours: [],
    direct: { entree: { voix: "18 mètres de gouttière zinc demi-ronde de 25 avec 2 descentes de 5 m en 80" } },
    attendu: [
      "Gouttière zinc demi-ronde dév. 25 = 5 longueurs de 4 m",
      "Tubes de descente zinc Ø80, longueur 2 m = 5 tubes de 2 m",
    ],
  },
  {
    id: "C34",
    titre: "Le test de Greg du 26 décembre : longueur 10 m dite, gouttière d'un côté, jamais « Longueur de gouttière ? »",
    entree: { texte: G34 },
    tours: [],
    reponses: [[/nb_lignes/, { value: "1", unit: "u" }]],
    direct: { entree: { texte: G34 }, donnees: { "param:nb_lignes": { value: "1", unit: "u" }, "param:longueur_gouttiere": { value: "10", unit: "m" } } },
    jamais: [/longueur_gouttiere/, /gouttiere_du_toit/, /longueur_toit/],
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 216 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 11 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 11 cm = 1 boîte de 500",
      "Gouttière zinc dév. 25 = 3 longueurs de 4 m",
      "Crochets de gouttière bandeau dév. 25 = 21 pièces",
      "Tubes de descente zinc Ø80, longueur 2 m = 1 tube de 2 m",
      "Dauphins Ø80, 1 m = 1 pièce",
      "Jeu de coudes = 1 pièce",
      "Liteaux 18×40 = 507 ml",
      "Contre-liteaux 27×40 = 88 ml",
      "Écran HPV, rouleau 1,50 × 50 m = 1 rouleau",
      "Pointes 50 mm pour liteaux 18×40 = 2 boîtes de 1 kg",
    ],
  },
  {
    id: "C35",
    titre: "Gouttière des deux côtés : les deux égouts (2 × 10 m), jamais redemandée",
    entree: { texte: "Couverture ardoise 32x22, 50 m², deux pans, longueur 10 m, rampant 2,5 m\nGouttière dév. 25 sur bandeau zinc des deux côtés, avec crochets" },
    tours: [],
    direct: { entree: { texte: "Couverture ardoise 32x22, 50 m², deux pans, longueur 10 m, rampant 2,5 m\nGouttière dév. 25 sur bandeau zinc des deux côtés, avec crochets, 20 m" } },
    jamais: [/longueur_gouttiere/, /gouttiere_du_toit/],
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 206 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Gouttière zinc dév. 25 = 6 longueurs de 4 m",
      "Crochets de gouttière bandeau dév. 25 = 42 pièces",
    ],
  },
  {
    id: "C36",
    titre: "Rives zinc des deux côtés : déduites du rampant (2 × 5 m), jamais « Longueur de bande zinc ? »",
    entree: { texte: "Couverture ardoise 32x22, 50 m², longueur 10 m, rampant 5 m\nRives zinc des deux côtés" },
    tours: [],
    direct: { entree: { texte: "Couverture ardoise 32x22, 50 m², longueur 10 m, rampant 5 m\nRives zinc 10 m" } },
    jamais: [/longueur_bande/],
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
    ],
  },
  {
    id: "C37",
    titre: "Faîtage d'un toit à deux pans : la longueur du pan (10 m), jamais « Longueur du faîtage ? »",
    entree: { texte: "Couverture ardoise 32x22, 50 m², deux pans, longueur 10 m, rampant 2,5 m\nFaîtage zinc" },
    tours: [],
    direct: { entree: { texte: "Couverture ardoise 32x22, 50 m², deux pans, longueur 10 m, rampant 2,5 m\nFaîtage zinc 10 m" } },
    jamais: [/longueur_faitage/, /faitage_du_toit/, /longueur_bande/],
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 159 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 boîte de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
    ],
  },
  {
    id: "C40",
    titre: "La liste de Greg du 27 décembre : « Descente 3 m de hauteur », c'est UNE descente de 3 m ; aucune donnée dite n'est redemandée",
    entree: { texte: `Couverture ardoise 32x22 premier choix, 70 m², rampant 7 m
Crochets inox 11 cm
Rives zinc façonnées, 2 feuilles de zinc
Bande de zinc au faîtage façonnée, 1 feuille en plus
Bandes porte-solin 2 m toutes faites
1 sac de ciment
Liteaux, contre-liteaux, écran
Descente 3 m de hauteur, 3 coudes, 1 dauphin, colliers
Gouttière pendante zinc dév. 25 de 10 m` },
    tours: [],
    // « toutes faites » vaut pour ses bandes porte-solin ; l'appli ne le redemande pas (`descente-au-singulier.test.ts`).
    reponses: [[/faconnage/, { value: "2", unit: "u" }]],
    direct: { entree: { texte: `Couverture ardoise 32x22 premier choix, 70 m², rampant 7 m
Crochets inox 11 cm
Rives zinc façonnées, 2 feuilles de zinc
Bande de zinc au faîtage façonnée, 1 feuille en plus
Bandes porte-solin 2 m toutes faites
1 sac de ciment
Liteaux, contre-liteaux, écran
1 descente zinc hauteur 3 m avec 3 coudes par descente, 1 dauphin, colliers
Gouttière pendante zinc dév. 25 de 10 m` } },
    jamais: [/nb_descentes/, /hauteur_descente/, /coudes_par_descente/, /longueur_gouttiere/, /developpe/, /surface/, /longueur_rampant/, /longueur_crochet/, /feuilles_/, /longueur_faitiere/, /longueur_bande/, /qualite_ardoise/],
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 3 084 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 11 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 11 cm = 2 boîtes de 500",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 3 pièces",
      "Bandes porte-solin zinc naturel 0,65 mm = 1 pièce",
      "Ciment = 1 sac",
      "Liteaux 18×40 = 710 ml",
      "Contre-liteaux 27×40 = 123 ml",
      "Écran HPV, rouleau 1,50 × 50 m = 2 rouleaux",
      "Tubes de descente zinc Ø80, longueur 2 m = 1 tube de 2 m",
      "Coudes de descente zinc Ø80 = 3 pièces",
      "Colliers de descente zinc Ø80 = 3 pièces",
      "Dauphins Ø80, 1 m = 1 pièce",
      "Gouttière zinc demi-ronde dév. 25 = 3 longueurs de 4 m",
    ],
  },
];
