import { Module } from "@nestjs/common";
import { signalerException } from "../../platform/supervision/exceptions.js";
import { avecVerrouCircuit } from "../../platform/cycle/lignes.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { EmailCapability, TransactionalEmailSender } from "../../platform/email/email.port.js";
import { ApresConfirmationEmail } from "../../platform/cycle/apres-confirmation-email.js";
import type { AppConfig } from "../../platform/config/config.js";
import { AUTH, CONFIG, EMAIL_SENDER } from "../../platform/tokens.js";
import { CatalogueModule, CatalogueService } from "../catalogue/index.js";
import { DocumentsModule, DocumentsService } from "../documents/index.js";
import { IdentityModule, type Auth } from "../identity/index.js";
import { SUPPLIER_REPOSITORY, SuppliersModule, type SupplierRepository } from "../suppliers/index.js";
import { TakeoffModule, TakeoffService } from "../takeoff/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { PRICE_REQUEST_REPOSITORY, type PriceRequestRepository } from "./application/price-request.repository.js";
import { EnvoisEnAttente } from "./application/envois-en-attente.js";
import { PriceRequestsService } from "./application/price-requests.service.js";
import { PriceRequestsController } from "./http/price-requests.controller.js";
import { PrismaPriceRequestRepository } from "./infrastructure/prisma-price-request.repository.js";

@Module({
  imports: [IdentityModule, TenancyModule, DocumentsModule, SuppliersModule, TakeoffModule, CatalogueModule],
  controllers: [PriceRequestsController],
  providers: [
    {
      provide: PRICE_REQUEST_REPOSITORY,
      useFactory: (p: PrismaService) => new PrismaPriceRequestRepository(p),
      inject: [PrismaService],
    },
    {
      provide: PriceRequestsService,
      useFactory: (r: PriceRequestRepository, s: SupplierRepository, d: DocumentsService, t: TakeoffService, mailer: TransactionalEmailSender & EmailCapability, prisma: PrismaService, catalogue: CatalogueService) => {
        const service = new PriceRequestsService(
          r,
          s,
          d,
          (tenant, takeoffId) => t.reviewed(tenant, takeoffId),
          mailer,
          undefined,
          (tenant, takeoffId, order) => t.recordSupplierOrder(tenant, takeoffId, order),
        );
        // Le cycle de vie (§19) : « Je retiens ce négoce » est une commande seule ; jamais en double avec un achat groupé.
        service.brancherControleAvantEnvoi((tenant, takeoffId, keys) => t.exigerLeControle(tenant, takeoffId, keys));
        service.brancherVerrouCircuit((projectId, engager) => avecVerrouCircuit(prisma, projectId, engager));
        // Lot 6 : un e-mail au négoce qui ne part pas remonte dans la file d'exceptions de l'admin.
        service.brancherSupervision((e) => signalerException(prisma, e));
        // Le tri par métier : un article pris au catalogue prend le métier de son catalogue (recette n° 2 du 14 novembre 2026).
        service.brancherCatalogue((designations) => catalogue.metiersDesDesignations(designations));
        return service;
      },
      inject: [PRICE_REQUEST_REPOSITORY, SUPPLIER_REPOSITORY, DocumentsService, TakeoffService, EMAIL_SENDER, PrismaService, CatalogueService],
    },
    {
      provide: EnvoisEnAttente,
      useFactory: (prisma: PrismaService, demandes: PriceRequestsService, auth: Auth, config: AppConfig, apres: ApresConfirmationEmail) => {
        const service = new EnvoisEnAttente(prisma, demandes, (email, projectId) => auth.api.sendVerificationEmail({ body: { email, callbackURL: `${config.webAppUrl}${projectId ? `/chantiers/${projectId}` : "/"}` } }));
        apres.brancher((userId) => service.apresConfirmation(userId));
        return service;
      },
      inject: [PrismaService, PriceRequestsService, AUTH, CONFIG, ApresConfirmationEmail],
    },
  ],
  exports: [PRICE_REQUEST_REPOSITORY, PriceRequestsService],
})
export class PriceRequestsModule {}
