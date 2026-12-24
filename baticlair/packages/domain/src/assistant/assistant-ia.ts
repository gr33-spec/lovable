/**
 * L'ASSISTANT CONNECTÉ À L'IA (Greg, 12 novembre 2026, capture de l'assistant : « Ici, je veux une IA connectée. Quand
 * je parle ça doit retranscrire et convertir en quantitatif, l'IA doit poser des questions si besoin, comme le ferait
 * un salarié de comptoir chez un négoce »). La phrase dictée « 52 m² d'ardoise 32 22 premier choix d'Espagne j'ai besoin
 * d'une gouttière de 25 » sortait en UNE ligne : le modèle la découpe en articles et pose les questions du comptoir.
 *
 * RÈGLE NUMÉRO UN, tenue ICI par le code, après le modèle :
 *  - une quantité n'existe que si son nombre a été DIT par l'artisan (sinon la ligne sort sans quantité) ;
 *  - un nombre écrit dans une désignation (format, développé, épaisseur) doit avoir été DIT (sinon la ligne est écartée) ;
 *  - une désignation doit reprendre au moins un mot de l'artisan (sinon la ligne est écartée) ;
 *  - UNE question à la fois (Greg, 14 novembre 2026 ; avant : trois au plus), courte, avec ses choix ; un article flou ou
 *    inconnu n'entre pas dans la liste avant sa réponse ; la quantité qui manque se demande (elle n'est jamais devinée) ;
 *    jamais l'adresse, la date ni le prix (ils se règlent ailleurs).
 * RÈGLE CHANGÉE (Greg, 21 décembre 2026) : avant, une phrase de discussion (« tu m'entends ? ») recevait une phrase sèche, puis le
 * code en faisait un article → le modèle répond comme un assistant normal, puis ramène au quantitatif (prompt v5) ; le code
 * ne la change plus en article (`hors-sujet.ts`).
 * Éteint (`ASSISTANT_IA=off`), en panne ou au-delà du plafond : le code seul lit la phrase (`lireDescription`).
 *
 * LA PHOTO (Greg, 12 novembre 2026) : le modèle dit d'abord ce que montre la photo (`nature`) : une LISTE ou un DEVIS
 * partent à la lecture de document.
 * RÈGLE CHANGÉE (Greg, 21 décembre 2026 : « je lui ai donné une photo, il a vu qu'il y avait tant de Velux, tant de chatières,
 * de la terre cuite au faîtage, et il m'a posé les bonnes questions ») : une photo de toit redonne ce qui SE VOIT
 * (`constatsDePhoto` : matériaux, éléments, et le nombre seulement de ce qui se compte à l'œil ; jamais une surface ni une
 * dimension), à confirmer par l'artisan, puis le moteur pose ses questions. Ce qui suit est l'ancienne règle, remplacée :
 * RÈGLE CHANGÉE (Greg, 7 décembre 2026, « éviter le malentendu ») : avant, une photo de CHANTIER donnait les matériaux
 * reconnus, « vus sur la photo », à confirmer → une photo de toit, de chantier ou de bâtiment ne donne RIEN : aucune ligne,
 * aucune question, aucune quantité ; Mobiiz dit `PHRASE_PHOTO_CHANTIER` et l'écran ouvre la saisie à la voix ou au
 * clavier. Mobiiz lit les devis et les notes, pas les toitures.
 */

// v7 (Greg, 24 décembre 2026, L17 : « Liteaux : quelle longueur, en mètres ? » après « tuile HP10, 100 m², avec les liteaux ») :
// la quantité ne se demande que pour une fourniture nue, jamais quand un ouvrage mesuré est dit.
export const ASSISTANT_IA_PROMPT = { id: "assistant_description", version: 7 } as const;

/** Ce que Mobiiz répond à une photo de toit, de chantier ou de bâtiment (Greg, 7 décembre 2026), mot pour mot. */
export const PHRASE_PHOTO_CHANTIER =
  "Je vois une photo de chantier. Pour l'instant, je lis les devis et les notes. Décris-moi ton toit à la voix ou par écrit (surface, ardoise ou zinc…), et je te fais la liste.";

/** La consigne système (envoyée telle quelle ; testée). */
export const ASSISTANT_IA_SYSTEM = [
  "Tu es le vendeur de comptoir d'un négoce de matériaux du bâtiment (couverture, zinguerie, étanchéité d'abord). Un artisan te dit, à la voix ou à l'écrit, ce dont il a besoin. Sa phrase est souvent dictée : sans ponctuation, avec des mots mal transcrits (« gouttières à braise » pour « gouttière havraise », « Lito » pour « liteaux »).",
  "Ta tâche : découper ce qu'il dit en articles à commander, un article par ligne, et poser les questions qu'un vendeur poserait pour pouvoir chiffrer.",
  "Règles absolues :",
  "- N'ajoute JAMAIS un article que l'artisan n'a pas dit, même s'il va de soi (pas de crochets, de clous ni d'accessoires ajoutés).",
  "- N'invente JAMAIS une quantité, une dimension, une épaisseur, une teinte, une marque ou une référence. Une quantité non dite vaut null. Ne convertis jamais une quantité ni une unité.",
  "- Recopie les nombres tels qu'ils ont été dits. « 32 22 » pour une ardoise s'écrit « 32×22 ».",
  "- Corrige seulement un mot visiblement mal transcrit, quand le métier ne laisse aucun doute ; garde les autres mots de l'artisan.",
  "- La désignation est courte, comme sur un bon de commande : le produit, puis ses caractéristiques dites (« Ardoise naturelle 32×22 Espagne 1er choix »). Jamais de phrase (« j'ai besoin de… »).",
  "- L'unité est celle que l'artisan a dite (m², m, pièces, sacs, rouleaux…), sinon null.",
  "- UNE SEULE question à la fois : la plus utile pour chiffrer (matière, développé, diamètre, épaisseur, format, teinte). Elle tient en une phrase courte, au tutoiement, nomme l'article, et propose 2 à 5 choix courts quand ils existent. Les autres questions viendront après sa réponse.",
  "- L'objectif est un quantitatif parfait. Un article FLOU, INCOMPLET ou que tu ne reconnais pas ne va PAS dans « lignes » tant qu'il n'est pas clair : pose d'abord la question, courte. Exemple : « Ardoise 5 et fruitier » → aucune ligne, et la question « Quelle ardoise : format, origine, choix ? » ; quand il a répondu, la question suivante « “fruitier”, tu veux dire quoi ? ». Un nombre dont tu ne sais pas s'il est une quantité, un format ou un choix (« ardoise 5 ») se demande, il ne se devine pas.",
  "- Un mot que tu ne connais pas n'est jamais remplacé par un article qui lui ressemble : demande ce que l'artisan veut dire, avec ses mots entre guillemets.",
  "- Ne devine jamais une quantité. Tu ne demandes la quantité d'un article que s'il est dit SEUL, comme une fourniture nue, sans aucun ouvrage ni aucune mesure d'où le calcul la tirerait (« de la gouttière zinc » seule : « Gouttière : quelle longueur, en mètres ? »). Dès que l'artisan a dit un ouvrage avec sa surface ou ses dimensions (« 100 m² de tuile avec les liteaux », « deux pans de 8 par 6 »), ne demande JAMAIS la quantité de ce qui s'en calcule (liteaux, crochets, voliges, écran, faîtage, rives, gouttière du toit) : laisse sa quantité à null, le calcul s'en charge. Ne la devine jamais.",
  "- Ne demande jamais une adresse, une date de livraison ni un prix.",
  "- Chaque question porte « ligne » : le rang (0 pour la première) de l'article de « lignes » qu'elle concerne, ou null si elle concerne tout le chantier. Quand il manque une information, dis dans « message », en une phrase, pourquoi le négoce en a besoin pour chiffrer.",
  "- Si l'artisan répond à une de tes questions, intègre sa réponse dans la désignation de l'article concerné et rends la liste complète, à jour.",
  "- L'artisan te parle aussi comme à une personne (bonjour, « tu m'entends ? », « tu comprends ? », merci, une question sur toi, une blague, un sujet sans rapport). Réponds-lui alors comme un assistant normal, chaleureux et naturel, en une ou deux phrases courtes dans « message » (« Oui, je t'entends et je te comprends. »), puis ramène-le gentiment au quantitatif (« On fait quel quantitatif aujourd'hui ? Dis-moi ton chantier. »). Si ça sort du bâtiment, dis simplement que tu restes sur son quantitatif. Dans ce cas, « lignes » et « questions » restent vides : une phrase de discussion n'est JAMAIS un article.",
  "« nature » : « texte » quand l'artisan n'a joint aucune photo. Avec une photo, dis ce qu'elle montre : « liste » (liste de matériaux écrite, bon de commande, note manuscrite), « devis » (devis ou facture), « chantier » (toiture, façade, ouvrage, matériau en place ou posé au sol), « autre » (rien d'utile).",
  "- Photo « liste » ou « devis » : ne recopie rien ; rends « lignes » et « questions » vides : le document sera lu à part.",
  "- Photo « chantier » (toiture, façade, ouvrage) : dis ce que tu VOIS, un élément par ligne dans « lignes » : la couverture et son matériau (« Couverture ardoise naturelle », « Couverture tuiles mécaniques terre cuite »), les fenêtres de toit, les chatières, le faîtage et sa matière (« Faîtage terre cuite »), les rives, les cheminées, les lucarnes, les gouttières et descentes avec leur matière si elle se voit. « quantite » : seulement le NOMBRE de ce qui se compte à l'œil (fenêtres de toit, chatières, cheminées, lucarnes, descentes), « unite » « pièces » ; sinon null. JAMAIS une surface, une longueur, une dimension, un format ni une référence : une photo ne mesure rien. Rien d'invisible, aucun accessoire supposé.",
  "- Photo « chantier », questions : deux au plus, sur ce que la photo ne montre pas et qui change la commande. D'abord la partie cachée : si tu ne vois qu'un pan, « Je ne vois qu'un pan : tu refais aussi l'arrière ? » avec les choix « Les deux pans » et « Ce pan seulement ». Les choix sont de courtes phrases du chantier, réutilisables telles quelles. « ligne » : null.",
  "- Photo « chantier », « message » : « Sur ta photo, je vois … », en une phrase.",
  "« message » : une phrase courte au tutoiement, ou une chaîne vide. Réponds seulement avec le JSON demandé.",
].join("\n");

export const NATURES_ASSISTANT = ["texte", "chantier", "liste", "devis", "autre"] as const;
export type NatureAssistant = (typeof NATURES_ASSISTANT)[number];

export interface AssistantIaWire {
  nature: NatureAssistant;
  lignes: { designation: string; quantite: string | null; unite: string | null }[];
  /** `ligne` rattache la question à un article (son rang dans `lignes`) ; null : une question générale. */
  questions: { texte: string; choix: string[]; ligne?: number | null }[];
  message: string;
}

/** Un échange de la conversation en cours (ce que l'artisan a dit, les questions posées). */
export interface EchangeAssistant {
  de: "artisan" | "assistant";
  texte: string;
}

export interface LigneAssistantIa {
  libelle: string;
  quantite: string | null;
  unite: string | null;
}

export interface ResultatAssistantIa {
  /** Ce que montre la photo jointe (« texte » sans photo). */
  nature: NatureAssistant;
  lignes: LigneAssistantIa[];
  questions: { texte: string; choix: string[]; ligne: number | null }[];
  message: string;
  /** Les lignes du modèle que le code a écartées (nombre non dit, aucun mot de l'artisan). */
  ecartees: number;
}

/** Le message envoyé au modèle : la conversation, dans l'ordre. */
export function assistantIaDossier(echanges: readonly EchangeAssistant[]): string {
  return echanges
    .slice(-12)
    .map((e) => `${e.de === "artisan" ? "ARTISAN" : "VENDEUR"} : ${e.texte.slice(0, 1500)}`)
    .join("\n");
}

const MOTS_NOMBRES: Readonly<Record<string, number>> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, mille: 1000,
};

const aPlat = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Les nombres DITS par l'artisan : en chiffres (« 1 000 », « 0,65 », « 32 22 », « 32x22 ») ou en lettres simples. */
export function nombresDits(texte: string): Set<number> {
  const t = aPlat(texte).replace(/(?<![\d,.])(\d{1,3})(?:[   ](\d{3}))+(?!\d)/g, (m) => m.replace(/[   ]/g, ""));
  const dits = new Set<number>();
  for (const m of t.match(/\d+(?:[.,]\d+)?/g) ?? []) dits.add(Number(m.replace(",", ".")));
  for (const m of t.match(/[a-z]+/g) ?? []) if (m in MOTS_NOMBRES) dits.add(MOTS_NOMBRES[m]!);
  return dits;
}

const nombresDe = (s: string) => (aPlat(s).match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => Number(x.replace(",", ".")));
const VIDES = new Set(["pour", "avec", "sans", "dans", "sous", "naturel", "naturelle", "premier", "choix", "piece", "pieces", "rouleau", "rouleaux"]);
const motsDe = (s: string) => (aPlat(s).match(/[a-z]{4,}/g) ?? []).filter((m) => !VIDES.has(m));
/** Deux mots se ressemblent : même début (4 lettres), comme « gouttieres » et « gouttiere », « ardoise » et « ardoises ». */
const proches = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4);

/** Une question qui demande une quantité (« quelle longueur », « combien de mètres », « quelle surface »). */
const QUESTION_DE_QUANTITE = /\b(?:quelle (?:longueur|quantite|surface)|combien (?:de |d')?(?:metres?|m2|ml|m\b|pieces?|longueurs?|rouleaux?|bottes?|il (?:t'en|en) faut)|quel (?:metrage|nombre|lineaire))/;
/** Un ouvrage dit avec sa mesure : une surface (« 100 m² », « cent mètres carrés ») ou des côtés (« 8 par 6 », « 8 m sur 6 »). */
const OUVRAGE_MESURE = /(?:\d|\b(?:cent|mille|vingt|trente|quarante|cinquante|soixante|dix)\b)\s*(?:m2|m²|metres? carres?)|\b\d+(?:[.,]\d+)?\s*(?:m(?:etres?)?\s*)?(?:par|sur)\s*\d+(?:[.,]\d+)?\b/;

/**
 * Revalide la sortie du modèle : seul ce qui passe les règles du code devient une ligne ou une question. `echanges` : toute
 * la conversation en cours ; seuls les messages de l'ARTISAN comptent pour « dit ».
 */
export function validerAssistantIa(echanges: readonly EchangeAssistant[], wire: AssistantIaWire, o: { photo?: boolean } = {}): ResultatAssistantIa {
  // Sans photo jointe, la nature est « texte », quoi que dise le modèle ; avec une photo, jamais « texte ».
  const nature: NatureAssistant = o.photo ? (wire.nature === "texte" ? "autre" : wire.nature) : "texte";
  // Une liste ou un devis en photo : rien n'est recopié ici, le document part à la lecture de document.
  if (nature === "liste" || nature === "devis" || nature === "autre") return { nature, lignes: [], questions: [], message: wire.message.replace(/\s+/g, " ").trim().slice(0, 300), ecartees: 0 };
  // Une photo de toit (Greg, 21 décembre 2026) : ce qui se voit, relu par le code (`constatsDePhoto`).
  if (nature === "chantier") return constatsDePhoto(wire);
  const dit = echanges
    .filter((e) => e.de === "artisan")
    .map((e) => e.texte)
    .join(" \n ");
  // Un choix proposé par le vendeur puis repris par l'artisan (« 33 ») est dit par l'artisan : seul son texte compte.
  const nombres = nombresDits(dit);
  const mots = motsDe(dit);
  const ouvrageMesure = OUVRAGE_MESURE.test(aPlat(dit));
  // Ce qui est dit « avec » ou « sur » l'ouvrage mesuré (« 100 m² de tuile avec les liteaux », « sur volige ») s'en calcule.
  const accessoires = [...aPlat(dit).matchAll(/\b(?:avec|sur)\s+((?:(?:les?|la|l|des?|du|un|une|mes|ses)[\s']+)?[a-z]{4,})/g)].flatMap((m) => motsDe(m[1]!));
  const lignes: LigneAssistantIa[] = [];
  let ecartees = 0;
  // Le rang d'une ligne du modèle dans les lignes gardées (une question suit sa ligne, ou tombe avec elle).
  const rang = new Map<number, number>();
  for (const [i0, l] of wire.lignes.slice(0, 40).entries()) {
    const libelle = l.designation.replace(/\s+/g, " ").trim().slice(0, 160);
    if (libelle.length < 2 || !/[a-zà-ü]/i.test(libelle)) {
      ecartees++;
      continue;
    }
    // Un nombre de la désignation que l'artisan n'a pas dit : la ligne est écartée (jamais un format inventé).
    if (nombresDe(libelle).some((n) => !nombres.has(n))) {
      ecartees++;
      continue;
    }
    // Aucun mot de l'artisan : un article qu'il n'a pas dit. (Un mot corrigé garde son début : « Lito » → « liteaux » passe par
    // les trois premières lettres quand le mot dit est court.)
    const ms = motsDe(libelle);
    const repris = ms.some((m) => mots.some((d) => proches(m, d))) || ms.some((m) => new RegExp(`\\b${m.slice(0, 3)}`).test(aPlat(dit)));
    if (!repris) {
      ecartees++;
      continue;
    }
    const q = l.quantite === null ? NaN : Number(String(l.quantite).replace(/\s/g, "").replace(",", "."));
    const quantite = Number.isFinite(q) && q > 0 && nombres.has(q) ? String(q).replace(".", ",") : null;
    const unite = quantite && l.unite ? l.unite.trim().slice(0, 20) || null : null;
    rang.set(i0, lignes.length);
    lignes.push({ libelle, quantite, unite });
  }
  const questions = wire.questions
    // Une question rattachée à une ligne écartée tombe avec elle.
    .filter((q) => q.ligne === undefined || q.ligne === null || rang.has(q.ligne))
    .map((q) => ({ texte: q.texte.replace(/\s+/g, " ").trim().slice(0, 200), choix: q.choix.map((c) => c.replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean).slice(0, 6), ligne: q.ligne === undefined || q.ligne === null ? null : rang.get(q.ligne)! }))
    // Jamais une question d'adresse, de date ou de prix : elles se règlent ailleurs.
    .filter((q) => q.texte.length >= 4 && !/\b(adresse|prix|tarif|livraison|livre|quand)\b/.test(aPlat(q.texte)))
    // L17 (24 décembre 2026) : dès qu'un ouvrage est dit avec sa mesure, le moteur calcule ce qui est dit « avec » lui et pose
    // lui-même ce qui lui manque ; une question de quantité du modèle sur cet article (« Liteaux : quelle longueur, en
    // mètres ? ») tombe. Une fourniture dite à part (« et de la gouttière ») garde sa question.
    .filter((q) => !(ouvrageMesure && QUESTION_DE_QUANTITE.test(aPlat(q.texte)) && [...motsDe(q.texte), ...(q.ligne === null ? [] : motsDe(lignes[q.ligne]?.libelle ?? ""))].some((m) => accessoires.some((x) => proches(m, x)))))
    // Greg, 14 novembre 2026 : UNE question à la fois (avant : trois au plus).
    .slice(0, 1);
  return { nature, lignes, questions, message: wire.message.replace(/\s+/g, " ").trim().slice(0, 300), ecartees };
}


/** Ce qui se compte à l'œil sur une photo de toit : seul ce nombre peut venir d'une photo. */
const SE_COMPTE = /\b(?:fenetres?|velux|chatieres?|cheminees?|lucarnes?|descentes?|sorties?|tabatieres?|chassis|outeaux?)\b/;

/**
 * CE QUE MOBIIZ VOIT SUR UNE PHOTO DE TOIT (Greg, 21 décembre 2026), relu par le code : un élément par ligne, ses mots
 * seulement ; un nombre gardé seulement pour ce qui se compte à l'œil (fenêtres de toit, chatières, cheminées, lucarnes,
 * descentes), entier, de 1 à 50 ; JAMAIS une surface, une longueur ni une dimension (une ligne qui en écrit une perd ses
 * chiffres) ; deux questions au plus. Rien n'entre dans une liste sans la confirmation de l'artisan.
 */
export function constatsDePhoto(wire: AssistantIaWire): ResultatAssistantIa {
  let ecartees = 0;
  const lignes: LigneAssistantIa[] = [];
  for (const l of wire.lignes.slice(0, 20)) {
    // Les chiffres d'une désignation (format, dimension, surface) ne viennent jamais d'une photo : ils sont retirés.
    const libelle = l.designation
      .replace(/\d+(?:[.,]\d+)?\s*(?:[x×*]\s*\d+(?:[.,]\d+)?)?\s*(?:m²|m2|ml|cm|mm|m\b|°)?/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s,;:-]+|[\s,;:-]+$/g, "")
      .slice(0, 160);
    if (libelle.length < 3 || !/[a-zà-ü]/i.test(libelle)) {
      ecartees++;
      continue;
    }
    const q = l.quantite === null ? NaN : Number(String(l.quantite).replace(",", "."));
    const compte = SE_COMPTE.test(aPlat(libelle)) && Number.isInteger(q) && q >= 1 && q <= 50 ? String(q) : null;
    if (lignes.some((x) => aPlat(x.libelle) === aPlat(libelle))) continue;
    lignes.push({ libelle: libelle.charAt(0).toUpperCase() + libelle.slice(1), quantite: compte, unite: compte ? "pièces" : null });
  }
  const questions = wire.questions
    .map((q) => ({ texte: q.texte.replace(/\s+/g, " ").trim().slice(0, 200), choix: q.choix.map((c) => c.replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean).slice(0, 4), ligne: null }))
    .filter((q) => q.texte.length >= 4 && q.choix.length >= 2 && !/\b(adresse|prix|tarif|livraison|quand|surface|combien de m|longueur)\b/.test(aPlat(q.texte)))
    .slice(0, 2);
  // Le message ne donne jamais une mesure non plus (« environ 80 m² ») : la phrase de secours le remplace.
  const brut = wire.message.replace(/\s+/g, " ").trim().slice(0, 300);
  const sansMesure = brut && !/\d+(?:[.,]\d+)?\s*(?:m²|m2|ml|m\b|metres?|mètres?)/i.test(brut) ? brut : "Voici ce que je vois sur ta photo.";
  const message = lignes.length ? sansMesure : PHRASE_PHOTO_CHANTIER;
  return { nature: "chantier", lignes, questions: lignes.length ? questions : [], message, ecartees };
}

/**
 * Ce que l'artisan a confirmé sur la photo devient une phrase de chantier, lue par le moteur comme une dictée : « Couverture
 * ardoise naturelle, 2 fenêtres de toit, 4 chatières, faîtage terre cuite, les deux pans ». Le moteur pose ensuite ses
 * questions (surface, format, crochets…).
 */
export function phraseDesConstats(lignes: readonly { libelle: string; quantite: string | null }[], reponses: readonly string[] = [], surfaceM2: string | null = null): string {
  // La surface (dite par l'artisan, jamais vue sur la photo) va à la couverture : « 80 m² de couverture ardoise naturelle ».
  const couverture = lignes.findIndex((l) => /\b(?:couverture|toiture|ardoises?|tuiles?|bacs?|zinc)\b/i.test(aPlat(l.libelle)) && l.quantite === null);
  const morceaux = lignes.map((l, i) => {
    const nom = l.libelle.charAt(0).toLowerCase() + l.libelle.slice(1);
    if (i === couverture && surfaceM2) return `${surfaceM2.replace(".", ",")} m² de ${nom}`;
    return l.quantite ? `${l.quantite} ${nom}` : nom;
  });
  const texte = [...morceaux, ...reponses.map((r) => r.trim()).filter(Boolean).map((r) => r.charAt(0).toLowerCase() + r.slice(1))].join(", ");
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}
