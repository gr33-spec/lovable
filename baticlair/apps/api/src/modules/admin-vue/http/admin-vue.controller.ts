import { ReglageMetiers } from "../../../platform/reglages/reglage-metiers.js";
import { fixationsValides, METIERS_CATALOGUE, PIECES_DE_BOIS } from "@baticlair/domain";
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";
import { AdresseAlerte } from "../../../platform/alerts/adresse-alerte.js";
import { ReglageAssistantIa } from "../../../platform/reglages/reglage-assistant-ia.js";
import { ReglageMissions } from "../../../platform/reglages/reglage-missions.js";
import type { AppConfig } from "../../../platform/config/config.js";
import { CONFIG } from "../../../platform/tokens.js";
import { ReglageFixations } from "../../../platform/reglages/reglage-fixations.js";
import { ReglagePlafondsIa } from "../../../platform/reglages/reglage-plafonds-ia.js";
import { RegistreParrainage } from "../../../platform/reglages/registre-parrainage.js";
import { validerReglageParrainage } from "@baticlair/domain";
import { AbonnementService, CodesFondateursService } from "../../abonnement/index.js";
import { DomainError, notFound, validationFailed } from "../../../platform/errors/domain-error.js";
import { HOURLY } from "../../../platform/http/rate-limit.module.js";
import { ZodPipe } from "../../../platform/http/zod.js";
import { CurrentUser, Public, type AuthenticatedUser } from "../../identity/index.js";
import { PilotageService } from "../../pilotage/index.js";
import { AdminVueService } from "../application/admin-vue.service.js";
import { QuestionAdminService } from "../application/question-admin.service.js";
import { ACTIONS_SUPPORT, SupportArtisanService } from "../application/support-artisan.service.js";
import { STATUTS_ERREUR_ARTISAN } from "../../../platform/support/erreurs-artisan.js";
import { CARTES, PERIODES, TableauDeBordService } from "../application/tableau-de-bord.service.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const court = z.string().trim().max(80).optional();
const filtresArtisans = z.object({ q: court, metier: court, departement: court, formule: z.enum(["payant", "gratuit", "pro", "promax", "echec"]).optional(), promo: court, recents: z.enum(["1"]).optional(), inscrit: z.enum(["7j", "30j", "90j", "plus"]).optional(), tri: z.enum(["connexion"]).optional() });
const noteBody = z.object({ texte: z.string().max(4000) });
const supportBody = z.object({ action: z.enum(ACTIONS_SUPPORT) });
const erreurBody = z.object({ statut: z.enum(STATUTS_ERREUR_ARTISAN) });
const filtresNegoces = z.object({ q: court, verifie: z.enum(["oui", "non"]).optional(), famille: court });
const questionBody = z.object({ question: z.string().trim().min(2).max(400) });
const missionsBody = z.object({ actif: z.boolean() });
const metiersBody = z.object({ ouverts: z.union([z.literal("tous"), z.array(z.enum(METIERS_CATALOGUE)).min(1)]) });
const fixationsBody = z.object({ table: z.array(z.object({ piece: z.enum(PIECES_DE_BOIS), epaisseur: z.number(), longueur: z.number(), parKg: z.number() })).max(60) });
/** Les plafonds cachés, en euros par mois d'abonnement : de 0 (tout refuser) à 500 €, au centime. */
const euros = z.number().min(0).max(500).multipleOf(0.01);
/** Le budget IA du jour : de 0 (aucune IA) à 500 € par jour, au centime. */
const budgetJourBody = z.object({ eur: euros });
const plafondsBody = z.object({ pro: euros, promax: euros }).refine((p) => p.promax >= p.pro, { message: "Le plafond de Pro Max ne peut pas être plus bas que celui de Pro." });
const alerteBody = z.object({ adresse: z.string().trim().email().max(200) });
const periodeQuery = z.object({ periode: z.enum(PERIODES).default("28j") });
const jetonBody = z.object({ jeton: z.string().min(10).max(200) });
const codeFondateurBody = z.object({ mois: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(), pourQui: z.string().trim().max(80).nullable().optional() });

/**
 * L'ESPACE ADMIN, VUE GLOBALE (Greg, 14 novembre 2026) : `/v1/admin/vue`. Réservé à l'équipe, double authentification
 * comprise (`exiger`). LECTURE SEULE, sauf l'adresse d'alerte. RGPD : chaque liste ou fiche consultée, et chaque question
 * posée, est écrite au journal de l'admin (qui, quoi, quand).
 */
@Controller("v1/admin/vue")
export class AdminVueController {
  constructor(
    @Inject(AdminVueService) private readonly vue: AdminVueService,
    @Inject(PilotageService) private readonly pilotage: PilotageService,
    @Inject(QuestionAdminService) private readonly questions: QuestionAdminService,
    @Inject(AdresseAlerte) private readonly adresse: AdresseAlerte,
    @Inject(ReglageMissions) private readonly missions: ReglageMissions,
    @Inject(ReglageAssistantIa) private readonly assistantIa: ReglageAssistantIa,
    @Inject(ReglageMetiers) private readonly metiersOuverts: ReglageMetiers,
    @Inject(ReglagePlafondsIa) private readonly plafonds: ReglagePlafondsIa,
    @Inject(ReglageFixations) private readonly fixations: ReglageFixations,
    @Inject(RegistreParrainage) private readonly parrainage: RegistreParrainage,
    @Inject(AbonnementService) private readonly abonnement: AbonnementService,
    @Inject(TableauDeBordService) private readonly tableau: TableauDeBordService,
    @Inject(SupportArtisanService) private readonly support: SupportArtisanService,
    @Inject(CodesFondateursService) private readonly codes: CodesFondateursService,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  /** La note interne de l'admin sur un artisan (jamais montrée à l'artisan). */
  @Post("artisans/:id/note")
  @HttpCode(200)
  async noteArtisan(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(noteBody)) b: z.infer<typeof noteBody>) {
    await this.pilotage.exiger(user);
    if (!uuid.test(id)) throw notFound("Artisan");
    const r = await this.support.noter(id, b.texte, user.email);
    await this.pilotage.journal(user, "support:note", id);
    return r;
  }

  /** Un geste de support (confirmé à l'écran), noté au journal de l'admin : « support:<geste> », la cible est l'entreprise. */
  @Throttle({ default: HOURLY(60) })
  @Post("artisans/:id/support")
  @HttpCode(200)
  async gesteSupport(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(supportBody)) b: z.infer<typeof supportBody>) {
    await this.pilotage.exiger(user);
    if (!uuid.test(id)) throw notFound("Artisan");
    const r = await this.support.agir(id, b.action);
    await this.pilotage.journal(user, `support:${b.action}`, id);
    return r;
  }

  /** Les erreurs techniques rattachées aux artisans (écran, serveur, envoi), avec le lien vers leur fiche. */
  @Get("erreurs")
  async erreurs(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_erreurs", null);
    return this.support.erreurs();
  }

  @Post("erreurs/:id")
  @HttpCode(200)
  async suivreErreur(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string, @Body(new ZodPipe(erreurBody)) b: z.infer<typeof erreurBody>) {
    await this.pilotage.exiger(user);
    if (!uuid.test(id)) throw notFound("Erreur");
    const r = await this.support.suivreErreur(id, b.statut);
    await this.pilotage.journal(user, `erreur:${b.statut}`, id);
    return r;
  }

  /** LA VUE D'ENSEMBLE (Greg, 9 décembre 2026) : les cartes chiffrées de la période (7 j, 28 j, 90 j ou 12 mois). Des nombres seulement. */
  @Get("tableau")
  async tableauDeBord(@CurrentUser() user: AuthenticatedUser, @Query(new ZodPipe(periodeQuery)) q: z.infer<typeof periodeQuery>) {
    await this.pilotage.exiger(user);
    // Ce qui n'est pas encore branché, dit par le serveur (jamais la valeur d'une clé, seulement si elle est posée).
    return { ...(await this.tableau.cartes(q.periode ?? "28j")), branchements: { insee: !!this.config.groupe.inseeApiKey } };
  }

  /** Le détail d'une carte : sa courbe et sa liste (noms d'entreprise, dates). Chaque ouverture est au journal de l'admin. */
  /** Où ils décrochent : les inscrits de la période, étape par étape (des nombres, jamais un nom). */
  @Get("parcours")
  async parcours(@CurrentUser() user: AuthenticatedUser, @Query(new ZodPipe(periodeQuery)) q: z.infer<typeof periodeQuery>) {
    await this.pilotage.exiger(user);
    return this.tableau.parcours(q.periode ?? "28j");
  }

  @Get("tableau/:cle")
  async detailTableau(@CurrentUser() user: AuthenticatedUser, @Param("cle") cle: string, @Query(new ZodPipe(periodeQuery)) q: z.infer<typeof periodeQuery>) {
    await this.pilotage.exiger(user);
    const carte = CARTES.find((c) => c === cle);
    if (!carte) throw notFound("Carte");
    await this.pilotage.journal(user, "vue_tableau_detail", carte);
    return this.tableau.detail(carte, q.periode ?? "28j");
  }

  @Get("accueil")
  async accueil(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.vue.accueil();
  }

  @Get("artisans")
  async artisans(@CurrentUser() user: AuthenticatedUser, @Query(new ZodPipe(filtresArtisans)) f: z.infer<typeof filtresArtisans>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_liste_artisans", f.q ?? null);
    return this.vue.artisans({ q: f.q, metier: f.metier, departement: f.departement, formule: f.formule, promo: f.promo, recents: f.recents === "1", inscrit: f.inscrit, tri: f.tri });
  }

  /** Les dernières connexions des artisans (Greg, 14 décembre 2026) ; consultées au journal de l'admin. */
  @Get("connexions")
  async connexions(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_connexions", null);
    return this.vue.connexions();
  }

  @Get("artisans/:id")
  async artisan(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(user);
    const fiche = uuid.test(id) ? await this.vue.ficheArtisan(id) : null;
    if (!fiche) throw notFound("Company");
    await this.pilotage.journal(user, "vue_fiche_artisan", id);
    return fiche;
  }

  @Get("negoces")
  async negoces(@CurrentUser() user: AuthenticatedUser, @Query(new ZodPipe(filtresNegoces)) f: z.infer<typeof filtresNegoces>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_liste_negoces", f.q ?? null);
    return this.vue.negoces({ q: f.q, verifie: f.verifie, famille: f.famille });
  }

  @Get("negoces/:id")
  async negoce(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(user);
    const fiche = uuid.test(id) ? await this.vue.ficheNegoce(id) : null;
    if (!fiche) throw notFound("CompteNegoce");
    await this.pilotage.journal(user, "vue_fiche_negoce", id);
    return fiche;
  }

  @Get("corrections")
  async corrections(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_corrections_frequentes");
    return this.vue.correctionsFrequentes();
  }

  @Get("articles")
  async articles(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_articles_frequents");
    return this.vue.articlesFrequents();
  }

  /**
   * CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026 ; RÈGLE CHANGÉE : avant, `GET promos`, qui listait qui utilisait
   * le code commun FONDATEUR) : la liste, « Créer un code » (Stripe d'abord) et « Désactiver ». Chaque geste est au journal.
   */
  @Get("codes-fondateurs")
  async codesFondateurs(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_codes_fondateurs");
    return this.codes.lister();
  }

  @Throttle({ default: HOURLY(60) })
  @Post("codes-fondateurs")
  @HttpCode(200)
  async creerCodeFondateur(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(codeFondateurBody)) b: z.infer<typeof codeFondateurBody>) {
    await this.pilotage.exiger(user);
    const r = await this.codes.creer({ mois: b.mois, pourQui: b.pourQui ?? null, par: user.email });
    await this.pilotage.journal(user, "code_fondateur_cree", `${r.code.code} · ${r.code.mois} mois`);
    return r;
  }

  @Throttle({ default: HOURLY(60) })
  @Post("codes-fondateurs/:id/desactiver")
  @HttpCode(200)
  async desactiverCodeFondateur(@CurrentUser() user: AuthenticatedUser, @Param("id") id: string) {
    await this.pilotage.exiger(user);
    if (!uuid.test(id)) throw notFound("Code");
    const r = await this.codes.desactiver(id);
    await this.pilotage.journal(user, "code_fondateur_desactive", r.code);
    return r;
  }

  /** « Pose ta question » : des chiffres agrégés, lecture seule ; la question est journalisée. */
  @Throttle({ default: HOURLY(120) })
  @Post("question")
  @HttpCode(200)
  async question(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(questionBody)) b: z.infer<typeof questionBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_question", b.question.slice(0, 200));
    return this.questions.repondre(b.question, user.userId);
  }

  @Get("reglages/alerte")
  async alerte(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.adresse.etat();
  }

  /** Étape 1 de la double validation : le lien part vers la nouvelle adresse ; rien ne change avant le clic. */
  @Throttle({ default: HOURLY(10) })
  @Post("reglages/alerte")
  @HttpCode(200)
  async demanderAlerte(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(alerteBody)) b: z.infer<typeof alerteBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "alerte_adresse_demandee", b.adresse);
    return this.adresse.demander(b.adresse, user.email);
  }

  /** L'interrupteur des missions (Greg, 16 novembre 2026) : coupées, l'application affiche « Bientôt ». */
  @Get("reglages/missions")
  async etatMissions(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.missions.etat();
  }

  /** Un clic : ouvre ou coupe les missions pour tout le monde, sans redéploiement. Noté au journal de l'admin. */
  @Throttle({ default: HOURLY(30) })
  @Post("reglages/missions")
  @HttpCode(200)
  async reglerMissions(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(missionsBody)) b: z.infer<typeof missionsBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, b.actif ? "missions_ouvertes" : "missions_coupees", null);
    return this.missions.regler(b.actif);
  }

  /** Les métiers ouverts (Greg, 8 décembre 2026) : Couverture seule par défaut en production ; les autres s'ouvrent ici. */
  @Get("reglages/metiers")
  async etatMetiers(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.metiersOuverts.etat();
  }

  /** Un clic, confirmé à l'écran : la liste des métiers ouverts, sans redéploiement. La couverture reste toujours ouverte. Noté au journal. */
  @Post("reglages/metiers")
  @HttpCode(200)
  async reglerMetiers(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(metiersBody)) b: z.infer<typeof metiersBody>) {
    await this.pilotage.exiger(user);
    const r = await this.metiersOuverts.regler(b.ouverts);
    await this.pilotage.journal(user, "metiers_ouverts", null);
    return r;
  }

  /** L'interrupteur d'urgence de l'assistant IA (Greg, 7 décembre 2026) : allumé par défaut, éteint d'un clic. */
  @Get("reglages/assistant-ia")
  async etatAssistantIa(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.assistantIa.etat();
  }

  /** Un clic, confirmé à l'écran : éteint ou rallume l'assistant pour tout le monde, sans redéploiement. Noté au journal. */
  @Throttle({ default: HOURLY(30) })
  @Post("reglages/assistant-ia")
  @HttpCode(200)
  async reglerAssistantIa(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(missionsBody)) b: z.infer<typeof missionsBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, b.actif ? "assistant_ia_allume" : "assistant_ia_eteint", null);
    return this.assistantIa.regler(b.actif);
  }

  /** L'offre de lancement de Pro (Greg, 28 novembre 2026) : allumée, 19,90 € pour un nouvel abonné ; coupée, 29,90 €. */
  @Get("reglages/offre-lancement")
  async etatOffreLancement(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.abonnement.etatOffreLancement();
  }

  /** Un clic, confirmé à l'écran : coupe ou rallume l'offre pour les NOUVEAUX abonnés. Noté au journal de l'admin. */
  @Throttle({ default: HOURLY(30) })
  @Post("reglages/offre-lancement")
  @HttpCode(200)
  async reglerOffreLancement(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(missionsBody)) b: z.infer<typeof missionsBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, b.actif ? "offre_lancement_allumee" : "offre_lancement_coupee", null);
    return this.abonnement.reglerOffreLancement(b.actif);
  }

  /** Les plafonds cachés des abonnés (Greg, 15 novembre 2026) : euros de consommation par mois d'abonnement, Pro et Pro Max. */
  @Get("reglages/plafonds-ia")
  async etatPlafonds(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.plafonds.etat();
  }

  /** Régler les plafonds : appliqué tout de suite, sans redéploiement. Noté au journal de l'admin. */
  @Throttle({ default: HOURLY(30) })
  @Post("reglages/plafonds-ia")
  @HttpCode(200)
  async reglerPlafonds(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(plafondsBody)) b: z.infer<typeof plafondsBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "plafonds_ia_regles", `Pro ${b.pro} €, Pro Max ${b.promax} €`);
    return this.plafonds.regler(b);
  }

  /** La table des pointes du bois (Greg, 26 décembre 2026) : la pièce, son épaisseur, la longueur, le nombre au kilo. */
  @Get("reglages/fixations")
  async etatFixations(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.fixations.etat();
  }

  @Throttle({ default: HOURLY(30) })
  @Post("reglages/fixations")
  @HttpCode(200)
  async reglerFixations(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(fixationsBody)) b: z.infer<typeof fixationsBody>) {
    await this.pilotage.exiger(user);
    const table = fixationsValides(b.table);
    if (!table) throw validationFailed("Une pointe doit être plus longue que la pièce, et chaque pièce n'a qu'une règle par épaisseur.", { reason: "table_invalide" });
    await this.pilotage.journal(user, "fixations_reglees", table.map((f) => `${f.piece} ${f.epaisseur} mm : ${f.longueur} mm`).join(", ").slice(0, 400));
    return this.fixations.regler(table);
  }

  /** Le budget IA du jour, toutes dépenses confondues (audit du 18 décembre 2026) : 20 € par défaut, alerte à 80 %. */
  @Get("reglages/budget-ia-jour")
  async etatBudgetIaJour(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.plafonds.etatBudgetJour();
  }

  /** Régler le budget du jour : appliqué tout de suite (au plus 30 secondes), sans redéploiement. Noté au journal. */
  @Throttle({ default: HOURLY(30) })
  @Post("reglages/budget-ia-jour")
  @HttpCode(200)
  async reglerBudgetIaJour(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(budgetJourBody)) b: z.infer<typeof budgetJourBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "budget_ia_jour_regle", `${b.eur} €`);
    return this.plafonds.reglerBudgetJour(b.eur);
  }

  /** Le plafond du jour des comptes sans e-mail confirmé (Greg, 27 décembre 2026) : 2 € par défaut. */
  @Get("reglages/ia-sans-email")
  async etatIaSansEmail(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    return this.plafonds.etatSansEmailJour();
  }

  @Throttle({ default: HOURLY(30) })
  @Post("reglages/ia-sans-email")
  @HttpCode(200)
  async reglerIaSansEmail(@CurrentUser() user: AuthenticatedUser, @Body(new ZodPipe(budgetJourBody)) b: z.infer<typeof budgetJourBody>) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "ia_sans_email_regle", `${b.eur} €`);
    return this.plafonds.reglerSansEmailJour(b.eur);
  }

  /**
   * LE PARRAINAGE (Greg, 29 novembre 2026) : le réglage en service, ses versions, et le registre des paiements des filleuls.
   * Programme fermé par défaut : rien ne se calcule, ne s'affiche à un artisan, ne s'envoie ni ne se verse.
   */
  @Get("reglages/parrainage")
  async etatParrainage(@CurrentUser() user: AuthenticatedUser) {
    await this.pilotage.exiger(user);
    await this.pilotage.journal(user, "vue_parrainage");
    return this.parrainage.vueAdmin();
  }

  /** Enregistrer le réglage : une nouvelle version (les anciennes restent). Ouvrir se confirme à l'écran. Noté au journal. */
  @Throttle({ default: HOURLY(30) })
  @Post("reglages/parrainage")
  @HttpCode(200)
  async reglerParrainage(@CurrentUser() user: AuthenticatedUser, @Body() b: unknown) {
    await this.pilotage.exiger(user);
    const v = validerReglageParrainage(b);
    if (!("reglage" in v)) throw new DomainError("validation_failed", v.fautes.join(" "), { reason: "reglage_parrainage", fautes: v.fautes });
    const r = await this.parrainage.regler(v.reglage, user.email);
    await this.pilotage.journal(user, v.reglage.ouvert ? "parrainage_ouvert" : "parrainage_ferme", `version ${r.version}`);
    return this.parrainage.vueAdmin();
  }
}

/** Étape 2 : le clic du lien reçu sur la nouvelle adresse. Le jeton fait foi (comme un lien de confirmation d'e-mail). */
@Controller("v1/public/admin")
export class AdminVuePublicController {
  constructor(@Inject(AdresseAlerte) private readonly adresse: AdresseAlerte) {}

  @Public()
  @Throttle({ default: HOURLY(30) })
  @Post("alerte/confirmer")
  @HttpCode(200)
  confirmer(@Body(new ZodPipe(jetonBody)) b: z.infer<typeof jetonBody>) {
    return this.adresse.confirmer(b.jeton);
  }
}
