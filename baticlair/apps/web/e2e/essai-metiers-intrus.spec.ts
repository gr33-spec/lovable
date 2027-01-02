import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * « ESSAI DES AUTRES MÉTIERS », ÉCRAN CACHÉ (décision de Greg, 24 décembre 2026) : `/essai-metiers` n'existe que pour un
 * compte de test (interrupteur allumé, e-mail vérifié et dans la liste). Pour tout autre compte : « Page introuvable »,
 * sans un mot qui dise qu'un autre métier se prépare, et aucun lien vers cet écran nulle part dans l'app.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function inscrire(page: Page, email: string) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
}

const aucunLien = async (page: Page) => expect(page.locator('a[href*="essai-metiers"]')).toHaveCount(0);

test("un compte normal ne voit jamais l'essai des autres métiers : page introuvable, aucun lien", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `artisan-${unique()}@example.fr`;
  await inscrire(page, email);
  // Même avec un e-mail confirmé, un compte hors de la liste des comptes de test ne voit rien.
  await confirmerEmail(page, email);

  // L'accueil, le menu « + », le menu du compte et le profil : aucun lien vers l'écran caché.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ })).toBeVisible();
  await aucunLien(page);
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await nav.getByRole("button", { name: "Créer" }).click();
    await expect(page.getByRole("dialog", { name: "Créer" })).toBeVisible();
    await aucunLien(page);
    await page.keyboard.press("Escape");
  }
  await page.getByRole("button", { name: "Mon menu" }).click();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
  await aucunLien(page);
  await page.keyboard.press("Escape");
  await page.goto("/compte");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await aucunLien(page);

  // L'adresse tapée à la main : la page « introuvable » de l'app, et pas un mot de plus.
  await page.goto("/essai-metiers");
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Retour à l'accueil" })).toBeVisible();
  const texte = (await page.locator("body").innerText()).toLowerCase();
  for (const mot of ["métiers à l'essai", "zinguerie", "charpente"]) expect(texte).not.toContain(mot);
});

test("un compte de test voit l'écran, décrit une gouttière et lit sa liste", async ({ page }, info) => {
  test.setTimeout(120_000);
  // Les comptes de test des parcours : `COMPTES_TEST_METIERS` de `playwright.config.ts` (un par projet).
  const email = `essai-metiers-${info.project.name}@example.fr`;
  await inscrire(page, email);
  await confirmerEmail(page, email);
  await page.goto("/essai-metiers");
  await expect(page.getByText("Métiers à l'essai · visible seulement par les comptes de test")).toBeVisible();
  await expect(page.getByText("Dis-moi ton chantier.")).toBeVisible();
  await page.getByLabel("Ta réponse").fill("12 m de gouttière zinc demi-ronde de 25, 1 tronçon, 1 naissance, 0 angle");
  await page.keyboard.press("Enter");
  // La conversation continue tant que Mobiiz a une question : « Je ne sais pas » ferme chacune.
  const jsp = page.getByRole("button", { name: "Je ne sais pas", exact: true });
  const etroit = (page.viewportSize()?.width ?? 0) < 1024;
  const liste = page.locator("[data-liste-essai]:visible");
  for (let i = 0; i < 12; i++) {
    await expect(page.getByText("Je regarde…")).toHaveCount(0);
    if (!(await jsp.isVisible().catch(() => false))) break;
    await jsp.click();
  }
  if (etroit) await page.getByRole("button", { name: /^Ma liste · \d+ lignes?$/ }).click();
  await expect(liste).toContainText("3 longueurs de 4 m");
  // Rien ne déborde : pas de défilement horizontal.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // Un rechargement garde la fiche et le fil.
  await page.reload();
  if (etroit) await page.getByRole("button", { name: /^Ma liste · \d+ lignes?$/ }).click();
  await expect(liste).toContainText("3 longueurs de 4 m");
});
