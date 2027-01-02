import { PHRASE_MOMENTANEMENT_INDISPONIBLE } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CODE_CREDIT_EPUISE, CREDIT_REESSAI_MS, CreditIa, creditIa, estCreditEpuise } from "../src/platform/ai/credit-ia.js";
import { sousCredit } from "../src/platform/ai/fabrique-ia.js";
import { ConversationAnthropic } from "../src/modules/interpretation/infrastructure/conversation-anthropic.js";
import { ConversationIa } from "../src/modules/interpretation/index.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LE CRÉDIT D'IA EST VIDE (Greg, 27 décembre 2026 : « l'artisan ne doit pas voir une panne », « l'admin reçoit une alerte »). Les
 * réponses d'Anthropic et d'OpenAI sont simulées avec leurs vrais mots : aucun appel réel.
 */
const REFUS_ANTHROPIC = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } };
let ctx: TestContext;
beforeAll(async () => {
  process.env.ASSISTANT_IA = "on";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  process.env.ASSISTANT_IA = "off";
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  creditIa.brancher(ctx.prisma, null);
});

describe("le crédit d'IA épuisé", () => {
  it("se reconnaît aux mots des fournisseurs, jamais une limite de débit ni une panne", () => {
    expect(estCreditEpuise("http_400: invalid_request_error, Your credit balance is too low")).toBe(true);
    expect(estCreditEpuise('{"error":{"code":"insufficient_quota","message":"You exceeded your current quota, please check your plan"}}')).toBe(true);
    for (const m of ["http_429: rate_limit_error, Number of requests has exceeded your rate limit", "http_529: overloaded_error", "timeout", "max_tokens", null]) expect(estCreditEpuise(m)).toBe(false);
  });

  it("une alerte à l'admin, une seule ; plus d'appel pendant cinq minutes ; puis tout repart seul", async () => {
    const alert = vi.fn();
    const c = new CreditIa();
    c.brancher(ctx.prisma, { alert });
    let t = 1_800_000_000_000;
    c.now = () => t;
    expect(await c.epuise()).toBe(false);
    expect(await c.noter("anthropic", "credit balance is too low")).toBe(true);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert.mock.calls[0]![0]).toBe("credit_ia");
    expect(await c.epuise()).toBe(true);
    expect(await c.epuise("openai")).toBe(false);
    // Une autre copie du serveur le sait aussi.
    const autre = new CreditIa();
    autre.brancher(ctx.prisma, { alert });
    autre.now = () => t;
    expect(await autre.epuise()).toBe(true);
    t += CREDIT_REESSAI_MS + 1;
    expect(await c.epuise()).toBe(false);
    await c.noter("anthropic", "credit balance is too low");
    expect(alert).toHaveBeenCalledTimes(1);
    await c.revenu("anthropic");
    expect(await c.epuise()).toBe(false);
    t += 60_000;
    await c.noter("anthropic", "credit balance is too low");
    expect(alert).toHaveBeenCalledTimes(2);
  });

  it("une lecture de devis : l'appel suivant ne part pas, le motif est « crédit », jamais une panne", async () => {
    const read = vi.fn(async () => ({ provider: "anthropic", model: "x", usage: { inputTokens: 0, outputTokens: 0 }, status: "provider_error" as const, output: null, errorCode: "http_400: invalid_request_error, Your credit balance is too low", durationMs: 5 }));
    const l = sousCredit({ provider: "anthropic", model: "x", read } as never);
    expect((await l.read({} as never)).errorCode).toBe(CODE_CREDIT_EPUISE);
    expect((await l.read({} as never)).errorCode).toBe(CODE_CREDIT_EPUISE);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("LA CONVERSATION, de bout en bout : la phrase claire dès le premier refus, rien n'est perdu ni créé", async () => {
    const a = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    const faux = vi.fn(async () => new Response(JSON.stringify(REFUS_ANTHROPIC), { status: 400, headers: { "content-type": "application/json" } }));
    const ia = ctx.app.get(ConversationIa) as unknown as { modele: unknown };
    const avant = ia.modele;
    ia.modele = new ConversationAnthropic("cle-de-test", "claude-sonnet-5-5", 5_000, faux as never);
    try {
      for (let fois = 0; fois < 2; fois++) {
        const r = await a.agent.post("/v1/quantitatifs/parler").send({ texte: "80 m² d'ardoise 32x22 à Paimpol", canal: "texte" }).expect(200);
        const e = r.text.trim().split("\n").map((x: string) => JSON.parse(x) as { type: string; raison?: string; phrase?: string });
        expect(e.at(-1)).toMatchObject({ type: "erreur", raison: "credit" });
        expect(e.at(-1)!.phrase).toContain(PHRASE_MOMENTANEMENT_INDISPONIBLE);
      }
      expect(faux).toHaveBeenCalledTimes(1);
      expect(await ctx.prisma.quantitatif.count()).toBe(0);
    } finally {
      ia.modele = avant;
    }
  });
});
