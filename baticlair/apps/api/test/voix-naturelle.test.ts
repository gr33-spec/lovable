import { describe, expect, it } from "vitest";
import type { PrismaService } from "../src/platform/database/prisma.service.js";
import { type LireHttp, MICRO_USD_PAR_CARACTERE, VoixService } from "../src/modules/voix/application/voix.service.js";

/** LA VOIX NATURELLE (Greg, 23 décembre 2026, « Ok pour OpenAI ») : plafond du mois, budget du jour, repli, coût noté. */
function monter(o: { cle?: string; plafondEur?: number; dejaUsd?: number; budgetOk?: boolean; reponse?: () => Promise<Response> } = {}) {
  const notes: { costMicroUsd: bigint; status: string; task: string }[] = [];
  const appels: { url: string; corps: string; auth: string }[] = [];
  const prisma = {
    aiExecution: {
      aggregate: async () => ({ _sum: { costMicroUsd: BigInt(Math.round((o.dejaUsd ?? 0) * 1_000_000)) } }),
      create: async ({ data }: { data: { costMicroUsd: bigint; status: string; task: string } }) => (notes.push(data), { id: "x" }),
    },
  } as unknown as PrismaService;
  const lire: LireHttp = async (url, init) => {
    appels.push({ url, corps: String(init.body), auth: String(init.headers.Authorization) });
    return o.reponse ? o.reponse() : new Response(new Uint8Array([1, 2, 3]), { status: 200 });
  };
  const veille = { autorise: async () => o.budgetOk ?? true, oublier: () => undefined };
  const v = new VoixService(prisma, veille, 1, { ...(o.cle === undefined ? { cle: "cle-de-test" } : o.cle ? { cle: o.cle } : {}), plafondEur: o.plafondEur ?? 10, voix: "nova" }, lire);
  return { v, notes, appels };
}

describe("la voix naturelle de Mobiiz", () => {
  it("lit la phrase de Mobiiz chez OpenAI et note son coût (15 $ le million de caractères)", async () => {
    const { v, notes, appels } = monter();
    const r = await v.dire("c1", "u1", "Ton toit fait 250 m². On passe aux rives ?");
    expect(r.ok).toBe(true);
    expect(appels).toHaveLength(1);
    expect(appels[0]!.url).toBe("https://api.openai.com/v1/audio/speech");
    expect(JSON.parse(appels[0]!.corps)).toMatchObject({ model: "tts-1", voice: "nova" });
    expect(notes[0]).toMatchObject({ task: "voix", status: "success" });
    expect(Number(notes[0]!.costMicroUsd)).toBe("Ton toit fait 250 m². On passe aux rives ?".length * MICRO_USD_PAR_CARACTERE);
  });

  it("sans clé : coupée, aucun appel", async () => {
    const { v, appels } = monter({ cle: "" });
    expect(v.allumee).toBe(false);
    expect(await v.dire("c1", null, "Bonjour")).toEqual({ ok: false, raison: "coupee" });
    expect(appels).toHaveLength(0);
  });

  it("plafond du mois atteint : aucun appel, l'écran reprend la voix du téléphone", async () => {
    const { v, appels } = monter({ plafondEur: 10, dejaUsd: 10 });
    expect(await v.dire("c1", null, "Bonjour")).toEqual({ ok: false, raison: "plafond" });
    expect(appels).toHaveLength(0);
  });

  it("budget IA du jour épuisé : aucun appel", async () => {
    const { v, appels } = monter({ budgetOk: false });
    expect(await v.dire("c1", null, "Bonjour")).toEqual({ ok: false, raison: "plafond" });
    expect(appels).toHaveLength(0);
  });

  it("OpenAI en panne : repli, rien de facturé", async () => {
    const { v, notes } = monter({ reponse: async () => new Response("non", { status: 500 }) });
    expect(await v.dire("c1", null, "Bonjour")).toEqual({ ok: false, raison: "panne" });
    expect(notes[0]).toMatchObject({ status: "provider_error" });
    expect(Number(notes[0]!.costMicroUsd)).toBe(0);
  });

  it("la conversation : le texte de Mobiiz et lui seul, morceau par morceau, coût noté une fois (Greg, 27 décembre 2026)", async () => {
    const flux = new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(new Uint8Array([1, 2])), c.enqueue(new Uint8Array([3, 4])), c.close()) });
    const { v, appels, notes } = monter({ reponse: async () => new Response(flux, { status: 200 }) });
    const recus: number[] = [];
    expect(await v.phrase("c1", "u1", "Modèle de gouttière ?", (m) => recus.push(...m))).toEqual({ ok: true });
    expect(recus).toEqual([1, 2, 3, 4]);
    expect(JSON.parse(appels[0]!.corps)).toMatchObject({ model: "gpt-4o-mini-tts", input: "Modèle de gouttière ?", response_format: "pcm" });
    expect(notes).toHaveLength(1);
  });

  it("la conversation : plafond atteint ou panne, rien ne part et l'écran reprend l'autre voix", async () => {
    expect(await monter({ plafondEur: 10, dejaUsd: 10 }).v.phrase("c1", null, "Bonjour", () => undefined)).toEqual({ ok: false, raison: "plafond" });
    expect(await monter({ reponse: async () => new Response("non", { status: 500 }) }).v.phrase("c1", null, "Bonjour", () => undefined)).toEqual({ ok: false, raison: "panne" });
  });
});
