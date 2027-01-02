import { nombresDits } from "../lecture/nombres-dits.js";
/**
 * LA CONVERSATION APRÈS L'ANALYSE (Greg, 1er novembre 2026 : « MOBIIZ fonctionne comme ChatGPT ») : plusieurs questions
 * numérotées dans un seul message, l'artisan répond librement en une fois (texte ou dictée). Ce module relie chaque morceau
 * de la réponse à sa question, en CODE (zéro appel IA, zéro coût) :
 *  - « 1. zinc 2. 80 », « 1) … », « 1 : … », ou une ligne par réponse dans l'ordre des questions ;
 *  - sans numéro, un morceau va à la seule question dont il nomme un bouton ;
 *  - un bouton se reconnaît à son libellé, à sa valeur ou à un nombre seul ;
 *  - une valeur chiffrée garde son unité : une unité qui ne va pas (« % » pour une pente en degrés) n'est jamais convertie
 *    en silence, la question est reposée ; cm, mm et m se convertissent exactement.
 * JAMAIS une quantité ni une caractéristique inventée : ce qui n'est pas dit reste sans réponse, ce qui hésite entre deux
 * choix est reposé. Le serveur revalide chaque réponse au calcul (`reponses.N`) : ce module ne sauvegarde rien.
 */

export interface QuestionNumerotee {
  numero: number;
  cle: string;
  texte: string;
  /** `dit` : les mots de l'artisan pour ce bouton, donnés par la fiche du métier (jamais écrits dans ce module). */
  options: readonly { label: string; value: string; dit?: readonly string[] }[];
  /** L'unité de la valeur (« mm », « ° », « m2 », « u »), ou null. */
  unite: string | null;
  /** Ce qui peut s'écrire hors des boutons : une valeur chiffrée, un nom (modèle, teinte), une réponse écrite. */
  libre?: "number" | "text" | "written" | undefined;
  /** Comment CETTE donnée se dit hors des boutons (une taille en deux dimensions), donné par la fiche ; ce module n'importe rien. */
  lire?: ((dit: string) => { valeur: string | null; mots: string } | null) | undefined;
  /** Une valeur chiffrée sans boutons. */
  numerique?: boolean;
  /**
   * Une donnée DÉJÀ CONNUE (l'habitude de l'entreprise, dite dans le fil : « Épaisseur du zinc : 0,65 mm, comme d'habitude ») ou que ce devis
   * ne demande pas (la pose des crochets quand ils ne sont pas écrits). Greg, 17 novembre 2026 : « Mon cas zinc : il manque
   * "0,65 mm" et "crochets sur chevrons". Je veux les 6 comprises et confirmées en une ligne. » Elle n'est jamais posée ni
   * reposée ; elle est confirmée (ou changée) seulement quand l'artisan en nomme un bouton.
   */
  connue?: boolean;
}

export type StatutReponse = "compris" | "ambigu" | "sans_reponse";

export interface ReponseInterpretee {
  numero: number;
  cle: string;
  statut: StatutReponse;
  /** La valeur à envoyer (celle du bouton, ou le nombre « 38.5 », ou le texte écrit). */
  valeur: string | null;
  /** Ce que voit l'artisan (« Zinc », « 38,5° »). */
  libelle: string | null;
  /** Réponse hors des boutons (écrite ou chiffrée). */
  libreEcrite: boolean;
  /** Pourquoi la question est reposée, en une phrase. */
  raison: string | null;
}

/** Les lignes d'état montrées pendant la relecture (jamais le raisonnement). */
/** Greg, 6 novembre 2026 : quatre états courts, jamais le raisonnement. */
export const ETAPES_RELECTURE = ["Je relis le document…", "Je rattache les informations…", "Je vérifie les articles…", "Je mets la liste à jour…"] as const;

export const LONGUEUR_MAX_ECRITE = 300;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const NE_SAIT_PAS = /\b(?:je (?:ne )?sais pas|sais pas|aucune idee|j en sais rien|je ne connais pas|passe)\b/;

/** Découpe « 1. zinc 2) 80 3 : rouge » en morceaux numérotés ; null quand le texte n'a pas de numéros. */
export function morceauxNumerotes(texte: string, combien: number): Map<number, string> | null {
  const re = /(?:^|[\n;]|[.,]\s|\s)\s*(\d{1,2})\s*(?:[).:\-–]|\/)(?!\d)\s*/g;
  const reperes: { n: number; debut: number; fin: number }[] = [];
  let attendu = 1;
  for (const m of texte.matchAll(re)) {
    const n = Number(m[1]);
    // Un repère ne compte que s'il suit l'ordre (« 1 », puis « 2 »…) : « Ø 80 » ou « 2,5 m » ne coupent rien.
    if (n < 1 || n > combien || n < attendu) continue;
    reperes.push({ n, debut: m.index, fin: m.index + m[0].length });
    attendu = n + 1;
  }
  if (reperes.length === 0) return null;
  const out = new Map<number, string>();
  reperes.forEach((r, i) => {
    const suite = reperes[i + 1];
    const morceau = texte.slice(r.fin, suite ? suite.debut : undefined).trim().replace(/[;,.]$/, "").trim();
    if (morceau) out.set(r.n, morceau);
  });
  return out;
}

const UNITES: Readonly<Record<string, string>> = {
  mm: "mm",
  millimetre: "mm",
  millimetres: "mm",
  cm: "cm",
  centimetre: "cm",
  centimetres: "cm",
  m: "m",
  ml: "m",
  metre: "m",
  metres: "m",
  m2: "m2",
  "m²": "m2",
  "°": "°",
  degre: "°",
  degres: "°",
  "%": "%",
  pourcent: "%",
  kg: "kg",
};

const LONGUEURS: Readonly<Record<string, number>> = { mm: 1, cm: 10, m: 1000 };

/** Une question dont la réponse est une mesure (m, m², cm, mm, °, %, kg) : sa réponse est toujours un nombre. */
export function questionDeMesure(q: { unite: string | null }): boolean {
  const u = uniteDeQuestion(q.unite);
  return u !== null && ["mm", "cm", "m", "m2", "°", "%", "kg"].includes(u);
}

function uniteDeQuestion(u: string | null): string | null {
  if (!u || u === "u") return null;
  return UNITES[norm(u)] ?? norm(u);
}

/** Les nombres d'un morceau avec l'unité écrite juste après (« 38° », « 25 cm », « 1,5 m »). */
function nombres(morceau: string): { valeur: number; unite: string | null }[] {
  const out: { valeur: number; unite: string | null }[] = [];
  for (const m of morceau.matchAll(/(\d+(?:[.,]\d+)?)\s*(°|%|m²|m2|mm|cm|ml|kg|m\b|millim[eè]tres?|centim[eè]tres?|m[eè]tres?|degr[eé]s?|pour ?cent)?/gi)) {
    const brut = m[2] ? norm(m[2]).replace(/\s/g, "") : null;
    out.push({ valeur: Number(m[1]!.replace(",", ".")), unite: brut ? (UNITES[brut] ?? brut) : null });
  }
  return out;
}

const affiche = (v: number) => String(Math.round(v * 1000) / 1000).replace(".", ",");
// Jamais d'abréviation dans la discussion (Greg, 13 décembre 2026 : « Noté : 1 u. ») : « 3 mètres », « 1 » (le nom de la
// chose se dit dans la phrase, `phraseNoteeDe`).
const UNITES_EN_MOTS: Record<string, string> = { m: "mètres", ml: "mètres", m2: "m²", mm: "millimètres", cm: "centimètres", kg: "kilos", l: "litres" };
const libelleUnite = (u: string | null) => (!u || u === "u" ? "" : u === "°" ? "°" : ` ${UNITES_EN_MOTS[u] ?? u}`);

/** Une valeur chiffrée : un seul nombre, dans l'unité de la question (cm, mm et m convertis exactement). */
function valeurChiffree(q: QuestionNumerotee, morceau: string): Omit<ReponseInterpretee, "numero" | "cle"> {
  const u = uniteDeQuestion(q.unite);
  // « 17 m par 6,10 m » à « Surface du toit ? » (Greg, 20 décembre 2026, iPhone : « Ta réponse contient plusieurs valeurs ») :
  // deux longueurs dites pour une surface font leur produit (17 × 6,10 = 103,7 m²).
  const produit = u === "m2" ? surfaceDeDeuxLongueurs(morceau) : null;
  if (produit !== null) return { statut: "compris", valeur: String(produit), libelle: `${affiche(produit)} m²`, libreEcrite: true, raison: null };
  const ns = nombres(morceau);
  if (ns.length === 0) return { statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: "Je n'ai pas trouvé de valeur chiffrée dans ta réponse." };
  if (ns.length > 1 && new Set(ns.map((n) => n.valeur)).size > 1) return { statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: "Ta réponse contient plusieurs valeurs : laquelle je retiens ?" };
  const n = ns[0]!;
  let valeur = n.valeur;
  if (n.unite && u && n.unite !== u) {
    const de = LONGUEURS[n.unite];
    const vers = LONGUEURS[u];
    if (de === undefined || vers === undefined) {
      const attendue = u === "°" ? "en degrés" : `en ${libelleUnite(u).trim()}`;
      return { statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: `L'unité ne va pas : j'attends une valeur ${attendue}.` };
    }
    valeur = (n.valeur * de) / vers;
  }
  if (!(valeur > 0)) return { statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: "La valeur doit être plus grande que zéro." };
  return { statut: "compris", valeur: String(Math.round(valeur * 1000) / 1000), libelle: `${affiche(valeur)}${libelleUnite(u)}`, libreEcrite: true, raison: null };
}

/**
 * Une surface dite par ses deux côtés : « 17 m par 6,10 m », « 17 x 6,1 », « 17 m sur 6 m », « longueur 17 m largeur 6,10 m »,
 * « 17 m de long et 6,10 m de large ». Rend le produit (arrondi au centième), ou rien. Une seule mesure, ou une unité autre que
 * le mètre (cm, m²), ne donne rien : jamais un nombre deviné.
 */
export function surfaceDeDeuxLongueurs(texte: string): number | null {
  // « 2 pans de 17 m par 6 m » : la surface d'un pan fois le nombre de pans (Greg, 20 décembre 2026 : « si je lui donne autre
  // chose, ça doit le calculer »). « 60 + 40 m² » : la somme dite.
  const somme = texte.match(/^\s*(\d+(?:[.,]\d+)?)(?:\s*(?:m²|m2))?\s*(?:\+|plus|et)\s*(\d+(?:[.,]\d+)?)\s*(?:m²|m2|m[eè]tres?\s+carr[ée]s)?\s*$/iu);
  if (somme) return Math.round((Number(somme[1]!.replace(",", ".")) + Number(somme[2]!.replace(",", "."))) * 100) / 100;
  const c = deuxCotesDits(texte);
  if (!c) return null;
  const MOTS: Record<string, number> = { deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6 };
  const pans = texte.match(/\b(\d|deux|trois|quatre|cinq|six)\s+(?:pans?|c[oô]t[ée]s|versants?)(?!\p{L})/iu)?.[1];
  const n = pans ? (MOTS[pans.toLowerCase()] ?? Number(pans)) : 1;
  return Math.round(c.produit * n * 100) / 100;
}

/** Les deux côtés dits (voir `surfaceDeDeuxLongueurs`), avec le texte autour de la mesure (pour la retirer d'une dictée). */
export function deuxCotesDits(texte: string, o: { dicte?: boolean } = {}): { a: number; b: number; produit: number; avant: string; apres: string } | null {
  const t = texte.replace(/(\d+)\s*m(?:[eè]tres?)?\s+(\d{1,2})(?=\s*(?:$|[,.;]|à(?!\p{L})|\bet\b|\bde\s+large|\bpar\b|\bsur\b|[x×*]))/giu, "$1,$2 m");
  const N = "(\\d+(?:[.,]\\d+)?)";
  const U = "\\s*(?:m|m[eè]tres?)(?![\\p{L}\\d²])";
  const formes = [
    new RegExp(`(?:une\\s+|la\\s+)?longueur\\s+(?:de\\s+)?(?:environ\\s+)?${N}(?:${U})?[\\s,]*(?:et\\s+)?(?:une\\s+|la\\s+)?largeur\\s+(?:de\\s+)?(?:environ\\s+)?${N}(?:${U})?`, "iu"),
    new RegExp(`(?:une\\s+|la\\s+)?largeur\\s+(?:de\\s+)?(?:environ\\s+)?${N}(?:${U})?[\\s,]*(?:et\\s+)?(?:une\\s+|la\\s+)?longueur\\s+(?:de\\s+)?(?:environ\\s+)?${N}(?:${U})?`, "iu"),
    new RegExp(`(?:de\\s+)?${N}(?:${U})?\\s+de\\s+long(?:ueur)?[\\s,]*(?:et|sur|par|x|×)?\\s*${N}(?:${U})?\\s+de\\s+larg(?:e|eur)`, "iu"),
    // « rampant 3 m, largeur 4 m » (remise au propre, passe du 24 décembre 2026 : la terrasse zinc partait en « 4 ml »).
    new RegExp(`(?:rampants?|long(?:ueur)?|large(?:ur)?)\\s+(?:de\\s+)?(?:environ\\s+)?${N}(?:${U})[\\s,]*(?:et\\s+)?(?:rampants?|long(?:ueur)?|large(?:ur)?)\\s+(?:de\\s+)?(?:environ\\s+)?${N}(?:${U})?`, "iu"),
    // « 3 m de rampant par 5 m de largeur » (Greg, 23 décembre 2026) : chaque côté nommé.
    new RegExp(`${N}(?:${U})?\\s+de\\s+(?:rampants?|long(?:ueur)?|large(?:ur)?)[\\s,]*(?:et|sur|par|x|×)\\s*${N}(?:${U})?\\s+de\\s+(?:rampants?|long(?:ueur)?|large(?:ur)?)`, "iu"),
    new RegExp(`(?<![\\d,.])${N}(${U})?\\s*(par|sur|x|×|\\*)\\s*${N}(${U})?(?![\\d.,])`, "iu"),
  ];
  // Toutes les places de chaque forme : « ardoise 32x22, 2 pans de 12 m par 6 m » (Greg, 22 décembre 2026) : le format d'ardoise
  // vient d'abord, la mesure du toit après ; s'arrêter au premier « 32x22 » perdait la surface.
  const places = formes.flatMap((f, i) => [...t.matchAll(new RegExp(f.source, "giu"))].map((m) => [i, m] as const));
  for (const [i, m] of places) {
    let a: number, b: number;
    if (i === formes.length - 1) {
      // « 32 x 22 » sans unité est un format d'ardoise ; « 3 x 6 m » est un compte de pièces. Il faut un mètre écrit des deux
      // côtés (ou « par / sur » et un mètre), ou, en réponse à une question de surface, la mesure seule.
      const metres = Number(Boolean(m[2])) + Number(Boolean(m[5]));
      const seul = /^\s*\d+(?:[.,]\d+)?\s*(?:m|m[eè]tres?)?\s*(?:par|sur|x|×|\*)\s*\d+(?:[.,]\d+)?\s*(?:m|m[eè]tres?)?\s*$/iu.test(t);
      const ok = o.dicte ? metres === 2 || (metres === 1 && /par|sur/i.test(m[3]!)) : metres > 0 || seul;
      if (!ok) continue;
      a = Number(m[1]!.replace(",", "."));
      b = Number(m[4]!.replace(",", "."));
    } else {
      a = Number(m[1]!.replace(",", "."));
      b = Number(m[2]!.replace(",", "."));
    }
    if (a > 0 && b > 0) return { a, b, produit: Math.round(a * b * 100) / 100, avant: t.slice(0, m.index), apres: t.slice(m.index + m[0].length) };
  }
  return null;
}

const contient = (texte: string, mot: string) => {
  const m = norm(mot);
  if (!m) return false;
  return new RegExp(`(?:^|[^a-z0-9])${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-z0-9])`).test(texte);
};

/**
 * COMME ON LE DIT (vraies conversations du 26 décembre 2026 : « Demi-ronde. », « Espagne, premier choix. », « Zéro soixante-cinq. »
 * n'étaient reconnus par aucun bouton) : la ponctuation et les traits d'union ne comptent pas, « premier » est « 1er ».
 */
const commeDit = (s: string) =>
  norm(s)
    .replace(/(\d)[.,](?=\d)/g, "$1,")
    .replace(/[-–;:!?…]|[.,](?!\d)/g, " ")
    .replace(/\bpremi(?:er|ere)s?\b/g, "1er")
    .replace(/\b(?:deuxieme|second|seconde)s?\b/g, "2e")
    .replace(/\bdemie\b/g, "demi")
    .replace(/\s+/g, " ")
    .trim();

/** Les boutons nommés par le morceau : libellé entier, valeur, nombre seul, ou libellé sans sa parenthèse. */
function boutonsNommes(q: QuestionNumerotee, morceau: string): { label: string; value: string }[] {
  const t = commeDit(morceau).replace(/^(?:ou|et|puis|alors|donc)\s+/, "");
  // Une valeur nue (« 1 ») ne désigne un bouton que si elle n'est pas un simple rang caché (« 1 » = « Je façonne »).
  const exacts = q.options.filter((o) => commeDit(o.label) === t || (commeDit(o.value) === t && (!/^\d+$/.test(t) || contient(norm(o.label), t))));
  if (exacts.length) return exacts;
  // LE SENS (Greg, 16 novembre 2026 : « J'achète tout fait », « je pli ») : les mots de l'artisan viennent du bouton
  // (`dit`, écrit dans la fiche du métier). Ce module ne connaît aucun métier. Deux boutons dits à la fois : c'est un vrai
  // doute, la question est reposée avec ses boutons.
  const parMotsDits = q.options.filter((o) => (o.dit ?? []).some((m) => contient(t, m) || contient(t, commeDit(m))));
  if (parMotsDits.length) return parMotsDits;
  const parLibelle = q.options.filter((o) => contient(t, o.label) || contient(t, commeDit(o.label)) || contient(t, o.label.replace(/\s*\(.*?\)\s*/g, " ")));
  if (parLibelle.length) {
    // « Je façonne (bobine) » et « Je façonne » : le plus long libellé dit l'emporte.
    const plusLong = Math.max(...parLibelle.map((o) => norm(o.label).length));
    const meilleurs = parLibelle.filter((o) => norm(o.label).length === plusLong || !parLibelle.some((p) => p !== o && contient(norm(p.label), o.label)));
    return meilleurs;
  }
  const chiffres = nombres(morceau);
  if (chiffres.length === 1) {
    const n = chiffres[0]!;
    const u = uniteDeQuestion(q.unite);
    const de = n.unite ? LONGUEURS[n.unite] : undefined;
    const vers = u ? LONGUEURS[u] : undefined;
    const v = de !== undefined && vers !== undefined ? (n.valeur * de) / vers : n.valeur;
    // Le nombre doit se lire sur le bouton (« 0,65 mm », « Ø 80 ») : jamais le rang caché d'un bouton en mots.
    const parNombre = q.options.filter((o) => /^\d+(?:[.,]\d+)?$/.test(o.value) && Number(o.value.replace(",", ".")) === v && nombres(o.label).some((x) => x.valeur === Number(o.value.replace(",", "."))));
    if (parNombre.length) return parNombre;
  }
  // Les mots propres à un seul bouton (« bobine », « façonné »), jamais un mot commun à tous.
  // Singulier ou pluriel (« chevron » pour « Sur chevrons »).
  const racine = (m: string) => m.replace(/[sx]$/, "");
  const motsDe = (o: { label: string }) => commeDit(o.label.replace(/[()]/g, " ")).split(/[^a-z0-9]+/).filter((m) => m.length >= 4 || /^\d+(?:er|e)$/.test(m)).map(racine);
  const dits = new Set(t.split(/[^a-z0-9]+/).filter(Boolean).map(racine));
  // « Ardoise d'Angers » n'est pas « Ardoise NF » : un mot propre à un bouton ne le désigne que si le morceau ne dit rien
  // d'autre d'important (un mot de cinq lettres ou plus qui n'est ni dans ce bouton ni dans la question). Sinon c'est une
  // réponse écrite, ou une phrase à faire relire. « chevron » seul désigne bien « Sur les chevrons », même quand la
  // question dit déjà « sur les chevrons ou en façade » (jeu de test du 16 novembre 2026).
  const question = new Set(norm(q.texte).split(/[^a-z0-9]+/).filter(Boolean).map(racine));
  const autreChose = (o: { label: string }) => [...dits].some((m) => m.length >= 5 && !motsDe(o).includes(m) && !question.has(m));
  const propres = q.options.filter((o) => !autreChose(o) && motsDe(o).some((m) => dits.has(m) && q.options.filter((p) => motsDe(p).includes(m)).length === 1));
  return propres;
}

/**
 * « 1 de 3 m », « 2 descentes de 4 m », « 3 x 6 m » : un compte suivi d'une longueur. Rend le compte et la longueur (en m),
 * pour qu'une réponse à « Combien de… ? » donne aussi la longueur de l'ouvrage, jamais redemandée ensuite.
 */
export function mesureApresLeCompte(texte: string): { compte: string; longueur: string } | null {
  const m = /^\s*(\d+)\s*(?:[a-zàâçéèêëîïôûù]+\s+){0,2}(?:de|x|×|\*)\s*(\d+(?:[.,]\d+)?)\s*(?:m|ml|m[eè]tres?(?:\s+lin[eé]aires?)?)\s*$/i.exec(texte);
  return m ? { compte: m[1]!, longueur: m[2]!.replace(",", ".") } : null;
}

function interpreterUne(q: QuestionNumerotee, morceau: string | undefined): ReponseInterpretee {
  const base = { numero: q.numero, cle: q.cle };
  const ecritTelQuel = morceau;
  // « Zéro soixante-cinq », « trois mètres » : les nombres dits en lettres ; ce qui s'écrit librement garde ses mots.
  if (morceau) morceau = nombresDits(morceau);
  if (!morceau || !morceau.trim()) return { ...base, statut: "sans_reponse", valeur: null, libelle: null, libreEcrite: false, raison: null };
  const t = norm(morceau);
  if (NE_SAIT_PAS.test(t)) return { ...base, statut: "sans_reponse", valeur: null, libelle: null, libreEcrite: false, raison: "Tu ne sais pas encore : la ligne restera à vérifier dans ta liste." };
  // La taille d'une fenêtre de toit se dit par son code ou ses deux dimensions (« MK08 », « 114 par 118 »), sans toucher
  // « Autre » (Greg, 26 décembre 2026).
  const taille = q.lire?.(morceau);
  if (taille) {
    const bouton = q.options.find((o) => o.value === taille.valeur);
    return bouton ? { ...base, statut: "compris", valeur: bouton.value, libelle: bouton.label, libreEcrite: false, raison: null } : { ...base, statut: "compris", valeur: taille.mots, libelle: taille.mots, libreEcrite: true, raison: null };
  }
  // « 1 de 3 m » à « Combien de descentes ? » (Greg, 13 décembre 2026, iPhone : « Noté : 3 », puis la question reposée) : le
  // compte est le nombre qui vient avant « de », la longueur après est celle de l'ouvrage (`mesureApresLeCompte`).
  const compte = (!q.unite || q.unite === "u") && mesureApresLeCompte(morceau);
  if (compte) morceau = compte.compte;
  // Une unité écrite qui ne va pas (« 35 % » pour une pente en degrés) : reposée avant tout bouton, jamais convertie en silence.
  const u = uniteDeQuestion(q.unite);
  const ecrites = nombres(morceau).filter((n) => n.unite && u && n.unite !== u && (LONGUEURS[n.unite] === undefined || LONGUEURS[u] === undefined));
  if (ecrites.length > 0) return { ...base, ...valeurChiffree(q, morceau) };
  if (q.options.length > 0) {
    const nommes = boutonsNommes(q, morceau);
    const uniques = [...new Map(nommes.map((o) => [o.value, o])).values()];
    if (uniques.length === 1) return { ...base, statut: "compris", valeur: uniques[0]!.value, libelle: uniques[0]!.label, libreEcrite: false, raison: null };
    if (uniques.length > 1) return { ...base, statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: `J'hésite entre ${uniques.map((o) => `« ${o.label} »`).join(" et ")}.` };
  }
  // Une question de mesure (« Surface du toit ? » en m²) attend un nombre, même quand « Autre » s'écrit : « je t'ai donné la
  // longueur et la largeur » n'est jamais noté comme réponse (Greg, 20 décembre 2026, iPhone : « Noté : la largeur. »).
  if (q.libre === "number" || (q.numerique && q.options.length === 0) || questionDeMesure(q)) return { ...base, ...valeurChiffree(q, morceau) };
  if (q.libre === "text" || q.libre === "written") {
    const ecrit = ecritTelQuel!.trim().replace(/\s*[.!…]+$/, "");
    if (ecrit.length < 2) return { ...base, statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: "Ta réponse est trop courte : précise-la." };
    if (ecrit.length > LONGUEUR_MAX_ECRITE) return { ...base, statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: `Réponse trop longue : ${LONGUEUR_MAX_ECRITE} caractères au plus.` };
    return { ...base, statut: "compris", valeur: ecrit, libelle: ecrit, libreEcrite: true, raison: null };
  }
  return { ...base, statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: q.options.length ? `Je n'ai pas reconnu ta réponse : ${q.options.map((o) => `« ${o.label} »`).join(", ")} ?` : "Je n'ai pas reconnu ta réponse." };
}

/**
 * Relie la réponse libre de l'artisan aux questions posées. Avec des numéros : chaque morceau à sa question. Sans numéro et
 * une seule question : tout le texte. Sans numéro et plusieurs questions : une ligne par question dans l'ordre quand le
 * nombre de lignes est celui des questions, sinon chaque morceau va à la SEULE question dont il nomme un bouton.
 */
export function interpreterReponsesNumerotees(toutes: readonly QuestionNumerotee[], brut: string): ReponseInterpretee[] {
  // « vingt et un » ne se coupe pas au « et » ; une question qui attend des mots les garde tels qu'écrits.
  const texte = toutes.some((q) => q.libre === "text" || q.libre === "written") ? brut : nombresDits(brut);
  const connues = toutes.filter((q) => q.connue);
  if (connues.length === 0) return interpreterLesOuvertes(toutes, texte);
  const ouvertes = toutes.filter((q) => !q.connue);
  const rien = (q: QuestionNumerotee): ReponseInterpretee => ({ numero: q.numero, cle: q.cle, statut: "sans_reponse", valeur: null, libelle: null, libreEcrite: false, raison: null });
  // Des réponses numérotées (« 1. … 2. … ») visent les questions posées : rien n'est cherché ailleurs.
  if (ouvertes.length > 0 && morceauxNumerotes(texte, Math.max(...ouvertes.map((q) => q.numero)))) {
    const lues = interpreterLesOuvertes(ouvertes, texte);
    return toutes.map((q) => lues.find((r) => r.numero === q.numero) ?? rien(q));
  }
  // Un morceau va à une donnée connue quand il nomme UN bouton d'UNE SEULE d'entre elles et qu'aucune question posée ne
  // reconnaît ce bouton. Un nombre seul (« 1 ») ne vaut que pour une mesure (« 0,65 » → « 0,65 mm »), jamais pour un compte.
  const morceaux = texte.split(/\n|;|,(?!\d)|\bet\b/).map((l) => l.trim()).filter(Boolean);
  const nomme = (q: QuestionNumerotee, m: string) => {
    const b = boutonsNommes(q, m);
    return new Set(b.map((o) => o.value)).size === 1 ? b[0]! : null;
  };
  const mesure = (q: QuestionNumerotee) => Boolean(q.unite) && q.unite !== "u";
  const prises = new Map<number, { label: string; value: string }>();
  const restent: string[] = [];
  for (const m of morceaux) {
    const nu = /^\d+(?:[.,]\d+)?$/.test(m.trim());
    const cibles = ouvertes.some((q) => q.options.length > 0 && nomme(q, m)) ? [] : connues.filter((q) => !prises.has(q.numero) && q.options.length > 0 && (!nu || mesure(q)) && nomme(q, m));
    if (cibles.length === 1) prises.set(cibles[0]!.numero, nomme(cibles[0]!, m)!);
    else restent.push(m);
  }
  // Le reste se lit comme avant, sur les seules questions posées (le même découpage : l'ordre des réponses est gardé).
  const lues = prises.size === 0 ? interpreterLesOuvertes(ouvertes, texte) : restent.length ? interpreterLesOuvertes(ouvertes, restent.join(", ")) : ouvertes.map(rien);
  return toutes.map((q) => {
    const b = prises.get(q.numero);
    if (b) return { numero: q.numero, cle: q.cle, statut: "compris", valeur: b.value, libelle: b.label, libreEcrite: false, raison: null };
    return lues.find((r) => r.numero === q.numero) ?? rien(q);
  });
}

/** La lecture des questions posées (voir `interpreterReponsesNumerotees`, qui écarte d'abord ce qui vise une donnée connue). */
function interpreterLesOuvertes(questions: readonly QuestionNumerotee[], texte: string): ReponseInterpretee[] {
  if (questions.length === 0) return [];
  const parNumero = morceauxNumerotes(texte, Math.max(...questions.map((q) => q.numero)));
  if (parNumero) return questions.map((q) => interpreterUne(q, parNumero.get(q.numero)));
  if (questions.length === 1) return [interpreterUne(questions[0]!, texte)];
  const lignes = texte.split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  if (lignes.length === questions.length) return questions.map((q, i) => interpreterUne(q, lignes[i]));
  // PAR L'ORDRE ET PAR LE SENS (Greg, 16 novembre 2026 : « J'achète tout fait, 0,65, 1, chevron, ou je pli, bord de mer »).
  const morceaux = texte.split(/\n|;|,(?!\d)|\bet\b/).map((l) => l.trim()).filter(Boolean);
  // Autant de morceaux que de questions : chacun répond à la sienne, dans l'ordre.
  // Une réponse ÉCRITE (teinte, modèle) n'est prise par l'ordre que si elle est brève : une phrase entière (« et les tuiles
  // rouge vieilli ») est laissée à la relecture du serveur, qui n'en garde que les mots utiles, ou reposée.
  const breve = (m: string) => m.split(/\s+/).length <= 3;
  const parOrdre =
    morceaux.length === questions.length
      ? questions.map((q, i): ReponseInterpretee => {
          const r = interpreterUne(q, morceaux[i]);
          return r.statut === "compris" && r.libreEcrite && (q.libre === "text" || q.libre === "written") && !breve(morceaux[i]!) ? { ...r, statut: "ambigu", valeur: null, libelle: null, libreEcrite: false, raison: "Redis-le en quelques mots." } : r;
        })
      : null;
  // Sinon, ou si l'ordre ne donne rien : chaque morceau va à la question dont il nomme un bouton ; quand plusieurs
  // questions le reconnaissent, la première qui suit la dernière réponse rangée.
  const pris = new Map<number, string>();
  let suivant = 0;
  for (const m of morceaux) {
    const cibles = questions.map((q, i) => ({ q, i })).filter(({ q }) => !pris.has(q.numero) && (q.options.length > 0 ? new Set(boutonsNommes(q, m).map((o) => o.value)).size === 1 : Boolean(q.numerique || q.libre === "number") && /^\D{0,12}\d+(?:[.,]\d+)?\D{0,14}$/.test(m)));
    const cible = cibles.length === 1 ? cibles[0] : (cibles.find((c) => c.i >= suivant) ?? cibles[0]);
    if (!cible) continue;
    pris.set(cible.q.numero, m);
    suivant = cible.i + 1;
  }
  // Un seul morceau que nul bouton ne reconnaît : c'est la réponse à la question posée (la première).
  if (morceaux.length === 1 && pris.size === 0) pris.set(questions[0]!.numero, morceaux[0]!);
  const parSens = questions.map((q) => interpreterUne(q, pris.get(q.numero)));
  // Greg, 16 novembre 2026 (soir) : « si ma réponse correspond à un bouton de la question, prends-la ». Les deux lectures
  // passent d'abord la garde du nombre nu, puis on garde celle qui range le plus de réponses SUR UN BOUTON (un bouton
  // reconnu vaut plus qu'un mot recopié par l'ordre) : « 1 » va au nombre de descentes, pas à la gouttière « de 1 cm ».
  const poids = (rs: readonly ReponseInterpretee[]) => rs.reduce((n, r) => n + (r.statut !== "compris" ? 0 : r.libreEcrite ? 1 : 2), 0);
  const ordre = parOrdre ? sansNombreNuHorsBouton(questions, texte, parOrdre) : null;
  const sens = sansNombreNuHorsBouton(questions, texte, parSens);
  return ordre && poids(ordre) >= poids(sens) ? ordre : sens;
}

/**
 * PLUSIEURS RÉPONSES D'UN COUP (recette en ligne du 16 novembre 2026 : « 0,65 » rangé comme un rampant de 0,65 m, « 1 » comme
 * une gouttière de 1 cm). Un nombre nu, rangé par l'ordre, n'est pas pris pour une question À BOUTONS dont il n'est aucun
 * bouton : cette question est reposée, seule. Il est pris si l'artisan a écrit l'unité (« 6,2 m »), s'il a numéroté ses
 * réponses, ou s'il ne répond qu'à une question. Vaut pour la lecture du code comme pour celle du modèle.
 */
export function sansNombreNuHorsBouton(questions: readonly QuestionNumerotee[], texte: string, reponses: readonly ReponseInterpretee[]): ReponseInterpretee[] {
  const morceaux = texte.split(/\n|;|,(?!\d)|\bet\b/).map((l) => l.trim()).filter(Boolean);
  if (questions.length < 2 || morceaux.length < 2 || morceauxNumerotes(texte, Math.max(...questions.map((q) => q.numero)))) return [...reponses];
  const dits = nombres(texte).filter((n) => n.unite);
  return reponses.map((r) => {
    const q = questions.find((x) => x.numero === r.numero);
    if (!q || r.statut !== "compris" || !r.libreEcrite || q.options.length === 0) return r;
    const reposee = { ...r, statut: "ambigu" as const, valeur: null, libelle: null, libreEcrite: false, raison: `Je n'ai pas reconnu ta réponse : ${q.options.map((o) => `« ${o.label} »`).join(", ")} ?` };
    // Des boutons tous chiffrés (« 1 », « 2 », « 3 ») : un mot sans chiffre rangé par l'ordre (« chevron ») n'y répond pas.
    if (q.options.every((o) => /^\d+(?:[.,]\d+)?$/.test(o.value) && /\d/.test(o.label)) && !/\d/.test(r.valeur ?? "")) return reposee;
    if (!(q.numerique || q.libre === "number")) return r;
    const u = uniteDeQuestion(q.unite);
    const avecUnite = dits.some((n) => {
      const de = LONGUEURS[n.unite!];
      const vers = u ? LONGUEURS[u] : undefined;
      const v = n.unite === u || de === undefined || vers === undefined ? n.valeur : (n.valeur * de) / vers;
      return Math.abs(v - Number(r.valeur)) < 1e-9;
    });
    return avecUnite ? r : reposee;
  });
}

/** « Noté : … » en UNE ligne (Greg, 16 novembre 2026 : elle confirme ce qu'elle a compris, elle ne reliste jamais tout). */
/**
 * La confirmation humaine d'une réponse chiffrée (Greg, 13 décembre 2026) : « Noté : 1 feuille de zinc pour l'entourage de ta
 * cheminée. », « Noté : 2 descentes. », « Noté : hauteur d'une descente, 3 mètres. » ; un bouton en mots se redit tel quel.
 */
export function phraseNoteeDe(question: string, libelle: string, nom?: string | null): string {
  if (!/^\d/.test(libelle)) return libelle;
  const n = /^(\d+(?:[.,]\d+)?)\s*(.*)$/.exec(libelle)!;
  const un = Number(n[1]!.replace(",", ".")) <= 1;
  const combien = /^(?:(pour [^,?]+),\s*)?combien de ([^?]+?)(?:\s+(?:te |vous )?faut-il| as-tu| y a-t-il| en tout)?\s*\??\s*$/i.exec(question.trim());
  if (combien && !n[2]) {
    const chose = combien[2]!.trim().replace(/^(\p{L}+?)s\b/u, (m, s: string) => (un ? s : m));
    return `${n[1]} ${chose}${combien[1] ? ` ${combien[1].charAt(0).toLowerCase()}${combien[1].slice(1)}` : ""}`;
  }
  const sujet = (nom ?? question).replace(/\s*\?\s*$/, "").trim();
  return `${sujet.charAt(0).toLowerCase()}${sujet.slice(1)}, ${libelle}`;
}

export function phraseNotee(libelles: readonly string[]): string {
  return libelles.length ? `Noté : ${libelles.join(", ")}.` : "";
}

/** Le message de l'assistant : les questions numérotées, en un seul message. */
export function messageDesQuestions(questions: readonly QuestionNumerotee[], relance = false): string {
  const tete = relance
    ? questions.length > 1
      ? "Il me manque encore ces réponses :"
      : "Il me manque encore une réponse :"
    : questions.length > 1
      ? `J'ai ${questions.length} questions pour finir ta liste. Réponds à tout en une fois, avec les numéros :`
      : "J'ai une question pour finir ta liste :";
  return [tete, ...questions.map((q) => `${q.numero}. ${q.texte}${q.options.length ? ` (${q.options.map((o) => o.label).join(", ")})` : ""}`)].join("\n");
}

/**
 * UN MOT MAL ENTENDU N'EST PAS UNE RÉPONSE (vraies conversations du 26 décembre 2026 : « Demi-ronde » transcrit « Demeure »,
 * noté tel quel). À la voix, sur une question à boutons, un ou quelques mots qui n'en nomment aucun se font redire UNE fois ;
 * redits, ils sont pris comme il les dit. Une phrase plus longue part à la compréhension du chantier, comme avant.
 */
export function reponseMalEntendue(texte: string, question: QuestionNumerotee): boolean {
  if (question.options.length === 0 || /\d/.test(texte) || NE_SAIT_PAS.test(norm(texte))) return false;
  if (texte.trim().split(/\s+/).length > 5) return false;
  // Une consigne ou une parole adressée à Mobiiz n'est pas une réponse mal entendue.
  if (/\b(?:ajoute|rajoute|retire|enleve|supprime|mets|change|modifie|finalement|plutot|veux|voudrais|prefere|prends|attends?|tu (?:m entends?|comprends|peux|es|fais|sais|crois|as)|bonjour|merci|pourquoi|c est quoi)\b/.test(norm(texte))) return false;
  const r = interpreterReponsesNumerotees([question], texte)[0];
  return !r || r.libreEcrite || r.statut !== "compris";
}
