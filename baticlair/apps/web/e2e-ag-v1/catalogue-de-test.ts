import { expect, type Page } from "@playwright/test";

/**
 * RÈGLE CHANGÉE (Greg, 29 novembre 2026) : seul le catalogue ACTIF de l'admin se groupe ; plus jamais d'achat libre. Un
 * parcours qui publie un besoin ouvre d'abord un catalogue de test dans SON département (une référence ouverte par produit),
 * par la route réservée aux tests (404 en ligne).
 */
export async function ouvrirCatalogueDeTest(page: Page, codePostal: string) {
  const departement = codePostal.slice(0, 2);
  const r = await page.request.post("/v1/internal/test/catalogue-groupe", { data: { departement }, headers: { authorization: "Bearer e2e-secret-de-la-tache" } });
  expect(r.status(), "catalogue de test").toBe(200);
  // Le groupé s'ouvre département par département (Greg, 26 décembre 2026) : le département du parcours est ouvert aussi.
  const o = await page.request.post("/v1/internal/test/ouverture-groupe", { data: { departement, ouvert: true }, headers: { authorization: "Bearer e2e-secret-de-la-tache" } });
  expect(o.status(), "département ouvert au groupé").toBe(200);
}
