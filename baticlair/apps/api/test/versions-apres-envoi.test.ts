import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { packetDocument, packetDocumentLines, type SupplierPacket } from "../src/modules/price-requests/application/supplier-packet.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";
import { dire } from "./support/parler.js";

/**
 * LES VERSIONS APRÈS L'ENVOI (Greg, 24 décembre 2026 : « Après l'envoi aux négoces, un ajout crée une nouvelle version de la
 * liste, clairement signalée, sans casser la demande déjà envoyée. »), par l'API. Version 1 au premier envoi ; un changement
 * ouvre la version 2 « modifiée depuis l'envoi » avec l'écart calculé par le code ; l'envoi de la mise à jour est une
 * NOUVELLE demande, qui le dit dans l'objet, le mail et le PDF ; la demande d'avant n'est jamais touchée.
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
  ctx.emails.clear();
});

type Vue = { id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[]; lignes: { id: string; libelle: string; quantite: string | null }[]; version: { numero: number; envoyeeLe?: string; modifieeDepuisEnvoi: boolean; negoces: string[]; changements: { type: string; libelle: string; avant?: unknown; apres?: unknown }[] } };
async function repondu(agent: Agent, id: string): Promise<Vue> {
  let v = (await agent.get(`/v1/quantitatifs/${id}`)).body as Vue;
  for (let i = 0; i < 10 && v.questions.length > 0; i++) {
    const q = v.questions[0]!;
    v = (await agent.post(`/v1/quantitatifs/${id}/reponses`).send({ reponses: [{ question: q.id, valeur: q.boutons[0]?.valeur ?? "ok" }] })).body as Vue;
  }
  expect((await agent.post(`/v1/quantitatifs/${id}/validation`)).status).toBe(200);
  return (await agent.get(`/v1/quantitatifs/${id}`)).body as Vue;
}
async function envoyer(agent: Agent, projetId: string, supplierIds: string[], articles?: string[]) {
  const res = await agent.post(`/v1/projects/${projetId}/price-requests`).send({ supplierIds, ...(articles ? { articles } : {}) });
  expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
  for (const r of res.body.recipients as { id: string }[]) await agent.post(`/v1/price-request-recipients/${r.id}/send`).expect(200);
  return res.body as { id: string; version: number | null; miseAJour: { version: number; changements: string[] } | null; recipients: { id: string }[] };
}

describe("les versions de la liste après l'envoi", () => {
  it("version 1 à l'envoi ; un changement ouvre la version 2 avec son écart ; la mise à jour part en nouvelle demande, l'ancienne intacte", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "versions@toitures.fr", "Toitures Versions", ["roofing"]);
    const q = (await agent.post("/v1/quantitatifs").send({ reference: "Dupont", adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }, { libelle: "Sortie de toit Ø125", quantite: "1", unite: "u" }] })).body as Vue;
    let v = await repondu(agent, q.id);
    // Avant tout envoi : version 1, rien à signaler.
    expect(v.version).toEqual({ numero: 1, modifieeDepuisEnvoi: false, negoces: [], changements: [] });
    const negoce = (await agent.post("/v1/suppliers").send({ name: "Point.P", email: "devis@example.com" })).body.id as string;
    const une = await envoyer(agent, v.projetId, [negoce]);
    expect(une).toMatchObject({ version: 1, miseAJour: null });
    v = (await agent.get(`/v1/quantitatifs/${q.id}`)).body as Vue;
    expect(v.version).toMatchObject({ numero: 1, modifieeDepuisEnvoi: false, negoces: [negoce], changements: [] });
    expect(v.version.envoyeeLe).toMatch(/^\d{4}-\d\d-\d\dT/);
    const figee = await ctx.prisma.priceRequest.findUniqueOrThrow({ where: { id: une.id } });
    const premierMail = ctx.emails.sent.find((m) => m.to === "devis@example.com")!;
    expect(premierMail.subject).not.toMatch(/Mise à jour/);

    // APRÈS L'ENVOI, la liste se modifie toujours : une ligne ajoutée, une quantité changée.
    const ajout = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "ajouter", ligne: { libelle: "Closoir ventilé", quantite: "2", unite: "rouleaux" } });
    expect(ajout.status, JSON.stringify(ajout.body).slice(0, 300)).toBeLessThan(300);
    const chatiere = (ajout.body as Vue).lignes.find((l) => /Chatière/.test(l.libelle))!;
    const change = await agent.post(`/v1/quantitatifs/${q.id}/corrections`).send({ action: "fixer_quantite", id: chatiere.id, quantite: "6", unite: "pièces" });
    expect(change.status, JSON.stringify(change.body).slice(0, 300)).toBeLessThan(300);
    v = await repondu(agent, q.id);
    expect(v.version).toMatchObject({ numero: 2, modifieeDepuisEnvoi: true, negoces: [negoce] });
    expect(v.version.changements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "ajoutee", libelle: expect.stringMatching(/Closoir ventilé/) }),
        { type: "quantite", libelle: "Chatière de ventilation", avant: { quantite: "4", unite: "pièces" }, apres: { quantite: "6", unite: "pièces" } },
      ]),
    );
    expect(v.version.changements).toHaveLength(2);

    // LA MISE À JOUR : une nouvelle demande, aux mêmes négoces, qui se dit telle dans l'objet, le mail et le PDF.
    ctx.emails.clear();
    const deux = await envoyer(agent, v.projetId, v.version.negoces);
    expect(deux.id).not.toBe(une.id);
    expect(deux.version).toBe(2);
    expect(deux.miseAJour!.version).toBe(2);
    expect(deux.miseAJour!.changements.join("\n")).toMatch(/Ajouté : Closoir ventilé/);
    expect(deux.miseAJour!.changements.join("\n")).toMatch(/Quantité : Chatière.*4.*6/);
    const mail = ctx.emails.sent.find((m) => m.to === "devis@example.com")!;
    expect(mail.subject).toMatch(/^Mise à jour \(version 2\) · /);
    expect(mail.text).toMatch(/Mise à jour \(version 2\) : cette liste remplace celle que je vous ai déjà envoyée\. Ce qui change :\n- /);
    expect(mail.text).toMatch(/- Ajouté : Closoir ventilé/);
    // Le PDF joint (même générateur) le dit en tête, avant la liste entière.
    const paquet = (await ctx.prisma.priceRequest.findUniqueOrThrow({ where: { id: deux.id } })).packet as unknown as SupplierPacket;
    const pdf = packetDocumentLines(packetDocument(paquet));
    const titre = pdf.indexOf("Mise à jour (version 2) : ce qui change");
    expect(titre).toBeGreaterThan(-1);
    expect(titre).toBeLessThan(pdf.indexOf("1. Fournitures à chiffrer"));
    expect(pdf[titre + 1]).toMatch(/^(Ajouté|Quantité) : /);
    // La demande déjà envoyée n'a pas bougé d'un octet.
    const apres = await ctx.prisma.priceRequest.findUniqueOrThrow({ where: { id: une.id } });
    expect(apres.packet).toEqual(figee.packet);
    expect(apres.lines).toEqual(figee.lines);
    // La version 2 est partie : plus rien à signaler, jusqu'au prochain changement.
    v = (await agent.get(`/v1/quantitatifs/${q.id}`)).body as Vue;
    expect(v.version).toMatchObject({ numero: 2, modifieeDepuisEnvoi: false, changements: [] });
  });

  it("une liste inchangée renvoyée à un autre négoce reste la même version, sans « mise à jour » ; la discussion reste ouverte après l'envoi", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "versions2@toitures.fr", "Toitures Versions", ["roofing"]);
    const q = (await agent.post("/v1/quantitatifs").send({ reference: "Martin", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] })).body as Vue;
    const v = await repondu(agent, q.id);
    const a = (await agent.post("/v1/suppliers").send({ name: "Point.P", email: "a@example.com" })).body.id as string;
    const b = (await agent.post("/v1/suppliers").send({ name: "Tout Faire", email: "b@example.com" })).body.id as string;
    await envoyer(agent, v.projetId, [a]);
    const autre = await envoyer(agent, v.projetId, [b]);
    expect(autre).toMatchObject({ version: 1, miseAJour: null });
    expect(ctx.emails.sent.find((m) => m.to === "b@example.com")!.subject).not.toMatch(/Mise à jour/);
    // Après l'envoi : dire, la fiche et les pièces répondent toujours (aucun refus « déjà envoyé »).
    const dit = await dire(agent, q.id, "ajoute 2 sorties de toit");
    expect(dit.status, JSON.stringify(dit.body).slice(0, 300)).toBe(200);
    expect((await agent.get(`/v1/quantitatifs/${q.id}/fiche`)).status).toBe(200);
    expect((await agent.get(`/v1/quantitatifs/${q.id}/discussion`)).status).toBe(200);
  });
});
