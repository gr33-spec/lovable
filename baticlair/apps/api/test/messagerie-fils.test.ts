import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LA MESSAGERIE FAÇON OUTLOOK (Greg, 11 décembre 2026) : supprimer met à la corbeille (30 jours, puis le fil disparaît),
 * restaurer le remet ; archiver, épingler, lu / non lu, signaler indésirable ; un fil lié à une commande ou à un achat groupé
 * en cours n'est JAMAIS mis à la corbeille : il est archivé (« archive_lie ») ; une clé d'une autre entreprise répond 404.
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

const email = (companyId: string, data: { projectId?: string; luLe?: Date | null } = {}) =>
  ctx.prisma.emailRecuArtisan.create({ data: { companyId, adresse: "toitures-martin", de: "Négoce <v@n.example>", objet: "Devis", texte: "Bonjour", recuLe: new Date(), ...data } });

describe("les fils de la messagerie", () => {
  it("supprimer → corbeille (restaurable) ; après 30 jours, effacé ; archiver, épingler, non lu, lu", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const e = await email(companyId);
    const cle = `negoce:${e.id}`;
    let r = (await agent.post("/v1/messagerie/fils").send({ cles: [cle], geste: "supprimer" }).expect(200)).body;
    expect(r.resultats).toEqual([{ cle, resultat: "supprime" }]);
    expect(r.fils.find((f: { cle: string }) => f.cle === cle)).toMatchObject({ archive: false, efface: false, supprimeLe: expect.any(String) });
    r = (await agent.post("/v1/messagerie/fils").send({ cles: [cle], geste: "restaurer" }).expect(200)).body;
    expect(r.fils[0]).toMatchObject({ supprimeLe: null, archive: false });

    for (const geste of ["archiver", "epingler", "nonlu"]) await agent.post("/v1/messagerie/fils").send({ cles: [cle], geste }).expect(200);
    let f = (await agent.get("/v1/messagerie/fils").expect(200)).body.fils[0];
    expect(f).toMatchObject({ archive: true, epingle: true, nonLu: true });
    await agent.post("/v1/messagerie/fils").send({ cles: [cle], geste: "lu" }).expect(200);
    f = (await agent.get("/v1/messagerie/fils")).body.fils[0];
    expect(f.nonLu).toBe(false);
    expect((await ctx.prisma.emailRecuArtisan.findUniqueOrThrow({ where: { id: e.id } })).luLe).not.toBeNull();

    // 31 jours à la corbeille : effacé (ne se montre plus nulle part).
    await agent.post("/v1/messagerie/fils").send({ cles: [cle], geste: "supprimer" }).expect(200);
    await ctx.prisma.etatFil.updateMany({ where: { companyId, cle }, data: { supprimeLe: new Date(Date.now() - 31 * 86_400_000) } });
    expect((await agent.get("/v1/messagerie/fils")).body.fils[0].efface).toBe(true);
  });

  it("signaler indésirable range l'e-mail dans Indésirables, rien n'est supprimé", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const e = await email(companyId);
    await agent.post("/v1/messagerie/fils").send({ cles: [`negoce:${e.id}`], geste: "indesirable" }).expect(200);
    const ind = (await agent.get("/v1/recus/indesirables")).body.items;
    expect(ind.map((i: { id: string }) => i.id)).toEqual([e.id]);
  });

  it("un fil lié à un achat groupé en cours ou à une commande n'est jamais mis à la corbeille : il est archivé", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const projet = await ctx.prisma.project.create({ data: { companyId, name: "Chantier Paimpol" } });
    const achat = await ctx.prisma.achatGroupeV1.create({ data: { type: "ardoise", cle: "v1:ardoise|format=32x22", nom: "Ardoise 32 × 22", lot: "couverture", departement: "22", reception: "livraison", dateBesoin: new Date("2099-12-01"), ouvertJusquau: new Date("2099-11-01") } });
    await ctx.prisma.besoinGroupeV1.create({ data: { achatId: achat.id, companyId, projectId: projet.id, designation: "Ardoise", attributs: {}, quantite: 900, quantiteSaisie: 900, uniteSaisie: "pièces", reception: "livraison", lieu: "Paimpol", dateBesoin: new Date("2099-12-01"), statut: "confirme" } });
    const e = await email(companyId, { projectId: projet.id });
    const r = (await agent.post("/v1/messagerie/fils").send({ cles: [`chantier:${projet.id}`, `negoce:${e.id}`], geste: "supprimer" }).expect(200)).body;
    expect(r.resultats.map((x: { resultat: string }) => x.resultat)).toEqual(["archive_lie", "archive_lie"]);
    for (const f of r.fils) expect(f).toMatchObject({ archive: true, supprimeLe: null });

    // Un achat retiré : plus rien ne le protège, il part à la corbeille.
    await ctx.prisma.besoinGroupeV1.updateMany({ where: { projectId: projet.id }, data: { statut: "retire" } });
    const r2 = (await agent.post("/v1/messagerie/fils").send({ cles: [`chantier:${projet.id}`], geste: "supprimer" }).expect(200)).body;
    expect(r2.resultats[0].resultat).toBe("supprime");
  });

  it("une clé d'une autre entreprise, inconnue ou mal formée : 404, rien ne bouge", async () => {
    const a = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures Martin");
    const b = await signUpWithCompany(ctx.app, "b@example.fr", "Couverture Bernard");
    const e = await email(a.companyId);
    expect((await b.agent.post("/v1/messagerie/fils").send({ cles: [`negoce:${e.id}`], geste: "supprimer" })).status).toBe(404);
    expect((await b.agent.post("/v1/messagerie/fils").send({ cles: ["chantier:pas-un-id"], geste: "archiver" })).status).toBe(404);
    expect((await b.agent.post("/v1/messagerie/fils").send({ cles: [`autre:${e.id}`], geste: "archiver" })).status).toBe(404);
    expect(await ctx.prisma.etatFil.count()).toBe(0);
    expect((await b.agent.get("/v1/messagerie/fils")).body.fils).toEqual([]);
  });
});
