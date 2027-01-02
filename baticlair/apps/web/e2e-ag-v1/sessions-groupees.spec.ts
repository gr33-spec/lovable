import { expect, test, type Browser, type Page } from "@playwright/test";
import { validerLaFeuilleSiElleSOuvre } from "./feuille-validation";
import { confirmerEmail } from "../e2e/confirmer-email";
import { jusquALaListe } from "../e2e/discussion";

/**
 * ACHATS GROUPÉS PAR SESSIONS (Greg, 29 novembre 2026) : l'admin règle le catalogue sans code, trois artisans d'un même
 * département rejoignent la session (minimum 3 par famille depuis le 26 décembre 2026), l'un invite son négoce, la clôture consulte le négoce par son
 * lien sécurisé, il dépose son offre et son PDF, l'admin valide la meilleure offre complète, l'artisan lit SON offre et
 * commande d'ici (le bon de commande part au négoce). Aucun e-mail réel (boîte de test), aucun paiement. Un département par appareil, jamais
 * utilisé par les autres parcours : les sessions d'un appareil ne se mêlent pas à celles d'un autre.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.AG_CAPTURES ?? "test-results/ag-v1";
const ZONES: Record<string, { dep: string; adresse: string }> = {
  "iphone-se": { dep: "23", adresse: "4 place Bonnyaud, 23000 Guéret" },
  android: { dep: "19", adresse: "2 quai de Rigny, 19000 Tulle" },
  ordinateur: { dep: "87", adresse: "8 rue Jean Jaurès, 87000 Limoges" },
};
const zone = () => ZONES[test.info().project.name] ?? ZONES["iphone-se"]!;
const jourDans = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const SECRET = { authorization: "Bearer e2e-secret-de-la-tache" };
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");

async function apiJson<T = unknown>(page: Page, method: string, url: string, body?: unknown): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ method, url, body }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const res = await fetch(url, { method, headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: res.status, body: (await res.json().catch(() => null)) as T };
    },
    { method, url, body },
  );
}

async function capture(page: Page, nom: string) {
  await page.waitForTimeout(150);
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(deborde, `débordement horizontal sur « ${nom} »`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${CAPTURES}/${test.info().project.name}/sessions-${nom}.png`, fullPage: true });
}

async function artisan(browser: Browser, prenom: string, adresse = zone().adresse, confirme = true) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await validerLaFeuilleSiElleSOuvre(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  const email = `artisan-${unique()}@example.fr`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill(`${prenom} Martin`);
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^Bonjour ${prenom}`) }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
  expect((await apiJson(page, "PATCH", "/v1/company/profile", { address: adresse, siret: "73282932000074", phone: null, email: null })).status).toBe(200);
  // Le groupé s'ouvre département par département (Greg, 26 décembre 2026) : le département du parcours est ouvert.
  const dep = /\b(\d{2})\d{3}\b/.exec(adresse)?.[1];
  if (dep) expect((await page.request.post("/v1/internal/test/ouverture-groupe", { data: { departement: dep, ouvert: true }, headers: { authorization: "Bearer e2e-secret-de-la-tache" } })).status()).toBe(200);
  expect((await apiJson(page, "POST", "/v1/groupe/siret")).status).toBe(200);
  if (!confirme) return { ctx, page, email };
  await confirmerEmail(page, email);
  expect((await apiJson(page, "POST", "/v1/ag/habilitation", { role: "dirigeant" })).status).toBe(200);
  return { ctx, page, email };
}

async function admin(browser: Browser) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.goto("/inscription?metier=roofing");
  const email = "admin-groupe@example.fr";
  const r = await page.request.post("/v1/auth/sign-in/email", { data: { email, password: "motdepasse-admin-solide" }, headers: { origin: "http://localhost:3000" } });
  if (r.status() !== 200) await page.request.post("/v1/auth/sign-up/email", { data: { email, password: "motdepasse-admin-solide", name: "Admin Groupe" }, headers: { origin: "http://localhost:3000" } });
  await page.request.post("/v1/admin/pilotage/code");
  const mails = (await (await page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(email)}`, { headers: SECRET })).json()) as { emails: { subject: string; text: string }[] };
  const code = /(\d{6})/.exec([...mails.emails].reverse().find((m) => /code d'accès au pilotage/.test(m.subject))!.text)![1]!;
  expect((await page.request.post("/v1/admin/pilotage/code/verifier", { data: { code } })).status()).toBe(200);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  // Un compte admin sans entreprise passe d'abord par « Bienvenue » (l'application s'ouvre toujours sur une entreprise).
  await page.goto("/");
  const bienvenue = page.getByRole("heading", { name: "Bienvenue" });
  await expect(bienvenue.or(page.getByRole("heading", { name: /^Bonjour/ })).or(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).first()).toBeVisible();
  if (await bienvenue.isVisible()) {
    await page.getByLabel("Nom de ton entreprise").fill(`Bati Invest ${unique()}`);
    await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(bienvenue).toHaveCount(0);
  }
  if (await page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" }).isVisible()) await page.getByRole("button", { name: "C'est compris" }).click();
  return { ctx, page };
}

// L'ardoise se compte en ardoises (30 novembre 2026) : plus aucun conditionnement écrit par Mobiiz.
const ARDOISE = (quantite: number) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite, unite: "piece", reception: "livraison", lieu: zone().adresse, dateBesoin: jourDans(30) });

test("sessions : catalogue réglé par l'admin, trois artisans, le négoce invité chiffre, l'admin valide, chaque artisan lit SON offre", async ({ browser }) => {
  test.setTimeout(300_000);
  const { dep } = zone();
  const g = await admin(browser);
  {
    // Le catalogue, sans code : une famille de ce département, sa référence, puis l'activation.
    const f = (await (await g.page.request.post("/v1/admin/ag/sessions/familles", { data: { metier: "roofing", nom: `Ardoise ${dep}`, departements: [dep], rythmeJours: 15, minimumArtisans: 3 } })).json()) as { id: string };
    expect((await g.page.request.post(`/v1/admin/ag/sessions/familles/${f.id}/references`, { data: { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" } })).status()).toBe(201);
    await g.page.goto("/admin/sessions-groupees");
    await expect(g.page.getByRole("heading", { name: /Achats groupés/ }).first()).toBeVisible();
    const carte = g.page.getByRole("tabpanel", { name: "Catalogue" });
    await expect(carte.getByText("Ardoise naturelle · 32 × 22 · Espagne · 1er choix").first()).toBeVisible();
    g.page.once("dialog", (d) => void d.accept());
    // L'activation se fait sur la carte de la famille de ce département (les autres appareils ont la leur).
    const saCarte = carte.locator("li").filter({ has: g.page.getByRole("heading", { name: `Ardoise ${dep}`, exact: true }) });
    await saCarte.getByRole("button", { name: "Publier la famille" }).click();
    await expect(saCarte.getByText("Famille active.")).toBeVisible();
    await capture(g.page, "admin-catalogue");
  }

  // Deux artisans du département ; A invite son négoce depuis son carnet.
  const a = await artisan(browser, "Alain");
  const b = await artisan(browser, "Bruno");
  const ba = (await apiJson<{ besoins: { id: string; session: { famille: string; statut: string } }[] }>(a.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(4800)], confirmation: true, cleIdempotence: `sess-a-${unique()}` })).body.besoins[0]!;
  expect(ba.session).toMatchObject({ statut: "ouverte" });
  const bb = (await apiJson<{ besoins: { id: string }[] }>(b.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(1920)], confirmation: true, cleIdempotence: `sess-b-${unique()}` })).body.besoins[0]!;
  // Un troisième artisan (Greg, 26 décembre 2026 : 3 artisans distincts au moins).
  const c = await artisan(browser, "Carole");
  expect((await apiJson(c.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(80)], confirmation: true, cleIdempotence: `sess-c-${unique()}` })).status).toBe(201);
  await c.ctx.close();
  const emailNegoce = `devis-${unique()}@negoce-exemple.test`;
  expect((await apiJson(a.page, "POST", "/v1/suppliers", { name: "Négoce du Limousin", email: emailNegoce, specialites: [] })).status).toBe(201);
  // Le même négoce saisi deux fois sous deux adresses (bug des doublons, Greg, 5 décembre 2026), et un négoce qui ne vend pas la couverture.
  expect((await apiJson(a.page, "POST", "/v1/suppliers", { name: "Négoce du Limousin", email: `autre-${unique()}@negoce-exemple.test`, specialites: [] })).status).toBe(201);
  expect((await apiJson(a.page, "POST", "/v1/suppliers", { name: "Négoce de la peinture", email: `peinture-${unique()}@negoce-exemple.test`, specialites: ["electricite"] })).status).toBe(201);

  // L'ONGLET, VERSION FINALE (Greg, 27 décembre 2026) : la carte du groupé, « 3 couvreurs participent », « Ma part ».
  // Ancien supprimé : « Comment ça marche ? » en plein écran, « Prochain groupé · clôture dans… », « Mes besoins en cours ».
  await a.page.goto("/achats-groupes");
  await expect(a.page.getByRole("dialog", { name: "Comment ça marche ?" })).toHaveCount(0);
  const carteGroupe = a.page.getByTestId("carte-groupe").first();
  await expect(carteGroupe.getByTestId("participants")).toHaveText("3 couvreurs participent");
  const part = carteGroupe.getByRole("group", { name: "Ma part" });
  await expect(part.getByRole("link", { name: /Ardoise 32 × 22/ })).toHaveAttribute("href", `/achats-groupes/besoins/${ba.id}`);
  await capture(a.page, "groupes");
  // REJEU DU 25 DÉCEMBRE 2026 : « + » puis F5 dans la seconde ne perd plus la quantité (la requête part quand la page se
  // décharge) ; puis « − » et F5 : retour à 4 800.
  {
    const quantite = part.getByLabel("Quantité (ardoises)");
    await part.getByRole("button", { name: "Ajouter 100" }).click();
    await a.page.reload();
    await expect(quantite).toHaveValue(/^4\s900$/);
    await part.getByRole("button", { name: "Enlever 100" }).click();
    await a.page.reload();
    await expect(quantite).toHaveValue(/^4\s800$/);
  }

  await a.page.goto(`/achats-groupes/besoins/${ba.id}`);
  await expect(a.page.getByTestId("ou-en-est")).toContainText(/^Envoi le \d+ \p{L}+ · (aujourd'hui|demain|dans \d+ jours) · 3 couvreurs$/u);
  // « Mes négoces » : un négoce = une ligne (bug des doublons), et seulement ceux qui vendent la famille.
  const inviter = a.page.getByRole("region", { name: "Mes négoces" });
  await expect(inviter.getByRole("checkbox", { name: "Négoce du Limousin" })).toHaveCount(1);
  await expect(inviter.getByRole("checkbox", { name: "Négoce de la peinture" })).toHaveCount(0);
  await inviter.getByRole("checkbox", { name: "Négoce du Limousin" }).check();
  await inviter.getByRole("button", { name: "Enregistrer mes négoces" }).click();
  await expect(inviter.getByText("C'est noté : ils seront consultés avec le groupe.")).toBeVisible();
  await capture(a.page, "besoin-ouvert");

  // L'admin clôture (geste d'essai) : le minimum de 3 artisans est atteint, le négoce est consulté.
  await g.page.goto("/admin/sessions-groupees");
  await g.page.getByRole("tab", { name: "Sessions" }).click();
  const session = g.page.getByRole("tabpanel", { name: "Sessions" }).getByRole("button", { name: new RegExp(`Ardoise ${dep} · ${dep}`) }).first();
  await session.click();
  g.page.once("dialog", (d) => void d.accept());
  await g.page.getByRole("button", { name: "Clôturer la session maintenant (essai)" }).click();
  await expect(g.page.getByText(/Négoce du Limousin .* invité par 1 artisan · envoyé/)).toBeVisible();

  // La carte de A dit « Envoyé aux négoces » (deuxième des trois étapes). La relance d'essai de mi-délai part aux négoces.
  await a.page.goto("/achats-groupes");
  const envoyee = a.page.getByTestId("carte-groupe").filter({ hasText: "Envoyé aux négoces" });
  await expect(envoyee.getByRole("list", { name: "Étapes du groupé" }).locator('[aria-current="step"]')).toHaveText("Envoyé");
  g.page.once("dialog", (d) => void d.accept());
  await g.page.getByRole("button", { name: "Relancer les négoces maintenant (essai)" }).click();
  await expect(g.page.getByText(/Négoces relancés le/)).toBeVisible();
  await capture(a.page, "suivi-relance");
  // L'article s'ajoute au groupé suivant : l'ajout direct dit la raison d'une quantité refusée, sous la case.
  await a.page.getByRole("button", { name: "Ajouter au groupé" }).last().click();
  {
    const feuille = a.page.getByRole("dialog", { name: "Ajouter au groupé" });
    const combien = feuille.getByLabel(/^Combien de /);
    await combien.fill("0");
    await expect(feuille.getByRole("alert")).toHaveText("Il faut au moins 1 ardoise.");
    await combien.fill("0,0001");
    await expect(feuille.getByRole("alert")).toHaveText("Il faut au moins 1 ardoise.");
    await combien.fill("12,5");
    await expect(feuille.getByRole("alert")).toHaveText("Écris un nombre entier d'ardoises, sans virgule.");
    await expect(feuille.getByRole("button", { name: "Ajouter au groupé" })).toBeDisabled();
    await capture(a.page, "ajout-quantite-refusee");
    await feuille.getByRole("button", { name: "Fermer" }).click();
  }

  // Le négoce : son lien (boîte de test), le formulaire, le PDF obligatoire, la case de conformité.
  const mails = (await (await g.page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(emailNegoce)}`, { headers: SECRET })).json()) as { emails: { text: string }[] };
  // La demande, puis la relance d'essai de mi-délai (le même lien).
  expect(mails.emails.map((m) => (m as { subject?: string }).subject?.startsWith("Rappel"))).toEqual([false, true]);
  const lien = /\/negoce\/session\/[A-Za-z0-9_-]+/.exec(mails.emails[0]!.text)![0];
  const n = await browser.newContext({ ...(test.info().project.use as object) });
  const np = await n.newPage();
  await np.goto(lien);
  await expect(np.getByRole("heading", { name: "Demande de prix groupée" })).toBeVisible();
  // 4 800 + 1 920 + 80 ardoises = 6 800, dites en clair (recette de nuit du 25 décembre 2026 ; avant : « 6,8 ») ; jamais le nom d'un artisan. Le conditionnement, c'est le négoce qui le donne.
  await expect(np.getByText(/6\s800 ardoises · prix demandé au mille/)).toBeVisible();
  await expect(np.getByText(/Alain|Bruno|Carole|Toitures/)).toHaveCount(0);
  await np.getByLabel("SIRET de votre établissement").fill("12345678900011");
  await np.getByLabel("Prix unitaire HT (au mille)").fill("900");
  await np.getByLabel("Unité de vente et conditionnement").fill("Palette de 480");
  await np.getByLabel("Disponibilité").selectOption("stock");
  // LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : une ligne de livraison par code postal de chantier, et la phrase sur le retrait.
  await expect(np.getByText("Si l'artisan vient chercher sa commande au dépôt, la livraison est retirée de sa facture.")).toBeVisible();
  await expect(np.getByLabel("Retrait au dépôt possible")).toHaveCount(0);
  await np.getByLabel(/^Livraison \d{5}.*\(3 chantiers\)/).fill("50");
  await np.getByLabel("Ville de votre dépôt (où l'artisan peut venir chercher)").fill("Limoges");
  await np.getByLabel("Offre valable jusqu'au").fill(jourDans(45));
  await np.getByLabel("Montant total HT de votre devis").fill("6270");
  await np.getByRole("checkbox", { name: "Les informations saisies correspondent à mon devis PDF joint." }).check();
  // REJEU DU 25 DÉCEMBRE 2026 : un PDF de plus de 10 Mo, puis « Envoyer mon offre » : la raison reste dite, rien ne part.
  let envois = 0;
  np.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/v1/negoce-session/")) envois++;
  });
  await np.getByLabel(/Votre devis PDF officiel/).setInputFiles({ name: "gros.pdf", mimeType: "application/pdf", buffer: Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]) });
  await expect(np.getByRole("alert").filter({ hasText: "Fichier" })).toHaveText("Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger.");
  await np.getByRole("button", { name: "Envoyer mon offre" }).click();
  await expect(np.getByRole("alert").filter({ hasText: "Fichier" })).toHaveText("Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger.");
  expect(envois).toBe(0);
  await np.getByLabel(/Votre devis PDF officiel/).setInputFiles({ name: "vide.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
  await expect(np.getByRole("alert").filter({ hasText: "fichier" })).toHaveText("Ce fichier est vide. Choisissez-en un autre.");
  await np.getByLabel(/Votre devis PDF officiel/).setInputFiles({ name: "devis-groupe.pdf", mimeType: "application/pdf", buffer: PDF });
  await capture(np, "negoce-formulaire");
  await np.getByRole("button", { name: "Envoyer mon offre" }).click();
  await expect(np.getByText("Merci, votre offre est enregistrée.", { exact: false })).toBeVisible();
  await n.close();

  // L'admin : fin du délai (essai), la comparaison par le code, la validation.
  await g.page.reload();
  await g.page.getByRole("tab", { name: "Sessions" }).click();
  // La session ouverte est gardée dans l'adresse (25 décembre 2026) : après le rafraîchissement elle est déjà ouverte,
  // un toucher la refermerait.
  const finDuDelai = g.page.getByRole("button", { name: "Fin du délai maintenant (essai)" });
  await finDuDelai.waitFor({ timeout: 5000 }).catch(() => null);
  if (!(await finDuDelai.isVisible())) await g.page.getByRole("tabpanel", { name: "Sessions" }).getByRole("button", { name: new RegExp(`Ardoise ${dep} · ${dep}`) }).first().click();
  await finDuDelai.click();
  // 900 × 6,8 + 50 × 3 livraisons = 6 270 € HT.
  await expect(g.page.getByText(/1\. Négoce du Limousin · coût global 6\s270/)).toBeVisible();
  await capture(g.page, "admin-offres");
  g.page.once("dialog", (d) => void d.accept());
  await g.page.getByRole("button", { name: "Valider et transmettre : Négoce du Limousin" }).click();
  await expect(g.page.getByText(/^Transmise le /)).toBeVisible();

  // « TES PRIX », un seul écran (Greg, 27 décembre 2026) : A lit SON prix (4 800 ardoises = 4,8 mille × 900 + 50 de
  // livraison), « Commander », la même confirmation que pour un devis, et le bon de commande part au négoce ; B a le sien.
  await a.page.goto(`/achats-groupes/besoins/${ba.id}`);
  const ecranA = a.page.getByTestId("ecran-prix");
  await expect(ecranA.getByRole("heading", { name: "Tes prix" })).toBeVisible();
  await expect(ecranA.getByTestId("offre-groupe").getByText("Meilleur prix du groupe")).toBeVisible();
  await expect(ecranA.getByText("Négoce du Limousin").first()).toBeVisible();
  await expect(ecranA.getByText(/4\s370/).first()).toBeVisible();
  await expect(ecranA.getByText("Les autres prix restent confidentiels.")).toBeVisible();
  await expect(a.page.getByText("offre_session_transmise")).toHaveCount(0);
  await capture(a.page, "offre-artisan");
  await ecranA.getByRole("button", { name: "Commander", exact: true }).click();
  const commanderA = a.page.getByRole("dialog", { name: "Confirmer la commande" });
  await expect(commanderA.getByText("Tu commandes chez Négoce du Limousin.")).toBeVisible();
  await commanderA.getByLabel("Date de livraison souhaitée").fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10));
  await commanderA.getByRole("button", { name: "Confirmer la commande" }).click();
  await expect(ecranA.getByRole("status", { name: "Commandé" })).toContainText("Commandé chez Négoce du Limousin.");
  const mailA = (await (await a.page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(a.email)}`, { headers: SECRET })).json()) as { emails: { subject: string }[] };
  expect(mailA.emails.map((m) => m.subject)).not.toContain("Tu as un nouveau message du groupé sur Mobiiz");
  await b.page.goto(`/achats-groupes/besoins/${bb.id}`);
  const ecranB = b.page.getByTestId("ecran-prix");
  await expect(ecranB.getByText(/1\s778/).first()).toBeVisible();
  // « Je viens chercher au dépôt » (Greg, 12 décembre 2026), dans « Commander » : le négoce et sa ville se voient, la
  // livraison sort du prix, le négoce est prévenu (boîte de test) ; possible jusqu'à la commande.
  await expect(ecranB.getByText("· Limoges")).toBeVisible();
  await ecranB.getByRole("button", { name: "Commander", exact: true }).click();
  const commanderB = b.page.getByRole("dialog", { name: "Confirmer la commande" });
  await commanderB.getByRole("checkbox", { name: /Je viens chercher au dépôt à Limoges/ }).click();
  await expect(commanderB.getByRole("checkbox", { name: /Je viens chercher au dépôt à Limoges/ })).toBeChecked();
  await expect(commanderB.getByText(/1\s728/).first()).toBeVisible();
  await expect(commanderB.getByLabel("Date de retrait souhaitée")).toBeVisible();
  await capture(b.page, "offre-retrait-depot");
  const mailsNegoce = (await (await b.page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(emailNegoce)}`, { headers: SECRET })).json()) as { emails: { subject: string }[] };
  expect(mailsNegoce.emails.some((m) => /^Retrait au dépôt · MZ-/.test(m.subject))).toBe(true);
  await commanderB.getByRole("checkbox", { name: /Je viens chercher au dépôt à Limoges/ }).click();
  await expect(commanderB.getByRole("checkbox", { name: /Je viens chercher au dépôt à Limoges/ })).not.toBeChecked();
  await expect(commanderB.getByText(/1\s778/).first()).toBeVisible();
  await Promise.all([a.ctx.close(), b.ctx.close(), g.ctx.close()]);
});

test("Admin › « Articles les plus fréquents » : on y va depuis le catalogue, des comptes seulement (Greg, 29 novembre 2026)", async ({ browser }) => {
  const g = await admin(browser);
  await g.page.goto("/admin/sessions-groupees");
  await g.page.getByRole("tabpanel", { name: "Catalogue" }).getByRole("link", { name: /Voir les articles les plus fréquents/ }).click();
  await expect(g.page.getByRole("heading", { name: "Articles les plus fréquents" })).toBeVisible();
  await expect(g.page.getByText(/Tirés des listes envoyées aux négoces depuis le/)).toBeVisible();
  await expect(g.page.getByRole("list", { name: "Articles les plus fréquents" }).getByRole("listitem").first().or(g.page.getByText("Aucune liste envoyée pour le moment."))).toBeVisible();
  await g.page.getByLabel("Chercher un article").fill("zzz-introuvable");
  await expect(g.page.getByText("Aucun article ne correspond.").or(g.page.getByText("Aucune liste envoyée pour le moment."))).toBeVisible();
  await g.page.getByLabel("Chercher un article").fill("");
  await capture(g.page, "admin-articles");
  await g.ctx.close();
});

/**
 * PAIMPOL : 7 000 ARDOISES (recette de Codex, 3 décembre 2026, reprise sur nos écrans le 4 décembre 2026). Le lieu de
 * livraison se choisit dans les communes proposées (ou se garde tel quel si l'annuaire ne répond pas), la quantité se dit
 * en ardoises, et la participation enregistrée garde la quantité, le lieu et le département de l'entreprise.
 * Cause de l'ancien échec (409) : le test créait une référence « 32 × 22 Espagne 1er choix » dans un département où le
 * parcours précédent en avait déjà activé une identique ; la protection « catalogue_chevauchement » la refusait, à raison.
 * Il prend donc une référence à lui (40 × 25).
 */
test("Paimpol : 7 000 ardoises, livraison choisie dans les communes, participation enregistrée", async ({ browser }) => {
  test.setTimeout(120_000);
  const g = await admin(browser);
  const a = await artisan(browser, "Luc");
  const { dep } = zone();
  const nomFamille = `Ardoises · Paimpol ${unique()}`;
  const f = await g.page.request.post("/v1/admin/ag/sessions/familles", { data: { metier: "roofing", nom: nomFamille, departements: [dep], rythmeJours: 15, minimumArtisans: 3 } });
  expect(f.status()).toBe(201);
  const { id } = (await f.json()) as { id: string };
  expect((await g.page.request.post(`/v1/admin/ag/sessions/familles/${id}/references`, { data: { type: "ardoise", attributs: { format: "40x25", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" } })).status()).toBe(201);
  expect((await g.page.request.patch(`/v1/admin/ag/sessions/familles/${id}`, { data: { actif: true } })).status()).toBe(200);
  // Une seconde famille identique dans le même département : refusée (409), jamais deux groupements pour une ardoise.
  const doublon = (await (await g.page.request.post("/v1/admin/ag/sessions/familles", { data: { metier: "roofing", nom: `Doublon ${unique()}`, departements: [dep], rythmeJours: 15, minimumArtisans: 3 } })).json()) as { id: string };
  await g.page.request.post(`/v1/admin/ag/sessions/familles/${doublon.id}/references`, { data: { type: "ardoise", attributs: { format: "40x25", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" } });
  expect((await g.page.request.patch(`/v1/admin/ag/sessions/familles/${doublon.id}`, { data: { actif: true } })).status()).toBe(409);

  // L'ancienne adresse du parcours ouvre « Combien ? » sur l'article (l'ajout direct, version finale du 27 décembre 2026).
  await a.page.goto("/achats-groupes/nouveau?type=ardoise&format=40x25&origine=espagne&qualite=1&epaisseur=5");
  await expect(a.page).toHaveURL(/\/achats-groupes\?/);
  const feuille = a.page.getByRole("dialog", { name: "Ajouter au groupé" });
  await expect(feuille.getByRole("heading", { name: "Combien ?" })).toBeVisible();
  await feuille.getByLabel(/^Combien de /).fill("7000");
  // LA ZONE EST AUTOMATIQUE : le lieu est déjà rempli (l'adresse de l'entreprise) ; « Changer » ouvre le code postal.
  await expect(feuille.getByText(/^Livraison :/)).toBeVisible();
  await feuille.getByRole("button", { name: "Changer" }).click();
  const lieu = feuille.getByLabel("Code postal du chantier");
  const communes = feuille.getByRole("radiogroup", { name: "Commune du chantier" });
  // L'annuaire en panne : le code postal reste, rien ne bloque.
  await a.page.route("**/v1/communes?codePostal=22580", (route) => route.abort());
  await lieu.fill("22580");
  await expect(feuille.getByRole("button", { name: "Ajouter au groupé" })).toBeEnabled();
  // Plusieurs communes pour un code postal : un toucher.
  await lieu.fill("22500");
  await expect(communes.getByRole("radio", { name: "Paimpol" })).toBeVisible();
  await expect(communes.getByRole("radio", { name: "Kerfot" })).toBeVisible();
  // G5 (recette du 1er janvier 2027) : la commune principale du code postal d'abord, jamais « Kerfot » d'office.
  await expect(communes.getByRole("radio").first()).toHaveAccessibleName("Paimpol");
  await expect(communes.getByRole("radio", { name: "Paimpol" })).toHaveAttribute("aria-checked", "true");
  await expect(feuille.getByText("22500 – Paimpol")).toBeVisible();
  await communes.getByRole("radio", { name: "Kerfot" }).click();
  await expect(feuille.getByText("22500 – Kerfot")).toBeVisible();
  await communes.getByRole("radio", { name: "Paimpol" }).click();
  await expect(feuille.getByText("22500 – Paimpol")).toBeVisible();
  await capture(a.page, "paimpol-communes");
  // Le chantier est dans SON département : le code postal de l'entreprise (la zone suit le chantier).
  await lieu.fill(`${dep}000`);
  await lieu.blur();
  await feuille.getByRole("button", { name: "Ajouter au groupé" }).click();
  await expect(feuille).toHaveCount(0);
  await expect(a.page.getByRole("status").filter({ hasText: /Ajouté au groupé du / }).first()).toBeVisible();
  // « Ma part » : la ligne et sa quantité.
  await expect(a.page.getByRole("group", { name: "Ma part" }).getByLabel("Quantité (ardoises)").first()).toHaveValue(/^7\s000$/);
  const mes = await apiJson<{ aFaire: { id: string }[]; enCours: { id: string }[] }>(a.page, "GET", "/v1/ag/besoins");
  const idBesoin = [...mes.body.aFaire, ...mes.body.enCours][0]!.id;
  const besoin = await apiJson<{ quantite: { valeur: number }; lieu: string; reception: string; achat: { zone: { code: string } } }>(a.page, "GET", `/v1/ag/besoins/${idBesoin}`);
  expect(besoin.status).toBe(200);
  expect(besoin.body).toMatchObject({ quantite: { valeur: 7000 }, reception: "livraison", achat: { zone: { code: dep } } });
  expect(besoin.body.lieu).toContain(`${dep}000`);

  // PAS ASSEZ DE COUVREURS : seul à la date, sa part est gardée pour l'envoi suivant, jamais perdue en silence ; une
  // phrase sur la ligne et « Envoyer ma part à mes négoces ».
  const liste = (await (await g.page.request.get("/v1/admin/ag/sessions")).json()) as { sessions: { id: string; famille: string; statut: string }[] };
  const saSession = liste.sessions.find((x) => JSON.stringify(x).includes(nomFamille) && x.statut === "ouverte")!;
  expect((await g.page.request.post(`/v1/admin/ag/sessions/${saSession.id}/cloture`)).status()).toBe(200);
  await a.page.goto("/achats-groupes");
  const ligne = a.page.getByTestId("ligne-ma-part").filter({ hasText: "Ardoise 40 × 25" });
  await expect(ligne.getByText(/^Pas assez de couvreurs cette fois : ta part est gardée pour l'envoi du /)).toBeVisible();
  await expect(ligne.getByRole("button", { name: "Envoyer ma part à mes négoces" })).toBeVisible();
  await capture(a.page, "pas-assez");
  await Promise.all([a.ctx.close(), g.ctx.close()]);
});

test("« Tu t'apprêtes à valider » (Greg, 18 décembre 2026) : la ligne, l'équivalent, la quantité inhabituelle à cocher, le code SMS dans la même feuille", async ({ browser }) => {
  test.setTimeout(120_000);
  const g = await admin(browser);
  const a = await artisan(browser, "Yann");
  const { dep } = zone();
  const famille = (await (await g.page.request.post("/v1/admin/ag/sessions/familles", { data: { metier: "roofing", nom: `Ardoises 30 · ${unique()}`, departements: [dep], rythmeJours: 15, minimumArtisans: 3 } })).json()) as { id: string };
  expect((await g.page.request.post(`/v1/admin/ag/sessions/familles/${famille.id}/references`, { data: { type: "ardoise", attributs: { format: "30x20", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" } })).status()).toBe(201);
  expect((await g.page.request.patch(`/v1/admin/ag/sessions/familles/${famille.id}`, { data: { actif: true } })).status()).toBe(200);
  expect((await apiJson(a.page, "PATCH", "/v1/company/profile", { address: zone().adresse, siret: "73282932000074", phone: "06 12 34 56 78", email: null })).status).toBe(200);
  // Le code SMS allumé pour ce parcours seulement (aucun SMS ne part : code fixe 123456).
  expect((await g.page.request.post("/v1/internal/test/code-sms", { headers: SECRET, data: { actif: true } })).status()).toBe(200);
  try {
    await a.page.goto("/achats-groupes/nouveau?type=ardoise&format=30x20&origine=espagne&qualite=1&epaisseur=5");
    const ajout = a.page.getByRole("dialog", { name: "Ajouter au groupé" });
    const combien = ajout.getByLabel(/^Combien de /);
    await combien.fill("200000");
    // La feuille se valide ici à la main : on retire la validation automatique des autres parcours.
    await a.page.removeLocatorHandler(a.page.getByRole("dialog", { name: "Tu t'apprêtes à valider" }));
    // La première fois (portable pas encore validé) et pour une quantité inhabituelle : « Tu t'apprêtes à valider ».
    await ajout.getByRole("button", { name: "Ajouter au groupé" }).click();
    const feuille = a.page.getByRole("dialog", { name: "Tu t'apprêtes à valider" });
    await expect(feuille).toBeVisible();
    await expect(feuille.getByText(/≈ 3\s480 à 4\s740 m² de toiture/)).toBeVisible();
    await expect(feuille.getByText("Vérifie bien tes quantités avant de valider.")).toBeVisible();
    await expect(feuille.getByText("Quantité inhabituelle : c'est bien ça ?")).toBeVisible();
    await expect(feuille.getByText(/Code reçu par SMS au 06 •• •• •• 78/)).toBeVisible();
    await expect(feuille.getByText(/Site de test : aucun SMS n'est envoyé, le code est 123456/)).toBeVisible();
    const valider = feuille.getByRole("button", { name: "Valider", exact: true });
    await feuille.getByLabel(/^Code reçu par SMS/).fill("123456");
    // La case pas encore cochée : « Valider » reste inactif.
    await expect(valider).toBeDisabled();
    await capture(a.page, "validation-inhabituelle");
    // Toucher la ligne pour corriger : la feuille se ferme, le champ s'ouvre, sélectionné.
    await feuille.getByRole("button", { name: /^Corriger : / }).click();
    await expect(feuille).toHaveCount(0);
    await expect(combien).toBeFocused();
    await combien.fill("2500");
    await ajout.getByRole("button", { name: "Ajouter au groupé" }).click();
    await expect(feuille).toBeVisible();
    await expect(feuille.getByText("Quantité inhabituelle : c'est bien ça ?")).toHaveCount(0);
    // Un mauvais code : le serveur le dit, rien n'est publié.
    await feuille.getByLabel(/^Code reçu par SMS/).fill("000000");
    await valider.click();
    await expect(feuille.getByRole("alert")).toContainText("Ce n'est pas le bon code. Encore 4 essais.");
    await feuille.getByLabel(/^Code reçu par SMS/).fill("123456");
    await capture(a.page, "validation-code");
    await valider.click();
    await expect(feuille).toHaveCount(0);
    await expect(a.page.getByRole("status").filter({ hasText: /Ajouté au groupé du / }).first()).toBeVisible();
    // RÈGLE CHANGÉE (27 décembre 2026) : le portable validé vaut 30 jours ; la feuille ne redemande plus le code.
    const apercu = await apiJson<{ sms: { actif: boolean } }>(a.page, "POST", "/v1/ag/validation/apercu", { besoins: [{ ...ARDOISE(1000), attributs: { format: "30x20", origine: "espagne", qualite: "1", epaisseur: "5" } }] });
    expect(apercu.body.sms.actif).toBe(false);
  } finally {
    await g.page.request.post("/v1/internal/test/code-sms", { headers: SECRET, data: { actif: false } });
    await Promise.all([a.ctx.close(), g.ctx.close()]);
  }
});

/**
 * GREG, 26 DÉCEMBRE 2026 : seul dans sa session, l'artisan peut envoyer sa part à ses négoces ; à trois, sans offre complète,
 * il lit quand même la réponse de SON négoce, marquée « partielle ». Un département à lui par appareil.
 */
test("moins de 3 artisans : envoyer sa part seul ; aucune offre complète : la réponse de mon négoce, « partielle »", async ({ browser }) => {
  test.setTimeout(240_000);
  const { dep, adresse } = { "iphone-se": { dep: "15", adresse: "1 rue des Carmes, 15000 Aurillac" }, android: { dep: "46", adresse: "3 boulevard Gambetta, 46000 Cahors" } }[test.info().project.name] ?? { dep: "12", adresse: "5 place d'Armes, 12000 Rodez" };
  const besoin = (quantite: number) => ({ ...ARDOISE(quantite), lieu: adresse });
  const g = await admin(browser);
  const f = (await (await g.page.request.post("/v1/admin/ag/sessions/familles", { data: { metier: "roofing", nom: `Ardoise ${dep}`, departements: [dep], rythmeJours: 15, minimumArtisans: 3 } })).json()) as { id: string };
  const ref = (await (await g.page.request.post(`/v1/admin/ag/sessions/familles/${f.id}/references`, { data: { type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1" }, uniteComparaison: "mille" } })).json()) as { id: string };
  expect((await g.page.request.patch(`/v1/admin/ag/sessions/familles/${f.id}`, { data: { actif: true } })).status()).toBe(200);
  const cloturer = async () => {
    const sessions = (await (await g.page.request.get("/v1/admin/ag/sessions")).json()) as { sessions: { id: string; famille: string; statut: string }[] };
    const s = sessions.sessions.find((x) => x.famille === `Ardoise ${dep}` && x.statut === "ouverte")!;
    return { id: s.id, etat: ((await (await g.page.request.post(`/v1/admin/ag/sessions/${s.id}/cloture`)).json()) as { etat: string }).etat };
  };
  const a = await artisan(browser, "Denis", adresse);
  const ba = (await apiJson<{ besoins: { id: string }[] }>(a.page, "POST", "/v1/ag/besoins", { besoins: [besoin(4800)], confirmation: true, cleIdempotence: `seul-a-${unique()}` })).body.besoins[0]!;
  expect((await cloturer()).etat).toBe("reportee");
  await a.page.goto("/achats-groupes");
  await expect(a.page.getByTestId("ligne-ma-part").getByText(/^Pas assez de couvreurs cette fois : ta part est gardée pour l'envoi du /)).toBeVisible();
  await capture(a.page, "pas-assez-envoyer-seul");
  await a.page.getByRole("button", { name: "Envoyer ma part à mes négoces" }).click();
  await expect(a.page).toHaveURL(/\/chantiers\/[0-9a-f-]+/);
  // L'étape « Suggestions » d'une nouvelle liste : rien de coché, puis la liste avec sa part.
  await expect(a.page.getByRole("dialog", { name: "Conversation du chantier" }).or(a.page.getByRole("region", { name: "Liste des fournitures" })).first()).toBeVisible({ timeout: 30_000 });
  if (await a.page.getByRole("dialog", { name: "Conversation du chantier" }).isVisible()) await jusquALaListe(a.page);
  await expect(a.page.getByRole("region", { name: "Liste des fournitures" }).getByText(/Ardoise/).first()).toBeVisible();

  // Deux autres artisans rejoignent la session suivante ; le négoce de Denis répond sans chiffrer la livraison.
  for (const prenom of ["Elsa", "Farid"]) {
    const x = await artisan(browser, prenom, adresse);
    expect((await apiJson(x.page, "POST", "/v1/ag/besoins", { besoins: [besoin(1000)], confirmation: true, cleIdempotence: `trois-${unique()}` })).status).toBe(201);
    await x.ctx.close();
  }
  const emailNegoce = `partiel-${unique()}@negoce-exemple.test`;
  const n = (await apiJson<{ id: string }>(a.page, "POST", "/v1/suppliers", { name: "Négoce des Causses", email: emailNegoce, specialites: [] })).body;
  expect((await apiJson(a.page, "PUT", `/v1/ag/besoins/${ba.id}/invitations`, { supplierIds: [n.id] })).status).toBe(200);
  const s = await cloturer();
  expect(s.etat).toBe("consultation");
  const mails = (await (await g.page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(emailNegoce)}`, { headers: SECRET })).json()) as { emails: { text: string }[] };
  const jeton = /\/negoce\/session\/([A-Za-z0-9_-]+)/.exec(mails.emails[0]!.text)![1]!;
  const offre = {
    siret: "12345678900011",
    lignes: [{ referenceId: ref.id, prixUnitaireHt: 900, conditionnement: "Palette", disponibilite: "stock", delaiJours: null }],
    livraison: { fraisParLivraisonHt: null, francoAPartirDeHt: null, retraitPossible: true, conditions: "" },
    validiteJusquau: jourDans(45), totalHt: null, applicableIndividuellement: true, confirmeConforme: true,
  };
  expect((await g.page.request.post(`/v1/negoce-session/${jeton}`, { multipart: { offre: JSON.stringify(offre), pdf: { name: "devis.pdf", mimeType: "application/pdf", buffer: PDF } } })).status()).toBe(200);
  expect((await g.page.request.post(`/v1/admin/ag/sessions/${s.id}/fin-du-delai`)).status()).toBe(200);
  expect((await g.page.request.post(`/v1/admin/ag/sessions/${s.id}/validation`, { data: { offreId: null } })).status()).toBe(200);
  await a.page.goto(`/achats-groupes/besoins/${ba.id}`);
  // « Tes prix » : la réponse de SON négoce, dite partielle ; elle se commande quand même.
  const reponses = a.page.getByTestId("ecran-prix").getByTestId("offre-negoce");
  await expect(reponses.getByText("Négoce des Causses")).toBeVisible();
  await expect(reponses.getByText(/^Réponse partielle\. Livraison à voir avec lui\.$/)).toBeVisible();
  // Greg, 27 décembre 2026 (« avertir sans imposer ») : une réponse partielle se commande quand même.
  await expect(reponses.getByRole("button", { name: "Commander", exact: true })).toBeVisible();
  await expect(a.page.getByText("Il manque des prix : vois avec ce négoce avant de commander.")).toHaveCount(0);
  await capture(a.page, "reponse-partielle");
  await Promise.all([a.ctx.close(), g.ctx.close()]);
});
