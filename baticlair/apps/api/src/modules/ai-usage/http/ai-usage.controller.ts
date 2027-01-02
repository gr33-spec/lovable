import { Controller, Get, Inject, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { ZodPipe } from "../../../platform/http/zod.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { AnalysisMeter } from "../application/analysis-meter.js";
import { AiUsageService } from "../application/ai-usage.service.js";

const query = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});

@Controller("v1/ai-usage")
@UseGuards(TenantGuard)
export class AiUsageController {
  constructor(
    @Inject(AiUsageService) private readonly usage: AiUsageService,
    @Inject(AnalysisMeter) private readonly meter: AnalysisMeter,
  ) {}

  @Get()
  monthly(@Tenant() tenant: TenantContext, @Query(new ZodPipe(query)) q: z.infer<typeof query>) {
    return this.usage.monthly(tenant, q.month);
  }

  /**
   * La jauge, avant le dépôt : ce qui reste des analyses OFFERTES d'un compte gratuit ; null pour un abonné (Greg, 15
   * novembre 2026 : ni compteur ni barre, le plafond est caché) et quand rien n'est limité.
   */
  @Get("jauge")
  async jauge(@Tenant() tenant: TenantContext, @Query(new ZodPipe(z.object({ chantier: z.string().uuid().optional() }))) q: { chantier?: string | undefined }) {
    return { jauge: await this.meter.jauge(tenant.companyId, q.chantier ?? null), quotas: null };
  }
}
