import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { LIEN_APERCU, modeleDuMail, packetMail, type SupplierPacket } from "../src/modules/price-requests/application/supplier-packet.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * L'E-MAIL AU NÉGOCE, MODIFIABLE DANS L'APERÇU (Greg, 24 décembre 2026) : tout le texte, pour ce chantier seulement. Le nombre
 * d'articles, la livraison et le lien de chaque négoce restent justes ; le lien effacé revient à la fin.
 */
const demande = (n: number, plus: Partial<SupplierPacket> = {}): SupplierPacket => ({
  entreprise: "Toitures Martin", chantier: "Chantier Paimpol", commune: "Paimpol", date: "2026-12-24", articles: [], a_chiffrer: [], resume: [], detail: [], joindre_detail: false, question_lien: null,
  fournitures: Array.from({ length: n }, (_, i) => ({ designation: `Article ${i}`, quantite: "3 pièces", precision: null })),
  famille: "couverture", prenom: "Jean", ...plus,
});
const LIEN = "https://mobiiz.example/chiffrer/abc";

it("sans rien changer, le texte enregistré redonne exactement l'e-mail de Mobiiz, avec le vrai lien seul sur sa ligne", () => {
  const p = demande(15);
  const mail = modeleDuMail(p, packetMail(p, { lien: LIEN_APERCU }));
  expect(packetMail({ ...p, mail }, { lien: LIEN })).toBe(packetMail(p, { lien: LIEN }));
  expect(packetMail({ ...p, mail }, { lien: null })).toBe(packetMail(p, { lien: null }));
});

it("la liste change ensuite : le nombre d'articles suit ; une date de réponse choisie s'ajoute", () => {
  const p = demande(15);
  const mail = modeleDuMail(p, packetMail(p, { lien: LIEN_APERCU }));
  const t = packetMail({ ...demande(1), mail, echeance: "2 janvier 2027" }, { lien: LIEN });
  expect(t).toContain("(liste en pièce jointe, 1 article)");
  expect(t).toContain("réponse souhaitée avant le 2 janvier 2027");
});

it("le lien effacé revient à la fin ; collé dans une phrase, il se remet seul sur sa ligne", () => {
  const p = demande(2);
  expect(packetMail({ ...p, mail: modeleDuMail(p, "Salut Paul, tu me chiffres ça ?") }, { lien: LIEN })).toMatch(/^Salut Paul, tu me chiffres ça \?\n\nPour répondre : [^\n]+\nhttps:\/\/mobiiz\.example\/chiffrer\/abc$/);
  expect(packetMail({ ...p, mail: modeleDuMail(p, `Ton devis ici ${LIEN_APERCU}. Merci`) }, { lien: LIEN })).toBe(`Ton devis ici\n${LIEN}\nMerci`);
});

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

it("de bout en bout : l'e-mail modifié part au négoce avec son lien, et un autre chantier garde le texte de Mobiiz", async () => {
  const { agent } = await signUpWithCompany(ctx.app, "mail@example.fr", "Toitures Martin");
  const chantier = async (reference: string) => {
    const q = (await agent.post("/v1/quantitatifs").send({ reference, lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] })).body;
    expect((await agent.post(`/v1/quantitatifs/${q.id}/validation`)).status).toBe(200);
    return q.projetId as string;
  };
  const a = await chantier("Chantier A");
  const b = await chantier("Chantier B");
  const avant = (await agent.post(`/v1/projects/${a}/price-requests/preview`).send({}).expect(200)).body;
  expect(avant.mailModifie).toBe(false);
  const apres = (await agent.put(`/v1/projects/${a}/price-requests/mail`).send({ texte: avant.mail.replace("Bonjour,", "Bonjour <Paul>,\nJe passe jeudi.") }).expect(200)).body;
  expect(apres).toMatchObject({ mailModifie: true, subject: avant.subject });
  expect(apres.mail).toContain("Bonjour <Paul>,\nJe passe jeudi.");
  expect(apres.mail).toContain(LIEN_APERCU);
  expect((await agent.post(`/v1/projects/${b}/price-requests/preview`).send({}).expect(200)).body.mail).not.toContain("jeudi");

  const supplierId = (await agent.post("/v1/suppliers").send({ name: "Négoce Paul", email: "paul@example.com" })).body.id;
  const cree = await agent.post(`/v1/projects/${a}/price-requests`).send({ supplierIds: [supplierId] });
  expect(cree.status).toBe(201);
  await agent.post(`/v1/price-request-recipients/${cree.body.recipients[0].id}/send`);
  const parti = ctx.emails.lastTo("paul@example.com")!;
  expect(parti.text).toContain("Je passe jeudi.");
  expect(parti.text).toMatch(/\nhttps?:\/\/\S+\/chiffrer\/\S+\n/);
  expect(parti.text).not.toContain(LIEN_APERCU);
  expect(parti.html).toContain("&lt;Paul&gt;");
  expect(parti.html).toContain("Déposer mon devis");

  expect((await agent.put(`/v1/projects/${a}/price-requests/mail`).send({ texte: null }).expect(200)).body).toMatchObject({ mailModifie: false, mail: avant.mail });
});
