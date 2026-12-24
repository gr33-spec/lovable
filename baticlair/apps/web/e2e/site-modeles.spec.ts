import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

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
  await page.evaluate(async () => {
    const c = localStorage.getItem("baticlair.companyId");
    await fetch("/v1/me/guide/vu", { method: "POST", headers: c ? { "x-company-id": c } : {} });
  });
}

async function toucher(l: Locator) {
  await l.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await l.click();
}

/**
 * Sur téléphone (Greg, 29 novembre 2026, version finale), une rubrique s'ouvre en plein écran (« Retour ») et Modèles /
 * Couleurs en aperçu plein écran avec leur bandeau (« OK ») : on revient d'abord à l'écran d'entrée.
 */
/** « Publier » : dans l'en-tête sur ordinateur, dans la rubrique « Publier » sur téléphone. */
const boutonPublier = (page: Page, projet: string) =>
  projet === "telephone" ? page.getByRole("button", { name: "Publier les changements" }) : page.getByRole("button", { name: "Publier", exact: true });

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

async function onglet(page: Page, nom: string) {
  // Déjà ouverte en plein écran (téléphone) : rien à faire ; une autre : « Retour » d'abord.
  if (await page.getByRole("tabpanel", { name: nom }).isVisible()) return;
  await revenirALEntree(page);
  const t = page.getByRole("tab", { name: nom, exact: true });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(t).toBeVisible();
  if ((await t.getAttribute("aria-selected")) !== "true") await toucher(t);
  await expect(page.getByRole("tabpanel", { name: nom })).toBeVisible();
}

/** Enregistré : la phrase, ou, sur téléphone quand il reste des changements à mettre en ligne, le bouton « Publier » qui la remplace. */
const enregistre = (page: Page) => expect(page.getByText("Enregistré dans ton brouillon.").or(page.getByRole("button", { name: "Publier", exact: true })).filter({ visible: true }).first()).toBeVisible();
const apercu = (page: Page) => page.locator("[data-testid=apercu-page]:visible, [data-apercu-cache] [data-testid=apercu-page]").first();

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
  await page.getByRole("textbox", { name: /^Téléphone/ }).first().fill("02 96 11 22 33");
  await page.getByLabel("Ta commune").fill("Lannion");
  await page.getByRole("list", { name: "Communes proposées" }).getByRole("button", { name: "Lannion (22300)" }).click();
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
  // PUBLIER (Greg, 7 décembre 2026) : en ligne tout de suite (publication libre en test), « Ton site est en ligne » et l'adresse.
  const enLigne = page.getByRole("dialog", { name: "Ton site est en ligne" });
  await expect(enLigne.getByTestId("adresse-en-ligne")).toBeVisible();
  await enLigne.getByRole("button", { name: "Fermer" }).click();
  await expect(enLigne).toHaveCount(0);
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
  // Verre dépoli : le fond du modèle, en partie transparent (design 2026 : 84 %, écrit « color(srgb … / 0.84) » par le navigateur).
  await expect(v.locator(".pe[data-defile] .pe-entete")).toHaveCSS("background-color", /(, |\/ )0\.8\d?\)$/);
  if (CAPTURES) {
    mkdirSync(CAPTURES, { recursive: true });
    await v.screenshot({ path: `${CAPTURES}/${info.project.name}-horizon.png`, fullPage: true });
  }

  // Original : le modèle change dans le brouillon ; le visiteur voit toujours Horizon. Les modèles ont leur onglet (Greg,
  // 28 novembre 2026 : avant, le choix était caché dans « Couleurs ») ; sur téléphone, un bandeau de noms à la place du menu.
  await onglet(page, "Modèles");
  const modeles = page.getByRole("radiogroup", { name: "Modèle du site" });
  await expect(modeles.getByRole("radio")).toHaveCount(10);
  const horizon = modeles.getByRole("radio", { name: /Horizon/ });
  const original = modeles.getByRole("radio", { name: /Original/ });
  await expect(horizon).toHaveAttribute("aria-checked", "true");
  if (info.project.name === "ordinateur") {
    await horizon.press("ArrowLeft");
    await expect(original).toBeFocused();
  } else {
    await toucher(original);
  }
  await enregistre(page);
  await expect(apercu(page).locator("[data-modele=atelier]")).toHaveCount(1);
  await v.reload();
  await expect(v.locator("[data-modele=horizon]")).toBeVisible();
  await mentionsLegales(v);
  // « Publier » met le nouveau modèle en ligne.
  // Sur téléphone, la publication se fait dans la rubrique « Publier » (« Publier les changements »).
  await revenirALEntree(page);
  if (info.project.name === "telephone") await onglet(page, "Publier");
  // Les exemples de l'aperçu (chantiers, présentation) ne partent jamais en ligne : c'est dit avant de publier.
  const miseAJour = page.getByRole("dialog", { name: "Ton site est en ligne" });
  await toucher(boutonPublier(page, info.project.name));
  await expect(miseAJour).toContainText("Les exemples ne sont jamais publiés");
  await miseAJour.getByRole("button", { name: "Fermer" }).click();
  await expect(boutonPublier(page, info.project.name)).toHaveCount(0);
  if (info.project.name === "telephone") await revenirALEntree(page);
  await v.reload();
  await expect(v.locator("[data-modele=atelier]")).toBeVisible();
  await mentionsLegales(v);
  // Mêmes données : chaque texte de l'artisan est là.
  for (const t of ["Ardoise, zinc et tuile autour de Lannion", "Du lundi au vendredi", "02 96 11 22 33", "Assurance décennale", "Couvreur depuis 15 ans"]) await expect(v.locator("main").getByText(t, { exact: false }).first()).toBeVisible();
  await expect(v.locator(".pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
  await sansDefilementHorizontal(v, "Original");
  if (CAPTURES) await v.screenshot({ path: `${CAPTURES}/${info.project.name}-original.png`, fullPage: true });

  // Héritage (Greg, 30 novembre 2026) : ivoire, titres à empattements, boutons rectangulaires ; mêmes données. Boutons
  // premium : le modèle choisi est en jaune, « Publier » est jaune, « Voir mon site » est un vrai bouton blanc.
  await onglet(page, "Modèles");
  await toucher(page.getByRole("radiogroup", { name: "Modèle du site" }).getByRole("radio", { name: /Héritage/ }));
  await enregistre(page);
  await expect(page.getByRole("radiogroup", { name: "Modèle du site" }).getByRole("radio", { name: /Héritage/ })).toHaveCSS("background-color", info.project.name === "telephone" ? "rgb(251, 248, 243)" : "rgb(254, 210, 6)");
  await expect(apercu(page).locator("[data-modele=heritage]")).toHaveCount(1);
  await revenirALEntree(page);
  if (info.project.name === "telephone") await onglet(page, "Publier");
  if (info.project.name === "ordinateur") await expect(page.getByRole("button", { name: "Publier", exact: true })).toHaveCSS("background-color", "rgb(254, 210, 6)");
  if (info.project.name === "ordinateur") await expect(page.getByRole("button", { name: "Voir mon site" }).first()).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await toucher(boutonPublier(page, info.project.name));
  await miseAJour.getByRole("button", { name: "Fermer" }).click();
  await expect(boutonPublier(page, info.project.name)).toHaveCount(0);
  if (info.project.name === "telephone") await revenirALEntree(page);
  await v.reload();
  await expect(v.locator("[data-modele=heritage]")).toBeVisible();
  await mentionsLegales(v);
  for (const t of ["Ardoise, zinc et tuile autour de Lannion", "Du lundi au vendredi", "02 96 11 22 33", "Assurance décennale", "Couvreur depuis 15 ans"]) await expect(v.locator("main").getByText(t, { exact: false }).first()).toBeVisible();
  await expect(v.locator("main .pe-btn-appel").first()).toHaveCSS("border-radius", "2px");
  await expect(v.locator("main .pe-btn-appel").first()).toHaveCSS("background-color", "rgb(247, 147, 30)");
  await sansDefilementHorizontal(v, "Héritage");
  if (CAPTURES) await v.screenshot({ path: `${CAPTURES}/${info.project.name}-heritage.png`, fullPage: true });

  // Retour au modèle précédent, publié : le site est le même qu'avant, mot pour mot.
  await onglet(page, "Modèles");
  await toucher(page.getByRole("radiogroup", { name: "Modèle du site" }).getByRole("radio", { name: /Horizon/ }));
  await enregistre(page);
  // Sur téléphone, la publication se fait dans la rubrique « Publier » (« Publier les changements »).
  await revenirALEntree(page);
  if (info.project.name === "telephone") await onglet(page, "Publier");
  // Les exemples de l'aperçu (chantiers, présentation) ne partent jamais en ligne : c'est dit avant de publier.
  await toucher(boutonPublier(page, info.project.name));
  await expect(miseAJour).toContainText("Les exemples ne sont jamais publiés");
  await miseAJour.getByRole("button", { name: "Fermer" }).click();
  await expect(boutonPublier(page, info.project.name)).toHaveCount(0);
  if (info.project.name === "telephone") await revenirALEntree(page);
  await v.reload();
  await expect(v.locator("[data-modele=horizon]")).toBeVisible();
  await mentionsLegales(v);
  expect(await v.locator("main").innerText()).toBe(texteHorizon);
  await v.context().close();
});

test("« Voir mon site » : ordinateur sur ordinateur, téléphone sur téléphone ; la bascule ne perd aucun changement en cours", async ({ page }, info) => {
  test.setTimeout(150_000);
  const telephone = info.project.name === "telephone";
  await inscrire(page, `Toits Martin ${unique()}`);
  await page.goto("/mon-site");
  await onglet(page, "À propos");
  const accroche = page.getByRole("textbox", { name: /^Accroche/ });
  // Un changement en cours de frappe, pas encore enregistré, puis tout de suite l'aperçu.
  await accroche.fill("Texte tapé à l'instant");
  await toucher(page.getByRole("button", { name: "Voir mon site" }));
  const plein = page.getByRole("dialog", { name: "Aperçu de mon site" });
  await expect(plein).toBeVisible();
  const choix = plein.getByRole("radiogroup", { name: "Taille de l'aperçu" });
  await expect(choix.getByRole("radio", { name: telephone ? "Téléphone" : "Ordinateur" })).toHaveAttribute("aria-checked", "true");
  await expect(plein.getByTestId("apercu-page").getByText("Texte tapé à l'instant")).toHaveCount(1);
  // L'autre format, puis retour : le texte est toujours là.
  await choix.getByRole("radio", { name: telephone ? "Ordinateur" : "Téléphone" }).click();
  await expect(plein.getByTestId("apercu-page").getByText("Texte tapé à l'instant")).toHaveCount(1);
  await sansDefilementHorizontal(page, "aperçu basculé");
  await choix.getByRole("radio", { name: telephone ? "Téléphone" : "Ordinateur" }).click();
  await plein.getByRole("button", { name: "Retour" }).click();
  await expect(plein).toHaveCount(0);
  await expect(accroche).toHaveValue("Texte tapé à l'instant");
  await enregistre(page);
  await page.reload();
  await onglet(page, "À propos");
  await expect(page.getByRole("textbox", { name: /^Accroche/ })).toHaveValue("Texte tapé à l'instant");
});

test("« Voir mon site » sur tablette, en portrait puis en paysage : le bon format, rien ne déborde", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur", "une seule passe suffit (tailles posées à la main)");
  test.setTimeout(120_000);
  await inscrire(page, `Toits Martin ${unique()}`);
  for (const [l, h, attendu] of [[768, 1024, "Téléphone"], [1024, 768, "Ordinateur"]] as const) {
    await page.setViewportSize({ width: l, height: h });
    await page.goto("/mon-site");
    await expect(page.getByRole("heading", { name: "Mon site", level: 1 })).toBeAttached();
    await sansDefilementHorizontal(page, `éditeur ${l}`);
    await toucher(page.getByRole("button", { name: "Voir mon site" }));
    const plein = page.getByRole("dialog", { name: "Aperçu de mon site" });
    await expect(plein.getByRole("radiogroup", { name: "Taille de l'aperçu" }).getByRole("radio", { name: attendu })).toHaveAttribute("aria-checked", "true");
    await sansDefilementHorizontal(page, `aperçu ${l}`);
    await plein.getByRole("button", { name: "Retour" }).click();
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

/**
 * DESIGN 2026 (Greg, 24 décembre 2026 : « aucun site qui change d'aspect sans l'accord de l'artisan ») : un site d'avant la
 * passe reste au design d'origine ; « Passer au design 2026 » ne change que le brouillon ; le visiteur ne voit le nouveau
 * design qu'après « Publier » ; « Revenir au design d'origine » le défait.
 */
test("design 2026 : un site d'avant garde son design ; le bouton ne change que le brouillon ; publié, le visiteur le voit ; retour possible", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const telephone = info.project.name === "telephone";
  await inscrire(page, `Toits Design ${unique()}`);
  const appel = (methode: string, chemin: string, corps?: unknown) =>
    page.evaluate(
      async ({ methode, chemin, corps }) => {
        const c = localStorage.getItem("baticlair.companyId");
        const r = await fetch(chemin, { method: methode, headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, body: corps === undefined ? undefined : JSON.stringify(corps) });
        return { status: r.status, body: (await r.json().catch(() => null)) as { reglages?: { adresse: string; design: string | null } } | null };
      },
      { methode, chemin, corps },
    );
  // Un site d'avant la passe : aucun design noté, et c'est ce qui est en ligne.
  const avant = await appel("PATCH", "/v1/ma-page", { visible: true, design: null });
  expect(avant.status).toBe(200);
  const adresse = avant.body!.reglages!.adresse;
  expect((await appel("POST", "/v1/ma-page/publication", {})).status).toBeLessThan(300);
  await appel("POST", "/api/pages-entreprises/rafraichir", {});
  const v = await visiteur(browser, page, telephone);
  await v.goto(`/e/${adresse}`);
  await expect(v.locator(".pe").first()).toBeVisible();
  await expect(v.locator(".pe26")).toHaveCount(0);

  // L'artisan touche « Passer au design 2026 » : son aperçu change, pas le site en ligne.
  await page.goto("/mon-site");
  await onglet(page, "Publier");
  const choix = page.getByTestId("design-site").filter({ visible: true }).first();
  await toucher(choix.getByRole("button", { name: "Passer au design 2026" }));
  await expect(choix.getByRole("button", { name: "Revenir au design d'origine" })).toBeVisible();
  await expect.poll(async () => (await appel("GET", "/v1/ma-page")).body?.reglages?.design).toBe("2026");
  await v.reload();
  await expect(v.locator(".pe").first()).toBeVisible();
  await expect(v.locator(".pe26")).toHaveCount(0);

  // Publié : le visiteur voit le design 2026, sans débordement.
  expect((await appel("POST", "/v1/ma-page/publication", {})).status).toBeLessThan(300);
  await appel("POST", "/api/pages-entreprises/rafraichir", {});
  await expect
    .poll(async () => {
      await v.reload();
      return v.locator(".pe.pe26[data-passe='2026']").count();
    }, { timeout: 30_000 })
    .toBe(1);
  await expect(v.locator("#accueil h1")).toBeVisible();
  await sansDefilementHorizontal(v, "le site en design 2026");
  await mentionsLegales(v);

  // Retour au design d'origine, d'un toucher.
  await page.reload();
  await onglet(page, "Publier");
  const retour = page.getByTestId("design-site").filter({ visible: true }).first();
  await toucher(retour.getByRole("button", { name: "Revenir au design d'origine" }));
  await expect(retour.getByRole("button", { name: "Passer au design 2026" })).toBeVisible();
  await expect.poll(async () => (await appel("GET", "/v1/ma-page")).body?.reglages?.design).toBeNull();
  await v.context().close();
});
