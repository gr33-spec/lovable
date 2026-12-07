import { ReglageAssistantIa } from "../../platform/reglages/reglage-assistant-ia.js";
import { Module } from "@nestjs/common";
import { ASSISTANT_IA_PROMPT, CERVEAU_PROMPT, COMPREHENSION_PROMPT, INTERPRETATION_PROMPT } from "@baticlair/domain";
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
import { RelaisCerveau } from "./infrastructure/relais-cerveau.js";
import { FakeComprehenseur } from "./infrastructure/fake-comprehenseur.js";
import { IaComprehenseur } from "./infrastructure/ia-comprehenseur.js";
import { FakeDecoupeur } from "./infrastructure/fake-decoupeur.js";
import { IaDecoupeur } from "./infrastructure/ia-decoupeur.js";
import { FakeInterpreteur } from "./infrastructure/fake-interpreteur.js";
import { IaInterpreteur } from "./infrastructure/ia-interpreteur.js";

export const TACHE_INTERPRETATION = "interpretation_reponses";
const CREDIT_EPUISE = /credit|balance|billing|quota|402/i;

/**
 * Le budget, compté dans le journal des appels IA (`ai_execution`, tâche `interpretation_reponses`) : nombre d'appels et
 * coût cumulés, toutes entreprises, depuis le début. Un crédit épuisé chez le fournisseur coupe l'interprète jusqu'au
 * redémarrage et le signale à l'admin (file d'exceptions) ; rien n'est jamais acheté ni rechargé.
 */
export function budgetInterpretation(
  prisma: PrismaService,
  recorder: AiUsageRecorder,
  plafond: { microUsd: number; appels: number },
  /** La tâche comptée (son propre plafond), son prompt et le nom dit à l'admin : l'interprète par défaut. */
  tache: { nom: string; prompt: { id: string; version: number }; modele: string; cle: string; titre: string } = {
    nom: TACHE_INTERPRETATION,
    prompt: INTERPRETATION_PROMPT,
    modele: "claude-haiku-5-5",
    cle: "credit-ia-interprete",
    titre: "Crédit IA indisponible : l'interprète des réponses libres est coupé",
  },
  /**
   * Greg, 14 novembre 2026 (« Respecte BUDGET_IA_JOUR ») : le plafond se compte AU JOUR (UTC), et tous les appels IA du jour,
   * toutes tâches confondues, ne dépassent pas `BUDGET_IA_JOUR`. RÈGLE CHANGÉE pour l'assistant : avant, 300 appels et
   * 2 $ cumulés depuis toujours (l'assistant se serait coupé pour de bon).
   */
  jour?: { budgetEur: number; usdToEur: number },
): BudgetInterpretation {
  let creditEpuise = false;
  return {
    async autorise() {
      // Accès démo (Greg, 7 novembre 2026) : un visiteur fictif ne consomme jamais d'IA ; le code seul répond.
      if (creditEpuise || estRequeteDemo()) return false;
      if (jour) {
        const debut = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
        const [tout, tacheDuJour] = await Promise.all([
          prisma.aiExecution.aggregate({ where: { createdAt: { gte: debut } }, _sum: { costMicroUsd: true } }),
          prisma.aiExecution.aggregate({ where: { task: tache.nom, createdAt: { gte: debut } }, _count: { _all: true }, _sum: { costMicroUsd: true } }),
        ]);
        const eurDuJour = (Number(tout._sum.costMicroUsd ?? 0) / 1_000_000) * jour.usdToEur;
        return eurDuJour < jour.budgetEur && tacheDuJour._count._all < plafond.appels && Number(tacheDuJour._sum.costMicroUsd ?? 0) < plafond.microUsd;
      }
      const agg = await prisma.aiExecution.aggregate({ where: { task: tache.nom }, _count: { _all: true }, _sum: { costMicroUsd: true } });
      return agg._count._all < plafond.appels && Number(agg._sum.costMicroUsd ?? 0) < plafond.microUsd;
    },
    async enregistrer({ companyId, userId, attempt, provider }) {
      const statut = !attempt ? "provider_error" : attempt.status === "success" ? "success" : attempt.status === "timeout" ? "timeout" : attempt.status === "invalid_output" ? "invalid_output" : attempt.status === "refused" ? "refused" : "provider_error";
      await recorder.record({
        companyId,
        userId,
        task: tache.nom,
        route: "text",
        provider,
        model: attempt?.model ?? tache.modele,
        promptId: tache.prompt.id,
        promptVersion: tache.prompt.version,
        attempt: 1,
        usage: attempt?.usage ?? { inputTokens: 0, outputTokens: 0 },
        status: statut,
        errorCode: attempt?.errorCode ?? (attempt ? null : "exception"),
        durationMs: attempt?.durationMs ?? 0,
      });
      if (attempt && attempt.status !== "success" && CREDIT_EPUISE.test(attempt.errorCode ?? "")) {
        creditEpuise = true;
        await signalerException(prisma, { type: "autre", cle: tache.cle, titre: tache.titre, detail: `Erreur du fournisseur : ${attempt.errorCode}. Le code seul répond ; aucun achat ni rechargement sans l'accord de Greg.` });
      }
    },
  };
}

/** Lot 7 : l'interprétation IA des réponses libres, éteinte par défaut (`INTERPRETE_IA`), plafonnée et journalisée. */
@Module({
  imports: [TenancyModule, AiUsageModule],
  controllers: [InterpretationController],
  exports: [ComprehensionService, CerveauService],
  providers: [
    {
      provide: InterpretationService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder) => {
        if (!config.ai.interprete) return new InterpretationService(null);
        const ia = fabriqueIa(config);
        const interpreteur = ia ? new IaInterpreteur(ia, config.ai.interpreteModel) : config.ai.provider === "fake" ? new FakeInterpreteur() : null;
        return new InterpretationService(
          interpreteur,
          (e) => logger.info({ interpretation: e }, "interprétation IA d'une réponse libre"),
          budgetInterpretation(prisma, recorder, config.ai.interpretePlafond),
          // Lot 6 : une réponse du modèle refusée par la validation du serveur (le texte de l'artisan n'est pas recopié).
          (e) => signalerException(prisma, { type: "resultat_ia_incoherent", cle: `interpretation:${e.companyId}:${new Date().toISOString().slice(0, 13)}`, titre: "Interprète IA : réponse refusée par la validation du serveur", detail: `${e.refusees} valeur(s) refusée(s) sur ${e.questions} question(s) ; la question est reposée à l'artisan.`, companyId: e.companyId }),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder],
    },
    {
      // L'assistant connecté à l'IA (Greg, 12 novembre 2026) : allumé par défaut depuis le 7 décembre 2026 (`ASSISTANT_IA`), interrupteur d'urgence dans l'admin, plafonné, journalisé.
      provide: AssistantIaService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, meter: AnalysisMeter, interrupteur: ReglageAssistantIa) => {
        const ia = fabriqueIa(config);
        const decoupeur = ia ? new IaDecoupeur(ia, config.ai.assistantModel) : config.ai.provider === "fake" ? new FakeDecoupeur() : null;
        return new AssistantIaService(
          decoupeur,
          (e) => logger.info({ assistantIa: e }, "assistant IA : une description découpée"),
          budgetInterpretation(prisma, recorder, config.ai.assistantPlafond, {
            nom: TACHE_ASSISTANT,
            prompt: ASSISTANT_IA_PROMPT,
            modele: config.ai.assistantModel,
            cle: "credit-ia-assistant",
            titre: "Crédit IA indisponible : l'assistant connecté à l'IA est coupé",
          }, { budgetEur: config.groupe.negocie.budgetIaJourEur, usdToEur: Number(config.aiCost.usdToEur) }),
          // Greg, 15 novembre 2026 : analyses offertes prises, plafond de l'abonné atteint ou e-mail non vérifié : le code seul.
          // L'interrupteur d'urgence de l'admin (`ReglageAssistantIa`, `ASSISTANT_IA` allumé par défaut) passe avant les droits.
          async (qui) => (await interrupteur.actif()) && (await meter.iaPermise(qui.companyId, qui.userId)),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, AnalysisMeter, ReglageAssistantIa],
    },
    {
      // La fiche chantier comprise par l'IA (Greg, 29 novembre 2026) : allumée avec l'assistant (`ASSISTANT_IA`), le modèle le
      // plus capable (`AI_COMPREHENSION_MODEL`), dans le budget du jour et les droits du compte ; sinon le code seul.
      provide: ComprehensionService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, meter: AnalysisMeter, interrupteur: ReglageAssistantIa) => {
        const ia = fabriqueIa(config);
        const comprehenseur = ia ? new IaComprehenseur(ia, config.ai.comprehensionModel) : config.ai.provider === "fake" ? new FakeComprehenseur() : null;
        return new ComprehensionService(
          comprehenseur,
          (e) => logger.info({ comprehension: e }, "fiche chantier : une phrase comprise"),
          budgetInterpretation(prisma, recorder, config.ai.assistantPlafond, {
            nom: TACHE_COMPREHENSION,
            prompt: COMPREHENSION_PROMPT,
            modele: config.ai.comprehensionModel,
            cle: "credit-ia-comprehension",
            titre: "Crédit IA indisponible : la conversation sur la liste comprend sans l'IA",
          }, { budgetEur: config.groupe.negocie.budgetIaJourEur, usdToEur: Number(config.aiCost.usdToEur) }),
          // L'interrupteur d'urgence de l'admin (`ReglageAssistantIa`, `ASSISTANT_IA` allumé par défaut) passe avant les droits.
          async (qui) => (await interrupteur.actif()) && (await meter.iaPermise(qui.companyId, qui.userId)),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, AnalysisMeter, ReglageAssistantIa],
    },
    {
      // LE CERVEAU DE MOBIIZ (Greg, 29 novembre 2026) : allumé avec l'assistant (`ASSISTANT_IA`), le modèle le plus capable
      // (`AI_COMPREHENSION_MODEL`, Opus 5.5) avec ses outils, dans le budget du jour et les droits du compte ; sinon le code.
      provide: CerveauService,
      useFactory: (config: AppConfig, logger: AppLogger, prisma: PrismaService, recorder: AiUsageRecorder, meter: AnalysisMeter, interrupteur: ReglageAssistantIa) => {
        // Le faux couvreur (tests en local seulement) : le cerveau joué par un agent, par un dossier de relais.
        const relais = process.env.CERVEAU_RELAIS && process.env.NODE_ENV !== "production" ? new RelaisCerveau(process.env.CERVEAU_RELAIS) : null;
        const modele = relais ?? (config.ai.provider === "anthropic" && config.ai.apiKey ? new AnthropicCerveau(config.ai.apiKey, config.ai.comprehensionModel) : config.ai.provider === "fake" ? new FakeCerveau() : null);
        return new CerveauService(
          modele,
          (e) => logger.info({ cerveau: e }, "cerveau : un tour"),
          budgetInterpretation(prisma, recorder, config.ai.assistantPlafond, {
            nom: TACHE_CERVEAU,
            prompt: CERVEAU_PROMPT,
            modele: config.ai.comprehensionModel,
            cle: "credit-ia-cerveau",
            titre: "Crédit IA indisponible : la conversation du quantitatif répond sans l'IA",
          }, { budgetEur: config.groupe.negocie.budgetIaJourEur, usdToEur: Number(config.aiCost.usdToEur) }),
          // L'interrupteur d'urgence de l'admin (`ReglageAssistantIa`, `ASSISTANT_IA` allumé par défaut) passe avant les droits.
          async (qui) => (await interrupteur.actif()) && (await meter.iaPermise(qui.companyId, qui.userId)),
        );
      },
      inject: [CONFIG, LOGGER, PrismaService, AiUsageRecorder, AnalysisMeter, ReglageAssistantIa],
    },
  ],
})
export class InterpretationModule {}
