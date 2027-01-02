import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirmerEmail } from "../e2e/confirmer-email";
import { jusquALaListe } from "../e2e/discussion";

/**
 * ACHATS GROUPÉS, VERSION FINALE (Greg, 27 décembre 2026 : « J'ajoute mon ardoise ou mon bois, on s'occupe du reste, je
 * reçois mes prix. »). Les quatre parcours, à l'écran :
 *  1. trois couvreurs d'un département ouvert : la question de fin du quantitatif (UN toucher), l'interrupteur « Aussi en
 *     groupé », l'onglet (carte « Groupé … », « Ma part », « Le groupe »), l'ajout direct en trois choix, l'envoi, puis
 *     « Tes prix » en un seul écran avec « Commander » ;
 *  2. deux couvreurs : « Il manque 1 couvreur », « Inviter un collègue », puis « Envoyer ma part à mes négoces » ;
 *  3. un couvreur d'un département pas encore ouvert : « Groupé bientôt dans … », « Me prévenir à l'ouverture » ;
 *  4. un couvreur avec un chantier dans un autre département : la zone suit le chantier, sans rien choisir.
 * Jamais « session » ni « clôture » à l'écran. Un département par appareil et par parcours, jamais utilisé ailleurs.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.AG_CAPTURES ?? "test-results/ag-v1";
const SECRET = { authorization: "Bearer e2e-secret-de-la-tache" };
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n");
type Lieu = { dep: string; nom: string; adresse: string; cp: string };
const lieu = (dep: string, nom: string, ville: string): Lieu => ({ dep, nom, adresse: `3 rue du Port, ${dep}000 ${ville}`, cp: `${dep}000` });
const PAR_APPAREIL: Record<string, { trois: Lieu; deux: Lieu; chez: Lieu; ailleurs: Lieu }> = {
  "iphone-se": { trois: lieu("53", "Mayenne", "Laval"), deux: lieu("08", "Ardennes", "Charleville-Mézières"), chez: lieu("54", "Meurthe-et-Moselle", "Nancy"), ailleurs: lieu("70", "Haute-Saône", "Vesoul") },
  android: { trois: lieu("44", "Loire-Atlantique", "Nantes"), deux: lieu("10", "Aube", "Troyes"), chez: lieu("55", "Meuse", "Bar-le-Duc"), ailleurs: lieu("71", "Saône-et-Loire", "Mâcon") },
  ordinateur: { trois: lieu("85", "Vendée", "La Roche-sur-Yon"), deux: lieu("39", "Jura", "Lons-le-Saunier"), chez: lieu("57", "Moselle", "Metz"), ailleurs: lieu("73", "Savoie", "Chambéry") },
  safari: { trois: lieu("88", "Vosges", "Épinal"), deux: lieu("52", "Haute-Marne", "Chaumont"), chez: lieu("67", "Bas-Rhin", "Strasbourg"), ailleurs: lieu("74", "Haute-Savoie", "Annecy") },
};
const ici = () => PAR_APPAREIL[test.info().project.name] ?? PAR_APPAREIL["iphone-se"]!;
/** Un département jamais ouvert par aucun parcours : la Manche. */
const FERME = lieu("50", "Manche", "Saint-Lô");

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
  await page.waitForTimeout(200);
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(deborde, `débordement horizontal sur « ${nom} »`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${CAPTURES}/${test.info().project.name}/final-${nom}.png`, fullPage: true });
}

/** Jamais « session » ni « clôture » dans ce que lit l'artisan. */
async function sansJargon(page: Page) {
  const texte = await page.locator("main").first().innerText();
  expect(texte).not.toMatch(/session|cl[oô]tur/i);
}

async function artisan(browser: Browser, prenom: string, l: Lieu, ouvrir = true) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  // « Mobiiz sur ton écran d'accueil » se propose après le premier ajout : « Plus tard ».
  const installer = page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  await page.addLocatorHandler(installer, async () => {
    await installer.getByRole("button", { name: "Plus tard" }).first().click();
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
  expect((await apiJson(page, "PATCH", "/v1/company/profile", { address: l.adresse, siret: "73282932000074", phone: null, email: null })).status).toBe(200);
  if (ouvrir) expect((await page.request.post("/v1/internal/test/ouverture-groupe", { data: { departement: l.dep, ouvert: true }, headers: SECRET })).status()).toBe(200);
  expect((await apiJson(page, "POST", "/v1/groupe/siret")).status).toBe(200);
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
  return { ctx, page };
}

/** Le catalogue du lancement dans ces départements : « Ardoise » (32 × 22) et « Bois » (liteaux 27 × 40). */
async function catalogue(g: { page: Page }, departements: string[]) {
  const ids: string[] = [];
  for (const [nom, type, attributs, uniteComparaison] of [["Ardoise", "ardoise", { format: "32x22", origine: "espagne", qualite: "1" }, "mille"], ["Bois", "liteau", { format: "27x40" }, "m"]] as const) {
    const f = (await (await g.page.request.post("/v1/admin/ag/sessions/familles", { data: { metier: "roofing", nom, departements, rythmeJours: 15, minimumArtisans: 3 } })).json()) as { id: string };
    expect((await g.page.request.post(`/v1/admin/ag/sessions/familles/${f.id}/references`, { data: { type, attributs, uniteComparaison } })).status()).toBe(201);
    expect((await g.page.request.patch(`/v1/admin/ag/sessions/familles/${f.id}`, { data: { actif: true } })).status()).toBe(200);
    ids.push(f.id);
  }
  return ids;
}

/** Une liste tapée (ardoise du catalogue, liteaux, et des crochets que le groupé ne prend pas), ouverte sur son chantier. */
async function ouvrirListe(page: Page, nom?: string) {
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    lignes: [
      { libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "2400", unite: "pièces" },
      { libelle: "Liteau sapin traité 27x40", quantite: "120", unite: "m" },
      { libelle: "Crochets inox 100 mm", quantite: "3", unite: "boîtes" },
    ],
  });
  expect(q.status).toBe(201);
  let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
    const question = courant.questions[0]!;
    courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  if (nom) expect((await apiJson(page, "PATCH", `/v1/projects/${q.body.projetId}`, { name: nom })).status).toBe(200);
  await page.goto(`/chantiers/${q.body.projetId}`);
  const suggestions = page.getByRole("dialog", { name: "Conversation du chantier" });
  await expect(suggestions.or(page.getByRole("button", { name: "Demander les prix à mes négoces" })).first()).toBeVisible();
  if (await suggestions.isVisible()) await jusquALaListe(page);
  await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
  return q.body;
}

const ARDOISE = (quantite: number, l: Lieu) => ({ type: "ardoise", attributs: { format: "32x22", origine: "espagne", qualite: "1", epaisseur: "5" }, quantite, unite: "piece", reception: "livraison", lieu: l.cp, dateBesoin: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
const carte = (page: Page, nom: string) => page.getByRole("region", { name: `Groupé ${nom}` });

test("1. trois couvreurs : la question de fin en UN toucher, l'interrupteur, l'onglet, l'ajout direct en trois choix, l'envoi, « Tes prix » et « Commander »", async ({ browser }) => {
  test.setTimeout(360_000);
  const l = ici().trois;
  const g = await admin(browser);
  await catalogue(g, [l.dep]);
  const a = await artisan(browser, "Alain", l);
  const emailNegoce = `devis-${unique()}@negoce-exemple.test`;
  expect((await apiJson(a.page, "POST", "/v1/suppliers", { name: "Négoce de l'Ouest", email: emailNegoce, specialites: [] })).status).toBe(201);

  // L'ONGLET, sans rien : la carte dit déjà la date, « Ma part » invite à ajouter ; la ligne des zones, discrète.
  await a.page.goto("/achats-groupes");
  const c = carte(a.page, l.nom);
  await expect(c.getByTestId("envoi")).toHaveText(/^\d{1,2} \p{L}+$/u);
  await expect(c.getByTestId("rebours")).toHaveText(/^(aujourd'hui|demain|dans \d+ jours)$/);
  await expect(c.getByTestId("participants")).toContainText("Sois le premier couvreur");
  await expect(c.getByRole("group", { name: "Ma part" }).getByText(/Rien pour l'instant/)).toBeVisible();
  await expect(a.page.getByTestId("ligne-zones")).toContainText(/^Ouvert : /); // « Bientôt : … » suit quand il reste un département de la liste encore fermé (d'autres parcours en ouvrent).
  await sansJargon(a.page);
  await capture(a.page, "01-onglet-vide");

  // (a) LA QUESTION DE FIN DU QUANTITATIF : « Oui », et c'est fait. Un toucher.
  const q = await ouvrirListe(a.page);
  const question = a.page.locator('[data-question-groupe="ouverte"]');
  await expect(question.getByText(/^Tu veux mettre ton ardoise et ton bois en groupé \? Prochain envoi le \d{1,2} \p{L}+\.$/u)).toBeVisible();
  await capture(a.page, "02-question-de-fin");
  await question.getByRole("button", { name: "Oui", exact: true }).click();
  await expect(a.page.locator('[data-question-groupe="fait"]')).toContainText(/Ajouté au groupé du \d{1,2} \p{L}+\./u);
  await expect.poll(async () => (await apiJson<{ enCours: unknown[] }>(a.page, "GET", "/v1/ag/besoins")).body.enCours.length).toBe(2);
  // Le négoce du carnet est consulté d'office (« on s'occupe du reste »).
  const besoins = (await apiJson<{ enCours: { id: string; nom: string; session: { invitations: { nom: string }[] } }[] }>(a.page, "GET", "/v1/ag/besoins")).body.enCours;
  expect(besoins[0]!.session.invitations.map((i) => i.nom)).toEqual(["Négoce de l'Ouest"]);

  // (b) L'INTERRUPTEUR « Aussi en groupé » sur chaque ligne ardoise ou bois, jamais sur les crochets : un toucher retire,
  // un toucher remet, la phrase le confirme.
  const interrupteurs = a.page.getByRole("switch", { name: /^Aussi en groupé/ });
  await expect(interrupteurs).toHaveCount(2);
  await expect(interrupteurs.first()).toBeChecked();
  await expect(a.page.getByRole("link", { name: "Dispo en groupé" })).toHaveCount(0);
  await capture(a.page, "03-interrupteur");
  const ligneLiteau = a.page.getByRole("listitem").filter({ has: a.page.getByRole("button", { name: /^Modifier : Liteau/ }) });
  await ligneLiteau.getByRole("switch").click();
  await expect(ligneLiteau.getByText("Retiré du groupé.")).toBeVisible();
  await expect(ligneLiteau.getByRole("switch")).not.toBeChecked();
  await ligneLiteau.getByRole("switch").click();
  await expect(ligneLiteau.getByText(/^Ajouté au groupé du \d{1,2} \p{L}+\.$/u)).toBeVisible();
  await expect(ligneLiteau.getByRole("switch")).toBeChecked();
  expect(q.projetId).toBeTruthy();

  // L'ONGLET : « Ma part » (deux lignes, modifiables et retirables sur place), « Le groupe » sans total sous 3.
  await a.page.goto("/achats-groupes");
  const part = c.getByRole("group", { name: "Ma part" });
  await expect(part.getByTestId("ligne-ma-part")).toHaveCount(2);
  await expect(c.getByTestId("participants")).toContainText("1 couvreur participe · Il manque 2 couvreurs");
  await expect(c.getByRole("link", { name: "Inviter un collègue" }).or(c.getByRole("button", { name: "Inviter un collègue" })).first()).toBeVisible();
  await expect(c.getByRole("group", { name: "Le groupe" }).getByText("total affiché à partir de 3 couvreurs").first()).toBeVisible();
  await expect(c.getByText("Les autres participants restent anonymes.")).toBeVisible();
  // AVANT L'ENVOI (Greg, 27 décembre 2026) : la liste de SES négoces qui seront consultés, sur sa part, avec « Changer » ;
  // et chaque part dit de quel chantier elle vient (« Chantier de … »).
  const consultes = part.getByTestId("negoces-consultes").first();
  await expect(consultes.getByText(/^Tes négoces consultés le /)).toBeVisible();
  await expect(consultes.getByRole("listitem")).toHaveText(["Négoce de l'Ouest"]);
  await expect(consultes.getByRole("link", { name: "Changer" })).toBeVisible();
  await expect(part.getByTestId("chantier-de-la-part").first()).toHaveText(/^Chantiers? (de |d'|du |des )/);
  // Modifier sa part : « + » sur l'ardoise, enregistré tout seul.
  const ligneArdoise = part.getByTestId("ligne-ma-part").filter({ hasText: "Ardoise 32 × 22" });
  await ligneArdoise.getByRole("button", { name: "Ajouter 100" }).click();
  await expect(ligneArdoise.getByText(/^Enregistré : 2 500 ardoises\.$/)).toBeVisible();
  // Retirer le bois : la poubelle, puis « Oui, retirer ».
  const ligneBois = part.getByTestId("ligne-ma-part").filter({ hasText: /Liteau/ });
  await ligneBois.getByRole("button", { name: /^Retirer / }).click();
  await ligneBois.getByRole("button", { name: "Oui, retirer" }).click();
  await expect(a.page.getByRole("status").filter({ hasText: "Retiré du groupé." })).toBeVisible();
  await expect(part.getByTestId("ligne-ma-part")).toHaveCount(1);

  // (c) L'AJOUT DIRECT, EN TROIS CHOIX : Ardoise ou Bois, quel produit, combien.
  await part.getByRole("button", { name: "Ajouter au groupé" }).click();
  const feuille = a.page.getByRole("dialog", { name: "Ajouter au groupé" });
  await expect(feuille.getByRole("heading", { name: "Tu ajoutes quoi ?" })).toBeVisible();
  await expect(feuille.getByRole("list", { name: "Familles" }).getByRole("button")).toHaveCount(2);
  await capture(a.page, "04-ajout-direct-1-famille");
  await feuille.getByRole("button", { name: /^Bois/ }).click();
  // Une seule référence de bois au catalogue : « Combien ? » arrive tout de suite.
  await expect(feuille.getByRole("heading", { name: "Combien ?" })).toBeVisible();
  await feuille.getByLabel(/^Combien de /).fill("240");
  await expect(feuille.getByText(/^Livraison :/)).toBeVisible();
  await capture(a.page, "05-ajout-direct-3-combien");
  await feuille.getByRole("button", { name: "Ajouter au groupé" }).click();
  await expect(a.page.getByRole("status").filter({ hasText: /Ajouté au groupé du \d{1,2} \p{L}+\./u }).first()).toBeVisible();
  await expect(part.getByTestId("ligne-ma-part")).toHaveCount(2);

  // B et C rejoignent : 3 couvreurs, le total arrondi du groupe, jamais un nom ni la quantité d'un autre.
  const b = await artisan(browser, "Bruno", l);
  const cc = await artisan(browser, "Carole", l);
  expect((await apiJson(b.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(4800, l)], confirmation: true, cleIdempotence: `fin-b-${unique()}` })).status).toBe(201);
  expect((await apiJson(cc.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(5150, l)], confirmation: true, cleIdempotence: `fin-c-${unique()}` })).status).toBe(201);
  await cc.ctx.close();
  await a.page.reload();
  await expect(c.getByTestId("participants")).toHaveText("3 couvreurs participent");
  // Le minimum se compte par famille : l'ardoise part, le bois attend encore, et la ligne le dit.
  await expect(c.getByTestId("manque-ligne")).toHaveText("Bois : il manque 2 couvreurs.");
  await expect(c.getByRole("group", { name: "Le groupe" }).getByText(/^environ 12 000 ardoises$/)).toBeVisible();
  const lu = await c.innerText();
  expect(lu).not.toMatch(/4 800|5 150|Bruno|Carole/);
  await sansJargon(a.page);
  await capture(a.page, "06-onglet-ma-part-le-groupe");

  // L'ENVOI (geste d'essai de l'admin) : la carte passe à « Envoyé ».
  const sessions = (await (await g.page.request.get("/v1/admin/ag/sessions")).json()) as { sessions: { id: string; famille: string; departement: string; statut: string }[] };
  const sArdoise = sessions.sessions.find((s) => s.departement === l.dep && s.famille === "Ardoise" && s.statut === "ouverte")!;
  expect(((await (await g.page.request.post(`/v1/admin/ag/sessions/${sArdoise.id}/cloture`)).json()) as { etat: string }).etat).toBe("consultation");
  await a.page.reload();
  await expect(carte(a.page, l.nom).filter({ hasText: "Envoyé aux négoces" }).getByRole("list", { name: "Étapes du groupé" }).locator('[aria-current="step"]')).toHaveText("Envoyé");
  await capture(a.page, "07-onglet-envoye");

  // LE NÉGOCE CHIFFRE (son lien, sans compte), l'admin valide : « Prix reçus ».
  const mails = (await (await a.page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(emailNegoce)}`, { headers: SECRET })).json()) as { emails: { text: string }[] };
  const jeton = /\/negoce\/session\/([A-Za-z0-9_-]+)/.exec(mails.emails.at(-1)!.text)![1]!;
  const page = (await (await a.page.request.get(`/v1/negoce-session/${jeton}`)).json()) as { references: { referenceId: string }[]; livraisons: { codesPostaux: { codePostal: string }[] } };
  const offreNegoce = {
    siret: "12345678900011",
    lignes: page.references.map((r) => ({ referenceId: r.referenceId, prixUnitaireHt: 900, conditionnement: "Palette", disponibilite: "stock", delaiJours: null })),
    livraison: { fraisParLivraisonHt: 50, fraisParCodePostal: Object.fromEntries(page.livraisons.codesPostaux.map((c) => [c.codePostal, 50])), villeDepot: "Lannion", francoAPartirDeHt: null, retraitPossible: true, conditions: "" },
    validiteJusquau: new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10), totalHt: 11_205, applicableIndividuellement: true, confirmeConforme: true,
  };
  const depot = await g.page.request.post(`/v1/negoce-session/${jeton}`, { multipart: { offre: JSON.stringify(offreNegoce), pdf: { name: "devis.pdf", mimeType: "application/pdf", buffer: PDF } } });
  expect(depot.status(), `dépôt de l'offre : ${await depot.text()}`).toBe(200);
  expect((await g.page.request.post(`/v1/admin/ag/sessions/${sArdoise.id}/fin-du-delai`)).status()).toBe(200);
  const detail = (await (await g.page.request.get(`/v1/admin/ag/sessions/${sArdoise.id}`)).json()) as { proposee: string | null };
  expect(detail.proposee, JSON.stringify(detail).slice(0, 2500)).toBeTruthy();
  expect((await g.page.request.post(`/v1/admin/ag/sessions/${sArdoise.id}/validation`, { data: { offreId: detail.proposee } })).status()).toBe(200);

  // « TES PRIX » : un seul écran. La meilleure offre du groupe en avant, « Les autres prix restent confidentiels »,
  // « Commander » sur chaque offre.
  await a.page.goto("/achats-groupes");
  const prix = carte(a.page, l.nom).filter({ hasText: "Prix reçus" });
  await prix.getByRole("link", { name: /Voir mes prix/ }).click();
  const ecran = a.page.getByTestId("ecran-prix");
  await expect(ecran.getByRole("heading", { name: "Tes prix" })).toBeVisible();
  const offre = ecran.getByTestId("offre-groupe");
  await expect(offre.getByText("Meilleur prix du groupe")).toBeVisible();
  await expect(offre.getByText("Négoce de l'Ouest")).toBeVisible();
  await expect(ecran.getByText("Les autres prix restent confidentiels.")).toBeVisible();
  await expect(ecran.getByRole("button", { name: "Commander", exact: true })).toHaveCount(1);
  await sansJargon(a.page);
  await capture(a.page, "08-tes-prix");
  await offre.getByRole("button", { name: "Commander", exact: true }).click();
  // « COMMANDER », COMME POUR UN DEVIS (Greg, 27 décembre 2026) : la même confirmation (le négoce, le total, la date de
  // livraison souhaitée, « Confirmer la commande » / « Annuler »), puis le bon de commande part au négoce par e-mail.
  // RÈGLE CHANGÉE : avant, « Rien n'est commandé ici : tu appelles le négoce » et « J'ai commandé chez le négoce ».
  await expect(a.page.getByText(/tu appelles le négoce/)).toHaveCount(0);
  const commander = a.page.getByRole("dialog", { name: "Confirmer la commande" });
  await expect(commander.getByText("Tu commandes chez Négoce de l'Ouest.")).toBeVisible();
  await expect(commander.getByRole("button", { name: "J'ai commandé chez le négoce" })).toHaveCount(0);
  await expect(commander.getByRole("button", { name: "Confirmer la commande" })).toBeDisabled();
  // « Annuler » ramène aux prix, rien n'est parti.
  await commander.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(commander).toBeHidden();
  await offre.getByRole("button", { name: "Commander", exact: true }).click();
  const dans10j = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await commander.getByLabel("Date de livraison souhaitée").fill(dans10j);
  await expect(commander.getByText(/Le bon de commande part tout de suite par e-mail à Négoce de l'Ouest, avec ce mot : « C'est OK pour moi, livraison souhaitée le /)).toBeVisible();
  await capture(a.page, "09-commander");
  await commander.getByRole("button", { name: "Confirmer la commande" }).click();
  const fait = ecran.getByRole("status", { name: "Commandé" });
  await expect(fait).toContainText("Commandé chez Négoce de l'Ouest.");
  await expect(fait).toContainText("Bon de commande envoyé le");
  await expect(fait).toContainText("Livraison souhaitée le");
  await expect(ecran.getByRole("button", { name: "Commander", exact: true })).toHaveCount(0);
  // Le bon de commande est vraiment parti chez le négoce (boîte de test), avec son PDF ; jamais de slogan.
  const bons = (await (await a.page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(emailNegoce)}`, { headers: SECRET })).json()) as { emails: { subject: string; text: string }[] };
  const bon = bons.emails.find((m) => /^Bon de commande de /.test(m.subject));
  expect(bon?.text).toMatch(/C'est OK pour moi, livraison souhaitée le /);
  expect(bon?.text ?? "").not.toMatch(/plus on est/i);
  await capture(a.page, "10-commande");
  await a.ctx.close();
  await b.ctx.close();
  await g.ctx.close();
});

test("2. deux couvreurs : « Il manque 1 couvreur », « Inviter un collègue » ; à la date, la part est gardée et « Envoyer ma part à mes négoces »", async ({ browser }) => {
  test.setTimeout(240_000);
  const l = ici().deux;
  const g = await admin(browser);
  await catalogue(g, [l.dep]);
  const a = await artisan(browser, "Denis", l);
  const b = await artisan(browser, "Erwan", l);
  expect((await apiJson(a.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(2400, l)], confirmation: true, cleIdempotence: `deux-a-${unique()}` })).status).toBe(201);
  expect((await apiJson(b.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(1800, l)], confirmation: true, cleIdempotence: `deux-b-${unique()}` })).status).toBe(201);
  await b.ctx.close();
  await a.page.goto("/achats-groupes");
  const c = carte(a.page, l.nom);
  await expect(c.getByTestId("participants")).toContainText("2 couvreurs participent · Il manque 1 couvreur");
  await expect(c.getByRole("link", { name: "Inviter un collègue" }).or(c.getByRole("button", { name: "Inviter un collègue" })).first()).toBeVisible();
  await capture(a.page, "10-il-manque-1-couvreur");
  // La date arrive (geste d'essai) : pas assez de couvreurs, la part est gardée pour l'envoi suivant.
  const sessions = (await (await g.page.request.get("/v1/admin/ag/sessions")).json()) as { sessions: { id: string; famille: string; departement: string; statut: string }[] };
  const s = sessions.sessions.find((x) => x.departement === l.dep && x.famille === "Ardoise" && x.statut === "ouverte")!;
  expect(((await (await g.page.request.post(`/v1/admin/ag/sessions/${s.id}/cloture`)).json()) as { etat: string }).etat).toBe("reportee");
  await a.page.reload();
  const ligne = carte(a.page, l.nom).getByTestId("ligne-ma-part");
  await expect(ligne.getByText(/^Pas assez de couvreurs cette fois : ta part est gardée pour l'envoi du \d{1,2} \p{L}+\.$/u)).toBeVisible();
  await sansJargon(a.page);
  await capture(a.page, "11-pas-assez-envoyer-ma-part");
  await ligne.getByRole("button", { name: "Envoyer ma part à mes négoces" }).click();
  // Sa part devient une liste, prête à partir chez ses négoces.
  await expect(a.page).toHaveURL(/\/chantiers\/[0-9a-f-]+$/);
  const suggestions = a.page.getByRole("dialog", { name: "Conversation du chantier" });
  await expect(suggestions.or(a.page.getByRole("button", { name: "Demander les prix à mes négoces" })).first()).toBeVisible();
  if (await suggestions.isVisible()) await jusquALaListe(a.page);
  await expect(a.page.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
  await a.ctx.close();
  await g.ctx.close();
});

test("3. département pas encore ouvert : « Groupé bientôt dans la Manche », « Me prévenir à l'ouverture » ; la liste le dit sur la ligne, sans question", async ({ browser }) => {
  test.setTimeout(180_000);
  const a = await artisan(browser, "Fanch", FERME, false);
  await a.page.goto("/achats-groupes");
  const bientot = a.page.getByTestId("groupe-bientot");
  await expect(bientot.getByRole("heading", { name: "Groupé bientôt dans la Manche" })).toBeVisible();
  await expect(a.page.getByTestId("carte-groupe")).toHaveCount(0);
  await expect(a.page.getByRole("button", { name: "Ajouter au groupé" })).toHaveCount(0);
  await capture(a.page, "12-bientot");
  await bientot.getByRole("button", { name: "Me prévenir à l'ouverture" }).click();
  await expect(bientot.getByText("C'est noté : on te prévient dès l'ouverture.")).toBeVisible();
  await sansJargon(a.page);
  // Sa liste : ni question de fin ni interrupteur ; l'étiquette nomme le département.
  await ouvrirListe(a.page);
  await expect(a.page.locator("[data-question-groupe]")).toHaveCount(0);
  await expect(a.page.getByRole("switch", { name: /^Aussi en groupé/ })).toHaveCount(0);
  await expect(a.page.getByText("Groupé bientôt dans la Manche").first()).toBeVisible();
  await capture(a.page, "13-bientot-sur-la-ligne");
  await a.ctx.close();
});

test("4. un chantier dans un autre département : la zone suit le chantier (fermé : « bientôt » et « Me prévenir » ; ouvert : il rejoint le groupé de ce département)", async ({ browser }) => {
  test.setTimeout(240_000);
  const { chez, ailleurs } = ici();
  const g = await admin(browser);
  await catalogue(g, [chez.dep, ailleurs.dep]);
  const a = await artisan(browser, "Gwen", chez);
  // Son chantier est ailleurs, dans un département pas encore ouvert.
  expect((await a.page.request.post("/v1/internal/test/ouverture-groupe", { data: { departement: ailleurs.dep, ouvert: false }, headers: SECRET })).status()).toBe(200);
  const ville = ailleurs.adresse.split(" ").slice(-1)[0]!;
  const q = await ouvrirListe(a.page, `Chantier ${ville} (${ailleurs.cp})`);
  await expect(a.page.locator("[data-question-groupe]")).toHaveCount(0);
  await expect(a.page.locator("[data-groupe-bientot]").first()).toContainText(/^Groupé bientôt dans /);
  await a.page.locator("[data-groupe-bientot]").first().getByRole("button", { name: "Me prévenir à l'ouverture" }).click();
  await expect(a.page.getByText("On te prévient à l'ouverture.").first()).toBeVisible();
  await capture(a.page, "14-chantier-ailleurs-bientot");
  // L'admin ouvre ce département : la même liste propose la question, et « Oui » ajoute au groupé de CE département.
  expect((await a.page.request.post("/v1/internal/test/ouverture-groupe", { data: { departement: ailleurs.dep, ouvert: true }, headers: SECRET })).status()).toBe(200);
  await a.page.goto(`/chantiers/${q.projetId}`);
  const question = a.page.locator('[data-question-groupe="ouverte"]');
  await question.getByRole("button", { name: "Oui", exact: true }).click();
  await expect(a.page.locator('[data-question-groupe="fait"]')).toBeVisible();
  // Un autre chantier, chez lui : deux cartes, une par département, sans rien choisir.
  expect((await apiJson(a.page, "POST", "/v1/ag/besoins", { besoins: [ARDOISE(1200, chez)], confirmation: true, cleIdempotence: `ailleurs-${unique()}` })).status).toBe(201);
  await a.page.goto("/achats-groupes");
  await expect(carte(a.page, ailleurs.nom).getByTestId("ligne-ma-part")).toHaveCount(2);
  await expect(carte(a.page, chez.nom).getByTestId("ligne-ma-part")).toHaveCount(1);
  await sansJargon(a.page);
  await capture(a.page, "15-deux-departements");
  await a.ctx.close();
  await g.ctx.close();
});

// G1 (recette artisan du 1er janvier 2027). RÈGLE CHANGÉE : avant, dans un département OUVERT où aucun article n'est encore
// proposé (les familles sont en pause au lancement), l'onglet ne montrait que « Ouvert : … · Bientôt : … » → une explication
// courte et deux actions, « Proposer un article » et « Inviter un collègue ».
test("5. département ouvert, aucun article encore proposé : jamais un écran vide (explication, « Proposer un article », « Inviter un collègue »)", async ({ browser }) => {
  test.setTimeout(120_000);
  // La Lozère : ouverte ici, jamais de catalogue activé par aucun parcours.
  const a = await artisan(browser, "Nolwenn", lieu("48", "Lozère", "Mende"));
  await a.page.goto("/achats-groupes");
  const vide = a.page.getByTestId("groupe-sans-article");
  await expect(vide.getByRole("heading", { name: "Le premier groupé arrive bientôt" })).toBeVisible();
  await expect(vide).toContainText("aucun article n'y est encore proposé");
  await expect(a.page.getByTestId("groupe-bientot")).toHaveCount(0);
  await expect(a.page.getByTestId("carte-groupe")).toHaveCount(0);
  await expect(vide.getByRole("link", { name: "Inviter un collègue" }).or(vide.getByRole("button", { name: "Inviter un collègue" })).first()).toBeVisible();
  await sansJargon(a.page);
  await capture(a.page, "15-ouvert-sans-article");
  // « Proposer un article » : grisé tant que rien n'est écrit, puis un merci.
  await expect(vide.getByRole("button", { name: "Proposer cet article" })).toBeDisabled();
  await vide.getByLabel("Proposer un article").fill("Ardoise 32 × 22");
  await vide.getByRole("button", { name: "Proposer cet article" }).click();
  await expect(vide.getByText("Merci pour ton retour ! On s'en sert pour choisir les prochains articles.")).toBeVisible();
  await a.ctx.close();
});
