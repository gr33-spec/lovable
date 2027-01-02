import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext , ouvrirLesMetiers } from "./support/test-app.js";

/**
 * §47.7 (1 et 4) : une quantité calculée avec un ratio « à vérifier » sort ORANGE avec la mention « Quantité à
 * confirmer » et la règle ; « C'est bon » la passe au vert et crée une entrée de journal. Trois confirmations du même
 * ratio par trois comptes différents le passent « validé » (vert partout ensuite) ; deux confirmations par le même
 * compte ne comptent qu'une fois. L'envoi attend que tout soit vert ou gris (§47.3).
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

type Ligne = { id: string; libelle: string; quantite: number | null; a_confirmer: boolean; raison?: string };
type Q = { id: string; peut_partir: boolean; lignes: Ligne[]; questions: { id: string; texte: string; boutons: { label: string; valeur: string }[] }[] };
// §49.1 : les rails n'existent que si le devis les écrit.
const CLOISON = { lignes: [{ libelle: "Cloison 72/48 BA13 sur ossature, rails et montants, hauteur 2,50 m", quantite: "40", unite: "m²" }] };
const rails = (q: Q) => q.lignes.find((l) => /[Rr]ail/.test(l.libelle))!;

describe("§47 : la ligne « Quantité à confirmer »", () => {
  it("orange avec sa règle, « C'est bon » la passe au vert, une entrée de journal ; l'envoi attend", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "p@example.fr", "Plâtres Le Gall", ["drywall"]);
    await ouvrirLesMetiers(ctx.prisma as never);
    const q = (await agent.post("/v1/quantitatifs").send(CLOISON)).body as Q;
    expect(rails(q)).toMatchObject({ a_confirmer: true, raison: expect.stringMatching(/^Quantité à confirmer : .+/) });
    expect(rails(q).quantite).toBeGreaterThan(0);
    // Tant qu'une ligne est orange, la liste ne part pas.
    expect(q.peut_partir).toBe(false);
    const question = q.questions.find((x) => x.id === `ratio:${rails(q).id}`)!;
    expect(question.boutons).toEqual([{ label: "C'est bon", valeur: "ok" }]);
    const before = await ctx.prisma.correctionEvent.count({ where: { action: "confirm" } });
    const after = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: "ok" }] })).body as Q;
    expect(rails(after).a_confirmer).toBe(false);
    expect(await ctx.prisma.correctionEvent.count({ where: { action: "confirm" } })).toBe(before + 1);
  });

  it("trois entreprises différentes valident le ratio ; deux « C'est bon » de la même entreprise comptent une fois", async () => {
    const confirm = async (email: string, company: string, times = 1) => {
      const { agent } = await signUpWithCompany(ctx.app, email, company, ["drywall"]);
      await ouvrirLesMetiers(ctx.prisma as never);
      for (let i = 0; i < times; i++) {
        const q = (await agent.post("/v1/quantitatifs").send(CLOISON)).body as Q;
        const key = `ratio:${rails(q).id}`;
        if (q.questions.some((x) => x.id === key)) await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: key, valeur: "ok" }] });
      }
      return agent;
    };
    await confirm("a@example.fr", "Plâtres A", 2);
    const b = await confirm("b@example.fr", "Plâtres B");
    // Deux entreprises seulement (A a confirmé deux fois) : toujours orange ailleurs.
    expect(rails((await b.post("/v1/quantitatifs").send(CLOISON)).body as Q).a_confirmer).toBe(true);
    await confirm("c@example.fr", "Plâtres C");
    // Trois entreprises : validé, vert pour tout le monde, même un nouveau compte.
    const { agent } = await signUpWithCompany(ctx.app, "d@example.fr", "Plâtres D", ["drywall"]);
    await ouvrirLesMetiers(ctx.prisma as never);
    expect(rails((await agent.post("/v1/quantitatifs").send(CLOISON)).body as Q).a_confirmer).toBe(false);
  });
});

describe("§47.4 / §47.5 : un bon de commande pèse plus, mais ne valide jamais seul (réponse du fondateur, 2026-10-05)", () => {
  /** Une entreprise qui dit « C'est bon » à l'écran ; avec `commande`, elle commande ensuite la liste telle quelle. */
  const company = async (email: string, name: string, commande: boolean) => {
    const { agent } = await signUpWithCompany(ctx.app, email, name, ["drywall"]);
    await ouvrirLesMetiers(ctx.prisma as never);
    let q = (await agent.post("/v1/quantitatifs").send(CLOISON)).body as Q & { projetId: string };
    for (let i = 0; i < 12 && q.questions.length > 0; i++) {
      const question = q.questions[0]!;
      q = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
    }
    if (!commande) return;
    await agent.post(`/v1/quantitatifs/${q.id}/validation`).expect(200);
    const supplier = (await agent.post("/v1/suppliers").send({ name: "Négoce", email: `devis-${email}` })).body;
    const request = (await agent.post(`/v1/projects/${q.projetId}/price-requests`).send({ supplierIds: [supplier.id] }).expect(201)).body;
    await agent.post(`/v1/price-requests/${request.id}/order`).send({ supplierId: supplier.id, outcome: "as_is" }).expect(200);
  };
  const orangeForNewcomer = async (email: string) => {
    const { agent } = await signUpWithCompany(ctx.app, email, `Nouveau ${email}`, ["drywall"]);
    await ouvrirLesMetiers(ctx.prisma as never);
    return rails((await agent.post("/v1/quantitatifs").send(CLOISON)).body as Q).a_confirmer;
  };

  it("un bon de commande d'une seule entreprise ne valide pas ; plus une confirmation d'une autre entreprise, si", async () => {
    await company("a@example.fr", "Plâtres A", true);
    expect(await ctx.prisma.ruleConfirmation.count({ where: { source: "order" } })).toBeGreaterThan(0);
    expect(await orangeForNewcomer("x@example.fr")).toBe(true);
    await company("b@example.fr", "Plâtres B", false);
    expect(await orangeForNewcomer("y@example.fr")).toBe(false);
  });

  it("deux bons de commande de deux entreprises différentes valident", async () => {
    await company("a@example.fr", "Plâtres A", true);
    await company("b@example.fr", "Plâtres B", true);
    expect(await orangeForNewcomer("y@example.fr")).toBe(false);
  });
});
