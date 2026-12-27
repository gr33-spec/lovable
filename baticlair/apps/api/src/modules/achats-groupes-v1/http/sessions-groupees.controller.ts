import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Patch, Post, Put, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { EmailConfirmeGuard } from "../../../platform/http/email-confirme.guard.js";
import { IdentiteConfirmeeGuard } from "../../../platform/http/identite-confirmee.guard.js";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { memoryStorage } from "multer";
import { z } from "zod";
import { MINIMUM_ARTISANS_PLANCHER, TYPES_ALERTE_GROUPE } from "@baticlair/domain";
import type { AppConfig } from "../../../platform/config/config.js";
import { forbidden, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG } from "../../../platform/tokens.js";
import { CurrentUser, Public, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../../pilotage/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { AchatsGroupesV1Service } from "../application/achats-groupes-v1.service.js";
import { OFFRE_MORCEAU_OCTETS, OFFRE_PDF_MAX_OCTETS, SessionsGroupeesService } from "../application/sessions-groupees.service.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";

const depotBody = z.object({ depot: z.boolean() });
const commanderBody = z.object({ chez: z.string().min(1).max(200), livraisonSouhaitee: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const idEnvoi = z.string().regex(/^[A-Za-z0-9-]{8,64}$/);
const morceauBody = z.object({ envoi: idEnvoi, rang: z.coerce.number().int().min(0).max(9) });
const envoiBody = z.object({ envoi: idEnvoi, morceaux: z.coerce.number().int().min(1).max(10), nom: z.string().trim().min(1).max(200) });
const dep = z.string().trim().regex(/^(\d{2}|2A|2B|97\d)$/);
const familleBody = z.object({ metier: z.string().min(2).max(40), nom: z.string().trim().min(2).max(60), departements: z.array(dep).min(1).max(30), rythmeJours: z.number().int().min(7).max(90), minimumArtisans: z.number().int().min(MINIMUM_ARTISANS_PLANCHER).max(50) });
const familleModif = z.object({ nom: z.string().trim().min(2).max(60).optional(), departements: z.array(dep).min(1).max(30).optional(), rythmeJours: z.number().int().min(7).max(90).optional(), minimumArtisans: z.number().int().min(MINIMUM_ARTISANS_PLANCHER).max(50).optional(), actif: z.boolean().optional(), misEnAvant: z.boolean().optional() });
const referenceBody = z.object({ type: z.string().min(1).max(40), attributs: z.record(z.string().max(40), z.string().trim().max(60)), uniteComparaison: z.string().min(1).max(10), libelle: z.string().trim().max(120).nullish() });
const referenceModif = z.object({ libelle: z.string().trim().min(2).max(120).optional(), actif: z.boolean().optional(), ordre: z.number().int().min(0).max(999).optional() });
const reglagesBody = z.object({ delaiNegocesJoursOuvres: z.number().int().min(1).max(15), maxNegoces: z.number().int().min(1).max(20), seuilInhabituelM2: z.number().int().min(100).max(100000).optional(), pauseFetes: z.object({ active: z.boolean(), du: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/), au: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) }).optional() });
const invitationsBody = z.object({ supplierIds: z.array(z.uuid()).max(10) });
const validationBody = z.object({ offreId: z.uuid().nullable() });
const motifBody = z.object({ motif: z.string().trim().min(3).max(300) });
const ecartBody = z.object({ raison: z.string().trim().max(200).default(""), ecartee: z.boolean().default(true) });

/** L'artisan dans SA session : inviter ses négoces, « J'ai commandé ✓ », passer à la session suivante. */
@Controller("v1/ag")
@UseGuards(TenantGuard)
export class SessionsArtisanController {
  constructor(
    @Inject(AchatsGroupesV1Service) private readonly ag: AchatsGroupesV1Service,
    @Inject(SessionsGroupeesService) private readonly sessions: SessionsGroupeesService,
  ) {}

  @Put("besoins/:id/invitations")
  invitations(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(invitationsBody)) b: z.infer<typeof invitationsBody>) {
    this.ag.exigerActif();
    return this.sessions.inviter(t, id, b.supplierIds);
  }

  /** « Commander » : le bon de commande part au négoce, comme pour un devis (Greg, 27 décembre 2026). */
  @Post("besoins/:id/commander")
  @UseGuards(IdentiteConfirmeeGuard, EmailConfirmeGuard)
  @HttpCode(200)
  commander(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(commanderBody)) b: z.infer<typeof commanderBody>) {
    this.ag.exigerActif();
    return this.sessions.commander(t, id, b);
  }

  /** « Je viens chercher au dépôt » (ou « Finalement, livrez-moi ») : après le choix du négoce, jusqu'à la commande. */
  @Post("besoins/:id/depot")
  @HttpCode(200)
  depot(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(depotBody)) b: z.infer<typeof depotBody>) {
    this.ag.exigerActif();
    return this.sessions.choisirDepot(t, id, b.depot);
  }

  /** La vignette des alertes du groupé (accueil, onglet Groupés) : une seule à la fois. */
  @Get("alerte")
  alerte(@Tenant() t: TenantContext) {
    this.ag.exigerActif();
    return this.sessions.vignette(t);
  }

  @Post("alerte/:id/fermer")
  @HttpCode(200)
  fermerAlerte(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.sessions.fermerVignette(t, id);
  }

  @Post("besoins/:id/session-suivante")
  @HttpCode(200)
  suivante(@Tenant() t: TenantContext, @Param("id") id: string) {
    this.ag.exigerActif();
    return this.sessions.passerALaSuivante(t, id);
  }
}

/** L'admin Mobiiz : le catalogue (sans code), les réglages, les sessions, les offres, la validation et la transmission. */
@Controller("v1/admin/ag/sessions")
export class SessionsAdminController {
  constructor(
    @Inject(SessionsGroupeesService) private readonly sessions: SessionsGroupeesService,
    @Inject(PilotageService) private readonly pilotage: PilotageService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** La vraie production refuse les gestes « maintenant » (essais) ; la prévisualisation (test.mobiiz.fr) les permet. */
  private get production() {
    return this.config.env === "production" && !this.config.previewOriginPattern;
  }

  @Get("catalogue")
  async catalogue(@CurrentUser() u: AuthenticatedUser) {
    await this.pilotage.exiger(u);
    return this.sessions.adminCatalogue();
  }

  @Post("familles")
  async creerFamille(@CurrentUser() u: AuthenticatedUser, @Body(new ZodPipe(familleBody)) b: z.infer<typeof familleBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_famille_creee", b.nom);
    return this.sessions.creerFamille(b);
  }

  @Patch("familles/:id")
  async modifierFamille(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(familleModif)) b: z.infer<typeof familleModif>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, b.actif === true ? "ags_famille_activee" : b.actif === false ? "ags_famille_en_pause" : "ags_famille_modifiee", id);
    return this.sessions.modifierFamille(id, b);
  }

  @Post("familles/:id/references")
  async ajouterReference(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(referenceBody)) b: z.infer<typeof referenceBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_reference_ajoutee", id);
    return this.sessions.ajouterReference(id, { type: b.type, attributs: b.attributs, uniteComparaison: b.uniteComparaison, libelle: b.libelle ?? null });
  }

  @Patch("references/:id")
  async modifierReference(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(referenceModif)) b: z.infer<typeof referenceModif>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_reference_modifiee", id);
    return this.sessions.modifierReference(id, b);
  }

  @Post("regroupements")
  @HttpCode(200)
  async ouvrirRegroupement(
    @CurrentUser() u: AuthenticatedUser,
    @Body(new ZodPipe(z.object({ referenceId: z.uuid(), departement: dep }))) b: { referenceId: string; departement: string },
  ) {
    await this.pilotage.exiger(u);
    const achat = await this.sessions.ouvrirRegroupement(b.referenceId, b.departement);
    await this.pilotage.journal(u, "ags_regroupement_ouvert", achat.id);
    return achat;
  }

  @Put("reglages")
  async reglages(@CurrentUser() u: AuthenticatedUser, @Body(new ZodPipe(reglagesBody)) b: z.infer<typeof reglagesBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_reglages", `${b.delaiNegocesJoursOuvres},${b.maxNegoces},${b.seuilInhabituelM2 ?? ""},${b.pauseFetes ? `${b.pauseFetes.active ? "pause" : "sans pause"} ${b.pauseFetes.du}→${b.pauseFetes.au}` : ""}`);
    return this.sessions.majReglages(b);
  }

  @Get()
  async liste(@CurrentUser() u: AuthenticatedUser) {
    await this.pilotage.exiger(u);
    return { ...(await this.sessions.adminSessions()), statistiques: await this.sessions.statistiques() };
  }

  @Get(":id")
  async detail(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(u);
    return this.sessions.adminSession(id);
  }

  /** « Envoyer les alertes du groupé maintenant » (site de test : les tâches planifiées n'y tournent pas). */
  @Post("alertes/maintenant")
  @HttpCode(200)
  async alertesMaintenant(@CurrentUser() u: AuthenticatedUser) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_alertes_maintenant", "alertes");
    return this.sessions.alertesMaintenant(this.production);
  }

  /** SURVEILLANCE (Greg, 18 décembre 2026) : le motif va toujours au journal de l'admin. */
  @Post("besoins/:id/retrait")
  @HttpCode(200)
  async retirerParticipation(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(motifBody)) b: z.infer<typeof motifBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_participation_retiree", `${id} · ${b.motif}`);
    return this.sessions.retirerParAdmin(id, b.motif);
  }

  @Post("entreprises/:id/blocage")
  @HttpCode(200)
  async bloquer(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(motifBody)) b: z.infer<typeof motifBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_compte_bloque", `${id} · ${b.motif}`);
    return this.sessions.bloquerEntreprise(id, b.motif);
  }

  @Post(":id/cloture")
  @HttpCode(200)
  async cloture(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_cloture_maintenant", id);
    return this.sessions.cloturerMaintenant(id, this.production);
  }

  @Post(":id/relance")
  @HttpCode(200)
  async relance(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_relance_maintenant", id);
    return this.sessions.relancerMaintenant(id, this.production);
  }

  @Post(":id/fin-du-delai")
  @HttpCode(200)
  async finDuDelai(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, "ags_fin_du_delai", id);
    return this.sessions.finDuDelaiMaintenant(id, this.production);
  }

  @Post(":id/validation")
  @HttpCode(200)
  async valider(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(validationBody)) b: z.infer<typeof validationBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, b.offreId ? "ags_offre_validee" : "ags_sans_offre", id);
    return this.sessions.valider(id, b.offreId, u.email);
  }

  @Post("offres/:id/ecart")
  @HttpCode(200)
  async ecarter(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(ecartBody)) b: z.infer<typeof ecartBody>) {
    await this.pilotage.exiger(u);
    await this.pilotage.journal(u, b.ecartee ? "ags_offre_ecartee" : "ags_offre_reprise", id);
    return this.sessions.ecarterOffre(id, b.raison, b.ecartee);
  }

  @Get("offres/:id/pdf")
  async pdf(@CurrentUser() u: AuthenticatedUser, @Param("id") id: string, @Res() res: { setHeader(n: string, v: string): void; end(b: Buffer): void }) {
    await this.pilotage.exiger(u);
    const f = await this.sessions.pdfOffre(id);
    res.setHeader("content-type", "application/pdf");
    res.setHeader("content-disposition", `inline; filename="${f.nom.replace(/[^\w.-]+/g, "_")}"`);
    res.setHeader("x-content-type-options", "nosniff");
    res.end(f.contenu);
  }
}

/**
 * Le négoce : son lien sécurisé (sans compte), le formulaire et le devis PDF obligatoire. Public, limité en débit ; le
 * jeton est signé et seule son empreinte est en base.
 */
@Controller("v1/negoce-session")
export class SessionsNegoceController {
  constructor(@Inject(SessionsGroupeesService) private readonly sessions: SessionsGroupeesService) {}

  @Public()
  @Throttle({ default: HOURLY(120) })
  @Get(":jeton")
  page(@Param("jeton") jeton: string) {
    return this.sessions.pageNegoce(jeton);
  }

  @Public()
  @Throttle({ default: HOURLY(30) })
  @Post(":jeton")
  @HttpCode(200)
  @UseInterceptors(FileInterceptor("pdf", { storage: memoryStorage(), limits: { fileSize: OFFRE_PDF_MAX_OCTETS, files: 1 } }))
  deposer(@Param("jeton") jeton: string, @Body() body: { offre?: string; envoi?: string; morceaux?: string; nom?: string }, @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer } | undefined) {
    let offre: unknown;
    try {
      offre = JSON.parse(body?.offre ?? "null");
    } catch {
      throw validationFailed("Invalid offer", { reason: "offre_invalide" });
    }
    // Le devis arrivé en morceaux (25 décembre 2026) : l'identifiant de l'envoi, le nombre de morceaux, le nom du fichier.
    const lu = envoiBody.safeParse({ envoi: body?.envoi, morceaux: body?.morceaux, nom: body?.nom });
    const envoi = !file && body?.envoi ? (lu.success ? { id: lu.data.envoi, morceaux: lu.data.morceaux, nom: lu.data.nom } : null) : null;
    if (!file && body?.envoi && !envoi) throw validationFailed("Invalid upload", { reason: "envoi_incomplet", message: "L'envoi a été interrompu. Réessayez dans un instant." });
    // Un nom envoyé en UTF-8 arrive lu en latin-1 par multer : on le relit.
    const nomDe = (n: string) => (/[\u00c2-\u00f4][\u0080-\u00bf]/.test(n) ? Buffer.from(n, "latin1").toString("utf8") : n);
    return this.sessions.deposerOffre(jeton, offre, file ? { nom: nomDe(file.originalname), type: file.mimetype, contenu: file.buffer } : null, envoi);
  }

  /** Un morceau du devis PDF (3 Mo au plus) : Vercel refuse toute requête de plus de 4,5 Mo avant l'API. */
  @Public()
  @Throttle({ default: HOURLY(120) })
  @Post(":jeton/morceau")
  @HttpCode(200)
  @UseInterceptors(FileInterceptor("morceau", { storage: memoryStorage(), limits: { fileSize: OFFRE_MORCEAU_OCTETS + 1, files: 1, fields: 3 } }))
  morceau(@Param("jeton") jeton: string, @Body(new ZodPipe(morceauBody)) body: z.infer<typeof morceauBody>, @UploadedFile() morceau: { buffer: Buffer } | undefined) {
    return this.sessions.recevoirMorceau(jeton, body.envoi, body.rang, morceau?.buffer ?? null);
  }

  @Public()
  @Throttle({ default: HOURLY(30) })
  @Post(":jeton/refus")
  @HttpCode(200)
  refuser(@Param("jeton") jeton: string) {
    return this.sessions.refuserConsultation(jeton);
  }

  /** « Revenir sur mon refus » (Greg, 26 décembre 2026). */
  @Public()
  @Throttle({ default: HOURLY(30) })
  @Post(":jeton/reprendre")
  @HttpCode(200)
  reprendre(@Param("jeton") jeton: string) {
    return this.sessions.reprendreConsultation(jeton);
  }
}

/**
 * PARCOURS DE TEST SEULEMENT (Greg, 29 novembre 2026 : seul le catalogue actif se groupe). Les parcours e2e ouvrent un
 * catalogue de test dans LEUR département (une référence ouverte par produit). N'existe qu'en `NODE_ENV=test`, derrière le
 * secret de la tâche ; en ligne, la route répond 404.
 */
@Controller("v1/internal/test")
export class CatalogueDeTestController {
  constructor(
    @Inject(SessionsGroupeesService) private readonly sessions: SessionsGroupeesService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Post("catalogue-groupe")
  @HttpCode(200)
  async catalogue(@Headers("authorization") authorization: string | undefined, @Body(new ZodPipe(z.object({ departement: dep }))) b: { departement: string }) {
    if (this.config.env !== "test") throw notFound("Route");
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Test catalogue");
    return this.sessions.catalogueDeTest(b.departement);
  }

  /** Une alerte du groupé, tout de suite, pour une entreprise (parcours automatiques ; jamais en ligne). */
  @Public()
  @Post("alerte-groupe")
  @HttpCode(200)
  async alerte(@Headers("authorization") authorization: string | undefined, @Body(new ZodPipe(z.object({ companyId: z.uuid(), departement: dep, type: z.enum(TYPES_ALERTE_GROUPE) }))) b: { companyId: string; departement: string; type: (typeof TYPES_ALERTE_GROUPE)[number] }) {
    if (this.config.env !== "test") throw notFound("Route");
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Test alerte");
    return this.sessions.alerteDEssai(b.companyId, b.departement, b.type);
  }

  /** Le code SMS du groupé, allumé ou coupé pour la suite des parcours (jamais en ligne : `NODE_ENV=test` seulement). */
  @Public()
  @Post("code-sms")
  @HttpCode(200)
  codeSms(@Headers("authorization") authorization: string | undefined, @Body(new ZodPipe(z.object({ actif: z.boolean() }))) b: { actif: boolean }) {
    if (this.config.env !== "test") throw notFound("Route");
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Test code SMS");
    process.env.CODE_SMS_GROUPE = b.actif ? "on" : "off";
    return { actif: b.actif };
  }
}
