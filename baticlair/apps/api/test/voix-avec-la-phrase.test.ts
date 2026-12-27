import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * LA VOIX PART AVEC LA PHRASE (Greg, 27 décembre 2026 : « la voix démarre dès la première phrase produite par le cerveau »). OpenAI est
 * joué par un double : aucun appel réel. `MESURE=1` imprime les temps de NOTRE serveur (double sans délai), jamais ceux d'OpenAI.
 */
let ctx: TestContext | null = null;
let appels: string[] = [];
let panne = false;
const avant = { ia: process.env.ASSISTANT_IA, cle: process.env.OPENAI_API_KEY };
beforeEach(() => {
  process.env.ASSISTANT_IA = "on";
  process.env.OPENAI_API_KEY = "cle-de-test";
  appels = [];
  panne = false;
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (!String(url).startsWith("https://api.openai.com/v1/audio/speech")) throw new Error(`appel interdit en test : ${url}`);
    appels.push((JSON.parse(init.body) as { input: string }).input);
    return panne ? new Response("non", { status: 500 }) : new Response(new Uint8Array([1, 0, 2, 0]), { status: 200 });
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await ctx?.app.close();
  ctx = null;
  ConversationDouble.repliques.clear();
  for (const [k, v] of [["ASSISTANT_IA", avant.ia], ["OPENAI_API_KEY", avant.cle]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
});

type Ev = { type: string; texte?: string; son?: string; cle?: string; pcm?: string; fin?: boolean; quantitatif?: { id: string }; question?: { cle: string; texte: string } | null; ms: number };
async function artisan(): Promise<Agent> {
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  const { agent } = await signUpWithCompany(ctx.app, "voix-phrase@toitures.fr", "Toitures Voix", ["roofing"]);
  await ctx.prisma.user.updateMany({ data: { emailVerified: true } });
  return agent;
}
async function parler(agent: Agent, corps: Record<string, unknown>): Promise<Ev[]> {
  const t0 = performance.now();
  const recus: Ev[] = [];
  const r = await agent.post("/v1/quantitatifs/parler").buffer(true).parse((res, cb) => {
    let reste = "";
    res.setEncoding("utf8");
    res.on("data", (d: string) => {
      reste += d;
      for (let i = reste.indexOf("\n"); i >= 0; i = reste.indexOf("\n")) {
        recus.push({ ...(JSON.parse(reste.slice(0, i)) as Ev), ms: performance.now() - t0 });
        reste = reste.slice(i + 1);
      }
    });
    res.on("end", () => cb(null, ""));
  }).send(corps);
  expect(r.status).toBe(200);
  return recus;
}
const TOIT = "80 m² d'ardoise à Paimpol et 12 m de gouttière zinc";
const jouer = () => ConversationDouble.jouer(TOIT, { dit: "Ok, je note ton toit.", gestes: [{ g: "ajoute", ligne: "Ardoises naturelles, 80 m²" }, { g: "ajoute", ligne: "Gouttière zinc, 12 m" }] });

describe("la voix part avec la phrase", () => {
  it("la première phrase arrive avec son son, sans le petit mot déjà dit ; par écrit, aucune voix", async () => {
    const agent = await artisan();
    jouer();
    const ev = await parler(agent, { texte: TOIT, canal: "voix", sonore: true });
    const dits = ev.filter((e) => e.type === "dit");
    expect(dits[0]).toMatchObject({ texte: "Ok, je note ton toit.", son: "Je note ton toit." });
    expect(dits.slice(1).every((d) => d.son === undefined)).toBe(true);
    const sons = ev.filter((e) => e.type === "son");
    expect(sons.map((s) => s.cle)).toEqual(["Je note ton toit.", "Je note ton toit."]);
    expect(Buffer.from(sons[0]!.pcm!, "base64")).toEqual(Buffer.from([1, 0, 2, 0]));
    expect(sons[1]!.fin).toBe(true);
    expect(appels).toEqual(["Je note ton toit."]);
    // L'artisan écrit, ou a coupé la voix : rien n'est fabriqué.
    jouer();
    expect((await parler(agent, { texte: TOIT, canal: "voix" })).some((e) => e.type === "son")).toBe(false);
    expect(appels).toHaveLength(1);
  }, 60_000);

  it("une question de tous les jours n'est fabriquée qu'une fois ; une phrase propre au chantier n'est jamais gardée", async () => {
    const agent = await artisan();
    jouer();
    const a = await parler(agent, { texte: TOIT, canal: "voix" });
    const id = a.find((e) => e.type === "fin")!.quantitatif!.id;
    const suite = await parler(agent, { id, texte: "je sais pas", canal: "voix", sonore: true });
    expect(suite.filter((e) => e.type === "dit")[0]!.son).toBeTruthy();
    const phrase = async (texte: string) => (await agent.post("/v1/voix/phrase").send({ texte })).status;
    appels = [];
    expect(await phrase("Combien de descentes ?")).toBe(200);
    expect(await phrase("Combien de descentes ?")).toBe(200);
    expect(appels).toEqual(["Combien de descentes ?"]);
    await phrase("Ton toit fait 80 ou 4 m² ?");
    await phrase("Ton toit fait 80 ou 4 m² ?");
    expect(appels).toHaveLength(3);
    expect(await ctx!.prisma.voixPhrase.count({ where: {} })).toBeGreaterThanOrEqual(1);
  }, 60_000);

  it("la voix en panne : la réponse et le chantier arrivent quand même, l'écran sait qu'il n'y a pas de son", async () => {
    const agent = await artisan();
    panne = true;
    jouer();
    const ev = await parler(agent, { texte: TOIT, canal: "voix", sonore: true });
    expect(ev.filter((e) => e.type === "son")).toMatchObject([{ fin: true }]);
    expect(ev.some((e) => e.type === "fin")).toBe(true);
  }, 60_000);

  it.runIf(process.env.MESURE)("MESURE (double sans délai) : le temps de notre serveur", async () => {
    const agent = await artisan();
    jouer();
    const id = (await parler(agent, { texte: TOIT, canal: "voix" })).find((e) => e.type === "fin")!.quantitatif!.id;
    const l: Record<string, number[]> = { "phrase → écrite": [], "écrite → son (avec la phrase)": [], "écrite → son (redemandé, avant)": [] };
    for (let i = 0; i < 12; i++) {
      const p = `Au fait, le chantier numéro ${i} avance`;
      ConversationDouble.jouer(p, { dit: `Le numéro ${i} avance bien.`, gestes: [] });
      const ev = await parler(agent, { id, texte: p, canal: "voix", sonore: true });
      const dit = ev.find((e) => e.type === "dit")!.ms;
      l["phrase → écrite"]!.push(dit);
      l["écrite → son (avec la phrase)"]!.push(ev.find((e) => e.type === "son")!.ms - dit);
      const t = performance.now();
      await agent.post("/v1/voix/phrase").send({ texte: `Phrase ${i} neuve.` });
      l["écrite → son (redemandé, avant)"]!.push(performance.now() - t);
    }
    for (const [k, v] of Object.entries(l)) console.log(k, "médiane", Math.round([...v].sort((a, b) => a - b)[6]!), "ms, pire", Math.round(Math.max(...v)));
  }, 60_000);
});
