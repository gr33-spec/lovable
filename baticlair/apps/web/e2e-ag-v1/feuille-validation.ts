import type { Page } from "@playwright/test";

/**
 * « Tu t'apprêtes à valider » (Greg, 18 décembre 2026) : chaque publication dans un groupé passe par cette feuille. Les
 * parcours qui ne la regardent pas la valident d'eux-mêmes (le code fixe du test s'il est demandé, les cases cochées).
 */
export async function validerLaFeuilleSiElleSOuvre(page: Page): Promise<void> {
  const feuille = page.getByRole("dialog", { name: "Tu t'apprêtes à valider" });
  await page.addLocatorHandler(feuille, async () => {
    const valider = feuille.getByRole("button", { name: "Valider", exact: true });
    await valider.waitFor();
    const code = feuille.getByLabel(/^Code reçu par SMS/);
    if (await code.count()) await code.fill("123456");
    for (const c of await feuille.getByRole("checkbox").all()) await c.check();
    await valider.click();
  });
}
