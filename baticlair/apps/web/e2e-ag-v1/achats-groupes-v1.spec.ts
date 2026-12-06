import { expect, test, type Browser, type Page } from "@playwright/test";
import { ouvrirCatalogueDeTest } from "./catalogue-de-test";
import { confirmerEmail } from "../e2e/confirmer-email";

/**
 * ACHATS GROUPÉS V1 (Greg, 7 novembre 2026 : « La V5.2 est validée »). Les parcours réellement codés, sur iPhone SE,
 * Android et ordinateur, sans débordement horizontal : l'entrée directe par produit (ouvrir, puis une autre entreprise
 * rejoint), « Depuis un quantitatif » (classement par lot, correction d'une ligne, deux besoins confirmés), modifier et
 * retirer, la reconfirmation dans « À faire », l'offre complète jusqu'à « Offre à examiner » (bouton final désactivé).
 * Aucun e-mail réel : la boîte aux lettres de test.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.AG_CAPTURES ?? "test-results/ag-v1";
/** Un département par appareil : les achats d'un appareil ne se mêlent jamais à ceux d'un autre (même base). */
const ZONES: Record<string, { cp: string; ville: string; nom: string }> = { "iphone-se": { cp: "22300", ville: "Lannion", nom: "Côtes-d'Armor (22)" }, android: { cp: "29200", ville: "Brest", nom: "Finistère (29)" }, ordinateur: { cp: "56000", ville: "Vannes", nom: "Morbihan (56)" } };
const zone = () => ZONES[test.info().project.name] ?? ZONES["iphone-se"]!;
const jourDans = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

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

/** Aucun débordement horizontal, puis la capture (pleine page) de l'écran. */
async function capture(page: Page, nom: string) {
  await page.waitForTimeout(150);
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(deborde, `débordement horizontal sur « ${nom} »`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${CAPTURES}/${test.info().project.name}/${nom}.png`, fullPage: true });
}

async function inscrire(page: Page, prenom = "Jean"): Promise<{ email: string }> {
  const email = `artisan-${unique()}@example.fr`;
  await page.goto("/inscription");
  await page.getByLabel("Prénom et nom").fill(`${prenom} Martin`);
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^Bonjour ${prenom}`) }).or(page.getByRole("dialog", { name: "Guide" })).first()).toBeVisible();
  expect((await apiJson(page, "PATCH", "/v1/company/profile", { address: `3 rue des Ajoncs, ${zone().cp} ${zone().ville}`, siret: "73282932000074", phone: null, email: null })).status).toBe(200);
  await ouvrirCatalogueDeTest(page, zone().cp);
  expect((await apiJson(page, "POST", "/v1/groupe/siret")).status).toBe(200);
  await confirmerEmail(page, email);
  return { email };
}

async function nouvelArtisan(browser: Browser, prenom: string) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Guide" }), async () => {
    await page.getByRole("button", { name: "Passer le guide" }).click();
  });
  const qui = await inscrire(page, prenom);
  return { ctx, page, ...qui };
}

/** L'admin Mobiiz (double authentification par le code reçu dans la boîte de test). */
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Guide" }), async () => {
    await page.getByRole("button", { name: "Passer le guide" }).click();
  });
});

/** « Publier un besoin groupé » : le ＋ de la barre du bas sur téléphone (Greg, 18 novembre 2026), l'en-tête sur ordinateur. */
async function ouvrirPublier(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Créer" }).click();
    await page.getByRole("dialog", { name: "Créer" }).getByRole("button", { name: /^Besoin groupé/ }).click();
  } else {
    await page.getByRole("button", { name: "Publier un besoin" }).click();
    const ajout = page.getByRole("dialog", { name: "Publier un besoin" });
    for (const nom of [/^Choisir une liste/, /^Créer mon besoin/]) await expect(ajout.getByRole("link", { name: nom })).toBeVisible();
    await expect(ajout.getByRole("link")).toHaveCount(2);
    await ajout.getByRole("link", { name: /^Créer mon besoin/ }).click();
  }
}

test("entrée directe : produit précis, quantité, aucun achat compatible, entreprise, confirmer ; une autre entreprise rejoint ; modifier, reconfirmer, offre à examiner, retirer", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await inscrire(page);
  // Accueil des achats groupés.
  await page.goto("/achats-groupes");
  await expect(page.getByRole("heading", { name: "Achats groupés" })).toBeVisible();
  // Onglet « Groupés » (Greg, 5 décembre 2026, « rendre les écrans simples ») : le prochain achat groupé, UNE phrase, la
  // liste des articles du catalogue. Ancien supprimé : « Regroupements ouverts », le filtre « Métier », la recherche sous 15
  // articles, la phrase sur l'adresse du profil.
  await expect(page.getByRole("heading", { name: "Mes besoins", exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Prochain achat groupé : \d+ \S+ \((dans \d+ jours|demain|aujourd'hui)\)$/)).toBeVisible();
  await expect(page.getByText(/Les négoces sont consultés dès \d+ artisans, sinon ton besoin passe à la session suivante\./).first()).toBeVisible();
  await expect(page.getByText(zone().nom)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Regroupements ouverts" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Filtrer par métier" })).toHaveCount(0);
  await expect(page.getByText(/Pour en changer, change l'adresse/)).toHaveCount(0);
  for (const f of ["Couverture", "Zinguerie", "Isolation", "Bois", "Électricité"]) await expect(page.getByRole("button", { name: f, exact: true })).toHaveCount(0);
  await expect(page.getByText("Mobiiz. Plus on est, moins on paie.")).toBeVisible();
  // PUBLIER UN BESOIN : sur téléphone, le ＋ de la barre du bas, « Besoin groupé » (RÈGLE CHANGÉE le 18 novembre 2026 :
  // avant, un bouton flottant) ; sur ordinateur, le bouton de l'en-tête et ses deux chemins.
  const telephone = (page.viewportSize()?.width ?? 0) < 1024;
  await expect(page.getByRole("button", { name: "Publier un besoin" }).filter({ visible: true })).toHaveCount(telephone ? 0 : 1);
  await expect(page.getByRole("button", { name: "Ajouter un matériau sans quantitatif" })).toHaveCount(0);
  const brouillonsAvant = await page.evaluate(async () => (await (await fetch("/v1/brouillons", { headers: { "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" } })).text()));
  await ouvrirPublier(page);
  // UN SEUL OUTIL (Greg, 16 novembre 2026) : le même écran que « Nouveau quantitatif », ses deux mêmes choix. Lot E (15
  // novembre 2026) : il vit sous « Achats groupés » : son adresse, son titre et l'onglet allumé le disent.
  await expect(page).toHaveURL(/\/achats-groupes\/publier$/);
  await expect(page.getByRole("heading", { name: "Publier un besoin groupé", level: 1 })).toBeVisible();
  await expect(page.getByText("Prépare les matériaux que tu souhaites acheter avec d'autres artisans. Tu vérifieras tout avant la publication.")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(nav.getByRole("link", { name: telephone ? "Groupés" : "Achats groupés", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: telephone ? "Demandes" : "Quantitatifs", exact: true })).not.toHaveAttribute("aria-current", "page");
  for (const nom of [/^Je saisis ma liste/, /^Mobiiz m'aide/]) await expect(page.getByRole("main").getByRole("link", { name: nom })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Achats groupés", level: 1 })).toBeVisible();
  expect(await page.evaluate(async () => (await (await fetch("/v1/brouillons", { headers: { "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" } })).text()))).toBe(brouillonsAvant);
  const menu = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(menu.getByRole("link", { name: telephone ? "Groupés" : "Achats groupés", exact: true })).toBeVisible();
  // Sur téléphone, la création passe par le ＋ (Greg, 18 novembre 2026) ; sur ordinateur, « Créer un quantitatif » en tête.
  if (test.info().project.name === "ordinateur") await expect(menu.getByRole("link", { name: "Créer un quantitatif" })).toBeVisible();
  else await expect(menu.getByRole("link", { name: "Créer un quantitatif" })).toHaveCount(0);
  for (const lien of await page.getByRole("link").all()) expect((await lien.innerText()).trim()).not.toBe("+");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await capture(page, "01-accueil");
  // 1. Choisir précisément le produit (le produit arrive choisi, comme depuis Mobiiz ou la carte d'un achat).
  await page.goto("/achats-groupes/nouveau?type=ardoise");
  await expect(page.getByRole("heading", { name: "Choisis précisément le produit" })).toBeVisible();
  await page.getByLabel("Format").selectOption("32x22");
  await page.getByLabel("Origine").selectOption("espagne");
  await page.getByLabel("Choix").selectOption("1");
  // RÈGLE CHANGÉE (Greg, 15 novembre 2026, lot D) : l'épaisseur est facultative, elle ne bloque plus ; sans réponse, « À
  // préciser », jamais une valeur inventée. Avant : « Précise l'épaisseur pour rejoindre un achat groupé. »
  await expect(page.getByText("· facultatif")).toBeVisible();
  await expect(page.getByText("Précise l'épaisseur pour rejoindre un achat groupé.")).toHaveCount(0);
  await expect(page.getByLabel("Épaisseur")).toHaveValue("apreciser");
  await expect(page.getByLabel("Épaisseur").getByRole("option", { name: "Standard fabricant" })).toBeAttached();
  await capture(page, "02-produit-a-preciser");
  await page.getByLabel("Épaisseur").selectOption("5");
  // RÈGLE CHANGÉE (Greg, 30 novembre 2026 : « Combien de palettes de 480 pièces ? » est faux) : l'ardoise se compte en
  // ARDOISES ; plus de « Je compte en » ni de conditionnement écrit par Mobiiz : le négoce dit le sien dans son offre.
  await expect(page.getByText("Écris ta quantité pour continuer.")).toBeVisible();
  await expect(page.getByRole("group", { name: "Je compte en" })).toHaveCount(0);
  await expect(page.getByText(/palette|480/)).toHaveCount(0);
  await expect(page.getByText("Le négoce indique son conditionnement dans son offre.")).toBeVisible();
  const combien = page.getByLabel("Combien d’ardoises ?");
  await combien.fill("4800");
  // Pendant la saisie, la barre « Continuer » se range ; le clavier refermé (« Terminé »), elle revient.
  await combien.blur();
  await expect(page.getByText(/^4\s?800 ardoises$/).first()).toBeVisible();
  await capture(page, "03-produit-precis");
  await page.getByRole("button", { name: "Continuer" }).click();
  // 2. Livraison ou retrait (sessions : plus de date, le titre ne dit plus « pour quand »).
  await expect(page.getByRole("heading", { name: "Livraison ou retrait" })).toBeVisible();
  await expect(page.getByText("Ardoise naturelle 32 × 22 · Espagne · 1er choix · 5 mm").or(page.getByText("Ardoise naturelle", { exact: true })).first()).toBeVisible();
  await expect(page.getByText(/^4\s?800 ardoises$/).first()).toBeVisible();
  await page.getByText("Livraison sur chantier").click();
  await page.getByLabel("Lieu de livraison (privé)").fill(`12 rue du Port, ${zone().cp} ${zone().ville}`);
  // Sessions : plus de date après le lieu ; on referme le clavier pour rendre la barre « Continuer ».
  await page.getByLabel("Lieu de livraison (privé)").blur();
  // Sessions (Greg, 29 novembre 2026) : plus de date de besoin à choisir.
  await expect(page.getByLabel("J'ai besoin de ces matériaux avant le")).toHaveCount(0);
  await expect(page.getByText(/^Pas de date à choisir/)).toBeVisible();
  await expect(page.getByText("Ton adresse exacte n'est jamais montrée aux autres entreprises.")).toBeVisible();
  await capture(page, "04-quantite-date");
  await page.getByRole("button", { name: "Continuer" }).click();
  // 3. Aucun achat compatible : l'ouvrir.
  await expect(page.getByRole("heading", { name: "Aucun achat groupé compatible pour le moment" })).toBeVisible();
  await expect(page.getByText(/^Ton besoin rejoint la session .*Sans engagement d'achat/)).toBeVisible();
  await capture(page, "05-aucun-compatible");
  await page.getByRole("button", { name: "Ouvrir cet achat groupé" }).click();
  // La vérification de l'entreprise, la première fois seulement.
  await expect(page.getByRole("heading", { name: "Ton entreprise" })).toBeVisible();
  await page.getByText("Dirigeant", { exact: true }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Tu as déclaré être : Dirigeant.")).toBeVisible();
  await capture(page, "06-entreprise");
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByText("Rejoindra la session après confirmation")).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmer mon besoin" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Je confirme que cette quantité correspond à un besoin réel de mon entreprise/ }).check();
  // ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026) : plus de case « Rester anonyme ».
  await expect(page.getByRole("checkbox", { name: /Rester anonyme/ })).toHaveCount(0);
  await capture(page, "07-confirmer");
  await page.getByRole("button", { name: "Confirmer mon besoin" }).click();
  await expect(page).toHaveURL(/\/achats-groupes\/besoins\/[0-9a-f-]{36}/);
  await expect(page.getByText("Session ouverte", { exact: true }).first()).toBeVisible();
  // Sous 3 entreprises, « En cours de regroupement » à la place du volume (les trois appareils partagent la base : à la
  // troisième entreprise, le total s'affiche). ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : le 16 novembre,
  // les noms se voyaient) : jamais le nom d'une entreprise, ni de case « Rester anonyme ».
  // Fiche en une carte (Greg, 5 décembre 2026) : la ligne d'avancement de la session ; ancien supprimé : « Entreprises
  // vérifiées », « Dernière évolution », « Comprendre les volumes », « Le volume s'affiche à partir de 3 ».
  await expect(page.getByText(/^Session du \d+ \S+ · clôture (dans \d+ jours|demain|aujourd'hui) · \d+ artisans? (inscrits? )?sur \d+ nécessaires/)).toBeVisible();
  await expect(page.getByText(/^Avec : /)).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /Rester anonyme/ })).toHaveCount(0);
  for (const ancien of ["Entreprises vérifiées", "Dernière évolution", "Comprendre les volumes", "L'achat groupé"]) await expect(page.getByText(ancien, { exact: true })).toHaveCount(0);
  await expect(page.getByText(/Le volume s'affiche à partir de/)).toHaveCount(0);
  await expect(page.getByText(/· visible par toi seul$/)).toBeVisible();
  await expect(page.getByText(/à partir de 5 entreprises/)).toHaveCount(0);
  await capture(page, "08-besoin-confirme");
  const besoinUrl = page.url().split("?")[0]!;

  // Une autre entreprise : l'achat correspond ; « ne me convient pas » ne propose pas la zone ; elle rejoint.
  const b = await nouvelArtisan(browser, "Paul");
  // L'accueil de B (accueil premium, Greg, 20 novembre 2026) : un achat ouvert de son métier dans son département, avec
  // « Rejoindre » ; aucune entreprise nommée ; la règle des 3 (sous 3 entreprises, jamais le volume).
  await b.page.goto("/");
  // (La base des parcours est partagée : un autre achat du département peut se fermer plus tôt et passer devant.)
  const idees = b.page.getByRole("region", { name: "Achats groupés" });
  await expect(idees.getByRole("link", { name: /^Rejoins les couvreurs /i })).toHaveAttribute("href", "/achats-groupes");
  await expect(idees.getByRole("link", { name: "Rejoindre", exact: true })).toBeVisible();
  await expect(idees.getByText(/^En cours de regroupement$|^\d+ entreprises · .+ au total$/)).toBeVisible();
  await expect(idees).not.toContainText("Toitures");
  await expect(idees.getByRole("link", { name: "Voir tous les achats groupés" })).toHaveAttribute("href", "/achats-groupes");
  expect(await b.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await b.page.goto("/achats-groupes");
  // Greg, 5 décembre 2026 : la liste des articles du catalogue, chacun avec « Ajouter » (un seul regroupement par article
  // et par session : plus de liste « Regroupements ouverts » à part).
  await expect(b.page.getByRole("list", { name: /^Articles : / }).getByRole("link").filter({ hasText: "Ajouter" }).first()).toBeVisible();
  await capture(b.page, "08b-liste-compacte");
  // Le catalogue de test a des références ouvertes (sans valeurs) : on rejoint donc le regroupement de A avec son produit
  // précis, produit verrouillé (l'identifiant du regroupement vient du serveur).
  const achats = (await apiJson<{ achats: { id: string; type: string }[] }>(b.page, "GET", "/v1/ag/achats")).body.achats;
  const achatId = achats.find((a) => a.type === "ardoise")!.id;
  await b.page.goto(`/achats-groupes/nouveau?type=ardoise&format=32x22&origine=espagne&qualite=1&epaisseur=5&reception=livraison&achat=${achatId}`);
  // Greg, 8 novembre 2026 : le produit d'un achat ouvert par d'autres ne se modifie pas ; on ajoute sa quantité.
  await expect(b.page.getByRole("heading", { name: "Ajoute ta quantité" })).toBeVisible();
  await expect(b.page.getByText("Achat groupé ouvert par d'autres entreprises : tu ajoutes ta quantité, le produit ne se modifie pas.")).toBeVisible();
  await expect(b.page.getByRole("combobox")).toHaveCount(0);
  await expect(b.page.getByRole("definition").filter({ hasText: "32 × 22" })).toBeVisible();
  await capture(b.page, "08c-produit-verrouille");
  // Rejoindre : la même unité pour tous, les ardoises (30 novembre 2026).
  await b.page.getByLabel("Combien d’ardoises ?").fill("1920");
  await b.page.getByLabel("Combien d’ardoises ?").blur();
  await b.page.getByRole("button", { name: "Continuer" }).click();
  await b.page.getByText("Retrait au dépôt").click();
  await b.page.getByText("Livraison sur chantier").click();
  await b.page.getByLabel("Lieu de livraison (privé)").fill("Perros-Guirec");
  // Sessions : plus de date après le lieu ; on referme le clavier pour rendre la barre « Continuer ».
  await b.page.getByLabel("Lieu de livraison (privé)").blur();
  await b.page.getByRole("button", { name: "Continuer" }).click();
  await expect(b.page.getByRole("heading", { name: "Un achat groupé correspond" })).toBeVisible();
  await expect(b.page.getByText(zone().ville)).toHaveCount(0);
  // Sessions : une autre date ou une autre réception ne font plus un autre achat ; seule une caractéristique différente.
  await b.page.getByRole("button", { name: "Cet achat groupé ne me convient pas" }).click();
  await expect(b.page.getByText("Une caractéristique du produit est différente")).toBeVisible();
  for (const r of ["Ma zone est différente", "Ma date de besoin est différente", "Livraison ou retrait différent"]) await expect(b.page.getByText(r)).toHaveCount(0);
  await capture(b.page, "09-ne-convient-pas");
  await b.page.getByRole("button", { name: "Revenir à cet achat groupé" }).click();
  await capture(b.page, "10-un-achat-correspond");
  await b.page.getByRole("button", { name: "Rejoindre cet achat groupé" }).click();
  await b.page.getByText("Dirigeant", { exact: true }).click();
  await b.page.getByRole("button", { name: "Enregistrer" }).click();
  await b.page.getByRole("button", { name: "Continuer" }).click();
  await expect(b.page.getByText("Rejoindra la session après confirmation")).toBeVisible();
  await b.page.getByRole("checkbox", { name: /Je confirme que cette quantité/ }).check();
  await b.page.getByRole("button", { name: "Confirmer mon besoin" }).click();
  await expect(b.page.getByText("Session ouverte", { exact: true }).first()).toBeVisible();

  // Modifier : la quantité, puis la date ; le besoin reste confirmé.
  await page.goto(besoinUrl);
  // Greg, 5 décembre 2026 : la quantité se modifie SUR PLACE, à la hausse comme à la baisse, sans formulaire (– / + ou le
  // nombre tapé). Ancien supprimé : « Retirer ou modifier », le motif à cocher, « Mettre à jour ma quantité ».
  await expect(page.getByRole("button", { name: "Retirer ou modifier" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mettre à jour ma quantité" })).toHaveCount(0);
  const carteBesoin = page.getByRole("region", { name: "Mon besoin" });
  await carteBesoin.getByLabel("Quantité (ardoises)").fill("5760");
  await carteBesoin.getByLabel("Quantité (ardoises)").press("Enter");
  await expect(carteBesoin.getByText("Enregistré : 5 760 ardoises.")).toBeVisible();
  await capture(page, "11-modifier-quantite");
  // À la baisse, d'un toucher : − 100, enregistré tout seul.
  await carteBesoin.getByRole("button", { name: "Enlever 100" }).click();
  await expect(carteBesoin.getByText("Enregistré : 5 660 ardoises.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Mon besoin" }).getByLabel("Quantité (ardoises)")).toHaveValue("5 660");

  // MES BESOINS EN COURS, toujours en haut de « Groupés » (Greg, 5 décembre 2026) : une ligne par article, – / + sur place.
  await page.goto("/achats-groupes");
  const mesEnCours = page.getByRole("region", { name: "Mes besoins en cours" });
  await expect(mesEnCours).toBeVisible();
  expect(await mesEnCours.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(await page.getByText(/^Prochain achat groupé/).evaluate((el) => el.getBoundingClientRect().top));
  await mesEnCours.getByRole("button", { name: "Ajouter 100" }).first().click();
  await expect(mesEnCours.getByText("Enregistré : 5 760 ardoises.")).toBeVisible();
  // « Ajouter depuis un autre chantier » : les ardoises d'un autre quantitatif s'additionnent sur la même ligne.
  const autre = (await apiJson<{ projetId: string }>(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "1200", unite: "pièces" }] })).body.projetId;
  expect((await apiJson(page, "PATCH", `/v1/projects/${autre}`, { name: "Chantier Lannion" })).status).toBe(200);
  await mesEnCours.getByRole("button", { name: "Ajouter depuis un autre chantier" }).first().click();
  const ajout = page.getByRole("dialog", { name: "Ajouter depuis un autre chantier" });
  await ajout.getByRole("button", { name: "Chantier Lannion" }).click();
  await expect(ajout.getByText(/1 200 ardoises dans « Chantier Lannion »/)).toBeVisible();
  await capture(page, "11b-ajouter-depuis-un-chantier");
  await ajout.getByRole("checkbox", { name: /besoin réel de mon entreprise/ }).check();
  await ajout.getByRole("button", { name: "Ajouter 1 200 ardoises" }).click();
  await expect(mesEnCours.getByText("+ 1 200 ardoises ajoutées (chantier Lannion). Total : 6 960.")).toBeVisible();
  // La même ligne (un seul article), le total des deux chantiers.
  await expect(mesEnCours.getByRole("listitem")).toHaveCount(1);
  await expect(mesEnCours.getByLabel("Quantité (ardoises)")).toHaveValue("6 960");
  await capture(page, "11c-mes-besoins-en-cours");
  // Greg, 5 décembre 2026 : UNE ligne au total (pas un besoin de plus) ; la quantité dite est le total ; la fiche détaille
  // les chantiers (vus par l'artisan seul).
  await mesEnCours.getByRole("button", { name: "Ajouter 100" }).first().click();
  await expect(mesEnCours.getByText("Enregistré : 7 060 ardoises.")).toBeVisible();
  await mesEnCours.getByRole("link", { name: "Voir" }).first().click();
  const fiche = page.getByRole("region", { name: "Mon besoin" });
  await expect(fiche.getByLabel("Quantité (ardoises)")).toHaveValue("7 060");
  await expect(fiche.getByText(/^Tes 2 chantiers · visible par toi seul$/)).toBeVisible();
  await expect(fiche.getByRole("list", { name: "Mes chantiers" }).getByRole("listitem")).toHaveCount(2);
  await expect(fiche.getByRole("list", { name: "Mes chantiers" })).toContainText("1 200 ardoises · Chantier Lannion");
  // « Retirer ce chantier » (Greg, 5 décembre 2026) : Lannion sort, le total baisse d'autant ; une seule ligne reste.
  await fiche.getByRole("button", { name: /^Retirer ce chantier : Chantier Lannion/ }).click();
  await fiche.getByRole("button", { name: "Confirmer le retrait" }).click();
  await expect(page.getByRole("status")).toContainText("Chantier Lannion retiré : la ligne passe à 5 860 ardoises.");
  await expect(fiche.getByLabel("Quantité (ardoises)")).toHaveValue("5 860");
  await expect(fiche.getByRole("list", { name: "Mes chantiers" })).toHaveCount(0);
  await expect(fiche.getByRole("button", { name: "Retirer", exact: true })).toBeVisible();
  // Sessions (Greg, 29 novembre 2026) : plus de date à changer, plus de reconfirmation ni d'offre saisie à la main ;
  // la suite (clôture, négoces, offre de session) est le parcours « sessions » (sessions-groupees.spec.ts).
  await b.ctx.close();
});

test("« Saisir un nouveau besoin » (Greg, 16 novembre 2026) : le même outil que « Nouveau quantitatif », puis les lignes à cocher ; l'ancienne adresse y mène aussi", async ({ page }) => {
  test.setTimeout(120_000);
  await inscrire(page);
  await apiJson(page, "POST", "/v1/me/guide/vu");
  await page.goto("/achats-groupes");
  await ouvrirPublier(page);
  await expect(page.getByRole("heading", { name: "Publier un besoin groupé", level: 1 })).toBeVisible();
  await capture(page, "22-meme-outil");
  // « Je saisis ma liste » : l'écran de saisie habituel, rien de propre aux achats groupés.
  await page.getByRole("main").getByRole("link", { name: /^Je saisis ma liste/ }).click();
  await expect(page).toHaveURL(/\/achats-groupes\/publier\?mode=manuel$/);
  const ecran = page.getByRole("dialog", { name: "Saisir ma liste" });
  await ecran.getByLabel("Rechercher un matériau").fill("Ardoise naturelle 32x22 Espagne 1er choix 5 mm");
  await ecran.getByRole("button", { name: /^Ajouter « Ardoise naturelle 32x22 Espagne 1er choix 5 mm » tel que je l'écris/ }).click();
  await ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  const maListe = ecran.getByRole("region", { name: "Ma liste en cours" });
  await maListe.getByLabel("Quantité de Ardoise naturelle 32x22 Espagne 1er choix 5 mm").fill("4800");
  await maListe.getByLabel("Unité de Ardoise naturelle 32x22 Espagne 1er choix 5 mm").selectOption("pièces");
  await page.getByRole("button", { name: /^Continuer · 1 matériau$/ }).filter({ visible: true }).click();
  // La liste créée mène à l'écran où l'on coche ce que l'on groupe (et elle existe comme un quantitatif normal).
  await expect(page).toHaveURL(/\/achats-groupes\/quantitatif\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Quels articles grouper ?" })).toBeVisible();
  await expect(page.getByText(/Ardoise naturelle/).first()).toBeVisible();
  await capture(page, "23-lignes-a-cocher");
  // Les anciennes adresses du parcours à part ouvrent le même outil ; « Mobiiz m'aide » garde la destination.
  for (const ancienne of ["/achats-groupes/nouveau", "/chantiers/nouveau?pour=achat-groupe"]) {
    await page.goto(ancienne);
    await expect(page).toHaveURL(/\/achats-groupes\/publier$/);
  }
  await expect(page.getByRole("main").getByRole("link", { name: /^Mobiiz m'aide/ })).toHaveAttribute("href", "/achats-groupes/publier?mode=assistant");
  // Le bouton précédent du navigateur garde le contexte : on revient aux achats groupés, jamais aux quantitatifs.
  // Le « Retour » de la création est un lien qui remplace l’historique (repris de Codex, 4 décembre 2026).
  await page.getByRole("link", { name: "Retour aux achats groupés" }).click();
  await expect(page).toHaveURL(/\/achats-groupes(\/|$|\?)/);
  await expect(page.getByRole("dialog", { name: "Ajouter un matériau en achat groupé" })).toHaveCount(0);
});

test("retirer un besoin : « Garder mon besoin » d'abord, puis « Confirmer le retrait »", async ({ page }) => {
  test.setTimeout(120_000);
  await inscrire(page);
  expect((await apiJson(page, "POST", "/v1/ag/habilitation", { role: "autorise" })).status).toBe(200);
  const r = await apiJson<{ besoins: { id: string }[] }>(page, "POST", "/v1/ag/besoins", { confirmation: true, cleIdempotence: `e2e-${unique()}`, besoins: [{ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", reception: "livraison", lieu: zone().ville, dateBesoin: jourDans(40) }] });
  expect(r.status).toBe(201);
  await page.goto(`/achats-groupes/besoins/${r.body.besoins[0]!.id}`);
  await page.getByRole("button", { name: "Retirer", exact: true }).click();
  await page.getByText("Besoin annulé").click();
  await expect(page.getByRole("button", { name: "Garder mon besoin" })).toBeVisible();
  await capture(page, "16-retirer");
  await page.getByRole("button", { name: "Confirmer le retrait" }).click();
  await expect(page.getByText("Besoin retiré. Ton historique est conservé.")).toBeVisible();
  await expect(page.getByText("Besoin retiré", { exact: true }).first()).toBeVisible();
  await capture(page, "17-besoin-retire");
});

test("depuis un quantitatif tapé : lots, mentions, correction d'une ligne, deux besoins confirmés", async ({ page }) => {
  test.setTimeout(180_000);
  await inscrire(page);
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    lignes: [
      { libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "4800", unite: "pièces" },
      { libelle: "Crochets inox 100 mm", quantite: "950", unite: "u" },
      { libelle: "Liteaux", quantite: "300", unite: "m" },
      { libelle: "Ardoise naturelle 35x25 Espagne", quantite: "3000", unite: "pièces" },
      { libelle: "Gouttière zinc dév. 33", quantite: "40", unite: "m" },
      { libelle: "Câble R2V 3G2,5", quantite: "600", unite: "m" },
      { libelle: "Parpaing creux 20x20x50", quantite: "200", unite: "u" },
    ],
  });
  expect(q.status).toBe(201);
  let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
    const question = courant.questions[0]!;
    courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  // UX simplifiée (Greg, 8 novembre 2026) : depuis la fiche du quantitatif, « Ajouter aux achats groupés ».
  await page.goto(`/chantiers/${q.body.projetId}`);
  const carteAg = page.getByRole("region", { name: "Achats groupés" });
  await carteAg.getByRole("link", { name: "Ajouter aux achats groupés" }).click();
  await expect(page.getByRole("heading", { name: "Quels articles grouper ?" })).toBeVisible();
  for (const lot of ["Couverture", "Zinguerie", "Électricité"]) await expect(page.getByRole("heading", { name: lot, exact: true })).toBeVisible();
  // RÈGLE CHANGÉE (Greg, 13 novembre 2026) : la zinguerie est un lot à part, plus une sous-partie du lot Couverture.
  await expect(page.getByRole("region", { name: "Couverture" }).getByRole("region", { name: "Zinguerie" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Zinguerie", exact: true })).toBeVisible();
  await expect(page.getByText("Recommandé pour un achat groupé").first()).toBeVisible();
  await expect(page.getByText("Compatible avec un achat groupé").first()).toBeVisible();
  await expect(page.getByText("À préciser : choix manquant")).toBeVisible();
  // Les liteaux tapés seuls ne disparaissent jamais : désactivés, avec la raison exacte.
  const liteaux = page.getByRole("listitem").filter({ has: page.getByText("Liteaux", { exact: true }) });
  await expect(liteaux.getByText("À préciser : section manquante")).toBeVisible();
  // RÈGLE CHANGÉE (Greg, 29 novembre 2026 ; avant, toucher la case ouvrait la précision et cochait tout seul) : un article
  // « À préciser » a sa case grisée ; « Préciser » d'abord, puis il devient cochable.
  const ardoise35 = page.getByRole("listitem").filter({ hasText: /35x25|35 × 25/ });
  await expect(ardoise35.getByText("À préciser : choix manquant")).toBeVisible();
  await expect(ardoise35.getByRole("checkbox")).toBeDisabled();
  await ardoise35.getByRole("button", { name: "Préciser" }).click();
  await ardoise35.getByLabel("Choix").selectOption({ index: 1 });
  await expect(ardoise35.getByRole("checkbox")).toBeEnabled();
  await expect(ardoise35.getByRole("checkbox")).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Choisis des articles" })).toBeDisabled();
  await ardoise35.getByRole("checkbox").check();
  await expect(page.getByRole("button", { name: "Continuer avec 1 article" })).toBeEnabled();
  // Au clavier aussi : Espace décoche, et le bouton redevient inactif.
  await ardoise35.getByRole("checkbox").focus();
  await page.keyboard.press("Space");
  await expect(ardoise35.getByRole("checkbox")).not.toBeChecked();
  // Ce qui n'est pas au catalogue des achats groupés n'apparaît pas (Greg, 29 novembre 2026 ; avant : replié en bas).
  await expect(page.getByText("Parpaing creux 20x20x50")).toHaveCount(0);
  // Rien n'est coché d'office.
  await expect(page.getByRole("button", { name: "Choisis des articles" })).toBeDisabled();
  await capture(page, "18-selection-par-lot");
  // Correction du lot d'UNE ligne (le câble rangé en électricité passe en zinguerie, puis revient), sous « Pourquoi ? ».
  const cable = () => page.getByRole("listitem").filter({ has: page.getByText(/^Câble R2V/) });
  await cable().getByRole("button", { name: "Pourquoi ?" }).click();
  await expect(page.getByLabel(/^Lot de la ligne Câble R2V/).getByRole("option", { name: "Lot : Zinguerie" })).toBeAttached();
  await page.getByLabel(/^Lot de la ligne Câble R2V/).selectOption("zinguerie");
  await expect(page.getByRole("region", { name: "Zinguerie" }).getByText(/^Câble R2V/)).toBeVisible();
  await page.getByLabel(/^Lot de la ligne Câble R2V/).selectOption("electricite");
  await expect(page.getByRole("region", { name: "Électricité" }).getByText(/^Câble R2V/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Couverture" }).getByText("Ardoise naturelle 32 × 22 · Espagne · 1er choix · 5 mm", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cocher les articles conseillés" }).click();
  await expect(page.getByRole("button", { name: "Continuer avec 2 articles" })).toBeVisible();
  await capture(page, "19-selection-2-lignes");
  await page.getByRole("button", { name: "Continuer avec 2 articles" }).click();
  await expect(page.getByRole("heading", { name: "Vérifie et valide" })).toBeVisible();
  await page.getByText("Livraison sur chantier").click();
  await page.getByLabel("Lieu de livraison (privé)").fill(`3 rue des Ajoncs, ${zone().cp} ${zone().ville}`);
  // Sessions : plus de date après le lieu ; on referme le clavier pour rendre la barre « Continuer ».
  await page.getByLabel("Lieu de livraison (privé)").blur();
  // Mobiiz dit pour chaque article s'il rejoint un achat ouvert ou en ouvre un.
  await expect(page.getByText(/^(Rejoint un achat groupé ouvert|Entre dans la session de ton département)$/)).toHaveCount(2);
  // ANCIEN SUPPRIMÉ (30 novembre 2026) : plus aucun conditionnement à confirmer ; chaque article dans son unité de base.
  await expect(page.getByRole("button", { name: /^Confirmer \d+ .* par / })).toHaveCount(0);
  await expect(page.getByText(/palette|Conditionnement/)).toHaveCount(0);
  await page.getByText("Ton entreprise").waitFor();
  await page.getByText("Dirigeant", { exact: true }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByRole("checkbox", { name: /Je confirme qu'il s'agit de besoins réels de mon entreprise/ }).check();
  await capture(page, "20-confirmer-2-besoins");
  await page.getByRole("button", { name: "Publier mes 2 articles" }).click();
  // Greg, 18 novembre 2026 : ce que j'ai lancé se retrouve dans Demandes › Groupées, avec la confirmation.
  await expect(page).toHaveURL(/\/demandes\?type=groupees&ajoutes=2/);
  await expect(page.getByRole("status").filter({ hasText: "Tes besoins sont confirmés" })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "Groupées" }).getByText(/Session ouverte/)).toHaveCount(2);
  await capture(page, "21-mes-besoins-2");
  // La fiche le dit : ces articles ne partent pas chez les négoces.
  await page.goto(`/chantiers/${q.body.projetId}`);
  await expect(page.getByRole("list", { name: "Articles déjà engagés" })).toContainText("2 articles dans les achats groupés : ils ne partent pas chez tes négoces.");
  // Les deux lignes ne partent plus en demande individuelle.
  const lignes = await apiJson<{ lignes: { texte: string }[] }>(page, "GET", `/v1/ag/projects/${q.body.projetId}/lignes`);
  expect(lignes.body.lignes.filter((l) => l.texte === "Déjà dans un achat groupé")).toHaveLength(2);
});

test("groupé depuis la liste (test réel de Greg, 5 décembre 2026) : « Précise… » seulement sur le catalogue actif ; « Demander les prix » propose le groupé ; « Oui » groupe, le reste part aux négoces ; « Non » envoie tout", async ({ page }) => {
  test.setTimeout(300_000);
  await inscrire(page);
  for (const n of [1, 2]) expect((await apiJson(page, "POST", "/v1/suppliers", { name: `Négoce ${n}`, email: `negoce-${n}-${unique()}@example.fr`, specialites: [] })).status).toBe(201);
  /** Une liste tapée (ardoises et volige du catalogue, une ardoise à préciser, un écran que le groupé ne prend pas), ouverte. */
  const ouvrirListe = async () => {
    const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
      lignes: [
        { libelle: "Ardoise naturelle 32x22 Espagne 1er choix", quantite: "2624", unite: "pièces" },
        { libelle: "Volige 18x200", quantite: "40", unite: "m²" },
        { libelle: "Ardoise naturelle 35x25 Espagne", quantite: "300", unite: "pièces" },
        { libelle: "Écran sous-toiture", quantite: "2", unite: "rouleaux" },
        { libelle: "Crochets inox 100 mm", quantite: "950", unite: "u" },
      ],
    });
    expect(q.status).toBe(201);
    let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
    for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
      const question = courant.questions[0]!;
      courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
    }
    await page.goto(`/chantiers/${q.body.projetId}`);
    // L'étape « Suggestions » : rien de coché (la liste reste celle tapée).
    const suggestions = page.getByRole("dialog", { name: "Questions de Mobiiz" });
    await expect(suggestions.or(page.getByRole("button", { name: "Demander les prix à mes négoces" })).first()).toBeVisible();
    if (await suggestions.isVisible()) await suggestions.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
    return q.body;
  };

  // Liste 1 : « Non, tout demander à mes négoces » : la demande de prix s'ouvre, rien n'est groupé.
  await ouvrirListe();
  // Défaut 1 : « Précise pour l'ajouter au regroupement » seulement sur l'ardoise du catalogue actif qui attend son choix ;
  // jamais sur l'écran sous-toiture, que le groupé ne prend pas.
  await expect(page.getByText("Précise pour l'ajouter au regroupement")).toHaveCount(1);
  await expect(page.locator('[id^="ligne-"]').filter({ hasText: /Écran sous-toiture/ }).getByText("Précise pour l'ajouter au regroupement")).toHaveCount(0);
  await capture(page, "30-liste-precise-catalogue-actif");
  // Défaut 2 : « Demander les prix » propose d'abord le groupé (ardoises et volige), avec la date de la session.
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  const proposition = page.getByRole("dialog", { name: "Achat groupé" });
  await expect(proposition.getByText(/^Tes ardoises et ta volige peuvent partir dans l'achat groupé du \d{1,2} \S+\. Tu les ajoutes \?$/)).toBeVisible();
  await capture(page, "31-proposition-groupe");
  await proposition.getByRole("button", { name: "Non, tout demander à mes négoces" }).click();
  await expect(proposition).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "À qui j'envoie la liste ?" })).toBeVisible();
  expect((await apiJson<{ enCours: unknown[] }>(page, "GET", "/v1/ag/besoins")).body.enCours).toHaveLength(0);

  // Liste 2 : « Oui, les ajouter » : les deux lignes arrivent cochées, à « Vérifie et valide ».
  const q = await ouvrirListe();
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  await page.getByRole("dialog", { name: "Achat groupé" }).getByRole("button", { name: "Oui, les ajouter" }).click();
  await expect(page.getByRole("heading", { name: "Vérifie et valide" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Besoins à confirmer" }).getByRole("listitem")).toHaveCount(2);
  await page.getByText("Livraison sur chantier").click();
  await page.getByLabel("Lieu de livraison (privé)").fill(`3 rue des Ajoncs, ${zone().cp} ${zone().ville}`);
  await page.getByLabel("Lieu de livraison (privé)").blur();
  await expect(page.getByText(/^(Rejoint un achat groupé ouvert|Entre dans la session de ton département)$/)).toHaveCount(2);
  await page.getByText("Ton entreprise").waitFor();
  await page.getByText("Dirigeant", { exact: true }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByRole("checkbox", { name: /Je confirme qu'il s'agit de besoins réels de mon entreprise/ }).check();
  await page.getByRole("button", { name: "Publier mes 2 articles" }).click();
  // Retour au chantier : la demande de prix du reste s'ouvre d'elle-même ; le groupé tient les deux lignes.
  await expect(page).toHaveURL(new RegExp(`/chantiers/${q.projetId}$`));
  await expect(page.getByRole("heading", { name: "À qui j'envoie la liste ?" })).toBeVisible();
  await capture(page, "32-reste-aux-negoces");
  expect((await apiJson<{ enCours: unknown[] }>(page, "GET", "/v1/ag/besoins")).body.enCours).toHaveLength(2);
  // Le tri « Qui reçoit quoi » ne prend que le reste : jamais les ardoises ni la volige déjà au groupé.
  const negoces = (await apiJson<{ items?: { id: string }[] } | { id: string }[]>(page, "GET", "/v1/suppliers")).body;
  const ids = (Array.isArray(negoces) ? negoces : (negoces.items ?? [])).map((n) => n.id);
  const tri = await apiJson<{ groupes: { lignes: string[] }[] }>(page, "POST", `/v1/projects/${q.projetId}/price-requests/repartition`, { supplierIds: ids });
  expect(tri.status).toBe(200);
  const lignes = tri.body.groupes.flatMap((g) => g.lignes).join(" | ");
  expect(lignes).not.toMatch(/32 ?[x×] ?22|Volige/);
  expect(lignes).toMatch(/Crochets/);
  // Plus rien à proposer : les deux lignes sont déjà au groupé.
  const apres = await apiJson<{ lignes: { opportunite?: string | null; mention: string }[] }>(page, "GET", `/v1/ag/projects/${q.projetId}/lignes`);
  expect(apres.body.lignes.filter((l) => l.mention === "deja_groupe")).toHaveLength(2);
  expect(apres.body.lignes.filter((l) => l.opportunite === "rejoindre" || l.opportunite === "proposer")).toHaveLength(0);
});

test("article déjà envoyé aux négoces (Greg, 16 novembre 2026) : il reste cochable, la question est posée, « Non » ne change rien, « Oui » l'ajoute au besoin groupé", async ({ page }) => {
  test.setTimeout(180_000);
  await inscrire(page);
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Ardoise naturelle 32x22 Espagne 1er choix 5 mm", quantite: "4800", unite: "pièces" }] });
  expect(q.status).toBe(201);
  let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
    const question = courant.questions[0]!;
    courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  const negoceNom = `Négoce ${unique()}`;
  const negoce = (await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name: negoceNom, email: `ventes-${unique()}@negoce.example` })).body;
  const demande = await apiJson<{ recipients: { id: string }[] }>(page, "POST", `/v1/projects/${q.body.projetId}/price-requests`, { supplierIds: [negoce.id] });
  expect(demande.status).toBe(201);
  expect((await apiJson(page, "POST", `/v1/price-request-recipients/${demande.body.recipients[0]!.id}/send`)).status).toBe(200);
  // RÈGLE CHANGÉE : avant, un article déjà envoyé à un négoce ne se groupait jamais ; maintenant, après un « oui ».
  await page.goto(`/chantiers/${q.body.projetId}`);
  await expect(page.getByRole("list", { name: "Articles déjà engagés" })).toContainText("1 article déjà envoyé à tes négoces : tu peux quand même le mettre en achat groupé.");
  await page.getByRole("region", { name: "Achats groupés" }).getByRole("link", { name: "Ajouter aux achats groupés" }).click();
  await expect(page.getByRole("heading", { name: "Quels articles grouper ?" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Articles qui ne peuvent pas être groupés" })).toHaveCount(0);
  await expect(page.getByText("Déjà envoyé à tes négoces", { exact: true })).toBeVisible();
  const caseArticle = page.getByRole("checkbox");
  await expect(caseArticle).toHaveCount(1);
  // La question, mot pour mot ; « Non » : rien n'est coché.
  await caseArticle.click();
  const question = page.getByRole("alertdialog", { name: "Déjà envoyé à tes négoces" });
  await expect(question).toContainText("Déjà envoyé à tes négoces. Tu veux quand même le mettre en achat groupé ?");
  await capture(page, "22-deja-envoye-question");
  await question.getByRole("button", { name: "Non", exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(caseArticle).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Choisis des articles" })).toBeDisabled();
  // Sans le « oui », le serveur refuse et pose la même question, quoi qu'envoie l'écran.
  const corps = { type: "ardoise", attributs: { format: "32x22", origine: "espagne", choix: "1", epaisseur: "5" }, quantite: 4800, unite: "piece", reception: "livraison", lieu: `3 rue des Ajoncs, ${zone().cp} ${zone().ville}`, dateBesoin: jourDans(40), projectId: q.body.projetId, articleKey: (await apiJson<{ lignes: { key: string }[] }>(page, "GET", `/v1/ag/projects/${q.body.projetId}/lignes`)).body.lignes[0]!.key };
  const refus = await apiJson<{ error: { details?: { reason?: string; message?: string; aConfirmer?: boolean; verification?: unknown } } }>(page, "POST", "/v1/ag/besoins", { confirmation: true, cleIdempotence: unique(), besoins: [corps] });
  expect(refus.status).toBeGreaterThanOrEqual(400);
  // « Oui » : l'article est coché, puis le parcours habituel jusqu'à la validation.
  await caseArticle.click();
  await question.getByRole("button", { name: "Oui", exact: true }).click();
  await expect(caseArticle).toBeChecked();
  await page.getByRole("button", { name: "Continuer avec 1 article" }).click();
  await expect(page.getByRole("heading", { name: "Vérifie et valide" })).toBeVisible();
  await page.getByText("Livraison sur chantier").click();
  await page.getByLabel("Lieu de livraison (privé)").fill(`3 rue des Ajoncs, ${zone().cp} ${zone().ville}`);
  // Sessions : plus de date après le lieu ; on referme le clavier pour rendre la barre « Continuer ».
  await page.getByLabel("Lieu de livraison (privé)").blur();
  await page.getByText("Ton entreprise").waitFor();
  await page.getByText("Dirigeant", { exact: true }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByRole("checkbox", { name: /Je confirme/ }).check();
  await page.getByRole("button", { name: "Publier mon besoin", exact: true }).click();
  await expect(page).toHaveURL(/\/demandes\?type=groupees&ajoutes=1$/);
  // La ligne reste dans sa demande individuelle (toujours envoyée), et elle est dans le besoin groupé.
  const apres = (await apiJson<{ lignes: { texte: string }[] }>(page, "GET", `/v1/ag/projects/${q.body.projetId}/lignes`)).body.lignes;
  expect(apres[0]!.texte).toBe("Déjà dans un achat groupé");
  await page.goto(`/chantiers/${q.body.projetId}`);
  await expect(page.getByText(negoceNom).first()).toBeVisible();
});
