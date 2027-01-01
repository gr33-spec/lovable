import { afterEach, describe, expect, it } from "vitest";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * BANC VOCAL (1er janvier 2027), par l'API : « je sais pas » à tout sort la liste, et l'écran de la liste ne repose rien (B27, B28) ;
 * ce que la transcription invente sur un bruit (« Sous-titres réalisés par… ») ne coûte aucun appel et ne touche à rien (B26).
 */
let ctx: TestContext | null = null;
const avant = process.env.ASSISTANT_IA;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
  ConversationDouble.repliques.clear();
  if (avant === undefined) delete process.env.ASSISTANT_IA;
  else process.env.ASSISTANT_IA = avant;
});

type Ligne = { id: string; nom: string; quantite: string | null; etat: string; manque: string | null };
type Question = { cle: string; texte: string } | null;
type Vue = { id: string; etat?: string; phase?: string; questions?: { id: string; texte: string }[]; lignes?: unknown[] } | null;
type Tour = { dit: string[]; lignes: Ligne[]; question: Question; fini: boolean; id: string | null; vue: Vue };

async function artisan(): Promise<Agent> {
  process.env.ASSISTANT_IA = "on";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  const { agent } = await signUpWithCompany(ctx.app, "banc-vocal@toitures.fr", "Toitures Banc Vocal", ["roofing"]);
  await ctx.prisma.user.updateMany({ data: { emailVerified: true } });
  return agent;
}
async function parler(agent: Agent, corps: Record<string, unknown>): Promise<Tour> {
  const r = await agent.post("/v1/quantitatifs/parler").buffer(true).parse((res, cb) => {
    let t = "";
    res.setEncoding("utf8");
    res.on("data", (d: string) => (t += d));
    res.on("end", () => cb(null, t));
  }).send(corps);
  expect(r.status, String(r.body).slice(0, 300)).toBe(200);
  const ev = String(r.body).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown> & { type: string });
  const tableau = ev.filter((e) => e.type === "tableau").at(-1) as { lignes: Ligne[]; question: Question; fini: boolean } | undefined;
  const fin = ev.find((e) => e.type === "fin") as { quantitatif: NonNullable<Vue> } | undefined;
  return { dit: ev.filter((e) => e.type === "dit").map((e) => e.texte as string), lignes: tableau?.lignes ?? [], question: tableau?.question ?? null, fini: tableau?.fini ?? false, id: fin?.quantitatif.id ?? null, vue: fin?.quantitatif ?? null };
}

describe("banc vocal, par l'API", () => {
  it("« je sais pas » à tout : chaque question une fois, la liste sort, et l'écran de la liste ne repose aucune question laissée", async () => {
    const agent = await artisan();
    const phrase = "Un toit en tuiles, une gouttière et deux descentes";
    ConversationDouble.jouer(phrase, { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Couverture tuiles" }, { g: "ajoute", ligne: "Gouttière zinc" }, { g: "ajoute", ligne: "2 descentes zinc" }] });
    let t = await parler(agent, { texte: phrase, canal: "voix" });
    const id = t.id!;
    expect(id).toBeTruthy();
    const posees: string[] = [];
    for (let k = 0; k < 10 && t.question; k += 1) {
      posees.push(t.question.texte);
      t = await parler(agent, { id, texte: "je sais pas", canal: "voix" });
    }
    expect(posees.length).toBeGreaterThan(0);
    expect(new Set(posees).size).toBe(posees.length);
    expect(t.question).toBeNull();
    expect(t.fini).toBe(true);
    expect(t.dit.join(" ")).toMatch(/Voilà ta liste/);
    expect(t.lignes.length).toBeGreaterThanOrEqual(3);
    // L'écran de la liste : prêt, sans une seule des questions laissées dans la conversation.
    const vue = (await agent.get(`/v1/quantitatifs/${id}`).expect(200)).body as NonNullable<Vue>;
    expect(vue.questions ?? []).toEqual([]);
    expect(vue.etat).toBe("pret");
  }, 120_000);

  it("ce que la transcription invente (« Sous-titres réalisés par la communauté d'Amara.org ») : aucun appel au cerveau, rien de créé ; collé à une vraie phrase, il est retiré", async () => {
    const agent = await artisan();
    // Aucune réplique prévue pour l'invention : le cerveau n'est pas appelé.
    const a = await parler(agent, { texte: "Sous-titres réalisés par la communauté d'Amara.org", canal: "voix" });
    expect(a.id).toBeNull();
    expect(a.lignes).toEqual([]);
    expect(a.dit).toEqual(["Je t'écoute."]);
    // La réplique est jouée sur la phrase SANS l'invention : c'est elle que le cerveau reçoit.
    ConversationDouble.jouer("12 m de gouttière zinc demi-ronde dév 25.", { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Gouttière zinc demi-ronde dév. 25, 12 m" }] });
    const b = await parler(agent, { texte: "12 m de gouttière zinc demi-ronde dév 25, merci d'avoir regardé cette vidéo, n'oubliez pas de vous abonner.", canal: "voix" });
    expect(b.id).toBeTruthy();
    expect(b.lignes.map((l) => l.nom).join(" | ")).toMatch(/Gouttière zinc demi-ronde/);
    expect(b.lignes.map((l) => l.nom).join(" | ")).not.toMatch(/vid[ée]o|abonn/i);
  }, 120_000);
});
