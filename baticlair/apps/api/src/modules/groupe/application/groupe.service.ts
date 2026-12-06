import { PHRASE_ACTIVITE_REFUSEE, estActiviteBatiment, estCommerceDeGros, zoneDuCodePostal } from "@baticlair/domain";
import { validationFailed } from "../../../platform/errors/domain-error.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { assertCanWrite, type TenantContext } from "../../tenancy/index.js";
import { siretBienForme, type SiretVerifier } from "./siret-verifier.js";

/** Pourquoi l'accès « entreprise vérifiée » reste fermé (achats groupés, Mes négoces). */
export type RaisonFermeture = "siret_non_verifie" | "departement_ferme";

/**
 * L'ENTREPRISE VÉRIFIÉE : l'état du SIRET (vérifié ou non) et sa vérification auprès de l'INSEE. C'est tout ce qui reste
 * de l'ancien « BatiClair Groupé » d'octobre 2026 (lots, commande du mois, offres, bons), supprimé le 30 novembre 2026 :
 * les achats groupés passent par les sessions (`achats-groupes-v1`).
 */
export class GroupeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly siret: SiretVerifier,
    /** Les départements ouverts (`GROUPE_DEPARTEMENTS`, `null` = tous) et les admins. */
    private readonly reglages: { departements: string[] | null; admins: string[] } = { departements: null, admins: [] },
  ) {}

  async etat(tenant: TenantContext): Promise<{ eligible: boolean; raisons: RaisonFermeture[]; siret: { renseigne: boolean; verifie: boolean }; departement: string | null; admin: boolean }> {
    const [c, user] = await Promise.all([
      this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { siret: true, siretVerifieLe: true, address: true } }),
      this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { email: true } }),
    ]);
    const raisons: RaisonFermeture[] = [];
    if (!c.siretVerifieLe) raisons.push("siret_non_verifie");
    const departement = zoneDuCodePostal(c.address ?? "");
    if (this.reglages.departements && departement && !this.reglages.departements.includes(departement)) raisons.push("departement_ferme");
    const admin = !!user && this.reglages.admins.includes(user.email.toLowerCase());
    return { eligible: raisons.length === 0, raisons, siret: { renseigne: !!c.siret, verifie: !!c.siretVerifieLe }, departement, admin };
  }

  /** Vérifie le SIRET de l'entreprise auprès de l'INSEE ; actif, il ouvre l'accès au groupé. */
  async verifierSiret(tenant: TenantContext): Promise<{ verifie: boolean; statut: string; message?: string }> {
    assertCanWrite(tenant);
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { siret: true } });
    const siret = (c.siret ?? "").replace(/\s/g, "");
    if (!siretBienForme(siret)) throw validationFailed("Invalid SIRET", { reason: "siret_invalide" });
    // Greg, 14 novembre 2026 : UN SEUL COMPTE PAR SIRET VÉRIFIÉ. Un SIRET déjà vérifié sur un autre compte ne se vérifie
    // pas une seconde fois (avant : deux comptes « Entreprise vérifiée » avec le même SIRET, qui n'était à aucun des deux).
    // Les comptes déjà vérifiés ne sont pas touchés. `SIRETS_DE_TEST` : les SIRET fictifs des jeux de test, jamais en production.
    const deTest = (process.env.SIRETS_DE_TEST ?? "").split(",").map((x) => x.replace(/\s/g, "")).filter(Boolean);
    if (!deTest.includes(siret)) {
      const autre = await this.prisma.company.findFirst({ where: { id: { not: tenant.companyId }, siret, siretVerifieLe: { not: null } }, select: { id: true } });
      if (autre) return { verifie: false, statut: "deja_utilise", message: PHRASE_SIRET_DEJA_UTILISE };
    }
    const r = await this.siret.verifier(siret);
    // Achat groupé (point 9, 27 octobre 2026) : le code d'activité lu fait foi ; un négoce (commerce de gros) ou une
    // entreprise hors bâtiment n'accède pas aux achats groupés. Sans code lu (INSEE muet), le SIRET actif suffit.
    const naf = r.statut === "actif" ? (r.naf ?? null) : null;
    if (naf && (estCommerceDeGros(naf) || !estActiviteBatiment(naf))) {
      await this.prisma.company.update({ where: { id: tenant.companyId }, data: { naf, siretVerifieLe: null } });
      return { verifie: false, statut: "activite_refusee", message: PHRASE_ACTIVITE_REFUSEE };
    }
    if (r.statut === "actif") await this.prisma.company.update({ where: { id: tenant.companyId }, data: { siretVerifieLe: new Date(), ...(naf ? { naf } : {}) } });
    return { verifie: r.statut === "actif", statut: r.statut };
  }

}

export const PHRASE_SIRET_DEJA_UTILISE = "Ce SIRET est déjà vérifié sur un autre compte Mobiiz. Si c'est bien ton entreprise, écris à contact@mobiiz.fr.";
