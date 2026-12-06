import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { apercuSite, editeurSite, panneauSite, rubriqueSite } from "./mon-site";

/**
 * MA PAGE MOBIIZ (Greg, 16 novembre 2026) : le parcours complet, sur téléphone (Pixel 7, et petit iPhone 375 px plus bas)
 * et sur ordinateur. L'artisan règle son site depuis l'onglet « Mon site » (modèle, couleur, textes, photo), la rend visible ;
 * un visiteur sans compte la voit (bouton « Appeler » toujours visible sur téléphone, données structurées, image
 * d'aperçu), écrit à l'entreprise et peut la signaler. Une page privée n'existe pas pour un visiteur ; un autre compte ne
 * voit rien de la page d'un autre. Thèmes clair et sombre de l'application.
 *
 * Captures (rapport) : `CAPTURES_MA_PAGE=<dossier>` écrit les trois modèles, couvreur et peintre ; sans la variable, aucune.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const PHOTO = "e2e/fixtures/chantier-toiture.jpg";

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Guide" }), async () => {
    await page.getByRole("button", { name: "Passer le guide" }).click();
  });
});

/** Inscription par métier (19 novembre 2026) : seul « Couvreur » s'inscrit ; un autre métier est posé ensuite sur le compte. */
const METIERS: Record<string, string> = { Peinture: "painting", "Plâtrerie, isolation": "drywall" };

async function inscrire(page: Page, entreprise: string, metier = "Couverture, charpente, zinguerie") {
  await page.goto("/inscription");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  // Le guide du premier passage est marqué vu : il ne s'ouvre pas sous l'éditeur, qui prend tout l'écran.
  await page.evaluate(async () => {
    const c = localStorage.getItem("baticlair.companyId");
    await fetch("/v1/me/guide/vu", { method: "POST", headers: c ? { "x-company-id": c } : {} });
  });
  const autre = METIERS[metier];
  if (autre) {
    const statut = await page.evaluate(async (trades) => {
      const c = localStorage.getItem("baticlair.companyId");
      return (await fetch("/v1/company/trades", { method: "PATCH", headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, body: JSON.stringify({ trades }) })).status;
    }, [autre]);
    expect(statut).toBe(200);
  }
}

/** Toucher un réglage du bas de l'éditeur : centré à l'écran d'abord (la barre du menu est figée en bas du téléphone). */
async function toucher(l: Locator) {
  await l.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await l.click();
}

/** Une rubrique de « Mon site » (un seul éditeur, le parcours en 7 étapes, Greg, 6 décembre 2026). */
const onglet = rubriqueSite;
const enregistre = (page: Page) => expect(page.getByText("Enregistré dans ton brouillon.").filter({ visible: true }).first()).toBeVisible();
const apercu = apercuSite;

/** Les liens d'appel réellement visibles à l'écran (Greg, 18 novembre 2026 : jamais trois à la fois). */
const appelsVisibles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('a[href^="tel:"]')].filter((a) => {
      const r = a.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(a).visibility !== "hidden";
    }).length,
  );

async function sansDefilementHorizontal(page: Page) {
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(deborde).toBeLessThanOrEqual(1);
}

async function visiteur(browser: Browser, appareil: { viewport: { width: number; height: number }; isMobile: boolean; hasTouch: boolean }) {
  const ctx = await browser.newContext({ ...appareil, baseURL: "http://localhost:3000" });
  return ctx.newPage();
}

/** Rien de l'ancien éditeur (« Modifier / Aperçu » à barre d'éléments, écran à onglets) n'est à l'écran. */
async function sansAncienEditeur(page: Page) {
  await expect(page.getByRole("dialog", { name: "Édition du site" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Éléments à modifier" })).toHaveCount(0);
  await expect(page.getByRole("tablist", { name: "Réglages du site" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Autres réglages" })).toHaveCount(0);
}

test("UN SEUL ÉDITEUR (Greg, 6 décembre 2026) : toute entrée mène au parcours en 7 étapes ; « Retour » et le retour du navigateur ramènent d'où l'on vient, jamais à l'ancien éditeur ; après publication, chaque numéro ouvre sa rubrique", async ({ page }, info) => {
  test.setTimeout(150_000);
  const telephone = info.project.name === "telephone";
  await inscrire(page, `Toits Unique ${unique()}`);
  const entree = () => (telephone ? page.getByRole("main").getByRole("link", { name: "Mon site", exact: true }) : page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Mon site" }));
  // Depuis Demandes : le menu ouvre le parcours ; « Retour » ramène à Demandes.
  await page.goto("/demandes");
  await entree().click();
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(editeurSite(page).getByText("Choisis ton modèle")).toBeVisible();
  await sansAncienEditeur(page);
  await editeurSite(page).getByRole("button", { name: "Retour" }).click();
  await expect(page).toHaveURL(/\/demandes$/);
  await sansAncienEditeur(page);
  // Depuis l'accueil, puis le retour du navigateur : l'accueil, jamais un autre éditeur ; en avant : le parcours.
  await page.goto("/");
  await entree().click();
  await expect(editeurSite(page)).toBeVisible();
  await onglet(page, "Prestations");
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(editeurSite(page)).toHaveCount(0);
  await sansAncienEditeur(page);
  await page.goForward();
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(editeurSite(page)).toBeVisible();
  await sansAncienEditeur(page);
  // Les anciennes adresses mènent au même parcours.
  for (const adresse of ["/compte/ma-page", "/mon-site?guide=1"]) {
    await page.goto(adresse);
    await expect(page).toHaveURL(/\/mon-site/);
    await expect(editeurSite(page)).toBeVisible();
    await sansAncienEditeur(page);
  }
  // Le logo de Mobiiz n'est jamais celui d'un artisan (Greg, 6 décembre 2026) : refusé, la phrase le dit.
  await onglet(page, "Photos");
  await panneauSite(page, "Photos").getByRole("region", { name: "Logo" }).locator('input[type="file"]').setInputFiles("public/marque/icone-1024.png");
  await expect(editeurSite(page).getByRole("alert").filter({ hasText: "C'est le logo de Mobiiz : ajoute ton propre logo." })).toBeVisible();
  // Publié : les sept numéros sont un accès direct, à chaque ouverture.
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  await page.goto("/mon-site");
  const etapes = editeurSite(page).getByRole("list", { name: "Étapes" }).first();
  for (const [n, nom] of [[6, "À propos"], [2, "Couleurs"], [7, "Contact"], [4, "Prestations"]] as const) {
    await etapes.getByRole("button", { name: `Étape ${n} : ${nom}` }).click();
    await expect(etapes.getByRole("button", { name: `Étape ${n} : ${nom}` })).toHaveAttribute("aria-current", "step");
    await expect(panneauSite(page, nom)).toBeVisible();
  }
  if (telephone) await page.screenshot({ path: "test-results/telephone-un-seul-editeur.png" });
});

test("Ma page : réglée depuis le profil, privée par défaut, publiée, vue par un visiteur, contact et signalement", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const nom = `Toits Martin ${unique()}`;
  await inscrire(page, nom);
  // « Mon site » : la colonne sur ordinateur, le globe de l'en-tête sur téléphone (Greg, 18 novembre 2026) ; plus
  // d'entrée « Ma page » dans le Profil.
  await (info.project.name === "telephone" ? page.getByRole("main").getByRole("link", { name: "Mon site", exact: true }) : page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Mon site" })).click();
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeVisible();
  await onglet(page, "Publier");
  await expect(page.getByRole("switch", { name: /Page visible/ })).toHaveAttribute("aria-checked", "false");
  // L'aperçu est déjà là, prérempli depuis le profil : le grand titre est le métier, le nom dessous ; les prestations du
  // métier sont proposées.
    await expect(apercu(page).locator("h1")).toHaveText("Couvreur");
  await expect(apercu(page).locator("[data-site=nom]")).toHaveText(nom);
  await expect(apercu(page).getByText("Zinguerie").first()).toBeVisible();
  await onglet(page, "Publier");
  const adresse = ((await page.getByText(/\/e\/[a-z0-9-]+$/).first().textContent()) ?? "").split("/e/")[1]!.trim();
  expect(adresse).toMatch(/^toits-martin-/);

  // Privée : un visiteur ne la voit pas.
  const v = await visiteur(browser, { viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  await v.goto(`/e/${adresse}`);
  await expect(v.getByRole("heading", { name: "Page introuvable" })).toBeVisible();

  // Un seul modèle ; une des quatre teintes.
  await onglet(page, "Couleurs");
  await expect(page.getByRole("radio", { name: "Classique en colonnes" })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Fond sombre" })).toHaveCount(0);
  // Le parcours (un seul éditeur, Greg, 6 décembre 2026) : les palettes, puis la couleur des boutons, sur téléphone et ordinateur.
  const couleurs = panneauSite(page, "Couleurs");
  await toucher(couleurs.getByRole("radiogroup", { name: "Palettes" }).getByRole("radio", { name: "Bleu nuit et orange" }));
  await enregistre(page);
  await expect(apercu(page).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
  // La couleur des boutons se choisit (Greg, 17 novembre 2026) ; le texte du bouton reste lisible.
  await toucher(couleurs.getByRole("radiogroup", { name: "Couleur des boutons" }).getByRole("radio", { name: "Bleu", exact: true }));
  await enregistre(page);
  await expect(apercu(page).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(25, 113, 194)");
  await expect(apercu(page).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("color", "rgb(255, 255, 255)");
  await toucher(couleurs.getByRole("radiogroup", { name: "Couleur des boutons" }).getByRole("radio", { name: "Jaune Mobiiz" }));
  await enregistre(page);
  // Une prestation se retire.
  await onglet(page, "Prestations");
  await page.getByRole("button", { name: "Retirer la prestation Entretien et démoussage" }).click();
  await enregistre(page);
  // Textes, téléphone, zone, certification.
  await onglet(page, "À propos");
  await page.getByRole("textbox", { name: /^Accroche/ }).fill("Ardoise, zinc et tuile autour de Lannion");
  await page.getByRole("textbox", { name: /^Présentation/ }).fill("Couvreur depuis 15 ans, nous refaisons vos toitures avec soin.");
  await toucher(page.getByRole("button", { name: "Assurance décennale" }));
  await onglet(page, "Contact");
  await page.getByRole("textbox", { name: /^Téléphone/ }).fill("02 96 11 22 33");
  await page.getByRole("textbox", { name: /^Zone d'intervention/ }).fill("Lannion");
  await enregistre(page);
    await expect(apercu(page).locator("h1")).toHaveText("Couvreur à Lannion");
  await expect(apercu(page).getByText("Ardoise, zinc et tuile autour de Lannion")).toBeVisible();
  // « Mobiiz m'aide à l'écrire » propose, rien n'est remplacé sans l'artisan.
  await onglet(page, "À propos");
  await toucher(page.getByRole("button", { name: "Mobiiz m'aide à l'écrire" }));
  await expect(page.getByTestId("proposition")).toBeVisible();
  await page.getByRole("button", { name: "Garder les miens" }).click();
  await expect(page.getByRole("textbox", { name: /^Accroche/ })).toHaveValue("Ardoise, zinc et tuile autour de Lannion");
  // Un chantier et sa photo : envoyée telle quelle, préparée par Mobiiz en arrière-plan.
  await onglet(page, "Chantiers");
  // La liste des chantiers en cartes, « Nouveau chantier » ouvre une fiche à part.
  await page.getByRole("button", { name: "Nouveau chantier" }).click();
  const fiche = page.getByRole("dialog", { name: "Fiche du chantier" });
  await expect(fiche.getByText(/Avant de publier une photo prise chez un client/)).toBeVisible();
  await fiche.getByRole("checkbox", { name: /J'ai pris ces photos ou j'ai le droit de les utiliser/ }).check();
  await fiche.getByRole("textbox", { name: "Titre du chantier" }).fill("Toiture ardoise · Paimpol");
  await fiche.locator("input[type=file][multiple]").first().setInputFiles(PHOTO);
  await expect(fiche.getByRole("list", { name: "Photos du chantier" }).locator("img")).toHaveCount(1, { timeout: 30_000 });
  await fiche.getByRole("button", { name: "Enregistrer" }).click();
  await expect(fiche).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Modifier le chantier « Toiture ardoise · Paimpol »" })).toContainText("1 photo");
  // Publier.
  await onglet(page, "Publier");
  await toucher(page.getByRole("switch", { name: /Page visible/ }));
  const confirmation = page.getByRole("dialog", { name: "Mettre ton site en ligne" });
  await confirmation.getByRole("button", { name: "Publier mon site" }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ouvrir en ligne" })).toHaveAttribute("href", `/e/${adresse}?depuis=mon-site`);
  // « Aperçu » (le parcours) : le site seul, qui défile ; « Retour » revient aux réglages.
  await editeurSite(page).getByRole("button", { name: "Aperçu", exact: true }).click();
  await expect(editeurSite(page).getByRole("group", { name: "Format du site" })).toBeVisible();
  const cadre = apercu(page);
  await cadre.hover();
  await page.mouse.wheel(0, 900);
  await expect.poll(() => cadre.evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
  await editeurSite(page).getByRole("button", { name: "Retour" }).click();
  await expect(editeurSite(page).getByRole("group", { name: "Format du site" })).toHaveCount(0);
  await onglet(page, "Publier");
  await toucher(page.getByRole("button", { name: "Partager" }));
  await expect(page.getByRole("dialog", { name: "Partager mon site" }).getByRole("img", { name: /QR code/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Envoyer sur WhatsApp" })).toHaveAttribute("href", /wa\.me/);
  await page.getByRole("dialog", { name: "Partager mon site" }).getByRole("button", { name: "Fermer", exact: true }).click();

  // Le visiteur : la page tout de suite à jour (cache régénéré), rien d'autre de Mobiiz.
  await v.goto(`/e/${adresse}`);
  await expect(v.getByRole("heading", { name: "Couvreur à Lannion", level: 1 })).toBeVisible();
  await expect(v.locator("[data-site=nom]")).toHaveText(nom);
  await expect(v.getByRole("navigation", { name: "Menu de la page" }).or(v.getByRole("button", { name: "Ouvrir le menu" })).first()).toBeVisible();
  await expect(v.getByText("Ardoise, zinc et tuile autour de Lannion")).toBeVisible();
  await expect(v.getByText("Décennale", { exact: true })).toBeVisible();
  await expect(v.getByRole("navigation", { name: "Navigation principale" })).toHaveCount(0);
  await expect(v).toHaveTitle(`Couvreur à Lannion – ${nom}`);
  // « Retour à Mon site » seulement quand l'artisan vient de l'app, jamais pour un visiteur.
  await expect(v.getByRole("link", { name: "Retour à Mon site" })).toHaveCount(0);
  await v.goto(`/e/${adresse}?depuis=mon-site`);
  await expect(v.getByRole("link", { name: "Retour à Mon site" })).toHaveAttribute("href", "/mon-site");
  await v.goto(`/e/${adresse}`);
  const ld = JSON.parse((await v.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld).toMatchObject({ "@type": "RoofingContractor", name: nom, telephone: "02 96 11 22 33", areaServed: "Lannion" });
  expect(ld).not.toHaveProperty("address");
  expect(await v.locator('meta[property="og:image"]').getAttribute("content")).toMatch(/partage\.jpg|apercu\.png/);
  // Le chantier : sa photo en grand, son titre dessus ; on le touche pour voir ses photos.
  await v.getByRole("button", { name: /Toiture ardoise · Paimpol/ }).click();
  await expect(v.getByRole("dialog", { name: /Toiture ardoise · Paimpol/ })).toBeVisible();
  await v.getByRole("button", { name: "Fermer" }).click();
  // Plus aucun visuel dessiné ni fond sombre : la page est claire.
  await expect(v.locator(".pe svg[viewBox='0 0 800 600']")).toHaveCount(0);
  // Horizon, le modèle des nouvelles pages (28 novembre 2026) : fond blanc (Original : ivoire).
  expect(await v.locator(".pe").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
  if (info.project.name === "telephone") {
    // Greg, 18 novembre 2026 : dans l'accueil, « Demander un devis » et le numéro (jamais le rond du haut en plus) ; une
    // fois l'accueil passé, la barre « Appeler » collée TOUT EN BAS de l'écran ; revenu en haut, elle disparaît.
    await v.evaluate(() => window.scrollTo(0, 0));
    await expect(v.locator(".pe-entete-appel")).toBeHidden();
    await expect(v.locator("[data-site=accueil]").getByRole("link", { name: /02 96 11 22 33/ })).toBeVisible();
    await expect(v.locator(".pe-barre-appel")).not.toBeInViewport();
    expect(await appelsVisibles(v)).toBeLessThanOrEqual(2);
    // Les prestations à l'écran : un seul bouton d'appel, la barre du bas (le formulaire de contact a son propre numéro).
    await v.evaluate(() => document.querySelector("#prestations")!.scrollIntoView({ block: "start" }));
    await expect(v.locator(".pe-barre-appel a")).toBeInViewport();
    await expect(v.locator(".pe-barre-appel a")).toHaveAttribute("href", "tel:0296112233");
    await expect.poll(() => v.locator(".pe-barre-appel").evaluate((b) => Math.round(innerHeight - b.getBoundingClientRect().bottom))).toBe(0);
    expect(await appelsVisibles(v)).toBe(1);
    await v.locator("#contact").scrollIntoViewIfNeeded();
    await expect.poll(() => v.locator(".pe-barre-appel").evaluate((b) => Math.round(innerHeight - b.getBoundingClientRect().bottom))).toBe(0);
    await v.evaluate(() => window.scrollTo(0, 0));
    await expect(v.locator(".pe-barre-appel")).not.toBeInViewport();
  } else {
    await expect(v.locator(".pe-entete-appel")).toContainText("02 96 11 22 33");
    await expect(v.locator(".pe-barre-appel")).toBeHidden();
  }
  await sansDefilementHorizontal(v);

  // Contact : sans exposer l'e-mail de l'entreprise.
  expect(await v.content()).not.toContain("@example.fr");
  await v.getByLabel("Votre nom").fill("Paul Client");
  await v.getByLabel("Téléphone").fill("06 00 00 00 00");
  await v.getByLabel("Votre projet", { exact: true }).fill("Bonjour, j'ai une fuite sur ma toiture.");
  await v.getByRole("button", { name: "Envoyer ma demande" }).click();
  await expect(v.getByRole("status").filter({ hasText: "votre demande est bien partie" })).toBeVisible();
  // Signaler cette page.
  await v.getByText("Signaler cette page").click();
  await v.getByRole("radio", { name: "Cette page usurpe une entreprise" }).check();
  await v.getByRole("button", { name: "Envoyer le signalement" }).click();
  await expect(v.getByText("Merci, l'équipe Mobiiz va regarder cette page.")).toBeVisible();

  // Greg, 17 novembre 2026 : la demande arrive aussi dans « Messages et réponses », avec le téléphone du client.
  await page.goto("/messages");
  await page.getByRole("link", { name: /^Mon site, Paul Client, non lu/ }).click();
  await expect(page.getByRole("heading", { name: "Paul Client", level: 1 })).toBeVisible();
  await expect(page.getByRole("region", { name: "Message du client" }).getByText("Bonjour, j'ai une fuite sur ma toiture.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Appeler Paul Client" })).toHaveAttribute("href", "tel:0600000000");
  await page.goto("/mon-site");
  await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeVisible();
  await onglet(page, "Publier");

  // Repasser en privée : la page disparaît tout de suite pour le visiteur.
  await toucher(page.getByRole("switch", { name: /Page visible/ }));
  await enregistre(page);
  await v.goto(`/e/${adresse}`);
  await expect(v.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await v.context().close();
});

test("Ma page : deux comptes, chacun ne voit et ne règle que la sienne", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const a = `Toits Martin ${unique()}`;
  await inscrire(page, a);
  await page.goto("/mon-site");
  await onglet(page, "À propos");
  await page.getByRole("textbox", { name: /^Accroche/ }).fill("Accroche privée de A");
  await enregistre(page);
  const ctxB = await browser.newContext({ baseURL: "http://localhost:3000", viewport: page.viewportSize()! });
  const b = await ctxB.newPage();
  await b.addLocatorHandler(b.getByRole("dialog", { name: "Guide" }), async () => {
    await b.getByRole("button", { name: "Passer le guide" }).click();
  });
  const nomB = `Peinture Le Gall ${unique()}`;
  await inscrire(b, nomB, "Peinture");
  await b.goto("/mon-site");
  await expect(apercu(b).locator("[data-site=nom]")).toHaveText(nomB);
  await expect(apercu(b).locator("h1")).toHaveText("Peintre");
  await expect(b.getByText("Accroche privée de A")).toHaveCount(0);
  await expect(b.getByText(a)).toHaveCount(0);
  // Le peintre a les prestations de son métier.
  await expect(apercu(b).getByText("Peinture intérieure").first()).toBeVisible();
  await ctxB.close();
});

test("Mon site : la photo par défaut du métier, remplacée d'un tap depuis la galerie (Greg, 17 novembre 2026)", async ({ page }) => {
  test.setTimeout(150_000);
  await inscrire(page, `Plâtrerie Martin ${unique()}`, "Plâtrerie, isolation");
  await page.goto("/mon-site");
  const couverture = apercu(page).locator("[data-site=photo-accueil] img");
  // Sans photo à lui, le plaquiste a la photo de son métier, jamais un chantier qu'il n'a pas fait.
  await expect(couverture).toHaveAttribute("src", /\/site\/photos\/drywall/);
  await expect(couverture).toHaveAttribute("alt", "Photo d'illustration du métier");
  await expect(apercu(page).locator(".pe-credit-photo")).toContainText("Asurnipal");
  await onglet(page, "Photos");
  await expect(page.getByText("Photo de la galerie")).toBeVisible();
  await toucher(page.getByRole("button", { name: /Choisir dans la galerie/ }));
  const galerie = page.getByRole("radiogroup", { name: "Galerie de photos" });
  await expect(galerie.getByRole("radio", { name: "Selon mon métier" })).toHaveAttribute("aria-checked", "true");
  // Le parcours fait d'abord essayer la photo dans le site, puis « Choisir cette photo » (Greg, 5 décembre 2026).
  await toucher(galerie.getByRole("radio", { name: "Maisons neuves terminées" }));
  await toucher(page.getByRole("button", { name: "Choisir cette photo" }));
  await enregistre(page);
  await expect(galerie.getByRole("radio", { name: "Maisons neuves terminées" })).toHaveAttribute("aria-checked", "true");
    await expect(couverture).toHaveAttribute("src", /\/site\/photos\/neutre-4/);
  // CC0 : pas de crédit.
  await expect(apercu(page).locator(".pe-credit-photo")).toHaveCount(0);
  // Rechargé : le choix est gardé ; « Selon mon métier » le rend.
  await page.reload();
  await expect(couverture).toHaveAttribute("src", /\/site\/photos\/neutre-4/);
  await onglet(page, "Photos");
  await toucher(page.getByRole("button", { name: /Choisir dans la galerie/ }));
  await toucher(page.getByRole("radiogroup", { name: "Galerie de photos" }).getByRole("radio", { name: "Selon mon métier" }));
  await toucher(page.getByRole("button", { name: "Choisir cette photo" }));
  await enregistre(page);
    await expect(couverture).toHaveAttribute("src", /\/site\/photos\/drywall/);
  await sansDefilementHorizontal(page);
});

test("Mon site : engagements cochés et « Voir nos avis Google » (Greg, 18 novembre 2026)", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  // L'aperçu est caché aux lecteurs d'écran (aria-hidden) : on le lit par sa classe.
  const garanties = apercu(page).locator("[data-site=garanties]");
  // Sans logo envoyé : le nom seul, ni initiales en carré ni logo Mobiiz (Greg, 28 novembre 2026 ; avant : les initiales).
  await expect(apercu(page).locator(".pe-entete .pe-initiales")).toHaveCount(0);
  await expect(apercu(page).locator(".pe-entete .pe-logo")).toHaveCount(0);
  await expect(apercu(page).locator(".pe-entete .pe-marque-nom")).toBeVisible();
  await expect(apercu(page).locator(".pe-entete img")).toHaveCount(0);
  // Rien de coché : aucun engagement ni bouton Google.
  await expect(apercu(page).getByText("Devis gratuit")).toHaveCount(0);
  await expect(apercu(page).getByText("Voir nos avis Google")).toHaveCount(0);
  await onglet(page, "À propos");
  await toucher(page.getByRole("button", { name: "Devis gratuit" }));
  await toucher(page.getByRole("button", { name: "Intervention rapide" }));
  await enregistre(page);
    await expect(garanties.getByText("Devis gratuit")).toBeVisible();
  await expect(garanties.getByText("Intervention rapide")).toBeVisible();
  await expect(garanties.getByText("Déplacement gratuit")).toHaveCount(0);
  await onglet(page, "Contact");
  const champ = page.getByRole("textbox", { name: /^Lien de ma fiche Google/ });
  await champ.fill("https://avis-pas-chers.fr/x");
  await expect(page.getByText(/Colle le lien de ta fiche Google/).filter({ visible: true }).first()).toBeVisible();
  await champ.fill("https://maps.app.goo.gl/AbCd123");
  await enregistre(page);
    await expect(apercu(page).getByText("Voir nos avis Google")).toBeVisible();
  // En ligne : le bouton mène à la fiche, dans un autre onglet.
  await onglet(page, "Publier");
  await page.getByRole("switch", { name: /Page visible/ }).click();
  const confirmation = page.getByRole("dialog", { name: "Mettre ton site en ligne" });
  await confirmation.getByRole("button", { name: "Publier mon site" }).click();
  await expect(confirmation).toHaveCount(0);
  const adresse = ((await page.getByText(/\/e\/[a-z0-9-]+$/).first().textContent()) ?? "").split("/e/")[1]!.trim();
  const v = await visiteur(browser, { viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  await v.goto(`/e/${adresse}`);
  await expect(v.getByRole("link", { name: "Voir nos avis Google" })).toHaveAttribute("href", "https://maps.app.goo.gl/AbCd123");
  await expect(v.getByRole("list", { name: "Garanties" }).getByText("Devis gratuit")).toBeVisible();
  await v.context().close();
});

test("Mon site : dans l'aperçu Téléphone, la barre « Appeler » reste collée en bas du téléphone (Greg, 18 novembre 2026)", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "l'aperçu téléphone de l'éditeur");
  test.setTimeout(120_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  await onglet(page, "Contact");
  await page.getByRole("textbox", { name: /^Téléphone/ }).fill("06 47 10 04 99");
  await enregistre(page);
    // L'aperçu du parcours, puis « Aperçu » (le site seul, format Téléphone) : la barre suit le cadre qui défile.
  for (const plein of [false, true]) {
    if (plein) await editeurSite(page).getByRole("button", { name: "Aperçu", exact: true }).click();
    const tel = apercu(page);
    const barre = tel.locator(".pe-barre-appel");
    const sousLeBas = () => barre.evaluate((b) => Math.round(b.getBoundingClientRect().top - b.closest("[data-testid=parcours-vitrine-apercu]")!.getBoundingClientRect().bottom));
    // En haut : la barre est cachée sous le bas du cadre.
    await tel.evaluate((d) => d.scrollTo(0, 0));
    await expect.poll(sousLeBas).toBeGreaterThanOrEqual(0);
    // Après l'accueil : collée tout en bas du cadre, jamais au milieu, à chaque hauteur de défilement.
    for (const y of [900, 1500, 99999]) {
      await tel.evaluate((d, y) => d.scrollTo(0, y), y);
      await expect.poll(() => barre.evaluate((b) => Math.round(b.closest("[data-testid=parcours-vitrine-apercu]")!.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom))).toBe(0);
    }
  }
});

test("Ma page : l'éditeur dans les thèmes clair et sombre de l'application, sans défilement horizontal", async ({ page }) => {
  test.setTimeout(120_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  for (const theme of ["clair", "sombre"]) {
    await page.evaluate((t) => localStorage.setItem("mobiiz-theme", t), theme);
    await page.goto("/mon-site");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeVisible();
    await onglet(page, "À propos");
    await expect(page.getByRole("button", { name: "Mobiiz m'aide à l'écrire" })).toBeVisible();
    await sansDefilementHorizontal(page);
  }
});

test.describe("captures du rapport", () => {
  test("Ma page : un couvreur avec 3 chantiers, téléphone et ordinateur (captures pleine page)", async ({ browser }, info) => {
    test.skip(info.project.name !== "telephone", "une seule passe suffit");
    test.setTimeout(300_000);
    const dossier = process.env.CAPTURES_MA_PAGE;
    const fichier = (cle: string, defaut = PHOTO) => (process.env[cle] ?? defaut).split(",");
    const ctx = await browser.newContext({ baseURL: "http://localhost:3000", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    await p.addLocatorHandler(p.getByRole("dialog", { name: "Guide" }), async () => {
      await p.getByRole("button", { name: "Passer le guide" }).click();
    });
    await inscrire(p, dossier ? "Toitures Le Bihan" : `Toitures Le Bihan ${unique()}`);
    await p.goto("/mon-site");
    const companyId = await p.evaluate(() => localStorage.getItem("baticlair.companyId"));
    const appel = (methode: "post" | "patch" | "put", url: string, data: Record<string, unknown>) => p.request[methode](url, { data, headers: { "x-company-id": companyId ?? "" } });
    await appel("patch", "/v1/ma-page", {
      accroche: "Ardoise naturelle, zinc et réparations, du Trégor au Goëlo.",
      presentation: "Entreprise familiale de couverture, nous refaisons et entretenons les toitures de la région depuis 2011. Chaque chantier est bâché chaque soir et laissé propre.\n\nDevis gratuit sous 48 heures, interventions rapides après tempête.",
      telephone: "02 96 11 22 33",
      zone: "Lannion",
      horaires: "Du lundi au vendredi, 8 h à 18 h",
      creeeEn: 2011,
      certifications: ["Assurance décennale", "RGE", "Qualibat"],
      visible: true,
    });
    await appel("post", "/v1/ma-page/accord-photos", {});
    const envoyer = async (chemin: string, champs: Record<string, string>) => {
      const res = await p.request.post("/v1/ma-page/photos", { headers: { "x-company-id": companyId ?? "" }, multipart: { ...champs, file: { name: "photo.jpg", mimeType: "image/jpeg", buffer: readFileSync(chemin) } } });
      expect(res.status()).toBe(202);
    };
    await envoyer(fichier("PHOTO_ACCUEIL")[0]!, { role: "couverture" });
    for (const [titre, cle] of [["Réfection en ardoise · Paimpol", "CHANTIER_1"], ["Longère rénovée · Pleumeur-Bodou", "CHANTIER_2"], ["Couvertures de bourg · Tréguier", "CHANTIER_3"]] as const) {
      const r = (await (await appel("post", "/v1/ma-page/realisations", { titre })).json()) as { realisation: { id: string } };
      for (const f of fichier(cle)) await envoyer(f, { realisationId: r.realisation.id });
    }
    await expect.poll(async () => ((await (await p.request.get("/v1/ma-page", { headers: { "x-company-id": companyId ?? "" } })).json()) as { photos: { statut: string }[] }).photos.every((x) => x.statut === "prete"), { timeout: 90_000 }).toBe(true);
    // Brouillon et publié (27 novembre 2026) : les photos ajoutées après la mise en ligne attendent « Publier ».
    await appel("post", "/v1/ma-page/publication", {});
    await p.request.post("/api/pages-entreprises/rafraichir", { headers: { "x-company-id": companyId ?? "" }, data: {} });
    const adresse = ((await (await p.request.get("/v1/ma-page", { headers: { "x-company-id": companyId ?? "" } })).json()) as { reglages: { adresse: string } }).reglages.adresse;
    for (const [nomAppareil, taille, mobile] of [["telephone", { width: 390, height: 844 }, true], ["ordinateur", { width: 1440, height: 900 }, false]] as const) {
      const vctx = await browser.newContext({ baseURL: "http://localhost:3000", viewport: taille, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2 });
      const v = await vctx.newPage();
      await v.goto(`/e/${adresse}`);
      await expect(v.getByRole("heading", { level: 1 })).toHaveText("Couvreur à Lannion");
      await expect(v.locator(".pe-chantier")).toHaveCount(3);
      await sansDefilementHorizontal(v);
      if (dossier) {
        // Les photos sont chargées à la demande : on descend une fois pour les faire venir, puis on remonte.
        await v.evaluate(async () => {
          for (let y = 0; y < document.body.scrollHeight; y += 500) {
            window.scrollTo(0, y);
            await new Promise((r) => setTimeout(r, 120));
          }
          window.scrollTo(0, 0);
        });
        await v.waitForTimeout(600);
        await v.screenshot({ path: `${dossier}/${nomAppareil}-accueil.png` });
        // Capture pleine page : la barre « Appeler » fixe (téléphone) n'a pas de place fixe sur une image géante ; elle est
        // montrée à part (capture « défilé »).
        const cache = await v.addStyleTag({ content: ".pe-barre-appel{display:none!important}" });
        await v.screenshot({ path: `${dossier}/${nomAppareil}-page-entiere.png`, fullPage: true });
        await cache.evaluate((el) => (el as Element).remove());
        if (nomAppareil === "telephone") {
          await v.locator("#realisations").scrollIntoViewIfNeeded();
          await v.waitForTimeout(400);
          await v.screenshot({ path: `${dossier}/${nomAppareil}-defile.png` });
          await v.getByRole("button", { name: "Ouvrir le menu" }).click();
          await v.screenshot({ path: `${dossier}/${nomAppareil}-menu.png` });
        }
        await v.getByRole("button", { name: /Réfection en ardoise/ }).click();
        await v.waitForTimeout(500);
        await v.screenshot({ path: `${dossier}/${nomAppareil}-visionneuse.png` });
      }
      await vctx.close();
    }
    if (dossier) {
      await p.screenshot({ path: `${dossier}/telephone-editeur.png` });
      // Une ville en capitales, une teinte bien visible ; « Aperçu » montre le site seul, qui défile.
      await appel("patch", "/v1/ma-page", { zone: "PLOUBAZLANEC", couleur: "#1F4D3A" });
      await p.reload();
      await onglet(p, "Couleurs");
      await p.screenshot({ path: `${dossier}/telephone-nuancier.png` });
      await editeurSite(p).getByRole("button", { name: "Aperçu", exact: true }).click();
      await expect(apercu(p).locator("h1")).toHaveText("Couvreur à Ploubazlanec");
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${dossier}/telephone-apercu-plein.png` });
      await apercu(p).evaluate((el) => el.scrollTo(0, 900));
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${dossier}/telephone-apercu-defile.png` });
    }
    await ctx.close();
  });
});

test("Mon site : la barre du bas (Accueil · Demandes · ＋ · Groupés · Messages) et le globe dans l'en-tête tiennent sur un petit iPhone, sans texte coupé ; un seul chemin vers l'éditeur", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  for (const largeur of [375, 320]) {
    const ctx = await browser.newContext({ baseURL, viewport: { width: largeur, height: 667 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.addLocatorHandler(p.getByRole("dialog", { name: "Guide" }), async () => {
      await p.getByRole("button", { name: "Passer le guide" }).click();
    });
    await inscrire(p, `Toits Martin ${unique()}`);
    const nav = p.getByRole("navigation", { name: "Navigation principale" });
    // Greg, 18 novembre 2026 : navigation définitive, Accueil · Demandes · ＋ · Groupés · Messages ; « Mon site » est le
    // globe de l'en-tête.
    await expect(nav.getByRole("link")).toHaveText(["Accueil", "Demandes", "Groupés", "Messages"]);
    // L'en-tête tient sur la largeur : nom (coupé proprement), globe, jour/nuit, cloche, profil, sans déborder.
    const globe = p.getByRole("main").getByRole("link", { name: "Mon site", exact: true });
    const enTete = await p.evaluate(() => {
      const nom = document.querySelector("main span.truncate.uppercase") as HTMLElement;
      const boutons = [...document.querySelectorAll<HTMLElement>('main a[aria-label="Mon site"], main button[aria-label^="Apparence"], main [aria-label="Mon menu"]')];
      const r = (e: HTMLElement) => e.getBoundingClientRect();
      return { nomFin: r(nom).right, boutons: boutons.map((b) => [r(b).left, r(b).right, r(b).top]), largeur: innerWidth, deborde: document.documentElement.scrollWidth - innerWidth };
    });
    expect(enTete.deborde).toBeLessThanOrEqual(0);
    expect(enTete.boutons).toHaveLength(3);
    for (const [g, d] of enTete.boutons) {
      expect(g).toBeGreaterThanOrEqual(enTete.nomFin - 0.5);
      expect(d).toBeLessThanOrEqual(enTete.largeur);
    }
    // Globe à gauche du jour/nuit.
    expect(enTete.boutons[0]![1]!).toBeLessThanOrEqual(enTete.boutons[1]![0]!);
    // Chaque libellé tient dans son onglet : rien ne dépasse, rien n'est rogné, au plus deux lignes, assez grand. Les lettres
    // elles-mêmes sont mesurées (une plage sur le texte) ; moins d'un demi-pixel (arrondi du rendu) ne se voit pas.
    const mesures = await nav.evaluate((n) =>
      [...n.querySelectorAll("a")]
        .filter((a) => a.getClientRects().length)
        .map((a) => {
          const texte = a.querySelector(":scope > span.text-center") as HTMLElement;
          const plage = document.createRange();
          plage.selectNodeContents(texte);
          const r = a.getBoundingClientRect();
          const t = plage.getBoundingClientRect();
          return { nom: texte.textContent ?? "", gauche: t.left - r.left, droite: r.right - t.right, lignes: plage.getClientRects().length, taille: parseFloat(getComputedStyle(texte).fontSize), x: r.left, fin: r.right };
        }),
    );
    expect(mesures.map((m) => m.nom)).toEqual(["Accueil", "Demandes", "Groupés", "Messages"]);
    for (const m of mesures) {
      expect(m.gauche, m.nom).toBeGreaterThanOrEqual(-0.5);
      expect(m.droite, m.nom).toBeGreaterThanOrEqual(-0.5);
      // Greg, 17 novembre 2026 : chaque libellé sur UNE ligne (« Achats groupés » compris), lisible.
      expect(m.lignes, m.nom).toBe(1);
      expect(m.taille, m.nom).toBeGreaterThanOrEqual(largeur >= 360 ? 10.5 : 9.5);
      expect(m.x, m.nom).toBeGreaterThanOrEqual(0);
      expect(m.fin, m.nom).toBeLessThanOrEqual(largeur);
    }
    await p.screenshot({ path: `test-results/mon-site-onglets-${largeur}.png` });
    // Le globe ouvre l'éditeur, le parcours en 7 étapes (un seul éditeur, Greg, 6 décembre 2026) : l'étape 1, les modèles.
    await globe.click();
    const d = editeurSite(p);
    await expect(d.getByText("Choisis ton modèle")).toBeVisible();
    await expect(d.getByRole("list", { name: "Étapes" }).getByRole("button")).toHaveCount(7);
    // Les dix modèles au carrousel : chacun garde le titre et un « Demander un devis » qui tient dans l'écran.
    const titreVitrine = (await apercu(p).locator("h1").innerText()).replace(/\s+/g, " ").trim();
    while (await d.getByRole("button", { name: "Modèle précédent" }).isEnabled()) await d.getByRole("button", { name: "Modèle précédent" }).click();
    for (const [i, id] of ["atelier", "horizon", "heritage", "ancrage", "impact", "matiere", "ligne", "trame", "relief", "perspective"].entries()) {
      if (i > 0) await d.getByRole("button", { name: "Modèle suivant" }).click();
      const vitrine = apercu(p).locator(`[data-modele=${id}]`);
      await expect(vitrine).toHaveCount(1);
      await expect(vitrine.locator("h1")).toHaveText(titreVitrine);
      const cadreDevis = (await vitrine.locator('#accueil a[href="#contact"]').boundingBox())!;
      expect(cadreDevis.x, id).toBeGreaterThanOrEqual(0);
      expect(cadreDevis.x + cadreDevis.width, id).toBeLessThanOrEqual(largeur + 1);
    }
    await expect(d.getByText(/Modèle 10 sur 10/)).toBeVisible();
    // Les rubriques tiennent dans l'écran, « Publier » compris (dans la dernière étape).
    await onglet(p, "À propos");
    await expect(p.getByRole("textbox", { name: /^Accroche/ })).toBeVisible();
    await onglet(p, "Publier");
    await expect(p.getByRole("switch", { name: /Page visible/ })).toBeAttached();
    await expect(p.getByRole("button", { name: "Partager" })).toBeAttached();
    await sansDefilementHorizontal(p);
    // Un seul chemin : plus d'entrée « Ma page » au Profil ; l'ancienne adresse mène à l'onglet.
    await p.goto("/compte");
    await expect(p.getByRole("link", { name: /Ma page/ })).toHaveCount(0);
    await p.goto("/compte/ma-page");
    await expect(p).toHaveURL(/\/mon-site$/);
    await expect(editeurSite(p)).toBeVisible();
    await ctx.close();
  }
});

test("Mon site sur tablette (768 px) : le parcours sur toute la largeur, sans défilement de côté (Greg, 19 novembre 2026 ; un seul éditeur depuis le 6 décembre)", async ({ browser }) => {
  test.skip(test.info().project.name !== "ordinateur", "une tablette suffit");
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Guide" }), async () => {
    await page.getByRole("button", { name: "Passer le guide" }).click();
  });
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  // Le parcours prend tout l'écran de la tablette ; le site au-dessus, les réglages dessous ; rien ne déborde.
  await expect(editeurSite(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeAttached();
  await onglet(page, "Contact");
  const site = (await apercu(page).boundingBox())!;
  expect(site.width).toBeGreaterThan(700);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await ctx.close();
});

/** Un appel de l'API avec l'entreprise de la session (comme l'app). */
const api = (page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ({ method, url, body }) => {
      const c = localStorage.getItem("baticlair.companyId");
      const r = await fetch(url, { method, headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: r.status, body: (await r.json().catch(() => null)) as unknown };
    },
    { method, url, body },
  );

test("DÉTAILS D'UN CHANTIER (Greg, 5 décembre 2026) : remplis dans la fiche, le visiteur touche la photo et lit commune, année, type de travaux et descriptif, puis les photos", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  await inscrire(page, `Toits Détails ${unique()}`);
  const c = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  expect((await api(page, "POST", "/v1/ma-page/accord-photos", {})).status).toBe(200);
  const cree = await api(page, "POST", "/v1/ma-page/realisations", { titre: "Toiture ardoise" });
  const id = (cree.body as { realisation: { id: string } }).realisation.id;
  const envoi = await page.request.post("/v1/ma-page/photos", { headers: { "x-company-id": c ?? "" }, multipart: { realisationId: id, file: { name: "photo.jpg", mimeType: "image/jpeg", buffer: readFileSync(PHOTO) } } });
  expect(envoi.status()).toBe(202);
  await expect.poll(async () => ((await api(page, "GET", "/v1/ma-page")).body as { photos: { statut: string }[] }).photos.every((x) => x.statut === "prete"), { timeout: 60_000 }).toBe(true);
  // Les détails se remplissent dans la fiche du chantier (téléphone : la rubrique Chantiers ; ordinateur : sous le titre).
  if (info.project.name === "telephone") {
    await page.goto("/mon-site");
    await onglet(page, "Chantiers");
    await panneauSite(page, "Chantiers").getByRole("button", { name: "Modifier le chantier « Toiture ardoise »" }).click();
    const fiche = page.getByRole("dialog", { name: "Fiche du chantier" });
    await fiche.getByRole("textbox", { name: "Commune" }).fill("Paimpol");
    await fiche.getByRole("textbox", { name: "Année" }).fill("2012");
    await fiche.getByRole("textbox", { name: "Type de travaux" }).fill("Rénovation de toiture");
    await fiche.getByRole("textbox", { name: "Court descriptif" }).fill("Ardoises naturelles neuves posées au crochet.");
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche).toHaveCount(0);
  } else {
    expect((await api(page, "PATCH", `/v1/ma-page/realisations/${id}`, { commune: "Paimpol", annee: 2012, typeTravaux: "Rénovation de toiture", descriptif: "Ardoises naturelles neuves posées au crochet." })).status).toBe(200);
  }
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  expect((await api(page, "POST", "/v1/ma-page/publication")).status).toBe(201);
  await page.request.post("/api/pages-entreprises/rafraichir", { headers: { "x-company-id": c ?? "" }, data: {} });
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { adresse: string } }).reglages.adresse;
  const v = await visiteur(browser, { viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  await v.goto(`/e/${adresse}`);
  await v.getByRole("button", { name: /^Toiture ardoise : voir/ }).click();
  const vue = v.getByRole("dialog", { name: /^Toiture ardoise, photos de/ });
  await expect(vue.getByText("Paimpol · 2012 · Rénovation de toiture")).toBeVisible();
  await expect(vue.getByText("Ardoises naturelles neuves posées au crochet.")).toBeVisible();
  await expect(vue.locator("figure img")).toHaveCount(1);
  await v.context().close();
});

test("Mon site sur téléphone (Greg, 29 novembre 2026 ; un seul éditeur depuis le 6 décembre) : site d'exemple, « Retour » vers l'accueil sans rien perdre, chantiers en cartes et fiche ; la carte « Mon site » de l'accueil suit l'avancement", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "le téléphone seulement");
  test.setTimeout(180_000);
  const dossier = process.env.CAPTURES_MON_SITE;
  const capture = async (nom: string) => (dossier ? page.screenshot({ path: `${dossier}/${nom}.png` }) : undefined);
  await inscrire(page, `Toits Martin ${unique()}`);
  // L'accueil, rien de commencé : « Fais ton site en 7 étapes », « Faire mon site » ouvre le parcours guidé.
  await page.goto("/");
  const carte = page.getByRole("region", { name: /Fais ton site en 7 étapes|Ton site est presque prêt|Ton site est en ligne/ });
  await expect(carte.getByRole("heading", { name: "Fais ton site en 7 étapes" })).toBeVisible();
  await carte.scrollIntoViewIfNeeded();
  await capture("accueil-1-rien");
  await carte.getByRole("link", { name: "Faire mon site" }).click();
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide.getByText("Choisis ton modèle")).toBeVisible();
  // « Retour » ramène d'où l'artisan vient (Greg, 6 décembre 2026) : ici l'accueil, jamais un autre éditeur.
  await guide.getByRole("button", { name: "Retour" }).click();
  await expect(guide).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await carte.getByRole("link", { name: "Faire mon site" }).click();
  await expect(guide).toBeVisible();

  // SITE D'EXEMPLE (Greg, 29 novembre 2026) : le site est déjà rempli ; les chantiers et la présentation d'exemple sont
  // marqués « Exemple », et la mise en ligne dit qu'ils ne partiront pas.
  await guide.getByRole("button", { name: "Aperçu", exact: true }).click();
  const site = apercu(page);
  await expect(site.locator(".pe-chantier-exemple")).toHaveCount(3);
  await expect(site.getByText(/nous refaisons et entretenons les toitures/).first()).toBeAttached();
  await expect(site.locator(".pe-exemple").first()).toBeAttached();
  if (dossier) {
    await site.evaluate((d) => d.scrollTo(0, 0));
    await page.screenshot({ path: `${dossier}/site-exemple-1-accueil.png` });
    await site.evaluate((d) => d.querySelector("#realisations")?.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `${dossier}/site-exemple-2-realisations.png` });
  }
  await guide.getByRole("button", { name: "Retour" }).click();
  await onglet(page, "Publier");
  await expect(page.getByTestId("exemples-non-publies")).toHaveText(/3 chantiers d'exemple et la présentation d'exemple.*jamais publiés/);

  // « Retour » tout de suite après la saisie : rien n'est perdu (le brouillon part avant de quitter).
  await page.getByRole("textbox", { name: /^Téléphone/ }).fill("02 96 11 22 33");
  await capture("rubrique-contact");
  await guide.getByRole("button", { name: "Retour" }).click();
  await expect(guide).toHaveCount(0);
  await expect.poll(() => api(page, "GET", "/v1/ma-page").then((r) => (r.body as { reglages: { telephone: string | null } }).reglages.telephone)).toBe("02 96 11 22 33");
  await page.goto("/mon-site");
  await onglet(page, "Contact");
  await expect(page.getByRole("textbox", { name: /^Téléphone/ })).toHaveValue("02 96 11 22 33");

  // CHANTIERS : la liste en cartes, « Nouveau chantier » en haut, une fiche à part.
  await onglet(page, "Chantiers");
  const panneau = panneauSite(page, "Chantiers");
  await expect(panneau.getByRole("button", { name: "Nouveau chantier" })).toBeVisible();
  await expect(panneau.getByRole("textbox")).toHaveCount(0);
  await panneau.getByRole("button", { name: "Nouveau chantier" }).click();
  const fiche = page.getByRole("dialog", { name: "Fiche du chantier" });
  await expect(fiche.getByRole("heading", { name: "Nouveau chantier" })).toBeVisible();
  await fiche.getByRole("checkbox", { name: /J'ai pris ces photos ou j'ai le droit de les utiliser/ }).check();
  // « Annuler » après une photo : rien n'est gardé.
  await fiche.getByRole("textbox", { name: "Titre du chantier" }).fill("Essai annulé");
  await fiche.locator("input[type=file][multiple]").first().setInputFiles(PHOTO);
  await expect(fiche.getByRole("list", { name: "Photos du chantier" }).locator("img")).toHaveCount(1, { timeout: 30_000 });
  await fiche.getByRole("button", { name: "Annuler" }).last().click();
  await expect(fiche).toHaveCount(0);
  await expect(panneau.getByRole("button", { name: /Essai annulé/ })).toHaveCount(0);
  // Un vrai chantier, deux photos ; légende facultative.
  await panneau.getByRole("button", { name: "Nouveau chantier" }).click();
  await fiche.getByRole("textbox", { name: "Titre du chantier" }).fill("Toiture ardoise · Paimpol");
  await fiche.locator("input[type=file][multiple]").first().setInputFiles([PHOTO, PHOTO]);
  await expect(fiche.getByRole("list", { name: "Photos du chantier" }).locator("img")).toHaveCount(2, { timeout: 30_000 });
  await fiche.getByRole("textbox", { name: "Légende de la photo 1" }).fill("Avant");
  await fiche.getByRole("textbox", { name: "Légende de la photo 1" }).blur();
  await capture("chantier-fiche");
  await fiche.getByRole("button", { name: "Enregistrer" }).click();
  await expect(fiche).toHaveCount(0);
  const carteChantier = panneau.getByRole("button", { name: "Modifier le chantier « Toiture ardoise · Paimpol »" });
  await expect(carteChantier).toContainText("2 photos");
  await expect(carteChantier.locator("img")).toHaveCount(1);
  await capture("chantiers-liste");
  // Modifier : le titre, puis Enregistrer.
  await carteChantier.click();
  await expect(fiche.getByRole("heading", { name: "Modifier le chantier" })).toBeVisible();
  await fiche.getByRole("textbox", { name: "Titre du chantier" }).fill("Toiture ardoise · Ploubazlanec");
  await fiche.getByRole("button", { name: "Enregistrer" }).click();
  await expect(panneau.getByRole("button", { name: "Modifier le chantier « Toiture ardoise · Ploubazlanec »" })).toBeVisible();
  // Supprimer, avec confirmation.
  await panneau.getByRole("button", { name: /Ploubazlanec/ }).click();
  page.once("dialog", (d) => void d.accept());
  await fiche.getByRole("button", { name: "Supprimer ce chantier" }).click();
  await expect(fiche).toHaveCount(0);
  await expect(panneau.getByRole("button", { name: /Modifier le chantier/ })).toHaveCount(0);

  // L'accueil : un brouillon, puis le site en ligne (« Voir mon site » et « Modifier »).
  await page.goto("/");
  await expect(carte.getByRole("heading", { name: "Ton site est presque prêt" })).toBeVisible();
  await expect(carte.getByRole("link", { name: "Continuer mon site" })).toHaveAttribute("href", "/mon-site");
  await carte.scrollIntoViewIfNeeded();
  await capture("accueil-2-brouillon");
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  await page.reload();
  await expect(carte.getByRole("link", { name: "Voir mon site" })).toHaveAttribute("href", /^\/e\/toits-martin-.*\?depuis=mon-site$/);
  await expect(carte.getByRole("link", { name: "Modifier" })).toHaveAttribute("href", "/mon-site");
  await carte.scrollIntoViewIfNeeded();
  await capture("accueil-3-publie");
});

test("PARCOURS EN 7 ÉTAPES (retour de Greg sur iPhone, 5 décembre 2026) : « Précédent » revient d'une étape sans rien défaire ; les numéros des étapes déjà vues se touchent ; « Annuler » dit qu'il annule un essai", async ({ page }, info) => {
  await inscrire(page, `Toits Précédent ${unique()}`);
  await page.goto("/");
  const carte = page.getByRole("region", { name: /Fais ton site en 7 étapes/ });
  await carte.scrollIntoViewIfNeeded();
  await carte.getByRole("link", { name: "Faire mon site" }).click();
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide.getByText("Choisis ton modèle")).toBeVisible();
  // Étape 1 : pas de « Précédent » ; les étapes pas encore vues sont grisées.
  await expect(guide.getByRole("button", { name: "Étape 1 : Modèles" })).toHaveAttribute("aria-current", "step");
  await expect(guide.getByRole("button", { name: "Étape 3 : Photos" })).toBeDisabled();
  await guide.getByRole("button", { name: "Choisir ce modèle" }).click();
  // Étape 2 : une palette choisie, puis « Annuler l'essai de couleur » (un essai, pas une étape).
  const etape = (n: number, nom: string) => expect(guide.getByRole("button", { name: `Étape ${n} : ${nom}` })).toHaveAttribute("aria-current", "step");
  const reglages = guide.locator("#reglages-parcours-vitrine");
  await etape(2, "Couleurs");
  await reglages.getByRole("radiogroup", { name: "Palettes" }).getByRole("radio").nth(2).click();
  await expect(guide.getByRole("button", { name: "Annuler l'essai de couleur" })).toBeVisible();
  await expect(guide.getByRole("button", { name: "Annuler", exact: true })).toHaveCount(0);
  const couleur = async () => ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { couleur: string | null } }).reglages.couleur;
  await expect.poll(couleur).not.toBeNull();
  const choisie = await couleur();
  await guide.getByRole("button", { name: /^Suivant/ }).click();
  await etape(3, "Photos");
  await guide.getByRole("button", { name: /^Suivant/ }).click();
  await etape(4, "Prestations");
  await page.screenshot({ path: `test-results/${info.project.name}-parcours-precedent.png` });
  // « Précédent » : l'étape d'avant, rien de défait (le brouillon garde la couleur).
  await guide.getByRole("button", { name: "Précédent" }).click();
  await etape(3, "Photos");
  await guide.getByRole("button", { name: "Précédent" }).click();
  await etape(2, "Couleurs");
  expect(await couleur()).toBe(choisie);
  await expect(guide.getByRole("radiogroup", { name: "Palettes" }).getByRole("radio").nth(2)).toHaveAttribute("aria-checked", "true");
  // Les numéros : une étape déjà vue se touche (4 : Prestations), une étape pas encore vue reste grisée (5 : Chantiers).
  await expect(guide.getByRole("button", { name: "Étape 5 : Chantiers" })).toBeDisabled();
  await guide.getByRole("button", { name: "Étape 4 : Prestations" }).click();
  await etape(4, "Prestations");
  await guide.getByRole("button", { name: "Étape 1 : Modèles" }).click();
  await expect(guide.getByText("Choisis ton modèle")).toBeVisible();
  await guide.getByRole("button", { name: "Étape 3 : Photos" }).click();
  await etape(3, "Photos");
  expect(await couleur()).toBe(choisie);
});
