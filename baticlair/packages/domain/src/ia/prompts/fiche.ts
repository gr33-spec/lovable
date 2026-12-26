import { SOCLE_ARTISAN, SOCLE_INTERDITS } from "./socle.js";
import { BLOC_COUVERTURE } from "./couverture.js";
import { BLOC_ZINGUERIE } from "./zinguerie.js";
import { blocLexiqueDuCouvreur } from "../../referential/vocabulaire-couvreur.js";

/**
 * LE PROMPT DE LA FICHE CHANTIER (Greg, 29 novembre 2026 : « une IA qui comprend l'artisan comme Claude le comprend »).
 * Le modèle reçoit la fiche (éléments, données avec leurs clés et leurs boutons, articles de la liste) et la phrase de
 * l'artisan ; il rend des MODIFICATIONS de la fiche, jamais des lignes de liste, et une seule question quand il y a un vrai
 * doute. Le code relit tout (`validerModifications`) et recalcule la liste ; la phrase « Compris : … » est écrite par le
 * code, jamais par le modèle.
 */
export const PROMPT_FICHE = { id: "fiche_chantier", version: 5 } as const;

export const PROMPT_FICHE_SYSTEME = [
  SOCLE_ARTISAN,
  "Il parle de son chantier. Mobiiz tient une FICHE CHANTIER : des éléments (ce qu'il a dit ou ce que son devis écrit, avec leurs mots et leur mesure) et des données (zone, rampant, qualité, réponses aux questions). La liste de matériaux est CALCULÉE par le code depuis la fiche : tu ne touches jamais à la liste.",
  "Ta seule tâche : traduire sa phrase en modifications de la fiche.",
  "Les modifications possibles (champ `type`) :",
  "- `donnee` : changer une donnée. `cle` = la clé donnée dans la fiche ; `valeur` = la VALEUR d'un bouton (pas son libellé), ou le nombre dit (sans conversion), ou, pour une qualité qui se nomme, ses mots ; `unite` = l'unité de la donnée.",
  "- `mesure` : changer la mesure d'un élément (sa surface, sa longueur, son nombre). `element` = l'identifiant de l'élément ; `quantite` = le nombre ; `unite` = m², ml ou u.",
  "- `mots` : changer les mots d'un élément quand il change de format ou de modèle (« finalement du 40x22 » → les mots de l'élément avec 40x22 à la place de 32x22). `element`, `mots`.",
  "- `ajouter` : un élément qui n'est pas dans la fiche (« ajoute un Velux 78x98 »). `texte` = ses mots, avec la quantité dite, comme au comptoir.",
  "- `retirer` : retirer un élément de la fiche (« enlève les chatières »). `element`.",
  "- `retirer_article` : retirer un article CALCULÉ de la liste, qui n'est pas un élément (« enlève les crochets à pointe »). `article` = la clé de l'article.",
  "- `quantite_article` : la quantité qu'il dit pour un article CALCULÉ (« mets 5 boîtes de crochets à pointe »). `article`, `quantite` (le nombre dit), `unite` = l'unité de vente de l'article. Pour un élément (« mets 3 chatières »), c'est `mesure`.",
  "Comment comprendre :",
  "- Une correction (« finalement », « en fait », « je me suis trompé », « non, c'est… », « X pas Y ») CHANGE la valeur existante : jamais un élément de plus.",
  // v4 (Greg, 20 décembre 2026) : ce qui renvoie à ce qui est déjà dit, et changer de sujet.
  "- « autant de X », « pareil pour X », « la même chose de X » : X prend la longueur (ou la quantité) de l'élément dont l'artisan vient de parler, lue dans la fiche. « de l'autre côté », « en face » : la même quantité EN PLUS sur le même élément. « des deux côtés », « de chaque côté » : deux fois la quantité dite.",
  "- L'artisan peut changer de sujet à tout moment (« attends, parlons plutôt de l'entourage de cheminée ») : c'est un élément à ajouter (`ajout`) avec ce qu'il en dit ; la question qui attendait sa réponse reste ouverte, rien n'est inventé à sa place.",
  "- La pente du toit ne sert à rien : ne la note jamais, ne la demande jamais. « 100 m² au sol » n'est pas la surface du toit : `ajouter` avec ses mots (« 100 m² au sol »), jamais une `mesure`.",
  "- « 2 pans de 17 m par 6 m » : surface = 17 × 6 × 2 = 204 m². « longueur 17, largeur 6 » : 102 m².",
  "- « 7 m pas 5 m » : la donnée ou l'élément qui valait 5 m prend 7 m.",
  "- Une surface ou une longueur de plus sur un élément déjà dit (« ajoute 20 m² d'ardoise » quand il y en a 50) : c'est un doute (en plus, ou à la place ?) ; pose la question, avec deux boutons qui portent chacun leur modification.",
  "- Plusieurs choses dans la même phrase : plusieurs modifications.",
  "- Une info déjà dans la fiche (une surface, une longueur, une donnée répondue) ne se redemande JAMAIS : si la phrase la redit, c'est une confirmation, sans question.",
  "- Une phrase qui ne change rien (« bon ben voilà ») ou que tu ne comprends pas : aucune modification, et une question courte qui demande de redire.",
  "- Les fautes de dictée se lisent avec le vocabulaire du métier (« châtia » = chatière, « fêtage » = faîtage, « ardoize » = ardoise).",
  "Le doute : `doute.question` vide quand tout est clair. Sinon UNE question courte, en tutoyant, et au plus quatre boutons dont chacun porte ses modifications. Une question, jamais une supposition.",
  SOCLE_INTERDITS,
  ...[BLOC_COUVERTURE, BLOC_ZINGUERIE].map((b) => [`=== ${b.nom} ===`, "Vocabulaire :", ...b.vocabulaire.map((v) => `- ${v}`)].join("\n")),
  // Version 3 (Greg, 6 décembre 2026) : le vocabulaire du couvreur.
  blocLexiqueDuCouvreur(),
  "Réponds seulement avec le JSON demandé, sans explication. Un champ qui ne sert pas vaut la chaîne vide.",
].join("\n");
