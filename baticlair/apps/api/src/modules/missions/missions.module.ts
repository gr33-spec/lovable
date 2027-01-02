import { ReglageMissions } from "../../platform/reglages/reglage-missions.js";
import { Module } from "@nestjs/common";
import { ANNUAIRE_COMMUNES, GeoApiCommunes, TableCommunes, type AnnuaireCommunes } from "../../platform/communes/communes.js";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import { NotificationsGroupeService } from "../../platform/notifications/notifications-artisan.js";
import { NotificationsMessagesService } from "../../platform/notifications/notifications-messages.js";
import type { PushSender } from "../../platform/push/push.port.js";
import { CONFIG, EMAIL_SENDER, PUSH_SENDER } from "../../platform/tokens.js";
import { PilotageModule } from "../pilotage/index.js";
import { lienEmailsCoupes } from "../privacy/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { BoiteService } from "./application/boite.service.js";
import { MissionsService } from "./application/missions.service.js";
import { BoiteController, CommunesController, DossierProController, MissionsAdminController, MissionsController, NotificationsMessagesTacheController } from "./http/missions.controller.js";

/**
 * MISSIONS ENTRE ENTREPRISES, « MESSAGES ET RÉPONSES » ET LA CLOCHE (Greg, 10 novembre 2026). Tables nouvelles, rien de
 * l'existant n'est modifié. Les missions sont coupées par défaut (MISSIONS_V1=off : routes en 404) ; la boîte et la cloche
 * restent là, parce que les réponses des négoces y vivent.
 */
@Module({
  imports: [TenancyModule, PilotageModule],
  controllers: [BoiteController, CommunesController, DossierProController, MissionsController, MissionsAdminController, NotificationsMessagesTacheController],
  providers: [
    // En ligne, l'annuaire de l'État ; en développement et en test, une table fixe (aucun appel réseau), comme le géocodeur.
    { provide: ANNUAIRE_COMMUNES, useFactory: (c: AppConfig): AnnuaireCommunes => (c.env === "production" || c.env === "staging" ? new GeoApiCommunes() : new TableCommunes()), inject: [CONFIG] },
    {
      provide: MissionsService,
      useFactory: (p: PrismaService, push: PushSender, e: TransactionalEmailSender, c: AppConfig, r: ReglageMissions) => {
        const notifications = new NotificationsGroupeService(p, push, e, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine, c.webAppUrl);
        const messages = new NotificationsMessagesService(p, e, c.webAppUrl, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine);
        return new MissionsService(
          p,
          {
            // Le push et l'e-mail ne portent QUE l'alerte courte (jamais le texte d'un message) ; les réglages de l'entreprise
            // (catégorie Missions, e-mail, push) sont appliqués par `prevenir`.
            prevenir: async (companyId, a, o) => {
              // Greg, 6 décembre 2026 : un message ou une réponse de Mission passe par l'e-mail unique de notification (jamais
              // le texte du message : l'entreprise et le sujet seulement, comme la cloche) ; les autres alertes ne changent pas.
              const estMessage = a.cle.startsWith("message:") || a.cle.startsWith("reponse-mission:");
              await notifications.prevenir(companyId, { titre: a.titre, corps: a.detail, url: a.href, etiquette: a.cle }, { objet: `${a.titre} : ${a.detail}`, texte: `${a.titre}\n${a.detail}\n\n${a.action} : ${notifications.lienVers(a.href)}` }, { sansEmail: o.sansEmail || estMessage });
              if (estMessage && !o.sansEmail) await messages.signaler(companyId, a.cle, { sorte: "mission", expediteur: a.detail.split(" · ")[0] ?? a.titre, extrait: a.detail.split(" · ").slice(1).join(" · ") || a.titre, href: a.href });
            },
          },
          { actif: () => r.actif(), secret: c.authSecret },
        );
      },
      inject: [PrismaService, PUSH_SENDER, EMAIL_SENDER, CONFIG, ReglageMissions],
    },
    {
      provide: BoiteService,
      useFactory: (p: PrismaService, m: MissionsService, r: ReglageMissions, e: TransactionalEmailSender, c: AppConfig) =>
        new BoiteService(p, m, () => r.actif(), new NotificationsMessagesService(p, e, c.webAppUrl, (companyId) => lienEmailsCoupes(c.webAppUrl, c.authSecret, companyId), c.emailDomaine), c.emailDomaine),
      inject: [PrismaService, MissionsService, ReglageMissions, EMAIL_SENDER, CONFIG],
    },
  ],
  exports: [MissionsService, BoiteService],
})
export class MissionsModule {}
