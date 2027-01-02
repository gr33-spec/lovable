import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * LE NOUVEL ONBOARDING « ESSAIE D'ABORD » (Greg, 19 novembre 2026) : « Commencer » → la carte de France (région, zoom,
 * département, retour possible) → le métier (« Couvreur » d'abord ; les métiers ouverts seulement)
 * → e-mail et portable, rien d'autre → l'e-mail à vérifier → le nouveau quantitatif. Le SIRET n'est demandé qu'au moment
 * d'envoyer, l'entreprise trouvée se confirme, et rien ne part chez un négoce avant.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function appel(page: Page, method: string, url: string, body?: unknown): Promise<{ status: number; body: { error?: { details?: { reason?: string } } } & Record<string, unknown> }> {
  return page.evaluate(
    async ({ method, url, body }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const r = await fetch(url, { method, headers: { "content-type": "application/json", ...(companyId ? { "x-company-id": companyId } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => ({})) };
    },
    { method, url, body },
  );
}

/**
 * La carte : région puis département, au toucher. RÈGLE CHANGÉE (Greg, 20 novembre 2026) : sous la carte, plus la liste
 * des départements ; seuls les trop petits (Paris, la petite couronne) ont un bouton (`parLaCarte: false`).
 */
async function choisirDepartement(page: Page, region: string, departement: string, { parLaCarte = true } = {}) {
  await page.locator(`path[data-region="${region}"]`).click();
  await page.locator(`g[data-departement="${departement}"]`).waitFor();
  if (parLaCarte) await page.locator(`g[data-departement="${departement}"]`).click();
  else await page.locator(`button[data-pastille="${departement}"]`).click();
  await expect(page.locator(`g[data-departement="${departement}"]`)).toHaveAttribute("aria-pressed", "true");
}

/** Tout le parcours jusqu'à l'écran « Vérifie ton e-mail » ; rend l'e-mail et le corps envoyé pour l'entreprise. */
async function onboarding(page: Page, { region = "53", departement = "22" } = {}) {
  // Le petit tour de la première connexion (Greg, 7 décembre 2026) : passé d'office, sauf dans le test qui le regarde.
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  const email = `essai-${unique()}@example.fr`;
  await page.goto("/");
  await page.getByRole("link", { name: /^(Commencer|Essayer) gratuitement/ }).first().click();
  await expect(page).toHaveURL(/\/commencer$/);
  await choisirDepartement(page, region, departement);
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
  // Aucun métier choisi d'office (Greg, 11 décembre 2026) : on le touche toujours.
  await page.getByRole("button", { name: /^Couvreur\b/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Et on essaie." })).toBeVisible();
  // Nom de l'entreprise, e-mail, mot de passe et portable, rien d'autre (Greg, 8 décembre 2026 ; les CGU à cocher restent).
  await expect(page.getByRole("textbox")).toHaveCount(4);
  await expect(page.getByLabel("Choisis ton mot de passe")).toBeVisible();
  await page.getByLabel("Nom de ton entreprise").fill("Toitures Martin");
  await page.getByLabel("Ton e-mail").fill(email);
  await page.getByLabel("Choisis ton mot de passe").fill("un-mot-de-passe-solide");
  await page.getByLabel("Ton portable").fill("06 12 34 56 78");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  const creation = page.waitForRequest((r) => r.url().endsWith("/v1/companies") && r.method() === "POST");
  await page.getByRole("button", { name: "Essayer Mobiiz" }).click();
  const corps = (await creation).postDataJSON() as Record<string, unknown>;
  await expect(page.getByRole("heading", { name: "Vérifie ton e-mail." })).toBeVisible();
  return { email, corps };
}

test("la carte : 13 régions et l'outre-mer ; une région se zoome en départements ; on revient à la France", async ({ page }) => {
  await page.goto("/commencer");
  await expect(page.getByRole("heading", { name: "Tu travailles où ?" })).toBeVisible();
  await expect(page.locator("path[data-region]")).toHaveCount(13);
  for (const om of ["971", "972", "973", "974", "976"]) await expect(page.locator(`button[data-pastille-region="${om}"]`)).toBeVisible();
  await page.locator('path[data-region="53"]').click();
  await expect(page.getByRole("heading", { name: "Bretagne" })).toBeVisible();
  await expect(page.locator("g[data-departement]")).toHaveCount(4);
  // Sous la carte, plus de liste des départements (Greg, 20 novembre 2026).
  await expect(page.locator("button[data-pastille]")).toHaveCount(0);
  await page.getByRole("button", { name: "Toute la France" }).click();
  await expect(page.getByRole("heading", { name: "Tu travailles où ?" })).toBeVisible();
  await expect(page.locator("g[data-departement]")).toHaveCount(0);
  // Les petits départements d'Île-de-France : au pouce, par les boutons.
  // Plus de boutons des régions sous la France (Greg, 20 novembre 2026) : seulement l'outre-mer.
  await expect(page.locator("button[data-pastille-region]")).toHaveCount(5);
  await choisirDepartement(page, "11", "75", { parLaCarte: false });
  await expect(page.getByText("Paris (75)")).toBeVisible();
  // Seuls les petits départements ont leur bouton ; jamais toute la liste sous la carte.
  await expect(page.locator("button[data-pastille]")).toHaveText(["75", "92", "93", "94"]);
  // Une autre région ouverte : la barre ne montre plus Paris (elle ne dit que le département de la région affichée).
  await page.getByRole("button", { name: "Toute la France" }).click();
  await page.locator('path[data-region="53"]').click();
  await page.locator('g[data-departement="22"]').waitFor();
  await expect(page.getByText("Paris (75)")).toHaveCount(0);
  // La Corse, sur la carte ; l'outre-mer, dans la liste.
  await page.getByRole("button", { name: "Toute la France" }).click();
  await choisirDepartement(page, "94", "2A");
  await page.getByRole("button", { name: "Toute la France" }).click();
  await page.locator('button[data-pastille-region="974"]').click();
  await page.locator('button[data-pastille="974"]').click();
  await expect(page.getByText("La Réunion (974)")).toBeVisible();
});

test("couvreur : carte, métier, e-mail et portable, l'e-mail vérifié ouvre le premier quantitatif ; aucun SIRET demandé", { tag: "@safari" }, async ({ page }) => {
  const { email, corps } = await onboarding(page);
  expect(corps).toMatchObject({ trades: ["roofing"], departement: "22", telephone: "06 12 34 56 78", parcours: "essai" });
  // L'e-mail se vérifie comme avant ; l'écran suit tout seul et ouvre le nouveau quantitatif.
  await page.removeLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }));
  await confirmerEmail(page, email);
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  // Greg, 7 décembre 2026 : l'onboarding s'ouvre à la première connexion (après l'inscription aussi) ; « Passer » le ferme
  // et laisse sur le nouveau quantitatif.
  const tour = page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" });
  await expect(tour).toBeVisible();
  await tour.getByRole("button", { name: "Passer", exact: true }).click();
  await expect(tour).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByLabel("SIRET de ton entreprise")).toHaveCount(0);
  // Les analyses offertes sont celles d'avant (3, jamais affichées en compteur ailleurs que dans la fenêtre d'analyse).
  const jauge = await appel(page, "GET", "/v1/ai-usage/jauge");
  expect(jauge.body.jauge).toMatchObject({ utilisees: 0, restantes: 3 });
});

// RÈGLE CHANGÉE (Greg, 25 décembre 2026) : avant, un métier pas encore ouvert entrait quand même.
test("seule la couverture se choisit ; « Mon métier n'est pas là » : l'e-mail est gardé, sans compte ; retour sans perte", async ({ page }) => {
  await page.goto("/commencer?metier=electrical");
  await choisirDepartement(page, "53", "29");
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Ton métier ?" })).toBeVisible();
  await expect(page.locator("section[aria-labelledby=t-metier] button[aria-pressed]")).toHaveCount(1);
  await expect(page.getByText(/Électricien|Plombier|autres métiers/)).toHaveCount(0);
  await page.getByRole("button", { name: "Mon métier n’est pas là" }).click();
  await expect(page.getByRole("status")).toHaveText("Ce métier arrive bientôt sur Mobiiz.");
  await page.getByLabel("Ton e-mail, pour être prévenu").fill(`electricien-${unique()}@example.fr`);
  await page.getByRole("button", { name: "Préviens-moi" }).click();
  await expect(page.getByRole("status")).toHaveText("C’est noté, merci !");
  await page.getByRole("button", { name: /^Couvreur\b/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("heading", { name: "Et on essaie." })).toBeVisible();
  // Retour : le métier et le département restent.
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page.getByRole("button", { name: /^Couvreur\b/ })).toHaveAttribute("aria-pressed", "true");
});

test("e-mail et portable : un portable fixe est refusé, sur sa ligne", async ({ page }) => {
  await page.goto("/commencer");
  await choisirDepartement(page, "53", "56");
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: /^Couvreur\b/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Nom de ton entreprise").fill("Toitures Martin");
  await page.getByLabel("Ton e-mail").fill(`fixe-${unique()}@example.fr`);
  await page.getByLabel("Choisis ton mot de passe").fill("un-mot-de-passe-solide");
  await page.getByLabel("Ton portable").fill("02 96 00 00 00");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Essayer Mobiiz" }).click();
  await expect(page.getByText("Il me faut un portable (06 ou 07).")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Vérifie ton e-mail." })).toHaveCount(0);
});

test("le SIRET : rien ne part avant ; l'entreprise trouvée se confirme ; le département se choisit s'il diffère", async ({ page }) => {
  test.setTimeout(90_000);
  const { email } = await onboarding(page, { region: "53", departement: "22" });
  await confirmerEmail(page, email);
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  // Rien ne part chez un négoce tant que l'entreprise n'est pas confirmée (le serveur le refuse, avec sa phrase).
  const refus = await appel(page, "POST", "/v1/projects/00000000-0000-7000-8000-000000000000/demandes-perso", {});
  expect(refus.status).toBe(403);
  expect(refus.body.error?.details?.reason).toBe("identite_a_confirmer");
  // L'adresse de l'entreprise est dans le Finistère : le département de la carte (22) diffère.
  expect((await appel(page, "PATCH", "/v1/company/profile", { name: "Mon entreprise", address: "1 rue de Siam, 29200 Brest", siret: null, phone: "06 12 34 56 78", email: null })).status).toBe(200);
  await page.goto("/compte/entreprise");
  const carte = page.getByRole("region", { name: "Ton identité auprès des négoces" }).or(page.locator('[aria-label="Ton identité auprès des négoces"]'));
  await carte.getByRole("button", { name: "Modifier" }).click();
  await expect(carte.getByText("Pour que les négoces sachent à qui ils répondent")).toBeVisible();
  const fiche = carte.locator('[aria-label="L\'entreprise trouvée"]');
  // G6 (recette du 1er janvier 2027) : un numéro à la clé fausse est refusé sur place, jamais « C'est bien mon numéro ».
  await carte.getByLabel("SIRET de ton entreprise").fill("12345678901234");
  await expect(carte.getByText("Ce SIRET n'existe pas. Vérifie les 14 chiffres, sur ton Kbis ou une facture.")).toBeVisible();
  await expect(fiche).toHaveCount(0);
  await expect(carte.getByRole("button", { name: "C'est bien mon numéro" })).toHaveCount(0);
  await carte.getByRole("button", { name: "Enregistrer" }).click();
  await expect(carte.getByText("Ce SIRET n'existe pas. Vérifie les 14 chiffres, sur ton Kbis ou une facture.")).toBeVisible();
  await carte.getByLabel("SIRET de ton entreprise").fill("73282932000074");
  await expect(carte.getByText("Ce SIRET n'existe pas.")).toHaveCount(0);
  await expect(fiche).toBeVisible();
  // « Ce n'est pas la mienne » vide le numéro.
  await fiche.getByRole("button", { name: "Ce n'est pas la mienne" }).click();
  await expect(carte.getByLabel("SIRET de ton entreprise")).toHaveValue("");
  await carte.getByLabel("SIRET de ton entreprise").fill("73282932000074");
  await carte.getByLabel("Ton prénom").fill("Yann");
  // « Enregistrer » sans confirmer : refusé, on dit quoi faire.
  await carte.getByRole("button", { name: "Enregistrer" }).click();
  await expect(carte.getByText(/Dis-nous si c'est bien ton entreprise/)).toBeVisible();
  await carte.locator('[aria-label="L\'entreprise trouvée"]').getByRole("button", { name: /^C'est bien mon (entreprise|numéro)$/ }).click();
  // RÈGLE CHANGÉE (Greg, 26 décembre 2026) : le département est celui de l'entreprise, sans question (ancien choix supprimé).
  await expect(carte.getByText(/^Yann, /)).toBeVisible();
  await expect(carte.getByText(/Lequel on garde pour tes achats groupés/)).toHaveCount(0);
  const identite = await appel(page, "GET", "/v1/company/identite");
  expect(identite.body).toMatchObject({ aConfirmer: false, complete: true });
  const corps = identite.body as { departement: { code: string }; departementEntreprise: { code: string } };
  expect(corps.departement.code).toBe(corps.departementEntreprise.code);
  // Confirmée : la même route ne parle plus d'identité.
  const apres = await appel(page, "POST", "/v1/projects/00000000-0000-7000-8000-000000000000/demandes-perso", {});
  expect(apres.status).not.toBe(403);
});

test("un compte d'avant (inscription complète) n'est pas touché : ni confirmation exigée, ni carte", async ({ page }) => {
  const email = `ancien-${unique()}@example.fr`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
  const r = await appel(page, "POST", "/v1/projects/00000000-0000-7000-8000-000000000000/demandes-perso", {});
  expect(r.body.error?.details?.reason).not.toBe("identite_a_confirmer");
  const identite = await appel(page, "GET", "/v1/company/identite");
  expect(identite.body.aConfirmer).toBe(false);
});

const SECRET = "Bearer e2e-secret-de-la-tache";
async function dernierMail(page: Page, email: string, sujet: RegExp): Promise<string> {
  const r = await page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(email)}`, { headers: { authorization: SECRET } });
  const mails = ((await r.json()) as { emails: { subject: string; text: string }[] }).emails.filter((m) => sujet.test(m.subject));
  const m = mails.at(-1);
  if (!m) throw new Error(`aucun e-mail « ${sujet} » pour ${email}`);
  return /https?:\/\/\S+/.exec(m.text)![0];
}

test("connexion (Greg, 7 décembre 2026) : e-mail, mot de passe, « Se connecter » jaune, plus de lien de connexion ; « Mot de passe oublié » reconnecte directement", async ({ page, browser }) => {
  const { email } = await onboarding(page);
  await confirmerEmail(page, email);
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  // Un autre appareil, sans session.
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const autre = await ctx.newPage();
  await autre.goto("/connexion");
  await expect(autre.getByLabel("E-mail")).toBeVisible();
  await expect(autre.getByLabel("Mot de passe")).toBeVisible();
  const seConnecter = autre.getByRole("button", { name: "Se connecter" });
  // Jaune Mobiiz (#FED206).
  expect(await seConnecter.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(254, 210, 6)");
  await expect(autre.getByRole("link", { name: "Mot de passe oublié ?" })).toBeVisible();
  await expect(autre.getByRole("link", { name: "Créer un compte" })).toBeVisible();
  await expect(autre.getByRole("button", { name: "Signaler un problème" })).toBeVisible();
  await autre.screenshot({ path: `test-results/captures-retouches/${test.info().project.name}-connexion.png` });
  // Ancien supprimé : ni « Recevoir un lien de connexion », ni « ou avec ton mot de passe », ni la route du lien.
  await expect(autre.getByText(/Recevoir un lien de connexion|ou avec ton mot de passe/)).toHaveCount(0);
  expect((await autre.request.post("/v1/auth/sign-in/magic-link", { data: { email, callbackURL: "/" } })).status()).toBe(404);
  // Mot de passe oublié : le lien de l'e-mail, un nouveau mot de passe, et on est connecté.
  await autre.getByRole("link", { name: "Mot de passe oublié ?" }).click();
  await autre.getByLabel("E-mail du compte").fill(email);
  await autre.getByRole("button", { name: "Recevoir un lien" }).click();
  await expect(autre.getByRole("status")).toContainText("te reconnecte");
  const lien = await dernierMail(autre, email, /mot de passe/i);
  await autre.goto(lien);
  await expect(autre).toHaveURL(/\/nouveau-mot-de-passe\?token=/);
  await autre.getByLabel("Nouveau mot de passe").fill("un-nouveau-mot-de-passe-solide");
  await autre.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  await expect(autre).not.toHaveURL(/\/(connexion|nouveau-mot-de-passe)/, { timeout: 15_000 });
  expect((await autre.request.get("/v1/me")).status()).toBe(200);
  await ctx.close();
  // Le même lien, une seconde fois : il ne connecte personne.
  const ctx2 = await browser.newContext({ ...(test.info().project.use as object) });
  const troisieme = await ctx2.newPage();
  await troisieme.goto(lien);
  expect((await troisieme.request.get("/v1/me")).status()).toBe(401);
  await ctx2.close();
});

test("le nom donné à l'inscription reste, même après le SIRET (RÈGLE CHANGÉE, Greg, 8 décembre 2026) ; « Voici ton adresse Mobiiz » au premier envoi, une seule fois", async ({ page }) => {
  test.setTimeout(120_000);
  const { email } = await onboarding(page);
  await confirmerEmail(page, email);
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  // Une liste saisie (aucune IA), validée, et un négoce au carnet.
  const q = await appel(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Ardoise naturelle 32×22", quantite: "900", unite: "pièces" }] });
  expect(q.status).toBe(201);
  const { id, projetId } = q.body as unknown as { id: string; projetId: string };
  let courant = (await appel(page, "GET", `/v1/quantitatifs/${id}`)).body as unknown as { questions: { id: string; boutons: { valeur: string }[] }[] };
  for (let i = 0; i < 10 && courant.questions.length > 0; i++)
    courant = (await appel(page, "POST", `/v1/quantitatifs/${id}/reponses`, { reponses: [{ question: courant.questions[0]!.id, valeur: courant.questions[0]!.boutons[0]?.valeur ?? "ok" }] })).body as unknown as typeof courant;
  expect((await appel(page, "POST", `/v1/quantitatifs/${id}/validation`)).status).toBe(200);
  expect((await appel(page, "POST", "/v1/suppliers", { name: "Négoce du Trieux", email: `trieux-${unique()}@negoce.example` })).status).toBe(201);
  await page.goto(`/chantiers/${projetId}`);
  // Le nom tapé à l'inscription est celui de l'entreprise (avant : vide jusqu'au SIRET).
  expect((await appel(page, "GET", "/v1/company/identite")).body.entreprise).toBe("Toitures Martin");
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  // Greg, 12 décembre 2026 : sans commune, « Commune du chantier ? » vient d'abord.
  const commune = page.getByRole("dialog", { name: "Commune du chantier" });
  await commune.getByRole("textbox", { name: "Commune du chantier" }).fill("Paimpol");
  await commune.getByRole("button", { name: "Continuer" }).click();
  const avant = page.getByRole("dialog", { name: "Avant d'envoyer" });
  await expect(avant.getByText("Pour que les négoces sachent à qui ils répondent")).toBeVisible();
  await expect(avant.getByLabel("Ton portable")).toHaveValue("06 12 34 56 78");
  await avant.getByLabel("SIRET de ton entreprise").fill("73282932000074");
  await avant.getByLabel("Ton prénom").fill("Yann");
  await avant.locator('[aria-label="L\'entreprise trouvée"]').getByRole("button", { name: /^C'est bien mon/ }).click();
  const adresse = page.getByRole("dialog", { name: "Voici ton adresse Mobiiz :" });
  await expect(adresse).toBeVisible();
  await expect(adresse.getByText("Les réponses des négoces arrivent ici", { exact: false })).toBeVisible();
  // L'annuaire ne remplace pas le nom que l'artisan a écrit (« Mon entreprise », la seule source).
  expect((await appel(page, "GET", "/v1/company/identite")).body.entreprise).toBe("Toitures Martin");
  await adresse.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("dialog", { name: "À qui j'envoie ?" })).toBeVisible();
  // Rouvert : plus jamais l'écran de l'adresse.
  await page.reload();
  const feuille = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  const ouvrir = page.getByRole("button", { name: /^(Demander les prix à mes négoces|Envoyer la demande de devis)$/ }).first();
  await expect(feuille.or(ouvrir).first()).toBeVisible();
  // La feuille peut se rouvrir seule juste après l'apparition du bouton (état gardé au rechargement) : on ne touche le
  // bouton que tant qu'elle n'est pas là, et on réessaie (course vue le 29 novembre 2026).
  await expect(async () => {
    if (!(await feuille.isVisible())) await ouvrir.click({ timeout: 2_000 });
    await expect(feuille).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole("dialog", { name: "Voici ton adresse Mobiiz :" })).toHaveCount(0);
});

test("retours haptiques : un léger au choix d'une région ou d'un département, un appui sur « Continuer » ; rien quand ils sont coupés", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __vibrations: number[] }).__vibrations = [];
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: (ms: number) => ((window as unknown as { __vibrations: number[] }).__vibrations.push(ms), true) });
  });
  await page.goto("/commencer");
  const vibrations = () => page.evaluate(() => (window as unknown as { __vibrations: number[] }).__vibrations);
  await page.locator('path[data-region="53"]').click();
  await page.locator('g[data-departement="22"]').click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect.poll(vibrations).toEqual([8, 8, 14]);
  // Les numéros seuls sur la carte, les noms dans les boutons dessous.
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page.locator(".mzo-noms-deps text")).toHaveText(["22", "29", "35", "56"]);
  await expect(page.getByText("Côtes-d'Armor (22)")).toBeVisible();
  // Coupées (Profil › Apparence) : plus rien.
  await page.evaluate(() => localStorage.setItem("mobiiz-vibrations", "non"));
  await page.locator('g[data-departement="29"]').click();
  await page.waitForTimeout(200);
  // Le dernier retour est celui de « Retour » (un appui) ; rien après la coupure.
  expect(await vibrations()).toEqual([8, 8, 14, 14]);
});

test("« Continuer avec Google » (Greg, 19 décembre 2026) : seulement quand la clé Google est posée ; au-dessus du mot de passe ; un compte inconnu lit sa phrase", async ({ page: sans, browser }) => {
  // Sans clé Google (le serveur local n'en a pas) : aucun bouton, le mot de passe seul.
  await sans.goto("/connexion");
  await expect(sans.getByLabel("Mot de passe")).toBeVisible();
  await expect(sans.getByRole("button", { name: "Continuer avec Google" })).toHaveCount(0);
  // Un autre appareil (cache du navigateur à part), sans service worker : il répondrait à la place de la santé simulée.
  const ctx = await browser.newContext({ ...(test.info().project.use as object), serviceWorkers: "block" });
  const page = await ctx.newPage();
  // Clé posée (santé simulée) : le bouton, puis le départ chez Google (simulé : retour d'un compte inconnu).
  await page.route("**/v1/health", (r) => r.fulfill({ json: { status: "ok", features: { email: true, google: true, missions: false } } }));
  let demande: Record<string, unknown> | null = null;
  await page.route("**/v1/auth/sign-in/social", (r) => {
    demande = r.request().postDataJSON() as Record<string, unknown>;
    return r.fulfill({ json: { url: `${new URL(page.url()).origin}/connexion?error=signup_disabled`, redirect: true } });
  });
  await page.goto("/connexion");
  const google = page.getByRole("button", { name: "Continuer avec Google" });
  await expect(google).toBeVisible();
  await expect(page.getByText("ou avec ton e-mail")).toBeVisible();
  await google.click();
  await expect(page.getByRole("alert")).toContainText("Aucun compte Mobiiz avec cette adresse Google");
  expect(demande).toMatchObject({ provider: "google", errorCallbackURL: expect.stringMatching(/\/connexion$/) });
  await expect(page.getByLabel("Mot de passe")).toBeVisible();
  await ctx.close();
});
