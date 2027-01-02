import type { Page } from "@playwright/test";

/**
 * Greg, 9 décembre 2026 : sur téléphone, le premier article ajouté au groupé propose d'installer Mobiiz (une fois). Les
 * parcours qui ne regardent pas cette feuille la referment (« J'ai compris » sur iPhone, « Plus tard » ailleurs).
 */
export async function fermerLaFeuilleDInstallation(page: Page): Promise<void> {
  const feuille = page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  await page.addLocatorHandler(feuille, async () => {
    await feuille.getByRole("button", { name: /^(J'ai compris|Plus tard)$/ }).first().click();
  });
}
