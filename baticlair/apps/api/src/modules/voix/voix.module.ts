import { Module } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { VeilleBudgetIa } from "../../platform/reglages/veille-budget-ia.js";
import { CONFIG } from "../../platform/tokens.js";
import { TenancyModule } from "../tenancy/index.js";
import { DroitsService, RecentrageModule } from "../recentrage/index.js";
import { CONVERSATION_GRATUIT_EUR_DEFAUT, ConversationVoixService, MODELE_CONVERSATION_DEFAUT, VOIX_CONVERSATION_DEFAUT } from "./application/conversation-voix.js";
import { VoixController } from "./http/voix.controller.js";
import { VOIX_PAR_DEFAUT, VoixService } from "./application/voix.service.js";

@Module({
  imports: [TenancyModule, RecentrageModule],
  controllers: [VoixController],
  providers: [
    {
      provide: VoixService,
      useFactory: (p: PrismaService, c: AppConfig, v: VeilleBudgetIa, d: DroitsService) => {
        const plafond = Number(process.env.VOIX_PLAFOND_EUR ?? "10");
        const cle = process.env.OPENAI_API_KEY?.trim();
        return new VoixService(p, v, Number(c.aiCost.usdToEur), { ...(cle ? { cle } : {}), plafondEur: Number.isFinite(plafond) ? plafond : 10, voix: process.env.VOIX_OPENAI?.trim() || VOIX_PAR_DEFAUT, voixConversation: process.env.VOIX_REALTIME?.trim() || VOIX_CONVERSATION_DEFAUT, ...(process.env.NODE_ENV === "test" && process.env.VOIX_SERVEUR ? { serveur: process.env.VOIX_SERVEUR } : {}) }, undefined, undefined, async (companyId, userId) => (await d.refusSansEmail(userId, companyId, false)) === null);
      },
      inject: [PrismaService, CONFIG, VeilleBudgetIa, DroitsService],
    },
    {
      provide: ConversationVoixService,
      useFactory: (p: PrismaService, c: AppConfig, v: VeilleBudgetIa, d: DroitsService) => {
        const nombre = (x: string | undefined, defaut: number) => (Number.isFinite(Number(x)) && x !== undefined && x !== "" ? Number(x) : defaut);
        const cle = process.env.OPENAI_API_KEY?.trim();
        return new ConversationVoixService(
          p, v, Number(c.aiCost.usdToEur),
          { ...(cle ? { cle } : {}), plafondEur: nombre(process.env.VOIX_PLAFOND_EUR, 10), gratuitEur: nombre(process.env.VOIX_GRATUIT_EUR, CONVERSATION_GRATUIT_EUR_DEFAUT), modele: process.env.VOIX_REALTIME_MODELE?.trim() || MODELE_CONVERSATION_DEFAUT, voix: process.env.VOIX_REALTIME?.trim() || VOIX_CONVERSATION_DEFAUT },
          async (companyId) => ((await d.sansPlafond(companyId)) ? "sans" : d.etatPlafond(companyId)),
          undefined,
          undefined,
          async (companyId, userId) => (await d.refusSansEmail(userId, companyId, false)) === null,
        );
      },
      inject: [PrismaService, CONFIG, VeilleBudgetIa, DroitsService],
    },
  ],
  exports: [VoixService],
})
export class VoixModule {}
