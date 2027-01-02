import { Module } from "@nestjs/common";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { PilotageModule } from "../pilotage/index.js";
import { PagesRegionalesService } from "./application/pages-regionales.service.js";
import { PagesRegionalesAdminController, PagesRegionalesPublicController } from "./http/pages-regionales.controller.js";

/** Les pages régionales (Greg, 19 novembre 2026) : regroupements d'un département, liste d'attente par métier. */
@Module({
  imports: [PilotageModule],
  controllers: [PagesRegionalesPublicController, PagesRegionalesAdminController],
  providers: [{ provide: PagesRegionalesService, useFactory: (p: PrismaService) => new PagesRegionalesService(p), inject: [PrismaService] }],
})
export class PagesRegionalesModule {}
