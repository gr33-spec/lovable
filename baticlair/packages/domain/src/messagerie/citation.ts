/**
 * UN E-MAIL LU COMME DANS MAIL OU OUTLOOK (Greg, 12 décembre 2026) : dans un fil, chaque message ne montre que son texte
 * NOUVEAU ; la citation de l'échange d'avant (« Le … a écrit : », « De : … Envoyé : … », « -----Original Message----- »,
 * les lignes « > », les blocs cités HTML de Gmail, Outlook, Apple Mail, Orange) et la signature reconnue sans risque
 * (« -- », « Envoyé de mon iPhone », mentions de confidentialité) sont repliées derrière un bouton discret.
 *
 * Règle de sûreté : on ne cache JAMAIS le texte nouveau. En cas de doute, on affiche ; s'il ne reste rien de nouveau une
 * fois la citation retirée, tout le message s'affiche.
 *
 * Aucun import : le site et le serveur s'en servent tels quels.
 */

export interface EmailLu {
  /** Ce que l'expéditeur vient d'écrire (jamais vide si le message a du texte). */
  nouveau: string;
  /** L'échange d'avant, cité ; null s'il n'y en a pas (ou en cas de doute). */
  cite: string | null;
  /** Signature et mentions légales reconnues sans risque ; null sinon. */
  signature: string | null;
}

/** Le séparateur posé à la place d'un bloc cité HTML : reconnu ensuite comme une citation. */
export const SEPARATEUR_CITATION = "-----Message d'origine-----";

const SEPARATEUR = /^-{2,}\s*(?:Message d'origine|Message original|Original Message|Mail original|Message transféré|Forwarded message|Courriel original|E-mail d'origine)\s*-{2,}$/i;
const ENTETE_DE = /^(?:De|From|Expéditeur)\s*:\s*\S/i;
const ENTETE_SUITE = /^(?:Envoyé|Envoyé le|Sent|Date|À|A|To|Objet|Subject|Cc)\s*:/i;
const ORANGE_MESSAGE_DU = /^Message du \d{1,2}\/\d{1,2}\/\d{2,4}/i;
const SOULIGNE = /^_{8,}$/;

const FIN_MOBILE = /^(?:Envoyée?s? (?:de|depuis) (?:mon|ma|un) (?:iPhone|iPad|smartphone|mobile|téléphone|Samsung|Galaxy|appareil|tablette)|Envoyée? (?:de|depuis) (?:Outlook|Yahoo|Mail|l'application|Orange|Free|SFR|Gmail)|Obtenir Outlook pour|Télécharger Outlook pour|Get Outlook for|Sent from my|Sent from Outlook|Sent from Yahoo)/i;
const MENTION_LEGALE = /(?:ce (?:message|courriel|mail|e-mail)\b[^\n]{0,200}(?:confidentiel|strictement réservé|à l'usage exclusif|destiné exclusivement)|(?:this|the) (?:e-?mail|message)\b[^\n]{0,200}(?:confidential|intended solely|intended only)|avant d'imprimer|pensez à l'environnement|merci de (?:le )?détruire|si vous (?:n'êtes pas|avez reçu ce)[^\n]{0,60}(?:destinataire|par erreur)|ne pas imprimer ce|please consider the environment)/i;

/** Les étiquettes ajoutées par Mobiiz dans un objet ou une citation, jamais montrées (« [Mobiiz] », « [Externe] »). */
export function sansPrefixeMobiiz(texte: string): string {
  return texte.replace(/\[(?:Mobiiz|Externe)\]\s?/gi, "");
}

const plat = (l: string) => l.replace(/[   ]/g, " ").replace(/\*/g, "").trim();

/**
 * Une ligne qui mêle le texte nouveau et le début d'une citation (« Merci, à bientôtLe 11 déc. … a écrit : », HTML
 * d'Outlook sans retour à la ligne) est coupée en deux, pour que la citation commence sur sa ligne.
 */
function couperLesLignesMelees(lignes: string[]): string[] {
  const sortie: string[] = [];
  for (const l of lignes) {
    if (/^\s*>/.test(l)) {
      sortie.push(l);
      continue;
    }
    // « Le » ou « On » en majuscule, collé au texte d'avant ou après une espace, jusqu'à « a écrit : ».
    const m = /(Le|On)\s[^\n]{3,300}?\s(?:a\s+écrit|wrote)\s*:/.exec(l);
    if (m) {
      const avant = l.slice(0, m.index);
      const apres = l.slice(m.index + m[0].length);
      if (avant.trim() || apres.trim()) {
        if (avant.trim()) sortie.push(avant.trimEnd());
        sortie.push(m[0]);
        if (apres.trim()) sortie.push(apres.trimStart());
        continue;
      }
    }
    // « …texte-----Original Message----- » collé.
    const s = /-{4,}\s*(?:Message d'origine|Original Message|Mail original|Message original)\s*-{4,}/i.exec(l);
    if (s && s.index > 0 && l.slice(0, s.index).trim()) {
      sortie.push(l.slice(0, s.index).trimEnd(), l.slice(s.index));
      continue;
    }
    sortie.push(l);
  }
  return sortie;
}

/** L'indice de la ligne où commence la citation, ou -1. */
function debutDeCitation(lignes: string[]): number {
  for (let i = 0; i < lignes.length; i++) {
    const p = plat(lignes[i]!);
    if (!p) continue;
    if (SEPARATEUR.test(p)) return i;
    // « Le … a écrit : » sur une ligne, ou coupé sur deux ou trois (Gmail coupe les lignes longues).
    if (/^(?:Le|On)\s/i.test(p)) {
      const bloc = [p, plat(lignes[i + 1] ?? ""), plat(lignes[i + 2] ?? "")];
      for (let n = 1; n <= 3; n++) {
        const joint = bloc.slice(0, n).join(" ");
        if (/^(?:Le|On)\s.{3,300}\s(?:a\s+écrit|wrote)\s*:\s*$/i.test(joint)) return i;
      }
    }
    // « De : … » suivi d'au moins deux lignes d'en-tête (Envoyé, À, Objet…) : Outlook, Orange, Free.
    if (ENTETE_DE.test(p) || ORANGE_MESSAGE_DU.test(p)) {
      let suites = 0;
      for (let j = i + 1; j <= i + 6 && j < lignes.length; j++) if (ENTETE_SUITE.test(plat(lignes[j]!))) suites++;
      if (suites >= 2 || (ORANGE_MESSAGE_DU.test(p) && ENTETE_DE.test(plat(lignes[i + 1] ?? "")))) {
        // Le trait « ________ » d'Outlook juste au-dessus fait partie de la citation.
        let k = i;
        while (k > 0 && (!plat(lignes[k - 1]!) || SOULIGNE.test(plat(lignes[k - 1]!)))) k--;
        return k < i && lignes.slice(k, i).some((l) => SOULIGNE.test(plat(l))) ? k : i;
      }
    }
    // Des lignes « > » : seulement si TOUT ce qui suit est cité (une réponse glissée entre deux citations reste visible).
    if (/^\s*>/.test(lignes[i]!)) {
      const reste = lignes.slice(i).filter((l) => l.trim());
      if (reste.every((l) => /^\s*>/.test(l))) return i;
      return -1;
    }
  }
  return -1;
}

/** L'indice de la ligne où commence la signature reconnue sans risque, ou -1. */
function debutDeSignature(lignes: string[]): number {
  for (let i = 1; i < lignes.length; i++) {
    const brut = lignes[i]!.replace(/[  ]/g, " ");
    const p = plat(brut);
    if (/^--\s?$/.test(brut.trimStart()) || FIN_MOBILE.test(p)) return i;
    // Un paragraphe de mentions légales (début de paragraphe seulement).
    if (p && !plat(lignes[i - 1]!)) {
      const paragraphe: string[] = [];
      for (let j = i; j < lignes.length && plat(lignes[j]!); j++) paragraphe.push(plat(lignes[j]!));
      if (MENTION_LEGALE.test(paragraphe.join(" "))) return i;
    }
  }
  return -1;
}

const nettoyer = (lignes: string[]) => lignes.join("\n").replace(/\n{3,}/g, "\n\n").trim();

/** Le texte d'un e-mail découpé en trois : le nouveau, la citation d'avant, la signature. */
export function lireEmail(texte: string | null | undefined): EmailLu {
  const brut = sansPrefixeMobiiz((texte ?? "").replace(/\r\n?/g, "\n"));
  if (!brut.trim()) return { nouveau: "", cite: null, signature: null };
  const lignes = couperLesLignesMelees(brut.split("\n"));
  const q = debutDeCitation(lignes);
  const avant = q >= 0 ? lignes.slice(0, q) : lignes;
  const cite = q >= 0 ? nettoyer(lignes.slice(q)) : null;
  // Le trait Outlook resté en bas du texte nouveau s'en va avec la citation.
  while (avant.length && (!plat(avant[avant.length - 1]!) || SOULIGNE.test(plat(avant[avant.length - 1]!)))) avant.pop();
  const s = debutDeSignature(avant);
  let nouveau = nettoyer(s >= 0 ? avant.slice(0, s) : avant);
  let signature = s >= 0 ? nettoyer(avant.slice(s)) || null : null;
  if (!nouveau && signature) {
    // Rien avant la « signature » : ce n'en est pas une, on l'affiche.
    nouveau = signature;
    signature = null;
  }
  if (!nouveau) return { nouveau: nettoyer(lignes), cite: null, signature: null };
  return { nouveau, cite: cite || null, signature };
}

/** Le début du texte nouveau, sur une ligne (la ligne repliée d'un message ancien). */
export function apercuEmail(texte: string | null | undefined, max = 110): string {
  const t = lireEmail(texte).nouveau.replace(/<https?:\/\/[^>\s]+>/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/* ------------------------------------------------------------------------------------- La mise en forme simple */

export type Morceau = { sorte: "texte"; texte: string } | { sorte: "gras"; texte: string } | { sorte: "lien"; texte: string; url: string };

/** Un paragraphe : ses morceaux, lignes gardées (« \n » dans les textes). */
export type Paragraphe = Morceau[];

function urlPropre(brut: string): { url: string; reste: string } {
  let u = brut;
  let reste = "";
  // Ponctuation de fin de phrase et parenthèse fermante sans ouvrante : hors du lien.
  while (/[.,;:!?)\]'»]$/.test(u) && !(u.endsWith(")") && u.includes("("))) {
    reste = u.slice(-1) + reste;
    u = u.slice(0, -1);
  }
  return { url: u.startsWith("www.") ? `https://${u}` : u, reste };
}

const hoteNu = (h: string) => h.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");

/**
 * LIEN DÉGUISÉ (recette de nuit, 25 décembre 2026, faille n° 6 de l'attaquant) : un lien écrit « mobiiz.fr/connexion »
 * qui mène à un autre site. Règle : si le libellé ressemble à une adresse web (il contient un nom de domaine) et que
 * ce domaine n'est pas celui de la vraie cible (ou un de ses parents), on affiche la vraie adresse, jamais le libellé.
 * Dans le doute (cible illisible), le libellé est tenu pour trompeur.
 */
export function libelleTrompeur(libelle: string, url: string): boolean {
  // Espaces invisibles retirés : « mobiiz\u200B.fr » se lit « mobiiz.fr ».
  const lu = libelle.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "").toLowerCase();
  const domaines = lu.match(/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu);
  if (!domaines) return false;
  // L'hôte de la cible, lu comme le navigateur : ce qui suit « :// », jusqu'au premier « / », « \ », « ? » ou « # », sans
  // ce qui précède « @ » ni le port.
  const autorite = /^https?:\/\/([^/\\?#]*)/i.exec(url.trim())?.[1];
  if (!autorite) return true;
  const cible = hoteNu(autorite.slice(autorite.lastIndexOf("@") + 1).replace(/:\d*$/, ""));
  if (!cible) return true;
  return domaines.some((d) => {
    const dit = hoteNu(d);
    return cible !== dit && !cible.endsWith(`.${dit}`);
  });
}

/** Un lien trop long se lit court : le domaine et le début du chemin. */
export function lienLisible(url: string): string {
  const sans = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  return sans.length > 42 ? `${sans.slice(0, 40)}…` : sans;
}

function avecGras(texte: string, sortie: Morceau[]) {
  const re = /(^|[\s(«"'])\*([^\s*](?:[^*\n]{0,120}?[^\s*])?)\*(?=$|[\s.,;:!?)»"'])/g;
  let i = 0;
  for (let m = re.exec(texte); m; m = re.exec(texte)) {
    const debut = m.index + m[1]!.length;
    if (debut > i) sortie.push({ sorte: "texte", texte: texte.slice(i, debut) });
    sortie.push({ sorte: "gras", texte: m[2]! });
    i = debut + m[2]!.length + 2;
  }
  if (i < texte.length) sortie.push({ sorte: "texte", texte: texte.slice(i) });
}

/** Une ligne de texte en morceaux : liens (nus, ou « libellé<url> » à la façon d'Outlook), gras (« *mot* »), texte. */
export function morceauxDuTexte(texte: string): Morceau[] {
  const sortie: Morceau[] = [];
  // « Voir la ligne<https://…> » : le mot collé devant prend le lien.
  const re = /(\S*?)\s?<(https?:\/\/[^>\s]+)>|https?:\/\/[^\s<>"]+|www\.[a-z0-9-]+\.[^\s<>"]+/gi;
  let i = 0;
  for (let m = re.exec(texte); m; m = re.exec(texte)) {
    if (m[2]) {
      const libelle = m[1] ?? "";
      const debut = m.index;
      if (debut > i) avecGras(texte.slice(i, debut), sortie);
      const { url } = urlPropre(m[2]);
      // Un libellé qui se fait passer pour une autre adresse : la vraie adresse s'affiche (lien déguisé).
      sortie.push({ sorte: "lien", texte: libelle && !/^https?:/i.test(libelle) && !libelleTrompeur(libelle, url) ? libelle : lienLisible(url), url });
      i = m.index + m[0].length;
    } else {
      if (m.index > i) avecGras(texte.slice(i, m.index), sortie);
      const { url, reste } = urlPropre(m[0]);
      sortie.push({ sorte: "lien", texte: lienLisible(url), url });
      if (reste) sortie.push({ sorte: "texte", texte: reste });
      i = m.index + m[0].length;
    }
  }
  if (i < texte.length) avecGras(texte.slice(i), sortie);
  // Les morceaux de texte qui se suivent n'en font qu'un.
  return sortie.reduce<Morceau[]>((acc, m) => {
    const d = acc[acc.length - 1];
    if (d && d.sorte === "texte" && m.sorte === "texte") d.texte += m.texte;
    else acc.push({ ...m });
    return acc;
  }, []);
}

/** Le texte en paragraphes (séparés par une ligne vide), chaque paragraphe en morceaux. */
export function paragraphesDuTexte(texte: string): Paragraphe[] {
  return texte
    .split(/\n\s*\n/)
    .map((p) => p.replace(/^\n+|\n+$/g, ""))
    .filter((p) => p.trim())
    .map((p) => morceauxDuTexte(p));
}

/** Une citation sans ses chevrons « > » (elle se lit dans un bloc en retrait). */
export function sansChevrons(texte: string): string {
  return texte
    .split("\n")
    .map((l) => l.replace(/^(\s*>\s?)+/, ""))
    .join("\n");
}

/* ------------------------------------------------------------------------------------------ Les pièces jointes */

/**
 * Une petite image au nom générique (« image001.png », « Outlook-logo.png », « signature.jpg ») ou minuscule est le logo
 * d'une signature, jamais une pièce jointe montrée. Une photo de chantier pèse toujours plus de 40 ko.
 */
export function estImageDeSignature(f: { nom: string; type?: string | null; taille?: number | null }): boolean {
  const image = /^image\//i.test(f.type ?? "") || /\.(png|jpe?g|gif|bmp|webp)$/i.test(f.nom);
  if (!image || f.taille == null) return false;
  if (f.taille < 12_000) return true;
  return f.taille < 40_000 && /^(?:image|img|outlook|logo|signature|sig|banniere|bannière|banner|facebook|linkedin|instagram|twitter|x)[\w .()-]*\.(png|jpe?g|gif|bmp|webp)$/i.test(f.nom.trim());
}

/* ----------------------------------------------------------------------------------------------- Le nom, l'avatar */

/** Les initiales d'un nom (« Gregory Roy » → « GR », « Tuilerie de l'Ouest » → « TO », « contact@x.fr » → « C »). */
export function initialesExpediteur(nom: string): string {
  const n = nom.trim();
  if (!n) return "?";
  if (n.includes("@") && !n.includes(" ")) return n[0]!.toUpperCase();
  const mots = n
    .replace(/\(.*?\)/g, " ")
    .split(/[\s\-_.]+/)
    .map((m) => m.replace(/^[^A-Za-zÀ-ÿ0-9]+/, ""))
    .filter((m) => m && !/^(?:de|du|des|la|le|les|l'|d'|et|sa|sarl|sas|eurl|sasu)$/i.test(m))
    .map((m) => m.replace(/^[ld]'/i, ""));
  const lettres = (mots.length ? mots : [n]).slice(0, 2).map((m) => m[0]!.toUpperCase());
  return lettres.join("") || "?";
}

/* ------------------------------------------------------------------------------------------------- Le HTML reçu */

const BLOCS_CITES = [
  /<div[^>]{0,2000}class=["'][^"']*\bgmail_quote\b/i,
  /<blockquote\b/i,
  /<div[^>]{0,2000}id=["']divRplyFwdMsg["']/i,
  /<div[^>]{0,2000}id=["']appendonsend["']/i,
  /<hr[^>]{0,2000}id=["']stopSpelling["']/i,
  /<div[^>]{0,2000}class=["'][^"']*\b(?:moz-cite-prefix|yahoo_quoted|ms-outlook-mobile-reference-message|OutlookMessageHeader|zmail_extra|protonmail_quote)\b/i,
  /<div[^>]{0,2000}id=["'](?:mail-editor-reference-message-container|reply-intro|_origin|isForwardContent|isReplyContent)["']/i,
  /<div[^>]{0,2000}style=["'][^"']*border-top\s*:\s*solid\s*#(?:E1E1E1|B5C4DF)[^"']*["']/i,
];

const ENTITES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", ecirc: "ê", ocirc: "ô", ucirc: "û", icirc: "î", laquo: "«", raquo: "»", rsquo: "’", lsquo: "‘", hellip: "…", euro: "€" };

/** Au-delà, le HTML reçu est coupé avant d'être lu (un vrai e-mail de négoce pèse quelques dizaines de Ko). */
const HTML_MAX = 200_000;

/** Le caractère d'une entité numérique ; rien pour un numéro qui n'existe pas (« &#x110000; ») ou un caractère de contrôle. */
function caractere(n: number): string {
  if (!Number.isInteger(n) || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) || (n < 32 && n !== 9 && n !== 10 && n !== 13)) return "";
  return String.fromCodePoint(n);
}

/**
 * Un « < » qui n'ouvre pas une balise (pas de « > » avant le « < » suivant) devient « &lt; », en un passage : après
 * lui, toute balise est fermée, et aucun motif ne relit la fin du message à chaque « < ».
 */
function sansChevronOrphelin(h: string): string {
  let sortie = "";
  let fait = 0;
  let ferme = h.indexOf(">");
  for (let i = h.indexOf("<"); i >= 0; ) {
    const suivant = h.indexOf("<", i + 1);
    if (ferme >= 0 && ferme < i) ferme = h.indexOf(">", i + 1);
    if (ferme < 0 || (suivant >= 0 && suivant < ferme)) {
      sortie += `${h.slice(fait, i)}&lt;`;
      fait = i + 1;
    }
    if (ferme < 0 && suivant < 0) break;
    i = suivant;
  }
  return sortie + h.slice(fait);
}

/**
 * Remplace chaque « ouvrant … fermant » par ce que rend `rendu`, en UN passage : un ouvrant sans fermant arrête la
 * recherche (plus aucun fermant après lui), au lieu de relire la fin du message à chaque ouvrant.
 */
function paires(h: string, ouvrant: RegExp, fermant: (m: RegExpExecArray) => string, rendu: (m: RegExpExecArray, contenu: string) => string): string {
  const bas = h.toLowerCase();
  const sansFermant = new Set<string>();
  let sortie = "";
  let fait = 0;
  ouvrant.lastIndex = 0;
  for (let m = ouvrant.exec(h); m; m = ouvrant.exec(h)) {
    const f = fermant(m);
    if (sansFermant.has(f)) continue;
    const debut = m.index + m[0].length;
    const fin = bas.indexOf(f, debut);
    if (fin < 0) { sansFermant.add(f); continue; }
    sortie += h.slice(fait, m.index) + rendu(m, h.slice(debut, fin));
    fait = fin + f.length;
    ouvrant.lastIndex = fait;
  }
  return sortie + h.slice(fait);
}

/** Les entités HTML d'un texte, lues (« &amp; », « &#46; », « &#x2e; »). */
function entitesLues(t: string): string {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_t, x: string) => caractere(parseInt(x, 16)))
    .replace(/&#(\d+);/g, (_t, d: string) => caractere(Number(d)))
    .replace(/&([a-z]+);/gi, (e, nom: string) => ENTITES[nom.toLowerCase()] ?? e);
}

/**
 * Le texte d'un e-mail qui n'a que du HTML : une ligne par bloc (Outlook écrit chaque ligne dans une « div »), liens
 * gardés (« libellé<url> »), gras gardé (« *mot* »), et le premier bloc cité (Gmail, Outlook, Apple Mail, Orange…)
 * précédé du séparateur « -----Message d'origine----- », pour être replié à l'affichage.
 */
export function texteDuHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  // Un e-mail hostile ne doit jamais geler le serveur (recette de nuit, 25 décembre 2026) : taille plafonnée, longues
  // suites d'espaces ramenées à 40 (sinon les motifs ci-dessous repartent de chaque espace).
  let h = sansChevronOrphelin(html.slice(0, HTML_MAX).replace(/\s{40,}/g, (e) => e.slice(0, 40)));
  h = paires(h, /<!--/g, () => "-->", () => "");
  h = paires(h, /<(style|script|head|title)\b/gi, (m) => `</${m[1]!.toLowerCase()}>`, () => "");
  const positions = BLOCS_CITES.map((re) => re.exec(h)?.index ?? -1).filter((p) => p >= 0);
  if (positions.length) {
    const p = Math.min(...positions);
    h = `${h.slice(0, p)}\n${SEPARATEUR_CITATION}\n${h.slice(p)}`;
  }
  h = paires(h, /<a\b[^>]{0,2000}href=["'](https?:\/\/[^"']{1,2000})["'][^>]{0,2000}>/gi, () => "</a>", (m, contenu) => {
    const url = m[1]!;
    const libelle = contenu.replace(/<[^>]{1,2000}>/g, "").trim();
    // Lien déguisé (libellé « mobiiz.fr », cible ailleurs) : la vraie adresse seule. Le libellé est jugé une fois ses
    // entités lues (« mobiiz&#46;fr »).
    if (libelleTrompeur(entitesLues(libelle), url)) return url;
    return !libelle || libelle.replace(/^https?:\/\//, "").replace(/\/$/, "") === url.replace(/^https?:\/\//, "").replace(/\/$/, "") ? url : `${libelle}\u0001${url}\u0002`;
  });
  h = paires(h, /<(b|strong)\b[^>]{0,2000}>/gi, (m) => `</${m[1]!.toLowerCase()}>`, (_m, c) => (c.replace(/<[^>]{1,2000}>/g, "").trim() ? `*${c.trim()}*` : c));
  h = h
    .replace(/<br\s*\/?>/gi, "\u0005")
    .replace(/<li\b[^>]{0,2000}>/gi, "\n• ")
    .replace(/<\/p>\s*/gi, "</p>\u0003")
    // Une suite de balises de bloc (« </div><div> ») fait UN retour à la ligne.
    .replace(/\s*(?:(?:<\/?(?:div|p|tr|li|h[1-6]|blockquote|table|tbody|thead|ul|ol|center|section|article)\b[^>]{0,2000}>|<hr\b[^>]{0,2000}>)\s*)+/gi, "\n")
    .replace(/<\/t[dh]>/gi, " ")
    .replace(/\n?\u0003\n?/g, "\n\n")
    .replace(/\u0005\n?/g, "\n")
    .replace(/<[^>]{1,2000}>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_t, x: string) => caractere(parseInt(x, 16)))
    .replace(/&#(\d+);/g, (_t, d: string) => caractere(Number(d)))
    .replace(/&([a-z]+);/gi, (t, e: string) => ENTITES[e.toLowerCase()] ?? t)
    .replace(/\u0001/g, "<")
    .replace(/\u0002/g, ">")
    .replace(/[ \t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return h || null;
}
