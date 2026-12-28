import { Inject, Module, type OnModuleInit } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import type { Alerter } from "../../platform/alerts/alerter.js";
import { ALERTER, CONFIG, EMAIL_SENDER, PUSH_SENDER } from "../../platform/tokens.js";
import type { PushSender } from "../../platform/push/push.port.js";
import { NotificationsGroupeService } from "../../platform/notifications/notifications-artisan.js";
import { NotificationsMessagesService } from "../../platform/notifications/notifications-messages.js";
import { lienEmailsCoupes } from "../privacy/index.js";
import { AbonnementModule, AbonnementService } from "../abonnement/index.js";
import { AiUsageModule, AnalysisMeter } from "../ai-usage/index.js";
import { EspaceNegoceService, GroupeModule, GroupeService } from "../groupe/index.js";
import { IdentiteService } from "./application/identite.service.js";
import { IdentiteController } from "./http/identite.controller.js";
import { PriceRequestsModule, PriceRequestsService } from "../price-requests/index.js";
import { MetiersDuCompte } from "../../platform/reglages/metiers-du-compte.js";
import { TenancyModule } from "../tenancy/index.js";
import { PilotageModule } from "../pilotage/index.js";
import { DemandePersoService } from "./application/demande-perso.service.js";
import { AdresseMobiizModule, AdresseMobiizService, ReponsesRecuesService } from "../adresse-mobiiz/index.js";
import { DroitsService } from "./application/droits.service.js";
import { HypothesesService } from "./application/hypotheses.service.js";
import { ObservatoireService } from "./application/observatoire.service.js";
import { ApiRechercheEntreprises, FakeRechercheEntreprises, VerificationNegoceService } from "./application/verification-negoce.service.js";
import { NegocesAdminController, PrevenirEtSecteurController } from "./http/negoces-admin.controller.js";
import { ChiffrageController, RecentrageController, RecentrageNegoceController, HypothesesController } from "./http/recentrage.controller.js";

/**
 * RECENTRAGE (Greg, 25 octobre 2026) : la demande perso, « Mes prix », les droits gratuit / payant. Branche au démarrage
 * le lien de chiffrage dans le mail de demande de devis, le payant offert dans l'abonnement, la limite gratuite des lectures.
 */
@Module({
  imports: [TenancyModule, AbonnementModule, PriceRequestsModule, GroupeModule, AiUsageModule, PilotageModule, AdresseMobiizModule],
  controllers: [IdentiteController, RecentrageController, ChiffrageController, RecentrageNegoceController, HypothesesController, PrevenirEtSecteurController, NegocesAdminController],
  providers: [
    {
      provide: DroitsService,
      useFactory: (p: PrismaService, a: AbonnementService, c: AppConfig, m: MetiersDuCompte) => {
        const d = new DroitsService(p, a, { zonesActives: c.groupe.departements, seuilZoneActive: c.groupe.recentrage.seuilZoneActive, lecturesIaGratuitTotal: c.groupe.negocie.lecturesIaGratuitTotal, usdToEur: Number(c.aiCost.usdToEur), emailVerifieExige: c.ai.provider === "anthropic" || c.ai.provider === "openai", proMaxPropose: c.abonnement.proMaxPropose, sansPlafond: c.vercelProduction ? [] : c.groupe.admins });
        d.brancherMetiersVisibles((companyId) => m.pourUneEntreprise(companyId).then((v) => v.trades));
        return d;
      },
      inject: [PrismaService, AbonnementService, CONFIG, MetiersDuCompte],
    },
    {
      provide: DemandePersoService,
      useFactory: (p: PrismaService, pr: PriceRequestsService, d: DroitsService, espace: EspaceNegoceService, e: TransactionalEmailSender, push: PushSender, c: AppConfig) => {
        const s = new DemandePersoService(p, pr, d, (n) => espace.inviter(n), e, { webAppUrl: c.webAppUrl, secretSms: c.authSecret, stopNegoce: (email, nom) => espace.lienStopPourEmail(email, new Date(), nom), abonnerZone: (e, m) => espace.abonnerZone(e, m), lienStop: (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), messages: new NotificationsMessagesService(p, e, c.webAppUrl, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine) });
        // Lot final, point 6 : les relances préviennent l'artisan comme les achats groupés (notification, puis e-mail).
        const notifs = new NotificationsGroupeService(p, push, e, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine, c.webAppUrl);
        s.brancherPrevenir((companyId, m, courriel) => notifs.prevenir(companyId, m, courriel));
        return s;
      },
      inject: [PrismaService, PriceRequestsService, DroitsService, EspaceNegoceService, EMAIL_SENDER, PUSH_SENDER, CONFIG],
    },
    {
      provide: HypothesesService,
      useFactory: (p: PrismaService, d: DroitsService, dp: DemandePersoService, c: AppConfig) => new HypothesesService(p, d, dp, () => (c.abonnement.paiement === "stripe" ? "F" : "TEST"), undefined, Number(c.aiCost.usdToEur)),
      inject: [PrismaService, DroitsService, DemandePersoService, CONFIG],
    },
    {
      provide: ObservatoireService,
      useFactory: (p: PrismaService) => new ObservatoireService(p),
      inject: [PrismaService],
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
  exports: [DroitsService, DemandePersoService, ObservatoireService],
})
export class RecentrageModule implements OnModuleInit {
  constructor(
    @Inject(PriceRequestsService) private readonly priceRequests: PriceRequestsService,
    @Inject(AbonnementService) private readonly abonnement: AbonnementService,
    @Inject(AnalysisMeter) private readonly meter: AnalysisMeter,
    @Inject(DroitsService) private readonly droits: DroitsService,
    @Inject(DemandePersoService) private readonly demandes: DemandePersoService,
    @Inject(AdresseMobiizService) private readonly adresses: AdresseMobiizService,
    @Inject(ReponsesRecuesService) private readonly reponses: ReponsesRecuesService,
    @Inject(ObservatoireService) private readonly observatoire: ObservatoireService,
    @Inject(VerificationNegoceService) private readonly verification: VerificationNegoceService,
    @Inject(EspaceNegoceService) private readonly espace: EspaceNegoceService,
    @Inject(ALERTER) private readonly alerter: Alerter,
  ) {}

  onModuleInit(): void {
    this.demandes.brancherExpediteur((companyId) => this.adresses.expediteur(companyId));
    // Greg, 11 décembre 2026 : le devis déposé par le négoce arrive dans Messages, comme une réponse par e-mail.
    this.demandes.brancherDevisDepose((d) => this.reponses.devisDepose(d));
    // Greg, 12 décembre 2026 : un dépôt de devis qui échoue côté serveur part en alerte (un négoce ne réessaiera pas).
    this.demandes.brancherAlerte((m) => this.alerter.alert("depot_devis_negoce", m));
    this.priceRequests.brancherComplement((requestId, recipientId) => this.demandes.complement(requestId, recipientId));
    this.abonnement.brancherOffert((companyId) => this.droits.offertPour(companyId));
    this.meter.brancherLimiteGratuite((companyId) => this.droits.limiteGratuite(companyId));
    // Greg, 15 novembre 2026 : 3 analyses offertes en tout (une par chantier commencé, 28 décembre 2026) pour un compte gratuit ; plafond caché pour un abonné.
    this.droits.brancherChantiers((companyId) => this.meter.chantiersCommences(companyId));
    this.meter.brancherPlafond((companyId) => this.droits.verifierPlafond(companyId));
    this.droits.brancherAlerte((m) => this.alerter.alert("conso_ia", m));
    this.meter.brancherEmail((userId, companyId, nouveau) => this.droits.verifierEmail(userId, companyId, nouveau));
    this.meter.brancherDroitIa((companyId, userId, chantier) => this.droits.assistantPermis(companyId, userId, chantier));
    this.meter.brancherScan((companyId, nouveau) => this.droits.verifierScan(companyId, nouveau));
    // Greg, 11 décembre 2026 : métier pas encore ouvert, le quantitatif avec l'IA (devis, photo, voix) est refusé.
    this.meter.brancherMetiersVisibles((companyId) => this.droits.metiersVisibles(companyId));
    this.meter.brancherMetier((companyId) => this.droits.verifierMetier(companyId));
    // Business model final (25 octobre 2026) : observatoire, vérification des négoces.
    this.demandes.brancherObservatoire(this.observatoire);
    this.espace.brancherVerification((i) => this.verification.verifier(i));
    // Achat groupé par métier (27 octobre 2026, 2e message) : plus d'essai (gratuit sans limite de temps). L'ancien mode
    // des regroupements, qui le gardait, est supprimé (30 novembre 2026).
    this.abonnement.brancherSansEssai(async () => true);
  }
}
