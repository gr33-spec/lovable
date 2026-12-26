/**
 * « CONTINUER AVEC GOOGLE » (Greg, 19 décembre 2026) : branché seulement quand la clé Google est posée ; la page publique
 * de santé le dit (`features.google`) pour que la page Connexion montre le bouton ; le lien part chez Google avec
 * l'adresse de retour de l'API ; jamais une création de compte par Google (`disableImplicitSignUp`). Aucun appel réel à
 * Google : seul le lien est fabriqué.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, WEB_ORIGIN, type TestContext } from "./support/test-app.js";

let ctx: TestContext;
const avant = { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET };
beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = "client-de-test.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "secret-de-test";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [cle, val] of [["GOOGLE_CLIENT_ID", avant.id], ["GOOGLE_CLIENT_SECRET", avant.secret]] as const) {
    if (val === undefined) delete process.env[cle];
    else process.env[cle] = val;
  }
});

describe("continuer avec Google", () => {
  it("la santé publique dit que Google est branché", async () => {
    const r = await request(ctx.app.getHttpServer()).get("/v1/health").expect(200);
    expect(r.body.features.google).toBe(true);
  });

  it("le lien part chez Google avec l'adresse de retour de l'API, sans création de compte", async () => {
    const r = await request(ctx.app.getHttpServer())
      .post("/v1/auth/sign-in/social")
      .set("Origin", WEB_ORIGIN)
      .send({ provider: "google", callbackURL: `${WEB_ORIGIN}/`, errorCallbackURL: `${WEB_ORIGIN}/connexion` });
    expect(r.status).toBe(200);
    const lien = new URL(r.body.url);
    expect(lien.host).toBe("accounts.google.com");
    expect(lien.searchParams.get("client_id")).toBe("client-de-test.apps.googleusercontent.com");
    expect(lien.searchParams.get("redirect_uri")).toMatch(/\/v1\/auth\/callback\/google$/);
    expect(lien.searchParams.get("prompt")).toBe("select_account");
  });
});
