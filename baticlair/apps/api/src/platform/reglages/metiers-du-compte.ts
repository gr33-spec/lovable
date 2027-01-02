import { METIERS_OUVERTS_AU_LANCEMENT, Packs, catalogueVisible, departement as departementConnu, tradesVisibles, zoneDuCodePostal, type MetiersOuverts } from "@baticlair/domain";
import type { PrismaService } from "../database/prisma.service.js";
import type { ReglageMetiers } from "./reglage-metiers.js";
import type { ReglagePacks } from "./reglage-packs.js";

export interface MetiersVisibles {
  /** Un compte de test des packs : il voit tous les métiers. */
  test: boolean;
  /** Les métiers de l'inscription et du profil (`TRADES`). */
  trades: string[];
  /** Les métiers du catalogue et du groupé. */
  catalogue: MetiersOuverts;
}

/**
 * QUELS MÉTIERS CE COMPTE VOIT-IL ? (Greg, 25 décembre 2026). La seule réponse du serveur, pour l'inscription, le profil, le
 * catalogue, le groupé et le quantitatif. Fermé par défaut : une panne ou un doute = la couverture seule.
 */
export class MetiersDuCompte {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metiers: ReglageMetiers,
    private readonly packs: ReglagePacks,
  ) {}

  private vue(test: boolean, ouverts: MetiersOuverts, annonces: readonly string[]): MetiersVisibles {
    const o = test ? "tous" : ouverts;
    return { test, trades: tradesVisibles(o, annonces), catalogue: catalogueVisible(o, annonces) };
  }

  private async annonces(departement: string | null): Promise<string[]> {
    if (!departement) return [];
    const a = await this.prisma.annonceOuverture.findMany({ where: { departements: { has: departement } }, select: { metier: true } });
    return [...new Set(a.map((x) => x.metier))];
  }

  private async deTest(users: readonly { email: string | null; emailVerified: boolean }[]): Promise<boolean> {
    const o = await this.packs.ouverture();
    return users.some((u) => Packs.packsVisibles(o, { email: u.email, emailVerifie: u.emailVerified }));
  }

  /** Sans compte (l'inscription) : jamais un métier de test. */
  async pourUnVisiteur(departement: string | null): Promise<MetiersVisibles> {
    return this.vue(false, await this.metiers.ouverts(), await this.annonces(departementConnu(departement ?? "")?.code ?? null).catch(() => []));
  }

  /** Un compte sans entreprise (à la création) ou avec : `companyId` donne le département. */
  async pourUnUtilisateur(userId: string, departement: string | null): Promise<MetiersVisibles> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
    return this.vue(user ? await this.deTest([user]) : false, await this.metiers.ouverts(), await this.annonces(departementConnu(departement ?? "")?.code ?? null));
  }

  async pourUneEntreprise(companyId: string): Promise<MetiersVisibles> {
    try {
      const c = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { departement: true, address: true, memberships: { select: { user: { select: { email: true, emailVerified: true } } } } },
      });
      if (!c) return this.vue(false, METIERS_OUVERTS_AU_LANCEMENT, []);
      const departement = departementConnu(c.departement)?.code ?? zoneDuCodePostal(c.address);
      return this.vue(await this.deTest(c.memberships.map((m) => m.user)), await this.metiers.ouverts(), await this.annonces(departement));
    } catch {
      return this.vue(false, METIERS_OUVERTS_AU_LANCEMENT, []);
    }
  }
}
