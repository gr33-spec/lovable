import fs from "node:fs";
import path from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * LES ALERTES DU GROUPÉ ET L'INSTALLATION (Greg, 9 décembre 2026, « go pour coder ») :
 * - la vignette noire en haut de l'accueil et de l'onglet Groupés (titre, texte, chrono, « Ajouter »), fermable pour de bon ;
 * - la grille de Profil › Notifications (téléphone, appli, e-mail ; pas d'e-mail pour « s'ajoute » ; l'offre reste dans l'appli) ;
 * - les guides d'installation par appareil : Android (la vraie fenêtre, sinon les étapes), iPhone Safari (flèche en bas),
 *   iPhone Chrome (flèche en haut), Facebook / Instagram (« Ouvre Mobiiz dans ton navigateur ») ; rien sur ordinateur ;
 * - « Plus tard » retenu ; installée, plus rien ; « Être prévenu des groupés ? » une fois installée, « Non merci » retenu ;
 * - jamais un mot sur les magasins d'applications.
 * Les alertes automatiques sont coupées dans les parcours (elles dépendent de l'heure) : la route de test en pose une vraie.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.ALERTES_CAPTURES ?? "test-results/alertes-installation";
const SECRET = { authorization: "Bearer e2e-secret-de-la-tache" };
const MAGASINS = /App Store|Play Store|Google Play|magasin d'applications/i;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function capture(page: Page, nom: string) {
  fs.mkdirSync(CAPTURES, { recursive: true });
  // La feuille finit de monter (300 ms) avant la photo.
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(CAPTURES, `${nom}.png`) });
}

async function inscrire(page: Page) {
  const email = `artisan-${unique()}@example.fr`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Greg/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
  await confirmerEmail(page, email);
}

/**
 * L'installation se propose au bon moment : après une première liste (Greg, 11 décembre 2026 ; avant : dès l'inscription).
 * Une liste créée, puis l'accueil.
 */
async function avecUneListe(page: Page) {
  const statut = await page.evaluate(async () => {
    const companyId = localStorage.getItem("baticlair.companyId");
    const r = await fetch("/v1/quantitatifs", { method: "POST", headers: { "content-type": "application/json", ...(companyId ? { "x-company-id": companyId } : {}) }, body: JSON.stringify({ lignes: [{ libelle: "Ardoise naturelle 32×22", quantite: "900", unite: "pièces" }] }) });
    return r.status;
  });
  expect(statut).toBe(201);
  await page.goto("/");
}

/** Un téléphone d'un autre modèle (son navigateur, sa taille), avec un compte neuf. */
async function telephone(browser: Browser, appareil: { ua: string; base: keyof typeof devices }): Promise<Page> {
  const ctx = await browser.newContext({ ...devices[appareil.base], userAgent: appareil.ua });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await inscrire(page);
  await avecUneListe(page);
  return page;
}

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1";
const IPHONE_FACEBOOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.0;FBBV/1;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/17.5;FBSS/3;FBID/phone;FBLC/fr_FR;FBOP/5]";
const ANDROID_INSTAGRAM = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android";

test("la vignette du groupé : en haut de l'accueil et de l'onglet Groupés, le chrono, « Ajouter », ✕ pour de bon", async ({ page }) => {
  await inscrire(page);
  expect((await page.request.post("/v1/internal/test/catalogue-groupe", { data: { departement: "22" }, headers: SECRET })).status()).toBe(200);
  const companyId = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  const r = await page.request.post("/v1/internal/test/alerte-groupe", { data: { companyId, departement: "22", type: "ouverture" }, headers: SECRET });
  expect(r.status(), await r.text()).toBe(200);
  await page.goto("/");
  const vignette = page.getByRole("region", { name: "Alerte du groupé" });
  await expect(vignette).toBeVisible();
  await expect(vignette.getByText("Groupé ouvert dans le 22")).toBeVisible();
  await expect(vignette.getByText(/: clôture le \d+ \p{L}+\. Ajoute tes quantités\.$/u)).toBeVisible();
  await expect(vignette.getByText(/\d+ j \d+ h$|\d+ h \d+ min$/)).toBeVisible();
  await expect(vignette.getByRole("link", { name: "Ajouter" })).toHaveAttribute("href", /^\/achats-groupes\?ajouter=1&type=/);
  // Noir Mobiiz dans les deux thèmes, en haut de l'accueil (avant « Nouveau quantitatif »).
  expect(await vignette.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(20, 20, 20)");
  const haut = async (nom: string) => (await page.getByRole("region", { name: nom }).boundingBox())!.y;
  expect(await haut("Alerte du groupé")).toBeLessThan(await haut((page.viewportSize()?.width ?? 1280) < 1024 ? "Fais ton premier quantitatif" : "Nouveau quantitatif"));
  await capture(page, `${test.info().project.name}-01-vignette-accueil`);
  await page.goto("/achats-groupes");
  await expect(vignette.getByText("Groupé ouvert dans le 22")).toBeVisible();
  await capture(page, `${test.info().project.name}-02-vignette-groupes`);
  await vignette.getByRole("button", { name: "Fermer l'alerte" }).click();
  await expect(vignette).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Achats groupés" })).toBeVisible();
  await expect(vignette).toHaveCount(0);
});

test("Profil › Notifications : la grille des alertes du groupé, enregistrée aussitôt ; « Sur ce téléphone »", async ({ page }) => {
  await inscrire(page);
  await page.goto("/compte/notifications");
  const grille = page.getByRole("table", { name: "Alertes du groupé, par canal" });
  await expect(grille).toBeVisible();
  await expect(grille.getByRole("columnheader")).toHaveText(["Alerte", "Téléphone", "Dans l'appli", "E-mail"]);
  await expect(grille.getByRole("rowheader")).toHaveText(["Nouveau groupé ouvert", "Un artisan vient de s'ajouter", "Le groupé part", "Rappel 48 h avant la clôture", "Offres arrivées"]);
  // Pas d'e-mail pour « s'ajoute » ni « le groupé part » ; l'offre reste toujours dans l'appli.
  await expect(grille.getByLabel("Un artisan vient de s'ajouter : pas d'e-mail")).toBeVisible();
  await expect(grille.getByRole("checkbox", { name: "Offres arrivées : Dans l'appli (toujours)" })).toBeDisabled();
  const tel = grille.getByRole("checkbox", { name: "Nouveau groupé ouvert : Téléphone" });
  await expect(tel).toHaveAttribute("aria-checked", "true");
  await tel.click();
  await expect(tel).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(grille.getByRole("checkbox", { name: "Nouveau groupé ouvert : Téléphone" })).toHaveAttribute("aria-checked", "false");
  const ceTel = page.getByRole("region", { name: "Sur ce téléphone" });
  await expect(ceTel).toBeVisible();
  if (test.info().project.name === "ordinateur") await expect(ceTel).toContainText("Sur ordinateur, rien à installer");
  else await expect(ceTel.getByRole("button", { name: "Installer Mobiiz" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText(MAGASINS);
  // Ancien supprimé : l'interrupteur « Activer les notifications » qui ne branchait pas le téléphone.
  await expect(page.getByRole("button", { name: /Activer les notifications|Notifications activées — couper/ })).toHaveCount(0);
  await grille.scrollIntoViewIfNeeded();
  await capture(page, `${test.info().project.name}-03-reglages`);
});

test("installer Mobiiz : un guide par appareil, « Plus tard » retenu, rien sur ordinateur ni une fois installée", async ({ browser, page }) => {
  test.skip(test.info().project.name !== "telephone", "les appareils sont choisis dans le test ; une seule série suffit");
  // Android (Chrome) : la carte de l'accueil, puis la feuille ; sans la fenêtre du téléphone, les deux étapes.
  await inscrire(page);
  // Nouvel artisan sans liste : pas encore de proposition d'installation (Greg, 11 décembre 2026).
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Installer Mobiiz" })).toHaveCount(0);
  await avecUneListe(page);
  const carte = page.getByRole("region", { name: "Installer Mobiiz" });
  await expect(carte).toContainText("Mets Mobiiz sur ton écran d'accueil");
  await carte.getByRole("button", { name: "Installer" }).click();
  const feuille = page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  await expect(feuille).toContainText("Un toucher pour ouvrir Mobiiz comme une appli, et être prévenu des groupés.");
  await capture(page, "04-android");
  await feuille.getByRole("button", { name: "Installer Mobiiz" }).click();
  await expect(feuille).toContainText("Installer l'application");
  await feuille.getByRole("button", { name: "J'ai compris" }).click();
  await expect(feuille).toHaveCount(0);
  // ✕ sur la carte = « Plus tard » : elle ne revient pas (7 jours).
  await carte.getByRole("button", { name: "Plus tard" }).click();
  await expect(carte).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(carte).toHaveCount(0);

  // iPhone Safari : deux étapes, la flèche jaune vers « Partager », en bas.
  const safari = await telephone(browser, { ua: IPHONE_SAFARI, base: "iPhone 13" });
  await safari.getByRole("region", { name: "Installer Mobiiz" }).getByRole("button", { name: "Installer" }).click();
  const fs1 = safari.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  await expect(fs1.getByRole("listitem")).toHaveText([/Touche\s*Partager$/, /Choisis\s*Sur l'écran d'accueil$/]);
  await expect(safari.getByTestId("fleche-bas")).toBeVisible();
  await expect(fs1).not.toContainText(MAGASINS);
  await capture(safari, "05-iphone-safari");
  await fs1.getByRole("button", { name: "J'ai compris" }).click();
  await safari.context().close();

  // iPhone Chrome : « Partager en haut », la flèche en haut à droite.
  const chrome = await telephone(browser, { ua: IPHONE_CHROME, base: "iPhone 13" });
  await chrome.getByRole("region", { name: "Installer Mobiiz" }).getByRole("button", { name: "Installer" }).click();
  const fs2 = chrome.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  await expect(fs2.getByRole("listitem").first()).toHaveText(/Touche\s*Partager en haut$/);
  await expect(chrome.getByTestId("fleche-haut-droite")).toBeVisible();
  await capture(chrome, "06-iphone-chrome");
  await chrome.context().close();

  // Facebook sur iPhone : rien ne s'installe ici ; la flèche vers « … », « Ouvrir dans le navigateur ».
  const fb = await telephone(browser, { ua: IPHONE_FACEBOOK, base: "iPhone 13" });
  await fb.getByRole("region", { name: "Installer Mobiiz" }).getByRole("button", { name: "Installer" }).click();
  const fs3 = fb.getByRole("dialog", { name: "Ouvre Mobiiz dans ton navigateur" });
  await expect(fs3).toContainText("Ici, Mobiiz ne peut pas s'installer.");
  await expect(fs3.getByRole("listitem").last()).toHaveText(/Choisis\s*Ouvrir dans le navigateur$/);
  await expect(fb.getByTestId("fleche-haut-droite")).toBeVisible();
  await capture(fb, "07-facebook-iphone");
  await fb.context().close();

  // Instagram sur Android : le bouton ouvre la même page dans Chrome.
  const insta = await telephone(browser, { ua: ANDROID_INSTAGRAM, base: "Pixel 7" });
  await insta.getByRole("region", { name: "Installer Mobiiz" }).getByRole("button", { name: "Installer" }).click();
  const fs4 = insta.getByRole("dialog", { name: "Ouvre Mobiiz dans ton navigateur" });
  await expect(fs4.getByRole("link", { name: "Ouvrir dans le navigateur" })).toHaveAttribute("href", /^intent:\/\/localhost:3000\/.*#Intent;scheme=https;package=com\.android\.chrome;/);
  await capture(insta, "08-instagram-android");
  await insta.context().close();
});

test("installée : plus de proposition, une seule question « Être prévenu des groupés ? », « Non merci » retenu", async ({ browser }) => {
  test.skip(test.info().project.name !== "telephone", "un téléphone seulement");
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  // Ouverte depuis l'écran d'accueil (mode application) ; la permission du téléphone n'est pas encore demandée.
  await ctx.addInitScript(() => {
    const vraie = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => (q.includes("display-mode: standalone") ? ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : vraie(q));
  });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await inscrire(page);
  await page.goto("/");
  const question = page.getByRole("dialog", { name: "Être prévenu des groupés" });
  await expect(question).toBeVisible();
  await expect(question).toContainText("Être prévenu des groupés de ton département ?");
  await capture(page, "09-question-notifications");
  await question.getByRole("button", { name: "Non merci" }).click();
  await expect(question).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Installer Mobiiz" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(question).toHaveCount(0);
  await page.goto("/compte/notifications");
  await expect(page.getByRole("region", { name: "Sur ce téléphone" })).toContainText("Mobiiz est installé sur ce téléphone.");
  await ctx.close();
});
