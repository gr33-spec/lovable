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
