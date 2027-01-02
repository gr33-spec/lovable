import { EmailConfirmeGuard } from "../../../platform/http/email-confirme.guard.js";
import { IdentiteConfirmeeGuard } from "../../../platform/http/identite-confirmee.guard.js";
import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Put, Query, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import { Throttle } from "@nestjs/throttler";
import { BUTS_DEMANDE, FAMILLES_GROUPE } from "@baticlair/domain";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { DomainError, forbidden, notFound } from "../../../platform/errors/domain-error.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG } from "../../../platform/tokens.js";
import { cookieNegoce, EspaceNegoceService } from "../../groupe/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { DEVIS_MAX_OCTETS, DEVIS_MORCEAU_OCTETS, DemandePersoService } from "../application/demande-perso.service.js";

/**
 * Le nom du fichier tel que le navigateur l'envoie : multer le lit en latin1, un nom avec accents (« Devis n°125 é.pdf »)
 * arrivait déformé ; il est relu en UTF-8.
 */
const nomDuFichier = (brut: string | undefined): string => {
  if (!brut) return "devis";
  const relu = Buffer.from(brut, "latin1").toString("utf8");
  // Par précaution : ni caractère de contrôle, ni séparateur de chemin, 120 caractères au plus.
  const propre = (relu.includes("\uFFFD") ? brut : relu)
    .replace(/\p{Cc}/gu, " ")
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return propre || "devis";
};
import { DroitsService } from "../application/droits.service.js";
import { HypothesesService } from "../application/hypotheses.service.js";
import { PilotageService } from "../../pilotage/index.js";
import { CurrentUser, Public, type AuthenticatedUser } from "../../identity/index.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";

/** En test seulement : « maintenant » se règle par la requête (relances, validité, clôture). */
function instant(config: AppConfig, demande?: string): Date {
  return config.env === "test" && demande && !Number.isNaN(Date.parse(demande)) ? new Date(demande) : new Date();
}

const negoceChoisi = z.union([z.object({ supplierId: z.uuid() }), z.object({ negoceId: z.uuid() }), z.object({ nom: z.string().trim().min(1).max(120), email: z.email().max(254) })]);
const envoiBody = z.object({
  but: z.enum(BUTS_DEMANDE),
  accord: z.literal(true),
  negoces: z.array(negoceChoisi).min(1).max(20),
  dateBesoin: z.iso.date().nullable().optional(),
  message: z.string().trim().max(2000).nullable().optional(),
  articles: z.array(z.string().min(1).max(200)).max(500).optional(),
});
const destinataireBody = z.object({ recipientId: z.uuid() });
/** Le parcours du négoce (6 novembre 2026) : motif d'un refus, question, réponse de l'artisan. */
const refusBody = z.object({ motif: z.string().trim().max(300).nullable().optional() }).default({});
const precisionBody = z.object({ question: z.string().trim().min(3).max(1000) });
const depotBody = z
  .object({
    mot: z.string().trim().max(1000).optional(),
    /** Un devis envoyé en morceaux : l'identifiant de l'envoi, le nombre de morceaux et le nom du fichier. */
    envoi: z.string().regex(/^[A-Za-z0-9-]{8,64}$/).optional(),
    morceaux: z.coerce.number().int().min(1).max(10).optional(),
    nom: z.string().trim().max(200).optional(),
  })
  .default({});
const morceauBody = z.object({ envoi: z.string().regex(/^[A-Za-z0-9-]{8,64}$/), rang: z.coerce.number().int().min(0).max(9) });
const reponsePrecisionBody = z.object({ reponse: z.string().trim().min(1).max(1000) });
/** « Commander » : la date de livraison souhaitée, choisie par l'artisan. */
const commanderBody = destinataireBody.extend({ livraisonSouhaitee: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((j) => !Number.isNaN(Date.parse(`${j}T00:00:00Z`))).nullable().optional() });
const prevenirBody = z.object({ prevenir: z.boolean() });
const finEssaiBody = z.object({ email: z.email().max(254) });
const zoneTestBody = z.object({ zone: z.string().regex(/^\d[\dAB]$/), franchiLe: z.iso.datetime().nullable() });
const chiffrageBody = z.object({
  prix: z.record(z.string().max(10), z.number().min(0).max(1_000_000)),
  livraisonHt: z.number().min(0).max(100_000),
  delaiJours: z.number().int().min(0).max(365).nullable(),
  validiteJours: z.number().int().min(1).max(365),
  // Greg, 7 novembre 2026 : le coût réellement livré, sans formulaire compliqué (tout facultatif).
  livraisons: z.enum(["unique", "plusieurs"]).nullable().optional(),
  minimumCommandeHt: z.number().min(0).max(1_000_000).nullable().optional(),
  dechargement: z.string().trim().max(200).nullable().optional(),
  // Greg, 30 novembre 2026 : la case « J'accepte les conditions », obligatoire à chaque version majeure.
  conditionsAcceptees: z.boolean().optional(),
  // 1er janvier 2027 : « c'est bien le prix pour 1 pièce », après la question sur un prix unitaire hors d'échelle.
  prixConfirmes: z.boolean().optional(),
});

/**
 * RECENTRAGE (Greg, 25 octobre 2026), côté artisan : les droits (gratuit ou payant), la DEMANDE PERSO à ses négoces
 * (envoi, comparaison livraison comprise, commande, livrée) et « MES PRIX ».
 */
@Controller("v1")
@UseGuards(TenantGuard)
export class RecentrageController {
  constructor(
    @Inject(DroitsService) private readonly droits: DroitsService,
    @Inject(DemandePersoService) private readonly demandes: DemandePersoService,
  ) {}

  @Get("droits")
  mesDroits(@Tenant() tenant: TenantContext) {
    return this.droits.droits(tenant.companyId);
  }

  /** Le plafond visible (Greg, 13 décembre 2026) : la part des analyses IA du mois déjà utilisée ; `null` sans plafond. */
  @Get("analyses-du-mois")
  async analysesDuMois(@Tenant() tenant: TenantContext) {
    return { analyses: await this.droits.analysesDuMois(tenant.companyId) };
  }

  @Get("projects/:projectId/demandes-perso/negoces")
  negoces(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string) {
    return this.demandes.negocesProposes(tenant, projectId);
  }

  @Get("projects/:projectId/demandes-perso")
  duChantier(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string) {
    return this.demandes.duChantier(tenant, projectId);
  }

  @Throttle({ default: HOURLY(120) })
  @Post("projects/:projectId/demandes-perso")
  @UseGuards(IdentiteConfirmeeGuard, EmailConfirmeGuard)
  envoyer(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string, @Body(new ZodPipe(envoiBody)) body: z.infer<typeof envoiBody>) {
    return this.demandes.envoyer(tenant, projectId, {
      but: body.but,
      accord: body.accord,
      negoces: body.negoces,
      dateBesoin: body.dateBesoin ? new Date(`${body.dateBesoin}T00:00:00Z`) : null,
      message: body.message ?? null,
      ...(body.articles ? { articles: body.articles } : {}),
    });
  }

  @Get("questions-des-negoces")
  questions(@Tenant() tenant: TenantContext) {
    return this.demandes.questionsEnAttente(tenant);
  }

  @Get("demandes-perso/:id")
  vue(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    return this.demandes.vue(tenant, id);
  }

  @Post("demandes-perso/:id/commander")
  @UseGuards(IdentiteConfirmeeGuard, EmailConfirmeGuard)
  @HttpCode(200)
  commander(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(commanderBody)) body: z.infer<typeof commanderBody>) {
    return this.demandes.commander(tenant, id, body.recipientId, { livraisonSouhaitee: body.livraisonSouhaitee ?? null });
  }

  /** « C'est réglé » : le seul bouton du rappel de suivi à 7 jours (16 novembre 2026). */
  @Post("demandes-perso/:id/regle")
  @HttpCode(200)
  regler(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    return this.demandes.regler(tenant, id);
  }

  /** « Prévenir les autres négoces consultés ? » (16 novembre 2026) : oui ou non, une seule fois. */
  @Post("demandes-perso/:id/prevenir-autres")
  @HttpCode(200)
  prevenirAutres(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(prevenirBody)) body: z.infer<typeof prevenirBody>) {
    return this.demandes.prevenirAutres(tenant, id, body.prevenir);
  }

  @Post("demandes-perso/:id/livree")
  @HttpCode(200)
  livree(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(destinataireBody)) body: z.infer<typeof destinataireBody>) {
    return this.demandes.livree(tenant, id, body.recipientId);
  }

  /** La réponse de l'artisan à la précision demandée par un négoce. */
  @Post("price-request-recipients/:id/precision")
  @HttpCode(200)
  repondrePrecision(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(reponsePrecisionBody)) body: z.infer<typeof reponsePrecisionBody>) {
    return this.demandes.repondrePrecision(tenant, id, body.reponse);
  }

  @Get("mes-prix")
  mesPrix(@Tenant() tenant: TenantContext) {
    return this.demandes.mesPrix(tenant);
  }
}

/** Le CHIFFRAGE EN LIGNE SANS COMPTE (vouvoiement côté écran) : par le lien reçu, jamais un prix d'un autre négoce. */
const abonnementBody = z.object({
  departements: z.array(z.string().trim().regex(/^(\d{2}|2A|2B|97\d|98\d)$/)).min(1).max(20),
  offre: z.enum(["generaliste", "specialiste"]),
  familles: z.array(z.enum(FAMILLES_GROUPE)).max(FAMILLES_GROUPE.length).optional(),
  consentement: z.literal(true),
});

@Controller("v1/public/chiffrer")
export class ChiffrageController {
  constructor(@Inject(DemandePersoService) private readonly demandes: DemandePersoService) {}

  @Public()
  @Throttle({ default: HOURLY(120) })
  @Get(":jeton")
  page(@Param("jeton") jeton: string) {
    return this.demandes.page(jeton);
  }

  @Public()
  @Throttle({ default: HOURLY(60) })
  @Post(":jeton")
  @HttpCode(200)
  chiffrer(@Param("jeton") jeton: string, @Body(new ZodPipe(chiffrageBody)) body: z.infer<typeof chiffrageBody>) {
    return this.demandes.chiffrer(jeton, { prix: body.prix, livraisonHt: body.livraisonHt, delaiJours: body.delaiJours ?? null, validiteJours: body.validiteJours, livraisons: body.livraisons ?? null, minimumCommandeHt: body.minimumCommandeHt ?? null, dechargement: body.dechargement?.trim() || null, conditionsAcceptees: body.conditionsAcceptees, prixConfirmes: body.prixConfirmes });
  }

  /** « Recevoir les prochaines demandes des artisans de votre secteur ? » (Greg, 13 décembre 2026) : oui, en un geste. */
  @Public()
  @Throttle({ default: HOURLY(20) })
  @Post(":jeton/abonnement")
  @HttpCode(200)
  abonner(@Param("jeton") jeton: string, @Body(new ZodPipe(abonnementBody)) body: z.infer<typeof abonnementBody>) {
    return this.demandes.abonnerZone(jeton, body);
  }

  @Public()
  @Throttle({ default: HOURLY(60) })
  @Post(":jeton/refuser")
  @HttpCode(200)
  refuser(@Param("jeton") jeton: string, @Body(new ZodPipe(refusBody)) body: z.infer<typeof refusBody>) {
    return this.demandes.refuser(jeton, body.motif ?? null);
  }

  /** « Revenir sur mon refus » (Greg, 26 décembre 2026). */
  @Public()
  @Throttle({ default: HOURLY(60) })
  @Post(":jeton/reprendre")
  @HttpCode(200)
  reprendre(@Param("jeton") jeton: string) {
    return this.demandes.reprendre(jeton);
  }

  /**
   * « DÉPOSER MON DEVIS PDF » (Greg, 11 décembre 2026) : un PDF ou une photo (10 Mo au plus, type vérifié sur le contenu),
   * un mot facultatif pour l'artisan. Remplace « Je vais répondre » (supprimé : la route répond 404).
   */
  @Public()
  @Throttle({ default: HOURLY(20) })
  @Post(":jeton/devis")
  @HttpCode(200)
  @UseInterceptors(FileInterceptor("devis", { storage: memoryStorage(), limits: { fileSize: DEVIS_MAX_OCTETS + 1, files: 1, fields: 5 } }))
  deposer(@Param("jeton") jeton: string, @Body(new ZodPipe(depotBody)) body: z.infer<typeof depotBody>, @UploadedFile() devis: { buffer: Buffer; originalname: string } | undefined) {
    const envoi = !devis && body.envoi && body.morceaux ? { id: body.envoi, morceaux: body.morceaux, nom: body.nom || "devis" } : null;
    return this.demandes.deposerDevis(jeton, devis ? { nom: nomDuFichier(devis.originalname), octets: devis.buffer } : null, body.mot ?? null, envoi);
  }

  /**
   * Un morceau d'un devis de plus de 3 Mo (Greg, 12 décembre 2026) : Vercel refuse toute requête de plus de 4,5 Mo avant
   * l'API ; l'écran découpe le fichier, chaque morceau passe, le dépôt les recolle.
   */
  @Public()
  @Throttle({ default: HOURLY(120) })
  @Post(":jeton/devis/morceau")
  @HttpCode(200)
  @UseInterceptors(FileInterceptor("morceau", { storage: memoryStorage(), limits: { fileSize: DEVIS_MORCEAU_OCTETS + 1, files: 1, fields: 3 } }))
  morceau(@Param("jeton") jeton: string, @Body(new ZodPipe(morceauBody)) body: z.infer<typeof morceauBody>, @UploadedFile() morceau: { buffer: Buffer } | undefined) {
    return this.demandes.recevoirMorceau(jeton, body.envoi, body.rang, morceau?.buffer ?? null);
  }

  /** « Voir la demande (PDF) » : le PDF tel qu'il est parti, par le seul lien du négoce. */
  @Public()
  @Throttle({ default: HOURLY(60) })
  @Get(":jeton/demande.pdf")
  async demandePdf(@Param("jeton") jeton: string, @Res() res: Response) {
    const pdf = await this.demandes.pdfDemande(jeton);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${pdf.filename.replace(/[^\w.-]/g, "_")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(Buffer.from(pdf.bytes));
  }

  /** « J'ai besoin d'une précision » : la question part à l'artisan. */
  @Public()
  @Throttle({ default: HOURLY(30) })
  @Post(":jeton/precision")
  @HttpCode(200)
  precision(@Param("jeton") jeton: string, @Body(new ZodPipe(precisionBody)) body: z.infer<typeof precisionBody>) {
    return this.demandes.demanderPrecision(jeton, body.question);
  }

  @Public()
  @Throttle({ default: HOURLY(60) })
  @Post(":jeton/confirmer")
  @HttpCode(200)
  confirmer(@Param("jeton") jeton: string) {
    return this.demandes.confirmer(jeton);
  }
}

/** « Vos résultats » dans l'espace négoce (session du négoce), et la tâche planifiée des relances. */
@Controller("v1")
export class RecentrageNegoceController {
  constructor(
    @Inject(DemandePersoService) private readonly demandes: DemandePersoService,
    @Inject(EspaceNegoceService) private readonly espace: EspaceNegoceService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(DroitsService) private readonly droits: DroitsService,
  ) {}

  @Public()
  @Throttle({ default: HOURLY(300) })
  @Get("negoce/resultats")
  async resultats(@Headers("cookie") cookie: string | undefined) {
    const s = await this.espace.session(cookieNegoce(cookie));
    if (!s) throw new DomainError("unauthenticated", "Négoce session required");
    return this.demandes.resultatsNegoce(s.compteId);
  }

  /**
   * Parcours e2e seulement (`NODE_ENV=test`, secret de la tâche) : la date de franchissement du seuil d'une zone, pour
   * jouer le gratuit (seuil franchi depuis longtemps) ou le préavis de 30 jours. En ligne, la route n'existe pas (404).
   */
  @Public()
  @Post("internal/test/zone")
  @HttpCode(200)
  async zoneDeTest(@Headers("authorization") authorization: string | undefined, @Body(new ZodPipe(zoneTestBody)) body: z.infer<typeof zoneTestBody>) {
    if (this.config.env !== "test") throw notFound("Route");
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Test only");
    await this.droits.fixerSeuilFranchi(body.zone, body.franchiLe ? new Date(body.franchiLe) : null);
    return { fait: true };
  }

  /** Parcours e2e seulement : l'essai de ce compte s'arrête, pour jouer le gratuit. */
  @Public()
  @Post("internal/test/fin-essai")
  @HttpCode(200)
  async finEssaiDeTest(@Headers("authorization") authorization: string | undefined, @Body(new ZodPipe(finEssaiBody)) body: z.infer<typeof finEssaiBody>) {
    if (this.config.env !== "test") throw notFound("Route");
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Test only");
    return { fait: await this.droits.finirEssaiDe(body.email) };
  }

  @Public()
  @Throttle({ default: HOURLY(120) })
  @Get("internal/demandes-perso")
  tache(@Headers("authorization") authorization: string | undefined, @Query("maintenant") m?: string) {
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Scheduled task only");
    return this.demandes.tache(instant(this.config, m));
  }
}

const inscriptionsBody = z.object({ gratuitesOuvertes: z.boolean() });

/** L'admin (double authentification) : les hypothèses de lancement, le coût IA des comptes gratuits, les inscriptions. */
@Controller("v1/admin/pilotage")
export class HypothesesController {
  constructor(
    @Inject(PilotageService) private readonly pilotage: PilotageService,
    @Inject(HypothesesService) private readonly hypotheses: HypothesesService,
  ) {}

  @Get("hypotheses")
  async lesHypotheses(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.hypotheses.hypotheses();
  }

  @Get("cout-ia-gratuits")
  async coutIa(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.hypotheses.coutIaGratuits();
  }

  @Get("inscriptions")
  async inscriptions(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.hypotheses.inscriptions();
  }

  @Put("inscriptions")
  async changerInscriptions(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(inscriptionsBody)) body: z.infer<typeof inscriptionsBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "inscriptions", body.gratuitesOuvertes ? "ouvertes" : "fermees");
    return this.hypotheses.changerInscriptions(body.gratuitesOuvertes);
  }
}
