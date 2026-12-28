import type { ChantierDeLIa } from "../../ai-usage/index.js";
import { type CauseIaIndisponible, CONSIGNE_CONVERSATION, PRICE_TABLES, computeAiCost, type AiUsage, type Referential, type VueDeFiche } from "@baticlair/domain";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { BudgetInterpretation } from "./interpretation.service.js";
import type { DroitsDeLaConversation } from "./droits-de-la-conversation.js";

export const TACHE_CONVERSATION = "conversation";
export const ETIQUETTE_CONVERSATION = `${CONSIGNE_CONVERSATION.id}-v${CONSIGNE_CONVERSATION.version}`;

/** Ce qu'une réplique du cerveau a coûté et donné. */
export interface Replique {
  usage: AiUsage;
  status: "success" | "timeout" | "provider_error" | "refused" | "invalid_output";
  durationMs: number;
  /** Le premier mot, en millisecondes (la vitesse que l'artisan ressent). */
  premierMs: number | null;
  model: string;
  /** Le motif du fournisseur quand il refuse (le crédit vide se lit là). */
  motif?: string;
}

/** Le port : un grand modèle qui répond au fil de l'eau (Claude, GPT, ou le double des tests). */
export interface ModeleConversation {
  readonly provider: string;
  readonly model: string;
  repondre(entree: { systeme: string; message: string; phrase: string; echeanceMs?: number; /** Pour le double des tests seulement. */ contexte?: { ref: Referential; vue: VueDeFiche } }, surTexte: (morceau: string) => void): Promise<Replique>;
}

/**
 * LE CERVEAU DE LA CONVERSATION (Greg, 27 décembre 2026). RÈGLE CHANGÉE : avant, jusqu'à six allers-retours d'outils par phrase,
 * puis une phrase récrite par le code → un seul appel, lu au fil de l'eau : il parle, puis il remplit. Le budget du jour, les
 * droits du compte et l'interrupteur de l'admin restent ceux de l'assistant (`DroitsDeLaConversation`).
 */
export class ConversationIa {
  constructor(
    private readonly modele: ModeleConversation | null,
    private readonly droits: Pick<DroitsDeLaConversation, "pourquoiPas">,
    private readonly budget: BudgetInterpretation | null = null,
    private readonly journal: (e: { provider: string; model: string; status: string; microUsd: number | null; premierMs: number | null; durationMs: number }) => void = () => undefined,
  ) {}

  get nom(): string | null {
    return this.modele?.model ?? null;
  }
  get actif(): boolean {
    return !!this.modele;
  }

  /** Pourquoi il ne répondra pas, dit AVANT de traiter ; `null` : il répond. */
  async pourquoiPas(qui: { companyId: string; userId: string | null; /** Le chantier dont on parle ; rien : il commence. */ chantier?: ChantierDeLIa }): Promise<CauseIaIndisponible | null> {
    return this.modele ? this.droits.pourquoiPas(qui) : "panne";
  }

  async repondre(qui: { companyId: string; userId: string | null }, entree: Parameters<ModeleConversation["repondre"]>[0], surTexte: (morceau: string) => void): Promise<(Replique & { microUsd: number | null }) | null> {
    if (!this.modele) return null;
    let r: Replique | null = null;
    try {
      r = await this.modele.repondre(entree, surTexte);
    } catch (error) {
      console.error("conversation : le modèle n'a pas répondu", error instanceof Error ? error.message : error);
    }
    let microUsd: number | null = null;
    try {
      if (r) microUsd = computeAiCost(r.model, r.usage, PRICE_TABLES[PRICE_TABLES.length - 1]!).totalMicroUsd;
    } catch {
      microUsd = null;
    }
    const attempt: ReadAttempt<unknown> | null = r ? { provider: this.modele.provider, model: r.model, usage: r.usage, status: r.status, output: r.status === "success" ? {} : null, errorCode: r.status === "success" ? null : (r.motif ?? r.status), durationMs: r.durationMs } as ReadAttempt<unknown> : null;
    if (this.budget) await this.budget.enregistrer({ ...qui, attempt, provider: this.modele.provider, tache: { nom: TACHE_CONVERSATION, prompt: CONSIGNE_CONVERSATION } }).catch(() => undefined);
    this.journal({ provider: this.modele.provider, model: r?.model ?? this.modele.model, status: r?.status ?? "error", microUsd, premierMs: r?.premierMs ?? null, durationMs: r?.durationMs ?? 0 });
    return r ? { ...r, microUsd } : null;
  }
}
