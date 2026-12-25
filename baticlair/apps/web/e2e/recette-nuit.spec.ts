import { expect, test, type Page } from "@playwright/test";

/** RECETTE DE NUIT (25 décembre 2026) : petits défauts vus sur téléphone et ordinateur, qui ne doivent pas revenir. */
// Le service worker répondrait à côté de la panne simulée.
test.use({ serviceWorkers: "block" });
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");

async function inscrire(page: Page, entreprise: string) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
}

test("page d'accueil : Échap referme le menu replié et rend le clavier à son bouton", async ({ page }) => {
  await page.setViewportSize({ width: 683, height: 768 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await expect(page.getByRole("button", { name: "Fermer le menu" })).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Ouvrir le menu" })).toBeFocused();
});

test("recadrer le logo : un nom d'entreprise long ne pousse aucun bouton hors de l'écran", async ({ page }) => {
  await inscrire(page, "Toitures Zinguerie Charpente du Trégor et du Goëlo, Père, Fils et Associés");
  await page.goto("/compte/apparence");
  await page.getByLabel("Ajouter un logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  const cadrage = page.getByRole("dialog", { name: "Recadrer mon logo" });
  await expect(cadrage.getByRole("img", { name: "Aperçu du logo recadré" })).toBeVisible();
  const fenetre = (await cadrage.boundingBox())!;
  for (const nom of ["Annuler", "Utiliser ce logo", "Tout le logo"]) {
    const b = (await cadrage.getByRole("button", { name: nom }).boundingBox())!;
    expect(b.x + b.width, nom).toBeLessThanOrEqual(fenetre.x + fenetre.width);
  }
});

test("achats groupés en panne : Demandes le dit et « Réessayer » suffit", async ({ page }) => {
  await inscrire(page, `Toitures ${unique()}`);
  let panne = true;
  await page.route("**/v1/ag/etat", (route) => (panne ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error" } }) }) : route.continue()));
  await page.goto("/demandes?type=groupees");
  await expect(page.getByText("Les achats groupés ne répondent pas")).toBeVisible({ timeout: 15_000 });
  panne = false;
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("Les achats groupés ne répondent pas")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Groupées" })).toHaveAttribute("aria-selected", "true");
});
