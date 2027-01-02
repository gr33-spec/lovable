import { deuxCotesDits } from "../assistant/reponses-libres-numerotees.js";
import { nombreEcrit, nombreEnUnMot, nombreLu } from "./nombres-dits.js";

/**
 * LE TOIT DIT COMME À UN COLLÈGUE (Greg, 23 décembre 2026, à la voix : « le rampant fait 10 mètres de long et la longueur du
 * chantier fait 25 mètres. En haut j'ai un faîtage, à droite une rive, en bas une gouttière »). Avant : la surface n'était
 * pas tirée, « Longueur du chantier fait » devenait une ligne, et faîtage, rive et gouttière restaient sans longueur.
 *
 * Quand la dictée donne le RAMPANT et la LONGUEUR du toit (dans n'importe quel ordre, avec « fait », « de », « mesure »…), le
 * code en tire tout ce qui se calcule, sans IA et sans rien inventer :
 * - la surface = longueur × rampant × pans (1 pan si rien n'est dit) ;
 * - un faîtage nommé sans longueur = la longueur du toit ;
 * - une gouttière nommée sans longueur = la longueur, une par égout (« en bas » ou « un côté » : une ; deux pans : deux) ;
 * - une rive nommée sans longueur = le rampant, une par côté dit (« à droite » : une ; « de chaque côté », « deux rives » : deux).
 * Les longueurs dites l'emportent toujours. Les positions (« en haut », « à droite ») ne sont jamais des articles.
 * Sans rampant ou sans longueur : le texte ne change pas.
 */
const N = String.raw`(\d+(?:[.,]\d+)?)`;
const M = String.raw`\s*(?:m(?:[eè]tres?)?|ml)(?![\p{L}\d²])`;
const LIEN = String.raw`(?:\s+(?:qui\s+)?(?:fait|font|mesure|mesurent|est|sont|de|d'environ|environ|à|a|:|=|égal(?:e)?\s+à))*\s*`;

const RAMPANT = [
  new RegExp(String.raw`\b(?:le\s+|les\s+|un\s+)?rampants?(?:\s+du\s+(?:toit|pan|chantier))?${LIEN}${N}${M}(?:\s+de\s+long(?:ueur)?)?`, "iu"),
  new RegExp(String.raw`\b${N}${M}\s+de\s+rampants?\b`, "iu"),
];
const LONGUEUR = [
  new RegExp(String.raw`\b(?:la\s+|une\s+)?longueur(?:\s+(?:du|de\s+la|de\s+l['’])\s*(?:chantier|toit|toiture|pan|bâtiment|batiment|maison|façade|facade|couverture))?${LIEN}${N}${M}`, "iu"),
  new RegExp(String.raw`\b(?:le\s+)?(?:toit|pan|chantier|bâtiment|batiment|maison|toiture)${LIEN}${N}${M}\s+de\s+long(?:ueur)?\b`, "iu"),
];

const PANS = /\b(un|une|1|deux|2|trois|3|quatre|4)\s+pans?\b/iu;

const POSITION = String.raw`(?:en\s+haut|en\s+bas|au\s+(?:dessus|sommet)|à\s+droite|a\s+droite|à\s+gauche|a\s+gauche|de\s+chaque\s+c[ôo]t[ée]|des\s+deux\s+c[ôo]t[ée]s|d['’]un\s+(?:seul\s+)?c[ôo]t[ée]|sur\s+le\s+c[ôo]t[ée]|côté\s+\p{L}+)`;
const AMORCE = String.raw`(?:(?:et\s+)?(?:alors\s+)?(?:j['’]ai|il\s+y\s+a|y\s+a|on\s+a|avec|là)\s+)?`;
const DET = String.raw`(?:(?:un|une|le|la|les|des|deux|2|l['’])\s*)?`;

interface Bord { cle: "faitage" | "rive" | "gouttiere"; mot: string; libelle: string }
const BORDS: Bord[] = [
  { cle: "faitage", mot: String.raw`fa[iî]tages?`, libelle: "faîtage" },
  { cle: "rive", mot: String.raw`rives?`, libelle: "rive" },
  { cle: "gouttiere", mot: String.raw`goutti[eè]res?`, libelle: "gouttière" },
];

function trouver(texte: string, motifs: RegExp[]): { valeur: number; dit: string; brut: string } | null {
  for (const r of motifs) {
    const m = r.exec(texte);
    if (m) return { valeur: nombreLu(m[1]!), dit: m[1]!, brut: m[0] };
  }
  return null;
}

const COUVERTURE = /\b(?:couverture|toiture|toit|ardoises?|tuiles?|zinc|joint\s+debout|bacs?(?:\s+acier)?|fibro(?:s|-?ciment)?|lauzes?|chaume|cuivre|tasseaux)\b/iu;

/** Le petit reste d'une phrase dont on a retiré la mesure (« Le … et la … fait »), qui ne dit plus rien. */
const vide = (seg: string) => !/\p{L}{3,}/u.test(seg.replace(/\b(?:le|la|les|du|de|des|et|fait|font|mesure|j['’]ai|il|y|a|un|une|en|haut|bas|à|droite|gauche|alors|donc|puis|là|chantier|long|longueur|mètres?|de\s+long)\b/giu, ""));

/**
 * « Habillage de rive sur la partie faîtage », « bande de rive » (test réel de Greg, 26 décembre 2026 : « Habillage » seul, puis
 * 51 faîtières de tuile sur un toit en zinc) : le bord nommé DANS une pièce dit où elle va, ce n'est pas un faîtage ni une rive de
 * plus. Ces mots sont mis à l'abri (un signe invisible) le temps de lire les bords du toit.
 */
const PIECE_DE_BORD = /\b(?:habillages?|bandes?|planches?|bandeaux?|pattes?|crochets?|talons?|fonds?|naissances?|angles?|équerres?|equerres?|closoirs?|étriers?|supports?)\b(?:(?!\s+(?:et|avec|puis)\s)[^,;.\n])*/giu;
const ABRI = "\u2060";
export function toitDitCommeAUnCollegue(dit: string): string {
  const abrite = dit.replace(PIECE_DE_BORD, (p) => p.replace(/(fa|ri|gout)(?=[iî]tage|ves?\b|ti[eè]re)/giu, `$1${ABRI}`));
  return bordsDuToitDit(abrite).replaceAll(ABRI, "");
}

function bordsDuToitDit(texte: string): string {
  const rampant = trouver(texte, RAMPANT);
  if (!rampant || rampant.valeur <= 0) return texte;
  const longueur = trouver(texte.replace(rampant.brut, " "), LONGUEUR);
  if (!longueur || longueur.valeur <= 0) return texte;
  // Une surface déjà dite, ou un toit à croupes, arêtiers ou noues (pas un rectangle) : rien ne change.
  const auSol = surfaceAuSol(texte);
  if (/\d\s*(?:m²|m2|mètres?\s+carrés?)/iu.test(auSol ? auSol.reste : texte) || /\b(croupes?|ar[êe]tiers?|noues?)\b/iu.test(texte)) return texte;
  const p = PANS.exec(texte);
  const pans = p ? nombreEnUnMot(p[1]!) : 1;
  if (pans > 2) return texte;
  // Le rampant et la longueur retirés : les petits mots qui restent seuls entre deux signes (« Paimpol. et . ») partent.
  const nettoyer = (t: string) => t
    .replace(/(^|[.,;\n])[ \t]*(?:(?:et|puis|alors|donc|ensuite|là)[ \t]+)*(?:et|puis|alors|donc|ensuite|là)?[ \t]*(?=[.,;\n]|$)/giu, "$1")
    .replace(/([.,;])[ \t]*[.,;]+/g, "$1");
  let reste = nettoyer(texte.replace(rampant.brut, " ").replace(longueur.brut, " "));
  for (const b of BORDS) {
    const motMesure = new RegExp(String.raw`(?:\b${N}${M}[ \t]+(?:de[ \t]+)?${b.mot}\b|\b${b.mot}\b[^.,;\n\d]{0,30}\d)`, "iu");
    // « Rives bac acier, de chaque côté » : la matière du bord reste avec lui.
    const re = new RegExp(String.raw`(?:${POSITION}\s*,?\s*)?${AMORCE}${DET}${b.mot}\b(?<matiere>[ \t]+(?:en[ \t]+)?(?:bac[ \t]+acier|zinc|ardoises?|pvc|alu(?:minium)?|cuivre))?(?:\s*,?\s*(?:(?:une?|1)\s+)?${POSITION})?`, "giu");
    const vus = [...reste.matchAll(re)];
    // Un bord qui a déjà sa mesure (« gouttière … sur bandeau 13 m », « 1 rive 5,50 m ») : on n'y touche pas. Sa ligne (ou sa
    // phrase) porte une longueur, hors du rampant et de la longueur du toit déjà retirés.
    const sesLignes = vus.map((v) => reste.split(/\n|\.\s+(?=\p{Lu})/u).find((l) => l.includes(v[0])) ?? "");
    if (!vus.length || motMesure.test(texte) || sesLignes.some((l) => /(?<!dév\.?\s?|Ø\s?)\b\d+(?:[.,]\d+)?\s*(?:m|ml|mètres?)(?![\p{L}\d²])/u.test(l))) continue;
    const dit = vus.map((v) => v[0]).join(" ").toLowerCase();
    // « Rives zinc toutes faites de chaque côté » : le côté dit plus loin sur la ligne de ce seul bord compte aussi.
    const ligneDuBord = sesLignes.length === 1 && (sesLignes[0]!.match(/fa[iî]tage|rive|goutti[eè]re/giu) ?? []).length === 1 ? sesLignes[0]!.toLowerCase() : "";
    const deuxCotes = /chaque c[oô]t|(?:deux|2) c[oô]t/.test(ligneDuBord);
    let fois = 1;
    if (b.cle === "gouttiere") fois = deuxCotes || /chaque|deux c|2 c/.test(dit) || (pans === 2 && !/en bas|un seul|d['’]un c|c[ôo]t[ée]\s+\p{L}/u.test(dit)) ? 2 : 1;
    if (b.cle === "rive") fois = deuxCotes || /chaque|deux|2 |des rives|les rives|droite.*gauche|gauche.*droite/.test(dit) || vus.length >= 2 ? 2 : 1;
    // Une rive suit les deux pans du pignon quand deux pans sont dits.
    const longueurBord = (b.cle === "rive" ? rampant.valeur * pans : longueur.valeur) * fois;
    const matiere = vus.map((v) => v.groups?.matiere?.trim()).find(Boolean);
    const libelle = `${b.cle === "rive" && fois > 1 ? "rives" : b.libelle}${matiere ? ` ${matiere}` : ""}`;
    // La première mention devient la ligne mesurée, à sa place ; les suivantes (« à droite … et à gauche … ») sont retirées.
    vus.forEach((v, i) => { reste = reste.replace(v[0], i === 0 ? `\n${nombreEcrit(longueurBord)} m de ${libelle}${b.cle === "gouttiere" && fois > 1 ? " sur 2 côtés" : ""}\n` : " "); });
  }
  const surface = `${nombreEcrit(longueur.valeur * rampant.valeur * pans)} m²${p ? "" : ", 1 pan"}, rampant ${rampant.dit} m`;
  const morceaux = reste.split(/(?<=[.;](?=\s+\p{Lu}))|(?<=\n)|(?=\n)/u);
  const i = morceaux.findIndex((m) => COUVERTURE.test(m) && !/^\s*[\d,]+ m de (?:faîtage|rives?|gouttière)/u.test(m));
  // La surface se pose juste après les mots de la couverture (avant sa première virgule), jamais derrière un autre article.
  if (i >= 0) {
    const m = morceaux[i]!;
    const v = m.search(/,(?!\d)/);
    morceaux[i] = v >= 0 ? `${m.slice(0, v)}, ${surface}${m.slice(v)}` : m.replace(/[\s.;,]*$/u, (fin) => `, ${surface}${fin.includes("\n") ? "\n" : fin.trim()}`);
  }
  const lignes = morceaux.join("").split("\n").map((l) => l.replace(/\s{2,}/g, " ").replace(/\s+([,.;])/g, "$1").replace(/^[\s,.;]+|[\s,;]+$/g, "").replace(/(?:[\s,.;]+(?:et|puis|alors|donc|ensuite))+[\s,.;]*$/iu, "").trim());
  const gardees = lignes.flatMap((l) => l.split(/(?<=\.)\s+(?=\p{Lu})/u)).filter((l) => l && !vide(l));
  return (i >= 0 ? gardees : [`Couverture, ${surface}`, ...gardees]).join("\n");
}

/**
 * LA SURFACE AU SOL (Greg, 25 décembre 2026 : « Si l'artisan donne une surface au sol, Mobiiz lui demande la longueur du rampant,
 * jamais la pente ») : « 100 m² au sol », « emprise au sol de 100 m² », « 100 m² d'emprise ». Rend les m² et le texte sans eux ;
 * `null` quand rien n'est dit au sol. La surface du toit vient ensuite du rampant et de la longueur (fiche couverture).
 */
export function surfaceAuSol(texte: string): { m2: string; reste: string } | null {
  const M2 = String.raw`(\d+(?:[.,]\d+)?)\s*(?:m²|m2|m[eè]tres?\s+carr[ée]s?)`;
  const m =
    new RegExp(String.raw`(?:\s*,)?\s*(?:(?:de|environ|fait|font|avec)\s+)*${M2}\s*(?:de\s+surface\s+|d['’]emprise\s+)?(?:au\s+sol|d['’]emprise)(?![\p{L}])`, "iu").exec(texte) ??
    new RegExp(String.raw`(?:\s*,)?\s*(?:(?:la|une|avec|une)\s+)*(?:surface|emprise)\s+au\s+sol\s*(?:(?:est|de|fait|:|=|d['’]environ|environ)\s*)*${M2}`, "iu").exec(texte);
  if (!m) return null;
  const reste = `${texte.slice(0, m.index)}, ${texte.slice(m.index + m[0].length)}`.replace(/\s+,/g, ",").replace(/,(?:\s*,)+/g, ",").replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
  return { m2: m[1]!.replace(",", "."), reste };
}

/**
 * LE TOIT DIT PAR SA LONGUEUR ET SA LARGEUR (Greg, 20 décembre 2026, iPhone : « je t'ai donné la longueur et la largeur », puis
 * « Surface du toit ? » reposée) : « longueur 17 m, largeur 6,10 m », « 17 m de long et 6,10 m de large », « 17 m par 6,10 m »
 * donnent la surface (17 × 6,10 = 103,7 m²), jamais demandée. Sur un seul pan, la largeur est aussi le rampant. Seulement dans
 * une ligne qui parle du toit et qui ne dit pas déjà ses m² ; « 32 x 22 » (format) et « 3 x 6 m » (compte) ne comptent pas.
 */
export function surfaceParSesCotes(brute: string): string {
  // « Réfection ardoise 32×22, 2 pans de 60 m² » (Greg, 24 décembre 2026) : la surface de chaque pan, fois le nombre de pans
  // (avant : une ligne « Pans de 60 m² · 2 pièces », puis « Surface du toit ? »).
  const ligne = brute.replace(/\b(\d|deux|trois|quatre)\s+pans?\s+de\s+(\d+(?:[.,]\d+)?)\s*(?:m²|m2|mètres?\s+carrés?)(?:\s+chacun)?(?!\s*(?:en tout|au total|total))/iu, (_, p: string, m: string) => {
    const k = nombreEnUnMot(p) ?? Number(p);
    return `${String(Math.round(k * Number(m.replace(",", ".")) * 100) / 100).replace(".", ",")} m², ${k} pans`;
  });
  // Greg, 23 décembre 2026 (« les deux pans font 140 m² et la petite terrasse en zinc fait 3 m de rampant par 5 m de largeur ») :
  // une ligne qui dit déjà des m² peut dire une AUTRE surface par ses côtés, dans un autre morceau (après une virgule ou « et ») :
  // chaque morceau sans m² qui nomme un toit ou un matériau se lit à part.
  if (/\d\s*(?:m²|m2|mètres?\s+carrés?)/i.test(ligne) && /,\s|\s+et\s+/i.test(ligne)) {
    const morceaux = ligne.split(/(,\s+|\s+et\s+)/i);
    // La surface se colle à son morceau (« petite terrasse en zinc 15 m² ») : une virgule en ferait un morceau à part.
    if (morceaux.length > 1) return morceaux.map((m, i) => (i % 2 === 0 && !/\d\s*(?:m²|m2|mètres?\s+carrés?)/i.test(m) ? surfaceDUnMorceau(m).replace(/,\s*(\d+(?:,\d+)?\s*m²)/, " $1") : m)).join("");
  }
  return surfaceDUnMorceau(ligne);
}

function surfaceDUnMorceau(ligne: string): string {
  if (/\d\s*(?:m²|m2|mètres?\s+carrés?)/i.test(ligne) || !/\b(?:couverture|toiture|toit|pans?|joint\s+debout|ardoises?|tuiles?|bacs?|zinc)\b/i.test(ligne)) return ligne;
  const c = deuxCotesDits(ligne, { dicte: true });
  if (!c) return ligne;
  const unPan = /\b(?:un|1|seul)\s+pan\b|\bmonopente\b/i.test(ligne) && !/\brampant/i.test(ligne);
  const fr = (v: number) => String(v).replace(".", ",");
  // « …, toit de 17 m de long… » : le mot « toit » seul n'est pas un article, la surface va à l'ouvrage dit avant lui.
  const avant = /\p{L}{3,}.*[,]\s*(?:un\s+|le\s+|du\s+|mon\s+)?(?:toit|toiture)(?:\s+(?:de|fait|qui fait))?\s*$/iu.test(c.avant) ? c.avant.replace(/[\s,]*(?:un\s+|le\s+|du\s+|mon\s+)?(?:toit|toiture)(?:\s+(?:de|fait|qui fait))?\s*$/iu, "") : c.avant;
  // « 2 pans de 17 m par 6 m » : la surface d'un pan fois le nombre de pans.
  // « deux pans, longueur 8 m, largeur 6 m » (passe du 24 décembre 2026, L05 : « 2 pans 8 par 6 » remis au propre ainsi, puis
  // UN pan compté, 2 158 ardoises au lieu de 4 164) : les pans dits juste avant les deux côtés valent aussi, avec ou sans « de ».
  const pans = /\b(\d|un seul|un|deux|trois|quatre)\s+pans?\s*,?\s*(?:de\s+)?(?:(?:la\s+|de\s+)?long(?:ueur)?\s*)?$/iu.exec(c.avant)?.[1];
  const fois = pans ? (/^un seul$/i.test(pans) ? 1 : nombreEnUnMot(pans)) : 1;
  // « deux pans de 12 m par 6 m de rampant » (Greg, 22 décembre 2026) : les mots de la mesure ne restent jamais dans la ligne
  // (avant : « …, deux pans de, 144 m² de rampant », puis une ligne « Pans » et une ligne « Rampant » chez le négoce) ; le
  // nombre de pans et le rampant dit deviennent des données.
  const sansPans = avant.replace(/[\s,]*\b(?:\d|un seul|un|deux|trois|quatre)\s+pans?\s*,?\s*(?:de\s+)?(?:(?:la\s+|de\s+)?long(?:ueur)?\s*)?$/iu, "");
  const rampantDit = /^\s*(?:m(?:[eè]tres?)?\s+)?de\s+rampants?\b/iu.test(c.apres);
  const apres = c.apres.replace(/^\s*(?:de\s+rampants?|de\s+long(?:ueur)?|de\s+large(?:ur)?)\b/iu, "");
  // « 3 m de rampant par 5 m de largeur » : le rampant nommé, où qu'il soit.
  const rampantNomme = (/(\d+(?:[.,]\d+)?)\s*m(?:[eè]tres?)?\s+de\s+rampants?\b/iu.exec(ligne) ?? /\brampants?\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*m/iu.exec(ligne))?.[1];
  const rampant = rampantNomme ? rampantNomme.replace(".", ",") : unPan || rampantDit ? fr(c.b) : null;
  const donnees = [pans ? (fois === 1 ? "un seul pan" : `${fois} pans`) : "", rampant ? `rampant ${rampant} m` : ""].filter(Boolean).map((d) => `, ${d}`).join("");
  return `${sansPans.replace(/[\s,]*$/, "")}, ${fr(Math.round(c.produit * fois * 100) / 100)} m²${donnees}${apres.replace(/^\s*/, " ")}`.replace(/\s{2,}/g, " ").replace(/\s+,/g, ",").trim();
}

/**
 * LES PANS DITS AVEC LEURS DIMENSIONS (Greg, 24 décembre 2026 : la fiche tient « pans (longueur, rampant, surface) »). Sur un
 * pan, « 8 par 6 » = 8 m de long par 6 m de rampant. Lus ici, avec les mots du couvreur :
 *  - « deux pans de 10 par 6 », « 2 pans 8 par 6 », « deux pans de 10 mètres de long par 5 de rampant », « deux pans, longueur
 *    10 m, rampant 5 m » : N pans égaux ;
 *  - « un pan de 8 par 5 et un de 10 par 5 » : un pan par mesure ;
 *  - « pan nord 10 m de long, rampant 6 », « le pan côté rue fait 8 par 5 » : un pan nommé ;
 *  - « 2 pans de 60 m² » : N pans par leur surface.
 * Rend les pans, et le texte remis dans la forme que la dictée range déjà (« 2 pans, longueur 10 m, rampant 5 m », ou la
 * surface : « 90 m², 2 pans, rampant 5 m ») : la surface, le rampant et les bords se tirent ensuite comme avant. Un format
 * (« ardoise 32 22 ») n'est jamais un pan : il faut le mot « pan » juste avant les deux mesures.
 */
export function lesPansDits(texte: string): { texte: string; pans: PanDit[]; parties: PanDit[] } {
  const NB = String.raw`(\d|un\s+seul|un|une|deux|trois|quatre)`;
  const V = String.raw`(\d+(?:[.,]\d+)?)`;
  const U = String.raw`(?:\s*(?:m[eè]tres?|ml|m)(?![\p{L}\d²]))?`;
  const LONG = String.raw`(?:\s+de\s+long(?:ueur)?)?`;
  const RAMP = String.raw`(?:\s+de\s+(?:rampants?|large(?:ur)?))?`;
  const PAR = String.raw`\s*(?:par|sur|x|×)\s*`;
  const DEUX = `${V}${U}${LONG}${PAR}${V}${U}${RAMP}`;
  const NOM = String.raw`(nord|sud|est|ouest|avant|arri[eè]re|droit|gauche|principal|c[ôo]t[ée]\s+(?!de\b)\p{L}+|sur\s+(?:rue|jardin|cour)|\d)`;
  const fr = (x: number) => String(Math.round(x * 100) / 100).replace(".", ",");
  const nb = (t: string) => (/^un/i.test(t) ? 1 : nombreEnUnMot(t.toLowerCase()));
  const sense = (a: number, b: number) => a > 0 && b > 0 && a <= 100 && b <= 40;
  const pans: PanDit[] = [];
  let reste = texte;
  const ecrire = (liste: readonly PanDit[], compte: boolean, dit?: string): string => {
    pans.push(...liste);
    const egaux = liste.every((p) => p.longueur === liste[0]!.longueur && p.largeur === liste[0]!.largeur);
    if (compte && egaux && liste[0]!.longueur && liste[0]!.largeur) return `${dit ?? (liste.length === 1 ? "1 pan" : `${liste.length} pans`)}, longueur ${fr(liste[0]!.longueur)} m, rampant ${fr(liste[0]!.largeur)} m`;
    const complets = liste.every((p) => p.longueur && p.largeur);
    const rampant = liste.every((p) => p.largeur && p.largeur === liste[0]!.largeur) ? `, rampant ${fr(liste[0]!.largeur!)} m` : "";
    if (!complets) return `${compte && liste.length > 1 ? `${liste.length} pans` : ""}${rampant}`.replace(/^, /, "");
    return `${fr(liste.reduce((s, p) => s + p.longueur! * p.largeur!, 0))} m²${compte && liste.length > 1 ? `, ${liste.length} pans` : ""}${rampant}`;
  };

  // « un pan de 8 par 5 et un de 10 par 5 » : un pan par mesure.
  const UN = String.raw`(?:un|1|l['’]autre|un\s+autre|le\s+(?:premier|second|deuxi[eè]me))(?:\s+pan)?\s*(?:de\s+|fait\s+|à\s+)?${DEUX}`;
  const liste = new RegExp(String.raw`\b(?:un|1)\s+pan\s*(?:de\s+|fait\s+)?${DEUX}((?:\s*(?:,|et|puis|plus|\+)\s*(?:et\s+)?${UN})+)`, "iu").exec(reste);
  if (liste) {
    const tous = [...liste[0].matchAll(new RegExp(DEUX, "giu"))].map((m) => ({ longueur: nombreLu(m[1]!), largeur: nombreLu(m[2]!) }));
    if (tous.length >= 2 && tous.every((p) => sense(p.longueur, p.largeur))) reste = reste.replace(liste[0], ecrire(tous, true));
  }
  // « pan nord 10 m de long, rampant 6 », « le pan sud fait 8 par 5 » : des pans nommés.
  const nomme = new RegExp(String.raw`\b(?:le\s+|un\s+)?pan\s+${NOM}\s*(?:[:,]|fait|mesure|de|est\s+de)?\s*${V}${U}${LONG}(?:(?:${PAR}|\s*,?\s*(?:et\s+)?(?:un\s+|le\s+)?rampants?\s*(?:de\s+|fait\s+)?)${V}${U}${RAMP}|\s*,?\s*(?:et\s+)?${V}${U}\s+de\s+rampants?)?`, "giu");
  const nommes = [...reste.matchAll(nomme)].flatMap((m) => {
    const largeur = m[3] ?? m[4];
    const p: PanDit = { nom: m[1]!.toLowerCase().replace(/\s+/g, " "), longueur: nombreLu(m[2]!), ...(largeur ? { largeur: nombreLu(largeur) } : {}) };
    return p.longueur! > 0 && p.longueur! <= 100 && (!p.largeur || sense(p.longueur!, p.largeur)) ? [{ brut: m[0], p }] : [];
  });
  if (nommes.length && pans.length === 0) {
    nommes.forEach(({ brut }, i) => { reste = reste.replace(brut, i === 0 ? "\u0000" : " "); });
    reste = reste.replace("\u0000", ecrire(nommes.map((x) => x.p), nommes.length > 1)).replace(/\s+(?:et|,)\s*(?=,|$)/giu, "");
  }
  if (pans.length === 0) {
    // « deux pans de 10 par 6 », « 2 pans 8 par 6 », « deux pans de 10 mètres de long par 5 de rampant ».
    const egaux = new RegExp(String.raw`\b${NB}\s+pans?\s*,?\s*(?:(?:de|font|qui\s+font|faisant|chacun)\s+)*${DEUX}(?:\s+chacun)?`, "iu").exec(reste);
    // « deux pans, longueur 10 m, rampant 5 m » (la remise au propre), dans un ordre ou dans l'autre.
    const propre = egaux ? null : new RegExp(String.raw`\b${NB}\s+pans?\s*,?\s*(?:de\s+)?(?:(?:la\s+)?longueur\s*(?:de\s+)?${V}${U}\s*,?\s*(?:et\s+)?(?:le\s+)?(?:rampant|largeur)\s*(?:de\s+)?${V}${U}|(?:le\s+)?rampant\s*(?:de\s+)?${V}${U}\s*,?\s*(?:et\s+)?(?:la\s+)?longueur\s*(?:de\s+)?${V}${U})`, "iu").exec(reste);
    const m = egaux ?? propre;
    if (m) {
      const k = nb(m[1]!);
      const [longueur, largeur] = egaux || m[2] ? [nombreLu(m[2]!), nombreLu(m[3]!)] : [nombreLu(m[5]!), nombreLu(m[4]!)];
      if (k >= 1 && k <= 4 && sense(longueur, largeur)) reste = reste.replace(m[0], ecrire(Array.from({ length: k }, () => ({ longueur, largeur })), true, /^\s*\S+(?:\s+seul)?\s+pans?/iu.exec(m[0])?.[0].trim()));
    }
  }
  if (pans.length === 0) {
    // « 2 pans de 60 m² » : la surface de chaque pan (le texte ne change pas : la dictée en tire déjà la surface du toit).
    const surfaces = new RegExp(String.raw`\b${NB}\s+pans?\s+de\s+${V}\s*(?:m²|m2|m[eè]tres?\s+carr[ée]s?)(?:\s+chacun)?(?!\s*(?:en tout|au total|total))`, "iu").exec(reste);
    const k = surfaces ? nb(surfaces[1]!) : 0;
    if (surfaces && k >= 1 && k <= 4) pans.push(...Array.from({ length: k }, () => ({ surface: nombreLu(surfaces[2]!) })));
  }
  const propre = reste.replace(/\s{2,}/g, " ").replace(/\s+,/g, ",").replace(/,\s*,/g, ",").trim();
  return { texte: pans.length ? propre : texte, pans, parties: pans };
}

/** Un pan tel que dit : son nom, sa longueur (à l'égout), son rampant (`largeur`), ou sa surface. */
export interface PanDit {
  nom?: string | null;
  longueur?: number | null;
  largeur?: number | null;
  surface?: number | null;
}

/** Les bords dont la longueur a été tirée du toit à la dictée (faîtage, rives, gouttière) : ils suivent les pans corrigés. */
export const BORDS_DU_TOIT = "toit:bords";
interface BordTire { ref: string; bord: "faitage" | "rive" | "gouttiere"; fois: number }

/**
 * CE QUE LA DICTÉE A TIRÉ DU TOIT (« en haut un faîtage, à droite une rive, en bas une gouttière » : 25 m de faîtage, 10 m de
 * rive) est noté avec son multiple (une rive = 1 × le rampant ; deux gouttières = 2 × la longueur), pour que ces longueurs
 * suivent quand l'artisan corrige un pan (Greg, 24 décembre 2026). Une longueur DITE par l'artisan n'est jamais notée ici.
 */
export function bordsTiresDuToit(avant: string, apres: string, lignes: readonly { ref: string; designation: string; quantite: string | null }[]): string | null {
  if (avant === apres) return null;
  const rampant = trouver(avant, RAMPANT);
  const longueur = rampant ? trouver(avant.replace(rampant.brut, " "), LONGUEUR) : null;
  if (!rampant || !longueur) return null;
  const pris = new Set<string>();
  const bords: BordTire[] = [];
  for (const l of apres.split("\n").slice(1)) {
    const m = /^([\d,]+) m de (faîtage|rives?|gouttière)/u.exec(l.trim());
    if (!m) continue;
    const bord = m[2]!.startsWith("fa") ? "faitage" : m[2]!.startsWith("rive") ? "rive" : "gouttiere";
    const q = nombreLu(m[1]!);
    const re = bord === "faitage" ? /fa[iî]tage/i : bord === "rive" ? /rives?/i : /goutti[eè]re/i;
    const ligne = lignes.find((x) => !pris.has(x.ref) && re.test(x.designation) && x.quantite !== null && Math.abs(nombreLu(x.quantite) - q) < 0.005);
    const base = bord === "rive" ? rampant.valeur : longueur.valeur;
    if (!ligne || base <= 0) continue;
    pris.add(ligne.ref);
    bords.push({ ref: ligne.ref, bord, fois: Math.round((q / base) * 1000) / 1000 });
  }
  return bords.length ? JSON.stringify(bords) : null;
}

/** Les bords tirés du toit, recalculés d'après les pans de la fiche : la longueur commune, le rampant commun, ou la somme des égouts. */
export function lesBordsQuiSuivent(note: unknown, pans: readonly { longueur: string | null; largeur: string | null }[]): { element: string; quantite: string }[] {
  if (typeof note !== "string" || pans.length === 0) return [];
  let bords: BordTire[];
  try {
    bords = JSON.parse(note) as BordTire[];
  } catch {
    return [];
  }
  if (!Array.isArray(bords)) return [];
  const commun = (d: "longueur" | "largeur") => (pans.every((p) => p[d] !== null && Number(p[d]) === Number(pans[0]![d])) ? Number(pans[0]![d]) : null);
  const [longueur, rampant] = [commun("longueur"), commun("largeur")];
  const somme = pans.every((p) => p.longueur !== null) ? pans.reduce((s, p) => s + Number(p.longueur), 0) : null;
  return bords.flatMap((b) => {
    const q = b.bord === "rive" ? (rampant ? b.fois * rampant : null) : longueur ? b.fois * longueur : b.bord === "gouttiere" && somme && b.fois === pans.length ? somme : null;
    return q && typeof b.ref === "string" ? [{ element: b.ref, quantite: String(Math.round(q * 100) / 100) }] : [];
  });
}
