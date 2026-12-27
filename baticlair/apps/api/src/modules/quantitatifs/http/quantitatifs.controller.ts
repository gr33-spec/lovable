import { AnalysisMeter } from "../../ai-usage/index.js";
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Req, Res, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor, FilesInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { memoryStorage } from "multer";
import { z } from "zod";
import { DomainError, validationFailed } from "../../../platform/errors/domain-error.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { Idempotent } from "../../../platform/http/idempotency.interceptor.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import type { RequestWithUser } from "../../identity/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { assembleQuote, chunkedFields, MAX_PHOTOS_PAR_ENVOI, UploadParts } from "../../documents/index.js";
import { CatalogueService } from "../../catalogue/index.js";
import { QuantitatifsService } from "../application/quantitatifs.service.js";
import { sansPetitMot } from "@baticlair/domain";
import { VoixService } from "../../voix/index.js";
import type { EvenementDeConversation } from "../application/parler.js";

type LigneRecue = { libelle: string; quantite?: string | null; unite?: string | null; prix?: string | null; reference?: string | null };
const ligneEntree = (l: LigneRecue) => ({ libelle: l.libelle, quantite: l.quantite ?? null, unite: l.unite ?? null, prix: l.prix ?? null, reference: l.reference ?? null });

const parole = z.object({
  id: z.string().uuid().nullish(),
  texte: z.string().trim().max(4000).default(""),
  ouvre: z.boolean().optional(),
  touche: z.object({ cle: z.string().max(200), valeur: z.string().max(400).nullable() }).optional(),
  canal: z.enum(["voix", "texte"]).optional(),
  /** Il entend Mobiiz : la voix arrive avec la phrase. */
  sonore: z.boolean().optional(),
  projetId: z.string().uuid().optional(),
  fil: z.array(z.object({ de: z.enum(["artisan", "mobiiz"]), texte: z.string().max(4000) })).max(60).optional(),
});

interface UploadedPdf {
  originalname: string;
  buffer: Buffer;
}

/** Plafond technique de réception ; la limite métier est vérifiée par le service des documents. */
const HARD_MAX_UPLOAD_BYTES = 50_000_000;

/** Un nombre ou un texte : « 200 », 200, « 1 250,50 »… le moteur relit le texte, jamais d'arrondi ici. */
const texteOuNombre = z
  .union([z.string().trim().max(60), z.number().finite()])
  .nullish()
  .transform((v) => (v === null || v === undefined || v === "" ? null : String(v)));

const ligne = z.object({
  libelle: z.string().trim().min(1).max(500),
  quantite: texteOuNombre,
  unite: z.string().trim().max(20).nullish().transform((v) => v || null),
  prix: texteOuNombre,
  /** Un article ou un complément choisi au catalogue : l'artisan ne l'a pas écrit, il ne revient pas en « Déjà écrit par toi ». */
  duCatalogue: z.boolean().optional(),
  reference: z.string().trim().max(80).nullish().transform((v) => v || null),
});

const contexte = {
  projetId: z.string().uuid().optional(),
  reference: z.string().trim().max(200).optional(),
  adresse: z.string().trim().max(300).optional(),
  /** Infos chantier facultatives (texte libre) : mesures nommées et contexte, lues sans IA. */
  infos: z.string().trim().max(4000).optional(),
  /** Métier du devis (« couverture », « platrerie ») : choisit le référentiel. Absent : le métier de l'entreprise. */
  metier: z.string().trim().max(40).optional(),
};

/**
 * Entrée « lignes » (Rappidos, §38) : le devis déjà découpé, sans IA. Entrée « documentId » (l'appli) :
 * un devis déjà déposé sur le chantier. Ni l'une ni l'autre en multipart (PDF).
 */
// « Décris ton chantier » (Greg, 28 novembre 2026) : le texte dicté, remis au propre ; il passe par le moteur comme un devis.
/** `telleQuelle` (Greg, 27 décembre 2026) : une liste composée au catalogue, ses compléments choisis : chaque ligne est finale. */
const entree = z.object({ ...contexte, telleQuelle: z.boolean().optional(), lignes: z.array(ligne).min(1).max(500).optional(), documentId: z.string().uuid().optional(), confirmeGros: z.boolean().optional(), dictee: z.string().trim().min(3).max(2400).optional(), canal: z.enum(["voix", "texte"]).optional(), propre: z.boolean().optional() });
const rendu = z.object({ ecran: z.enum(["0", "1"]).optional(), projetId: z.string().optional() });

/**
 * Une réponse : un bouton, une valeur, ou ce qui s'écrit sous « Autre » (la case accepte 300 caractères : retour du fondateur,
 * 2026-10-12, « Un champ n'est pas correctement rempli » sur une réponse écrite de plus de 120). `null` : la question est
 * retirée par l'artisan (la poubelle), sans réponse.
 */
const reponseValeur = z.string().trim().max(8000).nullable();

/**
 * Faux couvreur G2-r14 (5 décembre 2026) : sept cases « Suggestions » cochées dépassaient les 300 caractères d'une réponse
 * écrite, et rien n'était pris (règle du 22 novembre : pas de limite de nombre). Les cases cochées ont leur propre plafond ;
 * toute autre réponse garde ses 300 caractères.
 */
const uneReponse = z
  .object({ question: z.string().min(1).max(200), valeur: reponseValeur, unite: z.string().max(20).optional() })
  .superRefine((r, ctx) => {
    if (r.question !== "suggestions:choisies" && r.valeur !== null && r.valeur.length > 300) ctx.addIssue({ code: "too_big", maximum: 300, origin: "string", inclusive: true, path: ["valeur"], message: "Too big" });
  });

const reponses = z.object({
  reponses: z
    .array(uneReponse)
    .min(1)
    // « Tout est bon » : toutes les lignes qui n'attendent qu'une confirmation, en un envoi (gros devis : 180 lignes).
    .max(500),
});

const calculBody = z.object({
  reponses: z
    .array(uneReponse)
    .max(200)
    .optional(),
  // « On ajoute ? » (quincaillerie, consommables) répondu sur le même écran : oui / non par article proposé.
  ajouts: z
    .array(z.object({ id: z.string().min(1).max(200), reponse: z.enum(["oui", "non"]) }))
    .max(50)
    .optional(),
  // « Déjà sur place » (dépose / repose, §48.2) : les articles à retirer de la liste.
  retraits: z.array(z.string().min(1).max(200)).max(50).optional(),
});

const correction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("modifier"), cle: z.string().min(1).max(200), valeur: z.string().trim().min(1).max(60), unite: z.string().max(20).optional() }),
  z.object({ action: z.literal("ajouter"), ligne, depuis_apercu: z.boolean().optional() }),
  // Les lignes du devis (champ `devis`) : corriger ce qui a été lu, retirer, ou garder une ligne douteuse.
  z.object({ action: z.literal("modifier_ligne"), id: z.string().uuid(), ligne, depuis_apercu: z.boolean().optional() }),
  z.object({ action: z.literal("retirer"), id: z.string().uuid() }),
  z.object({ action: z.literal("confirmer"), id: z.string().uuid() }),
  // Les lignes du quantitatif (champ `lignes`), réécrites d'un tap (§41.4).
  z.object({ action: z.literal("renommer"), id: z.string().min(1).max(200), libelle: z.string().trim().min(1).max(300) }),
  z.object({ action: z.literal("fixer_quantite"), id: z.string().min(1).max(200), quantite: z.string().trim().regex(/^\d+(?:[.,]\d+)?$/), unite: z.string().trim().min(1).max(30) }),
  // §45.9 l'aperçu avant envoi : la précision d'une ligne, la croix ; §45.8 « On ajoute ? » : oui ou non.
  z.object({ action: z.literal("preciser"), id: z.string().min(1).max(200), precision: z.string().trim().max(200) }),
  // §50.7 : une ligne du chantier en bref, réécrite (texte) ou retirée (texte vide).
  z.object({ action: z.literal("bref"), cle: z.string().min(1).max(80), texte: z.string().trim().max(200) }),
  z.object({ action: z.literal("retirer_article"), id: z.string().min(1).max(200) }),
  z.object({ action: z.literal("annuler_fiche") }),
  // Assistant Mobiiz (31 octobre 2026) : « Annuler » un retrait ; l'adresse du chantier et la livraison (PDF, points 9, 11).
  z.object({ action: z.literal("remettre_article"), id: z.string().min(1).max(200) }),
  z.object({ action: z.literal("chantier"), champ: z.enum(["adresse", "livraison"]), texte: z.string().trim().max(200) }),
  z.object({ action: z.literal("suggestion"), id: z.string().min(1).max(200), reponse: z.enum(["oui", "non"]) }),
]);

/**
 * LA PORTE D'ENTRÉE (§38) : POST un devis (PDF en multipart, champ `file`, ou JSON `lignes`),
 * puis GET jusqu'à `pret` ou `questions`. 202 tant que la lecture n'est pas finie.
 */
@Controller("v1/quantitatifs")
@UseGuards(TenantGuard)
export class QuantitatifsController {
  constructor(
    @Inject(QuantitatifsService) private readonly quantitatifs: QuantitatifsService,
    @Inject(CatalogueService) private readonly catalogue: CatalogueService,
    @Inject(AnalysisMeter) private readonly meter: AnalysisMeter,
    @Inject(VoixService) private readonly voix: VoixService,
  ) {}

  @Throttle({ default: HOURLY(30) })
  @Post()
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: 1 } }))
  async create(
    @Tenant() tenant: TenantContext,
    @UploadedFile() file: UploadedPdf | undefined,
    @Body(new ZodPipe(entree)) body: z.infer<typeof entree>,
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
    @Res({ passthrough: true }) res: Response,
    @Req() req: RequestWithUser,
  ) {
    const ctx = { projetId: body.projetId, reference: body.reference, adresse: body.adresse, infos: body.infos, metier: body.metier, propre: body.propre === true, canal: body.canal, apiKey: req.apiKey ? { id: req.apiKey.id, monthlyQuota: req.apiKey.monthlyQuota } : undefined };
    const r = { ecran: query.ecran === "1" };
    if ([file, body.lignes, body.documentId, body.dictee].filter(Boolean).length > 1) throw validationFailed("Send one quote: a PDF, lines or a documentId", [{ path: "lignes", message: "several quotes sent" }]);
    // Métier pas encore ouvert (Greg, 11 décembre 2026) : devis et voix refusés avant tout ; la liste écrite passe toujours.
    if (file || body.documentId || body.dictee) await this.meter.verifierMetier(tenant.companyId);
    let result;
    if (body.documentId) {
      // Greg, 30 octobre 2026 (décision 3) : à l'écran, un devis de plus de 150 lignes attend le « Lancer » de l'artisan.
      result = await this.quantitatifs.fromDocument(tenant, body.documentId, ctx, r, { confirmeGros: r.ecran ? body.confirmeGros === true : true });
    } else if (file) {
      result = await this.quantitatifs.fromPdf(
        tenant,
        {
          name: Buffer.from(file.originalname, "latin1").toString("utf8"),
          bytes: new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.buffer.byteLength),
        },
        ctx,
        r,
      );
    } else if (body.lignes) {
      // LISTE À LA MAIN D'UN MÉTIER PAS ENCORE OUVERT (Greg, 11 décembre 2026) : elle passe telle quelle (désignation,
      // quantité, unité), sans lecture ni calcul de couvreur ; les calculs ne valent que pour les métiers ouverts.
      const telleQuelle = !(await this.meter.metierOuvert(tenant.companyId));
      result = await this.quantitatifs.fromLines(tenant, body.lignes.map(ligneEntree), ctx, r, body.telleQuelle && !req.apiKey ? { telleQuelle: true, parLArtisan: true } : { telleQuelle });
      // « Écris ta liste » (Greg, 30 octobre 2026) : les intitulés de l'artisan nourrissent les suggestions ; jamais ceux
      // d'un partenaire (clé API), et une panne ici ne retient jamais la liste.
      if (!req.apiKey) await this.catalogue.noterLibelles(tenant.companyId, body.lignes.filter((l) => !l.duCatalogue)).catch(() => undefined);
    } else if (body.dictee) {
      result = await this.quantitatifs.fromDictee(tenant, body.dictee, ctx, r);
    } else {
      throw validationFailed("Missing quote", [{ path: "file", message: "send a PDF (file) or lines (lignes)" }]);
    }
    res.status(result.etat === "en_cours" ? 202 : 201);
    return result;
  }

  /**
   * LA CONVERSATION, AU FIL DE L'EAU (Greg, 27 décembre 2026) : ses mots (dits ou écrits) ou une réponse touchée. La réponse est
   * une suite d'événements, un objet JSON par ligne : ce que Mobiiz dit, la ligne qui apparaît, le tableau, puis la fin.
   */
  @Throttle({ default: HOURLY(600) })
  @Post("parler")
  @HttpCode(200)
  async parler(@Tenant() tenant: TenantContext, @Body(new ZodPipe(parole)) b: z.infer<typeof parole>, @Res() res: Response): Promise<void> {
    if (!b.texte && !b.ouvre) throw validationFailed("Say something", [{ path: "texte", message: "empty" }]);
    if (!b.id) await this.meter.verifierMetier(tenant.companyId);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    const ecrire = (e: EvenementDeConversation) => void (res.writableEnded || res.write(`${JSON.stringify(e)}\n`));
    // LA VOIX PART AVEC LA PHRASE (vitesse, 27 décembre 2026). RÈGLE CHANGÉE : avant, le téléphone recevait la phrase, puis redemandait son son
    // (un second aller-retour, ses droits relus) → la première phrase du tour est mise en voix ici, dès qu'elle est écrite.
    let voix: Promise<unknown> | null = null;
    const emettre = (e: EvenementDeConversation) => {
      if (e.type !== "dit" || voix || !b.sonore || !this.voix.allumee) return ecrire(e);
      const cle = sansPetitMot(e.texte);
      ecrire({ ...e, son: cle });
      voix = this.voix.phrase(tenant.companyId, tenant.userId, cle, (m) => ecrire({ type: "son", cle, pcm: Buffer.from(m).toString("base64") })).catch(() => null).then(() => ecrire({ type: "son", cle, fin: true }));
    };
    try {
      await this.quantitatifs.parler(
        tenant,
        { id: b.id ?? null, texte: b.texte ?? "", ouvre: b.ouvre === true && !!b.id, canal: b.canal === "voix" ? "voix" : "texte", ...(b.touche ? { touche: { cle: b.touche.cle, valeur: b.touche.valeur ?? null } } : {}), ctx: { projetId: b.projetId }, fil: (b.fil ?? []).map((m) => ({ de: m.de, texte: m.texte })) },
        emettre,
      );
    } catch (error) {
      // La réponse a déjà commencé : l'erreur se dit dans le fil, jamais une coupure sans un mot.
      const d = error instanceof DomainError ? error : null;
      if (!d) console.error("conversation : un tour a échoué", error);
      const details = (d?.details ?? {}) as { phrase?: unknown; reason?: unknown };
      const phrase = typeof details.phrase === "string" ? details.phrase : "Un souci de mon côté. Redis-le-moi, rien n'est perdu.";
      emettre({ type: "erreur", raison: typeof details.reason === "string" ? details.reason : "panne", phrase });
    }
    await voix;
    res.end();
  }

  /** « Ajoute un Velux », « retire les chatières », « mets 3 descentes » : à tout moment, écrit ou dicté (Greg, 28 novembre 2026). */
  @Post(":id/dire")
  @HttpCode(200)
  dire(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    // `canal` (Greg, 24 décembre 2026) : la phrase a été dite à la voix ou écrite ; gardé comme origine de ce qu'elle pose.
    @Body(new ZodPipe(z.object({ texte: z.string().trim().min(1).max(1000), canal: z.enum(["voix", "texte"]).optional() }))) body: { texte: string; canal?: "voix" | "texte" },
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
  ) {
    return this.quantitatifs.dire(tenant, id, body.texte, { ecran: query.ecran === "1" }, body.canal === "voix" ? "voix" : "texte");
  }

  /**
   * `POST /v1/quantitatifs/:id/pieces` (Greg, 24 décembre 2026) : une photo ou un devis PDF ajouté à la MÊME discussion.
   * Multipart, champ `file`. La pièce est lue puis fusionnée dans la même fiche : jamais un second quantitatif, jamais un
   * doublon, jamais une valeur écrasée en silence (un conflit devient une question à deux boutons).
   */
  @Throttle({ default: HOURLY(30) })
  @Post(":id/pieces")
  @HttpCode(200)
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: 1 } }))
  async piece(@Tenant() tenant: TenantContext, @Param("id") id: string, @UploadedFile() file: UploadedPdf | undefined, @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>) {
    if (!file?.buffer?.length) throw validationFailed("A file is required", [{ path: "file", message: "required" }]);
    return this.quantitatifs.ajouterUnePiece(tenant, id, { name: file.originalname || "piece", bytes: new Uint8Array(file.buffer) }, { ecran: query.ecran === "1" });
  }

  /** La conversation d'un chantier, telle qu'on la reprend : messages, tableau, question en cours. */
  @Get(":id/conversation")
  conversation(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    return this.quantitatifs.conversationDe(tenant, id);
  }

  /** La discussion du chantier, du plus ancien message au plus récent (contrat : `docs/contrat-discussion-chantier.md`). */
  @Get(":id/discussion")
  discussion(@Tenant() tenant: TenantContext, @Param("id") id: string, @Query(new ZodPipe(z.object({ limite: z.coerce.number().int().min(1).max(200).optional(), avant: z.string().uuid().optional() }))) query: { limite?: number; avant?: string }) {
    return this.quantitatifs.laDiscussion(tenant, id, { limite: query.limite, avant: query.avant });
  }

  /** La fiche chantier structurée : rubriques, champs avec leur origine, ce qui manque. */
  @Get(":id/fiche")
  fiche(@Tenant() tenant: TenantContext, @Param("id") id: string) {
    return this.quantitatifs.laFiche(tenant, id);
  }

  /** Un champ de la fiche modifié à la main : validé comme une correction dite, la liste est recalculée. */
  @Throttle({ default: HOURLY(300) })
  @Patch(":id/fiche")
  modifierLaFiche(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(z.object({ cle: z.string().trim().min(1).max(200), valeur: z.string().trim().max(300).nullable() }))) body: { cle: string; valeur: string | null },
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
  ) {
    return this.quantitatifs.modifierLaFiche(tenant, id, body.cle, body.valeur ?? null, { ecran: query.ecran === "1" });
  }

  /**
   * « Décris ton chantier » (Greg, 28 novembre 2026) : le texte dicté remis au propre avec les mots du métier, ses vrais doutes
   * (des boutons), et s'il nomme un ouvrage (il part alors au moteur, comme un devis). Rien n'est créé ; aucun appel IA.
   */
  @Post("dictee/au-propre")
  @HttpCode(200)
  async auPropre(@Tenant() tenant: TenantContext, @Body(new ZodPipe(z.object({ texte: z.string().trim().min(1).max(2000) }))) body: { texte: string }) {
    await this.meter.verifierMetier(tenant.companyId);
    return this.quantitatifs.dicteeAuPropre(tenant, body.texte);
  }

  /** Le quantitatif le plus récent d'un chantier (`?projetId=`), et si la lecture IA est disponible. */
  @Get()
  async list(@Tenant() tenant: TenantContext, @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>) {
    if (!query.projetId) throw validationFailed("projetId is required", [{ path: "projetId", message: "required" }]);
    return { items: await this.quantitatifs.forProject(tenant, query.projetId, { ecran: query.ecran === "1" }), ia_disponible: this.quantitatifs.iaDisponible };
  }

  @Get(":id")
  async get(@Tenant() tenant: TenantContext, @Param("id") id: string, @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>, @Res({ passthrough: true }) res: Response) {
    const result = await this.quantitatifs.get(tenant, id, { ecran: query.ecran === "1" });
    if (result.etat === "en_cours") res.setHeader("Retry-After", "3");
    return result;
  }

  @Throttle({ default: HOURLY(300) })
  @Post(":id/reponses")
  async answer(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(reponses)) body: z.infer<typeof reponses>,
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
  ) {
    const list = body.reponses.map((x) => ({ question: x.question, valeur: x.valeur ?? null, unite: x.unite }));
    return this.quantitatifs.answer(tenant, id, list, { ecran: query.ecran === "1" });
  }

  /** §48 : les réponses aux questions de comptoir (facultatives), puis le calcul (moteur + appel IA n° 2). */
  @Throttle({ default: HOURLY(300) })
  @Post(":id/calcul")
  @HttpCode(200)
  async calculate(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(calculBody)) body: z.infer<typeof calculBody>,
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
  ) {
    const list = (body.reponses ?? []).map((x) => ({ question: x.question, valeur: x.valeur ?? null, unite: x.unite }));
    return this.quantitatifs.calculate(tenant, id, list, { ecran: query.ecran === "1" }, body.ajouts ?? [], body.retraits ?? []);
  }

  @Throttle({ default: HOURLY(300) })
  @Post(":id/corrections")
  async correct(
    @Tenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(correction)) body: z.infer<typeof correction>,
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
  ) {
    const c =
      body.action === "ajouter"
        ? { action: "ajouter" as const, ligne: ligneEntree(body.ligne), depuisApercu: body.depuis_apercu === true }
        : body.action === "modifier_ligne"
          ? { action: "modifier_ligne" as const, id: body.id, ligne: ligneEntree(body.ligne), depuisApercu: body.depuis_apercu === true }
          : body;
    return this.quantitatifs.correct(tenant, id, c, { ecran: query.ecran === "1" });
  }

  /** L'artisan valide la liste : elle peut partir en demande de prix. */
  @Post(":id/validation")
  @HttpCode(200)
  async validate(@Tenant() tenant: TenantContext, @Param("id") id: string, @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>) {
    return this.quantitatifs.validate(tenant, id, { ecran: query.ecran === "1" });
  }

  /** Rouvrir une liste validée pour la corriger. */
  @Post(":id/reouverture")
  @HttpCode(200)
  async reopen(@Tenant() tenant: TenantContext, @Param("id") id: string, @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>) {
    return this.quantitatifs.reopen(tenant, id, { ecran: query.ecran === "1" });
  }
}

const infosBody = z.object({ texte: z.string().trim().max(4000).nullable() });
const croquisBody = z.object({
  commentaire: z.string().trim().max(1000).optional(),
  /** Croquis d'UN article de la liste (sa clé) : joint à cette ligne de la commande, jamais mêlé à la note du chantier. */
  article: z.string().trim().min(1).max(200).optional(),
  ...chunkedFields,
});

/**
 * INFOS CHANTIER FACULTATIVES (docs/infos-chantier-facultatives.md) : la note de l'artisan et ses croquis vivent sur le
 * CHANTIER, pas sur un quantitatif ; chaque calcul les relit. Rien n'est obligatoire : le devis suffit.
 */
/**
 * « J'AI DÉJÀ MA LISTE » : `POST /v1/projects/:projetId/liste`, photo ou PDF en multipart (champ `file`, ou envoi en
 * morceaux comme un devis). Les lignes sont lues telles qu'écrites : aucun calcul, aucune question.
 */
@Controller("v1/projects/:projetId/liste")
@UseGuards(TenantGuard)
export class ListeExistanteController {
  constructor(
    @Inject(QuantitatifsService) private readonly quantitatifs: QuantitatifsService,
    @Inject(UploadParts) private readonly uploads: UploadParts,
  ) {}

  @Throttle({ default: HOURLY(30) })
  @Post()
  @UseInterceptors(FilesInterceptor("file", MAX_PHOTOS_PAR_ENVOI, { storage: memoryStorage(), limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: MAX_PHOTOS_PAR_ENVOI } }))
  async create(
    @Tenant() tenant: TenantContext,
    @Param("projetId") projetId: string,
    @UploadedFiles() files: (UploadedPdf & { size: number })[] | undefined,
    @Body(new ZodPipe(z.object({ ...chunkedFields }))) body: z.infer<z.ZodObject<typeof chunkedFields>>,
    @Query(new ZodPipe(rendu)) query: z.infer<typeof rendu>,
  ) {
    // Plusieurs photos d'une liste papier (Greg, 7 novembre 2026) : un seul PDF, une page par photo, lu en une fois.
    if ((files?.length ?? 0) > 1) {
      const recus = await Promise.all(files!.map((f) => this.uploads.fileOf(tenant, f, {})));
      const pdf = await assembleQuote(recus.map((r) => ({ fileName: r.name, bytes: r.bytes })));
      return this.quantitatifs.fromListe(tenant, projetId, { name: pdf.fileName, bytes: pdf.bytes }, { ecran: query.ecran === "1" });
    }
    const received = await this.uploads.fileOf(tenant, files?.[0], body);
    return this.quantitatifs.fromListe(tenant, projetId, { name: received.name, bytes: received.bytes }, { ecran: query.ecran === "1" });
  }
}

@Controller("v1/projects/:projetId/infos")
@UseGuards(TenantGuard)
export class InfosChantierController {
  constructor(
    @Inject(QuantitatifsService) private readonly quantitatifs: QuantitatifsService,
    @Inject(UploadParts) private readonly uploads: UploadParts,
  ) {}

  /** La note, remplacée telle que tapée (null pour l'effacer). */
  @Put()
  @HttpCode(204)
  async set(@Tenant() tenant: TenantContext, @Param("projetId") projetId: string, @Body(new ZodPipe(infosBody)) body: z.infer<typeof infosBody>): Promise<void> {
    await this.quantitatifs.setNotes(tenant, projetId, body.texte);
  }

  /** Une photo de croquis (JPEG, PNG, WebP ou PDF) et son commentaire : la photo est gardée, le commentaire rejoint la note. */
  @Throttle({ default: HOURLY(30) })
  @Post("croquis")
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: 1 } }))
  async sketch(
    @Tenant() tenant: TenantContext,
    @Param("projetId") projetId: string,
    @UploadedFile() file: UploadedPdf | undefined,
    @Body(new ZodPipe(croquisBody)) body: z.infer<typeof croquisBody>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const received = await this.uploads.fileOf(tenant, file, body);
    const r = await this.quantitatifs.addSketch(tenant, projetId, received, body.commentaire, body.article);
    res.status(201);
    return r;
  }
}

/**
 * `POST /v1/assistant/document` (Greg, 12 novembre 2026 : « l'artisan doit pouvoir commencer manuellement, puis transmettre
 * un devis, un PDF ou une autre liste pour compléter son quantitatif en cours ») : LA LECTURE SANS CRÉATION. Une photo ou un
 * PDF (plusieurs photos : un seul PDF, lu en une fois) ; les lignes reviennent à l'écran, rien n'est créé ni gardé. Même
 * lecteur, même quota et même journal que « J'ai déjà ma liste ». `Idempotency-Key` : un double clic ou un nouvel essai
 * avec la même clé rend la même réponse, sans seconde lecture ni second décompte.
 */
@Controller("v1/assistant/document")
@UseGuards(TenantGuard)
export class DocumentDansLaListeController {
  constructor(
    @Inject(QuantitatifsService) private readonly quantitatifs: QuantitatifsService,
    @Inject(UploadParts) private readonly uploads: UploadParts,
  ) {}

  @Throttle({ default: HOURLY(30) })
  @Post()
  @HttpCode(200)
  @Idempotent()
  @UseInterceptors(FilesInterceptor("file", MAX_PHOTOS_PAR_ENVOI, { storage: memoryStorage(), limits: { fileSize: HARD_MAX_UPLOAD_BYTES, files: MAX_PHOTOS_PAR_ENVOI } }))
  async lire(
    @Tenant() tenant: TenantContext,
    @UploadedFiles() files: (UploadedPdf & { size: number })[] | undefined,
    @Body(new ZodPipe(z.object({ ...chunkedFields }))) body: z.infer<z.ZodObject<typeof chunkedFields>>,
  ) {
    if ((files?.length ?? 0) > 1) {
      const recus = await Promise.all(files!.map((f) => this.uploads.fileOf(tenant, f, {})));
      const pdf = await assembleQuote(recus.map((r) => ({ fileName: r.name, bytes: r.bytes })));
      return this.quantitatifs.lireDocument(tenant, { name: pdf.fileName, bytes: pdf.bytes });
    }
    const received = await this.uploads.fileOf(tenant, files?.[0], body);
    return this.quantitatifs.lireDocument(tenant, { name: received.name, bytes: received.bytes });
  }
}
