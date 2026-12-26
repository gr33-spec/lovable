import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/index.js";
import { ClientErrorsController } from "./http/client-errors.controller.js";
import { HealthController } from "./health.controller.js";
import { CompteurController } from "./http/compteur.controller.js";
import { VersionController } from "./http/version.controller.js";

@Module({ imports: [IdentityModule], controllers: [HealthController, ClientErrorsController, CompteurController, VersionController] })
export class HealthModule {}
