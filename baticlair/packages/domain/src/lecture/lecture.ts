import { reponsesDuRectangle } from "../referential/rectangle.js";
import { lectureSansPente, parleDePente, reponsesSansPente, sansPente } from "./sans-pente.js";
import { ouvrageVagueDit, questionsDeFinDuMetier } from "../referential/guidage.js";
import { devisAuPropre, ORTHOGRAPHE_KEY } from "./orthographe.js";
import { leLexiqueSurLesLignes } from "../lexique/sur-les-lignes.js";
import { Decimal } from "../shared/decimal.js";
import { parseUnit, type UnitCode } from "../quantity/unit.js";
import { paramsFromContext, type ChantierContext, type SiteFact } from "../referential/context.js";
import { CONSUMABLES_KEY, CONSUMABLES_QUESTION, type CompanyPreferences, type EngineOptions, type ParamValue, type Question, type RuleToConfirm, type WorkItemInput } from "../referential/engine.js";
import { ficheFacts, paramOfDonnee, paramParNom, parseFiche, parseFicheEnregistree, type FicheChantier } from "../referential/fiche.js";
import type { LineRole, RoleProposal } from "../referential/line-roles.js";
import { baseOf, INSTANCE_SEP, type ParamDef, type Referential, type Slot, type WorkItemType } from "../referential/model.js";
import { baseDuMetier, zoneDeLAdresse, zoneDeLaCommune, type ZoneCommune } from "../referential/base/index.js";
import { readDimension, type LinePlan, type QuotePlan } from "../referential/plan.js";
import { parseRefUnit, sameDim } from "../referential/units.js";
import type { LineValidation, TakeoffIssue, TakeoffValidation } from "../takeoff/validation.js";
import { artisanView, computeWithAnswers, groupeDe, lotLabel, piecewiseParams, questionDePiece, slotsGivenByQuote, scopedKey, scopedParam, type ArtisanView, type Decision, type EngineAnswer } from "../trust/artisan-view.js";
import { applyPurchaseOverrides, applyRuleConfirmations, avecLesAlertes, purchaseView, type PurchaseItem, type PurchaseView, type ScreenRow } from "../trust/purchase-view.js";
import { applyOrangeFlags } from "../trust/orange.js";
import { forbiddenFlags } from "../trust/forbidden.js";
import { subjectOf, withShortReasons } from "../trust/short-reason.js";
import { isWithoutSupplyUnit } from "../takeoff/supply.js";
import { withoutLabour } from "../trust/marchandise.js";
import { normalizeText } from "../trades/trade-profile.js";
import { fournituresElectriques, pointElectrique, type ArticleElectrique } from "./electricite.js";
import { motsJamaisDemandes, lectureParLeCode, lesFeuillesDites, ouvrageNomme, QUANTITE_DEMANDEE } from "./par-le-code.js";
import { avecLesTaillesRepondues, lesFenetresDuToit } from "./fenetres-de-toit.js";
import { avecLaGeometrieDuToit } from "./geometrie-du-toit.js";
import { articleDuMetier, estUnMotDuMetier, lesMotsDuMetier, motAmbigu, phraseDejaCompte } from "./mots-du-metier.js";
import { avecLesDemandesPerdues, CLE_DEMANDE_PERDUE, texteDuChoix } from "./rien-ne-se-perd.js";
import { lesAccessoiresDeDescente } from "./accessoires-de-descente.js";
import { lesPointesDuBois } from "./pointes-du-bois.js";
import { sansAccent } from "./sans-accent.js";
import { jamaisUnArticle, MENTION_A_VERIFIER, sansMesure } from "./devis-propre.js";
import { ficheDeCalcul, fournituresDeFiche, questionsDeFiche, type ArticleFiche, type FicheMetier } from "../referential/fiches/index.js";

/**
 * §51.5 (décision du fondateur, 2026-10-11) : LA LECTURE EST FAITE PAR L'IA, PAS PAR DES RÈGLES DE MOTS. Le modèle le
 * plus capable reçoit le devis complet et le référentiel, et rend en un appel :
 *  - la FICHE DE CHANTIER (§51.1), chaque donnée lue, déduite ou manquante ;
 *  - le BREF (§50.8), en phrases courtes, une par fait ;
 *  - les QUESTIONS (§51.2) : une par donnée manquante, aucune sur une donnée lue ;
 *  - pour chaque ligne du devis, LA FOURNITURE qu'elle nomme (nom du comptoir, quantité, unité, et l'ouvrage du
 *    référentiel qui la calcule quand une règle s'applique), ou « sans fourniture ».
 * Le code ne garde que les calculs (ratios, conversions en unités commandables) : ce module est le pont entre la lecture
 * et le moteur, à la place de la lecture par mots.
 */
export type LectureRole = "fourniture" | "pose" | "fourniture_et_pose" | "hors_quantitatif";

export interface LectureFourniture {
  /** Le nom du comptoir (« Velux GGL SK06 114×118 white finish », « Crochets Négrafix »). */
  nom: string;
  /** La quantité écrite (ou lue) pour cette fourniture, et son unité (« u », « ml », « m² »), null si rien n'est écrit. */
  quantite: string | null;
  unite: string | null;
  /** L'ouvrage du référentiel qui la calcule et son emplacement (« gouttiere » / « crochet ») ; null : telle qu'écrite. */
  ouvrage: string | null;
  emplacement: string | null;
  /** Les données de l'ouvrage lues sur la ligne, par clé du référentiel (« longueur_gouttiere » → « 17,40 m »). */
  donnees: Record<string, string>;
  /** Les questions (clés de `questions`) dont cette fourniture attend la réponse : elle reste orange en attendant. */
  attend: string[];
  /** Ce que le fournisseur précisera lui-même (« profil », « teinte ») : la ligne le dit, orange. */
  aPreciser: string[];
  /** La précision pour le comptoir (« pour bac acier »), ou null. */
  precision: string | null;
}

export interface LectureLigne {
  /** Le repère de la ligne dans le devis (« 1 », « 2 »…), dans l'ordre du devis. */
  ref: string;
  /** Une ligne DITE par l'artisan (dictée, « ajoute un Velux ») et non lue dans un devis écrit (Greg, 28 novembre 2026). */
  dite?: true;
  /**
   * AJOUT À LA MAIN (Greg, 13 décembre 2026) : une ligne écrite par l'artisan n'est jamais analysée ni rangée dans un ouvrage ;
   * elle part au négoce telle qu'écrite (nom, quantité, unité), ligne normale, jamais « à préciser ».
   */
  alaMain?: true;
  designation: string;
  quantite: string | null;
  unite: string | null;
  role: LectureRole;
  /** Vide : la ligne est sans fourniture (main-d'œuvre, accès, dépose). */
  fournitures: LectureFourniture[];
  /**
   * « PM » (pour mémoire) écrit au devis à la place de la quantité : l'article reste nommé, sans nombre, et n'est rangé dans
   * aucun ouvrage (il va avec `alaMain`, que la lecture gardée en base ne porte pas seule). Devis difficiles, D09 et D10.
   */
  pourMemoire?: true;
  /** Une ligne que la photo n'a pas laissé lire (« ??? zinc dév ?? ») : gardée, signalée « à vérifier sur ton devis », jamais devinée. */
  illisible?: true;
  /** La suite d'une désignation coupée sur deux lignes, recollée à la ligne du dessus : jamais une ligne à elle seule. */
  suite?: true;
}

export interface LectureQuestion {
  /** La clé : celle d'une donnée du référentiel (« developpe_gouttiere ») quand elle en a une, sinon un nom court. */
  cle: string;
  texte: string;
  /** Les boutons ; vide : la réponse s'écrit. `valeur` est la valeur de la donnée du référentiel quand elle en a une. */
  boutons: { label: string; valeur: string }[];
  /** L'unité d'une réponse chiffrée, ou null. */
  unite: string | null;
  /** La donnée de la fiche qui manque (son nom court). */
  donnee: string;
  /** La ligne du devis que la question concerne seule (le raccord d'une fenêtre), ou null pour le chantier. */
  ligne: string | null;
}

/** Un lot du devis (temps un) : le métier et les références des lignes qui en relèvent, dans l'ordre du devis. */
export interface LectureLot {
  metier: string;
  libelle: string;
  lignes: string[];
}

export interface LectureDevis {
  /** D'où vient la lecture : `dictee` quand l'artisan a décrit son chantier à la voix (Greg, 28 novembre 2026). */
  source?: "dictee";
  /** Temps un : le métier du devis (identifiant du référentiel), ou null si le modèle ne l'a pas dit. */
  metier: string | null;
  /** Temps un : les lots quand le devis en a plusieurs (vide sinon). */
  lots: LectureLot[];
  fiche: FicheChantier;
  /** §50.8 : le chantier en bref, en phrases courtes, une par fait, dans l'ordre. */
  bref: string[];
  questions: LectureQuestion[];
  lignes: LectureLigne[];
  contexte: Record<string, string> | null;
  notes: string[];
  /** Lecture lot par lot (24 octobre 2026) : les lots dont la lecture a échoué, dits à l'artisan (`phraseLotNonLu`). */
  lotsNonLus?: { metier: string; libelle: string; /** Un métier pas encore ouvert (Greg, 25 décembre 2026) : pas une panne. */ ferme?: true }[];
  /**
   * Lecture par tranches : les repères que le CODE a écartés exprès (un titre vide, une suite recollée à sa ligne). Tout
   * autre repère d'une tranche absent des lignes rendues est une ligne oubliée par le modèle (§49.1).
   */
  ecartees?: string[];
}

const str = (v: unknown, max = 300): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const ROLES: readonly LectureRole[] = ["fourniture", "pose", "fourniture_et_pose", "hors_quantitatif"];

/** La lecture telle que le modèle (ou la base) la rend : relue champ par champ, rien d'invalide ne passe. */
export function parseLecture(raw: unknown): LectureDevis | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const lignes: LectureLigne[] = [];
  for (const [i, item] of list(o.lignes).entries()) {
    if (!item || typeof item !== "object") continue;
    const l = item as Record<string, unknown>;
    const designation = str(l.designation ?? l.des, 600);
    if (!designation) continue;
    const role = ROLES.find((r) => r === l.role) ?? "fourniture";
    const fournitures: LectureFourniture[] = [];
    for (const f of list(l.fournitures)) {
      if (!f || typeof f !== "object") continue;
      const x = f as Record<string, unknown>;
      const nom = str(x.nom, 200);
      if (!nom) continue;
      const donnees: Record<string, string> = {};
      if (x.donnees && typeof x.donnees === "object" && !Array.isArray(x.donnees)) {
        for (const [k, v] of Object.entries(x.donnees as Record<string, unknown>)) {
          const value = str(v, 80);
          if (/^[a-z][a-z0-9_]{0,40}$/.test(k) && value) donnees[k] = value;
        }
      }
      fournitures.push({
        nom,
        quantite: str(x.quantite, 20),
        unite: str(x.unite, 10),
        ouvrage: str(x.ouvrage, 60),
        emplacement: str(x.emplacement, 60),
        donnees,
        attend: list(x.attend).flatMap((a) => str(a, 60) ?? []),
        aPreciser: list(x.aPreciser ?? x.a_preciser).flatMap((a) => str(a, 60) ?? []),
        precision: str(x.precision, 160),
      });
    }
    lignes.push({ ref: str(l.ref, 20) ?? String(i + 1), ...(l.dite === true ? { dite: true as const } : {}), ...(l.pourMemoire === true ? { pourMemoire: true as const, alaMain: true as const } : {}), ...(l.illisible === true ? { illisible: true as const } : {}), designation, quantite: str(l.quantite ?? l.qte, 20), unite: str(l.unite, 10), role, fournitures });
  }
  const questions: LectureQuestion[] = [];
  for (const item of list(o.questions)) {
    if (!item || typeof item !== "object") continue;
    const q = item as Record<string, unknown>;
    const cle = str(q.cle, 60);
    const texte = str(q.texte, 300);
    if (!cle || !texte || !/^[a-z][a-z0-9_]{0,59}$/.test(cle)) continue;
    const boutons = list(q.boutons).flatMap((b) => {
      if (typeof b === "string") return str(b, 60) ? [{ label: b.trim(), valeur: b.trim() }] : [];
      if (!b || typeof b !== "object") return [];
      const label = str((b as Record<string, unknown>).label, 60);
      return label ? [{ label, valeur: str((b as Record<string, unknown>).valeur, 60) ?? label }] : [];
    });
    questions.push({ cle, texte, boutons, unite: str(q.unite, 10), donnee: str(q.donnee, 80) ?? cle.replace(/_/g, " "), ligne: str(q.ligne, 20) });
  }
  const contexte: Record<string, string> = {};
  if (o.contexte && typeof o.contexte === "object" && !Array.isArray(o.contexte)) {
    for (const [k, v] of Object.entries(o.contexte as Record<string, unknown>)) {
      const value = str(v, 200);
      if (value) contexte[k.slice(0, 60)] = value;
    }
  }
  const lots: LectureLot[] = [];
  for (const item of list(o.lots)) {
    if (!item || typeof item !== "object") continue;
    const lot = item as Record<string, unknown>;
    const metier = str(lot.metier, 40);
    if (!metier) continue;
    lots.push({ metier, libelle: str(lot.libelle, 80) ?? metier, lignes: list(lot.lignes).flatMap((r) => str(r, 20) ?? []) });
  }
  return {
    ...(o.source === "dictee" ? { source: "dictee" as const } : {}),
    metier: str(o.metier, 40),
    lots,
    // La fiche du modèle (liste « donnee / valeur / origine »), ou la fiche déjà lue, relue depuis la base avec la lecture.
    fiche: parseFicheEnregistree(o.fiche) ?? parseFiche(o.fiche) ?? { donnees: [] },
    bref: list(o.bref).flatMap((b) => str(b, 300) ?? []),
    questions,
    lignes,
    contexte: Object.keys(contexte).length > 0 ? contexte : null,
    notes: list(o.notes).flatMap((n) => str(n, 300) ?? []),
    ...(() => {
      const nonLus = list(o.lotsNonLus).flatMap((x) => {
        const l = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
        const metier = str(l.metier, 40);
        return metier ? [{ metier, libelle: str(l.libelle, 80) ?? metier, ...(l.ferme === true ? { ferme: true as const } : {}) }] : [];
      });
      return nonLus.length > 0 ? { lotsNonLus: nonLus } : {};
    })(),
  };
}

/** Une ligne qui commence par « Pose », « Dépose », « Main-d'œuvre »… n'achète rien, même si le modèle l'a mal rangée. */
const SANS_ACHAT = /^(?:pose|repose|depose|demontage|main d ?oeuvre|installation|location|evacuation|nettoyage|echafaudage|transport|deplacement|mise en oeuvre)\b/;

/** Une ligne du quantitatif issue de la lecture : une fourniture (sa ligne du devis), ou une ligne sans fourniture. */
export interface LigneLecture {
  id: string;
  /** La ligne du devis d'où elle vient. */
  ligne: LectureLigne;
  fourniture: LectureFourniture | null;
  designation: string;
  quantity: string | null;
  unit: string | null;
  /** Les fournitures que la même ligne cite sans quantité (« et crochets de 11 ») : le calcul les compte avec la ligne. */
  cites: LectureFourniture[];
}

/**
 * Les lignes du quantitatif : une par fourniture nommée (la fourniture prend la place de la ligne qui l'écrit, §49.9),
 * et chaque ligne sans fourniture gardée telle quelle, hors liste (§49.9, « N lignes sans fourniture »).
 */
export function lignesDeLecture(lecture: LectureDevis, ids?: ReadonlyMap<string, string>): LigneLecture[] {
  const out: LigneLecture[] = [];
  for (const ligne of lecture.lignes) {
    if (ligne.fournitures.length === 0) {
      const id = ids?.get(ligne.ref) ?? ligne.ref;
      out.push({ id, ligne, fourniture: null, designation: ligne.designation, quantity: ligne.quantite, unit: ligne.unite, cites: [] });
      continue;
    }
    // Une fourniture écrite avec sa quantité est une ligne du quantitatif ; une fourniture citée sans quantité sur la même
    // ligne (« et crochets de 11 ») suit la ligne écrite : le calcul la compte. Une ligne qui ne fait que citer (une ligne de
    // pose : « soudures ») garde chaque fourniture citée comme ligne, sans quantité.
    // « Fourniture et pose couverture zinc à tasseaux, 32 m² » (recette en ligne du 19 novembre 2026, D-2026-024) : le
    // modèle nomme l'article SANS quantité, puisque la quantité est celle de la ligne. Seul sur sa ligne, il la prend : c'est
    // l'article écrit. Avant : la ligne restait « sans fourniture », et la couverture n'était jamais chiffrée.
    // De même quand le modèle détaille l'ouvrage en plusieurs articles sans quantité, tous du MÊME ouvrage (« zinc en
    // bobine », « tasseaux bois », « couvre-joints », recette en ligne du 19 novembre 2026) : le premier prend la quantité
    // de la ligne, qui mesure l'ouvrage ; les autres sont cités, et le calcul les compte. Avant : la ligne restait « à
    // chiffrer », la surface de 32 m² perdue.
    const memeOuvrage = ligne.fournitures.length > 1 && ligne.fournitures[0]!.ouvrage !== null && ligne.fournitures.every((f) => f.ouvrage === ligne.fournitures[0]!.ouvrage);
    const seul = ligne.role === "fourniture_et_pose" && !SANS_ACHAT.test(normalizeText(ligne.designation)) && (ligne.fournitures.length === 1 || memeOuvrage) && ligne.fournitures.every((f) => f.quantite === null) && ligne.quantite !== null;
    const fournitures = seul ? [{ ...ligne.fournitures[0]!, quantite: ligne.quantite, unite: ligne.fournitures[0]!.unite ?? ligne.unite }, ...ligne.fournitures.slice(1)] : ligne.fournitures;
    const written = fournitures.filter((f) => f.quantite !== null);
    // Une ligne de pose qui ne fait que citer (« soudures » : l'étain) reste une ligne sans fourniture, avec ce qu'elle cite.
    // Une DICTÉE (Greg, 28 novembre 2026) : « une gouttière bandeau de 25 », sans sa longueur, est un article dit, pas une
    // pose : elle garde ses données (le développé, la pose en bandeau) et le moteur demande seulement la longueur.
    const ditSansMesure = (lecture.source === "dictee" || ligne.dite === true) && ligne.role === "fourniture_et_pose" && ligne.quantite === null && fournitures[0]?.ouvrage != null;
    if (written.length === 0 && !ditSansMesure && (ligne.role === "pose" || ligne.role === "fourniture_et_pose")) {
      const id = ids?.get(ligne.ref) ?? ligne.ref;
      out.push({ id, ligne, fourniture: null, designation: ligne.designation, quantity: ligne.quantite, unit: ligne.unite, cites: ligne.fournitures });
      continue;
    }
    const listed = written.length > 0 ? written : fournitures;
    const cites = written.length > 0 ? fournitures.filter((f) => f.quantite === null) : [];
    listed.forEach((f, i) => {
      const key = listed.length === 1 ? ligne.ref : `${ligne.ref}.${i + 1}`;
      const id = ids?.get(key) ?? key;
      // La seule fourniture d'une ligne écrite avec sa quantité la porte (« 18 u » de prises), sauf une fourniture citée seule.
      const own = f.quantite !== null || listed.length !== 1 || cites.length > 0 || ligne.role === "pose" || ligne.role === "fourniture_et_pose";
      out.push({ id, ligne, fourniture: f, designation: f.nom, quantity: own ? f.quantite : ligne.quantite, unit: own ? f.unite : ligne.unite, cites: i === 0 ? cites : [] });
    });
  }
  return out;
}

const workOf = (ref: Referential, id: string | null): WorkItemType | undefined => (id ? ref.workItems.find((w) => w.id === id) : undefined);

/** « 17,40 m » → { value: "17.4", unit: "m" } dans l'unité de la donnée ; un nombre nu prend l'unité de la donnée. */
function readValue(def: { unit: string; textValues?: { value: string; keywords: string[] }[] }, raw: string): { value: string; unit: string } | null {
  const text = raw.trim();
  if (def.textValues?.length) {
    const t = ` ${normalizeText(text)} `;
    const hits = def.textValues.filter((v) => v.value === text || v.keywords.some((k) => t.includes(` ${normalizeText(k)} `)));
    if (hits.length === 1) return { value: hits[0]!.value, unit: def.unit };
  }
  if (/^\d+(?:[.,]\d+)?$/.test(text)) return { value: text.replace(",", "."), unit: def.unit };
  const dim = readDimension(text);
  if (!dim) return null;
  try {
    return sameDim(parseRefUnit(dim.unit).dim, parseRefUnit(def.unit).dim) ? dim : null;
  } catch {
    return null;
  }
}

const LINE_UNITS: Record<string, string> = { U: "u", M: "m", ML: "m", M2: "m2", CM: "cm", MM: "mm" };

/** Le produit nommé par la lecture, parmi ceux de l'emplacement : par identifiant, sinon par son nom (court ou complet). */
function produitDe(ref: Referential, slot: Slot, named: string): { id: string } | undefined {
  const candidates = ref.products.filter((p) => p.family === slot.family);
  const wanted = normalizeText(named);
  return candidates.find((p) => p.id === named) ?? candidates.find((p) => normalizeText(p.shortLabel) === wanted || normalizeText(p.label) === wanted) ?? candidates.find((p) => p.aliases.some((a) => normalizeText(a) === wanted));
}

/**
 * Le format écrit dans le NOM de la fourniture (« Ardoises naturelles 32×22 ») désigne son produit quand le modèle ne l'a
 * pas nommé à part : un seul produit de l'emplacement dont le FORMAT (un de ses `aliases` en « 32x22 », jamais un nom de
 * modèle : un mot qui ressemble à un article ne le remplace pas) est écrit dans le nom. Deux
 * produits possibles : aucun (jamais deviner). Retour de Greg, 17 novembre 2026 : « 48 m² d'ardoises 32×22 et crochets de 11
 * finissaient dans "À préciser" ».
 */
function produitDansLeNom(ref: Referential, slot: Slot, nom: string, references = false): { id: string } | undefined {
  // Un emplacement qui a déjà son article courant (les liteaux 18×40) garde son hypothèse, dite et modifiable.
  if (slot.usual) return undefined;
  // La ponctuation ne colle pas au format (« Ardoise 32x22, clous d'ardoise » : le 32x22 était perdu, faux couvreur G2,
  // 4 décembre 2026) ; « 0,65 » garde sa virgule.
  const texte = ` ${normalizeText(nom).replace(/(?<!\d)[,;:()]|[,;:()](?!\d)/g, " ")} `;
  // Un format (« 32 x 22 ») ; dans la désignation du devis seulement (`references`), aussi une référence de modèle qui porte un
  // chiffre (« HP 10 », banc du calcul C02, 21 novembre 2026). Jamais un mot courant, qui nommerait un produit par hasard, ni
  // le nom d'un article proposé par l'appli (« Tuiles HP10 » tant que l'artisan n'a pas choisi). Un nom de modèle en deux mots
  // (« Romane Sans », recette R11, 13 décembre 2026) se lit aussi : un seul mot courant ne nomme jamais un modèle.
  const hits = ref.products.filter((p) => p.family === slot.family && p.aliases.some((a) => (references ? /\d/.test(a) || normalizeText(a).split(/[\s-]+/).filter((m) => m.length >= 2).length >= 2 : /\d\s*x\s*\d/.test(normalizeText(a))) && texte.includes(` ${normalizeText(a)} `)));
  return hits.length === 1 ? hits[0] : undefined;
}

/** Deux boutons de la question, chacun écrit sur la ligne qu'elle vise (en mm ou en cm) : un vrai doute du devis. */
function deuxValeursSurLaLigne(lecture: LectureDevis, q: LectureQuestion): boolean {
  const t = lecture.lignes.find((l) => l.ref === q.ligne)?.designation ?? "";
  const dans = new Set([...t.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", "."))));
  const vals = q.boutons.map((b) => Number(/\d+(?:[.,]\d+)?/.exec(`${b.valeur} ${b.label}`)?.[0]?.replace(",", ".") ?? "NaN"));
  return vals.filter((v) => dans.has(v) || dans.has(v / 10)).length >= 2;
}

/**
 * Le plan du calcul à partir de la lecture : chaque fourniture rattachée à son ouvrage et son emplacement, ses données
 * en faits du chantier, un ouvrage écrit sur plusieurs lignes pris ligne par ligne (une instance par ligne, §48.6).
 * Aucune règle de mots : l'ouvrage, l'emplacement et les données viennent du modèle, qui a lu le devis entier.
 */
export function planDeLecture(
  ref: Referential,
  lecture: LectureDevis,
  lignes: readonly LigneLecture[],
  extraFacts: readonly SiteFact[] = [],
  /** Étape « Suggestions » : les articles cochés par l'artisan (« ouvrage/emplacement »), qui valent des articles écrits. */
  choisies: ReadonlySet<string> = new Set(),
  /**
   * Le parcours de l'appli (Greg, 30 novembre 2026, « le couvreur choisit, Mobiiz calcule ») : les choix de l'artisan
   * (`demandee`) se demandent. Sans lui (calcul seul, bancs), la règle de secours calcule, comme avant.
   */
  _demanderLesChoix = false,
): QuotePlan {
  // Un ouvrage écrit sur plusieurs lignes POUR LE MÊME EMPLACEMENT (deux fenêtres, deux gouttières) se prend ligne par
  // ligne ; ses autres emplacements (le raccord de la fenêtre) suivent la ligne du devis qui les écrit. Une gouttière et
  // ses crochets sur deux lignes restent un seul ouvrage.
  const bySlot = new Map<string, { ref: string; donnees: string }[]>();
  const refsByWork = new Map<string, Set<string>>();
  for (const l of lignes) {
    const w = workOf(ref, l.fourniture?.ouvrage ?? null);
    const slot = w?.slots.find((s) => s.key === l.fourniture?.emplacement) ?? w?.slots[0];
    // Seule une fourniture ÉCRITE (avec sa quantité) compte une ligne ; une fourniture citée sans quantité suit sa ligne.
    if (!w || !slot || l.quantity === null) continue;
    const k = `${w.id}/${slot.key}`;
    bySlot.set(k, [...(bySlot.get(k) ?? []), { ref: l.ligne.ref, donnees: JSON.stringify(l.fourniture!.donnees) }]);
    // Un accessoire écrit sur sa ligne (le volet roulant d'une fenêtre, recette R19) n'est pas une pièce de plus : seule la
    // fourniture principale de l'ouvrage (sa famille déclenche l'ouvrage) compte une ligne.
    if (w.triggers.length === 0 || w.triggers.includes(slot.family) || slot.formOf) refsByWork.set(w.id, new Set([...(refsByWork.get(w.id) ?? []), l.ligne.ref]));
  }
  // Le même emplacement écrit sur deux lignes avec des données différentes (deux tailles de fenêtre) : une pièce par ligne ;
  // avec les mêmes données (9 points simples + 3 va-et-vient), les lignes s'additionnent dans le même ouvrage.
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « 2 boîtes de crochets de gouttière » ajoutées, et Mobiiz redemandait le modèle
  // de la gouttière écrit au devis) : avant, une ligne ajoutée après la liste (« dit1:1 ») séparait l'ouvrage dès que ses
  // données n'étaient pas identiques (Ø 80 dit en plus) → une ligne ajoutée ne sépare que si une MÊME donnée a deux valeurs.
  // Les lignes du devis gardent leur règle.
  const splitSlot = (k: string) => {
    const lines = bySlot.get(k) ?? [];
    if (new Set(lines.map((x) => x.ref)).size < 2) return false;
    const ajoutee = (r: string) => /^dit\d+:/.test(r);
    const conflit = (a: string, b: string) => {
      const x = JSON.parse(a) as Record<string, unknown>;
      const y = JSON.parse(b) as Record<string, unknown>;
      return Object.keys(x).some((c) => c in y && JSON.stringify(x[c]) !== JSON.stringify(y[c]));
    };
    return lines.some((a, i) =>
      lines.slice(i + 1).some((b) => a.ref !== b.ref && (ajoutee(a.ref) || ajoutee(b.ref) ? conflit(a.donnees, b.donnees) : a.donnees !== b.donnees)),
    );
  };
  const idFor = (w: WorkItemType, lineRef: string) =>
    (w.perLine && (refsByWork.get(w.id)?.size ?? 0) >= 2) || w.slots.some((s) => splitSlot(`${w.id}/${s.key}`)) ? `${w.id}${INSTANCE_SEP}${lineRef.replace(/[^a-zA-Z0-9_-]/g, "-")}` : w.id;
  const facts: SiteFact[] = [...ficheFacts(ref, lecture.fiche), ...extraFacts];
  const plans: LinePlan[] = [];
  const inputs = new Map<string, WorkItemInput>();
  for (const l of lignes) {
    const f = l.fourniture;
    if (!f) {
      // Ce qu'une ligne de pose cite (« soudures » : l'étain de la gouttière) : cité pour l'ouvrage, jamais écrit.
      for (const c of l.cites) {
        const cw = workOf(ref, c.ouvrage);
        const cs = cw?.slots.find((x) => x.key === c.emplacement);
        if (!cw || !cs) continue;
        const wid = idFor(cw, l.ligne.ref);
        const input = inputs.get(wid) ?? { workItemId: wid, params: {}, products: {}, mentioned: [], ...(cw.perLine ? { label: c.nom } : {}) };
        input.cited = [...(input.cited ?? []), { slot: cs.key, word: c.nom.charAt(0).toLowerCase() + c.nom.slice(1), line: l.ligne.ref }];
        inputs.set(wid, input);
      }
      plans.push({ ref: l.id, status: "not_material" });
      continue;
    }
    const work = workOf(ref, f.ouvrage);
    const slot: Slot | undefined = work?.slots.find((s) => s.key === f.emplacement) ?? work?.slots[0];
    if (!work || !slot) {
      plans.push({ ref: l.id, status: "not_covered", family: null, reason: "Fourniture reprise telle qu'écrite au devis." });
      continue;
    }
    const wid = idFor(work, l.ligne.ref);
    const input = inputs.get(wid) ?? { workItemId: wid, params: {}, products: {}, mentioned: [], ...(wid.includes(INSTANCE_SEP) || work.perLine ? { label: f.nom } : {}) };
    if (!input.mentioned.includes(slot.key)) input.mentioned.push(slot.key);
    // La quantité de la ligne mesure l'ouvrage quand une donnée de l'ouvrage se lit dans la quantité (17,40 m de gouttière,
    // 4 fenêtres) : une longueur ou une surface, ou le nombre d'un emplacement qui compte l'ouvrage (`measureOnly`). Un
    // nombre de pièces sur un autre emplacement (4 raccords) est la quantité à commander, telle qu'écrite.
    const unit = l.unit ? parseUnit(l.unit) : null;
    const refUnit = unit ? LINE_UNITS[unit] : undefined;
    let measures = false;
    // Un nombre de pièces mesure l'ouvrage quand l'emplacement le compte (`measureOnly`), ou quand le référentiel lit ce
    // nombre pour cet emplacement (« 2 descentes » : nb_descentes pour les tubes) ; sinon il se commande tel qu'écrit.
    const countsWork = refUnit === "u" && (slot.measureOnly || work.params.some((x) => x.fromLineQuantity && x.unit === "u" && (x.forSlots?.includes(slot.key) || slot.piecesFrom?.count === x.key || (!x.forSlots && slot.key === work.slots[0]?.key))));
    if (refUnit && l.quantity && (refUnit !== "u" || countsWork)) {
      const qty = l.quantity.replace(/\s/g, "").replace(",", ".");
      for (const p of work.params.filter((x) => x.fromLineQuantity && (!x.forSlots || x.forSlots.includes(slot.key)))) {
        let ok = false;
        try {
          ok = sameDim(parseRefUnit(p.unit).dim, parseRefUnit(refUnit).dim) && /^\d+(?:\.\d+)?$/.test(qty);
        } catch {
          ok = false;
        }
        if (!ok) continue;
        // Une pièce commandée telle qu'écrite qui compte aussi l'ouvrage (4 fenêtres) reste une quantité à commander.
        measures = !(slot.measureOnly && slot.orderedAsWritten);
        const before = facts.find((x) => x.key === p.key && x.workItemId === wid && x.origin === "devis" && x.evidence.startsWith("Devis, ") && x.unit === refUnit);
        if (before && (bySlot.get(`${work.id}/${slot.key}`)?.length ?? 0) >= 2) {
          before.value = new Decimal(before.value).plus(qty).toFixed();
          before.evidence = `${before.evidence}, ${l.id}`;
        } else facts.push({ key: p.key, value: new Decimal(qty).toFixed(), unit: refUnit, evidence: `Devis, ${l.id}`, origin: "devis", workItemId: wid, ...(slot.measureOnly ? { fromMeasureLine: true as const } : {}) });
      }
    }
    // Le produit du référentiel que la ligne nomme (« produit » : son identifiant, ou son nom tel que l'export le donne).
    // Banc du calcul (C01, 21 novembre 2026) : une ligne « fourniture et pose » rangée par le code prend le nom de la fiche
    // (« Ardoises ») ; le format écrit au devis (« 32×22 ») reste lu dans la désignation de la ligne, jamais perdu.
    const produit = (f.donnees.produit ? produitDe(ref, slot, f.donnees.produit) : undefined) ?? produitDansLeNom(ref, slot, f.nom) ?? produitDansLeNom(ref, slot, l.ligne.designation, true);
    if (produit) input.products[slot.key] = { productId: produit.id, origin: "devis" };
    // Les données écrites sur la ligne, telles que le modèle les a lues (« taille_fenetre » : « 114x118 »).
    for (const [key, raw] of Object.entries(f.donnees)) {
      if (key === "produit") continue;
      // La clé de la fiche, ou le mot du devis qui la nomme (« longueur_bac » : la longueur du rampant d'un joint debout).
      const def = work.params.find((p) => p.key === key) ?? paramParNom(work.params, key);
      if (!def) continue;
      const found = readValue(def, raw);
      if (!found) continue;
      const value: ParamValue = { value: found.value, unit: found.unit, origin: "devis", evidence: `Devis, ${l.id} (« ${raw} »)`, ...(lecture.source === "dictee" || l.ligne.dite ? { dit: true as const } : {}) };
      input.params[def.key] = value;
      if (!facts.some((x) => x.key === def.key && x.workItemId === wid)) facts.push({ key: def.key, value: found.value, unit: found.unit, evidence: value.evidence!, origin: "devis", workItemId: wid });
    }
    // Les fournitures citées sur la même ligne : des emplacements de plus que le calcul compte (les crochets des ardoises).
    const mentions: string[] = [];
    for (const c of l.cites) {
      const cw = workOf(ref, c.ouvrage) ?? work;
      const cs = cw.slots.find((x) => x.key === c.emplacement);
      if (!cs || cw.id !== work.id) continue;
      mentions.push(cs.key);
      if (!input.mentioned.includes(cs.key)) input.mentioned.push(cs.key);
      const cp = (c.donnees.produit ? produitDe(ref, cs, c.donnees.produit) : undefined) ?? produitDansLeNom(ref, cs, c.nom);
      if (cp) input.products[cs.key] = { productId: cp.id, origin: "devis" };
      // Ses données écrites aussi (recette R09, 14 décembre 2026 : « pose crochet inox 9 cm » sur la ligne des ardoises ;
      // avant, les 9 cm de la fourniture citée étaient perdus et les crochets sortaient à 11 cm). Jamais par-dessus une
      // donnée que la fourniture principale de la ligne écrit elle-même.
      for (const [key, raw] of Object.entries(c.donnees)) {
        if (key === "produit") continue;
        const def = cw.params.find((p) => p.key === key) ?? paramParNom(cw.params, key);
        if (!def || input.params[def.key]?.origin === "devis") continue;
        const found = readValue(def, raw);
        if (!found) continue;
        const value: ParamValue = { value: found.value, unit: found.unit, origin: "devis", evidence: `Devis, ${l.id} (« ${raw} »)`, ...(lecture.source === "dictee" || l.ligne.dite ? { dit: true as const } : {}) };
        input.params[def.key] = value;
        if (!facts.some((x) => x.key === def.key && x.workItemId === wid)) facts.push({ key: def.key, value: found.value, unit: found.unit, evidence: value.evidence!, origin: "devis", workItemId: wid });
      }
    }
    inputs.set(wid, input);
    plans.push({ ref: l.id, status: "planned", workItemId: wid, slot: slot.key, mentions, characteristics: [], ...(measures ? { measures: true as const } : {}) });
  }
  // Étape « Suggestions » (Greg, 17 novembre 2026) : un article coché vaut un article écrit de son ouvrage.
  for (const input of inputs.values()) {
    const work = ref.workItems.find((w) => w.id === baseOf(input.workItemId));
    input.suggestions = true;
    for (const slot of work?.slots ?? []) {
      if (!choisies.has(`${work!.id}/${slot.key}`)) continue;
      if (!input.mentioned.includes(slot.key)) input.mentioned.push(slot.key);
      // La case cochée tranche ce qu'elle dit (le dauphin : « oui ») ; une donnée écrite au devis l'emporte.
      for (const [key, value] of Object.entries(slot.suggested?.vaut ?? {})) {
        const def = work!.params.find((p) => p.key === key);
        if (!def || input.params[key]) continue;
        input.params[key] = { value, unit: def.unit, origin: "artisan", evidence: `Suggestion cochée : ${slot.suggested!.label}` };
      }
    }
  }
  // Une case qui ajoute son ouvrage (`avecOuvrage` : les tuyaux de descente d'une gouttière écrite) : l'ouvrage entre au chantier.
  const ajoutesParUneCase = new Set<string>();
  for (const cle of choisies) {
    const [wid, sk] = cle.split("/");
    const work = ref.workItems.find((w) => w.id === wid);
    const slot = work?.slots.find((x) => x.key === sk);
    const avec = slot?.suggested?.avecOuvrage;
    if (!work || !slot || !avec) continue;
    if (ajoutesParUneCase.has(work.id)) { inputs.get(work.id)!.mentioned!.push(slot.key); continue; }
    if (inputs.has(work.id) || ![...inputs.values()].some((i) => avec.includes(baseOf(i.workItemId)))) continue;
    inputs.set(work.id, { workItemId: work.id, params: {}, products: {}, mentioned: [slot.key], suggestions: true });
    ajoutesParUneCase.add(work.id);
  }
  // Les faits du chantier (fiche, réponses, code postal) et ce que les autres ouvrages du devis ont lu (« 2 descentes de 3 m »
  // sur le tuyau sert à la naissance de la gouttière ; l'aspect du zinc d'une bande ne fait pas celui de la couverture)
  // complètent chaque ouvrage, par la règle de prêt du contexte, sans écraser ce que sa ligne écrit.
  // Une donnée que le modèle demande pour tout le chantier (deux documents qui se contredisent) n'est pas lue : la question tranche.
  const asked = new Set(lecture.questions.filter((q) => q.ligne === null).map((q) => q.cle));
  for (let i = facts.length - 1; i >= 0; i--) if (facts[i]!.origin !== "artisan" && asked.has(facts[i]!.key)) facts.splice(i, 1);
  // Et l'hypothèse par défaut ne vaut plus pour elle (§47.8, « askInstead ») : le calcul attend la réponse.
  // Sauf une donnée que le code CALCULE (formule de la fiche : la taille des crochets d'après le pureau) : la question du
  // modèle n'est pas posée, et le calcul reste (banc vraie IA du 11 décembre 2026, D46, exécution 8 : « Tes crochets
  // d'ardoise font quelle taille ? » lue, écartée, et les crochets partaient « longueur » sans taille).
  for (const input of inputs.values()) {
    const work = ref.workItems.find((w) => w.id === baseOf(input.workItemId));
    const keys = lecture.questions.filter((q) => asked.has(q.cle) || plans.some((p) => p.status === "planned" && p.workItemId === input.workItemId && (p.ref === q.ligne || p.ref.startsWith(`${q.ligne}.`)))).map((q) => q.cle).filter((cle) => work?.params.some((p) => p.key === cle && !p.neverAsk && !p.default?.formula) && !input.params[cle])
      // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : le rampant d'un toit en tuiles ne se demande ni ne se confirme, devis compris
      // (avant : la question du modèle « Longueur du rampant ? » faisait prendre « Jusqu'à 5,5 m », à confirmer) ; sans lui,
      // la pente de la région et le pureau du fabricant, avec une ⓘ, comme pour la dictée (11 décembre 2026).
      .filter((cle) => !(cle === "longueur_rampant" && /^couverture-tuiles/.test(work?.id ?? "")))
      // L'épaisseur du zinc ne se demande que pour un joint debout : ailleurs 0,65 reste écrite, même si la lecture pose la
      // question (passe du 24 décembre 2026, P05 : « Feuilles zinc naturel 2 × 1 m, mm » chez le négoce).
      .filter((cle) => !(cle === "epaisseur_zinc" && !work?.params.find((p) => p.key === cle)?.demandee))
      // LE MOTEUR CALCULE (Greg, 26 décembre 2026) : le développé d'une bande et les coudes ont leur valeur standard dans la
      // base ; la question du modèle ne la retire que si sa ligne écrit elle-même deux valeurs (« dév. 25 ou 33 »).
      .filter((cle) => !["developpe", "coudes_par_descente"].includes(cle) || lecture.questions.some((q) => q.cle === cle && q.ligne && deuxValeursSurLaLigne(lecture, q)));
    if (keys.length > 0) input.askInstead = [...new Set([...(input.askInstead ?? []), ...keys])];
  }
  const context: ChantierContext = { facts };
  const principal = new Set([...inputs.keys()].filter((wid) => ref.workItems.find((w) => w.id === baseOf(wid))?.section === "principal"));
  for (const input of inputs.values()) {
    const work = ref.workItems.find((w) => w.id === baseOf(input.workItemId))!;
    const { params } = paramsFromContext(context, work, principal, input.workItemId);
    for (const p of work.params) {
      // La fiche corrigée par l'artisan (§51.4) passe devant ce que la ligne écrit ; sinon la ligne garde sa donnée.
      const corrected = facts.find((x) => x.key === p.key && x.origin === "artisan" && (!x.workItemId || x.workItemId === input.workItemId));
      if (input.params[p.key] && !corrected) continue;
      const found = params[p.key];
      if (found) input.params[p.key] = found;
    }
  }
  // UNE DONNÉE DE GROUPE ÉCRITE UNE FOIS VAUT POUR TOUT LE GROUPE (Greg, 14 décembre 2026 : « une information dite ne se
  // redemande jamais ») : « Velux SK06 + raccord pour tuiles » dit la couverture de TOUTES les fenêtres du devis (le volet
  // d'une autre ligne ne la redemande plus). Seulement si le devis n'en écrit qu'une valeur : deux valeurs restent à chacun.
  for (const p of ref.workItems.flatMap((w) => w.params.filter((x) => x.groupe).map((x) => ({ w, x })))) {
    const duGroupe = [...inputs.values()].filter((i) => baseOf(i.workItemId) === p.w.id);
    const valeurs = [...new Set(duGroupe.flatMap((i) => (i.params[p.x.key] ? [String(i.params[p.x.key]!.value)] : [])))];
    if (valeurs.length !== 1) continue;
    const source = duGroupe.find((i) => i.params[p.x.key])!.params[p.x.key]!;
    for (const i of duGroupe) if (!i.params[p.x.key]) i.params[p.x.key] = source;
  }
  return { lines: plans, inputs: [...inputs.values()], context, characteristicsBySlot: {}, conflicts: [], contradictions: [] };
}

/**
 * Recette en ligne du 16 novembre 2026 (zinc à joint debout, vraie lecture) : le modèle a demandé le façonnage sous une clé
 * à lui (« faconnage_joint_debout »). Sa réponse n'allait pas au calcul, qui reposait ensuite la même question, et le
 * calcul était refusé. RÈGLE PERMANENTE : une clé du modèle qui prolonge une donnée à boutons du référentiel
 * (« faconnage_… ») et dont la suite, ou à défaut la ligne visée, nomme UN SEUL ouvrage du devis EST cette donnée, pour cet ouvrage. Dans tous les
 * autres cas la question reste telle quelle : jamais rattachée au hasard.
 */
export function rattacherQuestion(ref: Referential, plan: QuotePlan, q: LectureQuestion, lignes?: readonly LigneLecture[]): LectureQuestion {
  if (q.cle.startsWith("produit_") || q.cle === CONSUMABLES_KEY || ref.workItems.some((w) => w.params.some((p) => p.key === q.cle))) return q;
  // Retour de Greg du 18 novembre 2026 : le modèle a demandé « rampant » (son mot) ; la réponse allait à la donnée du calcul
  // (« longueur_rampant ») et sa question restait ouverte, reposée sans fin. Une donnée DU TOIT nommée par un de ses mots
  // (la clé du modèle, ou le nom qu'il donne à la donnée) EST cette donnée : une seule question, une seule réponse.
  const duToit = paramOfDonnee(ref, q.cle) ?? (q.donnee ? paramOfDonnee(ref, q.donnee) : null);
  if (duToit) return { ...q, cle: duToit.key };
  // Et une donnée de l'OUVRAGE de la ligne visée, nommée par un de ses mots (« largeur de bobine » sur la ligne d'une
  // couverture à tasseaux, 19 novembre 2026) : quand la ligne n'a qu'un ouvrage, c'est sa donnée.
  if (q.ligne) {
    const ids = [q.ligne, ...(lignes ?? []).filter((l) => l.ligne.ref === q.ligne).map((l) => l.id)];
    const ouvragesDeLaLigne = [...new Set(plan.lines.flatMap((l) => (l.status === "planned" && ids.some((id) => l.ref === id || l.ref.startsWith(`${id}.`)) ? [baseOf(l.workItemId)] : [])))];
    const work = ouvragesDeLaLigne.length === 1 ? ref.workItems.find((w) => w.id === ouvragesDeLaLigne[0]) : undefined;
    const sienne = work ? (paramParNom(work.params, q.cle) ?? (q.donnee ? paramParNom(work.params, q.donnee) : null)) : null;
    if (sienne) return { ...q, cle: sienne.key };
  }
  const param = [...new Set(ref.workItems.flatMap((w) => w.params.filter((p) => (p.choices?.length ?? 0) > 0 && q.cle.startsWith(`${p.key}_`)).map((p) => p.key)))].sort((a, b) => b.length - a.length)[0];
  if (!param) return q;
  // « developpe_du_faitage_zinc » (rejeu du 13 décembre 2026, V05) : les petits mots de liaison ne nomment rien.
  const suite = q.cle.slice(param.length + 1).replace(/_/g, "-").replace(/^(?:du|de|des|la|le|les|d)-/, "");
  const visees = plan.lines.filter((l) => l.status === "planned" && baseOf(l.workItemId).includes(suite) && ref.workItems.find((w) => w.id === baseOf(l.workItemId))?.params.some((p) => p.key === param));
  const ouvrages = new Set(visees.flatMap((l) => (l.status === "planned" ? [l.workItemId] : [])));
  if (ouvrages.size === 1) return { ...q, cle: param, ligne: q.ligne ?? visees[0]!.ref.split(".")[0]! };
  // Rejeu à la vraie IA du 13 décembre 2026 (R18 : « developpe_rive », sans ligne) : la suite ne nomme aucun ouvrage, mais
  // une seule ligne du devis la dit (« rives zinc ») et son ouvrage porte la donnée : c'est elle. Sa valeur par défaut
  // (33 cm, ⓘ) s'applique alors au lieu d'une question en plus.
  const parLeMot = (): LectureQuestion | null => {
    if (ouvrages.size !== 0 || !lignes?.length) return null;
    const mot = new RegExp(`\\b${suite.replace(/-/g, "[\\s-]")}s?\\b`, "i");
    const trouvees = plan.lines.filter((l) => l.status === "planned" && ref.workItems.find((w) => w.id === baseOf(l.workItemId))?.params.some((p) => p.key === param) && mot.test(sansAccent(lignes.find((x) => l.ref === x.id || l.ref.startsWith(`${x.id}.`))?.ligne.designation ?? "")));
    const seuls = new Set(trouvees.map((l) => (l.status === "planned" ? l.workItemId : "")));
    return seuls.size === 1 ? { ...q, cle: param, ligne: trouvees[0]!.ref.split(".")[0]! } : null;
  };
  if (!q.ligne) {
    const m = parLeMot();
    if (m) return m;
  }
  // Essai en ligne du 16 novembre 2026 (soir) : « faconnage_rive » visait la ligne de l'habillage de rive, une pièce de
  // l'ouvrage « bandes zinc ». La suite ne nomme aucun ouvrage, mais la LIGNE visée n'en a qu'un qui porte cette donnée :
  // c'est elle. Sans ligne, ou si la ligne en a plusieurs, la question reste telle quelle.
  if (ouvrages.size > 1 || !q.ligne) return q;
  // La ligne visée dans le plan : son repère, ou l'identifiant enregistré de cette ligne (comme `cleDeQuestion`).
  const ids = [q.ligne, ...(lignes ?? []).filter((l) => l.ligne.ref === q.ligne).map((l) => l.id)];
  const deLaLigne = new Set(plan.lines.flatMap((l) => (l.status === "planned" && ids.some((id) => l.ref === id || l.ref.startsWith(`${id}.`)) && ref.workItems.find((w) => w.id === baseOf(l.workItemId))?.params.some((p) => p.key === param) ? [l.workItemId] : [])));
  return deLaLigne.size === 1 ? { ...q, cle: param } : (parLeMot() ?? q);
}

/** La clé de réponse d'une question de la lecture : celle de la donnée du référentiel (par pièce quand elle vise une ligne), sinon « fiche:<clé> ». */
export function cleDeQuestion(ref: Referential, plan: QuotePlan, q0: LectureQuestion, lignes?: readonly LigneLecture[]): string {
  const q = rattacherQuestion(ref, plan, q0, lignes);
  // Le modèle de l'emplacement (« quelle tuile ? ») : la réponse est le produit, pour tout le chantier.
  if (q.cle.startsWith("produit_") && ref.workItems.some((w) => w.slots.some((s) => s.key === q.cle.slice("produit_".length)))) return `product:${q.cle.slice("produit_".length)}`;
  if (q.cle === CONSUMABLES_KEY) return `param:${CONSUMABLES_KEY}`;
  const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === q.cle);
  if (!def) return `fiche:${q.cle}`;
  if (q.ligne) {
    // La ligne du devis que vise la question (« 1:005 ») : ses identifiants dans le plan (le repère, ou l'identifiant enregistré).
    const ids = new Set([q.ligne, ...(lignes ?? []).filter((l) => l.ligne.ref === q.ligne).map((l) => l.id)]);
    const instance = plan.lines.find((l) => l.status === "planned" && [...ids].some((id) => l.ref === id || l.ref.startsWith(`${id}.`)) && ref.workItems.find((w) => w.id === baseOf(l.workItemId))?.params.some((p) => p.key === q.cle));
    // La question d'une pièce (une instance par ligne), ou d'un lot quand plusieurs ouvrages demandent la même donnée
    // (le façonnage de la noue et des bandes) : sa réponse ne vaut que pour lui, comme le calcul la lit.
    // Une seule réponse pour tout le devis (`groupe`, dans la fiche du métier) : la question d'une pièce du groupe est
    // celle du groupe, quelle que soit la pièce que le modèle a visée.
    const groupe = instance?.status === "planned" ? groupeDe(ref, instance.workItemId, q.cle) : undefined;
    if (groupe) return scopedKey(q.cle, groupe.id);
    if (instance?.status === "planned" && (instance.workItemId.includes(INSTANCE_SEP) || piecewiseParams(ref, plan).includes(`param:${q.cle}`))) return scopedKey(q.cle, instance.workItemId);
  }
  return `param:${q.cle}`;
}

/** La question du calcul (boutons, unité) telle que l'écran la pose : celle du modèle, mot pour mot. */
export function questionDeLecture(ref: Referential, plan: QuotePlan, q0: LectureQuestion, lignes?: readonly LigneLecture[]): Question {
  const q = rattacherQuestion(ref, plan, q0, lignes);
  const key = cleDeQuestion(ref, plan, q, lignes);
  // La donnée de l'ouvrage de la question (le façonnage du joint debout n'a pas les boutons de celui d'une noue).
  const ouvrage = /^param:[^@]+@([^_]+?)(?:__|$)/.exec(key)?.[1];
  const defs = ref.workItems.flatMap((w) => w.params.filter((p) => p.key === q.cle).map((p) => ({ w, p })));
  // La question d'un groupe (« param:faconnage@pieces-pliees ») : la donnée, les mots et les boutons du groupe.
  const portee = scopedParam(key)?.workItemId;
  const duGroupe = defs.find((x) => x.p.groupe && x.p.groupe.id === portee)?.p;
  const def = duGroupe ?? (defs.find((x) => x.w.id === ouvrage) ?? defs.find((x) => (x.p.choices?.length ?? 0) > 0) ?? defs[0])?.p;
  if (duGroupe?.groupe) {
    const g = duGroupe.groupe;
    return { key, kind: "param", text: g.question, unit: duGroupe.unit, ...(g.hint ? { hint: g.hint } : {}), ...(duGroupe.choices ? { options: duGroupe.choices.map((c) => ({ label: c.label, value: c.value, ...(c.dit ? { dit: c.dit } : {}) })) } : {}) };
  }
  // Retour du fondateur (2026-10-12, « Un champ n'est pas correctement rempli » après « En façade (bandeau) ») : un bouton
  // du modèle dont la valeur est en mots (« bandeau ») prend la valeur du référentiel (« 2 ») quand la donnée en a une.
  const ditDe = (value: string) => {
    const dit = def?.choices?.find((c) => c.value === value)?.dit;
    return dit ? { dit } : {};
  };
  let options: { label: string; value: string; dit?: string[] }[] = q.boutons.map((b) => {
    const value = def ? valeurDuReferentiel(def, b) : b.valeur;
    return { label: b.label, value, ...ditDe(value) };
  });
  // Garde-fou (retour du fondateur, 2026-10-13 : « Cette réponse ne passe pas » sur « Je façonne (bobine) ») : un bouton qui
  // ne se rattache à aucun choix du référentiel ne s'affiche jamais ; la question prend alors les boutons du référentiel.
  // Sur une donnée chiffrée, le serveur n'accepte qu'un nombre : un bouton en mots prend le nombre qu'il dit seul, sinon il
  // laisse la place aux boutons du référentiel, ou disparaît (la case « Autre » reste pour écrire).
  const chiffre = (v: string) => /^\d+(?:[.,]\d+)?$/.test(v.trim());
  const choix = def?.choices ?? [];
  const aValeur = def !== undefined && !def.named && !(def.unit === "u" && choix.length === 0) && key.startsWith("param:");
  if (aValeur && options.some((o) => !chiffre(o.value))) {
    if (choix.length > 0) options = choix.map((c) => ({ label: c.label, value: c.value, ...(c.dit ? { dit: c.dit } : {}) }));
    else
      options = options.flatMap((o) => {
        if (chiffre(o.value)) return [o];
        const ns = [...o.label.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", "."));
        return ns.length === 1 ? [{ label: o.label, value: ns[0]! }] : [];
      });
  }
  const unit = q.unite || def?.unit || "u";
  if (key.startsWith("product:")) return { key, kind: options.some((o) => o.value === "") ? "confirm_product" : "choose_product", text: q.texte, ...(options.length > 0 ? { options } : {}), named: true };
  // Une question sans boutons, ou dont la donnée se nomme (une teinte, un profil, une qualité) : la réponse s'écrit (« Autre »).
  const named = options.length === 0 || !def || def.named === true || (def.unit === "u" && !def.choices?.length);
  return { key, kind: key.startsWith("fiche:") ? "choose" : "param", text: q.texte, unit, ...(options.length > 0 ? { options } : {}), ...(named ? { named: true } : {}) };
}

/** La valeur du référentiel d'un bouton : la sienne si elle en est une, sinon celle du choix nommé par son libellé ou ses mots. */
export function valeurDuReferentiel(def: { choices?: readonly { label: string; value: string }[]; textValues?: readonly { value: string; keywords: readonly string[] }[] }, b: { label: string; valeur: string }): string {
  const choices = def.choices ?? [];
  if (choices.length === 0 || choices.some((c) => c.value === b.valeur)) return b.valeur;
  const dit = ` ${normalizeText(`${b.valeur} ${b.label}`)} `;
  const parLibelle = choices.find((c) => normalizeText(c.label) === normalizeText(b.label) || normalizeText(c.label) === normalizeText(b.valeur));
  if (parLibelle) return parLibelle.value;
  // « 0,65 » ou « 0,65 mm » pour la valeur « 0.65 » : un seul nombre, jamais celui d'une fourchette (« 5,5 à 8 m »).
  const nombres = (t: string) => [...t.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", ".")));
  const seul = [nombres(b.valeur), nombres(b.label)].find((ns) => ns.length === 1)?.[0];
  const parNombre = seul === undefined ? [] : choices.filter((c) => /^\d+(?:\.\d+)?$/.test(c.value) && Number(c.value) === seul && nombres(c.label).length <= 1);
  if (parNombre.length === 1) return parNombre[0]!.value;
  const parMots = (def.textValues ?? []).find((t) => t.keywords.some((k) => dit.includes(` ${normalizeText(k)} `)) && choices.some((c) => c.value === t.value));
  if (parMots) return parMots.value;
  // Retour du fondateur (2026-10-13, « Je façonne (bobine) » refusé) : les mots PROPRES à un choix (« commande », « bobine »,
  // au singulier comme au pluriel) le désignent ; un mot commun à tous (« façonne ») ne départage rien.
  const mots = (t: string) => normalizeText(t).split(/[^a-z0-9]+/).filter((w) => w.length > 2).map((w) => w.replace(/(?<=..)[sx]$/, ""));
  const dits = new Set(mots(`${b.valeur.replace(/_/g, " ")} ${b.label}`));
  const propres = choices.map((c) => mots(c.label).filter((w) => !choices.some((o) => o !== c && mots(o.label).includes(w))));
  const scores = propres.map((ws) => ws.filter((w) => dits.has(w)).length);
  const meilleur = Math.max(...scores);
  if (meilleur > 0 && scores.filter((x) => x === meilleur).length === 1) return choices[scores.indexOf(meilleur)]!.value;
  // « Je façonne » seul : le choix dont tous les mots, hors parenthèse, sont dits.
  const entier = choices.filter((c) => {
    const coeur = mots(c.label.replace(/\(.*?\)/g, " "));
    return coeur.length > 0 && coeur.every((w) => dits.has(w));
  });
  return entier.length === 1 ? entier[0]!.value : b.valeur;
}

type Answers = Readonly<Record<string, EngineAnswer>>;

export interface EcranDeLecture {
  plan: QuotePlan;
  validation: TakeoffValidation;
  roles: Map<string, RoleProposal>;
  view: ArtisanView;
  purchase: PurchaseView;
  /** Les questions de la lecture encore ouvertes, dans l'ordre du modèle, avec leur clé de réponse. */
  questions: Question[];
  lignes: LigneLecture[];
  /** §49.9 : les lignes sans fourniture, dans l'ordre du devis. */
  sansFourniture: { lineId: string; label: string; measure: string | null }[];
  /**
   * Étape « Suggestions » : les oublis probables à proposer en cases, tant que l'artisan n'y a pas répondu ; vide : pas d'étape.
   * `quantite` : ce que la case ajouterait, déjà calculé (« 9 longueurs de 2 m », Greg, 11 décembre 2026).
   */
  suggestions: { key: string; label: string; categorie: string; quantite?: string }[];
  /** Ce que l'artisan a dit et que le calcul compte déjà (« Les pattes de joint debout sont déjà comptées : 247 fixes… »). */
  dejaComptes?: { cle: string; texte: string }[];
}

/** La validation d'une ligne issue de la lecture : rien à relire, le modèle a lu le devis entier. */
export function validationDeLecture(trade: string, lignes: readonly LigneLecture[], plan: QuotePlan, confirmed: ReadonlySet<string> = new Set(), duDevis = true): TakeoffValidation {
  const lines: LineValidation[] = lignes.map((l) => {
    if (!l.fourniture) return { lineId: l.id, kind: "labor", family: null, familyLabel: null, unit: null, quantity: null, basis: "purchase", status: "certain", issues: [] };
    const planned = plan.lines.find((p) => p.ref === l.id);
    // « 1 lot », « 1 ens », « 1 fft » : pas une quantité à commander (§41.3) ; la ligne compte par ce que le calcul en tire.
    const vague = /^(lot|lots|ens|ensemble|fft|ft|forfait)$/i.test((l.unit ?? "").trim());
    const unit: UnitCode | null = l.unit && !vague ? parseUnit(l.unit) : null;
    let quantity: Decimal | null = null;
    try {
      quantity = l.quantity && !vague ? new Decimal(l.quantity.replace(/\s/g, "").replace(",", ".")) : null;
    } catch {
      quantity = null;
    }
    const measures = planned?.status === "planned" && planned.measures === true;
    return { lineId: l.id, kind: "material", family: null, familyLabel: null, unit, quantity, basis: measures ? "work" : "purchase", status: "certain", issues: [] };
  });
  // Deux lignes identiques qui se suivent (même désignation, même quantité, même unité) : doublon ou quantités à
  // additionner ? Une question à l'artisan, jamais une fusion ni une suppression (§49.1). Aucun mot n'est cherché.
  const issues: TakeoffIssue[] = [];
  for (let i = 1; i < lignes.length; i++) {
    const a = lignes[i - 1]!;
    const b = lignes[i]!;
    // Une ligne gardée par l'artisan (« C'est bon ») n'est plus un doute.
    if (!a.fourniture || !b.fourniture || a.ligne === b.ligne || confirmed.has(a.id) || confirmed.has(b.id)) continue;
    // RÈGLE CHANGÉE (Greg, 27 décembre 2026) : la question ne vaut que pour des lignes LUES sur un devis (PDF, photo), où un
    // doublon est possible ; une dictée, un texte ou une ligne que Mobiiz a écrite lui-même (« dit… », « voix… ») ne la pose
    // jamais : ses lignes identiques sont un seul article, que le calcul réunit en une ligne.
    const deMobiiz = (x: LigneLecture) => /^(?:voix|dit)/.test(x.id) || /^(?:voix|dit)/.test(x.ligne.ref);
    if (!duDevis || deMobiiz(a) || deMobiiz(b)) continue;
    if (normalizeText(a.designation) !== normalizeText(b.designation) || (a.quantity ?? "").replace(/\s/g, "") !== (b.quantity ?? "").replace(/\s/g, "") || normalizeText(a.unit ?? "") !== normalizeText(b.unit ?? "")) continue;
    const last = issues.at(-1);
    if (last && last.lineIds?.at(-1) === a.id) last.lineIds.push(b.id);
    else issues.push({ code: "DUPLICATE_LINE", severity: "to_verify", message: "La même ligne apparaît deux fois de suite : doublon ou quantités à additionner ?", lineIds: [a.id, b.id] });
  }
  for (const issue of issues) {
    for (const id of issue.lineIds ?? []) {
      const line = lines.find((l) => l.lineId === id);
      if (line) Object.assign(line, { status: "to_verify", issues: [...line.issues, issue] });
    }
  }
  const labor = lines.filter((l) => l.kind === "labor").length;
  const toVerify = lines.filter((l) => l.status === "to_verify").length;
  return { trade, lines, issues, counts: { certain: lines.length - labor - toVerify, probable: 0, toVerify, labor, blocking: 0 } };
}

/** Temps deux : la clé de la question d'unité d'une ligne qui n'en a pas, et ses réponses (une case « Autre » pour le reste). */
export const UNITE_KEY = "unite:";
const UNITES: readonly { label: string; value: string }[] = [
  { label: "Pièces", value: "u" },
  { label: "Mètres", value: "m" },
  { label: "m²", value: "m2" },
  { label: "kg", value: "kg" },
  { label: "Litres", value: "l" },
];

/** La clé de la question d'un mot inconnu (« mot:rives a noe de chaque cote »), propre aux mots, jamais à la ligne. */
export const MOT_INCONNU_KEY = "mot:";
export const cleDuMotInconnu = (designation: string) =>
  `${MOT_INCONNU_KEY}${sansAccent(designation.toLowerCase()).replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80)}`;
/** Les premiers mots d'une ligne, pour une question de 8 mots au plus (« Rives à Noé de chaque… »). */
const motsCourts = (t: string) => {
  const m = t.trim().split(/\s+/);
  return m.length <= 4 ? m.join(" ") : `${m.slice(0, 4).join(" ")}…`;
};
/** La raison dite sur une ligne de fourniture que la lecture n'a pas su traduire en articles. */
export const LIGNE_NON_CHIFFREE = "Je n'ai pas su en tirer les articles : ajoute ce qu'il te faut, ou retire la ligne.";
/** Une ligne que l'artisan a gardée telle qu'il l'a dite (« Garder tel quel », 14 décembre 2026) : le négoce la chiffrera. */
/** Une ligne du devis mal lue (photo de travers) : signalée, jamais devinée. */
export const LIGNE_ILLISIBLE = "À vérifier sur ton devis : je n'ai pas pu lire cette ligne en entier.";
export const LIGNE_GARDEE = "Gardée telle que tu l'as dite : ton négoce la chiffrera.";
/**
 * ÉTAPE « SUGGESTIONS » (Greg, 17 novembre 2026, points 13 à 17). Après la lecture et avant les questions de précision :
 * « Coche ce qu'il te faut, on l'ajoute à ta liste. » Les propositions viennent de la fiche du métier (`suggested` sur un
 * emplacement), jamais de l'IA : un article que le devis ne dit pas alors qu'un autre article de son ouvrage est écrit.
 * Cinq au plus ; aucune : pas d'étape. La réponse : les clés cochées séparées par des virgules, ou « aucune ».
 * RÈGLE CHANGÉE : §49.1 point 5 et point 3. Avant : aucune suggestion, et la naissance d'une gouttière ajoutée d'office.
 */
export const SUGGESTIONS_KEY = "suggestions:choisies";
/**
 * Faux couvreur D46-r12 (5 décembre 2026 : « mets-moi aussi les contre-liteaux, l'écran, les pointes et les clous », puis
 * pointes et clous absents de la liste finale) : les cases que l'artisan a DITES dans la discussion, gardées à part. Elles
 * valent des cases cochées ; la carte « Suggestions » ne propose plus que les autres, et la répondre ne les efface jamais.
 */
export const SUGGESTIONS_DITES = "suggestions:dites";
/** Les cases cochées : celles de la carte et celles dites dans la discussion. */
export function suggestionsDeLaFiche(answers: Readonly<Record<string, unknown>>): ReadonlySet<string> {
  return new Set([...suggestionsChoisies(answers[SUGGESTIONS_KEY]), ...suggestionsChoisies(answers[SUGGESTIONS_DITES])]);
}
/**
 * LA COMMUNE DU CHANTIER (Greg, 30 novembre 2026) : « "Bord de mer" : jamais posé comme un fait. Mobiiz demande la commune
 * du chantier (une seule fois, sauf si elle est déjà dans le devis ou la dictée), et en déduit l'exposition selon mes
 * règles. Sans réponse : hypothèse affichée À vérifier, jamais écrite comme un fait dans le PDF. » La réponse s'écrit
 * (« Perros-Guirec ») ; « Je ne sais pas » (null) ne la redemande plus.
 */
export const COMMUNE_KEY = "chantier:commune";
/**
 * L'EXPOSITION DU CHANTIER (Greg, 30 novembre 2026, soir : « Mobiiz ne la devine jamais, c'est une responsabilité ») :
 * UNE question à boutons, d'après les zones du NF DTU 40.11 (annexe B), posée une fois sauf si le devis ou la dictée la
 * dit, et répondue avant l'envoi (« Je ne sais pas » compris : la valeur la plus prudente, zone 3 en site exposé, marquée
 * « À vérifier », jamais écrite comme un fait au PDF). La commune ne sert jamais à la deviner.
 */
export const EXPOSITION_KEY = "chantier:exposition";
/**
 * RÈGLE CHANGÉE (Greg, 9 décembre 2026) : avant, UNE question mêlait la zone et l'exposition (« Zone 1 / 2 / 3 / Site
 * exposé ») → la ZONE se déduit de la commune (carte des régions de la fiche, ⓘ « Zone 2, d'après Paimpol »), demandée
 * seulement par la commune quand elle est inconnue ; l'EXPOSITION reste une question à boutons (règle du 30 novembre :
 * c'est une responsabilité), « Je ne sais pas » = la valeur prudente (site exposé). Le NF DTU 40.11 traite le site protégé
 * comme le site normal (seul l'exposé majore le recouvrement) : « Protégé » et « Normal » donnent le même calcul.
 * Les anciennes réponses (« 1 » à « 4 ») restent lues.
 */
export const QUESTION_EXPOSITION = "Exposition du chantier ?";
export const CHOIX_EXPOSITION: readonly { label: string; value: string; situation: string }[] = [
  { label: "Protégé (vallée, entouré de bâtiments ou d'arbres)", value: "protegee", situation: "1" },
  { label: "Normal", value: "normale", situation: "1" },
  { label: "Exposé (moins de 5 km de la mer, île, estuaire, hauteur)", value: "exposee", situation: "2" },
];
const ANCIENS_CHOIX_EXPOSITION: readonly { label: string; value: string; zone: string; situation: string }[] = [
  { label: "Zone 1", value: "1", zone: "1", situation: "1" },
  { label: "Zone 2", value: "2", zone: "2", situation: "1" },
  { label: "Zone 3", value: "3", zone: "3", situation: "1" },
  { label: "Site exposé", value: "4", zone: "3", situation: "2" },
];
/** Ce que la réponse donne au calcul ; « Je ne sais pas » (null) : la valeur la plus prudente (site exposé). */
export function faitsDeLExposition(reponse: unknown): SiteFact[] | null {
  if (reponse === undefined) return null;
  const valeur = reponse === null ? "exposee" : typeof reponse === "string" ? reponse : (reponse as { value?: string })?.value;
  const ancien = ANCIENS_CHOIX_EXPOSITION.find((c) => c.value === valeur);
  if (ancien) {
    const preuve = `Ta réponse : ${ancien.label}`;
    return [
      { key: "zone", value: ancien.zone, unit: "u", evidence: preuve, origin: "artisan" },
      { key: "situation", value: ancien.situation, unit: "u", evidence: preuve, origin: "artisan" },
    ];
  }
  const choix = CHOIX_EXPOSITION.find((c) => c.value === valeur);
  if (!choix) return null;
  const preuve = reponse === null ? "Exposition non dite : site exposé, le plus prudent" : `Exposition : ${choix.label.replace(/ \(.*$/, "").toLowerCase()}`;
  return [{ key: "situation", value: choix.situation, unit: "u", evidence: preuve, origin: "artisan" }];
}
/** La zone du NF DTU 40.11 que donne la commune, dite « Zone 2, d'après Paimpol » (ⓘ sur la ligne, modifiable). */
export function zoneDeLaCommuneDite(z: ZoneCommune, nom: string): SiteFact {
  const zone = String(Math.max(z.zoneArdoise, z.zoneTuile));
  return { key: "zone", value: zone, unit: "u", evidence: `Zone ${zone}, d'après ${nom}`, origin: "artisan" };
}
export const QUESTION_COMMUNE = "Dernière chose : ton chantier est dans quelle commune (pour la livraison) ?";

/** La commune nommée dans le devis ou la dictée (« … à Perros-Guirec »), si la carte la connaît, une seule. */
export function communeDansLaLecture(lecture: LectureDevis, carte = baseDuMetier("couverture")?.carte ?? null): ZoneCommune | null {
  return communeNommeeDansLaLecture(lecture, carte)?.z ?? null;
}
function communeNommeeDansLaLecture(lecture: LectureDevis, carte = baseDuMetier("couverture")?.carte ?? null): { z: ZoneCommune; nom: string } | null {
  // Greg, 12 décembre 2026 (« Reims était au devis, la commune redemandée ») : aussi le lieu que l'IA a lu dans la fiche
  // (en-tête du devis), et une ville écrite après son code postal (« 51100 Reims »).
  const lieuDeLaFiche = (lecture.fiche?.donnees ?? []).filter((d) => d.origine !== "manquante" && /commune|ville|lieu|adresse|localit/i.test(`${d.cle} ${d.libelle}`)).map((d) => `à ${d.valeur}`);
  // Recette de lancement (Greg, 12 décembre 2026) : l'IA rend l'en-tête du devis à part (« ville du chantier » : « Tréveneuc »,
  // « code postal du chantier » : « 22410 ») ; avant, la ville seule ne se lisait pas et la commune était redemandée à la fin.
  const lieuDuContexte = Object.entries(lecture.contexte ?? {}).flatMap(([k, v]) => (typeof v === "string" && ((/ville|commune|lieu|localit/i.test(k) && !/entreprise|artisan|client|siege/i.test(k)) || /^chantier\s/i.test(v)) ? [`à ${v.replace(/^chantier\s+(?:à\s+)?/i, "")}`] : []));
  const textes = [...lecture.lignes.map((l) => l.designation), ...Object.values(lecture.contexte ?? {}).filter((v): v is string => typeof v === "string"), ...lieuDuContexte, ...lieuDeLaFiche];
  const trouvees = new Map<string, { z: ZoneCommune; nom: string }>();
  for (const t of textes) {
    for (const m of t.matchAll(/(?:^|[\s,(:])\d{5}\s+((?:Saint|Sainte|St|Ste|Le|La|Les|L')?[-\s]?\p{Lu}[\p{L}'’]+(?:[-\s](?:(?:sur|sous|en|les|le|la|des|de|du|aux|et)(?![\p{L}])|\p{Lu}[\p{L}'’]+))*)/gu)) {
      const z = zoneDeLaCommune(carte, m[1]!);
      if (z) trouvees.set(z.insee, { z, nom: m[1]! });
    }
    for (const m of t.matchAll(/(?:^|[\s,(])(?:à|a|au|sur la commune de|commune de|chantier de)\s+((?:Saint|Sainte|St|Ste|Le|La|Les|L')?[-\s]?\p{Lu}[\p{L}'’]+(?:[-\s](?:(?:sur|sous|en|les|le|la|des|de|du|aux|et)(?![\p{L}])|\p{Lu}[\p{L}'’]+))*)/gu)) {
      const z = zoneDeLaCommune(carte, m[1]!);
      if (z) trouvees.set(z.insee, { z, nom: m[1]! });
    }
  }
  return trouvees.size === 1 ? [...trouvees.values()][0]! : null;
}

/** La zone que donne la commune du chantier (réponse, adresse dite, devis ou dictée), avec son nom tel qu'il est dit. */
export function zoneDuChantier(answers: Readonly<Record<string, unknown>>, lecture: LectureDevis, carte = baseDuMetier("couverture")?.carte ?? null): SiteFact | null {
  const c = communeDuChantier(answers, lecture, carte);
  return c ? zoneDeLaCommuneDite(c.z, c.nom) : null;
}
/**
 * BORD DE MER OU INTÉRIEUR DES TERRES, D'APRÈS LA COMMUNE (Greg, 27 décembre 2026 ; RÈGLE CHANGÉE, avant : toujours « site exposé »).
 * La carte des communes dit lesquelles sont à moins de 5 km de la mer. Jamais demandé ; commune inconnue : le plus sûr.
 */
function expositionDeLaCommune(c: { z: ZoneCommune; nom: string } | null): SiteFact | null {
  return c ? { key: "situation", value: c.z.exposee ? "2" : "1", unit: "u", evidence: c.z.exposee ? `Bord de mer, d'après ${c.nom}` : `Intérieur des terres, d'après ${c.nom}`, origin: "artisan" } : null;
}
function communeDuChantier(answers: Readonly<Record<string, unknown>>, lecture: LectureDevis, carte = baseDuMetier("couverture")?.carte ?? null): { z: ZoneCommune; nom: string } | null {
  const joli = (t: string) => t.trim().replace(/\s*\(\d{5}\)\s*$/, "").replace(/(^|[\s-])(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  const dite = answers[COMMUNE_KEY];
  if (typeof dite === "string" && dite.trim()) {
    const nom = dite.replace(/\s*\(\d{5}\)\s*$/, "").trim();
    const z = zoneDeLaCommune(carte, nom) ?? zoneDeLAdresse(carte, dite);
    if (z) return { z, nom: joli(nom) };
  }
  const adresse = answers["chantier:adresse"];
  if (typeof adresse === "string" && adresse.trim()) {
    const z = zoneDeLAdresse(carte, adresse);
    if (z) return { z, nom: joli(z.nom) };
  }
  const lue = communeNommeeDansLaLecture(lecture, carte);
  return lue ? { z: lue.z, nom: joli(lue.nom) } : null;
}

export const SUGGESTIONS_AUCUNE = "aucune";
export const SUGGESTIONS_TEXTE = "Suggestions. Coche ce qu'il te faut, on l'ajoute à ta liste.";

/** Les articles cochés, lus dans la réponse (« gouttiere/naissance,gouttiere/talon ») ; « aucune » ou rien : aucun. */
export function suggestionsChoisies(reponse: unknown): ReadonlySet<string> {
  if (typeof reponse !== "string" || reponse === SUGGESTIONS_AUCUNE) return new Set();
  // Une case peut valoir plusieurs emplacements (le silicone de deux pièces) : ils sont joints par « + ».
  return new Set(reponse.split(/[,+]/).map((x) => x.trim()).filter(Boolean));
}

/**
 * SUGGESTIONS PAR CATÉGORIE (Greg, 22 novembre 2026) : « Range-les par catégorie (Couverture, Zinguerie, Fixations,
 * Ventilation…) avec un petit titre ; les plus importantes d'abord ; une vingtaine au plus. » La catégorie vient de la
 * famille de l'article (aucun mot de l'IA) ; dans une catégorie, l'ordre de la fiche.
 */
export const CATEGORIES_DE_SUGGESTIONS = ["Couverture", "Zinguerie", "Fixations", "Ventilation", "Fenêtres de toit", "Autres"] as const;
export const SUGGESTIONS_AU_PLUS = 20;
export function categorieDeSuggestion(family: string): (typeof CATEGORIES_DE_SUGGESTIONS)[number] {
  if (/^roof_window/.test(family)) return "Fenêtres de toit";
  if (/nail|screw|clip|fixing|staple|^slate_hook/.test(family)) return "Fixations";
  if (/gutter|downpipe|solin|solder|flux|sealant|zinc|flashing|copper|lead|eaves|verge_strip/.test(family)) return "Zinguerie";
  if (/vent|outlet/.test(family)) return "Ventilation";
  if (/tile|slate|ridge|verge|hip|underlay|batten|closure/.test(family)) return "Couverture";
  return "Autres";
}
/** Les catégories dans l'ordre de Greg, l'ordre de la fiche dans chacune ; une vingtaine au plus. */
export function rangerLesSuggestions<T extends { categorie: string }>(liste: readonly T[]): T[] {
  const rang = (c: string) => {
    const i = (CATEGORIES_DE_SUGGESTIONS as readonly string[]).indexOf(c);
    return i < 0 ? CATEGORIES_DE_SUGGESTIONS.length : i;
  };
  return liste.map((x, i) => ({ x, i })).sort((a, b) => rang(a.x.categorie) - rang(b.x.categorie) || a.i - b.i).map((y) => y.x).slice(0, SUGGESTIONS_AU_PLUS);
}

/**
 * Les oublis probables d'un devis, d'après la fiche : dans l'ordre des ouvrages du devis, sans doublon, SANS LIMITE DE
 * NOMBRE (skill regles-metier du fondateur, 18/11/2026 : « toutes les cases décochées au départ, sans limite de nombre »).
 * Avant : cinq au plus (les pattes de fixation du D-2026-020 n'étaient pas proposées).
 */
export function suggestionsDuPlan(ref: Referential, plan: QuotePlan): { key: string; label: string; categorie: string }[] {
  const out: { key: string; label: string; categorie: string }[] = [];
  for (const input of plan.inputs) {
    const work = ref.workItems.find((w) => w.id === baseOf(input.workItemId));
    // Seulement autour d'un article ÉCRIT : un ouvrage seulement cité par une ligne de pose ne propose rien.
    if (!work || input.mentioned.length === 0) continue;
    for (const slot of work.slots) {
      const key = `${work.id}/${slot.key}`;
      if (!slot.suggested || input.mentioned.includes(slot.key) || out.some((o) => o.key === key || o.label === slot.suggested!.label)) continue;
      // Une réfection de toiture, pas un accessoire seul : la couverture elle-même est écrite, avec sa surface (« 36 m de
      // liteaux » dictés, ou des ardoises listées en pièces, ne proposent rien).
      // Greg, 22 novembre 2026 : « Pointes pour liteaux : seulement s'il y a des liteaux dans la liste. »
      if (slot.suggested.onlyWith && !slot.suggested.onlyWith.some((k) => input.mentioned.includes(k))) continue;
      const surfaceConnue = work.params.some((p) => p.fromLineQuantity && /^m ?(?:2|²)$/.test(p.unit) && input.params[p.key] !== undefined);
      if (slot.suggested.onlyOnMeasuredWork && !(input.mentioned.includes(work.slots[0]?.key ?? "") && surfaceConnue)) continue;
      // Le devis en parle déjà ailleurs (une sortie de toit écrite) : rien à proposer.
      if (slot.suggested.unlessWorks?.some((id) => plan.inputs.some((i) => baseOf(i.workItemId) === id))) continue;
      // Greg, 12 décembre 2026 (dictée zinc) : un seul pan dit → pas de faîtage ; une rive déjà dictée → pas de « Bandes de rive ».
      if (slot.suggested.unlessParam && input.params[slot.suggested.unlessParam.key]?.value === slot.suggested.unlessParam.value) continue;
      if (slot.suggested.unlessPiece?.some((mot) => plan.inputs.some((i) => i !== input && normalizeText(i.label ?? "").split(/[^a-z0-9]+/).includes(mot)))) continue;
      out.push({ key, label: slot.suggested.label, categorie: categorieDeSuggestion(slot.family) });
    }
  }
  // Faux couvreur D46-r16 (5 décembre 2026, réponse B de Greg) : une gouttière écrite sans descente propose les tuyaux de
  // descente en case décochée ; cochée, la descente entre au chantier avec ses questions (nombre, hauteur, Ø).
  for (const work of ref.workItems) {
    if (plan.inputs.some((i) => baseOf(i.workItemId) === work.id)) continue;
    for (const slot of work.slots) {
      const avec = slot.suggested?.avecOuvrage;
      if (!avec || !plan.inputs.some((i) => avec.includes(baseOf(i.workItemId)) && i.mentioned.length > 0)) continue;
      const key = `${work.id}/${slot.key}`;
      if (!out.some((o) => o.key === key || o.label === slot.suggested!.label)) out.push({ key, label: slot.suggested!.label, categorie: categorieDeSuggestion(slot.family) });
    }
  }
  return out;
}

/**
 * L'écran de lecture : le calcul, puis les valeurs écrites qui ne vont pas avec lui (Greg, 6 décembre 2026 : un crochet écrit
 * incohérent avec le pureau du DTU fait UNE question), pour un devis comme pour une dictée.
 */
/**
 * Une mesure sans chiffre ne s'écrit jamais (Greg, 8 décembre 2026, check UX point 12 : « Crochets d'ardoise inox de 11
 * standard, longueur cm ») : « , longueur cm », « dév. mm » tombent tant que la valeur n'est pas connue.
 */
export const sansMesureVide = (label: string) =>
  label
    .replace(/,?\s*\b(?:longueur|largeur|épaisseur|hauteur|développé|dév\.|diamètre(?: du conduit)?|Ø)\s+(?:cm|mm|m)\b(?![\d²])/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();

/**
 * L'ARTISAN MAÎTRISE SON QUANTITATIF (Greg, 13 décembre 2026) : une question qui répond déjà à son besoin (« combien de
 * feuilles pour ta cheminée ? ») en éteint une autre (la taille de la cheminée) : `ParamDef.parDefautAvec`. La donnée
 * éteinte prend sa valeur courante, dite en ⓘ sur sa ligne et modifiable ; elle n'est jamais demandée.
 */
function ecranDeLectureBrutSansDoublon(input: Parameters<typeof ecranDeLectureBrut>[0]): ReturnType<typeof ecranDeLectureBrut> {
  const brut = ecranDeLectureBrut(input);
  const answers = input.answers ?? {};
  const cles = new Set([...Object.keys(answers).filter((k) => answers[k] != null), ...brut.purchase.questions.flatMap((q) => (q.question ? [q.question.key] : []))]);
  const ajouts: Record<string, { value: string; unit: string }> = {};
  for (const w of input.ref.workItems)
    for (const p of w.params) {
      if (!p.parDefautAvec) continue;
      for (const k of cles) {
        const m = new RegExp(`^param:${p.parDefautAvec.param}(@.+)?$`).exec(k);
        if (!m) continue;
        const cible = `param:${p.key}${m[1] ?? ""}`;
        if (answers[cible] === undefined && answers[`param:${p.key}`] === undefined) ajouts[cible] = { value: p.parDefautAvec.valeur, unit: p.unit };
      }
    }
  // LA QUANTITÉ DE L'ARTISAN EST FINALE (Greg, 13 décembre 2026) : « abergement de cheminée, 3 feuilles » répond d'avance à
  // « combien de feuilles ? » ; rien d'autre ne se demande alors sur l'ouvrage (voir `parDefautAvec`).
  for (const k of cles) {
    const m = /^param:(feuilles_[a-z_]+)(@.+)?$/.exec(k);
    if (!m || answers[k] != null) continue;
    const w = input.ref.workItems.find((x) => x.params.some((p) => p.key === m[1]));
    const mots = (w?.params ?? []).flatMap((p) => p.textLabels ?? []).map((x) => normalizeText(x)).filter((x) => x.length > 3);
    for (const l of input.lecture.lignes) {
      const t = normalizeText(l.designation);
      const dite = l.quantite && /^feuilles?$/.test(normalizeText(l.unite ?? "")) ? [l.quantite, l.quantite] : null;
      const n = dite ?? /\b(\d+(?:[.,]5)?)\s*(?:demi\s+)?feuilles?\b/.exec(t);
      if (n && mots.some((x) => t.includes(x))) {
        ajouts[k] = { value: n[1]!.replace(",", "."), unit: "u" };
        const off = input.ref.workItems.flatMap((x) => x.params).find((p) => p.parDefautAvec?.param === m[1]);
        if (off && answers[`param:${off.key}${m[2] ?? ""}`] === undefined) ajouts[`param:${off.key}${m[2] ?? ""}`] = { value: off.parDefautAvec!.valeur, unit: off.unit };
        break;
      }
    }
  }
  // UN TOUR DE CHEMINÉE = 1 FEUILLE (Greg, 24 décembre 2026) : « combien de feuilles ? » ne se demande plus ; une feuille par
  // cheminée, ⓘ « Selon la taille de la cheminée, ajuste si besoin », et le + / − de la ligne. Avant : une question à boutons.
  const aPreciser: { cle: string; n: number; lignes: string[] }[] = [];
  // UNE VALEUR TECHNIQUE SE CHERCHE, UN DOUTE SE DEMANDE (Greg, 1er janvier 2027). RÈGLE CHANGÉE : avant (28 décembre 2026), l'entourage
  // de cheminée que l'artisan façonne, dit sans dimensions, restait « dimensions à préciser » sans rien demander → UNE question à
  // boutons (les cotes courantes de la fiche, « Autre », « Je ne sais pas »), pour toutes les cheminées ; « Je ne sais pas » ou
  // question passée : la valeur de la fiche (une feuille par cheminée), dite sur la ligne et modifiable. La liste n'attend jamais.
  const aDemander: { cle: string; def: ParamDef; decision: (typeof brut.purchase.questions)[number] }[] = [];
  const parDefaut: { cle: string; def: ParamDef; dire: string }[] = [];
  const laissees = new Set(questionsLaissees(answers).map((k) => k.replace(/^engine:/, "")));
  const faconnageDit = !brut.purchase.questions.some((x) => /^param:faconnage(?:@|$)/.test(x.question?.key ?? ""));
  if (input.demanderLaCommune === true) {
    for (const q of brut.purchase.questions) {
      const k = q.question?.key ?? "";
      const m = /^param:feuilles_cheminee(@.+)?$/.exec(k);
      if (!m || k in answers || ajouts[k]) continue;
      const cheminees = input.lecture.lignes.filter((l) => l.role !== "hors_quantitatif" && l.role !== "pose" && /\b(?:cheminees?|souches?|conduits?)\b/.test(normalizeText(l.designation)));
      const n = cheminees.reduce((t, l) => {
        const dit = Number(/\b(\d{1,2})\s+(?:entourages?|abergements?|tours?|cheminees?|souches?)\b/.exec(normalizeText(l.designation))?.[1] ?? NaN);
        const compte = /^(?:u|unites?|pieces?|pce|ens|ensembles?|)$/.test(normalizeText(l.unite ?? "")) ? Number(String(l.quantite ?? "").replace(",", ".")) : NaN;
        return Math.max(t, Number.isInteger(compte) && compte > 0 ? compte : dit > 0 ? dit : 1);
      }, 1);
      // « Entourage de cheminée 80 par 60 » (T23, 1er janvier 2027 : « Feuilles de zinc = 0 ») : sa taille est écrite sur la ligne, elle se calcule.
      const taille = cheminees.flatMap((l) => /(\d+(?:[.,]\d+)?\s*(?:cm|m)?\s*(?:[x×*]|sur|par)\s*\d+(?:[.,]\d+)?\s*(?:cm|m)?)(?![\p{L}\d])/iu.exec(l.designation)?.[1] ?? [])[0];
      const def = taille ? input.ref.workItems.flatMap((w) => w.params).find((p) => p.rectangle && p.parDefautAvec?.param === "feuilles_cheminee") : undefined;
      const cotes = def ? reponsesDuRectangle(def, taille!) : null;
      if (cotes) {
        for (const [cle, v] of Object.entries(cotes)) ajouts[`param:${cle}${m[1] ?? ""}`] = { value: v, unit: "m" };
        continue;
      }
      const taisees = () => {
        for (const w of input.ref.workItems) for (const p of w.params) if (p.parDefautAvec?.param === "feuilles_cheminee" && answers[`param:${p.key}${m[1] ?? ""}`] === undefined && answers[`param:${p.key}`] === undefined) ajouts[`param:${p.key}${m[1] ?? ""}`] = { value: p.parDefautAvec.valeur, unit: p.unit };
      };
      const souche = faconnageDit ? input.ref.workItems.flatMap((w) => w.params.flatMap((p) => (p.rectangle?.inconnu?.param === "feuilles_cheminee" ? [{ w, p, inconnu: p.rectangle.inconnu }] : [])))[0] : undefined;
      if (souche) {
        const cleSouche = `param:${souche.p.key}${m[1] ?? ""}`;
        const regle = Number(souche.w.constants?.[souche.inconnu.regle]?.value ?? NaN);
        if ([cleSouche, `param:${souche.p.key}`].some((c) => answers[c] === null || laissees.has(c)) && regle > 0) {
          ajouts[k] = { value: String(n * regle), unit: "u" };
          parDefaut.push({ cle: cleSouche, def: souche.p, dire: souche.inconnu.dire });
          taisees();
          continue;
        }
        aDemander.push({ cle: cleSouche, def: souche.p, decision: q });
      }
      // RÈGLE CHANGÉE (Greg, 28 décembre 2026, examen final) : avant, une feuille par cheminée → des abergements sans dimensions ne
      // se chiffrent pas : aucune feuille comptée pour eux, et la ligne « N abergements de cheminée, dimensions à préciser ».
      ajouts[k] = { value: "0", unit: "u" };
      aPreciser.push({ cle: k, n, lignes: cheminees.map((l) => l.ref) });
      for (const w of input.ref.workItems) for (const p of w.params) if (p.parDefautAvec?.param === "feuilles_cheminee" && answers[`param:${p.key}${m[1] ?? ""}`] === undefined && answers[`param:${p.key}`] === undefined) ajouts[`param:${p.key}${m[1] ?? ""}`] = { value: p.parDefautAvec.valeur, unit: p.unit };
    }
  }
  const e0 = Object.keys(ajouts).length ? ecranDeLectureBrut({ ...input, answers: { ...answers, ...ajouts } }) : brut;
  if (input.demanderLaCommune !== true) return e0;
  // Des dimensions ou un nombre de feuilles dits (réponse, ligne) : l'abergement se chiffre comme avant.
  const dimensionne = Object.keys(answers).some((k) => /^param:(?:feuilles_cheminee|largeur_cheminee|profondeur_cheminee)/.test(k) && answers[k] != null)
    || input.lecture.lignes.some((l) => /\b(?:cheminees?|souches?|abergements?)\b/.test(normalizeText(l.designation)) && (/\d\s*(?:demi )?feuilles?\b|\d\s?(?:cm|m)\b|\d\s?[x×]\s?\d/.test(normalizeText(l.designation)) || /^feuilles?$/.test(normalizeText(l.unite ?? ""))));
  if (dimensionne) return e0;
  if (parDefaut.length > 0 && aPreciser.length === 0) {
    // La valeur par défaut se dit sur la ligne des feuilles, et « Modifier » rouvre les dimensions de la souche.
    const toBuy = e0.purchase.toBuy.map((b) => {
      if (!/^feuilles\b/i.test(b.label) || !b.needIds.some((id) => /abergement/.test(id))) return b;
      const d = parDefaut[0]!;
      return { ...b, hypotheses: [...new Set([...(b.hypotheses ?? []), d.dire])], hypotheseVisible: true as const, defautsModifiables: [...(b.defautsModifiables ?? []), { texte: d.dire, cle: d.cle, choix: (d.def.choices ?? []).map((c) => ({ label: c.label, value: c.value })) }] };
    });
    return { ...e0, purchase: { ...e0.purchase, toBuy } };
  }
  const libelle = (n: number) => `${n} abergement${n > 1 ? "s" : ""} de cheminée, dimensions à préciser`;
  let fait = false;
  let toBuy = e0.purchase.toBuy.flatMap((b) => {
    if (/^feuilles\b/i.test(b.label) && b.order !== null && Number(b.order.count) === 0) return [];
    const nb = /^(\d+) pièces?$/.exec(b.quantity ?? "")?.[1];
    if (b.kind === "direct" && nb && /^abergements?\b.*\bchemin/i.test(b.label)) {
      fait = true;
      return [{ ...b, label: libelle(Number(nb)), quantity: null, order: null, avecLeNegoce: ["dimensions"] }];
    }
    return [b];
  });
  if (!fait && aPreciser.length > 0) {
    const n = aPreciser.reduce((t, x) => t + x.n, 0);
    toBuy = [...toBuy, { key: "abergements:a-preciser", label: libelle(n), quantity: null, order: null, approx: null, kind: "direct" as const, needIds: [], lineIds: aPreciser.flatMap((x) => x.lignes), state: "ready" as const, assumptionKeys: [], avecLeNegoce: ["dimensions"] }];
  }
  // La question des dimensions, une seule pour toutes les cheminées ; la ligne reste « dimensions à préciser » en attendant.
  const questions = aDemander.length === 0 || e0.purchase.questions.some((x) => x.question?.key === aDemander[0]!.cle)
    ? e0.purchase.questions
    : [...e0.purchase.questions, (({ cle, def, decision }) => ({ ...decision, key: `engine:${cle}`, title: def.question.replace(/\s*\?$/, ""), text: def.question, question: { key: cle, kind: "param" as const, text: def.question, unit: def.unit, ...(def.hint ? { hint: def.hint } : {}), ...(def.choices ? { options: def.choices } : {}), ...(def.autre ? { autre: def.autre } : {}) } }))(aDemander[0]!)];
  return { ...e0, purchase: { ...e0.purchase, toBuy, questions } };
}

export function ecranDeLecture(input: {
  ref: Referential;
  lecture: LectureDevis;
  answers?: Answers;
  preferences?: CompanyPreferences;
  options?: EngineOptions;
  extraFacts?: readonly SiteFact[];
  /** Les identifiants des lignes enregistrées (repère de lecture → identifiant), sinon les repères eux-mêmes. */
  ids?: ReadonlyMap<string, string>;
  /** Les lignes gardées telles quelles par l'artisan (« C'est bon »), corrigées par lui. */
  lines?: ReadonlyMap<string, { confirmed?: boolean; enteredByArtisan?: boolean; aLaMain?: boolean; designation?: string; quantity?: string | null; unit?: string | null }>;
  /** §47.4 : les règles « à vérifier » déjà validées par trois entreprises (vertes partout) ; absent : les règles se disent sur la ligne, sans « C'est bon ». */
  validated?: ReadonlySet<string>;
  /** §41.3 : les interdits du code (jamais de m² d'ardoises, de lot, de métal sans dimension), orange ; `false` pour un banc du calcul seul. */
  interdits?: boolean;
  /** La fiche métier qui calcule (§52, format commun) ; absent : celle du métier du référentiel. Les tests la donnent. */
  fiche?: FicheMetier;
  /**
   * Le parcours de l'appli (Greg, 30 novembre 2026) : sans adresse, la commune du chantier se demande, et la zone par défaut
   * se dit « supposée … à vérifier » ; la commune en dernier pour la livraison, l'exposition quand il le faut, et les choix de
   * l'artisan demandés (`demandee`). Absent : le calcul seul (bancs, tests du calcul), avec la règle de secours.
   */
  demanderLaCommune?: boolean;
}): EcranDeLecture {
  // PLUS AUCUNE PENTE (Greg, 25 décembre 2026), en couverture : ni lue, ni gardée, ni demandée (`sans-pente.ts`).
  if (input.ref.trade === "roofing") input = { ...input, lecture: lectureSansPente(input.lecture), answers: reponsesSansPente(input.answers ?? {}) };
  // La taille d'une fenêtre de toit répondue s'écrit sur sa ligne (Greg, 26 décembre 2026).
  if (input.ref.trade === "roofing") input = { ...input, ...avecLesTaillesRepondues(input.lecture, input.answers ?? {}, input.ids) };
  input = { ...input, answers: avecLaGeometrieDuToit(input.ref, input.lecture.lignes, input.answers ?? {}) };
  const brut = ecranDeLectureBrutSansDoublon(input);
  // Une sortie de toit s'achète en platine (ou embase) et chapeau : comptés, la ligne dite ne se commande pas en plus.
  const enPieces = brut.purchase.toBuy.some((b) => /^(?:Platine|Embase)\b.*sortie/i.test(b.label));
  const propres = brut.purchase.toBuy.filter((b) => !(enPieces && b.kind === "direct" && /^Sorties? de toit(?:,?\s+(?:zinc|Ø\s?\d+))*$/i.test(sansMesureVide(b.label)))).map((b) => ({ ...b, label: sansMesureVide(b.label) }));
  const e = propres.length !== brut.purchase.toBuy.length || propres.some((b, k) => b.label !== brut.purchase.toBuy[k]!.label) ? { ...brut, purchase: { ...brut.purchase, toBuy: propres } } : brut;
  // MOBIIZ NE VÉRIFIE PAS LE CHANTIER (Greg, 13 décembre 2026, soir) : une valeur écrite au devis (la taille des crochets)
  // n'est plus comparée au calcul du DTU (avant : « Le devis dit 11 cm, le calcul donne 14 cm. Je garde lequel ? ») ; le
  // contrôle éteint est supprimé (grand nettoyage du 13 décembre).
  return avecLesDemandesPerdues(sansPenteAffichee(sansVideEnDouble(leZincPrepatineDit(input, laMatiereDite(lesOublisAcceptes(input, lesQuestionsAbandonnees(lesCrochetsALaBoite(lesCrochetsDeLArtisan(lesPointesDuBois(input.ref.trade === "roofing" ? lesAccessoiresDeDescente(e, input.answers ?? {}, (input.ref.workItems.find((w) => w.id === "gouttiere")?.params.find((p) => p.key === "modele_gouttiere")?.choices ?? []).map((c) => ({ label: c.label, value: c.value }))) : e, input.lecture, input.answers ?? {}, suggestionsDeLaFiche(input.answers ?? {}), (input.answers ?? {})[SUGGESTIONS_KEY] !== undefined), input), input.answers ?? {}), input)), input.lecture.lignes.map((l) => l.designation)))), input), input.ref.trade);
}

/**
 * « ZINC PRÉPATINÉ » DIT, JAMAIS « ZINC NATUREL » ÉCRIT (vérificateur, 2 janvier 2027, B20). Le zinc naturel est la valeur par défaut
 * quand rien n'est dit ; « prépatiné » dit ou écrit sans sa teinte (Quartz, Anthra) reste « zinc prépatiné » sur les lignes de zinc,
 * la teinte se voit avec le négoce. Une teinte choisie ou « zinc naturel » répondu l'emporte.
 */
function leZincPrepatineDit(input: EntreeDeLEcran, e: EcranDeLecture): EcranDeLecture {
  if (input.ref.trade !== "roofing" || Object.keys(input.answers ?? {}).some((k) => /^(?:engine:)?param:aspect_zinc(?:@|$)/.test(k) && (input.answers ?? {})[k] != null)) return e;
  const dits = input.lecture.lignes.filter((l) => l.role !== "pose" && l.role !== "hors_quantitatif").map((l) => normalizeText(l.designation));
  if (!dits.some((d) => /\bzinc\b/.test(d) && /\bpre ?-?patine/.test(d)) || dits.some((d) => /\bzinc naturel\b/.test(d))) return e;
  let touche = false;
  const toBuy = e.purchase.toBuy.map((b) => {
    if (b.parLArtisan || b.edited?.length || !/\bzinc naturel\b/.test(b.label)) return b;
    touche = true;
    return { ...b, label: b.label.replace(/\bzinc naturel\b/, "zinc prépatiné") };
  });
  return touche ? { ...e, purchase: { ...e.purchase, toBuy } } : e;
}

/**
 * Un ANCIEN chantier garde sa version du référentiel (`referential_snapshot`), avec sa pente par défaut : son calcul ne change
 * pas, mais la pente ne se lit plus nulle part (Greg, 25 décembre 2026) : ni question, ni hypothèse, ni ⓘ, ni précision.
 */
function sansPenteAffichee(e: EcranDeLecture, input: EntreeDeLEcran): EcranDeLecture {
  if (input.ref.trade !== "roofing" || !input.ref.workItems.some((w) => w.params.some((p) => p.key === "pente"))) return e;
  const p = e.purchase;
  const tenues = (h: string[] | undefined) => h?.filter((x) => !parleDePente(x));
  return {
    ...e,
    questions: e.questions.filter((q) => !/^param:pente\b/.test(q.key)),
    purchase: {
      ...p,
      questions: p.questions.filter((q) => !/^param:pente\b/.test(q.question?.key ?? "")),
      assumptions: p.assumptions.filter((a) => !/^param:pente\b/.test(a.key)),
      toBuy: p.toBuy.map((b) => ({ ...b, ...(b.precision ? { precision: sansPente(b.precision) } : {}), assumptionKeys: b.assumptionKeys.filter((k) => !/^param:pente\b/.test(k)), ...(b.hypotheses ? { hypotheses: tenues(b.hypotheses)! } : {}), ...(b.hypothesesNegoce ? { hypothesesNegoce: tenues(b.hypothesesNegoce)! } : {}) })),
    },
  };
}

/** Les questions que Mobiiz a laissées de côté après trois réponses à côté (clés, en JSON) : jamais reposées dans le fil. */
export const QUESTIONS_LAISSEES = "conversation:laissees";
export function questionsLaissees(answers: Readonly<Record<string, unknown>>): string[] {
  try {
    const l = JSON.parse(String(answers[QUESTIONS_LAISSEES] ?? "[]")) as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Une ligne qui attend tout (ni quantité, ni calcul) et la même, laissée au négoce, ne font qu'une ligne (Greg, 27 décembre 2026). */
function sansVideEnDouble(e: EcranDeLecture): EcranDeLecture {
  const laisses = new Set(e.purchase.toQuote.map((q) => normalizeText(q.label)));
  const toBuy = e.purchase.toBuy.filter((b) => b.quantity !== null || !laisses.has(normalizeText(b.label)) || b.parLArtisan);
  return toBuy.length === e.purchase.toBuy.length ? e : { ...e, purchase: { ...e.purchase, toBuy } };
}
const MATIERES = /\b(zinc|pvc|alu(?:minium)?|cuivre|inox|fonte)\b/i;
/**
 * LA MATIÈRE DITE FERME LES AUTRES (Greg, 27 décembre 2026) : « gouttière en zinc » n'est plus en PVC. Les réponses d'une autre
 * matière ne se proposent pas et ne changent rien au compte.
 */
export function choixPossibles<C extends { label: string }>(choix: readonly C[], designations: readonly string[], sujet: string): C[] {
  const racines = normalizeText(sujet).split(/[^a-z0-9]+/).filter((w) => w.length > 5).map((w) => w.replace(/s$/, ""));
  const dites = new Set(designations.filter((d) => racines.some((r) => normalizeText(d).includes(r)) && !/^\s*(?:crochet|collier|coude|naissance|talon|jonction)/i.test(d)).flatMap((d) => MATIERES.exec(d)?.[1]?.toLowerCase().slice(0, 3) ?? []));
  if (dites.size !== 1) return [...choix];
  const reste = choix.filter((c) => {
    const m = MATIERES.exec(c.label)?.[1]?.toLowerCase().slice(0, 3);
    return !m || dites.has(m);
  });
  return reste.length ? reste : [...choix];
}

/** « Gouttière zinc », modèle pas dit : la matière dite reste au nom (avant : « Gouttière dév. 25 »). */
function laMatiereDite(e: EcranDeLecture, dites: readonly string[]): EcranDeLecture {
  const matieres = new Set(dites.filter((d) => /goutti[eè]re|ch[ée]neau/i.test(d)).flatMap((d) => MATIERES.exec(d)?.[1]?.toLowerCase() ?? []));
  const m = matieres.size === 1 ? [...matieres][0]! : null;
  if (!m) return e;
  let touche = false;
  const toBuy = e.purchase.toBuy.map((b) => {
    if (!/^Gouttière\b/.test(b.label) || MATIERES.test(b.label)) return b;
    touche = true;
    return { ...b, label: b.label.replace(/^Gouttière/, `Gouttière ${m === "pvc" ? "PVC" : m}`) };
  });
  return touche ? { ...e, purchase: { ...e.purchase, toBuy } } : e;
}

/**
 * UNE QUESTION ABANDONNÉE NE SE CALCULE PAS AU HASARD (Greg, 25 décembre 2026) : à la troisième réponse à côté, Mobiiz laisse la
 * question de côté ; les lignes qui en dépendent restent « à préciser », sans quantité, avec la question à régler sur la ligne.
 * RÈGLE CHANGÉE : avant, elles prenaient la valeur courante du moteur. Une réponse donnée plus tard les calcule.
 */
function lesQuestionsAbandonnees(e: EcranDeLecture, input: EntreeDeLEcran): EcranDeLecture {
  const answers = input.answers ?? {};
  const cles = questionsLaissees(answers).map((k) => k.replace(/^engine:/, "")).filter((k) => (answers[k] ?? null) === null);
  if (cles.length === 0) return e;
  const defs = input.ref.workItems.flatMap((w) => w.params);
  let touche = false;
  // CE QUI NE CHANGE PAS LE NOMBRE NE L'EFFACE PAS (Greg, 27 décembre 2026 : « sort TOUJOURS un quantitatif complet ») : la qualité
  // d'une ardoise ou le modèle d'une gouttière laissés de côté gardent leur quantité ; la ligne dit seulement ce qui reste à
  // voir avec le négoce. Le moteur est rejoué avec chaque réponse : même compte partout, la question ne règle que le nom.
  const nomDeLaCase = (k: string) => defs.find((p) => p.key === (scopedParam(k)?.name ?? k.replace(/^param:/, "")));
  const nomDeLaPrecision = (k: string) => (input.lecture.questions.find((q) => `fiche:${q.cle}` === k)?.donnee ?? k.replace(/^fiche:/, "").replace(/_/g, " ")).replace(/\s*\?.*$/, "").toLowerCase();
  const memo = new Map<string, Map<string, string>[] | null>();
  const essais = (k: string) => {
    if (!memo.has(k)) {
      const def = nomDeLaCase(k);
      // Un choix qui passe l'article à un AUTRE ouvrage (« PVC » : la gouttière PVC a sa propre fiche) ne se compare pas : sans
      // réponse, l'article reste celui de son ouvrage (passe du 31 décembre 2026, E02 : « Gouttière · 34 m » au lieu de 10 longueurs).
      const choix = choixPossibles(def?.choices ?? [], input.lecture.lignes.map((l) => l.designation), def?.label ?? "").filter((c) => c.value !== def?.basculeVers?.valeur);
      memo.set(k, choix.length < 2 || choix.length > 6 ? null : choix.map((c) => new Map(ecranDeLectureBrutSansDoublon({ ...input, answers: { ...answers, [k]: { value: c.value, unit: def!.unit } } }).purchase.toBuy.flatMap((b) => b.needIds.map((id) => [id, `${b.order?.count ?? "?"}`] as const)))));
    }
    return memo.get(k)!;
  };
  const sansEffet = (k: string, b: PurchaseItem) => {
    // Une précision demandée par la lecture (« traitement des liteaux ») n'entre dans aucun calcul : le compte reste.
    if (k.startsWith("fiche:")) return b.order !== null;
    const l = essais(k);
    return !!l && b.order !== null && b.needIds.length > 0 && l.every((m) => b.needIds.every((id) => m.get(id) === b.order!.count));
  };
  const toBuy = e.purchase.toBuy.map((b) => {
    if (b.quantity === null || b.parLArtisan || b.kind === "direct") return b;
    const siennes = cles.filter((k) => {
      const nom = scopedParam(k)?.name ?? k.replace(/^param:/, "");
      return (b.waitsOn ?? []).includes(k) || b.assumptionKeys.some((a) => a === k || a === `param:${nom}`) || (b.rules ?? []).some((r) => new RegExp(`/(?:inconnu|defaut):${nom}$`).test(r.key));
    });
    if (siennes.length === 0) return b;
    // La précision reste à portée de main sur la ligne (sa question et ses boutons), compte gardé.
    if (b.order !== null && siennes.every((k) => k.startsWith("fiche:"))) return { ...b, avecLeNegoce: siennes.map(nomDeLaPrecision) };
    if (siennes.every((k) => sansEffet(k, b))) {
      const waitsOn = (b.waitsOn ?? []).filter((k) => !siennes.includes(k));
      const { waitsOn: _w, asks: _q, ...reste } = b;
      const asks = (b.asks ?? []).filter((a) => !siennes.includes(a.key));
      return { ...reste, ...(waitsOn.length ? { waitsOn } : { state: b.toConfirm?.length ? b.state : ("ready" as const) }), ...(asks.length ? { asks } : {}), avecLeNegoce: siennes.map((k) => nomDeLaCase(k)?.label.toLowerCase() ?? nomDeLaPrecision(k)) };
    }
    touche = true;
    const { approx: _a, postes: _p, rules: _r, hypotheses: _h, hypotheseVisible: _v, toConfirm: _t, ...reste } = b;
    const asks = siennes.flatMap((k) => {
      const def = defs.find((p) => p.key === (scopedParam(k)?.name ?? k.replace(/^param:/, "")));
      return def ? [{ key: k, text: def.question.replace(/\s*\?$/, ""), unit: def.unit, options: (def.choices ?? []).map((c) => ({ label: c.label, value: c.value })) }] : [];
    });
    return { ...reste, quantity: null, order: null, approx: null, state: "to_confirm" as const, waitsOn: [...new Set([...(b.waitsOn ?? []), ...siennes])], ...(asks.length ? { asks: [...(b.asks ?? []).filter((x) => !siennes.includes(x.key)), ...asks] } : {}) };
  });
  // L'OUVRAGE QUE LE MOTEUR NE PEUT PAS COMPTER SANS CETTE CASE (le modèle de la tuile, bobine ou bacs) part quand même, avec les
  // mots de l'artisan et sa surface : « à préciser avec ton négoce » (Greg, 27 décembre 2026 ; avant : une ligne vide).
  const enAttente = toBuy.filter((b) => b.quantity === null && (b.waitsOn ?? []).length > 0 && b.waitsOn!.every((k) => cles.includes(k)) && b.lineIds.length > 0);
  const mesurees = new Map<string, PurchaseView["toQuote"][number]>();
  for (const b of enAttente) {
    const l = e.lignes.find((x) => b.lineIds.includes(x.id) && x.quantity);
    if (l && !mesurees.has(l.id)) mesurees.set(l.id, { key: b.key, label: l.designation.charAt(0).toUpperCase() + l.designation.slice(1), measure: `${l.quantity} ${l.unit ?? ""}`.trim(), reason: AVEC_LE_NEGOCE, manque: b.waitsOn![0]!, lineIds: [l.id] });
  }
  if (mesurees.size === 0 && toBuy.every((b, i) => b === e.purchase.toBuy[i])) return e;
  const partis = new Set(enAttente.filter((b) => b.lineIds.some((id) => mesurees.has(id))).map((b) => b.key));
  return { ...e, purchase: { ...e.purchase, toBuy: toBuy.filter((b) => !partis.has(b.key)), toQuote: [...e.purchase.toQuote.filter((q) => !q.lineIds.some((id) => mesurees.has(id))), ...mesurees.values()], ...(touche ? { canValidate: false } : {}) } };
}
export const AVEC_LE_NEGOCE = "À préciser avec ton négoce";

/**
 * UN OUBLI ACCEPTÉ EST DANS LA LISTE (Greg, 27 décembre 2026 : « suggestions acceptées, seulement énoncées, pas ajoutées »). La
 * cause : une case cochée dont il manque une longueur (les tuiles de rive) ne donnait ni ligne, ni question. Elle a maintenant
 * toujours sa ligne : comptée, sinon « à préciser avec ton négoce ». Les mots de l'artisan (« à rabat ») y restent.
 */
export const MOTS_DES_OUBLIS = "conversation:mots";
function lesOublisAcceptes(input: EntreeDeLEcran, e: EcranDeLecture): EcranDeLecture {
  const answers = input.answers ?? {};
  const cles = [...suggestionsDeLaFiche(answers)];
  if (cles.length === 0) return e;
  let dits: Record<string, string> = {};
  try {
    dits = JSON.parse(String(answers[MOTS_DES_OUBLIS] ?? "{}")) as Record<string, string>;
  } catch {
    dits = {};
  }
  const besoins = new Map(e.view.items.flatMap((i) => (i.kind === "need" && i.need ? [[i.id, `${baseOf((i.need as unknown as { workItemId: string }).workItemId)}/${i.need.slot}`] as const] : [])));
  const slotDe = (id: string) => besoins.get(id) ?? "";
  // Un oubli peut donner deux articles (les tuiles de rive : gauches et droites) : `rive` compte pour `rive_gauche`.
  const couvre = (cle: string, slot: string) => slot === cle || slot.startsWith(`${cle}_`);
  const racines = (t: string) => normalizeText(t).split(/[^a-z0-9]+/).filter((w) => w.length > 3).map((w) => w.replace(/[sx]$/, ""));
  let toBuy = e.purchase.toBuy.map((b) => {
    const cle = Object.keys(dits).find((k) => b.needIds.some((id) => couvre(k, slotDe(id))));
    if (!cle) return b;
    const deja = new Set(racines(b.label));
    const plus = dits[cle]!.split(/\s+/).filter((m) => m.length > 0 && !deja.has(racines(m)[0] ?? "")).join(" ").replace(/^(?:de|en|pour)$/i, "").trim();
    return plus && racines(plus).length ? { ...b, label: `${b.label} ${plus}` } : b;
  });
  const retires = new Set(Object.keys(answers).filter((k) => k.startsWith("retire:")).map((k) => k.slice(7)));
  const enQuestion = e.purchase.questions.some((q) => q.question);
  for (const cle of cles) {
    if (retires.has(`oubli:${cle}`) || toBuy.some((b) => b.needIds.some((id) => couvre(cle, slotDe(id)))) || e.plan.inputs.some((i) => i.mentioned.some((m) => couvre(cle, `${baseOf(i.workItemId)}/${m}`)) && e.plan.lines.some((l) => l.status === "planned" && l.workItemId === i.workItemId && l.slot && couvre(cle, `${baseOf(i.workItemId)}/${l.slot}`)))) continue;
    const [ouvrage, emplacement] = cle.split("/");
    // Une case d'un ouvrage qui n'est pas au chantier n'ajoute rien, sauf dite par l'artisan dans la conversation.
    if (!e.plan.inputs.some((i) => baseOf(i.workItemId) === ouvrage) && answers["conversation:posees"] === undefined && !suggestionsChoisies(answers[SUGGESTIONS_DITES]).has(cle)) continue;
    const slot = input.ref.workItems.find((w) => w.id === ouvrage)?.slots.find((x) => x.key === emplacement);
    if (!slot) continue;
    const label = `${(slot.suggested?.label ?? slot.label).replace(/\s*\(.*$/, "").replace(/,.*$/, "")}${dits[cle] ? ` ${dits[cle]}` : ""}`;
    if (toBuy.some((b) => racines(b.label).join(" ").startsWith(racines(label).join(" ")))) continue;
    // Déjà dans la liste, en attente du modèle (« Tuiles de rive gauches », « droites ») : pas une ligne « Tuiles de rive » de plus.
    if (e.purchase.toQuote.some((q) => q.key.startsWith("need:") && /dépend du modèle/.test(q.reason ?? "") && racines(label).every((r) => racines(q.label).includes(r)))) continue;
    toBuy = [...toBuy, { key: `oubli:${cle}`, label, quantity: null, order: null, approx: null, kind: "computed", needIds: [], lineIds: [], state: enQuestion ? "ready" : "to_confirm", assumptionKeys: [], avecLeNegoce: ["quantité"] }];
  }
  // SA LIGNE SE VOIT (recette du 1er janvier 2027, B1) : avant, un oubli accepté sans quantité était dans les articles mais dans
  // aucune ligne de l'écran : l'artisan ne le voyait pas dans sa liste, et l'envoi était refusé sans dire pourquoi. Maintenant il
  // a sa ligne « à préciser » : un point à régler, qui ne part pas tant qu'il n'a pas sa quantité ; le reste part.
  const vus = new Set(e.purchase.screen.groups.flatMap((g) => g.rows.map((r) => r.itemKey)));
  const nouvelles = toBuy.filter((b) => b.key.startsWith("oubli:") && b.quantity === null && !vus.has(b.key)).map((b) => ({ key: `item:${b.key}`, status: "check" as const, itemKey: b.key, reason: AVEC_LE_NEGOCE, lineIds: b.lineIds }));
  if (nouvelles.length === 0 || e.purchase.screen.groups.length === 0) return { ...e, purchase: { ...e.purchase, toBuy } };
  const groups = e.purchase.screen.groups.map((g, i, tous) => (i === tous.length - 1 ? { ...g, rows: [...g.rows, ...nouvelles] } : g));
  const rows = groups.flatMap((g) => g.rows);
  return { ...e, purchase: { ...e.purchase, toBuy, screen: { ...e.purchase.screen, groups, total: rows.length, toCheck: rows.filter((r) => r.status === "check").length } } };
}

type EntreeDeLEcran = Parameters<typeof ecranDeLecture>[0];
const estCrochetDArdoise = (label: string) => /^crochets?\b/i.test(label) && !/goutti|tuile|fa[iî]ti|antivent|crampon|cosinus|ar[êe]ti|bardeau|[ée]chelle|s[ée]curit/i.test(label);
/** Deux crochets de gouttière, ou deux crochets d'ardoise du même type (un type non dit vaut pour les deux). */
function memeCrochet(ajoute: string, calcule: string): boolean {
  const goutt = (t: string) => /^crochets?\b/i.test(t) && /goutti/i.test(t);
  if (goutt(ajoute) || goutt(calcule)) return goutt(ajoute) && goutt(calcule);
  if (!estCrochetDArdoise(ajoute) || !estCrochetDArdoise(calcule)) return false;
  const type = (t: string) => (/agraf/i.test(t) ? "agrafe" : /pointe/i.test(t) ? "pointe" : null);
  return !type(ajoute) || !type(calcule) || type(ajoute) === type(calcule);
}

/**
 * DES CROCHETS AJOUTÉS À LA MAIN (Greg, 24 décembre 2026) : le même article que le calcul → la quantité de l'artisan remplace
 * le calcul (elle est finale) ; un article différent (« crochets cosinus ») s'ajoute.
 */
function lesCrochetsDeLArtisan(e: EcranDeLecture, input: EntreeDeLEcran): EcranDeLecture {
  const aLaMain = new Set([...(input.lines ?? new Map()).entries()].filter(([, l]) => l.aLaMain).map(([id]) => id));
  const siens = e.purchase.toBuy.filter((b) => b.quantity !== null && /^crochets?\b/i.test(b.label) && (b.parLArtisan || b.lineIds.some((id) => aLaMain.has(id))));
  if (siens.length === 0) return e;
  const remplacees = new Set(e.purchase.toBuy.filter((b) => b.kind === "computed" && !siens.includes(b) && siens.some((x) => memeCrochet(x.label, b.label))).map((b) => b.key));
  return remplacees.size ? { ...e, purchase: sansLesArticles(e.purchase, remplacees) } : e;
}

/** La liste sans ces articles, partout où ils se lisent (articles, groupes, lignes de l'écran). */
function sansLesArticles(p: PurchaseView, cles: ReadonlySet<string>): PurchaseView {
  const groupes = p.screen.groups.map((g) => ({ ...g, rows: g.rows.filter((r) => !r.itemKey || !cles.has(r.itemKey)) }));
  const rows = groupes.flatMap((g) => g.rows);
  return {
    ...p,
    toBuy: p.toBuy.filter((b) => !cles.has(b.key)),
    groups: p.groups.map((g) => ({ ...g, itemKeys: g.itemKeys.filter((k) => !cles.has(k)) })),
    screen: { ...p.screen, groups: groupes, total: rows.length, toCheck: rows.filter((r) => r.status === "check").length },
  };
}

/**
 * LES CROCHETS D'ARDOISE À LA BOÎTE (Greg, 24 décembre 2026 : « on commande toujours au conditionnement de vente, donc 1 boîte
 * de 500, avec "18 nécessaires" affiché sous la ligne »). Avant : une réparation partait en « 18 crochets ». Une quantité que
 * l'artisan a écrite ou corrigée lui-même sur la ligne reste la sienne.
 */
function lesCrochetsALaBoite(e: EcranDeLecture, answers: Answers): EcranDeLecture {
  const BOITE = 500;
  const toBuy = e.purchase.toBuy.map((b) => {
    const n = Number(b.order?.count ?? NaN);
    if (b.parLArtisan || b.edited?.includes("quantity") || !estCrochetDArdoise(b.label) || !(n > 0) || !/^(?:u|unit[ée]s?|pi[èe]ces?|crochets?)$/i.test(b.order!.unit)) return b;
    const boites = Math.ceil(n / BOITE);
    const unit = boites > 1 ? "boîtes de 500" : "boîte de 500";
    return { ...b, quantity: `${boites} ${unit}`, order: { count: String(boites), unit }, approx: null, hypotheses: [`${n} nécessaires`, ...(b.hypotheses ?? [])], hypotheseVisible: true as const };
  });
  return toBuy.every((b, i) => b === e.purchase.toBuy[i]) ? e : { ...e, purchase: { ...e.purchase, toBuy } };
}

/**
 * LES CÔTÉS D'UNE GOUTTIÈRE ZINC ÉCRITS AU DEVIS (Greg, 24 décembre 2026 : une longueur de chute par côté) : une ligne mesurée
 * par côté, « sur les deux côtés, 24 ml », « (2 longueurs de 8 m) » (plus longues qu'une barre de 4 m : des côtés).
 */
function lesCotesDeGouttiereDuDevis(plan: QuotePlan, lecture: LectureDevis, answers: Answers): void {
  if (Object.keys(answers).some((k) => /^param:nb_lignes(@|$)/.test(k))) return;
  for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === "gouttiere" && !x.params.nb_lignes)) {
    const refs = plan.lines.filter((x) => x.status === "planned" && x.workItemId === i.workItemId).map((x) => x.ref);
    const lignes = lecture.lignes.filter((l) => /\bgouttiere/.test(normalizeText(l.designation)) && refs.some((r) => r === l.ref || r.startsWith(`${l.ref}.`)));
    const pose = (n: string, preuve: string) => { i.params.nb_lignes = { value: n, unit: "u", origin: "devis", evidence: preuve }; };
    const mesures = lignes.filter((l) => /^goutt/.test(normalizeText(l.designation)) && /^(?:ml|m)$/i.test((l.unite ?? "").trim())).map((l) => Number(String(l.quantite).replace(",", "."))).filter((x) => x > 0);
    if (mesures.length > 1) {
      pose(String(mesures.length), `${mesures.length} lignes de gouttière au devis`);
      if (mesures.length === 2 && mesures[0] !== mesures[1]) i.params.premier_cote_gouttiere = { value: String(mesures[0]), unit: "m", origin: "devis", evidence: "Premier côté" };
      continue;
    }
    const texte = lignes.map((l) => normalizeText(l.designation)).join(" ; ");
    const longues = /\b([2-4]) longueurs? de (\d+(?:[.,]\d+)?) ?m\b/.exec(texte);
    if (longues && Number(longues[2]!.replace(",", ".")) > 4) pose(longues[1]!, longues[0]);
    else if (/\b(?:chaque|deux|2) (?:cotes?|facades?|longs? pans?)\b/.test(texte)) pose("2", "Gouttière sur deux côtés");
  }
}

/**
 * LES DAUPHINS SE RETIRENT DES TUBES (Greg, 24 décembre 2026) : « dauphin fonte de 1 m : retiré de la longueur des tubes de la
 * descente concernée ». Leur nombre : écrit sur leur ligne, sinon un par descente ; leur longueur : 1 m, ou celle qui est écrite.
 */
function lesDauphinsRetires(plan: QuotePlan, lecture: LectureDevis, answers: Answers): void {
  for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === "descente")) {
    const lu = (k: string) => {
      const a = answers[scopedKey(k, i.workItemId)] ?? answers[`param:${k}`];
      return Number(String((a && typeof a === "object" ? a.value : a) ?? i.params[k]?.value ?? "").replace(",", "."));
    };
    const lignes = lecture.lignes.filter((l) => l.role !== "hors_quantitatif" && l.role !== "pose" && /\bdauphins?\b/.test(normalizeText(l.designation)) && !/\b(?:sans|pas de|aucun) dauphins?\b/.test(normalizeText(l.designation)));
    if (lignes.length === 0 && !i.mentioned.includes("dauphin") && lu("dauphin") !== 1) continue;
    const seule = lignes.find((l) => /^(?:\d+ )?dauphins?\b/.test(normalizeText(l.designation)) && Number(String(l.quantite ?? "").replace(",", ".")) > 0);
    const nombre = seule ? Number(String(seule.quantite).replace(",", ".")) : lu("nb_descentes");
    const longueur = Number((/\bdauphins?\b[^\d]*(\d(?:[.,]\d+)?)\s*m\b/i.exec(seule?.designation ?? "")?.[1] ?? "1").replace(",", "."));
    const enMetres = lecture.lignes.filter((l) => l.fournitures.some((f) => f.ouvrage === "descente" && f.emplacement === "tube") && /^(?:ml|m)$/i.test((l.unite ?? "").trim())).reduce((t, l) => t + Number(String(l.quantite ?? "0").replace(",", ".")), 0);
    const total = lu("nb_descentes") * lu("hauteur_descente") || enMetres;
    const retire = nombre * longueur;
    if (!(retire > 0) || !(total > retire)) continue;
    i.params.longueur_dauphins = { value: String(retire), unit: "m", origin: "artisan", evidence: `${nombre} dauphin${nombre > 1 ? "s" : ""} de ${String(longueur).replace(".", ",")} m` };
  }
}

/**
 * LES TROIS ÉCRANS À PARTIR DE LA LECTURE : le calcul (ratios et conversions, §51.3), puis la liste dans l'ordre du devis,
 * chaque fourniture sous le nom que le modèle lui donne, orange quand elle attend une réponse ou une précision du
 * fournisseur ; les questions sont celles du modèle, et seulement elles (§51.2, §51.5).
 */
function ecranDeLectureBrut(input: {
  ref: Referential;
  lecture: LectureDevis;
  answers?: Answers;
  preferences?: CompanyPreferences;
  options?: EngineOptions;
  extraFacts?: readonly SiteFact[];
  /** Les identifiants des lignes enregistrées (repère de lecture → identifiant), sinon les repères eux-mêmes. */
  ids?: ReadonlyMap<string, string>;
  /** Les lignes gardées telles quelles par l'artisan (« C'est bon »), corrigées par lui. */
  lines?: ReadonlyMap<string, { confirmed?: boolean; enteredByArtisan?: boolean; aLaMain?: boolean; designation?: string; quantity?: string | null; unit?: string | null }>;
  /** §47.4 : les règles « à vérifier » déjà validées par trois entreprises (vertes partout) ; absent : les règles se disent sur la ligne, sans « C'est bon ». */
  validated?: ReadonlySet<string>;
  /** §41.3 : les interdits du code (jamais de m² d'ardoises, de lot, de métal sans dimension), orange ; `false` pour un banc du calcul seul. */
  interdits?: boolean;
  /** La fiche métier qui calcule (§52, format commun) ; absent : celle du métier du référentiel. Les tests la donnent. */
  fiche?: FicheMetier;
  /**
   * Le parcours de l'appli (Greg, 30 novembre 2026) : sans adresse, la commune du chantier se demande, et la zone par défaut
   * se dit « supposée … à vérifier » ; la commune en dernier pour la livraison, l'exposition quand il le faut, et les choix de
   * l'artisan demandés (`demandee`). Absent : le calcul seul (bancs, tests du calcul), avec la règle de secours.
   */
  demanderLaCommune?: boolean;
}): EcranDeLecture {
  // Greg, 20 novembre 2026 : le même devis donne toujours la même liste et les mêmes questions ; l'ouvrage, les articles et
  // les données d'une ligne sont décidés par le code d'après la fiche du métier, les questions par le calcul.
  const { ref } = input;
  // Greg, 22 novembre 2026 : le devis remis au propre (fautes d'orthographe) avant tout calcul ; les doutes sont des questions.
  // AJOUT À LA MAIN (Greg, 13 décembre 2026) : les lignes écrites par l'artisan sortent du rangement (remise au propre,
  // code, lexique, feuilles) et reviennent telles qu'écrites, à la suite.
  // UN MOT INCONNU (Greg, 13 décembre 2026, point 11) : la réponse à « « … » : c'est quoi ? » (ce chantier, ou l'habitude de
  // l'entreprise) s'applique avant tout : « retirer » l'enlève, « garder » la fait partir telle quelle, un autre mot la remplace.
  const motDit = (l: LectureLigne) => {
    if (!l.dite || l.alaMain) return undefined;
    const k = cleDuMotInconnu(l.designation);
    // Un ouvrage dit sans sa matière (« toit ») se demande à chaque chantier : jamais l'habitude de l'entreprise.
    // RÈGLE CHANGÉE (test réel de Greg, 26 décembre 2026) : une réponse sur un MOT DU MÉTIER (« pattes », « habillage ») vaut pour
    // ce chantier seulement, et « enlever » n'est jamais une habitude : avant, « Retirer » touché une fois faisait disparaître
    // les pattes de tous les chantiers suivants sans rien dire.
    const texteDe = (x: unknown) => (x && typeof x === "object" && "value" in x ? (x as { value: unknown }).value : x);
    const duChantier = texteDe(input.answers?.[k]);
    const habitude = ouvrageVagueDit(ref.trade, l.designation) || estUnMotDuMetier(ref.trade, l.designation) ? undefined : texteDe(input.preferences?.params?.[k]);
    const v = duChantier ?? (habitude === "retirer" ? undefined : habitude);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const selonLaReponse = (l: LectureLigne, tour = 0): LectureLigne[] => {
    // « Tu as demandé « X », je ne le retrouve pas » → « Ajoute-le » (26 décembre 2026) : la ligne part avec ses mots.
    if (texteDuChoix(input.answers?.[`${CLE_DEMANDE_PERDUE}${l.ref}`]) === "ajouter") return [{ ...l, alaMain: true as const, fournitures: [{ nom: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] }];
    const v = motDit(l);
    if (!v || tour > 2) return [l];
    if (v === "retirer") return [];
    if (v === "garder") return [{ ...l, alaMain: true as const, fournitures: [{ nom: l.designation, quantite: l.quantite, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] }];
    // L'ouvrage choisi à la question du métier (« Ton toit, tu le refais en quoi ? ») est lu comme s'il avait été dit.
    if (ouvrageVagueDit(ref.trade, l.designation)) {
      // Comme une ligne dite : un ouvrage mesuré dit sans sa mesure prend son unité (le moteur demande alors la mesure).
      const mesure = ouvrageNomme(ref, v)?.params.find((x) => x.fromLineQuantity && /^(?:m|m2)$/.test(x.unit));
      const unite = l.unite ?? (mesure ? (mesure.unit === "m2" ? "m²" : "ml") : null);
      return [{ ...l, designation: v, unite, fournitures: [{ nom: v, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] }];
    }
    // « Combien de noquets ? » : « 12 » est la quantité de l'article, qui garde ses mots.
    const article = articleDuMetier(ref.trade, l.designation);
    const compte = article ? /^(\d+(?:[.,]\d+)?)\s*(?:u|ml?|m²|m2|m[eè]tres?|pi[eè]ces?)?$/iu.exec(v) : null;
    if (article && compte) {
      const quantite = compte[1]!.replace(",", ".");
      return [{ ...l, quantite, unite: article.unite, fournitures: [{ nom: l.designation, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] }];
    }
    // Un bouton (« Crochets de gouttière ») remplace les mots ; ces nouveaux mots peuvent avoir leur propre réponse.
    const neuve: LectureLigne = { ...l, designation: v, fournitures: [{ nom: v, quantite: null, unite: null, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] };
    return selonLaReponse(neuve, tour + 1);
  };
  const lignesRepondues = input.lecture.lignes.flatMap((l) => selonLaReponse(l));
  // LES MOTS DU MÉTIER, D'ABORD GRÂCE AU CHANTIER (test réel de Greg, 26 décembre 2026, `mots-du-metier.ts`).
  const parLesMots = lesMotsDuMetier(ref, lignesRepondues, (input.answers ?? {}) as Readonly<Record<string, EngineAnswer>>, cleDuMotInconnu);
  const lignesDites = parLesMots.lignes;
  // LA QUESTION DE FIN DE GUIDAGE (Greg, 24 décembre 2026) : « Zinc » ou « PVC » à « Les gouttières et descentes ? » vaut ses
  // lignes dites (données du métier), à la suite ; « Rien à prévoir » n'ajoute rien.
  for (const fin of questionsDeFinDuMetier(ref.trade)) {
    const brut = input.answers?.[`${MOT_INCONNU_KEY}${fin.cle}`];
    const v = brut && typeof brut === "object" && "value" in (brut as object) ? (brut as { value: unknown }).value : brut;
    const choix = typeof v === "string" ? fin.choix.find((c) => c.valeur === v.trim() || c.label.toLowerCase() === v.trim().toLowerCase()) : undefined;
    for (const [i, l] of (choix?.lignes ?? []).entries()) {
      // Dite depuis (une photo, un devis, une phrase : « gouttière zinc demi-ronde, 12 m »), la ligne du guidage s'efface : la
      // vraie ligne la remplace, jamais deux (banc du 25 décembre 2026, A09).
      const nom = normalizeText(l.designation).split(/\s+/)[0]!.slice(0, 6);
      if (input.lecture.lignes.some((x) => normalizeText(x.designation).split(/\s+/).some((m) => m.startsWith(nom)))) continue;
      lignesDites.push({ ref: `guide:${fin.cle.replace(/\s+/g, "-")}:${i + 1}`, dite: true, role: "fourniture_et_pose", designation: l.designation, quantite: null, unite: l.unite, fournitures: [{ nom: l.designation, quantite: null, unite: l.unite, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: null }] });
    }
  }
  const lectureDite = lignesDites.length === input.lecture.lignes.length && lignesDites.every((l, i) => l === input.lecture.lignes[i]) ? input.lecture : { ...input.lecture, lignes: lignesDites };
  const aLaMain = lectureDite.lignes.filter((l) => l.alaMain);
  const lue = aLaMain.length ? { ...lectureDite, lignes: lectureDite.lignes.filter((l) => !l.alaMain) } : lectureDite;
  const auPropre = devisAuPropre(ref, lue, input.answers ?? {});
  // LE LEXIQUE DU MÉTIER (Greg, 12 décembre 2026) : la même résolution par poste pour la dictée et le devis, avant le
  // rangement par le code (`leLexiqueSurLesLignes`) : un mot d'atelier avec un indice est appliqué (ⓘ), sans indice demandé.
  const auLexique = leLexiqueSurLesLignes(ref, lectureParLeCode(ref, auPropre.lecture), input.answers ?? {});
  // Un article que le lexique vient de ranger (« Jambon zinc 80 » : la descente) garde ce que sa ligne écrit : la matière ne se
  // redemande pas (S03, 24 décembre 2026).
  const parLeLexique = { ...auLexique, lecture: { ...auLexique.lecture, lignes: auLexique.lecture.lignes.map((l) => motsJamaisDemandes(ref, l)) } };
  const rangee = lesFeuillesDites(ref, parLeLexique.lecture);
  const lecture = aLaMain.length ? { ...rangee, lignes: [...rangee.lignes, ...aLaMain] } : rangee;
  const answers = input.answers ?? {};
  const lignes = lignesDeLecture(lecture, input.ids).map((l) => {
    const edited = input.lines?.get(l.id);
    const ligne = edited?.designation !== undefined ? { ...l, designation: edited.designation, quantity: edited.quantity ?? null, unit: edited.unit ?? null } : l;
    // Temps deux (§51.6) : l'unité répondue d'une ligne qui n'en avait pas (« unite:<ligne> ») devient la sienne.
    const unite = answers[`${UNITE_KEY}${l.id}`];
    if (typeof unite !== "string" || !unite.trim() || !ligne.fourniture || ligne.fourniture.unite) return ligne;
    return { ...ligne, unit: ligne.unit ?? unite.trim(), fourniture: { ...ligne.fourniture, unite: unite.trim() } };
  });
  // TEMPS TROIS, électricité (référentiel électricité §3, directive du fondateur, 2026-10-12) : une ligne de POINT (le
  // modèle nomme le point dans « ouvrage ») ne part pas telle qu'écrite ; le code la convertit en ce qu'elle contient et
  // additionne sur tout le devis (« Prises 9 + 9 + 6 : une ligne 24 »). Ces lignes sortent du calcul générique.
  // §52, FORMAT COMMUN (mission du fondateur, 2026-10-19) : un métier calculé par sa fiche suit le même chemin : une ligne
  // qui nomme un ouvrage de la fiche se convertit par ses ratios et ses conditionnements, additionnée sur le devis.
  const fiche = input.fiche ?? (ref.workItems.length === 0 ? ficheDeCalcul(ref.trade) : null);
  const ouvragesFiche = new Set((fiche?.ouvrages ?? []).map((o) => o.id));
  const estPoint = (l: (typeof lignes)[number]) => (fiche ? ouvragesFiche.has(l.fourniture?.ouvrage ?? "") : ref.trade === "electrical" && !!pointElectrique(l.fourniture?.ouvrage));
  const pointIds = new Set(lignes.filter((l) => estPoint(l) && nombre(l.fourniture?.quantite ?? l.quantity) !== null).map((l) => l.id));
  const generiques = () => lignes.filter((l) => !pointIds.has(l.id));
  const lignesPoint = lignes.filter((l) => pointIds.has(l.id));
  const tous: ArticleElectrique[] = fiche
    ? fournituresDeFiche(
        fiche,
        lignesPoint.map((l) => ({ id: l.id, ref: l.ligne.ref, ouvrage: l.fourniture!.ouvrage!, quantite: nombre(l.fourniture!.quantite ?? l.quantity)!, attend: l.fourniture!.attend, donnees: l.fourniture!.donnees ?? {} })),
        answers,
      )
    : fournituresElectriques(lignesPoint.map((l) => ({ id: l.id, ref: l.ligne.ref, point: pointElectrique(l.fourniture!.ouvrage)!, quantite: nombre(l.fourniture!.quantite ?? l.quantity)!, attend: l.fourniture!.attend })));
  // §52 et règle numéro un (§49.1 point 4) : un consommable de pose de la fiche ne sort que sur le « oui » à LA question
  // consommables (ou l'habitude de l'entreprise) ; sans réponse, la question se pose ; sur « non », rien.
  const consoBrut = answers[`param:${CONSUMABLES_KEY}`] ?? input.preferences?.params?.[CONSUMABLES_KEY];
  const conso = consoBrut === undefined || consoBrut === null ? null : typeof consoBrut === "string" ? consoBrut : String((consoBrut as { value: unknown }).value);
  const estConso = (a: ArticleElectrique) => "consommable" in a && (a as ArticleFiche).consommable;
  // La question se pose avec les autres, d'un coup (§48.3) : dès qu'un ouvrage écrit PEUT donner un consommable, même
  // derrière une condition encore ouverte.
  const consoDeLaFiche = new Set((fiche?.conditionnements ?? []).filter((c) => c.consommable).map((c) => c.fourniture));
  const consoEnAttente = conso === null && (tous.some(estConso) || (fiche !== null && lignesPoint.some((l) => fiche.ratios.some((r) => r.ouvrage === l.fourniture?.ouvrage && consoDeLaFiche.has(r.fourniture)))));
  const points = tous.filter((a) => !estConso(a) || Number(conso) >= 1);
  // La commune dite (réponse, devis ou dictée) donne la zone quand l'adresse du chantier ne l'a pas donnée.
  // RÈGLE CHANGÉE (Greg, 30 novembre 2026, le soir) : la commune ne sert qu'à la LIVRAISON, jamais à la zone ; l'adresse du
  // chantier garde ses faits (zone par commune, décision du 19 novembre).
  // La zone que le serveur tire de la commune de l'adresse (« Zone 3, d'après Brest », Greg, 9 décembre 2026) : une zone
  // déduite, dite par une ⓘ ; elle ne tranche jamais l'exposition, qui reste une question.
  const zoneDApresLAdresse = (input.extraFacts ?? []).find((f) => f.key === "zone" && /^Zone \d, d'après /.test(f.evidence)) ?? null;
  const zoneParLAdresse = (input.extraFacts ?? []).some((f) => f.key === "zone" && f !== zoneDApresLAdresse);
  // L'adresse du chantier dite à l'assistant de la liste (« chantier:adresse ») la donne aussi : jamais redemandée.
  const communeConnue = zoneParLAdresse || zoneDApresLAdresse !== null || typeof answers[COMMUNE_KEY] === "string" || (typeof answers["chantier:adresse"] === "string" && answers["chantier:adresse"].trim() !== "") || communeDansLaLecture(lecture) !== null;
  // L'exposition répondue (ou « Je ne sais pas ») : ses faits passent avant tout le reste.
  // Tant que la question n'a pas de réponse (Greg, 30 novembre 2026 : « jamais devinée ») : la liste montrée en attendant se
  // calcule avec la valeur la plus prudente, comme « Je ne sais pas » (zone 3, site exposé), « À vérifier » ; jamais avec un
  // défaut moins prudent. Elle ne part pas avant la réponse. Seulement en couverture, et seulement quand ni l'adresse ni une
  // réponse sur la zone ne la donnent (un devis qui l'écrit passe devant : ses données l'emportent sur les faits du lieu).
  const expositionEnAttente =
    ref.trade === "roofing" &&
    input.demanderLaCommune === true &&
    answers[EXPOSITION_KEY] === undefined &&
    !(input.extraFacts ?? []).some((f) => f.key === "zone" && !/^Zone \d, d'après /.test(f.evidence)) &&
    !["param:zone", "param:situation", "param:region_ardoise"].some((k) => answers[k] !== undefined && answers[k] !== null);
  // LA ZONE VIENT DE LA COMMUNE (Greg, 9 décembre 2026) : ⓘ « Zone 2, d'après Paimpol » ; commune inconnue ou hors de la
  // carte : la valeur prudente (zone 3), dite et modifiable, tant que la commune n'est pas dite.
  const zoneDeLaCommuneConnue = zoneParLAdresse || ref.trade !== "roofing" ? null : (zoneDApresLAdresse ?? zoneDuChantier(answers, lecture));
  const zonePrudente: SiteFact = { key: "zone", value: "3", unit: "u", evidence: "Commune pas encore connue : zone 3, la plus prudente", origin: "artisan" };
  const avecFaits = (faits: SiteFact[] | null) => {
    const cles = new Set((faits ?? []).map((f) => f.key));
    const base = (input.extraFacts ?? []).filter((f) => !cles.has(f.key));
    const zone = cles.has("zone") || base.some((f) => f.key === "zone") || ref.trade !== "roofing" || input.demanderLaCommune !== true ? [] : [zoneDeLaCommuneConnue ?? zonePrudente];
    return [...base, ...zone, ...(faits ?? [])];
  };
  const EXPO = ["zone", "situation", "region_ardoise"];
  const dejaDite = faitsDeLExposition(answers[EXPOSITION_KEY]);
  const parcours = input.demanderLaCommune === true;
  let plan = planDeLecture(ref, lecture, generiques(), avecFaits(dejaDite), suggestionsDeLaFiche(answers), parcours);
  // Un devis qui écrit la zone ou la situation la donne : la valeur prudente ne s'y substitue jamais.
  const devisDitLExposition = plan.inputs.some((i) => EXPO.some((k) => i.params[k]?.origin === "devis"));
  const prudenceEnAttente = expositionEnAttente && !devisDitLExposition;
  const nomParLAdresse = /d'après (.+)$/.exec(zoneDApresLAdresse?.evidence ?? "")?.[1];
  const communeDeLExposition = !prudenceEnAttente ? null : (communeDuChantier(answers, lecture) ?? (nomParLAdresse ? communeDuChantier({ [COMMUNE_KEY]: nomParLAdresse }, lecture) : null));
  const expositionDeduite = expositionDeLaCommune(communeDeLExposition);
  if (prudenceEnAttente) plan = planDeLecture(ref, lecture, generiques(), avecFaits(expositionDeduite ? [expositionDeduite] : faitsDeLExposition(null)), suggestionsDeLaFiche(answers), parcours);
  // VALEURS PAR DÉFAUT DITES (Greg, 9 décembre 2026, §3 des questions restantes et crochets standard) : avant, une question
  // (égout compris, matière des descentes, largeur des bacs, rives du pan) ou « Valeur par défaut à confirmer : crochets
  // standard » → la valeur courante, une ⓘ sur la ligne, « Modifier » rouvre la question. Ce que le devis, la voix ou
  // l'artisan dit l'emporte (jamais posée sur une donnée déjà dite).
  lesDauphinsRetires(plan, lecture, answers);
  lesCotesDeGouttiereDuDevis(plan, lecture, answers);
  const defautsDits = new Map<string, { texte: string; cle: string; sur: RegExp }[]>();
  const tousLesDefautsDits: { texte: string; cle: string; sur: RegExp }[] = [];
  const direSur = (workItemId: string, d: { texte: string; cle: string; sur: RegExp }) => {
    tousLesDefautsDits.push(d);
    for (const l of plan.lines) if (l.status === "planned" && l.workItemId === workItemId) defautsDits.set(l.ref, [...(defautsDits.get(l.ref) ?? []), d]);
  };
  // LES FENÊTRES DE TOIT (Greg, 26 décembre 2026) : leur surface se retire du toit ; la ⓘ des ardoises (ou des tuiles) le dit.
  const taillesADemander: { cle: string; texte: string }[] = [];
  if (ref.trade === "roofing") {
    const fenetres = lesFenetresDuToit(plan, lignes.map((l) => ({ id: l.id, designation: l.ligne.designation })), answers);
    if (parcours) taillesADemander.push(...fenetres.aDemander);
    for (const f of fenetres.dits) direSur(f.toit, { texte: f.texte, cle: f.cle, sur: /^(?:Ardoises (?!pour)|Tuiles (?!de rive))/i });
  }
  // LE SOLIN DU CATALOGUE (Greg, 27 décembre 2026 : « développé courant des catalogues, inscrit une fois, jamais demandé ») :
  // une ligne de solin de zinc (pas un porte-solin) sans développé dit prend la bande de solin à biseau des fabricants,
  // développé 100 mm (Rheinzink, VMZINC, Edilians), sur TOUS les chemins ; avant, seulement dans le parcours de l'appli.
  if (ref.trade === "roofing") {
    const SOLIN = /(?<!porte[\s-])\bsolins?\b/i;
    for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === "bandes-zinc" && !x.params.developpe)) {
      if (["param:developpe", `param:developpe@${i.workItemId}`, `param:developpe@${baseOf(i.workItemId)}`].some((k) => k in answers)) continue;
      const sesLignes = plan.lines.filter((x) => x.status === "planned" && x.workItemId === i.workItemId).map((x) => lignes.find((l) => l.id === x.ref)?.ligne.designation ?? lecture.lignes.find((l) => l.ref === x.ref || x.ref.endsWith(`:${l.ref}`))?.designation ?? "");
      // Une ligne qui nomme un porte-solin n'est pas un solin, même si elle dit « réalisation du solin » (D-2026-020).
      if (sesLignes.some((t) => /porte[\s-]?solin/i.test(t)) || !sesLignes.some((t) => SOLIN.test(t))) continue;
      const texte = "Solin en bande de 10 cm, celle des catalogues (développé 100)";
      i.params.developpe = { value: "100", unit: "mm", origin: "artisan", evidence: texte };
      if (i.askInstead?.includes("developpe")) i.askInstead = i.askInstead.filter((k) => k !== "developpe");
      direSur(i.workItemId, { texte, cle: "param:developpe", sur: /solin|^Feuilles/i });
    }
    // Le porte-solin du catalogue (porte-solin avec pli zinc, développé 100, LAHERA) : seulement quand toutes les lignes de
    // l'ouvrage sont des porte-solins (une autre pièce rangée avec lui, le faîtage de D-2026-020, garde sa bande de 33 cm).
    for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === "bande-porte-solin" && !x.params.developpe)) {
      if (["param:developpe", `param:developpe@${i.workItemId}`, `param:developpe@${baseOf(i.workItemId)}`].some((k) => k in answers)) continue;
      const sesLignes = plan.lines.filter((x) => x.status === "planned" && x.workItemId === i.workItemId).map((x) => lignes.find((l) => l.id === x.ref)?.ligne.designation ?? lecture.lignes.find((l) => l.ref === x.ref || x.ref.endsWith(`:${l.ref}`))?.designation ?? "");
      if (sesLignes.length === 0 || !sesLignes.every((t) => /porte[\s-]?solin/i.test(t) && !/fa[iî]t|rive|ar[eê]ti|noue|goutti/i.test(t))) continue;
      const texte = "Porte-solin de 10 cm, celui des catalogues (développé 100)";
      i.params.developpe = { value: "100", unit: "mm", origin: "artisan", evidence: texte };
      if (i.askInstead?.includes("developpe")) i.askInstead = i.askInstead.filter((k) => k !== "developpe");
      direSur(i.workItemId, { texte, cle: "param:developpe", sur: /solin|^Feuilles/i });
    }
  }
  if (ref.trade === "roofing" && parcours) {
    const repondu = (k: string) => Object.keys(answers).some((a) => a === `param:${k}` || a.startsWith(`param:${k}@`));
    // La zone que la commune (ou une réponse) donne vraiment ; inconnue : 0, jamais la zone 3 prise par prudence.
    const faitDeZone = avecFaits(dejaDite).find((f) => f.key === "zone");
    const zoneRepondue = answers["param:zone"];
    // CROCHET D'ARDOISE NON DIT (règle validée par Greg, 26 décembre 2026) : 9 cm, 10 en zone 3, 11 en zone 3 exposée ou commune
    // inconnue ; la ⓘ dit la taille et sa raison, « Modifier » la change d'un toucher.
    for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === "couverture-ardoises-crochet" && !x.params.longueur_crochet)) {
      if (answers["param:longueur_crochet"] || answers[scopedKey("longueur_crochet", i.workItemId)] || input.preferences?.params?.longueur_crochet) continue;
      const lu = (k: string) => { const a = answers[`param:${k}`]; return Number((a && typeof a === "object" ? a.value : a) ?? i.params[k]?.value ?? "0"); };
      const taille = lu("zone") >= 3 ? (lu("situation") >= 2 ? "11" : "10") : "9";
      const raison = taille === "9" ? "la taille courante hors zone 3" : i.params.zone?.evidence === zonePrudente.evidence ? "la plus prudente tant que la commune n'est pas dite" : taille === "11" ? "zone 3, site exposé" : "zone 3";
      direSur(i.workItemId, { texte: `Crochets de ${taille} cm, par défaut : ${raison}`, cle: "param:longueur_crochet", sur: /^Crochets d'ardoise/i });
    }
    const zoneDuDevis = plan.inputs.map((i) => i.params.zone).find((z) => z?.origin === "devis")?.value;
    const zoneConnue = Number((zoneRepondue && typeof zoneRepondue === "object" ? zoneRepondue.value : null) ?? zoneDuDevis ?? (faitDeZone && faitDeZone !== zonePrudente ? faitDeZone.value : "0"));
    const gouttiere = plan.lines.filter((l) => l.status === "planned").map((l) => ({ l, w: baseOf(l.workItemId) })).find((x) => x.w === "gouttiere" || x.w === "gouttiere-pvc-alu");
    const matiereGouttiere = !gouttiere ? null : gouttiere.w === "gouttiere" ? "1" : plan.inputs.find((i) => i.workItemId === gouttiere.l.workItemId)?.params.matiere_gouttiere?.value === "2" ? "3" : "2";
    const MOTS_MATIERE: Record<string, string> = { "1": "zinc", "2": "PVC", "3": "alu" };
    // Le façonnage DIT (voix ou devis) : une ligne qui nomme les bacs vaut pour les bacs, une ligne qui nomme une pièce
    // pliée pour les pièces ; une phrase sans ouvrage (« je façonne ») vaut pour les deux.
    const sortieFaconnee = () => plan.inputs.some((x) => baseOf(x.workItemId) === "sortie-de-toit" && x.params.sortie_faconnee?.value === "1");
    const faconnageDit = (pour: "bacs" | "pieces"): string | null => {
      // « je vais le faire moi-même » (dictée losange de Greg, 13 décembre 2026) = je façonne.
      const FAC = /\b(?:je (?:les |le |la )?(?:faconne|plie)|je (?:vais |veux )?(?:les |le |la )?(?:faire|fais|plier|faconner) moi meme|faconnage et pose|plie(?:e|es|s)? sur place|faconne(?:e|es|s)? sur place)\b/;
      const CMD = /\b(?:je (?:les |le |la |l )?(?:commande|achete|prends)|j achete|tout fait|toute faite|toutes faites|tout faits|deja faconne)/;
      const BACS = /\b(?:joint debout|bacs?|tasseaux?|bobines?)\b/;
      const PIECES = /\b(?:faitage|rives?|bandes?|solins?|noues?|abergements?|habillages?|egout|pieces?|zinguerie|aretiers?)\b/;
      // UNE RÉPONSE GÉNÉRALE VAUT POUR TOUT (Greg, 13 décembre 2026) : « je façonne », « je façonne tout », « je commande
      // façonné » dits comme une phrase à part valent pour toutes les pièces du chantier (bacs, zinc, abergements) ; seule une
      // pièce précise (« la sortie que je façonne », « les bacs, je les commande ») garde sa propre réponse.
      let general: string | null = null;
      let precis: string | null = null;
      for (const l of lecture.lignes) {
        const t = normalizeText(l.designation).replace(/[^a-z0-9 ]/g, " ");
        const dit = FAC.test(t) ? "1" : CMD.test(t) ? "2" : null;
        if (!dit) continue;
        // Un accessoire tout prêt (« ventilation toute prête, que je vais commander ») ne dit rien du zinc plié.
        if (/\b(?:ventilation|chatieres?|velux|fenetres?|sorties? de toit)\b/.test(t) && !PIECES.test(t)) continue;
        const b = BACS.test(t);
        const pc = PIECES.test(t);
        const relatif = /\bque je\b/.test(t);
        // Un devis écrit le façonnage d'UNE ligne (« façonnage et pose ») : il reste à elle ; l'artisan qui parle (« je ») parle
        // pour tout le chantier.
        if (!relatif && (/\b(?:je|j)\b/.test(t) || (!b && !pc))) general = dit;
        else if ((pour === "bacs" && b) || (pour === "pieces" && (pc || relatif || !b))) precis = dit;
      }
      return precis ?? general;
    };
    const DEFAUTS: { cle: string; sur: RegExp; valeur: (def: ParamDef) => string | null; texte: (v: string) => string; ouvrages?: RegExp; siInconnu?: string; ligne?: RegExp; siEcrit?: RegExp; memeInconnu?: true; muetSi?: (i: (typeof plan.inputs)[number]) => boolean }[] = [
      // Greg, 27 décembre 2026 : une valeur technique ne se demande pas. 15 cm : le recouvrement du milieu de la fiche Edilians
      // (14 à 17 cm), et celui, fixe, des tuiles canal à blocage. Avant : « Recouvrement des tuiles canal ? ».
      { cle: "recouvrement_canal", sur: /^(Tuiles canal|Liteaux)/i, valeur: () => "150", texte: () => "Recouvrement de 15 cm, par défaut (fiche Edilians : de 14 à 17)" },
      { cle: "diametre_crochet", sur: /^Crochets d'ardoise/i, valeur: () => "1", texte: () => "Crochets standard, par défaut" },
      // Passe 2 (cas L05, L07, T01, T08, P01, P06 du banc) : quand la gouttière est écrite, son rang d'égout est compté (règle
      // de Greg du 21 novembre 2026) ; la ⓘ ne dit donc plus « Tes m² comprennent l'égout » : le calcul dit le rang ajouté.
      { cle: "egout_compris", sur: /^Ardoises (?!pour)/i, valeur: () => "1", texte: () => "Tes m² comprennent l'égout et les coupes, par défaut", muetSi: (i) => Number(i.params.longueur_gouttiere?.value ?? "0") > 0 },
      { cle: "matiere_descente", sur: /descente|coude|collier|dauphin/i, valeur: () => matiereGouttiere, texte: (v) => `Descentes en ${MOTS_MATIERE[v]} : même matière que la gouttière, par défaut` },
      // Greg, 12 décembre 2026 (dictée zinc Z-Greg-1, V3) : « gouttière dév. 25 → descente Ø 80 par défaut (ⓘ) », « développé 25
      // par défaut avec ⓘ », « teinte noire par défaut ». Avant : trois questions. Ce qui est dit ou écrit l'emporte.
      { cle: "developpe_gouttiere", sur: /^(Gouttière|Crochets de gouttière|Naissances)/i, valeur: () => "25", texte: () => "Gouttière de 25, par défaut" },
      {
        cle: "diametre_descente",
        sur: /descente|coude|collier|dauphin|naissance|cuvette/i,
        valeur: () => (Number(plan.inputs.find((x) => baseOf(x.workItemId) === "gouttiere" || baseOf(x.workItemId) === "gouttiere-pvc-alu")?.params.developpe_gouttiere?.value ?? "25") >= 33 ? "100" : "80"),
        texte: (v) => `Descente Ø ${v}, par défaut${v === "80" ? " avec une gouttière de 25" : " avec une gouttière de 33"}`,
      },
      // RIVES ET BANDES ZINC (Greg, 13 décembre 2026, soir : « 33 cm de développé par défaut ; même logique pour tous les
      // développés de zinc ») : avant, « Développé de la bande zinc ? » (250 à 400 mm au référentiel §7) → 33 cm, la bande du
      // comptoir, ⓘ « Calculé avec un développé de 33 cm » ; « Modifier » le change d'un toucher et les feuilles se recalculent.
      { cle: "developpe", sur: /^(?!Mortier)[^]*(?:bande|rive|solin)|^Feuilles/i, ouvrages: /^(bandes-zinc|bande-porte-solin)/, valeur: () => "330", texte: () => "Calculé avec un développé de 33 cm" },
      // RÈGLE « FAÇONNÉ » (Greg, 12 décembre 2026) : l'artisan qui dit façonner lui-même une pièce (« une sortie Ø 125, je la
      // façonne ») plie aussi ses habillages, rives et solins : le pliage ne se redemande pas, ⓘ modifiable. Avant : « Tes
      // pièces pliées : tu les plies toi-même, ou tu les achètes toutes faites ? » alors qu'il venait de le dire.
      // UNE INFORMATION DITE NE SE REDEMANDE JAMAIS (Greg, 13 décembre 2026, test iPhone : « je façonne les bacs », « je
      // façonne » dits à la voix, puis « Tu façonnes tes bacs ? » et le pliage des pièces redemandés). Ce que l'artisan dit
      // (devis ou voix) l'emporte ; ⓘ modifiable.
      { cle: "faconnage", sur: /^(Feuilles|Bobine|Bacs)/i, ouvrages: /^couverture-zinc-(joint-debout|tasseaux)/, valeur: () => faconnageDit("bacs"), texte: (v) => (v === "1" ? "Tu façonnes tes bacs, comme tu l'as dit" : "Bacs commandés façonnés, comme tu l'as dit") },
      {
        cle: "faconnage",
        sur: /^Feuilles/i,
        ouvrages: /^(bandes-zinc|bande-porte-solin|faitage-zinc|noue|abergement-cheminee|aretier)/,
        valeur: () => (sortieFaconnee() ? "1" : faconnageDit("pieces")),
        texte: (v) => (sortieFaconnee() ? "Tu plies tes pièces toi-même, comme ta sortie" : v === "1" ? "Tu plies tes pièces toi-même, comme tu l'as dit" : "Pièces commandées toutes faites, comme tu l'as dit"),
      },
      // RANG D'ÉGOUT (Greg, 13 décembre 2026) : 2 rangs (doublis + premier rang), ⓘ « Calculé sur 2 rangs », modifiable.
      { cle: "rangs_egout", sur: /^Ardoises/i, ouvrages: /^rang-egout-ardoises$/, valeur: () => "2", texte: () => "Calculé sur 2 rangs" },
      { cle: "teinte_fc", sur: /^Ardoises fibres/i, valeur: () => "2", texte: () => "Teinte noire, par défaut" },
      // La règle de Greg du 9 décembre, rappelée le 25 : 650 par défaut, 500 seulement quand la commune est en zone 3 (avant :
      // 500 aussi tant que la commune n'était pas dite, la zone 3 « par prudence »).
      { cle: "largeur_bobine", sur: /^(Bobine|Bacs)/i, memeInconnu: true, valeur: () => (zoneConnue >= 3 ? "500" : "650"), texte: (v) => `Bacs de ${v} mm, par défaut${v === "500" ? " en zone 3" : " (500 en zone 3)"}` },
      // RÈGLES CHANGÉES (Greg, 27 décembre 2026 : « une question seulement pour une case qui change vraiment une quantité », « zone
      // de vent jamais demandée ») : avant, trois questions → l'épaisseur courante du zinc (0,65 mm, VMZINC et Rheinzink), les
      // crochets sur chevrons, et, pour fixer les tuiles, le vent le plus fort (la valeur la plus sûre) sauf commune connue.
      { cle: "epaisseur_zinc", sur: /^(Bobine|Bacs|Feuilles|Tasseau|Couvre)/i, ouvrages: /^couverture-zinc/, memeInconnu: true, valeur: () => "0.65", texte: () => "Zinc de 0,65 mm, l'épaisseur courante" },
      { cle: "fixation_crochet", sur: /^Crochets de gouttière/i, memeInconnu: true, valeur: () => "1", texte: () => "Crochets sur chevrons, par défaut" },
      { cle: "zone_vent", sur: /^Crochets de fixation de tuile/i, valeur: () => "3", texte: () => "Fixation pour un site venté, le plus sûr" },
      { cle: "ecran_sous_toiture", sur: /^Crochets de fixation de tuile/i, valeur: () => (plan.inputs.some((i) => i.mentioned.includes("ecran")) ? "1" : "2"), texte: (v) => (v === "1" ? "Avec l'écran sous-toiture de ta liste" : "Sans écran sous-toiture") },
      { cle: "nb_rives_tasseau", sur: /tasseau|couvre-joint/i, valeur: () => "2", texte: () => "2 rives par pan, par défaut" },
      // Greg, 11 décembre 2026 : les bandes de rive d'un joint debout proposées en Suggestions sont déjà calculées (« éviter les
      // questions, valeurs par défaut avec ⓘ ») : une rive de chaque côté, comme les tasseaux ; « Modifier » rouvre la question.
      { cle: "nb_rives_jd", sur: /^Bandes de rive/i, valeur: () => "2", texte: () => "2 rives par pan, par défaut" },
      // Greg, 11 décembre 2026 : « le développé du faîtage zinc ne se demande plus. Par défaut 33 cm » (§7 : « dév. 25 à 33
      // cm » ; la bande de 33 est celle du comptoir). Un développé écrit au devis ou dicté l'emporte ; « Modifier » rouvre.
      { cle: "developpe", sur: /^(Faîtage|Feuilles)/i, ouvrages: /^faitage-zinc/, valeur: () => "330", texte: () => "Faîtage en bande de 33 cm, celle des catalogues, modifiable" },
      // 4 QUESTIONS AU PLUS (Greg, 13 décembre 2026 : « tout ce qui a une valeur par défaut sûre part directement avec une ⓘ
      // modifiable ; on ne pose que ce qui change vraiment la liste »). Avant : la pente, le rampant de l'ardoise et « Agrafe ou
      // pointe ? » se demandaient sur les gros chantiers d'ardoise (6 à 8 questions). Les crochets : à agrafe avec 1 à pointe
      // pour 5 (la réponse « Je ne sais pas » du 4 décembre). Ce que le devis, la voix ou l'artisan dit l'emporte.
      { cle: "type_crochet", sur: /^Crochets d'ardoise.*agrafe/i, ouvrages: /^couverture-ardoises/, valeur: () => "1", texte: () => "À agrafe, 1 crochet à pointe pour 5, par défaut" },
      // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir) : avant (le matin), les arêtiers en bande zinc par défaut → on suit le devis
      // ou la dictée (« arêtier zinc », « arêtier 3 biaises ») ; rien d'écrit : en ardoise à 3 biaises (le cas courant en
      // Bretagne), ⓘ modifiable. Seulement sur un toit d'ardoises.
      {
        cle: "aretier_ferme",
        sur: /ar[êe]ti|^Ardoises (?!pour)|^Feuilles/i,
        ouvrages: /^(couverture-ardoises|aretier)/,
        valeur: () => (plan.inputs.some((x) => baseOf(x.workItemId) === "aretier") && plan.inputs.some((x) => /^couverture-ardoises/.test(baseOf(x.workItemId))) ? "1" : null),
        texte: () => "Arêtiers en ardoise, par défaut",
      },
      {
        cle: "biaises_aretier",
        sur: /ar[êe]ti|^Ardoises (?!pour)/i,
        ouvrages: /^(couverture-ardoises|aretier)/,
        valeur: () => (plan.inputs.some((x) => baseOf(x.workItemId) === "aretier") ? "3" : null),
        texte: () => "Arêtier à 3 biaises, par défaut",
      },
      // Même raison que le faîtage zinc (Greg, 11 décembre 2026 : 33 cm, la bande du comptoir ; §3 : « dév. 25 à 33 cm ») : la
      // bande d'arêtier de 33 par défaut, ⓘ modifiable (Greg, 13 décembre 2026). Avant : « Arêtier zinc : bande de 25 ou de 33 ? ».
      { cle: "developpe_aretier", sur: /ar[êe]ti|^Feuilles/i, ouvrages: /^aretier/, valeur: () => "330", texte: () => "Arêtier en bande de 33 cm, par défaut, modifiable" },
    ];
    // GOUTTIÈRE ZINC SUR PLUSIEURS CÔTÉS (Greg, 24 décembre 2026) : ⓘ « Une longueur de chute par côté, modifiable ».
    for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === "gouttiere")) {
      const rep = answers["param:nb_lignes"];
      const n = Number((rep && typeof rep === "object" ? rep.value : rep) ?? i.params.nb_lignes?.value ?? "1");
      if (!(n > 1)) {
        // Passe 2 (cas L07 du banc : 12 m → 4 longueurs, ⓘ « arrondies au-dessus », qui fait 3) : un seul côté dont le
        // compte tombe juste prend une longueur de plus (règle de Greg du 4 décembre 2026) ; la ⓘ le dit, comme le calcul.
        const barre = Number(ref.workItems.find((w) => w.id === "gouttiere")?.constants?.longueur_barre_gouttiere?.value ?? "0");
        const longueur = Number(i.params.longueur_gouttiere?.value ?? "0");
        if (!(barre > 0 && longueur > 0) || Number(i.params.premier_cote_gouttiere?.value ?? "0") > 0 || Math.abs(longueur / barre - Math.round(longueur / barre)) >= 0.001) continue;
        const pile = { texte: "Le compte tombe juste : une longueur de plus", cle: "param:longueur_gouttiere", sur: /^Gouttière/i };
        tousLesDefautsDits.push(pile);
        for (const r of plan.lines.filter((x) => x.status === "planned" && x.workItemId === i.workItemId).map((x) => x.ref)) defautsDits.set(r, [...(defautsDits.get(r) ?? []), pile]);
        continue;
      }
      const d = { texte: "Une longueur de chute par côté, modifiable", cle: "param:nb_lignes", sur: /^Gouttière/i };
      tousLesDefautsDits.push(d);
      for (const r of plan.lines.filter((x) => x.status === "planned" && x.workItemId === i.workItemId).map((x) => x.ref)) defautsDits.set(r, [...(defautsDits.get(r) ?? []), d]);
    }
    const texteEcritDuDevis = [
      ...lecture.lignes.map((l) => l.designation),
      ...Object.values(lecture.contexte ?? {}).filter((v): v is string => typeof v === "string"),
      ...(lecture.fiche?.donnees ?? []).filter((x) => x.origine === "devis").map((x) => `${x.cle} ${x.libelle} ${x.preuve ?? ""}`),
    ];
    for (const i of plan.inputs) {
      const work = ref.workItems.find((w) => w.id === baseOf(i.workItemId));
      for (const d of DEFAUTS) {
        const def = work?.params.find((p) => p.key === d.cle);
        // Une donnée propre à une pièce (le développé d'une bande, son pliage) : la réponse d'une AUTRE pièce ne ferme pas
        // sa valeur par défaut (le développé du porte-solin répondu ne retire pas les 10 cm du solin).
        const dejaRepondu = d.ouvrages
          ? [`param:${d.cle}`, `param:${d.cle}@${i.workItemId}`, `param:${d.cle}@${baseOf(i.workItemId)}`, ...(d.cle === "faconnage" ? ["param:faconnage@pieces-pliees"] : []), ...(def?.groupe ? [`param:${d.cle}@${def.groupe.id}`] : [])].some((k) => k in answers)
          : repondu(d.cle);
        // « Je ne sais pas » à la bobine : la même valeur par défaut, jamais la règle de zone du moteur (qui ignore la commune).
        if (!def || i.params[d.cle] || (dejaRepondu && !(d.memeInconnu && [`param:${d.cle}`, `param:${d.cle}@${i.workItemId}`].every((k) => (answers[k] ?? null) === null)))) continue;
        if (d.ouvrages && !d.ouvrages.test(work!.id)) continue;
        if (d.ligne && !plan.lines.some((x) => x.status === "planned" && x.workItemId === i.workItemId && d.ligne!.test(lignes.find((l) => l.id === x.ref)?.ligne.designation ?? lecture.lignes.find((l) => l.ref === x.ref || x.ref.endsWith(`:${l.ref}`))?.designation ?? ""))) continue;
        if (d.siInconnu && (i.params[d.siInconnu] || repondu(d.siInconnu) || i.askInstead?.includes(d.siInconnu))) continue;
        // Une donnée que le devis écrit quelque part (une ligne, l'en-tête, la fiche lue) se lit au devis, ou fait la question
        // « 40° ou 35° ? » quand deux valeurs se contredisent : jamais la valeur par défaut à sa place.
        if (d.siEcrit && texteEcritDuDevis.some((t) => d.siEcrit!.test(t))) continue;
        const v = d.valeur(def);
        if (v === null) continue;
        const texte = d.texte(v);
        i.params[d.cle] = { value: v, unit: def.unit, origin: "artisan", evidence: texte };
        if (i.askInstead?.includes(d.cle)) i.askInstead = i.askInstead.filter((k) => k !== d.cle);
        if (d.muetSi?.(i)) continue;
        tousLesDefautsDits.push({ texte, cle: `param:${d.cle}`, sur: d.sur });
        for (const l of plan.lines.filter((x) => x.status === "planned" && x.workItemId === i.workItemId)) defautsDits.set(l.ref, [...(defautsDits.get(l.ref) ?? []), { texte, cle: `param:${d.cle}`, sur: d.sur }]);
      }
    }
  }
  // PENTE SOUS LE MINIMUM : avertissement retiré (Greg, 13 décembre 2026, soir : « Mobiiz ne vérifie jamais la pente »).
  // « JE NE SAIS PAS » À UNE DONNÉE DU TOIT (18 novembre 2026) : l'ouvrage qui a une valeur courante pour elle la reprend (le
  // rampant d'une couverture en ardoises, qui ne règle que son recouvrement) ; celui qui n'en a pas reste à préciser (la
  // longueur des bacs d'un joint debout). Avant : la question, posée pour les bacs, bloquait aussi les ardoises.
  for (const i of plan.inputs) {
    const work = ref.workItems.find((w) => w.id === baseOf(i.workItemId));
    const rendues = (i.askInstead ?? []).filter((cle) => answers[`param:${cle}`] === null && work?.params.find((p) => p.key === cle)?.default !== undefined);
    if (rendues.length > 0) i.askInstead = i.askInstead!.filter((cle) => !rendues.includes(cle));
  }
  basculerLesOuvrages(ref, plan, answers);
  const validation = validationDeLecture(ref.trade, generiques(), plan, new Set([...(input.lines ?? new Map())].filter(([, v]) => v.confirmed).map(([k]) => k)), lecture.source !== "dictee");
  const roles = new Map<string, RoleProposal>();
  for (const l of lignes) {
    if (!l.fourniture) continue;
    const planned = plan.lines.find((p) => p.ref === l.id);
    const measures = planned?.status === "planned" && planned.measures === true;
    roles.set(l.id, measures ? { role: "measure", why: "La quantité mesure l'ouvrage ; ce qui se commande en découle." } : { role: "purchase", why: "L'article se commande tel qu'écrit." });
  }
  const roleOf = new Map<string, LineRole>([...roles].map(([k, v]) => [k, v.role]));
  // Un emplacement qui ne fait que compter l'ouvrage (4 fenêtres) n'est pas un achat « donné » : ses autres articles se calculent.
  const given = new Set([...slotsGivenByQuote(plan, validation)].filter((g) => {
    const [wid, slotKey] = g.split("/") as [string, string];
    return !ref.workItems.find((w) => w.id === baseOf(wid))?.slots.find((x) => x.key === slotKey)?.measureOnly;
  }));
  // Le calcul compte ; une donnée qui ne change que la désignation (le développé, la pose des crochets) ne l'arrête pas :
  // le modèle nomme la fourniture, et demande lui-même ce qui manque (§51.2).
  const options: EngineOptions = { ...(input.options ?? {}), quantityOnly: true, blankUnknown: true };
  const engine = plan.inputs.length > 0 ? computeWithAnswers(ref, plan, answers, input.preferences ?? {}, options, given) : { needs: [], questions: [], declined: [], checks: [], unknowns: [], customProducts: {} };
  // §51.2 : les questions sont celles du modèle, et seulement elles (le moteur ne demande rien de lui-même).
  // Une donnée que la fiche du métier interdit de demander (`neverAsk` : le pureau) n'est jamais une question, même quand
  // le modèle la pose : elle se calcule, et ce qu'il lui faut (le format, la taille des crochets) se demande à sa place.
  // Une valeur que le CODE calcule (`derived` d'un ouvrage : le nombre de bacs, les rangs de tasseaux) ne se demande jamais
  // non plus : c'est une quantité (« Combien de rangs de tasseaux ? », recette en ligne du 19 novembre 2026, D-2026-024).
  const interdites = new Set(ref.workItems.flatMap((w) => [...w.params.filter((p) => p.neverAsk).map((p) => p.key), ...(w.derived ?? []).map((d) => d.key)]));
  // Les consommables se cochent à l'étape « Suggestions » : la question oui / non du modèle n'est plus posée.
  // Greg, 20 novembre 2026 : « Les questions sont décidées par le code à partir de la fiche métier, pas par la lecture IA. »
  // Une question du modèle ne reste que si elle porte sur une donnée de la fiche d'un ouvrage du devis (ou sur un produit,
  // ou une question de la fiche de calcul) ; elle prend alors les mots et les boutons de la fiche. Les autres (une donnée
  // que le modèle invente, « fiche:… ») sont écartées : le calcul pose ce qui lui manque.
  // Les ouvrages du devis : ceux du calcul, et ceux que nomment les fournitures (les points électriques, calculés à part).
  const ouvragesDuPlan = new Set([...plan.inputs.map((i) => baseOf(i.workItemId)), ...lecture.lignes.flatMap((l) => l.fournitures.map((f) => f.ouvrage ?? "")).filter(Boolean).map(baseOf)]);
  const texteDuDevis = [...lecture.lignes.map((l) => `${l.designation} ${l.quantite ?? ""}`), ...lecture.fiche.donnees.map((d) => `${d.valeur ?? ""} ${d.preuve ?? ""}`), ...lecture.bref].join(" ");
  // Les repères de ligne du texte (« [1:025] ») ne sont pas des valeurs écrites (D-2026-024 : « 25 ou 33 ? » posée sur le
  // développé du faîtage, parce que les lignes 025 et 033 existaient ; Greg, 26 décembre 2026).
  const nombresDuDevis = new Set([...texteDuDevis.replace(/\[\d+:\d+\]/g, " ").matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => String(Number(m[0].replace(",", ".")))));
  const questionsDeLaFiche = new Set((fiche?.questions ?? []).map((q) => q.cle));
  const deLaFiche = (q: LectureQuestion): LectureQuestion | null => {
    if (questionsDeLaFiche.has(q.cle)) return q;
    // Le produit d'un article : seulement s'il est celui d'un ouvrage du devis (« Quel produit pour : tuiles ? » sur un devis
    // d'ardoises, couvreur testeur, 28 novembre 2026 : jamais).
    if (q.cle.startsWith("produit_")) {
      const slot = q.cle.slice("produit_".length);
      // Écrit au devis (« Tuiles HP10 »), le modèle ne se confirme pas ; le calcul demande lui-même celui qui manque.
      if (q.boutons.some((b) => b.valeur === "") && plan.inputs.some((i) => /^couverture-tuiles-emboitement/.test(i.workItemId) && i.products[slot])) return null;
      return ref.workItems.length === 0 || ref.workItems.some((w) => ouvragesDuPlan.has(w.id) && w.slots.some((s) => s.key === slot)) ? q : null;
    }
    // Une donnée que la fiche ne connaît pas (une contradiction du devis, « ZWC ou Pratikal ? » ; la matière d'une ligne
    // qu'aucun ouvrage ne calcule) : le code ne sait pas la poser, la question de la lecture reste.
    // Une donnée inconnue de la fiche qui est une quantité, sans boutons (« Porte-solin : longueur totale en mètres ? » sur
    // « 2 unités », une lecture sur cinq de D-2026-024) : jamais demandée (règle permanente : aucune quantité demandée).
    if (!ref.workItems.some((w) => w.params.some((p) => p.key === q.cle))) {
      // Greg, 12 décembre 2026 (D-2026-015 : « jeux de coudes avec dévoiement ? » posée à la fin, en plus de « Combien de
      // coudes par descente ? ») : une question du modèle qui nomme, par ses mots, un choix demandé de la fiche d'un ouvrage
      // du devis (`demandee`, `textLabels`) EST ce choix : le calcul le pose, une seule fois, avec ses boutons. Greg, 26 décembre
      // 2026 (« le moteur calcule ») : une donnée qui a sa valeur standard dans la base (`default`, les coudes) ne se demande pas.
      const sesMots = normalizeText(`${q.cle.replace(/_/g, " ")} ${q.donnee ?? ""} ${q.texte}`);
      const choix = ref.workItems.filter((w) => ouvragesDuPlan.has(w.id)).flatMap((w) => w.params).find((p) => (p.demandee || p.default) && (p.textLabels ?? []).some((m) => sesMots.includes(normalizeText(m))));
      if (choix && input.demanderLaCommune === true) return null;
      return QUANTITE_DEMANDEE.test(q.cle) && q.boutons.length === 0 ? null : q;
    }
    // La donnée de l'ouvrage de SA ligne d'abord (le façonnage des bacs n'est pas celui des bandes), sinon du premier
    // ouvrage du devis qui la connaît.
    const deSaLigne = q.ligne ? plan.lines.find((x) => x.status === "planned" && x.ref.split(".")[0] === q.ligne) : undefined;
    const def =
      (deSaLigne?.status === "planned" ? ref.workItems.find((w) => w.id === baseOf(deSaLigne.workItemId))?.params.find((p) => p.key === q.cle) : undefined) ??
      // Sans ligne : l'ouvrage qui en a besoin (sans valeur courante) avant celui qui a sa valeur (les bacs avant l'ardoise).
      ref.workItems.filter((w) => ouvragesDuPlan.has(w.id)).flatMap((w) => w.params).filter((p) => p.key === q.cle).sort((x, y) => Number(!!x.default) - Number(!!y.default))[0];
    // Une donnée d'un ouvrage absent du devis, ou une mesure de ligne (la longueur d'une bande) : le calcul la demande
    // lui-même, à la bonne pièce, ou pas du tout.
    if (!def || def.fromLineQuantity) return null;
    // Un doute que le devis soulève (« Pente : 40° au devis, ou 30° en en-tête ? », « de 25 ou de 33 ? ») : deux boutons,
    // deux valeurs que le devis écrit, pas tous les choix de la fiche. Greg, 18 novembre 2026 : « S'il y a un doute, ça
    // vaut le coup de poser une question. » Elle garde ses mots et ses boutons.
    const toutes = new Set((def.choices ?? []).map((c) => c.value));
    const lues = q.boutons.map((b) => valeurDuReferentiel(def, b));
    const valable = (v: string) => toutes.has(v) || (/^\d+(?:[.,]\d+)?$/.test(v.trim()) && toutes.size === 0) || /^\d+(?:[.,]\d+)?$/.test(v.trim());
    // Les deux valeurs se lisent au devis (une ligne, l'en-tête, la fiche lue) : jamais deux boutons inventés (« 50 cm / 66 cm »
    // pour un chéneau dont le devis ne dit rien, D-2026-024).
    // Ou dans ce que la question cite du devis, entre guillemets (« Pente 35° », lu dans l'en-tête).
    const cites = new Set([...q.texte.matchAll(/«([^»]*)»/g)].flatMap((m) => [...m[1]!.matchAll(/\d+(?:[.,]\d+)?/g)].map((x) => String(Number(x[0].replace(",", "."))))));
    const ecritAuDevis = (b: { label: string; valeur: string }) => {
      const n = /\d+(?:[.,]\d+)?/.exec(`${b.label} ${b.valeur}`)?.[0]?.replace(",", ".");
      return n !== undefined && (nombresDuDevis.has(String(Number(n))) || cites.has(String(Number(n))));
    };
    if (lues.length === 2 && new Set(lues).size === 2 && lues.every(valable) && q.boutons.every(ecritAuDevis) && !(toutes.size === 2 && lues.every((v) => toutes.has(v)))) return q;
    // Une donnée qu'attend une fourniture des points (la gamme de l'appareillage) : le calcul générique ne la voit pas ;
    // elle se pose avec les mots et les boutons de la fiche.
    if (points.some((p) => p.attend.includes(q.cle))) return { ...q, texte: def.question, boutons: (def.choices ?? []).map((c) => ({ label: c.label, valeur: c.value })), unite: def.unit };
    // Sinon, la question est celle du calcul : il la pose s'il en a besoin (la donnée manque), jamais parce que le modèle
    // l'a écrite (Greg, 20 novembre 2026, D-2026-024 rejoué cinq fois : « Ton pan finit comment ? » alors que le devis dit
    // « les 2 côtés », posée une lecture sur cinq).
    // Un choix du couvreur (`demandee`, la matière des descentes) ne se pose par le calcul que dans le parcours ; hors parcours,
    // la question du modèle reste, avec les mots et les boutons de la fiche (sinon la donnée serait perdue pour le négoce).
    if (def.demandee && input.demanderLaCommune !== true) return { ...q, texte: def.question, boutons: (def.choices ?? []).map((c) => ({ label: c.label, valeur: c.value })), unite: def.unit };
    return null;
  };
  const asked: Asked[] = lecture.questions.filter((q) => !interdites.has(q.cle) && !(q.cle === CONSUMABLES_KEY && !fiche)).flatMap((q00) => {
    const q = deLaFiche(rattacherQuestion(ref, plan, q00, lignes));
    if (!q) return [];
    // Posée sous un mot du modèle (« largeur de bobine »), c'est la même donnée interdite : écartée aussi.
    if (interdites.has(q.cle)) return [];
    const question = questionDeLecture(ref, plan, q, lignes);
    // L'habitude de l'entreprise (« je façonne », apprise sur deux chantiers) répond d'avance à la question du modèle :
    // elle ne se pose plus, la réponse est dite dans le calcul et reste modifiable d'un tap.
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === q.cle);
    const sp = scopedParam(question.key);
    const habit = def?.kind === "artisan_preference" ? (input.preferences?.params?.[`${q.cle}@${sp ? baseOf(sp.workItemId) : ""}`] ?? input.preferences?.params?.[q.cle]) : undefined;
    if (habit !== undefined && answers[question.key] === undefined) return [];
    // Recette en ligne du 17 novembre 2026 (devis zinc) : le modèle a posé UNE question de façonnage sans viser de ligne,
    // pour les bacs et pour les pièces pliées à la fois ; « tout fait » valait alors pour tout, et « je plie » était perdu.
    // Une question sans ligne sur une donnée que le calcul demande ouvrage par ouvrage (ou par groupe) EST les questions
    // du calcul, avec leurs clés et leurs mots : les bacs d'un côté, les pièces pliées de l'autre.
    if (question.key === `param:${q.cle}` && !q.ligne) {
      const duCalcul = engine.questions.filter((e) => scopedParam(e.key)?.name === q.cle);
      if (duCalcul.length > 0) {
        return duCalcul.map((e) => ({ q: { ...q, texte: e.text, boutons: (e.options ?? []).map((o) => ({ label: o.label, valeur: o.value })) }, key: e.key, question: e }));
      }
    }
    return [{ q, key: question.key, question }];
  });
  // Deux questions du modèle pour deux pièces d'un même groupe (la bande de ventilation, la rive) : une seule question.
  for (let i = asked.length - 1; i >= 0; i--) if (asked.findIndex((a) => a.key === asked[i]!.key) !== i && scopedParam(asked[i]!.key)) asked.splice(i, 1);
  // §51.3, §51.6 (retour du fondateur, 2026-10-12, D.2026.105 : « la teinte et la réf répondues n'apparaissent ni dans la
  // désignation ni dans la précision ») : le temps trois reçoit TOUTES les réponses du temps deux comme données écrites.
  // Une question de la deuxième vague (`fiche:<donnée>`, ouverte par la relecture) est dans la fiche, pas dans la
  // lecture : répondue, elle rejoint les questions posées, pour que sa réponse aille à sa ligne.
  for (const [key, v] of Object.entries(answers)) {
    if (!key.startsWith("fiche:") || v === undefined || v === null) continue;
    const cle = key.slice("fiche:".length);
    if (asked.some((a) => a.key === key || a.q.cle === cle)) continue;
    const d = lecture.fiche.donnees.find((x) => x.cle === cle);
    const donnee = (d?.libelle ?? cle.replace(/_/g, " ")).toLowerCase();
    const texte = d?.question ?? `${donnee.charAt(0).toUpperCase()}${donnee.slice(1)} ?`;
    const boutons = (d?.boutons ?? []).map((b) => ({ label: b.label, valeur: b.valeur }));
    const q: LectureQuestion = { cle, texte, boutons, unite: null, donnee, ligne: null };
    asked.push({ q, key, question: { key, kind: "choose", text: texte, ...(boutons.length > 0 ? { options: boutons.map((b) => ({ label: b.label, value: b.valeur })) } : {}), named: true } });
  }
  // Temps deux (directive du fondateur, 2026-10-12) : « Article ajouté à la main sans unité : orange avec question « unité ? »
  // (case avec unité), jamais vert sans unité (51.6). » Une fourniture reprise telle qu'écrite (aucun ouvrage du référentiel),
  // avec une quantité et sans unité, et dont le modèle ne demande rien : sa question d'unité, sur sa ligne.
  for (const [i, l] of lignes.entries()) {
    const f = l.fourniture;
    if (!f || f.ouvrage || f.unite || !f.quantite || f.attend.length > 0) continue;
    const cle = `unite_${l.id.replace(/[^a-z0-9_]/gi, "_").toLowerCase()}`;
    const key = `${UNITE_KEY}${l.id}`;
    // Une copie : la lecture reçue n'est jamais modifiée.
    lignes[i] = { ...l, fourniture: { ...f, attend: [cle] } };
    const text = `${f.nom} : quelle unité ?`;
    asked.push({ q: { cle, texte: text, boutons: UNITES.map((u) => ({ label: u.label, valeur: u.value })), unite: null, donnee: "unité", ligne: l.ligne.ref }, key, question: { key, kind: "choose", text, options: UNITES.map((u) => ({ ...u })), named: true } });
  }
  // §51.6 avec une fiche : une fourniture qui attend une question de la fiche (une condition de ratio que ni le devis ni
  // l'artisan n'ont tranchée) a sa question, même si le modèle ne l'a pas posée ; tout orange a sa question.
  if (fiche) {
    const posees = new Set(asked.map((a) => a.q.cle));
    for (const q of questionsDeFiche(fiche, points as ArticleFiche[], posees)) {
      const key = `fiche:${q.cle}`;
      const lq: LectureQuestion = { cle: q.cle, texte: q.texte, boutons: q.boutons, unite: null, donnee: q.cle.replace(/_/g, " "), ligne: null };
      asked.push({ q: lq, key, question: { key, kind: "choose", text: q.texte, options: q.boutons.map((b) => ({ label: b.label, value: b.valeur })), named: true } });
    }
    if (consoEnAttente && !asked.some((a) => a.key === CONSUMABLES_QUESTION.key)) {
      const lq: LectureQuestion = { cle: CONSUMABLES_KEY, texte: CONSUMABLES_QUESTION.text, boutons: (CONSUMABLES_QUESTION.options ?? []).map((o) => ({ label: o.label, valeur: o.value })), unite: null, donnee: "consommables", ligne: null };
      asked.push({ q: lq, key: CONSUMABLES_QUESTION.key, question: CONSUMABLES_QUESTION });
    }
  }
  // La lecture est faite ; le calcul demande ce qui lui manque encore (voir plus bas, le filet de sécurité).
  // Filet de sécurité : une donnée que le calcul réclame et que le modèle n'a pas demandée (une question que révèle une
  // réponse : les bacs d'un rampant de 12 m) se pose quand même, avec les mots du référentiel ; jamais une donnée écrite.
  // Avoir répondu à l'étape « Suggestions » n'est pas avoir répondu à une question de précision.
  const hasAnswers = Object.keys(answers).some((k) => k !== SUGGESTIONS_KEY && k !== SUGGESTIONS_DITES);
  // Le calcul strict dit aussi la donnée d'ARTICLE qu'il attend encore (le développé d'une bande commandée façonnée, le
  // diamètre d'une sortie de toit) : la ligne l'attend, orange, tant que le modèle ou l'artisan ne l'a pas donnée.
  const strict = plan.inputs.length > 0 ? computeWithAnswers(ref, plan, answers, input.preferences ?? {}, input.options ?? {}, given) : { needs: [], questions: [] };
  const precisionWaits = new Map<string, string>();
  for (const n of strict.needs) {
    const m = n.status === "question" && !n.consumable ? /^param:([a-z0-9_]+)(?:@.+)?$/.exec(n.question?.key ?? "") : null;
    if (m) precisionWaits.set(`${n.workItemId}/${n.needId}`, m[1]!);
  }
  // Une question qui ne se pose qu'après une autre (`askOnlyAfter` : la longueur d'égout après « Non ») n'est jamais listée
  // d'avance : elle arrive quand la réponse qui l'ouvre est donnée.
  const ouverteMaintenant = (q: Question) => {
    const s = scopedParam(q.key);
    const name = s?.name ?? (q.key.startsWith("param:") ? q.key.slice("param:".length) : null);
    if (!name) return true;
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === name && p.askOnlyAfter);
    if (!def?.askOnlyAfter) return true;
    const dit = (s ? answers[scopedKey(def.askOnlyAfter.param, s.workItemId)] : undefined) ?? answers[`param:${def.askOnlyAfter.param}`];
    return !!dit && typeof dit !== "string" && dit.value === def.askOnlyAfter.value;
  };
  const fallback: Question[] = [...engine.questions, ...strict.questions.filter((q) => !engine.questions.some((x) => x.key === q.key))].filter(ouverteMaintenant);
  // La taille d'une fenêtre de toit que rien ne dit (Greg, 26 décembre 2026) : elle retire sa surface du toit.
  const defTaille = ref.workItems.flatMap((w) => w.params).find((p) => p.key === "taille_fenetre" && p.choices);
  if (defTaille) for (const { cle: key, texte } of taillesADemander) {
    const deja = fallback.findIndex((q) => q.key === key);
    const q: Question = { key, kind: "param", text: texte, unit: defTaille.unit, options: defTaille.choices!, ...(defTaille.hint ? { hint: defTaille.hint } : {}), ...(defTaille.autre ? { autre: defTaille.autre } : {}) };
    if (deja >= 0) fallback[deja] = q;
    else fallback.push(q);
  }
  for (const n of [...engine.needs, ...(engine.unknowns ?? [])]) {
    // Une estimation (des feuilles d'après un développé supposé) ne demande rien : elle s'ajuste (fondateur, 2026-10-10 :
    // « on s'en fout du développé, l'utilisateur veut juste un nombre de feuilles »). Et « développé ? » ne s'écrit plus
    // nulle part (Greg, 18 novembre 2026) : la précision de la ligne ne dit que ce qui est connu.
    if ((n.toConfirm ?? []).some((r) => r.key.startsWith("estimation:"))) continue;
    for (const key of n.unknownParams ?? []) {
      const work = ref.workItems.find((w) => w.id === baseOf(n.workItemId));
      const def = work?.params.find((p) => p.key === key);
      // Seule une donnée qui change l'article (le développé, le Ø) se demande ; une donnée sans effet (le recouvrement d'une tuile à blocage), non.
      if (!def || !work?.needs.some((r) => (r.precisionRequires ?? []).includes(key))) continue;
      // Le développé d'une pièce ne se demande qu'une fois son pliage dit : des feuilles n'en ont pas besoin (Greg, 10
      // octobre : « on veut juste un nombre de feuilles »).
      const input = plan.inputs.find((i) => i.workItemId === n.workItemId);
      const g = groupeDe(ref, n.workItemId, "faconnage");
      const plie = (k: string) => answers[k] !== undefined && answers[k] !== null;
      if (key !== "faconnage" && work.params.some((p) => p.key === "faconnage") && !input?.params.faconnage && !plie(scopedKey("faconnage", n.workItemId)) && !(g && plie(scopedKey("faconnage", g.id))) && !plie("param:faconnage")) continue;
      // Une donnée de pièce (le développé) que plusieurs ouvrages attendent se demande pièce par pièce, à son nom.
      const parPiece = piecewiseParams(ref, plan).includes(`param:${key}`);
      const k = parPiece ? scopedKey(key, n.workItemId) : `param:${key}`;
      if (fallback.some((q) => q.key === k || (!parPiece && scopedParam(q.key)?.name === key))) continue;
      const piece = plan.inputs.find((i) => i.workItemId === n.workItemId)?.label ?? work.label.replace(/\s*\(.*\)$/, "");
      const text = parPiece ? `${piece} : ${def.question.charAt(0).toLowerCase()}${def.question.slice(1)}` : def.question;
      fallback.push({ key: k, kind: "param", text, unit: def.unit, ...(def.choices ? { options: def.choices } : {}), ...(def.named ? { named: true } : {}), ...(def.autre ? { autre: def.autre } : {}) });
    }
  }
  // Point 16 : un article coché à l'étape « Suggestions » vaut un article écrit ; ce que son calcul demande (le nombre de
  // descentes d'une naissance, le nombre d'angles) se pose avec les premières questions, sans attendre une autre réponse.
  const choisies = suggestionsDeLaFiche(answers);
  const pourCochees = new Map<string, string>();
  for (const work of ref.workItems) {
    for (const rule of work.needs) {
      if (!choisies.has(`${work.id}/${rule.slot}`)) continue;
      // Ce qui compte la quantité ; une précision de désignation (le Ø) vient ensuite, comme pour un article écrit.
      const texte = [rule.formula, rule.when ?? "", ...(rule.requires ?? [])].join(" ");
      for (const p of work.params) if (new RegExp(`\\b${p.key}\\b`).test(texte)) pourCochees.set(p.key, work.id);
    }
  }
  // « Je ne sais pas » à la question d'un article coché : le calcul ne la repose plus, mais l'article l'attend toujours ;
  // elle reste, pour se régler sur sa ligne avec ses boutons (§51.6).
  for (const [cle, wid] of pourCochees) {
    const key = `param:${cle}`;
    const def = ref.workItems.find((w) => w.id === wid)?.params.find((p) => p.key === cle);
    if (answers[key] !== null || !def || fallback.some((q) => q.key === key)) continue;
    fallback.push({ key, kind: "param", text: def.question, unit: def.unit, ...(def.choices ? { options: def.choices } : {}), ...(def.named ? { named: true } : {}), ...(def.autre ? { autre: def.autre } : {}) });
  }
  // Un ouvrage dont les lignes n'ont pas d'unité (« tôles bac acier, 10 », D-2022-071) ne lance aucune question de l'ouvrage
  // (« Surface du toit ? ») : c'est l'unité qui se demande, sur la ligne (§49.2, §51.6).
  const sansUnite = new Set(
    plan.inputs
      .map((i) => i.workItemId)
      .filter((wid) => {
        const ls = plan.lines.filter((p) => p.status === "planned" && p.workItemId === wid).map((p) => lignes.find((l) => l.id === p.ref));
        return ls.length > 0 && ls.every((l) => l && !l.unit?.trim() && !l.ligne.unite?.trim());
      }),
  );
  const deCesOuvragesSeulement = (q: Question) => {
    const sp = scopedParam(q.key);
    if (sp) return sansUnite.has(sp.workItemId);
    const nom = q.key.replace(/^param:/, "");
    const porteurs = plan.inputs.filter((i) => ref.workItems.find((w) => w.id === baseOf(i.workItemId))?.params.some((p) => p.key === nom));
    return porteurs.length > 0 && porteurs.every((i) => sansUnite.has(i.workItemId));
  };
  // « Je ne sais pas » (une réponse nulle) à une donnée de la fiche : la question reste ouverte sur sa ligne (§51.6), même
  // quand le calcul la remplace par une valeur courante (le rampant des ardoises) ; c'est le code qui la garde.
  for (const [k, v] of Object.entries(answers)) {
    if (v !== null || !k.startsWith("param:") || scopedParam(k) || fallback.some((q) => q.key === k)) continue;
    const defs = ref.workItems.filter((w) => ouvragesDuPlan.has(w.id)).flatMap((w) => w.params).filter((p) => `param:${p.key}` === k);
    // Seulement pour une donnée qu'un ouvrage du devis ne sait pas supposer (la longueur des bacs) ; la zone, qui a sa
    // valeur courante partout, reprend cette valeur, dite et modifiable.
    const def = defs.find((p) => !p.default);
    if (def) fallback.push({ key: k, kind: "param", text: def.question, unit: def.unit, ...(def.choices ? { options: def.choices } : {}), ...(def.named ? { named: true } : {}), ...(def.autre ? { autre: def.autre } : {}) });
  }
  for (const q of fallback) {
    if (deCesOuvragesSeulement(q)) continue;
    // Greg, 21 novembre 2026 : « Chaque case vide que la fiche métier exige devient une question. » L'article que le calcul ne
    // peut pas compter sans son modèle (« ardoises identiques à l'existant », banc du calcul C08) a sa question, posée par le
    // code avec les modèles de la fiche ; avant : seulement si le modèle la posait.
    // Un produit habituel PROPOSÉ (un seul chantier, « Tuiles habituelles : HP10. On le garde ? ») se confirme aussi : avant
    // (grand test du 9 décembre 2026), la question tombait et la ligne restait « Tuiles · ? », jamais réglable.
    const articleACHoisir = q.key.startsWith("product:") && (q.kind === "choose_product" || q.kind === "confirm_product");
    if (asked.some((a) => a.key === q.key) || !(q.key.startsWith("param:") || articleACHoisir)) continue;
    const m = /^param:([a-z0-9_]+)(?:@([a-z0-9_-]+))?$/.exec(q.key) ?? /^product:([a-z0-9_]+)$/.exec(q.key);
    const cle = m ? (q.key.startsWith("product:") ? `produit_${m[1]!}` : m[1]!) : q.key.replace(/[^a-z0-9_]/g, "_");
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === cle);
    // La question d'un article coché se range sur la ligne écrite de son ouvrage (la gouttière), comme celle du modèle :
    // laissée sans réponse, elle reste réglable sur la ligne, avec ses boutons (§51.6).
    const ouvrageCoche = !m?.[2] ? pourCochees.get(cle) : undefined;
    const ligne = m?.[2]
      ? (plan.lines.find((l) => l.status === "planned" && l.workItemId === m[2])?.ref.split(".")[0] ?? null)
      : ouvrageCoche
        ? (plan.lines.find((l) => l.status === "planned" && baseOf(l.workItemId) === ouvrageCoche)?.ref.split(".")[0] ?? null)
        : null;
    asked.push({ q: { cle, texte: q.text, boutons: (q.options ?? []).map((o) => ({ label: o.label, valeur: o.value })), unite: q.unit ?? null, donnee: def?.label.toLowerCase() ?? cle.replace(/_/g, " "), ligne }, key: q.key, question: q });
  }
  // Une réponse sans sa pièce (« param:faconnage » pour toutes les pièces) vaut pour chaque question de pièce (comme le calcul la lit).
  // §51.6 : une question laissée sans réponse (« je ne sais pas », null) reste ouverte sur sa ligne, orange, jusqu'à la réponse.
  const repondu = (key: string) => answers[key] !== undefined && answers[key] !== null;
  const answered = (a: Asked) => repondu(a.key) || (scopedParam(a.key) !== null && repondu(`param:${a.q.cle}`));
  // À l'ouverture, toutes les questions du modèle ; une fois qu'on répond, seules celles qu'une fourniture ou le calcul attend encore
  // (le nombre d'arêtiers ne sert plus quand l'arêtier est en zinc).
  // Encore utile : le calcul la demande, ou la donnée manque encore à un article (« dév. ? ») ; un modèle choisi peut rendre
  // une question sans objet (le recouvrement d'une tuile à blocage).
  const needed = (a: Asked) => fallback.some((q) => q.key === a.key || scopedParam(q.key)?.name === a.q.cle || q.key === `param:${a.q.cle}`);
  // Une question qu'attend une fourniture des points (la teinte, la gamme) reste : le calcul générique ne la voit pas.
  const attendPoints = new Set(points.flatMap((p) => p.attend));
  const live = asked.filter((a) => !hasAnswers || a.key.startsWith("fiche:") || a.key.startsWith("product:") || a.key.startsWith(UNITE_KEY) || attendPoints.has(a.q.cle) || (consoEnAttente && a.key === CONSUMABLES_QUESTION.key) || needed(a) || answers[a.key] === null);
  // Toujours le même ordre (Greg, 20 novembre 2026) : celui du calcul, jamais celui où le modèle a écrit ses questions.
  const rang = (a: Asked) => {
    const i = fallback.findIndex((q) => q.key === a.key || scopedParam(q.key)?.name === a.q.cle || q.key === `param:${a.q.cle}`);
    return i < 0 ? fallback.length : i;
  };
  live.sort((x, y) => rang(x) - rang(y) || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
  // La question de la fiche posée pour UNE pièce (« param:developpe@bandes-zinc__3 », « param:faconnage@couverture-zinc-
  // joint-debout ») se dit à son nom, comme le calcul la pose (« Bande de ventilation en Z : développé de la bande zinc ? »),
  // jamais avec la phrase commune de la donnée.
  const aSonNom = (q: Question): Question => {
    const piece = scopedParam(q.key);
    // Une donnée commune à plusieurs ouvrages du devis (le rampant des bacs et des ardoises) : les mots de l'ouvrage qui en a
    // besoin (sans valeur courante), jamais ceux d'un autre (« Longueur des bacs… », pas « Longueur du rampant… »).
    if (!piece && q.key.startsWith("param:")) {
      const defs = ref.workItems.filter((w) => ouvragesDuPlan.has(w.id)).flatMap((w) => w.params).filter((p) => `param:${p.key}` === q.key);
      const besoin = defs.find((p) => !p.default);
      if (besoin && defs.some((p) => p.question === q.text) && besoin.question !== q.text) return { ...q, text: besoin.question };
    }
    const ouvrage = piece && ref.workItems.find((w) => w.id === baseOf(piece.workItemId));
    const propre = ouvrage?.params.find((p) => p.key === piece!.name);
    // Déjà au nom de la pièce, mais au nom long (« Bande de ventilation …, Quartz-Zinc 0,65 mm gris : développé… ») : le nom
    // tel qu'écrit au devis, sans les données ajoutées.
    const long = piece ? plan.inputs.find((i) => i.workItemId === piece.workItemId)?.label : undefined;
    if (long && long.includes(", ") && q.text.startsWith(`${long} : `)) return { ...q, text: `${long.split(", ")[0]!} : ${q.text.slice(long.length + 3)}` };
    // Une phrase de la fiche pour cette donnée (celle de cet ouvrage, ou celle d'un autre : « Abergements, solins… » pour les
    // bacs) : la question prend celle de SON ouvrage, ses boutons, et le nom de la pièce.
    if (!piece || !ouvrage || !propre || !ref.workItems.some((w) => w.params.some((p) => p.key === piece.name && p.question === q.text))) return q;
    const nom = plan.inputs.find((i) => i.workItemId === piece.workItemId)?.label?.split(", ")[0] ?? lotLabel(ouvrage.label);
    // La phrase de la fiche dit déjà la pièce (« Fenêtre de toit : quelle taille ? ») : son nom ne se redit pas.
    if (nom && propre.question.toLowerCase().startsWith(`${nom.toLowerCase()} : `)) return q;
    return { ...q, text: nom ? questionDePiece(nom, `param:${piece.name}`, propre.question) : propre.question, ...(propre.choices ? { options: propre.choices } : {}) };
  };
  for (const a of live) a.question = aSonNom(a.question);
  // Une donnée posée une fois pour le devis (`groupe` : le pliage, le type de crochet) n'est jamais posée en plus sous son nom
  // simple : « Je ne sais pas » à la question commune la laisse ouverte, une seule fois (banc du calcul, 22 novembre 2026).
  const groupeDuNomSimple = (key: string) => {
    const m = /^param:([a-z0-9_]+)$/.exec(key);
    const g = m ? ref.workItems.flatMap((w) => w.params).find((p) => p.key === m[1] && p.groupe)?.groupe : undefined;
    return m && g ? `param:${m[1]}@${g.id}` : null;
  };
  const doublon = (a: Asked) => {
    const g = groupeDuNomSimple(a.key);
    return g !== null && (answers[g] !== undefined || live.some((x) => x.key === g));
  };
  // Les vrais doutes d'orthographe (Greg, 22 novembre 2026) : « Tu as écrit "…", c'est bien … ? », d'abord.
  const doutesOrthographe: Question[] = auPropre.doutes.map((d) => ({
    key: `${ORTHOGRAPHE_KEY}${d.mot}`,
    kind: "choose",
    text: d.question,
    options: [...d.candidats.map((c) => ({ label: c, value: c })), { label: `Non, c'est bien « ${d.mot} »`, value: d.mot }],
  }));
  // Un mot d'atelier sans indice dans son poste (Greg, 12 décembre 2026 : « Jambon : une cuvette de descente ? »).
  const doutesLexique: Question[] = parLeLexique.doutes.map((d) => ({ key: d.key, kind: "choose", text: d.texte, options: d.boutons.map((b) => ({ label: b.label, value: b.valeur })) }));
  doutesOrthographe.push(...doutesLexique);
  const questions = [...doutesOrthographe, ...live.filter((a) => !answered(a) && !doublon(a)).map((a) => a.question)];
  // Un article proposé par le cerveau de Mobiiz (`propose:<repère>`, Greg, 29 novembre 2026) : « À vérifier » avec son calcul.
  const proposeDe = (ref: string) => (typeof answers[`propose:${ref}`] === "string" ? (answers[`propose:${ref}`] as string) : undefined);
  const viewLines = generiques().map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantity, unit: l.unit, confirmed: input.lines?.get(l.id)?.confirmed ?? false, enteredByArtisan: (input.lines?.get(l.id)?.enteredByArtisan ?? false) || l.ligne.alaMain === true, aLaMain: (input.lines?.get(l.id)?.aLaMain ?? false) || l.ligne.alaMain === true, ...(proposeDe(l.ligne.ref) ? { propose: proposeDe(l.ligne.ref)! } : {}) }));
  const view = artisanView(viewLines, validation, { needs: engine.needs, questions, declined: engine.declined }, { plan, roles: roleOf, ref });
  const raw = purchaseView(view, { ...engine, questions }, { plan, roles: roleOf, ref, validation });
  const purchase = finishPurchase(raw, { ref, plan, lignes, asked: live, posees: asked, connues: donneesConnues(ref, answers, input.preferences), answers, validated: input.validated, interdits: input.interdits !== false, customProducts: engine.customProducts, engine: [...engine.needs, ...(engine.unknowns ?? [])], precisionWaits, answers_: answers, notes: lecture.notes, points });
  // Une question close sans réponse (null) qu'aucune ligne n'attend (le calcul a sa valeur par défaut) ne bloque pas l'envoi :
  // elle n'a plus de ligne orange où se régler. Celle qu'une ligne attend reste, avec ses boutons sur la ligne (§51.6).
  const waited = new Set(purchase.toBuy.flatMap((b) => b.waitsOn ?? []));
  const kept = purchase.questions.filter((d) => !(d.question && answers[d.question.key] === null && !waited.has(d.question.key)));
  const canValidate = purchase.toBuy.length + purchase.toQuote.length > 0 && kept.every((q) => q.lineIds.length === 0 && !q.question) && purchase.toBuy.every((b) => b.state === "ready");
  const sansCommune = kept.length === purchase.questions.length ? purchase : { ...purchase, questions: kept, canValidate };
  // LIVRAISON (Greg, 30 novembre 2026) : la commune se demande en DERNIER, une fois toutes les questions du quantitatif
  // terminées, et seulement si ni l'adresse, ni le devis, ni la dictée ne la donnent. Elle ne bloque jamais l'envoi.
  // L'EXPOSITION : demandée une fois (sauf si le devis, la dictée ou une réponse la dit déjà), avant l'envoi, quand un
  // ouvrage du chantier en dépend.
  // La couverture seulement (le NF DTU 40.11 et le zinc) : la « zone » d'un autre métier (zone de pose…) n'est pas l'exposition.
  // Seulement un ouvrage CALCULÉ d'après une mesure (m², ml) : une quantité écrite telle quelle (« 1 200 ardoises ») ne dépend
  // pas de l'exposition, et rien ne se demande pour elle.
  // LE COUVREUR CHOISIT (Greg, 30 novembre 2026) : un ouvrage dont un choix remplace l'exposition (le crochet, la bobine) n'en
  // a besoin que si l'artisan a répondu « Je ne sais pas » à ce choix.
  const exposeMesure = (l: (typeof plan.lines)[number]) => {
    if (l.status !== "planned" || l.measures !== true) return false;
    const w = ref.workItems.find((x) => x.id === baseOf(l.workItemId));
    if (!w?.params.some((p) => p.key === "zone" || p.key === "situation" || p.key === "region_ardoise")) return false;
    const remplacants = w.params.filter((p) => p.remplaceExposition);
    if (remplacants.length === 0) return true;
    // Un choix qui a sa propre valeur prudente sur « Je ne sais pas » (`inconnu` : 40 cm de crochets de gouttière) ne fait
    // jamais demander la zone.
    // Un choix jamais demandé (`neverAsk` : la valeur de la région, l'espacement des crochets de gouttière) ne fait jamais
    // demander la zone non plus.
    return remplacants.some((p) => !p.inconnu && !p.neverAsk && (answers[`param:${p.key}`] === null || answers[scopedKey(p.key, l.workItemId)] === null));
  };
  const dependDeLExposition = ref.trade === "roofing" && plan.lines.some(exposeMesure);
  const expositionDite =
    answers[EXPOSITION_KEY] !== undefined ||
    zoneParLAdresse ||
    ["param:zone", "param:situation", "param:region_ardoise"].some((k) => answers[k] !== undefined && answers[k] !== null) ||
    plan.inputs.some((i) => ["zone", "situation", "region_ardoise"].some((k) => i.params[k]?.origin === "devis"));
  // LE COUVREUR CHOISIT, MOBIIZ CALCULE (Greg, 30 novembre 2026) : chaque choix de l'artisan (`demandee`) pas encore dit est
  // une question à boutons, posée juste après la question de son ouvrage qui le précède dans la fiche (le choix de l'ardoise,
  // puis la taille des crochets ; le façonnage, puis la bobine, puis l'épaisseur). En attendant, la liste se calcule avec la
  // règle de secours et ne part pas. Lu au devis, dit, ou habitude de l'entreprise : jamais demandé.
  const choixAPoser: Decision[] = [];
  const motsDuChoix = new Map<string, string>();
  if (input.demanderLaCommune === true) {
    const vus = new Set<string>();
    for (const i of plan.inputs) {
      const w = ref.workItems.find((x) => x.id === baseOf(i.workItemId));
      // Un ouvrage écrit, ou coché dans « Suggestions » (les tubes de descente, D46-r26) : ses choix se demandent aussi.
      if (!w || !(plan.lines.some((l) => l.status === "planned" && l.workItemId === i.workItemId) || i.mentioned.length > 0)) continue;
      for (const d of w.params) {
        if (!d.demandee || vus.has(d.key) || i.params[d.key] || answers[`param:${d.key}`] !== undefined || answers[scopedKey(d.key, i.workItemId)] !== undefined) continue;
        if (plan.context.facts.some((f) => f.key === d.key && (!f.workItemId || f.workItemId === i.workItemId))) continue;
        // L'habitude de l'entreprise vaut réponse (Greg, 6 décembre 2026 : « 9 cm, comme d'habitude », puis la question
        // quand même) : la même recherche que le calcul (lot, groupe, puis la donnée seule).
        const prefs = input.preferences?.params;
        if (prefs && (prefs[`${d.key}@${baseOf(i.workItemId)}`] ?? (d.groupe ? prefs[`${d.key}@${d.groupe.id}`] : undefined) ?? prefs[d.key]) !== undefined) continue;
        if (d.siEmplacement && !d.siEmplacement.some((e) => i.mentioned.includes(e) || plan.lines.some((l) => l.status === "planned" && l.workItemId === i.workItemId && l.slot === e))) continue;
        if (d.siOuvrage && !plan.lines.some((l) => l.status === "planned" && d.siOuvrage!.includes(baseOf(l.workItemId)))) continue;
        if (d.askOnlyAfter) {
          const dite = i.params[d.askOnlyAfter.param]?.value;
          const repondue = (answers[`param:${d.askOnlyAfter.param}`] as { value?: string } | null | undefined)?.value;
          if ((repondue ?? dite) !== d.askOnlyAfter.value) continue;
        }
        vus.add(d.key);
        // Déjà demandée par le calcul (« Longueur d'arêtier ? ») : une seule question, avec les mots du choix.
        const dejaLa = sansCommune.questions.find((q) => q.question && new RegExp(`^(?:engine:)?param:${d.key}(?:@|$)`).test(q.question.key));
        if (dejaLa?.question) {
          motsDuChoix.set(dejaLa.key, d.question);
          continue;
        }
        const selon = d.questionSelon ? (i.params[d.questionSelon.param]?.value ?? (answers[`param:${d.questionSelon.param}`] as { value?: string } | undefined)?.value) : undefined;
        const text = (selon !== undefined ? d.questionSelon!.textes[selon] : undefined) ?? d.question;
        choixAPoser.push({ key: `engine:param:${d.key}`, state: "missing", title: d.label, text, lineIds: [], primary: null, secondary: [], question: { key: `param:${d.key}`, kind: "param", text, unit: d.unit, options: (d.choices ?? []).map((c) => ({ label: c.label, value: c.value })), ...(d.hint ? { hint: d.hint } : {}), ...(d.named ? { named: true } : {}), ...(d.autre ? { autre: d.autre } : {}) } });
      }
    }
  }
  // Un choix qui décide d'autres questions (`retient`) : tant qu'il attend, elles ne se posent pas sur les lignes de ses ouvrages.
  const retenues = (q: Decision): boolean => {
    if (!q.question || choixAPoser.length === 0) return false;
    const cle = q.question.key.replace(/^engine:/, "");
    const nom = /^param:([a-z_]+)/.exec(cle)?.[1];
    if (!nom) return false;
    return choixAPoser.some((c) => {
      const def = ref.workItems.flatMap((w) => w.params).find((p) => `param:${p.key}` === c.question?.key);
      if (!def?.retient?.includes(nom) || !def.siOuvrage) return false;
      const lignesOuvrage = plan.lines.filter((l) => l.status === "planned" && def.siOuvrage!.includes(baseOf(l.workItemId))).map((l) => l.ref);
      const autres = plan.lines.filter((l) => l.status === "planned" && !def.siOuvrage!.includes(baseOf(l.workItemId)) && ref.workItems.find((w) => w.id === baseOf(l.workItemId))?.params.some((p) => p.key === nom));
      return q.lineIds.length > 0 ? q.lineIds.every((id) => lignesOuvrage.includes(id)) : autres.length === 0;
    });
  };
  const rangDansSonOuvrage = (cle: string) => Math.max(-1, ...ref.workItems.map((w) => w.params.findIndex((p) => `param:${p.key}` === cle.replace(/^engine:/, "").replace(/@.*$/, ""))));
  const questionsAvecChoix = sansCommune.questions.filter((q) => !retenues(q)).map((q) => (motsDuChoix.has(q.key) && q.question ? { ...q, text: motsDuChoix.get(q.key)!, question: { ...q.question, text: motsDuChoix.get(q.key)! } } : q));
  for (const c of choixAPoser) {
    const rang = rangDansSonOuvrage(c.key);
    const avant = questionsAvecChoix.map((q, n) => ({ n, r: q.question ? rangDansSonOuvrage(q.question.key) : -1 })).filter((x) => x.r >= 0 && x.r < rang).map((x) => x.n);
    questionsAvecChoix.splice(avant.length ? Math.max(...avant) + 1 : 0, 0, c);
  }
  const avecChoix = choixAPoser.length || motsDuChoix.size ? { ...sansCommune, canValidate: false, questions: questionsAvecChoix } : sansCommune;
  // L'EXPOSITION NE SE DEMANDE PLUS (Greg, 13 décembre 2026 : « 4 questions au plus », « tout ce qui a une valeur par défaut
  // sûre part directement avec une ⓘ modifiable ») : avant (30 novembre), « Exposition du chantier ? » à boutons, la liste
  // orange « à vérifier » en attendant. Maintenant : le calcul en site exposé, le plus prudent (le seul qui majore le
  // recouvrement : jamais une ardoise de moins), dit par une ⓘ ; « Modifier » rouvre les trois choix.
  const expositionDemandee = false;
  const avecExposition =
    expositionDemandee && input.demanderLaCommune === true && dependDeLExposition && !expositionDite
      ? {
          ...avecChoix,
          canValidate: false,
          questions: [
            ...avecChoix.questions,
            {
              key: `engine:${EXPOSITION_KEY}`,
              state: "missing" as const,
              title: "Ton chantier",
              text: QUESTION_EXPOSITION,
              lineIds: [],
              primary: null,
              secondary: [],
              question: { key: EXPOSITION_KEY, kind: "param" as const, text: QUESTION_EXPOSITION, options: CHOIX_EXPOSITION.map((c) => ({ label: c.label, value: c.value })) },
            },
          ],
        }
      : avecChoix;
  // « Je ne sais pas » : les lignes des ouvrages qui en dépendent le disent, « À vérifier » (jamais un fait au PDF).
  const ouvragesExposes = new Set(plan.lines.filter(exposeMesure).map((l) => l.ref));
  const regleExposition: RuleToConfirm = { key: "exposition:prudente", text: "Exposition non dite : calcul en site exposé, le plus prudent : à vérifier", local: true, said: true };
  const regleEnAttente: RuleToConfirm = { key: "exposition:prudente", text: "Exposition pas encore dite : calcul en site exposé, le plus prudent : à vérifier", local: true, said: true };
  const prudente = answers[EXPOSITION_KEY] === null || (prudenceEnAttente && avecExposition !== avecChoix);
  const regle = answers[EXPOSITION_KEY] === null ? regleExposition : regleEnAttente;
  // Les valeurs par défaut dites et la zone de la commune : une ⓘ sur la ligne, « Modifier » rouvre leur question.
  const zoneDite =
    ref.trade === "roofing" && parcours && !dejaDite?.some((f) => f.key === "zone") && !zoneParLAdresse && !devisDitLExposition
      ? { texte: zoneDeLaCommuneConnue?.evidence ?? "Zone 3 par prudence, tant que la commune n'est pas dite", cle: COMMUNE_KEY, sur: /^Ardoises (?!pour)/i }
      : null;
  const avecLesDefautsDits = <T extends typeof avecExposition>(e: T): T => ({
    ...e,
    toBuy: e.toBuy.map((b) => {
      const dits = [...(b.lineIds.length ? b.lineIds.flatMap((id) => defautsDits.get(id) ?? []) : tousLesDefautsDits), ...(zoneDite && b.lineIds.some((id) => ouvragesExposes.has(id)) ? [zoneDite] : [])].filter((d, n, tous) => d.sur.test(b.label) && tous.findIndex((x) => x.texte === d.texte) === n);
      // Passe 2 (cas T26 du banc : « Ardoises 30x20 · 18 pièces » portait « Tes m² comprennent l'égout ; pente 45° ; rampant… ») :
      // un nombre que l'artisan a dit n'est le fruit d'aucun calcul ; il ne porte aucune valeur par défaut d'un calcul.
      if (dits.length === 0 || (b.kind === "direct" && b.needIds.length === 0)) return b;
      return { ...b, hypotheses: [...new Set([...(b.hypotheses ?? []), ...dits.map((d) => d.texte)])], ...(b.hypotheseCle ? {} : { hypotheseCle: dits[0]!.cle }), defautsModifiables: [...(b.defautsModifiables ?? []), ...dits.flatMap((d) => { const choix = choixDuDefaut(d.cle); return choix.length ? [{ texte: d.texte, cle: d.cle, choix }] : []; })] };
    }),
  });
  const expositionParDefaut = prudenceEnAttente && answers[EXPOSITION_KEY] === undefined;
  // Les tuiles se comptent d'après leur modèle : ni le vent ni la zone n'y changent rien, leur ligne n'en parle plus.
  const ditExposition = { texte: expositionDeduite?.evidence ?? "Site exposé, le plus prudent, par défaut", cle: EXPOSITION_KEY, sur: /^Ardoises (?!pour)/i };
  // Les choix d'une valeur par défaut : ceux de sa donnée dans la fiche du métier, ou les trois expositions.
  function choixDuDefaut(cle: string): { label: string; value: string }[] {
    if (cle === EXPOSITION_KEY) return CHOIX_EXPOSITION.map((c) => ({ label: c.label.replace(/ \(.*$/, ""), value: c.value }));
    const nom = cle.replace(/^param:/, "").replace(/@.*$/, "");
    if (nom === cle) return [];
    const def = ref.workItems.flatMap((w) => w.params).find((p) => p.key === nom && (p.choices?.length ?? 0) > 0) ?? ref.workItems.flatMap((w) => w.params).find((p) => p.key === nom && p.groupe);
    return (def?.choices ?? []).map((c) => ({ label: c.label, value: c.value }));
  }
  const sansCommuneAvecExposition = avecLesDefautsDits(
    prudente && !expositionParDefaut
      ? { ...avecExposition, toBuy: avecExposition.toBuy.map((b) => (b.lineIds.some((id) => ouvragesExposes.has(id)) ? { ...b, rules: [...(b.rules ?? []), regle], toConfirm: [...(b.toConfirm ?? []), regle] } : b)) }
      : expositionParDefaut
        ? { ...avecExposition, toBuy: avecExposition.toBuy.map((b) => (b.lineIds.some((id) => ouvragesExposes.has(id)) && ditExposition.sur.test(b.label) ? { ...b, hypotheses: [...new Set([...(b.hypotheses ?? []), ditExposition.texte])], defautsModifiables: [...(b.defautsModifiables ?? []), { texte: ditExposition.texte, cle: EXPOSITION_KEY, choix: choixDuDefaut(EXPOSITION_KEY) }] } : b)) }
        : avecExposition,
  );
  // La commune vient EN DERNIER (Greg, 30 novembre 2026) : après les questions, ET après l'étape « Suggestions » (une case
  // cochée pose encore ses questions : la longueur des rives, le nombre de descentes).
  const casesDites = suggestionsChoisies(answers[SUGGESTIONS_DITES]);
  const pasDite = (o: { key: string }) => !o.key.split("+").every((k) => casesDites.has(k));
  const suggestionsReglees = answers[SUGGESTIONS_KEY] !== undefined || suggestionsDuPlan(ref, plan).filter(pasDite).length === 0;
  const plusRienADemander = sansCommuneAvecExposition.questions.every((q) => !q.question) && suggestionsReglees;
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir) : la commune ne se demande plus dans la discussion (elle ne servait qu'à la
  // zone du DTU, prise à défaut avec une ⓘ) ; elle se demande à l'envoi, pour la livraison (« Commune du chantier ? »).
  const communeDansLaDiscussion = false as boolean;
  let final =
    communeDansLaDiscussion && input.demanderLaCommune === true && !communeConnue && plusRienADemander && answers[COMMUNE_KEY] === undefined && sansCommuneAvecExposition.toBuy.length + sansCommuneAvecExposition.toQuote.length > 0
      ? {
          ...sansCommuneAvecExposition,
          livraison: { key: `engine:${COMMUNE_KEY}`, state: "missing" as const, title: "Livraison", text: QUESTION_COMMUNE, lineIds: [], primary: null, secondary: [], question: { key: COMMUNE_KEY, kind: "param" as const, text: QUESTION_COMMUNE, named: true, options: [] } },
        }
      : !communeConnue && answers[COMMUNE_KEY] === undefined
        ? { ...sansCommuneAvecExposition, communeInconnue: true as const }
        : sansCommuneAvecExposition;
  // Étape « Suggestions » : tant que l'artisan n'a pas répondu, l'écran la montre avant les questions de précision (point 14),
  // qui ne portent ensuite que sur la liste, cases cochées comprises (point 16). Elle ne bloque rien : sans réponse, rien
  // n'est ajouté (« ce qui est coché s'ajoute, le reste est ignoré »).
  // Les consommables de pose liés à un article écrit (silicone, vis, pattes) : ceux que le calcul compterait sur un
  // « oui », proposés en cases, une case par article (le silicone de deux pièces : une seule case).
  const consommables = (): { key: string; label: string; categorie: string }[] => {
    if (fiche || plan.inputs.length === 0 || answers[`param:${CONSUMABLES_KEY}`] !== undefined) return [];
    const avec = computeWithAnswers(ref, plan, { ...answers, [`param:${CONSUMABLES_KEY}`]: { value: "1", unit: "u" } }, input.preferences ?? {}, options, given);
    const parNom = new Map<string, string[]>();
    const familleDe = new Map<string, string>();
    for (const n of avec.needs) {
      // Faux couvreur r3-G1 (30 novembre 2026) : les pointes des pattes proposées sans aucune patte dans la liste ; cochées,
      // elles restaient « à chiffrer » avec « Calcul impossible ». Un consommable qui ne se calcule pas sur un « oui » (il
      // part d'un besoin absent) n'est pas proposé.
      if (!n.consumable || n.status === "unknown") continue;
      const cle = `${baseOf(n.workItemId)}/${n.slot}`;
      const nom = n.label.replace(/\s*\?.*$/, "").trim() || n.slotLabel;
      if (!familleDe.has(nom)) familleDe.set(nom, n.family);
      if (!parNom.get(nom)?.includes(cle)) parNom.set(nom, [...(parNom.get(nom) ?? []), cle]);
    }
    return [...parNom].map(([label, cles]) => ({ key: cles.join("+"), label, categorie: categorieDeSuggestion(familleDe.get(label) ?? "") }));
  };
  const suggestionsBrutes = answers[SUGGESTIONS_KEY] === undefined ? rangerLesSuggestions([...suggestionsDuPlan(ref, plan), ...consommables()].filter(pasDite)) : [];
  // QUANTITÉS DÉJÀ CALCULÉES (Greg, 11 décembre 2026 : « Mobiiz les propose en cases à cocher, quantités déjà calculées, rien
  // n'est ajouté sans coche ») : une fois les questions finies, chaque case dit ce qu'elle ajouterait (« 9 longueurs de 2 m ») ;
  // le calcul se refait une fois, toutes cases cochées, sans rien changer à la liste. Une case qui attend une donnée de plus
  // (la longueur des rives) ne dit rien : sa question vient une fois cochée.
  const suggestions = (() => {
    // Le lieu (exposition, commune) ne change pas ce qu'une case ajoute : seules les questions du calcul attendent.
    if (suggestionsBrutes.length === 0 || questions.some((q) => !q.key.startsWith("chantier:"))) return suggestionsBrutes;
    const cles = new Set(suggestionsBrutes.flatMap((x) => x.key.split("+")));
    const planAvec: QuotePlan = {
      ...plan,
      inputs: plan.inputs.map((i) => {
        const work = ref.workItems.find((w) => w.id === baseOf(i.workItemId));
        const ajout = (work?.slots ?? []).filter((x) => cles.has(`${work!.id}/${x.key}`) && !i.mentioned.includes(x.key)).map((x) => x.key);
        return ajout.length ? { ...i, mentioned: [...i.mentioned, ...ajout] } : i;
      }),
    };
    const avec = computeWithAnswers(ref, planAvec, { ...answers, [`param:${CONSUMABLES_KEY}`]: { value: "1", unit: "u" } }, input.preferences ?? {}, options, given);
    return suggestionsBrutes.map((x) => {
      const parts = x.key.split("+");
      const besoins = avec.needs.filter((n) => parts.includes(`${baseOf(n.workItemId)}/${n.slot}`) && n.status !== "unknown" && n.purchase?.order);
      const unite = besoins[0]?.purchase?.order.unit;
      if (!unite || besoins.some((n) => n.purchase!.order.unit.many !== unite.many)) return x;
      const total = besoins.reduce((sum, n) => sum + Number(n.purchase!.order.count), 0);
      if (!(total > 0)) return x;
      const [entier, decimales] = String(total).split(".");
      return { ...x, quantite: `${entier!.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}${decimales ? `,${decimales}` : ""} ${total === 1 ? unite.one : unite.many}` };
    });
  })();
  // UN ARTICLE ÉCRIT NE DISPARAÎT JAMAIS (§49.1 ; retour de Greg du 18 novembre 2026, D-2026-024 : « tout ce qui fait partie
  // du devis doit être pris en considération, l'analyse doit être complète »). Une ligne que le devis dit « fourniture »
  // (ou « fourniture et pose ») et dont la lecture n'a tiré aucun article n'est pas une ligne « sans fourniture » : elle
  // reste dans la liste, « à chiffrer », avec ses mots et sa mesure. Avant : rangée avec la pose et la main-d'œuvre, repliée
  // sous « N lignes sans fourniture », donc oubliée.
  const mesureDe = (l: (typeof lignes)[number]) => [l.quantity?.trim(), l.unit?.trim()].filter(Boolean).join(" ");
  // Ni une ligne dont un article a bien été lu et attend seulement une réponse (recette en ligne du 19 novembre 2026).
  const aUnArticle = (l: (typeof lignes)[number]) => lignes.some((o) => o.fourniture && o.ligne.ref === l.ligne.ref);
  // Un article que l'artisan a compté lui-même (« 200 pattes ») remplace le calcul : sa quantité est finale.
  const comptesDits = parLesMots.dejaComptes.filter((d) => d.dit);
  if (comptesDits.length) final = { ...final, toBuy: final.toBuy.filter((b) => !comptesDits.some((d) => d.regle.articles.some((a) => a.nom.test(normalizeText(b.label))) && !b.lineIds.some((id) => lignes.some((l) => l.id === id && l.ligne.ref === d.dit!.ref)))) };
  const dejaComptes = parLesMots.dejaComptes.filter((d) => !d.dit).map((d) => ({ cle: d.regle.ouvrage, texte: phraseDejaCompte(d, final.toBuy) }));
  // Sur leurs lignes aussi : l'artisan voit où sont ses pattes, et les change là (− / +).
  for (const d of parLesMots.dejaComptes.filter((x) => !x.dit)) final = { ...final, toBuy: final.toBuy.map((b) => (d.regle.articles.some((a) => a.nom.test(normalizeText(b.label))) ? { ...b, hypotheses: ["Tu les as demandées : elles sont comptées ici", ...(b.hypotheses ?? [])], hypotheseVisible: true as const } : b)) };
  const oubliees = lignes.filter((l) => !l.fourniture && !aUnArticle(l) && (l.ligne.role === "fourniture" || l.ligne.role === "fourniture_et_pose") && !SANS_ACHAT.test(normalizeText(l.designation)) && !final.toQuote.some((t) => t.lineIds.includes(l.id)) && !final.toBuy.some((b) => b.lineIds.includes(l.id)));
  // « Je dois refaire un toit » (Greg, 24 décembre 2026) : un ouvrage dit sans sa matière n'est PAS une ligne de la liste ; il
  // n'est que la question du métier (« Ton toit, tu le refais en quoi ? »), jusqu'à la réponse.
  const enGuidage = (l: (typeof lignes)[number]) => !!l.ligne.dite && !l.ligne.alaMain && !!ouvrageVagueDit(ref.trade, l.ligne.designation);
  const aChiffrer = oubliees.filter((l) => !enGuidage(l));
  const complet = aChiffrer.length === 0 ? final : { ...final, toQuote: [...final.toQuote, ...aChiffrer.map((l) => ({ key: `line:${l.id}`, label: l.designation.trim(), measure: mesureDe(l), reason: l.ligne.illisible ? LIGNE_ILLISIBLE : l.ligne.alaMain ? LIGNE_GARDEE : LIGNE_NON_CHIFFREE, lineIds: [l.id] }))] };
  // UN MOT INCONNU (Greg, 13 décembre 2026, point 11) : une ligne DITE que rien ne range garde ses mots et UNE question courte à
  // boutons ; la réponse va à l'entreprise (habitude) et la question ne revient plus.
  const motsInconnus: Question[] = oubliees
    // Ni une ligne déjà réglée : par la réponse de ce chantier, par celle de l'entreprise (mémoire), ou gardée telle quelle.
    .filter((l) => l.ligne.dite && !l.ligne.alaMain && !answers[cleDuMotInconnu(l.ligne.designation)] && (!input.preferences?.params?.[cleDuMotInconnu(l.ligne.designation)] || input.preferences.params[cleDuMotInconnu(l.ligne.designation)] === "retirer" || estUnMotDuMetier(ref.trade, l.ligne.designation) || !!ouvrageVagueDit(ref.trade, l.ligne.designation)))
    .map((l) => {
      // L'OUVRAGE DIT SANS SA MATIÈRE (passe du 24 décembre 2026, L04 : « je dois refaire un toit ») : la question du métier
      // et ses boutons (données du métier, `referential/guidage.ts`), jamais « « Toit » : c'est quoi ? ».
      const vague = ouvrageVagueDit(ref.trade, l.ligne.designation);
      if (vague) return { key: cleDuMotInconnu(l.ligne.designation), kind: "choose" as const, text: vague.question, options: vague.choix.map((c) => ({ label: c.label, value: c.valeur })) };
// JAMAIS « C'EST QUOI ? » POUR UN MOT DU MÉTIER (test réel de Greg, 26 décembre 2026) : un mot à plusieurs sens a ses boutons
      // (« Tu parles de quelles pattes ? ») ; un article connu dit sans sa quantité a sa question (« Combien de noquets ? »).
      const key = cleDuMotInconnu(l.ligne.designation);
      const ambigu = motAmbigu(ref.trade, l.ligne.designation);
      if (ambigu) return { key, kind: "choose" as const, text: ambigu.question, options: ambigu.choix.map((c) => ({ label: c.label, value: c.valeur })) };
      const article = l.ligne.quantite === null ? articleDuMetier(ref.trade, l.ligne.designation) : null;
      if (article) return { key, kind: "param" as const, text: article.question, unit: article.unite === "ml" ? "m" : article.unite === "m²" ? "m2" : "u" };
      // Un mot vraiment inconnu : les boutons disent ce qu'ils font de l'ARTICLE. RÈGLE CHANGÉE : avant, « « X » : c'est quoi ? »,
      // « Garder tel quel » / « Retirer » (la question, ou l'article ?).
      return { key, kind: "choose" as const, text: `« ${motsCourts(l.ligne.designation)} » : je l'ajoute ?`, options: [{ label: "Oui, avec mes mots", value: "garder" }, { label: "Non, pas dans la liste", value: "retirer" }] };
    });
  doutesOrthographe.push(...parLesMots.questions);
  doutesOrthographe.push(...motsInconnus.filter((q, i, a) => a.findIndex((x) => x.key === q.key) === i));
  // LA QUESTION DE FIN DE GUIDAGE (Greg, 24 décembre 2026) : à l'artisan GUIDÉ seulement (son ouvrage vague a reçu sa réponse),
  // une seule fois (sa réponse est gardée), en DERNIER (aucune autre question n'attend), quand l'ouvrage a sa mesure et que
  // rien de ce qu'elle propose n'est dit. Jamais à celui qui a dicté son chantier.
  const guide = input.lecture.lignes.some((l) => l.dite && !l.alaMain && !!ouvrageVagueDit(ref.trade, l.designation) && !!answers[cleDuMotInconnu(l.designation)]);
  if (guide && doutesOrthographe.length === 0 && !complet.questions.some((q) => q.question) && complet.toBuy.some((b) => b.quantity !== null && b.quantity !== undefined)) {
    const dit = sansAccent(lectureDite.lignes.map((l) => l.designation).join(" \n ").toLowerCase());
    const fin = questionsDeFinDuMetier(ref.trade).find((f) => answers[`${MOT_INCONNU_KEY}${f.cle}`] === undefined && !f.dejaDit.some((m) => new RegExp(`(?:^|[^a-z])${m}`).test(dit)));
    if (fin) doutesOrthographe.push({ key: `${MOT_INCONNU_KEY}${fin.cle}`, kind: "choose" as const, text: fin.question, options: fin.choix.map((c) => ({ label: c.label, value: c.valeur })) });
  }
  const dites = new Set(oubliees.map((l) => l.id));
  const sansFourniture = lignes.filter((l) => !l.fourniture && !dites.has(l.id)).map((l) => ({ lineId: l.id, label: l.designation.trim(), measure: mesureDe(l) || null }));
  // Les doutes d'orthographe (Greg, 22 novembre 2026) sont des questions de la liste aussi : le serveur, l'écran et l'envoi
  // les voient ; tant qu'ils attendent leur réponse, rien ne part.
  const doutesDeLaListe = doutesOrthographe
    .filter((q) => !complet.questions.some((d) => d.key === q.key))
    .map((q) => ({ key: q.key, state: "missing" as const, title: q.text, text: q.text, lineIds: [] as string[], primary: null, secondary: [], question: q }));
  const avecDoutes = doutesDeLaListe.length === 0 ? complet : { ...complet, questions: [...doutesDeLaListe, ...complet.questions], canValidate: false };
  // La commune vient après l'étape « Suggestions » (Greg, 30 novembre 2026 ; faux couvreur G2) : tant qu'elle attend, pas de commune.
  const sansCommuneAvant = suggestions.length > 0 ? (({ livraison: _l, ...reste }) => reste)(avecDoutes) : avecDoutes;
  // La commune vient TOUJOURS en dernier, tous métiers (Greg, 5 décembre 2026) : une question encore ouverte (le rouleau d'un
  // article au m²) la fait attendre. Elle ne bloque jamais rien (hors des questions).
  const avecRouleaux = parRouleaux(sansCommuneAvant, answers);
  const vue = avecRouleaux.livraison && avecRouleaux.questions.some((q) => q.question) ? (({ livraison: _l, ...reste }) => reste)(avecRouleaux) : avecRouleaux;
  // L'ⓘ du lexique (Greg, 12 décembre 2026 : « « jambon » = cuvette de descente ») sur l'article qu'il nomme, dans l'appli
  // seulement (jamais chez le négoce).
  const avecLexique = parLeLexique.infos.size === 0 ? vue : { ...vue, toBuy: vue.toBuy.map((b) => {
    const refs = new Set(lignes.filter((l) => b.lineIds.includes(l.id)).map((l) => l.ligne.ref));
    const nom = normalizeText(b.label);
    const dites = [...refs].flatMap((r) => parLeLexique.infos.get(r) ?? []).filter((i) => {
      const [, mot = "", concept = ""] = /« (.+) » = (.+)$/.exec(i) ?? [];
      return [mot, concept.split(" ")[0] ?? ""].some((w) => w && nom.includes(normalizeText(w)));
    });
    return dites.length ? { ...b, hypotheses: [...new Set([...dites, ...(b.hypotheses ?? [])])] } : b;
  }) };
  // UNE QUESTION N'EST JAMAIS POSÉE DEUX FOIS (Greg, 14 décembre 2026 : « une information dite ne se redemande jamais »,
  // « Je ne sais pas » compris). Une donnée répondue pour tout le chantier (`param:X`) ou pour son groupe (`param:X@groupe` :
  // le raccord de toutes les fenêtres, le pliage de toutes les pièces) ne revient jamais sous l'autre forme. Seule une donnée
  // propre à UNE pièce ou à UN ouvrage (le développé de la rive, puis celui de la noue) se demande pour chacun.
  const portee = (k: string) => {
    const m = /^param:([a-z0-9_]+)(?:@(.+))?$/.exec(k);
    if (!m) return null;
    const groupe = m[2] !== undefined && ref.workItems.some((w) => w.params.some((p) => p.key === m[1] && p.groupe?.id === m[2]));
    return { base: m[1]!, commune: m[2] === undefined || groupe };
  };
  const communesRepondues = new Set(Object.keys(answers).flatMap((k) => { const p = portee(k); return p?.commune ? [p.base] : []; }));
  // Même règle pour le produit : « Quelle ardoise ? Donne son format. » (`product:ardoise`) déjà posée ou répondue, la question
  // du modèle sur la même chose sous une clé à lui (`fiche:ardoise_raccord`, « Quelle ardoise ? ») n'est pas reposée
  // (recette R06 et R14 à la vraie IA, 14 décembre 2026).
  const produits = new Set([...Object.keys(answers), ...questions.map((q) => q.key)].flatMap((k) => (k.startsWith("product:") ? [k.slice("product:".length)] : [])));
  const memeProduit = (q: Question) => {
    const m = /^fiche:([a-z]+)_/.exec(q.key);
    return m !== null && produits.has(m[1]!) && new RegExp(`^quel(?:le)?s? ${m[1]}s?\\b`).test(normalizeText(q.text));
  };
  const deuxFois = (d: { question?: Question | null }) => {
    const k = d.question?.key;
    if (!k || k in answers) return false;
    if (memeProduit(d.question!)) return true;
    const p = portee(k);
    return p !== null && p.commune && communesRepondues.has(p.base);
  };
  const finale = avecLexique.questions.some(deuxFois) ? { ...avecLexique, questions: avecLexique.questions.filter((d) => !deuxFois(d)) } : avecLexique;
  return { plan, validation, roles, view, purchase: finale, questions: questions.filter((q) => !deuxFois({ question: q })), lignes, sansFourniture, suggestions, ...(dejaComptes.length ? { dejaComptes } : {}) };
}

/**
 * UN ARTICLE AU M² QUE LA FICHE NE CONNAÎT PAS (Greg, 30 novembre 2026 : « Natte, faîtage et rives : Mobiiz pose les
 * questions de dimension au lieu de les laisser sans quantité. ») : « Natte de structure, 204 m² » ne se charge pas
 * dans un camion. Mobiiz demande ce que fait un rouleau (ou un paquet), puis compte : 204 m² en rouleaux de 25 m² = 9
 * rouleaux. De l'arithmétique seulement, aucune règle de métier ; « Je ne sais pas » : la ligne reste à chiffrer.
 */
export const ROULEAU_KEY = "rouleau:";
function parRouleaux(purchase: PurchaseView, answers: Answers): PurchaseView {
  const m2 = (mesure: string) => /^([\d\s]+(?:[.,]\d+)?)\s*m²$/.exec(mesure.trim());
  const nombre = (a: unknown) => {
    const v = typeof a === "string" ? a : a && typeof a === "object" && "value" in a ? String((a as { value: string }).value) : "";
    const n = Number(v.replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const toBuy = [...purchase.toBuy];
  const toQuote: typeof purchase.toQuote = [];
  const questions = [...purchase.questions];
  for (const q of purchase.toQuote) {
    const m = m2(q.measure);
    const ligne = q.lineIds[0];
    if (!m || !ligne || q.lineIds.length !== 1 || !q.key.startsWith("line:")) {
      toQuote.push(q);
      continue;
    }
    const cle = `${ROULEAU_KEY}${ligne}`;
    const nom = normalizeText(q.label);
    const mot = /natte|ecran|film|membrane|pare|feutre|rouleau|bache|epdm|lé/.test(nom) ? "rouleau" : /\b(?:liteaux?|contre[- ]liteaux?|voliges?|tuiles?|ardoises?|chevrons?|zinc|cuivre|quartz|plomb|habillages?)\b/.test(nom) ? null : "paquet";
    // Recette de lancement (Greg, 12 décembre 2026, R20 et R23) : « Habillage des jouées en zinc : un paquet fait combien de
    // m² ? », « Liteaux : un paquet fait combien de m² ? » : un couvreur ne comprend pas. Le zinc (ou le cuivre) au m² se
    // commande en feuilles de 2 × 1 m (§48.6), arrondi au-dessus ; le reste (liteaux, tuiles) part avec sa surface, le négoce
    // compte, sans question.
    if (!mot) {
      const metal = /\b(zinc|cuivre|quartz)\b/.exec(nom)?.[1];
      if (metal) {
        const surface = Number(m[1]!.replace(/\s/g, "").replace(",", "."));
        const n = Math.ceil(surface / 2 - 1e-9);
        const matiere = metal === "cuivre" ? "cuivre" : "zinc";
        toBuy.push({ key: q.key, label: `Feuilles de ${matiere} 2 × 1 m pour ${q.label.charAt(0).toLowerCase()}${q.label.slice(1)}`, quantity: `${n} ${n > 1 ? "feuilles" : "feuille"}`, order: { count: String(n), unit: n > 1 ? "feuilles" : "feuille" }, approx: `${m[1]!.trim()} m² ÷ 2 m² par feuille`, kind: "computed", needIds: [], lineIds: q.lineIds, state: "ready", assumptionKeys: [], hypotheses: [`${m[1]!.trim()} m² au devis, en feuilles de 2 m², sans chute comptée : à vérifier`] });
        continue;
      }
      toQuote.push(q);
      continue;
    }
    const taille = nombre(answers[cle]);
    if (taille) {
      const surface = Number(m[1]!.replace(/\s/g, "").replace(",", "."));
      const n = Math.ceil(surface / taille - 1e-9);
      const unite = `${n > 1 ? (mot === "rouleau" ? "rouleaux" : "paquets") : mot} de ${String(taille).replace(".", ",")} m²`;
      toBuy.push({ key: q.key, label: q.label, quantity: `${n} ${unite}`, order: { count: String(n), unit: unite }, approx: `${m[1]} m² ÷ ${String(taille).replace(".", ",")} m² par ${mot}`, kind: "computed", needIds: [], lineIds: q.lineIds, state: "ready", assumptionKeys: [] });
      continue;
    }
    toQuote.push(q);
    if (answers[cle] === undefined && !questions.some((d) => d.key === `engine:${cle}`)) {
      const texte = `${q.label} : un ${mot} fait combien de m² ?`;
      questions.push({ key: `engine:${cle}`, state: "missing", title: q.label, text: texte, lineIds: [], primary: null, secondary: [], question: { key: cle, kind: "param", text: texte, unit: "m²", options: [] } });
    }
  }
  const ajoutes = questions.length > purchase.questions.length;
  return { ...purchase, toBuy, toQuote, questions, ...(ajoutes ? { canValidate: false } : {}) };
}

interface Asked {
  q: LectureQuestion;
  key: string;
  question: Question;
}

/**
 * La précision d'une ligne, sans doublon ni ce que la désignation dit déjà : chaque morceau (séparé par « ; ») une fois ;
 * « épaisseur : au choix du fournisseur » tombe quand l'épaisseur est écrite dans le nom (« 0,65 mm »), et une donnée
 * citée plusieurs fois dans « épaisseur, développé : au choix… » ne garde que celles qui manquent au nom.
 */
export function precisionPropre(precision: string, label: string): string {
  const vus = new Set<string>();
  const morceaux: string[] = [];
  // Les données laissées au fournisseur, réunies en un seul morceau, chacune une fois (à la place du premier).
  const sujets: string[] = [];
  let place = -1;
  for (const brut of precision.split(/\s*;\s*/)) {
    const m = brut.trim().replace(/[.;,]+$/, "");
    if (!m) continue;
    const choix = /^(.+?)\s*(?::\s*au choix du fournisseur|au choix du fournisseur|à voir avec le fournisseur)$/i.exec(m);
    if (choix) {
      for (const t of choix[1]!.split(/\s*(?:,|\bet\b)\s*/).map((x) => x.trim())) {
        if (t && !ecritDans(t, label) && !sujets.some((x) => normalizeText(x) === normalizeText(t))) sujets.push(t);
      }
      if (place < 0) place = morceaux.length;
      continue;
    }
    const cle = normalizeText(m);
    if (vus.has(cle)) continue;
    vus.add(cle);
    // Une réponse « Teinte : bleu-noir » quand la désignation dit déjà « bleu-noir » n'apporte rien (§51.6).
    // Une valeur que le nom donne comme un choix encore ouvert (« acier galvanisé ou zinc ») reste : la réponse le tranche.
    const reponse = normalizeText(/^[^:]{2,40}\s:\s(.+)$/.exec(m)?.[1] ?? m);
    const nom = normalizeText(label);
    if (reponse && nom.includes(reponse) && !nom.includes(`${reponse} ou `) && !nom.includes(` ou ${reponse}`)) continue;
    morceaux.push(m);
  }
  if (sujets.length > 0) morceaux.splice(place < 0 ? morceaux.length : place, 0, `${sujets.join(", ")} : au choix du fournisseur`);
  return morceaux.join(" ; ");
}

/** Les boutons d'une donnée « à préciser » : les choix du référentiel quand l'ouvrage de la ligne a cette donnée (sa teinte, sa matière). */
function choixDuReferentiel(ref: Referential, workItemId: string | undefined, sujets: readonly string[]): { label: string; value: string }[] {
  const work = workItemId ? ref.workItems.find((w) => w.id === baseOf(workItemId)) : undefined;
  if (!work || sujets.length !== 1) return [];
  const sujet = normalizeText(sujets[0]!);
  const def = work.params.find((p) => (p.choices?.length ?? 0) > 0 && normalizeText(p.label).includes(sujet));
  return (def?.choices ?? []).map((c) => ({ label: c.label, value: c.label }));
}

/**
 * Une donnée « à préciser » déjà écrite dans le nom de la ligne : une mesure (épaisseur, diamètre, largeur, longueur,
 * développé) quand le nom porte un nombre avec son unité (« 0,65 mm », « Ø80 »), ou le mot lui-même (« teinte gris »).
 */
function ecritDans(sujet: string, nom: string): boolean {
  const s = normalizeText(sujet);
  const n = normalizeText(nom);
  // Chaque mesure a sa façon de s'écrire dans un nom : l'épaisseur « 0,65 mm », le développé « dév. 25 », le Ø « Ø80 ».
  const ecrite: [RegExp, RegExp][] = [
    [/epaisseur/, /\b\d+[.,]\d+\s*mm\b|epaisseur/],
    [/developpe/, /\bdev\.?\s*\d|developpe/],
    [/diametre/, /(?:ø|⌀)\s?\d|\bdiam/],
    [/largeur/, /largeur|\d+\s*x\s*\d+/],
    [/longueur/, /longueur|\d+\s*x\s*\d+|\b\d+(?:[.,]\d+)?\s*m\b/],
    [/dimension|format|section/, /\d+\s*x\s*\d+/],
  ];
  const mesure = ecrite.find(([sujetRe]) => sujetRe.test(s));
  if (mesure) return mesure[1].test(n);
  return s.length > 3 && n.includes(s);
}

/** §50.3 : la raison orange en cinq mots au plus (« Modèle et teinte à préciser », « Développé à préciser »). */
function raisonCourte(subjects: readonly string[]): string {
  // « modèle et teinte de tuile » → « Modèle et teinte » ; « raccord ZWC ou Pratikal » reste entier (c'est le choix qui compte).
  const short = (t: string) => (/\s(?:de la|de l['’]|des|du|de|d['’])\s/i.test(` ${t} `) ? subjectOf(t) : t.trim().charAt(0).toUpperCase() + t.trim().slice(1));
  const parts = [...new Set(subjects.map(short).filter(Boolean))];
  const head = parts[0] ?? "";
  const rest = parts.slice(1).map((t) => t.charAt(0).toLowerCase() + t.slice(1));
  return `${[head, ...rest].join(", ")} à préciser`;
}

/** Les couleurs écrites telles quelles (« teinté noir », « anthracite », « RAL 7016 ») ; une finition (prépatiné, laqué) n'en est pas une. */
export function teintesEcrites(texte: string): string[] {
  const re = /(?<![\p{L}])(?:teint[ée]e?s?\s+)?(?:noire?s?|anthracite|rouges?|brune?s?|grise?s?|blancs?|blanches?|vertes?|verts?|ardois[ée]e?s?|vieillie?s?|cuivr[ée]e?s?|bleue?s?)(?![\p{L}])|\bRAL\s?\d{4}\b/giu;
  return [...new Set([...texte.matchAll(re)].map((m) => m[0].trim()))];
}

/** Les dimensions écrites « 18x38 », « 32 × 22 », « 27*40 » d'un texte, sous une seule forme (« 18x38 »). */
export function dimensionsEcrites(texte: string): string[] {
  return [...texte.matchAll(/(?<![\d,.])(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)(?![\d,.])/gi)].map((m) => `${m[1]!.replace(",", ".")}x${m[2]!.replace(",", ".")}`);
}

/**
 * Le nom du comptoir est celui du modèle ; ce que le calcul y ajoute (« longueur 9 cm » des crochets, tirée de la pente et
 * de la zone) suit, car le comptoir en a besoin : les segments du nom calculé que le nom du modèle ne dit pas, sans « ? ».
 */
function nomAvecCalcul(nom: string, calcule: string): string {
  const dit = normalizeText(nom);
  // « (modèle à préciser) » : la parenthèse que le calcul ajoute au nom quand l'artisan a refusé le modèle.
  const parenthese = /\s(\([^()]+\))$/.exec(calcule)?.[1];
  const words = (t: string) => t.replace(/\s\([^()]+\)$/, "").split(/\s+/).filter(Boolean);
  const same = (w: string) => sansAccent(w.toLowerCase()).replace(/[,;:]+$/, "");
  const mine = words(nom).map(same);
  const theirs = words(calcule);
  // Le début commun (« Crochets d'ardoise inox standard, »), puis ce que le calcul ajoute (« longueur 11 cm », « dév. 25 »).
  let common = 0;
  while (common < mine.length && common < theirs.length && mine[common] === same(theirs[common]!)) common++;
  const extra = common > 0 ? theirs.slice(common).filter((w) => !/\?/.test(w) && !mine.some((m) => m === same(w) || (same(w).length >= 2 && m.includes(same(w))))) : [];
  // Un mot qui ne dit rien seul (« dév. » sans sa valeur) ne s'ajoute pas ; ni un petit mot de liaison resté seul (Greg,
  // 12 décembre 2026 : « …pattes coulissantes à », le « à » de « Couverture zinc à joint debout » recollé au nom dit).
  const LIAISON = /^(?:à|au|aux|de|du|des|d['’]|en|et|ou|avec|pour|sur|sans|par|le|la|les|l['’]|un|une)$/;
  // Un artisan qui nomme son article en mots à lui (« Crochets cosinus inox 15 cm », Greg, 13 décembre 2026) : ses mots
  // restent, le calcul n'y recolle jamais sa sorte (« d'antivent ») ; seules ses caractéristiques s'ajoutent.
  const sesMots = mine.length >= 3;
  const kept = extra.filter((w, i) => (!/\.$/.test(w) || (extra[i + 1] !== undefined && /\d/.test(extra[i + 1]!))) && !(sesMots && i === 0 && /^d['’]\p{L}+$/u.test(w)));
  while (kept.length > 0 && LIAISON.test(kept[kept.length - 1]!)) kept.pop();
  // La virgule du calcul avant ce qu'il ajoute (« Ø100, longueur 4 m ») reste.
  const before = kept.length > 0 ? theirs[theirs.indexOf(kept[0]!) - 1] : undefined;
  const sep = common > 0 && /,$/.test(before ?? "") ? "," : "";
  const base = kept.length > 0 ? `${nom}${sep} ${kept.join(" ")}` : nom;
  return parenthese && !dit.includes(normalizeText(parenthese)) ? `${base} ${parenthese}` : base;
}

/**
 * La liste telle que le fondateur la lit (§51.5) : chaque fourniture sous le nom du modèle, dans l'ordre du devis ; orange
 * quand elle attend une réponse (`attend`) ou une précision du fournisseur (`aPreciser`), avec sa raison en quelques mots ;
 * les décisions de l'écran sont les questions du modèle, et le « C'est bon » d'une ligne à préciser.
 */
function finishPurchase(
  raw: PurchaseView,
  ctx: {
    ref: Referential;
    plan: QuotePlan;
    lignes: readonly LigneLecture[];
    asked: readonly Asked[];
    /** Toutes les questions posées (les deux vagues), répondues comprises, même celles que le calcul n'attend plus. */
    posees: readonly Asked[];
    /** Les données du calcul déjà connues (réponse de la discussion ou habitude) : elles ferment le sujet qu'elles tranchent. */
    connues: readonly (Asked & { ouvrages: ReadonlySet<string> })[];
    answers: Answers;
    validated: ReadonlySet<string> | undefined;
    interdits: boolean;
    customProducts: Readonly<Record<string, string>>;
    engine: readonly { needId: string; workItemId: string; slot: string; unknownParams?: readonly string[]; trace?: readonly { label: string; value: string }[] }[];
    /** La donnée d'article que le calcul strict attend encore, par besoin (« ouvrage/besoin » → clé de la donnée). */
    precisionWaits: ReadonlyMap<string, string>;
    answers_: Answers;
    notes: readonly string[];
    /** Temps trois, électricité : les fournitures des lignes de point, additionnées sur le devis (§3 du référentiel électricité). */
    points: readonly ArticleElectrique[];
  },
): PurchaseView {
  const { plan, lignes, asked } = ctx;
  const order = new Map(lignes.map((l, i) => [l.id, i]));
  const byLine = new Map(lignes.map((l) => [l.id, l]));
  const workOfLine = (id: string) => {
    const p = plan.lines.find((x) => x.ref === id);
    return p?.status === "planned" ? p : undefined;
  };
  // La fourniture que calcule un besoin : celle de la ligne de son instance (les lignes de l'article), au même emplacement.
  const fournitureOfNeed = (item: PurchaseItem): LigneLecture | undefined => {
    const works = new Set(item.lineIds.map((id) => workOfLine(id)?.workItemId).filter(Boolean));
    const n = ctx.engine.find((x) => item.needIds.includes(x.needId) && works.has(x.workItemId));
    if (!n) return undefined;
    const own = lignes.find((l) => {
      const p = workOfLine(l.id);
      return p !== undefined && p.workItemId === n.workItemId && p.slot === n.slot;
    });
    if (own) return own;
    // Une fourniture citée sur une ligne écrite (les crochets Négrafix de la gouttière) : son nom, sous la ligne qui l'écrit.
    for (const l of lignes) {
      const p = workOfLine(l.id);
      if (!p || p.workItemId !== n.workItemId) continue;
      const c = l.cites.find((x) => x.emplacement === n.slot);
      if (c) return { ...l, fourniture: c };
    }
    return undefined;
  };
  const isAnswered = (a: Asked) => ctx.answers[a.key] !== undefined || (scopedParam(a.key) !== null && ctx.answers[`param:${a.q.cle}`] !== undefined);
  // Une question close sans réponse (null) n'est plus posée, mais la donnée manque toujours : la ligne reste orange.
  const unresolved = (a: Asked) => !isAnswered(a) || ctx.answers[a.key] === null;
  const open = (cle: string, lineRef?: string) => {
    const mine = asked.filter((a) => a.q.cle === cle && unresolved(a));
    return (lineRef ? mine.find((a) => a.q.ligne === lineRef) : undefined) ?? mine.find((a) => a.q.ligne === null) ?? mine[0];
  };
  const answered = (cle: string) => {
    const a = ctx.posees.find((x) => x.q.cle === cle);
    const v = a ? ctx.answers[a.key] : undefined;
    if (!a || v === undefined || v === null) return null;
    const value = typeof v === "string" ? v : v.value;
    return a.q.boutons.find((b) => b.valeur === value)?.label ?? value;
  };
  // Une donnée du toit que CET article prend par défaut (le rampant d'une couverture en ardoises, qui ne règle que son
  // recouvrement) et qui n'est demandée que parce qu'un AUTRE ouvrage ne peut pas s'en passer (la longueur des bacs d'un
  // joint debout, 18 novembre 2026) : l'article ne l'attend pas. « Je ne sais pas » aux bacs ne bloque pas les ardoises.
  const demandeePourUnAutre = (item: PurchaseItem, cle: string) => {
    const mine = new Set(ctx.engine.filter((n) => item.needIds.includes(n.needId)).map((n) => baseOf(n.workItemId)));
    const defautIci = mine.size > 0 && [...mine].every((id) => ctx.ref.workItems.find((w) => w.id === id)?.params.find((p) => p.key === cle)?.default !== undefined);
    // Un autre ouvrage du devis porte cette donnée SANS valeur courante : c'est pour lui que la question est posée.
    const ailleurs = new Set(ctx.plan.lines.flatMap((l) => (l.status === "planned" && !mine.has(baseOf(l.workItemId)) ? [baseOf(l.workItemId)] : [])));
    return defautIci && [...ailleurs].some((id) => ctx.ref.workItems.find((w) => w.id === id)?.params.some((p) => p.key === cle && p.default === undefined));
  };
  const reasons = new Map<string, string>();
  const decisions: Decision[] = [];
  const toBuy: PurchaseItem[] = raw.toBuy.map((item) => {
    const line = item.kind === "direct" ? byLine.get(item.lineIds[0] ?? "") : fournitureOfNeed(item);
    const f = line?.fourniture;
    // Un article que le code ajoute d'office (la naissance) garde son nom, sans les données que le modèle n'a pas demandées (« Ø? ») ;
    // il attend la question du modèle sur la donnée qui lui manque (le développé), comme la ligne qui l'écrit.
    if (!line || !f) {
      const estimated = (item.rules ?? []).some((r) => r.key.startsWith("estimation:"));
      const own = ctx.engine.filter((n) => item.needIds.includes(n.needId));
      const unknown = estimated ? [] : [...new Set(own.flatMap((n) => [...(n.unknownParams ?? []), ...(ctx.precisionWaits.has(`${n.workItemId}/${n.needId}`) ? [ctx.precisionWaits.get(`${n.workItemId}/${n.needId}`)!] : [])]))];
      // « Naissances dév. ? » : la donnée inconnue du nom est une question ouverte de l'ouvrage (le développé de la gouttière).
      const works = [...new Set(own.map((n) => baseOf(n.workItemId)))];
      const named = !estimated && /\?/.test(item.label) ? asked.filter((a) => unresolved(a) && ctx.ref.workItems.some((w) => works.includes(w.id) && w.params.some((p) => p.key === a.q.cle))).map((a) => a.q.cle) : [];
      // Une donnée prise par défaut (la pente à 45°) que le modèle demande encore : la quantité attend la réponse.
      const assumed = estimated ? [] : asked.filter((a) => a.q.ligne === null && unresolved(a) && item.assumptionKeys.includes(`param:${a.q.cle}`) && !demandeePourUnAutre(item, a.q.cle)).map((a) => a.q.cle);
      // Ce que le calcul attend pour compter l'article (le nombre de descentes d'une naissance) a aussi ses boutons sur la
      // ligne : la question posée, même laissée sans réponse (« je ne sais pas »), jamais une ligne orange sans réglage.
      const duCalcul = (item.waitsOn ?? []).map((k) => asked.find((a) => a.key === k && unresolved(a))).filter((a): a is Asked => !!a);
      // La forme d'achat d'un article écrit (les courants et les couverts de « tuiles canal », Greg, 21 novembre 2026) attend
      // les mêmes réponses que la ligne qui l'écrit : une question laissée ouverte sur cette ligne se voit sur chacune.
      const ecrite = item.lineIds.map((id) => byLine.get(id)).find((l): l is LigneLecture => !!l?.fourniture);
      const emplacementEcrit = ecrite ? workOfLine(ecrite.id) : undefined;
      const formeDeLEcrit = !!emplacementEcrit && own.some((n) => n.workItemId === emplacementEcrit.workItemId && ctx.ref.workItems.find((w) => w.id === baseOf(n.workItemId))?.slots.find((x) => x.key === n.slot)?.formOf === emplacementEcrit.slot);
      const deLaLigne = formeDeLEcrit && ecrite && !estimated ? ecrite.fourniture!.attend.map((cle) => open(cle, ecrite.ligne.ref)).filter((a): a is Asked => !!a) : [];
      const waits = [...new Set([...[...new Set([...unknown, ...named, ...assumed])].map((cle) => open(cle)).filter((a): a is Asked => !!a), ...duCalcul, ...deLaLigne])];
      const pending = [...new Set([...(item.waitsOn ?? []), ...waits.map((a) => a.key)])];
      if (waits.length > 0) reasons.set(item.key, raisonCourte(waits.map((a) => a.q.donnee)));
      // §51.6 : un article que le calcul tire d'une ligne (la bobine des bacs) porte aussi les réponses de cette ligne.
      const source = item.lineIds.map((id) => byLine.get(id)).find((l): l is LigneLecture => !!l?.fourniture);
      const nomCalcule = item.label.replace(/\s*(?:d[ée]v\.\s*)?\S*\?\S*/g, "").replace(/\s{2,}/g, " ").trim().replace(/\s+(?:à|de|du|en)$/i, "") || item.label;
      const lues = source ? reponsesDeLaLigne(ctx.posees, ctx.answers, source, source.fourniture!, lignes).filter((r) => source.fourniture!.aPreciser.some((t) => tranche(r.a, t)) && !normalizeText(`${nomCalcule} ${item.precision ?? ""}`).includes(normalizeText(r.valeur))).map((r) => reponseLue(r.a.q.donnee, r.valeur)) : [];
      return {
        ...item,
        ...(lues.length > 0 ? { precision: [item.precision, ...new Set(lues)].filter(Boolean).join("; ") } : {}),
        label: nomCalcule,
        ...(pending.length > 0 ? { waitsOn: pending, asks: waits.map((a) => ({ key: a.key, text: a.question.text.replace(/\s*\?$/, ""), unit: a.question.unit ?? null, options: a.question.options ?? [] })) } : {}),
      };
    }
    const estimated = (item.rules ?? []).some((r) => r.key.startsWith("estimation:"));
    const strictWaits = ctx.engine.filter((n) => item.needIds.includes(n.needId)).map((n) => ctx.precisionWaits.get(`${n.workItemId}/${n.needId}`)).filter((c): c is string => !!c);
    const assumed = asked.filter((a) => a.q.ligne === null && unresolved(a) && item.assumptionKeys.includes(`param:${a.q.cle}`) && !demandeePourUnAutre(item, a.q.cle)).map((a) => a.q.cle);
    // Retour du fondateur (2026-10-12) : « Crochets de gouttière ? dév. ? » ne sort jamais vert ; une donnée restée en « ? »
    // dans l'article calculé attend la question du modèle sur cette donnée, comme la ligne qui l'écrit (§49.2).
    const blanked = /\?/.test(item.label) ? ctx.engine.filter((n) => item.needIds.includes(n.needId)).flatMap((n) => n.unknownParams ?? []) : [];
    const waits = estimated ? [] : [...new Set([...f.attend, ...strictWaits, ...assumed, ...blanked])].map((cle) => open(cle, line.ligne.ref)).filter((a): a is Asked => !!a);
    // Une quantité calculée n'attend que les questions du modèle ; une quantité encore vide attend aussi sa donnée du calcul.
    const pending = [...new Set([...(item.quantity === null ? (item.waitsOn ?? []) : []), ...waits.map((a) => a.key)])];
    // Retours du fondateur (2026-10-12, §51.6) : « l'orange ne vient que d'une question sans réponse ou retirée », « tout
    // orange a sa question, et elle se règle là où on ouvre la ligne ». Ce qui reste « à préciser » (finition, profil,
    // teinte) est UNE question sur la ligne (`a-preciser:<ligne>`) : ses boutons (ceux du référentiel quand l'ouvrage a la
    // donnée), « Au choix du fournisseur » et « Autre » ; une donnée déjà écrite dans le nom de la ligne (l'épaisseur de
    // « Bobine Quartz-Zinc 0,65 mm ») ou déjà répondue n'est jamais « à préciser ».
    const preciserKey = `a-preciser:${line.id}`;
    // LA CAUSE COMMUNE (retour du fondateur, 2026-10-12 : « Teinte à préciser » après la teinte répondue sur D.2026.105,
    // « Finition à préciser », « Épaisseur à préciser ») : les réponses de la ligne sont celles de TOUTES les questions
    // posées, des deux vagues, même celles que le calcul n'attend plus ; chacune ferme le sujet « à préciser » qu'elle
    // tranche et s'écrit dans la ligne.
    // POINT 4 DU CHECK UX (Greg, 8 décembre 2026 : « ce qui est répondu dans la discussion met à jour la ligne aussitôt ») :
    // une donnée du calcul répondue (« Espagne 1er choix ») ou retenue en habitude ferme aussi le sujet « qualité » de la
    // lecture. Avant : la désignation disait « Espagne 1er choix » et la ligne redemandait la qualité.
    const reponses = [...reponsesDeLaLigne(ctx.posees, ctx.answers, line, f, lignes), ...ctx.connues.filter((a) => f.ouvrage !== null && a.ouvrages.has(baseOf(f.ouvrage)) && f.aPreciser.some((t) => tranche(a, t))).map((a) => ({ a, valeur: a.q.boutons[0]?.label ?? "" }))];
    // ZINC : COULEUR PAR DÉFAUT, JAMAIS « TEINTE ? » (Greg, 12 décembre 2026 : « Teinte ? » avec « Au choix du fournisseur » sur
    // une gouttière zinc) : la teinte d'un article en zinc n'est plus un sujet à préciser ; sans couleur écrite (prépatiné,
    // anthracite, quartz…), la ligne dit « zinc naturel ». Une couleur écrite au devis ou dite reste dans le nom.
    const enZinc = /\bzinc\b/i.test(`${item.label} ${f.nom}`);
    const sujetsZinc = enZinc ? f.aPreciser.filter((t) => /teinte|couleur|aspect|finition/i.test(t)) : [];
    // ARDOISE NATURELLE : JAMAIS LA TEINTE (Greg, 13 décembre 2026) : une ardoise naturelle a la couleur de sa pierre ; la
    // teinte (ou la couleur) n'est plus un sujet à préciser. L'ardoise fibres-ciment garde sa teinte (elle se choisit).
    const ardoiseNaturelle = /\bardoises?\b/i.test(`${item.label} ${f.nom}`) && !/fibr|synth[ée]tique|composite/i.test(`${item.label} ${f.nom}`);
    const sujetsArdoise = ardoiseNaturelle ? f.aPreciser.filter((t) => /teinte|couleur/i.test(t)) : [];
    const aPreciserF = sujetsZinc.length || sujetsArdoise.length ? f.aPreciser.filter((t) => !sujetsZinc.includes(t) && !sujetsArdoise.includes(t)) : f.aPreciser;
    const zincNaturel = sujetsZinc.length > 0 && !/naturel|pr[ée]patin|anthracite|quartz|pigment|noir|ardois|bleu|rouge|vert|brun|gris|color|laqu|\bral\b/i.test(`${item.label} ${f.nom} ${f.precision ?? ""}`) ? "zinc naturel" : null;
    const fournisseur = ctx.answers[preciserKey] === undefined ? aPreciserF.filter((t) => !ecritDans(t, `${item.label} ${f.nom}`) && !reponses.some((r) => tranche(r.a, t))) : [];
    // LA QUALITÉ D'UNE ARDOISE NATURELLE SE DEMANDE AU COUVREUR, JAMAIS « AU CHOIX DU FOURNISSEUR » (Greg, 13 décembre
    // 2026 : le prix va du simple au double). Elle garde ses boutons (1er choix, 2e choix, NF) ; sans réponse, la ligne reste
    // à préciser. Les autres sujets (profil d'un accessoire…) gardent « Au choix du fournisseur ».
    const qualiteAuCouvreur = ardoiseNaturelle && fournisseur.some((t) => /qualit/i.test(t));
    const preciserAsk = fournisseur.length > 0 ? { key: preciserKey, text: raisonCourte(fournisseur).replace(/ à préciser$/, ""), unit: null, options: [...choixDuReferentiel(ctx.ref, workOfLine(line.id)?.workItemId, fournisseur), ...(qualiteAuCouvreur ? [] : [{ label: "Au choix du fournisseur", value: "ok" }])] } : null;
    const subjects = [...waits.map((a) => a.q.donnee), ...fournisseur];
    // Ce que l'artisan a répondu pour cette ligne : la réponse du calcul (« Espagne 1er choix ») avec le nom, celle d'une
    // question de la fiche avec sa question (« Marque des ardoises : Cupa »), pour le comptoir.
    const isFiche = (cle: string) => ctx.posees.find((a) => a.q.cle === cle)?.key.startsWith("fiche:") === true;
    const said = f.attend.filter((cle) => !isFiche(cle)).map(answered).filter((v): v is string => !!v);
    const saidFiche = f.attend.filter(isFiche).map((cle) => {
      const v = answered(cle);
      // Retour du fondateur (2026-10-12) : « Ce document sert au négoce, ça ne sert à rien qu'il voie les questions que tu
      // m'as posées. » Jamais le texte de la question : le nom court de la donnée et la réponse (« Matière : zinc »).
      // Une donnée qui nomme déjà l'article ou qui est une question (« Fenêtre de toit : quelle taille ») : la valeur suffit.
      return v ? reponseLue(ctx.posees.find((a) => a.q.cle === cle)!.q.donnee, v) : null;
    }).filter((v): v is string => !!v);
    // Ce que l'artisan écrit pour une ligne « à préciser » (« Profil 1000 T, RAL 7016 ») part dans sa précision.
    const ecrit = ctx.answers[`a-preciser:${line.id}`];
    const choisis = aPreciserF.filter((t) => !ecritDans(t, `${item.label} ${f.nom}`) && !reponses.some((r) => tranche(r.a, t)));
    const choisi = choisis.length > 0 && ecrit === "ok" && !(ardoiseNaturelle && choisis.some((t) => /qualit/i.test(t))) ? `${raisonCourte(choisis).replace(/ à préciser$/, "")} au choix du fournisseur` : null;
    const precise = typeof ecrit === "string" && ecrit !== "ok" && ecrit !== "non" ? ecrit : choisi;
    const precision = [f.precision, zincNaturel, ...said].filter(Boolean).join(", ");
    // Chaque réponse se lit dans sa ligne (§51.6) : celles que la ligne n'attendait pas nommément (la deuxième vague, une
    // question sur sa ligne), « Teinte : rouge vieilli », sauf si le nom ou la précision la disent déjà.
    const deja = normalizeText(`${item.label} ${f.nom} ${precision} ${saidFiche.join(" ")}`);
    const lues = reponses.filter((r) => !f.attend.includes(r.a.q.cle) && !deja.includes(normalizeText(r.valeur))).map((r) => reponseLue(r.a.q.donnee, r.valeur));
    // Ce que la ligne attend se dit par la question du modèle, jamais deux fois : les règles « manque » du calcul tombent.
    const kept = (item.rules ?? []).filter((r) => !r.key.startsWith("manque:"));
    const rules = kept;
    const state = item.state;
    if (subjects.length > 0) reasons.set(item.key, raisonCourte(subjects));
    const { waitsOn: _w, asks: _a, ...rest } = item;
    // Un modèle écrit par l'artisan sous « Autre » (« Ardoise d'Angers ») nomme la ligne : le calcul l'a déjà mis dans le nom.
    const typed = [...Object.values(ctx.customProducts), ...Object.values(ctx.answers_).map((v) => (typeof v === "string" ? v : v?.value ?? ""))].filter((c) => c.length >= 3 && !/^\d+(?:[.,]\d+)?$/.test(c));
    const custom = typed.some((c) => normalizeText(item.label).includes(normalizeText(c)));
    // Le nom calculé reste quand l'article a son produit (« Bandes cuivre façonnées 0,6 mm ») et rien d'inconnu ; sinon le
    // nom du modèle, avec ce que le calcul y ajoute.
    // Un article calculé dont le produit est une spécification (« Bacs joint debout Quartz-Zinc 0,65 mm », « Lames pin 27×145 »)
    // garde le nom du calcul : c'est lui que le comptoir charge. Un nom sans spécification (« Gouttière dév. 33 ») prend celui du modèle.
    const specific = item.kind !== "direct" && !/\?/.test(item.label) && /\d+(?:[.,]\d+)?\s*(?:mm|cm|m²|m2|kg|g|l)(?![a-z])|\d+\s*[×x]\s*\d+/i.test(item.label.replace(/d[ée]v\.?\s*\d+(?:[.,]\d+)?(?:\s*(?:mm|cm))?/gi, ""));
    // Greg, 29 novembre 2026 : « Ne jamais modifier une dimension ou une référence écrite sur le devis (liteaux 18×38 →
    // 27×40 interdit) ». Une dimension écrite (« 18x38 ») que le nom du calcul ne redit pas : la ligne garde les mots du devis.
    // Un produit que l'artisan choisit lui-même (la flèche de la ligne, « 40×22 ») passe devant : c'est sa décision.
    const choisiParLArtisan = ctx.engine.filter((n) => item.needIds.includes(n.needId)).some((n) => [`product:${n.slot}`, `product:${n.slot}@${n.workItemId}`].some((k) => ctx.answers[k] != null));
    const contredit = !choisiParLArtisan && dimensionsEcrites(f.nom).some((d) => !dimensionsEcrites(item.label).includes(d));
    // Greg, 29 novembre 2026 : « Le nom de la ligne doit être identique dans l'appli et dans le PDF. » Une ligne reprise telle
    // qu'écrite (le calcul n'a pas pu la chiffrer) dont le nom n'est que celui de l'article de la fiche (« Ardoises ») porte
    // les mots du devis, comme le PDF qui part au négoce (« Ardoise 32x22 crochet 100 »).
    const generique = item.kind === "direct" && f === line.ligne.fournitures[0] && ctx.ref.workItems.some((w) => w.id === baseOf(f.ouvrage ?? "") && w.slots.some((sl) => sl.label === f.nom));
    // Seulement quand les mots du devis disent ce que le nom de la fiche ne dit pas (un format, une section : « 32x22 »).
    const ecritAuDevis = generique && !choisiParLArtisan && dimensionsEcrites(item.label).length === 0 && dimensionsEcrites(line.ligne.designation).length > 0 ? withoutLabour(line.ligne.designation).trim() : "";
    // UNE COULEUR ÉCRITE N'EST JAMAIS PERDUE (recette de lancement, R22, 13 décembre 2026 : « crochet inox teinté noir 110 »
    // devenait « Crochets d'ardoise inox à agrafe, longueur 11 cm », le négoce livrait du brut). Tous métiers : la teinte ou la
    // finition écrite sur la ligne va aux articles calculés de l'emplacement nommé juste avant elle, telle qu'écrite.
    const label0 = ecritAuDevis || (contredit ? f.nom : custom || specific ? item.label : nomAvecCalcul(f.nom, item.label));
    const slotsDeLArticle = item.needIds.flatMap((id) => ctx.ref.workItems.flatMap((w) => (w.needs ?? []).filter((n) => n.id === id).map((n) => w.slots.find((x) => x.key === n.slot)?.formOf ?? n.slot)));
    const seulArticle = !!f.emplacement && slotsDeLArticle.length > 0 && slotsDeLArticle.every((sl) => sl === f.emplacement);
    // La couleur va à l'article nommé juste avant elle (« tuiles HP10 rouge écran » : rouge est aux tuiles, jamais à l'écran).
    const motsDeLEmplacement = (sl: string) => {
      const w = ctx.ref.workItems.find((x) => x.id === baseOf(f.ouvrage ?? ""));
      const slot = w?.slots.find((x) => x.key === sl);
      return [...(slot?.keywords ?? []), ...(ctx.ref.families.find((x) => x.code === slot?.family)?.keywords ?? [])].map((k) => normalizeText(k)).filter((k) => k.length > 2);
    };
    const tousLesMots = [...new Set(ctx.ref.workItems.flatMap((w) => w.slots.flatMap((sl) => [...(sl.keywords ?? []), ...(ctx.ref.families.find((x) => x.code === sl.family)?.keywords ?? [])])).map((k) => normalizeText(k)).filter((k) => k.length > 2))];
    const sienne = (t: string) => {
      const d = normalizeText(line.ligne.designation);
      const avant = d.slice(0, d.indexOf(normalizeText(t)));
      const dernier = tousLesMots.map((k) => ({ k, i: avant.lastIndexOf(k) })).filter((x) => x.i >= 0).sort((a, b) => b.i - a.i || b.k.length - a.k.length)[0];
      if (!dernier || !motsDeLEmplacement(f.emplacement ?? "").includes(dernier.k)) return false;
      // La lecture a déjà mis la couleur au nom d'un autre article de la ligne, pas à celui-ci : elle est à l'autre.
      const n = (x: string) => normalizeText(x);
      if (!n(f.nom).includes(n(t)) && line.ligne.fournitures.some((g) => g !== f && n(g.nom).includes(n(t)))) return false;
      // Un mot commun à deux articles de la ligne (« zinc anthracite » : la bobine, les couvre-joints, les tasseaux) : jamais deviné.
      return !line.ligne.fournitures.some((g) => g !== f && g.emplacement && g.emplacement !== f.emplacement && motsDeLEmplacement(g.emplacement).includes(dernier.k));
    };
    const teintes = seulArticle ? teintesEcrites(line.ligne.designation).filter((t) => !normalizeText(label0).includes(normalizeText(t).replace(/^teinte?e?s?\s+/, "").slice(0, 4)) && sienne(t)) : [];
    return {
      ...rest,
      state,
      label: teintes.length > 0 ? `${label0}, ${teintes.join(", ")}` : label0,
      // La précision du calcul (« 48 m² × 40,7 ardoises/m² ») d'abord ; sinon celle du modèle, et la réponse donnée.
      ...(item.precision || precision || saidFiche.length || precise || lues.length ? { precision: [...new Set([item.precision || precision, precise, ...saidFiche, ...lues])].filter(Boolean).join("; ") } : {}),
      ...(pending.length > 0 || preciserAsk
        ? {
            waitsOn: [...pending, ...(preciserAsk ? [preciserAsk.key] : [])],
            asks: [...waits.map((a) => ({ key: a.key, text: a.question.text.replace(/\s*\?$/, ""), unit: a.question.unit ?? null, options: a.question.options ?? [] })), ...(preciserAsk ? [preciserAsk] : [])],
          }
        : {}),
      ...(rules?.length ? { rules } : {}),
    };
  });
  // La teinte écrite vaut pour tout l'emplacement : les crochets à pointe calculés avec ceux à agrafe la prennent aussi.
  // (Une forme d'achat d'un emplacement, `formOf`, compte comme lui : « crochet_pointe » est une forme de « crochet ».)
  const racine = (w: string, sl: string) => ctx.ref.workItems.find((x) => x.id === baseOf(w))?.slots.find((x) => x.key === sl)?.formOf ?? sl;
  const slotsDe = (it: PurchaseItem) =>
    new Set(
      it.needIds.flatMap((id) =>
        ctx.ref.workItems.flatMap((w) => (w.needs ?? []).filter((n) => n.id === id).map((n) => `${w.id}/${racine(w.id, n.slot)}`)),
      ),
    );
  for (const it of toBuy) {
    const ajout = it.label.includes(", ") ? it.label.slice(it.label.lastIndexOf(", ") + 2) : undefined;
    if (!ajout || teintesEcrites(ajout).join(", ") !== ajout) continue;
    const s1 = slotsDe(it);
    for (const autre of toBuy) {
      if (autre === it || normalizeText(autre.label).includes(normalizeText(ajout))) continue;
      const s2 = slotsDe(autre);
      if (s2.size > 0 && [...s2].every((k) => s1.has(k))) autre.label = `${autre.label}, ${ajout}`;
    }
  }
  // Temps trois, électricité : une ligne par fourniture des points, la trace des lignes du devis dans sa précision ;
  // l'appareillage attend la teinte (§5), orange jusqu'à la réponse, puis vert.
  for (const a of ctx.points) {
    const waits = a.attend.map((cle) => open(cle)).filter((x): x is Asked => !!x);
    const said = a.attend.map((cle) => {
      const v = answered(cle);
      const q = asked.find((x) => x.q.cle === cle);
      return v && q ? reponseLue(q.q.donnee, v) : null;
    }).filter((v): v is string => !!v);
    if (waits.length > 0) reasons.set(a.key, raisonCourte(waits.map((w) => w.q.donnee)));
    toBuy.push({
      key: a.key,
      label: a.label,
      quantity: a.quantite,
      order: a.order,
      approx: a.approx,
      precision: [a.precision, ...said].join("; "),
      kind: "computed",
      needIds: [],
      lineIds: a.lineIds,
      state: "ready",
      assumptionKeys: [],
      ...(waits.length > 0 ? { waitsOn: waits.map((w) => w.key), asks: waits.map((w) => ({ key: w.key, text: w.question.text.replace(/\s*\?$/, ""), unit: w.question.unit ?? null, options: w.question.options ?? [] })) } : {}),
      // §47.1, §52 : un ratio ou un conditionnement « à vérifier » de la fiche : orange « Quantité à confirmer », « C'est bon ».
      // Un consommable accepté sur le « oui » : orange, « Consommable ajouté sur ton oui », comme dans les tiroirs (§49.1).
      ...(() => {
        const fa = "aConfirmer" in a ? (a as ArticleFiche) : null;
        const rules = [...(fa?.aConfirmer ?? []), ...(fa?.consommable ? [{ key: `consommable:${a.key}`, text: "Consommable ajouté sur ton oui : retire-le s'il ne sert pas", local: true as const, said: true as const }] : [])];
        return { ...(rules.length > 0 ? { rules } : {}), ...(fa?.consommable ? { consumable: true } : {}) };
      })(),
    });
  }
  // Les décisions de la liste qui ne sont pas des questions du calcul (la quantité d'un modèle écrit par l'artisan) restent.
  for (const d of raw.questions) if (!/^(engine:|role:|comptoir:|precise:|a-preciser:[^:]+:\d+$)/.test(d.key) && !d.question && ctx.answers[d.key] === undefined) decisions.push(d);
  // Les questions du modèle, chacune une décision de l'écran (une ligne que le fournisseur précisera n'en est pas une, §51.6).
  for (const a of asked) {
    // Une question close sans réponse reste une décision de l'écran (elle se rouvre dans sa carte, §49.8).
    if (isAnswered(a) && ctx.answers[a.key] !== null) continue;
    const lineIds = lignes.filter((l) => l.fourniture?.attend.includes(a.q.cle) || l.cites.some((c) => c.attend.includes(a.q.cle))).map((l) => l.id);
    // §51.6 : la question se règle par ses boutons (ou sa case), jamais par un « C'est bon » : pas d'action principale.
    decisions.push({ key: `engine:${a.key}`, state: "missing", title: a.q.texte.replace(/\s*\?$/, ""), text: a.q.texte, lineIds, primary: null, secondary: [], question: a.question });
  }
  // §49.1 : la liste suit l'ordre du devis : la ligne, puis ses fournitures dans l'ordre du modèle, puis ce que le calcul y
  // ajoute d'office (la naissance de la gouttière).
  const rank = (item: PurchaseItem) => {
    const line = item.kind === "direct" ? byLine.get(item.lineIds[0] ?? "") : fournitureOfNeed(item);
    const first = Math.min(...item.lineIds.map((id) => byLine.get(id)?.ligne.ref ?? "").map((ref) => lignes.findIndex((l) => l.ligne.ref === ref)).filter((i) => i >= 0), Number.MAX_SAFE_INTEGER);
    const within = line ? (order.get(line.id) ?? 0) : Number.MAX_SAFE_INTEGER;
    return [first, within] as const;
  };
  // Les consommables acceptés (§49.6) ferment la liste, dans l'ordre du devis entre eux.
  const sorted = [...toBuy].map((item, i) => ({ item, i, r: rank(item) })).sort((a, b) => Number(a.item.consumable === true) - Number(b.item.consumable === true) || a.r[0] - b.r[0] || a.r[1] - b.r[1] || a.i - b.i).map((x) => x.item);
  const rows: ScreenRow[] = sorted.map((item) => {
    const waits = (item.waitsOn ?? []).map((k) => decisions.find((d) => d.question?.key === k)).filter((d): d is Decision => !!d);
    // Une donnée qui manque encore (question ouverte, ou close sans réponse) : orange.
    // Une décision qui vise la ligne (doublon : « garder les deux ? », « à préciser ») la met orange, avec son geste (§49.1, §49.8).
    const lineDecision = decisions.find((d) => !d.question && d.lineIds.some((id) => item.lineIds.includes(id)));
    // Recette n° 2 du 14 novembre 2026 (B9) : une ligne écrite SANS quantité est orange « Quantité à préciser » (§49.2 :
    // jamais verte sur une donnée qui manque) ; avant, elle était verte et partait chez le négoce avec « 0 ».
    const sansQuantite = item.kind === "direct" && !/[1-9]/.test(item.quantity ?? "");
    const dejaOrange = item.state === "to_confirm" || (item.waitsOn ?? []).length > 0 || lineDecision !== undefined;
    const check = dejaOrange || sansQuantite;
    const decision = waits[0] ?? lineDecision;
    return { key: `item:${item.key}`, status: check ? "check" : "ok", itemKey: item.key, ...(decision ? { decisionKey: decision.key } : {}), ...(sansQuantite && !dejaOrange ? { reason: "Quantité à préciser" } : {}), lineIds: item.lineIds };
  });
  for (const q of raw.toQuote) rows.push({ key: `quote:${q.key}`, status: "supplier", quoteKey: q.key, lineIds: q.lineIds });
  // Une décision sans article (la quantité d'un modèle écrit) : sa ligne orange, réglée dans sa carte (§49.8).
  for (const d of decisions) {
    if (d.question || rows.some((r) => r.decisionKey === d.key) || d.lineIds.length === 0 || rows.some((r) => r.itemKey && r.lineIds.some((id) => d.lineIds.includes(id)))) continue;
    const quote = raw.toQuote.find((q) => q.lineIds.some((id) => d.lineIds.includes(id)));
    const at = quote ? rows.findIndex((r) => r.quoteKey === quote.key) : -1;
    const row: ScreenRow = { key: `decision:${d.key}`, status: "check", pending: { label: d.title, quantity: quote?.measure ?? null }, decisionKey: d.key, lineIds: d.lineIds };
    if (at >= 0) rows.splice(at, 1, row);
    else rows.push(row);
  }
  const screen = { groups: [{ key: "devis", label: "Fournitures", measure: null, kind: "autres" as const, rows }], total: rows.length, toCheck: rows.filter((r) => r.status === "check").length };
  const purchase: PurchaseView = { ...raw, toBuy: sorted, questions: decisions, screen, canValidate: rows.length > 0 && rows.every((r) => r.status !== "check") && decisions.every((d) => ctx.answers[d.key] !== undefined) };
  const answers = ctx.answers as Record<string, string | { value: string; unit: string } | null>;
  const overridden = applyPurchaseOverrides(purchase, answers);
  const confirmed = avecLesAlertes(ctx.validated ? applyRuleConfirmations(overridden, answers, ctx.validated) : overridden, answers);
  // Les interdits du code (§41.3 : jamais de m² d'ardoises, de lot, de métal sans dimension) : orange, comme partout.
  const finished = withShortReasons(ctx.interdits ? applyOrangeFlags(confirmed, forbiddenFlags(confirmed), answers) : confirmed);
  // La raison d'une ligne orange : la donnée que le modèle demande, ou ce que le fournisseur précisera (§51.5).
  // Retour du fondateur (2026-10-12) : « une précision ne s'écrit que si elle apporte une info absente de la désignation ;
  // jamais de doublon » (« épaisseur : au choix du fournisseur » deux fois, alors que « 0,65 mm » est dans le nom).
  // UN MOT DIT UNE FOIS (recette du 13 décembre 2026 : « Crochets antivent d'antivent ») : le complément « d'X » ou « de X »
  // qui redit un mot déjà dans le nom tombe (« Crochets antivent »).
  // « Crochets antivent d'antivent » : le mot redit juste après lui-même, par « de » ou « d' », tombe ; « fenêtre de toit,
  // à la taille de la fenêtre de toit » reste (le mot n'est pas redit juste derrière).
  // « Gouttière PVC blanc blanche » (P09) : la teinte écrite, puis la teinte calculée, accordée : une seule fois.
  const sansRedite = (label: string) => label.replace(/\b(\p{L}{4,})\s+d(?:e\s+|['’])\1\b/giu, "$1").replace(/\b(blanc|gris|brun|noir|vert)(?:\s+\d+(?:[.,]\d+)?\s*m)?\s+(blanche|grise|brune|noire|verte)\b/giu, (t, a: string, b: string) => (normalizeText(b).startsWith(normalizeText(a)) ? b : t));
  // RÈGLE CHANGÉE (devis difficiles, D05, 1er janvier 2027) : avant, « Fenêtres de toit VELUX GGL SK06, avec leur raccord
  // d'étanchéité EDW pour tuiles · 3 » ET la ligne calculée des raccords → la ligne écrite ne redit pas le raccord que le
  // calcul sort sur sa propre ligne (le négoce le lirait deux fois). Seulement quand le calcul sort un vrai raccord
  // d'étanchéité : « avec raccord ZWC » sur bac acier (D-2022-071, « à voir avec ton négoce ») reste écrit.
  const raccordsComptes = finished.toBuy.filter((x) => x.kind === "computed" && /^raccords? d.[ée]tanch/i.test(x.label)).map((x) => x.label);
  const raccordCompte = raccordsComptes.length > 0;
  const sansLeRaccordCompte = (label: string) => {
    const court = label.replace(/[,;]?\s*(?:\+|et|avec|y compris|compris)\s+(?:(?:son|ses|leurs?|les?|un|des)\s+)?raccords?\b[^,;()]*$/i, "").trim();
    // Une référence écrite que le raccord calculé ne porte pas (« avec raccord ZWC ») n'est jamais perdue.
    const codes = label.slice(court.length).match(/\b[A-Z]{3}\b/g) ?? [];
    if (codes.some((c) => !raccordsComptes.some((r) => r.includes(c)))) return label;
    return court.length >= 6 ? court : label;
  };
  const toBuyPropre = finished.toBuy.map((b00) => {
    const b0 = raccordCompte && b00.kind === "direct" && !b00.parLArtisan && !/^raccords?\b/i.test(b00.label) && sansLeRaccordCompte(b00.label) !== b00.label ? { ...b00, label: sansLeRaccordCompte(b00.label) } : b00;
    // Une donnée qui manque en fin de nom (« Raccords … (type EDL), » sans la taille de la fenêtre) ne laisse pas sa virgule.
    const net = sansRedite(b0.label).replace(/\s*[,;]\s*$/, "");
    const b = net === b0.label ? b0 : { ...b0, label: net };
    if (!b.precision) return b;
    const propre = precisionPropre(b.precision, b.label);
    if (propre === b.precision) return b;
    const { precision: _p, ...rest } = b;
    return propre ? { ...rest, precision: propre } : rest;
  });
  // RECETTE DU 13 DÉCEMBRE 2026 (Greg : « on n'affiche jamais ce qui n'apprend rien à l'artisan ») : les notes du modèle
  // (« Page 3 : seulement la mention Bon pour accord… ») ne s'affichent plus ; seuls les avertissements du code restent
  // (amiante, pente sous le minimum). Avant : les notes de la lecture s'ajoutaient en bulle jaune en haut de la liste.
  // L'avertissement d'une famille (l'amiante, §18) vient du code : une ligne du devis qui en dit les mots, ou une note qui
  // le recopie mot pour mot.
  const textes = ctx.lignes.map((l) => ` ${normalizeText(l.ligne.designation)} `);
  const avertis = ctx.ref.families.filter((f) => f.warning && (ctx.notes.includes(f.warning) || (f.keywords ?? []).some((k) => textes.some((t) => t.includes(` ${normalizeText(k)} `))))).map((f) => f.warning!);
  return { ...finished, toBuy: toBuyPropre, warnings: [...new Set([...finished.warnings, ...avertis])], screen: { ...finished.screen, groups: finished.screen.groups.map((g) => ({ ...g, rows: g.rows.map((r) => (r.status === "check" && r.itemKey && reasons.has(r.itemKey) ? { ...r, reason: reasons.get(r.itemKey)! } : r)) })) } };
}

/**
 * Une réponse telle que le négoce la lit (retour du fondateur, 2026-10-12 : « Ce document sert au négoce, ça ne sert à rien
 * qu'il voie les questions que tu m'as posées ») : le nom court de la donnée et la valeur (« Matière de la descente :
 * zinc »), jamais le texte de la question ; une donnée qui nomme l'article ou qui est une question : la valeur seule.
 */
export function reponseLue(donnee: string, valeur: string): string {
  const d = donnee.trim();
  return d && !/\s:\s|\?|\b(tu|ta|ton|tes|te|toi)\b/i.test(d) ? `${d.charAt(0).toUpperCase()}${d.slice(1)} : ${valeur}` : valeur;
}

/** Les mots qui portent une donnée (« teinte », « référence »), sans les mots creux ; « référence » vaut « modèle ». */
const MOTS_CREUX = new Set(["pour", "avec", "dans", "sans", "quel", "quelle", "quels", "quelles", "votre", "cette", "est", "les", "des", "une", "aux", "sur", "type", "choix", "preciser"]);
const SYNONYMES: Record<string, string> = { reference: "modele", ref: "modele", marque: "modele", gamme: "modele", couleur: "teinte", coloris: "teinte", ral: "teinte" };
function motsDeDonnee(t: string): string[] {
  return normalizeText(t)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !MOTS_CREUX.has(w))
    .map((w) => SYNONYMES[w] ?? w.replace(/s$/, ""));
}

/**
 * Les données du calcul connues (réponse `param:<clé>`, portée ou non, ou habitude d'entreprise), sous la forme d'une
 * question répondue : leur nom et leur question disent quel sujet « à préciser » elles tranchent. Une portée (« @ouvrage »)
 * se garde dans `ligne` : la donnée ne vaut que pour cet ouvrage.
 */
function donneesConnues(ref: Referential, answers: Answers, preferences: CompanyPreferences | undefined): (Asked & { ouvrages: ReadonlySet<string> })[] {
  const out: (Asked & { ouvrages: ReadonlySet<string> })[] = [];
  const vus = new Set<string>();
  const ajouter = (cle: string, brut: unknown) => {
    if (brut === undefined || brut === null || vus.has(cle)) return;
    const [base, portee] = cle.split("@") as [string, string | undefined];
    const ouvrages = ref.workItems.filter((w) => w.params.some((p) => p.key === base) && (!portee || w.id === baseOf(portee)));
    const def = ouvrages[0]?.params.find((p) => p.key === base);
    if (!def) return;
    const v = typeof brut === "string" ? brut : String((brut as { value?: unknown }).value ?? "");
    const label = def.display?.[v] ?? def.choices?.find((c) => c.value === v)?.label ?? v;
    if (!label || label === "ok") return;
    vus.add(cle);
    out.push({ key: `param:${cle}`, question: { key: `param:${cle}`, text: def.question ?? def.label } as never, q: { cle: base, donnee: def.label, texte: def.question ?? def.label, ligne: null, boutons: [{ label, valeur: v }] } as never, ouvrages: new Set(ouvrages.map((w) => w.id)) });
  };
  for (const [k, v] of Object.entries(answers)) if (k.startsWith("param:")) ajouter(k.slice("param:".length), v);
  for (const [k, v] of Object.entries(preferences?.params ?? {})) ajouter(k, v);
  return out;
}

/** La question répondue tranche-t-elle ce sujet « à préciser » (« teinte » ↔ « Teinte et référence de la tuile ») ? */
function tranche(a: Asked, sujet: string): boolean {
  const dit = new Set(motsDeDonnee(`${a.q.donnee} ${a.q.texte}`));
  return motsDeDonnee(sujet).some((w) => dit.has(w));
}

/**
 * Les réponses d'une ligne (§51.3, §51.6) : chaque question posée et répondue (les deux vagues) qui la vise : celle que
 * sa fourniture attend, celle posée sur sa ligne, ou celle du chantier qui tranche un de ses sujets « à préciser » et
 * nomme la fourniture (ou dont aucune autre ligne n'a le sujet). Retirée (null) ou sans réponse : pas une réponse.
 */
function reponsesDeLaLigne(posees: readonly Asked[], answers: Answers, line: LigneLecture, f: LectureFourniture, lignes: readonly LigneLecture[]): { a: Asked; valeur: string }[] {
  const nom = new Set(motsDeDonnee(f.nom));
  const out: { a: Asked; valeur: string }[] = [];
  for (const a of posees) {
    const v = answers[a.key] ?? (scopedParam(a.key) !== null ? answers[`param:${a.q.cle}`] : undefined);
    if (v === undefined || v === null) continue;
    const brut = typeof v === "string" ? v : `${v.value}${v.unit && v.unit !== "u" ? ` ${v.unit}` : ""}`;
    const valeur = a.q.boutons.find((b) => b.valeur === brut)?.label ?? brut;
    if (!valeur || valeur === "ok") continue;
    const surLaLigne = a.q.ligne !== null && (a.q.ligne === line.ligne.ref || line.ligne.ref.startsWith(`${a.q.ligne}.`));
    if (f.attend.includes(a.q.cle) || (surLaLigne && (f.aPreciser.some((t) => tranche(a, t)) || !lignes.some((l) => l.id !== line.id && l.ligne.ref === line.ligne.ref && l.fourniture)))) {
      out.push({ a, valeur });
      continue;
    }
    if (a.q.ligne !== null && !surLaLigne) continue;
    const sujets = f.aPreciser.filter((t) => tranche(a, t));
    if (sujets.length === 0) continue;
    const nomme = motsDeDonnee(`${a.q.donnee} ${a.q.texte}`).some((w) => nom.has(w));
    const seule = !lignes.some((l) => l.id !== line.id && l.fourniture && l.fourniture.aPreciser.some((t) => tranche(a, t)));
    if (surLaLigne || nomme || seule) out.push({ a, valeur });
  }
  return out;
}

/** Un nombre écrit (« 151 », « 1 472,5 »), ou null. */
function nombre(v: string | null | undefined): number | null {
  const n = Number((v ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  return v && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * LA LECTURE RECALÉE SUR LES LIGNES ENVOYÉES (Greg, 12 décembre 2026, D015 : « Chantier : 51100 Reims » ne doit jamais
 * devenir une ligne). Le modèle saute une ligne qui n'est pas un article (l'en-tête, la référence du devis) : sa lecture
 * a alors moins de lignes que l'envoi. Avant, elle était jetée en silence et la liste repartait des lignes brutes. Chaque
 * ligne lue est remise à sa place par son repère (« 3 », « L3 », « 1:003 ») ; une ligne sautée sans quantité est hors
 * quantitatif (repliée, jamais envoyée) ; une ligne sautée AVEC une quantité reste telle qu'écrite (rien ne disparaît,
 * §49.1). Repères illisibles, en double ou hors de l'envoi : null (la lecture ne se recale pas).
 */
export function lectureRecaleeSurLesLignes(
  lecture: LectureDevis,
  lines: readonly { designation: string; quantity: string | null; unit: string | null }[],
): LectureDevis | null {
  // « PM », « forfait », « ens » écrits à la place de la quantité et que la lecture a laissés tomber : la ligne les garde
  // (devis difficiles, D10 : « Ventilation : chatières | PM » sortait « 4 chatières », comptées sur la surface du toit).
  const avecSansMesure = (lue: LectureLigne, l: { quantity: string | null; unit: string | null }): LectureLigne => {
    const ecrit = [l.quantity, l.unit].find((x) => x && !/\d/.test(x) && sansMesure(x, null));
    return ecrit && !sansMesure(lue.quantite, lue.unite) && !/\d/.test(lue.quantite ?? "") ? { ...lue, quantite: lue.quantite?.trim() ? lue.quantite : null, unite: ecrit } : lue;
  };
  if (lecture.lignes.length === lines.length) {
    const lignes = lecture.lignes.map((lue, i) => avecSansMesure(lue, lines[i]!));
    return lignes.some((l, i) => l !== lecture.lignes[i]) ? { ...lecture, lignes } : lecture;
  }
  if (lecture.lignes.length > lines.length || lecture.lignes.length === 0) return null;
  const places = placesParRepere(lecture.lignes, lines) ?? placesParOrdre(lecture.lignes, lines);
  if (!places) return null;
  // LE DEVIS, PAS SA MISE EN PAGE (passe avant lancement, 1er janvier 2027, D01 à D05). RÈGLE CHANGÉE : avant, toute ligne
  // sautée sans quantité qui n'était pas un en-tête « Libellé : valeur » devenait une fourniture « à préciser » ; un titre
  // (« 2. COUVERTURE TUILES »), « Page 2/3 », « Report page 1 », un montant seul (« 14 208,00 »), une lettre de lot et la
  // suite d'une désignation coupée sur deux lignes sortaient dans la liste. Maintenant : ces lignes ne sont jamais des
  // articles (`jamaisUnArticle`), et la suite d'une désignation est recollée à la ligne du dessus, jamais une ligne à elle seule.
  const lignes: LectureLigne[] = [];
  lines.forEach((l, i) => {
    const lue = places.get(i + 1);
    if (lue) {
      lignes.push(avecSansMesure(lue, l));
      return;
    }
    const designation = l.designation.trim();
    const quantite = /\d/.test(l.quantity ?? "") ? l.quantity!.trim() : null;
    const repliee = (): LectureLigne => ({ ref: String(i + 1), designation, quantite, unite: l.unit?.trim() || null, role: "hors_quantitatif", fournitures: [] });
    if (jamaisUnArticle(designation, quantite)) {
      lignes.push(repliee());
      return;
    }
    // SUGGÉRER SANS OUBLIER (Greg, 13 décembre 2026) : seul un EN-TÊTE sauté sans quantité (« Chantier : 51100 Reims »,
    // « Référence du devis… », une ligne en « Libellé : valeur ») est hors quantitatif. Une fourniture écrite sans quantité
    // (« Closoir ventilé ») reste, telle qu'écrite, « quantité à préciser » ; avant, elle disparaissait aussi.
    const enTete = /:|^\s*(?:chantier|r[ée]f[ée]rence|r[ée]f\.?|devis|client|adresse|date|total|tva|sous-total|lot|objet)\b/i.test(designation);
    if (!quantite && enTete) {
      lignes.push(repliee());
      return;
    }
    const dessus = lignes[lignes.length - 1];
    if (!quantite && dessus && suiteDeDesignation(designation, lines[i - 1]?.designation ?? "", dessus)) {
      // Recollée : la ligne du dessus porte toute la désignation (le modèle l'a souvent déjà recollée lui-même).
      if (!contientLesMots(dessus.designation, designation)) lignes[lignes.length - 1] = { ...dessus, designation: `${dessus.designation} ${designation}` };
      lignes.push({ ...repliee(), suite: true });
      return;
    }
    lignes.push(lectureDepuisLignes([{ id: String(i + 1), designation, quantity: quantite, unit: l.unit?.trim() || null }]).lignes[0]!);
  });
  // Un repère en double après le recalage (une ligne lue « 2 » et une ligne remise « 2 ») : chaque ligne garde le sien.
  if (new Set(lignes.map((l) => l.ref)).size !== lignes.length) return null;
  return { ...lecture, lignes };
}

const motsDe = (t: string) => new Set(sansAccent(t).toLowerCase().split(/[^a-z0-9]+/).filter((m) => m.length >= 3));
/** Tous les mots de `partie` (ou presque : quatre sur cinq) se lisent dans `tout`. */
function contientLesMots(tout: string, partie: string): boolean {
  const a = motsDe(tout);
  const b = [...motsDe(partie)];
  return b.length > 0 && b.filter((m) => a.has(m)).length / b.length >= 0.8;
}
/**
 * La suite d'une désignation coupée par la mise en page (« Gouttière zinc demi-ronde développé » / « 25, pose sur crochets ») :
 * une ligne sans quantité, sous une ligne lue, que le modèle a déjà recollée à celle du dessus (ses mots s'y lisent), ou qui
 * commence en minuscule ou par un chiffre, ou dont la ligne du dessus finit sur un mot de liaison ou une virgule.
 */
function suiteDeDesignation(ligne: string, ecriteAuDessus: string, dessus: LectureLigne): boolean {
  if (dessus.role === "hors_quantitatif" && !dessus.suite && dessus.quantite === null) return false;
  const texteLu = [dessus.designation, ...dessus.fournitures.flatMap((f) => [f.nom, f.precision ?? ""])].join(" ");
  if (contientLesMots(texteLu, ligne) && !contientLesMots(ecriteAuDessus, ligne)) return true;
  if (/^[\p{Ll}\d(]/u.test(ligne)) return true;
  return /(?:[,;:]|\b(?:et|ou|de|du|des|d|en|sur|sous|par|pour|avec|sans|compris|y compris|à|a|au|aux|la|le|les|y)\s*['’]?)\s*$/iu.test(ecriteAuDessus.trim());
}
/** Une ligne lue est bien celle envoyée : la moitié au moins de ses mots (ou de ceux de l'envoi) s'y retrouvent. */
function memeLigne(lue: string, envoyee: string): boolean {
  // Une ligne à trous déjà remise au propre (« Gouttière zinc demi-ronde 25 (à vérifier sur ton devis) » pour « Goutt??re
  // z?nc demi-r?nde 25 ») : ses mots entiers ne sont plus ceux de l'envoi ; un mot commun suffit.
  const aTrous = lue.includes(MENTION_A_VERIFIER);
  const a = motsDe(aTrous ? lue.replace(`(${MENTION_A_VERIFIER})`, " ") : lue);
  const b = motsDe(envoyee);
  if (a.size === 0 || b.size === 0) return false;
  let communs = 0;
  for (const m of a) if (b.has(m)) communs += 1;
  return aTrous ? communs >= 1 : communs / Math.min(a.size, b.size) >= 0.5;
}
/** Par le repère (« 3 », « L3 », « 1:003 »), chaque ligne vérifiée par ses mots. */
function placesParRepere(lues: readonly LectureLigne[], lines: readonly { designation: string }[]): Map<number, LectureLigne> | null {
  const places = new Map<number, LectureLigne>();
  for (const l of lues) {
    const m = /(\d+)\s*$/.exec(l.ref.trim());
    const k = m ? Number(m[1]) : NaN;
    if (!Number.isInteger(k) || k < 1 || k > lines.length || places.has(k) || !memeLigne(l.designation, lines[k - 1]!.designation)) return null;
    places.set(k, l);
  }
  return places;
}
/** Le modèle a renuméroté : chaque ligne lue, dans l'ordre, prend la prochaine ligne envoyée qui a ses mots. */
function placesParOrdre(lues: readonly LectureLigne[], lines: readonly { designation: string }[]): Map<number, LectureLigne> | null {
  const places = new Map<number, LectureLigne>();
  let i = 0;
  for (const l of lues) {
    while (i < lines.length && !memeLigne(l.designation, lines[i]!.designation)) i += 1;
    if (i >= lines.length) return null;
    places.set(i + 1, { ...l, ref: String(i + 1) });
    i += 1;
  }
  return places;
}

/**
 * Une lecture SANS modèle (lignes d'un partenaire §38, ancien quantitatif sans lecture enregistrée) : chaque ligne est la
 * fourniture telle qu'écrite, sans ouvrage ni calcul ; une unité en heures, forfait ou jour n'est jamais une fourniture
 * (§49.9). Aucun mot n'est cherché dans la ligne.
 */
export function lectureDepuisLignes(lines: readonly { id: string; designation: string; quantity: string | null; unit: string | null }[], options: { alaMain?: boolean } = {}): LectureDevis {
  return {
    metier: null,
    lots: [],
    fiche: { donnees: [] },
    bref: [],
    questions: [],
    lignes: lines.map((l) => {
      const sans = isWithoutSupplyUnit(l.unit);
      // Ce qui suit « - » n'est jamais perdu (catalogue métier, Greg, 31 octobre 2026 : « conserve la désignation ») : le
      // nom garde ce qui précède, la précision le reste (« Tuile Zéphyr - modèle ZX 12 »).
      const [avant, ...apres] = withoutLabour(l.designation).split(" - ");
      const reste = apres.join(" - ").trim();
      return {
        ref: l.id,
        ...(options.alaMain ? { alaMain: true as const } : {}),
        designation: l.designation,
        quantite: l.quantity,
        unite: l.unit,
        role: sans ? ("hors_quantitatif" as const) : ("fourniture" as const),
        fournitures: sans ? [] : [{ nom: avant!.trim() || l.designation, quantite: l.quantity, unite: l.unit, ouvrage: null, emplacement: null, donnees: {}, attend: [], aPreciser: [], precision: reste || null }],
      };
    }),
    contexte: null,
    notes: [],
  };
}

/**
 * UNE RÉPONSE QUI CHANGE D'OUVRAGE (Greg, 5 décembre 2026 : « PVC » au modèle de la gouttière zinc) : l'ouvrage de la ligne
 * devient celui que la réponse nomme (`ParamDef.basculeVers`), qui la calcule avec ses propres règles (jonctions, dilatation,
 * teinte) ; ses données (la matière) sont posées comme des réponses. Ce qui est déjà lu (la longueur, les descentes) suit ;
 * une ligne dont l'article n'existe pas dans l'ouvrage d'arrivée garde le sien.
 */
export function basculerLesOuvrages(ref: Referential, plan: QuotePlan, answers: Readonly<Record<string, EngineAnswer>>): void {
  for (const input of plan.inputs) {
    const work = ref.workItems.find((w) => w.id === baseOf(input.workItemId));
    for (const def of work?.params ?? []) {
      const b = def.basculeVers;
      if (!b) continue;
      const reponse = answers[scopedKey(def.key, input.workItemId)] ?? answers[`param:${def.key}`];
      const lue = input.params[def.key];
      const valeur = typeof reponse === "string" ? reponse.trim() : reponse ? reponse.value : reponse === undefined ? lue?.value : undefined;
      if (valeur !== b.valeur) continue;
      const cible = ref.workItems.find((w) => w.id === b.ouvrage);
      if (!cible || plan.inputs.some((i) => i.workItemId === b.ouvrage)) continue;
      const ancien = input.workItemId;
      const nouveau = b.ouvrage + ancien.slice(baseOf(ancien).length);
      const params: typeof input.params = {};
      for (const [k, v] of Object.entries(input.params)) if (cible.params.some((p) => p.key === k)) params[k] = v;
      for (const [k, v] of Object.entries(b.donnees ?? {})) params[k] = { value: v, unit: cible.params.find((p) => p.key === k)?.unit ?? "u", origin: "artisan", evidence: "Votre réponse" };
      input.params = params;
      input.workItemId = nouveau;
      input.mentioned = input.mentioned.filter((s) => cible.slots.some((x) => x.key === s));
      input.products = Object.fromEntries(Object.entries(input.products).filter(([s]) => cible.slots.some((x) => x.key === s)));
      for (const l of plan.lines) {
        if (l.status !== "planned" || l.workItemId !== ancien || !cible.slots.some((x) => x.key === l.slot)) continue;
        l.workItemId = nouveau;
        l.mentions = l.mentions.filter((s) => cible.slots.some((x) => x.key === s));
      }
      for (const [k, v] of Object.entries(plan.characteristicsBySlot)) {
        const slot = k.slice(ancien.length + 1);
        if (k.startsWith(`${ancien}/`) && cible.slots.some((x) => x.key === slot)) plan.characteristicsBySlot[`${nouveau}/${slot}`] = v;
      }
      break;
    }
  }
}
