import { debutDuJourAParis, debutDuMoisAParis, jourAParis, libellePeriodeIa } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";

/**
 * LE COÛT DE L'IA, UNE SEULE SOURCE DE VÉRITÉ (audit du 18 décembre 2026, paquet 4 : « 0,41 € aujourd'hui » sur une page de
 * l'admin, « 0 € ce mois » sur une autre). RÈGLE CHANGÉE : avant, chaque écran faisait son calcul (le mois et le jour en
 * UTC dans Pilotage, à Paris dans la vue d'ensemble, un taux de change de repli à 0,92 dans les droits, des dollars pour
 * les comptes gratuits, un arrondi à l'euro qui effaçait les centimes) → tout coût IA vient d'ici : les appels enregistrés
 * (`ai_execution.costMicroUsd`), un seul taux (`AI_USD_TO_EUR`), les périodes lues à Paris (jour depuis minuit, mois depuis
 * le 1er), et la période dite en clair avec le chiffre. La tableau de bord, Pilotage, la veille du budget du jour, les
 * plafonds des abonnés et leur barre « Analyses IA du mois » lisent ce même calcul.
 */
export class CoutsIa {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usdToEur: number,
  ) {}

  /** Des micro-dollars enregistrés, en euros. */
  eur(micro: bigint | number | null | undefined): number {
    return (Number(micro ?? 0) / 1_000_000) * this.usdToEur;
  }

  /** Le coût en euros des appels entre `de` (compris) et `a` (exclu), pour une entreprise ou pour tout Mobiiz. */
  async total(de: Date, a?: Date, companyId?: string): Promise<number> {
    const agg = await this.prisma.aiExecution.aggregate({
      where: { createdAt: { gte: de, ...(a ? { lt: a } : {}) }, ...(companyId ? { companyId } : {}) },
      _sum: { costMicroUsd: true },
    });
    return this.eur(agg._sum.costMicroUsd);
  }

  /** Les deux périodes de l'admin, lues à Paris, avec leur libellé. */
  periodes(maintenant: Date): { jour: { de: Date; libelle: string }; mois: { de: Date; libelle: string } } {
    return {
      jour: { de: debutDuJourAParis(maintenant), libelle: libellePeriodeIa("jour", maintenant) },
      mois: { de: debutDuMoisAParis(maintenant), libelle: libellePeriodeIa("mois", maintenant) },
    };
  }

  /** Aujourd'hui et ce mois, en euros, avec leur libellé (tout Mobiiz). */
  async jourEtMois(maintenant: Date): Promise<{ jour: { eur: number; libelle: string }; mois: { eur: number; libelle: string } }> {
    const p = this.periodes(maintenant);
    const [jour, mois] = await Promise.all([this.total(p.jour.de), this.total(p.mois.de)]);
    return { jour: { eur: jour, libelle: p.jour.libelle }, mois: { eur: mois, libelle: p.mois.libelle } };
  }

  /** Le coût par entreprise depuis `de`. */
  async parEntreprise(de: Date): Promise<{ companyId: string; eur: number; usd: number }[]> {
    const g = await this.prisma.aiExecution.groupBy({ by: ["companyId"], where: { createdAt: { gte: de } }, _sum: { costMicroUsd: true } });
    return g.map((x) => ({ companyId: x.companyId, eur: this.eur(x._sum.costMicroUsd), usd: Number(x._sum.costMicroUsd ?? 0) / 1_000_000 }));
  }

  /** Les `n` derniers jours (à Paris), du plus ancien à aujourd'hui : euros et jetons. */
  async parJour(n: number, maintenant: Date): Promise<{ jour: string; euros: number; jetons: number }[]> {
    const jours = Array.from({ length: n }, (_, i) => jourAParis(new Date(maintenant.getTime() - (n - 1 - i) * 86_400_000)));
    const execs = await this.prisma.aiExecution.findMany({
      where: { createdAt: { gte: debutDuJourAParis(new Date(`${jours[0]}T12:00:00Z`)) } },
      select: { createdAt: true, inputTokens: true, outputTokens: true, cacheReadTokens: true, costMicroUsd: true },
    });
    return jours.map((j) => {
      const du = execs.filter((x) => jourAParis(x.createdAt) === j);
      return {
        jour: j,
        jetons: du.reduce((s, x) => s + x.inputTokens + x.outputTokens + x.cacheReadTokens, 0),
        euros: Math.round(du.reduce((s, x) => s + this.eur(x.costMicroUsd), 0) * 100) / 100,
      };
    });
  }
}
