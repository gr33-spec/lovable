import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LE QUANTITATIF À LA VOIX, PAR L'API (Greg, 28 novembre 2026). « Décris ton chantier » : le texte dicté part au serveur,
 * qui le remet au propre et le range en lignes par le code ; le quantitatif s'ouvre sur les QUESTIONS (comme un devis), puis
 * le calcul, les suggestions et la liste. Jamais des m² envoyés tels quels, jamais une caractéristique inventée, aucun
 * appel IA. La phrase exacte de Greg, de bout en bout.
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };
type Ecran = { phase: string; questions: Q[]; lignes: { libelle: string; quantite: string | null; texte?: string | null }[] };
const PHRASE = "je dois environ 50 m² d'ardoise 32x22, j'ai une gouttière bandeau avec les crochets, gouttière bandeau de 25, et je dois prévoir également deux châtia";

describe("« Décris ton chantier » passe par le moteur", () => {
  it("la phrase de Greg : questions d'abord, puis la liste en unités de vente (aucun m²), chatières comprises", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "voix@example.fr", "BATI INVEST");
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: PHRASE, reference: "À la voix" });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const id = res.body.id as string;
    let e = res.body as Ecran;
    expect(e.phase).toBe("questions");
    const posees: string[] = [];
    for (let i = 0; i < 12 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      posees.push(q.texte);
      // Le couvreur choisit (Greg, 30 novembre 2026) : ses crochets de 11 cm, un crochet de gouttière tous les 40 cm.
      const valeur = q.id === QUESTION_EXPOSITION ? "3" : /longueur_crochet/.test(q.id) ? "11" : /espacement_crochets/.test(q.id) ? "0.4" : /longueur de goutti/i.test(q.texte) ? "12" : q.boutons?.[0]?.valeur ?? null;
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur, ...(/longueur/i.test(q.texte) ? { unite: "m" } : {}) }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
      e = r.body as Ecran;
    }
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, 4 questions au plus) : « agrafe ou pointe ? » et l'exposition ne se demandent plus
    // (à agrafe avec 1 à pointe sur 5, site exposé : valeurs par défaut, ⓘ) ; la commune se demande avant l'envoi s'il le faut.
    expect(posees.join(" | ")).not.toMatch(/agrafe ou à pointe/);
    expect(posees.length).toBeLessThanOrEqual(4);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : ni la taille des crochets d'ardoise ni l'espacement des crochets de gouttière ne se
    // demandent (valeurs de la région, ⓘ) ; le lieu se demande une fois, il règle le recouvrement du NF DTU 40.11. Avant (30 novembre) :
    // « Tes crochets d'ardoise font quelle taille ? », « 50 ou 40 cm ? », et la zone seulement sur « Je ne sais pas ».
    expect(posees.filter((t) => /Exposition du chantier|Ton chantier est où|Commune du chantier/.test(t)).length).toBeLessThanOrEqual(1);
    expect(posees.join(" | ")).not.toMatch(/Tes crochets d'ardoise font quelle taille/);
    expect(posees.join(" | ")).not.toMatch(/tous les 40 cm/);
    expect(posees.join(" | ")).toMatch(/Longueur de gouttière/);
    expect(posees.join(" | ")).not.toMatch(/Gouttière de 25, de 28|bandeau\) \?/);
    const fin = await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] });
    expect(fin.status).toBe(200);
    const liste = ((fin.body as Ecran).lignes ?? []).map((l) => `${l.libelle} = ${l.texte ?? l.quantite}`);
    const texte = liste.join(" | ");
    expect(texte).toMatch(/Ardoises naturelles .*32×22 = [\d  ]+ pièces/);
    expect(texte).toMatch(/Crochets d'ardoise inox à agrafe standard, longueur \d+ cm/);
    // Faux couvreur G2-r21 : le modèle de la gouttière se demande (la dictée ne le dit pas), et le négoce le lit.
    expect(posees.join(" | ")).toMatch(/Ta gouttière : zinc demi-ronde, zinc nantaise, zinc havraise ou PVC \?/);
    expect(texte).toMatch(/Gouttière zinc demi-ronde dév\. 25 = 4 longueurs de 4 m/);
    // Un tous les 50 cm (défaut de la région) : 12 m ÷ 0,5 + 1 = 25 (avant : 40 cm choisi, 31).
    expect(texte).toMatch(/Crochets de gouttière bandeau dév\. 25 = 25 pièces/);
    expect(texte).toMatch(/Chatières = 2 pièces/);
    expect(texte).not.toMatch(/m²/);
    // Le relevé du test, pour le compte rendu (aucune donnée de personne).
    (await import("node:fs")).writeFileSync(process.env.LISTE_VOIX ?? "/dev/null", `QUESTIONS\n${posees.join("\n")}\n\nLISTE\n${liste.join("\n")}\n`);
  }, 120_000);

  it("une dictée vide de tout article ne fait jamais une liste", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "voix2@example.fr", "BATI INVEST");
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: "bonjour" });
    expect(res.status).toBe(400);
  });
});
