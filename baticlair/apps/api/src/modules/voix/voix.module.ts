import { Module } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { VeilleBudgetIa } from "../../platform/reglages/veille-budget-ia.js";
import { CONFIG } from "../../platform/tokens.js";
import { TenancyModule } from "../tenancy/index.js";
import { VoixController } from "./http/voix.controller.js";
import { VOIX_PAR_DEFAUT, VoixService } from "./application/voix.service.js";

@Module({
  imports: [TenancyModule],
  controllers: [VoixController],
  providers: [
    {
      provide: VoixService,
      useFactory: (p: PrismaService, c: AppConfig, v: VeilleBudgetIa) => {
        const plafond = Number(process.env.VOIX_PLAFOND_EUR ?? "10");
        const cle = process.env.OPENAI_API_KEY?.trim();
        return new VoixService(p, v, Number(c.aiCost.usdToEur), { ...(cle ? { cle } : {}), plafondEur: Number.isFinite(plafond) ? plafond : 10, voix: process.env.VOIX_OPENAI?.trim() || VOIX_PAR_DEFAUT });
      },
      inject: [PrismaService, CONFIG, VeilleBudgetIa],
    },
  ],
})
export class VoixModule {}
