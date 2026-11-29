import { baseOf, type Referential, type ParamDef, type WorkItemType } from "../referential/model.js";
import { FICHE_PARAMS_CHANTIER } from "../referential/fiche.js";
import { normalizeText } from "../trades/trade-profile.js";
import { applyPurchaseOverrides, type PurchaseItem } from "../trust/purchase-view.js";
import { scopedParam, type EngineAnswer } from "../trust/artisan-view.js";
import { ecranDeLecture, SUGGESTIONS_KEY, type EcranDeLecture, type LectureDevis, type LectureLigne } from "../lecture/lecture.js";
import { ajouterALaLecture, dicteeAuPropre, lectureDeLaDictee } from "../lecture/dictee.js";
import { donneesEcrites, ouvrageNomme } from "../lecture/par-le-code.js";

/**
 * LA FICHE CHANTIER, SEULE SOURCE DE VÉRITÉ (Greg, 29 novembre 2026, après son test à la voix : « pente 30° », puis
 * « finalement, la pente est à 45° », et une liste qui n'avait plus rien de cohérent).
 *
 * La fiche, c'est :
 *  - les ÉLÉMENTS : chaque ouvrage ou article dit par l'artisan ou écrit au devis, avec ses mots et sa mesure (les lignes
 *    de la lecture) ;
 *  - les DONNÉES : une valeur par clé du moteur (pente, zone, rampant, qualité, chaque réponse aux questions, les articles
 *    retirés : `retire:<article>`).
 * La liste se calcule TOUJOURS depuis la fiche, en entier, par le moteur (`calculerLaFiche`) ; jamais une ligne de la liste
 * n'est modifiée par une phrase. Une phrase de l'artisan devient des MODIFICATIONS de la fiche (`Modification`), traduites
 * par l'IA ou par le code (`comprendreEnCode`), toujours relues par le code (`validerModifications`) avant d'être appliquées
 * (`appliquerALaFiche`) ; Mobiiz redit en une phrase ce qu'il a compris (`phraseDeCompris`).
 */
export interface FicheDeChantier {
  lecture: LectureDevis;
  donnees: Record<string, EngineAnswer>;
}

export type Modification =
  /** Une donnée du chantier ou d'un ouvrage (clé du moteur ou nom court : « pente », « param:longueur_rampant »). */
  | { type: "donnee"; cle: string; valeur: string; unite?: string | null }
  /** La mesure d'un élément (sa surface, sa longueur, son nombre). */
  | { type: "mesure"; element: string; quantite: string; unite: string | null }
  /** Les mots d'un élément (un autre format, une autre qualité dite dans ses mots). */
  | { type: "mots"; element: string; mots: string }
  /** Un élément de plus, dit comme au comptoir (« un Velux 78x98 », « 12 m de gouttière de 25 »). */
  | { type: "ajouter"; texte: string }
  /** Un élément retiré de la fiche (l'ouvrage et tout ce qu'il calcule). */
  | { type: "retirer"; element: string }
  /**
   * La quantité d'un article calculé dite par l'artisan (« mets 5 boîtes de crochets à pointe ») : un ajustement à la main,
   * comme le + / −, marqué « Dit par toi » ; le moteur garde son calcul derrière.
   */
  | { type: "quantite_article"; article: string; quantite: string; unite: string | null }
  /** Un article calculé retiré de la liste (« enlève les crochets à pointe »), ou remis. */
  | { type: "retirer_article"; article: string }
  | { type: "remettre_article"; article: string };

/** Ce qu'une phrase veut dire : des modifications, ou UNE question quand il y a un vrai doute (et rien n'est touché). */
export interface Comprehension {
  modifications: Modification[];
  doute: DouteDeFiche | null;
}

/** Un vrai doute : une question, et pour chaque bouton les modifications qu'il vaut. */
export interface DouteDeFiche {
  question: string;
  boutons: { label: string; modifications: Modification[] }[];
}

/** Ce que la fiche montre (à l'IA, et au code qui relit) : les éléments, les données, les articles de la liste. */
export interface VueDeFiche {
  elements: { id: string; mots: string; quantite: string | null; unite: string | null; ouvrage: string | null; nomOuvrage: string | null }[];
  donnees: DonneeDeFiche[];
  /** `element` : l'élément que l'article reprend tel quel (une ligne dite ou écrite sans calcul), quand il y en a un. */
  articles: { cle: string; libelle: string; quantite: string | null; unite: string | null; element?: string }[];
}

/** Ce que la vue lit d'un écran calculé : la liste, et le plan quand il est là (sinon les ouvrages des éléments). */
export type EcranDeLaFiche = Pick<EcranDeLecture, "purchase"> & { plan?: EcranDeLecture["plan"] };

export interface DonneeDeFiche {
  /** Le nom court du référentiel (« pente »). */
  nom: string;
  /** La clé de réponse du moteur (« param:pente », « param:type_crochet@crochets-ardoise »). */
  cle: string;
  libelle: string;
  unite: string;
  /** La valeur en cours, telle qu'on la dit : dite ou répondue, sinon l'hypothèse du moteur, sinon rien. */
  valeur: string | null;
  /** La même, en valeur du moteur (« 3 » pour « Bord de mer »). */
  brute: string | null;
  origine: "dite" | "hypothese" | "inconnue";
  choix: { label: string; value: string }[];
  /** Une qualité qui se nomme (« Ardoise d'Angers ») : un texte libre est accepté. */
  libre: boolean;
  def: ParamDef;
}

const n = (t: string) => normalizeText(t);
const num = (t: string) => t.replace(",", ".").replace(/\s/g, "");

/** La fiche d'une dictée : le texte remis au propre, rangé en éléments ; les données du chantier dites (« pente 30° ») à part. */
export function ficheDeLaDictee(ref: Referential, brut: string): FicheDeChantier {
  const propre = dicteeAuPropre(ref, brut).texte;
  const { texte, donnees } = donneesDuChantierDites(ref, propre);
  return { lecture: lectureDeLaDictee(ref, texte), donnees };
}

/** La fiche d'un quantitatif déjà enregistré (un devis lu, une dictée) : sa lecture et ses réponses. */
export function ficheDe(lecture: LectureDevis, answers: Readonly<Record<string, EngineAnswer>>): FicheDeChantier {
  return { lecture, donnees: { ...answers } };
}

/**
 * La liste, calculée en entier par le moteur depuis la fiche. `extra` : ce que le serveur sait sans rien demander (zone par
 * la commune, lignes enregistrées) ; le banc conversationnel le laisse vide.
 */
export function calculerLaFiche(ref: Referential, fiche: FicheDeChantier, extra: Partial<Parameters<typeof ecranDeLecture>[0]> = {}): EcranDeLecture {
  const e = ecranDeLecture({ preferences: {}, ...extra, ref, lecture: fiche.lecture, answers: fiche.donnees });
  return { ...e, purchase: applyPurchaseOverrides(e.purchase, fiche.donnees) };
}

/** Les params du chantier entier, dits dans une phrase, retirés des mots (ils ne sont jamais un article ni une précision). */
const CHANTIER_DIT: readonly { nom: string; re: RegExp; unite: string }[] = [
  { nom: "pente", re: /(?:,\s*|\s+|^)(?:(?:avec\s+)?(?:une|la)\s+)?pente\s+(?:du\s+toit\s+)?(?:(?:est|fait|de|à|a|d['’]environ|environ|c['’]est|c\s+est|ça\s+fait|ca\s+fait|plutôt|plutot|:|=)\s*)*(\d{1,2}(?:[.,]\d+)?)\s*(?:°|degr[ée]s?)?(?![\d%])/iu, unite: "°" },
  { nom: "longueur_rampant", re: /(?:,\s*|\s+|^)(?:(?:avec\s+)?(?:un|le)\s+)?rampant\s+(?:(?:est|fait|de|à|a|d['’]environ|environ|c['’]est|c\s+est|ça\s+fait|ca\s+fait|plutôt|plutot|:|=)\s*)*(\d{1,2}(?:[.,]\d+)?)\s*(?:m|mètres?|metres?)?(?![\p{L}\d²])/iu, unite: "m" },
];

/** Les données du chantier dites dans une phrase (« pente 30° », « rampant de 6 m »), et le texte sans elles. */
export function donneesDuChantierDites(ref: Referential, texte: string): { texte: string; donnees: Record<string, EngineAnswer> } {
  const donnees: Record<string, EngineAnswer> = {};
  let reste = texte;
  const connus = new Set(ref.workItems.flatMap((w) => w.params.map((p) => p.key)));
  for (const c of CHANTIER_DIT) {
    if (!connus.has(c.nom)) continue;
    const m = c.re.exec(reste);
    if (!m) continue;
    donnees[`param:${c.nom}`] = { value: num(m[1]!), unit: c.unite };
    // Une virgule à la place : ce qui suivait n'est jamais recollé à l'article d'avant (« 50 m² d'ardoise 32x22 la pente est à
    // 30° j'ai une gouttière » : la gouttière n'est pas une précision de l'ardoise).
    reste = (reste.slice(0, m.index) + ", " + reste.slice(m.index + m[0].length)).replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s{2,}/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
  }
  return { texte: reste, donnees };
}

/** La vue de la fiche : ce qui se modifie, avec les valeurs en cours (celles que le moteur utilise). */
export function vueDeLaFiche(ref: Referential, fiche: FicheDeChantier, ecran: EcranDeLaFiche = calculerLaFiche(ref, fiche), ids?: ReadonlyMap<string, string>): VueDeFiche {
  const elements = fiche.lecture.lignes.map((l) => {
    const w = ouvrageDeLigne(ref, l);
    return { id: l.ref, mots: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: w?.id ?? null, nomOuvrage: w?.label ?? null };
  });
  const enJeu = new Set(ecran.plan ? ecran.plan.inputs.map((i) => baseOf(i.workItemId)) : elements.flatMap((e) => (e.ouvrage ? [e.ouvrage] : [])));
  const params = new Map<string, { def: ParamDef; w: WorkItemType }>();
  for (const w of ref.workItems.filter((x) => enJeu.has(x.id))) for (const p of w.params) if (!params.has(p.key)) params.set(p.key, { def: p, w });
  // Les données du chantier entier comptent même quand aucun ouvrage n'en dépend encore.
  for (const k of FICHE_PARAMS_CHANTIER) {
    const w = ref.workItems.find((x) => x.params.some((p) => p.key === k));
    if (w && !params.has(k)) params.set(k, { def: w.params.find((p) => p.key === k)!, w });
  }
  const questions = ecran.purchase.questions.flatMap((q) => (q.question ? [q.question] : []));
  const donnees: DonneeDeFiche[] = [...params.values()].map(({ def }) => {
    const scopee = questions.find((q) => scopedParam(q.key)?.name === def.key)?.key ?? Object.keys(fiche.donnees).find((k) => scopedParam(k)?.name === def.key);
    const cle = fiche.donnees[`param:${def.key}`] !== undefined || !scopee ? `param:${def.key}` : scopee;
    const dite = fiche.donnees[cle];
    const hyp = ecran.purchase.assumptions.find((a) => a.key === `param:${def.key}`);
    const choix = (def.choices ?? []).map((c) => ({ label: c.label, value: c.value }));
    const valeur =
      dite == null ? (hyp ? String(hyp.value) : null) : typeof dite === "string" ? dite : (choix.find((c) => c.value === dite.value)?.label ?? `${dite.value.replace(".", ",")}${def.unit === "u" ? "" : ` ${def.unit}`}`);
    const affichee = hyp ? String(hyp.value) : null;
    const brute = dite == null ? (affichee === null ? null : (Object.entries(def.display ?? {}).find(([, x]) => x === affichee)?.[0] ?? affichee.replace(",", "."))) : typeof dite === "string" ? dite : dite.value;
    return { nom: def.key, cle, libelle: def.label, unite: def.unit, valeur, brute, origine: dite != null ? "dite" : hyp ? "hypothese" : "inconnue", choix, libre: !!def.named, def };
  });
  // Une ligne reprise telle quelle porte le repère de son élément (l'identifiant de la ligne enregistrée, côté serveur).
  const repere = (lineId: string) => elements.find((e) => (ids?.get(e.id) ?? e.id) === lineId || (ids && [...ids].some(([r, id]) => id === lineId && r.split(".")[0] === e.id)))?.id;
  const articles = [...ecran.purchase.toBuy, ...ecran.purchase.toQuote].map((b) => {
    // Une ligne reprise (`direct`), ou une ligne à chiffrer dont l'élément ne nomme aucun ouvrage : l'article EST l'élément.
    const e = b.lineIds.length === 1 ? repere(b.lineIds[0]!) : undefined;
    const direct = e && (("kind" in b && (b as PurchaseItem).kind === "direct") || (!("kind" in b) && !elements.find((x) => x.id === e)?.ouvrage)) ? e : undefined;
    const commande = "order" in b ? (b as PurchaseItem).order : null;
    return { cle: b.key, libelle: b.label, quantite: "quantity" in b ? (b as PurchaseItem).quantity : null, unite: commande?.unit ?? null, ...(direct ? { element: direct } : {}) };
  });
  return { elements, donnees, articles };
}

/** L'ouvrage qu'une ligne nomme (lu par le modèle sur un devis, rangé par le code sur une dictée). */
function ouvrageDeLigne(ref: Referential, l: LectureLigne): WorkItemType | null {
  const lu = l.fournitures.find((f) => f.ouvrage)?.ouvrage;
  return (lu ? ref.workItems.find((w) => w.id === baseOf(lu)) : undefined) ?? ouvrageNomme(ref, l.designation);
}

/** Une modification relue par le code : la clé existe, la valeur est permise, l'élément ou l'article est dans la fiche. */
export function validerModifications(ref: Referential, vue: VueDeFiche, mods: readonly Modification[]): { valides: Modification[]; refusees: Modification[] } {
  const valides: Modification[] = [];
  const refusees: Modification[] = [];
  for (const m of mods) {
    const v = validerUne(ref, vue, m);
    if (v) valides.push(v);
    else refusees.push(m);
  }
  return { valides, refusees };
}

function validerUne(ref: Referential, vue: VueDeFiche, m: Modification): Modification | null {
  const element = (id: string) => vue.elements.some((e) => e.id === id);
  switch (m.type) {
    case "donnee": {
      // Un bouton du contrôle final (« Non, les deux ») : la liste garde ce que l'artisan a confirmé.
      if (/^controle:[a-z]+:/.test(m.cle)) return m.valeur === "garder" ? { type: "donnee", cle: m.cle, valeur: "garder", unite: null } : null;
      const d = vue.donnees.find((x) => x.cle === m.cle || x.nom === m.cle || `param:${x.nom}` === m.cle || scopedParam(m.cle)?.name === x.nom);
      if (!d) return null;
      const cle = m.cle.startsWith("param:") && (m.cle === d.cle || scopedParam(m.cle)?.name === d.nom) ? m.cle : d.cle;
      const valeur = m.valeur.trim();
      if (!valeur) return null;
      if (d.choix.length > 0) {
        // Une qualité qui se nomme garde ses mots dès qu'ils ne sont pas un bouton (« Espagne 2e choix » n'est pas « Espagne »).
        const parMots = d.libre ? undefined : (d.def.textValues ?? []).flatMap((t) => (t.keywords.some((k) => ` ${n(valeur)} `.includes(` ${n(k)} `)) ? [{ value: t.value, label: "" }] : []))[0];
        const choisi = d.choix.find((c) => c.value === valeur) ?? d.choix.find((c) => n(c.label) === n(valeur)) ?? parMots;
        if (choisi) return { type: "donnee", cle, valeur: choisi.value, unite: d.unite };
        // Un nombre hors des boutons d'une donnée chiffrée (« pente 40° ») passe : les boutons ne sont que les cas courants.
        if (d.unite !== "u" && /^\d+(?:[.,]\d+)?$/.test(valeur)) return { type: "donnee", cle, valeur: num(valeur), unite: d.unite };
        return d.libre && valeur.length <= 80 ? { type: "donnee", cle, valeur, unite: null } : null;
      }
      if (/^\d+(?:[.,]\d+)?$/.test(valeur)) {
        const x = Number(num(valeur));
        if (!Number.isFinite(x) || x <= 0) return null;
        // Une pente se dit en degrés, de 5 à 90 (jamais un %).
        if (d.nom === "pente" && (x < 5 || x > 90)) return null;
        return { type: "donnee", cle, valeur: num(valeur), unite: d.unite };
      }
      return d.libre && valeur.length <= 80 ? { type: "donnee", cle, valeur, unite: null } : null;
    }
    case "mesure": {
      if (!element(m.element) || !/^\d+(?:[.,]\d+)?$/.test(m.quantite.trim()) || Number(num(m.quantite)) <= 0) return null;
      const unite = m.unite ? uniteNette(m.unite) : (vue.elements.find((e) => e.id === m.element)!.unite ?? null);
      return { type: "mesure", element: m.element, quantite: num(m.quantite), unite };
    }
    case "mots":
      return element(m.element) && m.mots.trim().length > 0 && m.mots.length <= 200 ? { type: "mots", element: m.element, mots: m.mots.trim() } : null;
    case "ajouter":
      return m.texte.trim().length > 0 && m.texte.length <= 300 ? { type: "ajouter", texte: m.texte.trim() } : null;
    case "retirer":
      return element(m.element) ? m : null;
    case "quantite_article": {
      const a = vue.articles.find((x) => x.cle === m.article);
      if (!a || !/^\d+(?:[.,]\d+)?$/.test(m.quantite.trim()) || Number(num(m.quantite)) <= 0) return null;
      return { type: "quantite_article", article: a.cle, quantite: num(m.quantite), unite: accorder(m.unite?.trim() || a.unite || "u", Number(num(m.quantite))) };
    }
    case "retirer_article":
    case "remettre_article":
      return vue.articles.some((a) => a.cle === m.article) || m.type === "remettre_article" ? m : null;
  }
  void ref;
}

function uniteNette(u: string): string {
  const x = n(u);
  if (/^(?:m2|m²|metres? carres?)$/.test(x) || u === "m²") return "m²";
  if (/^(?:m|ml|metres?( lineaires?)?)$/.test(x)) return "ml";
  if (/^(?:u|pieces?|unites?)$/.test(x)) return "u";
  return u;
}

/** Les modifications appliquées à la fiche (déjà validées) : une NOUVELLE fiche, l'ancienne ne bouge pas. */
export function appliquerALaFiche(ref: Referential, fiche: FicheDeChantier, mods: readonly Modification[]): FicheDeChantier {
  let lecture: LectureDevis = { ...fiche.lecture, lignes: fiche.lecture.lignes.map((l) => ({ ...l, fournitures: l.fournitures.map((f) => ({ ...f })) })) };
  const donnees: Record<string, EngineAnswer> = { ...fiche.donnees };
  for (const m of mods) {
    switch (m.type) {
      case "donnee":
        donnees[m.cle] = m.unite ? { value: m.valeur, unit: m.unite } : m.valeur;
        break;
      case "mesure":
        lecture = {
          ...lecture,
          lignes: lecture.lignes.map((l) =>
            l.ref !== m.element ? l : { ...l, quantite: m.quantite, unite: m.unite ?? l.unite, fournitures: l.fournitures.map((f) => (f.quantite !== null && (f.ouvrage || l.fournitures.length === 1) ? { ...f, quantite: m.quantite, unite: m.unite ?? f.unite } : f)) },
          ),
        };
        break;
      case "mots":
        lecture = { ...lecture, lignes: lecture.lignes.map((l) => (l.ref !== m.element ? l : { ...l, designation: m.mots, fournitures: l.dite ? l.fournitures.map((f) => ({ ...f, nom: m.mots })) : l.fournitures })) };
        break;
      case "ajouter": {
        const { texte, donnees: dites } = donneesDuChantierDites(ref, dicteeAuPropre(ref, m.texte).texte);
        Object.assign(donnees, dites);
        if (texte.trim()) lecture = ajouterALaLecture(ref, lecture, texte).lecture;
        break;
      }
      case "retirer":
        lecture = { ...lecture, lignes: lecture.lignes.filter((l) => l.ref !== m.element) };
        break;
      case "quantite_article":
        donnees[`quantite:${m.article}`] = { value: m.quantite, unit: m.unite ?? "u" };
        break;
      case "retirer_article":
        donnees[`retire:${m.article}`] = "oui";
        break;
      case "remettre_article":
        delete donnees[`retire:${m.article}`];
        break;
    }
  }
  // Une fiche qui change rouvre l'étape « Suggestions » seulement si rien n'y avait été répondu : la réponse reste.
  void SUGGESTIONS_KEY;
  return { lecture, donnees };
}

/** Ce que Mobiiz a compris, en une phrase, écrite par le code d'après les modifications validées (jamais le texte du modèle). */
export function phraseDeCompris(vue: VueDeFiche, mods: readonly Modification[]): string {
  if (mods.length === 0) return "";
  const morceaux = mods.map((m) => {
    switch (m.type) {
      case "donnee": {
        const d = vue.donnees.find((x) => x.cle === m.cle || scopedParam(m.cle)?.name === x.nom || `param:${x.nom}` === m.cle);
        const unite = d?.unite ?? m.unite ?? "u";
        // La valeur dite avec son unité, sauf quand le bouton la porte déjà (« 45° »).
        const dire = (v: string) => {
          const mots = d ? enMots(d, v) : v;
          return mots !== v.replace(".", ",") || !/^\d/.test(v) || unite === "u" ? mots : `${mots}${unite === "°" ? "°" : ` ${unite === "m2" ? "m²" : unite}`}`;
        };
        const valeur = dire(m.valeur);
        const avant = d?.brute && Number.isNaN(Number(d.brute)) ? (n(d.brute) !== n(m.valeur) ? ` au lieu de ${dire(d.brute)}` : "") : d?.brute && Number(d.brute) !== Number(m.valeur) ? ` au lieu de ${dire(d.brute)}` : "";
        if (d && d.choix.length === 0 && d.def.textValues?.some((t) => t.value === m.valeur)) return minuscule(d.libelle);
        if (d?.nom === "zone") return `chantier ${dire(m.valeur)}${avant ? ` (et non ${dire(d.brute!)})` : ""}`;
        return `${minuscule(nomCourt(d?.libelle ?? m.cle))} ${valeur}${avant}`;
      }
      case "mesure": {
        const e = vue.elements.find((x) => x.id === m.element);
        const u = (x: string | null) => (x === "ml" ? "m" : (x ?? ""));
        const avant = e?.quantite ? ` au lieu de ${e.quantite.replace(".", ",")} ${u(e.unite)}` : "";
        return `« ${e?.mots ?? "l'article"} » : ${m.quantite.replace(".", ",")} ${u(m.unite)}${avant}`.replace(/\s+/g, " ");
      }
      case "mots": {
        const e = vue.elements.find((x) => x.id === m.element);
        return `« ${m.mots} » au lieu de « ${e?.mots ?? ""} »`;
      }
      case "ajouter":
        return `j'ajoute « ${m.texte} »`;
      case "retirer":
        return `je retire « ${vue.elements.find((x) => x.id === m.element)?.mots ?? "l'article"} »`;
      case "quantite_article": {
        const a = vue.articles.find((x) => x.cle === m.article);
        return `« ${a?.libelle ?? "l'article"} » : ${m.quantite.replace(".", ",")} ${m.unite ?? ""}${a?.quantite ? ` au lieu de ${a.quantite}` : ""} (dit par toi)`.replace(/\s+\(/, " (");
      }
      case "retirer_article":
        return `je retire « ${vue.articles.find((x) => x.cle === m.article)?.libelle ?? "l'article"} »`;
      case "remettre_article":
        return `je remets « ${vue.articles.find((x) => x.cle === m.article)?.libelle ?? "l'article"} »`;
    }
  });
  return `Compris : ${morceaux.join(", ")}. Je recalcule.`;
}

const minuscule = (t: string) => (t && !/^[A-Z0-9]{2,}/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

/** La question en attente d'une réponse (un doute), gardée dans la fiche le temps d'un tour. */
export const DOUTE_EN_ATTENTE = "conversation:doute";

/**
 * UN TOUR DE CONVERSATION : ce que la phrase veut dire (de l'IA ou du code), relu par le code, appliqué à la fiche ; un
 * bouton touché d'un doute en attente vaut ses modifications. Rend la nouvelle fiche et la phrase de Mobiiz.
 */
export function unTour(ref: Referential, fiche: FicheDeChantier, phrase: string, comprendre: (vue: VueDeFiche) => Comprehension, vueDonnee?: VueDeFiche): { fiche: FicheDeChantier; modifications: Modification[]; refusees: Modification[]; doute: DouteDeFiche | null; message: string } {
  const vue = vueDonnee ?? vueDeLaFiche(ref, fiche);
  const bouton = boutonChoisi(douteEnAttente(fiche), phrase);
  const c: Comprehension = bouton ? { modifications: bouton.modifications, doute: null } : comprendre(vue);
  const { valides, refusees } = validerModifications(ref, vue, c.modifications);
  const suite = appliquerALaFiche(ref, fiche, valides);
  const donnees = { ...suite.donnees };
  if (c.doute) donnees[DOUTE_EN_ATTENTE] = JSON.stringify(c.doute);
  else delete donnees[DOUTE_EN_ATTENTE];
  const compris = phraseDeCompris(vue, valides);
  const message = [compris, c.doute?.question ?? ""].filter(Boolean).join(" ") || "Je n'ai rien changé : dis-le-moi autrement.";
  return { fiche: { ...suite, donnees }, modifications: valides, refusees, doute: c.doute, message };
}

/** Le doute en attente (posé au tour d'avant), relu : seules ses modifications de boutons comptent. */
export function douteEnAttente(fiche: FicheDeChantier): DouteDeFiche | null {
  const brut = fiche.donnees[DOUTE_EN_ATTENTE];
  if (typeof brut !== "string") return null;
  try {
    const d = JSON.parse(brut) as DouteDeFiche;
    return typeof d?.question === "string" && Array.isArray(d.boutons) ? d : null;
  } catch {
    return null;
  }
}

/** Une valeur du moteur dite avec les mots de l'artisan (« 3 » de la zone : « en bord de mer »). */
function enMots(d: DonneeDeFiche, v: string): string {
  if (d.nom === "zone") return v === "1" ? "à l'intérieur des terres" : v === "2" ? "entre la mer et l'intérieur" : "en bord de mer (ou en montagne)";
  return d.choix.find((c) => c.value === v)?.label.replace(/^À /, "à ") ?? v.replace(".", ",");
}

const nomCourt = (libelle: string) => libelle.replace(/^Pente du toit$/, "pente").replace(/^Longueur du rampant$/, "rampant");

/** Le bouton d'un doute que la phrase désigne : son libellé, ou son début (« en plus » pour « En plus (70 m² en tout) »). */
export function boutonChoisi(doute: DouteDeFiche | null, phrase: string): DouteDeFiche["boutons"][number] | undefined {
  if (!doute) return undefined;
  const p = n(phrase);
  const exact = doute.boutons.find((b) => n(b.label) === p);
  if (exact || p.length < 3) return exact;
  const debut = doute.boutons.filter((b) => n(b.label).startsWith(p));
  return debut.length === 1 ? debut[0] : undefined;
}

/** L'unité de vente accordée au nombre (« 2 boîtes de 700 », « 1 boîte de 700 ») : le premier mot seulement. */
function accorder(unite: string, nombre: number): string {
  const [tete, ...reste] = unite.split(" ");
  if (!tete || tete.length < 3 || /^(?:u|ml|m|m²|kg|l)$/i.test(tete)) return unite;
  const pluriel = /[sx]$/.test(tete);
  const mot = nombre > 1 ? (pluriel ? tete : `${tete}s`) : pluriel ? tete.replace(/s$/, "") : tete;
  return [mot, ...reste].join(" ");
}
