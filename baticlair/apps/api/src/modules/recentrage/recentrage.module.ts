import { Inject, Module, type OnModuleInit } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import type { Alerter } from "../../platform/alerts/alerter.js";
import { ALERTER, CONFIG, EMAIL_SENDER, PUSH_SENDER } from "../../platform/tokens.js";
import type { PushSender } from "../../platform/push/push.port.js";
import { NotificationsGroupeService } from "../../platform/notifications/notifications-artisan.js";
import { lienEmailsCoupes } from "../privacy/index.js";
import { AbonnementModule, AbonnementService } from "../abonnement/index.js";
import { AiUsageModule, AnalysisMeter } from "../ai-usage/index.js";
import { CommandeDuMoisService, EspaceNegoceService, GroupeModule, GroupeService } from "../groupe/index.js";
import { IdentiteService } from "./application/identite.service.js";
import { IdentiteController } from "./http/identite.controller.js";
import { PriceRequestsModule, PriceRequestsService } from "../price-requests/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { PilotageModule } from "../pilotage/index.js";
import { DemandePersoService } from "./application/demande-perso.service.js";
import { AdresseMobiizModule, AdresseMobiizService } from "../adresse-mobiiz/index.js";
import { DroitsService } from "./application/droits.service.js";
import { RegroupementsService } from "./application/regroupements.service.js";
import { HypothesesService } from "./application/hypotheses.service.js";
import { NegocieService } from "./application/negocie.service.js";
import { ObservatoireService } from "./application/observatoire.service.js";
import { ApiRechercheEntreprises, FakeRechercheEntreprises, VerificationNegoceService } from "./application/verification-negoce.service.js";
import { ChasseurController, NegocieAdminController, NegocieController } from "./http/negocie.controller.js";
import { ChiffrageController, RecentrageController, RecentrageNegoceController, RegroupementsController, HypothesesController } from "./http/recentrage.controller.js";

/**
 * RECENTRAGE (Greg, 25 octobre 2026) : la demande perso, « Mes prix », les droits gratuit / payant. Branche au démarrage
 * le lien de chiffrage dans le mail de demande de devis, le payant offert dans l'abonnement, la limite gratuite des lectures.
 */
@Module({
  imports: [TenancyModule, AbonnementModule, PriceRequestsModule, GroupeModule, AiUsageModule, PilotageModule, AdresseMobiizModule],
  controllers: [IdentiteController, RecentrageController, ChiffrageController, RecentrageNegoceController, RegroupementsController, HypothesesController, NegocieController, ChasseurController, NegocieAdminController],
  providers: [
    {
      provide: DroitsService,
      useFactory: (p: PrismaService, a: AbonnementService, c: AppConfig) => new DroitsService(p, a, { zonesActives: c.groupe.departements, seuilZoneActive: c.groupe.recentrage.seuilZoneActive, lecturesGratuites: c.groupe.recentrage.lecturesGratuites, lecturesIaGratuitTotal: c.groupe.negocie.lecturesIaGratuitTotal, usdToEur: Number(c.aiCost.usdToEur), emailVerifieExige: c.ai.provider === "anthropic" || c.ai.provider === "openai", proMaxPropose: c.abonnement.proMaxPropose }),
      inject: [PrismaService, AbonnementService, CONFIG],
    },
    {
      provide: DemandePersoService,
      useFactory: (p: PrismaService, pr: PriceRequestsService, d: DroitsService, espace: EspaceNegoceService, e: TransactionalEmailSender, push: PushSender, c: AppConfig) => {
        const s = new DemandePersoService(p, pr, d, (n) => espace.inviter(n), e, { webAppUrl: c.webAppUrl });
        // Lot final, point 6 : les relances préviennent l'artisan comme les achats groupés (notification, puis e-mail).
        const notifs = new NotificationsGroupeService(p, push, e, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine, c.webAppUrl);
        s.brancherPrevenir((companyId, m, courriel) => notifs.prevenir(companyId, m, courriel));
        return s;
      },
      inject: [PrismaService, PriceRequestsService, DroitsService, EspaceNegoceService, EMAIL_SENDER, PUSH_SENDER, CONFIG],
    },
    {
      provide: RegroupementsService,
      useFactory: (p: PrismaService, cmd: CommandeDuMoisService, d: DroitsService, dp: DemandePersoService, c: AppConfig) => new RegroupementsService(p, cmd, d, dp, c.groupe.recentrage),
      inject: [PrismaService, CommandeDuMoisService, DroitsService, DemandePersoService, CONFIG],
    },
    {
      provide: HypothesesService,
      useFactory: (p: PrismaService, d: DroitsService, dp: DemandePersoService, c: AppConfig) => new HypothesesService(p, d, dp, () => (c.abonnement.paiement === "stripe" ? "F" : "TEST")),
      inject: [PrismaService, DroitsService, DemandePersoService, CONFIG],
    },
    {
      provide: ObservatoireService,
      useFactory: (p: PrismaService) => new ObservatoireService(p),
      inject: [PrismaService],
    },
    {
      provide: NegocieService,
      useFactory: (p: PrismaService, d: DroitsService, cmd: CommandeDuMoisService, o: ObservatoireService, e: TransactionalEmailSender, push: PushSender, c: AppConfig) =>
        new NegocieService(p, d, cmd, o, e, push, { webAppUrl: c.webAppUrl, mode: c.groupe.negocie.mode, chasseurs: c.groupe.negocie.chasseurs, admins: c.groupe.admins, commissionDefaut: c.groupe.negocie.commissionDefaut, seuilAnonymat: c.groupe.recentrage.seuilAnonymat, emailChasseur: c.groupe.negocie.emailChasseur, delaiLivraisonJours: c.groupe.negocie.delaiLivraisonJours }),
      inject: [PrismaService, DroitsService, CommandeDuMoisService, ObservatoireService, EMAIL_SENDER, PUSH_SENDER, CONFIG],
    },
    {
      provide: IdentiteService,
      useFactory: (p: PrismaService, v: VerificationNegoceService, g: GroupeService) => new IdentiteService(p, v, (t) => g.verifierSiret(t)),
      inject: [PrismaService, VerificationNegoceService, GroupeService],
    },
    {
      provide: VerificationNegoceService,
      useFactory: (c: AppConfig) => {
        const r = c.groupe.negocie.rechercheEntreprises;
        return new VerificationNegoceService(r === "off" ? null : r === "fake" ? new FakeRechercheEntreprises() : new ApiRechercheEntreprises(), { naf: c.groupe.negocie.naf, fake: r === "fake" });
      },
      inject: [CONFIG],
    },
  ],
  exports: [DroitsService, DemandePersoService, RegroupementsService, NegocieService, ObservatoireService],
})
export class RecentrageModule implements OnModuleInit {
  constructor(
    @Inject(PriceRequestsService) private readonly priceRequests: PriceRequestsService,
    @Inject(AbonnementService) private readonly abonnement: AbonnementService,
    @Inject(AnalysisMeter) private readonly meter: AnalysisMeter,
    @Inject(DroitsService) private readonly droits: DroitsService,
    @Inject(DemandePersoService) private readonly demandes: DemandePersoService,
    @Inject(CommandeDuMoisService) private readonly commande: CommandeDuMoisService,
    @Inject(RegroupementsService) private readonly regroupements: RegroupementsService,
    @Inject(NegocieService) private readonly negocie: NegocieService,
    @Inject(AdresseMobiizService) private readonly adresses: AdresseMobiizService,
    @Inject(ObservatoireService) private readonly observatoire: ObservatoireService,
    @Inject(VerificationNegoceService) private readonly verification: VerificationNegoceService,
    @Inject(EspaceNegoceService) private readonly espace: EspaceNegoceService,
    @Inject(ALERTER) private readonly alerter: Alerter,
  ) {}

  onModuleInit(): void {
    // R7 : le SMS « Préviens ton négoce » nomme l'adresse Mobiiz qui envoie la demande.
    this.demandes.brancherAdresseEnvoi(async (companyId) => (await this.adresses.expediteur(companyId))?.from.match(/<([^>]+)>/)?.[1] ?? null);
    this.demandes.brancherExpediteur((companyId) => this.adresses.expediteur(companyId));
    this.priceRequests.brancherComplement((requestId, recipientId) => this.demandes.complement(requestId, recipientId));
    this.abonnement.brancherOffert((companyId) => this.droits.offertPour(companyId));
    this.meter.brancherLimiteGratuite((companyId) => this.droits.limiteGratuite(companyId));
    // Greg, 15 novembre 2026 : 3 analyses offertes en tout (scans compris) pour un compte gratuit ; plafond caché pour un abonné.
    this.droits.brancherAnalysesFaites((companyId) => this.meter.compter(companyId, false));
    this.meter.brancherPlafond((companyId) => this.droits.verifierPlafond(companyId));
    this.droits.brancherAlerte((m) => this.alerter.alert("conso_ia", m));
    this.meter.brancherEmail((userId) => this.droits.verifierEmail(userId));
    this.meter.brancherDroitIa((companyId, userId) => this.droits.assistantPermis(companyId, userId));
    this.meter.brancherScan((companyId) => this.droits.verifierScan(companyId));
    this.commande.brancherVolume((c) => this.regroupements.volume(c));
    // Business model final (25 octobre 2026) : veille, observatoire, vérification des négoces, mode des regroupements.
    this.demandes.brancherApresEnvoi((companyId, requestId) => this.negocie.mettreEnVeille(companyId, requestId));
    this.demandes.brancherObservatoire(this.observatoire);
    this.espace.brancherVerification((i) => this.verification.verifier(i));
    this.regroupements.brancherMode(() => this.negocie.mode());
    // Achat groupé par métier (27 octobre 2026, 2e message) : en mode automatique, plus d'essai (gratuit sans limite de temps).
    const modeAuto = async () => (await this.negocie.mode()) === "automatique";
    this.droits.brancherModeAuto(modeAuto);
    this.abonnement.brancherSansEssai(modeAuto);
  }
}
