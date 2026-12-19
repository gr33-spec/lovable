import { PHRASE_ACTIVITE_REFUSEE, PHRASE_SIRET_NOM_DIFFERENT, estActiviteBatiment, estCommerceDeGros, nomsCorrespondent, zoneDuCodePostal } from "@baticlair/domain";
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

  /** Un SIRET refusé (fermé, inconnu, hors bâtiment, autre nom) : Greg est prévenu (18 décembre 2026). */
  private alerte: (message: string) => void = () => undefined;
  brancherAlerte(f: (message: string) => void): void {
    this.alerte = f;
  }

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
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: tenant.companyId }, select: { siret: true, name: true, phone: true } });
    const signaler = (raison: string) => this.alerte(`SIRET refusé (${raison}) : ${c.name || "entreprise sans nom"}, SIRET ${c.siret ?? "?"}, tél. ${c.phone ?? "non dit"}.`);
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
      signaler(`activité ${naf}, hors bâtiment`);
      return { verifie: false, statut: "activite_refusee", message: PHRASE_ACTIVITE_REFUSEE };
    }
    // SÉCURITÉ DU GROUPÉ (Greg, 18 décembre 2026) : le nom déclaré doit correspondre au nom enregistré à l'INSEE (majuscules,
    // accents, formes juridiques et abréviations tolérés). Sans nom déclaré (parcours « essai » : le nom vient de l'annuaire),
    // rien à comparer.
    if (r.statut === "actif" && c.name?.trim() && r.noms?.length && !nomsCorrespondent(c.name, r.noms)) {
      await this.prisma.company.update({ where: { id: tenant.companyId }, data: { siretVerifieLe: null } });
      signaler(`nom différent, INSEE : « ${r.noms[0]} »`);
      return { verifie: false, statut: "nom_different", message: PHRASE_SIRET_NOM_DIFFERENT };
    }
    if (r.statut === "ferme" || r.statut === "inconnu") signaler(r.statut === "ferme" ? "établissement fermé" : "SIRET inconnu de l'INSEE");
    if (r.statut === "actif") await this.prisma.company.update({ where: { id: tenant.companyId }, data: { siretVerifieLe: new Date(), ...(naf ? { naf } : {}) } });
    return { verifie: r.statut === "actif", statut: r.statut };
  }

}

export const PHRASE_SIRET_DEJA_UTILISE = "Ce SIRET est déjà vérifié sur un autre compte Mobiiz. Si c'est bien ton entreprise, écris à contact@mobiiz.fr.";
