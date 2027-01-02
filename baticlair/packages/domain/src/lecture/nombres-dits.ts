/**
 * LES NOMBRES DITS EN LETTRES (passe de lancement, 24 décembre 2026 : « dix-huit ardoises », « deux mètres cinquante »,
 * « 5 mètres 50 de rampant », « neuf mètres de gouttière ») : la dictée de l'iPhone les écrit tantôt en chiffres, tantôt en
 * lettres. Un seul endroit les met en chiffres, avant toute lecture ; avant, chaque lecteur connaissait ses quelques mots, et
 * « dix mètres de rive » perdait sa longueur ou « 5 mètres 50 » devenait 5 m.
 * « un », « une » et « neuf » tout seuls ne sont jamais convertis (« un toit », « un liteau neuf ») ; « neuf mètres », si.
 */
const PETITS: Record<string, number> = { zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16 };
const DIZAINES: Record<string, number> = { vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
/** Un nombre dit en un mot (« deux », « Vingt ») ou écrit en chiffres (« 12 ») ; NaN sinon. Le seul endroit qui connaît ces mots. */
const EN_UN_MOT: Record<string, number> = { ...PETITS, ...DIZAINES, cent: 100 };
export const nombreEnUnMot = (mot: string): number => EN_UN_MOT[mot.toLowerCase()] ?? Number(mot);

/** « 5,50 » → 5.5. */
export const nombreLu = (t: string): number => Number(t.replace(",", "."));
/** 5.5 → « 5,5 », au centième. */
export const nombreEcrit = (n: number): string => String(Math.round(n * 100) / 100).replace(".", ",");
/** « 1 200,5 » → « 1200.5 », le texte qu'attend le moteur. */
export const nombrePourLeMoteur = (t: string): string => t.replace(",", ".").replace(/\s/g, "");

const MOT = [...Object.keys(PETITS), ...Object.keys(DIZAINES), "cent", "cents", "mille"].sort((a, b) => b.length - a.length).join("|");
const SUITE = new RegExp(String.raw`(?<![\p{L}\d])(?:${MOT})(?:(?:[\s-]+et)?[\s-]+(?:${MOT}))*(?![\p{L}])`, "giu");
const METRE = String.raw`(?:m[eè]tres?|m|ml)`;
const UNITE = new RegExp(String.raw`^\s*(?:${METRE}|m²|m2|cm|mm|centim[eè]tres?|millim[eè]tres?)(?![\p{L}])`, "iu");

/** Tous les nombres que peut dire un texte en lettres (« trente vingt » : 30, 20 et 50) : pour vérifier, jamais pour lire. */
export function nombresPossibles(texte: string): number[] {
  return [...texte.toLowerCase().matchAll(SUITE)].flatMap((m) => {
    const mots = m[0].split(/[\s-]+/).filter(Boolean);
    return mots.flatMap((_, i) => mots.slice(i).map((_x, j) => valeur(mots.slice(i, i + j + 1))).filter((v): v is number => v !== null));
  });
}

/** La valeur d'une suite de mots (« cent vingt-cinq » → 125), ou null quand elle n'en fait pas un seul nombre (« trente vingt »). */
function valeur(mots: string[]): number | null {
  let total = 0;
  let courant = 0;
  let dernier = Infinity;
  for (const m of mots) {
    if (m === "et") continue;
    if (m === "mille") {
      total += (courant || 1) * 1000;
      courant = 0;
      dernier = 1000;
      continue;
    }
    if (m === "cent" || m === "cents") {
      if (courant > 9) return null;
      courant = (courant || 1) * 100;
      dernier = 100;
      continue;
    }
    if (DIZAINES[m] !== undefined) {
      // « quatre-vingts » : 4 × 20.
      if (DIZAINES[m] === 20 && courant % 100 === 4 && dernier === 4) courant += 76;
      else if (dernier <= 60) return null;
      else courant += DIZAINES[m]!;
      dernier = DIZAINES[m] === 20 && courant % 100 === 80 ? 60 : DIZAINES[m]!;
      continue;
    }
    const v = PETITS[m]!;
    // « soixante-douze », « quatre-vingt-dix » ; « vingt-trois » ; jamais « deux trois » ni « trente douze ».
    if (dernier < 20 || (v >= 10 && dernier < 100 && dernier !== 60 && !(dernier === 10))) return null;
    if (dernier === 10 && v > 9) return null;
    courant += v;
    dernier = v === 10 ? 20 : v;
  }
  return total + courant;
}

export function nombresDits(texte: string): string {
  const enChiffres = lettresEnChiffres(texte)
    // « un mètre quatre-vingts », « un mètre et demi » (passe avant lancement, 1er janvier 2027) : « un » seul reste en lettres partout
    // ailleurs (« un toit »), mais devant « mètre » suivi de centimètres ou de « et demi », c'est une mesure.
    .replace(/(?<![\p{L}\d])une?(?=\s+m[eè]tres?\s+(?:\d{2}(?!\d)|et\s+demie?(?![\p{L}])))/giu, "1")
    // « deux mètres et demi », « 8 m et demi » → 2,5 m ; « 2 et demi » → 2,5 (jamais « un rouleau et demi » : il faut un chiffre).
    .replace(/(?<![\d,.])(\d+)\s*(m[eè]tres?|m|ml)\s+et\s+demie?(?![\p{L}])/giu, "$1,5 m")
    .replace(/(?<![\d,.])(\d+)\s+et\s+demie?(?![\p{L}])/giu, "$1,5")
    // « zéro 65 », « 0 virgule 65 », « 5 virgule 5 » : la décimale du comptoir.
    .replace(/(?<![\p{L}\d])(?:z[ée]ro|0)(?:\s+virgule)?\s+(\d{2})(?!\d|[.,]\d)/giu, "0,$1")
    // « 065 » : la transcription de « zéro soixante-cinq » (26 décembre 2026), jamais 65 mm.
    .replace(/(?<![\d,.+])0(\d{2})(?![\d]|[.,]\d| \d{2})/gu, "0,$1")
    .replace(/(?<![\d,.])(\d+)\s+virgule\s+(\d+)/giu, "$1,$2");
  // « Gouttière zinc 12 m + 2 descentes » : le « + » sépare deux articles (jamais une addition de mesures, « 60 m² + 40 m² »).
  const enPlus = enChiffres.replace(/(?<=[\p{L}²])\s+\+\s+(?=[\p{L}\d])(?!\d[\d.,]*\s*(?:m|m²|m2|ml)(?![\p{L}\d]))/gu, ", ");
  // « 5 mètres 50 », « 2 m 50 » : des centimètres, quand rien ne compte ensuite (jamais « 10 mètres 12 crochets »).
  return enPlus.replace(CENTIMETRES, "$1,$2 m");
}

const CENTIMETRES = new RegExp(String.raw`(?<![\d,.])(\d+)\s*${METRE}\s+(\d{2})(?=\s*(?:$|[.,;](?!\d)|(?:de|d['’]|et|par|sur|à|en|avec|chacune?s?|pour|puis|sous|qui|le|la|les)(?![\p{L}])))`, "giu");

function lettresEnChiffres(texte: string): string {
  return texte.replace(SUITE, (dit: string, ...reste: unknown[]) => {
    const i = reste[reste.length - 2] as number;
    const apres = texte.slice(i + dit.length);
    const mots = dit.toLowerCase().split(/[\s-]+/).filter(Boolean);
    const v = valeur(mots);
    if (v === null) {
      // « gouttière de vingt-cinq douze mètres » : le développé, puis la longueur (passe du 24 décembre 2026). Seulement devant une
      // unité : « trente vingt » reste un format.
      if (!UNITE.test(apres)) return dit;
      for (let k = mots.length - 1; k > 0; k -= 1) {
        const [a, b] = [valeur(mots.slice(0, k)), valeur(mots.slice(k))];
        if (a !== null && b !== null && a > 1 && b > 0) return `${a}, ${b}`;
      }
      return dit;
    }
    // Un petit nombre seul reste en lettres (« deux descentes » se lit déjà), sauf devant une unité ou après « mètres ».
    const avantMetre = new RegExp(String.raw`${METRE}\s+$`, "iu").test(texte.slice(0, i));
    if (mots.length === 1 && (v <= 1 || (v <= 6 && !UNITE.test(apres)) || (v === 9 && !UNITE.test(apres)) || (avantMetre && v < 10 && !UNITE.test(apres)))) return dit;
    return String(v);
  });
}
