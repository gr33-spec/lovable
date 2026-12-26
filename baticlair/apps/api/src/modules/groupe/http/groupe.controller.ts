import { Controller, Get, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import type { AppConfig } from "../../../platform/config/config.js";
import { notFound } from "../../../platform/errors/domain-error.js";
import { CONFIG } from "../../../platform/tokens.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { GroupeService } from "../application/groupe.service.js";

/**
 * L'entreprise vérifiée : l'état du SIRET et sa vérification. Les anciennes routes du groupé d'octobre 2026 (lots,
 * besoins, offres, bons, économies) sont supprimées depuis le 30 novembre 2026. Toutes répondent 404 tant que le drapeau
 * `GROUPE` n'est pas à `on`.
 */
@Controller("v1")
@UseGuards(TenantGuard)
export class GroupeController {
  constructor(
    @Inject(GroupeService) private readonly groupe: GroupeService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private actif() {
    if (!this.config.groupe.enabled) throw notFound("Route");
  }

  @Get("groupe")
  async etat(@Tenant() tenant: TenantContext) {
    this.actif();
    return this.groupe.etat(tenant);
  }

  @Post("groupe/siret")
  @HttpCode(200)
  async verifierSiret(@Tenant() tenant: TenantContext) {
    this.actif();
    return this.groupe.verifierSiret(tenant);
  }
}
