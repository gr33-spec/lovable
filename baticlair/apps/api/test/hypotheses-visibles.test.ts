import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { packetDocument, packetDocumentLines, type SupplierPacket } from "../src/modules/price-requests/application/supplier-packet.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * TROIS FINITIONS DE GREG (5 décembre 2026) : 1) « J'ai vu une cheminée. J'ai pris 1 m × 1 m en moyenne, ça te va ? »,
 * « Oui, 1 × 1 m » / « Non, je donne les dimensions » ; 2) la dimension retenue écrite sur la ligne, changée d'un toucher, tout
 * recalculé ; 3) « ⓘ phrase · Modifier » à la place du badge « À vérifier », la phrase aussi dans le PDF du négoce.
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

type Ligne = { id: string; libelle: string; texte: string | null; hypothese?: string; hypothese_question?: string };
type Q = { id: string; questions: { id: string; texte: string; options?: { libelle: string; valeur: string }[]; autre?: string }[]; lignes: Ligne[] };
const CHEMINEES = { lignes: [{ libelle: "Entourage de cheminée zinc et solin", quantite: "2", unite: "u" }] };

describe("hypothèse = question, hypothèse visible (Greg, 5 décembre 2026)", () => {
  it("la cheminée se demande avec la moyenne ; « 1,2 × 0,8 » vaut ses dimensions ; la ligne le dit ; « Oui » revient à 1 × 1 m", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Couverture Le Goff");
    const q = (await agent.post("/v1/quantitatifs").send(CHEMINEES)).body as Q;
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : « combien de feuilles ? » est posée, la taille de la cheminée ne se demande
    // plus (1 × 1 m par défaut, ⓘ) ; elle reste modifiable sur la ligne (« Modifier » = param:perimetre_cheminee).
    expect(q.questions.some((x) => /perimetre_cheminee/.test(x.id))).toBe(false);
    // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : le nombre de feuilles non plus : une par cheminée, ⓘ, « − / + » sur la ligne.
    expect(q.questions.some((x) => /feuilles_cheminee/.test(x.id))).toBe(false);
    let r = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "param:perimetre_cheminee", valeur: "1,2 × 0,8" }] })).body as Q;
    const avecSolin = (x: Q) => x.lignes.find((l) => /solin/i.test(l.libelle) && l.hypothese);
    expect(avecSolin(r)?.hypothese).toBe("Compté pour 2 cheminées de 1,2 m × 0,8 m, soit 8 m de solin");
    expect(avecSolin(r)?.hypothese_question).toBe("param:perimetre_cheminee");
    // « Modifier » : la même question, changée d'un toucher ; tout est recalculé.
    r = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "param:perimetre_cheminee", valeur: "4" }] })).body as Q;
    expect(avecSolin(r)?.hypothese).toBe("Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin");
    r = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: "param:perimetre_cheminee", valeur: "150 x 100" }] })).body as Q;
    expect(avecSolin(r)?.hypothese).toBe("Compté pour 2 cheminées de 1,5 m × 1 m, soit 10 m de solin");
    // Le PDF au négoce dit la même dimension sous l'article, sans « Modifier » (règle changée : avant, jamais d'hypothèse).
    const reste = r.questions.filter((x) => !/commune|livraison/i.test(x.id));
    if (reste.length) await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: reste.map((x) => ({ question: x.id, valeur: x.options?.[0]?.valeur ?? (x as { boutons?: { valeur: string }[] }).boutons?.[0]?.valeur ?? null })) });
    const projectId = (await agent.get(`/v1/quantitatifs/${q.id}`)).body.projetId as string;
    expect((await agent.post(`/v1/quantitatifs/${q.id}/validation`)).status).toBe(200);
    const supplier = (await agent.post("/v1/suppliers").send({ name: "Point.P", email: "devis@pointp.fr", contactName: "Paul" })).body;
    const res = await agent.post(`/v1/projects/${projectId}/price-requests`).send({ supplierIds: [supplier.id] });
    expect(res.status).toBe(201);
    const document = packetDocumentLines(packetDocument({ ...(res.body.packet as SupplierPacket), date: (res.body.packet as SupplierPacket).date ?? "2026-12-05" })).join("\n");
    // RÈGLE CHANGÉE (Greg, 9 décembre 2026, D46) : le négoce reçoit l'info utile pour façonner, jamais la note de calcul
    // (« Compté pour…, soit 10 m de solin », « tour × 1,3 ») : elle reste dans l'appli.
    expect(document).toContain("pour 2 cheminées de 1,5 × 1 m");
    expect(document).not.toMatch(/Compté pour|soit 10 m de solin|× 1,3/);
    expect(document).not.toMatch(/Modifier|ⓘ|À vérifier/);
  });
});
