import { describe, expect, it } from "vitest";
import type { PrismaService } from "../src/platform/database/prisma.service.js";
import { CONSIGNES_CONVERSATION, ConversationVoixService, coutMicroUsd, type LireJson } from "../src/modules/voix/application/conversation-voix.js";

/**
 * LA CONVERSATION EN DIRECT (Greg, 24 décembre 2026) : la clé n'est jamais montrée au téléphone (le serveur échange l'offre
 * WebRTC), les droits et budgets sont vérifiés AVANT, le modèle ne touche au chantier que par l'outil `agir`.
 */
function monter(o: { cle?: string; dejaUsd?: number; dejaCompteUsd?: number; abonne?: { atteint: boolean } | null; budgetOk?: boolean; panne?: boolean } = {}) {
  const notes: { costMicroUsd: bigint; task: string; companyId: string }[] = [];
  const appels: { url: string; corps: string; auth: string }[] = [];
  const prisma = {
    aiExecution: {
      aggregate: async ({ where }: { where: { companyId?: string } }) => ({ _sum: { costMicroUsd: BigInt(Math.round(((where.companyId ? o.dejaCompteUsd : o.dejaUsd) ?? 0) * 1_000_000)) } }),
      create: async ({ data }: { data: { costMicroUsd: bigint; task: string; companyId: string } }) => (notes.push(data), { id: "x" }),
    },
  } as unknown as PrismaService;
  const lire: LireJson = async (url, init) => {
    appels.push({ url, corps: String(init.body), auth: String(init.headers.Authorization) });
    if (o.panne) return { ok: false, status: 500, text: async () => "panne" };
    if (url.endsWith("/client_secrets")) return { ok: true, status: 200, text: async () => JSON.stringify({ value: "ek_temporaire", expires_at: 1 }) };
    return { ok: true, status: 201, text: async () => "v=0\r\no=- reponse" };
  };
  const veille = { autorise: async () => o.budgetOk ?? true, oublier: () => undefined };
  const s = new ConversationVoixService(prisma, veille, 1, { ...(o.cle === "" ? {} : { cle: "cle-serveur" }), plafondEur: 10, gratuitEur: 0.5, modele: "gpt-realtime-mini", voix: "marin" }, async () => (o.abonne === undefined ? { atteint: false } : o.abonne), lire);
  return { s, notes, appels };
}

describe("la conversation en direct", () => {
  it("échange l'offre du téléphone depuis le serveur, avec une clé éphémère ; la vraie clé ne sort jamais", async () => {
    const { s, appels } = monter();
    const r = await s.ouvrir("c1", "v=0\r\no=- offre");
    expect(r).toEqual({ ok: true, sdp: "v=0\r\no=- reponse", modele: "gpt-realtime-mini" });
    expect(appels[0]!.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    expect(appels[0]!.auth).toBe("Bearer cle-serveur");
    const corps = JSON.parse(appels[0]!.corps) as { session: { tools: { name: string }[]; instructions: string; audio: { output: { voice: string } } } };
    expect(corps.session.tools.map((t) => t.name)).toEqual(["agir"]);
    expect(corps.session.audio.output.voice).toBe("marin");
    expect(appels[1]!.url).toBe("https://api.openai.com/v1/realtime/calls");
    expect(appels[1]!.auth).toBe("Bearer ek_temporaire");
    expect(JSON.stringify(r)).not.toContain("cle-serveur");
    expect(JSON.stringify(r)).not.toContain("ek_temporaire");
  });

  it("la règle d'or est dans les consignes : jamais de calcul, tout passe par l'outil agir", () => {
    expect(CONSIGNES_CONVERSATION).toMatch(/ne calcules JAMAIS/);
    expect(CONSIGNES_CONVERSATION).toMatch(/outil agir/);
  });

  it("sans clé, au-delà des plafonds ou du budget du jour : refusée avant tout appel", async () => {
    for (const [o, raison] of [
      [{ cle: "" }, "coupee"],
      [{ dejaUsd: 9.9 }, "plafond"],
      [{ abonne: { atteint: true } }, "plafond"],
      [{ abonne: null, dejaCompteUsd: 0.6 }, "plafond"],
      [{ budgetOk: false }, "plafond"],
    ] as const) {
      const { s, appels } = monter(o);
      expect(await s.ouvrir("c1", "v=0 offre")).toEqual({ ok: false, raison });
      expect(appels).toHaveLength(0);
    }
  });

  it("une panne d'OpenAI : la raison, et l'écran reprend la conversation d'avant", async () => {
    const { s } = monter({ panne: true });
    expect(await s.ouvrir("c1", "v=0 offre")).toEqual({ ok: false, raison: "panne" });
  });

  it("ce que l'écran déclare est compté (prix du modèle mini), borné", async () => {
    const { s, notes } = monter();
    await s.noter("c1", "u1", { audioEntree: 1000, audioEntreeCache: 0, texteEntree: 2000, texteEntreeCache: 0, audioSortie: 1000, texteSortie: 100, secondesTranscrites: 60 });
    // 1000×10 + 2000×0,6 + 1000×20 + 100×2,4 = 31 440 micro-dollars, + 1 min de transcription (4 500).
    expect(Number(notes[0]!.costMicroUsd)).toBe(35_940);
    expect(notes[0]!.task).toBe("voix_conversation");
    expect(coutMicroUsd({ audioEntree: 5e9, audioEntreeCache: 0, texteEntree: 0, texteEntreeCache: 0, audioSortie: 5e9, texteSortie: 0, secondesTranscrites: 0 })).toBe(2_000_000);
  });
});
