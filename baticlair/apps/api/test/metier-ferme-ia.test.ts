import { PHRASE_IA_METIER_BIENTOT } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * ARTISAN D'UN MÉTIER PAS ENCORE OUVERT (Greg, 11 décembre 2026, complément) : il garde la liste saisie à la main, l'envoi aux
 * négoces (son propre fournisseur ajouté par e-mail compris) et Mon site. Seul le quantitatif avec l'IA (devis, photo, voix)
 * est réservé aux couvreurs au lancement : refusé AVANT tout appel, avec « Ton métier arrive bientôt ». Un métier que l'admin
 * a ouvert dans le département retrouve l'IA.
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

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
const DICTEE = "je dois environ 50 m² d'ardoise 32x22 avec une gouttière de 12 m";

async function plombier(email = "plombier@example.fr") {
  const s = await signUpWithCompany(ctx.app, email, "Plomberie Martin", ["plumbing"]);
  await ctx.prisma.company.updateMany({ where: { trades: { has: "plumbing" } }, data: { departement: "22" } });
  return s;
}

describe("métier pas encore ouvert : l'IA réservée aux couvreurs, le reste ouvert", () => {
  it("devis, photo et voix refusés avec « Ton métier arrive bientôt », rien n'est lu ni créé", async () => {
    const { agent } = await plombier();
    const avant = await ctx.prisma.project.count();
    const voix = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee: DICTEE });
    expect(voix.status).toBe(403);
    expect(voix.body.error.details.reason).toBe("metier_bientot");
    expect(JSON.stringify(voix.body)).toContain(PHRASE_IA_METIER_BIENTOT);
    expect((await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: DICTEE })).status).toBe(403);
    expect((await agent.post("/v1/quantitatifs").attach("file", PDF, { filename: "devis.pdf", contentType: "application/pdf" })).status).toBe(403);
    expect((await agent.post("/v1/assistant/photo").attach("file", JPEG, { filename: "liste.jpg", contentType: "image/jpeg" })).status).toBe(403);
    expect(await ctx.prisma.project.count()).toBe(avant);
  });

  it("la liste à la main, son propre fournisseur par e-mail et Mon site restent ouverts", async () => {
    const { agent } = await plombier();
    const q = await agent.post("/v1/quantitatifs").send({ reference: "Salle de bains", lignes: [{ libelle: "Tube cuivre 14/16", quantite: "10", unite: "m" }] });
    // La liste écrite n'est jamais refusée pour le métier. (Ce que le moteur en garde pour un métier autre que la couverture
    // est l'affaire du quantitatif : noté dans banc-quantitatif/A-INTEGRER.md, 11 décembre 2026.)
    expect(q.status, JSON.stringify(q.body).slice(0, 300)).toBe(201);
    expect(JSON.stringify(q.body)).not.toContain("metier_bientot");
    // Son propre fournisseur, par e-mail ; et Mon site.
    const fournisseur = await agent.post("/v1/suppliers").send({ name: "Mon fournisseur", email: "devis@mon-fournisseur.example" });
    expect(fournisseur.status).toBe(201);
    expect((await agent.get("/v1/ma-page")).status).toBe(200);
  });

  it("LISTE À LA MAIN D'UN PLOMBIER (Greg, 11 décembre 2026) : 3 articles passent tels qu'écrits et partent au fournisseur ajouté par e-mail", async () => {
    const { agent } = await plombier();
    const lignes = [
      { libelle: "Tube cuivre 14/16", quantite: "10", unite: "m" },
      { libelle: "Robinet mitigeur lavabo", quantite: "2", unite: "u" },
      { libelle: "Raccord laiton 15/21", quantite: "12", unite: "u" },
    ];
    const q = (await agent.post("/v1/quantitatifs").send({ reference: "Salle de bains", lignes })).body;
    let vue = (await agent.get(`/v1/quantitatifs/${q.id}`)).body;
    for (let i = 0; i < 10 && vue.questions.length > 0; i++) {
      const question = vue.questions[0];
      vue = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
    }
    // Telles qu'écrites : les mots, la quantité, l'unité ; aucun calcul de couvreur.
    const sortie = (vue.lignes as { libelle: string; quantite: number | string; unite: string }[]).map((l) => `${l.libelle} · ${l.quantite} ${l.unite}`);
    expect(sortie, JSON.stringify(vue.lignes)).toEqual(["Tube cuivre 14/16 · 10 ml", "Robinet mitigeur lavabo · 2 pièces", "Raccord laiton 15/21 · 12 pièces"]);
    const valide = await agent.post(`/v1/quantitatifs/${q.id}/validation`);
    expect(valide.status, JSON.stringify(valide.body).slice(0, 300)).toBe(200);
    const fournisseur = (await agent.post("/v1/suppliers").send({ name: "Mon fournisseur", email: "devis@mon-fournisseur.example" })).body;
    const envoi = await agent.post(`/v1/projects/${q.projetId}/price-requests`).send({ supplierIds: [fournisseur.id] });
    expect(envoi.status, JSON.stringify(envoi.body).slice(0, 300)).toBe(201);
  });

  it("un couvreur garde l'IA ; un métier ouvert par l'admin dans son département la retrouve", async () => {
    const couvreur = await signUpWithCompany(ctx.app, "couvreur@example.fr", "Toitures Martin");
    expect((await couvreur.agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: DICTEE })).status).toBe(200);
    const { agent } = await plombier();
    expect((await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: DICTEE })).status).toBe(403);
    await ctx.prisma.annonceOuverture.create({ data: { metier: "plumbing", departements: ["22"], auteur: "admin@example.fr", total: 0 } });
    expect((await agent.post("/v1/quantitatifs/dictee/au-propre").send({ texte: DICTEE })).status).toBe(200);
  });
});
