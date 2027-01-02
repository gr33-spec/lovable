import { Module } from "@nestjs/common";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { IdentityModule } from "../identity/index.js";
import { AudienceController } from "./http/audience.controller.js";
import { AudienceService } from "./application/audience.service.js";

@Module({ imports: [IdentityModule], controllers: [AudienceController], providers: [{ provide: AudienceService, useFactory: (p: PrismaService) => new AudienceService(p), inject: [PrismaService] }], exports: [AudienceService] })
export class AudienceModule {}
