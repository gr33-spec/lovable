import { expect, test, type Browser } from "@playwright/test";

/**
 * LE GROUPÉ S'OUVRE DÉPARTEMENT PAR DÉPARTEMENT (Greg, 26 décembre 2026). À l'écran :
 * - un couvreur du 22 voit l'onglet Groupés normal ; l'accueil dit « Ouvert dans ton département » ;
 * - un couvreur du 56 lit « Les achats groupés arrivent bientôt dans ton département… Pour l'instant : Côtes-d'Armor. »,
 *   touche « Me prévenir à l'ouverture » ; l'accueil met le groupé en dernier, « Bientôt dans ton département » ;
 * - l'admin voit les départements (inscrits, en attente), ouvre le 56 : l'artisan en attente est prévenu, son onglet s'ouvre.
 * Les captures demandées par Greg : test-results/groupe-departement/<appareil>/.
 */
const SECRET = { authorization: "Bearer e2e-secret-de-la-tache" };
const CAPTURES = "test-results/groupe-departement";
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function artisan(browser: Browser, adresse: string) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  const companyId = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  expect((await page.request.patch("/v1/company/profile", { data: { address: adresse, siret: null, phone: null, email: null }, headers: { "x-company-id": companyId ?? "" } })).status()).toBe(200);
  return { ctx, page };
}

async function admin(browser: Browser) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.goto("/connexion");
  const email = "admin-groupe@example.fr";
  let connecte = false;
  for (const password of ["motdepasse-solide", "motdepasse-admin-solide"]) {
    if (connecte) break;
    connecte = (await page.request.post("/v1/auth/sign-in/email", { data: { email, password }, headers: { origin: "http://localhost:3000" } })).status() === 200;
  }
  if (!connecte) expect((await page.request.post("/v1/auth/sign-up/email", { data: { email, password: "motdepasse-solide", name: "Admin Groupe" }, headers: { origin: "http://localhost:3000" } })).status()).toBe(200);
  const me = (await (await page.request.get("/v1/me")).json()) as { companies: unknown[] };
  if (!me.companies.length) await page.request.post("/v1/companies", { data: { name: "Bati Invest", trades: ["roofing"], departement: "22" } });
  await page.request.post("/v1/admin/pilotage/code");
  const r = await page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(email)}`, { headers: SECRET });
  const mails = ((await r.json()) as { emails: { subject: string; text: string }[] }).emails;
  const code = /(\d{6})/.exec([...mails].reverse().find((m) => /code d'accès au pilotage/.test(m.subject))!.text)![1]!;
  expect((await page.request.post("/v1/admin/pilotage/code/verifier", { data: { code } })).status()).toBe(200);
  return { ctx, page };
}

test("le groupé par département : le 22 ouvert, le 56 « bientôt » ; l'admin ouvre le 56 et l'artisan en attente est prévenu", async ({ browser }) => {
  test.setTimeout(180_000);
  const dossier = `${CAPTURES}/${test.info().project.name}`;
  // Le 56 part fermé (un autre parcours a pu l'ouvrir).
  const debut = await browser.newContext();
  expect((await debut.request.post("/v1/internal/test/ouverture-groupe", { data: { departement: "56", ouvert: false }, headers: SECRET })).status()).toBe(200);
  expect((await debut.request.post("/v1/internal/test/catalogue-groupe", { data: { departement: "22" }, headers: SECRET })).status()).toBe(200);
  await debut.close();

  // Le couvreur du 22 : l'onglet Groupés comme avant.
  const a = await artisan(browser, "12 rue du Port, 22300 Lannion");
  await a.page.goto("/achats-groupes");
  await expect(a.page.getByRole("heading", { name: "Achats groupés" })).toBeVisible();
  await expect(a.page.getByTestId("carte-groupe").first()).toBeVisible();
  await expect(a.page.getByTestId("groupe-bientot")).toHaveCount(0);
  await a.page.screenshot({ path: `${dossier}/groupes-artisan-22.png`, fullPage: true });
  await a.page.goto("/");
  await expect(a.page.getByTestId("groupe-accueil-bientot")).toHaveCount(0);

  // Le couvreur du 56 : « bientôt », sans rien qui laisse croire à un groupé actif.
  const b = await artisan(browser, "4 place des Lices, 56000 Vannes");
  await b.page.goto("/achats-groupes");
  const bientot = b.page.getByTestId("groupe-bientot");
  // RÈGLE CHANGÉE (Greg, 27 décembre 2026, version finale) : le département est nommé (avant : « … dans ton département »).
  await expect(bientot.getByRole("heading", { name: "Groupé bientôt dans le Morbihan" })).toBeVisible();
  await expect(bientot).toContainText("On ouvre département par département, dès qu'on est assez de couvreurs.");
  await expect(b.page.getByTestId("ligne-zones")).toContainText(/^Ouvert : .*Côtes-d'Armor/);
  await expect(b.page.getByRole("button", { name: "Ajouter au groupé" })).toHaveCount(0);
  await expect(bientot.getByRole("button", { name: "Inviter un collègue" }).or(bientot.getByRole("link", { name: "Inviter un collègue" }))).toBeVisible();
  await bientot.getByRole("button", { name: "Me prévenir à l'ouverture" }).click();
  await expect(bientot.getByRole("status")).toHaveText("C'est noté : on te prévient dès l'ouverture.");
  const deborde = await b.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(deborde).toBeLessThanOrEqual(0);
  await b.page.screenshot({ path: `${dossier}/groupes-artisan-56.png`, fullPage: true });
  // L'accueil : le groupé en dernier, « Bientôt dans ton département », après « Mon site ».
  await b.page.goto("/");
  const zone = b.page.getByTestId("groupe-accueil-bientot");
  await expect(zone).toContainText("Bientôt dans ton département");
  const site = b.page.getByRole("heading", { name: /site/i }).first();
  await expect(site).toBeVisible();
  expect((await site.boundingBox())!.y).toBeLessThan((await zone.boundingBox())!.y);

  // L'admin : la liste des départements, puis « Ouvrir les achats groupés » pour le 56.
  const g = await admin(browser);
  await g.page.goto("/admin/departements-groupe");
  const ligne56 = g.page.locator('li[data-departement="56"]');
  await expect(ligne56).toContainText("Morbihan");
  await expect(ligne56).toContainText("Fermé");
  await expect(g.page.locator('li[data-departement="22"]')).toContainText("Ouvert");
  await g.page.screenshot({ path: `${dossier}/admin-departements.png`, fullPage: true });
  await ligne56.getByRole("button", { name: "Ouvrir les achats groupés" }).click();
  await g.page.getByRole("dialog").getByRole("button", { name: "Ouvrir", exact: true }).click();
  await expect(g.page.getByRole("status")).toContainText(/Achats groupés ouverts : Morbihan\. [1-9]\d* artisans? prévenus?\./);
  await expect(ligne56).toContainText("Ouvert");

  // L'artisan du 56 : la cloche, et l'onglet Groupés ouvert.
  await b.page.goto("/achats-groupes");
  await expect(b.page.getByTestId("groupe-bientot")).toHaveCount(0);
  await expect(b.page.getByTestId("onglet-groupe")).toBeVisible();

  // Fermer : refermé pour les parcours suivants, au journal.
  await ligne56.getByRole("button", { name: "Fermer" }).click();
  await g.page.getByRole("dialog").getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(ligne56).toContainText("Fermé");
  for (const c of [a.ctx, b.ctx, g.ctx]) await c.close();
});
