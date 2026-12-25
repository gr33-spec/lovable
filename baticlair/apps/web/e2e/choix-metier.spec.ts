import { expect, test, type Page } from "@playwright/test";

/**
 * L'ÉCRAN DU MÉTIER NE PASSE JAMAIS TOUT SEUL (Greg, 11 décembre 2026, retour d'un artisan du bâtiment : « l'écran du métier
 * est passé avant que je choisisse » ; il avait déjà un compte, réseau peut-être lent). Trois causes trouvées : « Couvreur »
 * était choisi d'office (« Continuer » toujours actif) ; « Continuer » de la carte est au même endroit que celui du métier
 * (un double toucher passait l'écran) ; la réponse tardive « tu as déjà un compte » emmenait ailleurs depuis l'écran du métier.
 * Règle : on ne quitte jamais l'écran du métier sans un choix explicite ; si le métier est déjà connu, l'écran ne s'affiche pas.
 * Un test par cas : compte existant, compte neuf, 3G simulée, double toucher ; plus les autres métiers, invisibles.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Note, dans la page, si l'écran du métier s'est affiché un seul instant (même entre deux vérifications). */
async function guetterEcranMetier(page: Page, { avecLaCarte = true } = {}) {
  await page.addInitScript((carte) => {
    const w = window as unknown as { __ecranMetier?: boolean };
    w.__ecranMetier = false;
    new MutationObserver(() => {
      // L'écran du métier, ou (compte existant) la carte qui le précède (« Tu travailles où ? »).
      if (document.getElementById("t-metier") || (carte && document.querySelectorAll(".mzo-carte").length > 0)) w.__ecranMetier = true;
    }).observe(document, { childList: true, subtree: true });
  }, avecLaCarte);
  return () => page.evaluate(() => (window as unknown as { __ecranMetier?: boolean }).__ecranMetier === true);
}

async function jusquAuMetier(page: Page, { doubleToucher = false } = {}) {
  await page.locator('path[data-region="53"]').click();
  await page.locator('g[data-departement="22"]').waitFor();
  await page.locator('g[data-departement="22"]').click();
  const continuer = page.getByRole("button", { name: "Continuer" });
  if (doubleToucher) await continuer.dblclick();
  else await continuer.click();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
}

/** Un compte avec son entreprise (métier connu), connecté. */
async function compteExistant(page: Page) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Yann Le Goff");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByLabel("E-mail professionnel").fill(`existant-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
}

test("compte existant : /commencer ne montre jamais la carte ni le métier, il arrive sur l'accueil", async ({ page }) => {
  await compteExistant(page);
  const vu = await guetterEcranMetier(page);
  await page.goto("/commencer");
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  expect(await vu()).toBe(false);
  await expect(page.getByRole("heading", { name: "Tu travailles où ?" })).toHaveCount(0);
});

test("compte neuf : aucun métier choisi d'office, « Continuer » ne s'ouvre qu'après un choix", async ({ page }) => {
  await page.goto("/commencer");
  await jusquAuMetier(page);
  // Rien de choisi : « Choisis ton métier », « Continuer » fermé, même après l'instant de garde.
  await expect(page.getByRole("button", { name: /^Couvreur\b/ })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Choisis ton métier", { exact: true })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();
  // Le choix explicite ouvre « Continuer ».
  await page.getByRole("button", { name: /^Couvreur\b/ }).click();
  await expect(page.getByRole("button", { name: /^Couvreur\b/ })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Et on essaie." })).toBeVisible();
});

test.describe("3G simulée", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "réseau ralenti par Chromium");

  async function troisG(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    // Réglages « 3G lente » de Chrome : 400 ms de latence, 400 kb/s.
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });
  }

  test("compte existant en 3G : « Un instant… », puis l'accueil, sans que l'écran du métier s'affiche", async ({ page }) => {
    test.setTimeout(120_000);
    await compteExistant(page);
    const vu = await guetterEcranMetier(page);
    await troisG(page);
    // La réponse « déjà un compte » arrive en retard (3 s de plus que le réseau).
    await page.route("**/v1/me", async (route) => {
      await new Promise((r) => setTimeout(r, 3_000));
      await route.continue().catch(() => undefined);
    });
    await page.goto("/commencer", { timeout: 60_000, waitUntil: "commit" });
    await expect(page).toHaveURL(/\/$/, { timeout: 30_000 });
    expect(await vu()).toBe(false);
  });

  test("réponse très tardive : la carte s'affiche, et la réponse qui arrive pendant l'écran du métier ne l'emmène nulle part", async ({ page }) => {
    test.setTimeout(120_000);
    await troisG(page);
    // Le serveur répond « déjà un compte » au bout de 12 s, alors que l'artisan est déjà sur l'écran du métier.
    await page.route("**/v1/me", async (route) => {
      await new Promise((r) => setTimeout(r, 12_000));
      await route
        .fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "x", email: "x@example.fr", name: "X" }, companies: [{ id: "c", name: "C" }] }) })
        .catch(() => undefined);
    });
    await page.goto("/commencer", { timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "Tu travailles où ?" })).toBeVisible({ timeout: 15_000 });
    await jusquAuMetier(page);
    await page.waitForTimeout(8_000);
    await expect(page).toHaveURL(/\/commencer/);
    await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();
  });
});

test("double toucher sur « Continuer » de la carte : l'écran du métier reste, rien n'est choisi", async ({ page }) => {
  await page.goto("/commencer");
  await jusquAuMetier(page, { doubleToucher: true });
  await page.waitForTimeout(800);
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Couvreur\b/ })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();
  // Même un toucher juste après l'arrivée sur l'écran, métier choisi, ne passe pas tant que l'instant de garde court.
  await page.goto("/commencer");
  await page.locator('path[data-region="53"]').click();
  await page.locator('g[data-departement="22"]').waitFor();
  await page.locator('g[data-departement="22"]').click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: /^Couvreur\b/ }).click();
  await expect(page.getByRole("button", { name: "Continuer" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Continuer" })).toBeEnabled();
});

test("le métier de l'adresse (?metier=) est déjà connu : l'écran du métier ne s'affiche pas", async ({ page }) => {
  // Ici la carte s'affiche (le département reste à choisir) : seul l'écran du métier est guetté.
  const vu = await guetterEcranMetier(page, { avecLaCarte: false });
  await page.goto("/commencer?metier=roofing");
  await page.locator('path[data-region="53"]').click();
  await page.locator('g[data-departement="22"]').waitFor();
  await page.locator('g[data-departement="22"]').click();
  await expect(page.getByText("Étape 1 sur 2")).toBeVisible();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Et on essaie." })).toBeVisible();
  expect(await vu()).toBe(false);
});

/**
 * LES AUTRES MÉTIERS SONT FERMÉS (Greg, 25 décembre 2026 ; RÈGLE CHANGÉE : avant, un plombier s'inscrivait avec la phrase
 * « Mobiiz démarre avec les couvreurs »). Un compte normal ne voit nulle part un autre métier : inscription, profil,
 * catalogue, négoces.
 */
test("un compte normal ne voit aucun autre métier : inscription, profil, catalogue, « Mes négoces »", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  const AUTRES = /Électricien|Électricité|Plomb(ier|erie)|Peintre|Maçon|Plâtrerie|Carrel/;
  await page.goto("/commencer");
  await jusquAuMetier(page);
  await expect(page.getByText(AUTRES)).toHaveCount(0);
  await compteExistant(page);
  for (const adresse of ["/compte/entreprise", "/fournisseurs", "/chantiers/nouveau"]) {
    await page.goto(adresse);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText(AUTRES), adresse).toHaveCount(0);
  }
  await page.goto("/chantiers/nouveau?mode=manuel");
  await expect(page.getByLabel("Métier").locator("option")).toHaveText(["Couverture", "Zinguerie"]);
  // Le serveur refuse aussi, même demandé à la main.
  const refus = await page.evaluate(async () => {
    const c = localStorage.getItem("baticlair.companyId");
    const r = await fetch("/v1/company/trades", { method: "PATCH", headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, body: JSON.stringify({ trades: ["electrical"] }) });
    return r.status;
  });
  expect(refus).toBe(403);
});
