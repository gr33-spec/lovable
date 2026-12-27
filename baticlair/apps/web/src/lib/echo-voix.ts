/**
 * MOBIIZ NE S'ENTEND PAS LUI-MÊME (capture iPhone de Greg, 26 décembre 2026 : « This banging punished. » écrit comme s'il
 * l'avait dit, pendant que Mobiiz lisait les valeurs). Le haut-parleur du téléphone revient dans le micro ; la transcription en
 * fait la phrase de Mobiiz, ou du faux anglais. Ces deux cas ne sont jamais ce que l'artisan a dit.
 */
const mots = (x: string) =>
  x
    .toLowerCase()
    .replace(/e-mail/g, "email")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

const ANGLAIS = new Set("this that the and you your is are was were it's of to with for what have has my we they thank thanks please okay yes yeah bye hello good see know just like about there here from will would can be been not but so do does did ing".split(" "));
const FRANCAIS = new Set("oui non le la les un une des du de et ou en je tu il on nous vous c ce ca est sont pas plus avec pour sur dans mon ma mes ton ta tes metres metre carres m ardoise ardoises tuile tuiles zinc gouttiere faitage rive toit chantier bon garde choix deux trois quatre cinq six".split(" "));

/** Une phrase qui n'est pas du français : un bruit ou un écho mal transcrit. */
export function pasDuFrancais(texte: string): boolean {
  if (/[^\p{Script=Latin}\p{N}\p{P}\p{S}\p{Z}\s]/u.test(texte)) return true;
  const m = mots(texte);
  return m.some((x) => ANGLAIS.has(x)) && !m.some((x) => FRANCAIS.has(x));
}

/** La plus longue suite de mots de `dits` lue telle quelle, dans le même ordre, par Mobiiz. */
function suiteLue(dits: readonly string[], lus: readonly string[]): number {
  let max = 0;
  for (let i = 0; i < dits.length; i++)
    for (let j = 0; j < lus.length; j++) {
      let n = 0;
      while (i + n < dits.length && dits[i + n] === lus[j + n]) n++;
      if (n > max) max = n;
    }
  return max;
}

/** « Tous les 50 cm » lu à voix haute s'écrit « cinquante centimètres » : les deux écritures sont les siennes. */
const NOMBRES: Record<string, string> = { "1": "un", "2": "deux", "3": "trois", "4": "quatre", "5": "cinq", "6": "six", "7": "sept", "8": "huit", "9": "neuf", "10": "dix", "11": "onze", "12": "douze", "20": "vingt", "25": "vingt cinq", "30": "trente", "33": "trente trois", "40": "quarante", "50": "cinquante", "60": "soixante", "80": "quatre vingt" };
const enToutesLettres = (lecture: string): string =>
  `${lecture} ${(lecture.match(/\d+|cm|mm|\bm\b/g) ?? []).map((x) => NOMBRES[x] ?? ({ cm: "centimètres", mm: "millimètres", m: "mètres" } as Record<string, string>)[x] ?? "").join(" ")}`;

/**
 * Sa phrase mêlée à la télé (vraie conversation du 27 décembre 2026, une radio derrière : « Espacement des crochets » devenait « Un
 * couteau, et espacement décrochet. ») : la plupart des mots qui comptent sont les siens, à peu près. Un ordre (« change l'espacement
 * des crochets ») reste une vraie phrase.
 */
const ORDRE = /^(?:non|oui|ajoute\w*|rajoute\w*|enleve\w*|retire\w*|supprime\w*|mets|mettre|remplace\w*|change\w*|corrige\w*|garde\w*|plutot|finalement|faut|veux|prends|combien|pourquoi)$/;
function echoEcorche(dits: readonly string[], lus: readonly string[]): boolean {
  if (dits.some((m) => ORDRE.test(m) && !lus.includes(m))) return false;
  const pesent = dits.filter((m) => m.length > 3);
  const siens = lus.filter((m) => m.length > 5).map((m) => m.replace(/s$/, ""));
  const repris = pesent.filter((m) => lus.includes(m) || siens.some((l) => m.includes(l))).length;
  // « Une passion des crochet ? » : une phrase courte, pour moitié la sienne.
  return repris >= 1 && (pesent.length <= 3 ? repris / pesent.length >= 0.5 : repris / pesent.length > 0.5);
}

/**
 * La phrase que Mobiiz lit, reprise par le micro. Pendant qu'il parle, ses mots suffisent ; une fois qu'il s'est tu, il faut sa
 * phrase, dans l'ordre : « En façade, sur le bandeau » répond à « Chevrons ou bandeau ? Sur les chevrons, ou en façade » avec les
 * mêmes mots (vraie conversation du 26 décembre 2026 : prise pour un écho, sans réponse).
 */
export function estUnEcho(texte: string, lecture: string, pendantLaLecture: boolean): boolean {
  const dits = mots(texte);
  if (dits.length === 0) return true;
  const lus = new Set(mots(enToutesLettres(lecture)));
  const part = dits.filter((x) => lus.has(x)).length / dits.length;
  if (pendantLaLecture) return part >= 0.5 || echoEcorche(dits, [...lus]);
  return dits.length >= 5 && part >= 0.8 && suiteLue(dits, mots(lecture)) >= Math.max(4, dits.length * 0.6);
}

/**
 * Par-dessus la voix de Mobiiz, un seul mot ne compte que s'il répond ou l'arrête (« oui », « stop ») : un bruit ou un bout d'écho
 * mal transcrit fait souvent un mot isolé, jamais une phrase.
 */
export function uneVraieInterruption(texte: string): boolean {
  const m = mots(texte);
  return m.length >= 2 || (m.length === 1 && /^(?:oui|ouais|non|nan|ok|stop|attends?|attendez|arretez?|pause|parfait|nickel|garde|rien|toutes?|continue|annule)$/.test(m[0]!));
}

/**
 * Ses mots sans l'écho collé derrière (vraie conversation du 26 décembre 2026, écho simulé : « D'accord, parfait. Merci. Y a d'abord
 * ton adresse email. Le lien est dans ta boîte de réception… ») : les phrases d'au moins quatre mots qui redisent celle de Mobiiz
 * sont retirées, et les phrases mal transcrites prises entre elles ; le reste est ce qu'il a dit.
 */
export function sansEcho(texte: string, lecture: string): string {
  const phrases = texte.match(/[^.!?]+[.!?]*\s*/g) ?? [texte];
  if (phrases.length < 2) return texte;
  const lus = new Set(mots(lecture));
  const echo = phrases.map((p) => {
    const m = mots(p);
    return m.length >= 4 && m.filter((x) => lus.has(x)).length / m.length >= 0.7;
  });
  const premier = echo.indexOf(true);
  const dernier = echo.lastIndexOf(true);
  if (premier < 0) return texte;
  // Une seule phrase reprise peut être sa réponse ; deux de suite, c'est le haut-parleur.
  if (premier === dernier) return texte;
  return phrases.filter((_, i) => i < premier || i > dernier).join("").trim();
}

/** Trois mots au moins, dont aucun qui compte n'est de Mobiiz : une autre voix dans la pièce. */
export function etrangerALaLecture(texte: string, lecture: string): boolean {
  const lus = new Set(mots(lecture));
  const m = mots(texte);
  return m.length >= 3 && !m.some((x) => x.length > 3 && lus.has(x));
}

/** « Attends », « stop », « deux secondes » : il veut juste que Mobiiz se taise. */
export function justeUnArret(texte: string): boolean {
  const m = mots(texte);
  return m.length > 0 && m.every((x) => /^(?:attends?|attendez|stop|stoppe|pause|arretez?|chut|tais|toi|deux|une|seconde?s|minute|ok|euh|oh|he|mobiiz)$/.test(x)) && m.some((x) => /^(?:attends?|attendez|stop|stoppe|pause|arretez?|chut|tais)$/.test(x));
}

/**
 * L'artisan parle par-dessus Mobiiz : son micro dépasse le souffle, et nettement l'écho attendu (la voix de Mobiiz sur les 700
 * dernières millisecondes ; un haut-parleur de téléphone revient bien en dessous de la moitié).
 */
export const parleParDessus = (micro: number, mobiiz: number): boolean => micro > 0.03 && micro > mobiiz * 0.42;

/** Par-dessus sa voix, « stop » ou « attends » suffit, même mal transcrit autour (« Then you stop »), sauf si Mobiiz le disait. */
export function veutLeCouper(texte: string, lecture: string): boolean {
  const lus = new Set(mots(lecture));
  const m = mots(texte);
  return m.length <= 6 && m.some((x) => /^(?:stop|stoppe|attends?|attendez|arretez?|chut|pause)$/.test(x) && !lus.has(x));
}

/** Trop de mots pour si peu de voix : la transcription a recopié son indice sur un bruit (« Espagne 1er choix » sur une fin de « stop »). */
export const voixTropCourte = (texte: string, voixMs: number): boolean => mots(texte).join("").length * 32 > voixMs + 200;

/** La question donnée en indice à la transcription, recopiée derrière ses mots (« Mets-moi un écran. Combien de descentes ? ») : retirée. */
export const sansLIndice = (texte: string, question: string): string => {
  const net = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const indices = new Set((question.match(/[^.!?]+[.!?]+/g) ?? [question]).map(net).filter((x) => x.split(" ").length >= 3));
  if (!indices.size) return texte;
  const reste = (texte.match(/[^.!?]+[.!?]*/g) ?? [texte]).filter((x) => !indices.has(net(x))).join("").trim();
  return reste || texte;
};
