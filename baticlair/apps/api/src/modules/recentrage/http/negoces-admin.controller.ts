import { Controller, Get, Header, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { notFound } from "../../../platform/errors/domain-error.js";
import { CurrentUser, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../../pilotage/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { DemandePersoService } from "../application/demande-perso.service.js";
import { DroitsService } from "../application/droits.service.js";
import { ObservatoireService } from "../application/observatoire.service.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { csvPourTableur } from "../../../platform/csv/csv.js";

/**
 * « Préviens ton négoce » et le bloc « Prix observés dans ton secteur » de « Mes prix ». (L'ancien regroupement négocié
 * « humain » et son chasseur d'opportunités, d'octobre 2026, sont supprimés depuis le 30 novembre 2026.)
 */
@Controller("v1")
@UseGuards(TenantGuard)
export class PrevenirEtSecteurController {
  constructor(
    @Inject(DemandePersoService) private readonly demandes: DemandePersoService,
    @Inject(ObservatoireService) private readonly observatoire: ObservatoireService,
    @Inject(DroitsService) private readonly droits: DroitsService,
  ) {}

  @Get("demandes-perso/:id/prevenir")
  aPrevenir(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    return this.demandes.aPrevenir(tenant, id);
  }

  @Post("suppliers/:id/prevenu")
  @HttpCode(200)
  prevenu(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    return this.demandes.marquerPrevenu(tenant, id);
  }

  @Get("mes-prix/secteur")
  async secteur(@Tenant() tenant: TenantContext) {
    const zone = await this.droits.zoneDe(tenant.companyId);
    return { departement: zone, articles: await this.observatoire.secteur(zone) };
  }
}

/** L'admin : les négoces à vérifier, l'export de l'observatoire. */
@Controller("v1/admin/pilotage")
export class NegocesAdminController {
  constructor(
    @Inject(PilotageService) private readonly pilotage: PilotageService,
    @Inject(ObservatoireService) private readonly observatoire: ObservatoireService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** Les négoces inscrits « à vérifier » ou bloqués, et le badge « Nouveau négoce » (aucune commande livrée). */
  @Get("negoces-a-verifier")
  async aVerifier(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    const comptes = await this.prisma.compteNegoce.findMany({ where: { inscritLe: { not: null } }, orderBy: { inscritLe: "desc" }, take: 200, select: { id: true, enseigne: true, raisonSociale: true, email: true, siret: true, naf: true, verification: true, telephone: true, departements: true } });
    const sortie = [];
    for (const c of comptes) {
      const livree = !!(await this.prisma.priceRequestRecipient.findFirst({ where: { livreLe: { not: null }, supplier: { email: { equals: c.email, mode: "insensitive" } } }, select: { id: true } }));
      sortie.push({ ...c, verification: c.verification ?? "valide", nouveau: !livree });
    }
    return { negoces: sortie };
  }

  @Post("negoces/:id/valider")
  @HttpCode(200)
  async valider(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(user);
    const c = await this.prisma.compteNegoce.findUnique({ where: { id }, select: { id: true } });
    if (!c) throw notFound("Negoce");
    await this.prisma.compteNegoce.update({ where: { id }, data: { verification: "valide", valideParAdminLe: new Date() } });
    await this.pilotage.journal(user, "negoce_valide", id);
    return { fait: true };
  }

  @Post("negoces/:id/bloquer")
  @HttpCode(200)
  async bloquer(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(user);
    const c = await this.prisma.compteNegoce.findUnique({ where: { id }, select: { id: true } });
    if (!c) throw notFound("Negoce");
    await this.prisma.compteNegoce.update({ where: { id }, data: { verification: "bloque" } });
    await this.pilotage.journal(user, "negoce_bloque", id);
    return { fait: true };
  }

  @Get("observatoire.csv")
  @Header("content-type", "text/csv; charset=utf-8")
  @Header("content-disposition", 'attachment; filename="observations-prix.csv"')
  async csv(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "export_observatoire");
    // La marque UTF-8 en tête : Excel lit alors les accents.
    return csvPourTableur(await this.observatoire.csv());
  }
}
