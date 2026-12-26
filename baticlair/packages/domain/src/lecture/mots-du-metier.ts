import type { Question } from "../referential/engine.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import type { Referential } from "../referential/model.js";
import { motsDuMetier, type ArticleDuMetier, type DejaCompte } from "../referential/mots.js";
import { normalizeText } from "../trades/trade-profile.js";
import { ouvrageNomme } from "./par-le-code.js";
import type { LectureLigne } from "./lecture.js";
import { PANS_DITS_KEY } from "./geometrie-du-toit.js";

/**
 * LES MOTS DU MÉTIER, D'ABORD GRÂCE AU CHANTIER (test réel de Greg, 26 décembre 2026). Passe sur les lignes DITES par l'artisan
 * (jamais un devis, jamais une ligne écrite à la main), avant le rangement :
 * - un article déjà compté par un ouvrage du chantier (« les pattes » d'un joint debout) quitte les lignes ; Mobiiz le dit avec
 *   ses quantités, l'artisan peut les changer ;
 * - une pièce dont il manque la matière (« habillage de rive ») a UNE question pour toutes ses lignes ; sa longueur vient du toit
 *   (rampant, longueur) quand il est simple, sinon elle se demande.
 * Rien n'est inventé : sans réponse, la ligne garde ses mots.
 */
const mots = (t: string) => normalizeText(t).replace(/[^a-z0-9]+/g, " ").trim();
const valeurDe = (v: EngineAnswer | undefined): string | null => {
  const brut = v && typeof v === "object" && "value" in v ? (v as { value: unknown }).value : v;
  return typeof brut === "string" && brut.trim() ? brut.trim() : null;
};
const nombre = (v: string | null): number | null => {
  const m = /^\s*(\d+(?:[.,]\d+)?)/.exec(v ?? "");
  const x = m ? Number(m[1]!.replace(",", ".")) : NaN;
  return Number.isFinite(x) && x > 0 ? x : null;
};
const enTexte = (x: number) => String(Math.round(x * 100) / 100);

/** L'article du métier dit en tête d'une ligne (« Noquets », « Les moignons ») ; null pour un mot inconnu. */
export function articleDuMetier(metier: string | null | undefined, designation: string): ArticleDuMetier | null {
  const t = mots(designation);
  return motsDuMetier(metier)?.articles.find((a) => a.mots.test(t)) ?? null;
}
export function motAmbigu(metier: string | null | undefined, designation: string) {
  const t = mots(designation);
  return motsDuMetier(metier)?.ambigus.find((a) => a.mots.test(t)) ?? null;
}
/** Un mot du métier, quel qu'il soit : sa réponse vaut pour CE chantier, jamais une habitude de l'entreprise. */
export function estUnMotDuMetier(metier: string | null | undefined, designation: string): boolean {
  const t = mots(designation);
  const m = motsDuMetier(metier);
  return !!m && (m.articles.some((a) => a.mots.test(t)) || m.ambigus.some((a) => a.mots.test(t)) || m.pieces.some((p) => p.mots.test(t)) || m.dejaComptes.some((d) => d.mots.test(t)));
}
/** Une pièce à préciser ou un article déjà compté : toujours une ligne à lui, même quand l'ouvrage d'avant le porte. */
export function pieceOuDejaCompte(metier: string | null | undefined, designation: string): boolean {
  const t = mots(designation);
  const m = motsDuMetier(metier);
  return !!m && (m.pieces.some((p) => p.mots.test(t) && !p.sauf.test(t)) || m.dejaComptes.some((d) => d.mots.test(t)) || m.articles.some((a) => (a.pieceAPart || a.saLigne) && a.mots.test(t)));
}
export function estUnAccessoireDuMetier(metier: string | null | undefined, designation: string): boolean {
  const t = mots(designation);
  return !!motsDuMetier(metier)?.accessoires.some((a) => a.mots.test(t));
}
/** « Liteaux 27x40 et les pointes », « …, je façonne, les pointes et 6 m de bandes porte-solin » : une ligne par article du métier. */
export function articlesAPart(metier: string | null | undefined, ligne: string): string[] {
  const m = motsDuMetier(metier);
  if (!m) return [ligne];
  const quantite = String.raw`(?:\d+(?:[.,]\d+)?\s*(?:m[eè]tres?|ml|m|u)?\s*(?:de\s+|d['’])?|une?\s+|deux\s+|trois\s+|quatre\s+)?`;
  const coupe = new RegExp(String.raw`\s*(?:(?:(?<!\d),|,(?=\s))\s*(?:et\s+)?|\s(?:et|avec|puis|plus)\s+)(?=(?:(?:les|des|mes|la|une?)\s+)?${quantite}(?:${m.aPart})(?![\p{L}]))`, "giu");
  const morceaux = ligne.split(coupe).map((x) => x.trim()).filter(Boolean);
  return morceaux.length > 1 ? morceaux.map((x, i) => (i === 0 ? x : x.replace(/^(?:les|des|mes)\s+/i, "")).replace(/^\p{Ll}/u, (c) => (i === 0 ? c : c.toUpperCase()))) : [ligne];
}
/** Les fautes d'écoute des mots du métier (« nokets », « crapodine »). */
export function motsMalEntendus(metier: string | null | undefined, texte: string): string {
  return (motsDuMetier(metier)?.malEntendus ?? []).reduce((t, [re, juste]) => t.replace(re, (dit: string) => (/^\p{Lu}/u.test(dit) ? juste.charAt(0).toUpperCase() + juste.slice(1) : juste)), texte);
}

export interface CompteDeja {
  regle: DejaCompte;
  /** Le nombre que l'artisan a dit (« 200 pattes ») : le sien remplace le calcul. */
  dit: LectureLigne | null;
}

/** Les côtés d'un toit simple (une couverture mesurée, un ou deux pans, un rampant dit), sinon null. */
function toitSimple(ref: Referential, lignes: readonly LectureLigne[], answers: Readonly<Record<string, EngineAnswer>>): { longueur: number; rampant: number; pans: number } | null {
  // « Couverture zinc …, deux pans » (banc G02) : les pans restés dans les mots de la couverture comptent aussi.
  const pansEcrits = lignes.map((l) => /\b(un|1|deux|2|trois|3|quatre|4)(?: seuls?)? pans?\b/.exec(mots(l.designation))?.[1]).find((x) => x);
  const pans = nombre(valeurDe(answers[PANS_DITS_KEY]) ?? valeurDe(answers["param:nb_pans"])) ?? (pansEcrits ? (({ un: 1, deux: 2, trois: 3, quatre: 4 }) as Record<string, number>)[pansEcrits] ?? Number(pansEcrits) : null);
  const rampant = nombre(valeurDe(answers["param:longueur_rampant"]));
  if (!pans || pans > 2 || !rampant) return null;
  if (lignes.some((l) => /\b(?:croupes?|aretiers?|noues?)\b/.test(mots(l.designation)))) return null;
  const surfaces = lignes.filter((l) => l.quantite !== null && /^m(?:²|2)$/i.test((l.unite ?? "").trim()) && ouvrageNomme(ref, l.designation)?.params.some((p) => p.key === "longueur_rampant"));
  const m2 = surfaces.length === 1 ? nombre(surfaces[0]!.quantite) : null;
  return m2 ? { longueur: m2 / pans / rampant, rampant, pans } : null;
}

/** La longueur d'une pièce de bord d'après ce que sa ligne en dit (« partie faîtage », « gauche », « de chaque côté »). */
function longueurDuBord(texte: string, toit: { longueur: number; rampant: number; pans: number }): number | null {
  const haut = /\b(?:faitage|haut|tete)\b/.test(texte);
  const bas = /\b(?:egout|bas|gouttiere|pied)\b/.test(texte);
  const gauche = /\bgauche\b/.test(texte);
  const droite = /\bdroite?\b/.test(texte);
  const deux = /\b(?:chaque|deux|2)\s+cotes?\b/.test(texte);
  // Une rive suit le rampant de chaque pan ; « les habillages de rive », « de chaque côté » : les deux bouts du toit.
  const rives = gauche || droite || deux || (/\brives?\b/.test(texte) && !haut && !bas);
  const bouts = !rives ? 0 : deux || (gauche && droite) || (!gauche && !droite && /\b(?:habillages|rives)\b/.test(texte)) ? 2 : 1;
  const total = (haut ? toit.longueur : 0) + (bas ? toit.longueur * toit.pans : 0) + bouts * toit.rampant * toit.pans;
  return total > 0 ? total : null;
}

export function lesMotsDuMetier(
  ref: Referential,
  lignes: readonly LectureLigne[],
  answers: Readonly<Record<string, EngineAnswer>>,
  cleDuMot: (designation: string) => string,
): { lignes: LectureLigne[]; questions: Question[]; dejaComptes: CompteDeja[] } {
  const m = motsDuMetier(ref.trade);
  if (!m || !lignes.some((l) => l.dite && !l.alaMain)) return { lignes: [...lignes], questions: [], dejaComptes: [] };
  const questions: Question[] = [];
  const dejaComptes: CompteDeja[] = [];
  const ouvrages = new Set(lignes.flatMap((l) => [ouvrageNomme(ref, l.designation)?.id ?? null, ...l.fournitures.map((f) => f.ouvrage?.split("__")[0] ?? null)]));
  const toit = toitSimple(ref, lignes, answers);
  const out = lignes.flatMap((l): LectureLigne[] => {
    if (!l.dite || l.alaMain) return [l];
    const t = mots(l.designation);
    const deja = m.dejaComptes.find((d) => ouvrages.has(d.ouvrage) && d.mots.test(t));
    if (deja) {
      if (!dejaComptes.some((d) => d.regle === deja)) dejaComptes.push({ regle: deja, dit: l.quantite !== null ? l : null });
      return l.quantite !== null ? [{ ...l, alaMain: true as const, fournitures: telleQuelle(l) }] : [];
    }
    // « Talons de gouttière » sans gouttière au chantier : l'accessoire seul, jamais une gouttière de plus (règle numéro un).
    const accessoire = m.accessoires.find((a) => a.mots.test(t));
    if (accessoire && !lignes.some((x) => x !== l && !m.accessoires.some((a) => a.mots.test(mots(x.designation))) && [ouvrageNomme(ref, x.designation)?.id, ...x.fournitures.map((f) => f.ouvrage)].some((o) => !!o && accessoire.ouvrage.test(o)))) {
      const article = m.articles.find((a) => a.mots.test(t));
      if (l.quantite === null && article) questions.push({ key: cleDuMot(l.designation), kind: "param", text: article.question, unit: article.unite });
      return [{ ...l, alaMain: true as const, fournitures: telleQuelle(l) }];
    }
    const piece = m.pieces.find((p) => p.mots.test(t) && !p.sauf.test(t));
    if (!piece) return [leBordDuToit(ref, l, t, toit, ouvrages)];
    const cleMatiere = `mot:${piece.cle}`;
    const dite = piece.matieres.find((x) => x.re.test(t));
    const repondue = valeurDe(answers[cleMatiere]);
    const choisie = dite ?? (repondue ? piece.matieres.find((x) => x.re.test(mots(repondue))) : undefined);
    const matiere = dite ? null : repondue && repondue !== "garder" ? (choisie?.label ?? repondue) : null;
    if (!dite && repondue === null && !questions.some((q) => q.key === cleMatiere)) questions.push({ key: cleMatiere, kind: "choose", text: piece.question, options: piece.matieres.map((x) => ({ label: x.label, value: x.label })) });
    const nom = l.designation.charAt(0).toUpperCase() + l.designation.slice(1);
    const sigle = matiere ? (matiere === matiere.toUpperCase() ? matiere : matiere.toLowerCase()) : null;
    const designation = sigle ? nom.replace(/^(\p{L}+(?:\s+de\s+rives?)?)/iu, `$1 ${sigle}`) : nom;
    let quantite = l.quantite;
    let unite = l.unite;
    if (quantite === null) {
      const cleLongueur = cleDuMot(`longueur ${l.designation}`);
      const dit = valeurDe(answers[cleLongueur]);
      const x = nombre(dit) ?? (toit ? longueurDuBord(t, toit) : null);
      if (x) [quantite, unite] = [enTexte(x), "ml"];
      else {
        // UNE question de longueur : la ligne garde ses mots tant qu'elle attend (avant : « Longueur de bande zinc ? » en plus).
        if (dit === null) questions.push({ key: cleLongueur, kind: "param", text: piece.longueur(nom), unit: "m" });
        const attend: LectureLigne = { ...l, designation, unite: unite ?? "ml" };
        return [{ ...attend, alaMain: true as const, fournitures: telleQuelle(attend) }];
      }
    }
    const neuve: LectureLigne = { ...l, designation, quantite, unite: unite ?? "ml", fournitures: [{ nom: designation, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
    // Une matière que la fiche ne calcule pas (PVC, alu) : la ligne part avec ses mots et sa longueur, le négoce la chiffre.
    // Tant que la matière attend, la ligne garde ses mots : jamais les questions du zinc avant de savoir (développé, pliage).
    if (!dite && repondue === null) return [{ ...neuve, alaMain: true as const, fournitures: telleQuelle(neuve) }];
    if ((choisie && !choisie.calculee) || (!choisie && repondue !== null)) return [{ ...neuve, alaMain: true as const, fournitures: telleQuelle(neuve) }];
    return [neuve];
  });
  return { lignes: out, questions, dejaComptes };
}

/**
 * « Bande de rive », « bande d'égout » dites sans longueur : le bord du toit la donne (rampant ou longueur) ; sur une couverture en
 * zinc, elles sont en zinc (la fiche compte leurs feuilles). Une longueur ou une matière dite l'emporte.
 */
function leBordDuToit(ref: Referential, l: LectureLigne, t: string, toit: ReturnType<typeof toitSimple>, ouvrages: ReadonlySet<string | null>): LectureLigne {
  const couvertures = [...ouvrages].filter((o): o is string => o !== null && o.startsWith("couverture-"));
  const toutZinc = couvertures.length > 0 && couvertures.every((o) => /zinc/.test(o));
  // « Faîtière » sur un toit tout en zinc : son faîtage en zinc, jamais des faîtières de tuile (26 décembre 2026).
  if (toutZinc && /^(?:(?:les?|la|des|une?|et|avec|\d+)\s+)*faitieres?\b/.test(t) && !/\b(?:terre|tuiles?|ardoises?)\b/.test(t)) {
    const designation = l.designation.replace(/fa[iî]ti[eè]res?(?:\s+(?:en\s+)?zinc)?/iu, "Faîtage zinc");
    const x = l.quantite === null && toit ? toit.longueur : null;
    return { ...l, designation, ...(x ? { quantite: enTexte(x), unite: "ml" } : {}), fournitures: [{ nom: designation, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
  }
  if (!/^(?:(?:les?|la|des|une?|et|avec)\s+)*bandes?\s+(?:de\s+rives?|d\s+egouts?)\b/.test(t)) return l;
  const enZinc = toutZinc && !/\b(?:zinc|pvc|alu(?:minium)?|cuivre|bac|acier)\b/.test(t);
  const x = l.quantite === null && toit ? longueurDuBord(t, toit) : null;
  if (!enZinc && !x) return l;
  const designation = enZinc ? l.designation.replace(/^(.*?(?:rives?|[ée]gouts?))/iu, "$1 zinc") : l.designation;
  return { ...l, designation, ...(x ? { quantite: enTexte(x), unite: "ml" } : {}), fournitures: [{ nom: designation, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
}

const telleQuelle = (l: LectureLigne): LectureLigne["fournitures"] => [{ nom: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }];

/** « Les pattes de joint debout sont déjà comptées : 247 fixes, 442 coulissantes. » (sans quantité tant que le toit n'est pas mesuré). */
export function phraseDejaCompte(d: CompteDeja, articles: readonly { label: string; quantity: string | null }[]): string {
  const comptes = d.regle.articles.flatMap((a) => {
    const b = articles.find((x) => a.nom.test(normalizeText(x.label)) && x.quantity && /\d/.test(x.quantity));
    const n = b ? /^[\d\s\u00a0\u202f]+/.exec(b.quantity!)?.[0]?.trim() : null;
    return n ? [`${n} ${a.court}`] : [];
  });
  return `${d.regle.phrase}${comptes.length ? ` : ${comptes.join(", ")}` : " avec ta couverture"}.`;
}
