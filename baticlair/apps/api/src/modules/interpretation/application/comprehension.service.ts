import {
  COMPREHENSION_PROMPT,
  PRICE_TABLES,
  comprehensionDuModele,
  comprendreEnCode,
  computeAiCost,
  validerModifications,
  type Comprehension,
  type ComprehensionWire,
  type Referential,
  type VueDeFiche,
} from "@baticlair/domain";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { BudgetInterpretation } from "./interpretation.service.js";

export const TACHE_COMPREHENSION = "comprehension_fiche";
export const ETIQUETTE_COMPREHENSION = `${COMPREHENSION_PROMPT.id}-v${COMPREHENSION_PROMPT.version}`;

/** Le port : traduire une phrase de l'artisan en modifications de la fiche chantier (l'IA, ou son double de test). */
export interface Comprehenseur {
  readonly provider: string;
  comprendre(vue: VueDeFiche, phrase: string): Promise<ReadAttempt<ComprehensionWire>>;
}

export interface ResultatComprehension {
  /** Le modèle a-t-il été consulté et a-t-il rendu quelque chose d'utile ? (false : le code seul a lu la phrase.) */
  ia: boolean;
  comprehension: Comprehension;
}

/**
 * LA FICHE CHANTIER, COMPRISE PAR L'IA (Greg, 29 novembre 2026) : la phrase part au modèle avec la fiche ; ce qu'il rend est
 * relu par le code (`validerModifications`). Éteint, au-delà du budget du jour, sans droit (analyses offertes prises, plafond
 * de l'abonné), en panne, ou quand le modèle ne rend rien de valide : le lecteur en code (`comprendreEnCode`) répond seul.
 */
export class ComprehensionService {
  constructor(
    private readonly comprehenseur: Comprehenseur | null,
    private readonly journal: (e: { provider: string; model: string; status: string; microUsd: number | null; modifications: number; refusees: number }) => void = () => undefined,
    private readonly budget: BudgetInterpretation | null = null,
    private readonly droit: (qui: { companyId: string; userId: string | null }) => Promise<boolean> = async () => true,
  ) {}

  get actif(): boolean {
    return !!this.comprehenseur;
  }

  async comprendre(ref: Referential, vue: VueDeFiche, phrase: string, qui: { companyId: string; userId: string | null }): Promise<ResultatComprehension> {
    const code = (): ResultatComprehension => ({ ia: false, comprehension: comprendreEnCode(ref, vue, phrase) });
    if (!this.comprehenseur) return code();
    if (this.budget && !(await this.budget.autorise().catch(() => false))) return code();
    if (!(await this.droit(qui).catch(() => false))) return code();
    const r = await this.comprehenseur.comprendre(vue, phrase).catch(() => null);
    let microUsd: number | null = null;
    try {
      if (r) microUsd = computeAiCost(r.model, r.usage, PRICE_TABLES[PRICE_TABLES.length - 1]!).totalMicroUsd;
    } catch {
      microUsd = null;
    }
    if (this.budget) await this.budget.enregistrer({ ...qui, attempt: r, provider: this.comprehenseur.provider }).catch(() => undefined);
    if (!r || r.status !== "success" || !r.output) {
      this.journal({ provider: this.comprehenseur.provider, model: r?.model ?? "?", status: r?.status ?? "error", microUsd, modifications: 0, refusees: 0 });
      return code();
    }
    const c = comprehensionDuModele(r.output);
    const { valides, refusees } = validerModifications(ref, vue, c.modifications);
    this.journal({ provider: this.comprehenseur.provider, model: r.model, status: r.status, microUsd, modifications: valides.length, refusees: refusees.length });
    // Le modèle n'a rien rendu de valide ni de question : le code relit la phrase (jamais une réponse vide à l'artisan).
    if (valides.length === 0 && !c.doute) return code();
    return { ia: true, comprehension: { modifications: valides, doute: c.doute } };
  }
}
