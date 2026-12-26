import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * LE SITE MARCHE PARTOUT, L'APERÇU COMME LE SITE (Greg, 8 décembre 2026, captures iPhone : dans l'aperçu, une photo
 * touchée ne faisait rien, la 2e réalisation perdait son texte, le menu ne menait nulle part). Pour les 10 modèles, sur le
 * site publié ET dans l'aperçu de « Mon site », sur petit iPhone (375 px) et sur ordinateur :
 * - chaque lien du menu ferme le menu et amène sa rubrique sous la barre du haut ;
 * - chaque carte de réalisation garde son titre et « Voir le chantier », quelle que soit la position du carrousel, et ouvre
 *   la visionneuse, qui se ferme par la croix, Échap et le retour ;
 * - le bouton d'appel est un vrai lien « tel: » ;
 * - le formulaire : un vrai envoi sur le site publié ; dans l'aperçu, « Ceci est un aperçu, rien n'est envoyé. ».
 * Le formulaire est limité à 5 envois par heure et par visiteur : un vrai envoi par appareil ici. `SITE_TOUT_ENVOYER=1`
 * (base de test locale seulement) envoie pour les 10 modèles en vidant le compteur entre deux envois ; `SITE_TABLEAU`
 * écrit le tableau des résultats.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const MODELES = ["atelier", "horizon", "heritage", "ancrage", "impact", "matiere", "ligne", "trame", "relief", "perspective"];
const TOUT_ENVOYER = process.env.SITE_TOUT_ENVOYER === "1";
const PHOTO = "e2e/fixtures/chantier-toiture.jpg";
/** Captures (rapport) : un dossier ; seulement pour le premier modèle. */
const CAPTURES = process.env.SITE_CAPTURES;
let prefixe: string | null = null;

test.use({ serviceWorkers: "block" });

async function inscrire(page: Page) {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures Le Goff ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`site-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  await page.goto("/mon-site");
  return page.evaluate(() => localStorage.getItem("baticlair.companyId") ?? "");
}

/** Une rubrique est arrivée sous la barre du haut de son cadre (l'écran, ou le cadre de l'aperçu). */
async function rubriqueEnHaut(racine: Locator, id: string, cadreHaut: number) {
  await expect
    .poll(async () => {
      const r = await racine.locator(`#${id}`).first().boundingBox();
      const entete = await racine.locator(".pe-entete").first().boundingBox();
      if (!r || !entete) return 9999;
      return Math.round(r.y - (cadreHaut + entete.height));
    }, { timeout: 4000, message: `rubrique #${id}` })
    .toBeLessThanOrEqual(60);
  const r = (await racine.locator(`#${id}`).first().boundingBox())!;
  expect(r.y, `#${id} pas sous le haut du cadre`).toBeGreaterThanOrEqual(cadreHaut - 4);
}

/** Les liens du menu : ouvert (téléphone) ou en ligne (ordinateur) ; chacun ferme le menu et amène sa rubrique. */
async function verifierMenu(page: Page, site: Locator, cadreHaut: () => Promise<number>, telephone: boolean) {
  const ouvrir = site.locator(".pe-menu-bouton").first();
  const liensVisibles = async () => {
    if (telephone && (await ouvrir.isVisible())) {
      await ouvrir.click();
      await expect(site.locator("#pe-menu-tel")).toBeVisible();
      return site.locator("#pe-menu-tel a");
    }
    return site.locator(".pe-nav a");
  };
  const ids = await (await liensVisibles()).evaluateAll((as) => as.map((a) => a.getAttribute("href")!.slice(1)));
  if (telephone && (await site.locator("#pe-menu-tel").count())) await ouvrir.click();
  expect(ids.length, "le menu a ses rubriques").toBeGreaterThanOrEqual(2);
  for (const id of ids) {
    const liens = await liensVisibles();
    await liens.filter({ has: page.locator(`xpath=self::*[@href="#${id}"]`) }).first().click();
    await expect(site.locator("#pe-menu-tel")).toHaveCount(0);
    await rubriqueEnHaut(site, id, await cadreHaut());
    if (CAPTURES && prefixe && id === "a-propos") await page.screenshot({ path: `${CAPTURES}/${prefixe}-menu-a-propos.png` });
  }
  return ids;
}

/** Chaque carte : son texte visible et touchable à sa place dans le carrousel, puis la visionneuse, fermée trois façons. */
async function verifierCartes(page: Page, site: Locator, horsApercu: boolean) {
  const cartes = site.locator(".pe-chantier");
  const n = await cartes.count();
  expect(n, "des réalisations").toBeGreaterThanOrEqual(3);
  const visionneuse = page.locator(".pe-portail .pe-visionneuse");
  for (let i = 0; i < n; i++) {
    const carte = cartes.nth(i);
    await carte.evaluate((c) => c.closest("li")!.scrollIntoView({ block: "center", inline: "start" }));
    await page.waitForTimeout(700);
    const legende = carte.locator(".pe-chantier-titre");
    await expect(legende, `carte ${i + 1} : titre`).toBeVisible();
    await expect(carte.locator(".pe-chantier-voir"), `carte ${i + 1} : « Voir le chantier »`).toBeVisible();
    // Le point touché sur le titre appartient bien à la carte (rien par-dessus).
    const touche = await legende.evaluate((t) => {
      const r = t.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2);
      return !!el && !!t.closest(".pe-chantier")?.contains(el);
    });
    expect(touche, `carte ${i + 1} : touchable`).toBe(true);
    if (CAPTURES && prefixe && i === 1) await page.screenshot({ path: `${CAPTURES}/${prefixe}-carte-2.png` });
    const b = (await legende.boundingBox())!;
    await page.mouse.click(b.x + Math.min(20, b.width / 2), b.y + b.height / 2);
    await expect(visionneuse, `carte ${i + 1} : visionneuse`).toBeVisible();
    if (CAPTURES && prefixe && i === 1) await page.screenshot({ path: `${CAPTURES}/${prefixe}-visionneuse.png` });
    const facon = i % 3;
    if (facon === 0) await page.keyboard.press("Escape");
    else if (facon === 1) await visionneuse.getByRole("button", { name: "Fermer" }).click();
    else await page.goBack();
    await expect(visionneuse, `carte ${i + 1} : fermée (${["Échap", "croix", "retour"][facon]})`).toHaveCount(0);
    if (horsApercu) await expect(page).toHaveURL(/\/e\//);
  }
}

/**
 * LE PARTAGE ET LE RÉFÉRENCEMENT (Greg, 8 décembre 2026) : titre « Couvreur à Ploubazlanec · Nom », description, carte de
 * partage (titre, description, photo JPEG ou PNG 1200 × 630 qui se télécharge vraiment), adresse officielle propre, UN seul
 * titre H1, icône d'onglet de l'artisan (jamais celle de Mobiiz).
 */
async function verifierPartage(v: Page, adresse: string, modele: string) {
  const meta = (sel: string) => v.locator(sel).first().getAttribute("content");
  await expect(v).toHaveTitle(/^Couvreur à Ploubazlanec · Toitures Le Goff /);
  expect((await meta('meta[name="description"]'))?.length ?? 0, `${modele} : description`).toBeGreaterThan(20);
  expect(await meta('meta[property="og:title"]')).toMatch(/^Couvreur à Ploubazlanec · /);
  expect((await meta('meta[property="og:description"]'))?.length ?? 0).toBeGreaterThan(20);
  expect(await meta('meta[property="og:url"]')).toMatch(new RegExp(`/e/${adresse}$`));
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
  const image = (await meta('meta[property="og:image"]'))!;
  expect(image, `${modele} : image absolue`).toMatch(/^https?:\/\//);
  const r = await v.request.get(image.replace(/^https?:\/\/[^/]+/, ""));
  expect(r.status(), `${modele} : image de partage`).toBe(200);
  expect(r.headers()["content-type"]).toMatch(/image\/(jpeg|png)/);
  expect(await v.locator('link[rel="canonical"]').getAttribute("href")).toMatch(new RegExp(`/e/${adresse}$`));
  await expect(v.locator("h1"), `${modele} : un seul H1`).toHaveCount(1);
  const icones = await v.locator('link[rel="icon"]').evaluateAll((ls) => ls.map((l) => l.getAttribute("href") ?? ""));
  expect(icones.length, `${modele} : icône`).toBeGreaterThan(0);
  expect(icones.every((h) => h.includes(`/e/${adresse}/icone.png`)), `${modele} : jamais l'icône de Mobiiz (${icones.join(", ")})`).toBe(true);
}

test("les 10 modèles : site publié et aperçu, menu, réalisations, visionneuse, appel et formulaire", async ({ browser, baseURL }, info) => {
  test.setTimeout(900_000);
  const telephone = info.project.name === "telephone";
  const taille = telephone ? { width: 375, height: 667 } : { width: 1280, height: 800 };
  // L'artisan (sa session) et un visiteur (sans compte) : deux contextes.
  const artisan = await browser.newContext({ baseURL, viewport: taille, isMobile: telephone, hasTouch: telephone });
  const p = await artisan.newPage();
  const cid = await inscrire(p);
  const h = { "x-company-id": cid };
  expect((await p.request.patch("/v1/ma-page", { headers: h, data: { telephone: "06 47 10 04 99", zoneIntervention: { mode: "ville", ville: "Ploubazlanec", codePostal: "22620", rayonKm: 30 }, presentation: "Couvreur dans le Goëlo depuis 2011. Ardoise, zinc et réparations.", visible: true } })).status()).toBe(200);
  await p.request.post("/v1/ma-page/accord-photos", { headers: h, data: {} });
  for (const titre of ["Réfection ardoise", "Longère rénovée", "Couverture de bourg"]) {
    const r = (await (await p.request.post("/v1/ma-page/realisations", { headers: h, data: { titre } })).json()) as { realisation: { id: string } };
    expect((await p.request.post("/v1/ma-page/photos", { headers: h, multipart: { realisationId: r.realisation.id, file: { name: "p.jpg", mimeType: "image/jpeg", buffer: readFileSync(PHOTO) } } })).status()).toBe(202);
  }
  await expect.poll(async () => ((await (await p.request.get("/v1/ma-page", { headers: h })).json()) as { photos: { statut: string }[] }).photos.every((x) => x.statut === "prete"), { timeout: 90_000 }).toBe(true);
  const adresse = ((await (await p.request.get("/v1/ma-page", { headers: h })).json()) as { reglages: { adresse: string } }).reglages.adresse;
  const visiteur = await browser.newContext({ baseURL, viewport: taille, isMobile: telephone, hasTouch: telephone });
  const v = await visiteur.newPage();
  const tableau: string[] = [];

  for (const [rang, modele] of MODELES.entries()) {
    expect((await p.request.patch("/v1/ma-page", { headers: h, data: { modele } })).status()).toBe(200);
    expect((await p.request.post("/v1/ma-page/publication", { headers: h, data: {} })).status()).toBeLessThan(300);
    await p.request.post("/api/pages-entreprises/rafraichir", { headers: h, data: {} });

    // LE SITE PUBLIÉ.
    prefixe = rang === 0 ? `${info.project.name}-publie` : null;
    await v.goto(`/e/${adresse}`);
    const site = v.locator(`.pe[data-modele=${modele}]`).first();
    await expect(site).toBeVisible();
    await verifierPartage(v, adresse, modele);
    const ids = await verifierMenu(v, site, async () => 0, telephone);
    await verifierCartes(v, site, true);
    const appel = site.locator('a[href^="tel:"]');
    expect(await appel.count(), "un bouton d'appel").toBeGreaterThan(0);
    expect(await appel.first().getAttribute("href")).toMatch(/^tel:\+?\d+/);
    let envoi = "—";
    if (TOUT_ENVOYER || rang === (telephone ? 0 : 1)) {
      // La limite anti-abus du formulaire (5 demandes par heure depuis une même adresse IP) compte aussi les demandes des
      // autres parcours, tous envoyés depuis cette machine : la chaîne complète la dépassait (10 décembre 2026). Le compteur
      // repart de zéro avant d'envoyer ; la limite elle-même a son test serveur.
      execFileSync("psql", [process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/baticlair_e2e", "-c", "DELETE FROM contact_page"]);
      const form = site.locator("form.pe-form");
      await form.scrollIntoViewIfNeeded();
      await form.locator('input[name="nom"]').fill("Client Essai");
      await form.locator('input[name="telephone"]').fill("06 11 22 33 44");
      await form.locator('textarea[name="message"]').fill(`Bonjour, une fuite sur ma toiture (modèle ${modele}).`);
      await form.getByRole("button", { name: "Envoyer ma demande" }).click();
      await expect(site.getByRole("status").filter({ hasText: "Demande envoyée" })).toBeVisible();
      envoi = "envoyé";
    }

    // L'APERÇU DE « MON SITE » (« Voir mon site »), à la taille de l'appareil.
    prefixe = rang === 0 ? `${info.project.name}-apercu` : null;
    await p.goto("/mon-site");
    await p.getByRole("button", { name: "Voir mon site" }).first().click();
    const dialogue = p.getByRole("dialog", { name: "Aperçu de mon site" });
    await expect(dialogue).toBeVisible();
    await dialogue.getByRole("radio", { name: telephone ? "Téléphone" : "Ordinateur" }).click();
    const cadre = dialogue.locator("[data-testid=apercu-page]");
    const apercu = cadre.locator(`.pe[data-modele=${modele}]`);
    await expect(apercu).toBeVisible();
    await verifierMenu(p, apercu, async () => (await cadre.boundingBox())!.y, telephone);
    await verifierCartes(p, apercu, false);
    await expect(dialogue, "Échap et le retour ferment la visionneuse, pas l'aperçu").toBeVisible();
    expect(await apercu.locator('a[href^="tel:"]').first().getAttribute("href")).toMatch(/^tel:/);
    const formApercu = apercu.locator("form.pe-form");
    await formApercu.scrollIntoViewIfNeeded();
    await formApercu.locator('input[name="nom"]').fill("Client Essai");
    await formApercu.locator('textarea[name="message"]').fill("Essai dans l'aperçu.");
    await formApercu.getByRole("button", { name: "Envoyer ma demande" }).click();
    await expect(formApercu.getByText("Ceci est un aperçu, rien n'est envoyé.")).toBeVisible();
    if (CAPTURES && prefixe) await p.screenshot({ path: `${CAPTURES}/${prefixe}-formulaire.png` });
    await dialogue.getByRole("button", { name: "Retour" }).click();
    tableau.push(`| ${modele} | ${info.project.name} | ok (${ids.length} liens) | ok | ok | ${envoi} | ok | ok | ok |`);
  }
  if (process.env.SITE_TABLEAU) writeFileSync(`${process.env.SITE_TABLEAU}-${info.project.name}.md`, tableau.join("\n") + "\n");
  await visiteur.close();
  await artisan.close();
});


test("« Afficher mon adresse » (Greg, 8 décembre 2026 : « rien ne se passe ») : allumé, l'adresse est dans « Contact » de l'aperçu et du site ; éteint, elle n'y est plus", async ({ browser, baseURL }, info) => {
  test.setTimeout(240_000);
  const telephone = info.project.name === "telephone";
  const ctx = await browser.newContext({ baseURL, viewport: telephone ? { width: 375, height: 667 } : { width: 1280, height: 800 }, isMobile: telephone, hasTouch: telephone });
  const p = await ctx.newPage();
  const cid = await inscrire(p);
  const h = { "x-company-id": cid };
  expect((await p.request.patch("/v1/company/profile", { headers: h, data: { address: "1 RUE DES ARDOISIERS 22500 PAIMPOL" } })).status()).toBe(200);
  expect((await p.request.patch("/v1/ma-page", { headers: h, data: { telephone: "06 47 10 04 99", visible: true } })).status()).toBe(200);
  const adresse = ((await (await p.request.get("/v1/ma-page", { headers: h })).json()) as { reglages: { adresse: string } }).reglages.adresse;
  await p.goto("/mon-site");
  await p.getByRole("tab", { name: "Contact", exact: true }).click();
  const interrupteur = p.getByRole("switch", { name: /Afficher mon adresse/ });
  await expect(interrupteur).toHaveAttribute("aria-checked", "false");
  const lisible = "1 Rue des Ardoisiers 22500 Paimpol";
  // Sur téléphone, une rubrique s'écrit en plein écran, sans aperçu : on regarde par « Voir mon site ».
  const contactDeLApercu = () => (telephone ? p.getByRole("dialog", { name: "Aperçu de mon site" }) : p).locator("[data-testid=apercu-page] #contact").first();
  const ouvrirApercu = async () => {
    if (telephone) await p.getByRole("button", { name: "Voir mon site" }).first().click();
  };
  const fermerApercu = async () => {
    if (telephone) await p.getByRole("dialog", { name: "Aperçu de mon site" }).getByRole("button", { name: "Retour" }).click();
  };
  // Allumé : enregistré, et l'adresse est dans « Contact » de l'aperçu, lien vers la carte.
  await interrupteur.click();
  await expect(interrupteur).toHaveAttribute("aria-checked", "true");
  await expect(p.getByText("Enregistré dans ton brouillon.").filter({ visible: true }).first()).toBeVisible();
  await ouvrirApercu();
  await expect(contactDeLApercu().locator(".pe-adresse")).toContainText(lisible);
  expect(await contactDeLApercu().locator(".pe-adresse").getAttribute("href")).toContain("google.com/maps/search");
  await fermerApercu();
  // Publié : sur le site en ligne aussi.
  expect((await p.request.post("/v1/ma-page/publication", { headers: h, data: {} })).status()).toBeLessThan(300);
  await p.request.post("/api/pages-entreprises/rafraichir", { headers: h, data: {} });
  const v = await (await browser.newContext({ baseURL })).newPage();
  await v.goto(`/e/${adresse}`);
  await expect(v.locator("#contact .pe-adresse")).toContainText(lisible);
  if (CAPTURES) {
    await v.locator("#contact .pe-adresse").evaluate((e) => e.scrollIntoView({ block: "center" }));
    await v.waitForTimeout(500);
    await v.screenshot({ path: `${CAPTURES}/${info.project.name}-adresse.png` });
  }
  // Éteint : enregistré, plus d'adresse (seule la zone reste).
  await interrupteur.click();
  await expect(interrupteur).toHaveAttribute("aria-checked", "false");
  await expect(p.getByText("Enregistré dans ton brouillon.").filter({ visible: true }).first()).toBeVisible();
  await ouvrirApercu();
  await expect(contactDeLApercu()).toBeVisible();
  await expect(contactDeLApercu().locator(".pe-adresse")).toHaveCount(0);
  await fermerApercu();
  expect(((await (await p.request.get("/v1/ma-page", { headers: h })).json()) as { reglages: { afficherAdresse: boolean } }).reglages.afficherAdresse).toBe(false);
  await ctx.close();
});

test("Mobiiz lui-même : la carte de partage (logo et image Mobiiz) et son icône sur l'accueil et la landing", async ({ page }) => {
  for (const chemin of ["/", "/decouvrir"]) {
    await page.goto(chemin);
    const meta = (sel: string) => page.locator(sel).first().getAttribute("content");
    expect(await meta('meta[property="og:image"]'), chemin).toMatch(/\/marque\/partage\.png$/);
    expect(await meta('meta[property="og:title"]')).toContain("Mobiiz");
    expect((await meta('meta[property="og:description"]'))?.length ?? 0).toBeGreaterThan(20);
    expect((await page.request.get("/marque/partage.png")).headers()["content-type"]).toBe("image/png");
    const icones = await page.locator('link[rel="icon"]').evaluateAll((ls) => ls.map((l) => l.getAttribute("href") ?? ""));
    expect(icones.some((h) => h.startsWith("/favicon.ico")), chemin).toBe(true);
    expect((await page.request.get("/favicon.ico")).status()).toBe(200);
  }
});
