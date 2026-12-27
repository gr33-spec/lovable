import { AiUsageModule } from "../ai-usage/index.js";
import { Module } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { CatalogueModule } from "../catalogue/index.js";
import { DocumentsModule, DocumentsService } from "../documents/index.js";
import { ProjectsModule, ProjectsService } from "../projects/index.js";
import { TakeoffModule, TakeoffService } from "../takeoff/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { VoixModule } from "../voix/index.js";
import { AssistantIaService, CerveauService, ComprehensionService, ConversationIa, InterpretationModule } from "../interpretation/index.js";
import { QuantitatifsService } from "./application/quantitatifs.service.js";
import { InfosChantierController, ListeExistanteController, DocumentDansLaListeController, QuantitatifsController } from "./http/quantitatifs.controller.js";

/** La porte d'entrée unique /v1/quantitatifs (§38), au-dessus des modules existants. */
@Module({
  imports: [TenancyModule, AiUsageModule, ProjectsModule, DocumentsModule, TakeoffModule, CatalogueModule, InterpretationModule, VoixModule],
  controllers: [QuantitatifsController, InfosChantierController, ListeExistanteController, DocumentDansLaListeController],
  providers: [
    {
      provide: QuantitatifsService,
      useFactory: (prisma: PrismaService, projects: ProjectsService, documents: DocumentsService, takeoffs: TakeoffService, comprehension: ComprehensionService, cerveau: CerveauService, modules: ModuleRef, conversation: ConversationIa) =>
        new QuantitatifsService(
          prisma,
          projects,
          documents,
          takeoffs,
          comprehension,
          cerveau,
          async (t) => {
            await prisma.tourCerveau.create({ data: { companyId: t.companyId, takeoffId: t.takeoffId, phrase: t.phrase, reponse: t.reponse, appels: t.appels as never, fiche: t.fiche as never, ia: t.ia, modele: t.modele, coutMicroUsd: t.coutMicroUsd === null ? null : Math.round(t.coutMicroUsd), dureeMs: Math.round(t.dureeMs) } });
          },
          // Une photo ajoutée à la discussion : le même assistant que `POST /v1/assistant/photo` dit ce qu'elle montre (son
          // interrupteur, son budget du jour et son journal valent). Lu à la demande : il vit dans un autre module.
          async (tenant, photo) => {
            const assistant = modules.get(AssistantIaService, { strict: false });
            const r = await assistant.decrire([{ de: "artisan", texte: "Voici une photo." }], { companyId: tenant.companyId, userId: tenant.userId ?? null }, [photo]);
            return r.ia ? { nature: r.nature, vus: r.lignes.map((l) => l.libelle) } : null;
          },
          conversation,
        ),
      inject: [PrismaService, ProjectsService, DocumentsService, TakeoffService, ComprehensionService, CerveauService, ModuleRef, ConversationIa],
    },
  ],
})
export class QuantitatifsModule {}
