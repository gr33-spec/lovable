import { MetiersDuCompte } from "../../platform/reglages/metiers-du-compte.js";
import { Module } from "@nestjs/common";
import { waitUntil } from "@vercel/functions";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { ReglageMissions } from "../../platform/reglages/reglage-missions.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import type { AppLogger } from "../../platform/logging/logger.js";
import { CONFIG, EMAIL_SENDER, LOGGER } from "../../platform/tokens.js";
import { AbonnementModule, AbonnementService } from "../abonnement/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { IdentityModule } from "../identity/index.js";
import { NotificationsMessagesService } from "../../platform/notifications/notifications-messages.js";
import { lienEmailsCoupes } from "../privacy/index.js";
import { PageEntrepriseService } from "./application/page-entreprise.service.js";
import { MaPageController, PagesEntreprisesProsController, PagesEntreprisesEntreProsController, PagesEntreprisesTacheController, PagesPubliquesAdminController, PagesPubliquesController } from "./http/page-entreprise.controller.js";
import { StockageBlob, StockageCoupe, StockageLocal, type StockagePhotos } from "./infrastructure/stockage-photos.js";
import { STOCKAGE_PAGES } from "./tokens.js";

/** MA PAGE MOBIIZ (Greg, 16 novembre 2026) : tables nouvelles, trois portes (l'artisan, les visiteurs, l'admin). */
@Module({
  imports: [TenancyModule, AbonnementModule, IdentityModule],
  controllers: [MaPageController, PagesPubliquesController, PagesPubliquesAdminController, PagesEntreprisesTacheController, PagesEntreprisesProsController, PagesEntreprisesEntreProsController],
  providers: [
    {
      provide: STOCKAGE_PAGES,
      useFactory: (c: AppConfig): StockagePhotos => {
        const s = c.pagesEntreprises;
        if (s.stockage === "blob" && s.blobToken) return new StockageBlob(s.blobToken);
        if (s.stockage === "local") return new StockageLocal(s.dossierLocal, "");
        return new StockageCoupe();
      },
      inject: [CONFIG],
    },
    {
      provide: PageEntrepriseService,
      useFactory: (p: PrismaService, s: StockagePhotos, e: TransactionalEmailSender, c: AppConfig, l: AppLogger, m: ReglageMissions, a: AbonnementService, k: MetiersDuCompte) => {
        const page = new PageEntrepriseService(p, s, e, c, l, (travail) => waitUntil(travail), () => m.actif(), undefined, new NotificationsMessagesService(p, e, c.webAppUrl, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine));
        // PUBLIER = PASSER EN PRO (Greg, 7 décembre 2026) : l'abonnement actif publie le site payé depuis « Publier ».
        a.brancherActivation(async (companyId) => {
          await page.publierApresPaiement(companyId);
        });
        page.brancherMetiersVisibles((companyId) => k.pourUneEntreprise(companyId).then((v) => v.trades));
        return page;
      },
      inject: [PrismaService, STOCKAGE_PAGES, EMAIL_SENDER, CONFIG, LOGGER, ReglageMissions, AbonnementService, MetiersDuCompte],
    },
  ],
})
export class PageEntrepriseModule {}
