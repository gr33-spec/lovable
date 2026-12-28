import { Anthropic, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import type { AiUsage } from "@baticlair/domain";
import { motifAnthropic } from "../../../platform/ai/anthropic-document-reader.js";
import type { ModeleConversation, Replique } from "../application/conversation.service.js";

/**
 * CLAUDE, AU FIL DE L'EAU. La consigne est en cache (elle ne change qu'avec sa version) ; le dossier du tour vient après. La
 * réflexion est la plus courte que le modèle permet : une conversation se répond, elle ne se rédige pas.
 */
export class ConversationAnthropic implements ModeleConversation {
  readonly provider = "anthropic";
  private readonly client: Anthropic;
  private sansTemperature = false;
  constructor(apiKey: string, readonly model: string, private readonly echeanceMs = 25_000, fetchImpl?: typeof fetch) {
    this.client = new Anthropic({ apiKey, maxRetries: 1, timeout: echeanceMs, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  }

  async repondre(entree: Parameters<ModeleConversation["repondre"]>[0], surTexte: (morceau: string) => void): Promise<Replique> {
    const debut = Date.now();
    let premierMs: number | null = null;
    let usage: AiUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 };
    const fin = (status: Replique["status"], motif?: string): Replique => ({ ...(motif ? { motif } : {}), usage, status, durationMs: Date.now() - debut, premierMs, model: this.model });
    const sansReflexion = /^claude-sonnet-5-5/.test(this.model);
    // LA MÊME DICTÉE, LA MÊME FICHE (Greg, 28 décembre 2026) : température basse. Un modèle qui la refuse (400) est rappelé sans
    // elle, une fois, et on s'en souvient.
    for (;;) try {
      const flux = this.client.messages.stream(
        {
          model: this.model,
          max_tokens: 3_000,
          ...(this.sansTemperature ? {} : { temperature: 0 }),
          system: [{ type: "text", text: entree.systeme, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: entree.message }],
          ...(sansReflexion ? { thinking: { type: "between_tools" as const } } : { output_config: { effort: "low" as const } }),
        },
        { timeout: entree.echeanceMs ?? this.echeanceMs },
      );
      flux.on("text", (t) => {
        premierMs ??= Date.now() - debut;
        surTexte(t);
      });
      const m = await flux.finalMessage();
      usage = { inputTokens: m.usage.input_tokens, outputTokens: m.usage.output_tokens, cacheReadTokens: m.usage.cache_read_input_tokens ?? 0, cacheWrite5mTokens: m.usage.cache_creation_input_tokens ?? 0, cacheWrite1hTokens: 0 };
      if (m.stop_reason === "refusal") return fin("refused");
      return fin(m.stop_reason === "max_tokens" ? "invalid_output" : "success");
    } catch (error) {
      if (error instanceof APIConnectionTimeoutError) return fin("timeout");
      if (error instanceof APIError && error.status === 400 && !this.sansTemperature && /temperature/i.test(String(error.message))) {
        this.sansTemperature = true;
        continue;
      }
      if (error instanceof APIError) {
        console.error("conversation : refus du fournisseur", error.status, String(error.message).slice(0, 200));
        return fin("provider_error", `http_${error.status}${motifAnthropic(error)}`);
      }
      throw error;
    }
  }
}
