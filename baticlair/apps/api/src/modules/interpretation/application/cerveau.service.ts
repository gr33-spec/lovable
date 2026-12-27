import { type CauseIaIndisponible, CERVEAU_PROMPT, PRICE_TABLES, computeAiCost, type AiUsage, type OUTILS_CERVEAU } from "@baticlair/domain";
import { creditIa } from "../../../platform/ai/credit-ia.js";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { BudgetInterpretation } from "./interpretation.service.js";

export const TACHE_CERVEAU = "cerveau";

/** Ce qu'un tour du modèle rend : sa réponse (texte), sa consommation, son issue. */
export interface TourDuModele {
  texte: string;
  usage: AiUsage;
  status: "success" | "timeout" | "provider_error" | "refused" | "invalid_output";
  appels: number;
  durationMs: number;
  model: string;
}

/** Le port : un modèle qui mène un tour avec des outils (en ligne, ou son double de test). */
export interface ModeleCerveau {
  readonly provider: string;
  readonly model: string;
  /**
   * `longue` (Greg, 12 décembre 2026, dictée zinc Z-Greg-1) : la première dictée d'un chantier, longue, a 75 secondes et dix
   * appels d'outils (avant : 25 secondes et six, comme un tour court ; au-delà, le code seul rangeait la dictée, très mal).
   */
  /** Le double de test seulement : il ne joue que les phrases qu'il connaît (les autres passent au code, sans trace). */
  peutRepondre?(phrase: string): boolean;
  tour(
    entree: { systeme: string; outils: typeof OUTILS_CERVEAU; message: string; phrase: string; cle?: string; longue?: boolean },
    executer: (nom: string, entree: unknown) => Promise<{ resultat: string; erreur: boolean }>,
  ): Promise<TourDuModele>;
}

/**
 * LE CERVEAU DE MOBIIZ (Greg, 29 novembre 2026) : « L'IA comprend, le moteur calcule, le code vérifie. » Allumé avec l'assistant
 * (`ASSISTANT_IA`), le modèle le plus capable (`AI_COMPREHENSION_MODEL`), dans le budget du jour et les droits du compte. Éteint,
 * au-delà du budget, sans droit, en panne ou sans réponse utile : `null`, et le code d'avant répond (jamais une réponse vide).
 */
export class CerveauService {
  constructor(
    private readonly modele: ModeleCerveau | null,
    private readonly journal: (e: { provider: string; model: string; status: string; microUsd: number | null; appels: number; durationMs: number }) => void = () => undefined,
    private readonly budget: BudgetInterpretation | null = null,
    private readonly droit: (qui: { companyId: string; userId: string | null; nouveau?: boolean }) => Promise<boolean> = async () => true,
    /** Le refus vient-il d'un e-mail pas encore confirmé ? On le dit alors, jamais « tes analyses du mois ». */
    private readonly emailAConfirmer: (qui: { companyId: string; userId: string | null }) => Promise<boolean> = async () => false,
    private readonly allumee: () => Promise<boolean> = async () => true,
  ) {}

  get actif(): boolean {
    return !!this.modele;
  }

  /** Un vrai modèle (pas le double des tests) : c'est lui que l'artisan attend, jamais remplacé en silence par le code. */
  get reel(): boolean {
    return !!this.modele && this.modele.provider !== "fake";
  }

  /** Pourquoi l'IA ne répondra pas, AVANT de traiter (Greg, 13 décembre 2026) ; null quand elle peut répondre. */
  async pourquoiPas(qui: { companyId: string; userId: string | null; nouveau?: boolean }): Promise<CauseIaIndisponible | null> {
    // Coupée dans l'admin : ce n'est pas le compte de l'artisan qui est en cause (avant : « tu as utilisé toutes tes analyses »).
    if (!(await this.allumee().catch(() => true))) return "panne";
    if (await creditIa.epuise()) return "credit";
    if (this.budget && !(await this.budget.autorise().catch(() => false))) return "budget";
    if (!(await this.droit(qui).catch(() => false))) return (await this.emailAConfirmer(qui)) ? "email" : "compte";
    return null;
  }

  /** Un tour du cerveau, ou `null` quand l'IA ne peut pas répondre (le code prend le relais). */
  async tour(
    qui: { companyId: string; userId: string | null },
    entree: { systeme: string; outils: typeof OUTILS_CERVEAU; message: string; phrase: string; cle?: string; longue?: boolean },
    executer: (nom: string, entree: unknown) => Promise<{ resultat: string; erreur: boolean }>,
  ): Promise<(TourDuModele & { microUsd: number | null }) | null> {
    if (!this.modele) return null;
    if (this.modele.peutRepondre && !this.modele.peutRepondre(entree.phrase)) return null;
    if (this.budget && !(await this.budget.autorise().catch(() => false))) return null;
    if (!(await this.droit(qui).catch(() => false))) return null;
    const r = await this.modele.tour(entree, executer).catch(() => null);
    let microUsd: number | null = null;
    try {
      if (r) microUsd = computeAiCost(r.model, r.usage, PRICE_TABLES[PRICE_TABLES.length - 1]!).totalMicroUsd;
    } catch {
      microUsd = null;
    }
    const attempt: ReadAttempt<unknown> | null = r ? { provider: this.modele.provider, model: r.model, usage: r.usage, status: r.status, output: r.status === "success" ? {} : null, errorCode: r.status === "success" ? null : r.status, durationMs: r.durationMs } : null;
    if (this.budget) await this.budget.enregistrer({ ...qui, attempt, provider: this.modele.provider }).catch(() => undefined);
    this.journal({ provider: this.modele.provider, model: r?.model ?? this.modele.model, status: r?.status ?? "error", microUsd, appels: r?.appels ?? 0, durationMs: r?.durationMs ?? 0 });
    if (!r || r.status !== "success") return null;
    return { ...r, microUsd };
  }
}

export const ETIQUETTE_CERVEAU = `${CERVEAU_PROMPT.id}-v${CERVEAU_PROMPT.version}`;
