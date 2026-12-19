import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * CODES FONDATEURS À USAGE UNIQUE (Greg, 10 décembre 2026), à l'écran : l'admin crée un code (3 mois d'office, « Pour qui ? »),
 * la fenêtre « Envoyer le code » (message prêt et modifiable, SMS, e-mail, partage, copier) ; le lien magique, connecté
 * (fenêtre Pro avec le code appliqué, « Activer », paiement simulé, « Offert jusqu'au … » dans Mon abonnement) et sans
 * compte (l'inscription d'abord) ; un code déjà utilisé, un code désactivé ; « J'ai un code » tapé à la main.
 * Paiement simulé ici ; le vrai Stripe de test (horloges, carte 4242) : `apps/api/scripts/horloge-codes-fondateurs.mjs`.
 *
 * Captures (rapport) : `CAPTURES_CODES=<dossier>`.
 */
const SECRET = { authorization: "Bearer e2e-secret-de-la-tache" };
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const DOSSIER = process.env.CAPTURES_CODES;

async function admin(browser: Browser) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object), ...(DOSSIER ? { deviceScaleFactor: 2 } : {}) });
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
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/");
  const conditions = page.getByRole("region", { name: "Nouvelles conditions" });
  await expect(page.getByRole("heading", { name: /^Bonjour/ }).or(conditions).first()).toBeVisible();
  if (await conditions.count()) {
    await conditions.getByRole("checkbox").check();
    await conditions.getByRole("button", { name: "Accepter" }).click();
  }
  return { ctx, page };
}

/** Un couvreur inscrit à l'écran (le chemin complet de `/inscription`). */
async function inscrire(page: Page, entreprise: string) {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Yann Le Goff");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
}

async function nouveau(browser: Browser) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object), ...(DOSSIER ? { deviceScaleFactor: 2 } : {}) });
  return { ctx, page: await ctx.newPage() };
}

test("CODES FONDATEURS : l'admin crée et envoie un code ; le lien magique l'applique, connecté ou après l'inscription ; déjà utilisé, désactivé, « J'ai un code »", async ({ browser }, info) => {
  test.setTimeout(240_000);
  const tel = info.project.name === "telephone";
  const capture = async (p: Page, nom: string) => (DOSSIER ? p.screenshot({ path: `${DOSSIER}/${info.project.name}-${nom}.png` }) : undefined);

  // L'ADMIN : « Créer un code », 3 mois choisi d'office, « Pour qui ? » ; puis « Envoyer le code ».
  const { ctx: actx, page: a } = await admin(browser);
  await a.goto("/admin/codes-fondateurs");
  await a.getByRole("button", { name: "Créer un code" }).click();
  const creer = a.getByRole("dialog", { name: "Créer un code" });
  await expect(creer.getByRole("radio", { name: "3 mois" })).toHaveAttribute("aria-checked", "true");
  await creer.getByLabel(/Pour qui/).fill("Yann, couvreur à Paimpol");
  await capture(a, "1-admin-creer");
  await creer.getByRole("button", { name: "Créer le code" }).click();
  const envoi = a.getByRole("dialog", { name: "Envoyer le code" });
  const code = (await envoi.getByTestId("code-cree").textContent())!.trim();
  expect(code).toMatch(/^MBZ-[2-9A-HJKMNP-Z]{6}$/);
  const message = envoi.getByRole("textbox", { name: /Ton message/ });
  await expect(message).toHaveValue(`Salut ! Comme promis, voici ton code pour Mobiiz : ${code}. Il t'offre 3 mois de Mobiiz Pro, puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif. Il suffit de cliquer ici : http://localhost:3000/code/${code}. Merci de faire partie des premiers ! Greg`);
  // Le message se modifie ; SMS et e-mail l'emportent tel qu'il est écrit.
  await message.fill(`Salut Yann ! Ton code Mobiiz : ${code}. 3 mois offerts : http://localhost:3000/code/${code}. Greg`);
  await expect(envoi.getByRole("link", { name: "Envoyer par SMS" })).toHaveAttribute("href", new RegExp(`^sms:\\?&body=Salut%20Yann`));
  await expect(envoi.getByRole("link", { name: "Envoyer par e-mail" })).toHaveAttribute("href", /^mailto:\?subject=Ton%20code%20pour%20Mobiiz&body=Salut%20Yann/);
  await expect(envoi.getByRole("button", { name: "Copier" })).toBeVisible();
  await capture(a, "2-admin-envoyer");
  await envoi.getByRole("button", { name: "Fermer" }).click();
  const ligne = a.locator(`li[data-code="${code}"]`);
  await expect(ligne).toContainText("Pas encore utilisé");
  await expect(ligne).toContainText("Pour : Yann, couvreur à Paimpol");

  // LE LIEN MAGIQUE, CONNECTÉ : la fenêtre Pro avec le code appliqué, « Activer », le paiement, « Offert jusqu'au … ».
  const { ctx: yctx, page: y } = await nouveau(browser);
  await inscrire(y, `Toitures Le Goff ${unique()}`);
  await y.goto(`/code/${code}`);
  await expect(y).toHaveURL(/\/abonnement$/);
  const pro = y.getByRole("dialog").filter({ has: y.getByTestId("offre-pro") });
  await expect(pro.getByText("3 mois offerts", { exact: true })).toBeVisible();
  await expect(pro.getByTestId("phrase-code")).toHaveText("puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif");
  // Le code n'est écrit dans aucune adresse publique : la page `/code/…` est passée, l'adresse est « Mon abonnement ».
  await capture(y, "3-lien-fenetre-pro");
  await pro.getByRole("button", { name: "Activer" }).click();
  await expect(y).toHaveURL(/\/paiement-simule\?session=sim_/);
  await y.getByRole("button", { name: "Payer", exact: true }).click();
  await expect(y.getByTestId("offert-jusqu-au")).toHaveText(/^Offert jusqu'au \d{2}\/\d{2}\/\d{4}, puis 19,90 € HT\/mois$/, { timeout: 30_000 });
  await expect(y.getByTestId("carte-abonnement")).toContainText("Premier prélèvement le");
  await capture(y, "4-mon-abonnement-offert");
  await yctx.close();

  // L'admin voit le code utilisé, par qui, et jusqu'à quand c'est gratuit.
  await a.reload();
  await expect(ligne.getByTestId("etat-code")).toHaveText(/^Utilisé par Toitures Le Goff .* le .* · gratuit jusqu'au /);
  await expect(ligne.getByRole("button", { name: "Désactiver" })).toHaveCount(0);

  // SANS COMPTE : le lien mène à l'inscription ; une fois inscrit, la fenêtre s'ouvre. Ce code est déjà pris : la phrase de Greg.
  const { ctx: zctx, page: z } = await nouveau(browser);
  await z.goto(`/code/${code}`);
  await expect(z).toHaveURL(/\/commencer/);
  await inscrire(z, `Toitures Kerhervé ${unique()}`);
  const refus = z.getByRole("dialog").filter({ hasText: "Ce code a déjà été utilisé. Contacte Greg si besoin." });
  await expect(refus).toBeVisible();
  await capture(z, "5-deja-utilise");
  await refus.getByRole("button", { name: "Compris" }).click();

  // « J'AI UN CODE », tapé à la main, sur un code de 12 mois ; un code désactivé est refusé de même.
  await a.getByRole("button", { name: "Créer un code" }).click();
  await creer.getByRole("radio", { name: "12 mois" }).click();
  await creer.getByRole("button", { name: "Créer le code" }).click();
  const douze = (await envoi.getByTestId("code-cree").textContent())!.trim();
  await expect(envoi.getByRole("textbox", { name: /Ton message/ })).toHaveValue(/Il t'offre 12 mois de Mobiiz Pro/);
  await envoi.getByRole("button", { name: "Fermer" }).click();
  await a.getByRole("button", { name: "Créer un code" }).click();
  await creer.getByRole("button", { name: "Créer le code" }).click();
  const coupe = (await envoi.getByTestId("code-cree").textContent())!.trim();
  await envoi.getByRole("button", { name: "Fermer" }).click();
  a.once("dialog", (d) => void d.accept());
  await a.locator(`li[data-code="${coupe}"]`).getByRole("button", { name: "Désactiver" }).click();
  await expect(a.locator(`li[data-code="${coupe}"]`).getByTestId("etat-code")).toHaveText("Désactivé");
  await capture(a, "6-admin-liste");

  await z.goto("/abonnement");
  const offre = z.getByTestId("offre-pro");
  await offre.getByRole("button", { name: "J'ai un code" }).click();
  await offre.getByLabel("Ton code").fill(coupe.toLowerCase());
  await offre.getByRole("button", { name: "Valider" }).click();
  await expect(offre.getByRole("alert")).toHaveText("Ce code a déjà été utilisé. Contacte Greg si besoin.");
  await offre.getByLabel("Ton code").fill(douze);
  await offre.getByRole("button", { name: "Valider" }).click();
  await expect(z.getByText("12 mois offerts", { exact: true })).toBeVisible();
  await expect(z.getByTestId("phrase-code")).toHaveText("puis 19,90 € HT/mois, garanti tant que ton abonnement reste actif");
  if (tel) await capture(z, "7-j-ai-un-code");
  await zctx.close();
  await actx.close();
});
