import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * L'ÉCRAN DU MÉTIER NE PASSE JAMAIS TOUT SEUL (Greg, 11 décembre 2026, retour d'un artisan du bâtiment : « l'écran du métier
 * est passé avant que je choisisse » ; il avait déjà un compte, réseau peut-être lent). Trois causes trouvées : « Couvreur »
 * était choisi d'office (« Continuer » toujours actif) ; « Continuer » de la carte est au même endroit que celui du métier
 * (un double toucher passait l'écran) ; la réponse tardive « tu as déjà un compte » emmenait ailleurs depuis l'écran du métier.
 * Règle : on ne quitte jamais l'écran du métier sans un choix explicite ; si le métier est déjà connu, l'écran ne s'affiche pas.
 * Un test par cas : compte existant, compte neuf, 3G simulée, double toucher ; plus l'artisan d'un métier pas encore ouvert.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const PHRASE = "Mobiiz démarre avec les couvreurs. Ton métier arrive bientôt : on te prévient dès que c'est ouvert.";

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
  // Rafraîchir ne fait pas tout recommencer (recette de nuit, 25 décembre 2026) : on reste au métier, toujours pas choisi.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Couvreur\b/ })).toHaveAttribute("aria-pressed", "false");
  // Même un toucher juste après l'arrivée sur l'écran, métier choisi, ne passe pas tant que l'instant de garde court.
  await page.evaluate(() => sessionStorage.clear());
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
 * ARTISAN D'UN MÉTIER PAS ENCORE OUVERT (Greg, 11 décembre 2026 ; au lancement, seule la couverture) : « Mobiiz démarre avec
 * les couvreurs… », la liste d'attente de son métier d'office (avant : une case à cocher), et un accueil qui n'est jamais
 * vide : la carte de son métier, puis ce qui marche pour lui (son site).
 */
test("un plombier s'inscrit : la phrase, la liste d'attente d'office, et un accueil jamais vide", async ({ page }) => {
  test.setTimeout(90_000);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/commencer");
  await jusquAuMetier(page);
  await page.getByRole("button", { name: "Plombier", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText(PHRASE);
  await page.getByRole("button", { name: "Continuer" }).click();
  const email = `plombier-${unique()}@example.fr`;
  await page.getByLabel("Nom de ton entreprise").fill("Plomberie Martin");
  await page.getByLabel("Ton e-mail").fill(email);
  await page.getByLabel("Choisis ton mot de passe").fill("un-mot-de-passe-solide");
  await page.getByLabel("Ton portable").fill("06 12 34 56 78");
  await expect(page.getByTestId("liste-attente-d-office")).toContainText("Tu es inscrit sur la liste d'attente des plombiers");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Essayer Mobiiz" }).click();
  await expect(page.getByRole("heading", { name: "Vérifie ton e-mail." })).toBeVisible();
  await confirmerEmail(page, email);
  await page.goto("/");
  const bientot = page.getByRole("region", { name: PHRASE });
  await expect(bientot).toBeVisible({ timeout: 15_000 });
  await expect(bientot.getByTestId("liste-attente-metier")).toContainText("On t'écrit dès que Mobiiz ouvre pour les plombiers du 22.");
  // Ce qui marche pour lui reste : son site.
  await expect(page.getByRole("region", { name: "Fais ton site en 9 étapes" })).toBeVisible();
  await expect(page.getByText("Un problème est survenu")).toHaveCount(0);
  // Complément (Greg, 11 décembre 2026) : il garde sa liste à la main ; devis, photo et voix sont « Bientôt ».
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    const premier = page.getByRole("region", { name: "Fais ton premier quantitatif" });
    await expect(premier).toContainText("Saisis ta liste de matériaux à la main");
    await premier.getByRole("link", { name: "Nouveau quantitatif" }).click();
  } else {
    // Ordinateur : « Nouveau quantitatif » dit « À la main », sans « Mon devis », « Photo » ni « À la voix ».
    const zone = page.getByRole("region", { name: "Nouveau quantitatif" });
    await expect(zone).toContainText("À la main, prête pour tes négoces");
    await expect(zone.getByRole("group", { name: "Autres façons de commencer" })).toHaveCount(0);
    await zone.getByRole("link", { name: "Nouveau quantitatif" }).click();
  }
  await expect(page.getByRole("heading", { name: "Nouveau quantitatif" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Je saisis ma liste/ })).toBeVisible();
  await expect(page.getByRole("note", { name: "Devis, photo ou voix : bientôt" })).toContainText("Ton métier arrive bientôt");
  await expect(page.getByRole("link", { name: /Mobiiz m'aide/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Photo ou voix/ })).toHaveCount(0);
  // Une adresse directe vers l'assistant : la même phrase, et la saisie à la main à la place.
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await expect(page.getByRole("heading", { name: "Ton métier arrive bientôt" })).toBeVisible();
  await page.getByRole("link", { name: "Je saisis ma liste" }).click();
  await expect(page).toHaveURL(/mode=manuel/);
  await expect(page.getByText("Un problème est survenu")).toHaveCount(0);
});

/**
 * RIEN N'EST PERDU PENDANT L'INSCRIPTION (recette « nouvel artisan », 25 décembre 2026 ; avant : rafraîchir, faire précédent
 * puis suivant, ou aller lire les CGU remettait la carte à vide). L'étape, le département, le métier et ce qui est tapé
 * sont gardés le temps de l'onglet ; le mot de passe, jamais. Les CGU et la confidentialité s'ouvrent dans un nouvel onglet.
 */
test("inscription : rafraîchir, précédent puis suivant et les CGU ne font rien perdre (sauf le mot de passe)", async ({ page }) => {
  await page.goto("/commencer");
  await jusquAuMetier(page);
  // Rafraîchir sur l'écran du métier : on y reste, le département est gardé.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
  await page.getByRole("button", { name: /^Couvreur/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Nom de ton entreprise").fill("Toitures Martin");
  await page.getByLabel("Ton e-mail").fill("martin@example.fr");
  await page.getByLabel("Choisis ton mot de passe").fill("un-mot-de-passe-solide");
  await page.getByLabel("Ton portable").fill("06 12 34 56 78");
  const formulaireGarde = async () => {
    await expect(page.getByLabel("Nom de ton entreprise")).toHaveValue("Toitures Martin");
    await expect(page.getByLabel("Ton e-mail")).toHaveValue("martin@example.fr");
    await expect(page.getByLabel("Ton portable")).toHaveValue("06 12 34 56 78");
    // Le mot de passe n'est jamais gardé.
    await expect(page.getByLabel("Choisis ton mot de passe")).toHaveValue("");
  };
  // Rafraîchir sur le formulaire.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Et on essaie." })).toBeVisible();
  await formulaireGarde();
  expect(await page.evaluate(() => sessionStorage.getItem("mobiiz.inscription") ?? "")).not.toContain("un-mot-de-passe-solide");
  // Précédent, puis « Suivant » du navigateur.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Couvreur/ })).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Et on essaie." })).toBeVisible();
  await formulaireGarde();
  // Les deux liens légaux : un nouvel onglet chacun, le formulaire reste là ; le bon lien ouvre la bonne page.
  for (const [nom, adresse] of [
    ["conditions générales d'utilisation", /\/cgu$/],
    ["politique de confidentialité", /\/confidentialite$/],
  ] as const) {
    const lien = page.getByRole("link", { name: nom });
    await expect(lien).toHaveAttribute("target", "_blank");
    const [onglet] = await Promise.all([page.waitForEvent("popup"), lien.click()]);
    await expect(onglet).toHaveURL(adresse);
    await onglet.close();
  }
  await formulaireGarde();
  // Jusqu'à la carte : le département choisi y est encore, et « Suivant » du navigateur ramène au métier.
  await page.goBack();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "On commence par chez toi." })).toBeVisible();
  await expect(page.getByText("Côtes-d'Armor (22)")).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
});

test("un lien de confirmation faux ou expiré : une page qui le dit, et la connexion", async ({ page }) => {
  await page.goto("/?error=INVALID_TOKEN");
  await expect(page).toHaveURL(/\/lien-expire$/);
  await expect(page.getByRole("heading", { name: "Ce lien n'est plus valable." })).toBeVisible();
  await expect(page.getByText("Connecte-toi et demande un nouveau lien.")).toBeVisible();
  await page.getByRole("link", { name: "Me connecter" }).click();
  await expect(page).toHaveURL(/\/connexion$/);
});

test("/connexion avec une session déjà ouverte mène à l'accueil de l'appli", async ({ page }) => {
  await compteExistant(page);
  await page.goto("/connexion");
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
});
