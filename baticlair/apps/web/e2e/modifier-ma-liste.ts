import { expect, type Page } from "@playwright/test";

/** « Modifier » sur la liste, puis « Parler » (Greg, 26 décembre 2026 : il choisit). Après l'envoi, la discussion écrite s'ouvre directement. */
export async function parlerDepuisLaListe(page: Page) {
  await page.getByRole("button", { name: "Modifier ma liste avec Mobiiz" }).click();
  const choix = page.getByRole("dialog", { name: "Modifier ma liste" });
  await expect(choix.or(page.getByRole("dialog", { name: "Assistant Mobiiz" })).first()).toBeVisible();
  if (await choix.isVisible()) await choix.getByRole("button", { name: "Parler avec Mobiiz" }).click();
}
