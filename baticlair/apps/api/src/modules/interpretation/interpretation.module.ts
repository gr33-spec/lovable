import { ReglageAssistantIa } from "../../platform/reglages/reglage-assistant-ia.js";
import { VeilleBudgetIa } from "../../platform/reglages/veille-budget-ia.js";
import { Module } from "@nestjs/common";
import { ASSISTANT_IA_PROMPT, CERVEAU_PROMPT, CONSIGNE_CONVERSATION, COMPREHENSION_PROMPT, INTERPRETATION_PROMPT } from "@baticlair/domain";
import { creditIa } from "../../platform/ai/credit-ia.js";
import { fabriqueIa } from "../../platform/ai/fabrique-ia.js";
import { estRequeteDemo } from "../../platform/logging/request-context.js";
import type { AppConfig } from "../../platform/config/config.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import type { AppLogger } from "../../platform/logging/logger.js";
import { signalerException } from "../../platform/supervision/exceptions.js";
import { CONFIG, LOGGER } from "../../platform/tokens.js";
import { AiUsageModule, AiUsageRecorder, AnalysisMeter } from "../ai-usage/index.js";
import { TenancyModule } from "../tenancy/index.js";
import { InterpretationService, type BudgetInterpretation } from "./application/interpretation.service.js";
import { AssistantIaService, TACHE_ASSISTANT } from "./application/assistant-ia.service.js";
import { InterpretationController } from "./http/interpretation.controller.js";
import { ComprehensionService, TACHE_COMPREHENSION } from "./application/comprehension.service.js";
import { CerveauService, TACHE_CERVEAU } from "./application/cerveau.service.js";
import { AnthropicCerveau } from "./infrastructure/anthropic-cerveau.js";
import { FakeCerveau } from "./infrastructure/fake-cerveau.js";
import { ConversationIa, TACHE_CONVERSATION } from "./application/conversation.service.js";
import { ConversationAnthropic } from "./infrastructure/conversation-anthropic.js";
import { ConversationOpenAI } from "./infrastructure/conversation-openai.js";
import { ConversationDouble } from "./infrastructure/conversation-double.js";
import { RelaisCerveau } from "./infrastructure/relais-cerveau.js";
import { FakeComprehenseur } from "./infrastructure/fake-comprehenseur.js";
import { IaComprehenseur } from "./infrastructure/ia-comprehenseur.js";
import { FakeDecoupeur } from "./infrastructure/fake-decoupeur.js";
import { IaDecoupeur } from "./infrastructure/ia-decoupeur.js";
import { FakeInterpreteur } from "./infrastructure/fake-interpreteur.js";
import { IaInterpreteur } from "./infrastructure/ia-interpreteur.js";

export const TACHE_INTERPRETATION = "interpretation_reponses";

/**
 * LE BUDGET D'UN APPEL IA : LE BUDGET DU JOUR, ET RIEN D'AUTRE (audit du 18 décembre 2026, paquet 1, point 3). RÈGLE
 * CHANGÉE : avant, chaque tâche avait en plus son plafond caché (2 $ et 300 appels par jour pour l'assistant, la
 * compréhension et le cerveau ; 1 $ et 500 appels DEPUIS TOUJOURS pour l'interprète ; 1 $ et 200 appels pour « Pose ta
 * question ») → seul compte le budget global du jour (`VeilleBudgetIa`, 20 € par défaut, réglable dans Admin › Réglages,
 * alerte à 80 %), lu AVANT l'appel avec son coût probable. Un crédit épuisé chez le fournisseur coupe toute l'IA cinq
 * minutes, puis elle réessaie, et l'admin est prévenu (`credit-ia.ts`) ; rien n'est jamais acheté ni rechargé.
 */
export function budgetInterpretation(
  prisma: PrismaService,
  recorder: AiUsageRecorder,
  jour: VeilleBudgetIa,
  /** La tâche comptée, son prompt et le nom dit à l'admin : l'interprète par défaut. */
  tache: { nom: string; prompt: { id: string; version: number }; modele: string; cle: string; titre: string } = {
    nom: TACHE_INTERPRETATION,
    prompt: INTERPRETATION_PROMPT,
    modele: "claude-haiku-5-5",
    cle: "credit-ia-interprete",
    titre: "Crédit IA indisponible : l'interprète des réponses libres est coupé",
  },
): BudgetInterpretation {
  return {
    async autorise() {
      // Accès démo (Greg, 7 novembre 2026) : un visiteur fictif ne consomme jamais d'IA ; le code seul répond.
      if (estRequeteDemo() || (await creditIa.epuise())) return false;
      // Greg, 8 décembre 2026 : le jour de Paris ; alerte à 80 %, puis au dépassement ; au-delà, le code seul jusqu'à minuit.
      return jour.autorise(tache.nom);
    },
    async enregistrer({ companyId, userId, attempt, provider, tache: autre }) {
      jour.oublier();
      const statut = !attempt ? "provider_error" : attempt.status === "success" ? "success" : attempt.status === "timeout" ? "timeout" : attempt.status === "invalid_output" ? "invalid_output" : attempt.status === "refused" ? "refused" : "provider_error";
      await recorder.record({
        companyId,
        userId,
        task: autre?.nom ?? tache.nom,
        route: "text",
        provider,
        model: attempt?.model ?? tache.modele,
        promptId: (autre?.prompt ?? tache.prompt).id,
        promptVersion: (autre?.prompt ?? tache.prompt).version,
        attempt: 1,
        usage: attempt?.usage ?? { inputTokens: 0, outputTokens: 0 },
        status: statut,
        errorCode: attempt?.errorCode ?? (attempt ? null : "exception"),
        durationMs: attempt?.durationMs ?? 0,
      });
      if (attempt?.status === "success") await creditIa.revenu(provider);
      else if (attempt && (await creditIa.noter(provider, attempt.errorCode))) {
        await signalerException(prisma, { type: "autre", cle: tache.cle, titre: tache.titre, detail: `Erreur du fournisseur : ${attempt.errorCode}. Le code seul répond ; aucun achat ni rechargement sans l'accord de Greg.` });
      }
    },
  };
}

/** Lot 7 : l'interprétation IA des réponses libres, éteinte par défaut (`INTERPRETE_IA`), plafonnée et journalisée. */
@Module({
  imports: [TenancyModule, AiUsageModule],
  controllers: [InterpretationController],
  exports: [ComprehensionService, CerveauService, ConversationIa],
  providers: [
    {
      provide: InterpretationService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, veille: VeilleBudgetIa) => {
        if (!config.ai.interprete) return new InterpretationService(null);
        const ia = fabriqueIa(config);
        const interpreteur = ia ? new IaInterpreteur(ia, config.ai.interpreteModel) : config.ai.provider === "fake" ? new FakeInterpreteur() : null;
        return new InterpretationService(
          interpreteur,
          (e) => logger.info({ interpretation: e }, "interprétation IA d'une réponse libre"),
          budgetInterpretation(prisma, recorder, veille),
          // Lot 6 : une réponse du modèle refusée par la validation du serveur (le texte de l'artisan n'est pas recopié).
          (e) => signalerException(prisma, { type: "resultat_ia_incoherent", cle: `interpretation:${e.companyId}:${new Date().toISOString().slice(0, 13)}`, titre: "Interprète IA : réponse refusée par la validation du serveur", detail: `${e.refusees} valeur(s) refusée(s) sur ${e.questions} question(s) ; la question est reposée à l'artisan.`, companyId: e.companyId }),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, VeilleBudgetIa],
    },
    {
      // L'assistant connecté à l'IA (Greg, 12 novembre 2026) : allumé par défaut depuis le 7 décembre 2026 (`ASSISTANT_IA`), interrupteur d'urgence dans l'admin, plafonné, journalisé.
      provide: AssistantIaService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, meter: AnalysisMeter, interrupteur: ReglageAssistantIa, veille: VeilleBudgetIa) => {
        const ia = fabriqueIa(config);
        const decoupeur = ia ? new IaDecoupeur(ia, config.ai.assistantModel) : config.ai.provider === "fake" ? new FakeDecoupeur() : null;
        return new AssistantIaService(
          decoupeur,
          (e) => logger.info({ assistantIa: e }, "assistant IA : une description découpée"),
          budgetInterpretation(prisma, recorder, veille, {
            nom: TACHE_ASSISTANT,
            prompt: ASSISTANT_IA_PROMPT,
            modele: config.ai.assistantModel,
            cle: "credit-ia-assistant",
            titre: "Crédit IA indisponible : l'assistant connecté à l'IA est coupé",
          }),
          // Greg, 15 novembre 2026 : analyses offertes prises, plafond de l'abonné atteint ou e-mail non vérifié : le code seul.
          // L'interrupteur d'urgence de l'admin (`ReglageAssistantIa`, `ASSISTANT_IA` allumé par défaut) passe avant les droits.
          async (qui) => (await interrupteur.actif()) && (await meter.iaPermise(qui.companyId, qui.userId)),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, AnalysisMeter, ReglageAssistantIa, VeilleBudgetIa],
    },
    {
      // La fiche chantier comprise par l'IA (Greg, 29 novembre 2026) : allumée avec l'assistant (`ASSISTANT_IA`), le modèle le
      // plus capable (`AI_COMPREHENSION_MODEL`), dans le budget du jour et les droits du compte ; sinon le code seul.
      provide: ComprehensionService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, meter: AnalysisMeter, interrupteur: ReglageAssistantIa, veille: VeilleBudgetIa) => {
        const ia = fabriqueIa(config);
        const comprehenseur = ia ? new IaComprehenseur(ia, config.ai.comprehensionModel) : config.ai.provider === "fake" ? new FakeComprehenseur() : null;
        return new ComprehensionService(
          comprehenseur,
          (e) => logger.info({ comprehension: e }, "fiche chantier : une phrase comprise"),
          budgetInterpretation(prisma, recorder, veille, {
            nom: TACHE_COMPREHENSION,
            prompt: COMPREHENSION_PROMPT,
            modele: config.ai.comprehensionModel,
            cle: "credit-ia-comprehension",
            titre: "Crédit IA indisponible : la conversation sur la liste comprend sans l'IA",
          }),
          // L'interrupteur d'urgence de l'admin (`ReglageAssistantIa`, `ASSISTANT_IA` allumé par défaut) passe avant les droits.
          async (qui) => (await interrupteur.actif()) && (await meter.iaPermise(qui.companyId, qui.userId)),
          (qui) => meter.emailAConfirmer(qui.userId, qui.companyId),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, AnalysisMeter, ReglageAssistantIa, VeilleBudgetIa],
    },
    {
      // LE CERVEAU DE MOBIIZ (Greg, 29 novembre 2026) : allumé avec l'assistant (`ASSISTANT_IA`), le modèle le plus capable
      // (`AI_COMPREHENSION_MODEL`, Sonnet 5.5) avec ses outils, dans le budget du jour et les droits du compte ; sinon le code.
      provide: CerveauService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, meter: AnalysisMeter, interrupteur: ReglageAssistantIa, veille: VeilleBudgetIa) => {
        // Le faux couvreur (tests en local seulement) : le cerveau joué par un agent, par un dossier de relais.
        const relais = process.env.CERVEAU_RELAIS && process.env.NODE_ENV !== "production" ? new RelaisCerveau(process.env.CERVEAU_RELAIS) : null;
        const modele = relais ?? (config.ai.provider === "anthropic" && config.ai.apiKey ? new AnthropicCerveau(config.ai.apiKey, config.ai.comprehensionModel) : config.ai.provider === "fake" ? new FakeCerveau() : null);
        return new CerveauService(
          modele,
          (e) => logger.info({ cerveau: e }, "cerveau : un tour"),
          budgetInterpretation(prisma, recorder, veille, {
            nom: TACHE_CERVEAU,
            prompt: CERVEAU_PROMPT,
            modele: config.ai.comprehensionModel,
            cle: "credit-ia-cerveau",
            titre: "Crédit IA indisponible : la conversation du quantitatif répond sans l'IA",
          }),
          // L'interrupteur d'urgence de l'admin (`ReglageAssistantIa`, `ASSISTANT_IA` allumé par défaut) passe avant les droits.
          async (qui) => (await interrupteur.actif()) && (await meter.iaPermise(qui.companyId, qui.userId, qui.nouveau)),
          (qui) => meter.emailAConfirmer(qui.userId, qui.companyId),
          () => interrupteur.actif(),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, AnalysisMeter, ReglageAssistantIa, VeilleBudgetIa],
    },
    {
      // LE CERVEAU DE LA CONVERSATION (Greg, 27 décembre 2026) : un grand modèle, un appel par phrase, au fil de l'eau
      // (`CONVERSATION_MODEL` : Claude ou GPT, comparés sur le même banc). Budget du jour et droits de l'assistant.
      provide: ConversationIa,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, veille: VeilleBudgetIa, cerveau: CerveauService) => {
        const nom = config.ai.conversationModel;
        const modele = config.ai.provider === "fake" ? new ConversationDouble() : /^gpt-/.test(nom) ? (config.ai.openaiKey ? new ConversationOpenAI(config.ai.openaiKey, nom) : null) : config.ai.provider === "anthropic" && config.ai.apiKey ? new ConversationAnthropic(config.ai.apiKey, nom) : null;
        return new ConversationIa(
          modele,
          cerveau,
          budgetInterpretation(prisma, recorder, veille, { nom: TACHE_CONVERSATION, prompt: CONSIGNE_CONVERSATION, modele: nom, cle: "credit-ia-conversation", titre: "Crédit IA indisponible : la conversation du quantitatif ne répond plus" }),
          (e) => logger.info({ conversation: e }, "conversation : un tour"),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, VeilleBudgetIa, CerveauService],
    },
  ],
})
export class InterpretationModule {}
