import { Module } from "@nestjs/common";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { CONFIG, EMAIL_SENDER } from "../../platform/tokens.js";
import type { TransactionalEmailSender } from "../../platform/email/email.port.js";
import { TakeoffModule, TakeoffService } from "../takeoff/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { GroupeService } from "./application/groupe.service.js";
import { InseeSiretVerifier, SIRET_TEST_GROSSISTE, SIRET_VERIFIER, siretBienForme, type SiretVerifier } from "./application/siret-verifier.js";
import { NegocesService } from "./application/negoces.service.js";
import { SIRENE_HTTP, SireneService, type SireneHttp } from "./application/sirene.service.js";
import { SireneController } from "./http/sirene.controller.js";
import { GroupeController } from "./http/groupe.controller.js";
import { NegocesController } from "./http/negoces.controller.js";
import { TestMailboxController } from "./http/test-mailbox.controller.js";
import { WebhookResendController } from "./http/webhook-resend.controller.js";
import { AdresseMobiizModule } from "../adresse-mobiiz/index.js";
import { SuiviController } from "./http/suivi.controller.js";
import { SuiviService } from "./application/suivi.service.js";
import { BanGeocodeur, GEOCODEUR, TableGeocodeur, type Geocodeur } from "./application/geocodeur.js";
import { EspaceNegoceService } from "./application/espace-negoce.service.js";
import { EspaceNegoceController } from "./http/espace-negoce.controller.js";
import type { Alerter } from "../../platform/alerts/alerter.js";
import { ALERTER } from "../../platform/tokens.js";

@Module({
  imports: [TenancyModule, TakeoffModule, AdresseMobiizModule],
  controllers: [SuiviController, GroupeController, NegocesController, WebhookResendController, TestMailboxController, SireneController, EspaceNegoceController],
  providers: [
    {
      provide: SIRET_VERIFIER,
      // En test sans clé INSEE, ou en prévisualisation avec `SIRET_VERIFICATION=forme` (refusé en production par la
      // configuration) : un SIRET bien formé vaut actif, sans appel réseau. Sinon, seule l'API Sirene vérifie.
      useFactory: (c: AppConfig): SiretVerifier =>
        (c.env === "test" && !c.groupe.inseeApiKey) || c.groupe.siretVerification === "forme"
          ? { verifier: async (s) => (s === SIRET_TEST_GROSSISTE ? { statut: "actif", naf: "46.73A" } : siretBienForme(s) ? { statut: "actif" } : { statut: "inconnu" }) }
          : new InseeSiretVerifier(c.groupe.inseeApiKey),
      inject: [CONFIG],
    },
    // La distance au chantier (espace négoce). En ligne, l'API Adresse de l'État ; ailleurs, une table fixe.
    { provide: GEOCODEUR, useFactory: (c: AppConfig): Geocodeur => (c.env === "production" || c.env === "staging" ? new BanGeocodeur() : new TableGeocodeur()), inject: [CONFIG] },
    { provide: SuiviService, useFactory: (p: PrismaService, t: TakeoffService) => new SuiviService(p, (tenant, id) => t.reviewed(tenant, id)), inject: [PrismaService, TakeoffService] },
    {
      provide: GroupeService,
      useFactory: (p: PrismaService, s: SiretVerifier, cfg: AppConfig, alerter: Alerter) => {
        const g = new GroupeService(p, s, { departements: cfg.groupe.departements, admins: cfg.groupe.admins });
        g.brancherAlerte((m) => alerter.alert("groupe_surveillance", m, { cle: m }));
        return g;
      },
      inject: [PrismaService, SIRET_VERIFIER, CONFIG, ALERTER],
    },
    {
      // L'espace négoce autonome (Greg, 23 octobre 2026).
      provide: EspaceNegoceService,
      useFactory: (p: PrismaService, e: TransactionalEmailSender, g: Geocodeur, s: SiretVerifier, c: AppConfig, alerter: Alerter) => {
        const espace = new EspaceNegoceService(p, e, g, s, { authSecret: c.authSecret, webAppUrl: c.webAppUrl });
        espace.brancherAlerte((m) => alerter.alert("negoce_a_verifier", m));
        return espace;
      },
      inject: [PrismaService, EMAIL_SENDER, GEOCODEUR, SIRET_VERIFIER, CONFIG, ALERTER],
    },
    { provide: NegocesService, useFactory: (p: PrismaService, c: AppConfig, e: TransactionalEmailSender, espace: EspaceNegoceService) => new NegocesService(p, c.authSecret, e, c.webAppUrl, espace), inject: [PrismaService, CONFIG, EMAIL_SENDER, EspaceNegoceService] },
    { provide: SIRENE_HTTP, useValue: fetch as unknown as SireneHttp },
    { provide: SireneService, useFactory: (p: PrismaService, h: SireneHttp, c: AppConfig) => new SireneService(p, h, { apiKey: c.groupe.inseeApiKey, ...c.groupe.sirene }), inject: [PrismaService, SIRENE_HTTP, CONFIG] },
  ],
  exports: [EspaceNegoceService, GroupeService, NegocesService, SIRET_VERIFIER],
})
export class GroupeModule {}
