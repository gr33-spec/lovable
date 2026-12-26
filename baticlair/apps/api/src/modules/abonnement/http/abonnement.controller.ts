import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Put, Query, Req, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { z } from "zod";
import { appliquerOffre, argumentTarif, eurosDeCentimes, offresAbonnement, prixDes, reponseAnnee } from "@baticlair/domain";
import type { AppConfig } from "../../../platform/config/config.js";
import { forbidden, notFound } from "../../../platform/errors/domain-error.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG } from "../../../platform/tokens.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { unSeulTraitement } from "../../../platform/reprise/evenements.js";
import { Public } from "../../identity/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { AbonnementService } from "../application/abonnement.service.js";
import { signatureStripeValide } from "../infrastructure/stripe.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";

const simulationBody = z.object({ issue: z.enum(["payer", "echec"]) });
/** La formule choisie ; sans corps (anciens écrans), Pro. */
// `code` (10 décembre 2026) : un code fondateur à usage unique, posé d'office sur le paiement (Pro au mois, prix de
// lancement). Avant : `avecCode`, qui ouvrait la case « code promotionnel » de Stripe pour le code commun FONDATEUR.
const payerBody = z.object({ formule: z.enum(["pro", "promax"]).optional(), periodicite: z.enum(["mensuel", "annuel"]).optional(), code: z.string().trim().max(20).optional(), retour: z.enum(["abonnement", "mon-site"]).optional() }).strict().optional();
const codeBody = z.object({ code: z.string().trim().max(20) });
const tvaBody = z.object({ tvaIntra: z.string().trim().max(20).nullable() });

/** L'instant de la requête ; `?maintenant=` seulement en test. */
const instant = (config: AppConfig, m?: string) => (config.env === "test" && m && !Number.isNaN(Date.parse(m)) ? new Date(m) : new Date());

/** « Mon abonnement » : l'état, payer (simulé ou Stripe), résilier, le n° de TVA, les factures. */
@Controller("v1/abonnement")
@UseGuards(TenantGuard)
export class AbonnementController {
  constructor(
    @Inject(AbonnementService) private readonly abonnement: AbonnementService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  vue(@Tenant() tenant: TenantContext, @Query("maintenant") m?: string) {
    return this.abonnement.vue(tenant, instant(this.config, m));
  }

  @Post("payer")
  @HttpCode(200)
  payer(@Tenant() tenant: TenantContext, @Body(new ZodPipe(payerBody)) body: z.infer<typeof payerBody>) {
    return this.abonnement.commencerPaiement(tenant, body?.formule ?? "pro", body?.periodicite ?? "mensuel", body?.code || null, body?.retour ?? "abonnement");
  }

  /**
   * « J'ai un code » ou le lien magique (10 décembre 2026) : le code est vérifié et réservé à ce compte ; la réponse dit
   * la durée (« 3 mois offerts, puis 19,90 € HT/mois à vie »). Freiné par appareil ici, et par compte dans le service.
   */
  @Throttle({ default: HOURLY(20) })
  @Post("code")
  @HttpCode(200)
  code(@Tenant() tenant: TenantContext, @Body(new ZodPipe(codeBody)) body: z.infer<typeof codeBody>) {
    return this.abonnement.verifierCode(tenant, body.code);
  }

  /** De Pro à Pro Max, au prorata (15 novembre 2026 ; avant : d'Essentiel à Pro). */
  @Post("promax")
  @HttpCode(200)
  pro(@Tenant() tenant: TenantContext, @Query("maintenant") m?: string) {
    return this.abonnement.passerProMax(tenant, instant(this.config, m));
  }

  /** La formule d'une session simulée : la page « Paiement (simulation) » dit le bon prix. */
  @Get("simulation/:session")
  async session(@Tenant() tenant: TenantContext, @Param("session") session: string) {
    return this.abonnement.formuleDeSession(tenant, session);
  }

  @Post("simulation/:session")
  @HttpCode(200)
  simuler(@Tenant() tenant: TenantContext, @Param("session") session: string, @Body(new ZodPipe(simulationBody)) body: z.infer<typeof simulationBody>, @Query("maintenant") m?: string) {
    return this.abonnement.simuler(tenant, session, body.issue, instant(this.config, m));
  }

  @Post("resilier")
  @HttpCode(200)
  resilier(@Tenant() tenant: TenantContext, @Query("maintenant") m?: string) {
    return this.abonnement.resilier(tenant, instant(this.config, m));
  }

  @Post("annuler-resiliation")
  @HttpCode(200)
  annulerResiliation(@Tenant() tenant: TenantContext, @Query("maintenant") m?: string) {
    return this.abonnement.annulerResiliation(tenant, instant(this.config, m));
  }

  @Post("portail")
  @HttpCode(200)
  portail(@Tenant() tenant: TenantContext) {
    return this.abonnement.portail(tenant);
  }

  @Put("tva")
  tva(@Tenant() tenant: TenantContext, @Body(new ZodPipe(tvaBody)) body: z.infer<typeof tvaBody>) {
    return this.abonnement.majTva(tenant, body.tvaIntra || null);
  }

  @Get("factures")
  async factures(@Tenant() tenant: TenantContext) {
    return { factures: await this.abonnement.factures(tenant) };
  }

  @Get("factures/:id/pdf")
  async facture(@Tenant() tenant: TenantContext, @Param("id") id: string, @Res() res: Response) {
    const f = await this.abonnement.facturePdf(tenant, id);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${f.nom}"`);
    res.send(Buffer.from(f.pdf));
  }
}

/** Le webhook Stripe (signé) et la tâche horaire (renouvellements simulés, fins de résiliation, rappels d'essai). */
@Controller("v1")
export class AbonnementPublicController {
  constructor(
    @Inject(AbonnementService) private readonly abonnement: AbonnementService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  /**
   * LES TARIFS PUBLICS (landing, /tarifs) : les formules proposées (Pro ; Pro Max masqué au lancement) et le prix d'un NOUVEL
   * abonnement Pro selon l'offre en cours. L'interrupteur de l'offre de lancement doit se voir vite : une minute de cache.
   */
  @Public()
  @Throttle({ default: HOURLY(600) })
  @Header("Cache-Control", "public, max-age=60")
  @Get("public/tarif")
  async tarif() {
    const r = await this.abonnement.reglages();
    return {
      argument: argumentTarif(r),
      prixHt: eurosDeCentimes(appliquerOffre(r).prixMensuelProHtCentimes),
      prixProMaxHt: eurosDeCentimes(r.prixMensuelProMaxHtCentimes),
      prixDes: prixDes(r),
      offres: offresAbonnement(r, { proMax: this.config.abonnement.proMaxPropose }),
      offreLancement: r.offreLancement,
      reponseAnnee: reponseAnnee(r.offreLancement),
    };
  }

  @Public()
  @Throttle({ default: HOURLY(3600) })
  @Post("abonnement/stripe/webhook")
  @HttpCode(200)
  async webhook(@Req() req: { rawBody?: Buffer; body?: unknown }, @Headers("stripe-signature") signature: string | undefined) {
    const stripe = this.config.abonnement.stripe;
    if (!stripe || this.config.abonnement.paiement !== "stripe") throw notFound("Route");
    if (!req.rawBody || !signatureStripeValide(stripe.webhookSecret, signature, req.rawBody)) throw forbidden("Webhook signature");
    const evt = req.body as { id: string; type: string; data: { object: Record<string, unknown> } };
    // Revue du 26 octobre 2026 : un événement renvoyé par Stripe n'est jamais traité deux fois.
    return unSeulTraitement(this.prisma, "stripe", evt.id, () => this.abonnement.webhookStripe(evt));
  }

  @Public()
  @Throttle({ default: HOURLY(120) })
  @Get("internal/abonnement")
  async tache(@Headers("authorization") authorization: string | undefined, @Query("maintenant") m?: string) {
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Scheduled task only");
    return this.abonnement.tache(instant(this.config, m));
  }
}
