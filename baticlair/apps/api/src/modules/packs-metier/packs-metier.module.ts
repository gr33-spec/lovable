import { Packs } from "@baticlair/domain";
import { Module } from "@nestjs/common";
import { fabriqueIa } from "../../platform/ai/fabrique-ia.js";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { AppLogger } from "../../platform/logging/logger.js";
import { ReglagePacks } from "../../platform/reglages/reglage-packs.js";
import { VeilleBudgetIa } from "../../platform/reglages/veille-budget-ia.js";
import { CONFIG, LOGGER } from "../../platform/tokens.js";
import { AiUsageModule, AiUsageRecorder } from "../ai-usage/index.js";
import { budgetInterpretation } from "../interpretation/interpretation.module.js";
import { PilotageModule } from "../pilotage/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { PacksService, TACHE_PACKS, TACHE_PACKS_DOCUMENT } from "./application/packs.service.js";
import { PacksAdminController, PacksController } from "./http/packs.controller.js";

const version = (etiquette: string): { id: string; version: number } => {
  const [id, v] = etiquette.split("-v");
  return { id: id!, version: Number(v) };
};

/**
 * LES PACKS MÉTIER (Greg, 24 décembre 2026) : les autres métiers que la couverture, préparés derrière un interrupteur et
 * visibles des seuls comptes de test. Module à part : rien de la conversation, de la fiche chantier ni de la liste de la
 * couverture n'est touché. Aucune table : la fiche vit dans l'écran d'essai.
 */
@Module({
  imports: [TenancyModule, PilotageModule, AiUsageModule],
  controllers: [PacksController, PacksAdminController],
  providers: [
    { provide: ReglagePacks, useFactory: (p: PrismaService, c: AppConfig) => new ReglagePacks(p, { actif: c.packsMetiers.actif, comptesDeTest: c.packsMetiers.comptesDeTest }), inject: [PrismaService, CONFIG] },
    {
      provide: PacksService,
      useFactory: (prisma: PrismaService, reglage: ReglagePacks, config: AppConfig, logger: AppLogger, recorder: AiUsageRecorder, veille: VeilleBudgetIa) => {
        const ia = fabriqueIa(config);
        const modele = config.packsMetiers.modele;
        // L'IA ne fait que remplir un tableau : effort bas, pas de réflexion préalable.
        const lecteur = ia ? ia({ model: modele, effort: "low", reflexion: "minimale" }) : null;
        const budget = (nom: string, etiquette: string) => budgetInterpretation(prisma, recorder, veille, { nom, prompt: version(etiquette), modele, cle: "credit-ia-packs", titre: "Crédit IA indisponible : les packs métier lisent sans IA" });
        return new PacksService(prisma, reglage, lecteur, budget(TACHE_PACKS, Packs.PACKS_PROMPT), budget(TACHE_PACKS_DOCUMENT, Packs.PACKS_PROMPT_DOCUMENT), (e) => logger.info({ packs: e }, "packs métier : un tour"));
      },
      inject: [PrismaService, ReglagePacks, CONFIG, LOGGER, AiUsageRecorder, VeilleBudgetIa],
    },
  ],
  exports: [PacksService, ReglagePacks],
})
export class PacksMetierModule {}
