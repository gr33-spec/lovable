import { DomainError } from "../../../platform/errors/domain-error.js";
import type { AnalysisKind, AnalysisRecord, AnalysisRepository, ChantiersCommences } from "./analysis.repository.js";
import { currentMonth } from "./usage-month.js";

export const PHRASE_GROS_DEVIS_SANS_CREDIT = "Ce devis fait plus de 150 lignes : il compte pour 2 analyses, et il ne t'en reste qu'une. Note ta liste à la main, c'est gratuit, ou passe à la formule au-dessus.";

export interface BeginAnalysis {
  companyId: string;
  userId: string | null;
  projectId: string;
  documentId: string;
  kind: AnalysisKind;
  /** Combien d'analyses ce document compte (Greg, 30 octobre 2026, décision 3) : 2 au-delà de 150 lignes ; 1 par défaut. */
  poids?: 1 | 2;
}

export type BeginResult =
  /** L'analyse peut démarrer (ou reprendre après un échec) : appeler l'IA. */
  | { status: "go"; analysis: AnalysisRecord }
  /** Déjà réussie : le résultat est en base, AUCUN appel IA ni décompte. */
  | { status: "already_done"; analysis: AnalysisRecord };

/**
 * Compteur des paliers d'abonnement (analyses de documents par mois).
 *
 * Règles de décompte :
 * - 1 analyse = 1 document (devis client ou fournisseur) analysé avec succès ;
 * - les relances, modèles de secours et appels de comparaison ne comptent pas en plus ;
 * - un échec ne compte pas ;
 * - un document déjà analysé n'est jamais décompté une seconde fois ;
 * - des devis fournisseurs lus ensemble (« Lire et comparer ») comptent pour
 *   une seule analyse, quel que soit leur nombre.
 *
 * COMPTE GRATUIT (RÈGLE CHANGÉE, Greg, 28 décembre 2026) : avant, chaque document comptait, et la 3e analyse prise, l'IA s'arrêtait au
 * milieu du chantier → une analyse offerte = un CHANTIER COMMENCÉ. Un chantier commencé va jusqu'au bout (questions, photos, devis,
 * corrections) ; seul le démarrage du suivant est refusé (`ChantierDeLIa`).
 *
 * Le plafond est vérifié AVANT tout appel IA : au-delà du palier, rien
 * n'est dépensé.
 */
/** Le chantier pour lequel l'IA est demandée : son projet, ou son quantitatif ; rien : un chantier qui commence. */
export type ChantierDeLIa = { projetId?: string | null | undefined; quantitatifId?: string | null | undefined };

export class AnalysisMeter {
  constructor(
    private readonly analyses: AnalysisRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * En GRATUIT, 3 analyses offertes en tout (`ANALYSES_OFFERTES`) ; branché par le module des droits. Rend la limite et la phrase du paywall, ou null (payant, essai, zone offerte : illimité).
   */
  private limiteGratuite: (companyId: string) => Promise<{ limite: number; phrase: string } | null> = async () => null;
  brancherLimiteGratuite(f: (companyId: string) => Promise<{ limite: number; phrase: string } | null>): void {
    this.limiteGratuite = f;
  }

  /** Le plafond caché d'un abonné (Greg, 15 novembre 2026), branché par le module des droits : refuse avant tout appel. */
  private plafondPermis: (companyId: string) => Promise<void> = async () => undefined;
  brancherPlafond(f: (companyId: string) => Promise<void>): void {
    this.plafondPermis = f;
  }
  /** Les chantiers commencés avec l'IA, et si celui-ci en est un. */
  chantiersCommences(companyId: string): Promise<ChantiersCommences> {
    return this.analyses.chantiersCommences(companyId);
  }
  async commence(companyId: string, projetId: string | null | undefined): Promise<boolean> {
    return !!projetId && (await this.analyses.chantiersCommences(companyId)).projets.has(projetId);
  }
  /** Le scan d'une liste : refusé (rien n'est dépensé) quand les analyses offertes sont prises ou le plafond atteint. */
  private scanPermis: (companyId: string, nouveau: boolean) => Promise<void> = async () => undefined;
  brancherScan(f: (companyId: string, nouveau: boolean) => Promise<void>): void {
    this.scanPermis = f;
  }
  async verifierScan(companyId: string, userId: string | null = null, projetId: string | null = null): Promise<void> {
    const nouveau = !(await this.commence(companyId, projetId));
    await this.emailPermis(userId, companyId, nouveau);
    return this.scanPermis(companyId, nouveau);
  }
  /** Métier pas encore ouvert (Greg, 11 décembre 2026) : devis, photo et voix refusés avant tout appel ; branché par les droits. */
  private metierPermis: (companyId: string) => Promise<void> = async () => undefined;
  brancherMetier(f: (companyId: string) => Promise<void>): void {
    this.metierPermis = f;
  }
  verifierMetier(companyId: string): Promise<void> {
    return this.metierPermis(companyId);
  }
  /** Les métiers que cette entreprise voit (`MetiersDuCompte`), branché par les droits ; sans branchement, la couverture. */
  private visibles: (companyId: string) => Promise<readonly string[]> = async () => ["roofing"];
  brancherMetiersVisibles(f: (companyId: string) => Promise<readonly string[]>): void {
    this.visibles = f;
  }
  metiersVisibles(companyId: string): Promise<readonly string[]> {
    return this.visibles(companyId);
  }
  /** Le métier du compte a-t-il l'IA et les calculs (couvreur, ou métier ouvert par l'admin) ? Jamais bloquant. */
  metierOuvert(companyId: string): Promise<boolean> {
    return this.metierPermis(companyId).then(
      () => true,
      () => false,
    );
  }
  /** Garde-fou : ce qu'un compte sans e-mail confirmé peut encore analyser (Greg, 27 décembre 2026) ; branché par le module des droits. */
  private emailPermis: (userId: string | null, companyId: string, nouveau: boolean) => Promise<void> = async () => undefined;
  brancherEmail(f: (userId: string | null, companyId: string, nouveau: boolean) => Promise<void>): void {
    this.emailPermis = f;
  }
  /** Est-ce l'e-mail pas encore confirmé qui arrête ce compte (et non ses analyses offertes, déjà prises) ? */
  emailAConfirmer(userId: string | null, companyId: string, nouveau = true): Promise<boolean> {
    return this.emailPermis(userId, companyId, nouveau).then(() => false, (e: unknown) => ((e as { details?: { reason?: string } })?.details?.reason) === "email_non_verifie");
  }
  /**
   * L'assistant connecté peut-il appeler le modèle pour ce compte ? Non quand les analyses offertes sont prises, le plafond
   * de l'abonné atteint ou l'e-mail pas vérifié : le code seul répond alors, sans rien dépenser. Jamais bloquant.
   */
  private droitIa: (companyId: string, userId: string | null, chantier: ChantierDeLIa) => Promise<boolean> = async () => true;
  brancherDroitIa(f: (companyId: string, userId: string | null, chantier: ChantierDeLIa) => Promise<boolean>): void {
    this.droitIa = f;
  }
  /** `chantier` : celui dont on parle ; sans lui (ou s'il n'a jamais eu l'IA), un chantier commence et compte dans les analyses offertes. */
  iaPermise(companyId: string, userId: string | null, chantier: ChantierDeLIa = {}): Promise<boolean> {
    return this.droitIa(companyId, userId, chantier).catch(() => false);
  }

  async begin(input: BeginAnalysis): Promise<BeginResult> {
    const existing = await this.analyses.findByDocument(input.companyId, input.documentId);
    if (existing?.status === "completed") return { status: "already_done", analysis: existing };

    const month = currentMonth(this.now());
    await this.metierPermis(input.companyId);
    // Un devis de plus sur un chantier commencé ne compte pas : ni un, ni deux.
    const commence = await this.commence(input.companyId, input.projectId);
    await this.emailPermis(input.userId, input.companyId, !commence);
    await this.plafondPermis(input.companyId);
    const gratuit = await this.limiteGratuite(input.companyId);
    const poids = commence ? 1 : (input.poids ?? 1);
    const limit = await this.analyses.monthlyLimit(input.companyId);
    // Le décompte et la création se font d'un bloc, sous verrou, en comptant les lectures EN COURS (audit du 27 novembre 2026) :
    // avant, seules les lectures terminées comptaient, et dix lectures lancées ensemble passaient toutes sous la limite gratuite.
    const analysis = await this.analyses.reserver(
      { companyId: input.companyId, userId: input.userId, projectId: input.projectId, documentId: input.documentId, kind: input.kind, poids },
      existing,
      month,
      (prises) => {
        if (gratuit && !prises.chantiers.projets.has(input.projectId)) {
          const used = prises.chantiers.total;
          if (used >= gratuit.limite) throw new DomainError("abonnement_requis", "Free plan reading limit reached", { action: "lecture", refus: "lectures", phrase: gratuit.phrase });
          // Un gros devis (2 analyses) quand il n'en reste qu'une : rien n'est dépensé, la phrase le dit.
          if (used + poids > gratuit.limite) throw new DomainError("abonnement_requis", "Not enough readings left for a large quote", { action: "lecture", refus: "lectures", phrase: PHRASE_GROS_DEVIS_SANS_CREDIT });
        }
        if (limit !== null && prises.mois >= limit) throw new DomainError("analysis_quota_reached", "Monthly analysis limit reached", { limit, used: prises.mois, month });
      },
    );
    return { status: "go", analysis };
  }

  /**
   * La jauge (Greg, 30 octobre 2026, « évolution stratégique », point 8 : « des jauges d'utilisation ») : ce qui reste des
   * lectures offertes, dit AVANT le dépôt, avec les règles en vigueur et le même décompte que `begin` ; null quand rien
   * n'est limité (abonné, chantier déjà commencé). Ne change aucun droit.
   */
  async jauge(companyId: string, projetId: string | null = null): Promise<{ limite: number; utilisees: number; restantes: number; parMois: boolean } | null> {
    const gratuit = await this.limiteGratuite(companyId);
    if (!gratuit) return null;
    const c = await this.analyses.chantiersCommences(companyId);
    if (projetId && c.projets.has(projetId)) return null;
    return { limite: gratuit.limite, utilisees: c.total, restantes: Math.max(0, gratuit.limite - c.total), parMois: false };
  }

  complete(analysisId: string, options: { billable?: boolean } = {}): Promise<AnalysisRecord> {
    const at = this.now();
    return this.analyses.complete(analysisId, currentMonth(at), at, options.billable ?? true);
  }

  /** Le lot de devis lus ensemble compte pour une analyse : on la porte sur l'une d'elles. */
  markBillable(analysisId: string): Promise<void> {
    return this.analyses.markBillable(analysisId);
  }

  /** Mesures de la lecture d'un document (blocs, lignes, écarts, tokens, coût, durée). */
  recordReading(analysisId: string, stats: object): Promise<void> {
    return this.analyses.saveReadingStats(analysisId, stats);
  }

  /** L'analyse d'un document, telle qu'elle est (en cours, réussie, échouée), ou null. */
  current(companyId: string, documentId: string): Promise<AnalysisRecord | null> {
    return this.analyses.findByDocument(companyId, documentId);
  }

  fail(analysisId: string): Promise<AnalysisRecord> {
    return this.analyses.fail(analysisId, this.now());
  }
}
