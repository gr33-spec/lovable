import type { Alerter } from "../../platform/alerts/alerter.js";
import { Module } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import { RegistreParrainage } from "../../platform/reglages/registre-parrainage.js";
import { ALERTER, CONFIG, EMAIL_SENDER } from "../../platform/tokens.js";
import { TenancyModule } from "../tenancy/index.js";
import { AbonnementService } from "./application/abonnement.service.js";
import { CodesFondateursService } from "./application/codes-fondateurs.service.js";
import { AbonnementController, AbonnementPublicController } from "./http/abonnement.controller.js";
import { HttpStripeClient } from "./infrastructure/stripe.js";

@Module({
  imports: [TenancyModule],
  controllers: [AbonnementController, AbonnementPublicController],
  providers: [
    {
      provide: CodesFondateursService,
      useFactory: (p: PrismaService, config: AppConfig) => new CodesFondateursService(p, config, config.abonnement.stripe ? new HttpStripeClient(config.abonnement.stripe) : null),
      inject: [PrismaService, CONFIG],
    },
    {
      provide: AbonnementService,
      useFactory: (p: PrismaService, config: AppConfig, email: TransactionalEmailSender, alerter: Alerter, parrainage: RegistreParrainage, codes: CodesFondateursService) => {
        const s = new AbonnementService(p, config, email, config.abonnement.stripe ? new HttpStripeClient(config.abonnement.stripe) : null);
        s.brancherCodes(codes);
        s.brancherAlerte((m) => alerter.alert("paiement_refuse", m));
        // Une même cause ne prévient qu'une fois par heure (règle des erreurs importantes), jamais à chaque essai.
        s.brancherAlerteWebhook((m) => alerter.alert("server_error", m, { cle: "webhook-stripe-ignore" }));
        s.brancherParrainage(parrainage, (m) => alerter.alert("parrainage", m));
        return s;
      },
      inject: [PrismaService, CONFIG, EMAIL_SENDER, ALERTER, RegistreParrainage, CodesFondateursService],
    },
  ],
  exports: [AbonnementService, CodesFondateursService],
})
export class AbonnementModule {}
