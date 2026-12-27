import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * UN RETOUR = UNE SORTIE (Greg, 27 décembre 2026, iPhone : « j'ai dû toucher Quitter trois fois » dans « Ma liste »). Chaque
 * parcours échoue si un retour (bouton de l'écran, retour du téléphone, geste de balayage, « précédent ») demande plus d'un geste.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function compteNeuf(page: Page) {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Exemple");
  await page.getByLabel("Nom de ton entreprise").fill(`Couverture ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  const email = `artisan-${unique()}@example.fr`;
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await confirmerEmail(page, email);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/chantiers/nouveau");
  await expect(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).toHaveCount(0);
}

/** Comme sur iPhone : le navigateur ne fait le retour demandé par la page qu'un instant après. */
const retourLent = (page: Page) =>
  page.addInitScript(() => {
    const vrai = History.prototype.back;
    History.prototype.back = function (this: History) {
      setTimeout(() => vrai.call(this), 120);
    };
  });

const maListe = (page: Page) => page.getByRole("dialog", { name: "Saisir ma liste" });
const choix = (page: Page) => page.getByRole("heading", { name: "Nouveau quantitatif", level: 1 });

const feuille = (page: Page) => page.getByRole("dialog", { name: /^Va avec/ });

/** Des matériaux du catalogue ; la feuille « Va avec » fermée de toutes les façons : « Plus tard », la croix, le retour du téléphone. */
async function remplir(page: Page, n = 8) {
  const ecran = maListe(page);
  await expect(ecran.getByText("Chargement du catalogue…")).toHaveCount(0);
  const articles: [string, string, string][] = [
    ["ardoise 32x22", "Ardoise naturelle", "Espagne 1er choix"],
    ["ardoise 30x20", "Ardoise naturelle", "Espagne 1er choix"],
  ];
  for (let i = 0; i < n; i++) {
    const [cherche, produit, variante] = articles[i % 2]!;
    await ecran.getByLabel("Rechercher un matériau").fill(cherche);
    const carte = ecran.getByRole("region", { name: "Ardoises" }).getByRole("listitem").filter({ has: page.getByRole("button", { name: produit, exact: true }) });
    await carte.getByRole("button", { name: produit, exact: true }).click();
    const v = carte.getByRole("button", { name: variante, exact: true });
    if (await v.count()) await v.click();
    await ecran.getByLabel(/^Quantité de Ardoise/).first().fill(String(100 + i));
    await ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
    await expect(feuille(page)).toBeVisible();
    if (i % 4 === 0) await feuille(page).getByRole("button", { name: "Fermer" }).click();
    else if (i % 4 === 1) await page.goBack();
    else if (i % 4 === 2) await feuille(page).getByRole("button", { name: "Plus tard" }).click();
    else await page.keyboard.press("Escape");
    await expect(feuille(page)).toHaveCount(0);
    await page.waitForTimeout(550);
  }
}

test("« Ma liste », huit matériaux : le retour du téléphone sort du premier coup, le brouillon revient à l'identique @safari", async ({ page }) => {
  test.setTimeout(150_000);
  await retourLent(page);
  await compteNeuf(page);
  await page.getByRole("link", { name: /Je saisis ma liste/ }).click();
  await remplir(page);
  // L'artisan va vite : la feuille rouverte aussitôt fermée, dix fois de suite, avant que le navigateur ait fini.
  await page.evaluate(async () => {
    const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const bouton = (t: string) => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").includes(t) && b.offsetParent !== null);
    for (let i = 0; i < 10; i++) {
      bouton("Voir ce qui va avec")?.click();
      await attendre(i % 2 ? 0 : 30);
      document.querySelector<HTMLButtonElement>('[role="dialog"][aria-label^="Va avec"] button[aria-label="Fermer"]')?.click();
      await attendre(0);
    }
  });
  await expect(feuille(page)).toHaveCount(0);
  await page.waitForTimeout(1500);
  const avant = await maListe(page).getByRole("region", { name: "Ma liste en cours" }).filter({ visible: true }).innerText();
  // Un seul retour du téléphone : dehors, sans question, avec le mot en bas.
  await page.goBack();
  await expect(maListe(page)).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(choix(page)).toBeVisible();
  await expect(page.getByText("Brouillon gardé : tu le retrouves dans Saisir ma liste")).toBeVisible();
  // Revenu aussitôt : la liste à l'identique ; puis le bouton « Retour » de l'écran, un seul toucher aussi.
  await page.getByRole("link", { name: /Reprendre ma liste en cours · 2 matériaux/ }).click();
  await expect.poll(() => maListe(page).getByRole("region", { name: "Ma liste en cours" }).filter({ visible: true }).innerText()).toBe(avant);
  await maListe(page).getByRole("button", { name: "Retour" }).click();
  await expect(maListe(page)).toHaveCount(0);
  await expect(choix(page)).toBeVisible();
  // Et de là, encore un seul retour : l'accueil d'où l'on venait, jamais « Ma liste » de nouveau.
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("la page rechargée feuille ouverte, une page ouverte par son adresse, une liste créée : jamais un retour pour rien @safari", async ({ page }) => {
  test.setTimeout(150_000);
  await retourLent(page);
  await compteNeuf(page);
  await page.getByRole("link", { name: /Je saisis ma liste/ }).click();
  await remplir(page, 1);
  // Le téléphone recharge la page pendant que la feuille est ouverte.
  await maListe(page).getByRole("button", { name: "Voir ce qui va avec" }).filter({ visible: true }).first().click();
  await expect(feuille(page)).toBeVisible();
  await page.reload();
  await expect(maListe(page).getByRole("region", { name: "Ma liste en cours" }).filter({ visible: true })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.goBack();
  await expect(maListe(page)).toHaveCount(0);
  await expect(choix(page)).toBeVisible();
  // La liste créée remplace la saisie : du chantier, un retour ne rouvre pas une saisie vide.
  await page.getByRole("link", { name: /Reprendre ma liste/ }).click();
  await page.getByRole("button", { name: /^Créer le quantitatif/ }).filter({ visible: true }).click();
  await page.waitForURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 30_000 });
  await expect(page.getByText(/Ardoise naturelle 32×22/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Brouillon gardé")).toHaveCount(0);

  // L'aperçu et « Modifier l'e-mail » : un retour ferme l'un, un retour ferme l'autre, on est toujours sur le chantier.
  const chantier = page.url();
  await page.getByRole("button", { name: "Aperçu" }).filter({ visible: true }).first().click();
  const apercu = page.getByRole("dialog", { name: /fournisseur/i });
  await expect(apercu).toBeVisible();
  await apercu.getByRole("tab", { name: "L'e-mail" }).click();
  await apercu.getByRole("button", { name: "Modifier l'e-mail" }).click();
  await expect(apercu.getByRole("textbox")).toBeVisible();
  await page.goBack();
  await expect(apercu.getByRole("textbox")).toHaveCount(0);
  await expect(apercu).toBeVisible();
  await page.goBack();
  await expect(apercu).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe(new URL(chantier).pathname);
  await page.waitForTimeout(400);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(maListe(page)).toHaveCount(0);

  // Mon site : une rubrique ouverte (téléphone) se ferme au retour ; un second retour sort de Mon site.
  await page.goto("/");
  await page.goto("/mon-site");
  const rubrique = page.getByRole("dialog", { name: "Rubrique Photos" });
  await page.getByRole("tab", { name: "Photos" }).click();
  if (page.viewportSize()!.width < 768) {
    await expect(rubrique).toBeVisible();
    await page.goBack();
    await expect(rubrique).toHaveCount(0);
    await expect(page).toHaveURL(/mon-site/);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);

  // Messages, Groupés, puis le menu : ouvert, fermé, un seul retour ramène à l'écran d'avant.
  for (const adresse of ["/messages", "/achats-groupes"]) {
    await page.goto(adresse);
    const menu = page.getByRole("button", { name: /menu/i }).filter({ visible: true }).first();
    await menu.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.waitForTimeout(300);
    await page.goBack();
    await expect(page).not.toHaveURL(new RegExp(adresse));
    await page.goto("/");
  }
});
