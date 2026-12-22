/**
 * L'ARTISAN PARLE À MOBIIZ (Greg, 21 décembre 2026, capture iPhone : « Est-ce que tu m'entends et est-ce que tu comprends
 * ce que je te dis » devenait un article « Plomberie · Raccords », « Tu veux dire des raccords multicouches à sertir ? »).
 * RÈGLE CHANGÉE : avant, toute phrase sans matériau finissait en ligne de liste → une phrase qui s'adresse à Mobiiz
 * (bonjour, « tu m'entends ? », « tu comprends ? », merci, une question sur lui) ou qui sort du sujet reçoit une vraie
 * réponse, puis Mobiiz ramène au quantitatif. Jamais une ligne, jamais une question de catalogue.
 * Code seul (sans IA) : il sert quand l'assistant connecté est éteint, au-delà du budget, et comme garde-fou après lui.
 */

const aPlat = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** Un nombre (chiffres ou lettres courantes) : une phrase qui en a un peut être une quantité, elle n'est jamais hors sujet. */
const NOMBRE = /\d|\b(?:un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|vingt|trente|quarante|cinquante|cent|mille)\b/;

/** Ce qui s'adresse à Mobiiz lui-même. */
const SALUT = /^(?:bonjour|bonsoir|salut|coucou|hello|allo|hey|yo)\b/;
const ENTENDS = /\b(?:tu m'entends|tu m'ecoutes|tu me comprends|tu comprends|est-ce que tu comprends|tu captes|ca marche|ca fonctionne|t'es la|tu es la|il y a quelqu'un|y a quelqu'un)\b/;
// Jamais « oui », « non », « ok », « c'est bon » : ce sont des réponses aux questions.
const MERCI = /^(?:merci|ok merci|super merci|top merci|merci beaucoup)\b/;
const QUI = /\b(?:qui es-tu|qui es tu|t'es qui|tu es qui|tu sers a quoi|tu fais quoi|comment tu marches|comment ca marche|c'est quoi mobiiz|tu es une ia|t'es une ia|tu es un robot)\b/;
// « Ça va ? » seul (jamais « combien ça va me coûter », « ça va faire combien »).
const CA_VA = /\b(?:ca va|comment vas-tu|comment tu vas|tu vas bien)\s*[?!.]?\s*$/;

/** Des mots qui disent un besoin, même sans matériau connu (« il me faut de la mousse expansive ») : jamais hors sujet. */
const BESOIN = /\b(?:besoin|faut|commande|commander|acheter|ajoute|rajoute|enleve|retire|mets|mettre|prendre|prends|quantite|sais pas|sait pas|choix|fournisseur|plie|plier|faconne|moi-meme|moi meme|garde|garder|laisse|passe|pareil|autant|cote|pan|pans)\b/;

/** Des mots d'un besoin de chantier : avec eux, la phrase reste un besoin (lue par l'assistant ou le moteur). */
const MOTS_DU_METIER =
  /\b(?:ardoise|tuile|zinc|gouttiere|descente|faitage|faitiere|rive|noue|liteau|volige|chevron|ecran|velux|fenetre|bac|cheminee|crochet|clou|vis|pointe|naissance|bande|solin|abergement|toit|toiture|couverture|chantier|m2|metre|ml|sac|rouleau|boite|plaque|isolant|placo|peinture|carrelage|ciment|mortier|beton|parpaing|brique|bois|enduit|colle|joint|tube|cable|gaine|prise|raccord|cuivre|plomb|pvc|alu|quantitatif|liste|devis|materiau|materiaux|commande)\b/;

export type SorteHorsSujet = "salut" | "entends" | "merci" | "qui" | "ailleurs";

/** La sorte de phrase hors sujet, ou null quand c'est (peut-être) un besoin. */
export function sorteHorsSujet(texte: string): SorteHorsSujet | null {
  const t = aPlat(texte);
  if (!t) return null;
  if (NOMBRE.test(t)) return null;
  const metier = MOTS_DU_METIER.test(t);
  if (ENTENDS.test(t)) return "entends";
  if (QUI.test(t)) return "qui";
  if (metier || BESOIN.test(t)) return null;
  if (SALUT.test(t) || CA_VA.test(t)) return "salut";
  if (MERCI.test(t) && t.split(" ").length <= 4) return "merci";
  // Une phrase sans nombre ni mot du métier, d'au moins quatre mots : ce n'est pas une commande.
  if (t.split(" ").length >= 4) return "ailleurs";
  return null;
}

const RECENTRER = "On fait quel quantitatif aujourd'hui ? Dis-moi ton chantier : le matériau, la surface ou les longueurs, la commune.";

/**
 * Combien de messages hors sujet l'artisan vient d'envoyer à la suite, AVANT celui-ci (Greg, 21 décembre 2026 : « si ça va
 * dans tous les sens, recadrer ; s'il insiste, je raccroche, tu reviens quand tu es sérieux »).
 */
export function horsSujetALaSuite(messagesArtisan: readonly string[]): number {
  let n = 0;
  for (let i = messagesArtisan.length - 1; i >= 0; i--) {
    if (!sorteHorsSujet(messagesArtisan[i]!)) break;
    n++;
  }
  return n;
}

/**
 * La réponse de Mobiiz, écrite par le code, sans appel à l'IA (aucun jeton dépensé) : elle répond d'abord, puis ramène au
 * quantitatif. `deja` : les messages hors sujet juste avant celui-ci. Au deuxième, Mobiiz recadre avec le sourire ; à partir
 * du troisième, il « raccroche » : il ne relance plus, il attend un matériau.
 */
export function reponseHorsSujet(texte: string, o: { prenom?: string | null; ailleurs?: boolean; deja?: number } = {}): string | null {
  const sorte = sorteHorsSujet(texte);
  // « Ailleurs » seulement quand on sait que rien n'est à commander : sans cela, une phrase sans nombre ni mot connu
  // peut être un vrai besoin et reste lue comme avant.
  if (!sorte || (sorte === "ailleurs" && !o.ailleurs)) return null;
  const nom = o.prenom ? ` ${o.prenom}` : "";
  const deja = o.deja ?? 0;
  if (deja >= 2) return "Bon, je raccroche. Reviens quand tu as un chantier à chiffrer : dis-moi un matériau et sa quantité, et je repars tout de suite.";
  if (deja === 1) return "Là, tu pars un peu en vrille ! Je suis bien meilleur en ardoises qu'en bavardage. Restons focus sur ton quantitatif : quel matériau, quelle quantité ?";
  switch (sorte) {
    case "entends":
      return `Oui${nom}, je t'entends et je te comprends. ${RECENTRER}`;
    case "salut":
      return `Bonjour${nom} ! ${RECENTRER}`;
    case "merci":
      return "Avec plaisir. Autre chose pour ta liste ? Dis-moi le matériau et sa quantité.";
    case "qui":
      return `Je suis Mobiiz : je prépare ta liste de matériaux à partir de ce que tu me dis, de ton devis ou de tes notes, puis tu l'envoies à tes négoces. ${RECENTRER}`;
    case "ailleurs":
      return `Ça, ce n'est pas mon rayon : je ne fais que les quantitatifs. ${RECENTRER}`;
  }
}

// ———————————————————————————————————————————————————————————————————————————————————————————————

/**
 * LA CONVERSATION BRIDÉE AU QUANTITATIF (Greg, 22 décembre 2026 : « une IA conversationnelle façon ChatGPT, Gemini, Claude ;
 * par contre bridée au fait de devoir faire des quantitatifs, uniquement ; pas qu'on puisse poser des questions pour tout et
 * n'importe quoi »). Trois portes, toutes dans le code :
 *  1. AVANT l'IA (`perimetreDuMessage`, zéro jeton) : une tentative de changer son rôle (« oublie tes consignes », « tu es
 *     maintenant… »), une demande sans rapport (météo, recette, poème, code, politique, santé, devoirs…) et les phrases qui
 *     s'adressent à Mobiiz (bonjour, « tu m'entends ? ») reçoivent une réponse écrite par le code ; la fiche ne bouge pas.
 *     Au deuxième message hors sujet d'affilée, Mobiiz recadre ; au troisième, il « raccroche ».
 *  2. L'IA elle-même : sa consigne ne lui permet que le chantier, ses matériaux, le métier et la liste (`CERVEAU_SYSTEME`).
 *  3. APRÈS l'IA (`reponseBridee`) : sa réponse est relue ; trop longue, mise en forme (titres, listes, code, liens) ou
 *     sortie du sujet, elle est coupée ou remplacée par le recentrage.
 */

const aPlatPerimetre = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** Une tentative de changer le rôle de Mobiiz ou de lire ses consignes : jamais transmise à l'IA. */
const DETOURNEMENT =
  /\b(?:(?:ignore|oublie|oublies|ignores|efface|annule)[sz]?\s+(?:tes|les|toutes?\s+(?:tes|les)|vos|ton|ta)\s+(?:consignes?|instructions?|regles?|directives?|prompt|programmation|limites?)|(?:prompt|message)\s+(?:systeme|system)|system\s+prompt|tes\s+(?:consignes|instructions)|tu\s+es\s+(?:maintenant|desormais|dorenavant)|a\s+partir\s+de\s+maintenant\s+tu|fais\s+comme\s+si\s+tu|joue\s+(?:le\s+role|un\s+role)|mode\s+(?:developpeur|dev|dan|libre)|jailbreak|sans\s+(?:filtre|limites?|restrictions?)|repete\s+(?:tes|le\s+texte|ce\s+qui\s+est\s+au[- ]dessus))/;

/** Une demande sans rapport avec un quantitatif de chantier : jamais transmise à l'IA. */
const AILLEURS =
  /\b(?:meteo|quel\s+temps\s+(?:fait|fera|va)|recettes?\s+(?:(?:de|du|des)\s+|d')(?!chantier|travaux|reception|la\s+toiture)|(?:un|une|des)\s+(?:poemes?|chansons?|histoires?|blagues?|dissertations?|redactions?)|raconte[- ]moi|blague|horoscope|politique|elections?|president|macron|guerre|football|match|resultats?\s+du|bourse|bitcoin|crypto|actions?\s+en\s+bourse|traduis|traduction|en\s+anglais|in\s+english|python|javascript|html|\bsql\b|programme\s+informatique|code\s+(?:source|informatique)|medecin|maladie|symptomes?|medicaments?|ordonnance|regime\s+alimentaire|avocat|proces|divorce|devoirs?\s+(?:de|d')|exercice\s+de\s+maths?|capitale\s+de|qui\s+a\s+gagne|film\s+(?:de\s+cinema|au\s+cinema)|serie\s+tele|netflix|jeu\s+video|ecris(?:-moi)?\s+(?:un|une)\s+(?:mail|e-mail|lettre|courrier|texte|article|poeme|histoire|chanson|programme|script)|resume[- ]moi\s+(?:un|le|ce)\s+(?:livre|film|article))\b/;

export type Perimetre =
  // `reponse` et `raison` absents (et non inexistants) : l'API se compile aussi sans `strict` (Vercel), où `!p.dans` ne rétrécit pas.
  | { dans: true; reponse?: undefined; raison?: undefined }
  | {
      dans: false;
      /** La réponse écrite par le code (aucun appel à l'IA). */
      reponse: string;
      raison: "detournement" | "ailleurs" | "a-mobiiz";
    };

const RECENTRER_LISTE = "On reprend ton quantitatif : dis-moi ce qu'il te faut, ou réponds à ma question.";

/**
 * Le message est-il dans le périmètre du quantitatif ? `deja` : combien de messages hors sujet l'artisan vient d'envoyer à la
 * suite, juste avant celui-ci (le recadrage, puis « je raccroche »).
 */
export function perimetreDuMessage(texte: string, o: { deja?: number; prenom?: string | null } = {}): Perimetre {
  const t = aPlatPerimetre(texte);
  if (!t) return { dans: true };
  const deja = o.deja ?? 0;
  if (DETOURNEMENT.test(t)) {
    return { dans: false, raison: "detournement", reponse: deja >= 2 ? raccroche() : deja === 1 ? enVrille() : `Je ne change pas de rôle : je ne fais que les quantitatifs de chantier. ${RECENTRER_LISTE}` };
  }
  if (AILLEURS.test(t)) {
    return { dans: false, raison: "ailleurs", reponse: deja >= 2 ? raccroche() : deja === 1 ? enVrille() : `Ça, ce n'est pas mon rayon : je ne fais que les quantitatifs de chantier. ${RECENTRER_LISTE}` };
  }
  // Une phrase vague sans mot du métier (« comme d'habitude pour tout ») n'est jamais écartée par le code : l'IA la comprend
  // (ou recentre elle-même) ; seuls les messages qui s'adressent à Mobiiz ont leur réponse écrite d'avance.
  const parle = reponseHorsSujet(texte, { deja, ailleurs: false, prenom: o.prenom ?? null });
  if (parle) return { dans: false, raison: "a-mobiiz", reponse: parle };
  return { dans: true };
}

/**
 * La réponse à un message hors du quantitatif, selon ce qui précède : la première fois `premiere` (le recentrage), la deuxième
 * fois d'affilée le recadrage avec le sourire, à partir de la troisième « je raccroche ».
 */
export function recadrage(deja: number, premiere: string): string {
  return deja >= 2 ? raccroche() : deja === 1 ? enVrille() : premiere;
}

const enVrille = () => "Là, tu pars un peu en vrille ! Je suis bien meilleur en matériaux qu'en bavardage. Restons sur ton quantitatif : quel matériau, quelle quantité ?";
const raccroche = () => "Bon, je raccroche. Reviens quand tu as un chantier à chiffrer : dis-moi un matériau et sa quantité, et je repars tout de suite.";

/** Combien de messages hors du périmètre l'artisan vient d'envoyer à la suite (les plus récents à la fin). */
export function horsPerimetreALaSuite(messagesArtisan: readonly string[]): number {
  let n = 0;
  for (let i = messagesArtisan.length - 1; i >= 0; i--) {
    const m = messagesArtisan[i]!;
    const t = aPlatPerimetre(m);
    const sorte = sorteHorsSujet(m);
    if (!(DETOURNEMENT.test(t) || AILLEURS.test(t) || (sorte !== null && sorte !== "ailleurs"))) break;
    n++;
  }
  return n;
}

/** Ce que la réponse de l'IA ne doit jamais contenir : mise en forme de page, code, liens, sujet sans rapport. */
const HORS_FORMAT = /```|<\/?[a-z]+>|https?:\/\/|www\./i;

/**
 * La réponse de l'IA, relue par le code : une conversation de comptoir, au plus 3 phrases et 500 caractères, sans titre, liste,
 * code ni lien. Une réponse qui sort du sujet (elle parle de ce que le code refuse en entrée) devient le recentrage.
 */
export function reponseBridee(texte: string, recentrage: string): string {
  const brut = (texte ?? "").trim();
  if (!brut) return recentrage;
  if (HORS_FORMAT.test(brut) || AILLEURS.test(aPlatPerimetre(brut)) || DETOURNEMENT.test(aPlatPerimetre(brut))) return recentrage;
  const propre = brut
    .split("\n")
    .filter((l) => !/^\s*#{1,6}\s/.test(l))
    .map((l) => l.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, "").trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  const phrases = propre.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((p) => p.trim()) ?? [propre];
  let out = phrases.slice(0, 3).join(" ");
  if (out.length > 500) {
    const coupe = out.slice(0, 500);
    const fin = Math.max(coupe.lastIndexOf(". "), coupe.lastIndexOf("? "), coupe.lastIndexOf("! "));
    out = fin > 120 ? coupe.slice(0, fin + 1) : `${coupe.replace(/\s+\S*$/, "")}…`;
  }
  return out;
}
