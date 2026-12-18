import { ReglagePlafondsIa } from "../../platform/reglages/reglage-plafonds-ia.js";
import { ReglageAssistantIa } from "../../platform/reglages/reglage-assistant-ia.js";
import { VeilleBudgetIa } from "../../platform/reglages/veille-budget-ia.js";
import { AbonnementModule } from "../abonnement/index.js";
import { Module } from "@nestjs/common";
import { fabriqueIa } from "../../platform/ai/fabrique-ia.js";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { AUTH, CONFIG } from "../../platform/tokens.js";
import { IdentityModule } from "../identity/index.js";
import type { Auth } from "../identity/index.js";
import { SupportArtisanService } from "./application/support-artisan.service.js";
import { AiUsageModule, AiUsageRecorder } from "../ai-usage/index.js";
import { budgetInterpretation } from "../interpretation/index.js";
import { PilotageModule } from "../pilotage/index.js";
import { AdminVueService } from "./application/admin-vue.service.js";
import { TableauDeBordService } from "./application/tableau-de-bord.service.js";
import { QUESTION_ADMIN_PROMPT, QuestionAdminService, TACHE_QUESTION_ADMIN } from "./application/question-admin.service.js";
import { AdminVueController, AdminVuePublicController } from "./http/admin-vue.controller.js";

/** L'espace admin, vue globale (Greg, 14 novembre 2026) : accueil, listes, fiches, question, adresse d'alerte, codes promo. */
@Module({
  imports: [PilotageModule, AiUsageModule, AbonnementModule, IdentityModule],
  controllers: [AdminVueController, AdminVuePublicController],
  providers: [
    { provide: AdminVueService, useFactory: (p: PrismaService) => new AdminVueService(p), inject: [PrismaService] },
    { provide: SupportArtisanService, useFactory: (p: PrismaService, auth: Auth, c: AppConfig) => new SupportArtisanService(p, auth, c), inject: [PrismaService, AUTH, CONFIG] },
    {
      provide: TableauDeBordService,
      useFactory: (p: PrismaService, c: AppConfig, r: ReglagePlafondsIa) => new TableauDeBordService(p, () => r.budgetJour(), Number(c.aiCost.usdToEur)),
      inject: [PrismaService, CONFIG, ReglagePlafondsIa],
    },
    {
      provide: QuestionAdminService,
      useFactory: (vue: AdminVueService, p: PrismaService, config: AppConfig, recorder: AiUsageRecorder, interrupteur: ReglageAssistantIa, veille: VeilleBudgetIa) => {
        // Le même interrupteur d'urgence que l'assistant des artisans (`ReglageAssistantIa`, défaut `ASSISTANT_IA`, Greg,
        // 8 décembre 2026) : éteint dans Admin › Réglages, le code répond seul, sans aucun appel.
        const ia = fabriqueIa(config);
        const lecteur = ia ? ia({ model: config.ai.assistantModel, effort: "low" }) : null;
        const budget = lecteur
          ? budgetInterpretation(p, recorder, veille, { nom: TACHE_QUESTION_ADMIN, prompt: QUESTION_ADMIN_PROMPT, modele: config.ai.assistantModel, cle: "credit-ia-admin", titre: "Crédit IA indisponible : « Pose ta question » répond sans l'IA" })
          : null;
        return new QuestionAdminService(vue, p, lecteur, budget, interrupteur);
      },
      inject: [AdminVueService, PrismaService, CONFIG, AiUsageRecorder, ReglageAssistantIa, VeilleBudgetIa],
    },
  ],
})
export class AdminVueModule {}
