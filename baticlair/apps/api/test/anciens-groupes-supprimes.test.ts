import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * ANCIEN SUPPRIMÉ (Greg, 30 novembre 2026 : « supprime dès maintenant pour de bon les anciens modules du groupé et leurs
 * tests ») : l'achat groupé d'octobre (`/v1/achats-groupes`), la commande du mois et ses grilles, les lots et leur page de
 * réponse, le regroupement négocié et le chasseur, le rapprochement continu, la boucle du négoce, la reconfirmation et
 * l'offre saisie à la main du groupé libre, l'admin de l'ancien groupé, les familles de la supervision, les tâches
 * planifiées qui les faisaient tourner. Le seul achat groupé est celui des sessions (`/v1/ag`). Chaque ancien chemin
 * répond 404, connecté ou non ; les routes gardées répondent toujours.
 */
let ctx: TestContext;
const avant = process.env.CRON_SECRET;
beforeAll(async () => {
  process.env.CRON_SECRET = "secret-de-la-tache";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  if (avant === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = avant;
});

const ID = "00000000-0000-4000-8000-000000000000";
/** Les anciens chemins, connectés (l'artisan, l'admin). */
const ANCIENS: [string, string][] = [
  ["GET", "/v1/achats-groupes"],
  ["GET", "/v1/achats-groupes/catalogue"],
  ["POST", "/v1/achats-groupes"],
  ["GET", `/v1/achats-groupes/${ID}`],
  ["POST", `/v1/achats-groupes/${ID}/reconfirmer`],
  ["POST", `/v1/achats-groupes/${ID}/commander`],
  ["GET", "/v1/commande-du-mois"],
  ["POST", `/v1/projects/${ID}/commande-du-mois`],
  ["GET", "/v1/admin/commande-du-mois/config"],
  ["GET", "/v1/admin/groupe"],
  ["GET", "/v1/admin/groupe/factures.csv"],
  ["GET", "/v1/regroupement/mode"],
  ["GET", "/v1/negocie"],
  ["GET", `/v1/projects/${ID}/negocie/lignes`],
  ["POST", "/v1/negocie/besoins"],
  ["GET", "/v1/chasseur/statut"],
  ["GET", "/v1/chasseur/regroupements"],
  ["GET", "/v1/regroupements"],
  ["GET", `/v1/projects/${ID}/regroupements/lignes`],
  ["GET", `/v1/projects/${ID}/rapprochement`],
  ["GET", "/v1/rapprochements/actions"],
  ["POST", "/v1/groupe/negoces/boucle"],
  ["POST", `/v1/ag/besoins/${ID}/reconfirmation`],
  ["POST", `/v1/ag/besoins/${ID}/date`],
  ["POST", `/v1/ag/besoins/${ID}/offre/commande`],
  ["POST", `/v1/ag/besoins/${ID}/offre/refus`],
  ["GET", "/v1/admin/ag/achats"],
  ["GET", "/v1/admin/pilotage/familles"],
  ["GET", "/v1/me/alertes-achats-groupes"],
];
/** Les anciens chemins sans compte (négoce par lien, tâches planifiées). */
const ANCIENS_PUBLICS: [string, string][] = [
  ["GET", "/v1/grille/jeton-quelconque"],
  ["POST", "/v1/grille/jeton-quelconque"],
  ["GET", "/v1/reponse/jeton-quelconque"],
  ["GET", "/v1/internal/commande-du-mois"],
  ["GET", "/v1/internal/rapport-mensuel"],
  ["GET", "/v1/internal/groupe/regrouper"],
  ["GET", "/v1/internal/negocie"],
  ["GET", "/v1/internal/achats-groupes"],
  ["POST", "/v1/internal/demo/jeu"],
  ["POST", "/v1/internal/test/mode-regroupement"],
];

describe("les anciens achats groupés n'existent plus", { timeout: 120_000 }, () => {
  it("chaque ancien chemin répond 404, connecté ou non, tâche planifiée comprise", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "ancien@toitures.fr", "Toitures Ancien");
    const appel = (a: request.Agent | ReturnType<typeof request>, m: string, url: string) => {
      const r = m === "GET" ? a.get(url) : a.post(url).send({});
      return r.set("authorization", "Bearer secret-de-la-tache");
    };
    const restants: string[] = [];
    for (const [m, url] of ANCIENS) {
      const r = await appel(agent, m, url);
      if (r.status !== 404) restants.push(`${m} ${url} → ${r.status}`);
    }
    for (const [m, url] of ANCIENS_PUBLICS) {
      const r = await appel(request(ctx.app.getHttpServer()), m, url);
      if (r.status !== 404) restants.push(`${m} ${url} → ${r.status}`);
    }
    expect(restants).toEqual([]);
  });

  it("ce qui reste répond : l'achat groupé des sessions, le tarif public, la tâche des sessions", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "garde@toitures.fr", "Toitures Garde");
    for (const u of ["/v1/ag/etat", "/v1/ag/besoins"]) expect([u, (await agent.get(u)).status]).toEqual([u, 200]);
    expect((await request(ctx.app.getHttpServer()).get("/v1/public/tarif")).status).toBe(200);
    expect((await request(ctx.app.getHttpServer()).get("/v1/internal/achats-groupes-v1/rappels").set("authorization", "Bearer secret-de-la-tache")).status).toBe(200);
  });
});
