import { refusAdresse } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * « TON SITE EST EN LIGNE », MAIS « VOIR » MÈNE À « PAGE INTROUVABLE » (Greg, 11 décembre 2026, captures iPhone). Cause :
 * une adresse prise avant d'être réservée (« bati-invest », nom de marque) : la page publique la refuse, l'accueil la disait
 * en ligne. Règle : une seule définition de « en ligne » (visible, pas masquée, adresse servie) pour l'accueil, Mon site et
 * le visiteur ; une adresse devenue réservée reçoit l'adresse qu'aurait une page neuve. Aucun bouton vers une page introuvable.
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

describe("un site « en ligne » l'est vraiment", () => {
  it("adresse devenue réservée : remplacée, et l'adresse donnée par l'accueil ouvre la vraie page", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "bati@example.fr", "BATI INVEST");
    await agent.get("/v1/ma-page").expect(200);
    expect(refusAdresse("bati-invest")).not.toBeNull();
    await ctx.prisma.pageEntreprise.updateMany({ data: { adresse: "bati-invest", visible: true } });
    expect((await agent.get("/v1/public/pages/bati-invest")).status).toBe(404);
    const etat = (await agent.get("/v1/ma-page/etat").expect(200)).body as { etat: string; adresse: string };
    expect(etat.etat).toBe("publie");
    expect(etat.adresse).not.toBe("bati-invest");
    expect(refusAdresse(etat.adresse) === null || /^entreprise-[0-9a-f]{8}$/.test(etat.adresse)).toBe(true);
    expect((await agent.get(`/v1/public/pages/${etat.adresse}`)).status).toBe(200);
    // Mon site donne la même adresse.
    expect(((await agent.get("/v1/ma-page").expect(200)).body as { reglages: { adresse: string } }).reglages.adresse).toBe(etat.adresse);
  });

  it("pas visible ou masqué : jamais « en ligne »", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "toits@example.fr", "Toits Martin");
    await agent.get("/v1/ma-page").expect(200);
    await ctx.prisma.pageEntreprise.updateMany({ data: { visible: true, masqueeLe: new Date() } });
    expect(((await agent.get("/v1/ma-page/etat").expect(200)).body as { etat: string }).etat).not.toBe("publie");
    await ctx.prisma.pageEntreprise.updateMany({ data: { visible: false, masqueeLe: null } });
    expect(((await agent.get("/v1/ma-page/etat").expect(200)).body as { etat: string }).etat).not.toBe("publie");
  });
});
