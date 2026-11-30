import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from "@nestjs/common";
import { TYPES_EXCEPTION, estTypeException } from "@baticlair/domain";
import { z } from "zod";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CurrentUser, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../application/pilotage.service.js";
import { SupervisionService } from "../application/supervision.service.js";

const resoudreBody = z.object({ note: z.string().trim().max(1000).nullable().optional() });
const signalerBody = z.object({ type: z.enum(TYPES_EXCEPTION), titre: z.string().trim().min(3).max(300), detail: z.string().trim().max(2000).nullable().optional() });

/**
 * LA SUPERVISION (lot 6) : file d'exceptions, fiabilité des négoces. Réservée à GROUPE_ADMINS avec la double
 * authentification (`exiger`) ; chaque changement va au journal des accès.
 */
@Controller("v1/admin/pilotage")
export class SupervisionController {
  constructor(
    @Inject(PilotageService) private readonly pilotage: PilotageService,
    @Inject(SupervisionService) private readonly supervision: SupervisionService,
  ) {}

  @Get("exceptions")
  async exceptions(@CurrentUser() user: AuthenticatedUser, @Query("statut") statut?: string, @Query("type") type?: string) {
    await this.pilotage.exiger(user);
    return this.supervision.exceptions({ statut: statut === "resolue" ? "resolue" : "ouverte", ...(type && estTypeException(type) ? { type } : {}) });
  }

  @Post("exceptions/:id/resoudre")
  @HttpCode(200)
  async resoudre(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(resoudreBody)) b: z.infer<typeof resoudreBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "exception_resolue", id.slice(0, 40));
    return this.supervision.resoudre(id, user.email, b.note ?? null);
  }

  @Post("exceptions")
  async signaler(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(signalerBody)) b: z.infer<typeof signalerBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "exception_signalee", b.type);
    return this.supervision.signaler({ type: b.type, titre: b.titre, detail: b.detail ?? null }, user.email);
  }

  @Get("negoces/fiabilite")
  async fiabilite(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.supervision.fiabilite();
  }
}
