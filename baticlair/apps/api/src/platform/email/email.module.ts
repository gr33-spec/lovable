import { gardeAlertesEnBase } from "../alerts/garde-alertes.js";
import { Inject, Global, Module } from "@nestjs/common";
import type { AppConfig } from "../config/config.js";
import type { AppLogger } from "../logging/logger.js";
import { AdresseAlerte } from "../alerts/adresse-alerte.js";
import { ReglageAssistantIa } from "../reglages/reglage-assistant-ia.js";
import { VeilleBudgetIa } from "../reglages/veille-budget-ia.js";
import { ReglageMetiers } from "../reglages/reglage-metiers.js";
import { ReglagePacks } from "../reglages/reglage-packs.js";
import { MetiersDuCompte } from "../reglages/metiers-du-compte.js";
import { ReglageMissions } from "../reglages/reglage-missions.js";
import { RegistreParrainage } from "../reglages/registre-parrainage.js";
import { ReglageFixations } from "../reglages/reglage-fixations.js";
import { creditIa } from "../ai/credit-ia.js";
import { ReglagePlafondsIa } from "../reglages/reglage-plafonds-ia.js";
import { ChannelAlerter } from "../alerts/alerter.js";
import { PrismaService } from "../database/prisma.service.js";
import { ALERTER, CONFIG, EMAIL_RECU, EMAIL_SENDER, LOGGER } from "../tokens.js";
import { EnveloppeSeule, LecteurEmailRecuDeTest, ResendLecteurEmailRecu } from "./contact-entrant.js";
import { JournalEntrants } from "./journal-entrants.js";
import { avecJournalDesEnvois } from "./journal-envois.js";
import type { Alerter } from "../alerts/alerter.js";
import type { TransactionalEmailSender } from "./email.port.js";
import { CapturingEmailSender } from "./capturing-email.sender.js";
import { ConsoleEmailSender } from "./console-email.sender.js";
import { DisabledEmailSender } from "./disabled-email.sender.js";
import { EmailSortantSender } from "./email-sortant.sender.js";
import { ResendEmailSender } from "./resend-email.sender.js";
import type { TransactionalEmail } from "./email.port.js";

/**
 * LE RELAIS VERS LA FILE DE REPRISE (revue du 26 octobre 2026) : l'e-mail tel qu'il est parti (après la garde et la mise en
 * page) et le moyen de le renvoyer tel quel. La file (`platform/reprise`) se branche dessus au démarrage.
 */
export class RelaisEchecsEmail {
  surEchec: ((email: TransactionalEmail, erreur: string) => void) | null = null;
  renvoyer: ((email: TransactionalEmail) => Promise<void>) | null = null;
}
export const RELAIS_EMAIL = Symbol("RELAIS_EMAIL");

/** L'envoyeur selon la configuration (Resend en ligne, capture en test…). */
function envoyeur(config: AppConfig, logger: AppLogger, relais: RelaisEchecsEmail): TransactionalEmailSender {
  switch (config.emailProvider) {
    case "resend": {
      const resend = new ResendEmailSender(config.resend!.apiKey, config.resend!.from, logger, undefined, config.resend!.replyTo, (email, erreur) => relais.surEchec?.(email, erreur));
      relais.renvoyer = (email) => resend.send({ ...email, mustDeliver: true });
      return new EmailSortantSender(resend, config.webAppUrl, config.emailGarde, logger);
    }
    case "disabled":
      return new DisabledEmailSender(logger);
    case "capture":
      return new CapturingEmailSender();
    case "console":
      return new EmailSortantSender(new ConsoleEmailSender(logger), config.webAppUrl, config.emailGarde, logger);
  }
}

/**
 * Où tourne l'API, dit dans chaque alerte (Greg, 28 novembre 2026). Sur Vercel, NODE_ENV vaut « production » même pour le
 * site de test : on lit VERCEL_ENV (« preview » = le site de test), comme la route /version.
 */
export const lieuDesAlertes = (env: string, vercel: string | undefined = process.env.VERCEL_ENV): string => (vercel === "preview" ? "site de test" : env);

@Global()
@Module({
  providers: [
    { provide: RELAIS_EMAIL, useFactory: () => new RelaisEchecsEmail() },
    {
      provide: EMAIL_SENDER,
      useFactory: (config: AppConfig, logger: AppLogger, relais: RelaisEchecsEmail, prisma: PrismaService) => avecJournalDesEnvois(envoyeur(config, logger, relais), prisma, logger),
      inject: [CONFIG, LOGGER, RELAIS_EMAIL, PrismaService],
    },
    {
      // La boîte de contact (contact@mobiiz.fr) : le corps et les pièces jointes relus chez Resend.
      provide: EMAIL_RECU,
      useFactory: (config: AppConfig, logger: AppLogger) => (config.resend ? new ResendLecteurEmailRecu(config.resend.apiKey, logger) : config.env === "test" ? new LecteurEmailRecuDeTest() : new EnveloppeSeule()),
      inject: [CONFIG, LOGGER],
    },
    {
      // Alertes de production (B5) : à côté des e-mails, qu'elles peuvent emprunter.
      provide: ALERTER,
      // L'adresse des alertes se règle dans l'admin (Greg, 14 novembre 2026) : lue en base à chaque alerte, sans redéploiement.
      useFactory: (config: AppConfig, email: TransactionalEmailSender, logger: AppLogger, adresse: AdresseAlerte, prisma: PrismaService) =>
        new ChannelAlerter({ ...config.alerts, env: lieuDesAlertes(config.env) }, email, logger, fetch, () => Date.now(), () => adresse.actuelle(), () => adresse.connue(), adresse.copie(), gardeAlertesEnBase(prisma)),
      inject: [CONFIG, EMAIL_SENDER, LOGGER, AdresseAlerte, PrismaService],
    },
    // L'interrupteur des missions (admin › Réglages) : lu par la route de santé, les missions et la boîte.
    { provide: ReglageMissions, useFactory: (p: PrismaService, c: AppConfig) => new ReglageMissions(p, c.missionsV1), inject: [PrismaService, CONFIG] },
    // L'interrupteur d'urgence de l'assistant IA (Greg, 7 décembre 2026) : allumé par défaut, éteint d'un clic dans l'admin.
    { provide: ReglageAssistantIa, useFactory: (p: PrismaService, c: AppConfig) => new ReglageAssistantIa(p, c.ai.assistant), inject: [PrismaService, CONFIG] },
    // Le budget IA du jour (Greg, 8 décembre 2026) : 20 € par défaut, alerte à 80 % puis au dépassement, le code seul au-delà.
    { provide: VeilleBudgetIa, useFactory: (p: PrismaService, c: AppConfig, a: Alerter, r: ReglagePlafondsIa) => new VeilleBudgetIa(p, a, () => r.budgetJour(), Number(c.aiCost.usdToEur)), inject: [PrismaService, CONFIG, ALERTER, ReglagePlafondsIa] },
    // Les métiers ouverts (Greg, 8 décembre 2026) : Couverture seule par défaut en production, les autres ouverts dans l'admin.
    { provide: ReglageMetiers, useFactory: (p: PrismaService, c: AppConfig) => new ReglageMetiers(p, c.metiersOuverts), inject: [PrismaService, CONFIG] },
    // Les packs métier (Greg, 24 décembre 2026) : l'interrupteur et les comptes de test ; puis la seule réponse à « quels
    // métiers ce compte voit-il ? » (Greg, 25 décembre 2026).
    { provide: ReglagePacks, useFactory: (p: PrismaService, c: AppConfig) => new ReglagePacks(p, { actif: c.packsMetiers.actif, comptesDeTest: c.packsMetiers.comptesDeTest }), inject: [PrismaService, CONFIG] },
    { provide: MetiersDuCompte, useFactory: (p: PrismaService, m: ReglageMetiers, k: ReglagePacks) => new MetiersDuCompte(p, m, k), inject: [PrismaService, ReglageMetiers, ReglagePacks] },
    // Les plafonds cachés des abonnés (Greg, 15 novembre 2026), réglés dans l'admin.
    { provide: ReglagePlafondsIa, useFactory: (p: PrismaService, c: AppConfig) => new ReglagePlafondsIa(p, c.groupe.negocie.budgetIaJourEur), inject: [PrismaService, CONFIG] },
    // La table des pointes (Greg, 26 décembre 2026), réglée dans l'admin.
    { provide: ReglageFixations, useFactory: (p: PrismaService) => new ReglageFixations(p), inject: [PrismaService] },
    // Le parrainage (Greg, 29 novembre 2026) : le réglage de l'admin et le registre des paiements des filleuls.
    { provide: RegistreParrainage, useFactory: (p: PrismaService) => new RegistreParrainage(p), inject: [PrismaService] },
    // Le journal des e-mails entrants (Greg, 22 novembre 2026) : verdicts, liste de l'admin, volume anormal.
    { provide: JournalEntrants, useFactory: (p: PrismaService, a: Alerter, l: AppLogger) => new JournalEntrants(p, a, l), inject: [PrismaService, ALERTER, LOGGER] },
    { provide: AdresseAlerte, useFactory: (p: PrismaService, c: AppConfig, e: TransactionalEmailSender) => new AdresseAlerte(p, c, e), inject: [PrismaService, CONFIG, EMAIL_SENDER] },
  ],
  exports: [EMAIL_SENDER, ALERTER, EMAIL_RECU, RELAIS_EMAIL, AdresseAlerte, ReglageMissions, ReglageAssistantIa, VeilleBudgetIa, ReglageMetiers, ReglagePacks, MetiersDuCompte, ReglagePlafondsIa, ReglageFixations, RegistreParrainage, JournalEntrants],
})
export class EmailModule {
  constructor(@Inject(PrismaService) prisma: PrismaService, @Inject(ALERTER) alerter: Alerter) {
    creditIa.brancher(prisma, alerter);
  }
}
