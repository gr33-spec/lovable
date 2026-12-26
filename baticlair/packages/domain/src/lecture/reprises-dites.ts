import { nombreEcrit, nombreLu } from "./nombres-dits.js";

/**
 * CE QUE L'ARTISAN DIT EN REPRENANT CE QU'IL VIENT DE DIRE (Greg, 20 décembre 2026 : « 6 mètres linéaires de gouttière, j'ai
 * autant de faîtage, et j'ai autant de gouttière de l'autre côté » ; « toi tu le comprends, est-ce que Mobiiz le comprend ? »).
 * Avant : « Autant de faîtage » devenait une ligne sans quantité, puis « Ton faîtage fait combien de mètres ? » ; « de l'autre
 * côté » se perdait. Le code réécrit la phrase AVANT tout rangement, sans IA :
 * - « autant de X », « la même chose de X », « pareil pour X », « idem pour X » : la dernière longueur dite (« 6 m de X ») ;
 * - « N m de X des deux côtés », « de chaque côté », « sur les deux pans » : 2 × N ;
 * - « de l'autre côté » : une mention de plus (elle s'additionne à la première, règle du 12 décembre 2026) ;
 * - « c'est pas 6 m, c'est 8 m », « pas 6 mais 8 » : la valeur d'avant est remplacée ;
 * - « je me suis trompé de chantier », « on recommence », « on reprend tout » : seul ce qui suit compte.
 * Rien n'est inventé : sans longueur dite avant, « autant » reste tel quel (la question se pose).
 */

const NOMBRE = String.raw`(\d+(?:[.,]\d+)?)`;
/** Une longueur (jamais une surface : « m² », « m2 », « mètres carrés » ne comptent pas). */
const UNITE_LIN = String.raw`(?:m[eè]tres?(?:\s+lin[ée]aires?)?|ml|m)(?![²2\p{L}])(?!\s+carr)`;
const LONGUEUR = new RegExp(String.raw`${NOMBRE}\s*${UNITE_LIN}`, "giu");

/**
 * « J'ai un chantier en membrane… ah non, je me suis planté, c'est un chantier en ardoise » (essai vocal de Greg, 26 décembre
 * 2026) : un AUTRE chantier, avec sa couverture, est annoncé juste après la reprise ; ce qui précède ne compte plus. Une simple
 * correction (« je me suis trompé, c'est du PVC », « le toit fait 60 m² ») n'efface rien.
 */
function apresLeChangementDeChantier(t: string): string {
  const re = /(?<!\p{L})(?:je\s+me\s+suis\s+(?:tromp|plant|gour)[ée]e?|je\s+me\s+trompe|c['’]?est\s+pas\s+[çc]a|(?:ah|euh)[\s,]+non|non[\s,]+(?:non|pardon|en\s+fait)|finalement)(?!\p{L})(?=[^\d]{0,60}?(?<!\p{L})(?:chantier|toit|toiture|couverture)\s+(?:en|d['’]|de\s+l['’]|de)\s*(?:ardoises?|tuiles?|zinc|bac|membrane|epdm|joint\s+debout|fibro\p{L}*|cuivre)(?!\p{L}))[\s,.:;!]*/giu;
  let fin = -1;
  for (const m of t.matchAll(re)) fin = m.index! + m[0].length;
  return fin >= 0 ? t.slice(fin) : t;
}

/** Ce qui précède « on recommence » ne compte plus. */
export function cequiSuitLeRecommencement(texte: string): string {
  const t = apresLeChangementDeChantier(texte);
  const re = /(?:je\s+me\s+suis\s+(?:tromp[ée]e?|plant[ée]e?|gour[ée]e?)\s+de\s+chantier|on\s+recommence|on\s+reprend\s+(?:tout|depuis\s+le\s+d[ée]but|à\s+z[ée]ro)|j'?efface\s+tout|oublie\s+(?:tout|ce\s+que\s+(?:je\s+)?(?:t'?ai|j'?ai)\s+dit))\b[\s,.:;!]*/giu;
  let fin = -1;
  for (const m of t.matchAll(re)) fin = m.index! + m[0].length;
  return fin >= 0 ? t.slice(fin) : t;
}

/** « c'est pas 6 m, c'est 8 m », « non pas 6 mais 8 » : la valeur d'avant devient la nouvelle. */
function lesCorrectionsDeValeur(t: string): string {
  const re = new RegExp(String.raw`[\s,.;]*(?:non\s*,?\s*)?(?:je\s+me\s+suis\s+tromp[ée]e?\s*,?\s*)?(?:c'?est\s+)?pas\s+${NOMBRE}\s*(${UNITE_LIN}|m²|m2)?\s*,?\s*(?:mais|c'?est|plut[oô]t)\s+${NOMBRE}\s*(${UNITE_LIN}|m²|m2)?`, "iu");
  let texte = t;
  for (let i = 0; i < 5; i++) {
    const m = re.exec(texte);
    if (!m) break;
    const [tout, ancien, , nouveau, unite] = m;
    const avant = texte.slice(0, m.index);
    const esc = ancien!.replace(/[.,]/g, "[.,]");
    const precedent = [...avant.matchAll(new RegExp(String.raw`(?<![\d.,])${esc}(?![\d])`, "g"))].pop();
    if (!precedent) {
      // Rien d'écrit avant (une phrase de la conversation) : la nouvelle valeur seule, la fiche chantier la range.
      texte = `${texte.slice(0, m.index)} ${nouveau}${unite ? ` ${unite}` : ""}${texte.slice(m.index + tout.length)}`;
      continue;
    }
    texte = avant.slice(0, precedent.index) + nouveau + avant.slice(precedent.index! + precedent[0].length) + texte.slice(m.index + tout.length);
  }
  return texte;
}

/** La dernière pièce nommée avant une mesure (« Gouttière zinc dév. 25, 12 m de chaque côté » : la gouttière). */
const dernierePiece = (avant: string) => [...avant.matchAll(/goutti[eè]res?|fa[iî]tages?|rives?|noues?|ar[eê]tiers?|solins?|bandes?|descentes?|couverture|toiture/giu)].pop()?.[0] ?? "";

/** Une gouttière sur deux côtés garde ses deux lignes (Greg, 24 décembre 2026 : une longueur de chute par côté). */
const DEUX_LIGNES = (dit: string) => (/goutti[eè]re/iu.test(dit) ? " sur 2 côtés" : "");

/** « 6 m de gouttière des deux côtés » : 12 m. */
function lesDeuxCotes(t: string): string {
  return t
    .split(/(?<=[,;.])|(?=\bet\b)/u)
    .map((morceau, i, tous) => {
      const deux = /\s*\b(?:des\s+deux\s+c[oô]t[ée]s|de\s+chaque\s+c[oô]t[ée]|sur\s+les\s+deux\s+pans|sur\s+chaque\s+pan|de\s+part\s+et\s+d'autre)(?!\p{L})(?:\s+(?:de\s+la\s+(?:maison|toiture)|du\s+(?:toit|b[âa]timent|pavillon|garage)))?(?!\p{L})/iu;
      if (!deux.test(morceau)) return morceau;
      const longueurs = [...morceau.matchAll(LONGUEUR)];
      if (longueurs.length !== 1) return morceau;
      const l = longueurs[0]!;
      return (morceau.slice(0, l.index) + `${nombreEcrit(nombreLu(l[1]!) * 2)} m` + morceau.slice(l.index! + l[0].length)).replace(deux, DEUX_LIGNES(dernierePiece(morceau) || dernierePiece(tous.slice(0, i).join(""))));
    })
    .join("");
}

/** « 16 mètres et autant de l'autre côté », « 7 m à droite, pareil à gauche » (sans nommer la pièce) : la même, deux fois. */
function autantSansNom(t: string): string {
  const re = /[\s,]*(?:\bet\s+)?\b(?:(?:tout\s+)?autant|la\s+m[eê]me\s+(?:chose|longueur)|pareil|idem)\s+(?:de\s+l'?autre(?:\s+c[oô]t[ée])?|sur\s+l'?autre\s+(?:pan|c[oô]t[ée])|[àa]\s+(?:gauche|droite)|en\s+face|derri[eè]re|devant)(?!\p{L})/iu;
  const m = re.exec(t);
  if (!m) return t;
  const avant = t.slice(0, m.index);
  const l = [...avant.matchAll(LONGUEUR)].pop();
  if (!l) return t;
  const debut = avant.slice(0, l.index);
  const suite = avant.slice(l.index! + l[0].length).replace(/\s+(?:[àa]\s+(?:gauche|droite)|d['’]un\s+c[oô]t[ée])\s*$/iu, "");
  // La pièce mesurée : juste après sa longueur (« 10 m de gouttière »), sinon juste avant (« gouttière zinc, 10 m »).
  const piece = /\p{L}{4,}/u.test(suite) ? suite : dernierePiece(debut);
  return `${debut}${nombreEcrit(nombreLu(l[1]!) * 2)} m${suite}${DEUX_LIGNES(piece)},${t.slice(m.index + m[0].length)}`.replace(/,\s*$/, "");
}

/** « autant de faîtage » : la dernière longueur dite avant. */
function lesAutant(t: string): string {
  const re = /\b(?:(?:j'?ai|il\s+y\s+a|y\s+a|il\s+me\s+faut|il\s+faut|mets?)\s+)?(?:(?:tout\s+)?autant|la\s+m[eê]me\s+(?:chose|longueur|quantit[ée])|pareil|idem)\s+(?:de\s+|d'|en\s+|pour\s+(?:les?\s+|la\s+|l')?)/giu;
  let sortie = "";
  let dernier = 0;
  for (const m of t.matchAll(re)) {
    const avant = sortie + t.slice(dernier, m.index);
    const l = [...avant.matchAll(LONGUEUR)].pop();
    sortie = avant + (l ? `${l[1]} m de ` : m[0]);
    dernier = m.index! + m[0].length;
  }
  return (sortie + t.slice(dernier))
    // « 6 m de gouttière de l'autre côté » : une mention à part entière, les mots « de l'autre côté » ne partent pas au négoce.
    .replace(/\s*\b(?:de\s+l'?autre\s+c[oô]t[ée]|sur\s+l'?autre\s+pan|en\s+face)(?!\p{L})/giu, "");
}

/**
 * « 10 m d'un côté et 6 m de l'autre », « 2 x 12 m », deux longueurs d'une gouttière (Greg, 24 décembre 2026) : la longueur
 * totale, et ses côtés dits à la suite (« 16 m sur 2 côtés (10 m et 6 m) »), que la fiche lit (`cotesDeLaGouttiere`).
 */
function lesCotesDeLaGouttiere(t: string): string {
  if (!/goutti[eè]re/iu.test(t)) return t;
  const M = String.raw`${NOMBRE}\s*${UNITE_LIN}`;
  const inegaux = new RegExp(String.raw`${M}\s+(?:d['’]un\s+c[oô]t[ée]|d['’]un\s+bord|devant|à\s+droite|côté\s+rue)\s*,?\s*(?:et\s+)?${M}\s+(?:de\s+l['’]autre(?:\s+(?:c[oô]t[ée]|bord))?|derri[eè]re|à\s+gauche|côté\s+(?:jardin|cour))(?!\p{L})`, "iu");
  const fois = new RegExp(String.raw`(?<![\d.,x×])([2-4])\s*(?:x|×|fois)\s*${M}`, "iu");
  return t.split(/(\n)/).map((ligne) => {
    if (!/goutti[eè]re/iu.test(ligne)) return ligne;
    return ligne
      .replace(inegaux, (_, a: string, b: string) => `${nombreEcrit(nombreLu(a) + nombreLu(b))} m sur 2 côtés${nombreLu(a) === nombreLu(b) ? "" : ` (${a} m et ${b} m)`}`)
      .replace(fois, (_, n: string, a: string) => `${nombreEcrit(Number(n) * nombreLu(a))} m sur ${n} côtés`);
  }).join("");
}

/** Les côtés d'une gouttière écrits par `reprisesDites` : leur nombre, le premier quand ils sont inégaux, et le texte sans eux. */
export function cotesDeLaGouttiere(texte: string): { texte: string; cotes: number; premier: string | null } | null {
  const re = /\s*sur\s+(?:les\s+)?(2|3|4|deux|trois|quatre)\s+c[oô]t[ée]s(?:\s*\((\d+(?:[.,]\d+)?) m et \d+(?:[.,]\d+)? m\))?/giu;
  let vu: { cotes: number; premier: string | null } | null = null;
  const sans = texte.split("\n").map((l) => (/goutti[eè]re/iu.test(l) ? l.replace(re, (_, n: string, a?: string) => {
    vu ??= { cotes: ({ deux: 2, trois: 3, quatre: 4 } as Record<string, number>)[n.toLowerCase()] ?? Number(n), premier: a?.replace(",", ".") ?? null };
    return "";
  }) : l)).join("\n");
  if (vu) return { texte: sans, ...(vu as { cotes: number; premier: string | null }) };
  // Deux longueurs de gouttière dites l'une après l'autre (« 10 m de gouttière et 6 m de gouttière ») : deux côtés.
  const mentions = [...texte.matchAll(new RegExp(String.raw`${NOMBRE}\s*${UNITE_LIN}\s+(?:de\s+)?goutti[eè]re`, "giu"))].map((m) => nombreLu(m[1]!));
  if (mentions.length === 2) return { texte, cotes: 2, premier: mentions[0] === mentions[1] ? null : String(mentions[0]) };
  return null;
}

/** « Réparation ardoise 30 ardoises 32x22… » : l'annonce, puis l'article. */
const REPARATION_DE = /^\s*(?:petite?\s+)?(?:r[ée]paration|d[ée]pannage)\s+(?:de\s+|d['’]\s*)?(?:ardoises?|tuiles?|couverture|toiture|toit)\s*,?\s+(?=\d)/iu;
/** « Petite réparation à Pontrieux 18 ardoises… » : le lieu, puis l'article (jamais « Petite réparation 18 ardoises »). */
const REPARATION_A = /^\s*(?:une?\s+)?(?:petite?\s+)?(?:r[ée]paration|d[ée]pannage)\s+[àa]\s+(\p{L}[\p{L}'’ -]*?)\s*,?\s+(?=\d)/iu;

/**
 * CE QUE L'ARTISAN RETIRE LUI-MÊME EN PARLANT (passe du 24 décembre 2026, L17, à la voix : « euh du zinc joint debout non pardon
 * de la tuile hp dix cent mètres carrés avec les liteaux ») : les quelques mots dits juste avant « non pardon », « pardon »,
 * « c'est pas vrai », « je me trompe », « enfin non » ne comptent plus ; seule la suite reste. Le morceau retiré s'arrête à
 * la fin de phrase ou à l'hésitation d'avant (« euh », « alors », « bon »), six mots au plus, et jamais un nombre (une mesure se
 * corrige par « pas 6 mais 8 », `lesCorrectionsDeValeur`). `strict` : seulement « non pardon », « non non », « non en fait »
 * (le rangement par le code) ; sinon tous les mots de reprise, depuis la virgule d'avant (le contrôle du texte de l'IA).
 */
export function sansCeQuiEstRepris(texte: string, strict = true): string {
  const marqueur = strict
    ? String.raw`non[\s,]+(?:pardon|non|en\s+fait|plut[oô]t|je\s+veux\s+dire)`
    : String.raw`(?:non[\s,]+)?(?:pardon|c['’ ]?est\s+pas\s+vrai|je\s+me\s+(?:suis\s+)?tromp\p{L}*|je\s+veux\s+dire)|(?:enfin|euh)[\s,]+non|non[\s,]+(?:non|en\s+fait|plut[oô]t)`;
  const limite = String.raw`(?<=[.;:!?\n])|\b(?:euh|heu|alors|bon|ben|bah|donc|voil[àa]|attends?)\b`;
  const re = strict
    ? new RegExp(String.raw`(?:${limite})((?:[\s]*[^\s.,;:!?\n\d]+){1,6}?)[\s,]+(?:${marqueur})(?![\p{L}])[\s,]*`, "giu")
    : new RegExp(String.raw`(?:^|(?<=,)|${limite})((?:[\s]*[^\s.,;:!?\n]+){1,8}?)[\s,]+(?:${marqueur})(?![\p{L}])[\s,]*`, "giu");
  let t = texte;
  for (let i = 0; i < 4; i++) {
    const suite = t.replace(re, (tout: string, retire: string) => (/\p{L}{3,}/u.test(retire) ? tout.slice(0, tout.indexOf(retire)) + " " : tout));
    if (suite === t) break;
    t = suite;
  }
  return t.replace(/[ \t]{2,}/g, " ");
}

export function reprisesDites(texte: string): string {
  return lesCotesDeLaGouttiere(lesDeuxCotes(lesAutant(autantSansNom(lesCorrectionsDeValeur(cequiSuitLeRecommencement(sansCeQuiEstRepris(texte).replace(REPARATION_A, "chantier à $1, ").replace(REPARATION_DE, "")))))));
}

/**
 * CHANGER DE SUJET (Greg, 20 décembre 2026 : « finalement, attends, on va plutôt parler de l'entourage de cheminée ») : ce
 * dont l'artisan veut parler, sans les mots qui l'annoncent ; `null` quand la phrase ne change pas de sujet.
 */
export function sujetAnnonce(phrase: string): string | null {
  const m = /^[\s,]*(?:(?:bon|ok|alors|finalement|en\s+fait|attends?|non|bref|pardon)[\s,!.]*)*(?:on\s+va\s+(?:plut[oô]t\s+|d'?abord\s+|maintenant\s+)?(?:parler|passer|partir)\s+(?:sur|à|au|aux|de|du|des|d')|parlons\s+(?:plut[oô]t\s+|d'?abord\s+)?(?:de|du|des|d')|je\s+(?:vais|voudrais)\s+(?:plut[oô]t\s+|d'?abord\s+)?te\s+parler\s+(?:de|du|des|d')|passons\s+(?:à|au|aux)|(?:et\s+)?maintenant\s+(?:on\s+fait\s+)?|il\s+y\s+a\s+aussi)\s*/iu.exec(phrase);
  if (!m) return null;
  const reste = phrase.slice(m[0].length).trim().replace(/^(?:la|le|les|l')\s*/i, "");
  return /\p{L}{3,}/u.test(reste) ? reste : null;
}
