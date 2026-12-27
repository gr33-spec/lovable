import { afterEach, describe, expect, it } from "vitest";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * Z-GREG-1 PAR L'API (Greg, 12 décembre 2026, dictée zinc réelle sur iPhone). La dictée est d'abord remise au propre par l'IA
 * (« slow » = solin, « sauvetage » = faîtage), relue par le code, montrée sous « Ce que j'ai compris » ; puis le chantier se
 * calcule et part : jamais « Chantier Aucun », jamais « à façonner » dans le PDF ni l'e-mail du négoce. L'IA est jouée par son
 * double (zéro appel).
 */
let ctx: TestContext | null = null;
const avant = { ASSISTANT_IA: process.env.ASSISTANT_IA };
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
async function artisan(ia: "on" | "off"): Promise<Agent> {
  process.env.ASSISTANT_IA = ia;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, `zinc-${ia}@toitures.fr`, "Toitures Zinc", ["roofing"])).agent;
}
const BRUT =
  "J'ai un chantier en zinc j'ai environ une longueur de 17 m avec un rampant de 5,50 m j'ai un petit morceau de slow qui fait environ 4 m le reste c'est de la gouttière pane de 25 sur bandeau crochet tous les 50 cm";
const PROPRE =
  "couverture zinc joint debout un pan longueur 17 m rampant 5,50 m, solin zinc 4 m, gouttière pendante zinc dév. 25 sur bandeau 13 m avec crochets tous les 50 cm, 1 descente zinc 3 m avec jambon sans coude, sortie de toit zinc Ø 125 que je façonne, habillage bandeau zinc dév. 25 17 m, rive zinc dév. 25 5,50 m, bande porte-solin zinc 10 m";
type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };

describe("« Ce que j'ai compris » : la remise au propre par l'IA", () => {
  it("l'IA allumée corrige les mots entendus (slow → solin, pane → pendante) ; le code garde les nombres", async () => {
    const agent = await artisan("on");
    const r = await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: BRUT }).expect(200);
    expect(r.body.parLIa).toBe(true);
    expect(r.body.versLeMoteur).toBe(true);
    expect(r.body.texte).toMatch(/solin/);
    expect(r.body.texte).toMatch(/pendante/);
    expect(r.body.texte).not.toMatch(/\bslow\b|\bpane\b/);
  });
  it("un nombre inventé par l'IA est refusé : le code seul répond", async () => {
    const agent = await artisan("on");
    const r = await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: `${BRUT} invente` }).expect(200);
    expect(r.body.parLIa).toBe(false);
    expect(r.body.texte).not.toMatch(/99 m/);
  });
  it("éteinte : le code seul, comme avant", async () => {
    const agent = await artisan("off");
    const r = await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: BRUT }).expect(200);
    expect(r.body.parLIa).toBe(false);
  });
});

describe("le chantier zinc de bout en bout", () => {
  it("sans commune : jamais « Aucun » ; le chantier prend le nom de son contenu ; rien de « façonn » chez le négoce", async () => {
    const agent = await artisan("off");
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: PROPRE, propre: true });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const id = res.body.id as string;
    const projetId = res.body.projetId as string;
    let e = res.body as { questions: Q[] };
    const posees: string[] = [];
    for (let i = 0; i < 15 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      posees.push(`${q.id} · ${q.texte}`);
      const valeur = q.id === QUESTION_EXPOSITION ? "2" : /chantier:commune/.test(q.id) ? "Aucun" : /developpe/.test(q.id) ? "250" : (q.boutons?.[0]?.valeur ?? null);
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
      e = r.body as { questions: Q[] };
    }
    expect(posees.join(" | ")).not.toMatch(/faconnage@pieces-pliees/);
    const calcul = (await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] }).expect(200)).body as { questions?: Q[] };
    // « crochets tous les 50 cm » dit : l'espacement n'est jamais redemandé, ni avant ni après le calcul.
    expect((calcul.questions ?? []).map((q) => q.texte).join(" | ")).not.toMatch(/espacement|crochets/i);
    await agent.get(`/v1/quantitatifs/${id}?ecran=1`).expect(200);
    const projet = await ctx!.prisma.project.findUnique({ where: { id: projetId }, select: { name: true } });
    expect(projet?.name).not.toMatch(/Aucun/i);
    expect(projet?.name).toMatch(/zinc/i);
    const apercu = (await agent.post(`/v1/projects/${projetId}/price-requests/preview`).send({}).expect(200)).body as { subject: string; mail: string; document: unknown };
    const tout = `${apercu.subject} ${apercu.mail} ${JSON.stringify(apercu.document)}`;
    expect(tout).not.toMatch(/fa[çc]onn/i);
    expect(tout).not.toMatch(/Aucun/);
    expect(tout).toMatch(/Feuilles zinc/);
    expect(tout).toMatch(/Gouttière zinc demi-ronde dév\. 25/);
    expect(tout).not.toMatch(/Ø ?125.{0,30}(descente|naissance)|(descente|naissance).{0,30}Ø ?125/i);
  });
});

describe("le texte réel de l'IA (rejeu du 12 décembre 2026) : une ligne = un article, la liste attendue", () => {
  const IA = `Couverture zinc, longueur 17 m, rampant 5,50 m
Solin zinc 4 m
Gouttière pendante zinc dév. 25 sur bandeau 13 m, crochets tous les 50 cm
1 descente zinc 3 m avec jambon, sans coude
Sortie de toit Ø 125 que je façonne
Habillage bandeau zinc dév. 25, 17 m
Habillage de rive zinc dév. 25, 1 rive 5,50 m
Bande porte-solin zinc 10 m`;
  it("ni « Surface du toit ? » ni pliage redemandés ; 4 gouttières, 27 crochets, 5 feuilles", async () => {
    const agent = await artisan("off");
    const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: IA, propre: true });
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
    const id = res.body.id as string;
    let e = res.body as { questions: Q[] };
    const posees: string[] = [];
    for (let i = 0; i < 15 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      posees.push(`${q.id} · ${q.texte}`);
      const valeur = q.id === QUESTION_EXPOSITION ? "2" : /chantier:commune/.test(q.id) ? "Lannion" : /developpe/.test(q.id) ? "250" : /epaisseur/.test(q.id) ? "0.65" : (q.boutons?.[0]?.valeur ?? null);
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
      e = r.body as { questions: Q[] };
    }
    expect(posees.join(" | ")).not.toMatch(/param:surface|faconnage@pieces-pliees/);
    const fin = (await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] }).expect(200)).body as { lignes?: { libelle: string; texte: string }[] };
    const vue = (await agent.get(`/v1/quantitatifs/${id}?ecran=1`).expect(200)).body as { lignes: { libelle: string; texte: string }[] };
    const lignes = (vue.lignes ?? fin.lignes ?? []).map((l) => `${l.libelle} · ${l.texte}`);
    expect(lignes.join("\n"), posees.join("\n")).toMatch(/Gouttière zinc demi-ronde dév\. 25 · 4/);
    expect(lignes.join("\n")).toMatch(/Crochets de gouttière bandeau dév\. 25 · 27/);
    expect(lignes.find((l) => /^Feuilles/.test(l)), lignes.join("\n")).toMatch(/· 5/); // développé des bandes : 33 cm par défaut, plus demandé (13 décembre 2026, soir) ; porte-solin 10 cm des catalogues (27 décembre 2026 ; avant 33 : 6)
  });
});
