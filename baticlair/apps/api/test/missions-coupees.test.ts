/**
 * MISSIONS AU LANCEMENT (Greg, 12 décembre 2026) : fermée mais annoncée. Seule la fiche du ＋ et son « Préviens-moi à
 * l'ouverture » (liste d'attente) répondent ; l'admin compte les entreprises à prévenir.
 *
 * RÉGLAGE COUPÉ (MISSIONS_V1=off, la valeur par défaut, donc la production) : chaque route des missions répond 404, rien
 * n'est écrit ; la boîte et la cloche restent là pour les réponses des négoces.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CONTENU_PRO } from "@baticlair/domain";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { doubleAuthentification } from "./support/admin.js";

let ctx: TestContext;
const avant = process.env.MISSIONS_V1;
const avantAdmins = process.env.GROUPE_ADMINS;
beforeAll(async () => {
  delete process.env.MISSIONS_V1;
  process.env.GROUPE_ADMINS = "greg@example.fr";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  if (avant !== undefined) process.env.MISSIONS_V1 = avant;
  if (avantAdmins === undefined) delete process.env.GROUPE_ADMINS;
  else process.env.GROUPE_ADMINS = avantAdmins;
});

describe("Missions coupées", () => {
  it("les routes répondent 404 ; la santé dit « missions : false » ; la boîte et la cloche répondent", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@exemple.fr", "Toitures Martin", ["roofing"]);
    expect((await agent.get("/v1/health").expect(200)).body.features.missions).toBe(false);
    for (const url of ["/v1/missions/etat", "/v1/missions/annonces", "/v1/missions/miennes", "/v1/missions/conversations", "/v1/dossier-pro", "/v1/profil-public"]) await agent.get(url).expect(404);
    await agent.post("/v1/missions/annonces").send({ type: "mission", metier: "Couverture", lieu: "Plouha", codePostal: "22580", debut: "2030-01-10", fin: "2030-01-12", types: ["renfort"], description: "Pose d'ardoises naturelles." }).expect(404);
    expect(await ctx.prisma.annonceMission.count()).toBe(0);
    expect((await agent.get("/v1/boite").expect(200)).body).toEqual({ items: [], missions: false });
    expect((await agent.get("/v1/alertes").expect(200)).body).toEqual({ nonLues: 0, items: [] });
  });

  it("la fiche du ＋ : « Préviens-moi à l'ouverture » inscrit l'entreprise en un toucher, sans doublon ; l'admin compte les inscrits", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "b@exemple.fr", "Couverture Le Goff", ["roofing"]);
    expect((await agent.get("/v1/communaute").expect(200)).body.missions).toMatchObject({ inscrit: false, badge: "Bientôt disponible", bouton: "Préviens-moi à l'ouverture" });
    // Sans le choix explicite, rien n'est noté.
    await agent.post("/v1/communaute/missions").send({}).expect(400);
    expect((await agent.post("/v1/communaute/missions").send({ consentement: true }).expect(201)).body.inscrit).toBe(true);
    await agent.post("/v1/communaute/missions").send({ consentement: true }).expect(201);
    const lignes = await ctx.prisma.listeAttenteMetier.findMany({ where: { metier: "missions" } });
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toMatchObject({ email: "b@exemple.fr", source: "missions", consentementVersion: "2026-12-12", desinscritLe: null });
    // La désinscription du métier (accueil) ne retire pas de Missions ; « Ne plus me prévenir » oui.
    await agent.delete("/v1/communaute/liste-attente").expect(200);
    expect((await agent.get("/v1/communaute").expect(200)).body.missions.inscrit).toBe(true);
    // Toujours fermée : la fiche n'ouvre rien d'autre.
    await agent.get("/v1/missions/etat").expect(404);

    const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest");
    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    const admin = (await greg.agent.get("/v1/admin/liste-attente").expect(200)).body;
    expect(admin.missions).toBe(1);
    expect(admin.inscrits.find((i: { metier: string }) => i.metier === "missions")).toMatchObject({ libelle: "Missions (préviens-moi)" });
    await agent.delete("/v1/communaute/missions").expect(200);
    expect((await greg.agent.get("/v1/admin/liste-attente").expect(200)).body.missions).toBe(0);
  });

  it("l'offre Pro ne contient Missions que si elle est ouverte (le bloc est ajouté à part par l'appli)", () => {
    expect(JSON.stringify(CONTENU_PRO.groupes)).not.toMatch(/[Mm]ission/);
  });
});
