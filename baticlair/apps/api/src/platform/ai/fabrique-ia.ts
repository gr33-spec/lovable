import type { AppConfig } from "../config/config.js";
import { AnthropicDocumentReader } from "./anthropic-document-reader.js";
import type { FabriqueIa, LecteurIa } from "./lecteur-ia.js";
import { estRequeteDemo } from "../logging/request-context.js";
import { CODE_CREDIT_EPUISE, creditIa } from "./credit-ia.js";
import { LecteurEnregistre, type Enregistrements } from "./lecteur-enregistre.js";
import { LecteurParFichiers } from "./lecteur-par-fichiers.js";
import { OpenAiDocumentReader } from "./openai-document-reader.js";

/**
 * La fabrique choisie par la configuration (`AI_PROVIDER`) : le seul endroit qui connaît les fournisseurs. Null quand
 * l'IA est coupée (pas de clé) ou jouée par les doubles de test historiques (`fake`, propres à chaque module).
 */
export function fabriqueIa(config: AppConfig, options: { fetchImpl?: typeof fetch; enregistrements?: Enregistrements } = {}): FabriqueIa | null {
  const fabrique = fabriqueDuFournisseur(config, options);
  return fabrique ? (choix) => sansIaEnDemo(sousCredit(fabrique(choix))) : null;
}

/** LE CRÉDIT VIDE (Greg, 27 décembre 2026) : pas d'appel tant qu'il l'est, et le premier refus prévient l'admin (`credit-ia.ts`). */
export function sousCredit(lecteur: LecteurIa): LecteurIa {
  return {
    provider: lecteur.provider,
    model: lecteur.model,
    read: async (request) => {
      if (await creditIa.epuise(lecteur.provider)) return { provider: lecteur.provider, model: lecteur.model, usage: { inputTokens: 0, outputTokens: 0 }, status: "refused" as const, output: null, errorCode: CODE_CREDIT_EPUISE, durationMs: 0 };
      const r = await lecteur.read(request);
      if (r.status === "success") await creditIa.revenu(lecteur.provider);
      else if (await creditIa.noter(lecteur.provider, r.errorCode)) return { ...r, status: "refused" as const, output: null, errorCode: CODE_CREDIT_EPUISE };
      return r;
    },
  };
}

/**
 * ACCÈS DÉMO (Greg, 7 novembre 2026) : un visiteur fictif ne déclenche JAMAIS un appel payant. Le lecteur répond « refusé »
 * sans rien appeler (zéro jeton, zéro coût) ; les lectures de la démo passent par la lecture simulée (`lecteurDemo`).
 */
export function sansIaEnDemo(lecteur: LecteurIa): LecteurIa {
  return {
    provider: lecteur.provider,
    model: lecteur.model,
    read: (request) =>
      estRequeteDemo()
        ? Promise.resolve({ provider: lecteur.provider, model: lecteur.model, usage: { inputTokens: 0, outputTokens: 0 }, status: "refused", output: null, errorCode: "acces_demo_sans_ia", durationMs: 0 })
        : lecteur.read(request),
  };
}

function fabriqueDuFournisseur(config: AppConfig, options: { fetchImpl?: typeof fetch; enregistrements?: Enregistrements }): FabriqueIa | null {
  const ai = config.ai;
  switch (ai.provider) {
    case "anthropic":
      return ({ model, effort, reflexion }) => new AnthropicDocumentReader(ai.apiKey!, model, effort, options.fetchImpl, ai.timeoutMs, reflexion ?? "auto");
    case "openai":
      return ({ model, effort }) => new OpenAiDocumentReader(ai.apiKey!, model, effort, options.fetchImpl as never, ai.timeoutMs);
    case "enregistre":
      return ({ model }) => new LecteurEnregistre(options.enregistrements ?? {}, model);
    case "fake":
      // Banc sans crédit IA (1er janvier 2027) : un agent joue le lecteur, par fichiers. Jamais hors des tests.
      return process.env.LECTEUR_FICHIERS && process.env.NODE_ENV === "test" ? () => new LecteurParFichiers(process.env.LECTEUR_FICHIERS!) : null;
    default:
      return null;
  }
}
