import { Module } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import type { Alerter } from "../../platform/alerts/alerter.js";
import { ALERTER, CONFIG, EMAIL_SENDER } from "../../platform/tokens.js";
import { appliquerOffre } from "@baticlair/domain";
import { AbonnementModule, AbonnementService } from "../abonnement/index.js";
import { HabitudesService, LearningModule } from "../learning/index.js";
import { DemoService } from "./application/demo.service.js";
import { PilotageService } from "./application/pilotage.service.js";
import { PilotageController, PilotagePublicController } from "./http/pilotage.controller.js";
import { SupervisionService } from "./application/supervision.service.js";
import { SupervisionController } from "./http/supervision.controller.js";

/** Le pilotage admin (24 octobre 2026) : tableau de bord, double authentification, journal des accès. */
@Module({
  imports: [AbonnementModule, LearningModule],
  controllers: [PilotageController, PilotagePublicController, SupervisionController],
  providers: [
    {
      provide: SupervisionService,
      useFactory: (p: PrismaService) => new SupervisionService(p),
      inject: [PrismaService],
    },
    {
      provide: PilotageService,
      useFactory: (p: PrismaService, c: AppConfig, e: TransactionalEmailSender, abo: AbonnementService, h: HabitudesService, alerter: Alerter) =>
        new PilotageService(p, c, e, {
          etatAbonnement: (companyId, maintenant) => abo.etat(companyId, maintenant),
          apprentissage: () => h.admin(),
          prixFormules: async () => {
            const r = await abo.reglages();
            return { pro: appliquerOffre(r).prixMensuelProHtCentimes, promax: r.prixMensuelProMaxHtCentimes, annuel: r.prixAnnuelHtCentimes };
          },
          paiementSimule: c.abonnement.paiement === "simule",
          stripeDeTest: c.abonnement.paiement === "stripe" && !!c.abonnement.stripe?.secretKey.startsWith("sk_test_"),
          demoPermise: !(c.env === "production" && !c.previewOriginPattern),
        }, undefined, alerter),
      inject: [PrismaService, CONFIG, EMAIL_SENDER, AbonnementService, HabitudesService, ALERTER],
    },
    {
      provide: DemoService,
      useFactory: (p: PrismaService, abo: AbonnementService) => new DemoService(p, abo),
      inject: [PrismaService, AbonnementService],
    },
  ],
  exports: [PilotageService],
})
export class PilotageModule {}
