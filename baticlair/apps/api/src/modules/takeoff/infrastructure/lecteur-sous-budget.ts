import type { LectureDevis } from "@baticlair/domain";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { VeilleBudgetIa } from "../../../platform/reglages/veille-budget-ia.js";
import type { LectureReader, LectureRequest } from "../application/lecture-reader.js";
import type { ListeReader, ListeRequest } from "../application/liste-reader.js";

type Veille = Pick<VeilleBudgetIa, "autorise" | "oublier">;

/** Un appel refusé AVANT de partir : il n'a rien coûté (aucun jeton), il se dit comme un refus « budget_ia_jour ». */
function refuse<T>(provider: string): ReadAttempt<T> {
  return { provider, model: "aucun", usage: { inputTokens: 0, outputTokens: 0 }, status: "refused", output: null, errorCode: "budget_ia_jour", durationMs: 0 };
}

/**
 * LA LECTURE DES DEVIS SOUS LE BUDGET DU JOUR (Greg, 12 décembre 2026 : « vérifie le coût AVANT chaque appel et
 * arrête-toi avant de dépasser, pas après »). Avant : la lecture et le repérage ne regardaient pas `BUDGET_IA_JOUR` ;
 * seul l'assistant s'arrêtait, et après coup. Maintenant chaque appel (repérage, lecture, scan de liste) demande d'abord
 * si son coût probable tient dans ce qui reste du jour ; sinon il ne part pas (refus « budget_ia_jour », zéro jeton).
 */
export class LecteurSousBudget implements LectureReader {
  constructor(
    private readonly lecteur: LectureReader,
    private readonly veille: Veille,
  ) {}

  get provider(): string {
    return this.lecteur.provider;
  }

  async lire(request: LectureRequest): Promise<ReadAttempt<LectureDevis> | null> {
    if (!(await this.veille.autorise("lecture_devis"))) return refuse(this.provider);
    try {
      return await this.lecteur.lire(request);
    } finally {
      this.veille.oublier();
    }
  }

  get reperer(): LectureReader["reperer"] {
    const reperer = this.lecteur.reperer?.bind(this.lecteur);
    if (!reperer) return undefined;
    return async (numberedText: string) => {
      if (!(await this.veille.autorise("reperage_metiers"))) return refuse(this.provider);
      try {
        return await reperer(numberedText);
      } finally {
        this.veille.oublier();
      }
    };
  }
}

export class ListeurSousBudget implements ListeReader {
  constructor(
    private readonly listeur: ListeReader,
    private readonly veille: Veille,
  ) {}

  get provider(): string {
    return this.listeur.provider;
  }

  async lire(request: ListeRequest) {
    if (!(await this.veille.autorise("lecture_liste"))) return refuse<never>(this.provider);
    try {
      return await this.listeur.lire(request);
    } finally {
      this.veille.oublier();
    }
  }
}
