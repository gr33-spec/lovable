import { expect, test, type Browser, type Page } from "@playwright/test";
import { validerLaFeuilleSiElleSOuvre } from "./feuille-validation";
import { ouvrirCatalogueDeTest } from "./catalogue-de-test";
import { confirmerEmail, voirTousLesMetiers } from "../e2e/confirmer-email";
import { fermerLaFeuilleDInstallation } from "./installation";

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
// « Demander les prix » ouvre la question « Commune du chantier » quand le chantier n'en a pas (discussion Quantitatif) :
// on l'envoie sans commune, ce n'est pas le sujet de ces parcours.
async function demanderLesPrix(page: Page) {
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  const sans = page.getByRole("button", { name: "Envoyer sans commune" });
  const titre = page.getByRole("heading", { name: "À qui j'envoie la liste ?" });
  await expect(sans.or(titre).first()).toBeVisible();
  if (await sans.isVisible()) await sans.click();
}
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
  expect((await apiJson(page, "PATCH", "/v1/company/profile", { address: `3 rue des Ajoncs, ${zone().cp} ${zone().ville}`, siret: "73282932000074", phone: null, email: null })).status).toBe(200);
  await ouvrirCatalogueDeTest(page, zone().cp);
  expect((await apiJson(page, "POST", "/v1/groupe/siret")).status).toBe(200);
  await confirmerEmail(page, email);
  return { email };
}

async function nouvelArtisan(browser: Browser, prenom: string) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await validerLaFeuilleSiElleSOuvre(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  const qui = await inscrire(page, prenom);
  return { ctx, page, ...qui };
}

/** L'admin Mobiiz (double authentification par le code reçu dans la boîte de test). */
test.beforeEach(async ({ page }) => {
  await validerLaFeuilleSiElleSOuvre(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await fermerLaFeuilleDInstallation(page);
});

/** « Publier un besoin groupé » : le ＋ de la barre du bas sur téléphone (Greg, 18 novembre 2026), l'en-tête sur ordinateur. */
async function ouvrirPublier(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Créer" }).click();
    await page.getByRole("dialog", { name: "Créer" }).getByRole("button", { name: /^Besoin groupé/ }).click();
  } else {
    await page.getByRole("button", { name: "Ajouter au groupé" }).click();
    const ajout = page.getByRole("dialog", { name: "Ajouter au groupé" });
    for (const nom of [/^Choisir une liste/, /^Créer mon besoin/]) await expect(ajout.getByRole("link", { name: nom })).toBeVisible();
    await expect(ajout.getByRole("link")).toHaveCount(2);
    await ajout.getByRole("link", { name: /^Créer mon besoin/ }).click();
  }
}

test("entrée directe : produit précis, quantité, aucun achat compatible, entreprise, confirmer ; une autre entreprise rejoint ; modifier, reconfirmer, offre à examiner, retirer", { tag: "@safari" }, async ({ page, browser }) => {
  test.setTimeout(240_000);
  await inscrire(page);
  // Accueil des achats groupés.
  await page.goto("/achats-groupes");
  await expect(page.getByRole("heading", { name: "Achats groupés" })).toBeVisible();
  // Onglet « Groupés » (Greg, 5 décembre 2026, « rendre les écrans simples ») : le prochain achat groupé, UNE phrase, la
  // liste des articles du catalogue. Ancien supprimé : « Regroupements ouverts », le filtre « Métier », la recherche sous 15
  // articles, la phrase sur l'adresse du profil.
  await expect(page.getByRole("heading", { name: "Mes besoins", exact: true })).toHaveCount(0);
  // ULTRA SIMPLE (Greg, 7 décembre 2026) : un petit catalogue par famille (nom en typographie, « Groupé du … »,
  // « Ajouter »), le message honnête et « Proposer un article » ; le fonctionnement replié dans « Comment ça marche ? ».
  await expect(page.getByText(/^Prochain achat groupé/)).toHaveCount(0);
  // Greg, 8 décembre 2026 : « Ajouter » partout, plus de « Publier un besoin ».
  await expect(page.getByText(/Publier un besoin/)).toHaveCount(0);
  await expect(page.getByText("On démarre avec l'ardoise et le bois. D'autres articles arrivent bientôt : dis-nous lesquels tu veux voir.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Proposer un article" })).toBeVisible();
  // Greg, 7 décembre 2026 (soir) : plus aucune photo ni icône ; le matériau en gros, sa précision, puis la session.
  const articles = page.getByRole("list", { name: /^Articles : / }).first();
  await expect(articles.locator("img, svg.lucide-package")).toHaveCount(0);
  await expect(articles.getByText(/^Ardoise( \d+ × \d+)?$/).first()).toBeVisible();
  await expect(articles.getByText(/^Groupé du \d+ \S+ · (dans \d+ jours|demain|aujourd'hui)$/).first()).toBeVisible();
  // COMPRENDRE ET SUIVRE (Greg, 15 décembre 2026) : le compte à rebours et le rythme en tête ; « Comment ça marche » en 4
  // étapes par le ⓘ (ANCIEN SUPPRIMÉ : le repli « Comment ça marche ? » en bas de la liste).
  await expect(page.getByTestId("rebours-groupe")).toContainText("Il faut au moins 3 artisans différents pour une demande groupée ; sinon, tu peux envoyer ta part seule à tes négoces.");
  await expect(page.getByText("Tu mets ta quantité. Personne ne voit ton nom, ni ta quantité.")).toHaveCount(0);
  await page.getByRole("button", { name: "Comment ça marche ?" }).click();
  await expect(page.getByRole("dialog", { name: "Comment ça marche ?" }).getByText(/jours? ouvrés?/)).toBeVisible();
  await page.getByRole("dialog", { name: "Comment ça marche ?" }).getByRole("button", { name: "J'ai compris" }).click();
  await expect(page.getByText(zone().nom)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Regroupements ouverts" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Filtrer par métier" })).toHaveCount(0);
  await expect(page.getByText(/Pour en changer, change l'adresse/)).toHaveCount(0);
  for (const f of ["Couverture", "Zinguerie", "Isolation", "Bois", "Électricité"]) await expect(page.getByRole("button", { name: f, exact: true })).toHaveCount(0);
  await expect(page.getByText("Mobiiz. Plus on est, moins on paie.")).toBeVisible();
  // PUBLIER UN BESOIN : sur téléphone, le ＋ de la barre du bas, « Besoin groupé » (RÈGLE CHANGÉE le 18 novembre 2026 :
  // avant, un bouton flottant) ; sur ordinateur, le bouton de l'en-tête et ses deux chemins.
  const telephone = (page.viewportSize()?.width ?? 0) < 1024;
  await expect(page.getByRole("button", { name: "Ajouter au groupé" }).filter({ visible: true })).toHaveCount(telephone ? 0 : 1);
  await expect(page.getByRole("button", { name: "Ajouter un matériau sans quantitatif" })).toHaveCount(0);
  const brouillonsAvant = await page.evaluate(async () => (await (await fetch("/v1/brouillons", { headers: { "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" } })).text()));
  await ouvrirPublier(page);
  // UN SEUL OUTIL (Greg, 16 novembre 2026) : le même écran que « Nouveau quantitatif », ses deux mêmes choix. Lot E (15
  // novembre 2026) : il vit sous « Achats groupés » : son adresse, son titre et l'onglet allumé le disent.
  await expect(page).toHaveURL(/\/achats-groupes\/publier$/);
  await expect(page.getByRole("heading", { name: "Ajouter au groupé", level: 1 })).toBeVisible();
  await expect(page.getByText("Prépare les matériaux que tu souhaites acheter avec d'autres artisans. Tu vérifieras tout avant la publication.")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(nav.getByRole("link", { name: "Groupés", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Demandes", exact: true })).not.toHaveAttribute("aria-current", "page");
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : « Mobiiz m'aide » → « Déposer mon devis » et « À la voix ».
  for (const nom of [/^Je saisis ma liste/, /^Photo ou voix/]) await expect(page.getByRole("main").getByRole("link", { name: nom })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Achats groupés", level: 1 })).toBeVisible();
  expect(await page.evaluate(async () => (await (await fetch("/v1/brouillons", { headers: { "x-company-id": localStorage.getItem("baticlair.companyId") ?? "" } })).text()))).toBe(brouillonsAvant);
  const menu = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(menu.getByRole("link", { name: "Groupés", exact: true })).toBeVisible();
  // Sur téléphone, la création passe par le ＋ (Greg, 18 novembre 2026) ; sur ordinateur, « Créer un quantitatif » en tête.
  if (test.info().project.name === "ordinateur") await expect(menu.getByRole("link", { name: "Nouveau quantitatif" })).toBeVisible();
  else await expect(menu.getByRole("link", { name: "Nouveau quantitatif" })).toHaveCount(0);
  for (const lien of await page.getByRole("link").all()) expect((await lien.innerText()).trim()).not.toBe("+");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await capture(page, "01-accueil");
  // « Proposer un article » : quelques mots, « Merci ! », lu par l'admin.
  await page.getByRole("button", { name: "Proposer un article" }).click();
  const proposition = page.getByRole("dialog", { name: "Proposer un article" });
  await proposition.getByLabel("Quel article aimerais-tu voir dans les prochains groupés ?").fill("Écran sous-toiture");
  await proposition.getByRole("button", { name: "Envoyer" }).click();
  await expect(proposition.getByText("Merci pour ton retour ! On s'en sert pour choisir les prochains articles.")).toBeVisible();
  await capture(page, "01b-proposer-un-article");
  await proposition.getByRole("button", { name: "Fermer", exact: true }).last().click();
  // AJOUTER, EN UN ÉCRAN (Greg, 7 décembre 2026) : combien, où, la case, « Ajouter ». Ancien supprimé : le parcours en
  // cinq écrans (« Choisis précisément le produit », « Livraison ou retrait », « Aucun achat groupé compatible »…).
  await page.getByRole("button", { name: /^Ajouter : Ardoise/ }).first().click();
  const feuille = page.getByRole("dialog", { name: /^Ajouter : Ardoise/ });
  await expect(feuille).toBeVisible();
  // Référence ouverte du catalogue de test : on choisit ce qui manque (le vrai catalogue fixe tout).
  await feuille.getByLabel("Format").selectOption("32x22");
  await feuille.getByLabel("Origine").selectOption("espagne");
  await feuille.getByLabel("Choix").selectOption("1");
  await feuille.getByLabel("Épaisseur").selectOption("5");
  await expect(feuille.getByText(/palette|\b480 /)).toHaveCount(0);
  await feuille.getByLabel("Combien ?").fill("4800");
  await feuille.getByRole("button", { name: "Ajouter 100" }).click();
  await expect(feuille.getByLabel("Combien ?")).toHaveValue("4 900");
  await feuille.getByRole("button", { name: "Enlever 100" }).click();
  await feuille.getByLabel("Code postal du chantier").fill(zone().cp);
  await feuille.getByLabel("Code postal du chantier").blur();
  await expect(feuille.getByLabel("J'ai besoin de ces matériaux avant le")).toHaveCount(0);
  // La vérification de l'entreprise, la première fois seulement, dans le même écran.
  await feuille.getByText("Dirigeant", { exact: true }).click();
  // Vérifiée : le bloc se referme, l'écran reste court.
  await expect(feuille.getByRole("button", { name: "Enregistrer" })).toHaveCount(0);
  await expect(feuille.getByRole("button", { name: "Ajouter 4 800 ardoises" })).toBeDisabled();
  await feuille.getByRole("checkbox", { name: /C'est un vrai besoin de mon entreprise/ }).check();
  // ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026) : plus de case « Rester anonyme ».
  await expect(feuille.getByRole("checkbox", { name: /Rester anonyme/ })).toHaveCount(0);
  await capture(page, "07-ajout-rapide");
  await feuille.getByRole("button", { name: "Ajouter 4 800 ardoises" }).click();
  await expect(feuille).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Ajouté : 4 800 ardoises" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Mes besoins en cours" }).getByLabel("Quantité (ardoises)")).toHaveValue("4 800");
  await page.getByRole("region", { name: "Mes besoins en cours" }).getByRole("link", { name: "Voir" }).first().click();
  await expect(page).toHaveURL(/\/achats-groupes\/besoins\/[0-9a-f-]{36}/);
  await expect(page.getByText("Session ouverte", { exact: true }).first()).toBeVisible();
  // Sous 3 entreprises, « Groupé en cours » à la place du volume (les trois appareils partagent la base : à la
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
  // Sur téléphone, l'accueil allégé (Greg, 11 décembre 2026) : « Groupés près de toi », compact.
  const telB = (b.page.viewportSize()?.width ?? 1280) < 1024;
  const idees = b.page.getByRole("region", { name: telB ? "Groupés près de toi" : "Achats groupés" });
  if (!telB) await expect(idees.getByRole("link", { name: /^Rejoins les couvreurs /i })).toHaveAttribute("href", "/achats-groupes");
  await expect(idees.getByRole("link", { name: "Rejoindre", exact: true })).toBeVisible();
  await expect(idees.getByText(/^Groupé en cours$|^Clôture proche$|^\d+ entreprises · .+ au total$/)).toBeVisible();
  await expect(idees).not.toContainText("Toitures");
  await expect(idees.getByRole("link", { name: "Voir tous les achats groupés" })).toHaveAttribute("href", "/achats-groupes");
  expect(await b.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await b.page.goto("/achats-groupes");
  // Greg, 5 décembre 2026 : la liste des articles du catalogue, chacun avec « Ajouter » (un seul regroupement par article
  // et par session : plus de liste « Regroupements ouverts » à part).
  await expect(b.page.getByRole("list", { name: /^Articles : / }).getByRole("button", { name: /^Ajouter : / }).first()).toBeVisible();
  await capture(b.page, "08b-liste-compacte");
  // « Rejoindre » d'un achat ouvert (l'accueil) : l'écran unique s'ouvre sur SON produit, qu'on ne choisit pas.
  const achats = (await apiJson<{ achats: { id: string; type: string }[] }>(b.page, "GET", "/v1/ag/achats")).body.achats;
  const achatId = achats.find((a) => a.type === "ardoise")!.id;
  await b.page.goto(`/achats-groupes/nouveau?type=ardoise&format=32x22&origine=espagne&qualite=1&epaisseur=5&reception=livraison&achat=${achatId}`);
  const feuilleB = b.page.getByRole("dialog", { name: /^Ajouter : Ardoise/ });
  await expect(feuilleB).toBeVisible();
  await expect(feuilleB.getByLabel("Format")).toHaveValue("32x22");
  await capture(b.page, "08c-rejoindre");
  await feuilleB.getByLabel("Combien ?").fill("1920");
  await feuilleB.getByLabel("Code postal du chantier").fill("22700");
  await feuilleB.getByLabel("Code postal du chantier").blur();
  await feuilleB.getByText("Dirigeant", { exact: true }).click();
  await feuilleB.getByRole("checkbox", { name: /C'est un vrai besoin de mon entreprise/ }).check();
  await feuilleB.getByRole("button", { name: "Ajouter 1 920 ardoises" }).click();
  await expect(feuilleB).toHaveCount(0);
  // Les deux artisans sont dans le même regroupement (un seul par article et par session).
  const mesB = (await apiJson<{ aFaire: { achat: { id: string } }[]; enCours: { achat: { id: string } }[] }>(b.page, "GET", "/v1/ag/besoins")).body;
  expect([...mesB.aFaire, ...mesB.enCours][0]!.achat.id).toBe(achatId);
  await b.page.getByRole("region", { name: "Mes besoins en cours" }).getByRole("link", { name: "Voir" }).first().click();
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
  expect(await mesEnCours.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(await page.getByText("On démarre avec l'ardoise et le bois. D'autres articles arrivent bientôt : dis-nous lesquels tu veux voir.").evaluate((el) => el.getBoundingClientRect().top));
  // Greg, 12 décembre 2026 : « − / + » en jaune (des boutons d'action), une carte par article mise en valeur.
  expect(await mesEnCours.getByRole("button", { name: "Ajouter 100" }).first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(254, 210, 6)");
  await capture(page, "11a-mes-besoins-en-cours");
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
  await ajout.getByRole("checkbox", { name: /vrai besoin de mon entreprise/ }).check();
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
  await expect(page.getByRole("heading", { name: "Ajouter au groupé", level: 1 })).toBeVisible();
  await capture(page, "22-meme-outil");
  // « Je saisis ma liste » : l'écran de saisie habituel, rien de propre aux achats groupés.
  await page.getByRole("main").getByRole("link", { name: /^Je saisis ma liste/ }).click();
  await expect(page).toHaveURL(/\/achats-groupes\/publier\?mode=manuel$/);
  const ecran = page.getByRole("dialog", { name: "Saisir ma liste" });
  await ecran.getByLabel("Rechercher un matériau").fill("Ardoise naturelle 32x22 Espagne 1er choix 5 mm");
  await ecran.getByRole("button", { name: /^Ajouter « Ardoise naturelle 32x22 Espagne 1er choix 5 mm » tel que je l'écris/ }).click();
  await ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  const maListe = ecran.getByRole("region", { name: "Ma liste en cours" });
  await maListe.getByRole("button", { name: "Modifier Ardoise naturelle 32x22 Espagne 1er choix 5 mm" }).click();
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
  await expect(page.getByRole("main").getByRole("link", { name: /^Photo ou voix/ })).toHaveAttribute("href", "/achats-groupes/publier?mode=assistant&entree=voix");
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
  const r = await apiJson<{ besoins: { id: string }[] }>(page, "POST", "/v1/ag/besoins", { confirmation: true, cleIdempotence: `e2e-${unique()}`, besoins: [{ type: "gouttiere", attributs: { matiere: "zinc", developpe: "33" }, quantite: 40, unite: "m", reception: "livraison", lieu: `${zone().ville} (${zone().cp})`, dateBesoin: jourDans(40) }] });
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
  // Le lot Électricité : un compte de test (Greg, 25 décembre 2026, les autres métiers sont fermés aux comptes normaux).
  await voirTousLesMetiers(page, (await inscrire(page)).email);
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
  // Depuis la fiche du quantitatif, la carte du groupé (Greg, 7 décembre 2026) ; ici, l'écran de choix d'une liste.
  await page.goto(`/chantiers/${q.body.projetId}`);
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026, nuit) : la carte du groupé est remplacée par l'étiquette « Dispo en groupé ».
  await expect(page.getByRole("link", { name: "Dispo en groupé" }).first()).toBeVisible();
  await page.goto(`/achats-groupes/quantitatif/${q.body.projetId}`);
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
  // LIVRAISON TOUJOURS (Greg, 12 décembre 2026) : plus de « Livré sur chantier / Retrait au dépôt », un seul champ, au
  // clavier numérique, et la phrase d'aide.
  await expect(page.getByRole("radio", { name: /Livré sur chantier|Retrait au dépôt/ })).toHaveCount(0);
  await expect(page.getByText(/Il manque livraison ou retrait/)).toHaveCount(0);
  await expect(page.getByLabel("Code postal du chantier")).toHaveAttribute("inputmode", "numeric");
  await expect(page.getByText("Sert au négoce pour chiffrer la livraison. Il reste privé.")).toBeVisible();
  await page.getByLabel("Code postal du chantier").fill(zone().cp);
  // Sessions : plus de date après le lieu ; on referme le clavier pour rendre la barre « Continuer ».
  await page.getByLabel("Code postal du chantier").blur();
  // Chaque article dit son groupé (Greg, 7 décembre 2026 : « trop de texte »).
  await expect(page.getByLabel("Code postal du chantier")).toHaveValue(zone().cp);
  // Greg, 12 décembre 2026 (capture iPhone) : « Revenir à la sélection » ne passe plus sous le ＋ jaune de la barre du bas.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    const revenir = (await page.getByRole("button", { name: "Revenir à la sélection" }).boundingBox())!;
    const plus = (await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Créer" }).boundingBox())!;
    expect(revenir.y + revenir.height).toBeLessThanOrEqual(plus.y);
  }
  await expect(page.getByText(/^Groupé du \d{1,2} \S+$/)).toHaveCount(2);
  // ANCIEN SUPPRIMÉ (30 novembre 2026) : plus aucun conditionnement à confirmer ; chaque article dans son unité de base.
  await expect(page.getByRole("button", { name: /^Confirmer \d+ .* par / })).toHaveCount(0);
  await expect(page.getByText(/palette|Conditionnement/)).toHaveCount(0);
  await page.getByText("Ton entreprise").waitFor();
  await page.getByText("Dirigeant", { exact: true }).click();
  await page.getByRole("checkbox", { name: /C'est un vrai besoin de mon entreprise/ }).check();
  await capture(page, "20-confirmer-2-besoins");
  await page.getByRole("button", { name: "Publier mes 2 articles" }).click();
  // Greg, 18 novembre 2026 : ce que j'ai lancé se retrouve dans Demandes › Groupées, avec la confirmation.
  await expect(page).toHaveURL(/\/demandes\?type=groupees&ajoutes=2/);
  await expect(page.getByRole("status").filter({ hasText: "Tes besoins sont confirmés" })).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "Groupées" }).getByText(/Session ouverte/)).toHaveCount(2);
  await capture(page, "21-mes-besoins-2");
  // Ancien supprimé (Greg, 7 décembre 2026) : la carte « Articles déjà engagés » (« … ne partent pas chez tes négoces »).
  await page.goto(`/chantiers/${q.body.projetId}`);
  await expect(page.getByRole("list", { name: "Articles déjà engagés" })).toHaveCount(0);
  // Les deux lignes sont au groupé.
  const lignes = await apiJson<{ lignes: { texte: string }[] }>(page, "GET", `/v1/ag/projects/${q.body.projetId}/lignes`);
  expect(lignes.body.lignes.filter((l) => l.texte === "Déjà dans un achat groupé")).toHaveLength(2);
});

test("groupé depuis la liste (Greg, 7 décembre 2026) : « Précise… » seulement sur le catalogue actif ; la carte « Ton chantier n'est pas pressé ? » ; la demande aux négoces n'est jamais bloquée", async ({ page }) => {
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

  // Liste 1 : la carte propose le groupé ; « Demander les prix » part tout de suite (plus de question avant).
  await ouvrirListe();
  // « Précise pour l'ajouter au groupé » seulement sur l'ardoise du catalogue actif qui attend son choix ; jamais sur
  // l'écran sous-toiture, que le groupé ne prend pas. Le mot « regroupement » n'est plus à l'écran (Greg, 7 décembre 2026).
  await expect(page.getByText("Précise pour l'ajouter au groupé")).toHaveCount(1);
  await expect(page.locator('[id^="ligne-"]').filter({ hasText: /Écran sous-toiture/ }).getByText("Précise pour l'ajouter au groupé")).toHaveCount(0);
  await expect(page.getByText(/regroupement/i)).toHaveCount(0);
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026, liste allégée, discussion Quantitatif) : plus de carte du groupé sur la liste ;
  // chaque ligne que le groupé prend a son étiquette « Dispo en groupé » (l'ardoise 32 × 22 et la volige, pas l'écran).
  await expect(page.getByRole("region", { name: "Achat groupé" })).toHaveCount(0);
  const dispo = (nom: RegExp) => page.getByRole("listitem").filter({ has: page.getByRole("button", { name: nom }) }).getByRole("link", { name: "Dispo en groupé" });
  await expect(page.getByRole("link", { name: "Dispo en groupé" })).toHaveCount(2);
  await expect(dispo(/^Modifier : Écran sous-toiture/)).toHaveCount(0);
  await capture(page, "30-dispo-en-groupe");
  // Ancien supprimé : la question « … peuvent partir dans l'achat groupé. Tu les ajoutes ? » au clic sur « Demander les prix ».
  await demanderLesPrix(page);
  await expect(page.getByRole("dialog", { name: "Achat groupé" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "À qui j'envoie la liste ?" })).toBeVisible();
  expect((await apiJson<{ enCours: unknown[] }>(page, "GET", "/v1/ag/besoins")).body.enCours).toHaveLength(0);

  // Liste 2 : « Ajouter au groupé » : les deux lignes arrivent cochées, à « Vérifie et valide ».
  const q = await ouvrirListe();
  // « Dispo en groupé » sur une ligne : « Vérifie et valide » avec cette ligne cochée, puis retour au chantier.
  for (const [nom, premier] of [[/^Modifier : Ardoise naturelle 32x22/, true], [/^Modifier : Volige/, false]] as const) {
    await dispo(nom).click();
    await expect(page.getByRole("heading", { name: "Vérifie et valide" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Besoins à confirmer" }).getByRole("listitem")).toHaveCount(1);
    await page.getByLabel("Code postal du chantier").fill(zone().cp);
    await page.getByLabel("Code postal du chantier").blur();
    await expect(page.getByText(/^Groupé du \d{1,2} \S+$/)).toHaveCount(1);
    if (premier) {
      // Le rôle se déclare une fois : au second article, il est déjà connu.
      await page.getByText("Ton entreprise").waitFor();
      await page.getByText("Dirigeant", { exact: true }).click();
    }
    await page.getByRole("checkbox", { name: /C'est un vrai besoin de mon entreprise/ }).check();
    if (premier) await capture(page, "31-verifie-et-valide");
    await page.getByRole("button", { name: "Publier mon besoin" }).click();
    await expect(page).toHaveURL(new RegExp(`/chantiers/${q.projetId}$`));
  }
  // Chaque ligne au groupé le dit dans la liste (Greg, 7 décembre 2026) : « Aussi dans le groupé du [date] ».
  await expect(page.getByText(/^Aussi dans le groupé du \d{1,2} \S+$/)).toHaveCount(2);
  await capture(page, "32-deja-au-groupe");
  expect((await apiJson<{ enCours: unknown[] }>(page, "GET", "/v1/ag/besoins")).body.enCours).toHaveLength(2);
  // La demande aux négoces part toujours, pour le reste : rien ne la bloque.
  await demanderLesPrix(page);
  await expect(page.getByRole("heading", { name: "À qui j'envoie la liste ?" })).toBeVisible();
  const negoces = (await apiJson<{ items?: { id: string }[] } | { id: string }[]>(page, "GET", "/v1/suppliers")).body;
  const ids = (Array.isArray(negoces) ? negoces : (negoces.items ?? [])).map((n) => n.id);
  const tri = await apiJson<{ groupes: { lignes: string[] }[] }>(page, "POST", `/v1/projects/${q.projetId}/price-requests/repartition`, { supplierIds: ids });
  expect(tri.status).toBe(200);
  const lignes = tri.body.groupes.flatMap((g) => g.lignes).join(" | ");
  // RÈGLE CHANGÉE (Greg, 7 décembre 2026, fin de « une ligne, un seul circuit ») : les ardoises et la volige au groupé
  // partent AUSSI chez les négoces ; l'artisan compare et choisit.
  expect(lignes).toMatch(/32 ?[x×] ?22/);
  expect(lignes).toMatch(/Volige/);
  expect(lignes).toMatch(/Crochets/);
  // Plus rien à proposer : les deux lignes sont déjà au groupé.
  const apres = await apiJson<{ lignes: { opportunite?: string | null; mention: string }[] }>(page, "GET", `/v1/ag/projects/${q.projetId}/lignes`);
  expect(apres.body.lignes.filter((l) => l.mention === "deja_groupe")).toHaveLength(2);
  expect(apres.body.lignes.filter((l) => l.opportunite === "rejoindre" || l.opportunite === "proposer")).toHaveLength(0);
});

test("article déjà envoyé aux négoces : il se coche sans question et rejoint le groupé (RÈGLE CHANGÉE, Greg, 7 décembre 2026)", async ({ page }) => {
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
  // Avant : la question « Déjà envoyé à tes négoces. Tu veux quand même… ? » (16 novembre). Ancien supprimé : plus de question.
  await page.goto(`/achats-groupes/quantitatif/${q.body.projetId}`);
  await expect(page.getByRole("heading", { name: "Quels articles grouper ?" })).toBeVisible();
  await expect(page.getByText("Déjà envoyé à tes négoces", { exact: true })).toBeVisible();
  const caseArticle = page.getByRole("checkbox");
  await expect(caseArticle).toHaveCount(1);
  await caseArticle.click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByText(/Tu veux quand même/)).toHaveCount(0);
  await expect(caseArticle).toBeChecked();
  await capture(page, "22-deja-envoye-sans-question");
  // Le parcours habituel jusqu'à la validation.
  await page.getByRole("button", { name: "Continuer avec 1 article" }).click();
  await expect(page.getByRole("heading", { name: "Vérifie et valide" })).toBeVisible();
  await page.getByLabel("Code postal du chantier").fill(zone().cp);
  // Sessions : plus de date après le lieu ; on referme le clavier pour rendre la barre « Continuer ».
  await page.getByLabel("Code postal du chantier").blur();
  await page.getByText("Ton entreprise").waitFor();
  await page.getByText("Dirigeant", { exact: true }).click();
  await page.getByRole("checkbox", { name: /C'est un vrai besoin de mon entreprise/ }).check();
  await page.getByRole("button", { name: "Publier mon besoin", exact: true }).click();
  await expect(page).toHaveURL(/\/demandes\?type=groupees&ajoutes=1$/);
  // La ligne reste dans sa demande individuelle (toujours envoyée), et elle est dans le besoin groupé.
  const apres = (await apiJson<{ lignes: { texte: string }[] }>(page, "GET", `/v1/ag/projects/${q.body.projetId}/lignes`)).body.lignes;
  expect(apres[0]!.texte).toBe("Déjà dans un achat groupé");
  // La liste du chantier le dit sur la ligne, et la demande au négoce reste telle quelle.
  await page.goto(`/chantiers/${q.body.projetId}`);
  await expect(page.getByText(negoceNom).first()).toBeVisible();
});

test("COMPTE NEUF (Greg, 8 décembre 2026) : onboarding sur l'accueil après l'e-mail, le prochain groupé sur l'accueil, le SIRET vérifié DANS la feuille « Ajouter » sans perdre la quantité ni le lieu, une phrase sous le bouton grisé, puis modifier et retirer", async ({ page }) => {
  test.setTimeout(240_000);
  const dep = zone().cp.slice(0, 2);
  await ouvrirCatalogueDeTest(page, zone().cp);
  // Inscription comme un couvreur qui découvre : la carte, le métier, l'e-mail et le portable.
  await page.removeLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }));
  const email = `neuf-${unique()}@example.fr`;
  await page.goto("/commencer");
  await page.locator('path[data-region="53"]').click();
  await page.locator(`g[data-departement="${dep}"]`).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: /^Couvreur\b/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Nom de ton entreprise").fill("Toitures Martin");
  await page.getByLabel("Ton e-mail").fill(email);
  await page.getByLabel("Choisis ton mot de passe").fill("un-mot-de-passe-solide");
  await page.getByLabel("Ton portable").fill("06 12 34 56 78");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Essayer Mobiiz" }).click();
  await expect(page.getByRole("heading", { name: "Vérifie ton e-mail." })).toBeVisible();
  await confirmerEmail(page, email);
  // L'onboarding s'ouvre sur l'accueil, avant tout autre écran (plus par-dessus « Nouveau quantitatif »).
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  const tour = page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" });
  await expect(tour).toBeVisible();
  await capture(page, "neuf-1-onboarding-accueil");
  await tour.getByRole("button", { name: "Passer", exact: true }).filter({ visible: true }).first().click();
  // L'accueil : le prochain groupé du catalogue du département, plus « Aucun achat groupé en cours ».
  // Le prochain groupé du catalogue (« Groupé du 23 déc. · Ardoise… ») ; si un groupé est déjà en cours dans le
  // département (même base que les autres parcours), la carte invite à le rejoindre. Sur téléphone (accueil allégé, Greg,
  // 11 décembre 2026) : « Groupés près de toi », la pastille et la date de clôture.
  const telN = (page.viewportSize()?.width ?? 1280) < 1024;
  const carte = page.getByRole("region", { name: telN ? "Groupés près de toi" : "Achats groupés" });
  if (telN) await expect(carte.getByText(/^(Groupé en cours|Clôture proche)$/)).toBeVisible();
  else await expect(carte.getByText(/^Groupé du \d+ \S+$/).or(carte.getByText(/^Rejoins les couvreurs/)).first()).toBeVisible();
  await expect(carte.getByText(/Aucun achat groupé en cours|Publie ton besoin/)).toHaveCount(0);
  await capture(page, "neuf-2-accueil");
  await page.goto("/achats-groupes");
  // Sur petit écran, le mois abrégé.
  if ((page.viewportSize()?.width ?? 1000) <= 430) await expect(page.getByText(/^Groupé du \d+ \S+\. · /).first()).toBeVisible();
  // « Ajouter » : la quantité et le lieu, puis l'entreprise à vérifier ; le bouton grisé dit ce qui manque.
  await page.getByRole("list", { name: /^Articles : / }).first().getByRole("button", { name: /^Ajouter/ }).first().click();
  const feuille = page.getByRole("dialog").last();
  for (const sel of await feuille.locator("select").all()) await sel.selectOption({ index: 1 });
  await feuille.getByRole("textbox", { name: /Combien/ }).or(feuille.getByRole("spinbutton")).first().fill("500");
  await feuille.getByLabel("Code postal du chantier").fill(zone().cp);
  await feuille.getByRole("checkbox").last().check();
  const ajouter = feuille.getByRole("button", { name: /^Ajouter 500/ });
  await expect(ajouter).toBeDisabled();
  await expect(feuille.getByRole("status").filter({ hasText: "Complète ton entreprise ci-dessus." })).toBeVisible();
  // Une seule étape (Greg, 8 décembre 2026) : le SIRET se tape tout de suite, sans « Vérifier mon SIRET » à ouvrir.
  await expect(feuille.getByRole("link", { name: "Vérifier mon SIRET" })).toHaveCount(0);
  await expect(feuille.getByRole("button", { name: "Vérifier mon SIRET" })).toHaveCount(0);
  await expect(feuille.getByText("Tu ne commandes rien", { exact: false })).toBeVisible();
  await feuille.getByLabel("SIRET de ton entreprise").fill("73282932000074");
  const prenom = feuille.getByLabel("Ton prénom");
  if (await prenom.isVisible()) await prenom.fill("Yann");
  await capture(page, "neuf-3-siret-dans-la-feuille");
  await feuille.getByRole("button", { name: /^C'est bien mon (entreprise|numéro)$/ }).click();
  await expect(feuille.getByText(/vérifié auprès de l'INSEE/)).toBeVisible({ timeout: 15_000 });
  // Rien de perdu : la quantité et le lieu sont toujours là.
  await expect(feuille.getByRole("textbox", { name: /Combien/ }).or(feuille.getByRole("spinbutton")).first()).toHaveValue("500");
  await expect(feuille.getByLabel("Code postal du chantier")).toHaveValue(zone().cp);
  // « Dirigeant » s'enregistre d'un toucher, sans bouton « Enregistrer ».
  await feuille.getByRole("radio", { name: "Dirigeant" }).check();
  await expect(feuille.getByRole("button", { name: "Enregistrer" })).toHaveCount(0);
  await expect(ajouter).toBeEnabled();
  await ajouter.click();
  await expect(page.getByText("Ajouté : 500 ardoises", { exact: false }).first()).toBeVisible();
  await capture(page, "neuf-4-ajoute");
  // Sur téléphone, le premier article ajouté propose d'installer Mobiiz, un court instant après : on la referme AVANT de
  // changer d'écran (fermée après, elle retire son étape d'historique et ramènerait à l'écran d'avant).
  if (telN) {
    const installer = page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
    await installer.waitFor({ state: "visible", timeout: 3000 }).catch(() => undefined);
    if (await installer.isVisible()) await installer.getByRole("button", { name: /^(J'ai compris|Plus tard)$/ }).first().click();
    await expect(installer).toHaveCount(0);
  }
  // Modifier sur place, puis retirer.
  const mesBesoins = page.getByRole("region", { name: "Mes besoins en cours" });
  await mesBesoins.getByRole("button", { name: /^Ajouter 100/ }).first().click();
  await expect(mesBesoins.getByRole("textbox").first()).toHaveValue("600");
  await mesBesoins.getByRole("link", { name: /^Voir/ }).first().click();
  await page.getByRole("button", { name: "Retirer", exact: true }).click();
  await page.getByText("Besoin annulé").click();
  await page.getByRole("button", { name: "Confirmer le retrait" }).click();
  await expect(page.getByText("Besoin retiré. Ton historique est conservé.")).toBeVisible();
});

test("le bas de chaque page reste visible au-dessus de la barre et du « + » (Greg, 8 décembre 2026, iPhone dans Safari)", async ({ page }, info) => {
  test.skip(info.project.name === "ordinateur", "la barre du bas est celle du téléphone");
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await inscrire(page);
  for (const chemin of ["/", "/achats-groupes", "/demandes", "/messages", "/compte"]) {
    await page.goto(chemin);
    await expect(page.getByRole("button", { name: "Créer" })).toBeVisible();
    await page.waitForTimeout(800);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(400);
    // Le bas du dernier contenu de la page, et le haut du « + » (qui dépasse de la barre).
    const mesure = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      let bas = 0;
      let qui = "";
      for (const el of main.querySelectorAll("*")) {
        const s = getComputedStyle(el);
        if (s.position === "fixed" || s.visibility === "hidden" || s.display === "none" || el.closest("[data-barre-action], [role=dialog]")) continue;
        // Le contenu d'un bloc replié (« Comment ça marche ? » fermé) n'est pas affiché.
        const replie = el.closest("details:not([open])");
        if (replie && !el.closest("summary")) continue;
        const r = el.getBoundingClientRect();
        // Un contenu replié (masqué par un parent qui coupe ce qui dépasse) ne compte que pour sa partie visible.
        let fin = r.bottom;
        for (let p = el.parentElement; p && p !== main; p = p.parentElement) {
          if (getComputedStyle(p).overflowY !== "visible") fin = Math.min(fin, p.getBoundingClientRect().bottom);
        }
        if (r.height > 0 && r.width > 0 && fin > r.top && fin > bas) {
          bas = fin;
          qui = `${el.tagName}.${String(el.className).slice(0, 80)} « ${(el.textContent ?? "").trim().slice(0, 40)} »`;
        }
      }
      const plus = document.querySelector('[aria-label="Créer"]')!.getBoundingClientRect();
      return { bas: Math.round(bas), plus: Math.round(plus.top), qui, haut: document.documentElement.scrollHeight, y: window.scrollY, vh: window.innerHeight };
    });
    expect(mesure.bas, `dernier contenu caché sous le « + » sur ${chemin} : ${JSON.stringify(mesure)}`).toBeLessThanOrEqual(mesure.plus - 16);
  }
});
