import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { voirTousLesMetiers } from "./confirmer-email";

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
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

/** Inscription par métier (19 novembre 2026) : seul « Couvreur » s'inscrit ; un autre métier est posé ensuite sur le compte. */
const METIERS: Record<string, string> = { Peinture: "painting", "Plâtrerie, isolation": "drywall" };

async function inscrire(page: Page, entreprise: string, metier = "Couverture, charpente, zinguerie") {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  const email = `artisan-${unique()}@example.fr`;
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  const autre = METIERS[metier];
  if (autre) {
    await voirTousLesMetiers(page, email);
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

/**
 * Sur téléphone (Greg, 29 novembre 2026, version finale), une rubrique s'ouvre en plein écran (« Retour ») et Modèles /
 * Couleurs en aperçu plein écran avec leur bandeau (« OK ») : on revient d'abord à l'écran d'entrée.
 */
async function revenirALEntree(page: Page) {
  const rubrique = page.getByRole("dialog", { name: /^Rubrique / });
  if (await rubrique.isVisible()) {
    await rubrique.getByRole("button", { name: "Retour", exact: true }).click();
    await expect(rubrique).toHaveCount(0);
  }
  // Couleurs se ferme par « OK », Modèles par « Choisir ce modèle » (barre noire, Greg, 8 décembre 2026).
  const ok = page.locator("#reglages-site").getByRole("button", { name: /^(OK|Choisir ce modèle)$/ });
  if (await ok.isVisible()) {
    await ok.click();
    await expect(ok).toHaveCount(0);
  }
}

/** Ouvre un onglet des réglages de « Mon site » (Greg, 17 novembre 2026) ; déjà ouvert, on n'y touche pas. */
async function onglet(page: Page, nom: string) {
  // Déjà ouverte en plein écran (téléphone) : rien à faire ; une autre : « Retour » d'abord.
  if (await page.getByRole("tabpanel", { name: nom }).isVisible()) return;
  await revenirALEntree(page);
  const t = page.getByRole("tab", { name: nom, exact: true });
  // Le clavier se referme d'abord (la barre des onglets se cache pendant la saisie, comme le menu de l'app).
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // Une attente qui laisse le guide du premier passage se fermer (lire un attribut ne le ferme pas).
  await expect(t).toBeVisible();
  if ((await t.getAttribute("aria-selected")) !== "true") await toucher(t);
  await expect(page.getByRole("tabpanel", { name: nom })).toBeVisible();
}

const enregistre = (page: Page) => expect(page.getByText("Enregistré dans ton brouillon.").filter({ visible: true }).first()).toBeVisible();
// Sur téléphone, l'aperçu est caché (pas retiré) pendant qu'on remplit une rubrique (Greg, 28 novembre 2026) : on le lit quand même.
const apercu = (page: Page) => page.locator("[data-testid=apercu-page]:visible, [data-apercu-cache] [data-testid=apercu-page]").first();

/** Les liens d'appel réellement visibles à l'écran (Greg, 18 novembre 2026 : jamais trois à la fois). */
const appelsVisibles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('a[href^="tel:"]')].filter((a) => {
      const r = a.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(a).visibility !== "hidden";
    }).length,
  );

/** Sur téléphone, une rubrique à remplir cache l'aperçu (Greg, 28 novembre 2026) : on la referme pour regarder le site. */
async function voirApercu(page: Page) {
  await revenirALEntree(page);
}

async function sansDefilementHorizontal(page: Page) {
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(deborde).toBeLessThanOrEqual(1);
}

async function visiteur(browser: Browser, appareil: { viewport: { width: number; height: number }; isMobile: boolean; hasTouch: boolean }) {
  const ctx = await browser.newContext({ ...appareil, baseURL: "http://localhost:3000" });
  return ctx.newPage();
}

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
  await voirApercu(page);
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
  if (info.project.name === "telephone") {
    // Téléphone (Greg, 28 novembre 2026) : le bandeau de pastilles ; une palette change la teinte et les boutons d'un toucher.
    const pastilles = page.getByRole("tabpanel", { name: "Couleurs" }).getByRole("radiogroup", { name: "Palettes" });
    await pastilles.getByRole("radio", { name: "Bleu nuit et orange" }).click();
    await enregistre(page);
    await expect(apercu(page).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
    await pastilles.getByRole("radio", { name: "Ardoise et jaune" }).click();
    await enregistre(page);
    await page.getByRole("tabpanel", { name: "Couleurs" }).getByRole("button", { name: "OK" }).click();
  } else {
    await page.getByRole("radio", { name: "Bleu nuit", exact: true }).click();
    await enregistre(page);
    // La couleur des boutons se choisit (Greg, 17 novembre 2026) ; le texte du bouton reste lisible.
    await page.getByRole("radiogroup", { name: "Couleur des boutons" }).getByRole("radio", { name: "Bleu", exact: true }).click();
    await enregistre(page);
    await expect(apercu(page).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(25, 113, 194)");
    await expect(apercu(page).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("color", "rgb(255, 255, 255)");
    await page.getByRole("radiogroup", { name: "Couleur des boutons" }).getByRole("radio", { name: "Jaune Mobiiz" }).click();
    await enregistre(page);
  }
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
  await page.getByRole("textbox", { name: /^Téléphone/ }).first().fill("02 96 11 22 33");
  await page.getByLabel("Ta commune").fill("Lannion");
  await page.getByRole("list", { name: "Communes proposées" }).getByRole("button", { name: "Lannion (22300)" }).click();
  await enregistre(page);
  await voirApercu(page);
  await expect(apercu(page).locator("h1")).toHaveText("Couvreur à Lannion");
  await expect(apercu(page).getByText("Ardoise, zinc et tuile autour de Lannion")).toBeVisible();
  // « Mobiiz m'aide à l'écrire » n'existe plus (Greg, 7 décembre 2026) : la présentation est un simple champ, gardé tel quel.
  await onglet(page, "À propos");
  await expect(page.getByRole("button", { name: "Mobiiz m'aide à l'écrire" })).toHaveCount(0);
  await expect(page.getByText("Relis la proposition")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: /^Présentation/ })).toHaveValue("Couvreur depuis 15 ans, nous refaisons vos toitures avec soin.");
  // Un chantier et sa photo : envoyée telle quelle, préparée par Mobiiz en arrière-plan.
  await onglet(page, "Chantiers");
  if (info.project.name === "telephone") {
    // Téléphone (Greg, 29 novembre 2026) : la liste des chantiers en cartes, « Nouveau chantier » ouvre une fiche à part.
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
  } else {
    await page.getByRole("checkbox", { name: /J'ai pris ces photos ou j'ai le droit de les utiliser/ }).check();
    await page.getByRole("textbox", { name: "Titre du nouveau chantier" }).fill("Toiture ardoise · Paimpol");
    await page.getByRole("button", { name: "Nouveau chantier" }).click();
    await expect(page.getByRole("textbox", { name: "Titre du chantier" })).toHaveValue("Toiture ardoise · Paimpol");
    await page.locator('input[type=file][multiple]').first().setInputFiles(PHOTO);
    await expect(page.getByRole("list", { name: "Photos du chantier" }).locator("img")).toHaveCount(1, { timeout: 30_000 });
  }
  // Publier.
  await onglet(page, "Publier");
  await toucher(page.getByRole("switch", { name: /Page visible/ }));
  // PUBLIER (Greg, 7 décembre 2026) : en ligne tout de suite (publication libre en test), « Ton site est en ligne » et l'adresse.
  const enLigne = page.getByRole("dialog", { name: "Ton site est en ligne" });
  await expect(enLigne.getByTestId("adresse-en-ligne")).toBeVisible();
  await enLigne.getByRole("button", { name: "Fermer" }).click();
  await expect(enLigne).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Ouvrir en ligne" })).toHaveAttribute("href", `/e/${adresse}?depuis=mon-site`);
  // « Voir mon site » flottant (Greg, 17 novembre 2026) : le site en plein écran, qui défile, et « Retour » en haut.
  await toucher(page.getByRole("button", { name: "Voir mon site" }));
  const plein = page.getByRole("dialog", { name: "Aperçu de mon site" });
  await expect(plein).toBeVisible();
  const cadre = plein.getByTestId("apercu-page");
  await cadre.hover();
  await page.mouse.wheel(0, 900);
  await expect.poll(() => cadre.evaluate((el) => el.scrollTop)).toBeGreaterThan(200);
  await toucher(plein.getByRole("button", { name: "Retour" }));
  await expect(plein).toHaveCount(0);
  // « Partager » de l'éditeur (le site de l'aperçu a aussi le sien, qui marche depuis le 8 décembre 2026).
  await toucher(page.getByRole("button", { name: "Partager" }).and(page.locator(":not([data-testid=apercu-page] *)")).first());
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
  await expect(v).toHaveTitle(`Couvreur à Lannion · ${nom}`);
  // « Retour à Mon site » seulement quand l'artisan vient de l'app, jamais pour un visiteur.
  await expect(v.getByRole("link", { name: "Retour à Mon site" })).toHaveCount(0);
  await v.goto(`/e/${adresse}?depuis=mon-site`);
  await expect(v.getByRole("link", { name: "Retour à Mon site" })).toHaveAttribute("href", "/mon-site");
  await v.goto(`/e/${adresse}`);
  // Le logo d'exemple de l'aperçu n'est JAMAIS publié : sans logo à lui, le nom en titre (Greg, 9 décembre 2026).
  await expect(v.locator(".pe-entete img.pe-logo")).toHaveCount(0);
  await expect(v.locator('img[src="/marque/logo-email.png"]')).toHaveCount(0);
  await expect(v.getByRole("link", { name: "Site créé avec Mobiiz" })).toHaveAttribute("href", "https://mobiiz.fr");
  const ld = JSON.parse((await v.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld).toMatchObject({ "@type": "RoofingContractor", name: nom, telephone: "02 96 11 22 33" });
  // La zone servie (données enrichies par le référencement, 9 décembre 2026) : la commune y est, sous la forme choisie.
  expect(JSON.stringify(ld.areaServed)).toContain("Lannion");
  // Jamais la rue (adresse non affichée) : la commune seule, ajoutée par le référencement le 9 décembre 2026.
  expect(ld.address?.streetAddress).toBeUndefined();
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
  await expect(v.getByRole("status").filter({ hasText: "Demande envoyée" })).toBeVisible();
  // Signaler cette page.
  // Le pied de page compact (Greg, 9 décembre 2026) : « Mentions légales · Confidentialité · Signaler ».
  await v.locator("footer").getByText("Signaler", { exact: true }).click();
  await v.getByRole("radio", { name: "Cette page usurpe une entreprise" }).check();
  await v.getByRole("button", { name: "Envoyer le signalement" }).click();
  await expect(v.getByText("Merci, l'équipe Mobiiz va regarder cette page.")).toBeVisible();

  // Greg, 17 novembre 2026 : la demande arrive aussi dans « Messages et réponses », avec le téléphone du client.
  await page.goto("/messages");
  await page.getByRole("link", { name: /^Client, Paul Client, non lu/ }).click();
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
  await b.addLocatorHandler(b.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await b.getByRole("button", { name: "Passer", exact: true }).click();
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
  await expect(couverture).toHaveAttribute("alt", /^Photo d'illustration/);
  await expect(apercu(page).locator(".pe-credit-photo")).toContainText("Asurnipal");
  await onglet(page, "Photos");
  await expect(page.getByText("Photo de la galerie")).toBeVisible();
  await toucher(page.getByRole("button", { name: /Choisir dans la galerie/ }));
  const galerie = page.getByRole("radiogroup", { name: "Galerie de photos" });
  await expect(galerie.getByRole("radio", { name: "Selon mon métier" })).toHaveAttribute("aria-checked", "true");
  await toucher(galerie.getByRole("radio", { name: "Maisons neuves terminées" }));
  await enregistre(page);
  await expect(galerie.getByRole("radio", { name: "Maisons neuves terminées" })).toHaveAttribute("aria-checked", "true");
  await voirApercu(page);
  await expect(couverture).toHaveAttribute("src", /\/site\/photos\/neutre-4/);
  // CC0 : pas de crédit.
  await expect(apercu(page).locator(".pe-credit-photo")).toHaveCount(0);
  // Rechargé : le choix est gardé ; « Selon mon métier » le rend.
  await page.reload();
  await expect(couverture).toHaveAttribute("src", /\/site\/photos\/neutre-4/);
  await onglet(page, "Photos");
  await toucher(page.getByRole("button", { name: /Choisir dans la galerie/ }));
  await toucher(page.getByRole("radiogroup", { name: "Galerie de photos" }).getByRole("radio", { name: "Selon mon métier" }));
  await enregistre(page);
  await voirApercu(page);
  await expect(couverture).toHaveAttribute("src", /\/site\/photos\/drywall/);
  await sansDefilementHorizontal(page);
});

test("Mon site : engagements cochés et « Voir nos avis Google » (Greg, 18 novembre 2026)", async ({ page, browser }, info) => {
  test.setTimeout(150_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  // L'aperçu est caché aux lecteurs d'écran (aria-hidden) : on le lit par sa classe.
  const garanties = apercu(page).locator("[data-site=garanties]");
  // Sans logo envoyé : ni initiales en carré ; dans l'APERÇU seulement, le logo Mobiiz d'exemple (Greg, 9 décembre 2026 ;
  // avant : rien), jamais publié (le site en ligne montre le nom seul, vérifié dans « Ma page : réglée depuis le profil »).
  await expect(apercu(page).locator(".pe-entete .pe-initiales")).toHaveCount(0);
  await expect(apercu(page).locator(".pe-entete img.pe-logo")).toHaveAttribute("src", "/marque/logo-email.png");
  // Rien de coché : aucun engagement ni bouton Google.
  await expect(apercu(page).getByText("Devis gratuit")).toHaveCount(0);
  await expect(apercu(page).getByText("Voir nos avis Google")).toHaveCount(0);
  await onglet(page, "À propos");
  await toucher(page.getByRole("button", { name: "Devis gratuit" }));
  await toucher(page.getByRole("button", { name: "Intervention rapide" }));
  await enregistre(page);
  await voirApercu(page);
  await expect(garanties.getByText("Devis gratuit")).toBeVisible();
  await expect(garanties.getByText("Intervention rapide")).toBeVisible();
  await expect(garanties.getByText("Déplacement gratuit")).toHaveCount(0);
  await onglet(page, "Contact");
  const champ = page.getByRole("textbox", { name: /^Fiche Google \(avis\)/ });
  await champ.fill("https://avis-pas-chers.fr/x");
  await expect(page.getByText(/Colle le lien de ta fiche Google/).filter({ visible: true }).first()).toBeVisible();
  await champ.fill("https://maps.app.goo.gl/AbCd123");
  await enregistre(page);
  await voirApercu(page);
  await expect(apercu(page).getByText("Voir nos avis Google")).toBeVisible();
  // En ligne : le bouton mène à la fiche, dans un autre onglet.
  await onglet(page, "Publier");
  await page.getByRole("switch", { name: /Page visible/ }).click();
  // PUBLIER (Greg, 7 décembre 2026) : en ligne tout de suite (publication libre en test), « Ton site est en ligne » et l'adresse.
  const enLigne = page.getByRole("dialog", { name: "Ton site est en ligne" });
  await expect(enLigne.getByTestId("adresse-en-ligne")).toBeVisible();
  await enLigne.getByRole("button", { name: "Fermer" }).click();
  await expect(enLigne).toHaveCount(0);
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
  await page.getByRole("textbox", { name: /^Téléphone/ }).first().fill("06 47 10 04 99");
  await enregistre(page);
  await voirApercu(page);
  const tel = apercu(page);
  const barre = tel.locator(".pe-barre-appel");
  // En haut (l'onglet Contact avait fait défiler l'aperçu jusqu'au formulaire) : la barre est cachée sous le bas du téléphone.
  await tel.evaluate((d) => d.scrollTo(0, 0));
  const sousLeBas = () => barre.evaluate((b) => Math.round(b.getBoundingClientRect().top - b.closest("[data-testid=apercu-page]")!.getBoundingClientRect().bottom));
  await expect.poll(sousLeBas).toBeGreaterThanOrEqual(0);
  // Après l'accueil : collée tout en bas du téléphone, jamais au milieu, à chaque hauteur de défilement.
  for (const y of [900, 1500, 99999]) {
    await tel.evaluate((d, y) => d.scrollTo(0, y), y);
    await expect.poll(() => barre.evaluate((b) => Math.round(b.closest("[data-testid=apercu-page]")!.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom))).toBe(0);
  }
  await tel.evaluate((d) => d.scrollTo(0, 0));
  await expect.poll(sousLeBas).toBeGreaterThanOrEqual(0);
  // Le petit téléphone est réduit par `zoom`, jamais par `transform` (Safari colle mal une barre dans un cadre transformé).
  expect(await tel.evaluate((d) => getComputedStyle(d).transform)).toBe("none");
  // Même règle dans l'aperçu plein écran « Téléphone ».
  await page.getByRole("button", { name: "Voir mon site" }).click();
  const plein = page.getByRole("dialog", { name: "Aperçu de mon site" }).getByTestId("apercu-page");
  const barrePlein = plein.locator(".pe-barre-appel");
  const ecartPlein = () => barrePlein.evaluate((b) => Math.round(b.closest("[data-testid=apercu-page]")!.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom));
  await expect.poll(() => barrePlein.evaluate((b) => Math.round(b.getBoundingClientRect().top - b.closest("[data-testid=apercu-page]")!.getBoundingClientRect().bottom))).toBeGreaterThanOrEqual(0);
  for (const y of [900, 1500, 99999]) {
    await plein.evaluate((d, y) => d.scrollTo(0, y), y);
    // Collée en bas, au pixel près (arrondi des hauteurs à virgule du pied de page compact).
    await expect.poll(ecartPlein).toBeLessThanOrEqual(1);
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
    await expect(page.getByRole("textbox", { name: /^Présentation/ })).toBeVisible();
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
    await p.addLocatorHandler(p.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
      await p.getByRole("button", { name: "Passer", exact: true }).click();
    });
    await inscrire(p, dossier ? "Toitures Le Bihan" : `Toitures Le Bihan ${unique()}`);
    await p.goto("/mon-site");
    const companyId = await p.evaluate(() => localStorage.getItem("baticlair.companyId"));
    const appel = (methode: "post" | "patch" | "put", url: string, data: Record<string, unknown>) => p.request[methode](url, { data, headers: { "x-company-id": companyId ?? "" } });
    await appel("patch", "/v1/ma-page", {
      accroche: "Ardoise naturelle, zinc et réparations, du Trégor au Goëlo.",
      presentation: "Entreprise familiale de couverture, nous refaisons et entretenons les toitures de la région depuis 2011. Chaque chantier est bâché chaque soir et laissé propre.\n\nDevis gratuit sous 48 heures, interventions rapides après tempête.",
      telephone: "02 96 11 22 33",
      zoneIntervention: { mode: "ville", ville: "Lannion", codePostal: "22300", rayonKm: 30 },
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
      // Retour de Greg (17 novembre 2026) : une ville en capitales, une teinte bien visible, « Voir mon site » flottant,
      // le site en plein écran qui défile, le nuancier.
      await appel("patch", "/v1/ma-page", { zoneIntervention: { mode: "ville", ville: "PLOUBAZLANEC", codePostal: null, rayonKm: 30 }, couleur: "#1F4D3A" });
      await p.reload();
      await expect(p.getByRole("button", { name: "Voir mon site" })).toBeVisible();
      await p.screenshot({ path: `${dossier}/telephone-editeur-flottant.png` });
      await onglet(p, "Couleurs");
      await p.screenshot({ path: `${dossier}/telephone-nuancier.png` });
      await p.getByRole("button", { name: "Voir mon site" }).click();
      const plein = p.getByRole("dialog", { name: "Aperçu de mon site" });
      await expect(plein.locator("h1")).toHaveText("Couvreur à Ploubazlanec");
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${dossier}/telephone-apercu-plein.png` });
      await plein.getByTestId("apercu-page").evaluate((el) => el.scrollTo(0, 900));
      await p.waitForTimeout(600);
      await p.screenshot({ path: `${dossier}/telephone-apercu-defile.png` });
      for (const [id, hex] of [["bleu", "#1971C2"], ["orange", "#F7931E"]] as const) {
        await appel("patch", "/v1/ma-page", { couleurBoutons: hex });
        await p.reload();
        await p.getByRole("button", { name: "Voir mon site" }).click();
        await p.waitForTimeout(600);
        await p.screenshot({ path: `${dossier}/telephone-boutons-${id}.png` });
      }
      await p.getByRole("button", { name: "Retour" }).click();
      await onglet(p, "Couleurs");
      await p.screenshot({ path: `${dossier}/telephone-couleur-boutons.png` });
    }
    await ctx.close();
  });
});

test("Mon site : la barre du bas (Accueil · Demandes · ＋ · Groupés · Messages) et le globe dans l'en-tête tiennent sur un petit iPhone, sans texte coupé ; un seul chemin vers l'éditeur", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  for (const largeur of [375, 320]) {
    const ctx = await browser.newContext({ baseURL, viewport: { width: largeur, height: 667 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.addLocatorHandler(p.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
      await p.getByRole("button", { name: "Passer", exact: true }).click();
    });
    await inscrire(p, `Toits Martin ${unique()}`);
    const nav = p.getByRole("navigation", { name: "Navigation principale" });
    // Greg, 18 novembre 2026 : navigation définitive, Accueil · Demandes · ＋ · Groupés · Messages ; « Mon site » est le
    // globe de l'en-tête.
    await expect(nav.getByRole("link")).toHaveText(["Accueil", "Demandes", "Groupés", "Messages"]);
    // L'en-tête tient sur la largeur : nom (coupé proprement), globe, jour/nuit, cloche, profil, sans déborder.
    const globe = p.getByRole("main").getByRole("link", { name: "Mon site", exact: true });
    const enTete = await p.evaluate(() => {
      // En haut à gauche, le logo Mobiiz (Greg, 9 décembre 2026 ; avant : le nom de l'entreprise).
      const nom = document.querySelector('main a[aria-label="Accueil"]') as HTMLElement;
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
    // L'onglet ouvre l'éditeur (Greg, 17 novembre 2026, « style Lovable ») : le site en haut, toujours visible ; en bas,
    // les huit onglets des réglages (« Modèles » depuis le 28 novembre 2026) ; un onglet ouvre son tiroir sous le site.
    await globe.click();
    await expect(globe).toHaveAttribute("aria-current", "page");
    await expect(p.getByRole("tablist", { name: "Réglages du site" }).getByRole("tab")).toHaveText(["Modèles", "Couleurs", "Photos", "Prestations", "Chantiers", "À propos", "Contact", "Publier"]);
    await expect(apercu(p)).toBeVisible();
    // Greg, 28 novembre 2026 : sur téléphone, « Couleurs » et « Modèles » remplacent la barre du bas par un bandeau de choix
    // (pastilles rondes sans texte ; noms des modèles), l'aperçu prend tout le reste ; « OK » rend la barre.
    await onglet(p, "Couleurs");
    const bandeau = p.getByRole("tabpanel", { name: "Couleurs" });
    const barre = (await nav.boundingBox())!;
    const bb = (await bandeau.boundingBox())!;
    expect(bb.y + bb.height).toBeGreaterThanOrEqual(barre.y + barre.height - 1);
    expect(bb.y).toBeLessThanOrEqual(barre.y + 1);
    expect((await apercu(p).boundingBox())!.y + (await apercu(p).boundingBox())!.height).toBeLessThanOrEqual(bb.y + 1);
    await expect(bandeau.getByRole("radio")).toHaveCount(6);
    expect((await bandeau.getByRole("radio").first().innerText()).trim()).toBe("");
    // Une pastille touchée change le site aussitôt, entourée de jaune.
    await toucher(bandeau.getByRole("radio", { name: "Anthracite et rouge" }));
    await expect(bandeau.getByRole("radio", { name: "Anthracite et rouge" })).toHaveAttribute("aria-checked", "true");
    await expect(apercu(p).locator("[data-site=accueil] .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(224, 49, 49)");
    await bandeau.getByRole("button", { name: "OK" }).click();
    await expect(p.getByRole("tabpanel", { name: "Couleurs" })).toHaveCount(0);
    await onglet(p, "Modèles");
    // LA BARRE NOIRE DES MODÈLES (maquette de Greg, 8 décembre 2026) : « Modèles » et « 2 sur 10 », les 10 pastilles qui
    // défilent au doigt (la choisie en crème avec un point jaune, centrée), « Choisir ce modèle » ; l'aperçu n'est pas caché.
    const modeles = p.getByRole("tabpanel", { name: "Modèles" });
    // Le vrai noir Mobiiz #111111 (11 décembre 2026 ; avant : #0D0601, un noir qui tirait sur le marron).
    await expect(modeles).toHaveCSS("background-color", "rgb(17, 17, 17)");
    await expect(modeles.getByRole("heading", { name: "Modèles" })).toBeVisible();
    const roue = modeles.getByTestId("roue-modeles");
    await expect(roue.getByRole("radio")).toHaveText(["Original", "Horizon", "Héritage", "Ancrage", "Impact", "Matière", "Ligne", "Trame", "Relief", "Perspective"]);
    const bm = (await modeles.boundingBox())!;
    expect(bm.y + bm.height).toBeGreaterThanOrEqual(667 - 1);
    expect((await apercu(p).boundingBox())!.y + (await apercu(p).boundingBox())!.height).toBeLessThanOrEqual(bm.y + 25);
    const choisi = roue.getByRole("radio", { checked: true });
    await expect(choisi).toHaveCSS("background-color", "rgb(251, 248, 243)");
    const centre = async () => {
      const c = (await choisi.boundingBox())!;
      return Math.abs(c.x + c.width / 2 - largeur / 2);
    };
    await expect.poll(centre).toBeLessThanOrEqual(4);
    // Un glissement de la rangée : la pastille arrêtée au centre devient le modèle choisi, et se centre.
    await roue.evaluate((element) => {
      const cible = element.querySelectorAll<HTMLElement>('[role="radio"]')[4]!;
      element.scrollLeft = cible.offsetLeft - (element.clientWidth - cible.offsetWidth) / 2;
    });
    await expect(roue.getByRole("radio", { name: "Impact" })).toHaveAttribute("aria-checked", "true");
    await expect(modeles.getByText("5 sur 10", { exact: true })).toBeVisible();
    await expect(apercu(p).locator("[data-modele=impact]")).toHaveCount(1);
    await expect.poll(centre).toBeLessThanOrEqual(4);
    // LES FLÈCHES DANS LA BARRE NOIRE (Greg, 24 décembre 2026 : posées sur l'aperçu, elles recouvraient le texte du site sur
    // iPhone) : plus aucune flèche sur l'aperçu ; « Modèle précédent / suivant » sont SOUS l'aperçu, à 44 px, et changent le modèle.
    await expect(p.locator(".apercu-fleche, .apercu-fleche-marge")).toHaveCount(0);
    const basApercu = (await apercu(p).boundingBox())!;
    for (const nom of ["Modèle précédent", "Modèle suivant"]) {
      const f = (await modeles.getByRole("button", { name: nom }).boundingBox())!;
      expect(f.y, `${nom} : sous l'aperçu, jamais dessus`).toBeGreaterThanOrEqual(basApercu.y + basApercu.height - 25);
      expect(Math.min(f.width, f.height), `${nom} : 44 px`).toBeGreaterThanOrEqual(44);
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.x + f.width).toBeLessThanOrEqual(largeur);
    }
    await modeles.getByRole("button", { name: "Modèle précédent" }).click();
    await expect(roue.getByRole("radio", { name: "Ancrage" })).toHaveAttribute("aria-checked", "true");
    await modeles.getByRole("button", { name: "Modèle suivant" }).click();
    await expect(roue.getByRole("radio", { name: "Impact" })).toHaveAttribute("aria-checked", "true");
    await roue.getByRole("radio", { name: "Impact" }).press("ArrowRight");
    await expect(roue.getByRole("radio", { name: "Matière" })).toHaveAttribute("aria-checked", "true");
    // Glisser l'aperçu lui-même vers la gauche : le modèle suivant ; vers la droite : le précédent.
    const glisser = async (de: number, a: number) => {
      const b = (await apercu(p).boundingBox())!;
      const y = b.y + b.height / 2;
      await apercu(p).dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: de, clientY: y }], changedTouches: [{ identifier: 1, clientX: de, clientY: y }] });
      await apercu(p).dispatchEvent("touchend", { touches: [], changedTouches: [{ identifier: 1, clientX: a, clientY: y + 4 }] });
    };
    await glisser(300, 120);
    await expect(roue.getByRole("radio", { name: "Ligne" })).toHaveAttribute("aria-checked", "true");
    await expect(apercu(p).locator("[data-modele=ligne]")).toHaveCount(1);
    await glisser(100, 300);
    await expect(roue.getByRole("radio", { name: "Matière" })).toHaveAttribute("aria-checked", "true");
    // Chaque modèle d'un toucher : même titre, « Demander un devis » dans l'écran.
    const choix = roue.getByRole("radio");
    const titreVitrine = await apercu(p).locator("h1").innerText();
    for (const [i, id] of ["atelier", "horizon", "heritage", "ancrage", "impact", "matiere", "ligne", "trame", "relief", "perspective"].entries()) {
      await choix.nth(i).click();
      const vitrine = apercu(p).locator(`[data-modele=${id}]`);
      await expect(vitrine).toHaveCount(1);
      // Le site arrive en douceur (0,32 s) : on le mesure une fois arrivé.
      await p.waitForTimeout(450);
      await expect(vitrine.locator("h1")).toHaveText(titreVitrine.replace(/\s+/g, " ").trim());
      const boutonDevis = vitrine.locator('#accueil a[href="#contact"]');
      await expect(boutonDevis).toBeVisible();
      const cadreDevis = (await boutonDevis.boundingBox())!;
      expect(cadreDevis.x, id).toBeGreaterThanOrEqual(0);
      expect(cadreDevis.x + cadreDevis.width, id).toBeLessThanOrEqual(largeur + 1);
      // Jamais un mot coupé par un tiret (Greg, 8 décembre 2026 : « Ploubaz- ») : aucune coupure automatique.
      expect(await vitrine.evaluate((el) => [...el.querySelectorAll("*")].filter((e) => getComputedStyle(e).hyphens === "auto").length), id).toBe(0);
    }
    await expect(roue.getByRole("radio", { name: "Perspective" })).toHaveAttribute("aria-checked", "true");
    await modeles.getByRole("button", { name: "Choisir ce modèle" }).click();
    await expect(p.getByRole("tabpanel", { name: "Modèles" })).toHaveCount(0);
    // Les autres rubriques : plus d'aperçu, le contenu prend toute la hauteur ; « Voir mon site » reste en haut.
    await onglet(p, "À propos");
    await expect(p.locator("[data-testid=apercu-page]:visible")).toHaveCount(0);
    const champ = (await p.getByRole("textbox", { name: /^Accroche/ }).boundingBox())!;
    const bouton = (await p.getByRole("button", { name: "Voir mon site" }).boundingBox())!;
    expect(bouton.y + bouton.height).toBeLessThanOrEqual(champ.y);
    await onglet(p, "Publier");
    await expect(p.getByRole("switch", { name: /Page visible/ })).toBeVisible();
    await expect(p.getByRole("button", { name: "Partager" })).toBeVisible();
    await sansDefilementHorizontal(p);
    // Un seul chemin : plus d'entrée « Ma page » au Profil ; l'ancienne adresse mène à l'onglet.
    await p.goto("/compte");
    await expect(p.getByRole("link", { name: /Ma page/ })).toHaveCount(0);
    await p.goto("/compte/ma-page");
    await expect(p).toHaveURL(/\/mon-site$/);
    await ctx.close();
  }
});

test("Mon site sur tablette (768 px) : la disposition de l'ordinateur, sur toute la largeur, sans défilement de côté (Greg, 19 novembre 2026)", async ({ browser }) => {
  test.skip(test.info().project.name !== "ordinateur", "une tablette suffit");
  test.setTimeout(120_000);
  const ctx = await browser.newContext({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  const onglets = page.getByRole("tablist", { name: "Réglages du site" });
  await expect(onglets).toHaveAttribute("aria-orientation", "horizontal");
  await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeVisible();
  const aperçu = (await page.getByRole("region", { name: "Aperçu de mon site" }).boundingBox())!;
  expect(aperçu.x + aperçu.width).toBeGreaterThan(700);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "/tmp/claude-0/-home-user-lovable/10a62de8-1d08-5abd-a98e-c3824ee0a600/scratchpad/tablette-768.png" });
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
    await page.getByRole("tabpanel", { name: "Chantiers" }).getByRole("button", { name: "Modifier le chantier « Toiture ardoise »" }).click();
    const fiche = page.getByRole("dialog", { name: "Fiche du chantier" });
    await fiche.getByRole("textbox", { name: "Commune" }).fill("Paimpol");
    // G7 (recette du 1er janvier 2027) : les photos sont juste sous le titre, avant les détails ; le refus de l'année se dit
    // DANS la fiche, sous son champ, et s'efface dès qu'on la corrige.
    const hauteur = async (l: import("@playwright/test").Locator) => (await l.boundingBox())!.y;
    expect(await hauteur(fiche.getByText("Photos", { exact: true }))).toBeLessThan(await hauteur(fiche.getByText("Détails du chantier (facultatif)")));
    await fiche.getByRole("textbox", { name: "Année" }).fill("1850");
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche.getByTestId("erreur-annee")).toHaveText(/^L'année du chantier va de 1900 à \d{4}\.$/);
    await expect(fiche).toBeVisible();
    await fiche.getByRole("textbox", { name: "Année" }).fill("2012");
    await expect(fiche.getByTestId("erreur-annee")).toHaveCount(0);
    await fiche.getByRole("textbox", { name: "Type de travaux" }).fill("Rénovation de toiture");
    await fiche.getByRole("textbox", { name: "Court descriptif" }).fill("Ardoises naturelles neuves posées au crochet.");
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche).toHaveCount(0);
    await expect(page.getByText(/L'année du chantier va de/)).toHaveCount(0);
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

test("Mon site sur téléphone, version finale (Greg, 29 novembre 2026) : rubriques en plein écran, chantiers en cartes et fiche ; la carte « Mon site » de l'accueil suit l'avancement", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "le téléphone seulement");
  test.setTimeout(180_000);
  const dossier = process.env.CAPTURES_MON_SITE;
  const capture = async (nom: string) => (dossier ? page.screenshot({ path: `${dossier}/${nom}.png` }) : undefined);
  await inscrire(page, `Toits Martin ${unique()}`);
  // L'accueil, rien de commencé : « Fais ton site en 9 étapes », « Faire mon site » ouvre le parcours guidé.
  await page.goto("/");
  const carte = page.getByRole("region", { name: /Fais ton site en 9 étapes|Ton site est presque prêt|Site en ligne/ });
  await expect(carte.getByRole("heading", { name: "Fais ton site en 9 étapes" })).toBeVisible();
  await carte.scrollIntoViewIfNeeded();
  await capture("accueil-1-rien");
  await carte.getByRole("link", { name: "Faire mon site" }).click();
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide.getByRole("heading", { name: "Modèles", exact: true })).toBeVisible();
  await guide.getByRole("button", { name: "Retour" }).click();
  await expect(guide).toHaveCount(0);
  await expect(page).toHaveURL(/\/mon-site$/);

  // SITE D'EXEMPLE (Greg, 29 novembre 2026) : le site est déjà rempli ; les chantiers et la présentation d'exemple sont
  // marqués « Exemple », et le Publier dit qu'ils ne partiront pas.
  await page.getByRole("button", { name: "Voir mon site" }).filter({ visible: true }).first().click();
  const plein = page.getByRole("dialog", { name: "Aperçu de mon site" });
  const site = plein.getByTestId("apercu-page");
  await expect(site.locator(".pe-chantier-exemple")).toHaveCount(3);
  await expect(site.getByText(/^Couvreur, nous refaisons et entretenons les toitures/).or(site.getByText(/nous refaisons et entretenons les toitures/)).first()).toBeAttached();
  await expect(site.locator(".pe-exemple").first()).toBeAttached();
  if (dossier) {
    await site.evaluate((d) => d.scrollTo(0, 0));
    await page.screenshot({ path: `${dossier}/site-exemple-1-accueil.png` });
    await site.evaluate((d) => d.querySelector("#realisations")?.scrollIntoView({ block: "start" }));
    await expect.poll(() => site.locator(".pe-chantier img").first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
    await page.screenshot({ path: `${dossier}/site-exemple-2-realisations.png` });
    await site.evaluate((d) => d.querySelector("#a-propos")?.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `${dossier}/site-exemple-3-a-propos.png` });
  }
  await plein.getByRole("button", { name: "Retour" }).click();
  await onglet(page, "Publier");
  await expect(page.getByTestId("exemples-non-publies")).toHaveText(/3 chantiers d'exemple, la présentation d'exemple et le logo d'exemple.*jamais publiés/);

  // PLEIN ÉCRAN : une rubrique cache la colonne, l'en-tête et la barre du bas ; en haut, Retour, son nom et Voir mon site.
  await onglet(page, "Contact");
  const rubrique = page.getByRole("dialog", { name: "Rubrique Contact" });
  await expect(rubrique.getByRole("heading", { name: "Contact" })).toBeVisible();
  await expect(rubrique.getByRole("button", { name: "Voir mon site" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Couleurs", exact: true })).toBeHidden();
  const haut = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight - 4)?.closest("[role=dialog]")?.getAttribute("aria-label"));
  expect(haut).toBe("Rubrique Contact");
  // « Retour » tout de suite après la saisie : rien n'est perdu (le brouillon part avant).
  await page.getByRole("textbox", { name: /^Téléphone/ }).first().fill("02 96 11 22 33");
  await capture("rubrique-plein-ecran");
  await rubrique.getByRole("button", { name: "Retour", exact: true }).click();
  await expect(rubrique).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Couleurs", exact: true })).toBeVisible();
  await expect.poll(() => api(page, "GET", "/v1/ma-page").then((r) => (r.body as { reglages: { telephone: string | null } }).reglages.telephone)).toBe("02 96 11 22 33");
  await onglet(page, "Contact");
  await expect(page.getByRole("textbox", { name: /^Téléphone/ }).first()).toHaveValue("02 96 11 22 33");

  // Couleurs : l'aperçu prend tout l'écran, le bandeau de pastilles en bas, « OK » pour revenir.
  await onglet(page, "Couleurs");
  await expect(page.getByRole("tab", { name: "Contact", exact: true })).toBeHidden();
  const ap = page.locator("[data-testid=apercu-page]:visible");
  await expect(ap).toHaveCount(1);
  expect((await ap.boundingBox())!.y).toBeLessThanOrEqual(60);
  await capture("couleurs-plein-ecran");
  await page.locator("#reglages-site").getByRole("button", { name: "OK" }).click();

  // CHANTIERS : la liste en cartes, « Nouveau chantier » en haut, une fiche à part.
  await onglet(page, "Chantiers");
  const panneau = page.getByRole("tabpanel", { name: "Chantiers" });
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
  await expect(carte.getByRole("link", { name: "Continuer mon site" })).toHaveAttribute("href", "/mon-site?guide=1");
  await carte.scrollIntoViewIfNeeded();
  await capture("accueil-2-brouillon");
  // Le cas du test de Greg (11 décembre 2026) : l'adresse visitée AVANT la publication (« introuvable » gardé en cache),
  // puis publiée sans passer par l'éditeur : « Voir » doit quand même ouvrir la page.
  const { adresse } = (await api(page, "GET", "/v1/ma-page/etat")).body as { adresse: string };
  await page.goto(`/e/${adresse}`);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await page.goto("/");
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  await page.reload();
  // En ligne, sur téléphone (Greg, 11 décembre 2026) : UNE ligne « Site en ligne · Voir · Copier », et « Voir » ouvre la
  // VRAIE page (avant : « Page introuvable » sur le test).
  const voir = carte.getByRole("link", { name: "Voir mon site" });
  await expect(voir).toHaveAttribute("href", /^\/e\/toits-martin-.*\?depuis=mon-site$/);
  await expect(carte.getByRole("button", { name: "Copier le lien" })).toHaveText("Copier");
  const hauteurs = await carte.evaluate((el) => [...el.querySelectorAll("p, a, button")].map((n) => Math.round(n.getBoundingClientRect().height)));
  expect(Math.max(...hauteurs)).toBeLessThan(50);
  await carte.scrollIntoViewIfNeeded();
  await capture("accueil-3-publie");
  await voir.click();
  await expect(page).toHaveURL(/\/e\/toits-martin-/);
  await expect(page.getByText("Page introuvable")).toHaveCount(0);
});

test("PARCOURS EN 9 ÉTAPES (Greg, 6 décembre 2026 ; « Précédent » du 5 décembre) : Modèle et Couleurs se regardent dans un petit téléphone, les autres étapes en plein écran ; « Voir mon site » à chaque étape, pile sur la zone ; « Ton site est prêt » à la fin ; l'ancien (« Aperçu », « Rubriques », « Terminer », le logo dans Photos) n'existe plus", async ({ page }, info) => {
  test.setTimeout(180_000);
  const telephone = info.project.name === "telephone";
  const dossier = process.env.CAPTURES_MON_SITE;
  const capture = async (nom: string) => (dossier && telephone ? page.screenshot({ path: `${dossier}/parcours-${nom}.png` }) : undefined);
  await inscrire(page, `Toits Précédent ${unique()}`);
  await page.goto("/");
  const carte = page.getByRole("region", { name: /Fais ton site en 9 étapes/ });
  await carte.scrollIntoViewIfNeeded();
  await carte.getByRole("link", { name: "Faire mon site" }).click();
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(info.project.name === "telephone" ? guide.getByRole("heading", { name: "Modèles", exact: true }) : guide.getByText("Choisis ton modèle")).toBeVisible();
  // Ancien supprimé : plus de bouton « Aperçu », plus de liste « Rubriques », plus de « Terminer ».
  await expect(guide.getByRole("button", { name: "Aperçu", exact: true })).toHaveCount(0);
  await expect(guide.getByRole("combobox", { name: "Rubriques" })).toHaveCount(0);
  await expect(guide.getByRole("button", { name: "Terminer" })).toHaveCount(0);
  await expect(guide.getByRole("button", { name: /^Étape \d : / })).toHaveCount(9);
  // Étape 1 : pas de « Précédent » ; les étapes pas encore vues sont grisées.
  await expect(guide.getByRole("button", { name: "Étape 1 : Modèle" })).toHaveAttribute("aria-current", "step");
  await expect(guide.getByRole("button", { name: "Étape 3 : Logo" })).toBeDisabled();
  await expect(guide.getByRole("button", { name: "Précédent", exact: true })).toHaveCount(0);
  if (telephone) {
    // Le petit téléphone : le site entier, réduit ; un toucher sur un modèle le change aussitôt.
    const mini = guide.getByTestId("parcours-vitrine-apercu");
    await expect(mini).toBeVisible();
    const modeles = guide.getByRole("radiogroup", { name: "Modèles" }).getByRole("radio");
    expect(await modeles.count()).toBeGreaterThan(1);
    const avant = await mini.locator(".pe").getAttribute("data-modele");
    const choisi = await modeles.evaluateAll((els) => els.findIndex((e) => e.getAttribute("aria-checked") === "true"));
    const autre = choisi === 0 ? 1 : 0;
    await modeles.nth(autre).click();
    await expect(modeles.nth(autre)).toHaveAttribute("aria-checked", "true");
    await expect(mini.locator(".pe")).not.toHaveAttribute("data-modele", avant ?? "");
    await modeles.nth(choisi).click();
    await expect(mini.locator(".pe")).toHaveAttribute("data-modele", avant ?? "");
    await capture("1-modele");
  }
  await guide.getByRole("button", { name: "Choisir ce modèle" }).click();
  // Étape 2 : une palette choisie, puis « Annuler l'essai de couleur » (un essai, pas une étape).
  const etape = (n: number, nom: string) => expect(guide.getByRole("button", { name: `Étape ${n} : ${nom}` })).toHaveAttribute("aria-current", "step");
  const reglages = guide.locator("#reglages-parcours-vitrine");
  await etape(2, "Couleurs");
  if (telephone) await expect(guide.getByTestId("parcours-vitrine-apercu")).toBeVisible();
  await reglages.getByRole("radiogroup", { name: "Palettes" }).getByRole("radio").nth(2).click();
  await expect(guide.getByRole("button", { name: "Annuler l'essai de couleur" })).toBeVisible();
  await expect(guide.getByRole("button", { name: "Annuler", exact: true })).toHaveCount(0);
  const couleur = async () => ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { couleur: string | null } }).reglages.couleur;
  await expect.poll(couleur).not.toBeNull();
  const choisie = await couleur();
  await capture("2-couleurs");
  await guide.getByRole("button", { name: /^Suivant/ }).click();
  // Étape 3 : le logo, à lui seul, en plein écran (pas d'aperçu miniature pendant la saisie sur téléphone).
  await etape(3, "Logo");
  await expect(guide.getByRole("heading", { name: "Ton logo" })).toBeVisible();
  await expect(guide.getByText("Ajouter mon logo")).toBeVisible();
  if (telephone) await expect(guide.getByTestId("parcours-vitrine-apercu")).toHaveCount(0);
  await capture("3-logo");
  // « Voir mon site » : le site en plein écran, pile sur le logo encadré de jaune ; « Revenir à l'étape Logo » ramène.
  await guide.getByRole("button", { name: "Voir mon site" }).click();
  const plein = guide.getByRole("region", { name: "Mon site en plein écran" });
  await expect(plein).toBeVisible();
  await expect(plein.locator(".pe-entete .pe-marque[data-zone-etape]")).toHaveCount(1);
  await capture("4-voir-mon-site-logo");
  await plein.getByRole("button", { name: "Revenir à l'étape Logo" }).click();
  await expect(plein).toHaveCount(0);
  await etape(3, "Logo");
  // Le retour du navigateur fait pareil, sans quitter le parcours.
  await guide.getByRole("button", { name: "Voir mon site" }).click();
  await expect(plein).toBeVisible();
  await page.goBack();
  await expect(plein).toHaveCount(0);
  await expect(page).toHaveURL(/\/mon-site\?guide=1$/);
  await etape(3, "Logo");
  await guide.getByRole("button", { name: /^Suivant/ }).click();
  await etape(4, "Textes");
  await expect(guide.getByRole("heading", { name: "Les textes de ton site" })).toBeVisible();
  await page.screenshot({ path: `test-results/${info.project.name}-parcours-precedent.png` });
  // « Précédent » : l'étape d'avant, rien de défait (le brouillon garde la couleur).
  await guide.getByRole("button", { name: "Précédent", exact: true }).click();
  await etape(3, "Logo");
  await guide.getByRole("button", { name: "Précédent", exact: true }).click();
  await etape(2, "Couleurs");
  expect(await couleur()).toBe(choisie);
  await expect(guide.getByRole("radiogroup", { name: "Palettes" }).getByRole("radio").nth(2)).toHaveAttribute("aria-checked", "true");
  // Les numéros : une étape déjà vue se touche (4 : Textes), une étape pas encore vue reste grisée (5 : Photos).
  await expect(guide.getByRole("button", { name: "Étape 5 : Photos" })).toBeDisabled();
  await guide.getByRole("button", { name: "Étape 4 : Textes" }).click();
  await etape(4, "Textes");
  // Prestations : « Voir mon site » ouvre le site sur les prestations.
  for (const [n, nom] of [[5, "Photos"], [6, "Prestations"]] as const) {
    await guide.getByRole("button", { name: /^Suivant/ }).click();
    await etape(n, nom);
  }
  await guide.getByRole("button", { name: "Voir mon site" }).click();
  await expect(plein.locator("#prestations[data-zone-etape]")).toHaveCount(1);
  await plein.getByRole("button", { name: "Revenir à l'étape Prestations" }).click();
  for (const [n, nom] of [[7, "Chantiers"], [8, "Réseaux"], [9, "Contact"]] as const) {
    await guide.getByRole("button", { name: /^Suivant/ }).click();
    await etape(n, nom);
  }
  // La fin : « Ton site est prêt », l'adresse, ce qui reste à remplacer, « Voir mon site complet » et « Publier mon site ».
  await guide.getByRole("button", { name: /^Suivant/ }).click();
  const fin = guide.getByRole("region", { name: "Ton site est prêt" });
  await expect(fin.getByRole("heading", { name: "Ton site est prêt" })).toBeVisible();
  await expect(fin.getByText(/\/e\/toits-precedent-/)).toBeVisible();
  await expect(fin.getByTestId("fin-reste")).toContainText(/chantiers? d'exemple/);
  await capture("5-fin");
  await fin.getByRole("button", { name: "Voir mon site complet" }).click();
  await expect(plein).toBeVisible();
  await plein.getByRole("button", { name: "Revenir à la fin" }).click();
  await fin.getByRole("button", { name: "Publier mon site" }).click();
  await expect(page.getByRole("dialog", { name: "Ton site est en ligne" }).getByTestId("adresse-en-ligne")).toContainText("/e/toits-precedent-");
  await page.getByRole("dialog", { name: "Ton site est en ligne" }).getByRole("button", { name: "Fermer" }).click();
  await fin.getByRole("button", { name: "Retour à Mon site" }).click();
  await expect(guide).toHaveCount(0);
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(page.getByRole("button", { name: "Modifier en 9 étapes" }).first()).toBeVisible();
  // Retour au parcours : il reprend à la dernière étape vue, et la barre latérale n'a plus le logo dans « Photos » du parcours.
  await page.getByRole("button", { name: "Modifier en 9 étapes" }).first().click();
  await etape(9, "Contact");
  await guide.getByRole("button", { name: "Étape 5 : Photos" }).click();
  await expect(guide.getByRole("region", { name: "Photos" }).getByText("Ajouter mon logo")).toHaveCount(0);
  await guide.getByRole("button", { name: "Étape 1 : Modèle" }).click();
  await expect(info.project.name === "telephone" ? guide.getByRole("heading", { name: "Modèles", exact: true }) : guide.getByText("Choisis ton modèle")).toBeVisible();
  expect(await couleur()).toBe(choisie);
});
/** Rien de l'éditeur supprimé (« Modifier / Aperçu » et sa barre « Titre, Photo, Téléphone… ») n'est à l'écran. */
/** Un logo large et plat (5 fois plus large que haut), dessiné dans la page, avec des marges blanches. */
async function logoLarge(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const t = document.createElement("canvas");
    t.width = 1200;
    t.height = 400;
    const c = t.getContext("2d")!;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, t.width, t.height);
    c.fillStyle = "#1a5b45";
    c.fillRect(100, 150, 1000, 100);
    c.fillStyle = "#e0a800";
    c.beginPath();
    c.arc(160, 200, 45, 0, Math.PI * 2);
    c.fill();
    return t.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(b64, "base64");
}

/** Le rapport largeur / hauteur de l'aperçu « Dans la barre de ton site » (arrondi au dixième). */
async function rapportDuRecadrage(cadrage: Locator) {
  const toile = cadrage.getByRole("img", { name: "Aperçu du logo recadré" });
  await expect.poll(async () => toile.evaluate((t: HTMLCanvasElement) => t.width)).toBeGreaterThan(1);
  return toile.evaluate((t: HTMLCanvasElement) => Math.round((t.width / t.height) * 10) / 10);
}

/** Glisse un élément au doigt de dx, dy pixels (les événements du doigt, comme sur un téléphone). */
async function glisser(page: Page, cible: Locator, dx: number, dy: number) {
  await cible.evaluate((e, { dx, dy }) => {
    const r = e.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const ev = (type: string, cx: number, cy: number) => new PointerEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true });
    e.dispatchEvent(ev("pointerdown", x, y));
    for (let i = 1; i <= 6; i++) e.dispatchEvent(ev("pointermove", x + (dx * i) / 6, y + (dy * i) / 6));
    e.dispatchEvent(ev("pointerup", x + dx, y + dy));
  }, { dx, dy });
}

async function sansEditeurSupprime(page: Page) {
  await expect(page.getByRole("dialog", { name: "Édition du site" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Éléments à modifier" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Autres réglages" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Modifier", exact: true })).toHaveCount(0);
}

test("DEUX PORTES (Greg, 6 décembre 2026) : la barre latérale et « Modifier en 9 étapes » règlent le même brouillon ; « Retour », « Retour à Mon site » et le retour du navigateur ramènent à la barre latérale, jamais à l'éditeur supprimé ; logo Mobiiz refusé, logo recadré", async ({ page }, info) => {
  test.setTimeout(180_000);
  const telephone = info.project.name === "telephone";
  await inscrire(page, `Toits Deux Portes ${unique()}`);
  await page.goto("/mon-site");
  await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeAttached();
  await expect(page.getByRole("tab", { name: "Couleurs", exact: true })).toBeVisible();
  await sansEditeurSupprime(page);
  if (telephone) await page.screenshot({ path: "test-results/telephone-barre-laterale.png" });

  // Porte 1 : la barre latérale. Une accroche écrite ici…
  await onglet(page, "À propos");
  await page.getByRole("tabpanel", { name: "À propos" }).getByLabel("Accroche").fill("Ardoise et zinc, du Trégor au Goëlo.");
  await enregistre(page);
  await revenirALEntree(page);

  // Porte 2 : « Modifier en 9 étapes ». … se lit dans le parcours, et une palette choisie dans le parcours…
  await page.getByRole("button", { name: "Modifier en 9 étapes" }).first().click();
  await expect(page).toHaveURL(/\/mon-site\?guide=1$/);
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide).toBeVisible();
  // Plus d'interrupteur « Modifier / Aperçu » dans le parcours (il rappelait l'éditeur supprimé) ; « Voir mon site » remplace « Aperçu ».
  await expect(guide.getByRole("group", { name: "Mode du site" })).toHaveCount(0);
  await expect(guide.getByRole("button", { name: "Voir mon site" })).toBeVisible();
  await guide.getByRole("button", { name: "Étape 4 : Textes" }).click();
  await expect(guide.getByRole("region", { name: "Textes" }).getByLabel("Accroche")).toHaveValue("Ardoise et zinc, du Trégor au Goëlo.");
  await guide.getByRole("button", { name: "Étape 2 : Couleurs" }).click();
  const palette = guide.getByRole("region", { name: "Couleurs" }).getByRole("radiogroup", { name: "Palettes" }).getByRole("radio").nth(2);
  await palette.click();
  await expect.poll(async () => ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { couleur: string | null } }).reglages.couleur).not.toBeNull();
  if (telephone) await page.screenshot({ path: "test-results/telephone-modifier-en-8-etapes.png" });
  // « Retour » : la barre latérale, où la même palette est cochée.
  await guide.getByRole("button", { name: "Retour" }).first().click();
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(guide).toHaveCount(0);
  await sansEditeurSupprime(page);
  await onglet(page, "Couleurs");
  await expect(page.getByRole("tabpanel", { name: "Couleurs" }).getByRole("radiogroup", { name: "Palettes" }).getByRole("radio").nth(2)).toHaveAttribute("aria-checked", "true");
  await revenirALEntree(page);

  // Le retour du navigateur referme le parcours (la barre latérale), en avant il le rouvre ; jamais l'éditeur supprimé.
  await page.getByRole("button", { name: "Modifier en 9 étapes" }).first().click();
  await expect(guide).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(guide).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Couleurs", exact: true })).toBeVisible();
  await sansEditeurSupprime(page);
  await page.goForward();
  await expect(guide).toBeVisible();
  // « Retour à Mon site » à la fin du parcours : la barre latérale.
  await guide.getByRole("button", { name: "Étape 9 : Contact" }).click();
  await guide.getByRole("button", { name: /^Suivant/ }).click();
  await guide.getByRole("button", { name: "Retour à Mon site" }).click();
  await expect(guide).toHaveCount(0);
  await expect(page).toHaveURL(/\/mon-site$/);
  // L'ancienne adresse mène à la barre latérale ; l'entrée guidée (carte de l'accueil) au parcours, « Retour » à la barre.
  await page.goto("/compte/ma-page");
  await expect(page).toHaveURL(/\/mon-site$/);
  await sansEditeurSupprime(page);
  await page.goto("/mon-site?guide=1");
  await expect(guide).toBeVisible();
  await guide.getByRole("button", { name: "Retour" }).first().click();
  await expect(page).toHaveURL(/\/mon-site$/);
  await expect(guide).toHaveCount(0);

  // Le logo de Mobiiz n'est jamais celui d'un artisan : refusé après le recadrage, la phrase le dit.
  await onglet(page, "Photos");
  const logo = page.getByRole("tabpanel", { name: "Photos" }).getByRole("region", { name: "Logo" });
  await logo.locator('input[type="file"]').setInputFiles("public/marque/icone-1024.png");
  // RECADRAGE AU DOIGT (Greg, 7 décembre 2026) : un panneau plein écran, visible tout de suite, le logo en entier dans son
  // cadre ; « Utiliser ce logo » et « Annuler » toujours visibles.
  const cadrage = page.getByRole("dialog", { name: "Recadrer mon logo" });
  await expect(cadrage.getByRole("img", { name: "Ton logo en entier" })).toBeInViewport();
  await expect(cadrage.getByRole("button", { name: "Utiliser ce logo" })).toBeInViewport();
  await expect(cadrage.getByRole("button", { name: "Annuler" })).toBeInViewport();
  await cadrage.getByRole("button", { name: "Utiliser ce logo" }).click();
  await expect(cadrage.getByRole("alert")).toContainText("C'est le logo de Mobiiz : ajoute ton propre logo.");
  await cadrage.getByRole("button", { name: "Annuler" }).click();
  await expect(cadrage).toHaveCount(0);
  // Un logo large : en entier au départ (le rapport de l'image), rien de rogné.
  await logo.locator('input[type="file"]').setInputFiles({ name: "logo-large.png", mimeType: "image/png", buffer: await logoLarge(page) });
  expect(await rapportDuRecadrage(cadrage)).toBeGreaterThan(3.5);
  // Plus d'ancienne forme ni de curseur.
  for (const n of ["Telle quelle", "Carrée", "En longueur"]) await expect(cadrage.getByRole("button", { name: n })).toHaveCount(0);
  await expect(cadrage.getByRole("slider")).toHaveCount(0);
  await cadrage.getByRole("button", { name: "Annuler" }).click();
  // Une photo : en entier au départ ; un coin tiré au doigt change le cadre, l'aperçu suit en direct ; « Tout le logo » revient.
  await logo.locator('input[type="file"]').setInputFiles(PHOTO);
  const entier = await rapportDuRecadrage(cadrage);
  await glisser(page, cadrage.getByRole("button", { name: "Coin en bas à droite" }), -90, 0);
  await expect.poll(() => rapportDuRecadrage(cadrage)).toBeLessThan(entier);
  if (telephone) await page.screenshot({ path: "test-results/telephone-recadrer-logo.png" });
  await cadrage.getByRole("button", { name: "Tout le logo" }).click();
  await expect.poll(() => rapportDuRecadrage(cadrage)).toBe(entier);
  await glisser(page, cadrage.getByRole("button", { name: "Coin en haut à gauche" }), 60, 60);
  await cadrage.getByRole("button", { name: "Utiliser ce logo" }).click();
  await expect(cadrage).toHaveCount(0);
  await expect.poll(async () => ((await api(page, "GET", "/v1/company/profile")).body as { hasLogo?: boolean }).hasLogo).toBe(true);
  // Le nouveau logo partout tout de suite : l'écran « Ton logo » et le site (la même image que celle envoyée).
  const envoye = await page.evaluate(async () => (await (await fetch("/v1/company/logo?v=x", { headers: { "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" } })).arrayBuffer()).byteLength);
  expect(envoye).toBeGreaterThan(200);
  await logo.getByRole("button", { name: "Recadrer mon logo" }).click();
  await expect(cadrage.getByRole("img", { name: "Aperçu du logo recadré" })).toBeVisible();
  await cadrage.getByRole("button", { name: "Annuler" }).click();
});

test("CLAVIER DANS UNE FENÊTRE (Greg, 8 décembre 2026, capture iPhone « Nouveau chantier ») : avec le clavier ouvert, la fiche prend la zone visible, « Annuler / Enregistrer » reste juste au-dessus du clavier, le champ actif reste visible au-dessus d'eux jusqu'au dernier champ, et la fiche reprend sa taille quand le clavier se ferme", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "le téléphone seulement");
  test.setTimeout(120_000);
  // Le clavier de l'iPhone, simulé : il rétrécit la zone visible (`visualViewport`) et Safari la décale (offsetTop).
  await page.addInitScript(() => {
    const vv = new EventTarget() as EventTarget & { height: number; width: number; offsetTop: number; offsetLeft: number; scale: number; pageTop: number; pageLeft: number };
    Object.assign(vv, { height: window.innerHeight, width: window.innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    (window as unknown as { clavier: (h: number, haut: number) => void }).clavier = (h, haut) => {
      vv.height = h;
      vv.offsetTop = haut;
      vv.dispatchEvent(new Event("resize"));
      vv.dispatchEvent(new Event("scroll"));
    };
  });
  const clavier = (h: number, haut = 0) => page.evaluate(([a, b]) => (window as unknown as { clavier: (h: number, haut: number) => void }).clavier(a, b), [h, haut] as const);
  await inscrire(page, `Toits Clavier ${unique()}`);
  await page.goto("/mon-site");
  await onglet(page, "Chantiers");
  await page.getByRole("tabpanel", { name: "Chantiers" }).getByRole("button", { name: "Nouveau chantier" }).click();
  const fiche = page.getByRole("dialog", { name: "Fiche du chantier" });
  await expect(fiche.getByRole("heading", { name: "Nouveau chantier" })).toBeVisible();
  const ecran = await page.evaluate(() => window.innerHeight);
  const visible = ecran - 330;
  const enregistrer = fiche.getByRole("button", { name: "Enregistrer" });

  // Le champ « Année » (celui de la capture) : le clavier s'ouvre, Safari décale la zone de 90 px.
  await fiche.getByRole("textbox", { name: "Année" }).click();
  await clavier(visible, 90);
  await expect.poll(async () => Math.round((await fiche.boundingBox())!.height)).toBe(visible);
  await expect.poll(async () => Math.round((await fiche.boundingBox())!.y)).toBe(90);
  const barre = (await enregistrer.boundingBox())!;
  expect(barre.y + barre.height).toBeLessThanOrEqual(90 + visible);
  const sousLeChamp = async (nom: string) => {
    const r = (await fiche.getByRole("textbox", { name: nom }).boundingBox())!;
    const b = (await enregistrer.boundingBox())!;
    return r.y >= 90 && r.y + r.height <= b.y;
  };
  await expect.poll(() => sousLeChamp("Année")).toBe(true);

  // Le dernier champ se rejoint et reste au-dessus de la barre de boutons.
  await fiche.getByRole("textbox", { name: "Court descriptif" }).focus();
  await clavier(visible, 90);
  await expect.poll(() => sousLeChamp("Court descriptif")).toBe(true);
  await fiche.getByRole("textbox", { name: "Court descriptif" }).fill("Réfection complète en ardoise.");

  // Clavier fermé, champ quitté : la fiche reprend tout l'écran.
  await clavier(ecran, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect.poll(async () => Math.round((await fiche.boundingBox())!.height)).toBe(ecran);
  await expect.poll(async () => Math.round((await fiche.boundingBox())!.y)).toBe(0);
});

test("CHOIX DU MODÈLE : les flèches hors de l'aperçu (barre noire sur téléphone, panneau sur ordinateur ; Greg, 24 décembre 2026), les voisins qui dépassent, l'invitation à glisser une seule fois", async ({ page }, info) => {
  test.setTimeout(120_000);
  await inscrire(page, `Toits Glisse ${unique()}`);
  await page.goto("/mon-site?guide=1");
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide).toBeVisible();
  // L'invitation : une seule fois, la phrase, puis elle s'en va (premier changement de modèle ou 3 secondes).
  await expect(guide.getByText("Glisse pour voir les autres modèles")).toBeVisible();
  if (info.project.name === "telephone") await page.screenshot({ path: `test-results/telephone-glisser-invite.png` });
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : plus aucune flèche posée sur l'aperçu (elles recouvraient le texte du site) ;
  // elles sont dans la barre noire du bas sur téléphone, dans le panneau de droite sur ordinateur, jamais sur le site.
  await expect(guide.locator(".apercu-fleche, .apercu-fleche-marge")).toHaveCount(0);
  const fleche = (nom: string) => guide.getByRole("button", { name: nom, exact: true });
  const site = (await guide.getByTestId("parcours-vitrine-apercu").filter({ visible: true }).first().boundingBox())!;
  for (const nom of ["Modèle précédent", "Modèle suivant"]) {
    const f = (await fleche(nom).boundingBox())!;
    const dehors = f.y >= site.y + site.height - 1 || f.x >= site.x + site.width - 1 || f.x + f.width <= site.x + 1 || f.y + f.height <= site.y + 1;
    expect(dehors, `${nom} : hors de l'aperçu du site`).toBe(true);
  }
  // Un nouveau site démarre en Horizon (2e) : un voisin de chaque côté.
  await expect(fleche("Modèle suivant")).toBeEnabled();
  await expect(guide.locator(".apercu-voisin-gauche")).toHaveCount(1);
  await expect(guide.locator(".apercu-voisin-droite")).toHaveCount(1);
  await fleche("Modèle précédent").click();
  await expect(guide.getByText("Glisse pour voir les autres modèles")).toHaveCount(0);
  // Premier modèle : la flèche « précédent » grisée, aucun voisin à gauche.
  await expect(fleche("Modèle précédent")).toBeDisabled();
  await expect(guide.locator(".apercu-voisin-gauche")).toHaveCount(0);
  await fleche("Modèle suivant").click();
  await expect(fleche("Modèle précédent")).toBeEnabled();
  await page.screenshot({ path: `test-results/${info.project.name}-modeles-fleches.png` });
  // Rouvert : l'invitation ne revient plus.
  await page.goto("/mon-site?guide=1");
  await expect(guide).toBeVisible();
  await expect(guide.locator(".apercu-voisin-droite")).toHaveCount(1);
  await expect(guide.getByText("Glisse pour voir les autres modèles")).toHaveCount(0);
});

test("« Autre prestation » ajoute une ligne qui reste à l'écran, le curseur dans son titre, puis s'enregistre (Greg, 9 décembre 2026 : « le bouton ne fonctionne pas »)", async ({ page }) => {
  test.setTimeout(120_000);
  await inscrire(page, `Toits Presta ${unique()}`);
  await page.goto("/mon-site");
  await onglet(page, "Prestations");
  const panneau = page.getByRole("tabpanel", { name: "Prestations" });
  const avant = await panneau.getByRole("textbox", { name: /^Titre de la prestation/ }).count();
  await panneau.getByRole("button", { name: "Autre prestation" }).click();
  const titre = panneau.getByRole("textbox", { name: `Titre de la prestation ${avant + 1}` });
  // La ligne vide reste, même après la réponse du serveur (qui ne garde pas une prestation sans titre).
  await page.waitForTimeout(1200);
  await expect(titre).toBeVisible();
  await expect(titre).toBeFocused();
  await titre.fill("Pose de Velux");
  await enregistre(page);
  await page.reload();
  await onglet(page, "Prestations");
  await expect(page.getByRole("tabpanel", { name: "Prestations" }).getByRole("textbox", { name: `Titre de la prestation ${avant + 1}` })).toHaveValue("Pose de Velux");
});

/**
 * LES RÉSEAUX SOCIAUX (Greg, 11 décembre 2026) : un lien ou « @nom », un lien refusé dit quoi corriger sous son champ ;
 * sur le site, « Suivez nos chantiers » près du contact et de petites icônes en bas, dans les 10 modèles, liens ouverts
 * dans un nouvel onglet (rel="noopener"), aucun script des réseaux ; aucun réseau : rien du tout. L'étape « Réseaux » du
 * parcours est la 8e, avant « Contact ».
 */
/** Comme l'éditeur après une publication : la page publique est régénérée tout de suite (sinon elle reste 5 minutes en cache). */
const rafraichir = (page: Page) =>
  page.evaluate(async () => {
    const c = localStorage.getItem("baticlair.companyId");
    await fetch("/api/pages-entreprises/rafraichir", { method: "POST", headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, body: "{}" });
  });

test("RÉSEAUX SOCIAUX : saisie, refus clair, bloc « Suivez nos chantiers » et pied dans les 10 modèles, rien sans réseau", async ({ page }, info) => {
  test.setTimeout(240_000);
  await inscrire(page, `Toits Reseaux ${unique()}`);
  await page.goto("/mon-site");
  await onglet(page, "Contact");
  const panneau = page.getByRole("tabpanel", { name: "Contact" });
  await panneau.getByRole("textbox", { name: "Instagram" }).fill("@toits.reseaux");
  await panneau.getByRole("textbox", { name: "YouTube" }).fill("https://www.instagram.com/pas-youtube");
  await expect(panneau.getByRole("alert")).toHaveText(/ne mène pas à YouTube/);
  await panneau.getByRole("textbox", { name: "YouTube" }).fill("");
  await panneau.getByRole("textbox", { name: "Facebook" }).fill("facebook.com/toitsreseaux");
  await expect.poll(async () => ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { reseaux: unknown } }).reglages.reseaux, { timeout: 15_000 }).toEqual({ facebook: "https://www.facebook.com/toitsreseaux", instagram: "https://www.instagram.com/toits.reseaux" });
  await expect(panneau.getByRole("alert")).toHaveCount(0);
  const { adresse } = ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { adresse: string } }).reglages;
  const modeles = ["atelier", "horizon", "heritage", "ancrage", "impact", "matiere", "ligne", "trame", "relief", "perspective"];
  const dossier = process.env.CAPTURES_RESEAUX;
  const scripts: string[] = [];
  page.on("request", (r) => {
    if (/facebook|instagram|tiktok|linkedin|youtube|fbcdn|google-analytics/.test(new URL(r.url()).hostname)) scripts.push(r.url());
  });
  for (const m of modeles) {
    expect((await api(page, "PATCH", "/v1/ma-page", { modele: m })).status).toBe(200);
    expect((await api(page, "POST", "/v1/ma-page/publication")).status).toBe(201);
    await rafraichir(page);
    await page.goto(`/e/${adresse}`);
    const bloc = page.getByRole("region", { name: "Suivez nos chantiers" });
    await expect(bloc, m).toBeVisible();
    const liens = bloc.getByRole("link");
    await expect(liens).toHaveCount(2);
    for (const l of await liens.all()) {
      await expect(l).toHaveAttribute("target", "_blank");
      await expect(l).toHaveAttribute("rel", /noopener/);
    }
    await expect(liens.first()).toHaveAttribute("href", "https://www.facebook.com/toitsreseaux");
    await expect(page.getByRole("navigation", { name: "Réseaux sociaux" }).getByRole("link")).toHaveCount(2);
    if (dossier) {
      await bloc.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, -120));
      await page.screenshot({ path: `${dossier}/${info.project.name}-${m}.png` });
    }
  }
  // Aucun script ni pixel des réseaux : rien n'a été chargé chez eux.
  expect(scripts).toEqual([]);
  // Les données structurées les donnent aux moteurs (sameAs).
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(ld).toContain("https://www.instagram.com/toits.reseaux");
  // Aucun réseau : ni bloc, ni icônes.
  expect((await api(page, "PATCH", "/v1/ma-page", { reseaux: { facebook: "", instagram: "" } })).status).toBe(200);
  expect((await api(page, "POST", "/v1/ma-page/publication")).status).toBe(201);
  await rafraichir(page);
  await page.goto(`/e/${adresse}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Suivez nos chantiers")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Réseaux sociaux" })).toHaveCount(0);
  // Le parcours : « Réseaux » est la 8e étape, juste avant « Contact ».
  await page.goto("/mon-site?guide=1");
  const guide = page.getByRole("dialog", { name: "Créer ou modifier mon site" });
  await expect(guide.getByRole("button", { name: "Étape 8 : Réseaux" })).toBeAttached();
  await expect(guide.getByRole("button", { name: "Étape 9 : Contact" })).toBeAttached();
  // Comme un artisan : « Suivant » jusqu'à « Tes réseaux », puis « Passer » mène au contact sans rien changer.
  for (let i = 0; i < 10 && !(await guide.getByRole("heading", { name: "Tes réseaux" }).isVisible()); i++) {
    await guide.getByRole("button", { name: /^(Suivant|Choisir ce modèle)/ }).first().click();
  }
  await expect(guide.getByRole("textbox", { name: "Instagram" })).toBeVisible();
  if (dossier) await page.screenshot({ path: `${dossier}/${info.project.name}-etape-reseaux.png` });
  await guide.getByRole("button", { name: "Passer", exact: true }).click();
  await expect(guide.getByRole("heading", { name: "Ton contact" })).toBeVisible();
  expect(((await api(page, "GET", "/v1/ma-page")).body as { reglages: { reseaux: unknown } }).reglages.reseaux).toEqual({});
});
