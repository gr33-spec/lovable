import { Module } from "@nestjs/common";
import { ReferencementController } from "./http/referencement.controller.js";

/** Le référencement de lancement (Greg, 8 décembre 2026) : la liste des sites publics pour le plan du site. */
@Module({ controllers: [ReferencementController] })
export class ReferencementModule {}
