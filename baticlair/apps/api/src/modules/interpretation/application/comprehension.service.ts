import {
  type CauseIaIndisponible,
  COMPREHENSION_PROMPT,
  PROMPT_DICTEE,
  avecLEpaisseurDite,
  raisonDuRefus,
  sansMatiereAjoutee,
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
import { creditIa } from "../../../platform/ai/credit-ia.js";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { BudgetInterpretation } from "./interpretation.service.js";

export const TACHE_COMPREHENSION = "comprehension_fiche";
/** La dictée remise au propre, comptée à part (Greg, 26 décembre 2026) ; avant, noyée dans la compréhension des phrases. */
export const TACHE_DICTEE = "dictee_au_propre";
export const ETIQUETTE_COMPREHENSION = `${COMPREHENSION_PROMPT.id}-v${COMPREHENSION_PROMPT.version}`;

/** Le port : traduire une phrase de l'artisan en modifications de la fiche chantier (l'IA, ou son double de test). */
export interface Comprehenseur {
  readonly provider: string;
  comprendre(vue: VueDeFiche, phrase: string): Promise<ReadAttempt<ComprehensionWire>>;
  /** La dictée remise au propre en mots du métier (Greg, 12 décembre 2026) ; absent : le code seul la remet au propre. */
  remettreAuPropre?(texte: string): Promise<ReadAttempt<{ texte: string }>>;
}

export const ETIQUETTE_DICTEE = `${PROMPT_DICTEE.id}-v${PROMPT_DICTEE.version}`;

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
    /** Le refus vient-il d'un e-mail pas encore confirmé ? On le dit alors, jamais « tes analyses du mois ». */
    private readonly emailAConfirmer: (qui: { companyId: string; userId: string | null }) => Promise<boolean> = async () => false,
  ) {}

  get actif(): boolean {
    return !!this.comprehenseur;
  }

  /** Un vrai modèle (pas le double des tests) : jamais remplacé en silence par le code (Greg, 13 décembre 2026). */
  get reel(): boolean {
    return !!this.comprehenseur && this.comprehenseur.provider !== "fake";
  }

  /** Pourquoi l'IA ne répondra pas, AVANT de traiter ; null quand elle peut répondre. */
  async pourquoiPas(qui: { companyId: string; userId: string | null }): Promise<CauseIaIndisponible | null> {
    if (await creditIa.epuise()) return "credit";
    if (this.budget && !(await this.budget.autorise().catch(() => false))) return "budget";
    if (!(await this.droit(qui).catch(() => false))) return (await this.emailAConfirmer(qui)) ? "email" : "compte";
    return null;
  }

  /**
   * LA DICTÉE AU PROPRE (Greg, 12 décembre 2026) : le texte dicté récrit par le modèle en mots du couvreur, relu par le code
   * (`raisonDuRefus` : aucun nombre qui ne soit dit). Null : éteint, hors budget, sans droit, en panne ou refusé ; le
   * code seul remet alors la dictée au propre.
   */
  async auPropre(texte: string, qui: { companyId: string; userId: string | null }): Promise<string | null> {
    if (!this.comprehenseur?.remettreAuPropre) return null;
    if (this.budget && !(await this.budget.autorise().catch(() => false))) return null;
    if (!(await this.droit(qui).catch(() => false))) return null;
    const r = await this.comprehenseur.remettreAuPropre(texte).catch(() => null);
    let microUsd: number | null = null;
    try {
      if (r) microUsd = computeAiCost(r.model, r.usage, PRICE_TABLES[PRICE_TABLES.length - 1]!).totalMicroUsd;
    } catch {
      microUsd = null;
    }
    if (this.budget) await this.budget.enregistrer({ ...qui, attempt: r, provider: this.comprehenseur.provider, tache: { nom: TACHE_DICTEE, prompt: PROMPT_DICTEE } }).catch(() => undefined);
    const propre = r?.status === "success" && r.output ? sansMatiereAjoutee(texte, avecLEpaisseurDite(texte, r.output.texte.trim())) : "";
    const refus = propre.length > 0 ? raisonDuRefus(texte, propre) : (r?.status ?? "error");
    const valide = refus === null;
    this.journal({ provider: this.comprehenseur.provider, model: r?.model ?? "?", status: valide ? "dictee_au_propre" : `dictee_refusee:${refus}`, microUsd, modifications: 0, refusees: valide ? 0 : 1 });
    return valide ? propre : null;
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
