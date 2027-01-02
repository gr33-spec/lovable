import type { ModeleConversation, Replique } from "../application/conversation.service.js";

/** Le strict nécessaire d'une réponse en continu (la compilation de l'hébergeur ne connaît pas le `Response` du navigateur). */
type Reponse = { ok: boolean; status: number; text(): Promise<string>; body: AsyncIterable<Uint8Array> | null };

/** GPT, AU FIL DE L'EAU (`/v1/responses`) : même consigne, même dossier, même sortie que Claude. Seul le fournisseur change. */
export class ConversationOpenAI implements ModeleConversation {
  readonly provider = "openai";
  constructor(private readonly cle: string, readonly model: string, private readonly echeanceMs = 25_000) {}

  async repondre(entree: Parameters<ModeleConversation["repondre"]>[0], surTexte: (morceau: string) => void): Promise<Replique> {
    const debut = Date.now();
    let premierMs: number | null = null;
    let usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWrite5mTokens: 0, cacheWrite1hTokens: 0 };
    const fin = (status: Replique["status"]): Replique => ({ usage, status, durationMs: Date.now() - debut, premierMs, model: this.model });
    try {
      const r = (await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: { Authorization: `Bearer ${this.cle}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: this.model,
          instructions: entree.systeme,
          input: entree.message,
          stream: true,
          store: false,
          max_output_tokens: 3_000,
          reasoning: { effort: /terra|luna/.test(this.model) ? "none" : "low" },
        }),
        signal: AbortSignal.timeout(entree.echeanceMs ?? this.echeanceMs),
      })) as unknown as Reponse;
      if (!r.ok || !r.body) {
        const motif = (await r.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
        console.error("conversation : refus du fournisseur", r.status, motif);
        return { ...fin("provider_error"), motif: `http_${r.status}: ${motif}` };
      }
      const lire = new TextDecoder();
      let tampon = "";
      let statut: Replique["status"] = "invalid_output";
      for await (const morceau of r.body) {
        tampon += lire.decode(morceau, { stream: true });
        for (let i = tampon.indexOf("\n\n"); i >= 0; i = tampon.indexOf("\n\n")) {
          const bloc = tampon.slice(0, i);
          tampon = tampon.slice(i + 2);
          const donnees = bloc.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
          if (!donnees || donnees === "[DONE]") continue;
          const e = JSON.parse(donnees) as { type?: string; delta?: string; response?: { usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } } };
          if (e.type === "response.output_text.delta" && e.delta) {
            premierMs ??= Date.now() - debut;
            surTexte(e.delta);
          } else if (e.type === "response.completed" || e.type === "response.incomplete") {
            const u = e.response?.usage;
            const cache = u?.input_tokens_details?.cached_tokens ?? 0;
            usage = { ...usage, inputTokens: Math.max(0, (u?.input_tokens ?? 0) - cache), outputTokens: u?.output_tokens ?? 0, cacheReadTokens: cache };
            statut = e.type === "response.completed" ? "success" : "invalid_output";
          } else if (e.type === "response.failed" || e.type === "error") statut = "provider_error";
        }
      }
      return fin(statut);
    } catch (error) {
      return fin(error instanceof Error && error.name === "TimeoutError" ? "timeout" : "provider_error");
    }
  }
}
