import { Body, Controller, Get, Headers, HttpCode, Inject, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { forbidden } from "../../../platform/errors/domain-error.js";
import { Idempotent } from "../../../platform/http/idempotency.interceptor.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG } from "../../../platform/tokens.js";
import { Public } from "../../identity/index.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { AchatsGroupesV1Service } from "../application/achats-groupes-v1.service.js";
import { SessionsGroupeesService } from "../application/sessions-groupees.service.js";
import { secretInterneValide } from "../../../platform/http/secret-interne.js";
import { Throttle } from "@nestjs/throttler";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";

const jour = z.iso.date().transform((d) => new Date(`${d}T00:00:00Z`));
const attributs = z.record(z.string().max(40), z.string().trim().max(60));
/**
 * LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : l'artisan ne sait pas encore quel négoce sera retenu, il ne choisit plus
 * « livraison ou retrait » en publiant ; c'est toujours une livraison, au code postal du chantier. Le retrait au dépôt se
 * choisit après le choix du négoce (`POST /v1/ag/besoins/:id/depot`). Avant : « livraison » ou « retrait » au choix.
 */
const reception = z.literal("livraison").default("livraison");
/** Le lieu du chantier : il porte un code postal (« Paimpol (22500) », « 22500 »), qui sert au négoce pour chiffrer la livraison. */
const lieuChantier = z.string().trim().min(5).max(300).refine((l) => /(?:^|\D)\d{5}(?!\d)/.test(l), { message: "Indique le code postal du chantier." });
/**
 * La quantité : un nombre, rien de plus ici. Le contrôle (entier d'au moins 1 pour ce qui se compte, 2 décimales au plus
 * pour ce qui se mesure, plafond) est fait par le service avec `verdictQuantiteGroupe`, qui rend une phrase claire
 * (25 décembre 2026 ; avant : « positive », donc « 0,0001 ardoise » passait, et « trop grand » sortait en message technique).
 */
const quantiteSaisie = z.number();
const compatibiliteBody = z.object({ type: z.string().min(1).max(40), attributs, reception, dateBesoin: jour });
const besoinBody = z.object({
  type: z.string().min(1).max(40),
  attributs,
  quantite: quantiteSaisie,
  unite: z.string().min(1).max(20),
  parUnite: z.number().positive().max(1_000_000).nullable().optional(),
  conversionConfirmee: z.boolean().optional(),
  reception,
  lieu: lieuChantier,
  contraintes: z.string().trim().max(300).nullable().optional(),
  dateBesoin: jour,
  achatId: z.uuid().nullable().optional(),
  clotureAttendue: z.iso.datetime().nullable().optional(),
  projectId: z.uuid().nullable().optional(),
  articleKey: z.string().min(1).max(200).nullable().optional(),
  quantiteInhabituelleConfirmee: z.boolean().optional(),
});
const confirmerBody = z.object({ besoins: z.array(besoinBody).min(1).max(30), confirmation: z.boolean(), cleIdempotence: z.string().min(8).max(80), codeSms: z.string().trim().max(12).nullable().optional() });
const apercuBody = z.object({ besoins: z.array(besoinBody).min(1).max(30) });
const quantiteBody = z.object({ quantite: quantiteSaisie, parUnite: z.number().positive().max(1_000_000).nullable().optional(), conversionConfirmee: z.boolean().optional(), quantiteInhabituelleConfirmee: z.boolean().optional() });
const retraitBody = z.object({ motif: z.enum(["annule", "autrement", "autre"]), precision: z.string().trim().max(300).nullable().optional() });
const habilitationBody = z.object({ role: z.enum(["dirigeant", "autorise"]) });
const lotBody = z.object({ lot: z.string().min(1).max(30) });
const basculeBody = z.object({ groupe: z.boolean(), cleIdempotence: z.string().min(8).max(120) });
const propositionBody = z.object({ texte: z.string().trim().min(2).max(200) });

/** ACHATS GROUPÉS V1 (V5.2), côté artisan : tout passe par l'entreprise courante (isolation stricte). */
@Controller("v1/ag")
@UseGuards(TenantGuard)
export class AchatsGroupesV1Controller {
  constructor(@Inject(AchatsGroupesV1Service) private readonly ag: AchatsGroupesV1Service) {}

  @Get("etat")
  etat(@Tenant() t: TenantContext) {
    return this.ag.etat(t);
  }

  @Post("habilitation")
  @HttpCode(200)
  habilitation(@Tenant() t: TenantContext, @Body(new ZodPipe(habilitationBody)) b: z.infer<typeof habilitationBody>) {
    return this.ag.declarerHabilitation(t, b.role);
  }

  @Get("achats")
  achats(@Tenant() t: TenantContext, @Query("lot") lot?: string) {
    return this.ag.achatsOuverts(t, lot ?? null);
  }

  @Post("compatibilite")
  @HttpCode(200)
  compatibilite(@Tenant() t: TenantContext, @Body(new ZodPipe(compatibiliteBody)) b: z.infer<typeof compatibiliteBody>) {
    return this.ag.compatibilite(t, { type: b.type, attributs: b.attributs, reception: b.reception, dateBesoin: b.dateBesoin! });
  }

  @Post("besoins")
  @Idempotent()
  confirmer(@Tenant() t: TenantContext, @Body(new ZodPipe(confirmerBody)) b: z.infer<typeof confirmerBody>) {
    return this.ag.confirmer(t, {
      confirmation: b.confirmation,
      cleIdempotence: b.cleIdempotence,
      codeSms: b.codeSms ?? null,
      besoins: b.besoins.map((x) => ({ ...x, dateBesoin: x.dateBesoin!, parUnite: x.parUnite ?? null, conversionConfirmee: x.conversionConfirmee === true, contraintes: x.contraintes ?? null, achatId: x.achatId ?? null, projectId: x.projectId ?? null, articleKey: x.articleKey ?? null })),
    });
  }

  /** « Proposer un article » (Greg, 7 décembre 2026) : quelques mots, lus par l'admin. */
  @Post("propositions")
  @HttpCode(201)
  @Idempotent()
  proposer(@Tenant() t: TenantContext, @Body(new ZodPipe(propositionBody)) b: z.infer<typeof propositionBody>) {
    return this.ag.proposerArticle(t, b.texte);
  }

  @Get("besoins")
  mesBesoins(@Tenant() t: TenantContext) {
    return this.ag.mesBesoins(t);
  }

  @Get("besoins/:id")
  besoin(@Tenant() t: TenantContext, @Param("id") id: string) {
    this.ag.exigerActif();
    return this.ag.vueBesoin(t, id);
  }

  @Post("besoins/:id/quantite")
  @HttpCode(200)
  @Idempotent()
  quantite(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(quantiteBody)) b: z.infer<typeof quantiteBody>) {
    return this.ag.modifierQuantite(t, id, { quantite: b.quantite, parUnite: b.parUnite ?? null, conversionConfirmee: b.conversionConfirmee === true, quantiteInhabituelleConfirmee: b.quantiteInhabituelleConfirmee === true });
  }

  /** « Tu t'apprêtes à valider » (Greg, 18 décembre 2026) : les lignes, leurs équivalents, les quantités inhabituelles. */
  @Post("validation/apercu")
  @HttpCode(200)
  apercuValidation(@Tenant() t: TenantContext, @Body(new ZodPipe(apercuBody)) b: z.infer<typeof apercuBody>) {
    return this.ag.apercuValidation(t, b.besoins.map((x) => ({ ...x, dateBesoin: x.dateBesoin!, parUnite: x.parUnite ?? null, conversionConfirmee: x.conversionConfirmee === true, contraintes: x.contraintes ?? null, achatId: x.achatId ?? null, projectId: x.projectId ?? null, articleKey: x.articleKey ?? null })));
  }

  /** Changer de numéro (Greg, 18 décembre 2026) : un code au nouveau numéro, puis sa validation. */
  @Post("telephone/code")
  @HttpCode(200)
  codeTelephone(@Tenant() t: TenantContext, @Body(new ZodPipe(z.object({ telephone: z.string().trim().min(8).max(30) }))) b: { telephone: string }) {
    return this.ag.codeNouveauNumero(t, b.telephone);
  }

  @Post("telephone")
  @HttpCode(200)
  validerTelephone(@Tenant() t: TenantContext, @Body(new ZodPipe(z.object({ code: z.string().trim().min(4).max(12) }))) b: { code: string }) {
    return this.ag.validerNouveauNumero(t, b.code);
  }

  /** Le code SMS de la publication : 10 minutes, renvoi après 60 secondes. */
  @Post("validation/code-sms")
  @HttpCode(200)
  codeSms(@Tenant() t: TenantContext) {
    return this.ag.envoyerCodeSms(t);
  }

  @Post("besoins/:id/retrait")
  @HttpCode(200)
  @Idempotent()
  retrait(@Tenant() t: TenantContext, @Param("id") id: string, @Body(new ZodPipe(retraitBody)) b: z.infer<typeof retraitBody>) {
    return this.ag.retirer(t, id, b.motif, b.precision ?? null);
  }

  /** « Retirer ce chantier » : un chantier d'une ligne qui en a plusieurs. */
  @Post("besoins/:id/retrait-chantier")
  @HttpCode(200)
  @Idempotent()
  retraitChantier(@Tenant() t: TenantContext, @Param("id") id: string) {
    return this.ag.retirerChantier(t, id);
  }

  /** L'onglet Groupés, version finale (Greg, 27 décembre 2026) : mes cartes « Groupé [département] », ma part, le groupe. */
  @Get("groupe")
  groupe(@Tenant() t: TenantContext) {
    return this.ag.groupe(t);
  }

  /** La question de fin du quantitatif : « Tu veux mettre ton ardoise en groupé ? Prochain envoi le 4 janvier. » */
  @Get("projects/:projectId/question")
  question(@Tenant() t: TenantContext, @Param("projectId") projectId: string) {
    this.ag.exigerActif();
    return this.ag.questionDuQuantitatif(t, projectId);
  }

  /** « Aussi en groupé » : un toucher ajoute la ligne, un second la retire. */
  @Put("projects/:projectId/lignes/:key/groupe")
  basculer(@Tenant() t: TenantContext, @Param("projectId") projectId: string, @Param("key") key: string, @Body(new ZodPipe(basculeBody)) b: z.infer<typeof basculeBody>) {
    return this.ag.basculerLigne(t, projectId, key, { groupe: b.groupe, cleIdempotence: b.cleIdempotence });
  }

  @Get("projects/:projectId/lignes")
  lignes(@Tenant() t: TenantContext, @Param("projectId") projectId: string) {
    return this.ag.lignesDuQuantitatif(t, projectId);
  }

  @Put("projects/:projectId/lignes/:key/lot")
  lot(@Tenant() t: TenantContext, @Param("projectId") projectId: string, @Param("key") key: string, @Body(new ZodPipe(lotBody)) b: z.infer<typeof lotBody>) {
    return this.ag.corrigerLot(t, projectId, key, b.lot);
  }
}

/** La tâche planifiée des rappels (secret de la tâche). */
@Controller("v1/internal")
export class AchatsGroupesV1TacheController {
  constructor(
    @Inject(AchatsGroupesV1Service) private readonly ag: AchatsGroupesV1Service,
    @Inject(SessionsGroupeesService) private readonly sessions: SessionsGroupeesService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  // Une limite propre, comme les autres tâches planifiées (recette de nuit, 25 décembre 2026 : ces deux routes n'en avaient pas).
  @Public()
  @Throttle({ default: HOURLY(60) })
  @Get("achats-groupes-v1/rappels")
  rappels(@Headers("authorization") authorization: string | undefined) {
    if (!secretInterneValide(authorization, this.config.cronSecret)) throw forbidden("Scheduled task only");
    return this.ag.rappels();
  }

  /** Les alertes du groupé du matin (Greg, 9 décembre 2026) : 7 h 30 à Paris (deux horaires UTC, été comme hiver). */
  @Public()
  @Throttle({ default: HOURLY(60) })
  @Get("achats-groupes-v1/alertes")
  alertes(@Headers("authorization") authorization: string | undefined) {
    if (!secretInterneValide(authorization, this.config.cronSecret)) throw forbidden("Scheduled task only");
    return this.sessions.alertesDuJour();
  }
}
