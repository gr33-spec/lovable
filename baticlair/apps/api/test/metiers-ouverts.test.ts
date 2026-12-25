/**
 * LOT C (Greg, 15 novembre 2026) : au lancement public, seuls Couverture et Peinture sont utilisables ; les autres métiers
 * restent visibles avec le badge « Bientôt ». Un seul réglage (`METIERS_OUVERTS_DEPART`) : ouvrir un métier ne touche aucun écran.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const avant = { metiers: process.env.METIERS_OUVERTS_DEPART, ag: process.env.ACHATS_GROUPES_V1 };
beforeAll(async () => {
  process.env.METIERS_OUVERTS_DEPART = "couverture,peinture";
  process.env.ACHATS_GROUPES_V1 = "on";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of [["METIERS_OUVERTS_DEPART", avant.metiers], ["ACHATS_GROUPES_V1", avant.ag]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("métiers ouverts au lancement : Couverture et Peinture", () => {
  it("la santé dit le réglage ; le catalogue montre tous les métiers, les ouverts d'abord, les autres « Bientôt » ; un métier fermé ne s'ouvre pas par son adresse", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures", ["roofing"]);
    expect((await agent.get("/v1/health").expect(200)).body.features.metiersOuverts).toEqual(["couverture", "peinture", "zinguerie"]);
    const c = (await agent.get("/v1/catalogue").expect(200)).body;
    const metiers = c.metiers as { code: string; ouvert: boolean }[];
    // La zinguerie suit la couverture (Greg, 9 décembre 2026).
    expect(metiers.filter((m) => m.ouvert).map((m) => m.code).sort()).toEqual(["couverture", "peinture", "zinguerie"]);
    expect(metiers.slice(0, 2).every((m) => m.ouvert)).toBe(true);
    // L'Étanchéité reste un métier à part, visible, « Bientôt ».
    for (const code of ["etancheite", "electricite", "plomberie"]) expect(metiers.find((m) => m.code === code), code).toMatchObject({ ouvert: false });
    expect(metiers.length).toBeGreaterThanOrEqual(12);
    // Aucun cul-de-sac : demander un métier fermé ramène au premier métier utilisable.
    expect((await agent.get("/v1/catalogue?metier=electricite").expect(200)).body.metier).toBe("couverture");
    expect((await agent.get("/v1/catalogue?metier=peinture").expect(200)).body.metier).toBe("peinture");
  });

  it("achats groupés : les filtres annoncent les métiers à venir et le catalogue actif permet d'ouvrir une référence", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures B", ["roofing"]);
    await agent.patch("/v1/company/profile").send({ name: "Toitures B", address: "3 rue du Port, 22500 Paimpol", siret: null, phone: null, email: null }).expect(200);
    const etat = (await agent.get("/v1/ag/etat").expect(200)).body;
    const lots = new Set((etat.produits as { lot: string }[]).map((p) => p.lot));
    // Greg, 16 novembre 2026 : la peinture a ses produits en achat groupé (murs et plafonds, façade) ; métier ouvert, ils se publient.
    expect([...lots].sort()).toEqual(["couverture", "peinture", "zinguerie"]);
    const filtres = etat.filtres as { id: string; libelle: string; ouvert: boolean }[];
    expect(filtres[0]).toEqual({ id: "couverture", libelle: "Couverture", ouvert: true });
    expect(filtres.find((f) => f.id === "zinguerie")).toEqual({ id: "zinguerie", libelle: "Zinguerie", ouvert: true });
    expect(filtres.find((f) => f.id === "electricite")?.ouvert).toBe(false);
    // Plus de libellé vague : « Isolation » et « Bois » portent le nom de leur métier.
    expect(filtres.find((f) => f.id === "isolation")?.libelle).toBe("Plâtrerie et isolation");
    expect(filtres.find((f) => f.id === "bois")?.libelle).toBe("Charpente");
    const jour = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
    const gouttiere = { type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, reception: "livraison", dateBesoin: jour };
    const refus = await agent.post("/v1/ag/compatibilite").send(gouttiere);
    expect(refus.status).toBe(400);
    expect(refus.body.error.details).toMatchObject({ reason: "non_ouvert", message: "Ce produit n'est pas encore au catalogue des achats groupés de ton département : il reste dans ton quantitatif." });
    // Greg, 29 novembre 2026 : seul le catalogue ACTIF se groupe ; sans famille activée, même un métier ouvert est refusé.
    const ardoise = { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, reception: "livraison", dateBesoin: jour };
    expect((await agent.post("/v1/ag/compatibilite").send(ardoise)).body.error.details.reason).toBe("non_ouvert");
    const f = await ctx.prisma.agFamille.create({ data: { metier: "roofing", nom: "Ardoise", departements: ["22"], actif: true } });
    await ctx.prisma.agReference.create({ data: { familleId: f.id, libelle: "Ardoise naturelle 32 × 22 · Espagne · 1er choix", type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" } });
    expect((await agent.post("/v1/ag/compatibilite").send(ardoise)).status).toBe(200);
    // L'ouverture dans le catalogue régional suffit, y compris si le métier n'est pas ouvert à l'inscription.
    const zinguerie = await ctx.prisma.agFamille.create({ data: { metier: "zinguerie", nom: "Gouttières", departements: ["22"], actif: true } });
    await ctx.prisma.agReference.create({ data: { familleId: zinguerie.id, libelle: "Gouttière zinc dév. 33", type: gouttiere.type, attributs: gouttiere.attributs, uniteComparaison: "m" } });
    const active = (await agent.post("/v1/ag/compatibilite").send(gouttiere).expect(200)).body;
    expect(active.session).toMatchObject({ famille: "Gouttières", reference: "Gouttière zinc dév. 33" });
    const etatActif = (await agent.get("/v1/ag/etat").expect(200)).body;
    expect(etatActif.filtres).toContainEqual({ id: "zinguerie", libelle: "Zinguerie", ouvert: true });
  });
});
