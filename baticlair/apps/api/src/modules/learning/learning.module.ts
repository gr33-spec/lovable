import { Module } from "@nestjs/common";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { COMPANY_MEMORY_STORE, CompanyMemory, type CompanyMemoryStore } from "./application/company-memory.js";
import { CORRECTION_JOURNAL_STORE, CorrectionJournal, type CorrectionJournalStore } from "./application/correction-journal.js";
import { CorrectionsController } from "./http/corrections.controller.js";
import { MemoryController } from "./http/memory.controller.js";
import { PrismaCompanyMemoryStore, PrismaCorrectionJournalStore } from "./infrastructure/prisma-learning.js";
import { TenancyModule } from "../tenancy/index.js";
import { HabitudesService } from "./application/habitudes.service.js";
import { RecapApprentissage } from "./application/recap-apprentissage.js";
import { AdresseAlerte } from "../../platform/alerts/adresse-alerte.js";
import type { AppConfig } from "../../platform/config/config.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import type { AppLogger } from "../../platform/logging/logger.js";
import { CONFIG, EMAIL_SENDER, LOGGER } from "../../platform/tokens.js";

/**
 * Apprentissage CONTRÔLÉ (PD-045) : mémoire de chaque entreprise et journal
 * des corrections. Aucun accès au référentiel général : rien ici ne peut le
 * modifier.
 */
@Module({
  imports: [TenancyModule],
  controllers: [CorrectionsController, MemoryController],
  providers: [
    { provide: CORRECTION_JOURNAL_STORE, useFactory: (p: PrismaService) => new PrismaCorrectionJournalStore(p), inject: [PrismaService] },
    { provide: COMPANY_MEMORY_STORE, useFactory: (p: PrismaService) => new PrismaCompanyMemoryStore(p), inject: [PrismaService] },
    { provide: CorrectionJournal, useFactory: (s: CorrectionJournalStore) => new CorrectionJournal(s), inject: [CORRECTION_JOURNAL_STORE] },
    // Le récapitulatif de l'apprentissage (Greg, 5 décembre 2026) : à l'adresse des alertes, au plus un par jour.
    {
      provide: RecapApprentissage,
      useFactory: (p: PrismaService, e: TransactionalEmailSender, a: AdresseAlerte, c: AppConfig, l: AppLogger) => new RecapApprentissage(p, e, () => a.actuelle(), c.webAppUrl, l),
      inject: [PrismaService, EMAIL_SENDER, AdresseAlerte, CONFIG, LOGGER],
    },
    {
      provide: HabitudesService,
      useFactory: (p: PrismaService, r: RecapApprentissage) => new HabitudesService(p, () => new Date(), () => void r.envoyerSiDu()),
      inject: [PrismaService, RecapApprentissage],
    },
    {
      provide: CompanyMemory,
      useFactory: (s: CompanyMemoryStore, j: CorrectionJournal) => new CompanyMemory(s, j),
      inject: [COMPANY_MEMORY_STORE, CorrectionJournal],
    },
  ],
  exports: [CorrectionJournal, CompanyMemory, HabitudesService, RecapApprentissage],
})
export class LearningModule {}
