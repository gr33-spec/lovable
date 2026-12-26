import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, NotFoundException, Param, Patch, Post, Put, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { memoryStorage } from "multer";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { forbidden } from "../../../platform/errors/domain-error.js";
import { exigerDeuxFacteurs } from "../../../platform/http/deux-facteurs.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";
import { exigerTurnstile } from "../../../platform/http/turnstile.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { qrSvg } from "../../../platform/qr/qr.js";
import { currentRequestContext } from "../../../platform/logging/request-context.js";
import { AUTH, CONFIG } from "../../../platform/tokens.js";
import type { Auth } from "../../identity/index.js";
import { Public } from "../../identity/index.js";
import { COMPANY_HEADER, Tenant, TenancyService, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { MOTIFS_SIGNALEMENT_PAGE, PageEntrepriseService } from "../application/page-entreprise.service.js";
import { PHOTO_MAX_OCTETS } from "../application/photos.js";
import { StockageLocal } from "../infrastructure/stockage-photos.js";
import { STOCKAGE_PAGES } from "../tokens.js";

const texte = (max: number) => z.string().max(max * 2).nullable().optional();
const corpsReglages = z.object({
  visible: z.boolean().optional(),
  couleur: z.string().max(20).nullable().optional(),
  couleurBoutons: z.string().max(20).nullable().optional(),
  modele: z.string().max(30).nullable().optional(),
  photoDefaut: z.string().max(40).nullable().optional(),
  prestations: z.array(z.object({ titre: z.string().max(200), texte: z.string().max(600).nullish() })).max(12).optional(),
  titrePersonnalise: texte(90),
  accroche: texte(90),
  presentation: texte(900),
  telephone: texte(25),
  // La zone en choix simples (Greg, 7 décembre 2026) ; l'ancien texte libre « zone » n'est plus accepté.
  zoneIntervention: z
    .discriminatedUnion("mode", [
      z.object({ mode: z.literal("ville"), ville: z.string().trim().min(1).max(80), codePostal: z.string().regex(/^\d{5}$/).nullish(), rayonKm: z.number().int() }),
      z.object({ mode: z.literal("departements"), departements: z.array(z.string().max(3)).min(1).max(12) }),
    ])
    .optional(),
  horaires: texte(200),
  siteWeb: texte(200),
  lienGoogle: texte(500),
  // Les réseaux sociaux (Greg, 11 décembre 2026) : un lien ou « @nom » chacun ; vide = retiré.
  reseaux: z.object({ facebook: texte(300), instagram: texte(300), tiktok: texte(300), linkedin: texte(300), youtube: texte(300) }).optional(),
  engagements: z.array(z.string().max(60)).max(10).optional(),
  creeeEn: z.number().int().nullable().optional(),
  certifications: z.array(z.string().max(120)).max(20).optional(),
  afficherAdresse: z.boolean().optional(),
  masquerBadgeVerifie: z.boolean().optional(),
});
const corpsAdresse = z.object({ adresse: z.string().trim().min(1).max(80) });
/** Les détails d'un chantier (Greg, 5 décembre 2026), tous facultatifs. */
const detailsChantier = {
  commune: z.string().max(200).nullish(),
  annee: z.number().int().nullish(),
  typeTravaux: z.string().max(200).nullish(),
  descriptif: z.string().max(2000).nullish(),
};
const corpsNouveauChantier = z.object({ titre: z.string().max(200), ...detailsChantier });
const corpsChantier = z.object({ titre: z.string().max(200).optional(), ...detailsChantier, avantApres: z.boolean().optional() });
// Le cadrage au doigt d'une photo d'avant / après (Greg, 10 décembre 2026) ; relu et borné par le domaine.
const corpsCadrage = z.object({ cadrage: z.object({ x: z.number(), y: z.number(), zoom: z.number() }) });
const corpsLegende = z.object({ legende: z.string().max(240).nullable() });
const corpsOrdre = z.object({ ids: z.array(z.string().max(40)).max(40) });
// Greg, 6 décembre 2026 : le formulaire peut arriver en multipart (avec la photo facultative) ; un champ laissé vide
// arrive alors en chaîne vide, lue comme absente.
const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
const corpsContact = z.object({
  nom: z.string().trim().min(2).max(80),
  telephone: z.preprocess(vide, z.string().trim().max(25).nullish()),
  email: z.preprocess(vide, z.email().max(200).nullish()),
  commune: z.preprocess(vide, z.string().trim().max(80).nullish()),
  message: z.string().trim().min(5).max(2000),
});
const corpsSignalement = z.object({ motif: z.enum(MOTIFS_SIGNALEMENT_PAGE.map((m) => m.id) as [string, ...string[]]), precision: z.string().trim().max(1000).nullish() });
const corpsMasquage = z.object({ masquer: z.boolean(), motif: z.string().trim().max(300).nullish() });

/** Les réglages de SA page : seule l'entreprise active (`x-company-id`, membre vérifié par le garde) les lit et les change. */
@Controller("v1/ma-page")
@UseGuards(TenantGuard)
export class MaPageController {
  constructor(
    @Inject(PageEntrepriseService) private readonly pages: PageEntrepriseService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  lire(@Tenant() t: TenantContext) {
    return this.pages.maPage(t);
  }

  /** Où en est le site, pour la carte de l'accueil : ne crée rien. */
  @Get("etat")
  etat(@Tenant() t: TenantContext) {
    return this.pages.etatDuSite(t);
  }

  @Patch()
  modifier(@Tenant() t: TenantContext, @Body(new ZodPipe(corpsReglages)) b: z.infer<typeof corpsReglages>) {
    // Champ par champ (l'hébergeur compile en mode non strict, cf. CLAUDE.md).
    return this.pages.modifier(t, {
      ...(b.visible !== undefined ? { visible: b.visible } : {}),
      ...(b.couleur !== undefined ? { couleur: b.couleur } : {}),
      ...(b.couleurBoutons !== undefined ? { couleurBoutons: b.couleurBoutons } : {}),
      ...(b.modele !== undefined ? { modele: b.modele } : {}),
      ...(b.photoDefaut !== undefined ? { photoDefaut: b.photoDefaut } : {}),
      ...(b.prestations !== undefined ? { prestations: b.prestations.map((x) => ({ titre: x.titre, texte: x.texte ?? "" })) } : {}),
      ...(b.accroche !== undefined ? { accroche: b.accroche } : {}),
      ...(b.presentation !== undefined ? { presentation: b.presentation } : {}),
      ...(b.telephone !== undefined ? { telephone: b.telephone } : {}),
      ...(b.zoneIntervention !== undefined ? { zoneIntervention: b.zoneIntervention.mode === "ville" ? { mode: "ville" as const, ville: b.zoneIntervention.ville, codePostal: b.zoneIntervention.codePostal ?? null, rayonKm: b.zoneIntervention.rayonKm } : { mode: "departements" as const, departements: b.zoneIntervention.departements } } : {}),
      ...(b.horaires !== undefined ? { horaires: b.horaires } : {}),
      ...(b.siteWeb !== undefined ? { siteWeb: b.siteWeb } : {}),
      ...(b.lienGoogle !== undefined ? { lienGoogle: b.lienGoogle } : {}),
      ...(b.reseaux !== undefined ? { reseaux: Object.fromEntries(Object.entries(b.reseaux).filter(([, v]) => v !== undefined)) as Record<string, string | null> } : {}),
      ...(b.engagements !== undefined ? { engagements: b.engagements } : {}),
      ...(b.creeeEn !== undefined ? { creeeEn: b.creeeEn } : {}),
      ...(b.certifications !== undefined ? { certifications: b.certifications } : {}),
      ...(b.afficherAdresse !== undefined ? { afficherAdresse: b.afficherAdresse } : {}),
      ...(b.titrePersonnalise !== undefined ? { titrePersonnalise: b.titrePersonnalise } : {}),
      ...(b.masquerBadgeVerifie !== undefined ? { masquerBadgeVerifie: b.masquerBadgeVerifie } : {}),
    });
  }

  /** « Publier » (Greg, 27 novembre 2026) : le brouillon devient le site en ligne. */
  @Post("publication")
  publier(@Tenant() t: TenantContext) {
    return this.pages.publier(t);
  }

  /** Le paiement lancé depuis « Publier » a été abandonné ou refusé : le site ne se publiera pas tout seul plus tard. */
  @Delete("publication/apres-paiement")
  oublierPublicationApresPaiement(@Tenant() t: TenantContext) {
    return this.pages.oublierPublicationApresPaiement(t);
  }

  /** Retirer le site de la ligne ; rien n'est effacé. */
  @Delete("publication")
  depublier(@Tenant() t: TenantContext) {
    return this.pages.depublier(t);
  }

  @Put("adresse")
  changerAdresse(@Tenant() t: TenantContext, @Body(new ZodPipe(corpsAdresse)) b: z.infer<typeof corpsAdresse>) {
    return this.pages.changerAdresse(t, b.adresse);
  }

  /** « Partager » : le QR code de l'adresse de la page (SVG, généré par le code, aucun service tiers). */
  @Get("qr.svg")
  async qr(@Tenant() t: TenantContext, @Res() res: Response) {
    const [adresse] = await this.pages.adressesARafraichir(t.companyId);
    if (!adresse) throw new NotFoundException();
    res.setHeader("Content-Type", "image/svg+xml");
    res.setHeader("Cache-Control", "private, max-age=300");
    res.send(qrSvg(`${this.config.webAppUrl.replace(/\/$/, "")}/e/${adresse}`, 240));
  }

  /** Pour le site : les adresses dont le cache est à régénérer après un changement. */
  @Get("adresses")
  async adresses(@Tenant() t: TenantContext) {
    return { adresses: await this.pages.adressesARafraichir(t.companyId) };
  }

  /** « J'ai le droit de publier ces photos » : une fois, daté. */
  @Post("accord-photos")
  @HttpCode(200)
  accordPhotos(@Tenant() t: TenantContext) {
    return this.pages.accorderPhotos(t);
  }

  /** Une photo (multipart, champ `file`), `role` galerie ou couverture ; traitée en arrière-plan (statut « traitement »). */
  @Throttle({ default: HOURLY(120) })
  @Post("photos")
  @HttpCode(202)
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: PHOTO_MAX_OCTETS + 1, files: 1 } }))
  ajouterPhoto(@Tenant() t: TenantContext, @UploadedFile() file: { buffer: Buffer } | undefined, @Body() b: { role?: string; legende?: string; realisationId?: string }) {
    const role = b?.role === "couverture" ? "couverture" : b?.role === "equipe" ? "equipe" : b?.role === "avant" ? "avant" : b?.role === "apres" ? "apres" : "galerie";
    return this.pages.ajouterPhoto(t, file?.buffer ?? Buffer.alloc(0), role, typeof b?.legende === "string" ? b.legende : null, typeof b?.realisationId === "string" && b.realisationId ? b.realisationId : null);
  }

  @Delete("equipe")
  retirerEquipe(@Tenant() t: TenantContext) {
    return this.pages.retirerPhotoEquipe(t);
  }

  /** Les chantiers réalisés : créer (titre), renommer, réordonner, retirer (ses photos avec). */
  @Post("realisations")
  @HttpCode(201)
  creerRealisation(@Tenant() t: TenantContext, @Body(new ZodPipe(corpsNouveauChantier)) b: z.infer<typeof corpsNouveauChantier>) {
    return this.pages.creerRealisation(t, b.titre, { commune: b.commune, annee: b.annee, typeTravaux: b.typeTravaux, descriptif: b.descriptif });
  }

  @Put("realisations/ordre")
  ordonnerRealisations(@Tenant() t: TenantContext, @Body(new ZodPipe(corpsOrdre)) b: z.infer<typeof corpsOrdre>) {
    return this.pages.ordonnerRealisations(t, b.ids);
  }

  @Patch("realisations/:id")
  modifierRealisation(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(corpsChantier)) b: z.infer<typeof corpsChantier>) {
    return this.pages.modifierRealisation(t, id, { titre: b.titre, commune: b.commune, annee: b.annee, typeTravaux: b.typeTravaux, descriptif: b.descriptif, ...(b.avantApres !== undefined ? { avantApres: b.avantApres } : {}) });
  }

  @Delete("realisations/:id")
  supprimerRealisation(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.pages.supprimerRealisation(t, id);
  }

  @Put("photos/ordre")
  ordonner(@Tenant() t: TenantContext, @Body(new ZodPipe(corpsOrdre)) b: z.infer<typeof corpsOrdre>) {
    return this.pages.ordonner(t, b.ids);
  }

  @Patch("photos/:id/cadrage")
  cadrage(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(corpsCadrage)) b: z.infer<typeof corpsCadrage>) {
    return this.pages.cadrerPhoto(t, id, b.cadrage);
  }

  @Patch("photos/:id")
  legende(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(corpsLegende)) b: z.infer<typeof corpsLegende>) {
    return this.pages.modifierPhoto(t, id, b.legende);
  }

  @Delete("photos/:id")
  supprimer(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.pages.supprimerPhoto(t, id);
  }

  @Delete("couverture")
  retirerCouverture(@Tenant() t: TenantContext) {
    return this.pages.retirerCouverture(t);
  }
}

/** Les visiteurs sans compte : la page visible, son logo, le formulaire de contact et « Signaler cette page ». Rien d'autre. */
@Controller("v1/public")
export class PagesPubliquesController {
  constructor(
    @Inject(PageEntrepriseService) private readonly pages: PageEntrepriseService,
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(STOCKAGE_PAGES) private readonly stockage: unknown,
  ) {}

  @Public()
  @Get("pages/:adresse")
  async page(@Param("adresse") adresse: string, @Res({ passthrough: true }) res: Response) {
    // Jamais gardée par le réseau de l'hébergeur : le site la garde lui-même et la vide à chaque changement (`rafraichir`).
    // Avant : 60 s de cache ici, et le site relisait l'ancienne version juste après un changement (17 novembre 2026).
    res.setHeader("Cache-Control", "no-store");
    return this.pages.publique(adresse);
  }

  @Public()
  @Get("pages/:adresse/logo")
  async logo(@Param("adresse") adresse: string, @Res() res: Response) {
    const l = await this.pages.logoPublic(adresse);
    res.setHeader("Content-Type", l.type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300, stale-while-revalidate=600");
    res.send(Buffer.from(l.octets));
  }

  @Public()
  @Throttle({ default: HOURLY(10) })
  @Post("pages/:adresse/contact")
  @HttpCode(200)
  // Une photo facultative (Greg, 6 décembre 2026) : une seule, 10 Mo au plus (réduite par le navigateur avant l'envoi).
  @UseInterceptors(FileInterceptor("photo", { storage: memoryStorage(), limits: { fileSize: PHOTO_MAX_OCTETS + 1, files: 1, fields: 8 } }))
  async contact(@Param("adresse") adresse: string, @Body(new ZodPipe(corpsContact)) b: z.infer<typeof corpsContact>, @UploadedFile() photo: { buffer: Buffer } | undefined, @Headers("x-captcha-response") captcha?: string) {
    const ip = currentRequestContext()?.ip;
    await exigerTurnstile(this.config.turnstileSecret, captcha, ip);
    return this.pages.contacter(adresse, { nom: b.nom, telephone: b.telephone?.trim() || null, email: b.email ?? null, commune: b.commune?.trim() || null, message: b.message }, ip, photo?.buffer ?? null);
  }

  @Public()
  @Throttle({ default: HOURLY(10) })
  @Post("pages/:adresse/signalement")
  @HttpCode(200)
  signaler(@Param("adresse") adresse: string, @Body(new ZodPipe(corpsSignalement)) b: z.infer<typeof corpsSignalement>) {
    return this.pages.signaler(adresse, b.motif as (typeof MOTIFS_SIGNALEMENT_PAGE)[number]["id"], b.precision ?? null, currentRequestContext()?.ip);
  }

  /** Les fichiers du stockage LOCAL (développement, tests) ; en ligne, les photos sont servies par le CDN du stockage objet. */
  @Public()
  @Get("fichiers-pages/*chemin")
  async fichier(@Param("chemin") chemin: string | string[], @Res() res: Response) {
    if (!(this.stockage instanceof StockageLocal)) throw new NotFoundException();
    const cle = (Array.isArray(chemin) ? chemin.join("/") : chemin).replace(/^\/+/, "");
    if (!/^pages\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/(\d+\.(avif|webp)|partage\.jpg)$/.test(cle)) throw new NotFoundException();
    const octets = await this.stockage.lire(cle).catch(() => null);
    if (!octets) throw new NotFoundException();
    res.setHeader("Content-Type", cle.endsWith(".avif") ? "image/avif" : cle.endsWith(".webp") ? "image/webp" : "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(octets);
  }
}

/**
 * « Entre pros » (Greg, 16 novembre 2026) : réservé à une entreprise CONNECTÉE, missions ouvertes. Le bloc pros d'un site,
 * et, depuis Mission, l'adresse du site d'une entreprise. Jamais en cache partagé.
 */
@Controller("v1/pages-entreprises")
@UseGuards(TenantGuard)
export class PagesEntreprisesProsController {
  constructor(@Inject(PageEntrepriseService) private readonly pages: PageEntrepriseService) {}

  @Get("entreprise/:companyId")
  site(@Tenant() t: TenantContext, @Param("companyId") companyId: string) {
    return this.pages.siteDeLEntreprise(t, companyId);
  }

}

/**
 * Le bloc « Entre pros » d'un site (25 décembre 2026) : la page publique le demande pour chaque visiteur. Avant, un visiteur
 * sans compte recevait un refus (401), écrit en rouge dans la console de son navigateur. Maintenant : sans session, une
 * réponse vide (204), rien à afficher ; avec une session, les mêmes contrôles qu'avant (entreprise, SIRET vérifié, Mission).
 */
@Controller("v1/pages-entreprises")
export class PagesEntreprisesEntreProsController {
  constructor(
    @Inject(PageEntrepriseService) private readonly pages: PageEntrepriseService,
    @Inject(AUTH) private readonly auth: Auth,
    @Inject(TenancyService) private readonly tenancy: TenancyService,
  ) {}

  @Public()
  @Get(":adresse/entre-pros")
  async entrePros(@Req() req: Request, @Param("adresse") adresse: string, @Res({ passthrough: true }) res: Response) {
    res.setHeader("Cache-Control", "private, no-store");
    const session = await this.auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) {
      res.status(204);
      return undefined;
    }
    const t = await this.tenancy.resolveTenant(session.user.id, req.header(COMPANY_HEADER) || undefined);
    return this.pages.entrePros(t, adresse);
  }
}

/** Le ménage de la nuit (tâche planifiée, Bearer CRON_SECRET) : traces anciennes et fichiers orphelins. */
@Controller("v1/internal/pages-entreprises")
export class PagesEntreprisesTacheController {
  constructor(
    @Inject(PageEntrepriseService) private readonly pages: PageEntrepriseService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle({ default: HOURLY(30) })
  @Get("menage")
  async menage(@Headers("authorization") authorization: string | undefined, @Query("maintenant") demande?: string) {
    if (!secretInterneValide(authorization, this.config.cronSecret)) throw forbidden("Scheduled task only");
    const maintenant = this.config.env === "test" && demande && !Number.isNaN(Date.parse(demande)) ? new Date(demande) : new Date();
    return this.pages.menage(maintenant);
  }
}

/** La modération : réservée aux `GROUPE_ADMINS` (code à 6 chiffres), chaque geste au journal de l'admin. */
@Controller("v1/admin/pages-publiques")
@UseGuards(TenantGuard)
export class PagesPubliquesAdminController {
  constructor(
    @Inject(PageEntrepriseService) private readonly pages: PageEntrepriseService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private async garde(t: TenantContext): Promise<string> {
    const user = await this.prisma.user.findUnique({ where: { id: t.userId }, select: { email: true } });
    if (!user || !this.config.groupe.admins.includes(user.email.toLowerCase())) throw forbidden("Reserved to admins");
    await exigerDeuxFacteurs(this.prisma, t.userId);
    return user.email;
  }

  @Get()
  async liste(@Tenant() t: TenantContext) {
    await this.garde(t);
    return this.pages.listeAdmin();
  }

  /** Pour le site : les adresses d'une page à régénérer après un geste de l'admin. */
  @Get(":adresse/adresses")
  async adresses(@Tenant() t: TenantContext, @Param("adresse") adresse: string) {
    await this.garde(t);
    const p = await this.prisma.pageEntreprise.findUnique({ where: { adresse }, select: { companyId: true } });
    return { adresses: p ? await this.pages.adressesARafraichir(p.companyId) : [] };
  }

  @Put(":adresse/masquage")
  async masquer(@Tenant() t: TenantContext, @Param("adresse") adresse: string, @Body(new ZodPipe(corpsMasquage)) b: z.infer<typeof corpsMasquage>) {
    const email = await this.garde(t);
    const r = await this.pages.masquer(adresse, b.masquer, b.motif ?? null);
    await this.prisma.journalAdmin.create({ data: { userId: t.userId, email, action: b.masquer ? "page_publique:masquée" : "page_publique:rétablie", cible: adresse } });
    return { adresses: r.adresses };
  }

  @Post("signalements/:id/traite")
  @HttpCode(200)
  async traiter(@Tenant() t: TenantContext, @Param("id") id: string) {
    const email = await this.garde(t);
    const r = await this.pages.traiterSignalement(id);
    await this.prisma.journalAdmin.create({ data: { userId: t.userId, email, action: "page_publique:signalement traité", cible: id } });
    return r;
  }
}
