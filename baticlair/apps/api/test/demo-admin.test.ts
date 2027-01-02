import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LES GESTES DE TEST DE L'ADMIN (site de test seulement) : « Simuler un échec de paiement » et « Purger les recettes »,
 * réservés à l'admin passé par la double authentification, journalisés. L'ancien jeu de démonstration de la commande du
 * mois (jeu, clôture, réponses, résultats, tout effacer) et « Finir l'essai » sont supprimés depuis le 30 novembre 2026 :
 * leurs routes répondent 403 (geste inconnu).
 */
let ctx: TestContext;
const avant = { GROUPE: process.env.GROUPE, GROUPE_ADMINS: process.env.GROUPE_ADMINS };
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

describe("les gestes de test de l'admin", () => {
  it("refusés à un artisan, et à l'admin sans double authentification", async () => {
    const A = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures A", ["roofing"]);
    await A.agent.post("/v1/admin/pilotage/demo/purger-recettes").expect(403);
    const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
    await greg.agent.post("/v1/admin/pilotage/demo/purger-recettes").expect(403);
  });

  it("l'ancien jeu de démonstration n'existe plus ; purger les recettes et l'échec de paiement restent", async () => {
    const greg = await signUpWithCompany(ctx.app, "greg@example.fr", "Bati Invest", ["roofing"]);
    await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
    for (const ancien of ["jeu", "cloturer", "repondre", "publier", "finir-essai", "effacer"]) await greg.agent.post(`/v1/admin/pilotage/demo/${ancien}`).expect(403);
    await greg.agent.delete("/v1/admin/pilotage/demo").expect(404);
    await ctx.prisma.negoce.create({ data: { nom: "Négoce Recette", email: "delivered+negoce-se-x@resend.dev", departement: "22", familles: ["couverture"] } });
    await ctx.prisma.compteNegoce.create({ data: { email: "delivered+negoce-se-x@resend.dev", enseigne: "Négoce Recette" } });
    expect((await greg.agent.post("/v1/admin/pilotage/demo/purger-recettes").expect(200)).body).toEqual({ negoces: 1, comptesNegoce: 1 });
    await greg.agent.post("/v1/admin/pilotage/demo/echec-paiement").expect(200);
    const journal = await ctx.prisma.journalAdmin.findMany({ where: { action: "demo" }, select: { cible: true } });
    expect(journal.map((j) => j.cible)).toEqual(["purger-recettes", "echec-paiement"]);
  });
});
