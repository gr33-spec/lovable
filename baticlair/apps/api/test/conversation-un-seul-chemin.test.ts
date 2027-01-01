import { afterEach, describe, expect, it } from "vitest";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * LA CONVERSATION DU QUANTITATIF, PAR L'API (Greg, 27 décembre 2026) : un seul chemin (`POST /v1/quantitatifs/parler`) pour la
 * voix, le clavier et les boutons ; le tableau suit ; chaque question une fois ; « sors-moi la liste » sort la liste. Aucun appel IA.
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

type Ligne = { id: string; nom: string; quantite: string | null; etat: string; manque: string | null; infos: { texte: string }[] };
type Question = { cle: string; texte: string; boutons: { label: string; valeur: string }[] } | null;
type Tour = { dit: string[]; lignes: Ligne[]; question: Question; fini: boolean; id: string | null; vue: { phase?: string; conversation?: { question: Question; tableau: Ligne[] } } | null; erreur: string | null };

async function artisan(ia: "on" | "off" = "on"): Promise<Agent> {
  process.env.ASSISTANT_IA = ia;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  const { agent } = await signUpWithCompany(ctx.app, "conversation@toitures.fr", "Toitures Conversation", ["roofing"]);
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
  if (process.env.VOIR) console.log(corps.texte, "→", ev.filter((e) => e.type !== "fin").map((e) => (e.type === "tableau" ? JSON.stringify({ q: (e as { question?: { cle: string } }).question?.cle, l: (e.lignes as Ligne[]).map((l) => [l.nom, l.quantite, l.manque]) }) : `${e.type}:${String(e.texte ?? e.phrase)}`)).join("\n   "));
  const tableau = ev.filter((e) => e.type === "tableau").at(-1) as { lignes: Ligne[]; question: Question; fini: boolean } | undefined;
  const fin = ev.find((e) => e.type === "fin") as { quantitatif: Tour["vue"] & { id: string } } | undefined;
  return { dit: ev.filter((e) => e.type === "dit").map((e) => e.texte as string), lignes: tableau?.lignes ?? [], question: tableau?.question ?? null, fini: tableau?.fini ?? false, id: fin?.quantitatif.id ?? null, vue: fin?.quantitatif ?? null, erreur: (ev.find((e) => e.type === "erreur")?.phrase as string | undefined) ?? null };
}
const ligne = (t: Tour, re: RegExp) => t.lignes.find((l) => re.test(l.nom));

describe("la conversation, un seul chemin", () => {
  it("le débutant (Greg, 1er janvier 2027) : « je dois refaire un toit » a des réponses toutes prêtes ; un toucher ouvre le chantier", async () => {
    const agent = await artisan();
    ConversationDouble.jouer("Je dois refaire un toit de 80 m²", { dit: "Ok, on y va.", gestes: [] });
    const a = await parler(agent, { texte: "Je dois refaire un toit de 80 m²" });
    expect(a.id).toBeNull();
    expect(a.question?.boutons.map((b) => b.label)).toEqual(["Ardoise", "Tuile", "Zinc", "Bac acier", "Autre"]);
    const fil = [{ de: "artisan", texte: "Je dois refaire un toit de 80 m²" }, { de: "mobiiz", texte: a.dit.join(" ") }];
    // Le zinc demande lequel ; rien n'est encore créé.
    const z = await parler(agent, { texte: "Zinc", touche: { cle: a.question!.cle, valeur: "zinc" }, fil });
    expect(z.question?.boutons.map((b) => b.label)).toEqual(["Joint debout", "À tasseaux"]);
    expect(z.id).toBeNull();
    const b = await parler(agent, { texte: "Ardoise", touche: { cle: a.question!.cle, valeur: "toit_ardoise" }, fil });
    expect(b.id).toBeTruthy();
    expect(ligne(b, /^Ardoises/)).toBeTruthy();
    expect(b.question?.texte).not.toMatch(/en quoi|surface/i);
    // « Je sais pas » : jamais reposée.
    const c = await parler(agent, { texte: "je sais pas", fil });
    expect(c.question).toBeNull();
    expect(c.dit.join(" ")).not.toMatch(/en quoi/);
  }, 60_000);

  it("bavardage : aucun chantier n'est créé ; un chantier dit : il naît, son tableau se remplit", async () => {
    const agent = await artisan();
    ConversationDouble.jouer("Bonjour, tu m'entends ?", { dit: "Oui, je t'entends.", gestes: [] });
    const a = await parler(agent, { texte: "Bonjour, tu m'entends ?", canal: "voix" });
    expect(a.id).toBeNull();
    expect(a.dit.length).toBeGreaterThan(0);

    ConversationDouble.jouer("J'ai un toit en HP10, deux pans, rampant 6, 60 m² par côté et une gouttière.", {
      dit: "Ok, je monte ça.",
      gestes: [
        { g: "ajoute", ligne: "Tuiles HP10, 120 m²" },
        { g: "donnee", cle: "param:nb_pans", valeur: "2" },
        { g: "donnee", cle: "param:longueur_rampant", valeur: "6" },
        { g: "ajoute", ligne: "Gouttière" },
      ],
    });
    const b = await parler(agent, { texte: "J'ai un toit en HP10, deux pans, rampant 6, 60 m² par côté et une gouttière.", canal: "voix", fil: [{ de: "artisan", texte: "Bonjour, tu m'entends ?" }, { de: "mobiiz", texte: a.dit.join(" ") }] });
    expect(b.id).toBeTruthy();
    expect(ligne(b, /^Tuiles HP10/)!.quantite).toMatch(/1.386/);
    expect(b.dit.join(" ")).not.toMatch(/\bvent\b|exposition|pente/i);

    // « Sors-moi la liste » : plus aucune question, la liste sort, rien de dit n'est perdu.
    const c = await parler(agent, { id: b.id, texte: "je m'en fous, sors-moi la liste", canal: "voix" });
    expect(c.question).toBeNull();
    expect(c.fini).toBe(true);
    expect(ligne(c, /^Tuiles HP10/)!.quantite).toMatch(/1.386/);
    expect(ligne(c, /outti/i)).toBeTruthy();
    expect(c.vue!.phase).toBe("resultat");

    // La liste sortie, on parle encore : elle change sans repasser par des questions.
    ConversationDouble.jouer("Mets 2 Velux MK04", { dit: "C'est fait.", gestes: [{ g: "ajoute", ligne: "Velux MK04, 2 pièces" }] });
    const d = await parler(agent, { id: b.id, texte: "Mets 2 Velux MK04", canal: "texte" });
    expect(ligne(d, /MK04/)).toBeTruthy();
    expect(d.vue!.phase).toBe("resultat");
    const relu = await agent.get(`/v1/quantitatifs/${b.id}/discussion`);
    expect(JSON.stringify(relu.body)).toContain("tu m'entends");
  }, 60_000);

  it("« je sais pas » à tout : chaque question une seule fois, puis la liste", async () => {
    const agent = await artisan();
    ConversationDouble.jouer("80 m² d'ardoise à Paimpol et 12 m de gouttière zinc", { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Ardoises naturelles, 80 m²" }, { g: "ajoute", ligne: "Gouttière zinc, 12 m" }, { g: "donnee", cle: "chantier:commune", valeur: "Paimpol" }] });
    let t = await parler(agent, { texte: "80 m² d'ardoise à Paimpol et 12 m de gouttière zinc", canal: "texte" });
    const posees: string[] = [];
    for (let i = 0; i < 12 && t.question; i++) {
      expect(posees, t.question.texte).not.toContain(t.question.cle);
      posees.push(t.question.cle);
      t = await parler(agent, { id: t.id, texte: "je sais pas", canal: "voix" });
    }
    expect(t.fini).toBe(true);
    expect(posees.length).toBeLessThanOrEqual(6);
    expect(t.lignes.length).toBeGreaterThanOrEqual(2);
    expect(t.vue!.phase).toBe("resultat");
  }, 60_000);

  it("les oublis acceptés sont dans le tableau, avec leur quantité, et Mobiiz le dit en une phrase", async () => {
    const agent = await artisan();
    ConversationDouble.jouer("12 m de gouttière zinc demi-ronde dév 25 et une descente de 80 de 3 m", { dit: "Ok.", gestes: [{ g: "ajoute", ligne: "Gouttière zinc demi-ronde dév. 25, 12 m" }, { g: "ajoute", ligne: "1 descente zinc Ø 80 de 3 m" }] });
    let t = await parler(agent, { texte: "12 m de gouttière zinc demi-ronde dév 25 et une descente de 80 de 3 m", canal: "voix" });
    for (let i = 0; i < 8 && t.question && t.question.cle !== "oublis"; i++) t = await parler(agent, { id: t.id, texte: t.question.boutons[0]!.label, canal: "voix", touche: { cle: t.question.cle, valeur: t.question.boutons[0]!.valeur } });
    expect(t.question?.cle).toBe("oublis");
    const avantOui = t.lignes.length;
    const oui = await parler(agent, { id: t.id, texte: "vas-y", canal: "voix" });
    expect(oui.lignes.length).toBeGreaterThan(avantOui);
    expect(oui.dit.join(" ")).toMatch(/C'est ajouté/);
    expect(ligne(oui, /naissance/i)?.quantite, JSON.stringify(oui.lignes.map((l) => [l.nom, l.quantite]))).toBeTruthy();
    expect(oui.fini).toBe(true);
  }, 60_000);

  it("l'IA indisponible se dit avant, rien ne bouge", async () => {
    const agent = await artisan("off");
    const t = await parler(agent, { texte: "80 m² d'ardoise à Paimpol", canal: "texte" });
    expect(t.erreur).toBeTruthy();
    expect(t.id).toBeNull();
  }, 60_000);
});
