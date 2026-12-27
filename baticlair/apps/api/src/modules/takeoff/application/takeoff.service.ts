import { ecranGarde } from "./ecran-garde.js";
import {
  baseOf,
  reponseCourante,
  valeursConfirmees,
  type SectionDuDevis,
  lectureParLots,
  AI_ADDITION,
  MISSING_INFO,
  CONSUMABLES_KEY,
  AI_DOUBT,
  FORBIDDEN,
  applyPurchaseOverrides,
  RATIO,
  ORDER_WEIGHT,
  type OrderGap,
  assessTakeoffLine,
  climateZone,
  baseDuMetier,
  zoneDeLAdresse,
  isCoastal,
  type Referential,
  postalCodeIn,
  DEFAULT_EXTRACTION_POLICY,
  planReading,
  priceTableAt,
  ROOFING_REFERENTIAL,
  REFERENTIALS,
  referentialFor,
  tradeProfile,
  type ArtisanView,
  type EngineAnswer,
  type PurchaseView,
  type SiteFact,
  type CorrectionAction,
  type ExtractionPolicy,
  type RoleProposal,
  type LineSnapshot,
  type LineValidation,
  type TakeoffIssue,
  type TakeoffValidation,
  siteBrief,
  communeOf,
  METIER_NAMES,
  tradeIdOf,
  type SiteBrief,
  normalizeText,
  appliquerRelecture,
  ficheChantier,
  ficheCorrigee,
  type FicheChantier,
  ecranDeLecture,
  ecranParLots,
  LOTS_KEY,
  metierDeLecture,
  metierFerme,
  PHRASE_METIER_BIENTOT,
  sansLesMetiersFermes,
  SUGGESTIONS_AUCUNE,
  SUGGESTIONS_KEY,
  SUGGESTIONS_DITES,
  exportPourLecture,
  ficheAvecBref,
  lectureDepuisLignes,
  MOT_INCONNU_KEY,
  lectureRecaleeSurLesLignes,
  lignesDeLecture,
  ajouterALaLecture,
  ficheDeLaDictee,
  calculerLaFiche,
  communeDeLaDictee,
  COMMUNE_KEY,
  nEstPasUneCommune,
  controleFinal,
  type FicheDeChantier,
  type ProblemeDeControle,
  lotLabel,
  choixParPiece,
  donneesDicibles,
  piecewiseParams,
  type ChoixDePiece,
  type DonneeDicible,
  scopedKey,
  type LectureDevis,
  valeurApprise,
  designationsDuDevis,
  avecLesLignesOubliees,
  lignesDuTexte,
  phraseGrosDevis,
  poidsAnalyse,
} from "@baticlair/domain";
import { CODE_CREDIT_EPUISE } from "../../../platform/ai/credit-ia.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import type { DocumentInput, ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { AiUsageRecorder, AnalysisMeter } from "../../ai-usage/index.js";
import { imageMimeType, looksLikePdf, type DocumentAiInput, type DocumentRepository, type DocumentWithProcessing, type PreparedDocument } from "../../documents/index.js";
import type { CompanyMemory, CorrectionJournal, HabitudesService } from "../../learning/index.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { decodeRelecture, dejaEcritSurLaListe, doublonDe, FICHE_RELECTURE_PROMPT, type FicheRelecteur, type QuestionPosee, type RelectureQuestion } from "./fiche-relecture.js";
import { LECTURE_PROMPT, REPERAGE_PROMPT, type LectureReader, type LignesEnCours } from "./lecture-reader.js";
import { lireLotParLot } from "./lecture-par-lots.js";
import { LISTE_PROMPT, type ListeLigne, type ListeReader } from "./liste-reader.js";
import type { LineFields, TakeoffRecord, TakeoffRepository } from "./takeoff.repository.js";

/**
 * Lecture d'un devis par l'IA (PD-046) :
 * - un seul appel pour un devis normal ; un très gros devis est lu en blocs
 *   de pages, décidés avant tout appel par le plan de lecture ;
 * - une réponse coupée (trop longue) n'est JAMAIS redemandée à l'identique :
 *   le bloc est relu en deux moitiés ; une page seule trop dense échoue ;
 * - une réponse illisible ou une panne passagère : une seule relance ;
 * - un document dont le coût estimé est anormal pour un devis est refusé
 *   avant tout appel, et le nombre d'appels est plafonné.
 */
export interface ReadingOptions {
  /** La lecture part en même temps que le repérage des métiers (`LECTURE_ET_REPERAGE_ENSEMBLE`) ; éteint sans réglage. */
  lectureEtReperageEnsemble?: boolean;
  /**
   * L'apprentissage des corrections (Greg, 24 octobre 2026) : une correction répétée sur 2 chantiers (ou validée par l'admin
   * après 3 artisans) s'applique d'elle-même à la liste, « Ajusté selon tes habitudes », annulable en un clic.
   */
  habitudes?: Pick<HabitudesService, "apprendre" | "ajustements" | "annuler"> & Partial<Pick<HabitudesService, "noterReponse" | "reponsesValidees">>;
  /** Compte autorisé à voir les calculs des règles en brouillon (marqués « provisoire »), pour les valider. */
  isValidator?: (tenant: TenantContext) => Promise<boolean>;
  /** Pose dans le moteur la table des pointes réglée dans l'admin, avant chaque calcul. */
  fixations?: () => Promise<void>;
  /** Adresse du chantier (code postal → zone climatique), sans rien demander à l'artisan. */
  projectAddress?: (tenant: TenantContext, projectId: string) => Promise<string | null>;
  /** Infos chantier facultatives : la note de l'artisan (texte libre, commentaires de croquis), lue à chaque calcul. */
  projectNotes?: (tenant: TenantContext, projectId: string) => Promise<string | null>;
  /**
   * Le chantier fictif du mode démo (« Essayer avec un chantier fictif ») : son devis, inventé, est lu par la lecture
   * simulée déterministe (celle des tests), sans appel au modèle : immédiat et gratuit (recette en ligne du 25 octobre
   * 2026 : plus d'une minute de vraie lecture payante à chaque essai). Un vrai devis n'y passe jamais.
   */
  lecteurDemo?: (tenant: TenantContext, projectId: string) => Promise<LectureReader | null>;
  /**
   * Version figée par chantier (plan v3 §3) : le référentiel est enregistré à sa version quand le quantitatif naît,
   * et chaque recalcul relit CETTE version. Sans ce port, le référentiel du jour sert (tests unitaires).
   */
  referentials?: { ensure(ref: Referential): Promise<void>; load(version: string): Promise<Referential | null> };
  /** Mesures de chaque lecture (journal du serveur), en plus de leur enregistrement avec l'analyse. */
  onStats?: (stats: ReadingStats) => void;
  policy?: ExtractionPolicy;
  /** §51.2 : la relecture IA d'une réponse « Autre » (absente : la réponse écrite est gardée telle quelle). */
  relecteur?: FicheRelecteur;
  /**
   * §51.5 : LA LECTURE PAR LE MODÈLE, en un appel (devis complet + référentiel) : fiche, bref, questions, fourniture par
   * ligne. Absent, ou lecteur simulé sans lecture enregistrée pour ce devis : l'ancienne lecture (prompt A) sert encore.
   */
  lecteur?: LectureReader;
  /** « J'ai déjà ma liste » : la lecture d'image ou de PDF d'une liste déjà comptée (lignes telles qu'écrites, aucun calcul). */
  listeur?: ListeReader;
  /** Le nom de l'entreprise, injecté dans le prompt B ({nom_entreprise}). */
  companyName?: (tenant: TenantContext) => Promise<string | null>;
  /**
   * Parcours §48 : le chantier créé par le seul dépôt du PDF prend le nom lu dans le devis (« Chantier Dupont »), et
   * l'adresse ou le client s'ils sont vides. Jamais un nom que l'artisan a déjà donné.
   */
  nameProject?: (tenant: TenantContext, projectId: string, read: { client: string | null; address: string | null; commune?: string | null }) => Promise<void>;
  /** Coût estimé au-delà duquel un document n'est pas un devis normal (micro-dollars). */
  maxAnalysisMicroUsd?: number;
  now?: () => Date;
  /**
   * Lecture longue (gros devis scanné) : au-delà de ce délai, la réponse part (« lecture en cours »)
   * et la lecture continue en arrière-plan ; l'écran suit son état. Audit de lancement, B3.
   */
  answerWithinMs?: number;
  /** Lecture échouée (IA en panne, réponse inutilisable, erreur imprévue) : prévenir l'équipe (B5). */
  onReadingFailed?: (reason: string) => void;
  /**
   * Revue du 26 octobre 2026 : une panne PASSAGÈRE du fournisseur d'IA (indisponible, trop lent) part dans la file de
   * reprise (deux nouveaux essais, puis alerte). Une réponse illisible ou refusée ne se retente pas seule (elle coûterait
   * pour rien) : l'artisan garde « Réessayer ».
   */
  onEchecPassager?: (tenant: TenantContext, documentId: string, reason: string) => void;
  /**
   * §48 : « Va boire un café, je te préviens quand c'est prêt. » Une lecture ou un calcul trop long pour une réponse
   * (passé en arrière-plan) prévient l'artisan qui l'a lancé quand il finit : questions prêtes, ou liste prête.
   */
  onReady?: (tenant: TenantContext, ready: { step: "questions" | "resultat"; projectId: string }) => Promise<void>;
  /** Lot 6 : un devis où la lecture n'a rien trouvé remonte dans la file d'exceptions de l'admin (document illisible). */
  onIllisible?: (tenant: TenantContext, d: { documentId: string; projectId: string | null; nom: string }) => Promise<void>;
  /** Garde la lecture en vie après la réponse (Vercel : waitUntil). Par défaut : elle continue seule. */
  keepAlive?: (work: Promise<unknown>) => void;
  /** §45.8 : la mémoire des consommables de l'entreprise (« On ajoute ? »). */
  consumables?: ConsumableHabits;
  /** §47.4 : les règles « à vérifier » confirmées par les artisans ; trois entreprises différentes les valident. */
  rules?: RuleConfirmations;
}

/**
 * §47.4 / §47.5 : « C'est bon » sur une ligne orange (écran) ou une ligne commandée telle quelle (bon de commande)
 * confirme ses règles pour l'entreprise ; validée selon `ruleValidatedBy` (3 écrans, 2 bons, ou 1 bon + 1 autre).
 */
export interface RuleConfirmations {
  /** Parmi ces règles, celles qui sont validées. */
  validated(keys: readonly string[]): Promise<Set<string>>;
  confirm(tenant: TenantContext, keys: readonly string[], source?: "screen" | "order"): Promise<void>;
}

/**
 * §45.8 : ce que l'entreprise a fait des suggestions. Refusée trois chantiers d'affilée : plus proposée ; une ligne
 * ajoutée à la main sur deux chantiers différents devient une suggestion.
 */
export interface ConsumableHabits {
  hidden(tenant: TenantContext): Promise<Set<string>>;
  manual(tenant: TenantContext): Promise<{ key: string; designation: string; quantity: string | null; unit: string | null }[]>;
  answered(tenant: TenantContext, entry: { key: string; designation: string; accepted: boolean; projectId: string }): Promise<void>;
  addedByHand(tenant: TenantContext, entry: { designation: string; quantity: string | null; unit: string | null; projectId: string }): Promise<void>;
}

/** Clé d'une ligne ajoutée à la main (« Bâche de protection 4 × 5 m » → « manual:bache de protection 4 x 5 m »). */
export const manualKey = (designation: string) =>
  `manual:${designation.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/×/g, "x").replace(/\s+/g, " ").trim()}`;

/**
 * La lecture tourne dans la fonction serveur qui a reçu le devis (Vercel : 300 s au plus, puis elle est coupée). Un appel
 * IA ne part que s'il a le temps de finir avant cette limite (`AI_CALL_TIMEOUT_MS`) ; sinon la lecture échoue
 * proprement (« timeout ») au lieu d'être coupée en route.
 */
export const READING_BUDGET_MS = 280 * 1000;
/** Durée maximale d'un appel IA de lecture (le client Anthropic coupe au-delà, sans relance cachée). */
export const AI_CALL_TIMEOUT_MS = 170 * 1000;
/** Une lecture « en cours » depuis plus longtemps a été interrompue (fonction coupée) : elle compte comme échouée. */
export const STALE_READING_MS = 5 * 60 * 1000;
/** Un calcul (appel IA n° 2) commencé depuis plus longtemps a été coupé : il peut repartir. */
export const STALE_CALCUL_MS = 3 * 60 * 1000;
/** Le repérage des métiers avant la lecture (modèle rapide, texte seul) : au-delà, la lecture part avec le métier donné. */
export const REPERAGE_MAX_MS = 25 * 1000;

/**
 * Le client et l'adresse lus dans l'en-tête du devis (prompt A, « contexte ») : clés libres, on prend la première qui
 * ressemble (« client », « nom du client », « maître d'ouvrage » ; « adresse », « adresse du chantier »).
 */
export function quoteIdentity(context: Record<string, string> | null): { client: string | null; address: string | null; commune?: string | null } {
  const entries = Object.entries(context ?? {}).map(([k, v]) => [normalizeText(k), String(v ?? "").trim()] as const).filter(([, v]) => v.length > 0 && v.length <= 160);
  const pick = (re: RegExp) => entries.find(([k]) => re.test(k))?.[1] ?? null;
  // Check UX, point 12 (Greg, 8 décembre 2026) : sans adresse lue, la commune ou la ville du chantier nomme le chantier
  // (avant : « Nouveau chantier » restait).
  return { client: pick(/\b(client|maitre d.?ouvrage|proprietaire|destinataire)\b/), address: pick(/\badresse\b/), commune: pick(/\b(commune|ville|localite|lieu)\b/) };
}

/** Où en est la lecture du devis client d'un chantier, tant que la liste n'existe pas. */
export interface ReadingState {
  status: "reading" | "failed";
  /** Raison de l'échec (« interrupted », « abnormal_size »…), ou null. */
  reason: string | null;
  /** Pendant la lecture : les lignes du devis déjà lues (ses propres mots) et leur nombre. Absent tant que rien n'est lu. */
  lignes?: string[];
  total?: number;
}

/** Les lignes déjà lues, notées avec l'analyse en cours (`suiviDesLignes`) ; rien si la note n'a pas cette forme. */
function lignesNotees(readingStats: unknown): { lignes: string[]; total: number } | null {
  const enCours = (readingStats as { enCours?: { lignes?: unknown; total?: unknown } } | null | undefined)?.enCours;
  if (!enCours || !Array.isArray(enCours.lignes) || typeof enCours.total !== "number" || enCours.total <= 0) return null;
  return { lignes: enCours.lignes.filter((l): l is string => typeof l === "string").slice(0, 200), total: enCours.total };
}

/** Écart minimal entre deux notes du suivi d'une lecture : l'écran regarde chaque seconde. */
const SUIVI_PAS_MS = 900;
/** Les derniers calculs de la conversation, gardés en mémoire (jamais entre deux entreprises : la clé porte la leur). */
const CALCULS_GARDES = 60;
const CALCULS_RECENTS = new Map<string, ReturnType<typeof calculerLaFiche>>();
/** Le même contenu donne la même clé, quel que soit l'ordre des champs (la base les range autrement). */
const empreinteStable = (x: unknown): string =>
  JSON.stringify(x, (_, v: unknown) => {
    if (v instanceof Map) return ["map", ...v.entries()];
    if (v instanceof Set) return ["set", ...v.values()];
    if (v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)));
    return v;
  });

/**
 * LES LIGNES UNE PAR UNE (Greg, 17 novembre 2026). Chaque appel de lecture dit ce qu'il a déjà lu ; le suivi réunit les
 * appels (dans l'ordre où ils sont partis) et le note, une fois par seconde au plus. Des appels simultanés (un par métier,
 * un par tranche) s'ajoutent ; un appel qui part seul après les autres (une relecture) repart de zéro. Les notes
 * s'écrivent l'une après l'autre, et `fin` attend la dernière puis l'efface : les mesures de la lecture, écrites ensuite,
 * ne sont jamais recouvertes, et les mots d'un devis ne restent pas avec une lecture finie.
 */
export function suiviDesLignes(noter: (lues: LignesEnCours) => Promise<void>, pasMs = SUIVI_PAS_MS, maintenant: () => number = Date.now) {
  let appels: LignesEnCours[] = [];
  let enVol = 0;
  let fini = false;
  let note = false;
  let dernier = 0;
  let dernierTotal = -1;
  let file: Promise<void> = Promise.resolve();
  const ecrire = (lues: LignesEnCours) => {
    file = file.then(() => noter(lues)).catch(() => undefined);
  };
  const dire = () => {
    if (fini) return;
    const lues = { lignes: appels.flatMap((a) => a.lignes).slice(0, 200), total: appels.reduce((t, a) => t + a.total, 0) };
    if (lues.total === dernierTotal || maintenant() - dernier < pasMs) return;
    dernier = maintenant();
    dernierTotal = lues.total;
    note = true;
    ecrire(lues);
  };
  return {
    lecteur(lecteur: LectureReader): LectureReader {
      return {
        provider: lecteur.provider,
        ...(lecteur.reperer ? { reperer: (texte: string) => lecteur.reperer!(texte) } : {}),
        lire: (request) => {
          if (enVol === 0) appels = [];
          const rang = appels.push({ lignes: [], total: 0 }) - 1;
          const cetAppel = appels;
          enVol += 1;
          return lecteur
            .lire({
              ...request,
              surLignes: (lues) => {
                if (cetAppel !== appels) return;
                appels[rang] = lues;
                dire();
              },
            })
            .finally(() => {
              enVol -= 1;
            });
        },
      };
    },
    async fin(): Promise<void> {
      fini = true;
      if (note) ecrire({ lignes: [], total: 0 });
      await file;
    },
  };
}

export type StartResult = { state: "ready"; result: ReviewedTakeoff } | { state: "reading" };

/** Plafond par défaut (≈ 2,8 €) : environ 5 fois un devis de 500 lignes scanné (≈ 0,6 €). */
export const DEFAULT_MAX_ANALYSIS_MICRO_USD = 3_000_000;

/**
 * MESURES D'UNE LECTURE (télémétrie, PD-046), enregistrées avec l'analyse :
 * de quoi vérifier sur de vrais devis que le découpage ne perd ni ne double
 * rien, et ce que coûte réellement une lecture. Sans effet sur le résultat.
 */
export interface ReadingStats {
  version: 1;
  outcome: "completed" | "failed";
  failure?: string;
  /** « lecture » : la lecture par le modèle en un appel (§51.5). */
  strategy: "single" | "split" | "lecture";
  /** « text » : PDF texte ; « scan » : pages en image (scan, photos) ; « mixed » : les deux. */
  document: "text" | "scan" | "mixed";
  pages: { text: number; scan: number };
  plannedBlocks: number;
  calls: number;
  /** Issue de chaque appel : success, truncated (réponse coupée), timeout, invalid_output, provider_error, refused. */
  callOutcomes: Record<string, number>;
  /** Blocs relus en deux moitiés après une réponse coupée. */
  splits: number;
  linesBeforeMerge: number;
  linesAfterMerge: number;
  droppedOutsideBlock: number;
  droppedDuplicates: number;
  /** Frontières entre blocs scannés où une ligne coupée a pu être relue (constat seulement). */
  scanBoundaryRisks: { pages: [number, number]; signals: string[] }[];
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  costMicroUsd: number;
  estimatedMicroUsd: number;
  durationMs: number;
}

/** Temps deux : la marque du bilan des réponses (une fois par devis), gardée avec les réponses. */
const BILAN_KEY = "bilan:fait";
const BILAN_QUESTION =
  "Bilan avant de calculer : voici toutes les réponses de l'artisan, et les questions qu'il a retirées. Ses réponses valent des données écrites au devis. Mets la fiche à jour avec ce qu'elles apprennent. Si, réponses comprises, une donnée nécessaire pour commander manque encore, pose UNE seule question (manque) ; sinon rien. Ne repose JAMAIS une question déjà répondue ni une question retirée, même tournée autrement.";

/** Les clés de réponse qui ne sont pas des questions posées (marques, gestes sur la liste). */
const PAS_UNE_QUESTION = /^(lots:|bilan:|a-preciser:|ratio:|role:|precise:|item:|bref:|edit:|label:|quantity:|qty:|nom:)/;

/**
 * Les questions déjà posées à l'artisan sur ce devis, répondues ou retirées (réponse nulle), avec leur phrase et leurs
 * boutons : celles de la lecture, celles du calcul (le Ø des descentes, `param:`), celles qu'une relecture a ouvertes.
 */
function questionsPosees(ref: Referential, takeoff: TakeoffRecord): (QuestionPosee & { valeur: string | null })[] {
  const lecture = takeoff.lecture?.questions ?? [];
  const params = ref.workItems.flatMap((w) => w.params);
  return Object.entries(takeoff.answers).flatMap(([key, v]) => {
    if (v === undefined || PAS_UNE_QUESTION.test(key)) return [];
    const cle = /^(?:param|fiche|unite):([^@]+)/.exec(key)?.[1] ?? (/^product:(.+)$/.exec(key) ? `produit_${/^product:(.+)$/.exec(key)![1]}` : null);
    if (!cle) return [];
    const lue = lecture.find((q) => q.cle === cle);
    const def = params.find((p) => p.key === cle);
    const fiche = takeoff.fiche?.donnees.find((d) => d.cle === cle);
    const text = lue?.texte ?? def?.question ?? fiche?.question ?? null;
    if (!text) return [];
    const options = lue?.boutons.length ? lue.boutons.map((b) => ({ label: b.label, value: b.valeur })) : (def?.choices ?? fiche?.boutons?.map((b) => ({ label: b.label, value: b.valeur })) ?? []).map((c) => ({ label: c.label, value: "value" in c ? c.value : "" }));
    const value = v === null ? null : typeof v === "string" ? v : v.value;
    const valeur = value === null ? null : (options.find((o) => o.value === value)?.label ?? (typeof v === "string" ? v : `${v!.value} ${v!.unit}`));
    return [{ key, text, options, donnee: lue?.donnee ?? def?.label ?? fiche?.libelle ?? null, valeur }];
  });
}

/** §51.2 : la question d'une donnée qu'une relecture a ouverte (« fiche:<donnée> »). */
export const FICHE_KEY = "fiche:";

export interface ReviewedTakeoff {
  takeoff: TakeoffRecord;
  validation: TakeoffValidation;
  /** Rôle de la quantité de chaque ligne, avec sa raison. */
  roles: ReadonlyMap<string, RoleProposal>;
  /** Ce que voit l'artisan : compteurs ✓/⚠/?, décisions regroupées, éléments prêts et leur preuve. */
  view: ArtisanView;
  /** LA LISTE D'ACHATS : à acheter, à faire chiffrer, hypothèses, questions. */
  purchase: PurchaseView;
  /**
   * Lignes exclues par une phrase de la note (§44.2, « garage non compris ») : hors du calcul et du « À commander »,
   * gardées dans le détail sans prix avec la mention « exclu par l'artisan ». Ligne → phrase citée.
   */
  excluded: ReadonlyMap<string, string>;
  /**
   * Deux sources qui se contredisent (§44.3 : devis et document) et dont la question est encore ouverte : rien ne
   * part au fournisseur tant qu'elle l'est (clés des données : « pente »…).
   */
  openContradictions: readonly string[];
  /** Le chantier en bref (§45.3) : les faits confirmés seulement, jamais une hypothèse de l'app. */
  brief: SiteBrief;
  /** §51 : la fiche de chantier (lue, déduite, répondue, manquante), d'où le calcul puise et d'où viennent les questions. */
  fiche: FicheChantier;
  /**
   * Parcours §48 : les habitudes établies de l'entreprise appliquées à ce chantier (« je façonne »), reproposées sur
   * l'écran des questions en « Comme d'habitude ? » ; un tap les confirme ou les change pour ce chantier.
   */
  /** `nom` : le nom de la donnée (« Épaisseur du zinc »), pour que l'habitude dise toujours ce qu'elle concerne (Greg, 27 novembre 2026). */
  habits: { key: string; question: string; nom: string; unit: string; options: { label: string; value: string }[]; value: string }[];
  /** Les réponses validées par l'admin (apprentissage, Greg, 30 novembre 2026), par question ouverte : proposées sur leur bouton. */
  courants?: Record<string, string>;
  /** Les pièces d'un groupe « une seule réponse pour tout le devis », chacune avec son choix (modifiable pour elle seule). */
  choixPieces?: ChoixDePiece[];
  /** Les données à boutons que ce devis ne demande pas, mais que l'artisan peut dire de lui-même (jamais posées). */
  dicibles?: DonneeDicible[];
  /** §49.9 : les lignes du devis sans fourniture (heures, forfait, accès, évacuation) : hors de la liste, repliées à part. */
  withoutSupply?: { lineId: string; label: string; measure: string | null }[];
  /** Étape « Suggestions » : les oublis probables à proposer en cases (fiche du métier), tant que l'artisan n'a pas répondu. */
  suggestions?: { key: string; label: string; categorie?: string; quantite?: string }[];
  /** Ce que l'artisan a dit et que le calcul compte déjà (« Les pattes de joint debout sont déjà comptées : … »). */
  dejaComptes?: { cle: string; texte: string }[];
  /** La note de l'artisan sur le chantier (§44), pour le bref de l'écran et de l'envoi (§50.7). */
  siteNotes?: string | null;
  /** §48.4 : ce que l'IA juge utile mais que le devis ne demande pas : bloc « Suggestions », décoché, hors de la liste. */
  aiSuggestions: { key: string; label: string; quantity: string | null; unit: string | null; reason: string }[];
  /** Les lignes ajustées d'elles-mêmes par une règle apprise (24 octobre 2026) : « Ajusté selon tes habitudes », « Annuler ». */
  ajustements?: { itemKey: string; regleId: string; texte: string }[];
}


type Prepared = PreparedDocument;

/**
 * Quantitatif du devis client : proposé par l'IA, relu par le code, corrigé
 * et validé par l'artisan. Rien n'est commandé ni envoyé à partir d'une
 * liste non validée.
 */
export class TakeoffService {
  constructor(
    private readonly takeoffs: TakeoffRepository,
    private readonly documents: DocumentRepository,
    private readonly meter: AnalysisMeter,
    private readonly recorder: AiUsageRecorder,
    private readonly aiInput: DocumentAiInput,
    private readonly journal: CorrectionJournal,
    private readonly memory: CompanyMemory,
    private readonly onRecordFailure: (error: unknown) => void = () => {},
    private readonly reading: ReadingOptions = {},
  ) {}

  get aiAvailable(): boolean {
    return this.reading.lecteur !== undefined;
  }

  /**
   * Lance la lecture et répond vite : la liste si elle est prête dans le délai, sinon « lecture en
   * cours » (la lecture continue, l'écran interroge `readingState`). Une lecture déjà en cours n'est
   * jamais relancée (double appui, rechargement) : rien n'est payé deux fois.
   */
  async start(tenant: TenantContext, documentId: string, options: { confirmeGros?: boolean } = {}): Promise<StartResult> {
    assertCanWrite(tenant);
    const running = await this.meter.current(tenant.companyId, documentId);
    if (running?.status === "started" && !this.stale(running.startedAt)) return { state: "reading" };
    const work = this.extract(tenant, documentId, options);
    const wait = this.reading.answerWithinMs ?? 8000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"later">((resolve) => {
      timer = setTimeout(() => resolve("later"), wait);
    });
    // Deux appuis au même instant (contre-vérification du 27 novembre 2026) : le second trouve la lecture déjà réservée sous
    // verrou ; il répond « lecture en cours », comme un double appui, sans rien payer ni rien noter comme échec.
    const dejaEnCours = (error: unknown) => error instanceof DomainError && error.code === "request_in_progress";
    try {
      const first = await Promise.race([work.then((result) => ({ result })), timeout]);
      if (first !== "later") return { state: "ready", result: first.result };
    } catch (error) {
      if (dejaEnCours(error)) return { state: "reading" };
      throw error;
    } finally {
      clearTimeout(timer);
    }
    // Trop long pour une réponse : la lecture continue ; son échec éventuel est enregistré avec l'analyse.
    const background = work
      .then((result) => this.ready(tenant, { step: this.phaseOf(result.takeoff) === "resultat" ? "resultat" : "questions", projectId: result.takeoff.projectId }))
      .catch((error: unknown) => (dejaEnCours(error) ? undefined : this.onRecordFailure(error)));
    (this.reading.keepAlive ?? (() => {}))(background);
    return { state: "reading" };
  }

  /**
   * PARCOURS §48, ÉTAPE 4 : les questions de comptoir sont répondues (ou laissées : ligne orange), le calcul part. Le
   * moteur est instantané ; l'appel IA n° 2 complète (ajouts, doutes). Réponse rapide comme la lecture : la liste si elle
   * est prête dans le délai, sinon « calcul en cours » (il continue, l'écran interroge). Un seul départ, jamais deux appels.
   */
  async calculate(tenant: TenantContext, takeoffId: string): Promise<{ state: "ready" | "calculating" }> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    if (takeoff.calculatedAt) return { state: "ready" };
    const now = (this.reading.now ?? (() => new Date()))();
    const won = await this.takeoffs.startCalcul(tenant, takeoff.id, now, new Date(now.getTime() - STALE_CALCUL_MS));
    if (!won) return { state: "calculating" };
    const work = (async () => {
      await this.takeoffs.finishCalcul(tenant, takeoff.id, (this.reading.now ?? (() => new Date()))());
    })();
    const wait = this.reading.answerWithinMs ?? 8000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"later">((resolve) => {
      timer = setTimeout(() => resolve("later"), wait);
    });
    try {
      const first = await Promise.race([work.then(() => "done" as const), timeout]);
      if (first === "done") return { state: "ready" };
    } finally {
      clearTimeout(timer);
    }
    (this.reading.keepAlive ?? (() => {}))(
      work.then(() => this.ready(tenant, { step: "resultat", projectId: takeoff.projectId })).catch((error: unknown) => this.onRecordFailure(error)),
    );
    return { state: "calculating" };
  }

  /** Prévenir l'artisan : une notification qui ne part pas ne casse jamais la lecture ni le calcul. */
  private async ready(tenant: TenantContext, ready: { step: "questions" | "resultat"; projectId: string }): Promise<void> {
    await this.reading.onReady?.(tenant, ready).catch(() => undefined);
  }

  /** Où en est le parcours d'un quantitatif : questions à poser, calcul en cours, ou liste prête. */
  phaseOf(takeoff: TakeoffRecord): "questions" | "calcul" | "resultat" {
    if (takeoff.calculatedAt) return "resultat";
    if (!takeoff.calculStartedAt) return "questions";
    const now = (this.reading.now ?? (() => new Date()))().getTime();
    // Un calcul coupé (serveur arrêté) ne bloque jamais : il se relance au prochain appui.
    return now - takeoff.calculStartedAt.getTime() > STALE_CALCUL_MS ? "questions" : "calcul";
  }

  /** La lecture du devis client du chantier : en cours, échouée, ou rien (pas commencée, ou liste prête). */
  async readingState(tenant: TenantContext, projectId: string): Promise<ReadingState | null> {
    const quote = (await this.documents.listByProject(tenant, projectId)).find((d) => d.purpose === "client_quote");
    return quote ? this.readingStateOf(tenant, quote.id) : null;
  }

  /** La lecture d'un devis précis (porte /v1/quantitatifs) : en cours, échouée, ou rien. */
  async readingStateOf(tenant: TenantContext, documentId: string): Promise<ReadingState | null> {
    const analysis = await this.meter.current(tenant.companyId, documentId);
    if (!analysis || analysis.status === "completed") return null;
    if (analysis.status === "started") return this.stale(analysis.startedAt) ? { status: "failed", reason: "interrupted" } : { status: "reading", reason: null, ...(lignesNotees(analysis.readingStats) ?? {}) };
    // Le motif enregistré avec la lecture (« nothing_read » : rien trouvé dans le devis), sinon l'échec générique.
    const failure = (analysis.readingStats as { failure?: unknown } | null | undefined)?.failure;
    return { status: "failed", reason: failure === "nothing_read" ? "nothing_read" : "analysis_failed" };
  }

  private stale(startedAt: Date): boolean {
    return (this.reading.now ?? (() => new Date()))().getTime() - startedAt.getTime() > STALE_READING_MS;
  }

  /**
   * `confirmeGros` (Greg, 30 octobre 2026, décision 3) : un devis de plus de 150 lignes compte pour 2 analyses ; l'écran le
   * dit AVANT la lecture (refus `gros_devis`, rien n'est dépensé ni décompté) et relance avec `confirmeGros: true`. Les
   * autres chemins (reprise, partenaires) lisent sans demander : la lecture compte quand même pour 2.
   */
  async extract(tenant: TenantContext, documentId: string, options: { confirmeGros?: boolean } = {}): Promise<ReviewedTakeoff> {
    assertCanWrite(tenant);
    const doc = await this.documents.findById(tenant, documentId);
    if (!doc) throw notFound("Document");
    if (doc.purpose !== "client_quote") throw validationFailed("Only a client quote gives a materials list");

    const existing = await this.takeoffs.findByDocument(tenant, documentId);
    if (existing) return this.review(tenant, existing);
    if (!this.reading.lecteur) throw new DomainError("ai_unavailable", "AI reading is not configured");

    const prepared = await this.aiInput.prepare(tenant, doc);
    const policy = this.reading.policy ?? DEFAULT_EXTRACTION_POLICY;
    const plan = planReading(prepared.pages, policy, priceTableAt((this.reading.now ?? (() => new Date()))()));
    // Garde-fou : un document au coût anormal pour un devis n'est pas envoyé (rien n'est dépensé ni décompté).
    if (plan.estimate.totalMicroUsd > (this.reading.maxAnalysisMicroUsd ?? DEFAULT_MAX_ANALYSIS_MICRO_USD)) {
      throw new DomainError("unreadable_document", "Estimated reading cost is abnormal for a quote", { reason: "abnormal_size" });
    }
    const lignes = lignesDuTexte(prepared.input.numberedText);
    const poids = poidsAnalyse(lignes);
    // Un gros devis compte pour deux analyses OFFERTES : la question ne se pose qu'à un compte gratuit (un abonné n'a pas de nombre).
    const jauge = poids === 2 && options.confirmeGros === false ? await this.meter.jauge(tenant.companyId) : null;
    if (jauge) {
      throw new DomainError("conflict", "Large quote: counts as two analyses", { reason: "gros_devis", lignes, poids, restantes: jauge.restantes, message: phraseGrosDevis(lignes, jauge.restantes) });
    }
    const begin = await this.meter.begin({
      companyId: tenant.companyId,
      userId: tenant.userId,
      projectId: doc.projectId,
      documentId,
      kind: "client_quote",
      poids,
    });
    if (begin.status === "already_done") throw new DomainError("conflict", "Analysis already completed for this document");
    const analysisId = begin.analysis.id;
    try {
      // §51.5 : la lecture par le modèle, une fois ; un lecteur qui ne lit pas ce devis est une lecture échouée.
      const lu = await this.readLecture(tenant, doc, prepared, analysisId);
      if (!lu) {
        await this.meter.fail(analysisId);
        throw new DomainError("analysis_failed", "No reader for this quote", { reason: "no_lecture" });
      }
      return lu;
    } catch (error) {
      const known = error instanceof DomainError && error.code === "analysis_failed";
      if (!known) await this.meter.fail(analysisId).catch(() => undefined);
      const reason = known ? String((error.details as { reason?: string } | undefined)?.reason ?? "analysis_failed") : "unexpected_error";
      this.reading.onReadingFailed?.(reason);
      const essaiAuto = known && (error.details as { essaiAuto?: boolean } | undefined)?.essaiAuto === true;
      if (essaiAuto) this.reading.onEchecPassager?.(tenant, documentId, reason);
      throw error;
    }
  }

  /**
   * La lecture d'un devis, du métier repéré jusqu'à la lecture gardée (PDF déposé comme lignes d'un partenaire).
   * RAPIDITÉ (retour du fondateur, 2026-10-13 : « ça a mis du temps ») : les métiers du devis sont REPÉRÉS d'abord, en
   * quelques secondes sur son texte (modèle rapide), et la lecture part UNE fois avec le ou les bons référentiels.
   * MULTIMÉTIER (§52, directive du fondateur, 2026-10-12) : le métier est celui du devis, pas celui du compte ; un devis
   * à plusieurs lots est lu avec le référentiel de CHAQUE lot. La relecture qui suit ne sert plus que si la lecture trouve
   * un métier que le repérage n'a pas vu (repérage en panne, ou lot passé inaperçu) : un appel de plus, dans ce cas seul.
   * `null` : ce lecteur ne lit pas ce devis.
   */
  private async lireLeDevis(
    lecteur: LectureReader,
    document: DocumentInput,
    tradeDonne: string,
    siteNotes: string | null,
    compter: (attempt: number, r: ReadAttempt<unknown>, prompt: { id: string; version: number }) => Promise<void>,
    ouverts: readonly string[],
  ): Promise<{ result: ReadAttempt<LectureDevis>; trade: string } | null> {
    // Greg, 25 décembre 2026 : un métier fermé n'est jamais calculé par l'ancien moteur (`metiers-fermes.ts`).
    let trade = metierDeLecture(tradeDonne.split(","), ouverts);
    const sansFermes = (r: ReadAttempt<LectureDevis>): ReadAttempt<LectureDevis> => (r.status === "success" && r.output ? { ...r, output: sansLesMetiersFermes(r.output, ouverts) } : r);
    const referentielsDe = (metiers: readonly string[]) =>
      metiers.map((m) => referentialFor(m)).filter((r): r is Referential => r !== null).map((r) => `=== Référentiel ${tradeProfile(r.trade).label} (${r.trade}) ===\n${exportPourLecture(r)}`).join("\n\n");
    const lire = (t: string, metiers: readonly string[]) => {
      const r = referentialFor(t);
      const referentiel = metiers.length > 1 ? referentielsDe(metiers) : r ? exportPourLecture(r) : "Aucun référentiel pour ce métier.";
      return lecteur.lire({ document, trade: t, tradeLabel: tradeProfile(t).label, referentiel, siteNotes });
    };
    const donne = referentialFor(trade)?.trade ?? tradeIdOf(trade.split(",")[0] ?? "");
    // VITESSE (Greg, 17 novembre 2026 : « 24 secondes, c'est trop long ») : avec `LECTURE_ET_REPERAGE_ENSEMBLE`, la lecture
    // part avec le métier du compte EN MÊME TEMPS que le repérage, au lieu d'attendre sa réponse (2 à 4 secondes). Si le
    // repérage confirme ce seul métier (le cas d'un artisan qui lit un devis de son métier), cette lecture est gardée.
    // Sinon elle est comptée (elle a coûté) puis écartée, et la lecture repart comme avant avec les bons référentiels.
    const ensemble = this.reading.lectureEtReperageEnsemble === true && donne !== "general" && referentialFor(trade) !== null;
    const pari = ensemble ? lire(trade, [donne]) : null;
    pari?.catch(() => null);
    const reperage = donne === "general" ? { metiers: [], sections: [] } : await this.reperer(lecteur, document.numberedText, compter);
    if (reperage.metiers.length > 0 && reperage.metiers.every((m) => metierFerme(m, ouverts))) throw metierBientot();
    const vus = reperage.metiers.filter((m) => ouverts.includes(m));
    if (pari) {
      const confirme = (vus.length === 0 || (vus.length === 1 && vus[0] === donne)) && !lectureParLots([donne], document.numberedText);
      const lu = await pari.catch(() => null);
      const garde = confirme && lu !== null && lu.status === "success" && lu.output !== null && metiersDesLots(lu.output, trade).filter((m) => ouverts.includes(m)).length === 0 && metierAutre(lu.output, trade) === null;
      // Gardée : c'est LA lecture (essai n° 1). Écartée : elle est comptée à part (essai n° 0), elle a coûté.
      if (lu) await compter(garde ? 1 : 0, lu, LECTURE_PROMPT);
      if (garde && lu) return { result: sansFermes(lu), trade };
    }
    // Un devis d'un autre métier que le compte : ce métier ; un devis à plusieurs lots sans le métier du compte : le principal.
    if (vus.length > 0 && !vus.includes(donne)) trade = vus[0]!;
    const principal = referentialFor(trade)?.trade ?? trade;
    const dejaLus = vus.length > 1 ? [principal, ...vus.filter((m) => m !== principal)] : [principal];
    // Décision du fondateur (24 octobre 2026, « option 1 ») : un GROS devis de plusieurs métiers est lu en UN APPEL PAR
    // MÉTIER, en parallèle, chacun avec son référentiel ; un appel unique avec tous les référentiels était coupé (7954).
    if (lectureParLots(dejaLus, document.numberedText)) return this.lireParLots(lecteur, document, dejaLus, reperage.sections, siteNotes, compter);
    let result = await lire(trade, dejaLus);
    if (result === null) return null;
    await compter(1, result, LECTURE_PROMPT);
    const lotsAutres = result.status === "success" && result.output ? metiersDesLots(result.output, trade).filter((m) => !dejaLus.includes(m) && ouverts.includes(m)) : [];
    if (lotsAutres.length > 0) {
      const relu = await lire(trade, [...dejaLus, ...lotsAutres]);
      if (relu) {
        await compter(2, relu, LECTURE_PROMPT);
        if (relu.status === "success" && relu.output && relu.output.lots.length > 1) result = relu;
      }
    }
    const autre = lotsAutres.length === 0 && vus.length <= 1 && result.status === "success" && result.output ? metierAutre(result.output, trade) : null;
    if (autre && metierFerme(autre, ouverts)) throw metierBientot();
    if (autre && ouverts.includes(autre)) {
      const relu = await lire(autre, [autre]);
      if (relu) {
        await compter(2, relu, LECTURE_PROMPT);
        if (relu.status === "success" && relu.output) {
          result = relu;
          trade = autre;
        }
      }
    }
    return { result: sansFermes(result), trade };
  }

  /**
   * La lecture lot par lot (décision du fondateur, 24 octobre 2026) : un appel par métier, en parallèle, chacun avec son
   * seul référentiel et la consigne de ne rendre que ses lignes (le principal rend aussi les lignes sans lot) ; les
   * lectures sont fusionnées (`fusionnerLectures`). Un lot en échec n'empêche pas les autres : il est gardé dans
   * `lotsNonLus` et l'écran le dit (« Je n'ai pas pu lire la partie … ») ; tous en échec, la lecture échoue comme avant.
   */
  private async lireParLots(
    lecteur: LectureReader,
    document: DocumentInput,
    metiers: readonly string[],
    sections: readonly SectionDuDevis[],
    siteNotes: string | null,
    compter: (attempt: number, r: ReadAttempt<unknown>, prompt: { id: string; version: number }) => Promise<void>,
  ): Promise<{ result: ReadAttempt<LectureDevis>; trade: string } | null> {
    const { lecture, appels, metier, dureeMs } = await lireLotParLot(lecteur, document, metiers, sections, siteNotes);
    const lus = appels.flatMap((a) => (a.attempt ? [a.attempt] : []));
    if (lus.length === 0) return null;
    for (const [i, e] of lus.entries()) await compter(i + 1, e, LECTURE_PROMPT);
    const premier = lus.find((e) => e.status === "success" && e.output) ?? lus[0]!;
    const usage = {
      inputTokens: lus.reduce((t, e) => t + e.usage.inputTokens, 0),
      outputTokens: lus.reduce((t, e) => t + e.usage.outputTokens, 0),
      cacheReadTokens: lus.reduce((t, e) => t + (e.usage.cacheReadTokens ?? 0), 0),
    };
    const durationMs = dureeMs;
    const result: ReadAttempt<LectureDevis> = lecture ? { ...premier, usage, durationMs, status: "success", output: lecture, errorCode: null } : { ...premier, usage, durationMs, output: null };
    return { result, trade: metier };
  }

  /** Le repérage des métiers (texte seul, modèle rapide) : jamais bloquant, un échec ou un silence laisse le métier donné. */
  private async reperer(lecteur: LectureReader, numberedText: string, compter: (attempt: number, r: ReadAttempt<unknown>, prompt: { id: string; version: number }) => Promise<void>): Promise<{ metiers: string[]; sections: SectionDuDevis[] }> {
    const rien = { metiers: [], sections: [] };
    if (!lecteur.reperer) return rien;
    try {
      // 25 s au plus : un repérage lent ne retarde jamais la lecture plus que la relecture qu'il évite.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const r = await Promise.race([lecteur.reperer(numberedText), new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), REPERAGE_MAX_MS)))]).finally(() => clearTimeout(timer));
      if (!r) return rien;
      await compter(0, r, REPERAGE_PROMPT);
      if (r.status !== "success" || !r.output) return rien;
      const lu = Array.isArray(r.output) ? { metiers: r.output, sections: [] } : r.output;
      const metiers = lu.metiers.filter((m) => referentialFor(m)?.trade === m);
      return { metiers, sections: lu.sections.filter((x) => metiers.includes(x.metier)) };
    } catch {
      return rien;
    }
  }

  /**
   * §51.5 : UN appel au modèle le plus capable, avec le devis complet (texte et PDF) et l'export du référentiel. La
   * réponse (fiche, bref, questions, fourniture par ligne) est gardée telle quelle avec le quantitatif ; les lignes du
   * quantitatif sont les fournitures nommées, plus les lignes sans fourniture, repliées (§49.9). `null` : ce lecteur ne
   * lit pas ce devis (lecteur simulé sans lecture enregistrée) ; une lecture en échec est une lecture échouée.
   */
  private async readLecture(tenant: TenantContext, doc: DocumentWithProcessing, prepared: Prepared, analysisId: string): Promise<ReviewedTakeoff | null> {
    const lu = await this.lectureDuDevis(tenant, doc, prepared, analysisId);
    if (lu === null) return null;
    const { lecture, lignes, trade, ref, model } = lu;
    if (ref) await this.reading.referentials?.ensure(ref);
    const takeoff = await this.takeoffs.create(tenant, {
      projectId: doc.projectId,
      documentId: doc.id,
      analysisId,
      referentialVersion: ref?.version ?? null,
      trade,
      promptId: LECTURE_PROMPT.id,
      promptVersion: LECTURE_PROMPT.version,
      model,
      notes: lecture.notes,
      context: lecture.contexte,
      fiche: ficheAvecBref(lecture.fiche, lecture.bref),
      lecture,
      lines: lignes.map((l) => ({
        designation: l.designation.trim(),
        quantityRaw: l.quantity?.trim() || null,
        unitRaw: l.unit?.trim() || null,
        reference: null,
        // Le repère de la ligne dans la lecture (« 1:003 », « 1:003.2 ») : la ligne enregistrée reste reliée à sa lecture.
        sourceRefs: [l.id],
        sourcePages: [],
        section: [],
        aiDoubt: null,
        reading: { role: l.ligne.role, articles: [], faconnage: null, manque: [] },
      })),
    });
    await this.reading.nameProject?.(tenant, doc.projectId, quoteIdentity(lecture.contexte)).catch((error: unknown) => this.onRecordFailure(error));
    await this.meter.complete(analysisId);
    return this.review(tenant, takeoff);
  }

  /**
   * UNE PIÈCE LUE POUR LA MÊME FICHE (Greg, 24 décembre 2026 : « Mobiiz l'intègre à la même fiche […] sans repartir de
   * zéro ») : un devis PDF ajouté en cours de discussion est lu par LA MÊME lecture qu'un devis déposé (texte anonymisé,
   * mêmes garde-fous de coût, même décompte d'analyse, même journal), mais AUCUN quantitatif n'est créé : la lecture est
   * rendue, le code la fusionne dans la fiche qui existe. `metier` : celui du quantitatif en cours.
   */
  async lireUnePiece(tenant: TenantContext, documentId: string, metier: string): Promise<{ lecture: LectureDevis; model: string }> {
    assertCanWrite(tenant);
    const doc = await this.documents.findById(tenant, documentId);
    if (!doc) throw notFound("Document");
    if (doc.purpose !== "client_quote") throw validationFailed("Only a client quote gives a materials list");
    if (!this.reading.lecteur) throw new DomainError("ai_unavailable", "AI reading is not configured");
    const prepared = await this.aiInput.prepare(tenant, doc);
    const policy = this.reading.policy ?? DEFAULT_EXTRACTION_POLICY;
    const plan = planReading(prepared.pages, policy, priceTableAt((this.reading.now ?? (() => new Date()))()));
    if (plan.estimate.totalMicroUsd > (this.reading.maxAnalysisMicroUsd ?? DEFAULT_MAX_ANALYSIS_MICRO_USD)) {
      throw new DomainError("unreadable_document", "Estimated reading cost is abnormal for a quote", { reason: "abnormal_size" });
    }
    const begin = await this.meter.begin({ companyId: tenant.companyId, userId: tenant.userId, projectId: doc.projectId, documentId, kind: "client_quote", poids: poidsAnalyse(lignesDuTexte(prepared.input.numberedText)) });
    if (begin.status === "already_done") throw new DomainError("conflict", "Analysis already completed for this document", { reason: "piece_deja_lue" });
    const analysisId = begin.analysis.id;
    try {
      const lu = await this.lectureDuDevis(tenant, { ...doc, trade: metier }, prepared, analysisId);
      if (!lu) {
        await this.meter.fail(analysisId);
        throw new DomainError("analysis_failed", "No reader for this quote", { reason: "no_lecture" });
      }
      await this.meter.complete(analysisId);
      return { lecture: lu.lecture, model: lu.model };
    } catch (error) {
      const known = error instanceof DomainError && error.code === "analysis_failed";
      if (!known) await this.meter.fail(analysisId).catch(() => undefined);
      this.reading.onReadingFailed?.(known ? String((error.details as { reason?: string } | undefined)?.reason ?? "analysis_failed") : "unexpected_error");
      throw error;
    }
  }

  /** La lecture d'un devis par le modèle, comptée et relue par le code, SANS rien créer : `null` quand ce lecteur ne lit pas ce devis. */
  private async lectureDuDevis(tenant: TenantContext, doc: DocumentWithProcessing, prepared: Prepared, analysisId: string): Promise<{ lecture: LectureDevis; lignes: ReturnType<typeof lignesDeLecture>; trade: string; ref: Referential | null; model: string } | null> {
    const demo = doc.projectId ? ((await this.reading.lecteurDemo?.(tenant, doc.projectId)) ?? null) : null;
    const lecteur = demo ?? this.reading.lecteur!;
    const started = Date.now();
    let trade = doc.trade;
    let ref = referentialFor(trade);
    const siteNotes = doc.projectId ? ((await this.reading.projectNotes?.(tenant, doc.projectId)) ?? null) : null;
    // RGPD (Greg, 24 octobre 2026 ; RÈGLE CHANGÉE §51.5, avant : « le PDF entier ») : le texte numéroté, déjà débarrassé
    // des coordonnées du client, et seulement l'image des pages sans texte (un scan ne se nettoie pas sans le lire). Le
    // PDF d'origine n'est plus joint quand toutes ses pages ont du texte.
    const pages = prepared.pages.filter((p) => p.route === "vision").map((p) => p.pageNumber).filter((n): n is number => typeof n === "number");
    const document = { numberedText: prepared.input.numberedText, imagePdf: prepared.input.imagePdf, imagePages: pages };
    const counted = { text: prepared.pages.filter((p) => p.route === "text").length, vision: prepared.pages.filter((p) => p.route === "vision").length };
    let cost = 0;
    // Les lignes une par une (Greg, 17 novembre 2026) : ce que chaque appel a déjà lu est noté avec l'analyse, pour l'écran.
    const suivi = suiviDesLignes((lues) => this.meter.recordReading(analysisId, { enCours: lues }));
    const lu = await this.lireLeDevis(suivi.lecteur(lecteur), document, trade, siteNotes, async (n, r, prompt) => {
      // La lecture simulée du chantier fictif ne coûte rien : rien n'est compté comme un appel au modèle.
      if (!demo) cost += await this.record(tenant, doc, counted, prepared.processingId, analysisId, n, r, prompt);
    }, await this.meter.metiersVisibles(tenant.companyId)).finally(() => suivi.fin());
    if (lu === null) return null;
    const result = lu.result;
    trade = lu.trade;
    ref = referentialFor(trade);
    const scanned = { text: counted.text, scan: counted.vision };
    const stats = (outcome: ReadingStats["outcome"], failure?: string, lines = 0): ReadingStats => ({
      version: 1,
      outcome,
      ...(failure ? { failure } : {}),
      linesBeforeMerge: lines,
      linesAfterMerge: lines,
      droppedOutsideBlock: 0,
      droppedDuplicates: 0,
      scanBoundaryRisks: [],
      strategy: "lecture",
      document: counted.text > 0 && counted.vision > 0 ? "mixed" : counted.vision > 0 ? "scan" : "text",
      pages: scanned,
      plannedBlocks: 1,
      calls: 1,
      callOutcomes: { [result.errorCode === "max_tokens" ? "truncated" : result.status]: 1 },
      splits: 0,
      tokens: { input: result.usage.inputTokens, output: result.usage.outputTokens, cacheRead: result.usage.cacheReadTokens ?? 0, cacheWrite: (result.usage.cacheWrite5mTokens ?? 0) + (result.usage.cacheWrite1hTokens ?? 0) },
      costMicroUsd: cost,
      estimatedMicroUsd: 0,
      durationMs: Date.now() - started,
    });
    if (result.status !== "success" || !result.output) {
      await this.saveStats(analysisId, stats("failed", result.status));
      await this.meter.fail(analysisId);
      // Une panne passagère (fournisseur indisponible, trop lent, 429) repart seule ; un refus (crédit épuisé, requête
      // refusée) ou une réponse illisible attend l'artisan. `essaiAuto` le dit à l'écran.
      const essaiAuto = result.status === "timeout" || (result.status === "provider_error" && !/^http_4(?!29)/.test(result.errorCode ?? ""));
      throw new DomainError("analysis_failed", "The AI could not read this quote", { reason: result.errorCode === "budget_ia_jour" || result.errorCode === CODE_CREDIT_EPUISE ? result.errorCode : result.status, essaiAuto });
    }
    // Le même devis donne toujours la même liste (Greg, 20 novembre 2026) : la désignation de chaque ligne est reprise du
    // texte du devis, jamais des mots du modèle (titre seul, « : », « — », « . » selon la lecture).
    // Aucune ligne du devis ne disparaît (couvreur testeur, 28 novembre 2026) : une ligne d'ouvrage que la lecture n'a pas
    // rendue est reprise par le code, avec les mots du devis.
    const lecture = avecLesLignesOubliees(ref, designationsDuDevis(result.output, document.numberedText), document.numberedText);
    const lignes = lignesDeLecture(lecture);
    if (lignes.length === 0) {
      await this.saveStats(analysisId, stats("failed", "nothing_read"));
      await this.meter.fail(analysisId);
      await this.reading.onIllisible?.(tenant, { documentId: doc.id, projectId: doc.projectId ?? null, nom: doc.originalName ?? "devis" }).catch(() => undefined);
      throw new DomainError("analysis_failed", "Nothing was read in this quote", { reason: "nothing_read" });
    }
    await this.saveStats(analysisId, stats("completed", undefined, lignes.length));
    return { lecture, lignes, trade, ref, model: result.model };
  }

  /** Les métiers que cette entreprise voit (`MetiersDuCompte`). */
  metiersVisibles(companyId: string): Promise<readonly string[]> {
    return this.meter.metiersVisibles(companyId);
  }

  /**
   * Quantitatif à partir de lignes envoyées par un partenaire (§38) : pas de PDF, rien de décompté. §51.5 : le modèle lit
   * ces lignes comme un devis (fiche, questions, fourniture par ligne) ; sans lecteur, chaque ligne part telle qu'écrite.
   * Le prix suit la ligne, il ne sert à aucun calcul.
   */
  async fromLines(
    tenant: TenantContext,
    projectId: string,
    tradeDuCompte: string,
    lines: readonly { designation: string; quantity: string | null; unit: string | null; price: string | null }[],
    options: { telleQuelle?: boolean; /** Lignes écrites ou choisies par l'artisan, finales : jamais relues, jamais « à préciser » (13 et 27 décembre 2026). */ parLArtisan?: boolean } = {},
  ): Promise<ReviewedTakeoff> {
    assertCanWrite(tenant);
    let trade = tradeDuCompte;
    let ref = referentialFor(trade);
    if (ref) await this.reading.referentials?.ensure(ref);
    // Telle quelle (métier pas encore ouvert) : aucune lecture, chaque ligne est la fourniture écrite.
    const lecteur = options.telleQuelle ? null : this.reading.lecteur;
    let lecture: LectureDevis | null = null;
    if (lecteur) {
      const numberedText = lines.map((l, i) => `[1:${String(i + 1).padStart(3, "0")}] L${i + 1}  ${l.designation.trim()}  ${[l.quantity?.trim(), l.unit?.trim()].filter(Boolean).join(" ")}`).join("\n");
      const siteNotes = (await this.reading.projectNotes?.(tenant, projectId)) ?? null;
      // Le coût de chaque appel est noté (Greg, 12 décembre 2026 : « le banc doit toujours noter le coût exact de chaque
      // rejeu ») : avant, une lecture de lignes (partenaire, banc) ne laissait aucune trace dans ai_execution.
      const compter = async (n: number, r: ReadAttempt<unknown>, prompt: { id: string; version: number }) => {
        // Le lecteur de test (« fake ») ne coûte rien : seul un vrai appel au modèle est noté. Un appel retenu par le budget
        // du jour n'est pas parti : rien à noter.
        if (r.provider === "fake" || r.errorCode === "budget_ia_jour") return;
        try {
          await this.recorder.record({
            companyId: tenant.companyId,
            projectId,
            documentId: null,
            processingId: null,
            analysisId: null,
            userId: tenant.userId,
            task: prompt.id,
            route: "text",
            provider: r.provider,
            model: r.model,
            promptId: prompt.id,
            promptVersion: prompt.version,
            attempt: n,
            pagesText: 0,
            pagesVision: 0,
            usage: r.usage,
            status: r.status,
            errorCode: r.errorCode,
            durationMs: r.durationMs,
          });
        } catch (error) {
          this.onRecordFailure(error);
        }
      };
      // UNE LECTURE IA QUI ÉCHOUE NE REPART JAMAIS EN SILENCE SUR LES LIGNES BRUTES (Greg, 12 décembre 2026, D015 :
      // « Chantier : 51100 Reims » devenait une ligne). Avant : une lecture au mauvais nombre de lignes, en panne ou
      // illisible était jetée sans rien dire et la liste reprenait les lignes telles qu'écrites. Maintenant : la lecture se
      // recale sur les lignes envoyées (le modèle saute l'en-tête), sinon UN nouvel essai, puis un message clair et une
      // alerte à l'équipe ; rien n'est créé.
      const ouverts = await this.meter.metiersVisibles(tenant.companyId);
      const lireUneFois = async () => {
        const lu = await this.lireLeDevis(lecteur, { numberedText, imagePdf: null, imagePages: [] }, trade, siteNotes, compter, ouverts);
        const r = lu?.result ?? null;
        const recalee = r && r.status === "success" && r.output ? lectureRecaleeSurLesLignes(r.output, lines) : null;
        return { lu, recalee, raison: !r ? "no_lecture" : r.status !== "success" ? String(r.errorCode ?? r.status) : !r.output ? "invalid_output" : "lignes_non_recalees" };
      };
      let essai = await lireUneFois();
      // Un refus du budget du jour ne se retente pas : l'appel n'est pas parti, il ne partirait pas mieux.
      if (!essai.recalee && essai.raison !== "budget_ia_jour") essai = await lireUneFois();
      if (!essai.recalee) {
        this.reading.onReadingFailed?.(`liste de lignes lue deux fois sans succès : ${essai.raison} (rien n'est créé, l'artisan voit « liste_non_lue »)`);
        throw new DomainError("analysis_failed", "The list could not be read", { reason: essai.raison === "budget_ia_jour" ? "budget_ia_jour" : "liste_non_lue" });
      }
      const lu = essai.lu;
      if (lu && lu.trade !== trade) {
        trade = lu.trade;
        ref = referentialFor(trade);
        if (ref) await this.reading.referentials?.ensure(ref);
      }
      // Une ligne lue par ligne envoyée (une ligne peut donner plusieurs fournitures : la fenêtre et sa pose, §52).
      lecture = essai.recalee;
    }
    const takeoff = await this.takeoffs.create(tenant, {
      projectId,
      documentId: null,
      source: "lignes",
      referentialVersion: ref?.version ?? null,
      analysisId: null,
      trade,
      calculated: true,
      promptId: lecture ? LECTURE_PROMPT.id : "partenaire",
      promptVersion: lecture ? LECTURE_PROMPT.version : 0,
      model: lecture ? "lecture" : "aucun",
      notes: lecture?.notes ?? [],
      ...(lecture ? { fiche: ficheAvecBref(lecture.fiche, lecture.bref), lecture } : {}),
      lines: lines.map((l, i) => ({
        designation: l.designation.trim(),
        quantityRaw: l.quantity?.trim() || null,
        unitRaw: l.unit?.trim() || null,
        reference: null,
        // La première fourniture de la i-ème ligne lue (une ligne peut en donner plusieurs : la fenêtre et sa pose, §52).
        sourceRefs: lecture ? [lignesDeLecture(lecture).find((x) => x.ligne === lecture.lignes[i])?.id ?? lignesDeLecture(lecture)[i]!.id] : [],
        sourcePages: [],
        section: [],
        aiDoubt: null,
        priceRaw: l.price?.trim() || null,
        origin: options.parLArtisan ? ("manual" as const) : ("partner" as const),
      })),
    });
    return this.review(tenant, takeoff);
  }

  /**
   * « Décris ton chantier » (Greg, 28 novembre 2026) : la dictée remise au propre, rangée en lignes par le code
   * (`lectureDeLaDictee`), sans IA ; le quantitatif s'ouvre sur l'écran des questions (rien n'est calculé d'avance).
   */
  async fromDictee(tenant: TenantContext, projectId: string, trade: string, texte: string): Promise<ReviewedTakeoff> {
    assertCanWrite(tenant);
    const ref = referentialFor(trade) ?? ROOFING_REFERENTIAL;
    await this.reading.referentials?.ensure(ref);
    // La fiche chantier (Greg, 29 novembre 2026) : les données du chantier dites (« pente 30° ») vont aux données, jamais
    // collées aux mots d'un article.
    const { lecture, donnees } = ficheDeLaDictee(ref, texte);
    if (lecture.lignes.length === 0) throw validationFailed("Nothing read in the dictation", { reason: "nothing_read" });
    const takeoff = await this.takeoffs.create(tenant, {
      projectId,
      documentId: null,
      source: "lignes",
      referentialVersion: ref.version,
      analysisId: null,
      trade: referentialFor(trade) ? trade : "roofing",
      calculated: false,
      promptId: "dictee",
      promptVersion: 1,
      model: "aucun",
      notes: [],
      fiche: lecture.fiche,
      lecture,
      lines: lignesDeLecture(lecture).map((l) => ({
        designation: l.designation,
        quantityRaw: l.quantity,
        unitRaw: l.unit,
        reference: null,
        sourceRefs: [l.id],
        sourcePages: [],
        section: [],
        aiDoubt: null,
        priceRaw: null,
        origin: "partner",
      })),
    });
    for (const [key, value] of Object.entries(donnees)) await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
    return Object.keys(donnees).length ? this.reload(tenant, takeoff.id) : this.review(tenant, takeoff);
  }

  /**
   * LE MOTEUR, POUR LA CONVERSATION (Greg, 27 décembre 2026) : le même calcul que l'écran (lieu du chantier, habitudes de
   * l'entreprise, lignes ajoutées à la main), sur une fiche en train de se remplir, sans rien enregistrer.
   */
  async calculPourLaConversation(tenant: TenantContext, trade: string, projectId: string | null, aLaMain: readonly TakeoffRecord["lines"][number][] = []): Promise<{ ref: Referential; calculer: (f: FicheDeChantier) => ReturnType<typeof calculerLaFiche> }> {
    const ref = referentialFor(trade) ?? ROOFING_REFERENTIAL;
    const [extraFacts, preferences] = await Promise.all([projectId ? this.faitsDuLieu(tenant, projectId) : Promise.resolve([] as SiteFact[]), this.memory.forEngine(tenant)]);
    const manuelles = lectureDepuisLignes(aLaMain.map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })), { alaMain: true }).lignes;
    const contexte = empreinteStable([tenant.companyId, ref.trade, ref.version, extraFacts, preferences, manuelles]);
    return {
      ref,
      calculer: (f) => {
        // LE MÊME CHANTIER N'EST PAS RECALCULÉ (Greg, 27 décembre 2026, vitesse) : chaque tour commence par la liste du tour d'avant.
        // La question posée et le carnet des questions ne changent pas la liste (seul compte « une conversation est ouverte »).
        const donnees = Object.fromEntries(Object.entries(f.donnees).filter(([k]) => !/^conversation:(?:question|offerts|posees)$/.test(k)));
        const cle = `${contexte}${empreinteStable([f.lecture, donnees, f.donnees["conversation:posees"] !== undefined])}`;
        const deja = CALCULS_RECENTS.get(cle);
        if (deja) return deja;
        const e = calculerLaFiche(ref, manuelles.length ? { ...f, lecture: { ...f.lecture, lignes: [...f.lecture.lignes, ...manuelles] } } : f, { extraFacts, preferences, options: { acceptDraft: true }, demanderLaCommune: true });
        CALCULS_RECENTS.set(cle, e);
        if (CALCULS_RECENTS.size > CALCULS_GARDES) CALCULS_RECENTS.delete(CALCULS_RECENTS.keys().next().value!);
        return e;
      },
    };
  }

  /** La fiche telle qu'enregistrée, sans rien calculer (la conversation fait son propre calcul). */
  async ficheSansCalcul(tenant: TenantContext, takeoffId: string): Promise<{ takeoff: TakeoffRecord; fiche: FicheDeChantier }> {
    const takeoff = await this.takeoffs.findById(tenant, takeoffId);
    if (!takeoff) throw notFound("Takeoff");
    const lecture = takeoff.lecture ?? lectureDepuisLignes(takeoff.lines.filter((l) => l.origin !== "manual").map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })));
    return { takeoff, fiche: { lecture, donnees: { ...takeoff.answers } } };
  }

  /** Un chantier né de la conversation : sa fiche, telle que le premier tour l'a remplie. */
  async fromFiche(tenant: TenantContext, projectId: string, trade: string, fiche: FicheDeChantier): Promise<ReviewedTakeoff> {
    assertCanWrite(tenant);
    const ref = referentialFor(trade) ?? ROOFING_REFERENTIAL;
    await this.reading.referentials?.ensure(ref);
    const { lecture, donnees } = communeDeLaDictee(fiche);
    const takeoff = await this.takeoffs.create(tenant, {
      projectId,
      documentId: null,
      source: "lignes",
      referentialVersion: ref.version,
      analysisId: null,
      trade: referentialFor(trade) ? trade : "roofing",
      calculated: false,
      promptId: "conversation",
      promptVersion: 1,
      model: "aucun",
      notes: [],
      fiche: lecture.fiche,
      lecture,
      lines: lignesDeLecture(lecture).map((l) => ({ designation: l.designation, quantityRaw: l.quantity, unitRaw: l.unit, reference: null, sourceRefs: [l.id], sourcePages: [], section: [], aiDoubt: null, priceRaw: null, origin: "partner" as const })),
    });
    await this.takeoffs.remplacerLesReponses(tenant, takeoff.id, donnees);
    return this.reload(tenant, takeoff.id);
  }

  /**
   * LA FICHE CHANTIER D'UN QUANTITATIF (Greg, 29 novembre 2026) : sa lecture (ou ses lignes reprises), ses données (les
   * réponses), et le repère de chaque élément vers sa ligne enregistrée. C'est d'elle que la liste se calcule, en entier.
   */
  async ficheDuQuantitatif(tenant: TenantContext, takeoffId: string): Promise<{ takeoff: TakeoffRecord; ref: Referential; fiche: FicheDeChantier; ids: Map<string, string>; reviewed: ReviewedTakeoff }> {
    const takeoff = await this.takeoffs.findById(tenant, takeoffId);
    if (!takeoff) throw notFound("Takeoff");
    const ref = referentialFor(takeoff.trade) ?? ROOFING_REFERENTIAL;
    // Une liste reprise telle quelle : ses lignes enregistrées (celles ajoutées à la main restent des ajustements « Dit par toi »).
    const lecture = takeoff.lecture ?? lectureDepuisLignes(takeoff.lines.filter((l) => l.origin !== "manual").map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })));
    const ids = new Map<string, string>();
    for (const l of lecture.lignes) {
      const k = lignesDeLecture({ ...lecture, lignes: [l] }).map((x) => x.id);
      const stored = takeoff.lines.find((x) => x.origin !== "manual" && (k.includes(x.sourceRefs[0] ?? "") || x.id === l.ref));
      if (stored) ids.set(l.ref, stored.id);
    }
    return { takeoff, ref, fiche: { lecture, donnees: { ...takeoff.answers } }, ids, reviewed: await this.review(tenant, takeoff) };
  }

  /**
   * La fiche après une phrase de l'artisan, enregistrée : la lecture (éléments ajoutés, retirés, remesurés), les lignes
   * enregistrées qui vont avec, et les données changées. Le calcul repart de la fiche, en entier.
   */
  async enregistrerLaFiche(tenant: TenantContext, takeoffId: string, avant: FicheDeChantier, apresDit: FicheDeChantier, options: { /** La conversation (27 décembre 2026) : toutes les données du tour, en une seule écriture. */ dUnCoup?: boolean } = {}): Promise<ReviewedTakeoff> {
    // « à Paimpol » dit dans une phrase va à la commune du chantier, jamais sur une ligne (Greg, 5 décembre 2026).
    const apres = communeDeLaDictee(apresDit);
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const refs = (f: FicheDeChantier) => new Set(f.lecture.lignes.map((l) => l.ref));
    const avantRefs = refs(avant);
    const apresRefs = refs(apres);
    const lectureChangee = JSON.stringify(avant.lecture) !== JSON.stringify(apres.lecture);
    if (lectureChangee) {
      const nouvelles = apres.lecture.lignes.filter((l) => !avantRefs.has(l.ref));
      await this.takeoffs.ajouterLignesLues(
        tenant,
        takeoff.id,
        apres.lecture,
        nouvelles.map((l) => ({ designation: l.designation, quantityRaw: l.quantite, unitRaw: l.unite, sourceRef: lignesDeLecture({ ...apres.lecture, lignes: [l] })[0]?.id ?? l.ref })),
      );
      for (const l of avant.lecture.lignes.filter((x) => !apresRefs.has(x.ref))) {
        const k = lignesDeLecture({ ...avant.lecture, lignes: [l] }).map((x) => x.id);
        for (const stored of takeoff.lines.filter((x) => x.origin !== "manual" && (k.includes(x.sourceRefs[0] ?? "") || x.id === l.ref))) await this.takeoffs.deleteLine(tenant, stored.id);
      }
    }
    // LE DERNIER MOT DE L'ARTISAN GAGNE (Greg, 24 décembre 2026) : une ligne corrigée à la main garde ses valeurs devant la
    // lecture (`edited`) ; quand l'artisan redit ensuite sa mesure ou ses mots (« la surface fait 100 m², pas 120 »), la
    // ligne enregistrée prend ce qu'il vient de dire, sinon l'ancienne valeur tapée masquerait la nouvelle en silence.
    // Seul ce qui a changé est récrit : un nom tapé à la main reste quand il ne redit que la mesure.
    for (const l of apres.lecture.lignes) {
      const a = avant.lecture.lignes.find((x) => x.ref === l.ref);
      if (!a || (a.quantite === l.quantite && a.unite === l.unite && a.designation === l.designation)) continue;
      const k = lignesDeLecture({ ...apres.lecture, lignes: [l] }).map((x) => x.id);
      for (const stored of takeoff.lines.filter((x) => x.edited && x.origin !== "manual" && (k.includes(x.sourceRefs[0] ?? "") || x.id === l.ref))) {
        await this.takeoffs.updateLine(tenant, stored.id, {
          designation: a.designation === l.designation ? stored.designation : l.designation,
          quantityRaw: a.quantite === l.quantite ? stored.quantityRaw : l.quantite,
          unitRaw: a.unite === l.unite ? stored.unitRaw : l.unite,
          reference: stored.reference,
        });
      }
    }
    if (options.dUnCoup) {
      await this.takeoffs.remplacerLesReponses(tenant, takeoff.id, apres.donnees);
      // La mémoire de l'entreprise et le journal, pour ce que l'artisan vient de choisir (jamais ce qu'il a laissé de côté).
      await Promise.all(Object.entries(apres.donnees).filter(([k, v]) => /^(?:param|product):/.test(k) && v !== null && v !== undefined && JSON.stringify(avant.donnees[k]) !== JSON.stringify(v)).map(([k, v]) => this.noterLeChoix(tenant, takeoff, k, v, takeoff.answers[k]).catch(() => undefined)));
      const apresTour = await this.reload(tenant, takeoff.id);
      // La liste déjà sortie reste à l'écran : la conversation continue à côté.
      if (takeoff.calculatedAt && !apresTour.takeoff.calculatedAt) {
        const at = new Date();
        await this.takeoffs.startCalcul(tenant, takeoff.id, at, at);
        await this.takeoffs.finishCalcul(tenant, takeoff.id, at);
        return this.reload(tenant, takeoff.id);
      }
      return apresTour;
    }
    // Les questions du moteur encore ouvertes : le cerveau peut y répondre (Greg, 29 novembre 2026), comme l'écran.
    const revuAvant = (await this.review(tenant, takeoff)).purchase;
    const ouvertesAvant = new Set([...revuAvant.questions, ...(revuAvant.livraison ? [revuAvant.livraison] : [])].flatMap((q) => [q.key, q.key.replace(/^engine:/, ""), ...(q.question ? [q.question.key] : [])]));
    for (const [key, value] of Object.entries(apres.donnees)) {
      if (JSON.stringify(avant.donnees[key]) === JSON.stringify(value)) continue;
      if (value === undefined) continue;
      if (/^(?:param|product):/.test(key)) await this.ecrire(tenant, takeoff, key, value, takeoff.answers[key]);
      // Un article proposé par le cerveau : son calcul (« À vérifier »).
      else if (/^propose:/.test(key)) await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
      else if (ouvertesAvant.has(key)) await this.answer(tenant, takeoff.id, key, value);
      // « mets 5 boîtes de crochets » : l'ajustement à la main d'un article calculé (« Dit par toi »), au journal comme le + / −.
      else if (/^quantite:/.test(key)) await this.answer(tenant, takeoff.id, key, value);
      else if (/^(?:retire|controle|conversation):/.test(key)) await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
      else if (key === COMMUNE_KEY && typeof value === "string" && !nEstPasUneCommune(value)) await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
      // Les cases « Suggestions » dites dans la discussion (« mets-moi aussi les pointes ») : gardées pour les tours suivants.
      else if (key === SUGGESTIONS_DITES) await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
    }
    // Une donnée qui n'est plus dans la fiche (« Annuler » une modification) : retirée, jamais mise à « Je ne sais pas ».
    await this.takeoffs.removeAnswers(tenant, takeoff.id, Object.keys(avant.donnees).filter((key) => !(key in apres.donnees) && (key === SUGGESTIONS_DITES || /^(?:param|product|quantite|retire|controle|conversation|propose):/.test(key))));
    const apresEnregistre = await this.reload(tenant, takeoff.id);
    // Une modification qui ouvre une question (la bonne pente : l'ardoise se calcule, sa qualité se demande) rouvre la
    // discussion : la question se pose avant la liste, jamais une ligne qui l'attend en silence.
    const ouverte = apresEnregistre.purchase.questions.some((q) => {
      const cle = q.key.replace(/^engine:/, "");
      return q.question && /^(?:param|product):/.test(cle) && !(cle in apresEnregistre.takeoff.answers);
    });
    if (ouverte && !lectureChangee && apresEnregistre.takeoff.lecture && apresEnregistre.takeoff.calculatedAt) {
      await this.takeoffs.ajouterLignesLues(tenant, takeoff.id, apresEnregistre.takeoff.lecture, []);
      return this.reload(tenant, takeoff.id);
    }
    // Un élément ajouté ou retiré sans question à poser (« ajoute 10 sacs de colle ») : la liste se recalcule et reste à
    // l'écran, la discussion continue ; seul un élément qui ouvre une question rouvre les questions.
    if (lectureChangee && !ouverte && takeoff.calculatedAt && !apresEnregistre.takeoff.calculatedAt) {
      const at = new Date();
      await this.takeoffs.startCalcul(tenant, takeoff.id, at, at);
      await this.takeoffs.finishCalcul(tenant, takeoff.id, at);
      return this.reload(tenant, takeoff.id);
    }
    return apresEnregistre;
  }

  /** Le contrôle final de la liste (texte brut, unités, doublons, pente et format, une seule surface), avant tout envoi. */
  async controle(tenant: TenantContext, takeoffId: string, selection: readonly string[] | null = null): Promise<ProblemeDeControle[]> {
    const { ref, fiche, ids, reviewed } = await this.ficheDuQuantitatif(tenant, takeoffId);
    return controleFinal(ref, fiche, { purchase: reviewed.purchase }, ids, selection && selection.length > 0 ? new Set(selection) : null);
  }

  /**
   * LE MÊME CONTRÔLE SUR TOUS LES CHEMINS D'ENVOI (Greg, 29 novembre 2026) : la validation, « Envoyer une partie », l'envoi
   * (ou le renvoi) à un négoce, le PDF téléchargé. Un défaut : rien ne part, la question revient dans la conversation
   * (ses boutons valent leurs modifications de la fiche) et le refus porte la phrase à afficher sur l'écran de la liste.
   */
  async exigerLeControle(tenant: TenantContext, takeoffId: string, selection: readonly string[] | null = null): Promise<void> {
    const problemes = await this.controle(tenant, takeoffId, selection);
    if (problemes.length === 0) return;
    await this.takeoffs.setAnswer(tenant, takeoffId, "conversation:doute", JSON.stringify(problemes[0]!.doute));
    throw validationFailed(problemes[0]!.doute.question, {
      reason: "controle_final",
      phrase: problemes[0]!.doute.question,
      count: problemes.length,
      problemes: problemes.map((p) => ({ code: p.code, texte: p.texte, question: p.doute.question, boutons: p.doute.boutons.map((b) => b.label) })),
    });
  }

  /**
   * « Ajoute un Velux » à tout moment (Greg, 28 novembre 2026) : l'article dit rejoint la lecture du quantitatif (rangé par le
   * moteur), le calcul se rouvre : ses questions s'ajoutent à la discussion, puis la liste se recalcule. Rend le nombre de
   * lignes ajoutées (0 : rien d'un article dans le texte).
   */
  async ajouterUnArticleDit(tenant: TenantContext, takeoffId: string, texte: string): Promise<number> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const ref = referentialFor(takeoff.trade) ?? ROOFING_REFERENTIAL;
    const base = takeoff.lecture ?? lectureDepuisLignes(takeoff.lines.map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })));
    const { lecture, nouvelles } = ajouterALaLecture(ref, base, texte);
    if (nouvelles.length === 0) return 0;
    await this.takeoffs.ajouterLignesLues(
      tenant,
      takeoff.id,
      lecture,
      nouvelles.map((l) => ({ designation: l.designation, quantityRaw: l.quantite, unitRaw: l.unite, sourceRef: lignesDeLecture({ ...lecture, lignes: [l] })[0]?.id ?? l.ref })),
    );
    return nouvelles.length;
  }

  /** Une liste déjà comptée peut-elle être lue ? (le lecteur d'image est configuré) */
  get listeAvailable(): boolean {
    return this.reading.listeur !== undefined;
  }

  /**
   * « J'AI DÉJÀ MA LISTE » : une photo (JPEG, PNG, WebP) ou un PDF d'une liste écrite à la main, d'un bon ou d'un devis de
   * négoce. L'IA lit les lignes TELLES QU'ÉCRITES (article, quantité, unité) ; aucun calcul de quantitatif, aucune question :
   * l'artisan a déjà compté. La liste arrive sur le même écran que celle d'un devis (modifier, supprimer, ajouter une ligne) ;
   * rien ne part sans sa validation. L'appel est enregistré (coût mesuré) mais ne compte pas comme une analyse de devis.
   */
  /**
   * LA LECTURE SEULE d'une liste, d'un bon ou d'un devis de négoce (Greg, 12 novembre 2026 : « importer un document depuis
   * une liste en cours ») : le quota vérifié, l'appel journalisé, les lignes RENDUES telles qu'écrites. Rien n'est créé ici :
   * ni chantier, ni quantitatif, ni fichier. Un scan ne compte que s'il a réussi (`scansFaits` lit le journal).
   */
  async lireListe(tenant: TenantContext, projectId: string | null, trade: string, file: { name: string; bytes: Uint8Array }): Promise<{ lignes: ListeLigne[]; model: string }> {
    assertCanWrite(tenant);
    const listeur = this.reading.listeur;
    if (!listeur) throw new DomainError("ai_unavailable", "AI reading is not configured");
    // Greg, 15 novembre 2026 : un scan compte dans les analyses offertes (compte gratuit) ou dans le plafond caché (abonné) ;
    // au-delà, rien n'est lu ni dépensé.
    await this.meter.verifierScan(tenant.companyId, tenant.userId);
    if (file.bytes.byteLength === 0) throw new DomainError("unreadable_document", "Empty file", { reason: "empty" });
    const mediaType = imageMimeType(file.bytes);
    if (!mediaType && !looksLikePdf(file.bytes)) throw new DomainError("unreadable_document", "Not an image or a PDF", { reason: "not_pdf" });
    const attempt = await listeur.lire({
      fileName: file.name,
      trade,
      document: mediaType ? { numberedText: "", imagePdf: null, imagePages: [], images: [{ mediaType, bytes: file.bytes }] } : { numberedText: "", imagePdf: file.bytes, imagePages: [] },
    });
    if (attempt) {
      try {
        await this.recorder.record({
          companyId: tenant.companyId,
          projectId,
          documentId: null,
          userId: tenant.userId,
          task: LISTE_PROMPT.id,
          route: "vision",
          provider: attempt.provider,
          model: attempt.model,
          promptId: LISTE_PROMPT.id,
          promptVersion: LISTE_PROMPT.version,
          attempt: 1,
          pagesText: 0,
          pagesVision: 1,
          usage: attempt.usage,
          status: attempt.status,
          errorCode: attempt.errorCode,
          durationMs: attempt.durationMs,
        });
      } catch (error) {
        this.onRecordFailure(error);
      }
    }
    if (!attempt || attempt.status !== "success" || !attempt.output) {
      this.reading.onReadingFailed?.(attempt?.status ?? "no_reader");
      // Le motif du prestataire (« http_400: invalid_request_error, … », jamais la clé) suit, pour le journal du serveur.
      throw new DomainError("analysis_failed", "The AI could not read this list", { reason: attempt?.errorCode === CODE_CREDIT_EPUISE ? CODE_CREDIT_EPUISE : (attempt?.status ?? "no_reader"), ...(attempt?.errorCode ? { motif: attempt.errorCode } : {}) });
    }
    const lignes = attempt.output.lignes;
    if (lignes.length === 0) throw new DomainError("analysis_failed", "Nothing was read in this list", { reason: "nothing_read" });
    return { lignes, model: attempt.model };
  }

  async fromListe(tenant: TenantContext, projectId: string, trade: string, file: { name: string; bytes: Uint8Array }): Promise<ReviewedTakeoff> {
    const { lignes, model } = await this.lireListe(tenant, projectId, trade, file);
    const ref = referentialFor(trade);
    if (ref) await this.reading.referentials?.ensure(ref);
    const takeoff = await this.takeoffs.create(tenant, {
      projectId,
      documentId: null,
      source: "lignes",
      referentialVersion: ref?.version ?? null,
      analysisId: null,
      trade,
      calculated: true,
      promptId: LISTE_PROMPT.id,
      promptVersion: LISTE_PROMPT.version,
      model,
      notes: [],
      lines: lignes.map((l) => ({
        designation: l.designation,
        quantityRaw: l.quantite,
        unitRaw: l.unite,
        reference: null,
        sourceRefs: [],
        sourcePages: [],
        section: [],
        aiDoubt: null,
        priceRaw: null,
        origin: "liste",
      })),
    });
    return this.review(tenant, takeoff);
  }

  /** Le quantitatif d'un devis déposé, s'il est prêt. */
  async forDocument(tenant: TenantContext, documentId: string): Promise<ReviewedTakeoff | null> {
    const takeoff = await this.takeoffs.findByDocument(tenant, documentId);
    return takeoff ? this.review(tenant, takeoff) : null;
  }

  async forProject(tenant: TenantContext, projectId: string): Promise<ReviewedTakeoff | null> {
    const takeoff = await this.takeoffs.findLatestByProject(tenant, projectId);
    return takeoff ? this.review(tenant, takeoff) : null;
  }

  /** La liste d'achats d'un quantitatif (pour la demande de prix), recalculée avec les règles du jour. */
  async reviewed(tenant: TenantContext, takeoffId: string): Promise<ReviewedTakeoff> {
    return this.reload(tenant, takeoffId);
  }

  // Chaque geste de l'artisan est journalisé avec l'AVANT (ce que BatiClair avait compris et
  // montré) et l'APRÈS. Le journal ne touche ni la liste ni le référentiel (PD-045).

  async updateLine(tenant: TenantContext, lineId: string, fields: LineFields, options: { keepStatus?: boolean } = {}): Promise<ReviewedTakeoff> {
    // Depuis l'aperçu avant envoi (§45.9), la ligne de l'artisan ne lève aucun doute : la liste validée le reste.
    const found = await this.takeoffs.findByLine(tenant, lineId);
    const takeoff = options.keepStatus ? await this.itemEditable(tenant, found) : await this.editable(tenant, found);
    const before = await this.review(tenant, takeoff);
    await this.takeoffs.updateLine(tenant, lineId, fields);
    const after = await this.reload(tenant, takeoff.id);
    await this.recordGesture(tenant, "edit", lineId, before, after);
    return after;
  }

  /** « C'est bon » : l'artisan a regardé la ligne douteuse et la garde telle quelle. */
  async confirmLine(tenant: TenantContext, lineId: string): Promise<ReviewedTakeoff> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findByLine(tenant, lineId));
    const before = await this.review(tenant, takeoff);
    await this.takeoffs.confirmLine(tenant, lineId);
    const after = await this.reload(tenant, takeoff.id);
    await this.recordGesture(tenant, "confirm", lineId, before, after);
    return after;
  }

  async deleteLine(tenant: TenantContext, lineId: string): Promise<ReviewedTakeoff> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findByLine(tenant, lineId));
    const before = await this.review(tenant, takeoff);
    await this.takeoffs.deleteLine(tenant, lineId);
    const after = await this.reload(tenant, takeoff.id);
    await this.recordGesture(tenant, "delete", lineId, before, after);
    return after;
  }

  async addLine(tenant: TenantContext, takeoffId: string, fields: LineFields, options: { keepStatus?: boolean } = {}): Promise<ReviewedTakeoff> {
    // « + Ajouter une ligne » de l'aperçu (§45.9) : une ligne de l'artisan, sans doute ; la liste validée le reste.
    const takeoff = options.keepStatus ? await this.itemEditable(tenant, await this.takeoffs.findById(tenant, takeoffId)) : await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const known = new Set(takeoff.lines.map((l) => l.id));
    await this.takeoffs.addLine(tenant, takeoff.id, fields);
    const after = await this.reload(tenant, takeoff.id);
    const added = after.takeoff.lines.find((l) => !known.has(l.id));
    if (added) await this.recordGesture(tenant, "add", added.id, null, after);
    // §45.8 : une ligne ajoutée à la main sur deux chantiers devient une suggestion.
    if (added) await this.reading.consumables?.addedByHand(tenant, { designation: added.designation, quantity: added.quantityRaw, unit: added.unitRaw, projectId: takeoff.projectId });
    return after;
  }

  /** Ce que BatiClair avait compris d'une ligne, ou ce que l'artisan en a fait : texte, lecture, état ✓/⚠/?. */
  private snapshot(reviewed: ReviewedTakeoff, lineId: string): LineSnapshot | null {
    const line = reviewed.takeoff.lines.find((l) => l.id === lineId);
    const v = reviewed.validation.lines.find((x) => x.lineId === lineId);
    if (!line || !v) return null;
    const assessment = assessTakeoffLine(v, {
      documentIssues: reviewed.validation.issues,
      confirmedByArtisan: line.confirmed,
      enteredByArtisan: line.origin === "manual" || line.edited,
    });
    return {
      designation: line.designation,
      quantity: line.quantityRaw,
      unit: line.unitRaw,
      reference: line.reference,
      kind: v.kind,
      family: v.family,
      basis: v.basis,
      state: assessment?.state ?? null,
    };
  }

  private async recordGesture(
    tenant: TenantContext,
    action: CorrectionAction,
    lineId: string,
    before: ReviewedTakeoff | null,
    after: ReviewedTakeoff,
  ): Promise<void> {
    const line = (before ?? after).takeoff.lines.find((l) => l.id === lineId);
    const source = line && line.sourceRefs.length > 0 && after.takeoff.documentId ? await this.aiInput.sourceLines(tenant, after.takeoff.documentId) : new Map<string, string>();
    await this.journal.record(tenant, {
      projectId: after.takeoff.projectId,
      takeoffId: after.takeoff.id,
      takeoffLineId: lineId,
      action,
      before: before ? this.snapshot(before, lineId) : null,
      after: action === "delete" ? null : this.snapshot(after, lineId),
      documentExcerpt: (line?.sourceRefs ?? []).flatMap((ref) => (source.has(ref) ? [`[${ref}] ${source.get(ref)}`] : [])),
      context: {
        trade: after.takeoff.trade,
        section: line?.section ?? [],
        promptId: after.takeoff.promptId,
        promptVersion: after.takeoff.promptVersion,
        model: after.takeoff.model,
        // §45.6 : une ligne du devis corrigée d'un tap porte aussi les sept champs (règle : la ligne elle-même).
        ...(action === "edit" && line
          ? await this.journalFacts(tenant, after.takeoff, {
              materiau: line.designation,
              calculee: [line.quantityRaw, line.unitRaw].filter(Boolean).join(" ") || null,
              corrigee: (() => {
                const now = after.takeoff.lines.find((l) => l.id === lineId);
                return now ? [now.quantityRaw, now.unitRaw].filter(Boolean).join(" ") || null : null;
              })(),
              regle: "ligne du devis",
            })
          : {}),
      },
    });
  }

  /**
   * UNE décision de l'artisan qui règle toutes les lignes visées en un geste :
   * « Oui, à la pièce » (unité « u » sur les seules lignes SANS unité, puis
   * gardées) ou « Oui, tels qu'écrits » / « C'est bon » (gardées). Chaque ligne
   * est journalisée (avant / après).
   */
  async decide(tenant: TenantContext, takeoffId: string, input: { action: "pieces" | "keep"; lineIds: string[]; pieceLineIds: string[] }): Promise<ReviewedTakeoff> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const before = await this.review(tenant, takeoff);
    const own = new Map(takeoff.lines.map((l) => [l.id, l]));
    const lineIds = [...new Set(input.lineIds)].filter((id) => own.has(id));
    if (lineIds.length === 0) throw notFound("TakeoffLine");
    const pieces = input.action === "pieces" ? [...new Set(input.pieceLineIds)].filter((id) => lineIds.includes(id) && !own.get(id)!.unitRaw?.trim()) : [];
    for (const id of pieces) {
      const l = own.get(id)!;
      await this.takeoffs.updateLine(tenant, id, { designation: l.designation, quantityRaw: l.quantityRaw, unitRaw: "u", reference: l.reference });
    }
    for (const id of lineIds) await this.takeoffs.confirmLine(tenant, id);
    const after = await this.reload(tenant, takeoff.id);
    for (const id of pieces) await this.recordGesture(tenant, "edit", id, before, after);
    for (const id of lineIds) await this.recordGesture(tenant, "confirm", id, before, after);
    return after;
  }

  /**
   * Réponse à une question du calcul, pour CE chantier : elle sert à tous les
   * ouvrages qui en dépendent, et la question n'est plus reposée.
   */
  /**
   * §45.6 : les sept champs d'une entrée du journal (métier, département, matériau, quantité calculée, quantité corrigée,
   * règle utilisée, version du référentiel). Aucun ratio ne bouge : c'est la matière de l'export mensuel, pas une règle.
   */
  private async journalFacts(
    tenant: TenantContext,
    takeoff: TakeoffRecord,
    item: { materiau: string; calculee: string | null; corrigee: string | null; regle: string },
  ): Promise<Record<string, string | null>> {
    const address = (await this.reading.projectAddress?.(tenant, takeoff.projectId)) ?? null;
    const cp = postalCodeIn(address);
    return {
      metier: METIER_NAMES[tradeIdOf(takeoff.trade)] ?? takeoff.trade,
      departement: cp ? (cp.startsWith("97") ? cp.slice(0, 3) : cp.slice(0, 2)) : null,
      materiau: item.materiau,
      quantite_calculee: item.calculee,
      quantite_corrigee: item.corrigee,
      regle: item.regle,
      version_referentiel: takeoff.referentialVersion ?? referentialFor(takeoff.trade)?.version ?? null,
    };
  }

  /**
   * §47.5 RETOUR FOURNISSEUR : ce que l'artisan a réellement commandé, au journal. Chaque écart entre la liste envoyée
   * et le bon de commande est une correction (« correct » : quantité calculée → quantité commandée, 0 pour une ligne
   * retirée ; « add » : une ligne que la liste n'avait pas) ; une ligne commandée telle qu'envoyée est une confirmation.
   * Toutes marquées « bon de commande », de poids 3 (« une correction venue d'une commande réelle vaut trois
   * confirmations d'écran ») : l'export mensuel les compte à part. Aucun ratio ne bouge seul.
   */
  async recordSupplierOrder(
    tenant: TenantContext,
    takeoffId: string,
    order: { priceRequestId: string; supplierId: string; outcome: "as_is" | "modified"; gaps: readonly OrderGap[] },
  ): Promise<number> {
    const takeoff = await this.takeoffs.findById(tenant, takeoffId);
    if (!takeoff) throw notFound("Takeoff");
    const items = (await this.review(tenant, takeoff)).purchase.toBuy;
    let recorded = 0;
    for (const g of order.gaps) {
      const item = items.find((b) => g.designation === b.label || g.designation.startsWith(`${b.label} (`));
      const action = g.kind === "added" ? "add" : g.kind === "same" ? "confirm" : "correct";
      // Une ligne commandée telle qu'envoyée confirme ses règles « à vérifier », avec la preuve d'un bon de commande.
      // L'écart devis / calcul (« local ») est propre au chantier : il ne valide aucune règle.
      const shared = (item?.rules ?? []).filter((r) => !r.local);
      if (g.kind === "same" && shared.length) await this.reading.rules?.confirm(tenant, shared.map((r) => r.key), "order");
      await this.journal.record(tenant, {
        projectId: takeoff.projectId,
        takeoffId: takeoff.id,
        takeoffLineId: null,
        action,
        before: g.kind === "added" ? null : { designation: g.designation, quantity: g.sent, unit: g.unit, reference: null },
        after: g.kind === "removed" ? null : { designation: g.designation, quantity: g.ordered, unit: g.unit, reference: null },
        documentExcerpt: [],
        context: {
          trade: takeoff.trade,
          source: "bon_de_commande",
          poids: ORDER_WEIGHT,
          commande: order.outcome === "as_is" ? "tel quel" : "modifiée",
          demande: order.priceRequestId,
          fournisseur: order.supplierId,
          ecart_pct: g.gapPercent,
          ...(await this.journalFacts(tenant, takeoff, {
            materiau: g.designation,
            calculee: g.sent,
            corrigee: g.kind === "removed" ? "0" : g.ordered,
            regle: item ? item.needIds.join(" + ") || item.key : "commande",
          })),
        },
      });
      recorded++;
    }
    return recorded;
  }

  async answer(tenant: TenantContext, takeoffId: string, key: string, value: EngineAnswer): Promise<ReviewedTakeoff> {
    // Une correction d'article (§41.4, §45.8, §45.9 : depuis l'aperçu avant envoi) ne lève aucun doute : la liste validée le reste.
    const itemOnly = /^(quantite|libelle|precision|retire|ajout|bref|habitude|chantier|alerte):/.test(key);
    const takeoff = itemOnly ? await this.itemEditable(tenant, await this.takeoffs.findById(tenant, takeoffId)) : await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const previous = takeoff.answers[key];
    // Un « C'est bon » garde chacune des valeurs par défaut qu'il confirme (faux couvreur D46, 30 novembre 2026) : une ligne
    // qui change ensuite (30×22 devenu 32×22) ne les fait pas redemander.
    if (key.startsWith("ratio:") && (value === "ok" || value === null)) {
      const item = (await this.review(tenant, takeoff)).purchase.toBuy.find((b) => `ratio:${b.key}` === key);
      for (const cle of item ? valeursConfirmees(item) : []) await this.takeoffs.setAnswer(tenant, takeoff.id, cle, "ok");
    }
    // §45.8 : « On ajoute ? » — Oui / Non d'un tap, mémorisé pour l'entreprise.
    if (key.startsWith("ajout:")) {
      const itemKey = key.slice("ajout:".length);
      if (value !== "oui" && value !== "non") throw validationFailed("Answer oui or non", { reason: "invalid_answer" });
      const offered = (await this.review(tenant, takeoff)).purchase.suggestions.find((s) => s.key === itemKey);
      const designation = offered?.label ?? itemKey;
      await this.reading.consumables?.answered(tenant, { key: itemKey, designation, accepted: value === "oui", projectId: takeoff.projectId });
      // Une ligne habituelle de l'entreprise (ajoutée à la main ailleurs) devient une vraie ligne de ce chantier.
      if (itemKey.startsWith("manual:") && value === "oui" && offered) {
        return this.addLine(tenant, takeoff.id, { designation: offered.label, quantityRaw: offered.order?.count ?? null, unitRaw: offered.order?.unit ?? null, reference: null }, { keepStatus: true });
      }
      await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
      return this.reload(tenant, takeoff.id);
    }
    // §45.6 : une correction d'un tap sur un article calculé (quantité, désignation) va au journal avec ses sept champs ;
    // la « quantité calculée » est celle du moteur, avant toute correction de l'artisan sur cet article.
    const corrected = /^(quantite|libelle|precision|retire):(.+)$/.exec(key);
    if (corrected) {
      const itemKey = corrected[2]!;
      if (corrected[1] === "retire" && value !== "oui" && value !== null) throw validationFailed("Answer oui", { reason: "invalid_answer" });
      const answers = { ...takeoff.answers };
      for (const k of ["quantite", "libelle", "precision", "retire"]) delete answers[`${k}:${itemKey}`];
      // La proposition d'avant toute correction : celle du moteur, sans les habitudes apprises (on apprend de l'écart à l'IA).
      const engine = (await this.reviewBrut(tenant, { ...takeoff, answers })).purchase.toBuy.find((b) => b.key === itemKey);
      await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
      const after = await this.reload(tenant, takeoff.id);
      const now = after.purchase.toBuy.find((b) => b.key === itemKey);
      if (engine) {
        await this.journal.record(tenant, {
          projectId: takeoff.projectId,
          takeoffId: takeoff.id,
          takeoffLineId: null,
          action: "correct",
          before: { designation: engine.label, quantity: engine.quantity, unit: engine.order?.unit ?? null, reference: null },
          after: { designation: now?.label ?? engine.label, quantity: now?.quantity ?? engine.quantity, unit: now?.order?.unit ?? null, reference: null },
          documentExcerpt: [],
          context: {
            trade: takeoff.trade,
            promptVersion: takeoff.promptVersion,
            ...(await this.journalFacts(tenant, takeoff, {
              materiau: engine.label,
              calculee: engine.quantity,
              // Retirée d'un tap (croix de l'aperçu) : corrigée à zéro.
              corrigee: now ? now.quantity : "0",
              regle: engine.needIds.join(" + ") || itemKey,
            })),
          },
        });
        // L'apprentissage (24 octobre 2026) : la même correction sur 2 chantiers deviendra une habitude de l'artisan.
        const champ = corrected[1] as "quantite" | "libelle" | "precision" | "retire";
        if (champ !== "retire" && this.reading.habitudes) {
          const valeur = valeurApprise(champ, { label: engine.label, count: engine.order?.count ?? null }, value as string | { value: string; unit: string } | null);
          if (valeur) await this.reading.habitudes.apprendre(tenant, { metier: takeoff.trade, propose: engine.label, champ, valeur, projectId: takeoff.projectId }).catch(() => undefined);
        }
      }
      return after;
    }
    // « Annuler » sur une ligne ajustée par une habitude : la ligne revient à la proposition, la règle de l'artisan s'arrête.
    if (key.startsWith("habitude:")) {
      if (value !== "non") throw validationFailed("Answer non", { reason: "invalid_answer" });
      const ajustement = (await this.review(tenant, takeoff)).ajustements?.find((a) => a.itemKey === key.slice("habitude:".length));
      await this.takeoffs.setAnswer(tenant, takeoff.id, key, "non");
      if (ajustement) await this.reading.habitudes?.annuler(tenant, ajustement.regleId);
      return this.reload(tenant, takeoff.id);
    }
    // §47.3 / §47.4 : « C'est bon » sur une quantité calculée avec une règle « à vérifier » : la ligne passe au vert,
    // chaque règle est confirmée pour l'entreprise (trois entreprises différentes la valident), et tout va au journal.
    // Les lignes orange de la vérification : un interdit ou un doute du quantitatif IA (« C'est bon »), un ajout proposé
    // (« Oui, on l'ajoute » : la ligne entre dans la liste ; « non » : elle disparaît). Tout va au journal.
    if (key.startsWith(FORBIDDEN) || key.startsWith(AI_DOUBT) || key.startsWith(AI_ADDITION) || key.startsWith(MISSING_INFO)) {
      if (value !== "ok" && value !== "non") throw validationFailed("Answer ok or non", { reason: "invalid_answer" });
      const current = await this.review(tenant, takeoff);
      // §48.4 : un ajout de l'IA n'est plus une ligne orange mais une suggestion (bloc à part, décoché) ; il se coche ici.
      const aiAdd = current.aiSuggestions.find((a) => a.key === key);
      const decision =
        current.purchase.questions.find((q) => q.key === key) ??
        (aiAdd ? { key, title: aiAdd.label, text: aiAdd.reason, suggestion: { label: aiAdd.label, quantity: aiAdd.quantity, unit: aiAdd.unit } } : undefined);
      if (!decision) throw notFound("Decision");
      const added = key.startsWith(AI_ADDITION) && value === "ok" && decision.suggestion;
      if (added) {
        await this.takeoffs.addLine(tenant, takeoff.id, { designation: decision.suggestion!.label, quantityRaw: decision.suggestion!.quantity, unitRaw: decision.suggestion!.unit, reference: null });
      }
      await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
      const s = decision.suggestion;
      await this.journal.record(tenant, {
        projectId: takeoff.projectId,
        takeoffId: takeoff.id,
        takeoffLineId: null,
        action: added ? "add" : "confirm",
        before: null,
        after: added && s ? { designation: s.label, quantity: s.quantity, unit: s.unit, reference: null } : null,
        documentExcerpt: [],
        context: {
          trade: takeoff.trade,
          ...(await this.journalFacts(tenant, takeoff, { materiau: s?.label ?? decision.title, calculee: null, corrigee: s?.quantity ?? null, regle: `${key.split(":")[0]} : ${decision.text}`.slice(0, 300) })),
        },
      });
      return this.reload(tenant, takeoff.id);
    }
    if (key.startsWith(RATIO)) {
      const itemKey = key.slice(RATIO.length);
      const item = (await this.review(tenant, takeoff)).purchase.toBuy.find((b) => b.key === itemKey);
      const rules = (item?.toConfirm ?? []).filter((r) => !r.local);
      await this.takeoffs.setAnswer(tenant, takeoff.id, key, "ok");
      if (rules.length > 0) await this.reading.rules?.confirm(tenant, rules.map((r) => r.key));
      await this.journal.record(tenant, {
        projectId: takeoff.projectId,
        takeoffId: takeoff.id,
        takeoffLineId: null,
        action: "confirm",
        before: item ? { designation: item.label, quantity: item.quantity, unit: item.order?.unit ?? null, reference: null } : null,
        after: item ? { designation: item.label, quantity: item.quantity, unit: item.order?.unit ?? null, reference: null } : null,
        documentExcerpt: [],
        context: {
          trade: takeoff.trade,
          ...(await this.journalFacts(tenant, takeoff, { materiau: item?.label ?? itemKey, calculee: item?.quantity ?? null, corrigee: item?.quantity ?? null, regle: rules.map((r) => r.key).join(" + ") || itemKey })),
        },
      });
      return this.reload(tenant, takeoff.id);
    }
    // §52, la carte « Lots repérés » : au moins un lot, chacun un métier (« electrical,plumbing »).
    if (key === LOTS_KEY && (typeof value !== "string" || !/^[a-z0-9_-]{1,40}(,[a-z0-9_-]{1,40})*$/.test(value))) throw validationFailed("Answer the kept lots", { reason: "invalid_answer" });
    if (key === LOTS_KEY && typeof value === "string") {
      const ouverts = await this.metiersVisibles(tenant.companyId);
      if (value.split(",").some((m) => metierFerme(m, ouverts))) throw new DomainError("forbidden", "Trade not open yet", { reason: "metier_bientot", phrase: PHRASE_METIER_BIENTOT });
    }
    // Étape « Suggestions » : « aucune », ou des cases « ouvrage/emplacement » séparées par des virgules.
    if (key === SUGGESTIONS_KEY && (typeof value !== "string" || !(value === SUGGESTIONS_AUCUNE || (value.length <= 8000 && /^[a-z0-9_/+-]{3,400}(,[a-z0-9_/+-]{3,400}){0,99}$/.test(value))))) throw validationFailed("Answer the ticked suggestions", { reason: "invalid_answer" });
    await this.ecrire(tenant, takeoff, key, value, previous);
    return this.reload(tenant, takeoff.id);
  }

  /**
   * La vitesse (Greg, 23 novembre 2026 : « moins de 2 secondes par réponse ») : plusieurs réponses simples (une donnée, un
   * produit, « Je ne sais pas ») écrites d'un coup, l'écran recalculé UNE fois à la fin. Avant : une fois par réponse.
   * Même journal, même mémoire de l'entreprise que `answer`, réponse par réponse.
   */
  async answerMany(tenant: TenantContext, takeoffId: string, entries: readonly { key: string; value: EngineAnswer }[]): Promise<ReviewedTakeoff> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    for (const { key, value } of entries) {
      if (!/^(?:param|product|fiche|role|precise|comptoir|a-preciser|unite):/.test(key)) throw validationFailed("Not a plain answer", { reason: "invalid_answer" });
      await this.ecrire(tenant, takeoff, key, value, takeoff.answers[key]);
    }
    return this.reload(tenant, takeoff.id);
  }

  /** Une réponse simple enregistrée : la réponse, la mémoire de l'entreprise (habitudes), le journal. */
  private async ecrire(tenant: TenantContext, takeoff: TakeoffRecord, key: string, value: EngineAnswer, previous: EngineAnswer | undefined): Promise<void> {
    await this.takeoffs.setAnswer(tenant, takeoff.id, key, value);
    await this.noterLeChoix(tenant, takeoff, key, value, previous);
  }

  /** Ce que la réponse apprend (l'habitude de l'entreprise) et sa trace au journal. */
  private async noterLeChoix(tenant: TenantContext, takeoff: TakeoffRecord, key: string, value: EngineAnswer, previous: EngineAnswer | undefined): Promise<void> {
    // Mémoire de l'entreprise : un produit choisi, ou une réponse d'habitude (« je façonne », épaisseur du zinc),
    // compte pour SON entreprise ; établie au deuxième chantier différent, elle n'est plus demandée (dite, modifiable).
    // « param:faconnage@noue » (§48.2, pièce par pièce) : l'habitude reste celle du chantier entier (« je façonne »).
    // UN MOT INCONNU (Greg, 13 décembre 2026, point 11) : la réponse va dans le lexique de l'entreprise, établie tout de suite ;
    // la question ne revient plus, sur aucun chantier.
    if (key.startsWith(MOT_INCONNU_KEY) && typeof value === "string" && value.trim()) {
      await this.memory.set(tenant, { kind: "param", key: `param:${key}`, value: value.trim(), projectId: takeoff.projectId });
    }
    const [kind, scopedName] = key.split(":") as [string, string];
    const name = scopedName.split("@")[0]!;
    // Un modèle écrit sous « Autre » (« Tuile Romane Canal Monier ») n'est pas au référentiel : jamais une habitude.
    const known = (id: string) => [...(referentialFor(takeoff.trade) ? [referentialFor(takeoff.trade)!] : []), ...REFERENTIALS].some((r) => r.products.some((p) => p.id === id));
    if (kind === "product" && typeof value === "string" && value !== "" && known(value)) {
      await this.memory.recordChoice(tenant, { kind: "product", key: `slot:${name}`, value, projectId: takeoff.projectId });
    }
    if (kind === "param" && value && typeof value === "object") {
      const own = referentialFor(takeoff.trade);
      const def = [...(own ? [own] : []), ...REFERENTIALS].flatMap((r) => r.workItems.flatMap((w) => w.params)).find((p) => p.key === name);
      // Une réponse pour UN lot (« param:faconnage@noue ») fait l'habitude de ce lot seulement (§48.2, lot par lot).
      // §49.4 point 4 : la réponse consommables (oui / non) est une habitude de l'artisan, mémorisée comme les autres.
      // Une pièce écrite au devis (« faconnage@bandes-zinc__<ligne> ») fait l'habitude de son ouvrage, pas d'un chantier.
      if (def?.kind === "artisan_preference" || name === CONSUMABLES_KEY) await this.memory.recordChoice(tenant, { kind: "param", key: `param:${baseOf(scopedName)}`, value: value.value, projectId: takeoff.projectId });
      // L'apprentissage validé (Greg, 30 novembre 2026) : la réponse à un choix est notée pour l'admin, jamais appliquée seule.
      if (def?.kind === "artisan_preference") await this.reading.habitudes?.noterReponse?.(tenant, { metier: takeoff.trade, cle: `param:${name}`, valeur: value, projectId: takeoff.projectId }).catch(() => undefined);
    }
    const text = (v: EngineAnswer | undefined) => (v === undefined ? null : v === null ? "aucun" : typeof v === "string" ? v : `${v.value} ${v.unit}`);
    await this.journal.record(tenant, {
      projectId: takeoff.projectId,
      takeoffId: takeoff.id,
      takeoffLineId: null,
      action: "answer",
      before: previous === undefined ? null : { designation: key, quantity: null, unit: null, reference: text(previous) },
      after: { designation: key, quantity: null, unit: null, reference: text(value) },
      documentExcerpt: [],
      context: { trade: takeoff.trade, promptVersion: takeoff.promptVersion },
    });
  }

  noterActivite(tenant: TenantContext, projectId: string): Promise<void> {
    return this.takeoffs.noterActivite(tenant, projectId);
  }

  /**
   * L'artisan valide : seulement quand aucune ligne n'est bloquante (quantité
   * absente ou illisible) et que chaque doute a été vu (corrigé ou confirmé).
   * Rien ne part chez un fournisseur avec un doute non levé.
   */
  async validate(tenant: TenantContext, takeoffId: string): Promise<ReviewedTakeoff> {
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const { validation, purchase, openContradictions } = await this.review(tenant, takeoff);
    // RIEN NE PART VIDE : une lecture qui n'a rien trouvé ne fait jamais une liste à envoyer.
    if (purchase.toBuy.length + purchase.toQuote.length === 0) {
      throw validationFailed("Nothing was read in this quote", { reason: "empty_list" });
    }
    // §44.3 : deux documents qui se contredisent font une question ; rien ne part au fournisseur tant qu'elle est ouverte.
    if (openContradictions.length > 0) {
      throw validationFailed("A contradiction between documents is still open", { reason: "contradiction_open", count: openContradictions.length });
    }
    if (validation.counts.blocking > 0) {
      throw validationFailed("Blocking issues remain", { reason: "blocking_issues", count: validation.counts.blocking });
    }
    if (validation.counts.toVerify > 0) {
      throw validationFailed("Lines to check remain", { reason: "lines_to_check", count: validation.counts.toVerify });
    }
    // Une question qui porte sur une ligne du devis (ambiguïté, article inconnu) attend sa réponse : rien ne part sans elle.
    // Une question du calcul restée sans réponse ne bloque pas : l'article part « à faire chiffrer ».
    if (!purchase.canValidate) {
      const open = purchase.questions.filter((q) => q.lineIds.length > 0).length + purchase.toBuy.filter((b) => b.state !== "ready").length;
      throw validationFailed("Decisions remain", { reason: "decisions_remaining", count: open });
    }
    // LE CONTRÔLE FINAL (Greg, 29 novembre 2026) : une phrase dite, des pièces en m², un doublon, une pente qui refuse le
    // format, deux surfaces : rien ne part ; la question revient dans la conversation (ses boutons valent leurs modifications).
    await this.exigerLeControle(tenant, takeoff.id);
    await this.takeoffs.setStatus(tenant, takeoff.id, "validated");
    // §45.6 : chaque ligne tombée en « à préciser avec vous » est journalisée, avec la raison.
    for (const q of purchase.toQuote) {
      await this.journal.record(tenant, {
        projectId: takeoff.projectId,
        takeoffId: takeoff.id,
        takeoffLineId: q.lineIds[0] ?? null,
        action: "to_quote",
        before: { designation: q.label, quantity: q.measure || null, unit: null, reference: null },
        after: null,
        documentExcerpt: [],
        reason: q.reason,
        context: { trade: takeoff.trade, ...(await this.journalFacts(tenant, takeoff, { materiau: q.label, calculee: null, corrigee: null, regle: q.key })) },
      });
    }
    return this.reload(tenant, takeoff.id);
  }

  async reopen(tenant: TenantContext, takeoffId: string): Promise<ReviewedTakeoff> {
    assertCanWrite(tenant);
    const takeoff = await this.takeoffs.findById(tenant, takeoffId);
    if (!takeoff) throw notFound("Takeoff");
    await this.takeoffs.setStatus(tenant, takeoff.id, "draft");
    return this.reload(tenant, takeoff.id);
  }

  /**
   * Toute modification d'une liste validée la rouvre : l'artisan la valide à
   * nouveau. Les demandes de prix déjà préparées gardent leur copie figée.
   */
  /** Une correction d'article : la liste reste dans son état (validée ou non). */
  private async itemEditable(tenant: TenantContext, takeoff: TakeoffRecord | null): Promise<TakeoffRecord> {
    assertCanWrite(tenant);
    if (!takeoff) throw notFound("Takeoff");
    return takeoff;
  }

  /**
   * §51.2 : une réponse « Autre » relue par l'IA. La fiche est mise à jour, ce que la réponse règle clairement devient la
   * réponse de ses questions (une ou plusieurs), et une donnée qu'elle ouvre devient une question de plus. Null quand la
   * relecture n'est pas possible (pas d'IA, appel en échec) : l'appelant garde alors la réponse telle qu'écrite.
   */
  async relire(tenant: TenantContext, takeoffId: string, questionKey: string, texte: string): Promise<{ reviewed: ReviewedTakeoff; answered: string[] } | null> {
    const relecteur = this.reading.relecteur;
    if (!relecteur) return null;
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    const reviewed = await this.review(tenant, takeoff);
    const open = reviewed.purchase.questions.filter((d) => d.question);
    const asked = open.find((d) => d.question!.key === questionKey || d.key === questionKey);
    if (!asked) return null;
    const toQuestion = (d: (typeof open)[number]): RelectureQuestion => ({ key: d.question!.key, text: d.question!.text, options: d.question!.options ?? [], unit: d.question!.unit ?? null });
    const input = { tradeLabel: tradeProfile(takeoff.trade).label, fiche: reviewed.fiche, question: toQuestion(asked), texte, ouvertes: open.filter((d) => d !== asked).map(toQuestion) };
    const attempt = await relecteur.relire(input);
    const doc = takeoff.documentId ? await this.documents.findById(tenant, takeoff.documentId) : null;
    if (doc && takeoff.analysisId) await this.record(tenant, doc, { text: 0, vision: 0 }, doc.processing?.id ?? null, takeoff.analysisId, 1, attempt, FICHE_RELECTURE_PROMPT);
    if (attempt.status !== "success" || !attempt.output) return null;
    const relecture = decodeRelecture(attempt.output, input);
    await this.takeoffs.setFiche(tenant, takeoff.id, appliquerRelecture(takeoff.fiche, relecture));
    for (const r of relecture.reponses) {
      await this.takeoffs.setAnswer(tenant, takeoff.id, r.question, r.question.startsWith("param:") ? { value: r.valeur, unit: r.unite ?? "u" } : r.valeur);
    }
    // Une donnée ouverte par une relecture se ferme par la réponse écrite, gardée dans la fiche.
    if (questionKey.startsWith(FICHE_KEY)) await this.takeoffs.setAnswer(tenant, takeoff.id, questionKey, texte);
    return { reviewed: await this.reload(tenant, takeoff.id), answered: relecture.reponses.map((r) => r.question) };
  }

  /**
   * Temps deux (directive du fondateur, 2026-10-12) : « quand tout est répondu, un deuxième appel réanalyse la fiche avec
   * les réponses et peut en poser une de plus ». Une fois par devis : la fiche est mise à jour avec ce que les réponses
   * apprennent, et une donnée qui manque encore pour commander devient UNE question de plus (`fiche:<donnée>`), posée avant
   * le calcul. Null quand il n'y a rien à relire, pas d'IA, ou que le bilan est déjà fait.
   */
  async bilan(tenant: TenantContext, takeoffId: string): Promise<{ reviewed: ReviewedTakeoff; opened: boolean } | null> {
    const relecteur = this.reading.relecteur;
    if (!relecteur) return null;
    const takeoff = await this.editable(tenant, await this.takeoffs.findById(tenant, takeoffId));
    if (!takeoff.lecture || takeoff.answers[BILAN_KEY] !== undefined) return null;
    // Retour du fondateur (2026-10-12) : TOUTES les questions posées, celles du calcul comprises (le Ø des descentes), avec la
    // réponse donnée ou « retirée » : le second appel les lit comme des données écrites et ne les repose jamais.
    const ref = referentialFor(takeoff.trade) ?? ROOFING_REFERENTIAL;
    const posees = questionsPosees(ref, takeoff);
    const lus = posees.map((q) => `- ${q.text} → ${q.valeur ?? "question retirée par l'artisan (ne pas la reposer)"}`);
    if (posees.every((q) => q.valeur === null)) return null;
    // Une seule fois, quoi qu'il arrive (même un appel en échec ne se refait pas à chaque calcul).
    await this.takeoffs.setAnswer(tenant, takeoff.id, BILAN_KEY, "fait");
    const reviewed = await this.review(tenant, takeoff);
    const open = reviewed.purchase.questions.filter((d) => d.question);
    const toQuestion = (d: (typeof open)[number]): RelectureQuestion => ({ key: d.question!.key, text: d.question!.text, options: d.question!.options ?? [], unit: d.question!.unit ?? null });
    const input = { tradeLabel: tradeProfile(takeoff.trade).label, fiche: reviewed.fiche, question: { key: "bilan", text: BILAN_QUESTION, options: [], unit: null }, texte: lus.join("\n"), ouvertes: open.map(toQuestion) };
    const attempt = await relecteur.relire(input);
    const doc = takeoff.documentId ? await this.documents.findById(tenant, takeoff.documentId) : null;
    if (doc && takeoff.analysisId) await this.record(tenant, doc, { text: 0, vision: 0 }, doc.processing?.id ?? null, takeoff.analysisId, 1, attempt, FICHE_RELECTURE_PROMPT);
    if (attempt.status !== "success" || !attempt.output) return null;
    const relecture = decodeRelecture(attempt.output, input);
    // Le bilan met la fiche à jour et peut ouvrir une donnée ; il ne répond jamais à la place de l'artisan. Garde-fou du
    // code : une donnée déjà répondue ou retirée n'est jamais redemandée (§51.2, §51.6).
    const donnees = relecture.donnees.map((d) => ({ ...d, preuve: "Tes réponses, relues" }));
    const lignes = [...reviewed.purchase.toBuy.map((i) => i.label), ...reviewed.purchase.toQuote.map((i) => i.label)];
    // Greg, 12 décembre 2026 (« Espacement des crochets ? » redemandé) : une donnée que la fiche du métier ne demande jamais
    // (`neverAsk`) ou qui a sa valeur par défaut dite par une ⓘ n'est jamais rouverte par la relecture.
    const parDefaut = ref.workItems.flatMap((w) => w.params.filter((p) => p.neverAsk || p.default).map((p) => ({ key: `param:${p.key}`, text: p.question ?? p.label, options: (p.choices ?? []).map((c) => ({ label: c.label, value: c.value })), donnee: p.label })));
    const manque = relecture.manque && !doublonDe(relecture.manque, [...posees, ...parDefaut, ...open.map(toQuestion).map((q) => ({ key: q.key, text: q.text, options: q.options }))]) && !dejaEcritSurLaListe(relecture.manque, lignes) ? relecture.manque : null;
    await this.takeoffs.setFiche(tenant, takeoff.id, appliquerRelecture(takeoff.fiche, { donnees, reponses: [], manque }));
    return { reviewed: await this.reload(tenant, takeoff.id), opened: !!manque };
  }

  private async editable(tenant: TenantContext, takeoff: TakeoffRecord | null): Promise<TakeoffRecord> {
    assertCanWrite(tenant);
    if (!takeoff) throw notFound("Takeoff");
    if (takeoff.status !== "draft") await this.takeoffs.setStatus(tenant, takeoff.id, "draft");
    return takeoff;
  }

  private async reload(tenant: TenantContext, id: string): Promise<ReviewedTakeoff> {
    const takeoff = await this.takeoffs.findById(tenant, id);
    if (!takeoff) throw notFound("Takeoff");
    return this.review(tenant, takeoff);
  }

  /**
   * L'écran, recalculé à chaque lecture avec les règles de sa version (§51.5) : la lecture du modèle, ou, sans lecture
   * (lignes d'un partenaire, ancien quantitatif), chaque ligne telle qu'écrite.
   */
  /** L'écran sans les habitudes apprises : ce que proposent la lecture et le moteur. */
  private async reviewBrut(tenant: TenantContext, record: TakeoffRecord): Promise<ReviewedTakeoff> {
    return this.reviewLecture(tenant, record, record.lecture ?? lectureDepuisLignes(record.lines.map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw }))));
  }

  private async review(tenant: TenantContext, record: TakeoffRecord): Promise<ReviewedTakeoff> {
    const lecture = record.lecture ?? lectureDepuisLignes(record.lines.map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })));
    const brut = await this.reviewLecture(tenant, record, lecture);
    // L'apprentissage (24 octobre 2026) : les règles apprises posent leur réponse sur la ligne, comme une correction à la
    // main, sauf là où l'artisan a déjà répondu ou a annulé l'ajustement (« habitude:<ligne> »).
    const h = this.reading.habitudes;
    if (!h) return brut;
    const lignes = brut.purchase.toBuy.map((b) => ({ key: b.key, label: b.label, count: b.order?.count ?? null, unit: b.order?.unit ?? null }));
    const ajustements = await h.ajustements(tenant, record.trade, lignes, (cle) => cle in record.answers).catch(() => []);
    if (ajustements.length === 0) return brut;
    const appris = Object.fromEntries(ajustements.map((a) => [`${a.champ}:${a.itemKey}`, a.reponse]));
    const ajuste = await this.reviewLecture(tenant, { ...record, answers: { ...appris, ...record.answers } }, lecture);
    const vus = new Set<string>();
    return { ...ajuste, ajustements: ajustements.filter((a) => !vus.has(a.itemKey) && vus.add(a.itemKey)).map((a) => ({ itemKey: a.itemKey, regleId: a.regleId, texte: a.texte })) };
  }

  /**
   * Ce que le lieu du chantier dit au calcul (zone par commune ou département, situation exposée, vent, crochet littoral),
   * d'après l'adresse du chantier : le même pour l'écran et pour le cerveau de Mobiiz (Greg, 30 novembre 2026).
   */
  async faitsDuLieu(tenant: TenantContext, projectId: string): Promise<SiteFact[]> {
    // Avant chaque calcul : la table des pointes réglée dans l'admin (Greg, 26 décembre 2026).
    await this.reading.fixations?.();
    const address = (await this.reading.projectAddress?.(tenant, projectId)) ?? null;
    // Zone PAR COMMUNE (décision du fondateur, 2026-11-19 : distance à la côte et altitude, carte des régions de la fiche
    // couverture) ; à défaut, la table par département. Ardoise et tuile peuvent différer (Méditerranée) : la plus forte.
    const commune = zoneDeLAdresse(baseDuMetier("couverture")?.carte ?? null, address);
    const zone = commune ? Math.max(commune.zoneArdoise, commune.zoneTuile) : climateZone(postalCodeIn(address));
    const preuveZone = commune
      ? commune.trouvee === "commune"
        ? `Commune du chantier (${postalCodeIn(address)}, zone DTU calculée à la commune)`
        : `Code postal du chantier (${postalCodeIn(address)}, zone la plus forte de ses communes)`
      : `Code postal du chantier (${postalCodeIn(address)})`;
    const extraFacts: SiteFact[] = zone ? [{ key: "zone", value: String(zone), unit: "u", evidence: preuveZone, origin: "document" }] : [];
    // Situation exposée (NF DTU 40.11 : littoral sur environ 5 km, îles, rives d'estuaire près de l'embouchure), lue à la
    // commune dans la carte des régions : une hypothèse dite, modifiable d'un tap (fiche couverture, 2026-11-20).
    if (commune?.exposee) {
      extraFacts.push({ key: "situation", value: "2", unit: "u", evidence: `Commune du chantier au bord de mer (${postalCodeIn(address)}) : situation exposée`, origin: "document" });
    }
    // Fixation des tuiles (A-INTEGRER §2 ; Greg, 23 novembre 2026 : « la Bretagne d'abord ») : la zone de vent du NF DTU 40.21
    // par département (22, 29, 56 : vent 3 ; 35 : vent 2) ; ailleurs, rien (la fixation reste « à chiffrer »).
    const ventBretagne: Record<string, string> = { "22": "3", "29": "3", "56": "3", "35": "2" };
    const departementVent = postalCodeIn(address)?.slice(0, 2);
    if (departementVent && ventBretagne[departementVent]) {
      extraFacts.push({ key: "zone_vent", value: ventBretagne[departementVent]!, unit: "u", evidence: `Département du chantier (${departementVent}) : zone de vent ${ventBretagne[departementVent]} (NF DTU 40.21)`, origin: "document" });
    }
    if (isCoastal(postalCodeIn(address))) {
      extraFacts.push({ key: "diametre_crochet", value: "2.7", unit: "mm", evidence: `Département littoral (${postalCodeIn(address)}) : crochet inox 2,7 mm`, origin: "document" });
    }
    // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : la ZONE du NF DTU 40.11 se déduit de la commune, avec une ⓘ (« Zone 3, d'après
    // Brest ») ; avant (30 novembre), jamais lue à l'adresse. La SITUATION exposée, elle, ne se lit toujours pas : l'exposition
    // reste une question à boutons (règle du 30 novembre, inchangée).
    const nomCommune = commune?.trouvee === "commune" ? commune.nom.replace(/(^|[\s-])(\p{Ll})/gu, (_, x: string, y: string) => x + y.toUpperCase()) : null;
    return extraFacts
      .filter((f) => f.key !== "situation" && (f.key !== "zone" || nomCommune))
      .map((f) => (f.key === "zone" ? { ...f, evidence: `Zone ${f.value}, d'après ${nomCommune}`, origin: "artisan" as const } : f));
  }

  /**
   * §51.5 : l'écran à partir de la lecture du modèle : le calcul (ratios, conversions) puise dans la fiche et les données
   * lues, la liste suit l'ordre du devis sous les noms du modèle, les questions sont celles du modèle. Les faits du
   * chantier que le code connaît sans rien demander (la zone par le code postal) s'ajoutent.
   */
  private async reviewLecture(tenant: TenantContext, takeoff: TakeoffRecord, lecture: LectureDevis): Promise<ReviewedTakeoff> {
    const notes = (await this.reading.projectNotes?.(tenant, takeoff.projectId)) ?? null;
    const current = referentialFor(takeoff.trade) ?? ROOFING_REFERENTIAL;
    const ref = (takeoff.referentialVersion && takeoff.referentialVersion !== current.version ? await this.reading.referentials?.load(takeoff.referentialVersion) : null) ?? current;
    const address = (await this.reading.projectAddress?.(tenant, takeoff.projectId)) ?? null;
    const extraFacts = await this.faitsDuLieu(tenant, takeoff.projectId);
    // Les lignes enregistrées, reliées à la lecture par leur repère (« 1:003 »), ou par leur rang pour un chantier d'avant :
    // chaque fourniture (ou ligne sans fourniture) a son identifiant ; une ligne supprimée par l'artisan ne se lit plus.
    const stored = takeoff.lines.filter((l) => l.origin !== "manual");
    const byRef = stored.some((l) => l.sourceRefs.length > 0);
    const keys = lignesDeLecture(lecture).map((l) => l.id);
    const ids = new Map<string, string>();
    keys.forEach((k, i) => {
      // Une liste reprise telle quelle puis passée par la fiche chantier : ses lignes d'avant n'ont pas de repère, leur
      // identifiant est le repère de la lecture (`lectureDepuisLignes`).
      const line = byRef ? (stored.find((l) => l.sourceRefs[0] === k) ?? stored.find((l) => l.sourceRefs.length === 0 && (l.id === k || l.id === k.replace(/\.\d+$/, "")))) : stored[i];
      if (line) ids.set(k, line.id);
    });
    // Une ligne enregistrée par ligne du devis (porte partenaire) alors que la lecture y lit plusieurs fournitures (la
    // fenêtre telle qu'écrite et sa pose, §52) : les suivantes suivent la ligne enregistrée de la première (« 1:003.2 »
    // → « <id>#2 ») ; supprimée par l'artisan, la ligne les emporte toutes.
    if (byRef) {
      for (const k of keys) {
        const m = /^(.*)\.(\d+)$/.exec(k);
        if (ids.has(k) || !m || m[2] === "1") continue;
        const premiere = ids.get(`${m[1]}.1`);
        if (premiere) ids.set(k, `${premiere}#${m[2]}`);
      }
    }
    // Les lignes ajoutées à la main (§45.9) : telles qu'écrites, à la suite du devis.
    const manual = lectureDepuisLignes(takeoff.lines.filter((l) => l.origin === "manual").map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw })), { alaMain: true });
    // §50.7, §51.4 : la fiche corrigée sur le document (« Rampant : 6,5 m ») l'est pour le calcul aussi.
    const ficheLue = ficheCorrigee(takeoff.fiche ?? ficheAvecBref(lecture.fiche, lecture.bref), takeoff.answers) ?? lecture.fiche;
    const lue: LectureDevis = { ...lecture, fiche: ficheLue, lignes: [...lignesGardees(lecture, keys, ids), ...manual.lignes] };
    const lines = new Map(takeoff.lines.map((l) => [l.id, { confirmed: l.confirmed, enteredByArtisan: l.origin !== "ai" || l.edited, aLaMain: l.origin === "manual" || l.edited, ...(l.edited ? { designation: l.designation, quantity: l.quantityRaw, unit: l.unitRaw } : {}) }]));
    const preferences = await this.memory.forEngine(tenant);
    const input = { ref, lecture: lue, answers: takeoff.answers, preferences, options: { acceptDraft: true }, extraFacts, ids, lines, demanderLaCommune: true };
    // §47.1 : une règle « à vérifier » sort orange (« Quantité à confirmer »), « C'est bon » la passe au vert ;
    // §47.4 : une règle validée par trois entreprises est verte partout ; l'écran est rejoué avec ces règles.
    // §52 : un devis à plusieurs lots se calcule lot par lot, chacun avec le tiroir de son métier (une section par lot).
    const ecran = (v: ReadonlySet<string>) => ecranGarde(ref, { ...input, validated: v }, () => (lue.lots.length > 1 ? ecranParLots({ ...input, validated: v, refDe: (m) => referentialFor(m) }) : ecranDeLecture({ ...input, validated: v })));
    let e = ecran(new Set<string>());
    const ruleKeys = [...new Set(e.purchase.toBuy.flatMap((b) => (b.rules ?? []).filter((r) => !r.local).map((r) => r.key)))];
    const validated = ruleKeys.length > 0 ? ((await this.reading.rules?.validated(ruleKeys)) ?? new Set<string>()) : new Set<string>();
    if (validated.size > 0) e = ecran(validated);
    // §41.4 : les mots de l'artisan (libellé, quantité, précision réécrits d'un tap) remplacent ceux de BatiClair.
    const purchase = applyPurchaseOverrides(e.purchase, takeoff.answers);
    const brief = siteBrief({ ref, plan: e.plan, answers: takeoff.answers, lines: e.lignes.map((l) => ({ id: l.id, designation: l.designation, quantity: l.quantity, unit: l.unit })), context: takeoff.context ?? {}, ville: communeOf(address) });
    const shown = ficheChantier({ ref, ai: ficheCorrigee(takeoff.fiche, takeoff.answers), plan: e.plan, answers: takeoff.answers, questions: purchase.questions.flatMap((d) => (d.question ? [d.question] : [])), lignes: new Map(takeoff.lines.map((l) => [l.id, `ligne ${l.position}`])) });
    const fiche = ficheCorrigee(shown, takeoff.answers) ?? shown;
    // §51.2 : une donnée qu'une relecture (« Autre ») a ouverte est UNE question de plus, posée avant le calcul, à laquelle
    // l'artisan répond en écrivant (relue à son tour).
    // Garde-fou (retour du fondateur, 2026-10-12) : une donnée déjà répondue ou retirée, ou déjà demandée à l'écran, n'est
    // jamais redemandée ; un choix fermé a ses boutons (et « Autre »), jamais une case libre (§51.2).
    const posees = questionsPosees(ref, takeoff);
    for (const d of fiche.donnees) {
      const key = `${FICHE_KEY}${d.cle}`;
      if (d.origine !== "manquante" || !d.question || takeoff.answers[key] !== undefined || purchase.questions.some((q) => q.question?.key === `param:${d.cle}` || q.text === d.question)) continue;
      const ouvertes = purchase.questions.flatMap((q) => (q.question ? [{ key: q.question.key, text: q.question.text, options: q.question.options ?? [] }] : []));
      if (doublonDe({ donnee: d.libelle, question: d.question, boutons: d.boutons ?? [] }, [...posees.filter((p) => p.key !== key), ...ouvertes])) continue;
      const options = (d.boutons ?? []).map((b) => ({ label: b.label, value: b.valeur }));
      purchase.questions.push({ key, state: "missing", title: d.question, text: d.question, lineIds: [], primary: null, secondary: [], question: { key, kind: "choose", text: d.question, ...(options.length > 0 ? { options } : {}), named: true } });
    }
    // « Comme d'habitude ? » : une habitude établie (paramètre d'entreprise) d'un ouvrage de ce devis, pas encore répondue
    // sur ce chantier ; lot par lot (§48.2) quand plusieurs ouvrages du devis en dépendent, avec le nom du lot.
    const used = new Set(e.plan.inputs.map((i) => baseOf(i.workItemId)));
    const piecewise = new Set(piecewiseParams(ref, e.plan));
    const habits = [
      ...new Map(
        ref.workItems
          .filter((w) => used.has(w.id))
          .flatMap((w) => w.params.map((d) => ({ w, d })))
          .filter(({ w, d }) => d.kind === "artisan_preference" && d.question && (d.choices?.length ?? 0) > 0 && (preferences.params?.[`${d.key}@${w.id}`] ?? (d.groupe ? preferences.params?.[`${d.key}@${d.groupe.id}`] : undefined) ?? preferences.params?.[d.key]) !== undefined && takeoff.answers[`param:${d.key}`] === undefined)
          .map(({ w, d }) => {
            // Une seule réponse pour tout le devis (`groupe`, dans la fiche du métier) : l'habitude se confirme une fois, avec
            // la question du groupe ; sinon lot par lot quand plusieurs ouvrages en dépendent.
            const g = d.groupe;
            const perLot = !g && piecewise.has(`param:${d.key}`);
            const usual = (g ? (preferences.params?.[`${d.key}@${g.id}`] ?? preferences.params?.[`${d.key}@${w.id}`]) : perLot ? preferences.params?.[`${d.key}@${w.id}`] : undefined) ?? preferences.params![d.key]!;
            const key = g ? scopedKey(d.key, g.id) : perLot ? scopedKey(d.key, w.id) : `param:${d.key}`;
            const question = g ? g.question : perLot ? `${lotLabel(w.label)} : tu façonnes toi-même ou tu commandes façonné ?` : d.question!;
            // Le nom de la donnée (« Épaisseur du zinc »), pour que la ligne « comme d'habitude » dise de quoi il s'agit (Greg, 27 novembre 2026).
            return [key, { key, question, nom: perLot ? `${d.label} (${lotLabel(w.label)})` : d.label, unit: d.unit, options: d.choices!.map((c) => ({ label: c.label, value: c.value })), value: usual }] as const;
          })
          .filter(([key]) => takeoff.answers[key] === undefined),
      ).values(),
    ];
    // L'apprentissage validé (Greg, 30 novembre 2026) : une réponse validée par l'admin est proposée sur son bouton.
    const validees = (await this.reading.habitudes?.reponsesValidees?.(takeoff.trade).catch(() => [])) ?? [];
    const courants = Object.fromEntries(
      purchase.questions.flatMap((q) => {
        const v = q.question ? reponseCourante(validees, takeoff.trade, q.question.key) : null;
        return v !== null && q.question?.options?.some((o) => o.value === v) ? [[q.key, v] as const] : [];
      }),
    );
    return {
      takeoff,
      courants,
      validation: e.validation,
      roles: e.roles,
      view: e.view,
      purchase,
      excluded: new Map(),
      openContradictions: [],
      brief,
      fiche,
      habits,
      // « Il peut modifier ce choix pour une pièce dans le récapitulatif » (Greg, 17 novembre 2026).
      choixPieces: choixParPiece(ref, e.plan, takeoff.answers),
      // « Je veux les 6 comprises » (Greg, 17 novembre 2026) : ce que l'artisan peut dire sans qu'on le lui demande.
      dicibles: donneesDicibles(ref, e.plan, takeoff.answers, [...purchase.questions.map((q) => q.question?.key ?? q.key), ...habits.map((h) => h.key)]),
      aiSuggestions: [],
      withoutSupply: e.sansFourniture,
      suggestions: e.suggestions,
      dejaComptes: e.dejaComptes ?? [],
      siteNotes: notes,
    };
  }

  private async record(
    tenant: TenantContext,
    doc: DocumentWithProcessing,
    pages: { text: number; vision: number },
    processingId: string | null,
    analysisId: string,
    attempt: number,
    result: Pick<ReadAttempt<unknown>, "provider" | "model" | "usage" | "status" | "errorCode" | "durationMs">,
    prompt: { id: string; version: number },
  ): Promise<number> {
    try {
      const { costMicroUsd } = await this.recorder.record({
        companyId: tenant.companyId,
        projectId: doc.projectId,
        documentId: doc.id,
        processingId,
        analysisId,
        userId: tenant.userId,
        task: prompt.id,
        route: pages.vision > 0 ? "vision" : "text",
        provider: result.provider,
        model: result.model,
        promptId: prompt.id,
        promptVersion: prompt.version,
        attempt,
        pagesText: pages.text,
        pagesVision: pages.vision,
        usage: result.usage,
        status: result.status,
        errorCode: result.errorCode,
        durationMs: result.durationMs,
      });
      return costMicroUsd;
    } catch (error) {
      // La mesure du coût ne doit jamais faire perdre une lecture réussie ; l'écart est journalisé.
      this.onRecordFailure(error);
      return 0;
    }
  }

  /** Mesures de la lecture : enregistrées avec l'analyse et journalisées ; jamais bloquantes. */
  private async saveStats(analysisId: string, stats: ReadingStats): Promise<void> {
    try {
      await this.meter.recordReading(analysisId, stats);
      this.reading.onStats?.(stats);
    } catch (error) {
      this.onRecordFailure(error);
    }
  }
}

export type { LineValidation, TakeoffIssue };

/** Les lignes de la lecture dont la ligne enregistrée existe encore : une ligne supprimée par l'artisan ne se lit plus (§49.1 : lui seul retire une ligne). */
function lignesGardees(lecture: LectureDevis, keys: readonly string[], ids: ReadonlyMap<string, string>): LectureDevis["lignes"] {
  return lecture.lignes.flatMap((ligne) => {
    const own = keys.filter((k) => k === ligne.ref || k.startsWith(`${ligne.ref}.`));
    if (own.length === 0) return [ligne];
    if (own.length === 1) return ids.has(own[0]!) ? [ligne] : [];
    // Plusieurs fournitures écrites sur la ligne (« 1:003.1 », « 1:003.2ʼ ») : seules celles qui existent encore.
    const written = ligne.fournitures.filter((f) => f.quantite !== null);
    const listed = written.length > 0 ? written : ligne.fournitures;
    const kept = listed.filter((_, i) => ids.has(`${ligne.ref}.${i + 1}`));
    if (kept.length === 0) return [];
    return [{ ...ligne, fournitures: [...kept, ...(written.length > 0 ? ligne.fournitures.filter((f) => f.quantite === null) : [])] }];
  });
}

/**
 * §52 : le métier que la lecture a lu dans le devis, quand il diffère de celui qu'on lui a donné et qu'il a un tiroir ;
 * sinon null. Un devis à plusieurs lots garde le métier du chantier (une liste par lot viendra avec ses référentiels).
 */
/** Le devis entier est d'un métier pas encore ouvert : rien n'est calculé ni décompté, l'écran dit la phrase. */
const metierBientot = () => new DomainError("analysis_failed", "Trade not open yet", { reason: "metier_bientot", phrase: PHRASE_METIER_BIENTOT });

export function metierAutre(lecture: LectureDevis, tradeDonne: string): string | null {
  if (!lecture.metier || lecture.lots.length > 1) return null;
  const lu = tradeIdOf(lecture.metier);
  const donne = referentialFor(tradeDonne)?.trade ?? tradeIdOf(tradeDonne.split(",")[0] ?? "");
  if (lu === donne || donne === "general") return null;
  // Un artisan multi-métiers (« roofing,electrical ») : le métier lu fait partie des siens, il est pris tel quel.
  return referentialFor(lu)?.trade === lu ? lu : null;
}

/** §52 : les métiers des lots d'un devis à plusieurs lots qui ont un tiroir et ne sont pas celui donné à la lecture. */
export function metiersDesLots(lecture: LectureDevis, tradeDonne: string): string[] {
  if (lecture.lots.length < 2) return [];
  const donne = referentialFor(tradeDonne)?.trade ?? tradeIdOf(tradeDonne.split(",")[0] ?? "");
  if (donne === "general") return [];
  return [...new Set(lecture.lots.map((l) => tradeIdOf(l.metier)))].filter((m) => m !== donne && referentialFor(m)?.trade === m);
}

