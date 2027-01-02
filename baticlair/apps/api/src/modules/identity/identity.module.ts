import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import { ApresConfirmationEmail } from "../../platform/cycle/apres-confirmation-email.js";
import { AUTH, CONFIG, EMAIL_SENDER } from "../../platform/tokens.js";
import { SansMotDePasseController } from "./http/sans-mot-de-passe.controller.js";
import { SessionGuard } from "./http/session.guard.js";
import { createAuth } from "./infrastructure/auth.js";

@Module({
  controllers: [SansMotDePasseController],
  providers: [
    ApresConfirmationEmail,
    {
      provide: AUTH,
      useFactory: (config: AppConfig, prisma: PrismaService, email: TransactionalEmailSender, apres: ApresConfirmationEmail) =>
        createAuth(config, prisma, email, apres),
      inject: [CONFIG, PrismaService, EMAIL_SENDER, ApresConfirmationEmail],
    },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [AUTH, ApresConfirmationEmail],
})
export class IdentityModule {}
