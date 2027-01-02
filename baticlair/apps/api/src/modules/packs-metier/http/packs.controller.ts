import { Body, Controller, Get, HttpCode, Inject, Post, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import type { Packs } from "@baticlair/domain";
import { memoryStorage } from "multer";
import { z } from "zod";
import { validationFailed } from "../../../platform/errors/domain-error.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { ReglagePacks } from "../../../platform/reglages/reglage-packs.js";
import { CurrentUser, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../../pilotage/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { PacksService, type DocumentDePack } from "../application/packs.service.js";
import { PacksOuvertsGuard } from "./packs-ouverts.guard.js";

const valeur = z.union([z.number().finite(), z.string().max(60)]);
const attente = z.union([
  z.object({ genre: z.literal("champ"), n: z.number().int(), cle: z.string().max(60) }),
  z.object({ genre: z.literal("contradiction"), n: z.number().int(), cle: z.string().max(60), valeurs: z.array(valeur).min(2).max(6) }),
  z.object({ genre: z.literal("confirmer"), n: z.number().int(), cle: z.string().max(60), valeur: z.number().finite() }),
  z.object({ genre: z.literal("travaux"), pack: z.string().max(60).nullable() }),
]);
const ficheSchema = z.object({
  ouvrages: z
    .array(
      z.object({
        n: z.number().int().min(1).max(10_000),
        pack: z.string().max(60),
        ouvrage: z.string().max(60),
        nom: z.string().max(60).optional(),
        donnees: z.record(z.string().max(60), valeur),
        inconnus: z.array(z.string().max(60)).max(40),
        confirmes: z.array(z.string().max(60)).max(40),
      }),
    )
    .max(60),
  lignes: z.array(z.object({ n: z.number().int().min(1).max(10_000), mots: z.string().max(120), quantite: z.number().finite().nullable(), unite: z.string().max(30).nullable() })).max(60),
  attente: attente.nullable(),
  doutes: z.array(z.object({ n: z.number().int(), cle: z.string().max(60), valeurs: z.array(valeur).min(2).max(6) })).max(40).optional(),
  suivant: z.number().int().min(1).max(10_000),
});
const tourBody = z.object({ fiche: ficheSchema, message: z.string().trim().min(1).max(1000) });
const reglageBody = z.object({ actif: z.boolean(), comptes: z.array(z.string().trim().email().max(200)).max(50) });

const MAX_DOCUMENT_BYTES = 4_000_000;

/** Le type d'un fichier, lu dans ses premiers octets (jamais dans le nom ni le type annoncé). */
function typeDuDocument(b: Buffer): DocumentDePack["mediaType"] | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.length > 5 && b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return null;
}

/**
 * LES PACKS MÉTIER, CACHÉS (décision de Greg, 24 décembre 2026). `/v1/packs` n'existe que pour un compte de test,
 * interrupteur allumé : pour tout autre compte, 404 sur chaque route, comme si elle n'existait pas.
 */
@Controller("v1/packs")
@UseGuards(TenantGuard, PacksOuvertsGuard)
export class PacksController {
  constructor(@Inject(PacksService) private readonly packs: PacksService) {}

  /** Les métiers à l'essai et leurs ouvrages. L'écran s'en sert aussi pour savoir s'il a le droit de se montrer. */
  @Get()
  async catalogue(@Tenant() tenant: TenantContext) {
    await this.packs.exiger(tenant);
    return { packs: this.packs.catalogue() };
  }

  /** Un tour de conversation : la fiche de l'écran et la phrase de l'artisan ; rend la fiche, la réponse, la question et la liste. */
  @Throttle({ default: HOURLY(600) })
  @Post("tour")
  @HttpCode(200)
  tour(@Tenant() tenant: TenantContext, @Body(new ZodPipe(tourBody)) b: z.infer<typeof tourBody>) {
    return this.packs.tour(tenant, b.fiche as Packs.FichePacks, b.message);
  }

  /** Une photo ou un devis PDF ajouté en cours de route : recopié par l'IA, puis traité comme les mots de l'artisan. */
  @Throttle({ default: HOURLY(60) })
  @Post("document")
  @HttpCode(200)
  @UseInterceptors(FilesInterceptor("file", 1, { storage: memoryStorage(), limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1 } }))
  async document(@Tenant() tenant: TenantContext, @UploadedFiles() files: { buffer: Buffer }[] | undefined, @Body(new ZodPipe(z.object({ fiche: z.string().max(200_000), message: z.string().max(1000).optional() }))) b: { fiche: string; message?: string }) {
    await this.packs.exiger(tenant);
    const fichier = files?.[0];
    if (!fichier) throw validationFailed("A file is required", { reason: "document_absent" });
    const mediaType = typeDuDocument(fichier.buffer);
    if (!mediaType) throw validationFailed("Unsupported file", { reason: "document_illisible" });
    let fiche: unknown;
    try {
      fiche = JSON.parse(b.fiche);
    } catch {
      throw validationFailed("Invalid sheet", { reason: "fiche_illisible" });
    }
    const lue = ficheSchema.safeParse(fiche);
    if (!lue.success) throw validationFailed("Invalid sheet", { reason: "fiche_illisible" });
    return this.packs.document(tenant, lue.data as Packs.FichePacks, { mediaType, bytes: new Uint8Array(fichier.buffer) }, (b.message ?? "").trim());
  }
}

/** Le réglage de l'interrupteur, réservé à l'admin Mobiiz (double authentification comprise), noté à son journal. */
@Controller("v1/admin/vue/reglages/packs")
export class PacksAdminController {
  constructor(
    @Inject(ReglagePacks) private readonly reglage: ReglagePacks,
    @Inject(PilotageService) private readonly pilotage: PilotageService,
  ) {}

  @Get()
  async etat(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.reglage.etat();
  }

  @Throttle({ default: HOURLY(30) })
  @Post()
  @HttpCode(200)
  async regler(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(reglageBody)) b: z.infer<typeof reglageBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, b.actif ? "packs_metiers_ouverts" : "packs_metiers_coupes", `${b.comptes.length} compte(s) de test`);
    return this.reglage.regler(b.actif, b.comptes);
  }
}
