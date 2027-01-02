import { expect, test, type Page } from "@playwright/test";

/**
 * « MES NÉGOCES » DANS LE MENU (Greg, 14 décembre 2026, capture iPhone) : sous « Profil et paramètres », l'entrée « Mes
 * négoces » (« Tes fournisseurs : ajouter, modifier, retirer ») ouvre la page des fournisseurs : en ajouter un, le modifier,
 * le supprimer (une fiche jamais utilisée), tout depuis cette page.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function inscrire(page: Page) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill("BATI invest");
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
}

test("le menu ouvre « Mes négoces » : ajouter, modifier, supprimer un fournisseur", async ({ page }, info) => {
  test.setTimeout(120_000);
  await inscrire(page);
  await page.getByRole("button", { name: "Mon menu" }).click();
  const entree = page.getByRole("menuitem", { name: /^Mes négoces/ });
  await expect(entree).toContainText("Tes fournisseurs : ajouter, modifier, retirer");
  await page.screenshot({ path: `test-results/menu-mes-negoces-${info.project.name}.png` });
  await entree.click();
  await expect(page).toHaveURL(/\/fournisseurs$/);
  await expect(page.getByRole("heading", { name: "Mes négoces", level: 1 })).toBeVisible();
  // Ajouter.
  await page.getByRole("button", { name: "Nouveau négoce" }).click();
  await page.getByLabel("Société").fill("Négoce Le Goff");
  await page.getByLabel("E-mail de ton commercial").fill("ventes@legoff.example");
  await page.getByRole("button", { name: "Couverture" }).click();
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText("Négoce Le Goff")).toBeVisible();
  // Modifier.
  await page.getByRole("button", { name: "Modifier Négoce Le Goff" }).click();
  await page.getByLabel("Société").fill("Négoce Le Goff Paimpol");
  await page.getByRole("button", { name: /^Enregistrer/ }).click();
  await expect(page.getByText("Négoce Le Goff Paimpol")).toBeVisible();
  // Supprimer (jamais utilisé : la suppression est possible, avec confirmation).
  await page.getByRole("button", { name: "Modifier Négoce Le Goff Paimpol" }).click();
  await page.getByRole("button", { name: "Supprimer ce négoce" }).click();
  await expect(page.getByText("Supprimer Négoce Le Goff Paimpol ? C'est définitif.")).toBeVisible();
  await page.getByRole("button", { name: /^(Supprimer|Oui, supprimer|Confirmer)/ }).last().click();
  await expect(page.getByText("Négoce Le Goff Paimpol")).toHaveCount(0);
});
