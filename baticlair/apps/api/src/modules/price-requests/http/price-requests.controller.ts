import { Throttle } from "@nestjs/throttler";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { memoryStorage } from "multer";
import { z } from "zod";
import { COULEURS_PDF, MODELES_PDF, type CouleurPdf } from "@baticlair/domain";
import { Idempotent } from "../../../platform/http/idempotency.interceptor.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { assembleQuote, chunkedFields, UploadParts } from "../../documents/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { IdentiteConfirmeeGuard } from "../../../platform/http/identite-confirmee.guard.js";
import { emailConfirmeExige } from "../../../platform/cycle/apres-confirmation-email.js";
import { EmailConfirmeGuard } from "../../../platform/http/email-confirme.guard.js";
import { CurrentUser, type AuthenticatedUser } from "../../identity/index.js";
import { EnvoisEnAttente } from "../application/envois-en-attente.js";
import { PriceRequestsService, type PriceRequestView } from "../application/price-requests.service.js";
import { packetDocument, type ZonePdf } from "../application/supplier-packet.js";

const supplierIds = z.array(z.string()).min(1).max(20);
// Assistant (31 octobre 2026) : le modèle et la couleur du PDF se règlent ici aussi ; chaque champ est facultatif.
const apercuQuery = z.object({ modele: z.enum(MODELES_PDF).optional(), couleur: z.enum(COULEURS_PDF.map((c) => c.id) as [CouleurPdf, ...CouleurPdf[]]).optional() });
const settingsBody = z.object({ attachQuoteDetail: z.boolean().optional(), modelePdf: z.enum(MODELES_PDF).optional(), couleurPdf: z.enum(COULEURS_PDF.map((c) => c.id) as [CouleurPdf, ...CouleurPdf[]]).optional() });
const createBody = z.object({
  supplierIds,
  message: z
    .string()
    .trim()
    .max(2000)
    .nullish()
    .transform((v) => (v ? v : null)),
  dueDate: z.iso
    .date()
    .nullish()
    .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null)),
  /** §48.5 : « Envoyer une sélection à un autre fournisseur » : les articles cochés (clés de la liste). */
  articles: z.array(z.string().min(1).max(300)).min(1).max(500).optional(),
  /** Lot final, point 4 : tutoyer le négoce (vouvoiement par défaut). */
  tutoie: z.boolean().nullish(),
  /** Tri par métier : les demandes d'un même envoi portent le même lot (l'écran les suit ensemble). */
  lot: z.string().min(8).max(64).regex(/^[\w-]+$/).optional(),
});
const addBody = z.object({ supplierIds });
const repartitionBody = createBody.pick({ supplierIds: true, articles: true });
const previewBody = createBody.omit({ supplierIds: true }).extend({ destinataire: z.string().trim().max(200).nullish(), supplierId: z.string().max(60).nullish() });
const mailBody = z.object({ texte: z.string().max(5000).nullable() });
const statusBody = z.object({
  status: z.enum(["to_send", "sent", "declined"]),
});
const quoteBody = z.object(chunkedFields);
const classifyBody = z.object({ classified: z.boolean(), retainedSupplierIds: z.array(z.string()).max(20).optional() });
const orderBody = z.object({ supplierId: z.string(), outcome: z.enum(["as_is", "modified"]), text: z.string().max(20000).nullish() });
const orderDocumentBody = z.object({ ...chunkedFields, supplierId: z.string() });

/** Plafond technique de réception ; la limite métier est vérifiée par le service des documents. */
const HARD_MAX_UPLOAD_BYTES = 50_000_000;
/** Un devis photographié page par page. */
const MAX_QUOTE_PHOTOS = 10;

export function toDto(r: PriceRequestView) {
  return {
    id: r.id,
    projectId: r.projectId,
    lines: r.lines,
    message: r.message,
    dueDate: r.dueDate ? r.dueDate.toISOString().slice(0, 10) : null,
    createdAt: r.createdAt.toISOString(),
    classifiedAt: r.classifiedAt?.toISOString() ?? null,
    retainedSupplierIds: r.retainedSupplierIds,
    /** §48.5 : les articles de la liste envoyés à part ; vide = toute la liste. */
    articles: r.itemKeys,
    /** Les demandes parties ensemble par le tri par métier ; null = demande seule. */
    lot: r.lot,
    /** Les versions après l'envoi (24 décembre 2026) : la version de la liste que porte la demande, et la mise à jour qu'elle dit au négoce. */
    version: r.version ?? null,
    miseAJour: r.miseAJour ?? null,
    /** §47.5 : « commandé tel quel » ou « modifié », et les écarts avec la liste envoyée. */
    orderFeedback: r.orderFeedback,
    /** Après la commande : la date de livraison souhaitée, combien d'autres négoces ont été consultés, et le choix pris. */
    apresCommande: r.apresCommande ? { livraisonSouhaitee: r.apresCommande.livraisonSouhaitee?.toISOString().slice(0, 10) ?? null, autres: r.apresCommande.autres, autresChoix: r.apresCommande.autresChoix } : null,
    /** Le rappel de suivi à 7 jours et « C'est réglé ». */
    suivi: { rappelLe: r.suivi?.rappelLe?.toISOString() ?? null, regleLe: r.suivi?.regleLe?.toISOString() ?? null },
    packet: r.packet
      ? {
          entreprise: r.packet.entreprise,
          chantier: r.packet.chantier,
          articles: r.packet.articles,
          a_chiffrer: r.packet.a_chiffrer,
          resume: r.packet.resume,
          detail: r.packet.joindre_detail ? r.packet.detail : [],
          joindre_detail: r.packet.joindre_detail,
          croquis: r.packet.croquis ?? [],
          fournitures: r.packet.fournitures ?? [],
        }
      : null,
    /** Le document tel que le fournisseur le reçoit (§45.3), pour l'afficher sans le PDF. */
    document: r.packet ? packetDocument(r.packet) : null,
    recipients: r.recipients.map((x) => ({
      id: x.id,
      supplier: x.supplier,
      status: x.status,
      sentAt: x.sentAt?.toISOString() ?? null,
      etiquette: x.etiquette,
      rappelLe: x.rappelLe?.toISOString() ?? null,
      /** Le bon de commande est parti à ce négoce (date), sinon null. */
      commandeLe: x.commandeLe?.toISOString() ?? null,
      negoce: x.negoce
        ? {
            vaRepondreLe: x.negoce.intentionLe?.toISOString() ?? null,
            refusMotif: x.negoce.refusMotif,
            conditions: x.negoce.conditions ?? null,
            precision: x.negoce.precision ? { question: x.negoce.precision.question, demandeeLe: x.negoce.precision.demandeeLe?.toISOString() ?? null, reponse: x.negoce.precision.reponse, repondueLe: x.negoce.precision.repondueLe?.toISOString() ?? null } : null,
          }
        : null,
      document: x.document,
      email: r.emails.get(x.id) ?? null,
    })),
  };
}

@Controller("v1")
@UseGuards(TenantGuard)
export class PriceRequestsController {
  constructor(
    @Inject(PriceRequestsService)
    private readonly requests: PriceRequestsService,
    @Inject(EnvoisEnAttente) private readonly attente: EnvoisEnAttente,
    @Inject(UploadParts) private readonly uploads: UploadParts,
  ) {}

  /** Réglages des envois (§42.2) : la case « Joindre le détail du chantier », mémorisée par entreprise. */
  @Get("price-requests/settings")
  async settings(@Tenant() tenant: TenantContext) {
    return { ...(await this.requests.settings(tenant)), deliversEmail: this.requests.deliversEmail };
  }

  @Patch("price-requests/settings")
  async setSettings(@Tenant() tenant: TenantContext, @Body(new ZodPipe(settingsBody)) body: z.infer<typeof settingsBody>) {
    return { ...(await this.requests.setSettings(tenant, body)), deliversEmail: this.requests.deliversEmail };
  }

  /**
   * Le PDF « Demande de devis » (§45.3) d'une demande, pour imprimer ou transmettre au magasin ; `destinataire` = id du
   * destinataire pour son exemplaire. L'ancien chemin `commande.pdf` reste servi (liens déjà partagés).
   */
  @Get(["price-requests/:id/demande-de-devis.pdf", "price-requests/:id/commande.pdf"])
  async pdf(@Tenant() tenant: TenantContext, @Param("id") id: string, @Query("destinataire") recipientId: string | undefined, @Res({ passthrough: true }) res: Response) {
    const pdf = await this.requests.pdf(tenant, id, recipientId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${pdf.filename}"`);
    res.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(pdf.bytes);
  }

  /** Envoi par le serveur (§45) : le mail court, le PDF « Demande de devis » joint, puis « envoyée ». */
  @Throttle({ default: HOURLY(60) })
  @Post("price-request-recipients/:id/send")
  @UseGuards(IdentiteConfirmeeGuard)
  @HttpCode(200)
  async send(@Tenant() tenant: TenantContext, @CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    // « Confirme ton e-mail pour envoyer » (Greg, 26 décembre 2026) : la demande attend, puis part toute seule.
    if (!user.emailVerified && emailConfirmeExige()) throw await this.attente.mettre(tenant, id, user.email);
    return toDto(await this.requests.send(tenant, id));
  }

  /** Ce qui attend la confirmation de l'e-mail (l'écran le relit tant que l'artisan n'a pas ouvert son lien). */
  @Get("envois-en-attente")
  enAttente(@Tenant() tenant: TenantContext, @CurrentUser() user: AuthenticatedUser) {
    return this.attente.etat(tenant, user.emailVerified);
  }

  /** « Renvoyer le lien ». */
  @Throttle({ default: HOURLY(5) })
  @Post("envois-en-attente/lien")
  @HttpCode(200)
  async renvoyerLeLien(@Tenant() tenant: TenantContext, @CurrentUser() user: AuthenticatedUser) {
    return user.emailVerified ? { envoye: false } : this.attente.renvoyerLeLien(tenant, user.email);
  }

  /** Le filet de l'écran : l'adresse est confirmée mais une demande attend encore (panne pendant la confirmation). */
  @Throttle({ default: HOURLY(60) })
  @Post("envois-en-attente/partir")
  @UseGuards(IdentiteConfirmeeGuard, EmailConfirmeGuard)
  @HttpCode(200)
  partir(@Tenant() tenant: TenantContext) {
    return this.attente.partir(tenant);
  }

  /** Apparence (1er novembre 2026) : l'aperçu en direct des réglages du PDF ; `modele` et `couleur` pour essayer avant d'enregistrer. */
  @Get("price-requests/settings/apercu.pdf")
  async apercuReglages(@Tenant() tenant: TenantContext, @Query(new ZodPipe(apercuQuery)) q: z.infer<typeof apercuQuery>, @Res({ passthrough: true }) res: Response) {
    const pdf = await this.requests.apercuReglages(tenant, { modele: q.modele, couleur: q.couleur });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${pdf.filename}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Apercu-Exemple", pdf.exemple ? "1" : "0");
    return new StreamableFile(pdf.bytes);
  }

  /** « Exporter la liste en PDF » (§21.3, §45.9) : la liste validée du chantier, même PDF que celui du fournisseur, aucun prix. */
  @Get(["projects/:projectId/demande-de-devis.pdf", "projects/:projectId/commande.pdf"])
  async exportPdf(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string, @Query("apercu") apercu: string | undefined, @Res({ passthrough: true }) res: Response) {
    // « ?apercu=1 » : le PDF de l'aperçu (§50.7), aussi pour une liste pas encore validée.
    const pdf = await this.requests.exportPdf(tenant, projectId, { apercu: apercu === "1" });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${pdf.filename}"`);
    res.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(pdf.bytes);
  }

  /**
   * Assistant Mobiiz (31 octobre 2026, point 6) : les zones des lignes du PDF de l'aperçu (clé de l'article, page, rectangle
   * en points PDF), pour toucher une ligne dans le PDF et la modifier. Le même rendu que `?apercu=1`.
   */
  @Get("projects/:projectId/demande-de-devis.zones")
  async zonesPdf(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string) {
    const zones: ZonePdf[] = [];
    await this.requests.exportPdf(tenant, projectId, { apercu: true, zones });
    return { zones };
  }

  @Get("projects/:projectId/price-requests")
  async list(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string) {
    return {
      items: (await this.requests.listForProject(tenant, projectId)).map(toDto),
    };
  }

  /** L'aperçu avant envoi (§45.9) : le document tel que le fournisseur le recevra, l'objet et le mail. Rien ne part. */
  @Post("projects/:projectId/price-requests/preview")
  @HttpCode(200)
  async preview(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string, @Body(new ZodPipe(previewBody)) body: z.infer<typeof previewBody>) {
    return this.requests.preview(tenant, projectId, { message: body.message ?? null, dueDate: body.dueDate ?? null, destinataire: body.destinataire ?? null, supplierId: body.supplierId ?? null, tutoie: body.tutoie ?? null });
  }

  /** L'e-mail réécrit par l'artisan pour ce chantier (null : le texte de Mobiiz). Rend le nouvel aperçu ; rien ne part. */
  @Put("projects/:projectId/price-requests/mail")
  async modifierMail(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string, @Body(new ZodPipe(mailBody)) body: z.infer<typeof mailBody>) {
    return this.requests.modifierMail(tenant, projectId, body.texte);
  }

  /** Qui reçoit quoi, avant l'envoi : les lignes triées par métier de chaque négoce choisi. Rien n'est créé. */
  @Post("projects/:projectId/price-requests/repartition")
  @HttpCode(200)
  async repartition(@Tenant() tenant: TenantContext, @Param("projectId") projectId: string, @Body(new ZodPipe(repartitionBody)) body: z.infer<typeof repartitionBody>) {
    return this.requests.repartition(tenant, projectId, { supplierIds: body.supplierIds, ...(body.articles ? { articles: body.articles } : {}) });
  }

  @Post("projects/:projectId/price-requests")
  @UseGuards(IdentiteConfirmeeGuard)
  @HttpCode(201)
  @Idempotent()
  async create(
    @Tenant() tenant: TenantContext,
    @Param("projectId") projectId: string,
    @Body(new ZodPipe(createBody)) body: z.infer<typeof createBody>,
  ) {
    const input = { supplierIds: body.supplierIds, message: body.message ?? null, dueDate: body.dueDate ?? null, ...(body.articles ? { articles: body.articles } : {}), ...(typeof body.tutoie === "boolean" ? { tutoie: body.tutoie } : {}), ...(body.lot ? { lot: body.lot } : {}) };
    return toDto(await this.requests.create(tenant, projectId, input));
  }

  @Post("price-requests/:id/recipients")
  @UseGuards(IdentiteConfirmeeGuard)
  @HttpCode(200)
  async addSuppliers(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(addBody)) body: z.infer<typeof addBody>) {
    return toDto(await this.requests.addSuppliers(tenant, id, body.supplierIds));
  }

  @Delete("price-requests/:id")
  @HttpCode(204)
  async remove(@Tenant() tenant: TenantContext, @Param("id") id: string): Promise<void> {
    await this.requests.remove(tenant, id);
  }

  /** « Classé » (fournisseurs retenus facultatifs), ou réouverture. */
  @Patch("price-requests/:id/classification")
  async classify(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(classifyBody)) body: z.infer<typeof classifyBody>) {
    return toDto(await this.requests.classify(tenant, id, body.classified, body.retainedSupplierIds ?? []));
  }

  @Patch("price-request-recipients/:id")
  async setStatus(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(statusBody)) body: z.infer<typeof statusBody>,
  ) {
    return toDto(await this.requests.setStatus(tenant, id, body.status));
  }

  /** §47.5 : « commandé tel quel » ou « modifié » (bon de commande collé), d'un tap. */
  @Post("price-requests/:id/order")
  @UseGuards(IdentiteConfirmeeGuard)
  @HttpCode(200)
  async order(@Tenant() tenant: TenantContext, @Param("id") id: string, @Body(new ZodPipe(orderBody)) body: z.infer<typeof orderBody>) {
    return toDto(await this.requests.recordOrder(tenant, id, body));
  }

  /** §47.5 : le bon de commande photographié (une photo par page) ou en PDF ; lu ensuite (« Lire le bon de commande »). */
  @Throttle({ default: HOURLY(30) })
  @Post("price-requests/:id/order/document")
  @HttpCode(201)
  @UseInterceptors(
    FilesInterceptor("file", MAX_QUOTE_PHOTOS, {
      storage: memoryStorage(),
      limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: MAX_QUOTE_PHOTOS },
    }),
  )
  async orderDocument(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @UploadedFiles() files: { originalname: string; buffer: Buffer }[] | undefined,
    @Body(new ZodPipe(orderDocumentBody)) body: z.infer<typeof orderDocumentBody>,
  ) {
    const received = files?.length ? await Promise.all(files.map((file) => this.uploads.fileOf(tenant, file, {}))) : [await this.uploads.fileOf(tenant, undefined, body)];
    const document = await assembleQuote(received.map((r) => ({ fileName: r.name, bytes: r.bytes })));
    return toDto(await this.requests.attachOrderDocument(tenant, id, body.supplierId, document));
  }

  /** Devis reçu du fournisseur, déposé à la main : un PDF, ou des photos (une par page). */
  @Throttle({ default: HOURLY(30) })
  @Post("price-request-recipients/:id/quote")
  @HttpCode(201)
  @UseInterceptors(
    FilesInterceptor("file", MAX_QUOTE_PHOTOS, {
      storage: memoryStorage(),
      limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: MAX_QUOTE_PHOTOS },
    }),
  )
  async attachQuote(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @UploadedFiles() files: { originalname: string; buffer: Buffer }[] | undefined,
    @Body(new ZodPipe(quoteBody)) body: z.infer<typeof quoteBody>,
  ) {
    // Un PDF trop gros pour une requête arrive en morceaux (UploadParts) ; des photos, toujours allégées, en une fois.
    const received = files?.length ? await Promise.all(files.map((file) => this.uploads.fileOf(tenant, file, {}))) : [await this.uploads.fileOf(tenant, undefined, body)];
    const quote = await assembleQuote(received.map((r) => ({ fileName: r.name, bytes: r.bytes })));
    return toDto(await this.requests.attachQuote(tenant, id, quote));
  }
}
