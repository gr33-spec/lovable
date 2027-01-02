import { articleDuMetier, articlesAPart, estUnAccessoireDuMetier, estUnMotDuMetier, motsMalEntendus, pieceOuDejaCompte } from "./mots-du-metier.js";
import { nombreEcrit, nombreEnUnMot, nombreLu, nombresDits } from "./nombres-dits.js";
import { cequiSuitLeRecommencement, reprisesDites } from "./reprises-dites.js";
import { surfaceParSesCotes, toitDitCommeAUnCollegue } from "./toit-dit.js";
import type { Referential } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { LectureDevis, LectureLigne } from "./lecture.js";
import { cleDeSon, corrigerTexte, vocabulaireDuMetier, type Doute } from "./orthographe.js";
import { sansAccent } from "./sans-accent.js";
import { donneesEcrites, ouvrageNomme, ouvragePorte } from "./par-le-code.js";
import { VOCABULAIRE_COUVREUR } from "../referential/vocabulaire-couvreur.js";
import { baseDuMetier, zoneDeLaCommune } from "../referential/base/index.js";
import { famillesDuConcept, mentionsDuPoste } from "../lexique/lexique.js";
import { donneesDeLaFiche, ficheDeCalcul, ouvrageDeLaFiche } from "../referential/fiches/index.js";
import { pointDuTexte } from "./electricite.js";

/**
 * LE QUANTITATIF À LA VOIX (Greg, 28 novembre 2026, test réel sur iPhone : « je dois environ 50 m² d'ardoise 32x22, j'ai une
 * gouttière bandeau avec les crochets, gouttière bandeau de 25, et je dois prévoir également deux chatières ») :
 * 1. la dictée recopie des sons (« châtia » pour « chatière ») : le texte est remis au propre avec les mots DU MÉTIER, comme
 *    les fautes d'un devis ; un vrai doute devient des boutons (« chatière », « châssis », Autre), jamais « tu veux dire quoi ? » ;
 * 2. on n'envoie JAMAIS des m² à un fournisseur : la dictée devient des lignes, rangées comme celles d'un devis, et passe par
 *    le moteur (questions, calcul, suggestions, liste), exactement comme un devis ;
 * 3. jamais une caractéristique inventée : chaque ligne garde les mots de l'artisan, ce qui manque se demande.
 * Le code seul, sans IA, sans coût.
 */

/**
 * Les mots courants d'une phrase dite, et les matériaux courants des autres métiers (« sacs de colle ») : jamais pris pour un
 * mot du métier mal entendu (« collier »).
 */
const MOTS_COURANTS = new Set(
  "faite faites chaque gauche droite cote cotes alors aussi scelle scelles scellee scellees scellement ventile ventilee ventiles neuve neufs neuves refaire refait autre autres avec avoir beaucoup bien cela cette ceux chaque chez combien comme dans deja deux donc dois doit elle encore entre environ etre faire faut leur mais meme metre metres moins nous notre pour pourquoi prevoir puis quand quelque sans selon tout toute toutes tous tres trois quatre cinq vingt cent mille voila vous ensuite egalement voudrais aimerais fasses faire fais coup demi devis commune pente donc voila bonjour merci besoin chantier maison toiture toit cote cotes chacun chacune ajoute ajoutes ajouter rajoute rajouter enleve enlever retire retirer mets mettre change changer remplace remplacer finalement plutot pardon veux veut colle colles sable ciment chaux parler parlons parle passer passons attends plutot".split(" "),
);

/** Le nombre de lettres à changer pour passer d'une clé de son à l'autre (Levenshtein). */
function ecart(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length]![b.length]!;
}

export interface DicteeAuPropre {
  /** Le texte remis au propre, montré dans la bulle (corrigeable avant l'envoi). */
  texte: string;
  /** Les vrais doutes : des boutons. */
  doutes: Doute[];
}

/** Les nombres d'un format d'ardoise dits en lettres (« quarante quarante » = 40x40 ; point 12 du 13 décembre 2026). */
const DIZAINES: Record<string, number> = { vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60 };
const UNITES_DITES: Record<string, number> = { un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9 };
const NOMBRE_EN_LETTRES: Record<string, number> = Object.fromEntries(
  Object.entries(DIZAINES).flatMap(([d, n]) => [[d, n] as const, ...Object.entries(UNITES_DITES).map(([u, m]) => [`${d} ${u === "un" ? "et un" : u}`, n + m] as const), ...Object.entries(UNITES_DITES).map(([u, m]) => [`${d} ${u}`, n + m] as const)]),
);
const UN_NOMBRE = `(?:${Object.keys(DIZAINES).join("|")})(?:[\\s-]+(?:et[\\s-]+un|${Object.keys(UNITES_DITES).join("|")}))?`;
const FORMAT_EN_LETTRES = new RegExp(`\\b(${UN_NOMBRE})(?:\\s+(?:x|par|fois|sur)\\s+|[\\s-]+)(${UN_NOMBRE})\\b`, "giu");

/**
 * La dictée remise au propre. D'abord les fautes « d'écriture » (comme un devis : même son, écrit autrement) ; puis les mots
 * que la dictée a mal entendus : un mot inconnu dont le SON est à une lettre d'un mot du métier (« châtia », « chatière ») ;
 * un seul candidat : remplacé ; plusieurs : un doute à boutons. Les chiffres, les sigles et les mots courants ne bougent pas.
 * `choix` : les réponses de l'artisan aux doutes (mot tel qu'entendu → mot choisi).
 */
export function dicteeAuPropre(ref: Referential, brut: string, choix: Readonly<Record<string, string>> = {}): DicteeAuPropre {
  const vocab = vocabulaireDuMetier(ref);
  const doutes: Doute[] = [];
  // Un format dit « 30 par 20 », « 32 22 » ou « 32 x 22 » s'écrit comme au comptoir : « 30x20 » (jamais une longueur dite).
  // « 54 mètres carrés », « 12 mètres linéaires » (la dictée de l'iPhone l'écrit en toutes lettres) : l'unité du comptoir,
  // avant toute correction (« carrés » n'est jamais un mot du métier mal entendu ; Greg, 29 novembre 2026).
  const unites = nombresDits(motsMalEntendus(ref.trade, cequiSuitLeRecommencement(brut) || brut))
    .replace(/\b(\d+(?:[.,]\d+)?)\s*(?:m[eè]tres?\s+carr[ée]s?|m\s*carr[ée]s?|m2)(?![\p{L}\d])/giu, "$1 m²")
    .replace(/\b(\d+(?:[.,]\d+)?)\s*m(?:[eè]tres?)?\s+lin[ée]aires?(?![\p{L}])/giu, "$1 ml")
    // Les erreurs d'écoute du couvreur que le son seul ne rattrape pas (grand test du 9 décembre 2026, dictée de Greg ;
    // les mêmes que celles que l'IA corrige, prompt `cerveau`) : « juin debout » = joint debout, « zingue » = zinc.
    // « une trentaine d'ardoises » (revue du 22 décembre 2026, Q2 à la vraie IA : la surface redemandée, 2 197 ardoises pour une
    // réparation) : le nombre rond qu'il dit, en pièces, jamais une surface.
    .replace(/\b(?:une|la|d['’]une|environ\s+une)\s+(dizaine|douzaine|quinzaine|vingtaine|trentaine|quarantaine|cinquantaine|soixantaine|centaine)\s+(?:d['’]\s*|de\s+)/giu, (_m, n: string) => `${({ dizaine: 10, douzaine: 12, quinzaine: 15, vingtaine: 20, trentaine: 30, quarantaine: 40, cinquantaine: 50, soixantaine: 60, centaine: 100 } as Record<string, number>)[n.toLowerCase()]} `)
    .replace(/\bjuin(s?)\s+debout\b/giu, "joint$1 debout")
    .replace(/\bzing(?:ue)?s?\b/giu, "zinc")
    // Banc CA5 (Greg, 13 décembre 2026) : « fête âge », « goûts tierce », « des sentes », « faire sonner ».
    .replace(/\bf[eêè]tes?[\s-]+[aâ]ges?\b|\bfait[\s-]+[aâ]ges?\b/giu, "faîtage")
    .replace(/\bgo[uû]t(?:s|tes?)?[\s-]+ti[eè]r(?:ce|e)s?\b/giu, "gouttière")
    .replace(/\bdes\s+sentes\b/giu, "descentes")
    .replace(/\bfaire\s+sonner\b/giu, "façonner")
    // « l'entourage de cheminée » (Greg, 20 décembre 2026) : c'est l'abergement de cheminée (mot de la fiche couverture,
    // `chimney_flashing`), jamais une question « c'est quoi ? ».
    .replace(/\b(?:entourages?|tours?)\s+(?:de\s+(?:la\s+)?|d['’]une\s+)?chemin[ée]es?(?!\p{L})/giu, "abergement de cheminée")
    // Dictée losange de Greg (13 décembre 2026) : « bonnes portes sur les rives et au faîtage » = bandes porte-solin.
    .replace(/\bbonnes?[\s-]+portes?\b(?=\s+(?:sur|aux?|en|zinc|solin|de|pour)\b|\s*$)/giu, "bandes porte-solin")
    // Les formats dits en lettres (« quarante quarante », « trente-deux vingt-deux ») s'écrivent en chiffres (point 12).
    .replace(FORMAT_EN_LETTRES, (_m, a: string, b: string) => `${NOMBRE_EN_LETTRES[sansAccent(a.toLowerCase().replace(/[\s-]+/g, " "))]}x${NOMBRE_EN_LETTRES[sansAccent(b.toLowerCase().replace(/[\s-]+/g, " "))]}`);
  const formats = unites.replace(/\s+/g, " ").trim().replace(/\b(\d{2})\s*(?:x|par|fois|×|\*|\/|-|\s)\s*(\d{2})\b(?!\s*(?:m²|m2|ml|m\b|mètres?|metres?|cm|mm|%))/giu, "$1x$2");
  const ecrit = corrigerTexte(formats, vocab, doutes, choix);
  const texte = ecrit.replace(/[\p{L}]+/gu, (mot) => {
    if (mot.length < 4 || mot === mot.toUpperCase()) return mot;
    const cle = sansAccent(mot.toLowerCase());
    // Un mot du métier dit avec d'autres accents (« châtières ») s'écrit comme au comptoir (« chatières »).
    const ecrit = vocab.connus.get(cle);
    // « je façonne » n'est pas « façonné » : un verbe dit ne prend jamais l'accent final d'un participe du métier.
    // « de chaque côté » reste « côté » (la fiche connaît « côte »).
    if (/^c[oô]t[ée]s?$/iu.test(mot)) return mot;
    if (ecrit && ecrit !== mot.toLowerCase() && sansAccent(ecrit) === cle && mot === mot.toLowerCase() && !(/[ée]s?$/.test(ecrit) && /é(?:e?s?)$/.test(ecrit) && /e(?:s)?$/.test(mot))) return ecrit;
    if (vocab.connus.has(cle) || MOTS_COURANTS.has(cle) || doutes.some((d) => d.mot === mot)) return mot;
    // Un mot du lexique ou de ses indices négatifs (« porc », « croûte », « sandwich ») : un vrai mot, jamais remplacé.
    if (vocab.intouchables?.has(cle) || articleDuMetier(ref.trade, cle)) return mot;
    const choisi = choix[mot];
    if (choisi !== undefined) return choisi;
    // À l'oral, « ai », « ei » et « è » se disent « é » : « fêtage » est « faîtage ».
    const parle = (w: string) => cleDeSon(w).replace(/ai|ei/g, "e");
    const son = parle(cle);
    if (son.length < 3) return mot;
    // Une autre forme du même mot (« naturelles » et « naturel », « liteaux » et « liteau ») n'est jamais une erreur d'écoute.
    const racine = (w: string) => w.replace(/(?:ees|ee|es|e|s|x)$/, "");
    const proches = [...vocab.connus.values()].filter((f) => {
      const c = sansAccent(f);
      if (cle.startsWith(c) || c.startsWith(cle) || racine(c) === racine(cle)) return false;
      const s = parle(c);
      return s[0] === son[0] && Math.abs(s.length - son.length) <= 2 && ecart(s, son) <= 1;
    });
    // Les formes d'un même mot (« faîtage », « faitage », « faîtages ») ne font qu'un candidat : la forme accentuée.
    const parRacine = new Map<string, string>();
    for (const f of [...new Set(proches)].filter((x) => !MOTS_COURANTS.has(sansAccent(x))).sort()) {
      const k = racine(sansAccent(f.toLowerCase()));
      const deja = parRacine.get(k);
      if (!deja || (deja === sansAccent(deja) && f !== sansAccent(f)) || (f.length < deja.length && (f !== sansAccent(f)) === (deja !== sansAccent(deja)))) parRacine.set(k, f);
    }
    const candidats = [...parRacine.values()].sort();
    if (candidats.length === 0) return mot;
    if (candidats.length === 1) {
      const c = candidats[0]!;
      return mot[0] === mot[0]!.toUpperCase() ? c[0]!.toUpperCase() + c.slice(1) : c;
    }
    // RÈGLE CHANGÉE (Greg, 11 décembre 2026, nuit : « Tu as dit « coup » : c'est corps, coude, couv ou croupe ? » pour
    // « du coup ») : avant, plusieurs mots du métier proches = une question avant l'envoi → le mot reste tel quel ; la phrase
    // entière est comprise ensuite, dans son contexte (l'IA, ou le rangement du code), jamais une question mot par mot.
    return mot;
  });
  // Après un nombre (« deux chatière »), le mot remis au propre prend le pluriel : « deux chatières ».
  // Le lookbehind : « 32x22 avec » n'est pas « 22 avecs » (un format n'est jamais un nombre de pièces).
  const auPluriel = texte.replace(/(?<![\dx×.,])\b(\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|vingt|cent)\s+([\p{L}]+?)(?<![sx])(?=[\s,.;]|$)/giu, (m, n: string, w: string) => (n === "1" || vocab.connus.has(sansAccent(w.toLowerCase())) === false || MOTS_COURANTS.has(sansAccent(w.toLowerCase())) ? m : `${n} ${w}s`));
  return { texte: auPluriel, doutes: [...doutes, ...doutesDuCouvreur(auPluriel, choix)] };
}

/**
 * LES MOTS DU COUVREUR QUI LAISSENT PLUSIEURS POSSIBILITÉS (Greg, 5 décembre 2026 : « Tu parles d'arêtiers de croupe : peux-tu
 * préciser ? », jamais une ligne « À préciser ») : une question à boutons au moment où le mot est dit. Le bouton récrit la
 * phrase avec ce que le moteur sait calculer (le mot entendu est remplacé par le choix, comme un mot mal entendu).
 * - « 13 m d'arêtiers » quand il y a des croupes : par arêtier, ou pour tous ? Une croupe a le plus souvent 2 arêtiers
 *   (OQLF, « toit à croupes » ; une demi-croupe aussi, en plus courts) : avec N croupes dites, 2 × N arêtiers.
 * - « terrasson zinc » : à joint debout ou à tasseaux (`VOCABULAIRE_COUVREUR`, question du terrasson).
 */
function doutesDuCouvreur(texte: string, choix: Readonly<Record<string, string>>): Doute[] {
  const doutes: Doute[] = [];
  const t = normalizeText(texte);
  const croupes = /\b(\d+|une|un|deux|trois|quatre|cinq|six)\s+(?:demi[\s-]?)?croupes?\b/.exec(t);
  const nbCroupes = croupes ? nombreEnUnMot(croupes[1]!) : /\b(?:demi[\s-]?)?croupes?\b/.test(t) ? 1 : 0;
  if (nbCroupes > 0) {
    const longueur = /(\d+(?:[.,]\d+)?)\s*(?:m|ml|mètres?|metres?)\s+d['’]\s*ar[êe]ti[èe]r(?:e?s)?(?:\s+de\s+(?:la\s+|des\s+)?(?:demi[\s-]?)?croupes?)?|ar[êe]ti[èe]r(?:e?s)?(?:\s+de\s+(?:la\s+|des\s+)?(?:demi[\s-]?)?croupes?)?\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|ml|mètres?|metres?)(?![\p{L}\d²])/iu.exec(texte);
    const deja = /\d+\s+ar[êe]tiers?\s+de\s+\d|en tout|au total|chacun/i.test(texte);
    if (longueur && !deja && choix[longueur[0]] === undefined) {
      const l = (longueur[1] ?? longueur[2])!;
      const n = 2 * nbCroupes;
      doutes.push({
        mot: longueur[0],
        candidats: [`${n} arêtiers de ${l} m`, `arêtiers ${l} m en tout`],
        question: `${l} m d'arêtiers : c'est la longueur de chaque arêtier, ou pour les ${n} en tout ?`,
      });
    }
  }
  const terrasson = /terrassons?\s+(?:en\s+)?zinc(?!\s+(?:joint|[àa]\s+tasseaux|tasseaux))/iu.exec(texte);
  const motTerrasson = VOCABULAIRE_COUVREUR.find((m) => m.mot === "terrasson")?.question;
  if (terrasson && motTerrasson && choix[terrasson[0]] === undefined) {
    doutes.push({ mot: terrasson[0], candidats: motTerrasson.choix.map((c) => c.ecrit), question: motTerrasson.texte });
  }
  return doutes;
}

/** Une quantité dite, en chiffres : « deux » → « 2 » ; « 12 » reste tel qu'écrit. */
const enChiffres = (dit: string): string => (/^\d/.test(dit) ? dit : String(nombreEnUnMot(dit)));

/** Ce qui s'entend avant l'article et ne dit rien de lui (« je dois environ », « j'ai une », « il me faut »). */
const DEBUT_PARLE =
  /^(?:(?:et|puis|alors|donc|aussi|ensuite)\s+)*(?:(?:je|j|il|on|nous)\s*(?:'|\s)\s*(?:dois|doit|vais|veux|voudrais|ai|aurai|faut|me faut|nous faut|a|y a|prevoir|prévoir|compte|pense|refais|refait|change|remplace|pose|mets|monte|fais|fait)\s+)*(?:(?:prevoir|prévoir|commander|mettre|poser|avoir|faire|refaire|changer|remplacer)\s+)?(?:(?:egalement|également|aussi|environ|a peu pres|à peu près|en gros|a peu pres|au moins)\s+)*(?:(?:remplacement|r[ée]fection|changement)\s+(?:de|d['’])\s*(?=\d|(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze|vingt|trente|quarante|cinquante|cent)\s))?/i;

/** Une quantité dite : « 50 m² », « 12 mètres », « deux chatières ». */
function quantiteDite(segment: string): { quantite: string | null; unite: string | null; reste: string } {
  const t = segment.trim();
  // « 4 longueurs de gouttière zinc dév. 25 de 4 m » (la remise au propre met la quantité en tête) : même chose.
  const lg2 = /^(\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt)\s+longueurs?\s+(?:de\s+|d['’])(.+?)\s+de\s+(\d+(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)(?![\p{L}\d])\s*$/iu.exec(t);
  if (lg2) {
    const v = enChiffres(lg2[1]!);
    return { quantite: v, unite: `longueur${v === "1" ? "" : "s"}`, reste: `${lg2[2]!.trim()}, longueur unitaire ${lg2[3]!.replace(".", ",")} m` };
  }
  // « noue zinc 2 feuilles », « 3 feuilles de zinc pour la rive » (Greg, 13 décembre 2026 : la quantité de l'artisan est finale,
  // pour toute pièce, pas seulement la cheminée) : N feuilles, jamais un calcul ni une question de dimension derrière.
  const fe = /(?:^|\s)(\d+(?:[.,]5)?|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt)\s+(?:demi[-\s])?feuilles?(?:\s+(?:de|d['’])\s*(?:zinc|cuivre))?(?![\p{L}])/iu.exec(t);
  if (fe) {
    const v = enChiffres(fe[1]!).replace(",", ".");
    const reste = (t.slice(0, fe.index) + " " + t.slice(fe.index + fe[0].length)).replace(/^\s*(?:pour|de)\s+(?:la|le|les|l['’])?\s*/i, "").replace(/\s*[:,]\s*$/, "").replace(/\s+/g, " ").trim();
    return { quantite: v, unite: v === "1" ? "feuille" : "feuilles", reste };
  }
  // Un nombre de pièces se dit EN TÊTE (« deux chatières », « 2 descentes de 5 mètres ») ; « gouttière de 25 », « 32x22 »
  // ne comptent rien. Une longueur dite après lui reste dans les mots de la ligne (la hauteur des descentes).
  const n = /^(\d{1,3}(?:[  ]\d{3})+|\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|quinze|vingt|trente|quarante|cinquante|cent)\s+(?=[\p{L}])(?!(?:m²|m2|ml|m|mètres?|metres?)(?![\p{L}]))/iu.exec(t);
  if (n) {
    const v = enChiffres(n[1]!).replace(/[  ]/g, "");
    // « 2 boîtes de crochets de gouttière » (Greg, 12 décembre 2026, liste de courses) : le contenant dit est l'unité, l'article
    // est ce qui suit « de » ; avant, « Boites de crochets de gouttière · 2 pièces ».
    const c = /^(bo[iî]tes?|sacs?|rouleaux?|cartons?|paquets?|bottes?|seaux?|palettes?|cartouches?|bidons?|pots?|kg|kilos?)\s+(?:de|d['’])\s*(?=\p{L})/iu.exec(t.slice(n[0].length));
    if (c) {
      const nom = normalizeText(c[1]!).replace(/x$|s$/, "");
      // « 2 kg de pointes inox » : des kilos (avant : « Kg de pointes · 2 pièces »).
      if (/^k/.test(nom)) return { quantite: v, unite: "kg", reste: t.slice(n[0].length + c[0].length).trim() };
      const pluriel = { boite: "boîtes", rouleau: "rouleaux", seau: "seaux" }[nom] ?? `${nom}s`;
      const singulier = { boite: "boîte" }[nom] ?? nom;
      return { quantite: v, unite: v === "1" ? singulier : pluriel, reste: t.slice(n[0].length + c[0].length).trim() };
    }
    return { quantite: v, unite: "u", reste: t.slice(n[0].length).replace(/(\d+(?:[.,]\d+)?)\s*(?:mètres?|metres?)(?![\p{L}])/iu, "$1 m").trim() };
  }
  // « 4 longueurs de 4 m » (Greg, 13 décembre 2026, la quantité de l'artisan est finale) : 4 longueurs, jamais 4 m.
  const lg = /(\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt)\s+longueurs?\s+de\s+(\d+(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)(?![\p{L}\d])/iu.exec(t);
  if (lg) {
    const v = enChiffres(lg[1]!);
    const reste = (t.slice(0, lg.index) + " " + t.slice(lg.index + lg[0].length)).replace(/\s*[:,]\s*$/, "").replace(/\s+/g, " ").trim();
    return { quantite: v, unite: `longueur${v === "1" ? "" : "s"}`, reste: `${reste}, longueur unitaire ${lg[2]!.replace(".", ",")} m` };
  }
  const m = /(?:\s(?:sur|de|d'|d’|à|en))?\s*(\d+(?:[.,]\d+)?)\s*(m²|m2|mètres? carrés?|metres? carres?|ml|mètres? linéaires?|metres? lineaires?|mètres?|metres?|m)(?![\p{L}\d])/iu.exec(` ${t}`);
  if (m) {
    const u = normalizeText(m[2]!);
    const unite = /carre|²|m2/.test(u) ? "m²" : "ml";
    const avec = ` ${t}`;
    const reste = (avec.slice(0, m.index) + " " + avec.slice(m.index + m[0].length)).replace(/^\s*(?:de|des|du)\s+|^\s*d['’]\s*/i, "").replace(/\s+/g, " ").trim();
    return { quantite: m[1]!.replace(",", "."), unite, reste };
  }
  return { quantite: null, unite: null, reste: t };
}

/** Le nom de la ligne : les mots de l'artisan, sans ce qui s'entend autour (« une », « les », la quantité). */
function motsDeLArticle(reste: string): string {
  const t = reste
    .replace(DEBUT_PARLE, "")
    // « remplacement du faîtage », « réfection de la noue » : l'artisan dit son travail ; l'article est ce qui suit (couvreur
    // testeur, 28 novembre 2026 : « Remplacement du faîtage… » partait tel quel, sans faîtière). Jamais « dépose ».
    .replace(/^(?:remplacement|r[ée]fection|changement|mise en place|fourniture et pose|pose)\s+(?:(?:du|de la|de l['’]|des|de|d['’])\s*)?(?=\p{L})/iu, "")
    .replace(/^(?:une|un|des|les|le|la|de|du)\s+|^(?:l|d)['’]\s*/i, "")
    // « réfection complète 180 m² ardoise » (Greg, 13 décembre 2026) : l'ampleur du travail n'est pas un article.
    .replace(/^(?:compl[eè]te?|totale?|partielle?|g[ée]n[ée]rale?|enti[eè]re?)(?=\s|$)/iu, "")
    .replace(/\s+/g, " ")
    .trim()
    // « de l'ardoise 32x22 pour 54 m² » : la quantité partie, « pour » ne dit plus rien.
    .replace(/(?:\s+(?:pour|de|sur|à|avec|environ|d['’]environ|en tout))+$/i, "")
    // Une réparation (chantier témoin, 6 décembre 2026) : « 15 ardoises cassées » commande 15 ardoises ; l'état ne part pas.
    .replace(/\s+(?:cass[ée]e?s?|ab[iî]m[ée]e?s?|fendue?s?|manquante?s?|envol[ée]e?s?|d[ée]plac[ée]e?s?)(?=\s|$)/giu, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** L'unité où se mesure un ouvrage (la donnée lue dans la quantité de sa ligne). */
function uniteDeLOuvrage(ref: Referential, id: string): string | null {
  const w = ref.workItems.find((x) => x.id === id);
  const p = w?.params.find((x) => x.fromLineQuantity && /^(?:m|m2)$/.test(x.unit));
  return p ? (p.unit === "m2" ? "m²" : "ml") : null;
}

/** Des mots courants qui sont aussi des noms de communes (Aucun, 65 ; Rien…) : jamais un lieu quand ils sont dits en minuscules. */
const PAS_UNE_COMMUNE = /^(?:aucun|aucune|rien|non|oui|peu|pres|près|cote|côte|cotes|côtes|partir|faire|deux|trois|quatre|part|plus|moins|environ|priori|nouveau|droite|gauche|bout|fond|dessus|dessous|plat|chaque|tout|tous|toute|toutes)$/u;
/** Une réponse qui ne nomme aucune commune (« aucune », « je ne sais pas », « non ») : la question reste sans réponse. */
export function nEstPasUneCommune(texte: string): boolean {
  return /^\s*(?:aucune?|rien|non|null|nulle part|pas de commune|je\s+(?:ne\s+)?sais\s+pas|sais\s+pas|inconnue?|\?+|-+)?\s*$/iu.test(texte);
}

/**
 * Sans commune, le chantier se nomme d'après son contenu (Greg, 12 décembre 2026 : « Couverture zinc 1 pan », jamais « Chantier
 * Aucun ») : les premiers mots de sa première ligne, sans quantité, coupés à la fin d'un mot.
 */
export function nomDApresLeContenu(designations: readonly string[]): string | null {
  const d = designations.map((x) => x.replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim()).find((x) => /\p{L}{3}/u.test(x));
  if (!d) return null;
  const mots = d.replace(/\bun pan\b/i, "1 pan").replace(/\bdeux pans\b/i, "2 pans").split(" ");
  let nom = "";
  for (const m of mots) {
    if (`${nom} ${m}`.trim().length > 40) break;
    nom = `${nom} ${m}`.trim();
  }
  nom = nom.replace(/[\s,;:·-]+$/g, "").replace(/\s+(?:de|du|des|en|à|a|avec|sur|et|le|la|les|un|une)$/i, "");
  return nom ? `${nom.charAt(0).toLocaleUpperCase("fr-FR")}${nom.slice(1)}` : null;
}

/**
 * « le chantier est à Tréguier », « chantier a guingamp » (grand test du 9 décembre 2026, chemin sans IA) : la commune dite
 * est celle du chantier, jamais un bout de la ligne d'avant (« Velux mk06 à poser le chantier est à Tréguier »), et jamais
 * redemandée parce qu'elle était écrite sans majuscule ni accent. Seulement une commune que la carte connaît.
 */
export function communeDiteDansLaDictee(texte: string): { commune: string; reste: string } | null {
  const carte = baseDuMetier("couverture")?.carte ?? null;
  const re = /(?:^|[\s,;.])((?:et\s+)?(?:(?:le\s+)?chantier\s+(?:est\s+|se\s+trouve\s+)?(?:situé\s+)?(?:à|a|au|sur)\s+(?:la\s+commune\s+d[e'’]\s*)?|(?:c['’]est\s+)?(?:sur|dans)\s+la\s+commune\s+d[e'’]\s*))([\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,3})/iu;
  // « … 3 m de faîtage a paimpol », « ardoise 32x22 a paimpol rampant 5 m » : « à <commune> » vaut aussi le lieu du
  // chantier, quand le nom est une commune connue (la carte départage : « il y a deux pans » n'en est pas une).
  const candidats = [re.exec(texte), ...texte.matchAll(/(?:^|\s)((?:à|a)\s+)([\p{L}'’-]{4,}(?:\s+[\p{L}'’-]+){0,2})/giu)].filter((x): x is RegExpExecArray => !!x);
  for (const m of candidats) {
    // « il y a aucun jeu de coude » (dictée zinc de Greg, 12 décembre 2026 : « Chantier Aucun », « livraison à Aucun », la
    // commune d'Aucun, Hautes-Pyrénées) : « il y a … » n'est pas un lieu, et un mot courant en minuscules n'est pas une commune.
    if (/(?:^|\s)(?:il\s+)?(?:n['’]\s*)?y\s+$/i.test(texte.slice(0, (m.index ?? 0) + m[0].indexOf(m[1]!))) && /^a\s/i.test(m[1]!)) continue;
    if (PAS_UNE_COMMUNE.test(m[2]!.split(/\s+/)[0]!)) continue;
    const r = communeDuMorceau(texte, m, carte);
    if (r) return r;
  }
  return null;
}

function communeDuMorceau(texte: string, m: RegExpExecArray | RegExpMatchArray, carte: ReturnType<typeof baseDuMetier> extends infer B ? (B extends { carte: infer C } ? C : null) | null : null): { commune: string; reste: string } | null {
  const mots = m[2]!.split(/\s+/);
  for (let n = mots.length; n >= 1; n--) {
    const nom = mots.slice(0, n).join(" ");
    const enMajuscules = nom.replace(/(^|[\s-])(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase());
    const z = zoneDeLaCommune(carte, enMajuscules);
    if (z) {
      const debut = (m.index ?? 0) + m[0].indexOf(m[1]!);
      const fin = debut + m[1]!.length + nom.length;
      return { commune: /\p{Lu}/u.test(z.nom) ? z.nom : enMajuscules, reste: `${texte.slice(0, debut)} ${texte.slice(fin)}`.replace(/[^\S\n]+/g, " ").replace(/ *\n[\s]*/g, "\n").trim() };
    }
  }
  return null;
}

/**
 * UNE PHRASE SANS VIRGULE, PLUSIEURS OUVRAGES (couvreur pressé, grand test du 9 décembre 2026 : « ardoize 30x20 70m2
 * faitage 10m 2 rive de 7m goutiere zing 14m » devenait une seule ligne « Gouttière · 70 m² ») : un nouvel ouvrage qui suit
 * une mesure (« … 70 m² faîtage 10 m »), ou un article (« … en zinc un faîtage zinc de 9 m »), ouvre sa ligne, quand la
 * partie d'avant nomme déjà un AUTRE ouvrage. Ce qui ne nomme pas d'ouvrage (« rampant 6 m », « deux pans ») ne coupe rien.
 */
function couperParOuvrage(ref: Referential, s: string): string[] {
  const coupes = /(?<=\d\s*(?:m²|m2|ml|m|mètres?|metres?))\s+(?=(?:\d+\s+)?\p{L})|\s+(?=(?:une|un|des|deux|trois|quatre)\s+\p{L})/giu;
  for (const m of s.matchAll(coupes)) {
    const gauche = s.slice(0, m.index).trim();
    const droite = s.slice(m.index + m[0].length).trim();
    // « 10 m de faîtage », « 5 m en 80 » : la suite d'une mesure, jamais un nouvel ouvrage.
    if (/^(?:de|d['’]|du|des|en|sur|pour|à|a|au|avec)\b/i.test(droite)) continue;
    // La partie d'avant peut nommer plusieurs ouvrages (« ardoise … 95 m² avec 14 m d'arêtiers ») : celui qui la termine.
    const wg = ouvrageNomme(ref, gauche) ?? ouvrageNomme(ref, gauche.split(/\s+/).slice(-5).join(" "));
    // « … faîtage 10 m 2 rives de 7 m » : un mot du métier compté (« 2 rives ») après une mesure ouvre aussi sa ligne.
    const compte = /^\d+\s+(\p{L}{4,})/u.exec(droite);
    if (wg && compte && /\d/.test(gauche) && vocabulaireDuMetier(ref).connus.has(sansAccent(compte[1]!.toLowerCase())) && !ouvrageNomme(ref, compte[1]!)) return [gauche, ...couperParOuvrage(ref, droite)];
    // L'ouvrage de droite doit être dit dès ses premiers mots (« faîtage 10 m », « un velux mk06 »), jamais plus loin.
    const tete = droite.replace(/^(?:une|un|des|deux|trois|quatre|\d+)\s+/i, "").split(/\s+/).slice(0, 2).join(" ");
    const wd = ouvrageNomme(ref, tete);
    // Sans ouvrage à gauche (« 2 rives de 7 m », « rampant 6 m ») : la coupe vaut seulement après une mesure.
    if (!wd || (wg && wg.id === wd.id) || (!wg && !/\d/.test(gauche))) continue;
    // « … de 6 m chacune sur une couverture d'ardoise » : ce qui suit « sur » dit le support, la coupe du « sur » s'en charge.
    if (/\b(?:sur|de|d'|du|des|en|pour|avec|à|a|au)$/i.test(gauche)) continue;
    return [gauche, ...couperParOuvrage(ref, droite)];
  }
  return [s];
}

/**
 * CE QUI S'ENTEND ET NE DIT RIEN DU CHANTIER (vraie dictée de Greg sur iPhone, 11 décembre 2026 : « Dis-moi donc j'ai une
 * toiture là qui fait 54 m²… et du coup j'aimerais que tu me fasses un demi pour ça ») : mots de liaison, hésitations et la
 * demande elle-même (« fais-moi un devis », que la dictée entend parfois « un demi ») sortent avant le rangement ; jamais une
 * question sur eux, jamais une ligne.
 */
export function sansBruitsDeDictee(texte: string): string {
  return texte
    .replace(/\b(?:j['’]\s*aimerais|je\s+voudrais|je\s+veux|il\s+me\s+faut|peux[\s-]tu|tu\s+peux|pourrais[\s-]tu)\s+(?:que\s+tu\s+)?(?:me\s+)?(?:fasses|faire|fais)\s+(?:un|une|le)\s+(?:devis|demi|d[ée]vie?s?|chiffrage|quantitatif|liste)(?:\s+(?:pour|de)\s+(?:ça|ca|cela))?/giu, ", ")
    .replace(/\b(?:fais[\s-]moi|faites[\s-]moi)\s+(?:un|une|le)\s+(?:devis|demi|chiffrage|quantitatif|liste)(?:\s+(?:pour|de)\s+(?:ça|ca|cela))?/giu, ", ")
    .replace(/\b(?:dis[\s-]moi|du\s+coup|en\s+fait|voil[àa]|euh+|bah|ben|bon\s+ben)\b/giu, ", ")
    .replace(/(^|[\s,])donc(?=[\s,]|$)/giu, "$1, ")
    .replace(/\s+qui\s+(?:fait|font|mesure|mesurent)\s+(?=(?:environ\s+|à\s+peu\s+près\s+)?\d)/giu, " de ")
    // « une toiture là qui fait » : « là » parlé, jamais un lieu.
    .replace(/(\p{L})\s+là(?=\s+(?:qui|que|de|en|avec|,)|[\s,]*$)/gu, "$1")
    // « 40 24, là, 65 m² » : « là » seul entre deux virgules (recette de lancement, V07).
    .replace(/(^|[\s,])là(?=\s*,)/gu, "$1")
    // « 65 m², donc 65 m² à Guingamp » : la même mesure redite n'en fait qu'une (recette de lancement, V07).
    .replace(/(\d+(?:[.,]\d+)?\s*(?:m²|m2|ml|m)(?![\p{L}\d]))(?:\s*,)+\s*\1(?![\d\p{L}])/giu, "$1")
    .replace(/\s+(?:et|puis|donc)\s*(?=[,.;]|$)/giu, "")
    .replace(/\s*,(?:\s*,)+/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");
}


/** Le nombre de pans dit (« deux pans », « 3 pans »), 1 quand rien n'est dit. */
const pansDits = (t: string): number => nombreEnUnMot(/\b(deux|2|trois|3|quatre|4)\s+pans?\b/i.exec(t)?.[1] ?? "1");

/**
 * LE TOIT DIT PAR SA LONGUEUR ET SON RAMPANT, DANS UNE DICTÉE D'UN SEUL SOUFFLE (Z-Greg-1, chemin sans IA) : « couverture zinc
 * un pan longueur 17 m rampant 5,50 m, solin 4 m… » donnait une couverture de « 17 m » (au mètre, orange « Interdit ») et
 * jamais sa surface. Dans le morceau qui dit le toit (jusqu'à la virgule), la longueur devient la surface : longueur ×
 * rampant × pans (17 × 5,50 = 93,5 m²) ; le rampant reste dit (il va aux données). Rien quand une surface est déjà dite.
 */
export function surfaceDuToitDite(texte: string): string {
  if (/\d\s*(?:m²|m2|mètres?\s+carrés?)/i.test(texte)) return texte;
  return texte
    .split(/(,(?!\d))/)
    .map((seg) => {
      if (seg === "," || !/\b(?:couverture|toiture|toit|chantier|pans?|joint\s+debout|zinc|ardoises?|tuiles?|bacs?)\b/i.test(seg)) return seg;
      const longueur = /(?:une\s+)?longueur\s+(?:de\s+)?(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|mètres?)(?![\p{L}\d²])/iu.exec(seg);
      const rampant = /\brampants?\s+(?:de\s+)?(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|mètres?)(?![\p{L}\d²])/iu.exec(seg);
      if (!longueur || !rampant) return seg;
      const nb = pansDits(seg);
      return seg.replace(longueur[0], ` ${nombreEcrit(nombreLu(longueur[1]!) * nombreLu(rampant[1]!) * nb)} m² `).replace(/\s{2,}/g, " ");
    })
    .join("");
}

const ARTICLES_DU_MOT = new WeakMap<Referential, Map<string, Set<string>>>();
/** Pour chaque mot qui, à lui seul, nomme un article de la fiche (« cosinus », « rive ») : les articles qu'il nomme. */
function articlesDuMot(ref: Referential): Map<string, Set<string>> {
  const deja = ARTICLES_DU_MOT.get(ref);
  if (deja) return deja;
  const parMot = new Map<string, Set<string>>();
  const cle = (w: string) => normalizeText(w).replace(/(?:s|x)$/, "");
  for (const w of ref.workItems)
    for (const sl of w.slots)
      for (const k of [sl.label, ...(sl.keywords ?? [])]) {
        if (/\s/.test(k.trim())) continue;
        parMot.set(cle(k), new Set([...(parMot.get(cle(k)) ?? []), `${w.id}/${sl.key}`]));
      }
  ARTICLES_DU_MOT.set(ref, parMot);
  return parMot;
}

/**
 * UN ARTICLE NOMMÉ DEUX FOIS EST UN SEUL ARTICLE (Greg, 14 décembre 2026, dictée losange 40×40 : « crochets inox 15 cm,
 * crochets cosinus » donnait deux lignes, « Crochets inox 15 cm · 626 pièces » et « Crochets cosinus · sans quantité »).
 * Le même nom redit tout de suite avec UN mot à lui (« crochets cosinus ») est le nom de l'artisan pour cet article : UNE
 * ligne, son mot d'abord, puis ce qu'il a dit de l'article (« Crochets cosinus inox 15 cm »). Dans la même ligne, ou sur la
 * ligne suivante quand elle n'a que ces deux mots. Jamais quand le mot redit nomme un ouvrage ou un article de la fiche
 * (« Tuiles HP10 », puis « Tuiles de rive » : deux articles).
 */
export function leMemeArticleRedit(ref: Referential, lignes: readonly string[]): string[] {
  const cle = (w: string) => normalizeText(w).replace(/(?:s|x)$/, "");
  // Un mot à lui (« cosinus ») : jamais un mot qui nomme un ouvrage, un article ou une famille de la fiche (« rive »,
  // « faîtière », « ardoise »), ni un petit mot, ni un nombre.
  // Ou un mot qui ne nomme QUE cet article-là (« cosinus » est un crochet : « crochets cosinus » reste un crochet).
  const parMot = articlesDuMot(ref);
  const motAlui = (w: string, nom: string) => {
    // « …une besace zinc, avec 8 m de gouttière zinc » : « avec » n'est pas un nom d'article (banc G05).
    if (w.length < 4 || !/^\p{L}+$/u.test(w) || /^(?:avec|pour|sans|sous|dans|plus|puis|chez|entre|tout|toute?s?|tous)$/i.test(w)) return false;
    const siens = parMot.get(cle(w));
    if (!siens) return !ouvrageNomme(ref, w);
    const duNom = parMot.get(cle(nom)) ?? new Set<string>();
    return [...siens].every((a) => duNom.has(a));
  };
  const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const dansLaLigne = (l: string) => {
    const mots = l.split(/\s+/);
    for (let j = 1; j < mots.length - 1; j++) {
      const redit = mots[j]!.replace(/^,|,$/g, "");
      const mot = mots[j + 1]!.replace(/[,.;]$/, "");
      if (redit.length < 4 || !motAlui(mot, redit)) continue;
      // Le même nom, cinq mots plus tôt au plus (« crochets inox 15 cm, crochets cosinus »).
      for (let i = Math.max(0, j - 6); i < j - 1; i++) {
        const nom = mots[i]!.replace(/^,|,$/g, "");
        if (nom.length < 4 || cle(nom) !== cle(redit)) continue;
        const milieu = mots.slice(i + 1, j).join(" ").replace(/,\s*$/, "");
        // Une seconde mention mesurée (« 10 m de gouttière et 8 m de gouttière ») ou la même description redite
        // (« gouttière bandeau…, gouttière bandeau de 25 ») n'est pas un nom à lui.
        if (/^(?:de|d['’]|du|des|et)$/i.test(mots[j - 1]!) || /\bet\b/i.test(milieu) || milieu.split(/[\s,]+/).some((m) => cle(m) === cle(mot))) continue;
        // Deux ouvrages mesurés (« couverture ardoise 144 m², couverture zinc joint debout 20 m² », revue du 22 décembre 2026 :
        // fondus en une ligne, les ardoises perdues) : chacun a sa mesure, ce n'est jamais un nom redit.
        const mesure = /\d\s*(?:m²|m2|ml|m)(?![\p{L}\d])/iu;
        if (mesure.test(milieu) && mesure.test(mots.slice(j).join(" ").split(/[,;]/)[0] ?? "")) continue;
        const fin = mots[j + 1]!.match(/[,.;]$/)?.[0] ?? "";
        return [...mots.slice(0, i), `${i === 0 ? majuscule(nom) : nom} ${mot} ${milieu}${fin}`, ...mots.slice(j + 2)].join(" ");
      }
    }
    return l;
  };
  const out: string[] = [];
  for (const brute of lignes) {
    const l = dansLaLigne(brute);
    const seul = /^\s*(\p{L}{4,})\s+(\p{L}+)\s*$/u.exec(l);
    const avant = out[out.length - 1];
    const tete = avant ? /^\s*(\p{L}{4,})\b(.*)$/u.exec(avant) : null;
    if (seul && tete && cle(tete[1]!) === cle(seul[1]!) && motAlui(seul[2]!, seul[1]!)) {
      out[out.length - 1] = `${majuscule(tete[1]!)} ${seul[2]}${tete[2]}`;
      continue;
    }
    out.push(l);
  }
  return out;
}

/**
 * Une ligne du texte propre devient la forme du comptoir que le rangement lit : la quantité devant (« 17 m de habillage
 * bandeau zinc dév 25 »), les virgules en espaces. Le toit dit par sa longueur et son rampant prend sa surface (longueur ×
 * rampant × pans : 17 × 5,50 = 93,5 m², le rampant reste écrit) ; « surface 54 m² » passe devant ; « 1 rive 5,50 m » fait
 * 5,5 m. Aucun nombre inventé : seulement ceux de la ligne.
 */
export function uneLigneUnArticle(ligne: string): string {
  let l = ligne.replace(/[.;]\s*$/, "").trim();
  const m2 = /(?:^|[\s,])(?:d['’]une\s+)?(?:surface|superficie)\s+(?:de\s+|totale\s+)?(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:m²|m2|mètres?\s+carrés?)/iu.exec(l);
  if (m2) l = `${m2[1]} m² de ${l.replace(m2[0], " ")}`;
  const longueur = /(?:^|[\s,])(?:longueur|long|largeur du toit)\s+(?:de\s+)?(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|mètres?)(?![\p{L}\d²])/iu.exec(l);
  const rampant = /\brampants?\s+(?:de\s+)?(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|mètres?)(?![\p{L}\d²])/iu.exec(l);
  if (!m2 && !/\d\s*(?:m²|m2)/i.test(l) && longueur && rampant) {
    const nb = pansDits(l);
    l = `${nombreEcrit(nombreLu(longueur[1]!) * nombreLu(rampant[1]!) * nb)} m² de ${l.replace(longueur[0], " ")}`;
  }
  const rives = /(?:^|[\s,])(\d+|une?)\s+(rives?|pièces?)\s+(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|ml|mètres?)(?![\p{L}\d²])/iu.exec(l);
  if (rives && !/^\s*\d/.test(l)) {
    const n = /^une?$/i.test(rives[1]!) ? 1 : Number(rives[1]);
    l = `${nombreEcrit(n * nombreLu(rives[3]!))} m de ${l.replace(rives[0], " ")}`;
  }
  // « 4 descentes PVC Ø 80 de 2,50 m, 2 coudes par descente » : les coudes sont dits AVEC la descente (T12).
  l = l.replace(/,\s*(?=(?:\d+|une?|deux|trois|quatre)\s+coudes?\s+(?:par\s+descente|chacune?))/iu, " avec ");
  // Une mesure en fin de ligne (« Habillage bandeau zinc dév. 25, 17 m ») passe devant.
  const fin = /(?:(?<!\d),|,(?=\s))\s*(?:environ\s+)?(\d+(?:[.,]\d+)?)\s*(m²|m2|ml|m)\s*$/iu.exec(l);
  if (fin && !/^\s*\d/.test(l)) l = `${fin[1]} ${fin[2]} de ${l.slice(0, fin.index)}`;
  return l
    .replace(/\b(d[ée]v|diam|[ée]p|larg|long|haut)\.\s*(?=\d)/giu, "$1 ")
    // « trois descentes PVC de 100 de 5 mètres » : le nombre sans unité qui suit la descente est son diamètre (recette de
    // lancement, V10 : la hauteur de 5 m et les coudes redemandés).
    .replace(DIAMETRE_DIT, "$1$2 Ø$3")
    .replace(/\s*,(?!\d)\s*|(?<!\d),\s*/g, " ")
    .replace(/\bde\s+(?=[aeiouyhéèêàâ])/giu, "d'")
    .replace(/(\d)\s+de\s+d['’]/g, "$1 d'")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/(\d\s*(?:m²|m2|ml|m)\s+(?:de|d['’])\s*)(\p{Lu})/u, (_, a: string, b: string) => a + b.toLowerCase());
}

/**
 * DITE AU SINGULIER AVEC SA MESURE, C'EST UNE (Greg, 27 décembre 2026 : « Descente 3 m de hauteur, 3 coudes, 1 dauphin, colliers »,
 * puis « Combien de descentes ? » et « Hauteur d'une descente ? ») : une descente de 3 m. RÈGLE CHANGÉE : avant, 3 m de descente, sans
 * nombre ni hauteur. « 6 m de descente » et « descentes 3 m » gardent leur sens.
 */
const UNE_DESCENTE = /(^|[\n,;.]\s*)(?:(?:et|avec|puis|plus)\s+)?(?:une\s+|la\s+)?descente(?!\p{L})(?=[^\n,;.]*?(?<![\d,.])\d+(?:[.,]\d+)?\s*(?:m|m[eè]tres?)(?![\p{L}\d²]))/giu;
/** « trois descentes PVC de 100 de 5 mètres » : le nombre sans unité qui suit la descente est son diamètre (recette de lancement, V10). */
const DIAMETRE_DIT = /\b(descentes?|tuyaux?|tubes?)((?:\s+(?:de\s+descente|en\s+zinc|en\s+pvc|zinc|pvc|alu|grise?s?|blanche?s?))*)\s+de\s+(\d{2,3})(?![\d,.]|\s*(?:m|cm|mm|ml|mètres?|metres?|%|°)(?![\p{L}]))/giu;

/**
 * CE QUI SE DIT SANS SE COMMANDER, seul sur sa ligne (passe du 24 décembre 2026) : le façonnage (« Je façonne », « Je plie
 * tout », « tout fait » : le calcul le lit pour tout le chantier, avant : « « Je façonne » : c'est quoi ? » et une ligne de plus
 * chez le négoce) et ce qui est déjà là (« Toit ardoise déjà en place » : le support, avant : 1 428 ardoises commandées).
 */
const FACONNAGE_SEUL = /^(?:que\s+|et\s+|donc\s+|voil[àa]\s+)*(?:(?:(?:je|on)\s+|j['’]\s?)(?:vais\s+|veux\s+)?(?:les\s+|le\s+|la\s+|tout\s+)?(?:fa[cç]onn\w*|pli\w*|command\w*|ach[eè]t\w*|prend\w*|fai[st]|faire)|tout\s+(?:fait|fa[cç]onn[ée])|toutes?\s+(?:faites?|fa[cç]onn[ée]es?))(?:\s+(?:tout(?:es?)?|tous|moi[\s-]m[eê]me|nous[\s-]m[eê]mes?|sur\s+place|(?:les\s+|mes\s+|le\s+)?(?:pi[eè]ces?|zinc|zinguerie)|fa[cç]onn[ée]e?s?|faites?|fait|en\s+zinc))*\s*[.!]?$/iu;
const DEJA_LA = /\b(?:en\s+place|d[ée]j[àa]\s+(?:en\s+place|pos[ée]e?s?|faite?s?|l[àa]|sur\s+place)|existante?s?|conserv[ée]e?s?|(?:ne\s+)?(?:bouge|change|touche)\s+pas)\s*[.!]?$/iu;
const sansCommande = (segment: string): boolean => !/\d/.test(segment) && (FACONNAGE_SEUL.test(segment.trim()) || DEJA_LA.test(segment.trim()));

/** « 2 descentes …, avec un jambon chacune » : deux jambons (jamais les coudes : « coudes par descente » est une donnée). */
function chacuneCompte(ligne: string): string {
  const n = /^\s*(\d+|deux|trois|quatre|cinq|six)\s+\p{L}/iu.exec(ligne)?.[1];
  if (!n) return ligne;
  const fois = nombreEnUnMot(n) || 1;
  return ligne.replace(/\b(un|une|deux|trois|\d+)\s+((?!coudes?\b|m[eè]tres?\b|m\b|ml\b)\p{L}{4,}(?:\s+(?:en\s+)?(?:zinc|fonte|pvc|alu|inox|cuivre))?)\s+chacune?s?\b/giu, (_m, q: string, quoi: string) => {
    const total = fois * (nombreEnUnMot(q) || 1);
    return `${total} ${quoi}${total > 1 && !/[sx]$/.test(quoi) && !/\s/.test(quoi) ? "s" : ""}`;
  });
}

/**
 * La dictée devient une lecture, rangée comme un devis : une ligne par article dit (deux bouts de phrase sur le même ouvrage
 * se rejoignent : « une gouttière bandeau avec les crochets, gouttière bandeau de 25 »). La quantité dite fait la mesure de
 * l'ouvrage (50 m² de couverture, jamais 50 m² d'ardoises) ; un ouvrage mesuré sans quantité garde son unité et le moteur
 * demande la mesure (« Longueur de gouttière ? »).
 */
/**
 * LE SUPPORT DIT AVEC SON ÉPAISSEUR EST UNE FOURNITURE (passe du 24 décembre 2026, L13 : « toit ardoise 32 22 de 90 m2 sur
 * volige sapin de 18 » ; la volige n'était pas dans la liste, ses mots restaient collés à l'ardoise). Après une couverture
 * (ouvrage principal de la fiche du métier), « sur <un autre ouvrage de la fiche> » dit AVEC sa section ou son épaisseur
 * (« de 18 », « 18 mm », « 27×40 ») est un article que l'artisan décrit pour l'acheter : une ligne à lui, que le moteur
 * mesure d'après le toit. Dit sans rien (« ardoise sur volige ») : le support, la façon de poser, jamais une ligne de plus.
 */
function supportDitAvecSaSection(ref: Referential, segment: string): string[] {
  const m = /[\s,]+sur\s+(?:(?:de\s+la|du|des|une?|les?|la)\s+)?(?=\p{L})/iu.exec(segment);
  if (!m) return [segment];
  const tete = segment.slice(0, m.index);
  const suite = segment.slice(m.index + m[0].length);
  const support = suite.split(/,\s+|\s+(?:et|avec|puis)\s+/iu)[0]!;
  const section = /(?:\bde\s+)?\d+(?:[.,]\d+)?\s*(?:mm\b|[x×]\s*\d+)|\bde\s+\d{1,3}(?![\d.,]|\s*(?:m|ml|m²|m2|cm|mètres?)(?![\p{L}]))/iu.test(support);
  if (!section) return [segment];
  const wt = ouvrageNomme(ref, tete);
  const ws = ouvrageNomme(ref, support.replace(/\d.*$/u, "").trim());
  if (!wt || wt.section !== "principal" || !ws || ws.id === wt.id) return [segment];
  const reste = suite.slice(support.length);
  return [`${tete}${reste}`.trim(), support.charAt(0).toUpperCase() + support.slice(1)];
}

/** « 2 descentes…, un jambon par descente » (banc T05 à la vraie IA) : autant de fois qu'il y a de descentes, jamais un seul. */
function parDescente(brut: string): string {
  // « 2 jambons » seuls, une descente au chantier (banc T05) : compris par le chantier, sans question.
  const texte = /descentes?(?!\p{L})/iu.test(brut) ? brut.replace(/(^|[\n,]\s*)((?:(?:les|des|une?|deux|trois|quatre|\d{1,2})\s+)?jambons?(?:\s+(?:en\s+)?zinc)?)(?=\s*(?:$|[\n,]))/giu, "$1$2 pour descente") : brut;
  const n = /(?:^|[\s,])(\d{1,2}|deux|trois|quatre|cinq|six)\s+descentes?(?!\p{L})/iu.exec(texte)?.[1]?.toLowerCase();
  const nb = n ? (({ deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6 }) as Record<string, number>)[n] ?? Number(n) : 0;
  if (nb < 2) return texte;
  return texte.replace(/(^|[\n,]\s*)(une?|\d{1,2})\s+((?!coudes?|colliers?)\p{L}+(?:\s+(?:en\s+)?(?:zinc|fonte|pvc|alu))?)\s+(?:par|(?:sur|pour|à)\s+chaque)\s+descente(?!\p{L})/giu, (_, avant: string, q: string, mot: string) => `${avant}${nb * (/^une?$/i.test(q) ? 1 : Number(q))} ${mot.replace(/^\p{L}+/u, (m) => m.replace(/s?$/, "s"))} pour descente`);
}
/** « Tour de cheminée en zinc, le toit est en ardoise déjà en place » (banc T29) : seul ce qui est déjà là ne se commande pas. */
export function dejaLaAPart(texte: string): string {
  return texte.replace(/,\s*((?:le|la|l['’]|les)\s*(?:toit|toiture|couverture|ardoises?|tuiles?)[^,\n]*(?:en\s+place|existante?s?|conserv[ée]e?s?))(?=\s*(?:$|[,\n.]))/giu, "\n$1");
}

/** « zinc joint debout 60 m², je façonne, 0,65 » : l'épaisseur dite seule est celle du zinc, sur sa ligne (jamais redemandée). */
function epaisseurDuZincDite(texte: string): string {
  const seule = /(?:^|[,;\n])\s*(?:(?:en|[ée]paisseur)\s+)?(0[.,](?:[678][05]?))(?:\s*mm)?\s*(?=$|[,;\n]|\.(?:\s|$))/iu;
  const m = seule.exec(texte);
  if (!m || !/\bzinc\b/i.test(texte) || /\d\s*mm\b/.test(texte.replace(m[0], ""))) return texte;
  return texte.replace(seule, "").replace(/\bzinc\b(?:\s+(?:à\s+)?joint\s+debout)?/i, (z) => `${z} ${m[1]!.replace(".", ",")} mm`);
}

export function lectureDeLaDictee(ref: Referential, dicteeBrute: string): LectureDevis {
  const texteDit = parDescente(epaisseurDuZincDite(dicteeBrute)).split("\n").flatMap((l) => articlesAPart(ref.trade, l)).join(/\n[^\n]*\p{L}/u.test(dicteeBrute.trim()) ? "\n" : ", ");
  // « dév. 25 », « diam. 125 » : le point d'une abréviation ne coupe pas la ligne (Greg, 12 décembre 2026, dictée zinc).
  const dit = sansBruitsDeDictee(texteDit)
    .replace(/\b(d[ée]v|diam|[ée]p|larg|long|haut)\.\s*(?=\d)/giu, "$1 ")
    // « 2 descentes de gouttière de diamètre 80, de 3 m de haut » (passe du 24 décembre 2026, A04 : rangées sous la gouttière,
    // « Haut · 3 ml » à part, aucun tube) : une descente de gouttière est une descente ; son diamètre et sa hauteur dits en
    // toutes lettres sont ses données, sur sa ligne.
    .replace(/\b(descentes?)\s+(?:de\s+(?:la\s+)?goutti[eè]res?|d['’]eaux?\s+pluviales?|(?:d['’]\s*)?e\.?p\.?(?![\p{L}\d]))/giu, "$1")
    .replace(/(\b(?:descentes?|tuyaux?|tubes?|naissances?|coudes?|dauphins?)\b[^\n,;.]*?)[\s,]+(?:de\s+|en\s+)?diam[eè]tre\s+(?:de\s+)?(\d{2,3})(?:\s*mm)?(?![\d\p{L}])/giu, "$1 Ø$2")
    .replace(/(\bdescentes?\b[^\n;.]*?)[\s,]+(?:de\s+|sur\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|m[eè]tres?)\s+de\s+haut(?:eur)?(?![\p{L}])/giu, "$1 hauteur $2 m")
    .replace(DIAMETRE_DIT, "$1$2 Ø$3")
    .replace(UNE_DESCENTE, "$11 descente")
    // Une seule descente : « 3 coudes » dits avec elle sont les siens.
    .replace(/(?<=(?:^|[\n,;.]\s*)1\s+descente(?!\p{L})[^\n;.]{0,60}?)\s*,?\s*(?:avec\s+|et\s+)?(\d+|deux|trois|quatre)\s+coudes?(?!\p{L}|\s+(?:par|chac))/giu, " avec $1 coudes par descente")
    // « 80 m² d'ardoise avec quatre Velux SK06 » (Greg, 26 décembre 2026) : les fenêtres de toit sont un article à part, à leur
    // ligne ; avant, elles restaient dans le nom de l'ardoise et leur surface n'était pas retirée.
    .replace(/[ \t]*,?[ \t]*\bavec[ \t]+(?=(?:une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|\d{1,2})[ \t]+(?:v[ée]lux|fen[êe]tres?[ \t]+de[ \t]+toit|ch[âa]ssis[ \t]+de[ \t]+toit|vasistas)(?![\p{L}\d]))/giu, /\n[^\n]*\p{L}/u.test(texteDit.trim()) ? "\n" : ", ")
    // Dit sans pause (« un Velux MK04 10 m de gouttière ») : la taille finit la fenêtre, la mesure ouvre l'article suivant.
    .replace(/(\b(?:v[ée]lux|fen[êe]tres?[ \t]+de[ \t]+toit)\b(?:[ \t]+\p{L}{2,})*[ \t]+(?:[BCFMPSU]K[ \t]?\d{2}|\d{2,3}[ \t]*(?:x|×|par|sur)[ \t]*\d{2,3}))[ \t]+(?=\d+(?:[.,]\d+)?[ \t]*(?:m|ml|m²|m2|m[eè]tres?)(?![\p{L}\d]))/giu, "$1, ")
    // « Jambon zinc pour la descente : 2 », « …, 2 » : une ligne qui finit par un nombre seul (sans unité) et n'en a pas en tête
    // prend ce nombre comme quantité, en tête (rejeux J1 du 12 décembre 2026 : la remise au propre par l'IA l'écrit en fin).
    .split("\n")
    .map((l) => {
      // « épaisseur 0,65 » : une décimale, jamais « 65 couvertures » (banc G02, 26 décembre 2026).
      const m = /^(?!\s*\d)(.*\p{L}.*?)\s*(?:(?<!\d)[:,]\s*|[:,]\s+)(\d{1,3})\s*\.?\s*$/u.exec(l);
      if (m) return `${m[2]} ${m[1]!.trim()}`;
      // « Noquets 10 » (banc G06 à la vraie IA) : un article du métier qui se compte, suivi de son nombre (jamais un Ø de 80).
      const compte = /^(\p{L}[\p{L}\s'’-]*\p{L})\s+(\d{1,2})$/u.exec(l.trim());
      return compte && Number(compte[2]) < 60 && articleDuMetier(ref.trade, compte[1]!)?.unite === "u" ? `${compte[2]} ${compte[1]}` : l;
    })
    .map(chacuneCompte)
    // « 2 descentes zinc Ø80, 5 m chacune » : la hauteur de chacune (avant : une ligne « Chacune · 5 ml » et la hauteur redemandée).
    .map((l) => (/^\s*\d+\s+\p{L}/u.test(l) ? l.replace(/,\s*(?:de\s+)?(\d+(?:[.,]\d+)?\s*(?:m|m[eè]tres?|ml))\s+chacune?s?(?!\p{L})/giu, " de $1") : l))
    // « …, surface 32 m², … » : la mesure de l'ouvrage d'avant, jamais une ligne « Surface ».
    .map((l) => l.replace(/(,\s*)(?:surface|superficie)\s+(?:de\s+|totale\s+)?(?=\d+(?:[.,]\d+)?\s*(?:m²|m2))/giu, "$1"))
    // « 3 boîtes de crochets à agrafe et une boîte à pointe » : une boîte de crochets, le mot repris de l'article d'avant.
    .map((l) => l.replace(/(bo[iî]tes?\s+(?:de\s+)?crochets?\b[^\n]*?\b\w+\s+bo[iî]tes?)\s+(à\s+(?:pointe|agrafe)s?)\b/giu, "$1 de crochets $2"))
    // « zinc naturel 0,65 » : l'épaisseur dite comme au comptoir, sans son unité (avant : « Épaisseur du zinc ? » redemandée).
    .map((l) => (/\bzinc\b/i.test(l) ? l.replace(/(?<![\d,.])0[.,]([678][05]?)(?![\d.,]|\s*(?:mm|m|cm)(?!\p{L}))/gu, "0,$1 mm") : l))
    .join("\n");
  const fiche = ref.workItems.length === 0 ? ficheDeCalcul(ref.trade) : null;
  const lieu = communeDiteDansLaDictee(dit);
  if (fiche) return lectureDeFiche(ref, fiche, lieu?.reste ?? dit, lieu?.commune ?? null);
  // La commune dite deux fois (« … sur la commune de Paimpol, et sur la commune de Paimpol ») : une seule fois le lieu.
  let texte = lieu?.reste ?? dit;
  for (let encore = lieu ? communeDiteDansLaDictee(texte) : null; encore && lieu && encore.commune === lieu.commune; encore = communeDiteDansLaDictee(texte)) texte = encore.reste;
  // LE TEXTE REMIS AU PROPRE (une ligne par article, « Ce que j'ai compris ») : chaque ligne est UN article, jamais coupée à
  // ses virgules ni collée à la ligne d'avant (rejeu de Z-Greg-1 à la vraie IA, 12 décembre 2026 : « Solin zinc, sans coude
  // Sortie de toit Ø 125… » sur une seule ligne, le toit sans surface, puis « Surface du toit ? » redemandée).
  const physiques = leMemeArticleRedit(ref, texte.split(/\n+/).map((s) => s.trim()).filter((s) => /\p{L}{3,}/u.test(s)));
  const unParLigne = physiques.length >= 2;
  const segments = (unParLigne
    ? physiques.map(uneLigneUnArticle)
    : leMemeArticleRedit(ref, [texte]).join("\n")
    .split(/[,;.\n](?!\d)|\s+(?:et|puis|ensuite|plus)\s+/i)
    .flatMap((s) => couperParOuvrage(ref, s))
    // « deux noues de 6 m chacune sur une couverture ardoise de 60 m² » : deux ouvrages dans un même souffle, deux lignes.
    .flatMap((s) => {
      const m = /\s+(?:chacune?s?\s+)?sur\s+(?:une|un|la|le|l['’])\s*(?=\p{L})/iu.exec(s);
      if (m && ouvrageNomme(ref, s.slice(m.index + m[0].length)) && ouvrageNomme(ref, s.slice(0, m.index))) return [s.slice(0, m.index), s.slice(m.index + m[0].length)];
      // « 54 m² d'ardoise avec une gouttière de 25 sur 10 mètres » : un AUTRE ouvrage, avec sa propre mesure, est une ligne à lui.
      const a = /\s+(?:avec|et aussi|plus)\s+(?:une|un|des|deux|trois|\d+)\s+(?=\p{L})/iu.exec(s);
      if (a) {
        const gauche = ouvrageNomme(ref, s.slice(0, a.index));
        const droite = s.slice(a.index).replace(/^\s+(?:avec|et aussi|plus)\s+/i, "");
        const wd = ouvrageNomme(ref, droite);
        if (gauche && wd && wd.id !== gauche.id && /\d/.test(droite)) return [s.slice(0, a.index), droite];
      }
      return [s];
    })
    .map((s) => s.trim())
    // LA QUANTITÉ DE L'ARTISAN EST FINALE (Greg, 13 décembre 2026, rejeu R5 et R7 à la vraie IA) : « Abergement de cheminée
    // zinc, 3 feuilles, je façonne », « Gouttière zinc dév. 25, 4 longueurs de 4 m » : la quantité dite seule après une virgule
    // (feuilles, longueurs, boîtes…) et ce qui la suit (« je façonne ») restent à l'ouvrage d'avant, jamais une ligne à part.
    .reduce<string[]>((acc, s) => {
      const avant = acc[acc.length - 1];
      const quantiteSeule = /^(?:il (?:me|m['’]en) faut\s+|j['’]ai besoin de\s+)?\d+(?:[.,]\d+)?\s+(?:demi[-\s])?(?:feuilles?(?:\s+de\s+(?:zinc|cuivre))?|longueurs?(?:\s+de\s+\d+(?:[.,]\d+)?\s*m)?|bo[iî]tes?|rouleaux?|sacs?)(?:\s+(?:en|de)\s+plus)?$/iu.test(s);
      const faconnage = /^je\s+(?:les\s+|le\s+|la\s+)?(?:fa[cç]onne|plie)\b/i.test(s);
      if (avant && (quantiteSeule || (faconnage && /\d+\s+(?:feuilles?|longueurs?)/i.test(avant))) && /\p{L}{3,}/u.test(avant)) {
        acc[acc.length - 1] = `${avant} ${s.replace(/^(?:il (?:me|m['’]en) faut|j['’]ai besoin de)\s+/i, "").replace(/\s+(?:en|de)\s+plus$/i, "")}`;
        return acc;
      }
      return [...acc, s];
    }, [])
    // « Jambon zinc pour descente, 2 » : un nombre seul après une ligne sans nombre en tête en est la quantité (rejeu J1 du
    // 12 décembre 2026 : la remise au propre par l'IA met parfois la quantité en fin de ligne).
    .reduce<string[]>((acc, s) => {
      const avant = acc[acc.length - 1];
      if (avant && /^\d{1,3}\.?$/.test(s) && !/^\s*(?:\d|une?\b|deux|trois|quatre|cinq)/i.test(avant)) {
        acc[acc.length - 1] = `${s.replace(".", "")} ${avant.replace(/^(?:le|la|les|l['’])\s*/i, "")}`;
        return acc;
      }
      return [...acc, s];
    }, [])
    // « ardoise 32x22, 65 m² » : une mesure dite seule reste (elle va à l'ouvrage d'avant) ; avant, jetée faute de mot
    // (recette de lancement, V07 : « 65 m² » redemandé).
    .filter((s) => /\p{L}{3,}/u.test(s) || /^\d+(?:[.,]\d+)?\s*(?:m²|m2|ml|m)$/iu.test(s))
    // « une toiture qui fait 54 m², (pente) en ardoise fibrociment » : la toiture mesurée, puis sa matière dite à part, sans
    // mesure, sont UN ouvrage (vraie dictée de Greg, 11 décembre 2026 ; avant : « Toiture qui fait » et « En ardoise… »).
    .reduce<string[]>((acc, s) => {
      const avant = acc[acc.length - 1];
      if (avant && /\b(?:toiture|toit|couverture)\b/i.test(avant) && !ouvrageNomme(ref, avant) && /\d/.test(avant) && !/\d/.test(s) && /^(?:en|d['’]|de)\s*/i.test(s) && ouvrageNomme(ref, s)) {
        acc[acc.length - 1] = `${avant.replace(/\s+qui\s+fait\b/i, "")} ${s}`;
        return acc;
      }
      return [...acc, s];
    }, []));
  const lignes: { ouvrage: string | null; mots: string[]; quantite: string | null; unite: string | null; aSavoir?: true }[] = [];
  let mesureEnAttente: { quantite: string; unite: string | null } | null = null;
  // Le support dit avec sa section : une ligne à lui, jamais recollé à la couverture d'avant.
  const supports = new Set<string>();
  const avecSupports = segments.flatMap((s) => {
    const coupe = supportDitAvecSaSection(ref, s);
    if (coupe.length === 2) supports.add(coupe[1]!);
    return coupe;
  });
  for (const seg of avecSupports) {
    if (sansCommande(seg)) {
      lignes.push({ ouvrage: null, mots: [seg.trim()], quantite: null, unite: null, aSavoir: true });
      continue;
    }
    // « arêtiers 4 de 6 m » (Greg, 13 décembre 2026) : le nombre dit après le nom est celui des pièces, comme « 4 arêtiers de
    // 6 m » (24 m) ; avant, 6 m seulement. « Gouttière dév. 25 de 10 m » : 25 est son développé, jamais 25 gouttières de 10 m (Greg,
    // 27 décembre 2026 : 250 m).
    const parle = seg.replace(DEBUT_PARLE, "").replace(/^(\p{L}[\p{L}\s'’-]*?(?<!(?:^|\s)(?:d[ée]v|d[ée]velopp[ée]|diam|diam[eè]tre|[ée]p|[ée]paisseur|largeur|larg|format|de)))\s+(\d{1,2})\s+(de\s+\d+(?:[.,]\d+)?\s*(?:m|ml|mètres?|metres?)(?![\p{L}\d²]).*)$/iu, "$2 $1 $3");
    // « sortie de toit zinc Ø 125 » (dictée remise au propre, sans article) : un nom au singulier en vaut un aussi.
    const unSeul = /^(?:une|un|l['’]|le|la)\s*(?=\p{L})/iu.test(parle) || /^\p{L}*[^sx\s\d]\s+(?:de|du|en|zinc|ø)\b/iu.test(parle);
    let lu = quantiteDite(parle.replace(/^(?:une|un)\s+(?=\p{L})/iu, ""));
    const mots = motsDeLArticle(lu.reste);
    if (mesureEnAttente && mots && lu.quantite === null) {
      const w1 = ouvrageNomme(ref, mots);
      if (w1 && (uniteDeLOuvrage(ref, w1.id) ?? mesureEnAttente.unite) === mesureEnAttente.unite) lu = { ...lu, ...mesureEnAttente };
    }
    if (mots) mesureEnAttente = null;
    // « UN » = 1 (Greg, 12 décembre 2026 : « un jambon sur le chéneau » partait sans quantité) : un article du lexique dit en
    // tête avec « un » ou « une » en vaut un, sauf un ouvrage qui se mesure (« une gouttière de 25 » attend ses mètres).
    if (lu.quantite === null && /^(?:une|un)\s+(?=\p{L})/iu.test(parle)) {
      const article = mots.split(/\s+(?:pour|sur)\s+/i)[0] ?? mots;
      const w0 = ouvrageNomme(ref, article);
      const mesure = w0?.params.some((x) => x.fromLineQuantity && /^(?:m|m2)$/.test(x.unit));
      const tete = [...mentionsDuPoste(article)].sort((a, b) => a.debut - b.debut)[0];
      if (!mesure && ((tete && tete.debut === 0 && famillesDuConcept(tete.id).some((x) => ref.families.some((f) => f.code === x))) || articleDuMetier(ref.trade, article)?.unite === "u")) lu = { ...lu, quantite: "1", unite: "u" };
    }
    // « une couverture ardoise 32x22, environ 54 m² » : une mesure dite seule est celle de l'ouvrage d'avant qui n'en a pas
    // encore (jamais perdue, jamais redemandée ; Greg, 29 novembre 2026 : « j'avais dit 54 m² et Mobiiz m'a redemandé la surface »).
    if (!mots && lu.quantite !== null && lu.unite !== "u") {
      const sans = [...lignes].reverse().find((l) => l.quantite === null && l.ouvrage && (uniteDeLOuvrage(ref, l.ouvrage) ?? lu.unite) === lu.unite);
      if (sans) Object.assign(sans, { quantite: lu.quantite, unite: lu.unite });
      // « 150 m² ardoise 32x22 » (sans « de ») : la mesure dite AVANT l'ouvrage va au suivant (Greg, 13 décembre 2026 ; avant :
      // perdue, puis « Surface du toit ? » redemandée).
      else mesureEnAttente = { quantite: lu.quantite, unite: lu.unite };
      continue;
    }
    if (!mots) continue;
    // « 10 m de gouttière zinc, finalement 8 m » : une correction dite remplace la quantité de la ligne d'avant, jamais une
    // ligne « Finalement » (lexique couverture, cas « correction_orale », Greg, 12 décembre 2026).
    if (lu.quantite !== null && lignes.length > 0 && /^(?:finalement|plutot|plutôt|enfin|pardon|non|en fait)$/i.test(mots.trim())) {
      const avant = lignes[lignes.length - 1]!;
      if (avant.unite === null || avant.unite === lu.unite) Object.assign(avant, { quantite: lu.quantite, unite: lu.unite });
      continue;
    }
    // Un poste dont le terme de tête est une fiche du lexique « à réviser » (« un jambonneau pour l'autre descente ») reste
    // une mention à part, telle que dite : jamais fusionnée dans l'ouvrage nommé après « pour » (lexique couverture, cas
    // « mention_double », Greg, 12 décembre 2026).
    const teteDuPoste = [...mentionsDuPoste(mots)].sort((a, b) => a.debut - b.debut)[0];
    // De même un mot d'atelier dit en tête avec sa quantité (« 1 jambon zinc » sous « 1 descente zinc 3 m ») : une mention à
    // part, jamais collée à la descente (rejeu Z-Greg-1 du 12 décembre 2026 : les tubes disparaissaient).
    const motDAtelierEnTete = teteDuPoste?.statut === "applique" && teteDuPoste.debut === 0 && lu.quantite !== null;
    if (motDAtelierEnTete && lignes.length > 0 && ref.families.some((f) => f.code === "downpipe_hopper")) {
      lignes.push({ ouvrage: null, mots: [mots], quantite: lu.quantite, unite: lu.unite });
      continue;
    }
    const teteSansPlace = teteDuPoste && (teteDuPoste.statut === "revue" || !famillesDuConcept(teteDuPoste.id).some((x) => ref.families.some((f) => f.code === x)));
    if (teteSansPlace && lignes.length > 0 && /\spour\s/i.test(mots.slice(teteDuPoste.fin)) && ref.families.some((f) => f.code === "downpipe_hopper")) {
      lignes.push({ ouvrage: null, mots: [mots], quantite: lu.quantite, unite: lu.unite });
      continue;
    }
    const w = ouvrageNomme(ref, mots);
    // Faux couvreur G1-r19 (5 décembre 2026) : « longueur environ 17 m » seul (l'artisan hésitait : « de largeur, de longueur
    // pardon ») devenait une ligne « Longueur ». Une dimension sans ouvrage ni donnée connue n'est ni une ligne ni une mesure
    // devinée : Mobiiz demande ce qu'elle mesure (largeur du toit ou rampant).
    if (!w && lu.quantite !== null && /^(?:longueur|largeur|hauteur|long|large)s?(?:\s+(?:environ|totale?|au total))?$/i.test(mots.trim())) continue;
    // « rampant 6 m », « rives sur tasseau des deux côtés » : une donnée d'un ouvrage déjà dit, jamais une fourniture
    // (couvreur testeur, chantier 4 : « Rampant 6 m » envoyé au négoce, puis le rampant redemandé).
    // Ce qui a son compte à lui (« 3 boîtes de crochets à agrafe ») est un article, jamais une donnée de l'ouvrage.
    const compte = lu.quantite !== null && lu.unite !== null && !/^(?:u|m|ml|m²|m2)$/i.test(lu.unite) && /^\s*(?:\d|un|deux|trois|quatre)/i.test(parle);
    // « Jambon sur chaque descente », puis « Dauphins en fonte » (banc T05 à la vraie IA, 26 décembre 2026) : les dauphins vont à
    // la descente (« avec dauphins »), jamais aux mots du jambon, où ils se perdaient.
    const petitArticle = (t: string) => articleDuMetier(ref.trade, t) !== null;
    const porteuse = !w && !compte && !pieceOuDejaCompte(ref.trade, parle) ? [...lignes].reverse().find((l) => l.ouvrage && !petitArticle(l.mots[0] ?? "") && Object.keys(donneesEcrites(ref.workItems.find((x) => x.id === l.ouvrage)!.params, parle)).length > 0) : undefined;
    if (porteuse) {
      // Collé par un espace : une virgule couperait la ligne pour le moteur (le format de l'ardoise ne se lirait plus).
      porteuse.mots[porteuse.mots.length - 1] += `${articleDuMetier(ref.trade, parle)?.unite === "u" ? " avec" : ""} ${parle.charAt(0).toLowerCase()}${parle.slice(1)}`;
      continue;
    }
    // « l'abergement de la cheminée », « une sortie de toit » : un ouvrage qui se compte en pièces, dit au singulier, en vaut un.
    const enPieces = w ? w.params.some((x) => x.fromLineQuantity && x.unit === "u") && !w.params.some((x) => x.fromLineQuantity && /^(?:m|m2)$/.test(x.unit)) : false;
    let { quantite, unite } = lu.quantite === null && unSeul && enPieces ? { quantite: "1", unite: "u" } : lu;
    // « deux noues de 6 m (chacune) » : un ouvrage qui se mesure au mètre, dit en pièces d'une longueur, fait N × L mètres.
    const auMetre = w ? w.params.some((x) => x.fromLineQuantity && x.unit === "m") && !w.params.some((x) => x.fromLineQuantity && x.unit === "u") : false;
    const longueur = /(?:^|\s)(?:de\s+)?(\d+(?:[.,]\d+)?)\s*(?:m|ml|mètres?|metres?)(?![\p{L}\d²])/iu.exec(lu.reste);
    // « 2 rives de 7 m » (le type de rive n'est pas dit : pas d'ouvrage) : 14 m de rives, jamais « 2 pièces ».
    const lineaireSansOuvrage = !w && /^(?:rives?|noues?|arêtiers?|aretiers?|faîtages?|faitages?)\b/i.test(mots);
    let motsDits = mots;
    // « 1 descente zinc de 3 m » : la longueur dite après le nombre est la hauteur de chaque descente (jamais redemandée).
    if (w && unite === "u" && longueur && w.params.some((x) => x.key === "hauteur_descente") && !/\bhaut/i.test(mots) && !/\bde\s+\d/i.test(mots)) motsDits = mots.replace(longueur[0], ` hauteur ${longueur[1]} m`).replace(/\s+/g, " ").trim();
    if ((w && auMetre || lineaireSansOuvrage) && unite === "u" && quantite && longueur) {
      quantite = String(Math.round(Number(quantite) * Number(longueur[1]!.replace(",", ".")) * 100) / 100);
      unite = "ml";
      if (lineaireSansOuvrage) motsDits = mots.replace(longueur[0], "").trim();
    }
    // Ce qui ne nomme ni un ouvrage ni une quantité (« avec les crochets », « crochet de 90 », « toit compliqué ») précise la
    // ligne d'avant (celle dont l'ouvrage porte ce qui est dit, sinon la dernière) : jamais un article envoyé tel quel.
    // « remplacement du faîtage 14 m…, tuiles romanes canal » : une couverture dite sans quantité, après un autre ouvrage
    // mesuré, dit le support de cet ouvrage (les tuiles sous le faîtage), jamais une couverture à commander : sinon « Surface
    // du toit ? » et « Quel produit pour : tuiles ? » (couvreur testeur, 28 novembre 2026, chantier 7).
    const couverture = w && w.section === "principal" && w.slots.some((sl) => w.triggers.includes(sl.family));
    const precedente = lignes[lignes.length - 1];
    // Le texte remis au propre (une ligne = un article, Greg, 13 décembre 2026, dictée losange 40×40) : jamais collé à la ligne
    // d'avant ; « Crochets inox 15 cm, crochets cosinus » est un article à lui, jamais des mots de l'ardoise.
    if (!unParLigne && !supports.has(seg) && w && couverture && quantite === null && precedente?.ouvrage && precedente.ouvrage !== w.id && precedente.quantite !== null && !lignes.some((l) => l.ouvrage === w.id)) {
      precedente.mots[precedente.mots.length - 1] += ` ${mots.charAt(0).toLowerCase()}${mots.slice(1)}`;
      continue;
    }
    // « un petit auvent en zinc en pied de pan » après un toit d'ardoise (Greg, 23 décembre 2026) : un autre ouvrage, dans une
    // autre matière, est une ligne à lui, jamais des mots de l'ardoise (sa surface se demande ou se dit ensuite).
    const matiere = /\b(zinc|cuivre|bac(?:\s+acier)?|ardoises?|tuiles?|fibro(?:ciment)?|plomb|alu(?:minium)?)\b/i.exec(mots)?.[1]?.toLowerCase().replace(/s$/, "");
    const autreOuvrage = !w && quantite === null && matiere && /\b(?:auvents?|terrasses?|appentis|marquises?|v[ée]randas?|abris?|annexes?|garages?|carports?|dépendances?|dependances?|préau|preau)\b/i.test(mots) && !lignes.some((l) => new RegExp(`\\b${matiere}`, "i").test(l.mots.join(" ")) && !/\b(?:faîtage|faitage|rive|noue|gouttière|gouttiere|descente)\b/i.test(l.mots.join(" ")));
    if (!unParLigne && autreOuvrage) {
      const couvre = ouvrageNomme(ref, `couverture ${matiere}`);
      const nom = /\bcouverture\b/i.test(mots) ? mots : `Couverture ${matiere} ${mots.charAt(0).toLowerCase()}${mots.slice(1)}`;
      lignes.push({ ouvrage: couvre?.section === "principal" ? couvre.id : null, mots: [nom], quantite: null, unite: null });
      continue;
    }
    // UN ARTICLE DU MÉTIER EST UNE LIGNE À LUI (test réel de Greg, 26 décembre 2026) : « les pattes », « les habillages de rive »,
    // « des noquets » que l'ouvrage d'avant ne porte pas ; avant, collés à ses mots, donc perdus sans rien dire.
    const porte = !unParLigne && !w && quantite === null ? [...lignes].reverse().find((l) => l.ouvrage && !petitArticle(l.mots[0] ?? "") && ouvragePorte(ref, ref.workItems.find((x) => x.id === l.ouvrage)!, mots)) : undefined;
    const aSaLigne = estUnMotDuMetier(ref.trade, mots) && (!porte || pieceOuDejaCompte(ref.trade, mots));
    if (!unParLigne && !w && quantite === null && lignes.length > 0 && !aSaLigne) {
      const cible = porte ?? lignes[lignes.length - 1]!;
      cible.mots[cible.mots.length - 1] += ` ${mots.charAt(0).toLowerCase()}${mots.slice(1)}`;
      continue;
    }
    // Un ouvrage pris pièce par pièce (les bandes zinc : solin, habillage, rive) : chaque pièce dite avec sa longueur est une
    // ligne à elle (Greg, 12 décembre 2026 : « solin 4 m, habillage bandeau 17 m, rive 5,50 m » fusionnés en « 4 m »).
    // « 8 points lumineux, 2 va-et-vient » (multimétier, 22 décembre 2026) : deux articles d'un même ouvrage, chacun compté à la
    // pièce sous son propre nom, restent deux lignes (avant : les va-et-vient perdus dans les points lumineux).
    const premierMot = (t: string) => sansAccent(t.toLowerCase()).split(/[^a-z0-9]+/).find((x) => x.length >= 3) ?? "";
    const autreArticle = (l: { mots: string[]; quantite: string | null; unite: string | null }) => quantite !== null && unite === "u" && l.quantite !== null && l.unite === "u" && premierMot(l.mots[0] ?? "") !== premierMot(mots);
    // « 24 crochets de gouttière » après la gouttière (banc G04) : l'accessoire compté par l'artisan est sa ligne, son nombre est final.
    const accessoireCompte = quantite !== null && unite !== "ml" && estUnAccessoireDuMetier(ref.trade, mots);
    const deja = w && !accessoireCompte && !unParLigne && !(w.perLine && quantite !== null) ? lignes.find((l) => l.ouvrage === w.id && !autreArticle(l)) : undefined;
    if (deja) {
      // « Gouttière, gouttière » : les mêmes mots redits ne s'ajoutent pas au nom (Greg, 20 décembre 2026, « autant de gouttière
      // de l'autre côté »).
      const redit = mots.charAt(0).toLowerCase() + mots.slice(1);
      if (!deja.mots.some((m) => sansAccent(m.toLowerCase()).includes(sansAccent(redit.toLowerCase())))) deja.mots.push(redit);
      if (!deja.quantite && quantite) Object.assign(deja, { quantite, unite });
      // « 10 m de gouttière zinc et 8 m de gouttière zinc » : deux mentions mesurées du même ouvrage s'additionnent (18 m),
      // jamais la seconde perdue (lexique couverture, cas « double_mention »).
      else if (deja.quantite && quantite && deja.unite === unite && unite !== "u") deja.quantite = String(Math.round((Number(deja.quantite.replace(",", ".")) + Number(quantite.replace(",", "."))) * 100) / 100);
      continue;
    }
    // Ce qui n'est ni un ouvrage, ni une quantité, ni un mot du métier (« bonjour », « voilà ») n'est pas un article.
    const vocab = vocabulaireDuMetier(ref);
    if (!w && quantite === null && !estUnMotDuMetier(ref.trade, mots) && !mots.split(/[^\p{L}]+/u).some((x) => x.length >= 4 && vocab.connus.has(sansAccent(x.toLowerCase())))) continue;
    lignes.push({ ouvrage: w?.id ?? null, mots: [motsDits], quantite, unite });
  }
  // Une croupe (ou une demi-croupe) a des arêtiers (OQLF ; `VOCABULAIRE_COUVREUR`) : dits sans leur longueur, la ligne
  // « Arêtiers » attend sa mesure, que le moteur demande (jamais une croupe restée dans les mots de l'ardoise, sans calcul).
  const aretier = ref.workItems.find((x) => x.id === "aretier");
  if (aretier && /\b(?:demi[\s-]?)?croupes?\b/.test(normalizeText(texte)) && !lignes.some((l) => l.ouvrage === "aretier")) {
    lignes.push({ ouvrage: "aretier", mots: ["Arêtiers de croupe"], quantite: null, unite: null });
  }
  // « Chien-assis, jouées en ardoise 3 m² en tout » (T18) : la même ardoise que le toit, en plus de sa surface ; jamais un second
  // toit dont le format se redemande.
  const FORMAT = /\d\s*[x×]\s*\d/;
  const toit = lignes.find((l) => l.ouvrage && /ardoise/i.test(l.mots.join(" ")) && FORMAT.test(l.mots.join(" ")) && l.quantite && /m²|m2/.test(l.unite ?? "") && !/jou[ée]es?/i.test(l.mots.join(" ")));
  if (toit) {
    for (const j of lignes.filter((l) => /jou[ée]es?/i.test(l.mots.join(" ")) && /ardoise/i.test(l.mots.join(" ")) && !FORMAT.test(l.mots.join(" ")) && l.quantite && /m²|m2/.test(l.unite ?? ""))) {
      toit.quantite = String(Math.round((Number(toit.quantite!.replace(",", ".")) + Number(j.quantite!.replace(",", "."))) * 100) / 100);
      toit.mots.push(`dont ${j.quantite} m² de jouées`);
      lignes.splice(lignes.indexOf(j), 1);
    }
  }
  return {
    source: "dictee",
    metier: ref.trade ?? null,
    lots: [],
    fiche: { donnees: [] },
    bref: [],
    questions: [],
    contexte: lieu ? { chantier: `à ${lieu.commune}` } : null,
    notes: [],
    lignes: lignes.map((l, i): LectureLigne => {
      // Une quantité en pièces (« deux chatières ») reste en pièces ; un ouvrage mesuré dit sans sa mesure prend son unité.
      const unite = l.unite ?? (l.ouvrage ? uniteDeLOuvrage(ref, l.ouvrage) : null);
      const designation = l.mots.join(", ");
      if (l.aSavoir) return { ref: `voix:${i + 1}`, dite: true, role: "hors_quantitatif", designation, quantite: null, unite: null, fournitures: [] };
      // Électricité (multimétier, Greg, 22 décembre 2026) : une ligne comptée qui nomme un point du §3 (prise, va-et-vient,
      // télérupteur…) se calcule comme le point lu dans un devis (ce qu'il contient, additionné).
      const point = ref.trade === "electrical" && l.quantite !== null && unite === "u" ? pointDuTexte(designation) : null;
      if (point) {
        return { ref: `voix:${i + 1}`, dite: true, role: "fourniture_et_pose", designation, quantite: l.quantite, unite, fournitures: [{ nom: designation, quantite: l.quantite, unite, ouvrage: point, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
      }
      return {
        ref: `voix:${i + 1}`,
        dite: true,
        role: "fourniture_et_pose",
        designation,
        quantite: l.quantite,
        unite,
        fournitures: [{ nom: designation, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }],
      };
    }),
  };
}

/**
 * Une dictée qui a quelque chose à CALCULER part au moteur : un ouvrage du métier dit avec sa mesure (« 50 m² d'ardoise »,
 * « 12 mètres de gouttière ») ; ce qui l'accompagne (« une gouttière bandeau de 25 ») part avec lui. Des articles comptés en
 * pièces (« 1 000 ardoises et 950 crochets ») ou flous (« Ardoise 5 et fruitier ») restent dans la conversation, qui les
 * demande ou les prend tels quels.
 */
export function dicteeVaAuMoteur(ref: Referential, texte: string): boolean {
  // « un pan de 12 m de long sur 5 m de rampant » : la surface se tire des côtés, comme dans la fiche (`ficheDeLaDictee`).
  const dit = toitDitCommeAUnCollegue(reprisesDites(nombresDits(texte)).replace(/ sur 2 côtés/g, "")).split("\n").map(surfaceParSesCotes).join("\n");
  const lignes = lectureDeLaDictee(ref, communeDiteDansLaDictee(dit)?.reste ?? dit).lignes;
  return lignes.some(
    (l) =>
      l.quantite !== null &&
      // Multimétier (22 décembre 2026) : une ligne rangée sur l'ouvrage de la fiche du métier, ou sur un point électrique.
      (l.fournitures[0]?.ouvrage != null ||
        (ouvrageNomme(ref, l.designation) !== null && (l.unite === "m²" || l.unite === "ml")) ||
        // « 18 ardoises 30x20 cassées à remplacer » : une réparation comptée en pièces (24 décembre 2026).
        /\b(?:ardoises?|tuiles?)\b.*\b(?:cass[ée]e?s?|remplacer|changer|remplacement)(?!\p{L})/iu.test(l.designation) ||
        // J4 (Greg, 12 décembre 2026 : « deux jambonneaux pour la descente zinc ») : une pièce comptée POUR un ouvrage du
        // métier (« pour la descente », « sur le chéneau ») part au moteur aussi : la liste se crée avec les valeurs par
        // défaut de l'ouvrage, jamais une phrase sans bouton ni une liste vide quand le code reprend la main.
        ouvrageDeDestination(ref, l.designation) !== null ||
        // « un jambon sur le chéneau » : un mot d'atelier du lexique que son poste rend sûr (« applique ») a sa place.
        mentionsDuPoste(l.designation).some((m) => m.debut === 0 && m.statut === "applique")),
  );
}

/**
 * UN CHANTIER EST DIT (essai vocal de Greg, 26 décembre 2026 : tout son chantier donné, puis « je n'ai pas trouvé de chantier »).
 * À la voix, un ouvrage du métier et une mesure suffisent : la description part à l'IA de la conversation, même quand le code
 * seul ne sait pas ranger la phrase.
 */
export function unChantierEstDit(ref: Referential, texte: string): boolean {
  const dit = nombresDits(texte);
  return uneMesureEstDite(texte) && dit.split(/[,.;:\n]|\bet\b/u).some((m) => ouvrageNomme(ref, m) !== null);
}
/** Une mesure ou un compte est dit, en chiffres ou en lettres ; jamais un format (« 32x22 »), un modèle (« HP10 ») ni des pans. */
export function uneMesureEstDite(texte: string): boolean {
  if (/(?:diz|douz|quinz|vingt|trent|quarant|cinquant|soixant|cent)aine/iu.test(texte)) return true;
  const t = nombresDits(texte).replace(/(?<!\p{L})(?:un|une)(?!\p{L})/giu, " ").replace(/\d+\s*[x×/]\s*\d+(?!\s*m)/giu, " ");
  const compte = String.raw`(?:\d+|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)`;
  return (
    /\d\s*(?:m(?![\p{L}])|m²|m2|ml(?!\p{L})|m[eè]tres?|carr[ée]s?|kg|bo[iî]tes?)/iu.test(t) ||
    /(?:fait|font|environ|surface(?:\s+de)?|peu\s+pr[eè]s)\s+\d/iu.test(t) ||
    new RegExp(String.raw`(?<![\p{L}\d])${compte}\s+(?!pans?(?!\p{L}))\p{L}{3,}s(?!\p{L})`, "iu").test(t)
  );
}

/** L'ouvrage nommé après « pour » ou « sur » dans une ligne (« Jambonneaux pour la descente zinc » → la descente). */
function ouvrageDeDestination(ref: Referential, designation: string) {
  const m = /\s(?:pour|sur)\s+(.+)$/i.exec(designation);
  return m ? ouvrageNomme(ref, m[1]!) : null;
}

/**
 * Le numéro d'un élément de plus : toujours après le plus grand déjà pris. RÈGLE CHANGÉE (27 décembre 2026) : avant, le nombre
 * d'éléments plus un ; après un retrait, l'élément suivant prenait le repère d'un autre (« enlève les chatières », puis « ajoute un
 * Velux » : le faîtage et le Velux disparaissaient de la liste enregistrée).
 */
export function numeroLibre(lignes: readonly { ref: string }[], prefixe: string): number {
  return Math.max(0, ...lignes.map((l) => Number(new RegExp(`^${prefixe}(\\d+)(?::|$)`).exec(l.ref)?.[1] ?? 0))) + 1;
}

/**
 * UNE VRAIE CONVERSATION, TOUJOURS OUVERTE (Greg, 28 novembre 2026 : « Ajoute un Velux » en fin de parcours, impossible) :
 * ce que l'artisan ajoute en cours de route (écrit ou dicté) rejoint la lecture comme une dictée, à la suite, sous des repères
 * neufs (« dit2:1 ») ; le moteur le range, pose seulement les questions de cet article, puis recalcule.
 */
export function ajouterALaLecture(ref: Referential, lecture: LectureDevis, texte: string): { lecture: LectureDevis; nouvelles: LectureLigne[] } {
  const numero = numeroLibre(lecture.lignes, "dit");
  const dites = lectureDeLaDictee(ref, dicteeAuPropre(ref, texte).texte).lignes.map((l, i) => ({ ...l, ref: `dit${numero}:${i + 1}` }));
  // Faux couvreur G1 (4 décembre 2026) : « ajoute les crochets de gouttière, les fonds et les naissances », la gouttière déjà
  // dite : une ligne SANS MESURE qui retombe sur un ouvrage déjà dit le précise (« Gouttières zinc avec crochets… »), jamais
  // un second ouvrage (avant : une seconde gouttière, comptée deux fois, puis retirée avec ses crochets).
  let lignes = lecture.lignes;
  const nouvelles: LectureLigne[] = [];
  for (const l of dites) {
    const w = l.quantite === null ? ouvrageNomme(ref, l.designation) : null;
    const cibles = w ? lignes.filter((x) => (x.dite || /^dit\d+:/.test(x.ref)) && ouvrageNomme(ref, x.designation)?.id === w.id) : [];
    if (cibles.length !== 1) {
      nouvelles.push(l);
      continue;
    }
    const cible = cibles[0]!;
    const mots = `${cible.designation} avec ${l.designation.charAt(0).toLowerCase()}${l.designation.slice(1)}`;
    lignes = lignes.map((x) => (x !== cible ? x : { ...x, designation: mots, fournitures: x.fournitures.map((f) => (f.nom === x.designation ? { ...f, nom: mots } : f)) }));
  }
  return { lecture: { ...lecture, lignes: [...lignes, ...nouvelles] }, nouvelles };
}

/**
 * MULTIMÉTIER, LA DICTÉE D'UN MÉTIER À FICHE (Greg, 22 décembre 2026 : « fais des tests aussi pour d'autres métiers ») :
 * peinture, plâtrerie, carrelage, plomberie, maçonnerie… Chaque morceau (virgule, « et », « avec », « plus ») est rapproché
 * de l'ouvrage de la fiche (`ouvrageDeLaFiche`) et garde sa quantité ; ce que la ligne dit des questions de la fiche
 * (« 2 couches », « 60x60 ») y est lu. Règles, toutes génériques :
 *  - « peinture murs et plafonds 170 m² » : un morceau sans nombre qui nomme le même ouvrage que le suivant lui est recollé ;
 *  - « dalle béton 30 m² avec hérisson et polyane » : un ouvrage dit sans mesure juste après un autre, dans la même unité, en
 *    prend la mesure (le hérisson et le film sous la même dalle) ;
 *  - « une douche », « un lavabo » : un ouvrage compté à la pièce dit au singulier en vaut un ;
 *  - un morceau qui ne nomme aucun ouvrage précise la ligne d'avant ; avec une quantité, il part tel que dit.
 */
function lectureDeFiche(ref: Referential, fiche: NonNullable<ReturnType<typeof ficheDeCalcul>>, texte: string, commune: string | null): LectureDevis {
  type Morceau = { texte: string; dit: string; lien: string; quantite: string | null; unite: string | null; ouvrage: OuvrageDeFiche | null };
  const brut = sansBruitsDeDictee(texte).replace(DIAMETRE_DIT, "$1$2 Ø$3");
  const parties = brut.split(/(\s*[,;:\n]+\s*|\s+(?:et|avec|plus|puis|ensuite)\s+)/i);
  const morceaux: Morceau[] = [];
  for (let i = 0; i < parties.length; i += 2) {
    const t = (parties[i] ?? "").trim();
    if (!/\p{L}{2,}|\d/u.test(t)) continue;
    const lien = normalizeText(parties[i - 1] ?? "").trim();
    const parle = t.replace(DEBUT_PARLE, "");
    const unSeul = /^(?:une?|l['’]|le|la)\s+(?=\p{L})/iu.test(parle);
    const lu = quantiteDite(parle.replace(/^(?:une?)\s+(?=\p{L})/iu, ""));
    const mots = motsDeLArticle(lu.reste) || lu.reste;
    const o = ouvrageDeLaFiche(fiche, mots);
    const unite = lu.unite === "u" && o && o.unite !== "u" ? null : lu.unite;
    const quantite = lu.quantite !== null && unite !== null ? lu.quantite : lu.quantite === null && unSeul && o?.unite === "u" ? "1" : lu.quantite;
    morceaux.push({ texte: mots, dit: parle, lien, quantite, unite: quantite === null ? null : (unite ?? (o?.unite === "u" ? "u" : o?.unite ?? null)), ouvrage: o });
  }
  const lignes: Morceau[] = [];
  for (let i = 0; i < morceaux.length; i++) {
    const m = morceaux[i]!;
    const suivant = morceaux[i + 1];
    if (m.quantite === null && suivant && suivant.lien === "et" && (!m.ouvrage || !suivant.ouvrage || m.ouvrage.id === suivant.ouvrage.id) && (m.ouvrage || suivant.ouvrage)) {
      suivant.texte = `${m.texte} et ${suivant.texte.charAt(0).toLowerCase()}${suivant.texte.slice(1)}`;
      suivant.ouvrage = suivant.ouvrage ?? m.ouvrage;
      continue;
    }
    const avant = lignes[lignes.length - 1];
    // « …170 m², 2 couches, avec impression » : un morceau qui ne nomme aucun ouvrage mais répond à une question de l'ouvrage
    // d'avant (un bouton de la fiche dit en entier) précise cette ligne, jamais une ligne à part (« Couches · 2 pièces »).
    if (!m.ouvrage && avant?.ouvrage && Object.keys(donneesDeLaFiche(fiche, avant.ouvrage.id, m.dit)).length > 0) {
      avant.texte = `${avant.texte}, ${m.dit.charAt(0).toLowerCase()}${m.dit.slice(1)}`;
      continue;
    }
    if (!m.ouvrage) {
      // « salle de bain complète : un wc… » : un titre en tête, sans quantité ni ouvrage, ne commande rien.
      if (m.quantite === null && !avant && i < morceaux.length - 1) continue;
      if (m.quantite === null && avant) {
        avant.texte = `${avant.texte} ${m.texte.charAt(0).toLowerCase()}${m.texte.slice(1)}`;
        continue;
      }
      lignes.push(m);
      continue;
    }
    if (m.quantite === null && avant?.quantite && avant.ouvrage && avant.ouvrage.id !== m.ouvrage.id && unitePareille(avant.unite, m.ouvrage.unite) && /^(?:avec|et|plus)$/.test(m.lien)) {
      m.quantite = avant.quantite;
      m.unite = avant.unite;
    }
    const deja = lignes.find((l) => l.ouvrage?.id === m.ouvrage!.id && l.quantite === null);
    if (deja && m.quantite !== null) {
      Object.assign(deja, { quantite: m.quantite, unite: m.unite, texte: `${deja.texte} ${m.texte}` });
      continue;
    }
    lignes.push(m);
  }
  const lignesLues = lignes.map((l, i): LectureLigne => {
    const designation = l.texte.charAt(0).toUpperCase() + l.texte.slice(1);
    const unite = l.unite ?? l.ouvrage?.unite ?? null;
    return {
      ref: `voix:${i + 1}`,
      dite: true,
      role: "fourniture_et_pose",
      designation,
      quantite: l.quantite,
      unite,
      // La quantité de la ligne est aussi celle de son ouvrage (une mesure corrigée ensuite les change toutes les deux).
      fournitures: [
        { nom: designation, quantite: l.ouvrage ? l.quantite : null, unite: l.ouvrage && l.quantite !== null ? unite : null, ouvrage: l.ouvrage?.id ?? null, emplacement: null, donnees: l.ouvrage ? donneesDeLaFiche(fiche, l.ouvrage.id, designation) : {}, attend: [], aPreciser: [], precision: null },
        // « Article écrit » (un WC, un lavabo, un radiateur) : l'ouvrage n'ajoute que sa pose, l'article lui-même part tel que dit
        // (règle numéro un : il ne disparaît jamais), comme le modèle le rend pour un devis.
        ...(l.ouvrage?.garde && l.quantite !== null ? [{ nom: designation, quantite: l.quantite, unite: l.unite ?? l.ouvrage.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] : []),
      ],
    };
  });
  return { source: "dictee", metier: ref.trade ?? null, lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: commune ? { chantier: `à ${commune}` } : null, notes: [], lignes: lignesLues };
}

type OuvrageDeFiche = NonNullable<ReturnType<typeof ouvrageDeLaFiche>>;
const unitePareille = (a: string | null, b: string) => {
  const u = (x: string) => (x === "m2" ? "m²" : x === "ml" || x === "m" ? "m" : x);
  return a !== null && u(a) === u(b);
};
