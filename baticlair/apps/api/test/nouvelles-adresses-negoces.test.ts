import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NOUVELLES_ADRESSES_NEGOCES_PAR_JOUR, PHRASE_TROP_D_ADRESSES, compterNouvelleAdresseDeNegoce } from "../src/platform/garde-fous/nouvelles-adresses-negoces.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * PAS DE RELAIS DE SPAM (recette de nuit, 25 décembre 2026, faille n° 4 de l'attaquant) : un compte ajoutait autant
 * d'adresses de « négoces » qu'il voulait, puis leur écrivait. Règle : 30 nouvelles adresses par compte et par jour
 * (création d'une fiche, changement d'e-mail d'une fiche, adresse tapée dans une demande).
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
  await ctx.prisma.alerteEnvoyee.deleteMany({ where: { cle: { startsWith: "adresse-negoce:" } } });
});

describe("30 nouvelles adresses de négoces par compte et par jour", () => {
  it("la 31e fiche du jour est refusée avec une phrase claire ; un autre compte n'est pas touché", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "spam@example.fr", "Banque Sûre");
    expect(NOUVELLES_ADRESSES_NEGOCES_PAR_JOUR).toBe(30);
    let premier = "";
    for (let i = 0; i < 30; i++) {
      const r = await agent.post("/v1/suppliers").send({ name: `Cible ${i}`, email: `cible-${i}@example.fr` });
      expect(r.status).toBe(201);
      premier ||= r.body.id;
    }
    const refus = await agent.post("/v1/suppliers").send({ name: "Cible 31", email: "cible-31@example.fr" });
    expect(refus.status).toBe(429);
    expect(JSON.stringify(refus.body)).toContain(PHRASE_TROP_D_ADRESSES);
    expect(JSON.stringify(refus.body)).toContain("nouvelles_adresses_negoces");
    expect(await ctx.prisma.supplier.count({ where: { email: "cible-31@example.fr" } })).toBe(0);

    // Changer l'e-mail d'une fiche, c'est une nouvelle adresse : refusé aussi, la fiche garde son adresse.
    const change = await agent.patch(`/v1/suppliers/${premier}`).send({ email: "autre-cible@example.fr" });
    expect(change.status).toBe(429);
    expect((await ctx.prisma.supplier.findUniqueOrThrow({ where: { id: premier } })).email).toBe("cible-0@example.fr");
    // Le reste d'une fiche se modifie toujours, et une adresse déjà comptée aujourd'hui repasse.
    expect((await agent.patch(`/v1/suppliers/${premier}`).send({ name: "Cible renommée", email: "CIBLE-0@example.fr" })).status).toBe(200);

    // Supprimer une fiche ne rend pas sa place.
    expect((await agent.delete(`/v1/suppliers/${premier}`)).status).toBeLessThan(300);
    expect((await agent.post("/v1/suppliers").send({ name: "Encore", email: "encore@example.fr" })).status).toBe(429);

    const autre = await signUpWithCompany(ctx.app, "honnete@example.fr", "Toitures Martin");
    expect((await autre.agent.post("/v1/suppliers").send({ name: "Négoce", email: "negoce@example.fr" })).status).toBe(201);
  });

  it("le compte repart à zéro le lendemain (jour de Paris), jamais l'adresse en clair en base", async () => {
    const { companyId } = await signUpWithCompany(ctx.app, "jour@example.fr", "Couverture du Jour");
    const le24 = new Date("2026-12-24T10:00:00Z");
    for (let i = 0; i < 30; i++) await compterNouvelleAdresseDeNegoce(ctx.prisma, companyId, `n${i}@example.fr`, le24);
    // La même adresse, redite le même jour, ne compte pas deux fois.
    await compterNouvelleAdresseDeNegoce(ctx.prisma, companyId, "N0@example.fr ", le24);
    await expect(compterNouvelleAdresseDeNegoce(ctx.prisma, companyId, "n30@example.fr", le24)).rejects.toMatchObject({ code: "too_many_requests" });
    // 23 h 30 à Paris le 24 : encore le même jour ; 0 h 30 le 25 : un nouveau jour.
    await expect(compterNouvelleAdresseDeNegoce(ctx.prisma, companyId, "n30@example.fr", new Date("2026-12-24T22:30:00Z"))).rejects.toMatchObject({ code: "too_many_requests" });
    await compterNouvelleAdresseDeNegoce(ctx.prisma, companyId, "n30@example.fr", new Date("2026-12-24T23:30:00Z"));
    const lignes = await ctx.prisma.alerteEnvoyee.findMany({ where: { cle: { startsWith: `adresse-negoce:${companyId}:` } } });
    expect(lignes).toHaveLength(31);
    expect(lignes.map((l) => l.cle).join(" ")).not.toContain("@");
  });

  it("trente ajouts au même instant, puis un de plus : jamais plus de 30", async () => {
    const { companyId } = await signUpWithCompany(ctx.app, "rafale@example.fr", "Rafale Couverture");
    const le = new Date("2026-12-25T10:00:00Z");
    const essais = await Promise.allSettled(Array.from({ length: 40 }, (_, i) => compterNouvelleAdresseDeNegoce(ctx.prisma, companyId, `r${i}@example.fr`, le)));
    expect(essais.filter((e) => e.status === "fulfilled")).toHaveLength(30);
    expect(await ctx.prisma.alerteEnvoyee.count({ where: { cle: { startsWith: `adresse-negoce:${companyId}:` } } })).toBe(30);
  });
});
