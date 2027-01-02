import { Body, Controller, HttpCode, Inject, Post, Req } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { fromNodeHeaders } from "better-auth/node";
import type { IncomingHttpHeaders } from "node:http";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { entrepriseDuCompte } from "../../../platform/support/erreurs-artisan.js";
import { AUTH, CONFIG } from "../../../platform/tokens.js";
import type { Auth } from "../../identity/index.js";
import { Public } from "../../identity/index.js";
import { AudienceService } from "../application/audience.service.js";

const corps = z.object({ chemin: z.string().max(300), provenance: z.string().max(1000).optional() });

/**
 * Une visite d'une page publique (Greg, 18 décembre 2026) : envoyée par le navigateur, sans cookie de mesure. Toujours 204,
 * même refusée : la page ne dépend jamais du compteur.
 */
@Controller("v1/public/visite")
export class AudienceController {
  constructor(
    @Inject(AudienceService) private readonly audience: AudienceService,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle({ default: HOURLY(600) })
  @Post()
  @HttpCode(204)
  async visite(@Body(new ZodPipe(corps)) b: z.infer<typeof corps>, @Req() req: { headers: IncomingHttpHeaders; ip?: string }): Promise<void> {
    const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
    const hote = hoteDe(req.headers.origin);
    // L'adresse du visiteur (la première de la chaîne des relais, sinon celle de la connexion) : lue pour l'empreinte du
    // jour, jamais écrite. La langue du navigateur départage deux visiteurs derrière le même relais.
    const relais = typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]!.trim() : "";
    const langue = typeof req.headers["accept-language"] === "string" ? req.headers["accept-language"].slice(0, 60) : "";
    const qui = await this.connecte(req).catch(() => null);
    await this.audience.compter({ chemin: b.chemin, provenance: b.provenance ?? null, ip: `${relais || req.ip || ""}|${langue}`, ua, hote, qui }).catch(() => false);
  }

  private async connecte(req: { headers: IncomingHttpHeaders }): Promise<{ admin: boolean; companyId: string | null } | null> {
    if (!req.headers.cookie) return null;
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return null;
    return { admin: this.config.groupe.admins.includes(session.user.email.toLowerCase()), companyId: await entrepriseDuCompte(this.prisma, session.user.id) };
  }
}

function hoteDe(origin: string | string[] | undefined): string | null {
  if (typeof origin !== "string") return null;
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}
