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

export function toitDitCommeAUnCollegue(texte: string): string {
  const rampant = trouver(texte, RAMPANT);
  if (!rampant || rampant.valeur <= 0) return texte;
  const longueur = trouver(texte.replace(rampant.brut, " "), LONGUEUR);
  if (!longueur || longueur.valeur <= 0) return texte;
  // Une surface déjà dite, ou un toit à croupes, arêtiers ou noues (pas un rectangle) : rien ne change.
  if (/\d\s*(?:m²|m2|mètres?\s+carrés?)/iu.test(texte) || /\b(croupes?|ar[êe]tiers?|noues?)\b/iu.test(texte)) return texte;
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
