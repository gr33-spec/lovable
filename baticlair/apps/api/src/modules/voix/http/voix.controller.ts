import { Body, Controller, Get, Inject, Post, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { z } from "zod";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { TEXTE_MAX, VoixService } from "../application/voix.service.js";

const corps = z.object({ texte: z.string().trim().min(1).max(TEXTE_MAX) });

/** La voix naturelle de Mobiiz (`VoixService`) : un mp3, ou 204 quand l'écran doit reprendre la voix du téléphone. */
@Controller("v1/voix")
@UseGuards(TenantGuard)
export class VoixController {
  constructor(@Inject(VoixService) private readonly voix: VoixService) {}

  @Get("etat")
  etat() {
    return { allumee: this.voix.allumee };
  }

  @Throttle({ default: HOURLY(300) })
  @Post()
  async dire(@Tenant() tenant: TenantContext, @Body(new ZodPipe(corps)) b: z.infer<typeof corps>, @Res() res: Response) {
    const r = await this.voix.dire(tenant.companyId, tenant.userId, b.texte);
    if (!("audio" in r)) {
      res.setHeader("X-Voix", r.raison);
      res.status(204).end();
      return;
    }
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.send(r.audio);
  }
}
