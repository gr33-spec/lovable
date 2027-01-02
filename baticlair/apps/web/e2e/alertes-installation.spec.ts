import fs from "node:fs";
import path from "node:path";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * LES ALERTES DU GROUPÉ ET L'INSTALLATION (Greg, 9 décembre 2026, « go pour coder ») :
 * - la vignette noire en haut de l'accueil et de l'onglet Groupés (titre, texte, chrono, « Ajouter »), fermable pour de bon ;
 * - la grille de Profil › Notifications (téléphone, appli, e-mail ; pas d'e-mail pour « s'ajoute » ; l'offre reste dans l'appli) ;
 * - « Installer », le plus direct (Greg, 27 décembre 2026) : Android, la vraie fenêtre tout de suite (sinon les étapes) ;
 *   iPhone Safari, le guide en 2 étapes avec la flèche vers Partager ; iPhone autre navigateur, « Ouvre Mobiiz dans
 *   Safari pour l'installer » et « Copier le lien » ; Facebook / Instagram ; rien sur ordinateur ;
 * - la croix de la carte la cache 30 jours ; installée, plus rien ; « Être prévenu des groupés ? » une fois installée, « Non merci » retenu ;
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
  const compris = page.getByRole("button", { name: "C'est compris" });
  await expect(compris.or(page.getByRole("heading", { name: /^Bonjour Greg/ })).first()).toBeVisible();
  if (await compris.isVisible()) await compris.click();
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
const IPHONE_FIREFOX = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15";
const IPHONE_EDGE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/126.0.2592.56 Mobile/15E148 Safari/605.1.15";
const IPHONE_INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.25.83 (iPhone14,5; iOS 17_5; fr_FR; fr; scale=3.00; 1170x2532; 600000000)";
const IPHONE_SAFARI_26 = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
/** Hors de Safari, aucune flèche (Greg, 11 décembre 2026 : sur Chrome iPhone, elle montrait la cloche de Mobiiz). */
const aucuneFleche = async (p: Page) => expect(p.locator('[data-testid^="fleche-"], .fleche-guide')).toHaveCount(0);
const ANDROID_INSTAGRAM = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android";

test("la vignette du groupé : en haut de l'accueil et de l'onglet Groupés, le chrono, « Ajouter », ✕ pour de bon", async ({ page }) => {
  await inscrire(page);
  expect((await page.request.post("/v1/internal/test/catalogue-groupe", { data: { departement: "22" }, headers: SECRET })).status()).toBe(200);
  const companyId = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  const r = await page.request.post("/v1/internal/test/alerte-groupe", { data: { companyId, departement: "22", type: "rappel" }, headers: SECRET });
  expect(r.status(), await r.text()).toBe(200);
  await page.goto("/");
  const vignette = page.getByRole("region", { name: "Alerte du groupé" });
  await expect(vignette).toBeVisible();
  // RÈGLE CHANGÉE (Greg, 27 décembre 2026, version finale) : « Groupé ouvert dans le 22 » n'existe plus ; le rappel de la veille.
  await expect(vignette.getByText("Le groupé part demain")).toBeVisible();
  await expect(vignette.getByText(/est dans ta liste : un toucher pour l'ajouter avant l'envoi du \d+ \p{L}+\.$/u)).toBeVisible();
  await expect(vignette.getByText(/cl[oô]tur|session/i)).toHaveCount(0);
  await expect(vignette.getByText(/\d+ j \d+ h$|\d+ h \d+ min$/)).toBeVisible();
  await expect(vignette.getByRole("link", { name: "Ajouter" })).toHaveAttribute("href", /^\/(achats-groupes|chantiers)/);
  // Noir Mobiiz dans les deux thèmes, en haut de l'accueil (avant « Nouveau quantitatif »).
  expect(await vignette.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(20, 20, 20)");
  const haut = async (nom: string) => (await page.getByRole("region", { name: nom }).boundingBox())!.y;
  expect(await haut("Alerte du groupé")).toBeLessThan(await haut((page.viewportSize()?.width ?? 1280) < 1024 ? "Fais ton premier quantitatif" : "Nouveau quantitatif"));
  await capture(page, `${test.info().project.name}-01-vignette-accueil`);
  await page.goto("/achats-groupes");
  await expect(vignette.getByText("Le groupé part demain")).toBeVisible();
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
  // RÈGLE CHANGÉE (Greg, 27 décembre 2026, version finale) : trois moments seulement (avant : cinq lignes).
  await expect(grille.getByRole("rowheader")).toHaveText(["Ma demande est envoyée", "Rappel la veille de l'envoi", "Prix reçus"]);
  await expect(grille.getByLabel("Ma demande est envoyée : pas d'e-mail")).toBeVisible();
  await expect(grille.getByRole("checkbox", { name: "Prix reçus : Dans l'appli (toujours)" })).toBeDisabled();
  const tel = grille.getByRole("checkbox", { name: "Rappel la veille de l'envoi : Téléphone" });
  await expect(tel).toHaveAttribute("aria-checked", "true");
  await tel.click();
  await expect(tel).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(grille.getByRole("checkbox", { name: "Rappel la veille de l'envoi : Téléphone" })).toHaveAttribute("aria-checked", "false");
  // Sur ordinateur, la carte dit « Sur cet ordinateur » (recette « nouvel artisan », 25 décembre 2026).
  const surOrdinateur = test.info().project.name === "ordinateur";
  const ceTel = page.getByRole("region", { name: surOrdinateur ? "Sur cet ordinateur" : "Sur ce téléphone" });
  await expect(ceTel).toBeVisible();
  if (surOrdinateur) await expect(page.getByRole("region", { name: "Sur ce téléphone" })).toHaveCount(0);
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
  // Huit appareils simulés à la suite (Android, six navigateurs d'iPhone, ordinateur) : plus de 30 s sur une machine chargée.
  test.slow();
  // Android (Chrome) : la carte de l'accueil, puis la feuille ; sans la fenêtre du téléphone, les deux étapes.
  await inscrire(page);
  // Nouvel artisan sans liste : pas encore de proposition d'installation (Greg, 11 décembre 2026).
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Installer Mobiiz" })).toHaveCount(0);
  await avecUneListe(page);
  const carte = page.getByRole("region", { name: "Installer Mobiiz" });
  await expect(carte).toContainText("Mets Mobiiz sur ton écran d'accueil");
  // ANDROID, LE PLUS DIRECT (Greg, 27 décembre 2026) : « Installer » ouvre tout de suite la fenêtre d'installation du
  // téléphone (l'événement du navigateur), sans feuille entre deux. Le navigateur du test ne la donne pas : on la simule.
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
    e.prompt = async () => {
      (window as unknown as { fenetreOuverte: number }).fenetreOuverte = ((window as unknown as { fenetreOuverte?: number }).fenetreOuverte ?? 0) + 1;
    };
    e.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(e);
  });
  await carte.getByRole("button", { name: "Installer" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { fenetreOuverte?: number }).fenetreOuverte ?? 0)).toBe(1);
  await expect(page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" })).toHaveCount(0);
  // Le navigateur ne donne pas (ou plus) sa fenêtre : les deux étapes du menu, tout de suite.
  await carte.getByRole("button", { name: "Installer" }).click();
  const feuille = page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  await expect(feuille).toContainText("Installer l'application");
  await capture(page, "04-android");
  await feuille.getByRole("button", { name: "J'ai compris" }).click();
  await expect(feuille).toHaveCount(0);
  // LA CROIX DE LA CARTE : cachée 30 jours, pas pour toujours (RÈGLE CHANGÉE : avant, 7 jours puis plus jamais après trois).
  await carte.getByRole("button", { name: "Masquer pour 30 jours" }).click();
  await expect(carte).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(carte).toHaveCount(0);
  const reculer = (jours: number) =>
    page.evaluate((j) => {
      const m = JSON.parse(localStorage.getItem("mobiiz.installation") ?? "{}") as { carteCacheeLe?: number };
      localStorage.setItem("mobiiz.installation", JSON.stringify({ ...m, carteCacheeLe: Date.now() - j * 86_400_000 }));
    }, jours);
  await reculer(29);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(carte).toHaveCount(0);
  await reculer(31);
  await page.reload();
  await expect(carte).toBeVisible();

  const ouvrir = async (ua: string, titre: string) => {
    const p = await telephone(browser, { ua, base: "iPhone 13" });
    await p.getByRole("region", { name: "Installer Mobiiz" }).getByRole("button", { name: "Installer" }).click();
    const f = p.getByRole("dialog", { name: titre });
    await expect(f).toBeVisible();
    await expect(f).not.toContainText(MAGASINS);
    return { p, f };
  };
  // IPHONE, SAFARI : le guide en 2 étapes par-dessus l'écran, une mini-capture chacune, la flèche animée vers Partager, au
  // milieu de la barre du bas (Safari 15 à 18) ; un toucher n'importe où le ferme.
  const safari = await ouvrir(IPHONE_SAFARI, "Mobiiz sur ton écran d'accueil");
  await expect(safari.f.getByRole("listitem")).toHaveText([/^1\s*Touche\s*Partager, en bas de l'écran/, /^2\s*Touche « Sur l'écran d'accueil », puis « Ajouter »/]);
  await expect(safari.f.getByTestId("capture-etape-1")).toBeVisible();
  await expect(safari.f.getByTestId("capture-etape-2")).toBeVisible();
  await expect(safari.f).toHaveAttribute("data-cible", "bas-centre");
  const fleche = safari.p.getByTestId("fleche-partager");
  const boite = (await fleche.boundingBox())!;
  const ecran = safari.p.viewportSize()!;
  expect(Math.abs(boite.x + boite.width / 2 - ecran.width / 2)).toBeLessThan(40);
  expect(boite.y + boite.height).toBeGreaterThan(ecran.height - 60);
  // Le guide ne passe jamais sous la flèche.
  const carteGuide = (await safari.f.locator("ol").boundingBox())!;
  expect(carteGuide.y + carteGuide.height).toBeLessThan(boite.y);
  await capture(safari.p, "05-iphone-safari");
  await safari.p.mouse.click(20, 40);
  await expect(safari.f).toHaveCount(0);
  await safari.p.context().close();
  // Safari 26 : Partager est derrière « ··· », en bas à droite ; la flèche y va.
  const safari26 = await ouvrir(IPHONE_SAFARI_26, "Mobiiz sur ton écran d'accueil");
  await expect(safari26.f).toHaveAttribute("data-cible", "bas-droite");
  await expect(safari26.f.getByRole("listitem").first()).toHaveText(/^1\s*Touche « ··· » en bas à droite, puis Partager/);
  const b26 = (await safari26.p.getByTestId("fleche-partager").boundingBox())!;
  expect(b26.x + b26.width / 2).toBeGreaterThan(safari26.p.viewportSize()!.width * 0.75);
  await capture(safari26.p, "05b-iphone-safari-26");
  await safari26.p.context().close();
  // IPHONE, UN AUTRE NAVIGATEUR (Chrome, Firefox, Edge) : « Ouvre Mobiiz dans Safari pour l'installer », « Copier le lien » ;
  // aucune flèche (elle ne vaut que pour Safari).
  for (const [ua, nom] of [[IPHONE_CHROME, "06-iphone-chrome"], [IPHONE_FIREFOX, "06b-iphone-firefox"], [IPHONE_EDGE, "06c-iphone-edge"]] as const) {
    const autre = await ouvrir(ua, "Ouvre Mobiiz dans Safari pour l'installer");
    await aucuneFleche(autre.p);
    await expect(autre.f.getByTestId("lien-a-copier")).toHaveText("localhost:3000");
    await autre.p.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => void ((window as unknown as { copie: string }).copie = t) } });
    });
    await autre.f.getByRole("button", { name: "Copier le lien" }).click();
    await expect(autre.f.getByRole("button", { name: "Lien copié" })).toBeVisible();
    expect(await autre.p.evaluate(() => (window as unknown as { copie: string }).copie)).toBe("http://localhost:3000");
    await capture(autre.p, nom);
    await autre.p.context().close();
  }
  // Facebook et Instagram sur iPhone : rien ne s'installe ici, « Ouvre d'abord dans Safari », avec le chemin.
  for (const [ua, nom] of [[IPHONE_FACEBOOK, "07-facebook-iphone"], [IPHONE_INSTAGRAM, "07b-instagram-iphone"]] as const) {
    const fb = await ouvrir(ua, "Ouvre d'abord dans Safari");
    await aucuneFleche(fb.p);
    await expect(fb.f).toContainText("Ici, Mobiiz ne peut pas s'installer.");
    await expect(fb.f.getByRole("listitem")).toHaveText([/^1\s*Touche\s*en haut à droite$/, /^2\s*Choisis Ouvrir dans le navigateur externe \(ou Ouvrir dans Safari\)Ensuite, dans Safari : Partager, puis Sur l'écran d'accueil\.$/]);
    await capture(fb.p, nom);
    await fb.p.context().close();
  }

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
    // Un téléphone neuf n'a pas encore répondu (« default ») ; le navigateur sans écran de la vérification GitHub répond
    // « denied » d'office (audit du 18 décembre 2026 : le parcours passait en local, rouge sur GitHub).
    if (typeof Notification !== "undefined") Object.defineProperty(Notification, "permission", { configurable: true, get: () => "default" });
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
