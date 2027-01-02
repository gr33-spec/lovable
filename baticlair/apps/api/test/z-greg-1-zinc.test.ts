import { afterEach, describe, expect, it } from "vitest";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { dicterLigneParLigne } from "./support/parler.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * Z-GREG-1 PAR L'API (Greg, 12 décembre 2026, dictée zinc réelle sur iPhone). Les mots mal entendus
 * (« slow » = solin) sont gardés par le domaine (`z-greg-1`) ; ici, le chantier naît par la conversation, se calcule et part : jamais « Chantier Aucun », jamais « à façonner » dans le PDF ni l'e-mail du négoce. L'IA est jouée par son
 * double (zéro appel).
 */
let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.app.close();
  ctx = null;
});
async function artisan(): Promise<Agent> {
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
  return (await signUpWithCompany(ctx.app, "zinc@toitures.fr", "Toitures Zinc", ["roofing"])).agent;
}
type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };

/** La dictée de Greg, un article par ligne, comme le cerveau la range. */
const IA = `Couverture zinc, longueur 17 m, rampant 5,50 m
Solin zinc 4 m
Gouttière pendante zinc dév. 25 sur bandeau 13 m, crochets tous les 50 cm
1 descente zinc 3 m avec jambon, sans coude
Sortie de toit Ø 125 que je façonne
Habillage bandeau zinc dév. 25, 17 m
Habillage de rive zinc dév. 25, 1 rive 5,50 m
Bande porte-solin zinc 10 m`;

describe("le chantier zinc de bout en bout", () => {
  it("sans commune : jamais « Aucun » ; le chantier prend le nom de son contenu ; rien de « façonn » chez le négoce", async () => {
    const agent = await artisan();
    const res = await dicterLigneParLigne(agent, IA);
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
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
  it("ni « Surface du toit ? » ni pliage redemandés ; 4 gouttières, 27 crochets, 5 feuilles", async () => {
    const agent = await artisan();
    const res = await dicterLigneParLigne(agent, IA);
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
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
