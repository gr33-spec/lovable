import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { apercuSite, choisirModele, editeurSite, publierSite, rubriqueSite } from "./mon-site";

/**
 * SITES DES ARTISANS, LE SOCLE (Greg, 27 novembre 2026, cahier 03) : deux modèles qui lisent les mêmes données, l'aller-retour
 * sans perte, le brouillon qui attend « Publier », les palettes ; « Voir mon site » qui s'ouvre selon l'appareil et dont la
 * bascule Ordinateur / Téléphone ne perd aucun changement en cours ; la tablette dans les deux sens.
 *
 * Captures : `CAPTURES_SITES=<dossier>` écrit les deux modèles (ordinateur 1440 px et téléphone) ; sans la variable, aucune.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.CAPTURES_SITES;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Guide" }), async () => {
    await page.getByRole("button", { name: "Passer le guide" }).click();
  });
});

async function inscrire(page: Page, entreprise: string) {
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
  await page.evaluate(async () => {
    const c = localStorage.getItem("baticlair.companyId");
    await fetch("/v1/me/guide/vu", { method: "POST", headers: c ? { "x-company-id": c } : {} });
  });
}

async function toucher(l: Locator) {
  await l.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await l.click();
}

const onglet = rubriqueSite;

/** Enregistré : la phrase, ou, sur téléphone quand il reste des changements à mettre en ligne, le bouton « Publier » qui la remplace. */
const enregistre = (page: Page) => expect(page.getByText("Enregistré dans ton brouillon.").or(page.getByRole("button", { name: "Publier", exact: true })).filter({ visible: true }).first()).toBeVisible();
const apercu = apercuSite;
/** En ligne et à jour : le lien « Voir le site en ligne » du parcours (plus rien à publier). */
const aJour = (page: Page) => expect(editeurSite(page).getByRole("link", { name: "Voir le site en ligne" })).toBeVisible();

async function visiteur(browser: Browser, page: Page, telephone: boolean) {
  const ctx = await browser.newContext({ viewport: page.viewportSize()!, isMobile: telephone, hasTouch: telephone, baseURL: new URL(page.url()).origin });
  return ctx.newPage();
}

async function sansDefilementHorizontal(page: Page, quoi: string) {
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(deborde, quoi).toBeLessThanOrEqual(1);
}

/** Les mentions légales du site (pied de page, dans chaque modèle) : l'éditeur, l'hébergeur, renvoi aux mentions de Mobiiz. */
async function mentionsLegales(v: Page) {
  const mentions = v.locator("footer details").filter({ has: v.locator("summary", { hasText: "Mentions légales" }) });
  await expect(mentions.locator("summary")).toBeVisible();
  await expect(mentions).toContainText("Page éditée par");
  await expect(mentions).toContainText("Hébergement : Mobiiz");
  await expect(mentions).toContainText("Responsable de la publication");
}

test("trois modèles, mêmes données : Horizon (le modèle des nouvelles pages) → Original → Héritage → Horizon sans rien perdre ; rien n'est en ligne avant « Publier »", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const telephone = info.project.name === "telephone";
  const nom = `Toits Martin ${unique()}`;
  await inscrire(page, nom);
  await page.goto("/mon-site");
  await onglet(page, "À propos");
  await page.getByRole("textbox", { name: /^Accroche/ }).fill("Ardoise, zinc et tuile autour de Lannion");
  await page.getByRole("textbox", { name: /^Présentation/ }).fill("Couvreur depuis 15 ans. Nous refaisons vos toitures en ardoise naturelle et en zinc, de Lannion à Paimpol.");
  await toucher(page.getByRole("button", { name: "Assurance décennale" }));
  await onglet(page, "Contact");
  await page.getByRole("textbox", { name: /^Téléphone/ }).fill("02 96 11 22 33");
  await page.getByRole("textbox", { name: /^Zone d'intervention/ }).fill("Lannion");
  await page.getByRole("textbox", { name: /^Horaires/ }).fill("Du lundi au vendredi, 8 h à 18 h");
  await enregistre(page);
  // Une palette : la teinte et les boutons d'un toucher (le jaune Mobiiz n'est pas imposé).
  await onglet(page, "Couleurs");
  await toucher(page.getByRole("radiogroup", { name: "Palettes" }).getByRole("radio", { name: "Bleu nuit et orange" }));
  await enregistre(page);
  await expect(apercu(page).locator(".pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
  // Publier une première fois.
  await onglet(page, "Publier");
  await toucher(page.getByRole("switch", { name: /Page visible/ }));
  const confirmation = page.getByRole("dialog", { name: "Mettre ton site en ligne" });
  await confirmation.getByRole("button", { name: "Publier mon site" }).click();
  await expect(confirmation).toHaveCount(0);
  const adresse = ((await page.getByText(/\/e\/[a-z0-9-]+$/).first().textContent()) ?? "").split("/e/")[1]!.trim();
  const v = await visiteur(browser, page, telephone);
  await v.goto(`/e/${adresse}`);
  await expect(v.locator("[data-modele=horizon]")).toBeVisible();
  await mentionsLegales(v);
  const texteHorizon = await v.locator("main").innerText();
  // Finitions du 28 novembre 2026, communes à tous les modèles. « Enregistrer le contact » : une fiche .vcf faite dans le
  // navigateur, avec le nom, le métier, le téléphone et le lien de la page, jamais l'e-mail.
  const [fiche] = await Promise.all([v.waitForEvent("download"), v.getByRole("button", { name: "Enregistrer le contact" }).click()]);
  expect(fiche.suggestedFilename()).toBe(`${adresse}.vcf`);
  const vcf = await (await fiche.createReadStream()).toArray().then((b) => Buffer.concat(b).toString("utf8"));
  expect(vcf).toContain(`FN:${nom}`);
  expect(vcf).toContain("TEL;TYPE=WORK,VOICE:0296112233");
  expect(vcf).toContain(`/e/${adresse}`);
  expect(vcf).not.toMatch(/EMAIL|@/);
  await expect(v.getByRole("button", { name: "Partager" })).toBeVisible();
  // Le menu suit la rubrique lue ; la barre du haut passe en verre une fois l'accueil passé.
  await v.locator("#contact").scrollIntoViewIfNeeded();
  // Sur téléphone ce menu est caché (le menu déroulant le remplace) : on le lit par son adresse.
  await expect(v.locator('nav[aria-label="Menu de la page"] a[href="#contact"]')).toHaveAttribute("aria-current", "location");
  await expect(v.locator(".pe[data-defile] .pe-entete")).toHaveCSS("background-color", "rgba(255, 255, 255, 0.8)");
  if (CAPTURES) {
    mkdirSync(CAPTURES, { recursive: true });
    await v.screenshot({ path: `${CAPTURES}/${info.project.name}-horizon.png`, fullPage: true });
  }

  // Original : le modèle change dans le brouillon (étape 1, le carrousel) ; le visiteur voit toujours Horizon.
  await choisirModele(page, "Original");
  await enregistre(page);
  await expect(apercu(page).locator("[data-modele=atelier]")).toHaveCount(1);
  await v.reload();
  await expect(v.locator("[data-modele=horizon]")).toBeVisible();
  await mentionsLegales(v);
  // « Publier » met le nouveau modèle en ligne ; les exemples de l'aperçu ne partent jamais : c'est dit avant de publier.
  const miseAJour = page.getByRole("dialog", { name: "Mettre à jour ton site" });
  await editeurSite(page).getByRole("button", { name: "Publier", exact: true }).first().click();
  await expect(miseAJour).toContainText("Les exemples ne sont jamais publiés");
  await miseAJour.getByRole("button", { name: "Publier mon site" }).click();
  await aJour(page);
  await v.reload();
  await expect(v.locator("[data-modele=atelier]")).toBeVisible();
  await mentionsLegales(v);
  // Mêmes données : chaque texte de l'artisan est là.
  for (const t of ["Ardoise, zinc et tuile autour de Lannion", "Du lundi au vendredi", "02 96 11 22 33", "Assurance décennale", "Couvreur depuis 15 ans"]) await expect(v.locator("main").getByText(t, { exact: false }).first()).toBeVisible();
  await expect(v.locator(".pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
  await sansDefilementHorizontal(v, "Original");
  if (CAPTURES) await v.screenshot({ path: `${CAPTURES}/${info.project.name}-original.png`, fullPage: true });

  // Héritage (Greg, 30 novembre 2026) : ivoire, titres à empattements, boutons rectangulaires ; mêmes données. « Publier » est jaune.
  await choisirModele(page, "Héritage");
  await enregistre(page);
  await expect(apercu(page).locator("[data-modele=heritage]")).toHaveCount(1);
  await expect(editeurSite(page).getByRole("button", { name: "Publier", exact: true }).first()).toHaveCSS("background-color", "rgb(254, 210, 6)");
  await publierSite(page);
  await aJour(page);
  await v.reload();
  await expect(v.locator("[data-modele=heritage]")).toBeVisible();
  await mentionsLegales(v);
  for (const t of ["Ardoise, zinc et tuile autour de Lannion", "Du lundi au vendredi", "02 96 11 22 33", "Assurance décennale", "Couvreur depuis 15 ans"]) await expect(v.locator("main").getByText(t, { exact: false }).first()).toBeVisible();
  await expect(v.locator("main .pe-btn-appel").first()).toHaveCSS("border-radius", "2px");
  await expect(v.locator("main .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
  await sansDefilementHorizontal(v, "Héritage");
  if (CAPTURES) await v.screenshot({ path: `${CAPTURES}/${info.project.name}-heritage.png`, fullPage: true });

  // Retour au modèle précédent, publié : le site est le même qu'avant, mot pour mot.
  await choisirModele(page, "Horizon");
  await enregistre(page);
  await editeurSite(page).getByRole("button", { name: "Publier", exact: true }).first().click();
  await expect(miseAJour).toContainText("Les exemples ne sont jamais publiés");
  await miseAJour.getByRole("button", { name: "Publier mon site" }).click();
  await aJour(page);
  await v.reload();
  await expect(v.locator("[data-modele=horizon]")).toBeVisible();
  await mentionsLegales(v);
  expect(await v.locator("main").innerText()).toBe(texteHorizon);
  await v.context().close();
});

test("« Aperçu » du parcours : le format Téléphone ou Ordinateur, la bascule ne perd aucun changement en cours (un seul éditeur, Greg, 6 décembre 2026)", async ({ page }) => {
  test.setTimeout(150_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  await onglet(page, "À propos");
  const accroche = page.getByRole("textbox", { name: /^Accroche/ });
  // Un changement en cours de frappe, pas encore enregistré, puis tout de suite l'aperçu.
  await accroche.fill("Texte tapé à l'instant");
  await editeurSite(page).getByRole("button", { name: "Aperçu", exact: true }).click();
  const format = editeurSite(page).getByRole("group", { name: "Format du site" });
  await expect(apercu(page).getByText("Texte tapé à l'instant")).toHaveCount(1);
  for (const nom of ["Ordinateur", "Téléphone"]) {
    await format.getByRole("button", { name: nom }).click();
    await expect(format.getByRole("button", { name: nom })).toHaveAttribute("aria-pressed", "true");
    await expect(apercu(page).getByText("Texte tapé à l'instant")).toHaveCount(1);
    await sansDefilementHorizontal(page, `aperçu ${nom}`);
  }
  await editeurSite(page).getByRole("button", { name: "Retour" }).click();
  await expect(accroche).toHaveValue("Texte tapé à l'instant");
  await enregistre(page);
  await page.reload();
  await onglet(page, "À propos");
  await expect(page.getByRole("textbox", { name: /^Accroche/ })).toHaveValue("Texte tapé à l'instant");
});

test("le parcours sur tablette, en portrait puis en paysage : rien ne déborde", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur", "une seule passe suffit (tailles posées à la main)");
  test.setTimeout(120_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  for (const [l, h] of [[768, 1024], [1024, 768]] as const) {
    await page.setViewportSize({ width: l, height: h });
    await page.goto("/mon-site");
    await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeAttached();
    await onglet(page, "Contact");
    await sansDefilementHorizontal(page, `éditeur ${l}`);
    await editeurSite(page).getByRole("button", { name: "Aperçu", exact: true }).click();
    await sansDefilementHorizontal(page, `aperçu ${l}`);
    await editeurSite(page).getByRole("button", { name: "Retour" }).click();
  }
});

test("appli sur ordinateur : le menu se parcourt au clavier, le focus se voit, rien ne déborde à 1280, 1440 et 1920 px", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur", "le menu de gauche n'existe que sur ordinateur");
  test.setTimeout(120_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  for (const largeur of [1280, 1440, 1920]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    for (const chemin of ["/", "/demandes", "/messages", "/achats-groupes", "/compte", "/mon-site", "/chantiers/nouveau"]) {
      await page.goto(chemin);
      await page.waitForLoadState("domcontentloaded");
      await sansDefilementHorizontal(page, `${chemin} à ${largeur} px`);
    }
  }
  // Au clavier : de lien en lien jusqu'à « Messages », Entrée l'ouvre ; le lien qui a le focus porte un contour visible.
  await page.goto("/");
  const messages = page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: /Messages/ });
  let trouve = false;
  for (let i = 0; i < 30 && !trouve; i++) {
    await page.keyboard.press("Tab");
    trouve = await messages.evaluate((el) => el === document.activeElement);
  }
  expect(trouve).toBe(true);
  const contour = await messages.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, largeur: parseFloat(s.outlineWidth), ombre: s.boxShadow };
  });
  expect(contour.style !== "none" && contour.largeur > 0 ? true : contour.ombre !== "none").toBe(true);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/messages$/);
});
