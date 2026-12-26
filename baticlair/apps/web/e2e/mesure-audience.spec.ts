import { expect, test } from "@playwright/test";

/**
 * LA MESURE D'AUDIENCE MAISON (Greg, 18 décembre 2026) : une page publique signale sa visite au serveur (204), sans poser
 * aucun cookie ni rien garder sur l'appareil pour la mesure.
 */
test("une page publique compte sa visite, sans cookie ni stockage", async ({ page, context }) => {
  const visite = page.waitForResponse((r) => r.url().includes("/v1/public/visite") && r.request().method() === "POST");
  await page.goto("/tarifs");
  const r = await visite;
  expect(r.status()).toBe(204);
  expect(r.request().postDataJSON()).toMatchObject({ chemin: "/tarifs" });
  expect(await context.cookies()).toEqual([]);
  // Rien de la mesure sur l'appareil (le thème de la page garde son propre réglage).
  expect(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => /visit|audience|mesure/i.test(k)))).toEqual([]);
});
