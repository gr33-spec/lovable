import { debutDuJourAParis, jourAParis } from "@baticlair/domain";
import { CoutsIa } from "../couts-ia/couts-ia.js";
import type { Alerter } from "../alerts/alerter.js";
import type { PrismaService } from "../database/prisma.service.js";

const CLE = "budget_ia_alertes";
const CACHE_MS = 30_000;
/**
 * Coût probable d'un appel jamais encore fait, en euros (prudent, au-dessus des mesures) : une lecture de devis moyen
 * ≈ 0,26 $ (`docs/quantitatif-ia-mesures.md`, passe 9), un repérage ou une phrase ≈ 1 à 2 centimes.
 */
export const ESTIMATION_PAR_DEFAUT_EUR: Readonly<Record<string, number>> = { lecture_devis: 0.3, lecture_liste: 0.15, autre: 0.03 };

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
    /** Le budget du jour en euros : un nombre, ou la lecture du réglage de l'admin (`ReglagePlafondsIa.budgetJour`). */
    private readonly budget: number | (() => Promise<number>),
    private readonly usdToEur: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Le budget en service (réglé dans l'admin, sinon `BUDGET_IA_JOUR`). */
  async budgetEur(): Promise<number> {
    return typeof this.budget === "number" ? this.budget : this.budget();
  }

  /** Les euros dépensés depuis minuit (Paris). */
  async depenseDuJour(): Promise<number> {
    const t = this.now().getTime();
    if (this.cache && t - this.cache.le < CACHE_MS) return this.cache.eur;
    // La source unique du coût IA (`CoutsIa`) : le même « aujourd'hui » que l'admin.
    const eur = await new CoutsIa(this.prisma, this.usdToEur).total(debutDuJourAParis(this.now()));
    this.cache = { le: t, eur };
    return eur;
  }

  /**
   * L'IA peut-elle encore servir aujourd'hui ? Prévient Greg à 80 % puis au dépassement (une fois chacune par jour).
   * LE COÛT SE VÉRIFIE AVANT L'APPEL (Greg, 12 décembre 2026 : « arrête-toi avant de dépasser, pas après ») : avec une
   * tâche, son coût probable (`estimation`) s'ajoute à la dépense du jour ; l'appel n'est permis que si le total tient
   * dans le budget. Avant : seule la dépense déjà faite comptait, et le dernier appel pouvait faire déborder.
   */
  async autorise(tache?: string): Promise<boolean> {
    const [eur, budget] = await Promise.all([this.depenseDuJour(), this.budgetEur()]);
    await this.prevenir(eur, budget).catch(() => undefined);
    if (eur >= budget) return false;
    return tache ? eur + (await this.estimation(tache)) <= budget : true;
  }

  /**
   * Le coût probable d'un appel de cette tâche, en euros : le plus cher de ses 5 derniers appels (le prix d'un même
   * travail bouge peu), sinon une valeur prudente (`ESTIMATION_PAR_DEFAUT_EUR`).
   */
  async estimation(tache: string): Promise<number> {
    const derniers = await this.prisma.aiExecution.findMany({ where: { task: tache, costMicroUsd: { gt: 0 } }, orderBy: { createdAt: "desc" }, take: 5, select: { costMicroUsd: true } });
    if (derniers.length === 0) return ESTIMATION_PAR_DEFAUT_EUR[tache] ?? ESTIMATION_PAR_DEFAUT_EUR.autre!;
    const max = Math.max(...derniers.map((d) => Number(d.costMicroUsd)));
    return new CoutsIa(this.prisma, this.usdToEur).eur(max);
  }

  /** Après un appel : la dépense a bougé, la prochaine lecture repart de la base. */
  oublier(): void {
    this.cache = null;
  }

  private async prevenir(eur: number, budget: number): Promise<void> {
    if (!this.alerter || budget <= 0) return;
    const palier = eur >= budget ? "depasse" : eur >= budget * 0.8 ? "quatre_vingts" : null;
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
        ? `Budget IA du jour atteint : ${euros(eur)} dépensés sur ${euros(budget)}. L'assistant répond sans l'IA jusqu'à minuit (heure de Paris), avec le filet habituel.`
        : `80 % du budget IA du jour : ${euros(eur)} dépensés sur ${euros(budget)}.`,
    );
  }
}
