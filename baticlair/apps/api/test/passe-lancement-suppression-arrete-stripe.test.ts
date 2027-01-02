import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AbonnementService, HttpStripeClient } from "../src/modules/abonnement/index.js";
import { AccountData } from "../src/modules/privacy/infrastructure/account-data.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * PASSE AVANT LANCEMENT (1er janvier 2027) : supprimer son compte arrête l'abonnement chez Stripe AVANT d'effacer quoi que ce soit
 * (CGU, article 15.6). Avant : l'abonnement était effacé en base, Stripe n'en savait rien, la carte restait prélevée.
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
  await resetDatabase(ctx.prisma);
});
afterAll(async () => {
  await ctx.app.close();
});

describe("suppression du compte et abonnement Stripe", () => {
  it("le client Stripe arrête l'abonnement tout de suite (DELETE)", async () => {
    const appels: { url: string; method: string }[] = [];
    const fetcher = async (url: string, init: { method: string }) => {
      appels.push({ url, method: init.method });
      return { ok: true, status: 200, json: async () => ({}) };
    };
    await new HttpStripeClient({ secretKey: "sk_test_x", prix: { pro: "price_1990", promax: null }, taxRateId: null }, fetcher).resilierToutDeSuite("sub_1");
    expect(appels).toEqual([{ url: "https://api.stripe.com/v1/subscriptions/sub_1", method: "DELETE" }]);
  });

  it("l'abonnement est arrêté avant l'effacement ; si Stripe refuse, rien n'est effacé", async () => {
    const a = await signUpWithCompany(ctx.app, "suppr-stripe@example.com", "Toitures Suppr");
    const userId = (await ctx.prisma.user.findFirstOrThrow({ where: { email: "suppr-stripe@example.com" } })).id;
    const vus: string[] = [];
    await expect(
      new AccountData(ctx.prisma, async (companyId) => {
        vus.push(companyId);
        throw new Error("Stripe subscriptions/sub_a : 500");
      }).delete(userId),
    ).rejects.toThrow(/Stripe/);
    expect(vus).toEqual([a.companyId]);
    expect(await ctx.prisma.user.count({ where: { id: userId } })).toBe(1);
    expect(await ctx.prisma.company.count({ where: { id: a.companyId } })).toBe(1);

    const ordre: string[] = [];
    await new AccountData(ctx.prisma, async () => {
      ordre.push(`arrêt (entreprise encore là : ${await ctx.prisma.company.count({ where: { id: a.companyId } })})`);
    }).delete(userId);
    expect(ordre).toEqual(["arrêt (entreprise encore là : 1)"]);
    expect(await ctx.prisma.company.count({ where: { id: a.companyId } })).toBe(0);
  });

  it("le service : rien à arrêter sans abonnement Stripe ; un abonnement Stripe actif part chez Stripe ; déjà arrêté = pas d'erreur", async () => {
    const b = await signUpWithCompany(ctx.app, "suppr-stripe-2@example.com", "Toitures Suppr 2");
    const service = ctx.app.get(AbonnementService);
    await expect(service.arreterAvantSuppression(b.companyId)).resolves.toBeUndefined();
    await ctx.prisma.abonnement.upsert({ where: { companyId: b.companyId }, create: { companyId: b.companyId, statut: "actif", fournisseur: "stripe", stripeSubscriptionId: "sub_suppr" }, update: { statut: "actif", fournisseur: "stripe", stripeSubscriptionId: "sub_suppr" } });
    const arretes: string[] = [];
    const double = (stripe: unknown): AbonnementService => {
      const s = Object.create(service) as AbonnementService;
      Object.defineProperty(s, "stripe", { value: stripe });
      return s;
    };
    const avec = (resilierToutDeSuite: (id: string) => Promise<void>) => double({ resilierToutDeSuite });
    await avec(async (id) => void arretes.push(id)).arreterAvantSuppression(b.companyId);
    expect(arretes).toEqual(["sub_suppr"]);
    await expect(avec(async () => Promise.reject(new Error("Stripe subscriptions/sub_suppr : 404 No such subscription"))).arreterAvantSuppression(b.companyId)).resolves.toBeUndefined();
    await expect(avec(async () => Promise.reject(new Error("Stripe subscriptions/sub_suppr : 500"))).arreterAvantSuppression(b.companyId)).rejects.toThrow(/500/);
    // Stripe pas branché alors qu'un abonnement Stripe est actif : on ne supprime pas en silence.
    await expect(double(null).arreterAvantSuppression(b.companyId)).rejects.toThrow(/Stripe/);
  });
});
