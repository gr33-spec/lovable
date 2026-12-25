import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { continuerQuandLesSuggestionsSOuvrent, zoneDesQuestions } from "./discussion";

/**
 * RETROUVER SON QUANTITATIF EN 2 SECONDES (Greg, 24 décembre 2026, retour terrain iPhone) : rien ne se perd, les retours,
 * « Reprendre », la carte (nom parlant, commune, date, état, lignes), la recherche, trois étiquettes, le tri.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const DESCRIPTION = "Réfection ardoise 32x22, 2 pans de 60 m², 12 m de gouttière zinc, le chantier est à Paimpol";
const TITRE = "Réfection ardoise 32×22 · 2 pans";
const capture = (page: Page, nom: string, projet: string) => (process.env.CAPTURES ? page.screenshot({ path: path.join(process.env.CAPTURES, `${nom}-${projet}.png`) }) : Promise.resolve());

async function signUp(page: Page) {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`retrouver-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
}

const parApi = (page: Page, method: string, url: string, body: unknown) =>
  page.evaluate(
    async ({ method, url, body }) => {
      const c = localStorage.getItem("baticlair.companyId");
      const r = await fetch(url, { method, headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, body: JSON.stringify(body) });
      return { status: r.status, body: (await r.json().catch(() => null)) as { id: string; projetId: string } };
    },
    { method, url, body },
  );

test("sorti d'une conversation, on la retrouve en un toucher : Retour, « Reprendre », la carte, la recherche, le tri, le nom", { tag: "@safari" }, async ({ page }, info) => {
  test.setTimeout(180_000);
  await signUp(page);
  for (const [libelle, nom] of [["Volige sapin 18x200", "Abri de jardin"], ["Tuile plate 17x27", "Zinguerie Morvan"]] as const) {
    const q = await parApi(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle, quantite: "40", unite: "pièces" }], reference: nom });
    expect(q.status).toBe(201);
  }
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await ecran.getByRole("textbox", { name: "Ton message" }).fill(DESCRIPTION);
  await ecran.getByRole("button", { name: "Envoyer le message" }).click();
  const questions = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  await expect(questions).toBeVisible({ timeout: 60_000 });
  const adresse = new URL(page.url()).pathname;

  // 2. De la conversation, « Retour » mène à la liste ; le retour du téléphone ramène dans la conversation, à l'identique.
  await questions.getByRole("button", { name: /^(Retour|Fermer|Quitter)/ }).first().click();
  await expect(page).toHaveURL(/\/demandes$/);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(adresse));
  await expect(zoneDesQuestions(page).getByText(DESCRIPTION)).toBeVisible({ timeout: 30_000 });
  await questions.getByRole("button", { name: /^(Retour|Fermer|Quitter)/ }).first().click();
  await expect(page).toHaveURL(/\/demandes$/);

  // 4. La carte : nom parlant, commune, date lisible, état, nombre de lignes ; la dernière modifiée en haut.
  const cartes = page.locator('main a[href^="/chantiers/"]').filter({ hasNotText: "Reprendre :" }).filter({ hasText: /lignes?/ });
  await expect(cartes).toHaveCount(3);
  await expect(cartes.first()).toContainText(TITRE);
  await expect(cartes.first()).toContainText("Paimpol (22500)");
  await expect(cartes.first()).toContainText("En cours");
  await expect(cartes.first()).toContainText(/\d+ lignes · Aujourd'hui \d{2}:\d{2}/);
  await capture(page, "liste", info.project.name);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  // 5. Trois étiquettes, un tri, la recherche par matériau.
  await expect(page.getByRole("group", { name: "Filtrer" }).getByRole("button")).toHaveText(["Tous", "En cours", "Envoyés"]);
  await page.getByRole("button", { name: "Envoyés", exact: true }).click();
  await expect(page.getByText("Aucun quantitatif envoyé")).toBeVisible();
  await page.getByRole("button", { name: "Tous", exact: true }).click();
  await page.getByRole("button", { name: /^Tri : récents/ }).click();
  await expect(cartes.first()).toContainText("Abri de jardin");
  await page.getByRole("button", { name: /^Tri : A à Z/ }).click();
  await expect(cartes.first()).toContainText(TITRE);
  await page.getByRole("searchbox").fill("volige");
  await expect(cartes).toHaveCount(1);
  await expect(cartes.first()).toContainText("Abri de jardin");
  await page.getByRole("searchbox").fill("");
  await expect(cartes).toHaveCount(3);

  // Le nom se change d'un geste, sur la carte.
  await page.getByRole("button", { name: `Renommer : ${TITRE}` }).click();
  await page.getByLabel("Nom du quantitatif").fill("Longère de Marcel");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(cartes.first()).toContainText("Longère de Marcel");

  // 3. « Reprendre » sur l'accueil et en haut de Demandes : la conversation se rouvre directement.
  for (const ecranDeDepart of ["/", "/demandes"]) {
    await page.goto(ecranDeDepart);
    const reprendre = page.getByRole("link", { name: "Reprendre : Longère de Marcel" });
    await expect(reprendre).toBeVisible({ timeout: 15_000 });
    await expect(reprendre).toContainText(/à l'instant|il y a \d+ min/);
    if (ecranDeDepart === "/") await capture(page, "accueil", info.project.name);
    await reprendre.click();
    await expect(zoneDesQuestions(page).getByText(DESCRIPTION)).toBeVisible({ timeout: 30_000 });
  }
});

test("une liste prête : « Reprendre » rouvre la discussion, sa flèche mène à la liste des quantitatifs", { tag: "@safari" }, async ({ page }) => {
  await signUp(page);
  const q = await parApi(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Vis inox 4×40", quantite: "2", unite: "boîtes" }], reference: "Petit dépannage" });
  expect(q.status).toBe(201);
  await page.goto("/demandes");
  await page.getByRole("link", { name: "Reprendre : Petit dépannage" }).click();
  const discussion = page.getByRole("dialog", { name: "Assistant Mobiiz" });
  await expect(discussion).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(new RegExp(`/chantiers/${q.body.projetId}$`));
  await discussion.getByRole("button", { name: /^(Retour|Fermer|Quitter)/ }).first().click();
  await expect(page).toHaveURL(/\/demandes$/);
});
