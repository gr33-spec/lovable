import { Throttle } from "@nestjs/throttler";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { Controller, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import { priceRequestDto } from "../../price-requests/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { DemoService } from "../application/demo.service.js";
import type { AppConfig } from "../../../platform/config/config.js";
import { CONFIG } from "../../../platform/tokens.js";
import { DomainError } from "../../../platform/errors/domain-error.js";

@Controller("v1/demo")
@UseGuards(TenantGuard)
export class DemoController {
  constructor(
    @Inject(DemoService) private readonly demo: DemoService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** Les données « (démo) » n'existent jamais chez un artisan en production (Greg, 11 décembre 2026). */
  private pasEnProduction(): void {
    if (this.config.vercelProduction) throw new DomainError("forbidden", "Demo data is never created in production", { reason: "demo_hors_production" });
  }

  /** Crée un chantier fictif (devis client compris) et les fournisseurs fictifs. */
  @Throttle({ default: HOURLY(10) })
  @Post("project")
  @HttpCode(201)
  createProject(@Tenant() tenant: TenantContext) {
    this.pasEnProduction();
    return this.demo.createProject(tenant);
  }

  /** Un fournisseur fictif « répond » : son devis PDF est rangé sur sa ligne. */
  @Post("recipients/:id/quote")
  @HttpCode(201)
  async simulateQuote(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    this.pasEnProduction();
    return priceRequestDto(await this.demo.simulateQuote(tenant, id));
  }
}
