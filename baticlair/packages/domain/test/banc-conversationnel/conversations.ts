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
}

const donnee = (cle: string, valeur: string, unite: string | null = null) => ({ type: "donnee" as const, cle, valeur, unite });
const rien = (question: string): Comprehension => ({ modifications: [], doute: { question, boutons: [] } });
export type { LectureDevis };

export const CONVERSATIONS: Conversation[] = [
  {
    id: "C01",
    titre: "La dictée de Greg du 29 novembre : pente 30°, puis « finalement, la pente est à 45° »",
    entree: { voix: "je dois environ 50 m² d'ardoise 32x22 la pente est à 30° j'ai une gouttière bandeau avec les crochets gouttière bandeau de 25 sur 12 mètres et je dois prévoir également deux châtia" },
    tours: [{ dit: "finalement la pente est à 45°", ia: { modifications: [donnee("pente", "45", "°")], doute: null }, compris: "Compris : pente 45° au lieu de 30°." }],
    direct: { entree: { voix: "je dois environ 50 m² d'ardoise 32x22 la pente est à 45° j'ai une gouttière bandeau avec les crochets gouttière bandeau de 25 sur 12 mètres et je dois prévoir également deux chatières" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 095 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
      "Gouttière dév. 25 = 4 longueurs de 4 m",
      // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : un crochet tous les 50 cm, défaut de la région (avant 40 cm en zone 3 : 31).
      "Crochets de gouttière bandeau dév. 25 = 25 pièces",
      "Chatières = 2 pièces",
    ],
  },
  {
    id: "C02",
    titre: "Pente trop faible pour le 32×22, puis la vraie pente",
    entree: { voix: "60 m² d'ardoise 32 22 avec une pente de 20°" },
    tours: [{ dit: "non la pente c'est 35 degrés", ia: { modifications: [donnee("pente", "35", "°")], doute: null }, compris: "Compris : pente 35° au lieu de 20°." }],
    direct: { entree: { voix: "60 m² d'ardoise 32x22 avec une pente de 35°" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 665 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 11 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 11 cm = 600 crochets",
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
      "Ardoises naturelles Espagne 1er choix 30×20 = 3 978 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 800 crochets",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 1 pièce",
      "Velux 78x98 = 1 pièce",
      "Raccords d'étanchéité pour ardoises (type EDL), MK04 (78 × 98) = 1 pièce", // Greg, 7 décembre 2026 : le raccord vient avec la fenêtre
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
      "Ardoises naturelles Espagne 2e choix 32×22 = 2 852 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 600 crochets",
    ],
  },
  {
    id: "C06",
    titre: "Changement de format : « finalement du 40x22 »",
    entree: { texte: "50 m² d'ardoise 32x22, 10 m de faîtage zinc" },
    tours: [{ dit: "finalement du 40x22", ia: { modifications: [{ type: "mots", element: "voix:1", mots: "Ardoise 40x22" }], doute: null }, compris: "Compris : ardoise 40x22 au lieu de 32x22." }],
    direct: { entree: { texte: "50 m² d'ardoise 40x22, 10 m de faîtage zinc" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 40×22 = 1 576 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 3 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 400 crochets",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 1 pièce",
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
      "Tuiles = 725 pièces",
      "Gouttière dév. 33 = 5 longueurs de 4 m",
      // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : 18 m ÷ 0,5 + 1 = 37 (avant 40 cm en zone 3 : 46).
      "Crochets de gouttière sur chevron dév. 33 = 37 pièces",
      "Tubes de descente Ø80, longueur 2 m = 6 pièces",
    ],
  },
  {
    id: "C08",
    titre: "Par le devis : enlève les chatières, et la pente est à 40°",
    entree: { devis: [{ designation: "Fourniture et pose ardoises naturelles 32x22", quantite: "100", unite: "m²" }, { designation: "Faîtage en zinc", quantite: "10", unite: "ml" }, { designation: "Chatières", quantite: "2", unite: "u" }] },
    tours: [
      { dit: "enlève les chatières", ia: { modifications: [{ type: "retirer", element: "3" }], doute: null }, compris: "Compris : je retire « Chatières »." },
      { dit: "et la pente est à 40°", ia: { modifications: [donnee("pente", "40", "°")], doute: null }, compris: "Compris : pente 40° au lieu de 45°." },
    ],
    direct: { entree: { devis: [{ designation: "Fourniture et pose ardoises naturelles 32x22", quantite: "100", unite: "m²" }, { designation: "Faîtage en zinc", quantite: "10", unite: "ml" }] }, donnees: { "param:pente": { value: "40", unit: "°" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 4 269 pièces",
      // Greg, 4 décembre 2026 : crochets d'office sur une ardoise naturelle (pas au clou), même non écrits au devis.
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 900 crochets",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 1 pièce",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 852 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 600 crochets",
    ],
  },
  {
    id: "C10",
    titre: "« Le chantier est à l'intérieur des terres » (la zone change les crochets)",
    entree: { voix: "50 m² d'ardoise 32x22 pente 30°" },
    tours: [{ dit: "le chantier est à l'intérieur des terres", ia: { modifications: [donnee("zone", "1", "u")], doute: null }, compris: "Compris : chantier à l'intérieur des terres (et non en bord de mer (ou en montagne))." }],
    direct: { entree: { voix: "50 m² d'ardoise 32x22 pente 30°" }, donnees: { "param:zone": { value: "1", unit: "u" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 111 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
    ],
  },
  {
    id: "C11",
    titre: "« Finalement, crochets à pointe »",
    entree: { texte: "45 m² d'ardoise 32x22" },
    tours: [{ dit: "finalement crochets à pointe", ia: { modifications: [donnee("param:type_crochet@crochets-ardoise", "2", "u")], doute: null }, compris: "Compris : type de crochet à pointe au lieu de à agrafe." }],
    direct: { entree: { texte: "45 m² d'ardoise 32x22" }, donnees: { "param:type_crochet@crochets-ardoise": { value: "2", unit: "u" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 1 834 pièces",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 900 crochets",
    ],
  },
  {
    id: "C12",
    titre: "Deux corrections dans la même phrase",
    entree: { voix: "60 m² d'ardoise 32x22, 10 mètres de gouttière de 25" },
    tours: [{ dit: "enlève la gouttière et la pente est à 35°", ia: { modifications: [{ type: "retirer", element: "voix:2" }, donnee("pente", "35", "°")], doute: null }, compris: "Compris : je retire « Gouttière de 25 », pente 35° au lieu de 45°." }],
    direct: { entree: { voix: "60 m² d'ardoise 32x22 pente 35°" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 665 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 11 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 11 cm = 600 crochets",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 4 197 pièces",
      // Greg, 4 décembre 2026 : crochets d'office sur une ardoise naturelle (pas au clou), même non écrits au devis.
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 900 crochets",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 1 668 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 3 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 400 crochets",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 1 pièce",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 037 pièces",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 037 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
    ],
  },
  {
    id: "C17",
    titre: "« Le toit est compliqué » : 10 % de perte",
    entree: { voix: "80 m² d'ardoise 32x22" },
    tours: [{ dit: "le toit est compliqué, il y a des noues", ia: { modifications: [donnee("toit_complique", "1", "u")], doute: null }, compris: "Compris : toit compliqué" }],
    direct: { entree: { voix: "80 m² d'ardoise 32x22, toit compliqué" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 3 415 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 6 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 700 crochets",
    ],
  },
  {
    id: "C18",
    titre: "« 54 mètres carrés » écrit en toutes lettres par la dictée : la surface est lue, jamais redemandée",
    entree: { voix: "j'ai 54 mètres carrés d'ardoise 32x22" },
    tours: [{ dit: "ajoute 2 chatières", ia: { modifications: [{ type: "ajouter", texte: "2 chatières" }], doute: null }, compris: "Compris : j'ajoute « 2 chatières »." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22, 2 chatières" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 200 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
      "Chatières = 2 pièces",
    ],
  },
  {
    id: "C19",
    titre: "« une couverture ardoise 32x22, environ 54 m2 » : la mesure dite après la virgule est celle de la couverture",
    entree: { voix: "une couverture ardoise 32x22, environ 54 m2" },
    tours: [{ dit: "la pente est à 35°", ia: { modifications: [donnee("pente", "35", "°")], doute: null }, compris: "Compris : pente 35° au lieu de 45°." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22, pente 35°" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 398 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 11 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 11 cm = 500 crochets",
    ],
  },
  {
    id: "C20",
    titre: "« 54 m² d'ardoise avec une gouttière de 25 sur 10 mètres » : deux ouvrages, chacun sa mesure",
    entree: { voix: "54 m² d'ardoise 32x22 avec une gouttière de 25 sur 10 mètres" },
    tours: [{ dit: "en fait la gouttière fait 12 mètres", ia: { modifications: [{ type: "mesure", element: "voix:2", quantite: "12", unite: "ml" }], doute: null }, compris: "Compris : gouttière de 25 : 12 m au lieu de 10 m." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22, une gouttière de 25 sur 12 mètres" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 258 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
      "Gouttière dév. 25 = 4 longueurs de 4 m",
    ],
  },
  {
    id: "C21",
    titre: "« En fait c'est 54 m² pas 50 » : la surface corrigée, jamais redemandée",
    entree: { texte: "50 m² d'ardoise 32x22" },
    tours: [{ dit: "en fait c'est 54 m² pas 50", ia: { modifications: [{ type: "mesure", element: "voix:1", quantite: "54", unite: "m²" }], doute: null }, compris: "Compris : ardoise 32x22 : 54 m² au lieu de 50 m²." }],
    direct: { entree: { texte: "54 m² d'ardoise 32x22" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 200 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
    ],
  },

  {
    id: "C22",
    titre: "« Mets 600 crochets à pointe » : la quantité d'un article calculé, ajustée à la main (« Dit par toi »)",
    entree: { voix: "50 m² d'ardoise 32x22" },
    tours: [{ dit: "mets 600 crochets à pointe", ia: { modifications: [{ type: "quantite_article", article: "product:Crochets d'ardoise inox à pointe standard, longueur 10 cm", quantite: "600", unite: "crochets" }], doute: null }, compris: "Compris : « Crochets d'ardoise inox à pointe standard, longueur 10 cm » : 600 crochets au lieu de 500 crochets (dit par toi)." }],
    direct: { entree: { voix: "50 m² d'ardoise 32x22" }, donnees: { "quantite:product:Crochets d'ardoise inox à pointe standard, longueur 10 cm": { value: "600", unit: "crochets" } } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 037 pièces",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 037 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 5 154 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 9 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 1 100 crochets",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 3 382 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 6 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 700 crochets",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 689 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 5 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 600 crochets",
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
      "Ardoises naturelles Espagne 1er choix 30×20 = 1 958 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 400 crochets",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 037 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
    ],
  },
  {
    id: "C29",
    titre: "« à Paimpol » dans la dictée, puis une correction écrite : la commune ne revient jamais",
    entree: { voix: "50 m² d'ardoise 32x22 à Paimpol" },
    tours: [{ dit: "en fait c'est 54 m² pas 50", ia: { modifications: [{ type: "mesure", element: "voix:1", quantite: "54", unite: "m²" }], doute: null }, compris: "Compris : ardoise 32x22 : 54 m² au lieu de 50 m²." }],
    direct: { entree: { voix: "54 m² d'ardoise 32x22 à Paimpol" } },
    attendu: [
      "Ardoises naturelles Espagne 1er choix 32×22 = 2 200 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 4 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 500 crochets",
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
      "Tuiles = 1 087 pièces",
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
      "Ardoises naturelles Espagne 1er choix 32×22 = 4 156 pièces",
      "Crochets d'ardoise inox à agrafe standard, longueur 10 cm = 7 boîtes de 500",
      "Crochets d'ardoise inox à pointe standard, longueur 10 cm = 900 crochets",
      "Feuilles zinc naturel 2 × 1 m, 0,65 mm = 2 pièces",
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
      // Greg, 13 décembre 2026 : dans une dictée de réparation, les crochets suivent les ardoises (1 par ardoise).
      "Crochets d'ardoise = 15 pièces",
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
      "Tubes de descente zinc Ø80, longueur 2 m = 6 pièces",
    ],
  },
];
