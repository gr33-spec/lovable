import { EspaceNegoceService } from "../groupe/index.js";
import { ReglageMetiers } from "../../platform/reglages/reglage-metiers.js";
import { Module } from "@nestjs/common";
import { GeoApiCommunes, TableCommunes, type AnnuaireCommunes } from "../../platform/communes/communes.js";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import { ALERTER, CONFIG, EMAIL_SENDER, LOGGER, PUSH_SENDER } from "../../platform/tokens.js";
import type { AppLogger } from "../../platform/logging/logger.js";
import { BrevoSms, JournalSms } from "../../platform/sms/sms.js";
import { CodeSmsService } from "./application/code-sms.service.js";
import type { PushSender } from "../../platform/push/push.port.js";
import { AlertesGroupeService } from "./application/alertes-groupe.service.js";
import type { Alerter } from "../../platform/alerts/alerter.js";
import { GroupeModule } from "../groupe/index.js";
import { TakeoffModule, TakeoffService } from "../takeoff/index.js";
import { toutesLesLignes } from "./application/lignes-de-liste.js";
import { DroitsService, ObservatoireService, RecentrageModule } from "../recentrage/index.js";
import { PilotageModule } from "../pilotage/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { NotificationsMessagesService } from "../../platform/notifications/notifications-messages.js";
import { lienEmailsCoupes } from "../privacy/index.js";
import { AchatsGroupesV1Service } from "./application/achats-groupes-v1.service.js";
import { SessionsGroupeesService } from "./application/sessions-groupees.service.js";
import { AchatsGroupesV1Controller, AchatsGroupesV1TacheController } from "./http/achats-groupes-v1.controller.js";
import { SessionsAdminController, SessionsArtisanController, SessionsNegoceController, CatalogueDeTestController } from "./http/sessions-groupees.controller.js";
import { OuvertureGroupeService } from "./application/ouverture-groupe.service.js";
import { OuvertureGroupeAdminController, OuvertureGroupeArtisanController, OuvertureGroupeTestController } from "./http/ouverture-groupe.controller.js";

/**
 * ACHATS GROUPÉS (Greg, 7 novembre 2026, puis sessions le 29 novembre) : le seul achat groupé de Mobiiz depuis le
 * 30 novembre 2026 (les anciens, commande du mois, lots, négocié, sont supprimés) ; toujours allumé.
 */
@Module({
  imports: [TenancyModule, TakeoffModule, GroupeModule, PilotageModule, RecentrageModule],
  controllers: [AchatsGroupesV1Controller, AchatsGroupesV1TacheController, SessionsArtisanController, SessionsAdminController, SessionsNegoceController, CatalogueDeTestController, OuvertureGroupeArtisanController, OuvertureGroupeAdminController, OuvertureGroupeTestController],
  providers: [
    {
      // LE GROUPÉ S'OUVRE DÉPARTEMENT PAR DÉPARTEMENT (Greg, 26 décembre 2026) : e-mails et alerte simulés sur le site de test.
      provide: OuvertureGroupeService,
      useFactory: (p: PrismaService, e: TransactionalEmailSender, c: AppConfig, alerter: Alerter, l: AppLogger) =>
        new OuvertureGroupeService(p, e, { emailsReels: c.vercelProduction || c.emailProvider !== "resend", alerter: (m, cle) => alerter.alert("groupe_ouverture", m, { cle }), journal: (m) => l.info(m), webAppUrl: c.webAppUrl, lienStop: (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId) }),
      inject: [PrismaService, EMAIL_SENDER, CONFIG, ALERTER, LOGGER],
    },
    {
      // ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026) : catalogue de l'admin, sessions, consultation des négoces.
      provide: SessionsGroupeesService,
      useFactory: (p: PrismaService, e: TransactionalEmailSender, c: AppConfig, droits: DroitsService, push: PushSender, espace: EspaceNegoceService) => {
        const sessions = new SessionsGroupeesService(p, e, { webAppUrl: c.webAppUrl, secret: c.authSecret, abonne: (companyId) => droits.abonnePayant(companyId), stopNegoce: (email, nom) => espace.lienStopPourEmail(email, new Date(), nom), lienStop: (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId) });
        // LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026) : téléphone, appli, et l'e-mail du matin à l'adresse des notifications.
        const lienStop = (companyId: string) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId);
        const adresses = new NotificationsMessagesService(p, e, c.webAppUrl, lienStop, c.emailDomaine);
        sessions.brancherAlertes(new AlertesGroupeService(p, push, e, { webAppUrl: c.webAppUrl, lienStop, adresseDe: (companyId) => adresses.adresseDe(companyId), actif: c.alertesGroupe }));
        return sessions;
      },
      inject: [PrismaService, EMAIL_SENDER, CONFIG, DroitsService, PUSH_SENDER, EspaceNegoceService],
    },
    {
      provide: AchatsGroupesV1Service,
      useFactory: (p: PrismaService, takeoff: TakeoffService, e: TransactionalEmailSender, c: AppConfig, droits: DroitsService, observatoire: ObservatoireService, sessions: SessionsGroupeesService, alerter: Alerter, metiers: ReglageMetiers, codeSms: CodeSmsService, ouverture: OuvertureGroupeService) => {
        const annuaire: AnnuaireCommunes = c.env === "production" || c.env === "staging" ? new GeoApiCommunes() : new TableCommunes();
        const ag = new AchatsGroupesV1Service(
          p,
          {
            // Greg, 15 novembre 2026 : voir le négoce retenu et commander demande Pro (la première commande est offerte).
            abonne: (companyId) => droits.abonnePayant(companyId),
            lignesDeListe: async (tenant, projectId) => {
              const lignes = await toutesLesLignes(p, (t, id) => takeoff.reviewed(t, id), tenant, projectId);
              const projet = await p.project.findFirst({ where: { id: projectId, companyId: tenant.companyId }, select: { name: true } });
              return { nom: projet?.name ?? "Quantitatif", lignes };
            },
            // Greg, 21 novembre 2026 (prix) : l'offre d'un achat groupé et sa commande vont à l'observatoire, sans nom.
            observatoire,
            // Un code postal écrit seul est complété par sa commune (25 décembre 2026) ; la table fixe hors production.
            communes: (cp) => annuaire.parCodePostal(cp),
          },
          e,
          // La prévisualisation (test.mobiiz.fr) tourne en NODE_ENV=production : la clôture anticipée de test y reste permise
          // (recette en ligne, Greg, 7 novembre 2026) ; la vraie production la refuse toujours.
          { actif: c.achatsGroupesV1, webAppUrl: c.webAppUrl, env: c.previewOriginPattern ? "preview" : c.env, metiersOuverts: () => metiers.dernier(), lienStop: (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId) },
          undefined,
          sessions,
        );
        // « Proposer un article » (Greg, 7 décembre 2026) : Greg le sait par les alertes de Mobiiz.
        ag.brancherAlerte((m) => alerter.alert("article_propose", m));
        // SÉCURITÉ DU GROUPÉ (Greg, 18 décembre 2026) : le code SMS de chaque publication, et la surveillance de Greg.
        ag.brancherSecurite(codeSms, (m) => alerter.alert("groupe_surveillance", m, { cle: m }));
        // Le groupé s'ouvre département par département (Greg, 26 décembre 2026).
        ag.brancherOuverture(ouverture);
        // Le rappel de la veille (27 décembre 2026) : les lignes « Dispo en groupé » pas encore ajoutées.
        sessions.brancherLignesDispo((s) => ag.lignesDispoNonAjoutees(s));
        return ag;
      },
      inject: [PrismaService, TakeoffService, EMAIL_SENDER, CONFIG, DroitsService, ObservatoireService, SessionsGroupeesService, ALERTER, ReglageMetiers, CodeSmsService, OuvertureGroupeService],
    },
    {
      // Brevo quand la clé est posée (au lancement, par Greg) ; sinon rien ne part, le code va au journal.
      provide: CodeSmsService,
      useFactory: (p: PrismaService, c: AppConfig, l: AppLogger) => {
        const cle = process.env.BREVO_API_KEY?.trim();
        const production = c.env === "production" && !c.previewOriginPattern;
        return new CodeSmsService(p, cle ? new BrevoSms(cle, l) : new JournalSms(l), { production, secret: c.authSecret, domaine: (() => { try { return new URL(c.webAppUrl).host; } catch { return null; } })() });
      },
      inject: [PrismaService, CONFIG, LOGGER],
    },
  ],
  exports: [AchatsGroupesV1Service, SessionsGroupeesService, CodeSmsService, OuvertureGroupeService],
})
export class AchatsGroupesV1Module {}
