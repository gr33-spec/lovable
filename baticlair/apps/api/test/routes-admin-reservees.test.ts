/**
 * LES ROUTES D'ADMIN SONT RÉSERVÉES AUX ADMINS (audit du 18 décembre 2026, paquet 1, point 2 : « envoyer les alertes du
 * groupé maintenant » était accessible à un artisan). Chaque route `/v1/admin/…` montée dans l'application, relevée sur
 * l'application elle-même (aucune oubliée), est appelée par un artisan connecté : toujours 403, jamais 2xx, jamais 500.
 * Un admin sans double authentification est refusé aussi (sauf l'état et le code), un admin qui l'a faite passe.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

const ADMIN = "admin-routes@example.fr";
let ctx: TestContext;
const avant = { admins: process.env.GROUPE_ADMINS, v1: process.env.ACHATS_GROUPES_V1, missions: process.env.MISSIONS_V1 };
beforeAll(async () => {
  process.env.GROUPE_ADMINS = ADMIN;
  process.env.ACHATS_GROUPES_V1 = "on";
  process.env.MISSIONS_V1 = "on";
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
  for (const [cle, val] of [["GROUPE_ADMINS", avant.admins], ["ACHATS_GROUPES_V1", avant.v1], ["MISSIONS_V1", avant.missions]] as const) {
    if (val === undefined) delete process.env[cle];
    else process.env[cle] = val;
  }
});

function routesAdmin(): { method: string; path: string }[] {
  const server = ctx.app.getHttpAdapter().getInstance() as { router?: { stack: unknown[] }; _router?: { stack: unknown[] } };
  const stack = (server.router ?? server._router)!.stack as { route?: { path: string; methods: Record<string, boolean> } }[];
  return stack
    .flatMap((l) => (l.route ? Object.keys(l.route.methods).map((m) => ({ method: m, path: l.route!.path })) : []))
    .filter((r) => r.path.startsWith("/v1/admin/") || r.path === "/v1/admin");
}

const remplir = (p: string) => p.replace(/:[A-Za-z_]+/g, "00000000-0000-4000-8000-000000000000");

describe("routes d'admin réservées", () => {
  it("un artisan reçoit un refus sur CHAQUE route d'admin", { timeout: 60_000 }, async () => {
    const artisan = await signUpWithCompany(ctx.app, "artisan-routes@example.fr", "Toitures Artisan");
    const routes = routesAdmin();
    expect(routes.length).toBeGreaterThan(50);
    expect(routes.some((r) => r.path === "/v1/admin/ag/sessions/alertes/maintenant")).toBe(true);
    const ouvertes: string[] = [];
    for (const r of routes) {
      const res = await (artisan.agent as unknown as Record<string, (u: string) => { send: (b: unknown) => Promise<{ status: number; body: { admin?: boolean } }> }>)[r.method]!(remplir(r.path)).send({});
      if (r.path === "/v1/admin/pilotage/statut") {
        expect(res.status).toBe(200);
        expect(res.body.admin).toBe(false);
        continue;
      }
      if (res.status !== 403) ouvertes.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
    }
    expect(ouvertes).toEqual([]);
  });

  it("le bouton « alertes du groupé maintenant » : refusé à l'artisan et à l'admin sans code, ouvert à l'admin avec code", async () => {
    const artisan = await signUpWithCompany(ctx.app, "artisan-alertes@example.fr", "Toitures Alertes");
    await artisan.agent.post("/v1/admin/ag/sessions/alertes/maintenant").expect(403);
    const admin = await signUpWithCompany(ctx.app, ADMIN, "Mobiiz Admin");
    const sansCode = await admin.agent.post("/v1/admin/ag/sessions/alertes/maintenant");
    expect(sansCode.status).toBe(403);
    expect(JSON.stringify(sansCode.body)).toContain("deux_facteurs_requis");
    await doubleAuthentification(ctx, admin.agent, ADMIN);
    const ok = await admin.agent.post("/v1/admin/ag/sessions/alertes/maintenant");
    expect(ok.status).toBeLessThan(300);
    const detail = (await admin.agent.get("/v1/admin/sante").expect(200)).body;
    expect(detail).toMatchObject({ db: "ok", origine: expect.any(Object), features: { alerts: expect.any(Boolean) } });
    expect(detail.features).toHaveProperty("aiKey");
    // Point 3 : le budget IA du jour, 20 € au départ, se règle dans l'admin (refusé à l'artisan par le garde).
    expect((await admin.agent.get("/v1/admin/vue/reglages/budget-ia-jour").expect(200)).body).toEqual({ eur: 20, source: "defaut" });
    await admin.agent.post("/v1/admin/vue/reglages/budget-ia-jour").send({ eur: 12.5 }).expect(200);
    expect((await admin.agent.get("/v1/admin/vue/reglages/budget-ia-jour").expect(200)).body).toEqual({ eur: 12.5, source: "admin" });
    await artisan.agent.post("/v1/admin/vue/reglages/budget-ia-jour").send({ eur: 500 }).expect(403);
    await ctx.prisma.parametreGroupe.delete({ where: { cle: "ia:budget_jour" } });
  });
});

describe("la santé du serveur, en deux niveaux (point 4)", () => {
  it("un visiteur ne lit que l'état, l'e-mail et Missions ; un artisan, les réglages de ses écrans ; l'admin, le détail", async () => {
    const request = (await import("supertest")).default;
    const anon = (await request(ctx.app.getHttpServer()).get("/v1/health").expect(200)).body;
    expect(Object.keys(anon).sort()).toEqual(["features", "status"]);
    expect(Object.keys(anon.features).sort()).toEqual(["email", "google", "missions"]);
    const artisan = await signUpWithCompany(ctx.app, "artisan-sante@example.fr", "Toitures Santé");
    const connecte = (await artisan.agent.get("/v1/health").expect(200)).body;
    expect(connecte.features).toHaveProperty("groupe");
    expect(connecte.features).not.toHaveProperty("aiKey");
    expect(connecte).not.toHaveProperty("origine");
    await artisan.agent.get("/v1/admin/sante").expect(403);
  });
});
