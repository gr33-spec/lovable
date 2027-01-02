import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { SEUIL_OUVERTURE_MAX, SEUIL_OUVERTURE_MIN } from "@baticlair/domain";
import type { AppConfig } from "../../../platform/config/config.js";
import { forbidden, notFound } from "../../../platform/errors/domain-error.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG } from "../../../platform/tokens.js";
import { CurrentUser, Public, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../../pilotage/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { OuvertureGroupeService } from "../application/ouverture-groupe.service.js";

const changerBody = z.object({ ouvert: z.boolean() });
const seuilBody = z.object({ seuil: z.number().int().min(SEUIL_OUVERTURE_MIN).max(SEUIL_OUVERTURE_MAX) });
const codeDep = /^(\d{2}|2A|2B|97\d)$/;

/** L'artisan : l'état du groupé dans son département, et « Me prévenir à l'ouverture » (Greg, 26 décembre 2026). */
@Controller("v1/ag/ouverture")
@UseGuards(TenantGuard)
export class OuvertureGroupeArtisanController {
  constructor(@Inject(OuvertureGroupeService) private readonly ouverture: OuvertureGroupeService) {}

  @Get()
  etat(@Tenant() t: TenantContext) {
    return this.ouverture.etatPourArtisan(t.companyId);
  }

  @Post("attente")
  @HttpCode(200)
  attendre(@Tenant() t: TenantContext, @Body() b?: { departement?: unknown }) {
    const d = typeof b?.departement === "string" && codeDep.test(b.departement) ? b.departement : null;
    return this.ouverture.attendre(t.companyId, d);
  }
}

/** L'admin : les départements, « Ouvrir les achats groupés » / « Fermer », le seuil d'alerte. Chaque geste au journal. */
@Controller("v1/admin/ag/departements")
export class OuvertureGroupeAdminController {
  constructor(
    @Inject(OuvertureGroupeService) private readonly ouverture: OuvertureGroupeService,
    @Inject(PilotageService) private readonly pilotage: PilotageService,
  ) {}

  @Get()
  async liste(@CurrentUser() u: AuthenticatedUser) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ag_departements_consultes");
    return this.ouverture.adminListe();
  }

  @Put("seuil")
  async seuil(@CurrentUser() u: AuthenticatedUser, @Body(new ZodPipe(seuilBody)) b: z.infer<typeof seuilBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ag_seuil_ouverture", String(b.seuil));
    return this.ouverture.reglerSeuil(b.seuil);
  }

  @Post(":code")
  @HttpCode(200)
  async changer(@CurrentUser() u: AuthenticatedUser, @Param("code") code: string, @Body(new ZodPipe(changerBody)) b: z.infer<typeof changerBody>) {
    await this.pilotage.exiger(u);
    const c = code.toUpperCase();
    if (!codeDep.test(c)) return this.ouverture.changer("??", b.ouvert);
    await this.pilotage.journal(u, b.ouvert ? "ag_departement_ouvert" : "ag_departement_ferme", c);
    return this.ouverture.changer(c, b.ouvert);
  }
}

/**
 * PARCOURS DE TEST SEULEMENT : ouvrir (ou fermer) le groupé d'un département sans passer par l'admin. N'existe qu'en
 * `NODE_ENV=test`, derrière le secret de la tâche ; en ligne, 404.
 */
@Controller("v1/internal/test")
export class OuvertureGroupeTestController {
  constructor(
    @Inject(OuvertureGroupeService) private readonly ouverture: OuvertureGroupeService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post("ouverture-groupe")
  @HttpCode(200)
  changer(@Headers("authorization") authorization: string | undefined, @Body(new ZodPipe(z.object({ departement: z.string().regex(codeDep), ouvert: z.boolean() }))) b: { departement: string; ouvert: boolean }) {
    if (this.config.env !== "test") throw notFound("Route");
    if (!secretInterneValide(authorization, this.config.cronSecret)) throw forbidden("Test ouverture");
    return this.ouverture.changer(b.departement, b.ouvert);
  }
}
