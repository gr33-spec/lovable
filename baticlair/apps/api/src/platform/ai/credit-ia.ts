import type { Alerter } from "../alerts/alerter.js";
import type { PrismaService } from "../database/prisma.service.js";

const CLE = "ia:credit_epuise";
/** Un appel sur cinq minutes réessaie : le crédit rechargé, tout repart seul, sans redéploiement. */
export const CREDIT_REESSAI_MS = 5 * 60_000;
/** Une alerte par jour au plus tant que le crédit reste vide. */
const CREDIT_RAPPEL_MS = 24 * 3_600_000;
export const CODE_CREDIT_EPUISE = "credit_epuise";

/**
 * « Your credit balance is too low » (Anthropic, 400), « insufficient_quota », « exceeded your current quota » (OpenAI, 429) : le compte
 * chez le fournisseur est vide. Jamais une simple limite de débit (« rate_limit »), qui passe toute seule.
 */
export const estCreditEpuise = (motif: string | null | undefined): boolean => /credit[_ ]balance|credit_epuise|insufficient[_ ](?:quota|credit|funds)|exceeded your current quota|billing[_ ](?:error|hard[_ ]limit|not[_ ]active)|\b402\b/i.test(motif ?? "");

/**
 * LE CRÉDIT D'IA VIDE N'EST JAMAIS UNE PANNE POUR L'ARTISAN (Greg, 27 décembre 2026). RÈGLE CHANGÉE : avant, la conversation répondait
 * « Redis-le-moi, rien n'est perdu » à chaque phrase, sans fin, et aucune alerte ne partait (la cause du refus se perdait en route) ;
 * ailleurs, une tâche coupée le restait jusqu'au redémarrage, crédit rechargé ou non. Désormais, UN état pour toute l'IA : au premier
 * refus, l'admin est prévenu (e-mail et file des exceptions) ; pendant cinq minutes plus rien ne part, puis un appel réessaie.
 */
export class CreditIa {
  private prisma: PrismaService | null = null;
  private alerter: Pick<Alerter, "alert"> | null = null;
  private vu = new Map<string, number>();
  private lu = 0;
  now: () => number = () => Date.now();

  brancher(prisma: PrismaService, alerter: Pick<Alerter, "alert"> | null): void {
    this.prisma = prisma;
    this.alerter = alerter;
    this.vu.clear();
    this.lu = 0;
  }

  /** Le compte est-il vide, vu il y a moins de cinq minutes (par n'importe quelle copie du serveur) ? */
  async epuise(fournisseur = "anthropic"): Promise<boolean> {
    const t = this.now();
    if (this.prisma && t - this.lu > 15_000) {
      this.lu = t;
      const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } }).catch(() => null);
      for (const [f, e] of Object.entries((p?.valeur as Record<string, { le?: number }> | null) ?? {})) if (typeof e?.le === "number") this.vu.set(f, Math.max(this.vu.get(f) ?? 0, e.le));
    }
    return t - (this.vu.get(fournisseur) ?? 0) < CREDIT_REESSAI_MS;
  }

  /** Après chaque appel refusé : rend `true` si c'est le crédit. Jamais bloquant. */
  async noter(fournisseur: string, motif: string | null | undefined): Promise<boolean> {
    if (!estCreditEpuise(motif)) return false;
    const le = this.now();
    const deja = this.vu.get(fournisseur) ?? 0;
    this.vu.set(fournisseur, le);
    if (le - deja < 10_000 || !this.prisma) return true;
    try {
      const p = await this.prisma.parametreGroupe.findUnique({ where: { cle: CLE } });
      const valeur = { ...((p?.valeur as Record<string, { le: number; alerte: number }> | null) ?? {}) };
      const avant = valeur[fournisseur];
      const prevenir = !avant || le - avant.alerte > CREDIT_RAPPEL_MS;
      valeur[fournisseur] = { le, alerte: prevenir ? le : avant.alerte };
      await this.prisma.parametreGroupe.upsert({ where: { cle: CLE }, create: { cle: CLE, valeur }, update: { valeur } });
      if (prevenir) this.alerter?.alert("credit_ia", `Le crédit ${fournisseur === "openai" ? "OpenAI (la voix)" : "Anthropic (le cerveau et la lecture des devis)"} est épuisé. Les artisans lisent « Mobiiz est momentanément indisponible, réessaie plus tard. » Recharge le compte : tout repart seul en cinq minutes.`, { cle: `credit:${fournisseur}` });
    } catch (e) {
      console.error("crédit IA : l'état n'a pas pu être noté", e instanceof Error ? e.message : e);
    }
    return true;
  }

  /** Un appel réussi après un crédit vide : l'état s'efface, une prochaine panne préviendra de nouveau. */
  async revenu(fournisseur: string): Promise<void> {
    if (!this.vu.get(fournisseur)) return;
    this.vu.delete(fournisseur);
    try {
      const p = await this.prisma?.parametreGroupe.findUnique({ where: { cle: CLE } });
      if (!p) return;
      const valeur = { ...(p.valeur as Record<string, { le: number; alerte: number }>) };
      delete valeur[fournisseur];
      await this.prisma!.parametreGroupe.update({ where: { cle: CLE }, data: { valeur } });
    } catch {
      // l'état s'effacera de lui-même (cinq minutes)
    }
  }
}

/** Un seul pour tout le serveur, branché au démarrage (`EmailModule`) : les lecteurs d'IA n'ont ni base ni alertes. */
export const creditIa = new CreditIa();
