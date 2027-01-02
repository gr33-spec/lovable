import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { dire } from "./support/parler.js";

/**
 * B1 (recette artisan du 1er janvier 2027, BLOQUANT) : une liste tirée d'un devis PDF ne partait pas chez les négoces. Le chemin
 * du testeur : le devis déposé, « Oui, ajoute tout » aux oublis (naissances, tuyaux et colliers de descente), un message à côté à
 * « Combien de descentes ? », « je sais pas » à la hauteur, puis « Demander les prix » : 400 `validation_failed`, « Decisions
 * remain », compte 0, et l'écran disait « Un champ n'est pas correctement rempli ».
 *
 * La règle : Mobiiz ne bloque jamais. La question restée sans réponse laisse ses lignes « à préciser » (visibles dans la liste,
 * sans quantité) et le reste part.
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

type Rangee = { key: string; status: string; itemKey?: string; reason?: string };
type Article = { key: string; label: string; quantity: string | null };

describe("B1 : une question sans réponse ne bloque jamais l'envoi", () => {
  it("le devis PDF, les oublis acceptés, « Combien de descentes ? » sans réponse : la liste se valide et part", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "b1@example.fr", "BATI INVEST");
    const projet = (await agent.post("/v1/projects").send({ name: "Devis", address: "3 rue du Port, 22300 Lannion" }).expect(201)).body.id as string;
    const doc = await agent
      .post(`/v1/projects/${projet}/documents`)
      .field("purpose", "client_quote")
      .attach("file", readFileSync("../web/e2e/fixtures/devis-client-couvreur.pdf"), { filename: "devis.pdf", contentType: "application/pdf" });
    const cree = await agent.post("/v1/quantitatifs?ecran=1").send({ documentId: doc.body.id });
    expect([200, 201, 202]).toContain(cree.status);
    const id = cree.body.id as string;

    // Les oublis proposés, puis acceptés : les descentes n'ont pas leur nombre.
    const propose = await dire(agent, id, "Tu vois des oublis ?");
    const oublis = propose.question?.cle === "oublis" ? propose : await dire(agent, id, "Oui");
    expect(oublis.question?.cle, JSON.stringify(oublis.dit)).toBe("oublis");
    const ajoute = await dire(agent, id, "Oui, ajoute tout");
    expect(ajoute.question?.texte).toBe("Combien de descentes ?");
    // Un message à côté, puis « je sais pas » : la question du nombre de descentes reste sans réponse.
    await dire(agent, id, "la météo de demain ?");
    const fin = await dire(agent, id, "je sais pas");
    expect(fin.fini).toBe(true);

    // Les lignes qui attendent cette réponse se VOIENT dans la liste, « à préciser », sans quantité (avant : dans aucune ligne).
    const avant = (await agent.get(`/v1/projects/${projet}/takeoff`).expect(200)).body.takeoff;
    const articles = avant.purchase.toBuy as Article[];
    const rangees = (avant.purchase.screen.groups as { rows: Rangee[] }[]).flatMap((g) => g.rows);
    const sansQuantite = articles.filter((a) => a.key.startsWith("oubli:") && a.quantity === null);
    expect(sansQuantite.map((a) => a.label)).toEqual(expect.arrayContaining(["Naissances", "Tuyaux de descente", "Colliers de descente"]));
    for (const a of sansQuantite) {
      const r = rangees.find((x) => x.itemKey === a.key);
      expect(r, `« ${a.label} » a sa ligne dans la liste`).toBeDefined();
      expect(r!.status).toBe("check");
      expect(r!.reason).toBe("À préciser avec ton négoce");
    }
    // Le reste est prêt.
    expect(rangees.filter((r) => r.status === "ok").length).toBeGreaterThanOrEqual(6);

    // « Demander les prix » : plus de refus (avant : 400 « Decisions remain », compte 0).
    const valide = await agent.post(`/v1/quantitatifs/${id}/validation?ecran=1`);
    expect(valide.status, JSON.stringify(valide.body).slice(0, 300)).toBe(200);
    expect(JSON.stringify(valide.body)).not.toMatch(/decisions_remaining|validation_failed/);

    // « Envoyer sans » : ce qui est prêt part comme une partie ; les points non réglés ne partent pas.
    const negoce = (await agent.post("/v1/suppliers").send({ name: "Négoce test", email: "negoce-b1@example.fr" }).expect(201)).body.id as string;
    const prets = rangees.filter((r) => r.status === "ok" && r.itemKey).map((r) => r.itemKey!);
    const envoi = await agent.post(`/v1/projects/${projet}/price-requests`).send({ supplierIds: [negoce], articles: prets });
    expect(envoi.status, JSON.stringify(envoi.body).slice(0, 300)).toBe(201);
    const parties = (envoi.body.lines as { designation: string; quantity: string | null }[]).map((l) => l.designation);
    expect(parties.join(" | ")).toMatch(/Tuile romane canal/);
    expect(parties.join(" | ")).not.toMatch(/Naissances|Tuyaux de descente|Colliers de descente/);
    for (const l of envoi.body.lines as { quantity: string | null; basis?: string }[]) if (l.basis !== "work") expect(l.quantity).not.toBeNull();

    // « PRÉCISER » SUR UNE DE CES LIGNES (point resté ouvert le 1er janvier) : la quantité dite s'enregistre, la ligne est réglée.
    const naissances = sansQuantite.find((a) => a.label === "Naissances")!;
    await agent.post(`/v1/quantitatifs/${id}/corrections?ecran=1`).send({ action: "fixer_quantite", id: naissances.key, quantite: "3", unite: "pièces" }).expect((r) => expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300));
    const apres = (await agent.get(`/v1/projects/${projet}/takeoff`).expect(200)).body.takeoff;
    expect((apres.purchase.toBuy as Article[]).find((a) => a.key === naissances.key)?.quantity).toMatch(/^3 /);
    const reglee = (apres.purchase.screen.groups as { rows: Rangee[] }[]).flatMap((g) => g.rows).find((r) => r.itemKey === naissances.key);
    expect(reglee?.status).toBe("ok");
  });
});
