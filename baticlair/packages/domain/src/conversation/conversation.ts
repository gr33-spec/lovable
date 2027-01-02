import type { Referential } from "../referential/model.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { EngineAnswer } from "../trust/artisan-view.js";
import type { PurchaseView } from "../trust/purchase-view.js";
import { COMMUNE_KEY, cleDuMotInconnu, lectureDepuisLignes, LIGNE_GARDEE, QUESTIONS_LAISSEES, questionsLaissees, SUGGESTIONS_DITES, choixPossibles, suggestionsChoisies, type EcranDeLecture } from "../lecture/lecture.js";
import { nombresDits, nombresPossibles } from "../lecture/nombres-dits.js";
import { nombreIncoherent, surfaceDiteIncoherente } from "./nombre-incoherent.js";
import { nEstPasUneCommune } from "../lecture/dictee.js";
import { parleDePente } from "../lecture/sans-pente.js";
import { ouvrageNomme } from "../lecture/par-le-code.js";
import { articleDuMetier } from "../lecture/mots-du-metier.js";
import { termesPerdus } from "../lexique/lexique.js";
import { ficheDeCalcul } from "../referential/fiches/index.js";
import { interpreterReponsesNumerotees, type QuestionNumerotee } from "../assistant/reponses-libres-numerotees.js";
import { questionEnMotsSimples } from "../assistant/questions-simples.js";
import { reponsesDuRectangle } from "../referential/rectangle.js";
import { appliquerALaFiche, DOUTE_EN_ATTENTE, ficheDeLaDictee, validerModifications, vueDeLaFiche, type DouteDeFiche, type FicheDeChantier, type Modification, type VueDeFiche } from "../fiche-chantier/fiche-de-chantier.js";
import { douteDesParties } from "../fiche-chantier/parties.js";
import { SEPARATEUR } from "./consigne.js";

/**
 * LA CONVERSATION (Greg, 27 décembre 2026 : « l'artisan parle à Mobiiz comme à un collègue couvreur au téléphone »).
 * Un tour, un seul chemin pour la voix, le clavier, la photo et le devis :
 *  1. le cerveau reçoit ses mots, toute la conversation, ce qui est noté, la liste et les cases vides (`dossierDuTour`) ;
 *  2. il parle, puis écrit ses gestes, lus au fil de l'eau (`LecteurDuFlux`) ;
 *  3. le code vérifie chaque geste (`appliquerLesGestes` : aucun nombre inventé, une clé qui existe) et le moteur recalcule ;
 *  4. le code choisit LA question suivante (`prochaineQuestion`) : une case vide que rien ne donne, posée une seule fois.
 */
export type Geste =
  | { g: "ajoute"; ligne: string; article?: ArticleDit; /** Posé par son identifiant du catalogue (`pose`) : sa clé de regroupement, son côté. */ cle?: string; cote?: string | null; /** Le façonnage dit pour CETTE pièce. */ facon?: "je_faconne" | "tout_fait"; /** Calculé par le cerveau, pas dit. */ deduit?: true | null }
  | ({ g: "chantier" } & ChantierDuCerveau)
  | { g: "invalide"; raison: string }
  | { g: "change"; id: string; mots?: string | null; quantite?: string | null; unite?: string | null }
  | { g: "donnee"; cle: string; valeur: string }
  | { g: "retire"; id: string }
  | { g: "quantite"; id: string; quantite: string; unite?: string | null }
  | { g: "suggestions"; prend: string[]; laisse: string[] }
  | { g: "laisse"; cle: string }
  | { g: "liste" }
  | { g: "recommence" }
  | { g: "doute"; question: string; choix: string[] };

import { champsDeLaLigne, chantierLu, cleDeLaPose, ligneDesChamps, ligneDeLaPose, poseLue, type ChantierDuCerveau, CATALOGUE_COUVERTURE } from "./catalogue.js";

const n = (t: string) => normalizeText(t);
const net = (k: string) => k.trim().replace(/^\[|\]$/g, "").replace(/^engine:/, "");
const enM = (u: string | null | undefined) => (u === "ml" ? "m" : u === "m2" ? "m²" : u === "u" ? "" : (u ?? ""));
const txt = (x: unknown): string => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");

/** Un objet JSON du modèle, rendu geste ou écarté : jamais une erreur qui arrête la conversation. */
export function gesteLu(o: unknown): Geste | null {
  if (!o || typeof o !== "object") return null;
  const x = o as Record<string, unknown>;
  const liste = (v: unknown) => (Array.isArray(v) ? v.map(txt).filter(Boolean) : txt(v) ? [txt(v)] : []);
  switch (txt(x.g)) {
    // LE GESTE STRUCTURÉ (28 décembre 2026) : un identifiant du catalogue et des champs nommés ; le code écrit la ligne du moteur.
    case "pose": {
      const p = poseLue(x);
      // Ce qui n'est pas un article (« accessoires de finition », la souche) ne se note pas, sans rien redemander au cerveau.
      if ("refus" in p) return /^pose autre /.test(p.refus) ? null : { g: "invalide", raison: p.refus };
      const a: ArticleDit = { article: ligneDeLaPose(p), quantite: p.quantite, unite: p.unite, longueur: p.longueur, ...(p.etat === "attente" ? { attente: true } : {}) };
      return { g: "ajoute", ligne: ligneDuComptoir(a), article: a, cle: cleDeLaPose(p), cote: p.cote, ...(p.facon ? { facon: p.facon } : {}), ...(p.etat === "deduit" ? { deduit: true as const } : {}) };
    }
    case "chantier": {
      const c = chantierLu(x);
      return "refus" in c ? { g: "invalide", raison: c.refus } : { g: "chantier", ...c };
    }
    case "ajoute":
      // Ses cases à part (article, quantité, unité, longueur de chacun) ; une ligne écrite d'un trait se lit aussi.
      if (txt(x.article)) {
        const a: ArticleDit = { article: txt(x.article).slice(0, 200), quantite: txt(x.quantite) || null, unite: txt(x.unite) || null, longueur: txt(x.longueur).replace(/\s*m[èe]?t?r?e?s?$/i, "") || null };
        return { g: "ajoute", ligne: ligneDuComptoir(a), article: a };
      }
      return txt(x.ligne) ? { g: "ajoute", ligne: txt(x.ligne).slice(0, 300) } : null;
    case "change":
      return txt(x.id) && (txt(x.mots) || txt(x.quantite)) ? { g: "change", id: net(txt(x.id)), mots: txt(x.mots) || null, quantite: txt(x.quantite) || null, unite: txt(x.unite) || null } : null;
    case "donnee":
      return txt(x.cle) && txt(x.valeur) ? { g: "donnee", cle: net(txt(x.cle)), valeur: txt(x.valeur).slice(0, 200) } : null;
    case "retire":
      return txt(x.id) ? { g: "retire", id: net(txt(x.id)) } : null;
    case "quantite":
      return txt(x.id) && txt(x.quantite) ? { g: "quantite", id: net(txt(x.id)), quantite: txt(x.quantite), unite: txt(x.unite) || null } : null;
    case "suggestions":
      return { g: "suggestions", prend: liste(x.prend), laisse: liste(x.laisse) };
    case "laisse":
      return txt(x.cle) ? { g: "laisse", cle: net(txt(x.cle)) } : null;
    case "liste":
      return { g: "liste" };
    case "recommence":
      return { g: "recommence" };
    case "doute":
      return txt(x.question) ? { g: "doute", question: txt(x.question).slice(0, 200), choix: liste(x.choix).slice(0, 4) } : null;
    default:
      return null;
  }
}

/**
 * CE QU'IL ÉCRIT, LU AU FIL DE L'EAU : la parole phrase par phrase, puis un geste par ligne. Un bloc de code, une ligne coupée,
 * un tableau JSON ou l'oubli du séparateur ne font rien perdre.
 */
export class LecteurDuFlux {
  private tampon = "";
  private parle = true;
  private phrases = 0;
  constructor(private readonly surPhrase: (phrase: string) => void, private readonly surGeste: (geste: Geste) => void) {}

  recevoir(morceau: string): void {
    this.tampon += morceau;
    if (this.parle) this.laParole(false);
    if (!this.parle) this.lesGestes(false);
  }

  finir(): void {
    if (this.parle) this.laParole(true);
    if (!this.parle) this.lesGestes(true);
  }

  private laParole(fin: boolean): void {
    const debut = /(?:^|\n)\s*(?:#{2,}|```|\{\s*"g")/.exec(this.tampon) ?? /#{3}/.exec(this.tampon) ?? /\{\s*"g"/.exec(this.tampon);
    const zone = debut ? this.tampon.slice(0, debut.index) : this.tampon;
    // Une phrase part dès que la suivante commence : jamais au milieu de « 5.50 m », ni juste avant un séparateur.
    const re = /[^.!?…]*(?:[.!?…](?!\s|$)[^.!?…]*)*[.!?…]+(?=\s|$)/g;
    let lu = 0;
    for (const m of zone.matchAll(re)) {
      if (!debut && !fin && m.index + m[0].length >= zone.length) break;
      this.dire(m[0]);
      lu = m.index + m[0].length;
    }
    if (debut || fin) {
      this.dire(zone.slice(lu));
      this.tampon = debut ? this.tampon.slice(debut.index) : "";
      this.parle = false;
      return;
    }
    this.tampon = this.tampon.slice(lu);
  }

  private dire(brut: string): void {
    const p = brut.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim();
    if (!/[\p{L}\d]/u.test(p) || this.phrases >= 4) return;
    this.phrases += 1;
    this.surPhrase(p);
  }

  private lesGestes(fin: boolean): void {
    for (;;) {
      const debut = this.tampon.indexOf("{");
      if (debut < 0) {
        this.tampon = "";
        return;
      }
      let profondeur = 0;
      let dansTexte = false;
      let bout = -1;
      for (let i = debut; i < this.tampon.length; i += 1) {
        const c = this.tampon[i];
        if (dansTexte) {
          if (c === "\\") i += 1;
          else if (c === '"') dansTexte = false;
        } else if (c === '"') dansTexte = true;
        else if (c === "{") profondeur += 1;
        else if (c === "}" && --profondeur === 0) {
          bout = i;
          break;
        }
      }
      if (bout < 0) {
        this.tampon = fin ? "" : this.tampon.slice(debut);
        return;
      }
      try {
        const g = gesteLu(JSON.parse(this.tampon.slice(debut, bout + 1)));
        if (g) this.surGeste(g);
      } catch {
        // Une ligne illisible est sautée : les autres comptent.
      }
      this.tampon = this.tampon.slice(bout + 1);
    }
  }
}

/** Les phrases que Greg ne veut plus jamais entendre, et ce dont Mobiiz ne parle pas. */
const INTERDITES = [/les oublis,? (?:c['’ ]?est|ca|ça) arrive/i, /je ne peux pas|je peux pas/i, /il me faut absolument/i, /c['’ ]?est quoi[^?]*\?/i, /zone de vent|\bexposition\b|\bDTU\b/i, /\b(?:fiche chantier|moteur|geste|séparateur)\b/i];
export function phrasePermise(phrase: string): boolean {
  return !INTERDITES.some((r) => r.test(phrase)) && !parleDePente(phrase) && !phrase.includes(SEPARATEUR);
}

// ── CE QUI EST GARDÉ DE LA CONVERSATION (dans les données du chantier, comme le reste) ──────────────────────────────────────

/** LE CARNET DES QUESTIONS : chaque question posée, une fois pour toutes. */
export const QUESTIONS_POSEES = "conversation:posees";
/** Les pliages que Mobiiz a supposés « tout fait » faute de réponse : ce que l'artisan dit ensuite passe devant. */
const PLIAGES_SUPPOSES = "conversation:pliages-supposes";
const pliagesSupposes = (donnees: Readonly<Record<string, unknown>>): string[] => listeGardee(donnees, PLIAGES_SUPPOSES);
/** La question que Mobiiz vient de poser, avec ses réponses toutes prêtes. */
export const QUESTION_EN_COURS = "conversation:question";
/** Les oublis dont il ne veut pas. */
export const OUBLIS_REFUSES = "conversation:refuses";
/** « Sors-moi la liste » : tout ce qui restait est laissé. */
export const LISTE_SORTIE = "conversation:sortie";
/** Les oublis dits à l'artisan : « mets-les » ne prend que ceux-là. */
const OUBLIS_DITS = "conversation:offerts";
export const ETAPE_OUBLIS = "oublis";

export interface QuestionDeMobiiz {
  cle: string;
  texte: string;
  boutons: { label: string; valeur: string }[];
  unite: string | null;
  /** Une réponse écrite est attendue (un nom, un nombre) : la case dit quoi. */
  libre: boolean;
  /** Les oublis que cette question propose (clés de la fiche). */
  offerts?: string[];
  /** LA MÊME CASE SOUS UNE AUTRE CLÉ (la longueur d'une ligne et la question du moteur sur son mot ; la surface du toit) : posée une fois pour toutes. */
  memes?: string[];
  /** Toujours posée (`rectangle.tailles` de la fiche : les dimensions d'une souche), sans rejouer le calcul bouton par bouton. */
  toujours?: true;
}

function listeGardee(donnees: Readonly<Record<string, unknown>>, cle: string): string[] {
  try {
    const l = JSON.parse(String(donnees[cle] ?? "[]")) as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
const avecDans = (donnees: Record<string, EngineAnswer>, cle: string, ...plus: string[]) => {
  donnees[cle] = JSON.stringify([...new Set([...listeGardee(donnees, cle), ...plus])]);
};
export const questionsPosees = (donnees: Readonly<Record<string, unknown>>): string[] => listeGardee(donnees, QUESTIONS_POSEES);
export const oublisRefuses = (donnees: Readonly<Record<string, unknown>>): string[] => listeGardee(donnees, OUBLIS_REFUSES);
export function questionEnCours(donnees: Readonly<Record<string, unknown>>): QuestionDeMobiiz | null {
  try {
    const q = JSON.parse(String(donnees[QUESTION_EN_COURS] ?? "null")) as QuestionDeMobiiz | null;
    return q && typeof q.cle === "string" && Array.isArray(q.boutons) ? q : null;
  } catch {
    return null;
  }
}

/** L'écran d'un chantier (la liste, ses questions, les oublis possibles), tel que le moteur vient de le calculer. */
export type EcranDuTour = Pick<EcranDeLecture, "purchase" | "plan"> & Partial<Pick<EcranDeLecture, "suggestions">>;
type Ecran = EcranDuTour & { purchase: PurchaseView };

/** Les oublis proposés : comptés d'abord, six au plus ; jamais ceux qu'il a refusés. */
export const OUBLIS_PROPOSES = 6;
export function oublisProposes(ecran: EcranDuTour, donnees: Readonly<Record<string, unknown>>): { key: string; label: string; quantite?: string }[] {
  const refuses = new Set(oublisRefuses(donnees));
  // Une réparation (« 30 ardoises cassées ») n'a pas de surface : ni liteaux, ni écran, ni faîtage à lui proposer.
  const sansSurface = new Set(ecran.plan.inputs.filter((i) => /^couverture-/.test(i.workItemId) && !Object.keys(i.params).some((k) => /^surface/.test(k))).map((i) => i.workItemId));
  // Ce qu'il a déjà dans sa liste, avec ses mots (« crochets d'ardoise à agrafe »), ne se propose plus.
  const deja = ecran.purchase.toBuy.map((b) => n(b.label));
  const la = (label: string) => { const nom = n(label.replace(/\s*[(,].*$/, "")); return deja.some((d) => d === nom || d.startsWith(`${nom} `)); };
  // Posée sur volige, l'ardoise n'a ni liteaux ni contre-liteaux.
  const surVolige = deja.some((d) => /^voliges?\b/.test(d)) && deja.some((d) => /^ardoises?\b/.test(d));
  const libres = (ecran.suggestions ?? []).filter((s) => !(surVolige && /^(?:contre-)?liteaux/i.test(s.label)) && !refuses.has(s.key) && !la(s.label) && !(sansSurface.has(s.key.split("/")[0]!) && !s.quantite));
  // Ce qui manque presque toujours d'abord ; ce qui dépend du chantier (un angle, une sortie de VMC, un store) en dernier.
  const rang = (s: { label: string; quantite?: string }) => (/ventilation \(|angles?\b|jonction|store|habillage|volet|pare-vapeur|collerette|natte|clous d'ardoise|adhésif/i.test(s.label) ? 2 : s.quantite ? 0 : 1);
  return [...libres].map((s, i) => ({ s, i })).sort((a, b) => rang(a.s) - rang(b.s) || a.i - b.i).map(({ s }) => s).map((s) => ({ key: s.key, label: s.label, ...(s.quantite ? { quantite: s.quantite } : {}) }));
}

/**
 * La mesure qu'une ligne ÉCRITE AU DEVIS porte déjà, et que l'artisan vient de dire autrement : « Le devis dit 22 m, tu viens de
 * dire 30 m. Je garde lequel ? ». Le premier bouton vaut la mesure dite ; le second ne change rien. Jamais pour une ligne
 * dite ou écrite par l'artisan (c'est sa mesure : il la corrige librement), ni pour une ligne sans mesure (rien à contredire).
 */
function conflitAvecLeDevis(fiche: FicheDeChantier, el: VueDeFiche["elements"][number], mods: readonly Modification[]): (DouteDeFiche & { conflit: true; source: "devis"; dit: true; ancienne: string; nouvelle: string }) | null {
  const ligne = fiche.lecture.lignes.find((l) => l.ref === el.id);
  const m = mods.find((x) => x.type === "mesure" && x.element === el.id);
  if (!ligne || ligne.dite || ligne.alaMain || fiche.lecture.source === "dictee" || !m || m.type !== "mesure" || !el.quantite || !/^\d+(?:[.,]\d+)?$/.test(el.quantite.trim())) return null;
  const famille = (u: string | null) => (/^(?:m²|m2)$/i.test(u ?? "") ? "m²" : /^(?:m|ml)$/i.test(u ?? "") ? "m" : (u ?? "").toLowerCase() === "u" || !u ? "" : (u ?? ""));
  if (famille(el.unite) !== famille(m.unite) || Number(el.quantite.replace(",", ".")) === Number(m.quantite.replace(",", "."))) return null;
  const dire = (q: string, u: string | null) => `${q.trim().replace(".", ",")}${famille(u) ? ` ${famille(u)}` : ""}`;
  const ancienne = dire(el.quantite, el.unite);
  const nouvelle = dire(m.quantite, m.unite);
  const nom = famille(el.unite) === "m²" ? "surface" : famille(el.unite) === "m" ? "longueur" : "nombre";
  return {
    conflit: true,
    source: "devis",
    dit: true,
    ancienne,
    nouvelle,
    question: `Le devis dit ${ancienne} (${nom}, ${el.mots}), tu viens de dire ${nouvelle}. Je garde lequel ?`,
    boutons: [
      { label: `Je garde ${nouvelle} (ce que tu viens de dire)`, modifications: [...mods] },
      { label: `Je garde ${ancienne} (devis)`, modifications: [] },
    ],
  };
}

const EN_METRES = /^(?:gouttieres?|cheneaux?|noues?|aretiers?|faitages?|solins?|porte.solins?|bandes?|rives?)\b/;
/** Un mot de l'ouvrage, court, pour la question de sa surface (« ta couverture ardoise »). */
const motsCourts = (t: string) => t.replace(/\s*[,(].*$/, "").trim().toLowerCase();

/** Les cases vides qui changent la commande et que rien ne donne : les seules que Mobiiz a le droit de demander. */
export function casesVides(ref: Referential, fiche: FicheDeChantier, ecran: Ecran, vue: VueDeFiche = vueDeLaFiche(ref, fiche, ecran)): QuestionDeMobiiz[] {
  const vides: QuestionDeMobiiz[] = [];
  const doubles = new Set<string>();
  // LA MÊME LONGUEUR SOUS DEUX NOMS (banc vocal B39 : « Combien de mètres de faîtage ? » laissée, puis « Ton faîtage fait combien de
  // mètres ? » pour le rang d'ardoises) : la donnée d'un autre ouvrage que le premier mot de la ligne nomme (`textLabels`).
  const memeLongueur = (mots: string) => {
    const tete = n(mots).split(/\s+/)[0] ?? "";
    return tete ? [...new Set(ref.workItems.flatMap((w) => w.params.filter((p) => /^ml?$/.test(p.unit ?? "") && (p.textLabels ?? []).some((t) => n(t) === tete)).map((p) => `param:${p.key}`)))] : [];
  };
  const longueursLignes = new Map<string, string[]>();
  for (const e of vue.elements) if (!e.quantite && EN_METRES.test(n(e.mots))) for (const k of memeLongueur(e.mots)) longueursLignes.set(k, [...(longueursLignes.get(k) ?? []), `mesure:${e.id}`]);
  // Une couverture dite sans sa surface : rien ne se calcule, et le moteur n'en dit rien.
  for (const e of vue.elements) {
    if (e.quantite || !e.ouvrage) continue;
    const mesure = ref.workItems.find((w) => w.id === e.ouvrage)?.params.find((p) => p.fromLineQuantity);
    // Une gouttière, une noue, un faîtage sans leur longueur, que le toit ne donne pas : la seule mesure qui les commande.
    if (mesure && /^ml?$/.test(mesure.unit) && EN_METRES.test(n(e.mots))) {
      const sienne = (b: { lineIds: readonly string[] }) => b.lineIds.includes(e.id);
      const attendue = ecran.purchase.questions.some((q) => q.question && new RegExp(`param:${mesure.key}(?:@|$)`).test(q.question.key));
      if (!attendue && !ecran.purchase.toBuy.some((b) => sienne(b) && (b.quantity !== null || (b.waitsOn?.length ?? 0) > 0)) && ecran.purchase.toQuote.some(sienne)) {
        // UNE CASE, UNE QUESTION (banc vocal B28 et B18, 1er janvier 2027 : « Combien de mètres de solin ? » posée deux fois, puis « de
        // bande ? » et « de bande de rive ? ») : le moteur demande aussi la longueur de ce mot (`mot:solin zinc`). C'est la même case :
        // sa phrase, plus précise, est gardée ; sa clé ne se pose plus à part.
        const duMoteur = ecran.purchase.questions.find((q) => q.question && net(q.question.key) === cleDuMotInconnu(e.mots) && /^m(?:l|2|²)?$/.test(q.question.unit ?? ""))?.question;
        if (duMoteur) doubles.add(net(duMoteur.key));
        vides.push({ cle: `mesure:${e.id}`, texte: duMoteur ? questionEnMotsSimples(duMoteur.key, duMoteur.text, duMoteur.options ?? []).texte : `Combien de mètres de ${motsCourts(e.mots).split(/\s+/)[0]} ?`, boutons: [], unite: "m", libre: true, memes: [cleDuMotInconnu(e.mots), ...memeLongueur(e.mots)] });
      }
      continue;
    }
    if (fiche.donnees["param:surface_au_sol"] !== undefined) continue;
    // Une surface que la fiche du métier ne demande jamais (le remaniage : « Remplacement d'ardoises cassées | 1 forfait »)
    // ne se demande pas ici non plus : sa seule question est le nombre d'ardoises (devis difficiles, D09).
    if (mesure?.unit !== "m2" || mesure.neverAsk || ecran.purchase.questions.some((q) => q.question && new RegExp(`param:${mesure.key}(?:@|$)`).test(q.question.key))) continue;
    // « Volige 200×18 », « crochets à agrafe » nommés avec un toit déjà mesuré : le toit donne leur compte.
    if (vue.elements.some((x) => x !== e && x.quantite && x.ouvrage && /^m(?:²|2)$/.test(x.unite ?? "") && ref.workItems.find((w) => w.id === x.ouvrage)?.section === "principal") && (!OUVRAGE.test(n(e.mots)) || vue.elements.some((x) => x !== e && x.ouvrage === e.ouvrage && x.quantite))) continue;
    const seul = vue.elements.filter((x) => ref.workItems.find((w) => w.id === x.ouvrage)?.params.some((p) => p.fromLineQuantity && p.unit === "m2")).length === 1;
    vides.push({ cle: `mesure:${e.id}`, texte: seul && /^(?:couverture|toit|toiture|ardoises?|tuiles?)\b/i.test(e.mots) ? "Quelle surface, ton toit ?" : `Quelle surface, ${motsCourts(e.mots)} ?`, boutons: [], unite: "m²", libre: true, memes: [...(COUVERTURE_DITE.test(n(e.mots)) ? [`param:${mesure.key}`] : []), `param:${mesure.key}@${e.ouvrage}`] });
  }
  for (const q of ecran.purchase.questions) {
    if (!q.question) continue;
    const cle = net(q.question.key);
    if (doubles.has(cle)) continue;
    if (cle === COMMUNE_KEY || /^(?:param:(?:zone|situation|zone_vent|region_ardoise|pente|consommables)(?:@|$)|chantier:|ratio:|orthographe:|lexique:|a-preciser:)/.test(cle)) continue;
    // Un chantier tout en bac acier : « ardoise, tuile ou zinc ? » n'a pas de sens, sa sortie de toit part avec ses mots.
    if (/^param:support_sortie(?:@|$)/.test(cle) && vue.elements.some((e) => /^couverture-bac/.test(e.ouvrage ?? ""))) continue;
    const simple = questionEnMotsSimples(q.question.key, q.question.text, q.question.options ?? [], q.title);
    // Un mot dit par l'artisan se garde, il ne se demande pas (Greg : jamais « c'est quoi ? » pour un mot du métier).
    if (cle.startsWith("mot:") && (q.question.options ?? []).some((o) => o.value === "garder")) continue;
    // La surface que le moteur demande lui-même (« Surface du toit ? ») : la même case que la mesure de la ligne du toit.
    const toitSansSurface = /^param:surface(?:@|$)/.test(cle) ? vue.elements.filter((e) => !e.quantite && e.ouvrage && COUVERTURE_DITE.test(n(e.mots)) && ref.workItems.find((w) => w.id === e.ouvrage)?.params.some((p) => p.fromLineQuantity && p.unit === "m2" && `param:${p.key}` === cle.replace(/@.*$/, ""))) : [];
    vides.push({
      cle,
      ...(toitSansSurface.length || longueursLignes.has(cle.replace(/@.*$/, "")) ? { memes: [...toitSansSurface.map((e) => `mesure:${e.id}`), ...(longueursLignes.get(cle.replace(/@.*$/, "")) ?? [])] } : {}),
      texte: simple.texte,
      boutons: choixPossibles(simple.options, vue.elements.map((e) => e.mots), simple.texte).map((o) => ({ label: o.label, valeur: o.value })),
      unite: q.question.unit && q.question.unit !== "u" ? enM(q.question.unit) : null,
      libre: simple.options.length === 0 || !!q.question.named,
      ...(donneeDe(ref, cle)?.rectangle?.tailles ? { toujours: true as const } : {}),
    });
  }
  return vides;
}

/**
 * UNE QUESTION SEULEMENT SI ELLE CHANGE UNE QUANTITÉ (Greg, 27 décembre 2026 ; RÈGLE CHANGÉE, avant : la qualité de l'ardoise, la
 * teinte, le feutre du bac étaient demandés). Le moteur est rejoué avec chaque réponse : même commande partout, rien à demander ;
 * la case reste visible dans le tableau, à remplir d'un toucher.
 */
function changeLaCommande(fiche: FicheDeChantier, q: QuestionDeMobiiz, calculer?: (f: FicheDeChantier) => Ecran): boolean {
  if (q.cle.startsWith("mesure:")) return true;
  // LA SURFACE DU TOIT CHANGE TOUJOURS LA COMMANDE (banc vocal B28, 1er janvier 2027) : rejouée seule, avec le pliage et le rampant
  // encore inconnus, elle ne donnait aucun nombre et passait pour inutile ; elle arrivait en dernier, après quatre autres questions.
  if (/^param:surface(?:@|$)/.test(q.cle)) return true;
  // Une question « toujours posée » de la fiche (les dimensions d'une souche : « Autre » peut tout changer) ne se rejoue pas bouton par bouton.
  if (q.toujours) return true;
  if (q.boutons.length === 1) return false;
  if (q.boutons.length === 0) return q.unite !== null || q.cle.startsWith("product:");
  if (!calculer || q.boutons.length > 6 || !/^(?:param|fiche):/.test(q.cle)) return true;
  const commande = (valeur: string) =>
    JSON.stringify(
      calculer({ ...fiche, donnees: { ...fiche.donnees, [q.cle]: q.cle.startsWith("param:") ? { value: valeur, unit: q.unite ?? "u" } : valeur } })
        // Un article sans nombre ne change pas la commande : une réponse qui ne fait que renommer une ligne vide ne se demande pas.
        .purchase.toBuy.filter((b) => (b.order?.count ?? b.quantity) !== null).map((b) => [b.needIds.join("+") || b.key, b.order?.count ?? b.quantity, b.order?.unit ?? null])
        .sort(),
    );
  const premiere = commande(q.boutons[0]!.valeur);
  return q.boutons.slice(1).some((b) => commande(b.valeur) !== premiere);
}

/**
 * UNE CASE ABANDONNÉE EMPORTE CE QUI NE SERVAIT QU'À ELLE (banc vocal B28, 1er janvier 2027 : « je sais pas » à la surface du toit, puis
 * « Longueur du rampant ? » et « Pliage ? », six questions pour une liste sans un seul nombre). Une donnée du calcul (rampant, pliage,
 * modèle) dont tous les ouvrages notés ont leur mesure laissée ne change plus rien : elle ne se demande pas.
 */
export function sansObjet(ref: Referential, vue: VueDeFiche, q: QuestionDeMobiiz, laissees: ReadonlySet<string>): boolean {
  const m = /^param:([^@]+)(?:@(.+))?$/.exec(q.cle);
  if (!m || /^surface/.test(m[1]!)) return false;
  const ouvrage = (id: string) => ref.workItems.find((w) => w.id === id || id.startsWith(`${w.id}__`));
  const siens = vue.elements.filter((e) => e.ouvrage && (!m[2] || e.ouvrage === m[2] || e.ouvrage.startsWith(`${m[2]}__`)) && ouvrage(e.ouvrage)?.params.some((p) => p.key === m[1]));
  const mesureLaissee = (e: VueDeFiche["elements"][number]) => {
    const mesure = ouvrage(e.ouvrage!)?.params.find((p) => p.fromLineQuantity);
    return !e.quantite && !!mesure && [`mesure:${e.id}`, `param:${mesure.key}`, `param:${mesure.key}@${e.ouvrage}`, cleDuMotInconnu(e.mots)].some((k) => laissees.has(k));
  };
  return siens.length > 0 && siens.every(mesureLaissee);
}

/**
 * LA PROCHAINE QUESTION, CHOISIE PAR LE CODE. Jamais une question déjà posée, même restée sans réponse ; jamais une case laissée ;
 * rien après « sors-moi la liste ». Quand il ne reste rien, les oublis possibles, une fois. Puis plus rien : la liste est prête.
 */
export function prochaineQuestion(ref: Referential, fiche: FicheDeChantier, ecran: Ecran, calculer?: (f: FicheDeChantier) => Ecran): QuestionDeMobiiz | null {
  const d = fiche.donnees;
  if (d[LISTE_SORTIE] || (fiche.lecture.lignes.length === 0)) return null;
  const posees = new Set(questionsPosees(d));
  const laissees = new Set(questionsLaissees(d).map(net));
  const vue = vueDeLaFiche(ref, fiche, ecran);
  const fermee = (cle: string) => posees.has(cle) || laissees.has(cle);
  const ouvertes = casesVides(ref, fiche, ecran, vue).filter((q) => !fermee(q.cle) && !(q.memes ?? []).some(fermee) && !posees.has(`texte:${n(q.texte)}`) && !sansObjet(ref, vue, q, laissees));
  // LE PLUS GROS LEVIER D'ABORD : la surface d'un toit, dont tout le reste dépend, avant la longueur d'un solin ou la hauteur d'une descente.
  const surface = (q: QuestionDeMobiiz) => (q.unite === "m²" && (q.cle.startsWith("mesure:") || /^param:surface(?:@|$)/.test(q.cle)) ? 0 : 1);
  const vide = [...ouvertes].sort((a, b) => surface(a) - surface(b)).find((q) => changeLaCommande(fiche, q, calculer));
  if (vide) return vide;
  if (posees.has(ETAPE_OUBLIS)) return null;
  const oublis = oublisProposes(ecran, d).slice(0, OUBLIS_PROPOSES);
  if (oublis.length === 0) return null;
  const noms = oublis.map((o) => o.label.replace(/\s*\(.*$/, "").replace(/,\s.*$/, "").replace(/\s+\d.*$/, "").toLowerCase());
  const enPhrase = noms.length === 1 ? noms[0]! : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;
  return { cle: ETAPE_OUBLIS, texte: `Je t'ajoute aussi : ${enPhrase} ?`, boutons: [{ label: "Oui, ajoute tout", valeur: "tout" }, { label: "Non, c'est bon", valeur: "rien" }], unite: null, libre: false, offerts: oublis.map((o) => o.key) };
}

/** La question est posée : au carnet, et en attente de sa réponse. `null` : plus rien n'est attendu. */
export function poserLaQuestion(fiche: FicheDeChantier, question: QuestionDeMobiiz | null): FicheDeChantier {
  const donnees = { ...fiche.donnees };
  if (question) {
    // JAMAIS DEUX FOIS : sa clé, les autres clés de la même case, et sa phrase (deux clés qui diraient la même chose).
    avecDans(donnees, QUESTIONS_POSEES, question.cle, ...(question.memes ?? []), ...(question.cle === ETAPE_OUBLIS ? [] : [`texte:${n(question.texte)}`]));
    donnees[QUESTION_EN_COURS] = JSON.stringify(question);
    if (question.offerts) donnees[OUBLIS_DITS] = JSON.stringify(question.offerts);
  } else delete donnees[QUESTION_EN_COURS];
  return { ...fiche, donnees };
}

// ── LES RÉPONSES QUE LE CODE COMPREND SEUL (sans modèle : instantané) ─────────────────────────────────────────────────────────

const SAIS_PAS = /^(?:(?:ben|bah|euh|non|oh|ah|alors|bon)\s+)*(?:(?:j(?:e|')?\s*)?(?:ne\s+|n')?(?:en\s+)?(?:sais|sait)\s+(?:pas|plus|rien)(?:\s+(?:moi|trop|du tout|encore))?|aucune idee|(?:tu\s+)?(?:mets?|laisses?|gardes?)(?:\s+(?:la|le|les|ca|moi ca))?\s+en\s+attente|en\s+attente|(?:on\s+(?:voit|verra)\s+(?:ca\s+)?)?plus\s+tard|je\s+(?:te\s+)?(?:confirmerai|confirme|dirai|redirai|redis|rappelle|verrai)(?:\s+(?:ca|plus tard|apres|demain))*|a\s+(?:voir|confirmer)|pas\s+encore|(?:on\s+)?laisse(?:r|z)?(?:\s+(?:tomber|ca|la))?|passe(?:\s+(?:a\s+la\s+suite|celle la))?|on\s+s\s?en\s+fou(?:t|s)|(?:je\s+)?m\s?en\s+fou(?:t|s)|peu importe|(?:c\s?est\s+)?pas\s+grave|(?:question\s+)?suivante?|on verra(?:\s+(?:plus tard|apres))?|n\s?importe)\s*$/;
const SORS_LA_LISTE = /\b(?:sor[st]?|donne|balance|envoie|fai[st]?|montre|file|crache)[ -]*(?:moi|nous)?\s+(?:donc\s+|juste\s+|vite\s+|maintenant\s+)?(?:la|le|ma|mon|cette|ce)\s+(?:liste|quantitatif|quantitative|commande)\b|\b(?:je\s+veux|je\s+voudrais)\s+(?:juste\s+)?(?:la|ma|le|mon)\s+(?:liste|quantitatif)\b/;
const PIECES_NOMMEES = /\b(?:descentes?|gouttieres?|faitages?|rives?|noues?|aretiers?|velux|fenetres?|cheminees?|crochets?|liteaux|ecran|voliges?|solins?|coudes?|colliers?|dauphins?|naissances?|angles?|talons?|pattes?|pointes?|tuiles?|ardoises?|rampants?|pans?|toits?|toitures?|surface|egouts?|chatieres?|bacs?|bandes?)\b/g;
const propre = (t: string) => n(t).replace(/['’]/g, " ").replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export const neSaitPas = (phrase: string): boolean => SAIS_PAS.test(propre(phrase));
/** « Sors-moi la liste » : même au milieu d'une phrase (« je m'en fous, sors-moi le quantitatif, c'est de la HP10 »). */
export const veutSaListe = (phrase: string): boolean => SORS_LA_LISTE.test(propre(phrase));

/** Une réponse courte qui désigne sans doute un bouton, ou un nombre seul pour une mesure : le geste, sans modèle. */
export function reponseSansModele(question: QuestionDeMobiiz | null, phrase: string): Geste[] | null {
  const p = propre(phrase);
  if (!p) return null;
  // « Je m'en fous, sors-moi la liste » : rien d'autre à entendre (ni un nombre, ni un article) → tout de suite, sans modèle.
  if (veutSaListe(phrase) && p.split(" ").length <= 14 && !/\d|ardois|tuile|zinc|goutti|descente|velux|faitage|liteau|crochet|rive|noue|ecran|hp ?10/.test(p)) return [{ g: "liste" }];
  if (!question) return null;
  if (neSaitPas(phrase)) return question.cle === ETAPE_OUBLIS ? [{ g: "suggestions", prend: [], laisse: ["*"] }] : [{ g: "laisse", cle: question.cle }];
  const exact = question.boutons.find((b) => propre(b.label) === p || n(b.valeur) === p);
  if (question.cle === ETAPE_OUBLIS) {
    if (exact?.valeur === "tout" || /^(?:(?:oui|ouais|ok|allez|vas y|go|ajoute|mets|met|prends|je prends|banco|carrement|parfait|nickel|tout|tous|toutes|les|ca|le|moi|bien sur|d accord|c est bon)\s*)+$/.test(p)) return [{ g: "suggestions", prend: ["*"], laisse: [] }];
    if (exact?.valeur === "rien" || /^(?:non|nan|rien|aucune?|pas besoin|ca ira)(?:\s+(?:merci|c est bon|ca ira|rien|pas besoin))*$/.test(p)) return [{ g: "suggestions", prend: [], laisse: ["*"] }];
    return null;
  }
  if (exact) return [{ g: "donnee", cle: question.cle, valeur: exact.valeur }];
  if (p.split(" ").length > 6) return null;
  // IL PARLE D'AUTRE CHOSE (rejeu du 27 décembre 2026 : « Les descentes font trois mètres », répondu à « Combien d'angles ? », notait trois
  // angles) : une phrase qui nomme une pièce dont la question ne parle pas va au cerveau.
  if ((p.match(PIECES_NOMMEES) ?? []).some((m) => !propre(question.texte).includes(m.replace(/[sx]$/, "")) && !question.boutons.some((b) => propre(b.label).includes(m)))) return null;
  if (question.boutons.length === 0) {
    const m = /^(?:(?:oui|ben|bah|euh|environ|a peu pres|c est|il y a|ca fait|fait|il fait|elle fait|y en a)\s+)*(\d+(?:[ .,]\d{1,2})?)\s*(?:m2|m|ml|metres?|metres? carres?|m carres?|carres?|mm|cm)?$/.exec(n(nombresDits(phrase)).replace(/['’]/g, " ").replace(/²/g, "2").replace(/[!?.]+$/, "").trim());
    if (!m || !question.unite || (question.unite === "m" && /carre|m2|²/.test(n(phrase).replace(/²/g, "2")))) return null;
    const x = m[1]!.replace(/[ ,]/, ".");
    return question.cle.startsWith("mesure:") ? [{ g: "change", id: question.cle.slice(7), quantite: x, unite: question.unite }] : [{ g: "donnee", cle: question.cle, valeur: x }];
  }
  // « Trois. », « trois angles » : le nombre dit en lettres trouve son bouton.
  const seul = /^(?:(?:oui|ben|bah|euh|c est|il y en a|y en a|j en ai)\s+)*(\d+)(?:\s+([a-z]+))?$/.exec(p.split(" ").map((m) => (Number.isInteger(LETTRES[m]) && !/aine$/.test(m) ? String(LETTRES[m]) : m)).join(" "));
  if (seul && (!seul[2] || propre(question.texte).includes(seul[2]))) {
    const b = question.boutons.find((x) => x.valeur === seul[1] || propre(x.label) === seul[1]);
    if (b) return [{ g: "donnee", cle: question.cle, valeur: b.valeur }];
  }
  const q: QuestionNumerotee = { numero: 1, cle: question.cle, texte: question.texte, options: question.boutons.map((b) => ({ label: b.label, value: b.valeur })), unite: question.unite };
  try {
    const [r] = interpreterReponsesNumerotees([q], phrase);
    const b = r?.statut === "compris" ? question.boutons.find((x) => x.valeur === r.valeur) : undefined;
    return b ? [{ g: "donnee", cle: question.cle, valeur: b.valeur }] : null;
  } catch {
    return null;
  }
}

// ── LES GESTES, VÉRIFIÉS ET APPLIQUÉS ─────────────────────────────────────────────────────────────────────────────────────────

const LETTRES: Record<string, number> = { un: 1, une: 1, seul: 1, seule: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, douze: 12, quinze: 15, vingt: 20, trente: 30, demi: 0.5, dizaine: 10, douzaine: 12, quinzaine: 15, vingtaine: 20, trentaine: 30, quarantaine: 40, cinquantaine: 50, centaine: 100 };
const nombresDe = (t: string) => [...t.replace(/(\d)\s*[x×/]\s*(\d+)/gi, "$1; $2;").replace(/(\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, "$1").matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", ".")));

/**
 * AUCUN NOMBRE INVENTÉ : un nombre écrit par le cerveau est un nombre dit, ou se tire de ce qui est dit (longueur × rampant × pans,
 * surface ÷ rampant, deux côtés, le reste d'une soustraction).
 */
export function nombresPermis(dit: string): (x: number) => boolean {
  const dits = new Set<number>([...nombresDe(dit), ...nombresDe(nombresDits(dit)), ...nombresPossibles(dit), 1, 2]);
  for (const mot of dit.toLowerCase().split(/[^\p{L}]+/u)) if (LETTRES[mot] !== undefined) dits.add(LETTRES[mot]!);
  const base = [...dits].filter((x) => x > 0).slice(-60);
  const un = new Set<number>(base);
  for (const a of base) for (const b of base) for (const v of [a * b, a + b, a - b, a / b]) if (v > 0) un.add(Math.round(v * 100) / 100);
  const deux = new Set<number>(un);
  for (const a of un) for (const k of [2, 3, 4]) deux.add(Math.round(a * k * 100) / 100).add(Math.round((a / k) * 100) / 100);
  for (const a of base) for (const b of base) for (const c of base.filter((x) => x <= 12)) deux.add(Math.round(a * b * c * 100) / 100);
  return (x) => [...deux].some((d) => Math.abs(d - x) < 0.011 + d * 0.005);
}

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Ce qui porte le chantier, et les pièces qui vont avec : leur ordre d'entrée dans la fiche. */
const OUVRAGE = /^(?:couverture|toit|toiture|ardoises?|tuiles? (?!de rive|a rabat|a douille)|bac acier|zinc|gouttieres?|cheneau|(?:tubes?|tuyaux?) de descente|descentes?)\b/;
const POINTES = /^(?:les |des )?pointes?(?: (?:associees?|galva\w*|qui vont avec|annelees?|torsadees?))*(?: (?:pour|de|des) (?:les? |la )?(voliges?|liteaux|contre ?liteaux|bois))?$/;
const COUVERTURE_DITE = /^(?:couverture|toit|toiture)\b/;
/**
 * SES MOTS, REMIS À LEUR PLACE avant d'entrer dans la liste (Greg, 27 décembre 2026) : ce qui est déjà posé ne se commande pas ; les
 * jouées suivent l'ardoise du toit ; le feutre est celui du bac ; « 3 m de tuyau de descente » est la hauteur de la descente.
 */
const nombreDe = (v: EngineAnswer | undefined): number => (v && typeof v === "object" && "value" in v ? Number(v.value) : NaN);
/** Une pièce pliée du joint debout, à sa longueur : celle du toit, ou deux rampants par pan ; rien quand une cote manque. */
function pieceDuJointDebout(cle: string, fiche: FicheDeChantier): { cle: string; mots: string; metres: string }[] {
  const quoi = /^couverture-zinc-joint-debout\/(egout|faitage|rive)$/.exec(cle)?.[1];
  if (!quoi) return [];
  const surface = fiche.lecture.lignes.filter((l) => /zinc|joint debout/.test(n(l.designation)) && /^m(?:²|2)/.test(l.unite ?? "")).map((l) => Number(String(l.quantite).replace(",", ".")))[0];
  const rampant = nombreDe(fiche.donnees["param:longueur_rampant"]);
  const pans = nombreDe(fiche.donnees["param:nb_pans"]) || 1;
  const longueur = nombreDe(fiche.donnees["param:longueur_toit"]) || (surface && rampant ? surface / rampant / pans : NaN);
  const metres = quoi === "rive" ? 2 * rampant * pans : quoi === "egout" ? longueur * pans : longueur;
  if (!(metres > 0)) return [];
  return [{ cle, mots: { egout: "Bande d'égout zinc", faitage: "Faîtage zinc", rive: "Bande de rive zinc" }[quoi]!, metres: String(Math.round(metres * 100) / 100) }];
}
const RIVE_D_UN_COTE = /^(?:une |la |1 )?(?:seule )?rives?(?: zinc)? (?:a |de |du cote )?(?:la )?(?:gauche|droite)\b/;
const toitEnZinc = (connus: readonly string[]) => connus.some((x) => /zinc/i.test(x) && COUVERTURE_DITE.test(n(x))) && !connus.some((x) => /ardoise|tuile|bac acier/i.test(x));
/**
 * « SI LA PENTE POSE PROBLÈME, TU ME LE DIS » (examen final, Greg, 27 décembre 2026) : Mobiiz prépare une commande, il ne contrôle ni
 * la pente ni la compatibilité. Il le dit en une phrase, une fois, puis la liste sort quand même.
 */
export const PHRASE_SANS_CONTROLE = "Je ne contrôle pas la conformité de la pose : pour ça, vois la documentation du fabricant. Je te prépare quand même ta liste.";
export function demandeUnControle(phrase: string): boolean {
  const t = n(phrase);
  return /\b(?:pente|compatibles?|compatibilite|conformes?|conformite|aux normes|dtu)\b/.test(t) && /\b(?:pose (?:un |des )?(?:probleme|souci)s?|tu me (?:le )?dis|dis[- ]moi|verifie|tu me (?:le )?signales?|ca (?:passe|va|ira)|c est (?:bon|possible))\b/.test(t);
}
/**
 * « LAISSE LES RIVES À CONFIRMER », « METS-LA EN ATTENTE, JE TE CONFIRMERAI » (examen final, Greg, 27 décembre 2026) : la pièce dont il
 * parle (la dernière nommée avant ces mots) reste dans la liste sans quantité, et sa question ne se pose pas.
 */
const PIECE_EN_ATTENTE = /\b(noue|rive|faitage|aretier|cheminee|abergement|gouttiere|descente|solin|egout|velux|fenetre|chatiere|liteau|ecran)s?\b/g;
export function piecesEnAttente(dit: string): string[] {
  const t = n(dit);
  const mots = new Set<string>();
  for (const m of t.matchAll(/\b(?:en attente|a confirmer|je te (?:le |la |les )?confirmerai)\b/g)) {
    const avant = t.slice(Math.max(0, m.index - 260), m.index);
    const dernier = [...avant.matchAll(PIECE_EN_ATTENTE)].at(-1)?.[1];
    if (dernier) mots.add(dernier);
  }
  return [...mots];
}
/**
 * « GOUTTIÈRE BANDEAU AVEC LES CROCHETS, gouttière bandeau de 25 » (la dictée de Greg, 27 décembre 2026) : sur un toit d'ardoises, ses
 * crochets étaient pris pour ceux de l'ardoise, et la gouttière disparaissait de la liste → la gouttière une fois, avec sa mention la plus
 * complète, et ses crochets à elle.
 */
function gouttiereEtCrochets(a: ArticleDit): ArticleDit[] {
  if (!/^gouttieres?\b/.test(n(a.article))) return [a];
  const AVEC = /,?\s*(?:avec|et|\+)\s+(?:(?:les|ses|des|leurs)\s+)?crochets?(?!\s+d['’]ardoise)(?:\s+de\s+goutti[eè]res?)?/iu;
  const sans = a.article.replace(AVEC, "").trim();
  const mentions = sans.split(/\s*,\s*(?=goutti[eè]re)/iu);
  const article = mentions.length > 1 ? mentions.reduce((x, y) => (y.length >= x.length ? y : x)) : sans;
  const gouttiere = { ...a, article: majuscule(article) };
  return AVEC.test(a.article) ? [gouttiere, { article: "Crochets de gouttière", quantite: null, unite: null, longueur: null }] : [gouttiere];
}
function commeAuComptoir(dits: readonly ArticleDit[], dit: string, fiche: FicheDeChantier): ArticleDit[] {
  const connus = [...fiche.lecture.lignes.map((l) => l.designation), ...dits.map((a) => a.article)];
  const formats = new Set(connus.filter((x) => /ardoise/i.test(x) && !/fibres?.?ciment/i.test(x)).flatMap((x) => /\b\d{2}\s*[x×]\s*\d{2}\b/.exec(x)?.[0] ?? []));
  const sortie: ArticleDit[] = [];
  const auSol = new Set([...dit.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:m²|m2|m[èe]tres?\s+carr[ée]s?)\s+(?:au|de)\s+sol/gi)].map((m) => Number(m[1]!.replace(",", "."))));
  const cote = (v: EngineAnswer | undefined) => (v && typeof v === "object" && "value" in v ? Number(v.value) : NaN);
  const rampant = [Number(/rampants?\D{0,12}(\d+(?:[.,]\d+)?)/i.exec(dits.map((a) => `${a.article} ${a.quantite ?? ""}`).join(" ; "))?.[1]?.replace(",", ".")), cote(fiche.donnees["param:longueur_rampant"])].find((x) => x > 0) ?? null;
  const ensemble = /c[ôo]te [àa] c[ôo]te|jumel[ée]e?s|superpos[ée]e?s/i.exec(dit)?.[0]?.toLowerCase();
  // EXAMEN FINAL (Greg, 27 décembre 2026, cinq dictées réelles). Une consigne de pose n'est pas le nom d'un article (« Volige 18x200
  // espacement fermettes 60 cm, 3 pointes par volige à chaque appui ») : elle va à sa case. Dite et oubliée par le cerveau (« les
  // chevrons sont tous les cinquante centimètres »), le code la relit dans ses mots. Rien n'est « compatible » sur parole.
  const enChiffres = nombresDits(dit);
  const entraxeDit = /\b(?:chevrons?|fermettes?)\b[^.;\n]{0,45}?(\d{2,3})\s*(?:cm|centim[èe]tres?)\b/iu.exec(enChiffres)?.[1];
  const combien = /\b(\d|une?|deux|trois|quatre|cinq|six)\s+pointes?\s+par\s+volige/iu.exec(enChiffres)?.[1]?.toLowerCase();
  const pointesDites = combien ? String(LETTRES[combien] ?? combien) : undefined;
  const consignes: ArticleDit[] = [];
  if (entraxeDit && !dits.some((x) => /^(?:chevrons?|entraxe|fermettes?)\b/.test(n(x.article)))) consignes.push({ article: `Chevrons entraxe ${entraxeDit} cm`, quantite: null, unite: null, longueur: null });
  // « Je pars sur du zinc en bobines » dit, et le cerveau n'en fait pas un article : il profile lui-même ses bacs.
  if (/\b(?:en|les|des|mes|du zinc en) bobines?\b/iu.test(dit) && dits.some((x) => /joint debout/i.test(x.article) && COUVERTURE_DITE.test(n(x.article))) && !dits.some((x) => /^bobines?\b/.test(n(x.article))))
    consignes.push({ article: "Bobines du joint debout", quantite: null, unite: null, longueur: null });
  if (pointesDites) consignes.push({ article: `Pointes par volige ${pointesDites}`, quantite: null, unite: null, longueur: null });
  const enAttente = piecesEnAttente(dit);
  // « Rive zinc (autre côté), 4,2 m » après « Rive zinc, 4,2 m » : la même pièce, les deux côtés ensemble.
  const lesDeuxCotes: ArticleDit[] = [];
  for (const x of dits.flatMap(gouttiereEtCrochets)) {
    const nu = x.article.replace(/\s*\((?:de )?l?['’ ]?autre c[oô]t[ée]\)\s*$/iu, "").replace(/\s+\(?c[oô]t[ée] (?:gauche|droite?)\)?\s*$/iu, "").trim();
    const premier = nu !== x.article.trim() && !/^tuiles?\b/.test(n(nu)) ? lesDeuxCotes.find((y) => n(y.article) === n(nu) && y.quantite && x.quantite && (y.unite ?? "") === (x.unite ?? "")) : undefined;
    if (premier) premier.quantite = String(Math.round((Number(premier.quantite!.replace(",", ".")) + Number(x.quantite!.replace(",", "."))) * 100) / 100);
    else lesDeuxCotes.push({ ...x, article: /^tuiles?\b/.test(n(nu)) ? x.article : nu });
  }
  // « Un Velux de 78 par 118, avec son raccord » rendu par le seul raccord : la fenêtre dite n'est jamais perdue.
  const raccordSeul = lesDeuxCotes.find((x) => /^raccords?\b.*\b(?:velux|fenetres?)\b/.test(n(x.article)) && /\d{2,3}\s?[x×]\s?\d{2,3}/.test(x.article));
  if (raccordSeul && /\b(?:velux|fenetres? de toit)\b/.test(n(dit)) && !lesDeuxCotes.some((x) => /^(?:fenetres?|velux)\b/.test(n(x.article))))
    lesDeuxCotes.push({ article: `Fenêtre de toit ${/\d{2,3}\s?[x×]\s?\d{2,3}/.exec(raccordSeul.article)![0]}`, quantite: raccordSeul.quantite ?? "1", unite: "pièces", longueur: null });
  for (const brut of [...consignes, ...lesDeuxCotes]) {
    const a = { ...brut };
    // « Un seul versant » : un pan. Un écran dit avec la surface du toit (« Écran HPV, 140 m² ») suit le toit : le moteur le compte.
    if (/^(?:un|une|deux|trois|quatre|\d+)(?: seule?)? versants?$/.test(n(a.article))) a.article = a.article.replace(/versant/iu, "pan");
    const toitDit = lesDeuxCotes.find((x) => COUVERTURE_DITE.test(n(x.article)) && x.quantite && /^m(?:²|2)$/.test((x.unite ?? "").trim()));
    if (/^ecrans?\b/.test(n(a.article)) && a.quantite && /^m(?:²|2)$/.test((a.unite ?? "").trim()) && toitDit && Math.abs(Number(a.quantite.replace(",", ".")) - Number(toitDit.quantite!.replace(",", "."))) / Number(toitDit.quantite!.replace(",", ".")) < 0.02) {
      a.quantite = null;
      a.unite = null;
    }
    // La pente n'est jamais une ligne (« Pente environ 5 degrés (à contrôler) ») : Mobiiz ne la contrôle pas et ne s'en sert pas.
    if (/^pente\b/.test(n(a.article))) continue;
    // « Couverture zinc naturel 0,65 à tasseaux » : des tasseaux, jamais un joint debout ; « Solin contre mur » : un solin.
    if (COUVERTURE_DITE.test(n(a.article)) && /\btasseaux?\b/.test(n(a.article)) && !/\bzinc (?:a|sur) tasseaux\b/.test(n(a.article)))
      a.article = a.article.replace(/\s*(?:[àa]|sur)\s+tasseaux?\b/iu, "").replace(/\bzinc\b/iu, "zinc à tasseaux");
    a.article = a.article.replace(/^(solins?)\s+contre\s+(?:le\s+|un\s+)?murs?\b/iu, "$1");
    if (!/^(?:chevrons?|entraxe|fermettes?|pointes? par volige)\b/.test(n(a.article))) {
      a.article = a.article
        .replace(/,?\s*(?:(?:espacement|entraxe)\s+(?:des\s+)?)?(?:fermettes?|chevrons?)\s+(?:(?:tous\s+les|espac\p{L}+\s+de|[àa])\s+)?\d+(?:[.,]\d+)?\s*c?m\b/iu, "")
        .replace(/,?\s*\d+\s+pointes?\s+par\s+volige(?:\s+[àa]\s+chaque\s+\p{L}+)?/iu, "")
        .replace(/,?\s*\d+\s+par\s+(?:appui|volige|chevron|fermette)s?\b(?:\s+[àa]\s+chaque\s+\p{L}+)?/iu, "")
        .replace(/,?\s*compatibles?\b[^,\d]*/iu, " ")
        .replace(/\s+/g, " ")
        .trim();
      // « Les bobines » d'un joint debout : il profile lui-même ; ce n'est pas un article de plus à côté des bacs.
      if (/^bobines?\b/.test(n(a.article)) && !a.quantite && connus.some((x) => /joint debout/i.test(x) && COUVERTURE_DITE.test(n(x)))) a.article = "Bobines du joint debout";
      if (/\b(?:a confirmer|en attente)\b/.test(n(a.article)) || (!a.quantite && !a.longueur && enAttente.some((mot) => new RegExp(`\\b${mot}s?\\b`).test(n(a.article))))) {
        a.attente = true;
        a.article = a.article.replace(/,?\s*\(?(?:[àa] confirmer|en attente)\)?/giu, "").trim();
        Object.assign(a, { quantite: null, unite: null, longueur: null });
      }
    }
    const t = n(a.article);
    // « Faîtage terre cuite, faîtières et accessoires » ET « Faîtière terre cuite, 17 m » : le même faîtage, compté une fois.
    if (/^faitages?\b/.test(t) && !a.quantite && dits.some((x) => x !== brut && /^faitieres?\b/.test(n(x.article)) && x.quantite)) continue;
    // La souche est celle de l'abergement déjà dit : pas une ligne de plus.
    if (/^souches?\b/.test(t) && !a.quantite && dits.some((x) => x !== brut && /abergement|entourage/.test(n(x.article)))) continue;
    // « Zinc en 650 de développé » sur un joint debout ou des tasseaux : c'est la largeur de sa bobine, dite, pas une valeur par défaut.
    if (COUVERTURE_DITE.test(t) && /joint debout|tasseau/.test(t)) a.article = a.article.replace(/\bd[ée]v(?:elopp[ée])?\.?\s*(?:de\s+)?(500|650)\b/iu, "bobine $1");
    // « Pointes pour liteaux et contre-liteaux » : les pointes de chacun.
    const deuxBois = !a.quantite ? /^pointes? (?:pour|de|des) (?:les? )?(voliges?|liteaux|contre[ -]?liteaux) et (?:les? |des? )?(voliges?|liteaux|contre[ -]?liteaux)$/.exec(t) : null;
    if (deuxBois) {
      for (const b of [deuxBois[1]!, deuxBois[2]!]) sortie.push({ ...a, article: `Pointes pour ${b.replace(/^contre /, "contre-")}` });
      continue;
    }
    if (/\b(?:deja (?:posee?s?|la|sur place)|en place|existante?s?)\b/.test(t) && !/remplac/.test(t)) continue;
    // « Crochets standard » : c'est la valeur courante des crochets d'ardoise, pas un article de plus.
    if (/^crochets?(?: d.ardoises?)? standards?$/.test(t) && connus.some((x) => /ardoise|crochets? (?!standard)/i.test(x))) continue;
    // Un jeu de coudes : les deux du dévoiement ; s'il compte ses coudes à part, son compte suffit.
    if (/^jeux? de coudes?\b/.test(t) || (/^coudes?\b/.test(t) && /^jeux?\b/i.test(a.unite ?? ""))) {
      if (dits.some((x) => x !== brut && /^coudes?\b/.test(n(x.article)))) continue;
      Object.assign(a, { article: a.article.replace(/^\s*jeux?\s+de\s+coudes?/i, "Coudes"), quantite: String(2 * (Number(a.quantite) || 1)), unite: "pièces" });
    }
    if (/ardoise/.test(t) && !/\d{2}\s*[x×]\s*\d{2}/.test(a.article) && !/crochet|clou|fibres?.?ciment|chatiere|closoir/.test(t) && formats.size === 1) a.article = `${a.article} ${[...formats][0]}`;
    if (ensemble && /^(?:velux|fenetres? de toit)/.test(t) && Number(a.quantite) >= 2 && !/cote a cote|jumel|superpos/.test(t)) a.article = `${a.article}, ${ensemble}`;
    // « Toit compliqué » dit à part : un mot du toit, pas un article.
    if (/^(?:toit|toiture|couverture) (?:complique|simple)e?$/.test(t)) {
      const toit = dits.find((x) => /^m(?:²|2)/.test(x.unite ?? "") && COUVERTURE_DITE.test(n(x.article)));
      const la = sortie.find((x) => toit && n(x.article).startsWith(n(toit.article)));
      if (la) la.article = `${la.article}, ${a.article.toLowerCase()}`;
      if (toit) continue;
    }
    // « UNE RIVE À GAUCHE », sur un toit en zinc (vraie conversation du 27 décembre 2026 : une ligne « Une seule rive à gauche · 5 m »
    // à côté des bandes de rive) : une bande de rive zinc, le long d'un rampant.
    if (RIVE_D_UN_COTE.test(t) && toitEnZinc(connus)) {
      const m = /^m(?:l|[èe]tres?)?$/i.test((a.unite ?? "").trim()) ? Number(a.quantite?.replace(",", ".")) : Number((/\d+(?:[.,]\d+)?(?=\s*m\b)/.exec(`${a.unite ?? ""} ${a.article}`)?.[0] ?? a.longueur ?? "").replace(",", ".")) || rampant;
      sortie.push({ ...a, article: "Bande de rive zinc", quantite: m ? String(m) : null, unite: m ? "m" : null, longueur: null });
      continue;
    }
    // « Dix mètres de solin », sur un chantier où il est question de zinc : du zinc (vraie conversation du 27 décembre 2026 : « Solin »
    // seul ne se comptait pas, et faisait sortir les bandes porte-solin déjà acceptées).
    if (/^solins?$/.test(t) && /zinc/i.test([dit, ...connus].join(" "))) a.article = "Solin zinc";
    // Des feuilles comptées par lui : son nombre est le bon, et il les plie.
    if (/^feuilles?\b.*\babergement de/.test(t) && !/abergement/i.test(dit)) a.article = a.article.replace(/abergement\s+de\s+(?:la\s+)?/i, "");
    // « 4 rampants », « 2 rives de 5 m » : des longueurs.
    const parBord = /^(?:rampants?|rives?|c[ôo]t[ée]s?|pans?)(?:\s+de\s+(\d+(?:[.,]\d+)?)\s*m?)?/i.exec((a.unite ?? "").trim());
    if (parBord && a.quantite && /\brives?\b/.test(t)) {
      const un = Number((parBord[1] ?? a.longueur ?? "").replace(",", ".")) || rampant;
      Object.assign(a, un ? { quantite: String(Math.round(Number(a.quantite.replace(",", ".")) * un * 100) / 100), unite: "m", longueur: null } : { quantite: null, unite: null });
    }
    // « 40 m² au sol » : ce n'est pas la surface du toit, même quand le cerveau l'oublie.
    if (a.quantite && /^m(?:²|2)$/.test((a.unite ?? "").trim()) && auSol.has(Number(a.quantite.replace(",", ".")))) a.unite = "m² au sol";
    if (/^feutre\b/.test(t)) {
      const bac = sortie.find((x) => /\bbac\b/.test(n(x.article)) && COUVERTURE_DITE.test(n(x.article)));
      if (bac) {
        if (!/feutre/i.test(bac.article)) bac.article = `${bac.article} avec feutre anti-condensation`;
        continue;
      }
    }
    if (EST_DESCENTE.test(nomDuComptoir(a.article))) {
      if (a.quantite && !a.longueur && /^(?:m|ml|m[èe]tres?)$/i.test((a.unite ?? "").trim())) Object.assign(a, { longueur: a.quantite, quantite: null, unite: "pièces" });
      const deja = sortie.find((x) => EST_DESCENTE.test(nomDuComptoir(x.article)));
      if (deja && a.longueur && !a.quantite && !deja.longueur) {
        deja.longueur = a.longueur;
        continue;
      }
    }
    sortie.push(a);
  }
  return sortie;
}
/** Deux toits dans la même phrase : la donnée suit celui qu'elle complète (« … en ardoise, deux pans, et la terrasse en zinc »). */
function toitDe(ref: Referential, a: ArticleDit, tous: readonly ArticleDit[]): string | null {
  const toits = tous.filter((x) => COUVERTURE_DITE.test(n(x.article)) && /^m(?:²|2)/.test(x.unite ?? ""));
  if (toits.length < 2) return null;
  const rang = tous.indexOf(a);
  const sien = [...toits].reverse().find((x) => tous.indexOf(x) < rang) ?? toits[0]!;
  return ouvrageNomme(ref, sien.article)?.id ?? null;
}
/**
 * Deux toits dits ensemble : les pans restent au plus grand ; la longueur et le rampant, à celui dont ils donnent la surface
 * (« la toiture, deux pans, 120 m² d'ardoise, et la petite terrasse en zinc, 3 m de rampant par 4 m » : la terrasse n'a qu'un pan).
 */
function chacunSonToit(ref: Referential, donnees: Record<string, EngineAnswer>, avant: Readonly<Record<string, EngineAnswer>>, lignes: FicheDeChantier["lecture"]["lignes"]): void {
  const toits = lignes.flatMap((x) => {
    const m2 = Number((x.quantite ?? "").replace(",", "."));
    const w = COUVERTURE_DITE.test(n(x.designation)) && /^m(?:²|2)/.test(x.unite ?? "") && m2 > 0 ? ouvrageNomme(ref, x.designation) : null;
    return w ? [{ w, m2 }] : [];
  });
  if (new Set(toits.map((x) => x.w.id)).size < 2) return;
  const neuve = (cle: string) => (JSON.stringify(donnees[cle]) !== JSON.stringify(avant[cle]) ? donnees[cle] : undefined);
  const nombre = (v: EngineAnswer | undefined) => Number(v && typeof v === "object" ? v.value : v);
  const ranger = (cle: string, x: (typeof toits)[number]) => {
    const sienne = `${cle}@${x.w.id}`;
    if (x.w.params.some((p) => `param:${p.key}` === cle)) donnees[sienne] ??= donnees[cle]!;
    if (avant[cle] === undefined) delete donnees[cle];
    else donnees[cle] = avant[cle];
  };
  const grand = toits.reduce((a, b) => (b.m2 > a.m2 ? b : a));
  if (neuve("param:nb_pans") !== undefined && avant["param:nb_pans"] === undefined) {
    ranger("param:nb_pans", grand);
    for (const cle of ["toit:pans", "param:pans_du_toit", "param:monopente"]) delete donnees[cle];
  }
  const surface = nombre(neuve("param:longueur_toit")) * nombre(neuve("param:longueur_rampant"));
  const sien = toits.find((x) => Math.abs(x.m2 - surface) < 0.5);
  if (sien) for (const cle of ["param:longueur_toit", "param:longueur_rampant"]) ranger(cle, sien);
}
/** Une ligne qui ne dit qu'une donnée du chantier : elle va à sa case. Rend `false` quand la ligne est un article. */
function noterLaLigneDeDonnee(ref: Referential, donnees: Record<string, EngineAnswer>, a: ArticleDit, tous: readonly ArticleDit[]): boolean {
  if (ref.workItems.length === 0) return false;
  const nom = a.article.trim();
  // « Rampant 6,10 m » (examen final, 27 décembre 2026 : lu 6 m, la virgule prise pour une pause) : la virgule d'un nombre reste.
  const t = n(nom).replace(/(?<!\d),|,(?!\d)|:/g, " ").replace(/\s+/g, " ").replace(/[.\s]+$/, "").trim();
  const connus = new Set(ref.workItems.flatMap((w) => w.params.map((p) => p.key)));
  const dite = /(\d+(?:[.,]\d+)?) ?(?:m|ml|metres?)?\b/.exec(t)?.[1] ?? a.quantite ?? a.longueur;
  const valeur = dite?.replace(",", ".") ?? null;
  // Deux toits : chacun son rampant (« Rampant zinc 3 m », « Rampant de l'appentis 3 m ») ; un seul : la donnée du chantier.
  const mesure = /^(?:longueur (?:du |de )?)?rampants?\b/.test(t) ? "longueur_rampant" : /^(?:longueur|long|largeur)\b(?!.*(?:gouttiere|rive|descente))|^(?:toit|pan)s? de long/.test(t) ? "longueur_toit" : null;
  if (mesure && connus.has(mesure)) {
    if (!valeur) return true;
    const reste = t.replace(/\d+(?:[.,]\d+)?|\b(?:longueur|largeur|long|rampants?|du|de|la|le|l|d|un|une|toit|toiture|pan|pans|faitage|egout|a|m|ml|metres?|couverture)\b|['’()]/g, " ").split(/\s+/).filter((w) => w.length > 2);
    const sien = reste.length ? tous.find((x) => x !== a && /^m(?:²|2)/.test(x.unite ?? "") && reste.some((w) => n(x.article).includes(w.replace(/s$/, "")))) : undefined;
    const matiere = sien ? n(sien.article) : reste.join(" ");
    const w = reste.length ? ref.workItems.find((x) => x.section === "principal" && x.params.some((p) => p.key === mesure) && ["joint debout", "ardoise", "tuile", "bac", "zinc"].some((m) => matiere.includes(m) && n(x.label).includes(m)) && (!/zinc|joint/.test(matiere) || /joint-debout/.test(x.id) || /tasseau/.test(matiere))) : undefined;
    // DEUX TOITS, un rampant dit sans nommer le sien (« 90 m² de HP10, et un appentis en joint debout de 15 m², 3 m de rampant ») :
    // il va au toit dont le calcul en dépend (la longueur des bacs), quand il n'y en a qu'un ; tuiles et ardoises se comptent sans lui.
    const enBacs = mesure === "longueur_rampant" && !w ? tous.filter((x) => COUVERTURE_DITE.test(n(x.article)) && /^m(?:²|2)/.test(x.unite ?? "")).map((x) => ouvrageNomme(ref, x.article)?.id).filter((x): x is string => !!x && /joint-debout|tasseaux|bac-acier/.test(x)) : [];
    const id = w?.id ?? (toitDe(ref, a, tous) && enBacs.length === 1 ? enBacs[0]! : toitDe(ref, a, tous));
    donnees[id && mesure === "longueur_rampant" ? `param:${mesure}@${id}` : `param:${mesure}`] = { value: valeur, unit: "m" };
    return true;
  }
  const parVolige = /^pointes? par volige (\d)$/.exec(t)?.[1];
  if (parVolige) {
    donnees["param:pointes_par_volige"] = { value: parVolige, unit: "u" };
    return true;
  }
  if (t === "bobines du joint debout") {
    donnees["param:faconnage@couverture-zinc-joint-debout"] ??= { value: "1", unit: "u" };
    return true;
  }
  const ligne = nom;
  // « Deux pans », « Chantier à Paimpol », « Chevrons tous les 60 » : ni nombre ni lieu ne sont des articles.
  if (/^(?:un(?: seul)?|une?|deux|trois|quatre|\d) (?:seul )?pans?$/.test(t) || /^pans?$/.test(t) || /^(?:chevrons?|entraxe) .*\d/.test(t)) {
    const entraxe = /^(?:chevrons?|entraxe)\b/.test(t) ? Number(valeur) : NaN;
    if (entraxe > 0) {
      const cm = entraxe < 3 ? entraxe * 100 : entraxe > 200 ? entraxe / 10 : entraxe;
      if (cm >= 30 && cm <= 150) donnees["param:entraxe_supports"] = { value: String(cm), unit: "cm" };
      return true;
    }
    const toit = toitDe(ref, a, tous);
    if (toit) {
      const combien = /\d/.exec(t)?.[0] ?? String(LETTRES[t.split(" ")[0]!] ?? a.quantite ?? 1);
      if (ref.workItems.find((w) => w.id === toit)?.params.some((p) => p.key === "nb_pans")) donnees[`param:nb_pans@${toit}`] = { value: combien, unit: "u" };
      return true;
    }
    Object.assign(donnees, ficheDeLaDictee(ref, /^pans?$/.test(t) ? `${a.quantite ?? 1} pans` : ligne).donnees);
    return true;
  }
  // « Surface au sol 100 m² », « Surface 80 m² » : la surface du toit déjà dit, jamais un article.
  if (/^surface\b/.test(t) && valeur) {
    if (/\bau sol\b/.test(`${t} ${a.unite ?? ""}`)) donnees["param:surface_au_sol"] = { value: valeur, unit: "m2" };
    else {
      const toit = tous.find((x) => COUVERTURE_DITE.test(n(x.article)) && !x.quantite);
      if (toit) Object.assign(toit, { quantite: valeur, unite: "m²" });
    }
    return true;
  }
  const lieu = /^\s*(?:le\s+)?chantier\s*:?\s*(?:est\s+)?(?:à|a|au|aux|sur|en|de)?\s*(\p{L}[\p{L}\s'’-]+?)\s*(?:\(?\d{5}\)?)?\s*$/iu.exec(ligne)?.[1];
  if (lieu) {
    if (!nEstPasUneCommune(lieu)) donnees[COMMUNE_KEY] = lieu.charAt(0).toUpperCase() + lieu.slice(1);
    return true;
  }
  // « Tuiles de rive à rabat, 24 m » (ou « 4 rampants de 6 m ») : la longueur des rives va à sa case, le moteur compte les tuiles.
  if (/^tuiles? (?:de rives?|a rabat)/.test(t)) {
    const q = Number((a.quantite ?? "").replace(",", "."));
    const l = Number((a.longueur ?? "").replace(",", "."));
    const metres = l > 0 ? (q > 0 ? q * l : l) : /^m/i.test(a.unite ?? "") ? q : 0;
    const w = metres > 0 ? ref.workItems.find((x) => /^couverture-tuiles/.test(x.id) && x.params.some((p) => p.key === "longueur_rives")) : undefined;
    if (w) donnees[`param:longueur_rives@${w.id}`] = { value: String(Math.round(metres * 100) / 100), unit: "m" };
    return false;
  }
  if (/^(?:tout |je |on |c est )?(?:les? |la )?(?:faconne|plie)\b/.test(t) || /^(?:je |on )?(?:commande|prends|achete)\b.*\b(?:faconnee?s?|faite?s?)\b/.test(t)) {
    const moi = !/^(?:je |on )?(?:commande|prends|achete)\b/.test(t);
    for (const p of ref.workItems.flatMap((w) => w.params.filter((x) => x.key === "faconnage" && x.choices)))
      for (const c of p.choices!)
        if (moi === /^je (?:faconne|plie)/.test(n(c.label))) {
          // IL CHANGE D'AVIS (« je plie moi », puis « finalement je les prends toutes faites ») : le dernier dit l'emporte, pour toutes les pièces.
          const deja = donnees["param:faconnage"];
          if (deja && (typeof deja === "string" ? deja : deja.value) !== c.value) for (const k of Object.keys(donnees)) if (/^param:faconnage@/.test(k)) delete donnees[k];
          // CE QU'IL DIT PASSE DEVANT CE QUE MOBIIZ AVAIT SUPPOSÉ (banc M05 rejoué, 1er janvier 2027 : la question du pliage restée sans
          // réponse, « tout fait » pris par défaut, puis « tout ça je le façonne moi-même, les bacs aussi » : les bacs restaient commandés).
          for (const k of pliagesSupposes(donnees)) if (k !== "param:faconnage") delete donnees[k];
          delete donnees[PLIAGES_SUPPOSES];
          donnees["param:faconnage"] = { value: c.value, unit: "u" };
        }
    return true;
  }
  return false;
}

export interface ArticleDit {
  article: string;
  quantite: string | null;
  unite: string | null;
  /** La longueur de chacun (« 2 descentes de 3 m »). */
  longueur: string | null;
  /** « Laisse les rives à confirmer », « mets-la en attente » : la ligne reste, sans quantité, et rien ne se demande. */
  attente?: boolean;
}
const COMPTE = "(?:pi[èe]ces?|pcs?|u|unit[ée]s?)";
const METRES = "(?:ml|m[èe]tres?(?! ?carr)|m(?![²2\\p{L}\\d]))";
const CARRES = "(?:m²|m2|m[èe]tres? carr[ée]s?)";
const VRAC = "(?:bo[îi]tes?|rouleaux?|sacs?|kg|kilos?|paquets?|cartouches?|longueurs?|tubes?|barres?|bottes?|palettes?|litres?|feuilles?)";
/** Une ligne écrite d'un trait (« Descente zinc Ø 80, 5 m, 2 descentes ») : son article, son compte, sa longueur. */
export function lireLArticle(ligne: string): ArticleDit {
  let t = ligne.replace(/^\s*[-•*]\s*/, "").replace(/\s*\((?:devant|derri[èe]re|avant|arri[èe]re|c[ôo]t[ée][^)]*)\)/giu, "").trim();
  let quantite: string | null = null;
  let unite: string | null = null;
  let longueur: string | null = null;
  const prendre = (re: RegExp, f: (m: RegExpExecArray) => void) => {
    const m = re.exec(t);
    if (!m) return false;
    f(m);
    t = (t.slice(0, m.index) + (m.index ? "" : "") + t.slice(m.index + m[0].length)).replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
    return true;
  };
  const N = "(\\d+(?:[.,]\\d+)?)";
  if (/^(?:\d+\s+)?(?:descentes?|(?:tubes?|tuyaux?) de descente)\b/iu.test(t)) {
    prendre(new RegExp(`,?\\s*${N}\\s*descentes?(?:\\s+de)?(?=\\s*(?:,|$|\\d))`, "iu"), (m) => (quantite = m[1]!)) || prendre(new RegExp(`,\\s*${N}\\s*(?:${COMPTE})?(?=\\s*(?:de\\s+\\d|,|$))`, "iu"), (m) => (quantite = m[1]!)) || prendre(/^(\d+)\s+(?=\p{L})/u, (m) => (quantite = m[1]!));
    prendre(new RegExp(`(?:,|\\s)\\s*(?:de\\s+|hauteur\\s+(?:de\\s+)?)?${N}\\s*${METRES}(?:\\s+(?:de haut(?:eur)?|chacune?))?`, "iu"), (m) => (longueur = m[1]!));
    return { article: t, quantite: quantite ?? "1", unite: "pièces", longueur };
  }
  const chaque = /\s+de chaque c[ôo]t[ée]\s*$/iu.exec(t)?.[0] ?? "";
  if (chaque) t = t.slice(0, -chaque.length);
  const derniere = (re: string) => new RegExp(`,\\s*${N}\\s*${re}\\s*(?=,|$)`, "iu");
  if (prendre(derniere(`${CARRES} au sol`), (m) => ([quantite, unite] = [m[1]!, "m² au sol"]))) return { article: t, quantite, unite, longueur };
  if (prendre(derniere(CARRES), (m) => ([quantite, unite] = [m[1]!, "m²"]))) return { article: t, quantite, unite, longueur };
  if (prendre(derniere(METRES), (m) => ([quantite, unite] = [m[1]!, `m${chaque ? " de chaque côté" : ""}`]))) return { article: t, quantite, unite, longueur };
  if (prendre(new RegExp(`,\\s*${N}\\s*(${VRAC})\\s*(?=,|$)`, "iu"), (m) => ([quantite, unite] = [m[1]!, m[2]!]))) return { article: t, quantite, unite, longueur };
  if (prendre(new RegExp(`,\\s*(\\d+)\\s*(?:${COMPTE})?\\s*(?=,|$)`, "iu"), (m) => ([quantite, unite] = [m[1]!, "pièces"]))) return { article: t, quantite, unite, longueur };
  return { article: `${t}${chaque}`, quantite, unite, longueur };
}
const EST_DESCENTE = /^(?:descentes?|(?:tubes?|tuyaux?) de descente)\b/iu;
/** Ce qui se compte d'après le toit ne se dit pas en m² (« contre-liteaux, 90 m² ») : le moteur le compte. */
const EN_LONGUEUR = /^(?:contre-?\s?(?:liteaux|lattes?)|liteaux?|lattes?|crochets?|clous?|pointes?)\b/iu;
const nomDuComptoir = (article: string): string =>
  article
    .trim()
    .replace(/[\s,]+$/, "")
    .replace(/\b(?:de )?diam[èe]tre\s*(?:de\s*)?(\d+)/iu, "Ø$1")
    // « Deux Velux MK04 » : le même nom, qu'il dise « Velux » ou « fenêtre de toit » (la voix et l'écrit donnent la même liste).
    .replace(/^velux(?=\s|$)(?!\s+(?:sur|et)\b)/iu, "Fenêtre de toit Velux")
    .replace(/^(?:entourages?|tours?)\s+(?:de\s+(?:la\s+)?)?(chemin[ée]es?)/iu, "Abergement de $1")
    .replace(/^(coudes?|colliers?)(?!\s+de\s+descente)\b/iu, "$1 de descente");
/** L'article dans la forme que le moteur lit sans hésiter : le compte devant, la mesure derrière. */
export function ligneDuComptoir(a: ArticleDit): string {
  const nom = nomDuComptoir(a.article);
  const u = (a.unite ?? "").trim();
  const q = a.quantite?.trim().replace(".", ",") || null;
  if (EST_DESCENTE.test(nom)) return `${q ?? "1"} ${nom.charAt(0).toLowerCase()}${nom.slice(1)}${a.longueur ? ` de ${a.longueur} m` : ""}`;
  // Ce qui se compte d'après le toit ne se dit pas en m² (« contre-liteaux, 90 m² ») : le moteur le compte.
  if (/^m(?:²|2)/.test(u) && EN_LONGUEUR.test(nom)) return nom;
  if (!q) return a.longueur ? `${nom}, ${a.longueur} m` : nom;
  if (/^m(?:²|2)?(?![\p{L}])|^m[èe]tre|^ml/iu.test(u)) return `${nom}, ${q} ${u}`;
  if (a.longueur) return `${nom}, ${String(Math.round(Number(q.replace(",", ".")) * Number(a.longueur.replace(",", ".")) * 100) / 100).replace(".", ",")} m`;
  if (u && !new RegExp(`^${COMPTE}$`, "iu").test(u)) return `${q} ${u} de ${nom.charAt(0).toLowerCase()}${nom.slice(1)}`;
  return `${q} ${nom.charAt(0).toLowerCase()}${nom.slice(1)}`;
}
const AU_SINGULIER = /^(?!pattes?\b|pointes?\b|crochets?\b)\p{L}+[^sx\s](?= |$)/u;
function seCompte(ref: Referential, nom: string): boolean {
  const w = ouvrageNomme(ref, nom);
  if (w) return w.params.some((p) => p.fromLineQuantity && p.unit === "u") && !w.params.some((p) => p.fromLineQuantity && /^m2?$/.test(p.unit));
  return articleDuMetier(ref.trade, nom)?.unite === "u";
}
/**
 * LES RIVES SUIVENT LE RAMPANT, LE FAÎTAGE LA LONGUEUR (Greg, 26 et 27 décembre 2026) : « habillage de rive gauche », « les habillages de
 * rive », « … sur la partie faîtage », sans leur longueur, sur un toit dont les cotes sont dites. Rien dans les données : rien d'inventé.
 */
/** Les longueurs que le code a tirées du toit (repère → mots et valeur), pour qu'elles le suivent. */
const BORDS_DEDUITS = "conversation:bords";
function bordsDeduits(donnees: FicheDeChantier["donnees"]): Record<string, { nom: string; q: string }> {
  const brut = donnees[BORDS_DEDUITS];
  try {
    return typeof brut === "string" ? (JSON.parse(brut) as Record<string, { nom: string; q: string }>) : {};
  } catch {
    return {};
  }
}
function longueurDuBord(nom: string, dit: string, fiche: FicheDeChantier): string | null {
  const t = n(nom);
  const donnees = fiche.donnees;
  if (/tuile|ardoise|crochet|collier|talon|naissance/.test(t) || !/\brives?\b|faitage|^faitieres?$|^gouttieres?\b/.test(t)) return null;
  const val = (k: string) => {
    const v = donnees[k];
    const x = v && typeof v === "object" && "value" in v ? Number(v.value) : NaN;
    return x > 0 ? x : null;
  };
  const rampant = val("param:longueur_rampant");
  const toits = fiche.lecture.lignes.filter((l) => COUVERTURE_DITE.test(n(l.designation)) && l.quantite && /^m(?:²|2)$/.test(l.unite ?? ""));
  const surface = toits.length === 1 ? Number(toits[0]!.quantite!.replace(",", ".")) : null;
  const longueur = val("param:longueur_toit");
  // Surface, longueur et rampant dits : le nombre de pans tombe juste, il ne se devine pas.
  const deduits = surface && rampant && longueur ? surface / rampant / longueur : null;
  const pans = val("param:nb_pans") ?? (deduits && Math.abs(deduits - Math.round(deduits)) < 0.05 && deduits > 0.9 ? Math.round(deduits) : 1);
  const duPan = longueur ?? (surface && rampant && val("param:nb_pans") ? Math.round((surface / rampant / pans) * 100) / 100 : null);
  if (/faitage|^faitieres?$/.test(t) && !/\brives?\b.*(?:gauche|droite)/.test(t)) return duPan ? String(duPan) : null;
  if (/^gouttiere/.test(t)) return duPan && toits.length === 1 ? String(/deux cotes|chaque cote|devant.*derriere/.test(t) || (/gouttieres\b/.test(t) && pans > 1) || /goutti[eè]res?[^.\n]{0,40}(?:deux|chaque)\s+c[ôo]t[ée]/i.test(dit) ? duPan * 2 : duPan) : null;
  if (!rampant) return null;
  const cotes = /deux cotes|chaque cote|gauche et (?:a )?droite|droite et (?:a )?gauche|\brives\b|^habillages/.test(t) || (!/gauche|droite|un cote/.test(t) && /\b(?:habillages de rives?|les rives|des rives|rives?\b.{0,20}(?:des deux|de chaque|gauche et))\b/.test(n(dit))) ? 2 : /gauche|droite|un cote|une rive/.test(t) ? 1 : 0;
  return cotes ? String(Math.round(rampant * pans * cotes * 100) / 100) : null;
}
/** L'article dans les cases du moteur. Les longueurs s'additionnent (« 2 rives de 7 m » : 14 m), sauf une descente, qui garde sa hauteur. */
function enElement(ref: Referential, a: ArticleDit): { mots: string; quantite: string | null; unite: string | null; donnees: Record<string, EngineAnswer> } {
  // « Trois boîtes de vis » (rejeu du 27 décembre 2026 : « Boîtes de vis · 3 boîtes ») : le contenant est l'unité, l'article vient après.
  const contenant = a.quantite ? /^(bo[iî]tes?|sacs?|rouleaux?|cartons?|paquets?|bottes?|seaux?|palettes?|cartouches?|bidons?|pots?)\s+(?:de\s+|d['’]\s*)(?=\p{L})/iu.exec(a.article.trim()) : null;
  const nom = nomDuComptoir(contenant ? majuscule(a.article.trim().slice(contenant[0].length)) : a.article);
  const u = (contenant?.[1]!.toLowerCase() ?? a.unite ?? "").trim();
  const q = a.quantite?.trim().replace(",", ".") || null;
  const deCouverture = ref.workItems.some((w) => w.params.some((p) => p.key === "hauteur_descente"));
  if (deCouverture && EST_DESCENTE.test(nom)) return { mots: `${nom}${a.longueur ? ` hauteur ${a.longueur.replace(".", ",")} m` : ""}`, quantite: q ?? "1", unite: "u", donnees: {} };
  if (/^m(?:²|2)|carr[ée]/iu.test(u)) {
    if (/\bau sol\b/iu.test(`${u} ${a.article}`)) return { mots: nom.replace(/\s*\bau sol\b/iu, ""), quantite: null, unite: null, donnees: q ? { "param:surface_au_sol": { value: q, unit: "m2" } } : {} };
    return EN_LONGUEUR.test(nom) ? { mots: nom, quantite: null, unite: null, donnees: {} } : { mots: nom, quantite: q, unite: "m²", donnees: {} };
  }
  // Les rives du toit se comptent en tuiles : leur longueur est déjà partie à sa case.
  if (/^tuiles? (?:de rives?|a rabat)/.test(n(nom)) && (/^(?:m|rampant|c[ôo]t|pan)/iu.test(u) || a.longueur)) return { mots: nom, quantite: null, unite: null, donnees: {} };
  // « Une sortie de toit », « un entourage de cheminée » : dit au singulier, ce qui se compte en vaut un.
  if (!q && !a.longueur && AU_SINGULIER.test(n(nom)) && seCompte(ref, nom)) return { mots: nom, quantite: "1", unite: "u", donnees: {} };
  if (!q) return { mots: nom, quantite: a.longueur, unite: a.longueur ? "ml" : null, donnees: {} };
  if (/^(?:m|ml|m[èe]tres?)(?!\p{L})/iu.test(u)) {
    const chaque = /c[ôo]t[ée]/iu.test(u);
    return { mots: nom, quantite: chaque ? String(Math.round(Number(q) * 200) / 100) : q, unite: "ml", donnees: chaque && /^goutti/.test(n(nom)) ? { "param:nb_lignes": { value: "2", unit: "u" } } : {} };
  }
  if (a.longueur && !new RegExp(`^${VRAC}$`, "iu").test(u)) return { mots: nom, quantite: String(Math.round(Number(q) * Number(a.longueur.replace(",", ".")) * 100) / 100), unite: "ml", donnees: {} };
  if (a.longueur) return { mots: `${nom}, longueur unitaire ${a.longueur.replace(".", ",")} m`, quantite: q, unite: u, donnees: {} };
  return { mots: nom, quantite: q, unite: !u || new RegExp(`^${COMPTE}$`, "iu").test(u) ? "u" : u, donnees: {} };
}
/** « 8 m devant, 8 m derrière » : le même article dit deux fois ne fait qu'une ligne. */
function sansRedite(articles: ArticleDit[]): ArticleDit[] {
  const sortie: ArticleDit[] = [];
  for (const a of articles) {
    const deja = sortie.find((x) => n(x.article) === n(a.article) && x.unite === a.unite && x.unite === "m" && x.quantite && a.quantite);
    if (!deja) sortie.push({ ...a });
    else if (deja.quantite === a.quantite && /^goutti/i.test(n(a.article))) deja.unite = "m de chaque côté";
    else deja.quantite = String(Number(deja.quantite!.replace(",", ".")) + Number(a.quantite!.replace(",", ".")));
  }
  return sortie;
}
/** La ligne sans un nombre que personne n'a dit (« Ø 80 », « dév. 25 », « 32x22 », « , 12 m »), ses mots gardés. */
const sansLeNombre = (ligne: string, x: number): string => {
  const nombre = String(x).replace(".", "[.,]");
  const unite = "(?:mm|cm|ml|m²|m2|m|u|pi[èe]ces?|boîtes?|rouleaux?|sacs?|kg|longueurs?|%|°)";
  return ligne
    .replace(new RegExp(`(?:Ø|ø|diam(?:[èe]tre)?\\.?|d[ée]v(?:elopp[ée])?\\.?|[ée]p(?:aisseur)?\\.?|de|en|,)?\\s*(?:\\d+(?:[.,]\\d+)?\\s*[x×/]\\s*)*(?<![\\d.,])${nombre}(?![\\d])(?:\\s*[x×/]\\s*\\d+(?:[.,]\\d+)?)*(?:\\s*${unite}(?![\\p{L}]))?`, "iu"), " ")
    .replace(/\s+/g, " ")
    .replace(/\s+,/g, ",")
    .replace(/^[\s,]+|[\s,]+$/g, "")
    .replace(/(?:^|\s)(?:de|en|à|du|des)$/iu, "")
    .trim();
};

export interface ResultatDesGestes {
  fiche: FicheDeChantier;
  /** Ce que le code n'a pas pris, dit au cerveau pour qu'il corrige (une fois, sans parler). */
  refus: string[];
  /** Un vrai doute, posé avec ses boutons. */
  doute: { question: string; boutons: { label: string; modifications: Modification[] }[] } | null;
  /** « Sors-moi la liste ». */
  sortie: boolean;
  change: boolean;
}

export function appliquerLesGestes(
  ref: Referential,
  avant: FicheDeChantier,
  gestesBruts: readonly Geste[],
  o: { /** Tout ce que l'artisan a dit depuis le début. */ dit: string; calculer: (f: FicheDeChantier) => Ecran; ecran?: Ecran; /** Ce qu'il vient de dire. */ phrase?: string; /** Le vrai cerveau du couvreur : une ligne libre (`ajoute` sans identifiant) est refusée, il recommence avec `pose`. */ structure?: boolean },
): ResultatDesGestes {
  // LES CASES DU CHANTIER deviennent les lignes de données que le code sait déjà ranger, écrites par lui (jamais par le cerveau).
  const PANS = ["", "Un pan", "Deux pans", "Trois pans", "Quatre pans"];
  const donneeDuChantier = (article: string): Geste => ({ g: "ajoute", ligne: article, article: { article, quantite: null, unite: null, longueur: null } });
  // FILET : « 100 m² au sol » dit, et le cerveau n'a pas rempli la case : le code la remplit (sinon la donnée se perd et la surface est redemandée).
  const auSol = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|m[èe]tres? carr[ée]s?)\s+au sol\b/iu.exec(o.phrase ?? "")?.[1];
  const avecLeSol: readonly Geste[] = o.structure && auSol && avant.donnees["param:surface_au_sol"] === undefined && !gestesBruts.some((g) => g.g === "chantier" && g.surface_sol) ? [...gestesBruts, { g: "chantier", longueur: null, rampant: null, pans: null, surface_sol: auSol, entraxe_cm: null, pointes_par_volige: null, commune: null, faconnage: null }] : gestesBruts;
  // LE TOIT EN ZINC PORTE DÉJÀ SON ZINC (examen E05, passe du 31 décembre 2026 : « Feuilles de zinc = ? », « Pattes de fixation zinc »
  // à chiffrer) : sur un toit à tasseaux ou à joint debout, « le zinc » dit sans quantité est la bobine du toit, déjà comptée ; les
  // pattes à tasseaux se font dans les chutes (VMZINC). Ni l'un ni l'autre ne fait une ligne vide. Une quantité dite reste la sienne.
  const motsDesToits = [...avant.lecture.lignes.map((l) => l.designation), ...avecLeSol.flatMap((g) => (g.g === "ajoute" ? [g.article?.article ?? g.ligne] : []))].map(n);
  const toitATasseaux = motsDesToits.some((m) => /^couverture zinc\b.*tasseaux/.test(m));
  const toitEnZinc = toitATasseaux || motsDesToits.some((m) => /^couverture zinc\b.*joint debout/.test(m));
  const dejaDansLeToit = (g: Geste) => o.structure && g.g === "ajoute" && !g.article?.quantite && ((toitATasseaux && /^pattes_zinc\b/.test(g.cle ?? "")) || (toitEnZinc && /^feuilles_zinc\b/.test(g.cle ?? "")));
  // LE CLOSOIR SUIT SON FAÎTAGE (A08, passe du 31 décembre 2026 : « 10 m de faîtage avec closoir » donnait 50 faîtières, la longueur
  // comptée deux fois). Quand le faîtage est dit avec sa longueur, le closoir se pose sans mesure : le moteur le compte sur le faîtage.
  const faitageMesure = [...avant.lecture.lignes.map((l) => ({ nom: l.designation, q: l.quantite })), ...avecLeSol.flatMap((g) => (g.g === "ajoute" ? [{ nom: g.article?.article ?? g.ligne, q: g.article?.quantite ?? null }] : []))].some((x) => /^fa[iî]t(?:i[eè]res|age)\b/i.test(x.nom) && !!x.q);
  const sansDoubleMesure = (g: Geste): Geste => {
    if (!o.structure || g.g !== "ajoute" || !g.article || !faitageMesure || !/^closoirs?\b/i.test(g.article.article) || !/^m(?:l|[èe]tres?)?$/i.test(g.article.unite ?? "")) return g;
    const article = { ...g.article, quantite: null, unite: null, longueur: null };
    return { ...g, article, ligne: ligneDuComptoir(article) };
  };
  // LES RIVES D'UN BAC ACIER SONT CELLES DU BAC (T11, passe du 31 décembre 2026 : « bac acier… la faîtière et les rives », posées en
  // bandes de rive zinc). Tous les toits du chantier sont en bac acier et il n'a pas dit « zinc » : la rive du bac, en longueurs de 2 m.
  const toitsDits = motsDesToits.filter((m) => /^couverture\b/.test(m));
  const toutEnBac = toitsDits.length > 0 && toitsDits.every((m) => /bac acier/.test(m)) && !/\bzinc\b/i.test(o.dit);
  const riveDuBac = (g: Geste): Geste => {
    if (!o.structure || !toutEnBac || g.g !== "ajoute" || !g.article || !/^rive_zinc\b/.test(g.cle ?? "")) return g;
    const article = { ...g.article, article: "Rives bac acier" };
    return { ...g, article, ligne: ligneDuComptoir(article), cle: "rive_bac" };
  };
  // « LAISSE TOMBER LE FAÎTAGE » n'est pas « mets-le en attente » (E04, passe du 31 décembre 2026) : la pièce abandonnée ne fait pas de
  // ligne « à confirmer ». Seul « laisse à confirmer », « mets en attente », « je te confirmerai » gardent la ligne (27 décembre).
  const abandonnees = [...n(o.phrase ?? "").matchAll(/\blaisse tomber (?:pour )?(?:le |la |les |l |l'|ce |cette )?([a-z]{4,})/g)].map((m) => m[1]!.replace(/s$/, ""));
  const laisseTomber = (g: Geste) => o.structure && g.g === "ajoute" && !!g.article?.attente && !g.article.quantite && abandonnees.some((mot) => n(g.article!.article).includes(mot));
  // « JE FAÇONNE » NE SE DEVINE PAS (E04 en morceaux, 1er janvier 2027) : « calcule-moi les bobines » devenait « je façonne » pour toutes
  // les pièces, et le porte-solin partait en feuilles. Seuls ses mots le disent ; la pose `bobine` règle déjà les bacs.
  const faconneDit = /fa[çc]onn|\bpli(?:e|er|age|é|ée|ées|és)\b|moi[- ]m[êe]me|profil|faire sonner|sur place|tout(?:es)? fait|tout(?:es)? pr[êe]t|d[ée]j[àa] fait|j['’ ]ach[èe]te|command[ée]|au n[ée]goce/i.test(o.dit);
  // « LES POINTES », sans dire de quoi : toutes celles du bois et des pattes (G01, F06), même quand il ne pense qu'à la volige.
  const motsDuTour = n(o.phrase ?? "");
  const pointesSeules = /\bpointes?\b(?! (?:par|pour|de|des|du|a|en|qui fixent|dans)\b)/.test(motsDuTour) && !/\bpointes? (?:pour|de|des) (?:la |les |le )?(?:voliges?|liteaux?|contre|pattes?)/.test(motsDuTour);
  const toutesLesPointes = (g: Geste): Geste => {
    if (!o.structure || !pointesSeules || g.g !== "ajoute" || !g.article || g.article.quantite || !/^pointes_(?:volige|pattes|liteaux|contre_liteaux)\b/.test(g.cle ?? "")) return g;
    return { g: "ajoute", ligne: "Pointes", article: { article: "Pointes", quantite: null, unite: null, longueur: null }, cle: "pointes|", cote: null };
  };
  // « METS-LA EN ATTENTE, JE TE CONFIRMERAI » (W02 en morceaux, 1er janvier 2027) : dit d'une pièce déjà notée, c'est la ligne « à
  // confirmer », même quand le cerveau ne fait que laisser sa case.
  const enAttente = (g: Geste): Geste => {
    if (!o.structure || g.g !== "laisse" || !/^mesure:/.test(g.cle) || !/\ben attente\b|\bconfirm/i.test(o.phrase ?? "")) return g;
    const l = avant.lecture.lignes.find((x) => x.ref === g.cle.slice(7));
    const id = l ? IDS_DU_CATALOGUE.find((x) => champsDeLaLigne(x, l.designation)) : undefined;
    return l && id ? { g: "ajoute", ligne: l.designation, article: { article: l.designation, quantite: null, unite: null, longueur: null, attente: true }, cle: `${id}|`, cote: null } : g;
  };
  // FILET : « entourage de cheminée 80 par 60 », la taille oubliée par le cerveau (T23).
  const tailleDite = /(?:chemin[ée]e|entourage|abergement|souche)[^.;\n]{0,40}?(?<![\d,.])(\d{1,3}(?:[.,]\d+)?)\s*(?:cm|m)?\s*(?:par|sur|[x×])\s*(\d{1,3}(?:[.,]\d+)?)(?![\d,.])/iu.exec(o.phrase ?? "");
  const avecSaTaille = (g: Geste): Geste => {
    if (!o.structure || !tailleDite || g.g !== "ajoute" || g.cle !== "abergement|" || !g.article || g.article.attente) return g;
    const p = poseLue({ id: "abergement", dimensions: `${tailleDite[1]}x${tailleDite[2]}` });
    if ("refus" in p || !/^\d+x\d+$/.test(p.champs.dimensions ?? "")) return g;
    const article = { ...g.article, article: ligneDeLaPose(p) };
    return { ...g, article, ligne: ligneDuComptoir(article), cle: cleDeLaPose(p) };
  };
  // LA VOLIGE D'UN TOIT EN ZINC a la surface du toit : recalculée par le cerveau ou laissée au moteur, c'est la même ligne (E04, trois passages).
  const voligeDuToit = (g: Geste): Geste => {
    if (!o.structure || !toitEnZinc || g.g !== "ajoute" || !g.deduit || !g.article || !/^volige\b/.test(g.cle ?? "")) return g;
    const article = { ...g.article, quantite: null, unite: null };
    return { ...g, article, ligne: ligneDuComptoir(article) };
  };
  // « TUILES VOLNAY » EST LA VOLNAY PV (banc vocal B08, 1er janvier 2027 : la ligne restait « Tuiles · 140 m² », non comptée, et « Quel
  // modèle de tuile ? » était posée alors qu'il venait de le dire). Le modèle dit par un seul mot (« Volnay », « Alegra ») prend le nom
  // du seul produit du référentiel qui porte ce nom ; deux produits possibles, ou aucun : ses mots restent.
  const modeleConnu = (g: Geste): Geste => {
    const id = g.g === "ajoute" && g.cle ? g.cle.split("|")[0]! : "";
    if (!o.structure || g.g !== "ajoute" || !g.article || !/^toit_tuile/.test(id)) return g;
    const champs = champsDeLaLigne(id, g.article.article);
    const dit = champs?.modele ? n(champs.modele).replace(/^tuiles? /, "") : "";
    if (!champs || !dit) return g;
    const produits = ref.products.filter((p) => /^roof_tile(?:_canal)?$/.test(p.family) && (p.aliases.some((a) => n(a) === dit) || n(p.shortLabel ?? "").replace(/^tuiles? /, "") === dit));
    const nom = produits.length === 1 ? (produits[0]!.shortLabel ?? "").replace(/^tuiles?\s+/i, "") : "";
    if (!nom || n(nom) === dit) return g;
    const article = { ...g.article, article: ligneDesChamps(id, { ...champs, modele: nom }) };
    return { ...g, article, ligne: ligneDuComptoir(article), cle: `${id}|modele=${nom.toLowerCase()}` };
  };
  // « 18 M DE RIVE », PUIS « LA RIVE, JE LA PLIE MOI-MÊME » (banc vocal B18, 1er janvier 2027 : « rive · 18 m » d'un côté, « Bande de
  // rive zinc » sans quantité de l'autre, et « Combien de mètres de bande ? »). La pièce du catalogue posée sans mesure reprend la
  // ligne nue déjà notée dont elle redit tous les mots, avec sa mesure : une pièce, une ligne.
  const ligneNueReprise = (g: Geste): Geste[] => {
    const id = g.g === "ajoute" && g.cle ? g.cle.split("|")[0]! : "";
    if (!o.structure || g.g !== "ajoute" || !g.article || g.article.quantite || g.article.attente || !id || id === "autre") return [g];
    if (avant.lecture.lignes.some((l) => champsDeLaLigne(id, l.designation))) return [g];
    const mots = new Set(n(g.article.article).split(/\s+/).map((m) => m.replace(/s$/, "")));
    const nues = avant.lecture.lignes.filter((l) => {
      const siens = n(l.designation).split(/\s+/).map((m) => m.replace(/s$/, "")).filter((m) => m.length > 2);
      return !!l.quantite && l.role !== "pose" && /^m(?:l)?$/.test(l.unite ?? "") && siens.length > 0 && siens.length <= 2 && siens.every((m) => mots.has(m)) && !IDS_DU_CATALOGUE.some((x) => champsDeLaLigne(x, l.designation));
    });
    // LE TOIT NOTÉ AVEC SES MOTS, PUIS NOMMÉ (banc vocal B11 : « Couverture zinc (appentis) · 12 m² », puis « joint debout » : un second
    // toit sans surface). Le toit du catalogue posé sans surface reprend le seul toit libre de la même matière.
    const matiere = /\b(zinc|ardoise|tuile|bac acier|cuivre)/.exec(n(g.article.article))?.[1];
    const toitsLibres = /^toit_/.test(id) && matiere ? avant.lecture.lignes.filter((l) => !!l.quantite && l.role !== "pose" && /^m ?(?:2|²)$/.test(l.unite ?? "") && /^(?:couverture|toit|toiture)\b/.test(n(l.designation)) && n(l.designation).includes(matiere) && !IDS_DU_CATALOGUE.some((x) => champsDeLaLigne(x, l.designation))) : [];
    const nue = nues.length === 1 ? nues[0]! : toitsLibres.length === 1 && nues.length === 0 ? toitsLibres[0]! : null;
    if (!nue) return [g];
    const article = { ...g.article, quantite: nue.quantite!.replace(".", ","), unite: /^m ?(?:2|²)$/.test(nue.unite ?? "") ? "m²" : "m" };
    return [{ g: "retire", id: nue.ref } as Geste, { ...g, article, ligne: ligneDuComptoir(article) }];
  };
  const gestes = avecLeSol.flatMap(ligneNueReprise).map(modeleConnu).map(voligeDuToit).map(avecSaTaille).map(enAttente).map(toutesLesPointes).map(sansDoubleMesure).map(riveDuBac).flatMap((g): Geste[] => {
    if (dejaDansLeToit(g) || laisseTomber(g)) return [];
    if (o.structure && g.g === "donnee" && /^param:faconnage(?:@|$)/.test(g.cle) && !faconneDit) return [];
    // « Gouttière sur bandeau » (N01) : le bandeau est le support, pas un habillage à commander.
    if (o.structure && g.g === "ajoute" && /^habillage\b/.test(g.cle ?? "") && !/habill/i.test(o.dit)) return [];
    if (g.g !== "chantier") return [g];
    const fr = (x: string) => x.replace(".", ",");
    return [
      ...(g.longueur ? [donneeDuChantier(`Longueur du toit ${fr(g.longueur)} m`)] : []),
      ...(g.rampant ? [donneeDuChantier(`Rampant ${fr(g.rampant)} m`)] : []),
      ...(g.pans && PANS[Number(g.pans)] ? [donneeDuChantier(PANS[Number(g.pans)]!)] : []),
      ...(g.surface_sol ? [{ g: "ajoute", ligne: `Surface au sol ${fr(g.surface_sol)} m²`, article: { article: "Surface au sol", quantite: fr(g.surface_sol), unite: "m²", longueur: null } } as Geste] : []),
      ...(g.entraxe_cm ? [donneeDuChantier(`Chevrons entraxe ${g.entraxe_cm} cm`)] : []),
      ...(g.pointes_par_volige ? [donneeDuChantier(`Pointes par volige ${g.pointes_par_volige}`)] : []),
      ...(g.commune ? [donneeDuChantier(`Chantier à ${g.commune}`)] : []),
      ...(g.faconnage && (!o.structure || faconneDit) ? [donneeDuChantier(g.faconnage === "je_faconne" ? "Je façonne" : "Je commande façonné")] : []),
    ];
  });
  let fiche: FicheDeChantier = { lecture: avant.lecture, donnees: { ...avant.donnees } };
  const refus: string[] = [];
  let doute: ResultatDesGestes["doute"] = null;
  let sortie = false;
  if (fiche.donnees[DOUTE_EN_ATTENTE] !== undefined && gestes.length > 0) delete fiche.donnees[DOUTE_EN_ATTENTE];
  let ecranAJour: Ecran | null = o.ecran ?? null;
  const ecran = () => (ecranAJour ??= o.calculer(fiche));
  const poser = (f: FicheDeChantier) => {
    fiche = f;
    ecranAJour = null;
  };
  const permis = nombresPermis(o.dit);
  const invente = (t: string) => nombresDe(t).find((x) => !permis(x));

  // Avant : « Couverture zinc joint debout » puis « … naturel bobine 650 ép. 0,65 » faisaient deux toits, et le cerveau devait retirer
  // le premier à la main (il perdait parfois le façonnage ou le porte-solin en route). Seules les lignes notées AVANT ce tour comptent.
  const phrase = n(o.phrase ?? "");
  const enPlusDit = /\b(?:en plus|encore|derriere|de l autre cote|autre cote|l autre pan|de plus|un autre|une autre|deuxieme|second[e]?|garage|appentis|auvent|annexe|extension|cuisine|veranda|dependance|aussi)\b/.test(phrase.replace(/['’]/g, " "));
  const seCorrige = /\b(?:non|finalement|pardon|plutot|en fait|trompe|erreur|corrige|pas|attends|rectifi\w*|au lieu)\b/.test(phrase);
  const notesAvant = new Set(avant.lecture.lignes.map((l) => l.ref));
  const cotesDites = gestesBruts.find((g): g is Extract<Geste, { g: "chantier" }> => g.g === "chantier");
  const coteDe = (x: string | null | undefined, k: string) => (x ? Number(x.replace(",", ".")) : nombreDe(avant.donnees[k]));
  const surfaceDesCotes = coteDe(cotesDites?.longueur, "param:longueur_toit") * coteDe(cotesDites?.rampant, "param:longueur_rampant") * (coteDe(cotesDites?.pans, "param:nb_pans") || 1);
  const completer = (cle: string, a: ArticleDit, cote: string | null): boolean => {
    const id = cle.split("|")[0]!;
    const neufs = champsDeLaLigne(id, a.article);
    if (!neufs || a.attente) return false;
    const lignes = fiche.lecture.lignes.filter((l) => notesAvant.has(l.ref)).flatMap((l) => {
      const champs = champsDeLaLigne(id, l.designation);
      return champs ? [{ l, champs }] : [];
    });
    const pareil = (x: string, y: string) => n(x).replace(/[^a-z0-9]/g, "") === n(y).replace(/[^a-z0-9]/g, "");
    const compatibles = lignes.filter((x) => Object.entries(neufs).every(([k, v]) => !x.champs[k] || pareil(x.champs[k]!, v)));
    // Un champ contredit (« c'est de la 30×20, pas de la 32×22 ») : la seule ligne de cet article est corrigée, jamais doublée.
    const cible = compatibles.length === 1 ? compatibles[0]! : compatibles.length === 0 && lignes.length === 1 && seCorrige && !enPlusDit ? lignes[0]! : null;
    if (!cible) return false;
    const q = a.quantite ? Number(a.quantite.replace(",", ".")) : null;
    if (q !== null && invente(a.quantite!) !== undefined) return false;
    const deja = cible.l.quantite ? Number(cible.l.quantite) : null;
    const toit = /^toit_/.test(id);
    const enMetres = /^m(?:$| de chaque)/.test(a.unite ?? "");
    let quantite: number | null = null;
    if (q !== null && deja !== null) {
      const totale = /chaque/.test(a.unite ?? "") ? 2 * q : q;
      if (cote || enPlusDit) {
        // « Et 8 derrière » : l'autre côté s'ajoute à la longueur ; un second toit, ou des pièces en plus, gardent leur chemin.
        // Ardoises et tuiles se comptent à la surface : le même matériau sur la cuisine s'ajoute au toit ; un toit en bacs (sa longueur compte) reste à part.
        const auM2 = /^toit_(?:ardoise|tuile)/.test(id);
        if ((toit && !auM2) || (!toit && !enMetres) || totale === 2 * deja) return false;
        quantite = Math.round((deja + totale) * 100) / 100;
        if (/^gouttiere$/.test(id)) {
          const donnees: Record<string, EngineAnswer> = { ...fiche.donnees, "param:nb_lignes": { value: "2", unit: "u" } };
          if (q !== deja) donnees["param:premier_cote_gouttiere"] = { value: String(deja), unit: "m" };
          poser({ ...fiche, donnees });
        }
      } else if (totale !== deja) {
        // Une surface qui est le nouveau calcul de ses cotes (« deux pans, pas un ») remplace l'ancienne ; un autre toit reste un autre toit.
        if (!seCorrige && !(toit && surfaceDesCotes > 0 && Math.abs(totale - surfaceDesCotes) / surfaceDesCotes < 0.01)) return false;
        quantite = totale;
      }
    } else if (q !== null) {
      // La ligne attendait sa mesure : le chemin habituel la lit (longueurs, côtés, pièces) et la remplit.
      if (!toit) return false;
      quantite = q;
    }
    const mods: Modification[] = [];
    const mots = ligneDesChamps(id, { ...cible.champs, ...neufs });
    if (n(mots) !== n(cible.l.designation)) mods.push({ type: "mots", element: cible.l.ref, mots });
    if (quantite !== null) mods.push({ type: "mesure", element: cible.l.ref, quantite: String(quantite), unite: toit ? "m²" : "ml" });
    if (mods.length) poser(appliquerALaFiche(ref, fiche, mods));
    return true;
  };

  if (gestes.some((g) => g.g === "recommence")) {
    poser({ lecture: { ...fiche.lecture, lignes: [] }, donnees: {} });
  }
  // LES RETRAITS D'ABORD, sur la fiche d'avant ; puis les corrections ; puis les ajouts, d'un bloc (l'un éclaire l'autre).
  // Une donnée du toit dite deux fois dans la même réponse (« Deux pans », puis sa case) : l'article, qui sait de quel toit il parle, suffit.
  const enArticle = (re: RegExp) => gestes.some((g) => g.g === "ajoute" && re.test(n(g.article?.article ?? g.ligne)));
  const double = (g: Geste) => g.g === "donnee" && ((/^param:nb_pans$/.test(g.cle) && enArticle(/^(?:un|une|deux|trois|quatre|\d)?\s*(?:seul )?pans?\b/)) || (/^param:longueur_rampant$/.test(g.cle) && enArticle(/^(?:longueur (?:du |de )?)?rampants?\b/)) || (/^param:longueur_toit$/.test(g.cle) && enArticle(/^longueur\b/)));
  // LA MÊME FICHE DANS N'IMPORTE QUEL ORDRE (Greg, 28 décembre 2026) : les articles posés par leur identifiant se rangent dans
  // l'ordre du catalogue, puis de leur clé ; l'ordre où le cerveau les écrit ne change plus la liste.
  const rang = (g: Geste): number => (g.g === "ajoute" && g.cle ? Math.max(0, IDS_DU_CATALOGUE.indexOf(g.cle.split("|")[0]!)) : -1);
  const cleDe = (g: Geste): string => (g.g === "ajoute" && g.cle ? `${g.cle}|${g.cote ?? ""}` : "");
  const suite = gestes.filter((g) => !double(g)).sort((a, b) => ORDRE.indexOf(a.g) - ORDRE.indexOf(b.g) || rang(a) - rang(b) || (rang(a) >= 0 ? cleDe(a).localeCompare(cleDe(b)) : 0));
  const dits: ArticleDit[] = [];
  const posees = new Map<string, { article: ArticleDit; cote: string | null }>();
  for (const g of suite) {
    switch (g.g) {
      case "retire": {
        const vue = vueDeLaFiche(ref, fiche, ecran());
        const el = vue.elements.find((e) => net(e.id) === g.id);
        const article = vue.articles.find((a) => net(a.cle) === g.id);
        const m: Modification | null = el ? { type: "retirer", element: el.id } : article ? (article.element ? { type: "retirer", element: article.element } : { type: "retirer_article", article: article.cle }) : null;
        const { valides } = m ? validerModifications(ref, vue, [m]) : { valides: [] };
        if (valides.length) poser(appliquerALaFiche(ref, fiche, valides));
        else refus.push(`retire ${g.id} : cet identifiant n'existe pas`);
        break;
      }
      case "change":
      case "quantite": {
        const vue = vueDeLaFiche(ref, fiche, ecran());
        const x = g.quantite ? invente(g.quantite) : g.g === "change" && g.mots ? invente(g.mots) : undefined;
        if (x !== undefined) {
          refus.push(`${g.g} ${g.id} : ${x} n'a pas été dit et ne se déduit pas`);
          break;
        }
        const el = vue.elements.find((e) => net(e.id) === g.id);
        const article = vue.articles.find((a) => net(a.cle) === g.id);
        const cible = el?.id ?? article?.element;
        // « 60 mètres carrés » n'est jamais une longueur de gouttière : c'est le toit.
        if (el && g.quantite && EN_METRES.test(n(el.mots)) && new RegExp(`${g.quantite.replace(/[.,]/, "[.,]")}\\s*(?:m²|m2|m[èe]tres?\\s+carr)`, "i").test(o.phrase ?? "")) {
          refus.push(`${g.g} ${g.id} : ${g.quantite} m² est une surface, pas la longueur de ${el.mots}`);
          break;
        }
        const mods: Modification[] = [];
        if (cible) {
          if (g.g === "change" && g.mots) mods.push({ type: "mots", element: cible, mots: g.mots });
          // « 8 M DE CHAQUE CÔTÉ » SE CHANGE COMME IL SE POSE (banc vocal B39, 1er janvier 2027 : la gouttière sortait « 8 m de chaqu »,
          // l'unité prise telle quelle, sans longueurs ni crochets) : le total en mètres, et deux lignes de gouttière.
          const chaque = /c[ôo]t[ée]/iu.test(g.unite ?? "") && /^(?:m|ml|m[èe]tres?)(?!\p{L})/iu.test((g.unite ?? "").trim());
          const unite = chaque || /^(?:m|m[èe]tres?)$/iu.test((g.unite ?? "").trim()) ? "ml" : (g.unite ?? null);
          if (g.quantite) mods.push({ type: "mesure", element: cible, quantite: chaque ? String(Math.round(Number(g.quantite.replace(",", ".")) * 200) / 100) : g.quantite.replace(",", "."), unite });
          if (g.quantite && chaque && el && /^goutti/.test(n(el.mots))) poser({ ...fiche, donnees: { ...fiche.donnees, "param:nb_lignes": { value: "2", unit: "u" } } });
        } else if (article && g.quantite) mods.push({ type: "quantite_article", article: article.cle, quantite: g.quantite.replace(",", "."), unite: g.unite ?? null });
        const parties = douteDesParties(ref, vue, mods);
        if (parties) {
          doute = { question: parties.question, boutons: parties.boutons };
          break;
        }
        const { valides } = validerModifications(ref, vue, mods);
        // CONFLIT DEVIS / ARTISAN (devis difficiles, D20 : le devis écrit 22 ml de gouttière, l'artisan dit ensuite « j'ai mesuré
        // 30 mètres »). RÈGLE CHANGÉE : avant, la mesure dite remplaçait en silence celle du devis (ou, pire, ne changeait
        // rien) → UNE question à deux boutons, une seule fois ; s'il le redit, sa mesure est prise.
        // « Finalement deux Velux au lieu d'un », « en fait c'est 30, pas 22 » : il corrige en connaissance de cause, c'est
        // déjà son arbitrage ; la question ne se pose que quand sa phrase ne dit rien de la valeur du devis (P13, D20).
        const corrige = /\b(?:finalement|en fait|au lieu|plutot|remplace|corrige|rectifie|change|trompe|erreur|c est pas|ce n est pas|non pas|mets|mettre|passe (?:a|la|le|les))\b/.test(n(o.phrase ?? ""));
        const conflit = el && g.quantite && !corrige ? conflitAvecLeDevis(fiche, el, valides) : null;
        if (conflit && !doute && !questionsPosees(fiche.donnees).includes(`doute:${n(conflit.question)}`)) {
          doute = conflit;
          break;
        }
        if (valides.length) poser(appliquerALaFiche(ref, fiche, valides));
        else if (!(g.g === "change" && el && g.mots && n(el.mots) === n(g.mots))) refus.push(`${g.g} ${g.id} : cet identifiant n'existe pas, ou la valeur n'est pas lisible`);
        break;
      }
      case "ajoute": {
        // UN NOMBRE JAMAIS DIT TOMBE, L'ARTICLE RESTE : la ligne entre sans lui, sa case se demandera (jamais perdue, jamais inventée).
        if (o.structure && !g.cle && !/^(?:longueur du toit|rampant|surface au sol|(?:un|deux|trois|quatre) pans?|chevrons entraxe|pointes par volige|chantier a|je faconne|je commande faconne)\b/.test(n(g.article?.article ?? g.ligne))) {
          refus.push(`ajoute « ${g.ligne.slice(0, 60)} » : ce geste n'existe plus, écris {"g":"pose","id":…} avec un identifiant du catalogue`);
          break;
        }
        // « DAUPHINS EN FONTE » (vérificateur, 2 janvier 2027, B12) : la matière dite dans la phrase reste sur la ligne, même quand le
        // cerveau pose « Dauphins » tout court (le catalogue n'a pas ce champ).
        if (g.cle && /^dauphin\b/.test(g.cle) && g.article && !/fonte/i.test(g.article.article) && /\bdauphins? (?:en )?fonte\b/.test(n(o.phrase ?? ""))) g.article = { ...g.article, article: `${g.article.article} fonte` };
        // UN MÊME ARTICLE NE PARAÎT PAS DEUX FOIS : même identifiant, mêmes champs. Deux côtés nommés s'additionnent ; sinon le premier suffit.
        if (g.cle) {
          const deja = posees.get(g.cle);
          if (deja) {
            const a = g.article!;
            // « 8 mètres devant et autant derrière » : deux côtés de la même gouttière, chacun sa longueur de chute (24 décembre 2026).
            if (/^gouttiere\|/.test(g.cle) && g.cote && deja.cote && g.cote !== deja.cote && !/\+/.test(deja.cote) && a.quantite && deja.article.quantite && /^m$/.test(a.unite ?? "") && /^m$/.test(deja.article.unite ?? "")) {
              const [un, deux] = [deja.article.quantite, a.quantite].map((x) => Number(x.replace(",", "."))) as [number, number];
              if (un === deux) deja.article.unite = "m de chaque côté";
              else {
                deja.article.quantite = String(Math.round((un + deux) * 100) / 100);
                poser({ ...fiche, donnees: { ...fiche.donnees, "param:nb_lignes": { value: "2", unit: "u" }, "param:premier_cote_gouttiere": { value: String(un), unit: "m" } } });
              }
              deja.cote = `${deja.cote}+${g.cote}`;
            } else if (g.cote && deja.cote && !deja.cote.split("+").includes(g.cote) && a.quantite && deja.article.quantite && (a.unite ?? "") === (deja.article.unite ?? "")) {
              deja.article.quantite = String(Math.round((Number(deja.article.quantite.replace(",", ".")) + Number(a.quantite.replace(",", "."))) * 100) / 100);
              deja.cote = `${deja.cote}+${g.cote}`;
            } else if (!deja.article.quantite && a.quantite) Object.assign(deja.article, { quantite: a.quantite, unite: a.unite, longueur: a.longueur });
            break;
          }
        }
        // LA DICTÉE PAR MORCEAUX (Greg, 1er janvier 2027) : le même article redit plus tard avec d'autres champs COMPLÈTE sa ligne.
        if (o.structure && g.cle && g.article && completer(g.cle, g.article, g.cote ?? null)) break;
        const dite = g.article ? { ...g.article } : lireLArticle(g.ligne);
        if (g.cle) posees.set(g.cle, { article: dite, cote: g.cote ?? null });
        if (g.article) for (const k of ["quantite", "longueur"] as const) if (dite[k] && invente(dite[k]!) !== undefined) dite[k] = null;
        if (sansRedite([...dits, dite]).length === dits.length) {
          const fondues = sansRedite([...dits, dite]);
          dits.splice(0, dits.length, ...fondues);
          break;
        }
        let ligne = ligneDuComptoir(dite);
        for (let i = 0, x = invente(ligne); x !== undefined && i < 6; i += 1, x = invente(ligne)) ligne = sansLeNombre(ligne, x);
        if (ligne.length > 1 && invente(ligne) === undefined) dits.push(ligne === ligneDuComptoir(dite) ? dite : lireLArticle(ligne));
        break;
      }
      case "donnee": {
        const r = noterLaDonnee(ref, fiche, ecran(), g.cle, g.valeur, permis);
        if (typeof r === "string") refus.push(`donnee ${g.cle} : ${r}`);
        else poser(r);
        break;
      }
      case "suggestions": {
        const proposes = oublisProposes(ecran(), fiche.donnees);
        // « METS-LES » NE PREND QUE CE QUI LUI A ÉTÉ DIT (rejeu du 27 décembre 2026 : angles et cuvettes ajoutés en plus des six proposés) ;
        // un autre oubli n'entre que s'il l'a nommé.
        const dits = listeGardee(fiche.donnees, OUBLIS_DITS);
        const premiers = dits.length ? proposes.map((s) => s.key).filter((k) => dits.includes(k)) : proposes.slice(0, OUBLIS_PROPOSES).map((s) => s.key);
        const nomme = (label: string) => (n(label).match(/[a-z]{4,}/g) ?? []).slice(0, 1).some((m) => n(o.dit).includes(m.replace(/[sx]$/, "")));
        // CE QUE MOBIIZ ANNONCE ENTRE DANS LA LISTE (vérificateur, 2 janvier 2027, B12 : « je t'ajoute les coudes et les cuvettes »,
        // absents de la liste). Une fois les oublis offerts tous réglés (pris ou refusés), la question est close : un oubli que le
        // cerveau nomme ensuite par sa clé entre. Tant qu'elle est ouverte, « mets-les » ne prend que ce qui a été dit.
        const regles = new Set([...listeGardee(fiche.donnees, OUBLIS_REFUSES), ...suggestionsChoisies(fiche.donnees[SUGGESTIONS_DITES])]);
        const close = dits.length > 0 && dits.every((k) => k.split("+").every((x) => regles.has(x)) || regles.has(k));
        const permisDe = (s: { key: string; label: string }) => !dits.length || close || dits.includes(s.key) || nomme(s.label);
        const cles = (l: string[]) => [...new Set(l.flatMap((k) => (k === "*" ? premiers : proposes.filter((s) => (s.key === k || n(s.label) === n(k)) && permisDe(s)).map((s) => s.key))))];
        const prend = cles(g.prend);
        const laisse = cles(g.laisse).filter((k) => !prend.includes(k));
        const donnees = { ...fiche.donnees };
        // « JE FAÇONNE » VAUT POUR TOUTES SES PIÈCES (Greg, 13 décembre 2026) : le faîtage, l'égout et les rives acceptés d'un joint
        // debout deviennent des feuilles, comme s'il les avait dits (vraies conversations du 27 décembre 2026 : des longueurs toutes faites).
        const plies = prend.flatMap((k) => (nombreDe(donnees["param:faconnage"]) === 1 ? pieceDuJointDebout(k, fiche) : []));
        const choisis = prend.filter((k) => !plies.some((x) => x.cle === k));
        if (choisis.length) donnees[SUGGESTIONS_DITES] = [...new Set([...suggestionsChoisies(donnees[SUGGESTIONS_DITES]), ...choisis.flatMap((k) => k.split("+"))])].join(",");
        if (laisse.length || plies.length) avecDans(donnees, OUBLIS_REFUSES, ...laisse, ...plies.map((x) => x.cle));
        avecDans(donnees, QUESTIONS_POSEES, ETAPE_OUBLIS);
        if (g.prend.length && !prend.length) refus.push("suggestions : aucune de ces clés n'est proposée");
        poser({ ...fiche, donnees });
        for (const x of plies) poser(appliquerALaFiche(ref, fiche, [{ type: "element", mots: x.mots, quantite: x.metres, unite: "ml" }]));
        break;
      }
      case "laisse":
        poser(laisserLaCase(fiche, g.cle));
        break;
      case "liste":
        sortie = true;
        break;
      case "doute":
        // « Quatre ou cinq mètres, mets-la en attente » : pas de « 4 m ou 5 m ? » sur une pièce qu'il a laissée (examen final).
        if (piecesEnAttente(o.dit).some((mot) => new RegExp(`\\b${mot}s?\\b`).test(n(g.question)))) break;
        if (!doute && !questionsPosees(fiche.donnees).includes(`doute:${n(g.question)}`)) doute = { question: g.question, boutons: g.choix.map((label) => ({ label, modifications: [] })) };
        break;
      case "recommence":
        break;
      case "invalide":
        refus.push(g.raison);
        break;
      case "chantier":
        break;
    }
  }
  if (dits.length) {
    const riveDUnCote = dits.some((a) => RIVE_D_UN_COTE.test(n(a.article)));
    const tous = commeAuComptoir(dits, o.dit, fiche);
    dits.splice(0, dits.length, ...tous);
    // 1. LES DONNÉES DU CHANTIER (« Rampant 6 m », « Deux pans », « Chantier à Paimpol », « Je façonne ») : jamais un article.
    const donnees = { ...fiche.donnees };
    // La rive d'un seul côté remplace les deux rives des oublis acceptés.
    if (riveDUnCote && donnees[SUGGESTIONS_DITES]) donnees[SUGGESTIONS_DITES] = [...suggestionsChoisies(donnees[SUGGESTIONS_DITES])].filter((k) => !/\/rive$/.test(k)).join(",");
    if (dits.some((a) => /^feuilles? (?:de )?(?:zinc|cuivre)\b/.test(n(a.article)) && a.quantite)) donnees["param:faconnage"] ??= { value: "1", unit: "u" };
    const articles = dits.filter((a) => !noterLaLigneDeDonnee(ref, donnees, a, dits));
    poser({ ...fiche, donnees });
    // 2. UN ARTICLE = UNE LIGNE, avec ses cases telles que dites ; les ouvrages d'abord (ce qui les accompagne se range sur eux).
    // RÈGLE CHANGÉE : avant, ces lignes repassaient par le lecteur de dictées, qui recolle, coupe et devine (« 3 coudes » devenus un).
    const rang = (a: ArticleDit) => (POINTES.test(n(a.article)) && !a.quantite ? 3 : OUVRAGE.test(n(a.article)) ? 0 : a.quantite ? 1 : 2);
    for (const a of [...articles].sort((x, y) => rang(x) - rang(y))) {
      // « Les pointes » : celles de tout le bois et des pattes de la liste, chacune comptée ; pas de bois, l'article tel que dit.
      if (POINTES.test(n(a.article)) && !a.quantite) {
        // « Les pointes pour la volige » (vraie conversation du 27 décembre 2026 : le mot collé aux pointes des pattes) : celles-là seules.
        const bois = POINTES.exec(n(a.article))?.[1]?.replace(/s$/, "").replace("liteaux", "liteau").replace(" ", "-");
        const cles = (ecran().suggestions ?? []).filter((s) => (bois && bois !== "boi" ? new RegExp(`^bois/pointes-${bois}(?:-|$)`).test(s.key) : /^bois\/pointes-|\/(?:fixation_patte)$/.test(s.key))).map((s) => s.key);
        if (cles.length) {
          poser({ ...fiche, donnees: { ...fiche.donnees, [SUGGESTIONS_DITES]: [...new Set([...suggestionsChoisies(fiche.donnees[SUGGESTIONS_DITES]), ...cles])].join(",") } });
          continue;
        }
      }
      // EN ATTENTE (« laisse les rives à confirmer », « mets la noue en attente ») : la ligne reste avec ses mots, sans quantité ;
      // rien n'est calculé ni demandé pour elle.
      if (a.attente) {
        // Des tuiles de rive « à confirmer » ne citent pas les rives du toit : sinon le moteur les compterait quand même.
        const mots = `${/^tuiles? (?:de rives?|a rabat)/.test(n(a.article)) ? "Rives" : nomDuComptoir(a.article)} (à confirmer)`;
        if (!fiche.lecture.lignes.some((l) => n(l.designation) === n(mots))) {
          // Déjà notée : elle attend À LA PLACE de sa ligne (avant : deux lignes, et « Combien de mètres de noue ? » reposée).
          const id = o.structure ? IDS_DU_CATALOGUE.find((x) => !/^toit_/.test(x) && champsDeLaLigne(x, a.article)) : undefined;
          const notee = id ? fiche.lecture.lignes.filter((l) => notesAvant.has(l.ref) && champsDeLaLigne(id, l.designation)) : [];
          if (notee.length === 1) poser(appliquerALaFiche(ref, fiche, [{ type: "retirer", element: notee[0]!.ref }]));
          poser({ ...fiche, donnees: { ...fiche.donnees, [cleDuMotInconnu(mots)]: "garder" } });
          poser(appliquerALaFiche(ref, fiche, [{ type: "element", mots, quantite: null, unite: null }]));
          // Ni proposée dans les oublis, ni demandée : elle attend.
          const racine = (n(mots).match(/[a-z]{4,}/g) ?? []).find((w) => !/^tuile/.test(w))?.replace(/s$/, "");
          if (racine) {
            const donnees = { ...fiche.donnees };
            const cles = (ecran().suggestions ?? []).filter((x) => new RegExp(`\\b${racine}s?\\b`).test(n(x.label))).map((x) => x.key);
            if (cles.length) avecDans(donnees, OUBLIS_REFUSES, ...cles);
            poser({ ...fiche, donnees });
            for (let i = 0; i < 4; i += 1) {
              const q = casesVides(ref, fiche, ecran()).find((x) => new RegExp(`\\b${racine}s?\\b`).test(n(`${x.cle} ${x.texte}`)));
              if (!q) break;
              poser(laisserLaCase(fiche, q.cle));
            }
          }
        }
        continue;
      }
      // Une rive dont personne n'a dit la longueur suit le rampant, même quand le cerveau en propose une autre.
      // « Rives zinc, 2 feuilles » : ses feuilles sont finales, jamais remplacées par la longueur calculée (27 décembre 2026).
      const enPieces = !!a.quantite && /feuill|pi[eè]ce|bo[iî]te|rouleau|tube|longueur/i.test(a.unite ?? "");
      const libre = (!a.quantite && !a.longueur) || (!enPieces && /\brives?\b/.test(n(a.article)) && !/\d[^.,;\n]{0,28}\brives?\b|\brives?\b[^.,;\n]{0,28}\d/i.test(o.dit));
      const bord = libre ? longueurDuBord(a.article, o.dit, fiche) : null;
      // « Sur volige de 18 » : elle couvre le toit ; sa surface est celle de la couverture dite (un seul toit).
      const toits = libre && /^voliges?\b/.test(n(a.article)) ? fiche.lecture.lignes.filter((l) => COUVERTURE_DITE.test(n(l.designation)) && (!/zinc|cuivre|joint debout/.test(n(l.designation)) || /tasseau/.test(n(l.designation))) && /^m(?:²|2)/.test(l.unite ?? "") && l.quantite) : [];
      // « 13,50 m de long, deux rampants de 5,20 m » : 140,4 m², pas les « 140 » arrondis en parlant (examen final, 27 décembre 2026).
      if (COUVERTURE_DITE.test(n(a.article)) && a.quantite && /^m(?:²|2)$/.test((a.unite ?? "").trim()) && articles.filter((x) => COUVERTURE_DITE.test(n(x.article)) && /^m(?:²|2)$/.test((x.unite ?? "").trim())).length === 1) {
        const exacte = Math.round(nombreDe(fiche.donnees["param:longueur_toit"]) * nombreDe(fiche.donnees["param:longueur_rampant"]) * nombreDe(fiche.donnees["param:nb_pans"]) * 100) / 100;
        const dite = Number(a.quantite.replace(",", "."));
        if (exacte > 0 && dite !== exacte && Math.abs(dite - exacte) / exacte < 0.01) a.quantite = String(exacte);
      }
      const m = enElement(ref, bord ? { ...a, quantite: bord, unite: "m", longueur: null } : toits.length === 1 ? { ...a, quantite: toits[0]!.quantite, unite: "m²" } : a);
      const plus = m.donnees;
      const deja = fiche.lecture.lignes.find((l) => n(l.designation) === n(m.mots));
      if (Object.keys(plus).length) poser({ ...fiche, donnees: { ...fiche.donnees, ...plus } });
      // Les deux rives acceptées, puis « une rive à gauche » : il n'en reste qu'une.
      if (riveDUnCote && deja && m.quantite && Number(deja.quantite) === 2 * Number(m.quantite)) {
        poser(appliquerALaFiche(ref, fiche, [{ type: "mesure", element: deja.ref, quantite: m.quantite, unite: m.unite }]));
        continue;
      }
      // Le même article redit : sa quantité remplit la ligne qui l'attendait, il ne se compte pas deux fois.
      if (deja && (!m.quantite || !deja.quantite || deja.quantite === m.quantite)) {
        if (m.quantite && !deja.quantite) poser(appliquerALaFiche(ref, fiche, [{ type: "mesure", element: deja.ref, quantite: m.quantite, unite: m.unite }]));
        continue;
      }
      const refs = new Set(fiche.lecture.lignes.map((l) => l.ref));
      poser(appliquerALaFiche(ref, fiche, [{ type: "element", mots: m.mots, quantite: m.quantite, unite: m.unite }]));
      const neuf = bord ? fiche.lecture.lignes.find((l) => !refs.has(l.ref) && l.quantite) : undefined;
      if (neuf) fiche = { ...fiche, donnees: { ...fiche.donnees, [BORDS_DEDUITS]: JSON.stringify({ ...bordsDeduits(fiche.donnees), [neuf.ref]: { nom: a.article, q: neuf.quantite } }) } };
    }
  }
  // « LE FAÎTAGE, CELUI-LÀ JE LE PRENDS TOUT FAIT, LES BACS JE LES PROFILE » (M03, 1er janvier 2027) : une pièce garde sa réponse à elle.
  const aPart = faconneDit ? gestes.filter((g): g is Extract<Geste, { g: "ajoute" }> => g.g === "ajoute" && !!g.facon && !!g.cle) : [];
  if (aPart.length) {
    const vue = vueDeLaFiche(ref, fiche, ecran());
    const donnees = { ...fiche.donnees };
    for (const g of aPart) {
      const e = vue.elements.find((x) => x.ouvrage && champsDeLaLigne(g.cle!.split("|")[0]!, x.mots));
      const general = donnees["param:faconnage"];
      const valeur = g.facon === "je_faconne" ? "1" : "2";
      if (e && String((general && typeof general === "object" ? general.value : general) ?? "") !== valeur) donnees[`param:faconnage@${e.ouvrage!}`] = { value: valeur, unit: "u" };
    }
    poser({ ...fiche, donnees });
  }
  // UNE LONGUEUR DÉDUITE DU TOIT SUIT LE TOIT (27 décembre 2026 : « finalement le rampant fait 7 m », les rives restaient à 6) : tant que
  // l'artisan ne l'a pas changée lui-même.
  for (const [r, b] of Object.entries(bordsDeduits(fiche.donnees))) {
    const l = fiche.lecture.lignes.find((x) => x.ref === r);
    const q = l && l.quantite === b.q ? longueurDuBord(b.nom, o.dit, fiche) : null;
    if (!q || !l || Number(q) === Number(b.q)) continue;
    poser(appliquerALaFiche(ref, fiche, [{ type: "mesure", element: r, quantite: q, unite: l.unite }]));
    fiche = { ...fiche, donnees: { ...fiche.donnees, [BORDS_DEDUITS]: JSON.stringify({ ...bordsDeduits(fiche.donnees), [r]: { nom: b.nom, q: fiche.lecture.lignes.find((x) => x.ref === r)?.quantite ?? q } }) } };
  }
  // LES COTES DU TOIT ARRIVENT APRÈS SES PIÈCES (banc M06 et L03 rejoués, 1er janvier 2027 : « neuf mètres de long, cinq de rampant, deux
  // pans », le cerveau ne note que les cotes, et la liste sortait sans un nombre). Le code fait le calcul : la surface du seul toit
  // noté sans elle (longueur × rampant × pans), puis la gouttière, le faîtage et les rives notés sans longueur, comme à la pose.
  if (o.structure && ref.trade === "roofing" && !doute) {
    const toits = fiche.lecture.lignes.filter((l) => COUVERTURE_DITE.test(n(l.designation)) && l.role !== "pose");
    const [longueur, rampant, pans] = [nombreDe(fiche.donnees["param:longueur_toit"]), nombreDe(fiche.donnees["param:longueur_rampant"]), nombreDe(fiche.donnees["param:nb_pans"]) || 1];
    if (toits.length === 1 && !toits[0]!.quantite && longueur > 0 && rampant > 0) poser(appliquerALaFiche(ref, fiche, [{ type: "mesure", element: toits[0]!.ref, quantite: String(Math.round(longueur * rampant * pans * 100) / 100), unite: "m²" }]));
    for (const l of fiche.lecture.lignes.filter((x) => !x.quantite && x.role !== "pose" && !COUVERTURE_DITE.test(n(x.designation)))) {
      const q = longueurDuBord(l.designation, o.dit, fiche);
      if (!q) continue;
      poser(appliquerALaFiche(ref, fiche, [{ type: "mesure", element: l.ref, quantite: q, unite: "ml" }]));
      const donnees: Record<string, EngineAnswer> = { ...fiche.donnees, [BORDS_DEDUITS]: JSON.stringify({ ...bordsDeduits(fiche.donnees), [l.ref]: { nom: l.designation, q: fiche.lecture.lignes.find((x) => x.ref === l.ref)?.quantite ?? q } }) };
      if (/^goutti/.test(n(l.designation)) && longueur > 0 && Number(q) === longueur * 2) donnees["param:nb_lignes"] = { value: "2", unit: "u" };
      poser({ ...fiche, donnees });
    }
  }
  {
    const donneesDesToits = { ...fiche.donnees };
    chacunSonToit(ref, donneesDesToits, avant.donnees, fiche.lecture.lignes);
    if (Object.keys(donneesDesToits).length !== Object.keys(fiche.donnees).length || donneesDesToits["param:nb_pans"] !== fiche.donnees["param:nb_pans"]) poser({ ...fiche, donnees: donneesDesToits });
  }
  // Un nombre qui ne tient pas avec le chantier : confirmé en une phrase, jamais calculé tel quel ; une seule fois.
  // LA MESURE ARRIVE APRÈS COUP (banc vocal B39, 1er janvier 2027 : la gouttière dite sans longueur, liste sortie, puis « huit mètres
  // de chaque côté » : elle restait « 16 m », sans longueurs ni crochets). La ligne refermée « telle que dite » faute de mesure se
  // calcule dès que sa mesure est là : la case n'est pas redemandée, elle est remplie.
  {
    const sansMesure = new Set(avant.lecture.lignes.filter((l) => !l.quantite).map((l) => l.ref));
    const rouvertes = fiche.lecture.lignes.filter((l) => l.quantite && sansMesure.has(l.ref)).map((l) => cleDuMotInconnu(l.designation)).filter((k) => fiche.donnees[k] === "garder");
    const cles = [...new Set(rouvertes)];
    if (cles.length) {
      const donnees = { ...fiche.donnees };
      for (const k of cles) delete donnees[k];
      poser({ ...fiche, donnees });
    }
  }
  const douteDeSurface = !!doute && /m ?(?:2|²)|m[èe]tres? carr/iu.test(doute.question);
  if ((!doute || douteDeSurface) && ref.trade === "roofing") {
    const x = (o.structure && o.phrase ? surfaceDiteIncoherente(fiche, o.phrase) : null) ?? (doute ? null : nombreIncoherent(avant, fiche));
    if (x && !questionsPosees(fiche.donnees).includes("doute:surface")) {
      poser(x.fiche);
      doute = { question: x.question, boutons: x.boutons };
      const donnees = { ...fiche.donnees };
      avecDans(donnees, QUESTIONS_POSEES, "doute:surface");
      fiche = { ...fiche, donnees };
    }
  }
  if (doute) {
    const donnees = { ...fiche.donnees, [DOUTE_EN_ATTENTE]: JSON.stringify({ ...doute, cerveau: true }) };
    avecDans(donnees, QUESTIONS_POSEES, `doute:${n(doute.question)}`);
    poser({ ...fiche, donnees });
  }
  if (sortie) poser(toutLaisser(ref, fiche, ecran()));
  // « J'AI PAS ENCORE CHOISI LE MODÈLE » (vérificateur, 2 janvier 2027, E03 : « Quel modèle de tuile ? » posé juste après). Ce qu'il dit
  // ne pas savoir ne se demande pas : la case du modèle est laissée, la ligne reste « à préciser avec ton négoce ». Un modèle dit
  // plus tard la rouvre, comme toute réponse.
  if (modelePasChoisi(o.phrase ?? "") && fiche.lecture.lignes.some((l) => /\btuiles?\b/.test(n(l.designation))) && !questionsLaissees(fiche.donnees).some((k) => net(k) === "product:tuile")) fiche = laisserLaCase(fiche, "product:tuile");
  return { fiche, refus, doute, sortie, change: JSON.stringify(avant) !== JSON.stringify(fiche) };
}
const IDS_DU_CATALOGUE = Object.keys(CATALOGUE_COUVERTURE);
const ORDRE: Geste["g"][] = ["recommence", "invalide", "chantier", "retire", "change", "quantite", "ajoute", "donnee", "suggestions", "laisse", "doute", "liste"];

/** Une case laissée l'est pour toujours : sa ligne dit « à préciser avec ton négoce ». */
/** « Pas encore choisi la marque ni le modèle », « le modèle n'est pas choisi », « je sais pas encore quel modèle ». */
export const modelePasChoisi = (phrase: string): boolean => {
  const t = n(phrase);
  return /\bpas (?:encore )?(?:choisi|decide|arrete|defini)\b[^.!?]{0,40}\b(?:modele|marque|reference)\b/.test(t) || /\b(?:modele|marque)\b[^.!?]{0,25}\bpas (?:encore )?(?:choisie?|decidee?|arretee?|definie?)\b/.test(t) || /\b(?:sais|connais) pas (?:encore )?(?:quel(?:le)? |le |la )(?:modele|marque)\b/.test(t);
};

export function laisserLaCase(fiche: FicheDeChantier, cle: string): FicheDeChantier {
  const donnees = { ...fiche.donnees };
  avecDans(donnees, QUESTIONS_LAISSEES, net(cle));
  avecDans(donnees, QUESTIONS_POSEES, net(cle));
  // « Je sais pas » au pliage : les pièces se commandent toutes faites, le négoce peut les servir telles quelles (modifiable).
  const toutFait = /^param:faconnage(?:@|$)/.test(net(cle));
  if (toutFait) donnees[QUESTIONS_LAISSEES] = JSON.stringify(questionsLaissees(donnees).filter((k) => net(k) !== net(cle)));
  // « Je sais pas » au MODÈLE ou au DÉVELOPPÉ de la gouttière : elles se vendent toutes en longueurs de 4 m, le compte n'en dépend
  // pas. La case reste vide, sans être fermée à « rien » : le moteur garde ses longueurs, la ligne dit ce qui reste à voir avec le
  // négoce (`lesQuestionsAbandonnees`). Avant (passe du 31 décembre 2026, E02) : « Gouttière · 34 m », sans longueurs.
  if (/^param:(?:modele|developpe)_gouttiere(?:@|$)/.test(net(cle))) return { ...fiche, donnees };
  if (toutFait && donnees[net(cle)] === undefined) avecDans(donnees, PLIAGES_SUPPOSES, net(cle));
  if (/^(?:param|product):/.test(net(cle)) && donnees[net(cle)] === undefined) donnees[net(cle)] = toutFait ? { value: "2", unit: "u" } : null;
  // DES ARÊTIERS EN ARDOISE SANS LEUR LONGUEUR (banc vocal B17, 1er janvier 2027 : « Arêtier ardoise · ? » partait au négoce) : ils se
  // font avec les ardoises du toit, ce n'est pas un article. Longueur laissée : rien à compter, la ligne ne reste pas.
  const aretierNu = (l: FicheDeChantier["lecture"]["lignes"][number]) => !l.quantite && /^aretiers? (?:\w+ )?ardoises?\b/.test(n(l.designation)) && (net(cle) === `mesure:${l.ref}` || net(cle) === cleDuMotInconnu(l.designation));
  if (fiche.lecture.lignes.some(aretierNu)) return { lecture: { ...fiche.lecture, lignes: fiche.lecture.lignes.filter((l) => !aretierNu(l)) }, donnees };
  return { ...fiche, donnees };
}

/** « Sors-moi la liste » : tout ce qui reste est laissé, une question qui en cache une autre comprise. */
export function toutLaisser(ref: Referential, fiche: FicheDeChantier, ecran: Ecran): FicheDeChantier {
  let f = fiche;
  for (const q of casesVides(ref, fiche, ecran)) f = laisserLaCase(f, q.cle);
  return { ...f, donnees: { ...f.donnees, [LISTE_SORTIE]: "oui" } };
}

/** La donnée de la fiche derrière une case (« param:souche_cheminee@… »). */
const donneeDe = (ref: Referential, cle: string) => {
  const nom = /^param:([^@]+)/.exec(cle)?.[1];
  return nom ? ref.workItems.flatMap((w) => w.params).find((p) => p.key === nom) : undefined;
};

/** La réponse à une case : une question ouverte d'abord (ses boutons), sinon une donnée du chantier. Rend la raison d'un refus. */
function noterLaDonnee(ref: Referential, fiche: FicheDeChantier, ecran: Ecran, cle: string, valeur: string, permis: (x: number) => boolean): FicheDeChantier | string {
  if (cle === "param:nb_pans" && Object.keys(fiche.donnees).some((k) => k.startsWith("param:nb_pans@"))) return fiche;
  if (cle === COMMUNE_KEY) return nEstPasUneCommune(valeur) ? "ce n'est pas une commune" : { ...fiche, donnees: { ...fiche.donnees, [COMMUNE_KEY]: valeur.slice(0, 80) } };
  if (cle.startsWith("mesure:")) {
    const vue = vueDeLaFiche(ref, fiche, ecran);
    const { valides } = validerModifications(ref, vue, [{ type: "mesure", element: cle.slice(7), quantite: valeur.replace(",", ".").replace(/[^\d.]/g, ""), unite: casesVides(ref, fiche, ecran, vue).find((c) => c.cle === cle)?.unite === "m" ? "ml" : "m²" }]);
    return valides.length ? appliquerALaFiche(ref, fiche, valides) : "la mesure n'est pas lisible";
  }
  const nombre = /^\d+(?:[.,]\d+)?/.exec(valeur)?.[0]?.replace(",", ".") ?? null;
  const q = ecran.purchase.questions.find((x) => x.question && net(x.question.key) === cle)?.question;
  if (q) {
    const options = q.options ?? [];
    const b = options.find((x) => x.value === valeur) ?? options.find((x) => n(x.label) === n(valeur)) ?? options.find((x) => (x as { dit?: string[] }).dit?.some((m) => n(m) === n(valeur)));
    // Les dimensions d'une souche (« 40 × 40 cm » en bouton, « 80 par 60 » dit) : le périmètre, la largeur et la profondeur, d'un coup.
    const def = donneeDe(ref, cle);
    if (def?.rectangle?.tailles) {
      const cotes = reponsesDuRectangle(def, b?.value ?? valeur.replace(/\s*cm\s*$/i, "").trim());
      if (!cotes) return "dimensions attendues : largeur × profondeur, par exemple 50 × 40";
      const donnees: Record<string, unknown> = { ...fiche.donnees };
      for (const [k, v] of Object.entries(cotes)) donnees[k === def.key ? cle : `param:${k}`] = { value: v, unit: "m" };
      donnees[QUESTIONS_LAISSEES] = JSON.stringify(questionsLaissees(donnees).filter((k) => net(k) !== cle));
      return { ...fiche, donnees } as FicheDeChantier;
    }
    const unite = q.unit || "u";
    if (!b && nombre && !permis(Number(nombre))) return `${nombre} n'a pas été dit`;
    if (!b && !nombre && options.length > 0 && !q.named) return `réponses possibles : ${options.map((x) => x.value).join(", ")}`;
    const reponse: EngineAnswer = b ? (cle.startsWith("param:") ? { value: b.value, unit: unite } : b.value) : nombre && q.unit && !q.named ? { value: nombre, unit: unite } : valeur;
    const donnees = { ...fiche.donnees, [cle]: reponse };
    donnees[QUESTIONS_LAISSEES] = JSON.stringify(questionsLaissees(donnees).filter((k) => net(k) !== cle));
    return { ...fiche, donnees };
  }
  const vue = vueDeLaFiche(ref, fiche, ecran);
  const nom = cle.replace(/^param:/, "").replace(/@.*$/, "");
  if (/^(?:zone|zone_vent|situation|region_ardoise|pente)$/.test(nom)) return "Mobiiz n'en a pas besoin";
  const { valides } = validerModifications(ref, vue, [{ type: "donnee", cle, valeur: nombre && !/[a-z]/i.test(valeur.replace(/\s*(?:m|mm|cm|ml|m²|m2)$/i, "")) ? nombre : valeur, unite: null }]);
  if (!valides.length) return "cette case n'existe pas pour ce chantier, ou la valeur n'est pas permise";
  if (nombre && !vue.donnees.some((d) => d.nom === nom && d.choix.some((c) => c.value === valeur || n(c.label) === n(valeur))) && !permis(Number(nombre))) return `${nombre} n'a pas été dit`;
  return appliquerALaFiche(ref, fiche, valides);
}

/**
 * RIEN DE DIT NE SE PERD : les articles du métier qu'il vient de nommer et qui ne sont nulle part (ni noté, ni dans la liste, ni
 * proposé). Dits au cerveau, qui les ajoute sans parler. Une question, un refus ou une reprise ne commande rien.
 */
export function oubliesParLeTour(phrase: string, ecran: Ecran, vue: VueDeFiche): string[] {
  if (/\?|(?<![\p{L}])(?:pourquoi|comment|c['’ ]?est quoi|enl[èe]ve|retire|vire|supprime|pas de|pas d['’]|sans|aucune?|non|plut[ôo]t|tromp[ée]|d[ée]j[àa])(?![\p{L}])/iu.test(phrase)) return [];
  const tout = [
    ...vue.elements.map((e) => e.mots),
    ...ecran.purchase.toBuy.map((b) => `${b.label} ${b.precision ?? ""} ${(b.hypotheses ?? []).join(" ")}`),
    ...ecran.purchase.toQuote.map((q) => q.label),
    ...vue.donnees.filter((d) => d.origine === "dite").map((d) => `${d.libelle} ${d.valeur}`),
    ...(ecran.suggestions ?? []).map((s) => s.label),
  ].join(" ; ");
  // Un mot du lexique qui n'est pas un article (une cote, une partie du bâtiment) ne se « perd » pas : avant, « souche » ou
  // « rampant » rappelaient le cerveau pour rien, et une longue dictée coûtait deux appels (passe du 31 décembre 2026).
  return termesPerdus(phrase, tout).filter((id) => !/^(?:souche|versant|rampant|developpe|pan|pente)$/.test(id));
}

// ── CE QUE LE CERVEAU REÇOIT ──────────────────────────────────────────────────────────────────────────────────────────────────

export type MessageDeLaConversation = { de: "artisan" | "mobiiz"; texte: string };

/** Le dossier d'un tour : toute la conversation, ce qui est noté, la liste, les cases vides, la question posée. */
/** La fiche garde tout ce qui a été dit : le cerveau relit les derniers échanges, pas tout le fil (vitesse, 27 décembre 2026). */
const MESSAGES_RELUS = 16;
export function dossierDuTour(ref: Referential, fiche: FicheDeChantier, ecran: Ecran, messages: readonly MessageDeLaConversation[], phrase: string, refus: readonly string[] = []): string {
  const vue = vueDeLaFiche(ref, fiche, ecran);
  const cases = casesVides(ref, fiche, ecran, vue);
  const enCours = questionEnCours(fiche.donnees);
  const doute = fiche.donnees[DOUTE_EN_ATTENTE] ? (JSON.parse(String(fiche.donnees[DOUTE_EN_ATTENTE])) as { question: string; boutons: { label: string }[] }) : null;
  const choix = (l: readonly { label: string; valeur: string }[]) => (l.length ? ` · ${l.map((b) => (n(b.label) === n(b.valeur) ? b.valeur : `${b.valeur}=${b.label}`)).join(" / ")}` : "");
  const cachees = /^(?:zone|zone_vent|situation|region_ardoise|pente|consommables)$/;
  const ouvertes = new Set(cases.map((c) => c.cle));
  const donnees = vue.donnees.filter((d) => !cachees.test(d.nom) && !ouvertes.has(net(d.cle)) && (d.valeur !== null || ["longueur_rampant", "nb_pans", "longueur_toit"].includes(d.nom)));
  const oublis = oublisProposes(ecran, fiche.donnees);
  const offerts = listeGardee(fiche.donnees, OUBLIS_DITS);
  const partie = (titre: string, lignes: string[]) => (lignes.length ? [titre, ...lignes, ""] : []);
  return [
    ...partie("LA CONVERSATION JUSQU'ICI", messages.slice(-MESSAGES_RELUS).map((m) => `${m.de === "artisan" ? "Lui" : "Toi"} : ${m.texte.replace(/\s+/g, " ")}`)),
    ...partie("NOTÉ (id · mots · quantité)", vue.elements.map((e) => `${e.id} · ${e.mots} · ${e.quantite ? `${e.quantite.replace(".", ",")} ${enM(e.unite)}`.trim() : "sans quantité"}`)),
    ...partie("DONNÉES (cle · nom · valeur · choix)", donnees.map((d) => `${net(d.cle)} · ${d.libelle} · ${d.valeur ? `${d.valeur}${d.origine === "hypothese" ? " (par défaut)" : ""}` : "pas dit"}${choix(d.choix.map((c) => ({ label: c.label, valeur: c.value })))}`)),
    ...partie(
      "LISTE CALCULÉE (id · article · quantité · calcul)",
      [
        ...ecran.purchase.toBuy.map((b) => `${b.key} · ${b.label} · ${b.quantity ?? "à compter"}${b.approx ? ` (${b.approx})` : ""}${b.postes?.length ? ` · ${b.postes.map((x) => x.texte).join(" ; ").slice(0, 240)}` : ""}`),
        ...ecran.purchase.toQuote.map((q) => `${q.key} · ${q.label} · ${q.measure || "sans quantité"}`),
      ],
    ),
    ...partie("CASES VIDES (cle · question · réponses)", cases.map((c) => `${c.cle} · ${c.texte}${choix(c.boutons)}${c.unite ? ` · en ${c.unite}` : ""}`)),
    ...partie("OUBLIS PROPOSÉS (clé · article · quantité)", oublis.map((s) => `${s.key} · ${s.label}${s.quantite ? ` · ${s.quantite}` : ""}${offerts.includes(s.key) ? "" : " (pas encore dit)"}`)),
    ...(doute ? [`QUESTION POSÉE : ${doute.question} (${doute.boutons.map((b) => b.label).join(" / ")})`, ""] : enCours ? [`QUESTION POSÉE : ${enCours.cle} · ${enCours.texte}${choix(enCours.boutons)}`, ""] : []),
    ...(refus.length ? ["TES DERNIERS GESTES À CORRIGER (n'écris que les gestes qui manquent, ne dis rien ; rien si c'est voulu) :", ...refus.map((r) => `- ${r}`), ""] : []),
    `IL DIT : ${phrase.trim()}`,
  ].join("\n");
}

/** Un chantier dont rien n'est encore dit. */
export const ficheVide = (metier: string): FicheDeChantier => ({ lecture: { ...lectureDepuisLignes([]), metier, lignes: [] }, donnees: {} });

/** Le métier est-il calculé par une fiche (peinture, plomberie…) plutôt que par un tiroir d'ouvrages ? */
export const metierAFiche = (ref: Referential): boolean => ref.workItems.length === 0 && ficheDeCalcul(ref.trade) !== null;
export { LIGNE_GARDEE };

/** Plus rien à demander : ce qui restait ouvert est refermé, ses mots gardés, sa ligne « à préciser avec ton négoce ». */
export function refermer(ref: Referential, fiche: FicheDeChantier, ecran: Ecran): FicheDeChantier {
  let f = fiche;
  for (const q of ecran.purchase.questions) {
    if (!q.question) continue;
    const cle = net(q.question.key);
    if (f.donnees[cle] !== undefined) continue;
    if ((q.question.options ?? []).some((o) => o.value === "garder")) f = { ...f, donnees: { ...f.donnees, [cle]: "garder" } };
    else if (/^(?:param|product|mot):/.test(cle)) f = laisserLaCase(f, cle);
  }
  for (const q of casesVides(ref, f, ecran)) f = laisserLaCase(f, q.cle);
  return f;
}

/** Ce qui vient d'entrer dans la liste, dit en une phrase courte (« C'est ajouté : crochets de gouttière et naissances. »). */
export function phraseDesAjouts(avant: PurchaseView | null, apres: PurchaseView): string | null {
  const deja = new Set([...(avant?.toBuy ?? []), ...(avant?.toQuote ?? [])].map((b) => b.key));
  const noms = [...apres.toBuy, ...apres.toQuote].filter((b) => !deja.has(b.key)).map((b) => b.label.replace(/\s*(?:,|\bdév\.|Ø|\binox\b|\bstandard\b|\s\d).*$/i, "").trim().toLowerCase());
  const uniques = [...new Set(noms)];
  if (uniques.length === 0) return null;
  if (uniques.length > 5) return `C'est ajouté : ${uniques.length} articles.`;
  return `C'est ajouté : ${uniques.length === 1 ? uniques[0] : `${uniques.slice(0, -1).join(", ")} et ${uniques[uniques.length - 1]}`}.`;
}
