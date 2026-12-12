import { Body, Controller, HttpCode, Inject, Post } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { AUTH, CONFIG } from "../../../platform/tokens.js";
import type { Auth } from "../infrastructure/auth.js";
import { Public } from "./session.guard.js";

const corps = z.object({ email: z.string().trim().toLowerCase().email().max(200) });
/** Un seul lien par adresse toutes les 10 minutes (une saisie répétée ne remplit pas la boîte). */
const DERNIER_ENVOI = new Map<string, number>();
const ECART_MS = 10 * 60_000;

/**
 * A3 DU CHECK UX (Greg, 8 décembre 2026) : un artisan inscrit par l'ancien parcours « essai » n'a jamais choisi de mot de
 * passe. À la connexion, dès son e-mail tapé, l'écran demande ici ; si le compte n'en a pas, le lien pour le créer part
 * (le chemin de « Mot de passe oublié », qui reconnecte directement) et l'écran le dit. Un compte qui a son mot de passe,
 * ou une adresse inconnue, reçoit la même réponse neutre (`sansMotDePasse: false`) : rien d'autre n'est révélé.
 */
@Controller("v1/public/connexion")
export class SansMotDePasseController {
  constructor(
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Throttle({ default: HOURLY(20) })
  @Post("sans-mot-de-passe")
  @HttpCode(200)
  async sansMotDePasse(@Body(new ZodPipe(corps)) b: z.infer<typeof corps>): Promise<{ sansMotDePasse: boolean }> {
    const u = await this.prisma.user.findUnique({ where: { email: b.email }, select: { motDePasseChoisi: true } });
    if (!u || u.motDePasseChoisi) return { sansMotDePasse: false };
    const avant = DERNIER_ENVOI.get(b.email) ?? 0;
    if (Date.now() - avant > ECART_MS) {
      DERNIER_ENVOI.set(b.email, Date.now());
      await this.auth.api.requestPasswordReset({ body: { email: b.email, redirectTo: `${this.config.webAppUrl}/nouveau-mot-de-passe` } }).catch(() => DERNIER_ENVOI.delete(b.email));
    }
    return { sansMotDePasse: true };
  }
}
