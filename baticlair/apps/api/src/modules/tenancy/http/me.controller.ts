import { Throttle } from "@nestjs/throttler";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { Body, Controller, Delete, Get, HttpCode, Inject, Patch, Post, Put, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import { metiersCouverts, TRADES } from "@baticlair/domain";
import { z } from "zod";
import { Idempotent } from "../../../platform/http/idempotency.interceptor.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CurrentUser, type AuthenticatedUser } from "../../identity/index.js";
import { MAX_LOGO_BYTES, TenancyService } from "../application/tenancy.service.js";
import type { TenantContext } from "../domain/tenant-context.js";
import { Tenant } from "./tenant.decorator.js";
import { TenantGuard } from "./tenant.guard.js";

const trades = z.array(z.string().max(40)).max(TRADES.length);
const createCompanyBody = z.object({
  name: z.string(),
  trades: trades.optional(),
  departement: z.string().trim().max(3).nullable().optional(),
  /** Le nouvel onboarding (19 novembre 2026) : le portable, et la marque du parcours « essai ». */
  telephone: z.string().trim().max(30).nullable().optional(),
  parcours: z.enum(["essai"]).optional(),
});
const departementBody = z.object({ departement: z.string().trim().min(2).max(3) });
const tradesBody = z.object({ trades });
const field = z.string().max(400).nullable().optional();
const profileBody = z.object({ name: field, address: field, siret: field, phone: field, email: field });

@Controller("v1")
export class MeController {
  constructor(
    @Inject(TenancyService) private readonly tenancy: TenancyService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /** Qui suis-je, et à quelles entreprises ai-je accès ? (sert à l'onboarding) */
  @Get("me")
  async me(@CurrentUser() user: AuthenticatedUser) {
    const companies = await this.tenancy.listMemberships(user.userId);
    // « Compte et sécurité » ne propose « Choisir un mot de passe » qu'à un compte qui n'en a pas choisi (ancien parcours
    // « essai », A3 du 8 décembre 2026) : recette « nouvel artisan », 25 décembre 2026.
    const compte = await this.prisma.user.findUnique({ where: { id: user.userId }, select: { motDePasseChoisi: true } });
    return {
      user: { id: user.userId, email: user.email, name: user.name, emailVerified: user.emailVerified, motDePasseChoisi: compte?.motDePasseChoisi ?? true },
      companies: companies.map((c) => ({ id: c.companyId, name: c.companyName, role: c.role, trades: c.trades, prenom: c.prenom ?? null })),
    };
  }

  @Throttle({ default: HOURLY(5) })
  @Post("companies")
  @HttpCode(201)
  @Idempotent()
  async createCompany(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodPipe(createCompanyBody)) body: z.infer<typeof createCompanyBody>,
  ) {
    const c = await this.tenancy.createCompany(user.userId, body.name, body.trades ?? [], body.departement ?? null, { telephone: body.telephone ?? null, parcours: body.parcours ?? null });
    return { id: c.companyId, name: c.companyName, role: c.role, trades: c.trades };
  }

  /**
   * §52 (mission du fondateur, 2026-10-19) : « Métiers couverts » dans Compte : chaque métier, son état (brouillon, en
   * validation, relu) et ce qui le calcule (fiche au format commun ou ancien tiroir).
   */
  @Get("metiers")
  @UseGuards(TenantGuard)
  metiers() {
    // Le garde d'entreprise suffit : la liste est la même pour toutes, mais jamais sans session.
    return { metiers: metiersCouverts() };
  }

  /** Coordonnées de l'entreprise : en-tête de la demande de devis (§45.3), signature du mail (§45.2). */
  @Get("company/profile")
  @UseGuards(TenantGuard)
  profile(@Tenant() tenant: TenantContext) {
    return this.tenancy.profile(tenant);
  }

  @Patch("company/profile")
  @UseGuards(TenantGuard)
  setProfile(@Tenant() tenant: TenantContext, @Body(new ZodPipe(profileBody)) body: z.infer<typeof profileBody>) {
    return this.tenancy.setProfile(tenant, body);
  }

  @Get("company/logo")
  @UseGuards(TenantGuard)
  async logo(@Tenant() tenant: TenantContext, @Res({ passthrough: true }) res: Response) {
    const logo = await this.tenancy.logo(tenant);
    if (!logo) {
      res.status(404);
      return { error: { code: "not_found", message: "No logo" } };
    }
    res.setHeader("Content-Type", logo.type);
    res.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(logo.bytes);
  }

  /** Le logo (multipart, champ `file`) : PNG ou JPEG, 500 Ko au plus. */
  @Put("company/logo")
  @UseGuards(TenantGuard)
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_LOGO_BYTES + 1, files: 1 } }))
  async setLogo(@Tenant() tenant: TenantContext, @UploadedFile() file: { buffer: Buffer } | undefined) {
    await this.tenancy.setLogo(tenant, file ? new Uint8Array(file.buffer) : new Uint8Array());
    return this.tenancy.profile(tenant);
  }

  @Delete("company/logo")
  @UseGuards(TenantGuard)
  async removeLogo(@Tenant() tenant: TenantContext) {
    await this.tenancy.setLogo(tenant, null);
    return this.tenancy.profile(tenant);
  }

  /** Le département de l'entreprise (nouvel onboarding : celui de la carte ou celui du SIRET, au choix de l'artisan). */
  @Patch("company/departement")
  @UseGuards(TenantGuard)
  async setDepartement(@Tenant() tenant: TenantContext, @Body(new ZodPipe(departementBody)) body: z.infer<typeof departementBody>) {
    return { departement: await this.tenancy.setDepartement(tenant, body.departement) };
  }

  /** Change les métiers de l'entreprise active. */
  @Patch("company/trades")
  @UseGuards(TenantGuard)
  async setTrades(@Tenant() tenant: TenantContext, @Body(new ZodPipe(tradesBody)) body: z.infer<typeof tradesBody>) {
    return { trades: await this.tenancy.setTrades(tenant, body.trades) };
  }
}
