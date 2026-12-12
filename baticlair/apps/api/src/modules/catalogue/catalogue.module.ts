import { Module } from "@nestjs/common";
import { ReglageMetiers } from "../../platform/reglages/reglage-metiers.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { TenancyModule } from "../tenancy/index.js";
import { CatalogueService } from "./application/catalogue.service.js";
import { AdminCatalogueController, CatalogueController } from "./http/catalogue.controller.js";

/** Le catalogue complet, métier par métier (correction après test de Greg, 30 octobre 2026, point 3). */
@Module({
  imports: [TenancyModule],
  controllers: [CatalogueController, AdminCatalogueController],
  providers: [{ provide: CatalogueService, useFactory: (p: PrismaService, r: ReglageMetiers) => new CatalogueService(p, () => r.ouverts()), inject: [PrismaService, ReglageMetiers] }],
  exports: [CatalogueService],
})
export class CatalogueModule {}
