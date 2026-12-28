import type { CauseIaIndisponible } from "@baticlair/domain";
import { creditIa } from "../../../platform/ai/credit-ia.js";
import type { ChantierDeLIa } from "../../ai-usage/index.js";
import type { BudgetInterpretation } from "./interpretation.service.js";

type Qui = { companyId: string; userId: string | null; /** Le chantier dont on parle ; rien : il commence. */ chantier?: ChantierDeLIa };

/**
 * LES DROITS DE LA CONVERSATION : pourquoi l'IA ne répondra pas, dit AVANT de traiter (Greg, 13 décembre 2026) ; `null` quand elle
 * peut répondre. RÈGLE CHANGÉE (27 décembre 2026) : avant, cette réponse vivait dans l'ancien cerveau à outils (`CerveauService`),
 * supprimé avec ses routes → elle est seule ici, lue par `ConversationIa`.
 */
export class DroitsDeLaConversation {
  constructor(
    private readonly budget: Pick<BudgetInterpretation, "autorise"> | null = null,
    private readonly droit: (qui: Qui) => Promise<boolean> = async () => true,
    /** Le refus vient-il d'un e-mail pas encore confirmé ? On le dit alors, jamais « tes analyses du mois ». */
    private readonly emailAConfirmer: (qui: Qui) => Promise<boolean> = async () => false,
    private readonly allumee: () => Promise<boolean> = async () => true,
    /** Un compte gratuit a-t-il déjà commencé tous ses chantiers offerts ? */
    private readonly offertesPrises: (qui: Qui) => Promise<boolean> = async () => false,
  ) {}

  async pourquoiPas(qui: Qui): Promise<CauseIaIndisponible | null> {
    // Coupée dans l'admin : ce n'est pas le compte de l'artisan qui est en cause (avant : « tu as utilisé toutes tes analyses »).
    if (!(await this.allumee().catch(() => true))) return "panne";
    if (await creditIa.epuise()) return "credit";
    if (this.budget && !(await this.budget.autorise().catch(() => false))) return "budget";
    if (!(await this.droit(qui).catch(() => false))) return (await this.emailAConfirmer(qui)) ? "email" : (await this.offertesPrises(qui).catch(() => false)) ? "offertes" : "compte";
    return null;
  }
}
