import { Anthropic, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import type { AiUsage } from "@baticlair/domain";
import type { ModeleCerveau, TourDuModele } from "../application/cerveau.service.js";

/**
 * LE CERVEAU EN LIGNE (Greg, 29 novembre 2026) : une boucle d'outils sur l'API Anthropic. Le modèle reçoit la consigne et les
 * outils (en cache : ils ne changent qu'avec la version du prompt), puis le dossier du tour ; il appelle ses outils (exécutés
 * par le serveur, relus par le code) jusqu'à sa réponse. Effort bas, 6 appels d'outils au plus, une échéance pour le tour (dix appels et 75 secondes pour la première dictée d'un chantier).
 */
export class AnthropicCerveau implements ModeleCerveau {
  readonly provider = "anthropic";
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    readonly model: string,
    private readonly echeanceMs = 25_000,
    fetchImpl?: typeof fetch,
  ) {
    this.client = new Anthropic({ apiKey, maxRetries: 0, timeout: echeanceMs, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
  }

  async tour(entree: Parameters<ModeleCerveau["tour"]>[0], executer: Parameters<ModeleCerveau["tour"]>[1]): Promise<TourDuModele> {
    const debut = Date.now();
    const usage: AiUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 };
    const tools: Anthropic.Tool[] = entree.outils.map((o) => ({ name: o.name, description: o.description, input_schema: o.input_schema as unknown as Anthropic.Tool.InputSchema }));
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: [{ type: "text", text: entree.message }] }];
    // UN SECOND POINT DE CACHE, MOBILE (passe du 24 décembre 2026, agent coûts) : la plupart des tours font deux requêtes ou plus
    // (outil, puis réponse) et repayaient le dossier plein tarif à chaque fois. Le point suit le dernier bloc envoyé : la
    // requête suivante relit tout ce qui précède. Le texte envoyé au modèle ne change pas, seul son prix.
    const avecPointDeCache = (): Anthropic.MessageParam[] =>
      messages.map((m, i) => {
        if (i !== messages.length - 1 || typeof m.content === "string" || m.content.length === 0) return m;
        const blocs = m.content.map((b, j, tous) => (j === tous.length - 1 && (b.type === "text" || b.type === "tool_result") ? { ...b, cache_control: { type: "ephemeral" as const } } : b));
        return { ...m, content: blocs };
      });
    let appels = 0;
    const echeanceMs = entree.longue ? Math.max(this.echeanceMs, 75_000) : this.echeanceMs;
    const maxAppels = entree.longue ? 10 : 6;
    const fin = (status: TourDuModele["status"], texte = ""): TourDuModele => ({ texte, usage, status, appels, durationMs: Date.now() - debut, model: this.model });
    try {
      for (let iteration = 0; iteration < maxAppels + 2; iteration++) {
        const reste = echeanceMs - (Date.now() - debut);
        if (reste < 2_000) return fin("timeout");
        const response = await this.client.messages.create(
          {
            model: this.model,
            max_tokens: 4_000,
            // La consigne et les outils restent en cache (le préfixe : outils, puis consigne).
            system: [{ type: "text", text: entree.systeme, cache_control: { type: "ephemeral" } }],
            tools,
            messages: avecPointDeCache(),
            output_config: { effort: "low" },
          },
          { timeout: reste },
        );
        usage.inputTokens += response.usage.input_tokens;
        usage.outputTokens += response.usage.output_tokens;
        usage.cacheReadTokens = (usage.cacheReadTokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0);
        usage.cacheWrite5mTokens = (usage.cacheWrite5mTokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0);
        if (response.stop_reason === "refusal") return fin("refused");
        if (response.stop_reason === "max_tokens") return fin("invalid_output");
        const outils = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
        if (response.stop_reason !== "tool_use" || outils.length === 0) {
          const texte = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ").trim();
          return fin("success", texte);
        }
        messages.push({ role: "assistant", content: response.content });
        const resultats: Anthropic.ToolResultBlockParam[] = [];
        for (const t of outils) {
          appels += 1;
          // Au-delà de 6 appels, le code refuse : le modèle doit répondre.
          const r = appels > maxAppels ? { resultat: `REFUSÉ : ${maxAppels} appels d'outils au plus par message ; réponds maintenant.`, erreur: true } : await executer(t.name, t.input);
          resultats.push({ type: "tool_result", tool_use_id: t.id, content: r.resultat, ...(r.erreur ? { is_error: true } : {}) });
        }
        messages.push({ role: "user", content: resultats });
      }
      return fin("invalid_output");
    } catch (error) {
      if (error instanceof APIConnectionTimeoutError) return fin("timeout");
      if (error instanceof APIError) return fin("provider_error");
      throw error;
    }
  }
}
