import { expect, test, type Page } from "@playwright/test";

/**
 * MON SITE : 6 CORRECTIONS APRÈS LE TEST DE GREG SUR IPHONE (7 décembre 2026).
 * 1. Publier = passer en Pro, sans rien refaire : le panneau, le prix de lancement et le prix normal barré, le paiement sur
 *    place (simulé), puis le site se publie tout seul et dit « Ton site est en ligne », son adresse, « Voir mon site » et
 *    « Copier le lien ». Déjà Pro : « Publier » met en ligne directement.
 * 3. « Mobiiz m'aide à l'écrire » n'existe plus.
 * 4. La zone en choix simples : « Autour de ma ville » (rayon en boutons) ou « Par départements ».
 * 5. Le carrousel des réalisations défile tout seul sur téléphone, et s'arrête au toucher.
 * Le site de test réserve la publication au Pro ; ici (réglage coupé), l'écran est mis dans l'état « pas encore Pro » en
 * réécrivant la réponse de `/v1/ma-page` ; le paiement, la publication automatique et l'adresse sont les vrais.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.CAPTURES_MON_SITE;
// Le service worker du site construit répondrait à la place de la page : la réponse réécrite ne passerait pas.
test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function inscrire(page: Page, entreprise: string) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
}

const api = (page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ({ method, url, body }) => {
      const c = localStorage.getItem("baticlair.companyId");
      const r = await fetch(url, { method, headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: r.status, body: (await r.json().catch(() => null)) as Record<string, unknown> | null };
    },
    { method, url, body },
  );

/** L'écran croit l'artisan « pas encore Pro » (la publication réservée est coupée en test). */
async function pasEncorePro(page: Page) {
  await page.route(/\/v1\/ma-page$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const r = await route.fetch();
    const corps = (await r.json()) as { publication?: { autorisee: boolean } };
    if (corps.publication) corps.publication.autorisee = false;
    await route.fulfill({ response: r, json: corps });
  });
}

/** Le parcours en 9 étapes, jusqu'à l'étape voulue (comme un artisan : « Suivant »), ou jusqu'à « Ton site est prêt ». */
async function avancer(page: Page, jusqua: "Contact" | "fin") {
  await page.goto("/mon-site?guide=1");
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if (jusqua === "Contact" && (await guide.getByRole("group", { name: "Zone d'intervention" }).isVisible())) return;
    if (jusqua === "fin" && (await guide.getByRole("button", { name: "Publier mon site" }).isVisible())) return;
    await guide.getByRole("button", { name: /^(Suivant|Choisir ce modèle)/ }).first().click();
  }
  throw new Error(`étape ${jusqua} jamais atteinte`);
}

async function derniereEtape(page: Page) {
  await avancer(page, "fin");
}

test("1. Publier sans Pro : le panneau « Passe en Pro », le prix barré, le paiement, puis le site en ligne tout seul, avec son adresse", async ({ page }, info) => {
  test.setTimeout(180_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  expect((await api(page, "PATCH", "/v1/ma-page", { accroche: "Ardoise et zinc autour de Paimpol" })).status).toBe(200);
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body!.reglages as { adresse: string }).adresse;
  await pasEncorePro(page);
  await derniereEtape(page);
  await page.getByRole("dialog", { name: "Créer ou modifier mon site" }).getByRole("button", { name: "Publier mon site" }).click();
  // MOBIIZ PRO (Greg, 7 décembre 2026) : le même composant que « Mon abonnement », un seul message.
  const panneau = page.getByRole("dialog", { name: "Mobiiz Pro" });
  await expect(panneau.getByRole("heading", { name: "Accès complet à Mobiiz", exact: true })).toBeVisible();
  const prix = panneau.getByTestId("prix-pro");
  // Mensuel choisi d'office (Greg, 8 décembre 2026).
  await expect(prix).toContainText("19,90 €");
  await expect(prix.locator("s")).toHaveText("29,90 € HT/mois");
  await panneau.getByRole("button", { name: "Passer en Pro" }).scrollIntoViewIfNeeded();
  await expect(panneau.getByRole("button", { name: "Passer en Pro" })).toBeInViewport();
  await expect(panneau.getByText(/Ton site est prêt|Plus tard/)).toHaveCount(0);
  if (CAPTURES && info.project.name === "telephone") await page.screenshot({ path: `${CAPTURES}/1-passer-en-pro.png` });
  // Fermer : rien ne change, le brouillon reste.
  await panneau.getByRole("button", { name: "Fermer" }).click();
  await expect(panneau).toHaveCount(0);
  expect(((await api(page, "GET", "/v1/ma-page")).body!.reglages as { visible: boolean; accroche: string }).accroche).toBe("Ardoise et zinc autour de Paimpol");
  // Payer : la page de paiement (simulée en test), puis le retour à « Mon site », où le site se publie tout seul.
  await page.getByRole("dialog", { name: "Créer ou modifier mon site" }).getByRole("button", { name: "Publier mon site" }).click();
  await page.unroute(/\/v1\/ma-page$/);
  await panneau.getByRole("button", { name: "Passer en Pro" }).click();
  await expect(page).toHaveURL(/\/paiement-simule\?session=sim_/);
  await page.getByRole("button", { name: "Payer", exact: true }).click();
  const enLigne = page.getByRole("dialog", { name: "Ton site est en ligne" });
  await expect(enLigne.getByRole("heading", { name: "Ton site est en ligne" })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/mon-site(\?guide=1)?$/);
  await expect(enLigne.getByTestId("adresse-en-ligne")).toContainText(`/e/${adresse}`);
  await expect(enLigne.getByRole("link", { name: "Voir mon site" })).toHaveAttribute("href", `/e/${adresse}?depuis=mon-site`);
  await expect(enLigne.getByRole("button", { name: "Copier le lien" })).toBeVisible();
  if (CAPTURES && info.project.name === "telephone") await page.screenshot({ path: `${CAPTURES}/2-site-en-ligne.png` });
  // Le site publié reprend exactement le brouillon.
  const visiteur = await page.context().browser()!.newContext({ baseURL: "http://localhost:3000" });
  const v = await visiteur.newPage();
  await v.goto(`/e/${adresse}`);
  await expect(v.getByText("Ardoise et zinc autour de Paimpol").first()).toBeVisible();
  await visiteur.close();
});

test("1. Déjà Pro (ou publication libre) : « Publier » met en ligne directement et dit l'adresse", async ({ page }) => {
  test.setTimeout(120_000);
  await inscrire(page, `Toits Le Goff ${unique()}`);
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body!.reglages as { adresse: string }).adresse;
  await derniereEtape(page);
  await page.getByRole("dialog", { name: "Créer ou modifier mon site" }).getByRole("button", { name: "Publier mon site" }).click();
  const enLigne = page.getByRole("dialog", { name: "Ton site est en ligne" });
  await expect(enLigne.getByTestId("adresse-en-ligne")).toContainText(`/e/${adresse}`);
  await expect(page.getByRole("dialog", { name: "Passer en Pro" })).toHaveCount(0);
  await enLigne.getByRole("button", { name: "Fermer" }).click();
  await expect(enLigne).toHaveCount(0);
  // « Copier le lien » de l'e-mail « Ton site est en ligne » (Greg, 9 décembre 2026) : `/mon-site?partager=1` rouvre ce
  // panneau, où le lien se copie d'un toucher ; l'adresse est nettoyée, et le fermer ne le rouvre pas.
  await page.goto("/mon-site?partager=1");
  await expect(enLigne.getByTestId("adresse-en-ligne")).toContainText(`/e/${adresse}`);
  await expect(enLigne.getByRole("button", { name: "Copier le lien" })).toBeVisible();
  await expect(page).toHaveURL(/\/mon-site$/);
  await enLigne.getByRole("button", { name: "Fermer" }).click();
  await expect(enLigne).toHaveCount(0);
});

test("4. La zone : « Autour de ma ville » (rayon en boutons) puis « Par départements » ; l'aperçu dit la phrase", async ({ page }, info) => {
  test.setTimeout(120_000);
  await inscrire(page, `Toits Kerlo ${unique()}`);
  await avancer(page, "Contact");
  const zone = page.getByRole("group", { name: "Zone d'intervention" });
  await expect(zone.getByRole("radio", { name: "Autour de ma ville" })).toHaveAttribute("aria-checked", "true");
  await zone.getByLabel("Ta commune").fill("Paimpol");
  await zone.getByRole("list", { name: "Communes proposées" }).getByRole("button", { name: "Paimpol (22500)" }).click();
  await expect(zone.getByRole("radio", { name: "30 km" })).toHaveAttribute("aria-checked", "true");
  await zone.getByRole("radio", { name: "20 km" }).click();
  await expect(zone).toContainText("Sur ton site : « Intervient dans un rayon de 20 km autour de Paimpol »");
  if (CAPTURES && info.project.name === "telephone") await page.screenshot({ path: `${CAPTURES}/3-zone-ville.png` });
  await zone.getByRole("radio", { name: "Par départements" }).click();
  await zone.getByRole("checkbox", { name: /Finistère/ }).click();
  await expect(zone).toContainText("Sur ton site : « Intervient en Côtes-d'Armor et Finistère »");
  await zone.getByLabel("Autre département").fill("morb");
  await zone.getByRole("list", { name: "Départements trouvés" }).getByRole("button", { name: "Morbihan (56)" }).click();
  await expect(zone).toContainText("« Intervient en Côtes-d'Armor, Finistère et Morbihan »");
  if (CAPTURES && info.project.name === "telephone") await page.screenshot({ path: `${CAPTURES}/4-zone-departements.png` });
  await expect.poll(async () => ((await api(page, "GET", "/v1/ma-page")).body!.reglages as { zoneIntervention: unknown }).zoneIntervention).toEqual({ mode: "departements", departements: ["22", "29", "56"] });
  // L'ancien texte libre n'existe plus.
  await expect(page.getByRole("textbox", { name: /^Zone d'intervention/ })).toHaveCount(0);
});

test("5. Le carrousel des réalisations : il défile tout seul sur téléphone, puis s'arrête au toucher", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "le carrousel est celui du téléphone");
  test.setTimeout(120_000);
  await inscrire(page, `Toits Riou ${unique()}`);
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body!.reglages as { adresse: string }).adresse;
  // Les chantiers d'exemple (marqués « Exemple ») remplissent l'aperçu : le carrousel s'y voit.
  await page.goto("/mon-site");
  await page.getByRole("button", { name: "Voir mon site" }).first().click();
  const site = page.locator("[data-testid=apercu-page]:visible").first();
  const liste = site.locator(".pe-chantiers");
  await liste.scrollIntoViewIfNeeded();
  await expect(liste.locator("> li")).toHaveCount(3);
  await expect(liste.locator("> li").first()).toHaveAttribute("data-actif", "");
  await expect(liste.locator("> li").nth(1)).toHaveAttribute("data-actif", "", { timeout: 9000 });
  // Un toucher l'arrête : plus rien ne bouge pendant 5 secondes.
  await liste.dispatchEvent("pointerdown");
  // Le défilement doux en cours finit d'abord (audit du 18/12 : avant, une attente fixe de 1,2 s, trop courte sur une
  // machine lente) : deux lectures à 300 ms d'écart donnent la même position.
  let avant = -1;
  await expect
    .poll(async () => {
      const a = await liste.evaluate((l) => l.scrollLeft);
      await page.waitForTimeout(300);
      const b = await liste.evaluate((l) => l.scrollLeft);
      avant = b;
      return a === b;
    }, { timeout: 10_000 })
    .toBe(true);
  await page.waitForTimeout(5000);
  expect(await liste.evaluate((l) => l.scrollLeft)).toBe(avant);
  // Le titre et « Voir le chantier » ne se chevauchent pas.
  const carte = liste.locator(".pe-chantier").first();
  const titre = (await carte.locator(".pe-chantier-titre").boundingBox())!;
  const voir = (await carte.locator(".pe-chantier-voir").boundingBox())!;
  expect(voir.y).toBeGreaterThanOrEqual(titre.y + titre.height - 1);
  expect(adresse).toBeTruthy();
});

test("5. « Réduire les animations » : le carrousel ne bouge jamais tout seul", async ({ browser }, info) => {
  test.skip(info.project.name !== "telephone", "le carrousel est celui du téléphone");
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", baseURL: "http://localhost:3000" });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await inscrire(page, `Toits Calme ${unique()}`);
  await page.goto("/mon-site");
  await page.getByRole("button", { name: "Voir mon site" }).first().click();
  const liste = page.locator("[data-testid=apercu-page]:visible").first().locator(".pe-chantiers");
  await liste.scrollIntoViewIfNeeded();
  await page.waitForTimeout(6000);
  expect(await liste.evaluate((l) => l.scrollLeft)).toBe(0);
  await ctx.close();
});
