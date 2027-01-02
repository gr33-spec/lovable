/**
 * CE QUE LA TRANSCRIPTION A MAL ÉCRIT, REMIS EN MOTS DE COUVREUR (27 décembre 2026). Chaque règle vient d'une vraie phrase transcrite de
 * travers pendant les conversations enregistrées (`test/mots-entendus.test.ts`). Seulement ce qui ne peut vouloir dire qu'une chose sur un
 * chantier ; un nombre n'est jamais deviné : « Velux MK » sans son numéro fait demander la taille.
 */
const COMMUNES: [RegExp, string][] = [
  [/l['’ ]?(?:oignon|agneau|agnon|anion)s?|lagn?on|lanyon|la nion/, "Lannion"],
  [/p(?:ain|in|im|aim)[ -]?p(?:ol|aul|olle|eau[lx]?)/, "Paimpol"],
  [/g(?:ain|uin|ain?)[ -]?(?:camp|gant?|gamps?)/, "Guingamp"],
  [/saint[ -]brie?u[xc]?|saint[ -]brillieux/, "Saint-Brieuc"],
  [/tr[ée]gui?[eé]e?r?s?/, "Tréguier"],
  [/p[ée]ros[ -]guir+ec+/, "Perros-Guirec"],
];
const PIECE = String.raw`(?:de |d['’]|des )(?:la |le |l['’])?(?:bandes?|porte|solins?|goutti|fa[iî]t|noues?|rives?|liteau|volige|tube|descente|zinc|ar[êe]tier|closoir|plinthe|habillage)`;
const FIN = String.raw`(?![\p{L}\d])`;
const re = (s: string, f = "giu") => new RegExp(String.raw`(?<![\p{L}\d])${s}`, f);

const REGLES: [RegExp, string][] = [
  // Les nombres coupés en deux : « 4 vingts mètres carrés », « 4 20 m² », « soixante 10 mètres ».
  [re(String.raw`(?:4|quatre)[ -](?:vingts?|20)[ -](?:10|dix)${FIN}`), "90"],
  [re(String.raw`4[ -]vingts?${FIN}`), "80"],
  [re(String.raw`4[ -]20(?=\s*(?:m²|m2|m[èe]tres?\s+carr))`), "80"],
  [re(String.raw`(?:60|soixante)[ -]10(?=\s*(?:m²|m2|m${FIN}|m[èe]tres?))`), "70"],
  // « Six mètres » écrit « Cimetre », « Si mettre », « Si, maître » ; « huit mètres » écrit « il lui mettre ».
  [re(String.raw`(?:cim[eèé]tres?|si,? ?(?:m[eè]tt?res?|ma[iî]tres?)|6,? ma[iî]tres?)(?=\s+${PIECE})`), "6 mètres"],
  [re(String.raw`(?:il )?lui,? m[eè]tt?res?(?=\s+${PIECE})`), "8 mètres"],
  [re(String.raw`(\d+|deux|trois|quatre|cinq|sept|huit|neuf|dix|douze|quinze|vingt),? (?:ma[iî]tres?|mettres?)${FIN}`), "$1 mètres"],
  // La volige ne se vend ici qu'en 18 × 200.
  [re(String.raw`(?:la )?(?:v[oa]u?l?t+ige|vollige|volitge|volisge|voltige)s?${FIN}`), "volige"],
  [re(String.raw`(volige\s+)(?:dit|dix|dis|10)(?:[ -]huit|[ -]8)?\s+(?:par|sur)\s+(?:200|deux cents?)`), "$118 par 200"],
  [re(String.raw`(?:lucarnes?|lux|v[ée]l?ux) (?:marocain\w*|emm?a ?k[aà]|m ?k)${FIN}`), "Velux MK"],
  [re(String.raw`MK (?:z[ée]ro |0 ?)?(?:4|quatre)${FIN}`), "MK04"],
  [re(String.raw`MK (?:z[ée]ro |0 ?)?(?:6|six)${FIN}`), "MK06"],
  [re(String.raw`trous? de chemin[ée]e`), "tour de cheminée"],
  [re(String.raw`bandes? (?:port|portes?)[ -](?:ce|se|sol|soli|solin|saul)[ -]?(?:in|un|ins)?${FIN}`), "bandes porte-solin"],
  [re(String.raw`(?:sans|sort|sors|sor|ça)[ -]*(?:mo[iy]?|m[oô]d[eéè])[ -]?(?:la )?liste${FIN}`), "sors-moi la liste"],
  [re(String.raw`mais moi aussi,? (?=un|une|des|du|de|le|la|les)`), "mets-moi aussi "],
  [re(String.raw`(?:à|a) vue de la goutti[èe]re,? ça doit faire`), "la gouttière fait"],
];

/** `question` : ce que Mobiiz vient de demander (« Une salle » n'est « Une seule » que si on lui demande combien). */
export function motsEntendus(texte: string, question = ""): string {
  // Le petit mot de Mobiiz (« D'accord. », « Alors… »), revenu par le haut-parleur au bout de sa phrase : jamais à l'artisan.
  let t = texte.replace(/([.!?…])\s+(?:d['’]accord|alors|ok|mmh?,? ok)\s*[.,!?…]*\s*$/iu, "$1").replace(/(\p{L}{3,}) Ok\.?$/u, "$1");
  for (const [r, par] of REGLES) t = t.replace(r, par);
  t = t.replace(/((?:^|[^\p{L}])(?:à|a|sur|vers|de) )([^.!?,]{3,22})(?=$|[.!?,])/giu, (tout, avant: string, nom: string) => {
    const c = COMMUNES.find(([r]) => new RegExp(`^(?:${r.source})$`, "i").test(nom.trim()));
    return c ? `${avant}${c[1]}` : tout;
  });
  if (/combien/i.test(question)) t = t.replace(/^(\s*(?:euh,? |non,? |oui,? )?une?) (?:salles?|sales?|selles?|seuls?)(?=\s*[.!?…]*\s*$)/iu, "$1 seule");
  return t.replace(/^\s*(\p{Ll})/u, (_, c: string) => (/^\s*\p{Lu}/u.test(texte) ? c.toUpperCase() : c));
}

/**
 * CE QUE LA TRANSCRIPTION INVENTE SUR UN SILENCE OU UN BRUIT (banc vocal B26, 1er janvier 2027) : « Sous-titres réalisés par la
 * communauté d'Amara.org », « Merci d'avoir regardé cette vidéo », « N'oubliez pas de vous abonner ». Personne ne l'a dit : ces
 * morceaux sont retirés avant tout (ni appel au cerveau, ni réponse, ni ligne) ; ce qui reste de la phrase est gardé tel quel.
 */
const INVENTE = [
  String.raw`sous[- ]?titr(?:es?|age)s?\b[^.!?,;]*\b(?:amara(?:\.org)?|soustitreur(?:\.com)?|st['’ ]?\s?501|radio[- ]canada|communaut[ée])[^.!?,;]*`,
  String.raw`(?:❤️\s*)?par soustitreur\.com`,
  String.raw`merci (?:à tous )?d['’ ]avoir (?:regard[ée]|visionn[ée]|suivi) (?:cette|la|ma|notre) (?:vid[ée]o|[ée]mission)[^.!?,;]*`,
  String.raw`merci (?:de|pour) (?:votre|ton) (?:attention|visionnage)[^.!?,;]*`,
  String.raw`n['’ ]oublie[zs]? pas de (?:vous|t['’ ])\s?abonner[^.!?,;]*`,
  String.raw`abonne[zs]?[- ](?:vous|toi)(?: [àa] (?:la|ma|notre) cha[iî]ne)?[^.!?,;]*`,
  String.raw`[àa] (?:bient[ôo]t|la prochaine) (?:pour|dans) une (?:prochaine|nouvelle) vid[ée]o[^.!?,;]*`,
  String.raw`(?:like[zs]?|lâche[zs]? un pouce|mettez un pouce)[^.!?,;]*(?:vid[ée]o|pouce)[^.!?,;]*`,
];
const RE_INVENTE = new RegExp(String.raw`(?:^|(?<=[.!?,;…]))\s*(?:et |puis )?(?:${INVENTE.join("|")})\s*(?:[.!?,;…]+|$)`, "giu");

export function sansInventionDeTranscription(texte: string): string {
  if (!/sous[- ]?titr|vid[ée]o|abonne|soustitreur|visionnage|votre attention/i.test(texte)) return texte;
  return texte
    .replace(RE_INVENTE, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,!?;])/g, "$1")
    .replace(/[,;]\s*$/, ".")
    .trim();
}

/** « Ok, je note… » juste après « Ok. » : le petit mot déjà dit n'est pas redit. */
export function sansPetitMot(phrase: string): string {
  const reste = phrase.replace(/^\s*(?:ok(?:ay)?|d['’]accord|bien|très bien|alors|parfait|entendu|c['’]est noté)\s*[,.!:…]+\s*/i, "");
  return reste.length > 2 ? reste.charAt(0).toUpperCase() + reste.slice(1) : phrase;
}

/**
 * LES PHRASES QUE MOBIIZ REDIT À TOUT LE MONDE (ses questions, « Voilà ta liste. ») : leur son se garde, il part sans attendre. Jamais une
 * phrase avec un nombre ou des mots cités : elle est propre à un chantier.
 */
export const phraseDeTousLesJours = (t: string): boolean => {
  const p = t.trim();
  return p.length <= 110 && !/[\d«»"]/.test(p) && (/\?$/.test(p) || /^(?:voilà ta liste|c['’]est (?:noté|fait|ajouté)|ok, on (?:passe|n['’]y touche pas))\.$/i.test(p));
};
