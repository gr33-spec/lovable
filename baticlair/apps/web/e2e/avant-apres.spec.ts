import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";

/**
 * AVANT / APRÈS (Greg, 10 décembre 2026), sur téléphone et sur ordinateur.
 * Côté artisan : un interrupteur par chantier, éteint par défaut ; allumé, deux grandes cases « Avant » / « Après », le
 * conseil, une description courte, l'aperçu avec le curseur, l'ajustement au doigt ; éteint, les photos restent gardées.
 * Côté site : le premier avant / après en vedette dans « Nos réalisations » (un seul), les suivants dans le carrousel avec
 * leur pastille, la visionneuse s'ouvre sur le curseur ; le curseur se tire au doigt / à la souris et au clavier ;
 * l'invitation glisse puis revient, jamais sous « réduire les animations ».
 *
 * Captures (rapport) : `CAPTURES_AVANT_APRES=<dossier>`.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const AVANT = "e2e/fixtures/chantier-toiture-avant.jpg";
const APRES = "e2e/fixtures/chantier-toiture.jpg";
const DOSSIER = process.env.CAPTURES_AVANT_APRES;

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
      return { status: r.status, body: (await r.json().catch(() => null)) as unknown };
    },
    { method, url, body },
  );

async function toucher(l: Locator) {
  await l.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await l.click();
}

async function onglet(page: Page, nom: string) {
  if (await page.getByRole("tabpanel", { name: nom }).isVisible()) return;
  const t = page.getByRole("tab", { name: nom, exact: true });
  await expect(t).toBeVisible();
  if ((await t.getAttribute("aria-selected")) !== "true") await toucher(t);
  await expect(page.getByRole("tabpanel", { name: nom })).toBeVisible();
}

type Photo = { id: string; role: string; statut: string; realisationId: string | null; cadrage?: { x: number; y: number; zoom: number } };
const photos = async (page: Page) => ((await api(page, "GET", "/v1/ma-page")).body as { photos: Photo[] }).photos;

/** La position du curseur (en %) lue sur le cadre. */
const position = (cadre: Locator) => cadre.evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue("--aa-pos") || (e as HTMLElement).style.getPropertyValue("--aa-pos")));

async function visiteur(browser: Browser, page: Page, telephone: boolean, reduit = false) {
  const ctx = await browser.newContext({ viewport: page.viewportSize()!, isMobile: telephone, hasTouch: telephone, baseURL: "http://localhost:3000", reducedMotion: reduit ? "reduce" : "no-preference", deviceScaleFactor: DOSSIER ? 2 : 1 });
  return ctx.newPage();
}

test("AVANT / APRÈS : l'artisan l'allume sur un chantier (deux cases, conseil, ajustement, aperçu), l'éteint sans rien perdre ; le visiteur voit la vedette, la pastille, la visionneuse, et tire le curseur au doigt, à la souris et au clavier", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const telephone = info.project.name === "telephone";
  const capture = async (p: Page, nom: string) => (DOSSIER ? p.screenshot({ path: `${DOSSIER}/${info.project.name}-${nom}.png` }) : undefined);
  await inscrire(page, `Toits Avant Après ${unique()}`);
  expect((await api(page, "POST", "/v1/ma-page/accord-photos", {})).status).toBe(200);
  // Un second chantier en avant / après, préparé par le serveur : il ira dans le carrousel (un seul en vedette).
  const second = ((await api(page, "POST", "/v1/ma-page/realisations", { titre: "Zinguerie · Lannion" })).body as { realisation: { id: string } }).realisation.id;
  const c = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  const fs = await import("node:fs");
  for (const [role, fichier] of [["avant", AVANT], ["apres", APRES]] as const) {
    const r = await page.request.post("/v1/ma-page/photos", { headers: { "x-company-id": c ?? "" }, multipart: { role, realisationId: second, file: { name: "photo.jpg", mimeType: "image/jpeg", buffer: fs.readFileSync(fichier) } } });
    expect(r.status()).toBe(202);
  }

  // CÔTÉ ARTISAN : le chantier, l'interrupteur éteint par défaut.
  await page.goto("/mon-site");
  await onglet(page, "Chantiers");
  let bloc: Locator;
  let fiche: Locator | null = null;
  if (telephone) {
    await page.getByRole("tabpanel", { name: "Chantiers" }).getByRole("button", { name: "Nouveau chantier" }).click();
    fiche = page.getByRole("dialog", { name: "Fiche du chantier" });
    await fiche.getByRole("textbox", { name: "Titre du chantier" }).fill("Toiture ardoise · Paimpol");
    bloc = fiche.locator("[data-bloc-avant-apres]");
  } else {
    const panneau = page.getByRole("tabpanel", { name: "Chantiers" });
    await panneau.getByRole("textbox", { name: "Titre du nouveau chantier" }).fill("Toiture ardoise · Paimpol");
    await panneau.getByRole("button", { name: "Nouveau chantier" }).click();
    bloc = panneau.locator("[data-bloc-avant-apres]").last();
  }
  const interrupteur = bloc.getByRole("switch", { name: /Montrer un avant \/ après/ });
  await expect(interrupteur).not.toBeChecked();
  await expect(bloc.getByText("Éteint : le chantier reste une galerie de photos.")).toBeVisible();
  // On touche l'interrupteur comme un artisan : sa ligne entière (le libellé).
  await toucher(bloc.getByText("Montrer un avant / après", { exact: true }));
  await expect(interrupteur).toBeChecked();
  await expect(bloc.getByText("Prends les deux photos du même endroit, sous le même angle.")).toBeVisible();
  await capture(page, "1-artisan-deux-cases");
  await bloc.getByLabel("Photo avant : prendre ou choisir").setInputFiles(AVANT);
  await bloc.getByLabel("Photo après : prendre ou choisir").setInputFiles(APRES);
  // Les deux photos prêtes : l'aperçu avec le curseur, tout de suite.
  const apercu = bloc.locator("[data-apercu-avant-apres] .pe-aa");
  await expect(apercu).toBeVisible({ timeout: 60_000 });
  await bloc.getByRole("textbox", { name: "Description courte" }).fill("Réfection complète en ardoise naturelle, Paimpol");
  await bloc.getByRole("textbox", { name: "Description courte" }).blur();
  await apercu.scrollIntoViewIfNeeded();
  await capture(page, "2-artisan-apercu");

  // AJUSTER AU DOIGT : glisser déplace, « Valider » enregistre ; le cadre reste le même.
  await toucher(bloc.getByRole("button", { name: "Ajuster la photo avant" }));
  const ajuste = page.getByRole("dialog", { name: "Ajuster la photo avant" });
  await ajuste.getByRole("slider", { name: "Zoom" }).fill("1.6");
  const cadre = ajuste.locator("[data-ajuster]");
  const b = (await cadre.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 20, { steps: 6 });
  await page.mouse.up();
  await capture(page, "3-artisan-ajuster");
  await ajuste.getByRole("button", { name: "Valider" }).click();
  await expect(ajuste).toHaveCount(0);
  if (fiche) {
    await fiche.getByRole("button", { name: "Enregistrer" }).click();
    await expect(fiche).toHaveCount(0);
  }
  const id = await expect
    .poll(async () => (await photos(page)).find((p) => p.role === "avant" && p.realisationId !== second && p.statut === "prete")?.cadrage?.zoom ?? 0)
    .toBe(1.6)
    .then(async () => (await photos(page)).find((p) => p.role === "avant" && p.realisationId !== second)!.realisationId!);
  const lu = (await photos(page)).find((p) => p.role === "avant" && p.realisationId === id)!.cadrage!;
  expect(lu.x).toBeLessThan(50);
  const chantier = async () => ((await api(page, "GET", "/v1/ma-page")).body as { realisations: { id: string; avantApres: boolean; descriptif: string | null }[] }).realisations.find((r) => r.id === id)!;
  await expect.poll(async () => (await chantier()).descriptif).toBe("Réfection complète en ardoise naturelle, Paimpol");
  expect((await chantier()).avantApres).toBe(true);

  // ÉTEINDRE SANS RIEN PERDRE (l'API du chantier, le même chemin que l'interrupteur), puis rallumer.
  expect((await api(page, "PATCH", `/v1/ma-page/realisations/${id}`, { avantApres: false })).status).toBe(200);
  expect((await photos(page)).filter((p) => p.realisationId === id && (p.role === "avant" || p.role === "apres"))).toHaveLength(2);
  expect((await api(page, "PATCH", `/v1/ma-page/realisations/${id}`, { avantApres: true })).status).toBe(200);
  expect((await api(page, "PATCH", `/v1/ma-page/realisations/${second}`, { avantApres: true })).status).toBe(200);
  await expect.poll(async () => (await photos(page)).every((p) => p.statut === "prete"), { timeout: 60_000 }).toBe(true);

  // Le premier chantier de la liste fait la vedette : l'artisan monte Paimpol en tête (Lannion, créé avant, passe au carrousel).
  expect((await api(page, "PUT", "/v1/ma-page/realisations/ordre", { ids: [id, second] })).status).toBe(200);
  // Publier.
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  expect((await api(page, "POST", "/v1/ma-page/publication")).status).toBe(201);
  await page.request.post("/api/pages-entreprises/rafraichir", { headers: { "x-company-id": c ?? "" }, data: {} });
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { adresse: string } }).reglages.adresse;

  // CÔTÉ SITE : la vedette (une seule), avec ses étiquettes et la poignée ; l'invitation glisse puis revient.
  const v = await visiteur(browser, page, telephone);
  await v.goto(`/e/${adresse}`);
  const vedette = v.locator(".pe-aa-vedette");
  await expect(vedette).toHaveCount(1);
  await expect(vedette.getByRole("heading", { name: "Toiture ardoise · Paimpol" })).toBeVisible();
  await expect(vedette.getByText("Réfection complète en ardoise naturelle, Paimpol")).toBeVisible();
  const comparateur = vedette.locator(".pe-aa");
  await comparateur.scrollIntoViewIfNeeded();
  await expect.poll(() => position(comparateur), { timeout: 4_000, intervals: [50] }).toBeGreaterThan(53);
  await expect.poll(() => position(comparateur), { timeout: 4_000 }).toBe(50);
  await expect(vedette.getByText("Avant", { exact: true })).toBeVisible();
  await expect(vedette.getByText("Après", { exact: true })).toBeVisible();
  await expect.poll(() => comparateur.locator("img").evaluateAll((l) => l.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)), { timeout: 15_000 }).toBe(true);
  await v.evaluate(() => document.querySelector(".pe-aa-vedette")?.scrollIntoView({ block: "center" }));
  await capture(v, "4-site-vedette");

  // Au doigt ou à la souris : le trait suit le pointeur.
  const r = (await comparateur.boundingBox())!;
  if (telephone) await v.touchscreen.tap(r.x + r.width * 0.25, r.y + r.height / 2);
  else {
    await v.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await v.mouse.down();
    await v.mouse.move(r.x + r.width * 0.25, r.y + r.height / 2, { steps: 5 });
    await v.mouse.up();
  }
  await expect.poll(() => position(comparateur)).toBeLessThan(30);
  // Au clavier : un vrai curseur, flèches, Début, Fin.
  const curseur = vedette.getByRole("slider", { name: /comparer avant et après/ });
  await curseur.focus();
  await v.keyboard.press("End");
  await expect.poll(() => position(comparateur)).toBe(100);
  await v.keyboard.press("ArrowLeft");
  await expect.poll(() => position(comparateur)).toBe(99);
  await v.keyboard.press("Home");
  await expect.poll(() => position(comparateur)).toBe(0);

  // Les suivants : dans le carrousel, avec la pastille ; au toucher, la visionneuse s'ouvre sur le curseur.
  const carte = v.getByRole("button", { name: /^Zinguerie · Lannion : voir l'avant \/ après/ });
  await expect(carte.locator(".pe-chantier-aa")).toHaveText(/Avant \/ Après/);
  await carte.scrollIntoViewIfNeeded();
  await capture(v, "5-site-carrousel-pastille");
  await carte.click();
  const vue = v.getByRole("dialog", { name: /^Zinguerie · Lannion, photos de/ });
  await expect(vue.locator(".pe-aa")).toBeVisible();
  await expect(vue.getByRole("slider", { name: /comparer avant et après/ })).toBeAttached();
  await capture(v, "6-site-visionneuse");
  await vue.getByRole("button", { name: "Fermer" }).click();
  await expect(vue).toHaveCount(0);
  // Pas de défilement horizontal de la page.
  expect(await v.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await v.context().close();

  // « Réduire les animations » : jamais d'invitation.
  const calme = await visiteur(browser, page, telephone, true);
  await calme.goto(`/e/${adresse}`);
  const fixe = calme.locator(".pe-aa-vedette .pe-aa");
  await fixe.scrollIntoViewIfNeeded();
  const vues: number[] = [];
  for (let i = 0; i < 12; i++) {
    vues.push(await position(fixe));
    await calme.waitForTimeout(150);
  }
  expect(vues.every((x) => x === 50)).toBe(true);
  await calme.context().close();
});

test("AVANT / APRÈS dans les 10 modèles : la vedette garde le style du modèle (rayon), sans débordement", async ({ page, browser }, info) => {
  test.skip(info.project.name !== "ordinateur" && !DOSSIER, "un passage suffit, sauf pour les captures");
  test.setTimeout(240_000);
  const telephone = info.project.name === "telephone";
  await inscrire(page, `Toits Modèles ${unique()}`);
  expect((await api(page, "POST", "/v1/ma-page/accord-photos", {})).status).toBe(200);
  const id = ((await api(page, "POST", "/v1/ma-page/realisations", { titre: "Toiture ardoise · Paimpol", commune: "Paimpol", annee: 2024 })).body as { realisation: { id: string } }).realisation.id;
  const c = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  const fs = await import("node:fs");
  for (const [role, fichier] of [["avant", AVANT], ["apres", APRES]] as const) {
    expect((await page.request.post("/v1/ma-page/photos", { headers: { "x-company-id": c ?? "" }, multipart: { role, realisationId: id, file: { name: "photo.jpg", mimeType: "image/jpeg", buffer: fs.readFileSync(fichier) } } })).status()).toBe(202);
  }
  expect((await api(page, "PATCH", `/v1/ma-page/realisations/${id}`, { avantApres: true })).status).toBe(200);
  await expect.poll(async () => (await photos(page)).every((p) => p.statut === "prete"), { timeout: 60_000 }).toBe(true);
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body as { reglages: { adresse: string } }).reglages.adresse;
  const modeles = ["atelier", "horizon", "heritage", "ancrage", "impact", "matiere", "ligne", "trame", "relief", "perspective"];
  const v = await visiteur(browser, page, telephone, true);
  for (const modele of modeles) {
    expect((await api(page, "PATCH", "/v1/ma-page", { modele })).status).toBe(200);
    expect((await api(page, "POST", "/v1/ma-page/publication")).status).toBe(201);
    await page.request.post("/api/pages-entreprises/rafraichir", { headers: { "x-company-id": c ?? "" }, data: {} });
    await v.goto(`/e/${adresse}`);
    await expect(v.locator(`.pe[data-modele="${modele}"]`).first()).toBeAttached();
    const cadre = v.locator(".pe-aa-vedette .pe-aa");
    await expect(cadre).toHaveCount(1);
    const rayon = await cadre.evaluate((e) => getComputedStyle(e).borderTopLeftRadius);
    if (["heritage", "ancrage"].includes(modele)) expect(rayon).toBe("2px");
    // Les quatre modèles refaits (26 décembre 2026) : angles vifs pour Ligne et Trame, 6 px pour Perspective, 28 px pour Relief.
    if (["ligne", "trame"].includes(modele)) expect(rayon).toBe("0px");
    if (modele === "perspective") expect(rayon).toBe("6px");
    if (modele === "relief") expect(rayon).toBe("28px");
    expect(await v.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (DOSSIER) {
      await v.evaluate(() => document.querySelector(".pe-aa-vedette")?.scrollIntoView({ block: "center" }));
      await expect.poll(() => cadre.locator("img").evaluateAll((l) => l.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)), { timeout: 15_000 }).toBe(true);
      await v.screenshot({ path: `${DOSSIER}/${info.project.name}-modele-${modele}.png` });
    }
  }
  await v.context().close();
});
