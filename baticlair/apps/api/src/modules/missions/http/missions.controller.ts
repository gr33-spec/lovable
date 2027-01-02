import { Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, Patch, Post, Put, Query, Res, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { AppConfig } from "../../../platform/config/config.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { CONFIG } from "../../../platform/tokens.js";
import { ANNUAIRE_COMMUNES, type AnnuaireCommunes } from "../../../platform/communes/communes.js";
import { FileInterceptor } from "@nestjs/platform-express";
import { FICHIER_MAX_OCTETS, IMAGE_PROFIL_MAX_OCTETS, lireCanauxGroupe } from "@baticlair/domain";
import { memoryStorage } from "multer";
import { z } from "zod";
import { forbidden, validationFailed } from "../../../platform/errors/domain-error.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CurrentUser, Public, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../../pilotage/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { BoiteService, GESTES_FIL } from "../application/boite.service.js";
import { MissionsService } from "../application/missions.service.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";

const jour = z.iso.date();
const court = (max: number) => z.string().trim().max(max);
const missionBody = z.object({
  type: z.literal("mission"),
  metier: court(60),
  lieu: court(80),
  codePostal: court(5),
  debut: jour,
  fin: jour,
  types: z.array(court(40)).max(4),
  description: court(1500),
  niveau: court(40).nullable().optional(),
  experience: court(40).nullable().optional(),
  qualifications: z.array(court(60)).max(10).optional(),
  equipe: court(40).nullable().optional(),
  contexte: court(600).nullable().optional(),
  modeChiffrage: court(40).nullable().optional(),
  budgetMin: z.number().nullable().optional(),
  budgetMax: z.number().nullable().optional(),
  frais: court(40).nullable().optional(),
  conditions: court(600).nullable().optional(),
});
const disponibiliteBody = z.object({
  type: z.literal("disponibilite"),
  metier: court(60),
  autreMetier: court(60).nullable().optional(),
  ville: court(80),
  codePostal: court(5),
  rayonKm: z.number(),
  debut: jour,
  fin: jour.nullable().optional(),
  types: z.array(court(40)).max(4),
  presentation: court(1500),
  equipe: court(40).nullable().optional(),
  tarifJour: z.number().nullable().optional(),
  tarifUnite: court(20).nullable().optional(),
  dureeMinJours: z.number().nullable().optional(),
  negociable: z.boolean().optional(),
  tarifVisible: z.boolean().optional(),
});
const annonceBody = z.discriminatedUnion("type", [missionBody, disponibiliteBody]);
const statutBody = z.object({ action: z.enum(["suspendre", "reprendre", "fermer"]) });
const garderBody = z.object({ garder: z.boolean() });
const reponseBody = z.object({
  niveau: court(40),
  experienceAns: z.number(),
  equipe: z.number(),
  message: court(1500),
  tarifJour: z.number().nullable().optional(),
  tarifUnite: court(20).nullable().optional(),
  jours: court(120).nullable().optional(),
  deplacement: court(40).nullable().optional(),
  documentIds: z.array(z.uuid()).max(12).optional(),
});
const ouvrirBody = z.object({ autreId: z.uuid().nullable() });
const messageBody = z.object({ texte: z.string().max(4000), cle: z.string().min(8).max(80) });
const coordonneesBody = z.object({ accepte: z.boolean() });
const archiveBody = z.object({ archive: z.boolean() });
const filsBody = z.object({ cles: z.array(z.string().min(3).max(60)).min(1).max(200), geste: z.enum(GESTES_FIL) });
const bloquerBody = z.object({ confirmer: z.literal(true) });
const signalerBody = z.object({ motif: court(40), precision: court(600).nullable().optional() });
const documentBody = z.object({ titre: court(120).nullable().optional(), surProfil: z.boolean().optional() });
const profilBody = z.object({ visible: z.boolean(), presentation: court(1500).nullable(), metiers: z.array(court(60)).max(8), services: court(600).nullable(), equipe: court(60).nullable(), ville: court(80).nullable() });
const luBody = z.object({ cle: z.string().min(8).max(80) });
const toutLireBody = z.object({ avant: z.iso.datetime() });
const aFaireBody = z.object({ cles: z.array(z.string().min(1).max(300)).min(1).max(60), geste: z.enum(["vu", "masquer", "restaurer"]) });
const reglagesBody = z.object({
  prix: z.boolean(),
  site: z.boolean().optional(),
  groupe: z.boolean(),
  missions: z.boolean(),
  conseils: z.boolean(),
  email: z.boolean(),
  push: z.boolean(),
  // Greg, 6 décembre 2026 : l'e-mail à chaque nouveau message (allumé par défaut) et l'adresse choisie (vide = l'inscription).
  emailsMessages: z.boolean().optional(),
  adresseNotifications: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim().toLowerCase() : v), z.email().max(200).nullish()),
  // Greg, 9 décembre 2026 : la grille des alertes du groupé (relue par le domaine : une valeur inconnue prend la valeur par défaut).
  groupeCanaux: z.record(z.string(), z.record(z.string(), z.boolean())).optional(),
});

type Televerse = { buffer: Buffer; originalname: string; mimetype: string } | undefined;
const TELEVERSEMENT_IMAGE = FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: IMAGE_PROFIL_MAX_OCTETS + 1, files: 1 } });
const TELEVERSEMENT = FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: FICHIER_MAX_OCTETS + 1, files: 1 } });
function fichierDe(file: Televerse) {
  if (!file) throw validationFailed("Missing file", { reason: "fichier_absent", phrase: "Choisis un fichier." });
  // Le nom arrive en latin-1 dans un envoi multipart : on le relit en UTF-8, sans jamais garder un chemin.
  const nom = Buffer.from(file.originalname, "latin1").toString("utf8").split(/[\\/]/).pop()!.slice(0, 160);
  return { nom, type: file.mimetype, contenu: new Uint8Array(file.buffer) };
}

/** MISSIONS ENTRE ENTREPRISES : tout passe par l'entreprise courante ; coupé (MISSIONS_V1=off), chaque route répond 404. */
@Controller("v1/missions")
@UseGuards(TenantGuard)
export class MissionsController {
  constructor(@Inject(MissionsService) private readonly m: MissionsService) {}

  @Get("etat")
  etat(@Tenant() t: TenantContext) {
    return this.m.etat(t);
  }

  @Get("annonces")
  annonces(@Tenant() t: TenantContext, @Query("type") type?: string, @Query("q") q?: string, @Query("departement") departement?: string) {
    return this.m.annonces(t, { ...(type ? { type } : {}), ...(q ? { q: q.slice(0, 80) } : {}), ...(departement ? { departement: departement.slice(0, 3) } : {}) });
  }

  @Get("miennes")
  miennes(@Tenant() t: TenantContext) {
    return this.m.miennes(t);
  }

  @Get("enregistrees")
  enregistrees(@Tenant() t: TenantContext) {
    return this.m.enregistrees(t);
  }

  @Post("annonces")
  publier(@Tenant() t: TenantContext, @Body(new ZodPipe(annonceBody)) b: z.infer<typeof annonceBody>) {
    const { type, ...saisie } = b;
    return this.m.publier(t, type, saisie as never);
  }

  @Get("annonces/:id")
  annonce(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.annonce(t, id);
  }

  @Patch("annonces/:id")
  modifier(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(annonceBody)) b: z.infer<typeof annonceBody>) {
    return this.m.modifier(t, id, b as never);
  }

  @Post("annonces/:id/statut")
  @HttpCode(200)
  statut(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(statutBody)) b: z.infer<typeof statutBody>) {
    return this.m.changerStatut(t, id, b.action);
  }

  @Post("annonces/:id/enregistrement")
  @HttpCode(200)
  enregistrer(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(garderBody)) b: z.infer<typeof garderBody>) {
    return this.m.enregistrer(t, id, b.garder);
  }

  @Post("annonces/:id/fichiers")
  @UseInterceptors(TELEVERSEMENT)
  joindre(@Tenant() t: TenantContext, @Param("id") id: string, @UploadedFile() file: Televerse) {
    return this.m.joindreAAnnonce(t, id, fichierDe(file));
  }

  @Get("annonces/:id/reponses")
  reponses(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.reponses(t, id);
  }

  @Put("annonces/:id/reponse")
  repondre(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(reponseBody)) b: z.infer<typeof reponseBody>) {
    return this.m.repondre(t, id, b);
  }

  @Delete("annonces/:id/reponse")
  retirerReponse(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.retirerReponse(t, id);
  }

  @Post("annonces/:id/conversation")
  @HttpCode(200)
  ouvrir(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(ouvrirBody)) b: z.infer<typeof ouvrirBody>) {
    return this.m.ouvrir(t, id, b.autreId);
  }

  @Get("reponses/:id")
  reponse(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.reponse(t, id);
  }

  @Get("conversations")
  conversations(@Tenant() t: TenantContext, @Query("filtre") filtre?: string) {
    return this.m.conversations(t, filtre === "non-lues" || filtre === "archivees" ? filtre : "toutes");
  }

  @Get("conversations/:id")
  conversation(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.conversation(t, id);
  }

  @Post("conversations/:id/messages")
  ecrire(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(messageBody)) b: z.infer<typeof messageBody>) {
    return this.m.ecrire(t, id, b.texte, b.cle);
  }

  /** Une pièce jointe dans la conversation (multipart : `file`, `cle`, `texte` facultatif). */
  @Post("conversations/:id/fichiers")
  @UseInterceptors(TELEVERSEMENT)
  joindreAuMessage(@Tenant() t: TenantContext, @Param("id") id: string, @UploadedFile() file: Televerse, @Body() corps: { cle?: unknown; texte?: unknown }) {
    const b = messageBody.safeParse({ texte: typeof corps?.texte === "string" ? corps.texte : "", cle: corps?.cle });
    if (!b.success) throw validationFailed("Invalid body", { reason: "saisie", phrase: "Envoi incomplet, réessaie." });
    return this.m.ecrire(t, id, b.data.texte, b.data.cle, fichierDe(file));
  }

  @Post("conversations/:id/coordonnees")
  @HttpCode(200)
  coordonnees(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(coordonneesBody)) b: z.infer<typeof coordonneesBody>) {
    return this.m.coordonnees(t, id, b.accepte);
  }

  @Post("conversations/:id/archive")
  @HttpCode(200)
  archiver(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(archiveBody)) b: z.infer<typeof archiveBody>) {
    return this.m.archiver(t, id, b.archive);
  }

  @Post("conversations/:id/blocage")
  @HttpCode(200)
  bloquer(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(bloquerBody)) b: z.infer<typeof bloquerBody>) {
    return b.confirmer ? this.m.bloquer(t, id) : { bloquee: false };
  }

  @Post("conversations/:id/signalement")
  @HttpCode(200)
  signaler(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(signalerBody)) b: z.infer<typeof signalerBody>) {
    return this.m.signaler(t, id, b.motif, b.precision ?? null);
  }
}

/** Le dossier professionnel, le profil public et l'ouverture privée des fichiers. */
@Controller("v1")
@UseGuards(TenantGuard)
export class DossierProController {
  constructor(@Inject(MissionsService) private readonly m: MissionsService) {}

  @Get("dossier-pro")
  dossier(@Tenant() t: TenantContext) {
    return this.m.dossier(t);
  }

  /** Multipart : `file`, `categorie`, `titre` facultatif. */
  @Post("dossier-pro")
  @UseInterceptors(TELEVERSEMENT)
  ajouter(@Tenant() t: TenantContext, @UploadedFile() file: Televerse, @Body() corps: { categorie?: unknown; titre?: unknown }) {
    return this.m.ajouterAuDossier(t, typeof corps?.categorie === "string" ? corps.categorie : "", typeof corps?.titre === "string" ? corps.titre : null, fichierDe(file));
  }

  @Patch("dossier-pro/:id")
  modifier(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(documentBody)) b: z.infer<typeof documentBody>) {
    return this.m.modifierDocument(t, id, { ...(b.titre !== undefined ? { titre: b.titre } : {}), ...(b.surProfil !== undefined ? { surProfil: b.surProfil } : {}) });
  }

  @Delete("fichiers-pro/:id")
  supprimer(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.supprimerFichier(t, id);
  }

  @Get("fichiers-pro/:id/lien")
  lien(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.m.lienFichier(t, id);
  }

  @Get("fichiers-pro/ouvrir/:jeton")
  async ouvrir(@Tenant() t: TenantContext, @Param("jeton") jeton: string, @Res({ passthrough: true }) res: { setHeader(n: string, v: string): void }) {
    const f = await this.m.ouvrirFichier(t, jeton);
    res.setHeader("Content-Type", f.type);
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return new StreamableFile(f.contenu);
  }

  @Get("profil-public")
  monProfil(@Tenant() t: TenantContext) {
    return this.m.monProfil(t);
  }

  @Put("profil-public")
  enregistrerProfil(@Tenant() t: TenantContext, @Body(new ZodPipe(profilBody)) b: z.infer<typeof profilBody>) {
    // Objet écrit champ par champ : la compilation de l'hébergeur (mode non strict) lit ces champs comme facultatifs.
    return this.m.enregistrerProfil(t, {
      visible: b.visible,
      presentation: b.presentation ?? null,
      metiers: b.metiers,
      services: b.services ?? null,
      equipe: b.equipe ?? null,
      ville: b.ville ?? null,
    });
  }

  /** Le logo ou la photo de MON entreprise : déposé (ou remplacé), puis retiré. */
  @Put("profil-public/image")
  @UseInterceptors(TELEVERSEMENT_IMAGE)
  deposerImage(@Tenant() t: TenantContext, @UploadedFile() file: Televerse) {
    return this.m.deposerImageProfil(t, file ? new Uint8Array(file.buffer) : new Uint8Array());
  }

  @Delete("profil-public/image")
  @HttpCode(200)
  retirerImage(@Tenant() t: TenantContext) {
    return this.m.retirerImageProfil(t);
  }

  @Get("profil-public/:companyId/image")
  async image(@Tenant() t: TenantContext, @Param("companyId") companyId: string, @Res({ passthrough: true }) res: { setHeader(n: string, v: string): void }) {
    const i = await this.m.imageProfil(t, companyId);
    res.setHeader("Content-Type", i.type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline");
    // L'adresse porte la version de l'image : elle peut être gardée par le navigateur, jamais par un cache partagé.
    res.setHeader("Cache-Control", "private, max-age=86400");
    return new StreamableFile(i.contenu);
  }

  @Post("profil-public/:companyId/image/signalement")
  @HttpCode(200)
  signalerImage(@Tenant() t: TenantContext, @Param("companyId") companyId: string) {
    return this.m.signalerImageProfil(t, companyId);
  }

  @Get("profil-public/:companyId")
  async profil(@Tenant() t: TenantContext, @Param("companyId") companyId: string) {
    // `mienne` : dit par le serveur, pas deviné par le navigateur (une entreprise ne signale pas sa propre image).
    return { ...(await this.m.profil(t, companyId)), mienne: companyId === t.companyId };
  }
}

/** « Messages et réponses » et la cloche : toujours là, missions allumées ou non (les réponses des négoces y vivent). */
@Controller("v1")
@UseGuards(TenantGuard)
export class BoiteController {
  constructor(@Inject(BoiteService) private readonly b: BoiteService) {}

  @Get("boite")
  boite(@Tenant() t: TenantContext) {
    return this.b.boite(t);
  }

  /** La messagerie (Greg, 22 novembre 2026) : Reçus regroupés par chantier, puis les autres messages. */
  @Get("messagerie")
  messagerie(@Tenant() t: TenantContext) {
    return this.b.messagerie(t);
  }

  /** Façon Outlook (Greg, 11 décembre 2026) : épinglé, archivé, corbeille, non lu, pour chaque fil. */
  @Get("messagerie/fils")
  fils(@Tenant() t: TenantContext) {
    return this.b.etatsFils(t);
  }

  @Post("messagerie/fils")
  @HttpCode(200)
  gesteFils(@Tenant() t: TenantContext, @Body(new ZodPipe(filsBody)) b: z.infer<typeof filsBody>) {
    return this.b.gesteFils(t, b.cles, b.geste);
  }

  @Get("messagerie/envoyes")
  envoyes(@Tenant() t: TenantContext) {
    return this.b.envoyes(t);
  }

  @Get("messagerie/envoyes/:id")
  envoye(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.b.envoye(t, id);
  }

  /** Le bon de commande tel qu'il est parti (recette du 1er janvier 2027) : servi à l'entreprise qui l'a envoyé, jamais comme une page. */
  @Get("messagerie/envoyes/:id/fichiers/:fichierId")
  async fichierEnvoye(@Tenant() t: TenantContext, @Param("id") id: string, @Param("fichierId") fichierId: string, @Res({ passthrough: true }) res: { setHeader(n: string, v: string): void }) {
    const f = await this.b.fichierEnvoye(t, id, fichierId);
    const pdf = f.type === "application/pdf";
    res.setHeader("Content-Type", pdf ? f.type : "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `${pdf ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.nom)}`);
    res.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(f.contenu);
  }

  @Get("messagerie/fil/:recipientId")
  fil(@Tenant() t: TenantContext, @Param("recipientId") recipientId: string) {
    return this.b.fil(t, recipientId);
  }

  @Get("boite/site/:id")
  messageSite(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.b.messageSite(t, id);
  }

  /** La photo jointe par le client (Greg, 6 décembre 2026) ; jamais gardée par un cache partagé. */
  @Get("boite/site/:id/photo")
  async photoSite(@Tenant() t: TenantContext, @Param("id") id: string, @Res({ passthrough: true }) res: { setHeader(n: string, v: string): void }) {
    const p = await this.b.photoSite(t, id);
    res.setHeader("Content-Type", p.type);
    res.setHeader("Cache-Control", "private, no-store");
    return new StreamableFile(p.octets);
  }

  @Post("boite/lu")
  @HttpCode(200)
  lu(@Tenant() t: TenantContext, @Body(new ZodPipe(luBody)) b: z.infer<typeof luBody>) {
    return this.b.marquerLu(t, b.cle);
  }

  @Get("alertes")
  alertes(@Tenant() t: TenantContext) {
    return this.b.alertes(t);
  }

  @Post("alertes/lues")
  @HttpCode(200)
  toutLire(@Tenant() t: TenantContext, @Body(new ZodPipe(toutLireBody)) b: z.infer<typeof toutLireBody>) {
    return this.b.toutLire(t, new Date(b.avant));
  }

  @Post("alertes/:id/lue")
  @HttpCode(200)
  lire(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.b.lire(t, id);
  }

  /** Greg, 12 novembre 2026 : une notification se retire de la liste, et se remet avec « Annuler ». */
  @Delete("alertes/:id")
  @HttpCode(200)
  supprimerAlerte(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.b.supprimerAlerte(t, id, true);
  }

  @Post("alertes/:id/restaurer")
  @HttpCode(200)
  restaurerAlerte(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.b.supprimerAlerte(t, id, false);
  }

  @Get("alertes/a-faire")
  etatsAFaire(@Tenant() t: TenantContext) {
    return this.b.etatsAFaire(t);
  }

  @Post("alertes/a-faire")
  @HttpCode(200)
  marquerAFaire(@Tenant() t: TenantContext, @Body(new ZodPipe(aFaireBody)) b: z.infer<typeof aFaireBody>) {
    return this.b.marquerAFaire(t, b.cles, b.geste);
  }

  @Get("alertes/reglages")
  reglages(@Tenant() t: TenantContext) {
    return this.b.reglages(t);
  }

  @Put("alertes/reglages")
  regler(@Tenant() t: TenantContext, @Body(new ZodPipe(reglagesBody)) b: z.infer<typeof reglagesBody>) {
    // Une ancienne application qui n'envoie pas « site » le laisse allumé.
    return this.b.reglerAlertes(t, { prix: b.prix, site: b.site ?? true, groupe: b.groupe, missions: b.missions, conseils: b.conseils, email: b.email, push: b.push, emailsMessages: b.emailsMessages ?? true, adresseNotifications: b.adresseNotifications ?? null, groupeCanaux: lireCanauxGroupe(b.groupeCanaux) });
  }
}

/**
 * La tâche de production (Vercel, `vercel.json`, toutes les 5 minutes) : les récapitulatifs des e-mails de notification de
 * message (Greg, 6 décembre 2026). Seulement avec le secret de la tâche.
 */
@Controller("v1/internal/notifications-messages")
export class NotificationsMessagesTacheController {
  constructor(
    @Inject(BoiteService) private readonly b: BoiteService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  @Public()
  @Throttle({ default: HOURLY(60) })
  @Get()
  async recapitulatifs(@Headers("authorization") authorization: string | undefined) {
    const secret = this.config.cronSecret;
    if (!secretInterneValide(authorization, secret)) throw forbidden("Scheduled task only");
    return this.b.envoyerRecapitulatifs();
  }
}

/** Admin : les signalements (réservé, 403 pour tout autre compte). */
@Controller("v1/admin/missions")
export class MissionsAdminController {
  constructor(
    @Inject(MissionsService) private readonly m: MissionsService,
    @Inject(PilotageService) private readonly pilotage: PilotageService,
  ) {}

  @Get("signalements")
  async signalements(@CurrentUser() u: AuthenticatedUser) {
    await this.pilotage.exiger(u);
    return this.m.signalements();
  }
}

/**
 * Le code postal propose la commune, la commune propose son code postal (Greg, 12 novembre 2026). Réservé aux comptes
 * connectés ; aucune donnée d'entreprise n'est lue ni écrite.
 */
@Controller("v1/communes")
@UseGuards(TenantGuard)
export class CommunesController {
  constructor(@Inject(ANNUAIRE_COMMUNES) private readonly annuaire: AnnuaireCommunes) {}

  @Get()
  async chercher(@Query("codePostal") codePostal?: string, @Query("nom") nom?: string, @Query("complet") complet?: string) {
    if (codePostal !== undefined) return { items: /^\d{5}$/.test(codePostal) ? await this.annuaire.parCodePostal(codePostal) : [] };
    return { items: await this.annuaire.parNom(String(nom ?? "").slice(0, 60), complet === "1") };
  }
}
