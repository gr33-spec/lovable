import { PHRASE_METIER_BIENTOT } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUp, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * AU LANCEMENT, LA COUVERTURE SEULE (Greg, 25 décembre 2026). RÈGLE CHANGÉE : avant, tous les métiers se voyaient partout,
 * avec « Bientôt ». Un compte normal n'en voit aucun autre : ni à l'inscription, ni au profil, ni au catalogue, ni au
 * groupé. Un compte de test de l'interrupteur les voit tous. Rien n'est retiré de la base.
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

const AUTRES = /[ée]lectricit|plomberi|chauffage|carrelage|peinture|pl[âa]trerie|ma[çc]onnerie|menuiserie|charpente/i;

describe("un compte normal ne voit que la couverture", () => {
  it("inscription : un seul métier proposé, et un métier fermé est refusé même envoyé à la main", async () => {
    const agent = await signUp(ctx.app, "neuf@example.fr");
    expect((await agent.get("/v1/public/metiers?departement=22").expect(200)).body).toEqual({ metiers: ["roofing"] });
    expect((await agent.get("/v1/me").expect(200)).body.metiersOuverts).toEqual(["roofing"]);
    const refus = await agent.post("/v1/companies").send({ name: "Élec Martin", trades: ["electrical"] });
    expect(refus.status).toBe(403);
    expect(refus.body.error.details).toMatchObject({ reason: "metier_bientot", phrase: PHRASE_METIER_BIENTOT });
    expect((await agent.post("/v1/companies").send({ name: "Toitures Martin", trades: ["roofing"] })).status).toBe(201);
  });

  it("profil : la couverture seule ; ajouter un métier fermé est refusé", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "couvreur@example.fr", "Toitures");
    expect(((await agent.get("/v1/metiers").expect(200)).body.metiers as { metier: string }[]).map((m) => m.metier)).toEqual(["roofing"]);
    expect((await agent.patch("/v1/company/trades").send({ trades: ["roofing", "plumbing"] })).status).toBe(403);
    expect((await agent.patch("/v1/company/trades").send({ trades: ["roofing"] })).status).toBe(200);
  });

  it("catalogue et groupé : ni métier, ni article, ni mot d'un autre métier", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "couvreur@example.fr", "Toitures");
    const c = (await agent.get("/v1/catalogue").expect(200)).body;
    expect((c.metiers as { code: string }[]).map((m) => m.code)).toEqual(["couverture", "zinguerie"]);
    expect((await agent.get("/v1/catalogue?metier=electricite").expect(200)).body.metier).toBe("couverture");
    for (const q of ["prise 16A", "disjoncteur", "mitigeur lavabo", "plaque BA13", "carrelage 60x60", "peinture mate"]) {
      const r = (await agent.get(`/v1/catalogue?q=${encodeURIComponent(q)}`).expect(200)).body.resultats as { metier: string; designation: string; chemin: { catalogue: string } | null; autresCatalogues: string[] }[];
      expect(r.flatMap((a) => [a.chemin?.catalogue ?? "", ...a.autresCatalogues]).filter((x) => AUTRES.test(x)), q).toEqual([]);
    }
    const compris = (await agent.post("/v1/catalogue/comprendre").send({ lignes: [{ libelle: "Disjoncteur 16A" }, { libelle: "Liteau 18x40" }] })).body.articles;
    expect(JSON.stringify(compris[0])).not.toMatch(AUTRES);
    expect(compris[1]).not.toBeNull();
    // Le bois du couvreur reste trouvable.
    expect((await agent.get("/v1/catalogue?q=liteau").expect(200)).body.resultats.length).toBeGreaterThan(0);
    const filtres = (await agent.get("/v1/ag/etat").expect(200)).body.filtres as { libelle: string }[];
    expect(filtres.map((f) => f.libelle)).toEqual(["Couverture", "Zinguerie"]);
  });

  it("Mon site : ni photo, ni label d'un autre métier proposés", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "couvreur@example.fr", "Toitures");
    const choix = (await agent.get("/v1/ma-page").expect(200)).body.choix as { photosDefaut: { metier: string | null }[]; certifications: string[] };
    expect([...new Set(choix.photosDefaut.map((p) => p.metier))].sort()).toEqual([null, "roofing"].sort());
    expect(choix.certifications).toEqual(["Assurance décennale", "Responsabilité civile pro", "RGE", "Qualibat"]);
  });

  it("un ancien compte d'un autre métier garde le sien en base, sans rien voir de plus", async () => {
    const { agent, companyId } = await signUpWithCompany(ctx.app, "plombier@example.fr", "Plomberie", ["plumbing"]);
    expect((await agent.get("/v1/metiers").expect(200)).body.metiers.map((m: { metier: string }) => m.metier)).toEqual(["roofing"]);
    expect((await agent.patch("/v1/company/trades").send({ trades: ["plumbing", "roofing"] })).status).toBe(200);
    expect((await ctx.prisma.company.findUniqueOrThrow({ where: { id: companyId } })).trades.sort()).toEqual(["plumbing", "roofing"]);
  });
});

describe("l'interrupteur et l'admin ouvrent les autres métiers", () => {
  it("un compte de test à l'e-mail vérifié les voit tous ; e-mail non vérifié : non", async () => {
    await ctx.prisma.parametreGroupe.create({ data: { cle: "packs_metiers", valeur: { actif: true, comptesDeTest: ["test-metiers@example.fr"] } } });
    const neuf = await createTestApp();
    try {
      const { agent } = await signUpWithCompany(neuf.app, "test-metiers@example.fr", "Essais");
      await ctx.prisma.user.updateMany({ data: { emailVerified: false } });
      expect((await agent.get("/v1/me")).body.metiersOuverts).toEqual(["roofing"]);
      await ctx.prisma.user.updateMany({ data: { emailVerified: true } });
      expect((await agent.get("/v1/me")).body.metiersOuverts.length).toBeGreaterThan(20);
      expect((await agent.patch("/v1/company/trades").send({ trades: ["roofing", "electrical"] })).status).toBe(200);
      expect((await agent.get("/v1/catalogue")).body.metiers.length).toBeGreaterThan(5);
      const autre = await signUpWithCompany(neuf.app, "normal@example.fr", "Toitures");
      expect((await autre.agent.get("/v1/me")).body.metiersOuverts).toEqual(["roofing"]);
      // L'inscription, sans compte, ne propose jamais un métier de test.
      expect((await autre.agent.get("/v1/public/metiers")).body.metiers).toEqual(["roofing"]);
    } finally {
      await neuf.app.close();
    }
  });

  it("un métier annoncé dans un département s'y propose, et là seulement", async () => {
    await ctx.prisma.annonceOuverture.create({ data: { metier: "plumbing", departements: ["22"], auteur: "admin@example.fr", total: 0 } });
    const agent = await signUp(ctx.app, "p@example.fr");
    expect((await agent.get("/v1/public/metiers?departement=22")).body.metiers).toEqual(["roofing", "plumbing"]);
    expect((await agent.get("/v1/public/metiers?departement=35")).body.metiers).toEqual(["roofing"]);
    expect((await agent.post("/v1/companies").send({ name: "Plomberie", trades: ["plumbing"], departement: "22" })).status).toBe(201);
  });
});
