/**
 * L'AVANT / APRÈS DES RÉALISATIONS (Greg, 10 décembre 2026) :
 * - éteint par défaut : le chantier reste une galerie ; allumé ET ses deux photos prêtes, le site reçoit l'avant / après ;
 * - une seule photo « avant » et une « après » par chantier (la nouvelle remplace l'ancienne) ;
 * - le cadrage au doigt (point et zoom) est borné, gardé, et publié avec le reste (le visiteur ne voit pas le brouillon) ;
 * - éteindre garde les photos ; jamais sur le chantier ni la photo d'une autre entreprise.
 */
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PageEntrepriseService } from "../src/modules/page-entreprise/application/page-entreprise.service.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
let service: PageEntrepriseService;
const DOSSIER = `${process.env.TMPDIR ?? "/tmp"}/mobiiz-pages-avap-${process.pid}`;
const avant = process.env.STOCKAGE_PHOTOS_DOSSIER;
beforeAll(async () => {
  process.env.STOCKAGE_PHOTOS_DOSSIER = DOSSIER;
  ctx = await createTestApp();
  service = ctx.app.get(PageEntrepriseService);
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.STOCKAGE_PHOTOS_DOSSIER;
  else process.env.STOCKAGE_PHOTOS_DOSSIER = avant;
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

const photo = (couleur: string) => sharp({ create: { width: 1600, height: 1200, channels: 3, background: couleur } }).jpeg().toBuffer();
const anon = () => request(ctx.app.getHttpServer());
type Agent = Awaited<ReturnType<typeof signUpWithCompany>>["agent"];

async function artisanAvecChantier(email: string, nom: string) {
  const a = await signUpWithCompany(ctx.app, email, nom, ["roofing"]);
  await a.agent.get("/v1/ma-page").expect(200);
  await a.agent.post("/v1/ma-page/accord-photos").expect(200);
  const r = (await a.agent.post("/v1/ma-page/realisations").send({ titre: "Réfection ardoise · Paimpol" }).expect(201)).body.realisation as { id: string };
  return { ...a, chantier: r.id };
}
const envoyer = async (agent: Agent, role: string, realisationId: string, couleur: string) =>
  (await agent.post("/v1/ma-page/photos").field("role", role).field("realisationId", realisationId).attach("file", await photo(couleur), `${role}.jpg`)).body as { id: string; error?: { details: unknown } };
const contenuDe = async (agent: Agent) => (await agent.get("/v1/ma-page").expect(200)).body.contenu as { realisations: { id: string; photos: unknown[]; avantApres: null | { avant: { id: string }; apres: { id: string }; cadrageAvant: object; cadrageApres: object } }[] };

describe("avant / après d'un chantier", () => {
  it("éteint par défaut ; allumé avec ses deux photos ; une seule « avant » par chantier ; éteindre garde les photos", async () => {
    const a = await artisanAvecChantier("a@exemple.fr", "Toits Armor");
    await envoyer(a.agent, "galerie", a.chantier, "#888");
    const av1 = await envoyer(a.agent, "avant", a.chantier, "#433");
    const ap = await envoyer(a.agent, "apres", a.chantier, "#335");
    await service.traitementsTermines();
    // Éteint : la galerie comme aujourd'hui, sans avant / après ; les photos « avant / après » ne sont pas dans la galerie.
    let c = (await contenuDe(a.agent)).realisations[0]!;
    expect(c.avantApres).toBeNull();
    expect(c.photos).toHaveLength(1);
    // Allumé : les deux photos, au cadre neutre.
    await a.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: true }).expect(200);
    c = (await contenuDe(a.agent)).realisations[0]!;
    expect(c.avantApres).toMatchObject({ avant: { id: av1.id }, apres: { id: ap.id }, cadrageAvant: { x: 50, y: 50, zoom: 1 }, cadrageApres: { x: 50, y: 50, zoom: 1 } });
    // Une nouvelle photo « avant » remplace l'ancienne une fois prête.
    const av2 = await envoyer(a.agent, "avant", a.chantier, "#544");
    await service.traitementsTermines();
    expect(await ctx.prisma.photoPage.count({ where: { realisationId: a.chantier, role: "avant" } })).toBe(1);
    expect((await contenuDe(a.agent)).realisations[0]!.avantApres?.avant.id).toBe(av2.id);
    // Éteint : rien de perdu ; rallumé : il revient tel quel.
    await a.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: false }).expect(200);
    expect((await contenuDe(a.agent)).realisations[0]!.avantApres).toBeNull();
    expect(await ctx.prisma.photoPage.count({ where: { realisationId: a.chantier, role: { in: ["avant", "apres"] } } })).toBe(2);
    await a.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: true }).expect(200);
    expect((await contenuDe(a.agent)).realisations[0]!.avantApres?.apres.id).toBe(ap.id);
  });

  it("un avant / après sans autre photo est un chantier à part entière ; une seule photo prête : pas d'avant / après", async () => {
    const a = await artisanAvecChantier("b@exemple.fr", "Toits Bréhat");
    await a.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: true }).expect(200);
    await envoyer(a.agent, "avant", a.chantier, "#433");
    await service.traitementsTermines();
    expect((await contenuDe(a.agent)).realisations).toHaveLength(0);
    await envoyer(a.agent, "apres", a.chantier, "#335");
    await service.traitementsTermines();
    const r = (await contenuDe(a.agent)).realisations;
    expect(r).toHaveLength(1);
    expect(r[0]!.photos).toHaveLength(0);
    expect(r[0]!.avantApres).not.toBeNull();
  });

  it("le cadrage au doigt : borné, gardé, publié avec le reste (le brouillon ne change pas le site)", async () => {
    const a = await artisanAvecChantier("c@exemple.fr", "Toits Côtes");
    const av = await envoyer(a.agent, "avant", a.chantier, "#433");
    const ap = await envoyer(a.agent, "apres", a.chantier, "#335");
    await service.traitementsTermines();
    await a.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: true }).expect(200);
    await a.agent.patch(`/v1/ma-page/photos/${av.id}/cadrage`).send({ cadrage: { x: 30, y: 65, zoom: 1.4 } }).expect(200);
    await a.agent.patch(`/v1/ma-page/photos/${ap.id}/cadrage`).send({ cadrage: { x: -20, y: 140, zoom: 9 } }).expect(200);
    const c = (await contenuDe(a.agent)).realisations[0]!.avantApres!;
    expect(c.cadrageAvant).toEqual({ x: 30, y: 65, zoom: 1.4 });
    expect(c.cadrageApres).toEqual({ x: 0, y: 100, zoom: 3 });
    // Une photo de galerie n'a pas de cadrage ; une valeur illisible est refusée.
    const g = await envoyer(a.agent, "galerie", a.chantier, "#888");
    await service.traitementsTermines();
    await a.agent.patch(`/v1/ma-page/photos/${g.id}/cadrage`).send({ cadrage: { x: 1, y: 1, zoom: 1 } }).expect(404);
    await a.agent.patch(`/v1/ma-page/photos/${av.id}/cadrage`).send({ cadrage: { x: "a" } }).expect(400);
    // Publié : le visiteur voit l'avant / après et son cadrage ; un nouveau réglage attend « Publier ».
    await a.agent.patch("/v1/ma-page").send({ visible: true }).expect(200);
    await a.agent.post("/v1/ma-page/publication").expect(201);
    const adresse = (await a.agent.get("/v1/ma-page").expect(200)).body.reglages.adresse as string;
    const lire = async () => (await anon().get(`/v1/public/pages/${adresse}`).expect(200)).body.contenu.realisations[0].avantApres;
    expect((await lire()).cadrageAvant).toEqual({ x: 30, y: 65, zoom: 1.4 });
    await a.agent.patch(`/v1/ma-page/photos/${av.id}/cadrage`).send({ cadrage: { x: 70, y: 50, zoom: 1 } }).expect(200);
    expect((await a.agent.get("/v1/ma-page").expect(200)).body.publication.changementsAPublier).toBe(true);
    expect((await lire()).cadrageAvant).toEqual({ x: 30, y: 65, zoom: 1.4 });
    await a.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: false }).expect(200);
    expect(await lire()).not.toBeNull();
    await a.agent.post("/v1/ma-page/publication").expect(201);
    // Publié éteint : le chantier redevient une galerie sur le site.
    expect(await lire()).toBeNull();
  });

  it("jamais sur le chantier ni la photo d'une autre entreprise ; « avant » demande un chantier", async () => {
    const a = await artisanAvecChantier("d@exemple.fr", "Toits Dahouët");
    const b = await artisanAvecChantier("e@exemple.fr", "Toits Erquy");
    const av = await envoyer(a.agent, "avant", a.chantier, "#433");
    await service.traitementsTermines();
    expect((await b.agent.post("/v1/ma-page/photos").field("role", "avant").field("realisationId", a.chantier).attach("file", await photo("#111"), "x.jpg")).status).toBe(404);
    expect((await b.agent.post("/v1/ma-page/photos").field("role", "apres").attach("file", await photo("#111"), "x.jpg")).status).toBe(404);
    await b.agent.patch(`/v1/ma-page/photos/${av.id}/cadrage`).send({ cadrage: { x: 1, y: 1, zoom: 1 } }).expect(404);
    await b.agent.patch(`/v1/ma-page/realisations/${a.chantier}`).send({ avantApres: true }).expect(404);
  });
});
