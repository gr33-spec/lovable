import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound } from "../../../platform/errors/domain-error.js";
import type { AbonnementService } from "../../abonnement/index.js";

/**
 * LES GESTES DE TEST DE L'ADMIN (site de test seulement) : l'abonnement de l'admin (échec de paiement) et la
 * purge des faux négoces des recettes. L'ancien « jeu de démonstration » de la commande du mois (faux artisans, clôture,
 * réponses, résultats) est supprimé depuis le 30 novembre 2026, avec la commande du mois.
 */
export class DemoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly abonnement: Pick<AbonnementService, "simulerEchec">,
  ) {}

  /** « Simuler un échec de paiement » : sur l'entreprise de l'admin lui-même. */
  async simulerEchec(userId: string, maintenant = new Date()) {
    await this.abonnement.simulerEchec(await this.entrepriseDe(userId), maintenant);
    return { fait: true };
  }

  /**
   * Les faux négoces des recettes en ligne (adresses de test Resend `…@resend.dev`, Greg, 25 octobre 2026 : « purge les
   * faux négoces des recettes précédentes en gardant seulement ceux du mode démo »). Ceux de la démo (`@demo.mobiiz.fr`)
   * restent ; un vrai négoce n'a jamais une adresse `@resend.dev`.
   */
  async purgerRecettes() {
    const recette = { endsWith: "@resend.dev", mode: "insensitive" as const };
    const negoces = await this.prisma.negoce.deleteMany({ where: { email: recette } });
    const comptes = await this.prisma.compteNegoce.deleteMany({ where: { email: recette } });
    return { negoces: negoces.count, comptesNegoce: comptes.count };
  }

  private async entrepriseDe(userId: string): Promise<string> {
    const m = await this.prisma.membership.findFirst({ where: { userId, role: "owner" }, select: { companyId: true } });
    if (!m) throw notFound("Company");
    return m.companyId;
  }
}
