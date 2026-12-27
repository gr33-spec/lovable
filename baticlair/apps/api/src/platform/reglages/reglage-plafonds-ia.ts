import { PLAFOND_IA_EUR_DEFAUT, type FormulePayante } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";

/** La clé des plafonds cachés (`{ pro, promax }`, en euros de consommation par mois d'abonnement et par abonné). */
export const CLE_PLAFONDS_IA = "ia:plafonds";

export type PlafondsIa = Record<FormulePayante, number>;

/** La clé du budget IA du jour (`{ eur }`), toutes dépenses confondues, réglé dans l'admin. */
export const CLE_BUDGET_IA_JOUR = "ia:budget_jour";

/** Le plafond du jour des comptes sans e-mail confirmé (`{ eur }`), réglé dans l'admin ; 2 € au départ : une vingtaine d'essais par jour. */
export const CLE_SANS_EMAIL_JOUR = "ia:sans_email_jour";
export const SANS_EMAIL_JOUR_EUR_DEFAUT = 2;

/**
 * LES PLAFONDS CACHÉS DES ABONNÉS, DANS L'ADMIN (Greg, 15 novembre 2026 : « Plafond IA caché par mois et par abonné, en
 * euros (pour commencer : environ 5 € pour Pro, 20 € pour Pro Max, réglables dans l'admin) »). Le choix vit en base
 * (`parametre_groupe`) et s'applique tout de suite, sans redéploiement ; tant que l'admin n'a rien réglé, 5 € et 20 €.
 * Jamais montré à un artisan : il ne lit qu'un message, le jour où il atteint son plafond.
 */
export class ReglagePlafondsIa {
  constructor(
    private readonly prisma: PrismaService,
    /** `BUDGET_IA_JOUR` (20 € par défaut) : la valeur tant que l'admin n'a rien réglé. */
    private readonly budgetJourDefaut = 20,
  ) {}

  /**
   * LE BUDGET IA DU JOUR, DANS L'ADMIN (audit du 18 décembre 2026, paquet 1, point 3 : « un budget global de 20 € par
   * jour, alerte à 80 %, réglable dans l'admin ; une seule source de vérité pour les plafonds »). Toutes les dépenses IA
   * du jour (Paris) comptent ; la veille (`VeilleBudgetIa`) et le tableau de bord le lisent ici. RÈGLE CHANGÉE : avant,
   * la variable `BUDGET_IA_JOUR` seule (redéploiement pour la changer), plus des plafonds cachés par tâche (2 $ et
   * 300 appels par jour pour l'assistant, la compréhension et le cerveau ; 1 $ et 500 appels depuis toujours pour
   * l'interprète), supprimés.
   */
  async budgetJour(): Promise<number> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_BUDGET_IA_JOUR } });
    const v = (p?.valeur as { eur?: unknown } | null)?.eur;
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : this.budgetJourDefaut;
  }

  async etatBudgetJour(): Promise<{ eur: number; source: "admin" | "defaut" }> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_BUDGET_IA_JOUR } });
    return { eur: await this.budgetJour(), source: p ? "admin" : "defaut" };
  }

  async reglerBudgetJour(eur: number): Promise<{ eur: number; source: "admin" }> {
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE_BUDGET_IA_JOUR }, create: { cle: CLE_BUDGET_IA_JOUR, valeur: { eur } }, update: { valeur: { eur } } });
    return { eur, source: "admin" };
  }

  /**
   * LE PLAFOND DU JOUR DES COMPTES SANS E-MAIL CONFIRMÉ (Greg, 27 décembre 2026 : « bas, modifiable dans l'admin ») : ce que tous ces
   * comptes réunis peuvent coûter en un jour. Compris dans le budget du jour, jamais en plus.
   */
  async sansEmailJour(): Promise<number> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_SANS_EMAIL_JOUR } });
    const v = (p?.valeur as { eur?: unknown } | null)?.eur;
    return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : SANS_EMAIL_JOUR_EUR_DEFAUT;
  }
  async etatSansEmailJour(): Promise<{ eur: number; source: "admin" | "defaut" }> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_SANS_EMAIL_JOUR } });
    return { eur: await this.sansEmailJour(), source: p ? "admin" : "defaut" };
  }
  async reglerSansEmailJour(eur: number): Promise<{ eur: number; source: "admin" }> {
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE_SANS_EMAIL_JOUR }, create: { cle: CLE_SANS_EMAIL_JOUR, valeur: { eur } }, update: { valeur: { eur } } });
    return { eur, source: "admin" };
  }

  private async choix(): Promise<Partial<Record<FormulePayante, unknown>> | null> {
    const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE_PLAFONDS_IA } });
    return (p?.valeur as Partial<Record<FormulePayante, unknown>> | null) ?? null;
  }

  /** Les plafonds en service ; jamais une erreur de lecture d'un réglage abîmé (la valeur de départ le remplace). */
  async plafonds(): Promise<PlafondsIa> {
    const v = (await this.choix()) ?? {};
    const ok = (x: unknown, defaut: number) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : defaut);
    return { pro: ok(v.pro, PLAFOND_IA_EUR_DEFAUT.pro), promax: ok(v.promax, PLAFOND_IA_EUR_DEFAUT.promax) };
  }

  /** Ce que montre la page Réglages : les plafonds en service et d'où ils viennent. */
  async etat(): Promise<PlafondsIa & { source: "admin" | "defaut" }> {
    return { ...(await this.plafonds()), source: (await this.choix()) === null ? "defaut" : "admin" };
  }

  async regler(p: PlafondsIa): Promise<PlafondsIa & { source: "admin" }> {
    await this.prisma.parametreGroupe.upsert({ where: { cle: CLE_PLAFONDS_IA }, create: { cle: CLE_PLAFONDS_IA, valeur: p }, update: { valeur: p } });
    return { ...p, source: "admin" };
  }
}
