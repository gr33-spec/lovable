import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { dicter, repondreATout } from "./support/parler.js";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";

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
    // Ce que le cerveau tire de la phrase (ses gestes) ; le code et le moteur font le reste.
    ConversationDouble.jouer(PHRASE, { dit: "Ok, je monte ça.", gestes: [{ g: "ajoute", ligne: "Ardoises 32x22, 50 m²" }, { g: "ajoute", ligne: "Gouttière bandeau dév. 25" }, { g: "ajoute", ligne: "Crochets de gouttière bandeau" }, { g: "ajoute", ligne: "Chatières, 2 pièces" }] });
    const res = await dicter(agent, PHRASE);
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
    expect((res.body as Ecran).phase).toBe("questions");
    const fin = await repondreATout(agent, res, (q) => (q.cle === "oublis" ? "rien" : /mètres de goutti/i.test(q.texte) ? "12" : (q.boutons[0]?.valeur ?? null)));
    const posees = fin.posees;
    // Quatre questions au plus (Greg, 13 décembre 2026) ; ni « agrafe ou pointe ? », ni la taille des crochets, ni leur
    // espacement, ni l'exposition, ni la qualité de l'ardoise : valeurs par défaut, ⓘ (Greg, 27 décembre 2026).
    expect(posees.length).toBeLessThanOrEqual(4);
    expect(posees.join(" | ")).not.toMatch(/agrafe ou à pointe|crochets d'ardoise font quelle taille|tous les 40 cm|[Ee]xposition|où/);
    expect(posees.join(" | ")).toMatch(/mètres de gouttière/);
    expect(posees.join(" | ")).not.toMatch(/Gouttière de 25, de 28|bandeau\) \?/);
    expect(fin.fini).toBe(true);
    const liste = ((fin.body as Ecran).lignes ?? []).map((l) => `${l.libelle} = ${l.texte ?? l.quantite}`);
    const texte = liste.join(" | ");
    expect(texte).toMatch(/Ardoises naturelles .*32×22 = [\d  ]+ pièces/);
    expect(texte).toMatch(/Crochets d'ardoise inox à agrafe standard, longueur \d+ cm/);
    // Faux couvreur G2-r21 : le modèle de la gouttière se demande (la dictée ne le dit pas), et le négoce le lit.
    expect(posees.join(" | ")).toMatch(/[Mm]odèle.*gouttière|[Gg]outtière : zinc/);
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
    const res = await dicter(agent, "bonjour");
    expect(res.status).toBe(200);
    // Aucun chantier ne naît d'un bonjour.
    expect(res.body.id).toBeUndefined();
    expect(await ctx.prisma.quantitatif.count()).toBe(0);
  });
});
