import { Module } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { DocumentsModule } from "../documents/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { AbonnementService } from "../abonnement/index.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { PrivacyController } from "./http/privacy.controller.js";
import { NotificationsController } from "./http/notifications.controller.js";
import { GuideController } from "./http/guide.controller.js";
import { CguController } from "./http/cgu.controller.js";
import { RetentionController } from "./http/retention.controller.js";
import { EmailsController } from "./http/emails.controller.js";
import { AccountData } from "./infrastructure/account-data.js";

/** RGPD : export et suppression du compte (audit de lancement, B4). */
@Module({
  imports: [DocumentsModule, TenancyModule],
  controllers: [PrivacyController, RetentionController, NotificationsController, GuideController, CguController, EmailsController],
  providers: [{ provide: AccountData, 
      // L'abonnement importe des fichiers de ce module (cycle) : son service est cherché au moment de supprimer, pas au démarrage.
      useFactory: (p: PrismaService, modules: ModuleRef) => new AccountData(p, (companyId) => modules.get(AbonnementService, { strict: false }).arreterAvantSuppression(companyId)),
      inject: [PrismaService, ModuleRef],
    },
  ],
})
export class PrivacyModule {}
