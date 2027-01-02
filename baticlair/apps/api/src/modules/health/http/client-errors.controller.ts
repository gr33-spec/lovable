import { Body, Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import { fromNodeHeaders } from "better-auth/node";
import type { IncomingHttpHeaders } from "node:http";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import type { Alerter } from "../../../platform/alerts/alerter.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import type { AppLogger } from "../../../platform/logging/logger.js";
import { ALERTER, AUTH, CONFIG, LOGGER } from "../../../platform/tokens.js";
import type { AppConfig } from "../../../platform/config/config.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { entrepriseDuCompte, lienFicheArtisan, noterErreurArtisan } from "../../../platform/support/erreurs-artisan.js";
import type { Auth } from "../../identity/index.js";
import { Public } from "../../identity/index.js";

const body = z.object({
  message: z.string().min(1).max(5000),
  digest: z.string().max(100).optional(),
  path: z.string().max(2000).optional(),
});

export { scrub } from "../../../platform/support/erreurs-artisan.js";
import { scrub } from "../../../platform/support/erreurs-artisan.js";

/**
 * ERREURS DU NAVIGATEUR (audit avant commercialisation, 2026-10-11) : quand un écran casse chez un artisan, l'application
 * le signale ici ; l'équipe est prévenue par le canal des alertes (B5, au plus une fois toutes les 10 minutes).
 */
@Controller("v1/client-errors")
export class ClientErrorsController {
  constructor(
    @Inject(ALERTER) private readonly alerter: Alerter,
    @Inject(LOGGER) private readonly logger: AppLogger,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle({ default: HOURLY(30) })
  @Post()
  @HttpCode(204)
  async report(@Body(new ZodPipe(body)) b: z.infer<typeof body>, @Req() req: { headers: IncomingHttpHeaders }): Promise<void> {
    const path = scrub((b.path ?? "").split(/[?#]/)[0]!).slice(0, 120);
    const message = scrub(b.message).slice(0, 240);
    this.logger.error({ path, digest: b.digest }, `erreur navigateur : ${message}`);
    // Greg, 9 décembre 2026 : l'erreur est rattachée à l'artisan connecté (s'il l'est), avec le lien vers sa fiche.
    const qui = await this.artisanConnecte(req).catch(() => null);
    if (qui) await noterErreurArtisan(this.prisma, { companyId: qui.companyId, userId: qui.userId, sorte: "ecran", page: path || "?", message, cle: `${path} ${message}` }).catch((err: unknown) => this.logger.warn({ err }, "erreur d'écran non notée"));
    const text = `${message} (écran ${path || "?"}${b.digest ? `, réf. ${scrub(b.digest).slice(0, 20)}` : ""})${qui ? `\nFiche de l'artisan : ${lienFicheArtisan(this.config.webAppUrl, qui.companyId)}` : ""}`;
    this.alerter.alert("client_error", text, { cle: `${path} ${message}` });
  }

  /** Le compte connecté, s'il y en a un : la route reste ouverte à tous (un écran peut planter avant la connexion). */
  private async artisanConnecte(req: { headers: IncomingHttpHeaders }): Promise<{ userId: string; companyId: string } | null> {
    if (!req.headers.cookie) return null;
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return null;
    const companyId = await entrepriseDuCompte(this.prisma, session.user.id);
    return companyId ? { userId: session.user.id, companyId } : null;
  }
}
