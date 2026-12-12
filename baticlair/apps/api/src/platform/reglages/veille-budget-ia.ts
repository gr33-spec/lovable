import { debutDuJourAParis, jourAParis } from "@baticlair/domain";
import type { Alerter } from "../alerts/alerter.js";
import type { PrismaService } from "../database/prisma.service.js";

const CLE = "budget_ia_alertes";
const CACHE_MS = 30_000;

/**
 * LE BUDGET IA DU JOUR (Greg, 8 décembre 2026 : « 20 € par jour en production ; alerte e-mail à 80 % du budget du jour,
 * puis une autre s'il est dépassé ; dans ce cas, l'assistant passe en mode sans IA jusqu'au lendemain, avec le filet
 * habituel »). Le jour est celui de Paris (minuit à minuit). Toutes les dépenses IA du jour comptent, lecture des devis
 * comprise. Chaque alerte part une fois par jour (notée en base, `parametre_groupe`), à l'adresse des alertes de l'admin.
 */
export class VeilleBudgetIa {
  private cache: { le: number; eur: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerter: Pick<Alerter, "alert"> | null,
    private readonly budgetEur: number,
    private readonly usdToEur: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Les euros dépensés depuis minuit (Paris). */
  async depenseDuJour(): Promise<number> {
    const t = this.now().getTime();
    if (this.cache && t - this.cache.le < CACHE_MS) return this.cache.eur;
    const agg = await this.prisma.aiExecution.aggregate({ where: { createdAt: { gte: debutDuJourAParis(this.now()) } }, _sum: { costMicroUsd: true } });
    const eur = (Number(agg._sum.costMicroUsd ?? 0) / 1_000_000) * this.usdToEur;
    this.cache = { le: t, eur };
    return eur;
  }

  /** L'IA peut-elle encore servir aujourd'hui ? Prévient Greg à 80 % puis au dépassement (une fois chacune par jour). */
  async autorise(): Promise<boolean> {
    const eur = await this.depenseDuJour();
    await this.prevenir(eur).catch(() => undefined);
    return eur < this.budgetEur;
  }

  /** Après un appel : la dépense a bougé, la prochaine lecture repart de la base. */
  oublier(): void {
    this.cache = null;
  }

  private async prevenir(eur: number): Promise<void> {
    if (!this.alerter || this.budgetEur <= 0) return;
    const palier = eur >= this.budgetEur ? "depasse" : eur >= this.budgetEur * 0.8 ? "quatre_vingts" : null;
    if (!palier) return;
    const jour = jourAParis(this.now());
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } });
    const deja = (p?.valeur as { jour?: string; envoyes?: string[] } | null) ?? null;
    const envoyes = deja?.jour === jour ? (deja.envoyes ?? []) : [];
    if (envoyes.includes(palier)) return;
    const valeur = { jour, envoyes: [...envoyes, palier] };
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur }, update: { valeur } });
    const euros = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
    this.alerter.alert(
      "conso_ia",
      palier === "depasse"
        ? `Budget IA du jour atteint : ${euros(eur)} dépensés sur ${euros(this.budgetEur)}. L'assistant répond sans l'IA jusqu'à minuit (heure de Paris), avec le filet habituel.`
        : `80 % du budget IA du jour : ${euros(eur)} dépensés sur ${euros(this.budgetEur)}.`,
    );
  }
}
