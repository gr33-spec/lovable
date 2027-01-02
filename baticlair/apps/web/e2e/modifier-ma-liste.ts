import { expect, type Page } from "@playwright/test";
import { conversation } from "./discussion";

/** « Modifier » sur la liste : la conversation du chantier se rouvre (Greg, 27 décembre 2026 : un seul écran). */
export async function ouvrirDepuisLaListe(page: Page) {
  await page.getByRole("button", { name: "Modifier ma liste avec Mobiiz" }).click();
  await expect(conversation(page)).toBeVisible();
}
/** … puis le gros micro jaune. */
export async function parlerDepuisLaListe(page: Page) {
  await ouvrirDepuisLaListe(page);
  await conversation(page).getByRole("button", { name: "Parler avec Mobiiz" }).click();
}
