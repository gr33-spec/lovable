import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Query, UseGuards } from "@nestjs/common";
import type { LigneEnCours } from "@baticlair/domain";
import { z } from "zod";
import type { AppConfig } from "../../../platform/config/config.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { forbidden } from "../../../platform/errors/domain-error.js";
import { exigerDeuxFacteurs } from "../../../platform/http/deux-facteurs.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CONFIG } from "../../../platform/tokens.js";
import { Tenant, TenantGuard, type TenantContext } from "../../tenancy/index.js";
import { CatalogueService } from "../application/catalogue.service.js";

const comprendreBody = z.object({ lignes: z.array(z.object({ libelle: z.string().trim().min(1).max(200), unite: z.string().trim().max(40).nullable().optional() })).min(1).max(20) });

const cote = z.number().positive().max(100_000);
const ligneBody = z.object({
  designation: z.string().trim().min(1).max(240),
  qte: z.string().trim().max(20).nullable().optional(),
  unite: z.string().trim().max(40).nullable().optional(),
  cotes: z.object({ surface: cote, longueur: cote, pans: z.union([z.literal(1), z.literal(2)]), descentes: cote.max(50), hauteur: cote.max(100) }).partial().optional(),
  // Une valeur par défaut changée d'un toucher (« Crochets de 11 cm » → 9) : une clé du moteur, une valeur courte.
  reponses: z.record(z.string().regex(/^param:[a-z_]+(?:@[\w-]+)?$/), z.string().max(12)).optional(),
});
const vaAvecBody = z.object({ materiau: ligneBody, liste: z.array(ligneBody).max(200).default([]) });
const chantierBody = z.object({ q: z.string().max(120), liste: z.array(ligneBody).max(200) });

/** Le catalogue de l'artisan : « Métier : Couverture ▾ », les listes (un toucher par niveau), la recherche. */
@Controller("v1/catalogue")
@UseGuards(TenantGuard)
export class CatalogueController {
  constructor(@Inject(CatalogueService) private readonly catalogue: CatalogueService) {}

  @Get()
  lire(@Tenant() tenant: TenantContext, @Query("metier") metier?: string, @Query("q") q?: string) {
    return this.catalogue.lire(tenant, metier, (q ?? "").slice(0, 120));
  }

  /** « Va avec » (Greg, 27 décembre 2026) : les compléments d'un matériau, dimensionnés par le moteur. Calcul seul, aucun appel IA. */
  @Post("va-avec")
  @HttpCode(200)
  vaAvec(@Tenant() tenant: TenantContext, @Body(new ZodPipe(vaAvecBody)) body: z.infer<typeof vaAvecBody>) {
    return this.catalogue.vaAvec(tenant, body.materiau as LigneEnCours, body.liste as LigneEnCours[]);
  }

  /** « Pour ton chantier » : les compléments de la liste en cours qui répondent à la recherche. */
  @Post("pour-mon-chantier")
  @HttpCode(200)
  pourMonChantier(@Tenant() tenant: TenantContext, @Body(new ZodPipe(chantierBody)) body: z.infer<typeof chantierBody>) {
    return this.catalogue.pourMonChantier(tenant, body.q, body.liste as LigneEnCours[]);
  }

  /** « 36 mètres de Lito » : l'article du catalogue le plus probable, ses variantes et ce qu'il reste à demander. */
  @Post("comprendre")
  @HttpCode(200)
  comprendre(@Tenant() tenant: TenantContext, @Body(new ZodPipe(comprendreBody)) body: z.infer<typeof comprendreBody>) {
    return this.catalogue.comprendre(tenant, body.lignes.map((l) => ({ libelle: l.libelle, unite: l.unite ?? null })));
  }
}


const texte = (max: number) => z.string().trim().min(1).max(max);
const ajoutBody = z.object({ metier: texte(40), famille: texte(80), produit: texte(120), variante: z.string().trim().max(120).nullable(), designation: z.string().trim().max(200).nullable(), unite: texte(40), synonymes: z.array(texte(60)).max(30).default([]) });
const modifBody = z.object({ metier: texte(40), famille: texte(80), produit: texte(120), variante: z.string().trim().max(120).nullable(), designation: texte(200), unite: texte(40), synonymes: z.array(texte(60)).max(30), masque: z.boolean(), aVerifier: z.boolean(), metiersSecondaires: z.array(texte(40)).max(11) }).partial();

const accepterBody = z.object({ cle: texte(200), metier: texte(40), famille: texte(80) });
const ecarterBody = z.object({ cle: texte(200) });

/** L'admin du catalogue : ajouter, renommer, masquer (réservé aux `GROUPE_ADMINS`, code à 6 chiffres). */
@Controller("v1/admin/catalogue")
@UseGuards(TenantGuard)
export class AdminCatalogueController {
  constructor(
    @Inject(CatalogueService) private readonly catalogue: CatalogueService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  private async garde(tenant: TenantContext) {
    const user = await this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { email: true } });
    if (!user || !this.config.groupe.admins.includes(user.email.toLowerCase())) throw forbidden("Reserved to admins");
    await exigerDeuxFacteurs(this.prisma, tenant.userId);
    return user.email;
  }

  /** Chaque changement du catalogue va au journal de l'admin, comme les autres gestes de l'admin (relecture du 30 octobre 2026). */
  private journal(tenant: TenantContext, email: string, action: string, cible: string) {
    return this.prisma.journalAdmin.create({ data: { userId: tenant.userId, email, action: `catalogue:${action}`, cible: cible.slice(0, 200) } });
  }

  @Get()
  async lister(@Tenant() tenant: TenantContext, @Query("metier") metier?: string, @Query("q") q?: string) {
    await this.garde(tenant);
    return this.catalogue.admin(metier, (q ?? "").slice(0, 120));
  }

  @Post()
  async ajouter(@Tenant() tenant: TenantContext, @Body(new ZodPipe(ajoutBody)) body: z.infer<typeof ajoutBody>) {
    const email = await this.garde(tenant);
    const r = await this.catalogue.ajouter({ ...body, variante: body.variante ?? null, designation: body.designation ?? null });
    await this.journal(tenant, email, "ajout", `${body.metier} › ${body.famille} › ${body.produit}${body.variante ? ` › ${body.variante}` : ""}`);
    return r;
  }

  /** Les intitulés génériques écrits par plusieurs entreprises, à ajouter au catalogue ou non (Greg, 30 octobre 2026, nuit). */
  @Get("propositions")
  async propositions(@Tenant() tenant: TenantContext) {
    await this.garde(tenant);
    return { items: await this.catalogue.propositions() };
  }

  @Post("propositions/accepter")
  async accepter(@Tenant() tenant: TenantContext, @Body(new ZodPipe(accepterBody)) body: z.infer<typeof accepterBody>) {
    const email = await this.garde(tenant);
    const r = await this.catalogue.accepterProposition(body.cle, body.metier, body.famille);
    await this.journal(tenant, email, "proposition", `${body.metier} › ${body.famille} › ${body.cle}`);
    return r;
  }

  /** Écarter une référence des artisans (Greg, 31 octobre 2026, soir) : elle n'est plus proposée à tous. */
  @Post("propositions/ecarter")
  async ecarter(@Tenant() tenant: TenantContext, @Body(new ZodPipe(ecarterBody)) body: z.infer<typeof ecarterBody>) {
    const email = await this.garde(tenant);
    const r = await this.catalogue.ecarterProposition(body.cle);
    await this.journal(tenant, email, "proposition écartée", body.cle);
    return r;
  }

  /** Ce que la synchronisation ajouterait (lecture seule) : les articles de l'amorce absents de la base. */
  @Get("synchronisation")
  async etatDeSynchronisation(@Tenant() tenant: TenantContext) {
    await this.garde(tenant);
    return this.catalogue.etatDeSynchronisation();
  }

  /**
   * LA SYNCHRONISATION EXPLICITE DU CATALOGUE (Greg, 12 novembre 2026) : un geste de l'admin, jamais une conséquence de la
   * lecture d'un artisan. N'ajoute que les articles absents ; ne modifie ni ne supprime rien ; rejouable sans doublon.
   */
  @Post("synchronisation")
  @HttpCode(200)
  async synchroniser(@Tenant() tenant: TenantContext) {
    const email = await this.garde(tenant);
    const r = await this.catalogue.synchroniser();
    await this.journal(tenant, email, "synchronisation", `${r.ajoutes} ajoutés ; ${r.avant.enBase} → ${r.apres.enBase} articles`);
    return r;
  }

  @Patch()
  async modifier(@Tenant() tenant: TenantContext, @Query("cle") cle: string | undefined, @Body(new ZodPipe(modifBody)) body: z.infer<typeof modifBody>) {
    const email = await this.garde(tenant);
    const r = await this.catalogue.modifier(cle ?? "", body);
    await this.journal(tenant, email, body.masque === true ? "masque" : body.masque === false ? "affiche" : body.aVerifier === true ? "à vérifier" : body.aVerifier === false ? "vérifié" : body.metier !== undefined || body.metiersSecondaires !== undefined ? "classement" : "modification", `${cle ?? ""}${body.metier ? ` → ${body.metier}` : ""}${body.metiersSecondaires ? ` + ${body.metiersSecondaires.join(", ") || "aucun métier secondaire"}` : ""}`);
    return r;
  }
}
