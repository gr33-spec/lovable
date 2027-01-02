import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Packs } from "@baticlair/domain";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * L'INTRUS (décision de Greg, 24 décembre 2026) : « Au lancement, Mobiiz reste en couverture. Les autres métiers sont
 * préparés derrière un interrupteur, visibles seulement sur les comptes de test. Aucun artisan ne doit les voir tant que je
 * ne les ouvre pas. » Un compte normal, connecté ou non, couvreur ou plombier, ne voit aucun pack : chaque route répond
 * 404 comme si elle n'existait pas, et rien dans les réponses du serveur ne dit qu'un métier caché existe.
 */
let ctx: TestContext;
const VARS = ["GROUPE", "GROUPE_ADMINS", "PACKS_METIERS", "COMPTES_TEST_METIERS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  delete process.env.PACKS_METIERS;
  delete process.env.COMPTES_TEST_METIERS;
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const verifier = (email: string) => ctx.prisma.user.update({ where: { email }, data: { emailVerified: true } });
const tour = { fiche: Packs.ficheVide(), message: "12 m de gouttière zinc demi-ronde de 25, 1 tronçon, 1 naissance, 0 angle" };
const ROUTES = [
  ["get", "/v1/packs"],
  ["post", "/v1/packs/tour"],
  ["post", "/v1/packs/document"],
] as const;

describe("les packs métier sont cachés : un compte normal ne voit rien", { timeout: 120_000 }, () => {
  it("interrupteur coupé (le défaut) : 404 partout, même pour l'admin et pour un compte de la liste", async () => {
    const { agent: couvreur } = await signUpWithCompany(ctx.app, "couvreur@example.fr", "Toitures Martin");
    const { agent: plombier } = await signUpWithCompany(ctx.app, "plombier@example.fr", "Plomberie Durand", ["plumbing"]);
    await verifier("couvreur@example.fr");
    for (const agent of [couvreur, plombier]) {
      for (const [verbe, route] of ROUTES) {
        const r = await agent[verbe](route).send(verbe === "post" ? tour : undefined);
        expect(r.status, `${verbe} ${route}`).toBe(404);
        expect(JSON.stringify(r.body)).not.toMatch(/pack|zinguerie|plomberie|charpente/i);
      }
    }
    // Sans session : refusé avant même de savoir.
    for (const [verbe, route] of ROUTES) expect((await request(ctx.app.getHttpServer())[verbe](route)).status, route).toBeGreaterThanOrEqual(401);
    // Un artisan ne lit ni ne règle l'interrupteur.
    expect((await couvreur.get("/v1/admin/vue/reglages/packs")).status).toBeGreaterThanOrEqual(401);
    expect((await couvreur.post("/v1/admin/vue/reglages/packs").send({ actif: true, comptes: ["couvreur@example.fr"] })).status).toBeGreaterThanOrEqual(401);
    await couvreur.get("/v1/packs").expect(404);
  });

  it("l'admin allume l'interrupteur pour ses comptes de test : eux seuls voient les packs ; les autres restent à 404", async () => {
    await resetDatabase(ctx.prisma);
    const { agent: greg } = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest");
    const { agent: testeur } = await signUpWithCompany(ctx.app, "testeur@example.fr", "Compte de test");
    const { agent: couvreur } = await signUpWithCompany(ctx.app, "couvreur@example.fr", "Toitures Martin");
    const { agent: nonVerifie } = await signUpWithCompany(ctx.app, "pas-verifie@example.fr", "Adresse d'un testeur, pas vérifiée");
    await verifier("testeur@example.fr");
    await verifier("couvreur@example.fr");
    await doubleAuthentification(ctx, greg, "greg@example.fr");

    expect((await greg.get("/v1/admin/vue/reglages/packs").expect(200)).body).toEqual({ actif: false, comptesDeTest: [], source: "defaut" });
    const regle = await greg.post("/v1/admin/vue/reglages/packs").send({ actif: true, comptes: ["Testeur@Example.fr", "pas-verifie@example.fr"] }).expect(200);
    expect(regle.body).toEqual({ actif: true, comptesDeTest: ["testeur@example.fr", "pas-verifie@example.fr"], source: "admin" });

    // Le compte de test voit le catalogue et parle à ses packs.
    const catalogue = await testeur.get("/v1/packs").expect(200);
    expect(catalogue.body.packs.map((p: { id: string }) => p.id)).toEqual(Packs.PACKS.map((p) => p.id));
    const r = await testeur.post("/v1/packs/tour").send(tour).expect(200);
    expect(r.body.lecteur).toBe("code");
    expect(r.body.question).toBeNull();
    expect(r.body.liste.lignes.find((l: { designation: string }) => /^Gouttière/.test(l.designation)).texte).toBe("3 longueurs de 4 m");

    // Un compte normal, même e-mail vérifié : toujours rien. Un compte de la liste dont l'e-mail n'est pas vérifié : rien non plus.
    for (const agent of [couvreur, nonVerifie, greg]) {
      for (const [verbe, route] of ROUTES) expect((await agent[verbe](route).send(verbe === "post" ? tour : undefined)).status, route).toBe(404);
    }
    // Rien d'autre ne trahit les packs à un compte normal : ni la santé, ni son profil, ni les métiers couverts.
    for (const route of ["/v1/health", "/v1/me", "/v1/metiers"]) {
      const texte = JSON.stringify((await couvreur.get(route).expect(200)).body);
      expect(texte, route).not.toMatch(/packs?[_A-Z"]|essai-metiers|comptesDeTest/);
    }

    // L'admin recoupe : le compte de test ne voit plus rien non plus.
    await greg.post("/v1/admin/vue/reglages/packs").send({ actif: false, comptes: ["testeur@example.fr"] }).expect(200);
    await testeur.get("/v1/packs").expect(404);
    await testeur.post("/v1/packs/tour").send(tour).expect(404);
  });

  it("la fiche renvoyée par l'écran est assainie : un ouvrage ou une clé que les packs ne connaissent pas est jeté", async () => {
    await resetDatabase(ctx.prisma);
    const { agent: greg } = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest");
    const { agent: testeur } = await signUpWithCompany(ctx.app, "testeur@example.fr", "Compte de test");
    await verifier("testeur@example.fr");
    await doubleAuthentification(ctx, greg, "greg@example.fr");
    await greg.post("/v1/admin/vue/reglages/packs").send({ actif: true, comptes: ["testeur@example.fr"] }).expect(200);
    const fiche = {
      ouvrages: [
        { n: 1, pack: "zinguerie", ouvrage: "gouttiere", donnees: { longueur: 12, inventee: 99, matiere: "or massif" }, inconnus: ["rien"], confirmes: [] },
        { n: 2, pack: "magie", ouvrage: "baguette", donnees: {}, inconnus: [], confirmes: [] },
      ],
      lignes: [],
      attente: { genre: "champ", n: 2, cle: "x" },
      suivant: 1,
    };
    const r = await testeur.post("/v1/packs/tour").send({ fiche, message: "la gouttière est en zinc" }).expect(200);
    expect(r.body.fiche.ouvrages).toHaveLength(1);
    expect(r.body.fiche.ouvrages[0].donnees).toEqual({ longueur: 12, matiere: "zinc" });
    expect(r.body.fiche.suivant).toBeGreaterThan(1);
    await testeur.post("/v1/packs/tour").send({ fiche: { ...fiche, ouvrages: "x" }, message: "zinc" }).expect(400);
  });
});
