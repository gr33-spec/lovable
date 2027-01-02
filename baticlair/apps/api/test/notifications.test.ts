import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUp, type TestContext } from "./support/test-app.js";

/**
 * RÈGLE CHANGÉE (Greg, 9 décembre 2026) : l'ancien interrupteur « Activer les notifications » et son invitation après le
 * premier envoi (§ 43.4 : un drapeau du compte, qui ne branchait pas le téléphone) sont supprimés. Seuls restent la clé
 * publique et l'abonnement de l'appareil (Web Push) ; l'installation et la question « Être prévenu des groupés ? »
 * les utilisent. Ancien supprimé : les routes répondent 404.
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

describe("notifications du téléphone : l'ancien interrupteur n'existe plus", () => {
  it("l'état, « prompted » et l'interrupteur répondent 404 ; la clé et l'abonnement de l'appareil restent", async () => {
    const agent = await signUp(ctx.app, "a@example.fr");
    expect((await agent.get("/v1/me/notifications")).status).toBe(404);
    expect((await agent.post("/v1/me/notifications/prompted")).status).toBe(404);
    expect((await agent.post("/v1/me/notifications").send({ enabled: true })).status).toBe(404);
    expect((await agent.get("/v1/me/notifications/push-key").expect(200)).body.publicKey).toMatch(/^[A-Za-z0-9_-]{40,}$/);
  });
});
