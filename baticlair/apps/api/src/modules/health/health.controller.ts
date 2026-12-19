import { ReglageMetiers } from "../../platform/reglages/reglage-metiers.js";
import { ReglageMissions } from "../../platform/reglages/reglage-missions.js";
import { Controller, Get, Header, Headers, Inject, Req } from "@nestjs/common";
import type { Request } from "express";
import { fromNodeHeaders } from "better-auth/node";

import { Throttle } from "@nestjs/throttler";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { EmailCapability } from "../../platform/email/email.port.js";
import { originesAcceptees, type AppConfig } from "../../platform/config/config.js";
import type { Alerter } from "../../platform/alerts/alerter.js";
import { ALERTER, AUTH, CONFIG, EMAIL_SENDER } from "../../platform/tokens.js";
import { Public, type Auth } from "../identity/index.js";

/**
 * LA SANTÉ DU SERVEUR, EN DEUX NIVEAUX (audit du 18 décembre 2026, paquet 1, point 4 : la page publique montrait tous
 * les interrupteurs de l'app). RÈGLE CHANGÉE : avant, `GET /v1/health` donnait à tout le monde la base, les origines
 * acceptées, le nom de la variable de la clé IA, les alertes et chaque réglage → un visiteur ne lit que l'état et les deux
 * réglages dont les pages sans compte ont besoin (e-mail, Missions) ; un compte connecté lit en plus les réglages qui
 * règlent ses écrans ; le détail technique (base, origines, clé IA, alertes) est à l'admin seul, `GET /v1/admin/sante`.
 */
@Controller()
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EMAIL_SENDER) private readonly email: EmailCapability,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(ALERTER) private readonly alerter: Alerter,
    @Inject(ReglageMissions) private readonly reglageMissions: ReglageMissions,
    @Inject(ReglageMetiers) private readonly reglageMetiers: ReglageMetiers,
    @Inject(AUTH) private readonly auth: Auth,
  ) {}

  private async connecte(req: Request): Promise<boolean> {
    try {
      return !!(await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) }));
    } catch {
      return false;
    }
  }

  private async reglagesDesEcrans() {
    return { email: this.email.deliversEmail, google: !!this.config.oauth.google, ai: this.config.ai.provider !== "disabled", groupe: this.config.groupe.enabled, missions: await this.reglageMissions.actif(), memoire: this.config.memoireVisible, connexions: this.config.connexionsLogiciel, chantierFictif: this.config.chantierFictif, metiersOuverts: await this.reglageMetiers.ouverts(), sitePayant: process.env.SITE_PUBLICATION_PAYANTE === "on" };
  }

  @Public()
  // Dette n° 8 (21 octobre) : lu à chaque chargement de page ; limite large par adresse et cache court côté navigateur.
  @Throttle({ default: { ttl: 3_600_000, limit: 600 } })
  // Jamais gardée par le navigateur (19 décembre 2026) : la réponse dépend de la session ; gardée 30 s, celle d'un
  // visiteur restait servie juste après la connexion et cachait aux écrans les réglages du compte.
  @Header("Cache-Control", "no-store")
  @Get("v1/health")
  async health(@Req() req: Request) {
    const ok = await this.baseRepond();
    const status = ok ? "ok" : "degrade";
    if (!(await this.connecte(req))) return { status, features: { email: this.email.deliversEmail, google: !!this.config.oauth.google, missions: await this.reglageMissions.actif() } };
    return { status, features: await this.reglagesDesEcrans() };
  }

  private async baseRepond(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  /** Le détail technique, admin seul (le garde de session réserve tout `/v1/admin/…`). */
  @Header("Cache-Control", "no-store")
  @Get("v1/admin/sante")
  async sante(@Headers("origin") origin: string | undefined) {
    const db = (await this.baseRepond()) ? "ok" : "erreur";
    // `origine` : les origines web acceptées (CORS et authentification) et celle de la requête, pour vérifier une
    // prévisualisation depuis un téléphone.
    const origine = {
      acceptees: [...this.config.webAppOrigins, ...(this.config.previewOriginPattern ? ["https://*-gr33-spec.vercel.app (prévisualisation)"] : [])],
      demande: origin ?? null,
      acceptee: originesAcceptees(this.config, origin),
    };
    // `aiKey` : le NOM de la variable d'où vient la clé de lecture (BATICLAIR_ANTHROPIC_KEY), jamais sa valeur.
    return { status: db === "ok" ? "ok" : "degrade", db, origine, features: { ...(await this.reglagesDesEcrans()), aiKey: this.config.ai.keySource, alerts: this.alerter.enabled } };
  }
}
