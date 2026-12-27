import { parlerDepuisLaListe } from "./modifier-ma-liste";
import fs from "node:fs";
import path from "node:path";
import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { boutonsDeLaQuestion, carteHabitudes, passerLaCarteDesHabitudes, calculerEtVoirMaListe, revenirAuxFeuilles, calculerMaListe, lancerLeCalcul, carteSuggestions, ecrireDansLaDiscussion, passerLesSuggestions, repondreAuxQuestions, SORTIE_DE_VENTILATION, voirMaListe, zoneDesQuestions, continuerQuandLesSuggestionsSOuvrent } from "./discussion";
import { voirTousLesMetiers } from "./confirmer-email";
import { confirmerAnalyseDoffice, garderFenetreAnalyse } from "./confirmer-analyse";

/** Le titre de la landing (Greg, 12 décembre 2026 : les achats groupés d'abord). */
// RÈGLE CHANGÉE (Greg, 26 décembre 2026) : le quantitatif en tête (avant : « Groupe tes achats entre artisans… »).
const HERO_LANDING = "Ton quantitatif, simple et rapide.";

test.beforeEach(async ({ page }) => {
  await confirmerAnalyseDoffice(page);
});

// Lot final, point 1 : au premier envoi, « Avant d'envoyer » (SIRET, prénom, portable) se remplit tout seul dans ces parcours.
test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Avant d'envoyer" }), async () => {
    const d = page.getByRole("dialog", { name: "Avant d'envoyer" });
    await d.getByLabel("SIRET de ton entreprise").fill("73282932000074");
    if (!(await d.getByLabel("Ton prénom").inputValue())) await d.getByLabel("Ton prénom").fill("Jean");
    await d.getByLabel("Ton portable").fill("06 12 34 56 78");
    await d.getByRole("button", { name: "Continuer" }).click();
    await d.waitFor({ state: "detached" });
  });
});


/**
 * LE GUIDE DU PREMIER LANCEMENT (Greg, 24 octobre 2026) s'ouvre par-dessus l'app une fois par compte : chaque parcours le
 * passe dès qu'il paraît (« Passer »), sauf le test du guide, qui retire ce réflexe.
 */
async function passeGuide(page: Page): Promise<Page> {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  return page;
}

test.beforeEach(async ({ page }) => {
  await passeGuide(page);
});

/** Adresse unique par exécution : les tests ne dépendent pas de l'état de la base. */
/** Photo minimale (1 px, PNG valide). */
const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Captures pour le compte rendu (`UX_CAPTURES=<dossier>`) ; rien sans la variable. */
async function captureUx(page: Page, nom: string) {
  const dossier = process.env.UX_CAPTURES;
  if (!dossier) return;
  fs.mkdirSync(dossier, { recursive: true });
  await page.screenshot({ path: path.join(dossier, `${test.info().project.name}-${nom}.png`) });
}

async function signUp(page: Page, email = `artisan-${unique()}@example.fr`) {
  await page.goto("/");
  // Sans session : la page publique, puis « Créer un compte » mène à l'inscription.
  // Landing « niveau studio » (Greg, 26 octobre 2026) : l'accroche.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HERO_LANDING);
  // L'aperçu WhatsApp : écrit dès le serveur avec l'adresse du site, jamais vercel.app.
  const html = await (await page.request.get("/")).text();
  expect(html).toContain(`<meta property="og:image" content="${new URL("/marque/partage.png", page.url()).href}"`);
  // RÈGLE CHANGÉE (nouvel onboarding, 19 novembre 2026) : le bouton de la landing (« Essayer gratuitement » depuis le
  // 12 décembre 2026) mène à la carte (`/commencer`, son parcours a sa série, `onboarding.spec.ts`) ; ces parcours gardent
  // l'inscription complète, toujours servie à `/inscription`.
  await page.getByRole("link", { name: "Essayer gratuitement" }).first().click();
  await expect(page).toHaveURL(/\/commencer/);
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill("Toitures Martin");
  // Seule question métier : un appui (ici un couvreur).
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  // Bloc 6 : la case CGU est obligatoire ; cochée, l'acceptation est enregistrée avec le compte.
  await expect(page.getByRole("button", { name: "Créer mon compte" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  // R7 (Greg, 27 octobre 2026) : l'écran dédié « Voici ton adresse Mobiiz : … » avant l'accueil.
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
  await page.getByRole("button", { name: "C'est compris" }).click();
  // L'accueil, ou d'abord le guide du premier lancement (qui rend la page derrière inerte).
  await expect(page.getByRole("heading", { name: /^(Bonjour Jean|Paie tes matériaux moins cher)/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
  return email;
}

/** La réponse précédente s'enregistre encore (boutons « aria-busy ») : on attend que la liste soit au repos. */
async function settle(page: Page) {
  await expect(page.getByRole("region", { name: "Liste des fournitures" }).locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
}

/**
 * §49.8 : UNE LIGNE ORANGE SE RÈGLE DANS SA CARTE, D'UN GESTE. « C'est bon » / « Garder » / « Oui » s'il y en a, sinon le
 * premier choix, sinon le petit champ (« 2 », OK). Jamais un autre écran.
 */
async function settleCard(page: Page, card: ReturnType<Page["getByRole"]>) {
  const yes = card.getByRole("button", { name: /^(C'est bon|Garder|Oui)/ }).first();
  const input = card.getByRole("textbox");
  if (await yes.isVisible()) await yes.click();
  else if (await input.isVisible()) {
    await input.fill("2");
    await card.getByRole("button", { name: "OK" }).click();
  } else await card.getByRole("group").getByRole("button").first().click();
  await settle(page);
}

/** Une ligne ouverte passe au premier plan, le reste flouté (§50.7) : un tap sur le flou la referme. */
async function closeOpenLine(page: Page) {
  const voile = page.getByRole("button", { name: "Fermer la ligne ouverte" });
  if (await voile.isVisible()) await voile.click({ position: { x: 5, y: 5 } });
  await expect(voile).toHaveCount(0);
}

/** La page des fournitures (`?vue=fournitures`) : ouverte d'elle-même à l'arrivée des matériaux, sinon d'un appui sur le chantier. */
async function openList(page: Page) {
  const listPage = page.getByRole("region", { name: "Page des fournitures" });
  await expect(page.getByRole("region", { name: /^(Page des fournitures|Liste de matériaux)$/ }).first()).toBeVisible();
  if (await listPage.isVisible()) return;
  await page.getByRole("region", { name: "Liste de matériaux" }).getByRole("button").first().click();
  await expect(listPage).toBeVisible();
}

/** Retour au fil du chantier (ce que BatiClair a compris, la barre de message, les fournisseurs). */
async function backToSite(page: Page) {
  await page.getByRole("region", { name: "Page des fournitures" }).getByRole("button", { name: "Retour au chantier" }).click();
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toHaveCount(0);
}

/**
 * LA LISTE DES FOURNITURES : tant qu'il reste de l'orange, l'artisan règle la première carte orange d'un geste, sans
 * quitter la liste (§49.8) ; fini quand le gros bouton dit « Demander les prix à mes négoces ».
 */
async function confirmDoubts(page: Page) {
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  for (let i = 0; i < 40; i++) {
    await settle(page);
    // §50.7 : une ligne orange garde son point et sa raison ; un tap l'ouvre, ses boutons se règlent là.
    const orange = list.getByRole("listitem").filter({ has: page.getByRole("img", { name: "à vérifier" }) }).first();
    if (!(await orange.isVisible())) {
      await closeOpenLine(page);
      await expect(list.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
      return;
    }
    await settleCard(page, await openRow(orange));
  }
}

/** §50.7 : une ligne du document s'ouvre d'un tap ; ouverte, elle porte ses boutons (« Régler : … »). */
async function openRow(row: Locator) {
  const opener = row.getByRole("button", { name: /^(Modifier|Fermer) : / }).first();
  if ((await opener.getAttribute("aria-expanded")) !== "true") await opener.click();
  return row.getByRole("group", { name: /^Régler : / });
}

/**
 * Un chantier déjà nommé (client, adresse) : créé par la porte de l'API, comme le ferait un partenaire. Dans l'app,
 * « Nouveau chantier » n'a plus qu'une action, déposer le PDF (§48) : le test « depuis le + » la couvre.
 */
/** Le menu derrière l'initiale de l'artisan (en haut à droite) : Mes fournisseurs, Mon compte, l'essai sur un chantier fictif. */
async function menuArtisan(page: Page, entree: string) {
  // Menu du compte raccourci (Greg, 12 novembre 2026, dossier de corrections UX, point 9) : il ne garde que « Profil et
  // paramètres », l'abonnement, l'administration si autorisée et la déconnexion. « Mes négoces » s'ouvre depuis les
  // quantitatifs ; le guide et le chantier fictif depuis « Profil et paramètres ».
  if (entree === "Essayer avec un chantier fictif" || entree === "Revoir le guide") {
    await page.getByRole("button", { name: "Mon menu" }).click();
    await page.getByRole("menuitem", { name: "Profil et paramètres" }).click();
    await page.getByRole("link", { name: /^Guide et chantier fictif/ }).click();
    await page.getByRole("button", { name: entree }).click();
    return;
  }
  // Greg, 14 décembre 2026 : « Mes négoces » revient dans le menu (ses fournisseurs : ajouter, modifier, retirer).
  if (entree === "Mes négoces") {
    await page.getByRole("button", { name: "Mon menu" }).click();
    await page.getByRole("menuitem", { name: /^Mes négoces/ }).click();
    return;
  }
  const nom = entree === "Mon compte" ? "Profil et paramètres" : entree === "Mon abonnement" ? "Abonnement, factures et reçus" : entree;
  await page.getByRole("button", { name: "Mon menu" }).click();
  await page.getByRole("menuitem", { name: nom }).click();
}

async function createProject(page: Page, name: string, client: string, address: string) {
  const id = await page.evaluate(
    async (body) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const res = await fetch("/v1/projects", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) },
        body: JSON.stringify(body),
      });
      return res.ok ? ((await res.json()) as { id: string }).id : null;
    },
    { name, clientName: client || null, address: address || null, trade: null },
  );
  expect(id, "chantier créé").not.toBeNull();
  await page.goto(`/chantiers/${id}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  return id!;
}

/**
 * §48 : après la lecture, les questions de comptoir (toutes d'un coup, avant le calcul) ; « Calculer ma liste » les
 * laisse en orange. Sans question, le calcul part tout seul. Fini quand la liste des fournitures est à l'écran.
 */
async function passQuestions(page: Page) {
  // La page des fournitures : la liste, ou d'abord « par logement » pour un chantier de plusieurs logements.
  const list = page.getByRole("region", { name: "Page des fournitures" });
  const questions = page.getByRole("region", { name: "Les questions" });
  const voir = page.getByRole("button", { name: "Voir ma liste", exact: true });
  await expect(list.or(questions).or(voir).first()).toBeVisible({ timeout: 60_000 });
  if (await questions.isVisible()) {
    // Une question à la fois (Greg, 16 novembre 2026) : « Je façonne » sur un façonnage, sinon la valeur par défaut.
    await repondreAuxQuestions(page);
    await calculerEtVoirMaListe(page);
  } else if (await voir.isVisible()) await voir.click();
  await expect(list).toBeVisible({ timeout: 60_000 });
}

/**
 * Le départ d'un nouveau quantitatif sur l'accueil d'un nouvel artisan : sur ordinateur la grande carte « Nouveau
 * quantitatif » ; sur téléphone (accueil allégé, Greg, 11 décembre 2026), « Fais ton premier quantitatif » et « Commencer ».
 */
function departQuantitatif(page: Page) {
  return (page.viewportSize()?.width ?? 1280) < 1024
    ? page.getByRole("region", { name: "Fais ton premier quantitatif" }).getByRole("link", { name: "Nouveau quantitatif" })
    : page.getByRole("region", { name: "Nouveau quantitatif" }).getByRole("link", { name: "Nouveau quantitatif" });
}

test("un artisan crée son compte et son premier chantier depuis le +", async ({ page }) => {
  await signUp(page);
  // En haut à gauche, le logo Mobiiz, plus le nom de l'entreprise (Greg, 9 décembre 2026) ; sur ordinateur, il est dans
  // la colonne de gauche.
  await expect(page.getByRole("img", { name: "Mobiiz" }).filter({ visible: true }).first()).toBeVisible();
  await expect(departQuantitatif(page)).toBeVisible();

  // Le « + » : un nouveau chantier = déposer un fichier, rien d'autre à remplir (§48).
  // Recentrage (25 octobre 2026) : plus de « + » au centre de la barre ; le gros bouton « Nouveau chantier » de l'accueil.
  await page.goto("/");
  await departQuantitatif(page).click();
  await expect(page).toHaveURL(/\/chantiers\/nouveau(\?mode=assistant)?$/);
  // Ancien supprimé (Greg, 13 décembre 2026) : la carte « Mobiiz m'aide » ; l'assistant s'ouvre par son adresse (et par
  // « Déposer mon devis » ou « À la voix »).
  await expect(page.getByRole("link", { name: /Mobiiz m'aide/ })).toHaveCount(0);
  await page.evaluate(() => location.replace("/chantiers/nouveau?mode=assistant"));
  await expect(page).toHaveURL(/mode=assistant$/);
  // Deux parcours reliés (Greg, 7 novembre 2026) : une conversation ; le « + » ouvre « Ajouter » (photo, document,
  // catalogue), avec l'information de l'analyse en une phrase et son détail dans une fenêtre.
  await page.getByRole("button", { name: "Ajouter : photo de ton toit, de ton devis ou de tes notes, ou document" }).click();
  await expect(page.getByText("Choisir un document", { exact: true })).toBeVisible();
  await expect(page.getByText("MOBIIZ prépare une première liste. Tu pourras tout vérifier et modifier.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Besoin d'un coup de main ?" })).toHaveCount(0);
  await page.getByRole("button", { name: "Comment fonctionne l'analyse ?" }).click();
  const coupDeMain = page.getByRole("dialog", { name: "Comment fonctionne l'analyse ?" });
  await expect(coupDeMain.getByText(/^L'IA peut t'aider à extraire les matériaux de ton devis, mais le résultat dépend de la qualité et de la précision du document\./)).toBeVisible();
  await expect(coupDeMain.getByText(/Pense à toujours vérifier et corriger ta liste avant de l'utiliser\.$/)).toBeVisible();
  await coupDeMain.getByRole("button", { name: "Fermer" }).click();
  await page.getByRole("dialog", { name: "Ajouter" }).getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByLabel("Nom du chantier")).toHaveCount(0);
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  // Le chantier est créé au dépôt ; la lecture part d'elle-même, sans champ « précisions » ni bouton à toucher.
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/);
  await expect(page.getByRole("button", { name: "Lire le devis" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Ajouter des informations sur le chantier/ })).toHaveCount(0);
  await passQuestions(page);
  // Retour du fondateur (2026-10-09) : ni bandeau « L'IA peut se tromper… », ni gros bouton « Corriger » sur les cartes.
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible();
  await expect(page.getByText("L'IA peut se tromper", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Corriger : / })).toHaveCount(0);

  // §50.4 : le titre du chantier rouvre le devis ; le nom se change par « Modifier le chantier ».
  await expect(page.getByRole("button", { name: /^Ouvrir le devis : / })).toBeVisible();
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  await page.getByRole("menuitem", { name: "Modifier le chantier" }).click();
  await page.getByLabel("Nom du chantier").fill("Toiture Dupont");
  // « Enregistrer pour plus tard » (carte « Ton quantitatif est prêt ») est aussi à l'écran : le nom exact.
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Toiture Dupont" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Toiture Dupont" })).toBeVisible();

  // Retour depuis la fiche : jamais vers le dépôt (il a été remplacé par le chantier).
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page).not.toHaveURL(/\/chantiers\/nouveau/);
  await page.goto("/chantiers?vue=suivi");
  await expect(page.getByRole("link", { name: /^Toiture Dupont/ })).toBeVisible();
});

test("un client appelle : on retrouve son chantier, et Retour garde la recherche", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Réfection toiture", "M. Dupont", "12 rue des Ardoisiers, Vannes");
  await createProject(page, "Extension garage", "Mme Moreau", "3 impasse du Port, Auray");

  // Recherche sans accent ni majuscule (l'ancien accueil et sa case de recherche sont supprimés le 30 novembre 2026).
  await page.goto("/chantiers?q=refection");
  await expect(page.getByRole("link", { name: /Réfection toiture/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Extension garage/ })).toHaveCount(0);

  // Au fil de la frappe dans la liste.
  const search = page.getByRole("searchbox");
  await search.fill("moreau");
  await expect(page).toHaveURL(/q=moreau/);
  await expect(page.getByRole("link", { name: /Extension garage/ })).toBeVisible();

  // Ouvrir la fiche puis Retour : la recherche est toujours là.
  await page.getByRole("link", { name: /Extension garage/ }).click();
  await expect(page.getByRole("heading", { name: "Extension garage" })).toBeVisible();
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page).toHaveURL(/q=moreau/);
  await expect(page.getByRole("searchbox")).toHaveValue("moreau");
  await expect(page.getByRole("link", { name: /Extension garage/ })).toBeVisible();
});

test("marquer terminé retire le chantier des « En cours » sans le perdre", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Bardage Lefèvre", "SCI Lefèvre", "Zone artisanale, Vannes");
  // Action secondaire : dans le menu « ••• » du chantier.
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  await page.getByRole("menuitem", { name: "Marquer terminé" }).click();
  await expect(page.getByText("Terminé", { exact: true })).toBeVisible();

  // Trois étiquettes (Greg, 24 décembre 2026) : Tous / En cours / Envoyés ; un ancien lien mène à « En cours ».
  await page.goto("/chantiers?statut=a-preparer");
  await expect(page.getByRole("heading", { name: "Mes demandes" })).toBeVisible();
  await expect(page.getByText("Aucun quantitatif en cours")).toBeVisible();
  await page.getByRole("button", { name: "Tous", exact: true }).click();
  await expect(page.getByRole("link", { name: /Bardage Lefèvre/ })).toBeVisible();
  // Étiquette « En cours » choisie, puis recherche : la recherche voit tout (PD-022).
  await page.getByRole("button", { name: "En cours", exact: true }).click();
  await page.getByRole("searchbox").fill("lefevre");
  await expect(page.getByRole("link", { name: /Bardage Lefèvre/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tous", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("« Mes listes » (Greg, 1er novembre 2026) : le « … » de chaque carte, jamais un geste caché ; « Marquer terminée » puis « Remettre en cours »", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Le Bris", "M. Le Bris", "Quimper");
  await createProject(page, "Zinguerie Morvan", "Mme Morvan", "Brest");
  await page.goto("/chantiers?statut=a-preparer");
  const bris = page.getByRole("link", { name: /^Toiture Le Bris/ });
  await expect(bris).toBeVisible();
  // La carte dit son lieu, sa date et son statut ; le « … » est un vrai bouton, au clavier comme au doigt.
  const menu = page.getByRole("button", { name: "Actions : Toiture Le Bris" });
  await menu.focus();
  await page.keyboard.press("Enter");
  const actions = page.getByRole("menu", { name: "Actions : Toiture Le Bris" });
  await expect(actions.getByRole("menuitem")).toHaveText(["Ouvrir", "Marquer terminée", "Supprimer définitivement"]);
  await actions.getByRole("menuitem", { name: "Marquer terminée" }).click();
  await expect(bris).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Zinguerie Morvan/ })).toBeVisible();
  await page.getByRole("button", { name: "Tous", exact: true }).click();
  await expect(bris).toBeVisible();
  await expect(bris).toContainText("Terminée");
  await page.getByRole("button", { name: "Actions : Toiture Le Bris" }).click();
  await page.getByRole("menuitem", { name: "Remettre en cours" }).click();
  await expect(bris).toContainText("En cours");
  await page.getByRole("button", { name: "En cours", exact: true }).click();
  await expect(bris).toBeVisible();
  // Un simple appui ouvre toujours la liste.
  await bris.click();
  await expect(page.getByRole("heading", { name: "Toiture Le Bris" })).toBeVisible();
});

test("déconnexion puis reconnexion ramène à la page demandée", async ({ page }) => {
  const email = await signUp(page);
  await page.goto("/compte/entreprise");
  // §52 (mission du fondateur, 2026-10-19) : « Métiers couverts », l'état de chaque métier, replié. RÈGLE CHANGÉE (Greg,
  // 25 décembre 2026) : seuls les métiers ouverts y sont (avant : « Voir les 25 métiers »).
  await page.getByText(/^Voir (le métier|les \d+ métiers)$/).click();
  const metiers = page.getByRole("list", { name: "Métiers couverts" });
  await expect(metiers.getByRole("listitem").filter({ hasText: "Couverture" }).first()).toContainText("Relu par un artisan");
  await expect(metiers.getByRole("listitem").filter({ hasText: "Électricité" })).toHaveCount(0);
  // Profil et paramètres (1er novembre 2026) : « Se déconnecter » est dans « Informations personnelles ».
  await page.goto("/compte/informations");
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/connexion/);

  await page.goto("/chantiers?q=dupont");
  await expect(page).toHaveURL(/\/connexion\?retour=/);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("mauvais-mot-de-passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "incorrect" })).toContainText("E-mail ou mot de passe incorrect");
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/chantiers\?q=dupont/);
});

test("Menu ordinateur (Greg, 1er novembre 2026) : chaque lien du menu de gauche se lit, en sombre comme en clair (contraste AA, 4,5:1 au moins)", async ({ page }, info) => {
  test.skip(info.project.name !== "ordinateur", "le menu de gauche n'existe que sur ordinateur");
  await signUp(page);
  // Le guide du premier lancement, ouvert en retard sous charge, rend la page derrière lui inerte (aucun lien lisible) :
  // il est noté vu d'avance (série du 27 novembre 2026 : « 0 lien » pendant 20 s).
  await apiJson(page, "POST", "/v1/me/guide/vu");
  for (const theme of ["sombre", "clair"]) {
    await page.evaluate((t) => localStorage.setItem("mobiiz-theme", t), theme);
    await page.goto("/chantiers/nouveau?mode=assistant");
    const nav = page.getByRole("navigation", { name: "Navigation principale" });
    await expect(nav.getByRole("link").first()).toBeVisible();
    // Le menu doit être réellement affiché avant la mesure (un relevé pris trop tôt ne trouvait aucun lien visible).
    // « Affiché » se lit à la boîte du lien (largeur et hauteur réelles), pas à `offsetParent`, qui vaut null dès qu'un
    // parent est en position fixe selon le navigateur : deux séries complètes ont trouvé « 0 lien » ainsi, le menu étant
    // pourtant à l'écran. En cas d'échec, l'état exact des liens est dit.
    const affiches = () =>
      nav.getByRole("link").evaluateAll((liens) =>
        liens.map((l) => {
          const b = l.getBoundingClientRect();
          return { nom: (l.textContent ?? "").trim().slice(0, 20), affiche: b.width > 0 && b.height > 0 && getComputedStyle(l).visibility !== "hidden", sansParent: (l as HTMLElement).offsetParent === null };
        }),
      );
    // Sous charge (série complète, machine lente), le menu a mis plus de 5 s à revenir après le changement de thème :
    // on lui laisse 20 s, et le message d'échec dit l'état relevé au dernier essai, pas celui d'avant l'attente.
    let dernier: unknown[] = [];
    await expect
      .poll(async () => {
        const liens = await affiches();
        dernier = liens;
        return liens.filter((l) => l.affiche).length;
      }, { message: "liens du menu", timeout: 20_000 })
      .toBeGreaterThan(2)
      .catch((e: unknown) => {
        throw new Error(`${String(e)}\nliens du menu au dernier essai : ${JSON.stringify(dernier)}`);
      });
    // Sous charge, le menu peut se redessiner entre l'attente et la mesure (relevé à 0 lien juste après 3 visibles) :
    // la mesure se reprend jusqu'à lire plus de 2 liens.
    const mesurer = () => nav.getByRole("link").evaluateAll((liens) => {
      // N'importe quelle couleur CSS (rgb, oklab, color-mix) ramenée en [r, g, b, a] par un pixel de canevas.
      const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const rgb = (c: string) => {
        toile.clearRect(0, 0, 1, 1);
        toile.fillStyle = c;
        toile.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = toile.getImageData(0, 0, 1, 1).data;
        return [r!, g!, b!, a! / 255];
      };
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const x = v / 255;
          return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      // Le fond réel : le premier ancêtre qui a une couleur de fond opaque.
      const fond = (el: Element | null): number[] => {
        for (let e = el; e; e = e.parentElement) {
          const c = rgb(getComputedStyle(e).backgroundColor);
          if (c[3]! > 0.9) return c.slice(0, 3);
        }
        return [255, 255, 255];
      };
      return liens
        .filter((l) => {
          const b = l.getBoundingClientRect();
          return b.width > 0 && b.height > 0 && getComputedStyle(l).visibility !== "hidden";
        })
        .map((l) => {
          const texte = rgb(getComputedStyle(l).color);
          const a = texte[3] ?? 1;
          const f = fond(l);
          const melange = [0, 1, 2].map((i) => texte[i]! * a + f[i]! * (1 - a));
          const [l1, l2] = [lum(melange), lum(f)].sort((x, y) => y - x);
          return { nom: (l.textContent ?? "").trim(), ratio: (l1! + 0.05) / (l2! + 0.05) };
        });
    });
    let ratios: Awaited<ReturnType<typeof mesurer>> = [];
    await expect
      .poll(async () => (ratios = await mesurer()).length, { message: "liens mesurés", timeout: 20_000 })
      .toBeGreaterThan(2);
    for (const r of ratios) expect(r.ratio, `${theme} · ${r.nom}`).toBeGreaterThanOrEqual(4.5);
  }
});

test("Clair / Sombre (Greg, 31 octobre 2026) : sombre par défaut, Clair dans Profil, gardé après rechargement, lisible", async ({ page }) => {
  await signUp(page);
  // Profil et paramètres (1er novembre 2026) : Apparence, onglet « Application ».
  await page.goto("/compte/apparence");
  await page.getByRole("tab", { name: "Application" }).click();
  const groupe = page.getByRole("group", { name: "Apparence de Mobiiz" });
  await expect(groupe.getByRole("button", { name: "Sombre" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".app-nuit")).toHaveCount(1);
  await groupe.getByRole("button", { name: "Clair" }).click();
  await expect(page.locator(".app-clair")).toHaveCount(1);
  await expect(page.locator(".app-nuit")).toHaveCount(0);
  await page.goto("/");
  await expect(page.locator(".app-clair")).toHaveCount(1);
  // Le fond de page est clair et le titre en encre foncée : jamais du clair sur clair.
  const fond = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  // L'ivoire MOBIIZ #FBF8F3 (passe visuelle du 12 novembre 2026 ; avant : #F6F3EE).
  expect(fond).toBe("rgb(251, 248, 243)");
  const encre = await page.locator("main h1").first().evaluate((el) => getComputedStyle(el).color);
  expect(encre).toBe("rgb(19, 9, 1)");
  await page.goto("/compte/apparence");
  await page.getByRole("tab", { name: "Application" }).click();
  await page.getByRole("group", { name: "Apparence de Mobiiz" }).getByRole("button", { name: "Sombre" }).click();
  await expect(page.locator(".app-nuit")).toHaveCount(1);
});

test("Ma demande de prix (Greg, 31 octobre 2026) : le modèle du PDF et sa couleur se choisissent dans Profil et restent", async ({ page }) => {
  await signUp(page);
  // Profil et paramètres (1er novembre 2026) : Apparence, onglet « Demande de prix », un seul « Enregistrer ».
  await page.goto("/compte/apparence");
  const modeles = page.getByRole("radiogroup", { name: "Modèle du PDF" });
  await expect(modeles.getByRole("radio", { name: /Classique/ })).toHaveAttribute("aria-checked", "true");
  await modeles.getByRole("radio", { name: /Détaillé/ }).click();
  const couleurs = page.getByRole("radiogroup", { name: "Couleur du PDF" });
  await expect(couleurs.getByRole("radio", { name: "Jaune Mobiiz" })).toHaveAttribute("aria-checked", "true");
  await couleurs.getByRole("radio", { name: "Bleu" }).click();
  const enregistre = page.waitForResponse((r) => r.url().includes("/v1/price-requests/settings") && r.request().method() === "PATCH");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  expect((await enregistre).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "Enregistré", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("radiogroup", { name: "Modèle du PDF" }).getByRole("radio", { name: /Détaillé/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radiogroup", { name: "Couleur du PDF" }).getByRole("radio", { name: "Bleu" })).toHaveAttribute("aria-checked", "true");
});

test("2026-10-12 : sur téléphone, la barre du menu reste figée en bas de chaque page, et le bas de page ne passe jamais dessous", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "la barre flottante est celle du téléphone");
  await signUp(page);
  await createProject(page, "Toiture Barre", "M. Barre", "3 rue du Port, Brest");
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  const viewport = page.viewportSize()!;
  // « Nouveau besoin » (Greg, 7 novembre 2026) est la conversation plein écran, par-dessus le menu : hors de cette règle.
  for (const path of ["/", "/chantiers", "/fournisseurs", "/compte"]) {
    await page.goto(path);
    await expect(nav).toBeVisible();
    for (const scroll of ["haut", "bas"] as const) {
      await page.evaluate((s) => window.scrollTo(0, s === "bas" ? document.documentElement.scrollHeight : 0), scroll);
      await page.waitForTimeout(300);
      const box = (await nav.boundingBox())!;
      // Ancrée au bas de l'écran : le bas de la barre touche le bas de la fenêtre, jamais au milieu (capture du fondateur).
      expect(Math.abs(box.y + box.height - viewport.height), `${path}, ${scroll} : la barre est à ${Math.round(box.y)} px`).toBeLessThanOrEqual(1);
      const pill = (await nav.locator("> div").boundingBox())!;
      expect(pill.y, `${path} : la barre reste en bas`).toBeGreaterThan(viewport.height - 120);
      if (scroll === "bas") {
        // Le dernier contenu de la page s'arrête au-dessus de la barre.
        const last = await page.evaluate(() => {
          // Le contenu d'un <details> replié garde une boîte dans Chromium sans être affiché : on l'ignore.
          const els = [...document.querySelectorAll("main *")].filter((e) => (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().height > 0 && !e.closest("details:not([open]) > :not(summary)"));
          return Math.max(...els.map((e) => e.getBoundingClientRect().bottom));
        });
        expect(last, `${path} : le bas de page passe sous la barre`).toBeLessThanOrEqual(pill.y);
      }
    }
  }
});

test("le menu : cinq onglets (recentrage du 25 octobre 2026) ; fournisseurs et compte sont derrière l'initiale", async ({ page }) => {
  await voirTousLesMetiers(page, await signUp(page));
  // L'écran relit son compte (ses métiers visibles viennent de changer).
  await page.reload();
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  // Achat groupé (Greg, 27 octobre 2026) : Accueil, Achats groupés, le « + » jaune au centre, Mes listes, Profil.
  // Ordinateur (Greg, 31 octobre 2026, soir : « on a de la place ») : « Mes négoces » en plus, dans la colonne.
  const ordinateur = page.viewportSize()!.width >= 1024;
  // Le « + » (Greg, 1er novembre 2026) : un lien vers le départ unique d'une liste (« Nouvelle liste » écrit sur ordinateur).
  // Greg, 6 novembre 2026 : trois espaces (À faire, Groupes, Demandes) et le bouton jaune « Nouveau besoin » ; sur téléphone,
  // le profil passe par l'avatar.
  // Revue UX (8 novembre 2026) : sur téléphone, trois onglets égaux, plus de bouton de création dans la barre ; sur
  // ordinateur, « Créer un quantitatif » reste en tête de la colonne.
  // 7 décembre 2026 : Mission éteinte, son entrée n'existe pas (avant, 16 novembre : toujours là avec « Bientôt »).
  // 16 novembre 2026 (soir) : cinquième onglet, « Mon site ». 18 novembre 2026 : sur téléphone, il passe dans l'en-tête (le
  // globe) et la barre du bas revient à quatre onglets ; sur ordinateur, il reste dans la colonne.
  await expect(nav.getByRole("link")).toHaveText(ordinateur ? ["Nouveau quantitatif", "Accueil", "Demandes", "Groupés", /Messages/, "Mon site", "Mes négoces", "Profil"] : ["Accueil", "Demandes", "Groupés", "Messages"]);
  if (!ordinateur) await expect(page.getByRole("main").getByRole("link", { name: "Mon site", exact: true })).toHaveAttribute("href", "/mon-site");
  if (ordinateur) await expect(nav.getByRole("link", { name: "Nouveau quantitatif" })).toHaveAttribute("href", "/chantiers/nouveau");
  await menuArtisan(page, "Mon compte");
  await expect(page.getByRole("heading", { name: "Profil et paramètres" })).toBeVisible();

  // Les métiers se changent en deux appuis (rubrique « Mon entreprise » depuis le 1er novembre 2026) ; BatiClair adapte
  // la lecture des prochains devis.
  await page.getByRole("link", { name: /^Mon entreprise/ }).click();
  await expect(page.getByRole("button", { name: "Couverture, charpente, zinguerie" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Peinture" }).click();
  await page.getByRole("button", { name: "Enregistrer mes métiers" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Métiers enregistrés." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Peinture" })).toHaveAttribute("aria-pressed", "true");
});

test("un couvreur dépose son devis client (lecture sans IA)", { tag: "@safari" }, async ({ page }) => {
  // Trois dépôts de suite, dont un de 7 Mo : 23 s d'ordinaire sur le Safari de GitHub, 30 s ne suffisaient pas toujours (24 décembre 2026).
  test.setTimeout(75_000);
  await signUp(page);
  await createProject(page, "Toiture Leroy", "M. Leroy", "8 rue du Moulin, Vannes");

  const fixture = (name: string) => path.join(__dirname, "fixtures", name);

  // Un fichier qui n'est pas un PDF est refusé avec un message clair.
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles({
    name: "devis.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("<html>pas un pdf</html>"),
  });
  await expect(page.getByRole("alert").filter({ hasText: "Ce fichier n'est pas un PDF" })).toBeVisible();

  // Devis client : 3 pages (tableau, page scannée, conditions générales).
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(fixture("devis-client-couvreur.pdf"));
  // §48 : déposé, il est lu tout de suite (aucun champ, aucun bouton), puis les questions, puis la liste.
  await passQuestions(page);
  // §50.4 : plus de carte du PDF ; le titre du chantier rouvre le devis.
  const title = page.getByRole("button", { name: "Ouvrir le devis : Toiture Leroy" });
  await expect(title).toBeVisible();
  await expect(page.getByText("devis-client-couvreur.pdf")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Préparer la liste de matériaux" })).toHaveCount(0);
  await expect(page.getByText(/page lue|pages lues/)).toHaveCount(0);
  await expect(page.getByText("PROCHAINE ÉTAPE", { exact: true })).toHaveCount(0);

  // Après rechargement, le devis est toujours là.
  await page.reload();
  await expect(title).toBeVisible();

  // Compte : la formule en mots simples (essai, chantiers utilisés), jamais de coûts techniques.
  await page.goto("/compte/abonnement");
  // L'abonnement (24 octobre 2026). L'ancienne limite de chantiers ne s'affiche plus jamais (14 novembre 2026).
  await expect(page.getByText("Gratuit", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/chantiers? sur 3/)).toHaveCount(0);
  await expect(page.getByText(/Consommation IA|tokens|jetons/i)).toHaveCount(0);

  // Un devis déposé par erreur se retire depuis le menu du chantier (avec confirmation), puis se redépose.
  await page.goBack();
  const removeQuote = async () => {
    await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
    await page.getByRole("menuitem", { name: "Retirer le devis" }).click();
    await page.getByRole("button", { name: "Oui, retirer" }).click();
    await expect(page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/)).toBeAttached();
  };
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  await page.getByRole("menuitem", { name: "Retirer le devis" }).click();
  await page.getByRole("button", { name: "Non" }).click();
  await expect(title).toBeVisible();
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  await removeQuote();
  await expect(title).toHaveCount(0);
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(fixture("devis-client-couvreur.pdf"));
  await passQuestions(page);
  await expect(title).toBeVisible();

  // Un devis scanné de 7 Mo (au-delà des 4,5 Mo d'une requête chez l'hébergeur) part en morceaux, et se rouvre entier.
  await removeQuote();
  const heavy = Buffer.concat([fs.readFileSync(fixture("devis-client-couvreur.pdf")), Buffer.from(`\n%${"x".repeat(7_000_000)}\n`)]);
  const parts: string[] = [];
  page.on("request", (r) => r.url().includes("/v1/uploads/") && parts.push(r.url()));
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles({ name: "devis-scanne.pdf", mimeType: "application/pdf", buffer: heavy });
  await passQuestions(page);
  await expect(title).toBeVisible();
  expect(parts).toHaveLength(3);
  await expect(page.getByRole("alert").filter({ hasText: /volumineux|Introuvable/ })).toHaveCount(0);
  await title.click();
  const viewer = page.getByRole("dialog", { name: "devis-scanne.pdf" });
  await expect(viewer.getByRole("link", { name: "Télécharger" })).toBeVisible();
  // Le fichier entier, celui que « Télécharger » enregistre (le PDF s'affiche page par page, en entier).
  const size = await viewer.getByRole("link", { name: "Télécharger" }).evaluate(async (a) => (await (await fetch((a as HTMLAnchorElement).href)).blob()).size);
  expect(size).toBe(heavy.byteLength);
  await viewer.getByRole("button", { name: "Fermer le document" }).click();
});

test("un couvreur fait préparer sa liste de matériaux par l'IA, la corrige et la valide", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Morel", "Mme Morel", "3 impasse des Lilas, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  // IA simulée en test (AI_PROVIDER=fake) : même parcours, aucun appel payant. La lecture part d'elle-même (§48).
  await passQuestions(page);

  // §51.5 : les crochets en paquets partent tels qu'écrits ; jamais « combien par paquet » (§49.4 : rien sur une donnée écrite).
  await expect(page.getByText(/combien par paquet|pièces par paquet/i)).toHaveCount(0);
  await confirmDoubts(page);
  // §50.3 : tout est vert, plus de barre « à régler », un seul bouton « Demander les prix à mes négoces » ; aucun compteur (§50.4).
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste.getByText(/lignes? à régler/)).toHaveCount(0);
  await expect(liste.getByText(/\d+ fournitures? ·/)).toHaveCount(0);
  await expect(liste.getByRole("img", { name: "à vérifier" })).toHaveCount(0);

  // § 41.4 et §50.7 : la ligne s'ouvre d'un tap, et un tap sur son nom le réécrit, sur le document même.
  await closeOpenLine(page);
  await page.getByRole("button", { name: "Modifier : Tuile romane canal rouge 12,5 u/m²" }).click();
  // Greg, 13 décembre 2026 : la fiche a le nom, la quantité, l'unité en boutons et UN « Enregistrer ».
  await page.getByLabel("Nom : Tuile romane canal rouge 12,5 u/m²").fill("Tuile romane canal rouge 12,5 u/m² Toit principal");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  // Une ligne réécrite repasse par « C'est bon » (ligne modifiée = à confirmer), puis la carte la montre sous son nouveau nom.
  await confirmDoubts(page);
  await expect(page.getByRole("button", { name: /^(Modifier|Fermer) : Tuile romane canal rouge 12,5 u\/m² Toit principal$/ })).toBeVisible();

  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : plus de croquis ni de « précision » dans la fiche d'une ligne.
  const tuile = "Tuile romane canal rouge 12,5 u/m² Toit principal";
  await page.getByRole("button", { name: `Modifier la ligne : ${tuile}` }).click();
  await expect(page.getByLabel(`Joindre un croquis : ${tuile}`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: new RegExp(`précision : ${tuile}`) })).toHaveCount(0);
  await page.getByRole("button", { name: `Fermer la fiche : ${tuile}` }).click();

  // §50.3 : « Ajouter un article », en petit sous le bouton d'envoi ; l'article se retire depuis sa fiche, sans message flottant.
  await page.getByRole("button", { name: "Ajouter un article" }).click();
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : Article, Quantité, l'unité en boutons, « Enregistrer ».
  await page.getByLabel("Article", { exact: true }).fill("Closoir ventilé");
  await page.getByLabel("Quantité", { exact: true }).fill("12");
  await page.getByRole("radiogroup", { name: "Unité", exact: true }).getByRole("radio", { name: "ml" }).click();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  // Le nom court du comptoir (« Closoir ») : la carte le dit tel qu'on le demande.
  const closoir = liste.getByRole("button", { name: /^Modifier : Closoir/ });
  await expect(closoir).toBeVisible();
  await closoir.click();
  await liste.getByRole("button", { name: "Retirer de la liste" }).click();
  await expect(closoir).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Retiré de la liste" })).toHaveCount(0);

  await confirmDoubts(page);
  // §50.7 : « Demander les prix à mes négoces » valide la liste et demande seulement à qui l'envoyer (le document est l'écran) ;
  // « Revenir à la liste » referme.
  await openList(page);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  const apercu = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  await expect(apercu.getByRole("button", { name: "Choisis un négoce" })).toBeDisabled();
  await apercu.getByRole("button", { name: "Revenir à la liste" }).click();
  await expect(apercu).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible();

  // La liste validée est conservée.
  await page.reload();
  await openList(page);
  await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
  // Point 8 (Greg, 28 octobre 2026) : liste prête, UN seul bouton principal « Demander les prix à mes négoces ».
  await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toHaveCount(1);

  // Une ligne se corrige encore après validation, d'un tap sur la ligne puis le plus : la liste est à valider à nouveau.
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : la quantité se tape dans la fiche, puis UN « Enregistrer ».
  await page.getByRole("button", { name: `Modifier la ligne : ${tuile}` }).click();
  const qte = page.getByLabel(`Quantité : ${tuile}`);
  await qte.fill(String(Number((await qte.inputValue()).replace(/\s/g, "").replace(",", ".")) + 1));
  await page.getByRole("group", { name: `Ligne ouverte : ${tuile}` }).getByRole("button", { name: "Enregistrer", exact: true }).click();
  await settle(page);
  await confirmDoubts(page);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  await expect(page.getByRole("dialog", { name: "À qui j'envoie ?" })).toBeVisible();
});

test("plusieurs articles ajoutés à la main, sans unité : gardés tels qu'écrits, la liste part", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Piscine Le Goff", "M. Le Goff", "2 rue des Dunes, Carnac");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  await passQuestions(page);
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toBeVisible();

  // L'artisan ajoute trois articles d'un autre métier, sans unité (comme sur un devis de pisciniste), par « Ajouter un article ».
  for (const [designation, quantity] of [["Skimmer pour piscine liner", "1"], ["Buse de refoulement", "2"], ["Prise balai", "1"]]) {
    await page.getByRole("button", { name: "Ajouter un article" }).click();
    await page.getByLabel("Article", { exact: true }).fill(designation!);
    await page.getByLabel("Quantité", { exact: true }).fill(quantity!);
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible();
  }
  // §51.5 : une ligne écrite par l'artisan est une fourniture telle qu'écrite, sans décision ni carte orange ; rien n'est inventé.
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  for (const designation of ["Skimmer pour piscine liner", "Buse de refoulement", "Prise balai"]) {
    await expect(list.getByRole("listitem").filter({ hasText: designation }).first()).toBeVisible();
  }
  await expect(page.getByText("Articles que Mobiiz ne connaît pas encore")).toHaveCount(0);
  await confirmDoubts(page);
  // Gardés tels qu'écrits, à la pièce : la ligne est verte, prête à partir.
  const skimmer = list.getByRole("listitem").filter({ hasText: "Skimmer pour piscine liner" }).first();
  // Point 2 (Greg, 28 octobre 2026) : une ligne prête n'a rien de spécial ; ni marque, ni « Valider ».
  await expect(skimmer.getByRole("img")).toHaveCount(0);
  await expect(skimmer.getByRole("button", { name: /^(Valider|À préciser, ouvrir) : / })).toHaveCount(0);
  await page.reload();
  await openList(page);
  await expect(list.getByRole("listitem").filter({ hasText: "Skimmer pour piscine liner" }).first()).toBeVisible();
});

test("accueil : la prochaine action de chaque chantier ; plus de limite de chantiers ni d'anciennes formules", async ({ page }) => {
  await signUp(page);
  const todo = page.getByRole("region", { name: /à faire|Tout est à jour/i });
  await createProject(page, "Toiture Garnier", "M. Garnier", "5 rue du Port, 56000 Vannes");
  await page.goto("/");
  // Greg (23 octobre) : commande du mois, plus d'« Ajouter le devis client » ; un chantier vide n'a rien à faire, et le
  // bloc de la commande du mois est en haut avec « Dépose ta liste avant le JJ/MM ».
  await expect(todo.getByRole("link", { name: "Ajouter le devis client" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Bonjour Jean$/ })).toBeVisible();
  await expect(page.getByText(/Comparer les offres|offres reçues|on avance/)).toHaveCount(0);
  // Recentrage (Greg, 25 octobre 2026, maquette) : l'accueil dit « Bonjour », le gros « Nouveau chantier », puis les
  // chantiers ; plus de bloc de la commande du mois (il vit dans l'onglet Regroupements).
  // Sur téléphone, l'accueil allégé (Greg, 11 décembre 2026) : plus de grande carte, le « + » suffit.
  if (test.info().project.name !== "telephone") await expect(departQuantitatif(page)).toHaveAttribute("href", "/chantiers/nouveau");
  await expect(page.getByRole("region", { name: /^Commande d/ })).toHaveCount(0);

  // RÈGLE CHANGÉE (Greg, 14 novembre 2026, recette B2 et B3) : plus de limite de chantiers ni d'écran « Ton essai est
  // terminé » : le 4e chantier se crée, et l'ancienne page des formules mène à « Mon abonnement ».
  await createProject(page, "Chantier 2", "", "");
  // « Client non renseigné » n'existe plus : un chantier sans client ni adresse n'a rien sous son nom.
  await page.goto("/chantiers?vue=suivi");
  // Il est dans la liste ET dans « Reprendre » (Greg, 25 décembre 2026).
  await expect(page.getByRole("link", { name: /^Reprendre : Chantier 2/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Chantier 2/ })).toBeVisible();
  await expect(page.getByText("Client non renseigné")).toHaveCount(0);
  await createProject(page, "Chantier 3", "", "");
  await page.goto("/chantiers/nouveau?mode=assistant");
  await expect(page.getByRole("heading", { name: "Ton essai est terminé" })).toHaveCount(0);
  await page.goto("/formules");
  await expect(page).toHaveURL(/\/abonnement$/);
  await expect(page.getByText(/Solo|79 €/)).toHaveCount(0);
  await createProject(page, "Chantier 4", "", "");
});

test("RGPD : l'artisan télécharge ses données, puis supprime son compte (en tapant SUPPRIMER)", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Dupont", "M. Dupont", "4 rue du Port, Quimper");
  // Profil et paramètres (1er novembre 2026) : « Données et confidentialité », les e-mails dans « Notifications ».
  await page.goto("/compte/donnees");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger mes données" }).click();
  expect((await download).suggestedFilename()).toMatch(/^mobiiz-mes-donnees-\d{4}-\d{2}-\d{2}\.json$/);
  // Le même contenu en PDF, et le réglage des e-mails (RGPD, 24 octobre 2026).
  await expect(page.getByRole("link", { name: "En PDF" })).toHaveAttribute("href", "/v1/me/export.pdf");
  const pdf = await page.request.get("/v1/me/export.pdf");
  expect(pdf.headers()["content-type"]).toMatch(/application\/pdf/);
  await page.goto("/compte/notifications");
  const recevoir = page.getByRole("checkbox", { name: /Recevoir les e-mails/ });
  await expect(recevoir).toBeChecked();
  await recevoir.uncheck();
  await expect(recevoir).not.toBeChecked();
  expect(((await page.request.get("/v1/me/emails")).ok())).toBe(true);
  // Un lien « Ne plus recevoir » ou « Ne plus être contacté » faux ne coupe rien.
  await page.goto("/emails/stop/faux");
  await expect(page.getByText("Ce lien n'est plus valable.")).toBeVisible();
  await page.goto("/negoce/opposition/faux");
  await expect(page.getByText("Ce lien n'est plus valable.")).toBeVisible();
  await page.goto("/compte/donnees");

  // Des essais au hasard ne restent pas des habitudes : on efface ce que BatiClair a appris, les chantiers restent.
  await page.getByRole("button", { name: "Effacer ce que Mobiiz a appris" }).click();
  await page.getByRole("button", { name: "Oui, tout effacer" }).click();
  await expect(page.getByText("C'est effacé. Les prochains chantiers reposeront les questions.")).toBeVisible();

  await page.goto("/compte/donnees");
  await page.getByRole("button", { name: "Supprimer mon compte" }).click();
  const confirm = page.getByRole("button", { name: "Supprimer définitivement" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel("Tapez SUPPRIMER pour confirmer").fill("supprimer");
  await confirm.click();
  await expect(page.getByText("Ton compte et toutes ses données ont été supprimés.")).toBeVisible();
  // Plus de session : l'accueil renvoie vers la connexion.
  await page.goto("/");
  await expect(page).toHaveURL(/\/connexion/);
});

test("plusieurs logements : un devis d'électricien pièce par pièce donne la liste à commander", async ({ page }) => {
  await voirTousLesMetiers(page, await signUp(page));
  await createProject(page, "Résidence Les Pins", "SCI Les Pins", "4 allée des Pins, Vannes");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-electricien-logements.pdf"));
  await passQuestions(page);
  // §52 : un devis d'un seul lot n'a pas de carte « Parties du devis ».
  await expect(page.getByRole("region", { name: "Parties du devis" })).toHaveCount(0);
  // §51.5 : la lecture ne porte plus les titres de logement de l'ancien extracteur ; la liste est celle du devis, dans son ordre.
  await expect(page.getByRole("tab", { name: /Par logement/ })).toHaveCount(0);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list.getByRole("listitem").filter({ hasText: "Prise 2P+T 16 A" }).first()).toBeVisible();
  await expect(list.getByRole("listitem").filter({ hasText: "Tableau électrique" }).first()).toBeVisible();
});

test("§52 : la carte « Parties du devis » : retirer un lot, en ajouter un, « C'est bon », une section par lot gardé", async ({ page }) => {
  await voirTousLesMetiers(page, await signUp(page));
  await createProject(page, "Immeuble Les Tilleuls", "SCI Les Tilleuls", "8 rue des Tilleuls, Vannes");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-multi-lots.pdf"));
  // Directive du fondateur (2026-10-13) : après la lecture, « Parties du devis : Électricité · VMC · Sanitaire ».
  const carte = page.getByRole("region", { name: "Parties du devis" });
  await expect(carte.getByRole("heading", { name: "Parties du devis : Électricité · VMC · Sanitaire" })).toBeVisible({ timeout: 60_000 });
  // Un bouton par lot pour le retirer ; la VMC n'est pas un lot à part ici.
  await carte.getByRole("button", { name: "Retirer la partie VMC" }).click();
  await expect(carte.getByRole("heading", { name: "Parties du devis : Électricité · Sanitaire" })).toBeVisible();
  // « Ajouter un lot » : les métiers qui ont leur référentiel.
  await carte.getByRole("button", { name: "Ajouter une partie" }).click();
  await carte.getByRole("group", { name: "Ajouter une partie" }).getByRole("button", { name: "Maçonnerie" }).click();
  await expect(carte.getByRole("heading", { name: "Parties du devis : Électricité · Sanitaire · Maçonnerie" })).toBeVisible();
  await carte.getByRole("button", { name: "C'est bon" }).click();
  await expect(carte).toHaveCount(0);
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  // Une section par lot qui a des lignes ; la bouche d'extraction (lot retiré) est restée, dans le lot principal.
  await expect(list.getByRole("heading", { name: /^Électricité/ })).toBeVisible();
  await expect(list.getByRole("heading", { name: /^Sanitaire/ })).toBeVisible();
  await expect(list.getByRole("heading", { name: /^VMC/ })).toHaveCount(0);
  await expect(list.getByRole("listitem").filter({ hasText: "Bouche d'extraction" }).first()).toBeVisible();
});

test("§48.4 et règle numéro un : questions au bouton seulement, avant le calcul ; rien d'absent du devis ; puis la main sur le document (§50.7)", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Kervella", "M. Kervella", "2 rue du Port, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));

  // ÉTAPE 3 : UN SEUL ÉCRAN, LA DISCUSSION. RÈGLE CHANGÉE (Greg, 16 novembre 2026) : plus de cartes sous la conversation ;
  // une question à la fois dans une bulle, ses boutons dessous, et la barre du bas pour répondre au clavier ou à la voix.
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await expect(page.getByRole("textbox")).toHaveCount(1);
  // Aucune carte de question ; seule la carte des habitudes (Greg, 6 décembre 2026) est une liste.
  await expect(questions.locator('li:not(ul[aria-label="Mes habitudes"] > li)')).toHaveCount(0);
  await expect(page.getByText(/Tout se règle ici|allers-retours|renseignée|avec les numéros/)).toHaveCount(0);
  await expect(calculerMaListe(page)).toHaveCount(0);
  // RÈGLE CHANGÉE (Greg, 18 novembre 2026) : plus de question oui / non sur les consommables ; ils se cochent à l'étape
  // « Suggestions » (jamais d'office). Avant : UNE question oui / non.
  const posees = await repondreAuxQuestions(page, (q) => (/ardoise/i.test(q) && !/crochet/i.test(q) ? "Espagne 1er choix" : /façonn/i.test(q) ? /Je commande façonné/ : null));
  expect(posees.filter((q) => /^Consommables de pose/.test(q))).toHaveLength(0);
  // Jamais deux fois la même question.
  expect(new Set(posees).size).toBe(posees.length);
  await calculerEtVoirMaListe(page);

  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  // §48.4 : plus aucune question après la sortie de la liste.
  await expect(questions).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // RÈGLE NUMÉRO UN : ni suggestion, ni écran, ni liteaux, ni crochets que le devis n'écrit pas.
  await expect(list.getByRole("region", { name: "Suggestions" })).toHaveCount(0);
  // Règle changée (Greg, 21 novembre 2026) : la précision des ardoises dit « …, arêtiers, noues, faîtage et égout du devis
  // compris, + 5 % de marge » ; ce n'est pas un article. Avant : la précision ne nommait ni faîtage ni égout.
  // RÈGLE CHANGÉE (Greg, 5 décembre 2026, la ligne compacte) : cette précision se lit dans la ligne ouverte, plus sous la ligne.
  await expect(list.getByText("arêtiers, noues, faîtage et égout du devis compris, + 5 % de marge")).toHaveCount(0);
  await list.getByRole("button", { name: /^Modifier la ligne : Ardoises naturelles/ }).first().click();
  await expect(page.getByRole("group", { name: /^Ligne ouverte : Ardoises naturelles/ }).getByText(/arêtiers, noues, faîtage et égout du devis compris, \+ 5 % de marge/)).toBeVisible();
  // La fiche haute recouvre la ligne : on la ferme par son propre ✕ (6 décembre 2026).
  await page.getByRole("button", { name: /^Fermer la fiche : Ardoises naturelles/ }).click();
  // Check UX, point 9 (Greg, 8 décembre 2026) : le rampant se donne ; donné, il sert aussi aux bacs du joint debout ÉCRIT au
  // devis, qui sortent avec leurs pattes (l'ouvrage écrit, jamais un article absent).
  await expect(list.getByText(/Écran|Liteaux|Faîtage|égout/i).filter({ hasNotText: "arêtiers, noues, faîtage et égout du devis compris" })).toHaveCount(0);
  await expect(list.getByRole("button", { name: /Ardoises naturelles/ }).first()).toBeVisible();
  // §52 : la couverture est relue (référentiel du fondateur) : pas de « Ratios en cours de validation ».
  await expect(list.getByText("Ratios en cours de validation")).toHaveCount(0);

  // §50.7 : plus de voix ; tout se fait à la main, sur le document même.
  await expect(page.getByText(/à la voix/i)).toHaveCount(0);
  // Un tap ouvre la ligne ; « Retirer de la liste » (ou le glissement à gauche) la retire.
  const ardoises = list.getByRole("listitem").filter({ hasText: /Ardoises naturelles/ }).first();
  await page.evaluate(() => window.scrollTo(0, 0));
  await captureUx(page, "01-liste");
  // Ancien supprimé (Greg, 11 décembre 2026) : le bandeau « Quantités à vérifier » et la phrase sous le titre.
  await expect(page.getByText(/^Quantités à vérifier/)).toHaveCount(0);
  await expect(page.getByText("C'est ce que reçoit le négoce.")).toHaveCount(0);
  await ardoises.getByRole("button", { name: /^Modifier : Ardoises naturelles/ }).click();
  await page.waitForTimeout(400);
  await captureUx(page, "02-ligne-ouverte");
  await ardoises.getByRole("button", { name: "Retirer de la liste" }).click();
  await expect(list.getByRole("button", { name: /Ardoises naturelles/ })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Ligne retirée" })).toHaveCount(0, { timeout: 10_000 }); // le retrait part après 5 s
  // Un tap sur le nom le corrige (« gouttière zinc demi-ronde rouge ») ; la quantité ne bouge pas.
  const gouttiere = list.getByRole("listitem").filter({ hasText: /Gouttière zinc demi-ronde/ }).first();
  await gouttiere.getByRole("button", { name: /^Modifier : Gouttière zinc demi-ronde/ }).click();
  // La feuille du crayon : le nom, la quantité, l'unité, puis « Enregistrer » (Greg, 13 décembre 2026).
  await gouttiere.getByRole("textbox", { name: /^Nom : / }).fill("Gouttière zinc demi-ronde rouge");
  await gouttiere.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(list.getByRole("button", { name: /^(Modifier|Fermer) : Gouttière zinc demi-ronde rouge/ })).toBeVisible();
  // §50.5 : la quantité reste celle du calcul, en unité commandable. Règle changée (Greg, 21 novembre 2026) : 30 mm par
  // jonction soudée d'une gouttière zinc ; 20 ml font 6 longueurs de 4 m (avant : 5).
  await expect(list.getByText(/^6 longueurs de 4 m$/).filter({ visible: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Les questions" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Liste des fournitures" }).getByRole("button", { name: /Ardoises naturelles/ })).toHaveCount(0);
});

test("§48.5 : envoyer une partie de la liste à un fournisseur, le reste à un autre, puis l'envoi normal inchangé", { tag: "@safari" }, async ({ page }) => {
  await signUp(page);
  // Deux fournisseurs au carnet (par l'API : le carnet a son propre test).
  for (const [name, email] of [
    ["Point.P", "devis@pointp.fr"],
    ["Tuiles & Co", "devis@tuiles.fr"],
  ]) {
    const ok = await page.evaluate(
      async (body) => {
        const companyId = localStorage.getItem("baticlair.companyId");
        const res = await fetch("/v1/suppliers", {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) },
          body: JSON.stringify(body),
        });
        return res.ok;
      },
      { name, email },
    );
    expect(ok).toBe(true);
  }
  await createProject(page, "Toiture Le Bihan", "M. Le Bihan", "3 quai Duguay-Trouin, Saint-Malo");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  await passQuestions(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible();

  // Par défaut, rien ne change : aucune case à cocher.
  await expect(list.getByRole("checkbox")).toHaveCount(0);
  // Retour du fondateur (2026-10-11) : « je ne vois toujours pas la possibilité d'envoyer une partie du quantitatif à un
  // négoce, puis une autre partie à un autre ». Un vrai bouton, à côté du titre « Fournitures », visible sans descendre.
  const partie = list.getByRole("button", { name: "Envoyer une partie" });
  // Règle changée (Greg, 5 décembre 2026) : un point non réglé passe dans le bloc rouge « À valider avant l'envoi », EN HAUT ;
  // sur téléphone il peut pousser le titre « Fournitures » sous le pli : le bouton vient juste après lui (avant : en haut).
  const bloc = list.getByRole("region", { name: "À valider avant l'envoi" });
  await page.evaluate(() => window.scrollTo(0, 0));
  if ((await bloc.count()) > 0) await partie.scrollIntoViewIfNeeded();
  await expect(partie).toBeInViewport();
  await partie.click();
  // Ce qu'il faut faire, en une phrase, au-dessus de la liste.
  await expect(list.getByText("Coche ce qui part chez ce fournisseur. Le reste pourra partir chez un autre.")).toBeVisible();
  const boxes = list.getByRole("checkbox", { name: /^Envoyer à part : / });
  await expect(boxes.first()).toBeVisible();
  // Retour du fondateur (2026-10-10) : « je dois tout avoir de coché » : chaque ligne prête l'est d'office, on décoche.
  const ready = boxes.and(page.locator(":enabled"));
  const count = await ready.count();
  expect(count).toBeGreaterThan(2);
  for (let i = 0; i < count; i++) await expect(ready.nth(i)).toBeChecked();
  const bar = page.getByRole("region", { name: "Envoyer la sélection" });
  await expect(bar.getByText(`${count} lignes cochées`)).toBeVisible();
  // « Tout décocher », puis « Tout cocher » : en un geste.
  await list.getByRole("button", { name: "Tout décocher" }).click();
  await expect(bar.getByText("Coche les lignes à envoyer")).toBeVisible();
  await list.getByRole("button", { name: "Tout cocher" }).click();
  await expect(bar.getByText(`${count} lignes cochées`)).toBeVisible();
  // Retour du fondateur (2026-10-10) : « les fournisseurs cochés par défaut » : on décoche ceux qui ne reçoivent pas.
  const fournisseur = (name: string) => bar.getByRole("checkbox", { name: `Fournisseur : ${name}` });
  // Test réel de Greg (5 décembre 2026) : le panneau reste petit (la liste se coche au-dessus) ; les négoces se déplient.
  await expect(bar.getByRole("checkbox")).toHaveCount(0);
  const ouvrirNegoces = async () => {
    const b = bar.getByRole("button", { name: /^\d+ négoces?$/ });
    if ((await b.getAttribute("aria-expanded")) !== "true") await b.click();
  };
  // Deux lignes, vers Point.P. Comme l'artisan : il coche ses lignes, puis ouvre ses négoces (ouvert, le panneau couvre la
  // liste sur un iPhone ; Safari, vérification WebKit du 19 décembre 2026).
  for (let i = 2; i < count; i++) await ready.nth(i).uncheck();
  await ouvrirNegoces();
  await expect(bar.getByText("Jusqu'à 5 négoces par demande.")).toBeVisible();
  await expect(fournisseur("Point.P")).toBeChecked();
  await expect(fournisseur("Tuiles & Co")).toBeChecked();
  await expect(bar.getByText("2 lignes cochées")).toBeVisible();
  await fournisseur("Tuiles & Co").uncheck();
  await bar.getByRole("button", { name: "Envoyer" }).click();
  // Elles restent dans la liste, en gris « Envoyé », et les cases disparaissent.
  await expect(list.getByText("Envoyé · Point.P")).toHaveCount(2);
  await expect(list.getByRole("checkbox")).toHaveCount(0);

  // Retour du fondateur (2026-10-10) : « il pourra envoyer le reste de la fourniture vers un autre fournisseur ; un devis peut
  // contenir des matériaux qui se trouvent chez plusieurs fournisseurs ». La liste dit la répartition et ce qui reste.
  const reparti = list.getByRole("region", { name: "Commande répartie" });
  await expect(reparti.getByText("Point.P · 2 lignes")).toBeVisible();
  // « Envoyer le reste » : seules les lignes pas encore envoyées sont cochées ; Point.P, qui a déjà sa part, ne l'est plus.
  await reparti.getByRole("button", { name: /^Envoyer le reste/ }).click();
  await expect(bar.getByText(`${count - 2} ligne${count - 2 > 1 ? "s" : ""} cochée${count - 2 > 1 ? "s" : ""}`)).toBeVisible();
  for (let i = 0; i < count; i++) if (i !== 2) await ready.nth(i).uncheck();
  await ouvrirNegoces();
  await expect(fournisseur("Point.P")).not.toBeChecked();
  await expect(fournisseur("Tuiles & Co")).toBeChecked();
  await bar.getByRole("button", { name: "Envoyer" }).click();
  await expect(list.getByText("Envoyé · Tuiles & Co")).toHaveCount(1);
  await expect(list.getByText("Envoyé · Point.P")).toHaveCount(2);
  await expect(reparti.getByText("Tuiles & Co · 1 ligne", { exact: true })).toBeVisible();

  // « Je dois aussi pouvoir en ajouter » : un fournisseur qui n'est pas au carnet s'ajoute ici, sans quitter la liste.
  await list.getByRole("button", { name: "Envoyer une partie" }).click();
  await ouvrirNegoces();
  await bar.getByRole("button", { name: "Ajouter un fournisseur" }).click();
  await bar.getByLabel("Nom du fournisseur").fill("Négoce Test");
  await bar.getByLabel("E-mail du fournisseur").fill("devis@example.com");
  await bar.getByRole("button", { name: "Ajouter", exact: true }).click();
  // Ajouté et coché d'office, avec les autres ; on ne garde que lui.
  await expect(fournisseur("Négoce Test")).toBeChecked();
  await fournisseur("Point.P").uncheck();
  await fournisseur("Tuiles & Co").uncheck();
  await bar.getByRole("button", { name: "Envoyer" }).click();
  await expect(list.getByText("Envoyé · Négoce Test").first()).toBeVisible();

  // L'envoi normal n'a pas bougé : toute la liste, d'un coup, au fournisseur habituel.
  await expect(list.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
  await expect(list.getByRole("button", { name: "Voir la demande envoyée" })).toHaveCount(0);
});

test("la ligne compacte (Greg, 5 décembre 2026) : le nom, le point et la quantité ; le calcul, l'origine et le − / + dans la ligne ouverte, un poste corrigé recalcule la ligne", async ({ page }) => {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  // Sous la ligne fermée : plus de bulle, de « Calculé » ni de − / +. RÈGLE CHANGÉE (Greg, 14 décembre 2026) : la flèche
  // « Voir le calcul » revient, FERMÉE par défaut (le détail ne se lit qu'en la touchant).
  for (const f of await list.getByRole("button", { name: /^Voir le calcul : / }).all()) await expect(f).toHaveAttribute("aria-expanded", "false");
  await expect(list.getByText("Touche la flèche pour voir le calcul")).toHaveCount(0);
  await expect(list.getByText("Calculé", { exact: true })).toHaveCount(0);
  const crayon = list.getByRole("button", { name: /^Modifier la ligne : Ardoise/ }).first();
  const nom = (await crayon.getAttribute("aria-label"))!.replace(/^Modifier la ligne : /, "");
  const ligne = list.getByRole("listitem").filter({ has: page.getByRole("button", { name: `Modifier la ligne : ${nom}` }) });
  // Compacte : la ligne tient en peu de hauteur (nom, quantité, crayon ; l'ⓘ d'une valeur par défaut et, sur une ligne à
  // préciser, le bouton « Préciser » de 44 px, Greg, 13 décembre 2026 ; la flèche fermée « Voir le calcul », 14 décembre).
  expect((await ligne.boundingBox())!.height).toBeLessThan(210);
  const avant = await ligne.innerText();
  // Le crayon : la feuille du bas, le nom, l'origine, la quantité (− / +), « Calcul proposé », « Enregistrer ».
  await crayon.click();
  const feuille = page.getByRole("group", { name: `Ligne ouverte : ${nom}` });
  // Check UX, point 2 (Greg, 8 décembre 2026) : une ligne qui attend une réponse a sa question pour titre ; sinon
  // le nom de la ligne (proposition 02, Greg, 11 décembre 2026 ; avant : « Modifier la quantité »).
  const titre = feuille.getByRole("heading", { level: 3 }).first();
  await expect(titre).not.toHaveText("Modifier la quantité");
  await expect(titre).toHaveText(new RegExp(`(\\?$|^${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$)`));
  // La précision du calcul, sous le nom, dans la ligne ouverte.
  await expect(feuille.getByText(/ardoises\/m²/).first()).toBeVisible();
  await expect(feuille.getByRole("heading", { name: "Calcul proposé" })).toBeVisible();
  const surface = feuille.getByRole("textbox", { name: /^Corriger : Surface/ });
  await surface.fill("50");
  await feuille.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(feuille).toHaveCount(0);
  await settle(page);
  await expect.poll(() => ligne.innerText()).not.toBe(avant);
  // Règle changée (Greg, 28 novembre 2026) : une ligne modifiée par l'artisan dit « Dit par toi », dans la ligne ouverte.
  await page.getByRole("button", { name: `Modifier la ligne : ${nom}` }).click();
  await expect(feuille.getByText("Dit par toi")).toBeVisible();
  await expect(feuille.getByRole("textbox", { name: /^Corriger : Surface/ })).toHaveValue(/^50/);
});

test("§49.8 : sur chaque ligne, un ✓ pour valider sans l'ouvrir, et un crayon pour la modifier", async ({ page }) => {
  await continuerQuandLesSuggestionsSOuvrent(page);
  // Retour du fondateur (2026-10-10, capture iPhone) : « pouvoir cliquer directement sur un bouton pour valider, ligne par
  // ligne. Et un crayon pour modifier. »
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-doublon.pdf"));
  // Une faîtière écrite deux fois de suite : doublon ou quantités à additionner ? La ligne est orange, un ✓ la garde (§49.1).
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  const valider = list.getByRole("button", { name: /^Valider : / });
  const start = await valider.count();
  expect(start).toBeGreaterThan(0);
  const name = (await valider.first().getAttribute("aria-label"))!.replace(/^Valider : /, "");
  await valider.first().click();
  await settle(page);
  // La ligne passe au vert sans s'être ouverte.
  await expect(list.getByRole("group", { name: /^Ligne ouverte : / })).toHaveCount(0);
  await expect(list.getByRole("button", { name: `Valider : ${name}`, exact: true })).toHaveCount(0);
  // Le crayon ouvre la ligne (nom, quantité, choix).
  const crayon = list.getByRole("button", { name: /^Modifier la ligne : / }).first();
  await crayon.click();
  const ouverte = list.getByRole("group", { name: /^Ligne ouverte : / });
  await expect(ouverte).toHaveCount(1);
  // Retour du fondateur (2026-10-10) : « on ne comprend pas comment la fermer ». Le crayon devient une croix, et la ligne
  // ouverte a son bouton « Fermer » en bas.
  // Greg, 22 novembre 2026 : la ligne s'ouvre en feuille qui monte du bas ; « Enregistrer » la ferme.
  await ouverte.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(ouverte).toHaveCount(0);
  await list.getByRole("button", { name: /^Modifier la ligne : / }).first().click();
  await expect(ouverte).toHaveCount(1);
  // UNE SEULE CROIX (Greg, 13 décembre 2026) : celle de la fiche, qui ferme tout de suite.
  await expect(page.getByRole("button", { name: /^Fermer la ligne : / })).toHaveCount(0);
  await page.getByRole("button", { name: /^Fermer la fiche : / }).click();
  await expect(ouverte).toHaveCount(0);
});

test("§50.7 : en bas, deux boutons figés : l'aperçu (le mail et le PDF du fournisseur) et l'envoi @safari", async ({ page }) => {
  // Retour du fondateur (2026-10-10) : « deux boutons flottants d'actions en bas (figé), un pour l'envoi et l'autre pour
  // prévisualiser le PDF et le mail envoyé ».
  // Le clavier, simulé (Greg, 25 décembre 2026, iPhone : « Modifier l'e-mail » illisible clavier ouvert) : il rétrécit la
  // zone visible (`visualViewport`) comme Safari.
  await page.addInitScript(() => {
    const vv = new EventTarget() as EventTarget & { height: number; width: number; offsetTop: number; offsetLeft: number; scale: number; pageTop: number; pageLeft: number };
    Object.assign(vv, { height: window.innerHeight, width: window.innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    (window as unknown as { clavier: (h: number) => void }).clavier = (h) => {
      vv.height = h;
      vv.dispatchEvent(new Event("resize"));
      vv.dispatchEvent(new Event("scroll"));
    };
  });
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await passQuestions(page);
  await confirmDoubts(page);
  const actions = page.getByRole("group", { name: "Envoyer la liste" });
  // Figés en bas : visibles dès le haut du document, sans descendre.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(actions.getByRole("button", { name: "Aperçu" })).toBeInViewport();
  await expect(actions.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeInViewport();
  // L'aperçu : l'objet et le mail mot pour mot, et le PDF joint qui s'ouvre dans BatiClair. Rien ne part.
  await actions.getByRole("button", { name: "Aperçu" }).click();
  const apercu = page.getByRole("dialog", { name: "Ce que reçoit le fournisseur" });
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : « Le PDF » s'ouvre toujours en premier (avant : « L'e-mail »).
  await expect(apercu.getByRole("tab").first()).toHaveText("Le PDF");
  await expect(apercu.getByRole("tab", { name: "Le PDF" })).toHaveAttribute("aria-selected", "true");
  await expect(apercu.getByRole("tabpanel", { name: "Le PDF" }).getByRole("img", { name: "Page 1" })).toBeInViewport({ timeout: 20_000 });
  // Greg, 12 décembre 2026 : deux onglets sous le titre, « Le PDF » et « L'e-mail » ; le contenu change sur place,
  // à l'écran (avant : « Voir l'e-mail envoyé » l'ouvrait sous le PDF, hors de l'écran). Plus de « Voir l'e-mail » ni de « Voir le PDF ».
  await expect(apercu.getByRole("button", { name: /^(Voir l'e-mail envoyé|Masquer l'e-mail|Voir le PDF)$/ })).toHaveCount(0);
  const ongletMail = apercu.getByRole("tab", { name: "L'e-mail" });
  await ongletMail.click();
  await expect(ongletMail).toHaveAttribute("aria-selected", "true");
  await expect(apercu.getByText("Objet :")).toBeInViewport();
  // Lot final, point 3 : l'objet est « Entreprise : demande de prix [famille], [commune] ».
  await expect(apercu.getByText(/: demande de prix/).first()).toBeVisible();
  await captureUx(page, "apercu-1-email");
  // « Modifier l'e-mail » (Greg, 24 décembre 2026) : tout le texte, gardé pour ce chantier ; la croix (Annuler) ne garde rien.
  // RÈGLE CHANGÉE (Greg, 25 décembre 2026, iPhone) : pendant l'écriture, plus d'onglets ni de gros bouton jaune en bas :
  // « Enregistrer » est un petit bouton en haut, à côté de la croix ; le texte prend tout l'écran jusqu'au clavier.
  const champ = apercu.getByLabel("Texte du message au négoce");
  await apercu.getByRole("button", { name: "Modifier l'e-mail" }).click();
  await expect(apercu.getByRole("tab")).toHaveCount(0);
  await expect(apercu.getByRole("button", { name: "Enregistrer mon e-mail" })).toHaveCount(0);
  // Jamais pris pour un formulaire de connexion : pas de remplissage, la correction reste.
  await expect(champ).toHaveAttribute("autocomplete", "off");
  await expect(champ).toHaveAttribute("spellcheck", "true");
  await champ.fill("perdu");
  await expect(apercu.getByRole("button", { name: "Demander les prix à mes négoces" })).toHaveCount(0);
  // Un changement ne se perd pas d'un toucher : la croix demande d'abord.
  await apercu.getByRole("button", { name: "Annuler la modification" }).click();
  await apercu.getByRole("button", { name: "Continuer" }).click();
  await expect(champ).toHaveValue("perdu");
  // Un enregistrement en panne se dit, le texte reste, et la croix répond toujours.
  // (Dans la page : sur le moteur de Safari, une requête qui passe par le service worker échappe à `page.route`.)
  await page.evaluate(() => {
    const w = window as unknown as { vraiFetch?: typeof fetch };
    w.vraiFetch = window.fetch;
    window.fetch = (...args) => (String(args[0] instanceof Request ? args[0].url : args[0]).includes("/price-requests/mail") ? Promise.reject(new TypeError("Load failed")) : w.vraiFetch!.apply(window, args));
  });
  await apercu.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(apercu.getByRole("alert")).toBeVisible();
  await expect(champ).toHaveValue("perdu");
  await page.evaluate(() => {
    window.fetch = (window as unknown as { vraiFetch: typeof fetch }).vraiFetch;
  });
  await apercu.getByRole("button", { name: "Annuler la modification" }).click();
  await apercu.getByRole("button", { name: "Abandonner" }).click();
  await expect(champ).toHaveCount(0);
  await expect(apercu.getByText("perdu")).toHaveCount(0);
  await apercu.getByRole("button", { name: "Modifier l'e-mail" }).click();
  await captureUx(page, "apercu-3a-email-modification-avant-clavier");
  // Clavier ouvert : le champ va du haut jusqu'au clavier, « Enregistrer » reste à l'écran.
  await champ.click();
  const ecran = await page.evaluate(() => window.innerHeight);
  const visible = Math.round(ecran * 0.55);
  await page.evaluate((h) => (window as unknown as { clavier: (h: number) => void }).clavier(h), visible);
  await expect.poll(async () => Math.round((await apercu.boundingBox())!.height)).toBe(visible);
  const zone = (await champ.boundingBox())!;
  expect(zone.y + zone.height).toBeLessThanOrEqual(visible);
  expect(zone.height).toBeGreaterThan(visible * 0.6);
  // Derrière le clavier : le fond de l'écran d'écriture, jamais la liste.
  expect(await page.evaluate((y) => document.elementFromPoint(100, y)?.closest("[role=dialog]")?.getAttribute("aria-label"), visible + 40)).toBe("Ce que reçoit le fournisseur");
  const enregistrer = apercu.getByRole("button", { name: "Enregistrer", exact: true });
  expect((await enregistrer.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await champ.fill((await champ.inputValue()).replace("Bonjour,", "Bonjour Paul,\nJe passe jeudi matin au dépôt."));
  // Le curseur reste visible : le champ défile tout seul jusqu'à lui (texte plus long que l'écran).
  await champ.press("Control+End");
  await champ.pressSequentially("\nÀ jeudi.");
  // (à la marge intérieure près : 12 px)
  expect(await champ.evaluate((t: HTMLTextAreaElement) => t.scrollTop + t.clientHeight >= t.scrollHeight - 16)).toBe(true);
  await captureUx(page, "apercu-3b-email-modification-clavier-ouvert");
  await enregistrer.click();
  await page.evaluate((h) => (window as unknown as { clavier: (h: number) => void }).clavier(h), ecran);
  await expect(champ).toHaveCount(0);
  await expect(apercu.getByText(/Je passe jeudi matin au dépôt\./)).toBeVisible();
  await expect(apercu.getByText(/\(votre lien personnel\)/)).toBeVisible();
  // Rouvert, l'aperçu montre encore le PDF d'abord, et l'e-mail modifié est toujours là.
  // Au clavier de l'ordinateur : Tab reste dans l'aperçu, Échap revient à la liste (recette de nuit, 25 décembre 2026).
  for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.closest("[role=dialog]")?.getAttribute("aria-label"))).toBe("Ce que reçoit le fournisseur");
  await page.keyboard.press("Escape");
  await expect(apercu).toHaveCount(0);
  await actions.getByRole("button", { name: "Aperçu" }).click();
  await apercu.getByRole("button", { name: "Revenir à ma liste" }).click();
  await actions.getByRole("button", { name: "Aperçu" }).click();
  await expect(apercu.getByRole("tab", { name: "Le PDF" })).toHaveAttribute("aria-selected", "true");
  await ongletMail.click();
  await expect(apercu.getByText(/Je passe jeudi matin au dépôt\./)).toBeVisible();
  await apercu.getByRole("button", { name: "Remettre le texte de Mobiiz" }).click();
  await expect(apercu.getByText(/Je passe jeudi matin/)).toHaveCount(0);
  await apercu.getByRole("tab", { name: "Le PDF" }).click();
  await expect(apercu.getByText("Objet :")).toHaveCount(0);
  await expect(apercu.getByRole("tabpanel", { name: "Le PDF" }).getByRole("img", { name: "Page 1" })).toBeInViewport({ timeout: 20_000 });
  await captureUx(page, "apercu-2-pdf");
  await expect(apercu.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeInViewport();
  await expect(apercu.getByRole("button", { name: "Revenir à ma liste" })).toBeInViewport();
  await apercu.getByRole("button", { name: "Ouvrir en plein écran" }).click();
  const pdf = page.getByRole("dialog", { name: "Le PDF joint" });
  await expect(pdf.getByRole("button", { name: "Fermer le document" })).toBeVisible();
  // Le PDF est arrivé (le même générateur que celui du fournisseur) : il se télécharge.
  await expect(pdf.getByRole("link", { name: "Télécharger" })).toBeVisible();
  // Retour du fondateur (2026-10-11) : « quand le PDF s'ouvre, qu'on le voie en entier ; on zoome si on veut plus
  // grand ». La première page tient entière dans l'écran, en largeur et en hauteur.
  const premiere = pdf.getByRole("img", { name: "Page 1" });
  await expect(premiere).toBeVisible();
  const box = (await premiere.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5);
  await pdf.getByRole("button", { name: "Fermer le document" }).click();
  // Depuis l'aperçu, l'envoi : on choisit à qui.
  await apercu.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  await expect(page.getByRole("dialog", { name: "À qui j'envoie ?" })).toBeVisible();
});

test("§50.7 : les deux boutons du bas sont là même s'il reste des lignes orange", async ({ page }) => {
  // Retour du fondateur (2026-10-10, capture iPhone) : « je ne vois toujours pas les deux boutons flottants ici » : la liste
  // avait encore des lignes orange. Les boutons sont toujours là ; l'aperçu montre ce qui partirait, et « Envoyer » mène
  // d'abord à la première ligne à régler (rien ne part avec une ligne orange).
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list.getByRole("img", { name: "à vérifier" }).first()).toBeVisible();
  // ANCIEN SUPPRIMÉ (Greg, 5 décembre 2026) : plus aucun badge « À vérifier » sur une ligne ; à la place, « ⓘ phrase · Modifier ».
  await expect(list.getByText(/^À vérifier$/)).toHaveCount(0);
  await expect(list.locator("[data-hypothese]").first()).toBeVisible();
  await expect(list.locator("[data-hypothese]").first().getByRole("button", { name: /^Modifier l'hypothèse/ })).toBeVisible();
  const actions = page.getByRole("group", { name: "Envoyer la liste" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(actions.getByRole("button", { name: "Aperçu" })).toBeInViewport();
  await expect(actions.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeInViewport();
  // « Envoyer » (RÈGLE CHANGÉE, Greg, 13 décembre 2026 : jamais un blocage) : Mobiiz dit ce qui n'est pas réglé, l'artisan
  // choisit (« Les vérifier », « Tout est bon, envoyer », ou « Envoyer sans » pour un point non réglé). Avant : « Règle d'abord ».
  await actions.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  await expect(page.getByRole("dialog", { name: "À qui j'envoie ?" })).toHaveCount(0);
  await expect(page.getByRole("alertdialog", { name: "Lignes à vérifier" }).or(page.getByRole("button", { name: "Envoyer sans" })).first()).toBeVisible();
  await expect(page.getByText(/Règle d'abord/)).toHaveCount(0);
  // L'aperçu, lui, s'ouvre tout de suite : le mail et le PDF tels qu'ils partiraient.
  await actions.getByRole("button", { name: "Aperçu" }).click();
  const apercu = page.getByRole("dialog", { name: "Ce que reçoit le fournisseur" });
  await apercu.getByRole("button", { name: "Ouvrir en plein écran" }).click();
  const pdf = page.getByRole("dialog", { name: "Le PDF joint" });
  await expect(pdf.getByRole("link", { name: "Télécharger" })).toBeVisible();
});

test("§50.7 : une ligne ouverte passe au premier plan, le reste flouté ; un tap à côté la referme", async ({ page }) => {
  // Retour du fondateur (2026-10-11, capture iPhone) : « quand on ouvre une case, c'est pas terrible visuellement ; floute le
  // reste pour rendre plus lisible et visible la case ouverte ».
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  // « Demander les prix à mes négoces » tient sur une ligne, même sur un iPhone étroit (375 px).
  await page.setViewportSize({ width: 375, height: 812 });
  const envoyer = page.getByRole("group", { name: "Envoyer la liste" }).getByRole("button", { name: "Demander les prix à mes négoces" });
  expect((await envoyer.boundingBox())!.height).toBeLessThan(60);
  await list.getByRole("button", { name: /^Modifier la ligne : / }).first().click();
  const ouverte = list.getByRole("group", { name: /^Ligne ouverte : / });
  await expect(ouverte).toHaveCount(1);
  const voile = page.getByRole("button", { name: "Fermer la ligne ouverte" });
  await expect(voile).toBeVisible();
  await expect(voile).toHaveCSS("backdrop-filter", /blur/);
  // La ligne ouverte est AU-DESSUS du voile : un tap en son milieu la touche, elle.
  const box = (await ouverte.boundingBox())!;
  const dessus = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("[aria-label^='Ligne ouverte']") !== null, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(dessus).toBe(true);
  // Un tap sur le flou, à côté, la referme.
  await voile.click({ position: { x: 10, y: 10 } });
  await expect(ouverte).toHaveCount(0);
  await expect(voile).toHaveCount(0);
});

test("une ligne ouverte en bas d'un petit écran se montre en entier (feuille du bas), et un glissement sur le flou ne la referme pas", async ({ page }) => {
  // Retour de Greg (12 novembre 2026, captures test.mobiiz.fr dans un navigateur à barres haute et basse) : la ligne ouverte
  // ne montrait que « Modifier le nom », ses boutons sous l'écran ; « Ici je ne peux pas scroller pour modifier ».
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await passQuestions(page);
  await openList(page);
  await page.setViewportSize({ width: 375, height: 520 });
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  // La ligne est tout en bas de l'écran quand on l'ouvre : son crayon est à peine visible.
  const crayon = list.getByRole("button", { name: /^Modifier la ligne : / }).first();
  await crayon.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - (window.innerHeight - 50)));
  await crayon.click();
  const ouverte = list.getByRole("group", { name: /^Ligne ouverte : / });
  await expect(ouverte).toHaveCount(1);
  // La page a défilé d'elle-même : la ligne ouverte tient dans l'écran, boutons compris (ou son haut est sous l'en-tête).
  // Greg, 22 novembre 2026 : elle s'ouvre en feuille collée en bas de l'écran ; « Enregistrer » est à portée du pouce.
  await expect
    .poll(async () => ouverte.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom <= window.innerHeight + 1 && r.top >= 0;
    }))
    .toBe(true);
  await expect(ouverte.getByRole("button", { name: "Enregistrer", exact: true })).toBeVisible();
  // Greg, 22 novembre 2026 : la feuille tient dans l'écran et défile d'elle-même ; un glissement sur le flou ne la referme pas.
  await page.mouse.move(8, 400);
  await page.mouse.down();
  await page.mouse.move(8, 340, { steps: 4 });
  await page.mouse.move(8, 280, { steps: 4 });
  await page.mouse.up();
  await expect(ouverte).toHaveCount(1);
  // Un appui sans glisser referme toujours.
  await page.getByRole("button", { name: "Fermer la ligne ouverte" }).click({ position: { x: 8, y: 8 } });
  await expect(ouverte).toHaveCount(0);
});

test("§49.8 : une info qui manque se demande en clair sur la ligne qu'elle concerne, avec ses boutons", async ({ page }) => {
  // Retour du fondateur (2026-10-11, capture iPhone) : « Liteaux 27×40, Section à préciser : je ne sais pas quoi faire. On
  // doit comprendre sans réfléchir. » Ce qui manquait aux liteaux était dit aussi sur les tuiles, et sa question vivait sur
  // la carte des tuiles : celle des liteaux, ouverte, était vide.
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-canal-manque.pdf"));
  // Les questions au premier bouton, sauf le traitement des liteaux : laissé sans réponse, il revient sur la ligne, orange.
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await repondreAuxQuestions(page, (q, boutons) => (/traitement/i.test(q) ? "Je ne sais pas" : boutons.getByRole("button").first()));
  await calculerEtVoirMaListe(page);
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toBeVisible({ timeout: 60_000 });
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  const liteaux = list.getByRole("listitem").filter({ hasText: /^Liteaux/ }).first();
  const tuiles = list.getByRole("listitem").filter({ hasText: /^Tuiles Canal/ }).first();
  await expect(liteaux.getByText("Traitement à préciser")).toBeVisible();
  // La tuile n'a pas à dire ce qui manque aux liteaux.
  await expect(tuiles.getByText("Traitement à préciser")).toHaveCount(0);
  await liteaux.getByRole("button", { name: /^Modifier la ligne : / }).click();
  // La question, en toutes lettres, et ses réponses : rien à deviner.
  const question = liteaux.getByRole("group", { name: "Traitement des liteaux" });
  // Check UX, point 2 (Greg, 8 décembre 2026) : la question est le titre de la fiche ouverte.
  await expect(liteaux.getByRole("heading", { name: "Traitement des liteaux ?" })).toBeVisible();
  await question.getByRole("button", { name: "Classe 2" }).click();
  await settle(page);
  await expect(list.getByText("Traitement à préciser")).toHaveCount(0);
});

test("§49.8 : un tap refusé par le serveur se dit DANS la ligne ouverte, jamais en silence", async ({ page }) => {
  // Retour du fondateur (2026-10-10, capture iPhone) : « Quand je clique sur un bouton, rien ne se passe. »
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  const orange = list.getByRole("listitem").filter({ has: page.getByRole("img", { name: "à vérifier" }) }).first();
  const card = await openRow(orange);
  await page.route(/\/v1\/quantitatifs\/[^/]+\/(reponses|corrections)/, (route) =>
    route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: { code: "conflict", message: "Cette liste a changé, recharge la page.", retryable: false } }) }),
  );
  // La première ligne orange est celle des bacs : leur longueur se saisit en mètres (18 novembre 2026), puis « OK ».
  const champ = card.locator("input").first();
  if ((await champ.count()) > 0) {
    await champ.fill("5");
    await card.getByRole("button", { name: "OK", exact: true }).click();
  } else await card.getByRole("button").first().click();
  await expect(orange.getByRole("alert")).toBeVisible();
});

test("§49.8 : chaque ligne orange passe au vert dans sa carte, un geste par ligne, sans quitter la liste", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  // Les questions de comptoir laissées sans réponse : leurs lignes sortent orange « Info manquante ».
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  const url = page.url();
  // Plus de bouton vers un autre écran.
  await expect(list.getByRole("button", { name: /^Vérifier/ })).toHaveCount(0);
  // §50.7 : une ligne orange garde son point et sa raison, sans carte dépliée ; un tap l'ouvre, un geste la règle.
  const oranges = list.getByRole("listitem").filter({ has: page.getByRole("img", { name: "à vérifier" }) });
  const start = await oranges.count();
  expect(start).toBeGreaterThan(0);
  await expect(list.getByRole("group", { name: /^Régler : / })).toHaveCount(0);
  // La raison en entier, jamais coupée par « … ».
  for (const li of await oranges.all()) expect(await li.innerText()).not.toContain("…");

  // Un geste par ligne : une réponse peut faire naître une ligne (« Je façonne » → la bobine) ; elle compte pour une.
  const seen = new Set<string>();
  let gestures = 0;
  let choices = 0;
  while ((await oranges.count()) > 0 && gestures < 20) {
    const card = await openRow(oranges.first());
    seen.add((await card.getAttribute("aria-label"))!);
    const asks = card.getByRole("group");
    // Un choix à faire : un tap sur un bouton, la ligne se recalcule. Plusieurs valeurs par défaut : « C'est bon » les
    // confirme d'un coup. Un écart : « Garder ».
    const champ = card.locator("input");
    if ((await champ.count()) > 0 && (await card.getByRole("button", { name: "OK", exact: true }).count()) > 0) {
      // Une donnée qui s'écrit (la longueur des bacs, en mètres, 18 novembre 2026) : un nombre, « OK ».
      await champ.first().fill("5");
      await card.getByRole("button", { name: "OK", exact: true }).click();
      choices++;
    } else if ((await asks.count()) === 1 && !/^Modifier/.test(await asks.getByRole("button").first().innerText()) && (await card.getByRole("button", { name: /^C'est bon/ }).count()) === 0) {
      // Un seul choix et rien d'autre à confirmer. (Un choix ET « C'est bon » : une valeur par défaut de plus, par exemple
      // la largeur de la bobine une fois le rampant donné ; « C'est bon » confirme tout d'un geste.)
      await asks.getByRole("button").first().click();
      choices++;
    } else await card.getByRole("button", { name: /^(Garder|C'est bon|Oui|Valider)/ }).first().click();
    gestures++;
    await settle(page);
    // Jamais un autre écran : pas de fenêtre, pas de changement d'adresse.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(page.url()).toBe(url);
  }
  expect(gestures).toBe(seen.size);
  expect(choices).toBeGreaterThan(0);
  await expect(list.getByRole("img", { name: "à vérifier" })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
});

test("une lecture refusée au départ se dit, avec sa raison et « Réessayer » : jamais d'analyse sans fin", async ({ page }) => {
  // Série chargée du 27 novembre 2026 : inscription, chantier et dépôt dépassaient les 30 s par défaut (seul, 4 s).
  test.setTimeout(90_000);
  await signUp(page);
  await createProject(page, "Toiture Le Goff", "M. Le Goff", "4 rue du Port, Paimpol");
  // Le serveur refuse le lancement (ici : trop d'essais en une heure).
  let refused = 0;
  await page.route(/\/v1\/quantitatifs\?ecran=1$/, async (route) => {
    if (route.request().method() !== "POST" || refused > 0) return route.fallback();
    refused++;
    await route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "too_many_requests", message: "Too many requests, retry later" } }) });
  });
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  // §50.1 : la raison en une phrase, et « Réessayer ».
  await expect(page.getByRole("alert").filter({ hasText: "Trop d'essais en peu de temps" })).toBeVisible({ timeout: 30_000 });
  // « Réessayer » relance la lecture, qui passe cette fois.
  await page.getByRole("button", { name: "Réessayer" }).click();
  await passQuestions(page);
  expect(refused).toBe(1);
});

test("zinguerie : une seule question de pliage pour le devis, une pièce se change au récapitulatif, et la barre des lignes orange reste en haut sans rien cacher", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Le Goff", "M. Le Goff", "4 rue du Port, Paimpol");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-zinguerie.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  // §49.4 : le façonnage de chaque pièce est obligatoire ; tant qu'une question est posée, pas de « Calculer ma liste »,
  // et un façonnage n'a pas de « Je ne sais pas » (jamais une pièce sans réponse dans la liste).
  await expect(calculerMaListe(page)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toHaveCount(0);
  const posees = await repondreAuxQuestions(page, async (q, boutons) => {
    if (/façonnes|plies|Pliage/.test(q)) await expect(boutons.getByRole("button", { name: "Je ne sais pas" })).toHaveCount(0);
    return null;
  });
  // Greg, 17 novembre 2026 : « "Je plie" : une seule réponse pour tout le devis, plus jamais pièce par pièce ». La bande de
  // ventilation et la rive partagent UNE question (avant : une par pièce écrite, à son nom).
  // Greg, 6 décembre 2026 : une question de 3 à 6 mots.
  expect(posees.filter((q) => /^Pliage des pièces/.test(q))).toEqual(["Pliage des pièces zinc ?"]);
  expect(posees.filter((q) => /^Bande de (ventilation|rive).*façonnes/.test(q))).toEqual([]);
  expect(posees.filter((q) => /Bandes zinc \(solin/.test(q))).toHaveLength(0);
  // « Dév. 200 » est écrit : jamais redemandé.
  expect(posees.filter((q) => /^Bande de rive .*développé/.test(q))).toHaveLength(0);
  await lancerLeCalcul(page);
  // Le développé de la bande de ventilation n'est pas connu (« Je ne sais pas ») : « Combien de feuilles ? » revient d'abord.
  await revenirAuxFeuilles(page);
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026, nuit) : plus d'étape de réglages pièce par pièce ; le calcul part seul et la
  // liste s'ouvre directement, le choix « Je façonne » fait une fois pour tout le devis (modifiable sur chaque ligne).
  await expect(page.getByRole("list", { name: "Ton choix, pièce par pièce" })).toHaveCount(0);
  await voirMaListe(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("list", { name: "Ton choix, pièce par pièce" })).toHaveCount(0);
  // Proposition 01 (Greg, 11 décembre 2026) : le bandeau « Quantités à vérifier » est retiré.
  await expect(list.getByRole("button", { name: /^\d+ lignes? à vérifier$/ })).toHaveCount(0);
  // « Je façonne » pour tout le devis : les pièces pliées partent en feuilles de zinc.
  await expect(list.getByText(/^Feuilles/).first()).toBeVisible();
  // Check UX, point 3 (Greg, 8 décembre 2026) : « N points à vérifier » et « Commencer », qui ouvre le premier point.
  await page.evaluate(() => window.scrollTo(0, 0));
  const suivi = page.getByRole("region", { name: "Suivi du chantier" });
  await expect(suivi).toContainText(/\d+ points? à vérifier/);
  await expect(suivi).not.toContainText(/à valider/);
  await suivi.getByRole("button", { name: "Commencer" }).click();
  await expect(page.getByRole("group", { name: /^Ligne ouverte : / })).toBeVisible();
});

test("feuilles de zinc : le nombre, une estimation, s'ajuste d'un toucher dans la ligne ouverte", async ({ page }) => {
  // Greg, 17 novembre 2026 : « c'est une estimation, le nombre de feuilles doit s'ajuster d'un toucher ». RÈGLE CHANGÉE (Greg,
  // 5 décembre 2026, la ligne compacte) : le « − / + » est dans la ligne ouverte (le crayon) ; avant, sous chaque ligne fermée.
  await signUp(page);
  await createProject(page, "Toiture Le Goff", "M. Le Goff", "4 rue du Port, Paimpol");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-zinguerie.pdf"));
  await passQuestions(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  // Ligne fermée : plus de « − / + ».
  await expect(list.getByRole("group", { name: /^Quantité : / })).toHaveCount(0);
  const crayon = list.getByRole("button", { name: /^Modifier la ligne : Feuilles/ }).first();
  const nom = (await crayon.getAttribute("aria-label"))!.replace(/^Modifier la ligne : /, "");
  await crayon.click();
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, point 5) : la quantité se tape dans la fiche, puis UN « Enregistrer ».
  const reglage = page.getByRole("group", { name: `Ligne ouverte : ${nom}` }).getByLabel(`Quantité : ${nom}`);
  await expect(reglage).toBeVisible();
  const avant = Number((await reglage.inputValue()).trim().replace(",", "."));
  expect(avant).toBeGreaterThan(0);
  // Une feuille de plus, gardée par le serveur (elle est encore là après avoir rechargé la page).
  const garde = page.waitForResponse((r) => /\/v1\/quantitatifs\/[^/]+\/corrections/.test(r.url()) && r.request().method() === "POST");
  await reglage.fill(String(avant + 1));
  await page.getByRole("group", { name: `Ligne ouverte : ${nom}` }).getByRole("button", { name: "Enregistrer", exact: true }).click();
  expect((await garde).status()).toBeLessThan(300);
  await page.reload();
  await page.getByRole("region", { name: "Liste des fournitures" }).getByRole("button", { name: `Modifier la ligne : ${nom}` }).click();
  await expect(page.getByRole("group", { name: `Ligne ouverte : ${nom}` }).getByLabel(`Quantité : ${nom}`)).toHaveValue(String(avant + 1), { timeout: 30_000 });
});

test("étape « Suggestions » (Greg, 17 et 18 novembre 2026) : une carte à cases APRÈS les questions, juste avant le quantitatif ; coché, l'article entre dans la liste ; le reste n'existe pas", async ({ page }) => {
  // Le chantier ardoise et zinguerie de Greg (D-2026-020, anonymisé) : la gouttière a ses crochets écrits, pas ses naissances.
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
  const carte = carteSuggestions(page);
  // Règle changée (Greg, 18 novembre 2026) : « J'aimerais que les suggestions arrivent à la fin, avant le quantitatif ».
  // Les questions d'abord : la carte n'est pas là tant qu'il en reste une ; ni « Calculer ma liste » avant elle.
  // La carte des habitudes (Greg, 6 décembre 2026) ou une question ; une question sans bouton (la commune) compte aussi.
  await expect(boutonsDeLaQuestion(page).or(carteHabitudes(page)).first()).toBeAttached({ timeout: 60_000 });
  await expect(carte).toHaveCount(0);
  const avant = await repondreAuxQuestions(page, () => null, true);
  expect(avant.length).toBeGreaterThan(0);
  expect(avant.join(" | ")).not.toMatch(/angle|talon|consommable/i);
  await expect(carte).toBeVisible();
  // Points 14 et 15 : une seule étape, les mots de Greg, des cases tirées de la fiche ; les crochets, écrits, ne sont pas proposés.
  await expect(carte.getByText("Coche ce qu'il te faut, on l'ajoute à ta liste.")).toBeVisible();
  const cases = carte.getByRole("checkbox");
  // Greg, 18 novembre 2026 : les consommables sont des cases aussi (plus jamais d'office, plus de question oui / non) ; sans limite de nombre (skill du fondateur, 18/11/2026) : huit cases (pointes de liteaux et dauphins compris).
  // Greg, 21 novembre 2026 (soir) : la sortie de ventilation en plus. Greg, 22 novembre 2026 : « Pointes pour liteaux »
  // seulement s'il y a des liteaux (ce devis n'en a pas) : huit cases (avant : neuf). Puis (A-INTEGRER §3, 22 novembre 2026)
  // « Clous d'ardoise (égout, rives, faîtage) » : neuf cases, rangées par catégorie.
  // Greg, 5 décembre 2026 (réponse B, G2-r11 et D46-r26) : liteaux, contre-liteaux, écran sous-toiture et colliers de descente
  // proposés aussi : treize cases. Greg, 12 décembre 2026 : les cuvettes (« jambons ») en tête de descente : quatorze.
  await expect(cases).toHaveCount(14);
  if (process.env.CAPTURES_SORTIE) await page.screenshot({ path: path.join(process.env.CAPTURES_SORTIE, "d4-suggestions.png") });
  await expect(carte.getByRole("checkbox", { name: "Clous d'ardoise (égout, rives, faîtage)" })).not.toBeChecked();
  await expect(carte.getByText("Fixations", { exact: true })).toBeVisible();
  await expect(carte.getByRole("checkbox", { name: /pointes/i })).toHaveCount(0);
  await expect(carte.getByRole("checkbox", { name: "Cartouches de silicone zinc" })).not.toBeChecked();
  // Greg, 21 novembre 2026 (soir) : la sortie de ventilation est proposée sur toute couverture écrite avec sa surface et sans
  // sortie de toit au devis ; plus de limite de nombre (skill du fondateur) : les vis restent proposées.
  await expect(carte.getByRole("checkbox", { name: SORTIE_DE_VENTILATION, exact: true })).not.toBeChecked();
  await expect(carte.getByRole("checkbox", { name: /^Vis inox/ })).not.toBeChecked();
  await expect(carte.getByRole("checkbox", { name: "Naissances (une par descente)" })).not.toBeChecked();
  await expect(carte.getByRole("checkbox", { name: "Talons (fonds) de gouttière, 2 par tronçon" })).not.toBeChecked();
  await expect(carte.getByRole("checkbox", { name: "Angles de gouttière (si tu ne les fabriques pas)" })).not.toBeChecked();
  await expect(carte.getByRole("checkbox", { name: /crochet/i })).toHaveCount(0);
  // Tant que l'étape est ouverte : aucune question, et « Calculer ma liste » n'est pas encore proposé.
  await expect(boutonsDeLaQuestion(page)).toHaveCount(0);
  await expect(calculerMaListe(page)).toHaveCount(0);
  // Point 17 : des cases larges (48 px au moins), dans l'écran, sans défilement horizontal.
  const lignes = carte.getByRole("checkbox");
  for (let i = 0; i < (await lignes.count()); i++) {
    const b = (await lignes.nth(i).boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(48);
    expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(carte.getByText("Rien de coché : ta liste reste telle que ton devis la dit.")).toBeVisible();
  await lignes.filter({ hasText: "Naissances (une par descente)" }).click();
  await expect(carte.getByRole("checkbox", { name: "Naissances (une par descente)" })).toBeChecked();
  await expect(carte.getByText("1 article sera ajouté à ta liste.")).toBeVisible();
  await carte.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(carte).toBeHidden({ timeout: 15_000 });
  // Point 16 : après « Continuer », seulement ce qu'une case cochée demande (rien pour les angles, non cochés), puis
  // « Calculer ma liste ».
  const posees = await repondreAuxQuestions(page);
  expect(posees.join(" | ")).not.toMatch(/angle|talon|consommable/i);
  await calculerEtVoirMaListe(page);
  for (let i = 0; i < 3 && (await boutonsDeLaQuestion(page).count()) > 0; i++) {
    posees.push(...(await repondreAuxQuestions(page)));
    await calculerEtVoirMaListe(page);
  }
  expect(posees.join(" | ")).not.toMatch(/angle|talon/i);
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 60_000 });
  await expect(liste.getByText(/^Naissances/).first()).toBeVisible();
  await expect(liste.getByText(/Talons de gouttière|Angles de gouttière|silicone|Vis inox|Sortie de ventilation|Pattes de fixation/)).toHaveCount(0);
  // Plus jamais « développé ? » dans une ligne.
  await expect(liste.getByText(/développé \?/)).toHaveCount(0);
});

test("étape « Suggestions » sans question à poser (Greg, 18 novembre 2026) : la carte s'affiche quand même, avant la liste ; « Continuer » sans rien cocher laisse la liste telle quelle", async ({ page }) => {
  await signUp(page);
  // Une gouttière entièrement décrite : toutes les questions sont répondues d'avance, par le serveur.
  const q = await apiJson<{ id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "POST", "/v1/quantitatifs", {
    reference: "Maison Le Roux",
    adresse: "29200 Brest",
    lignes: [{ libelle: "Gouttière zinc demi-ronde de 25, crochets bandeau", quantite: "12", unite: "ml" }],
  });
  expect(q.status).toBe(201);
  let courant = q.body;
  for (let i = 0; i < 10 && courant.questions.length > 0; i++) {
    const question = courant.questions[0]!;
    courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect(courant.questions).toEqual([]);
  await page.goto(`/chantiers/${q.body.projetId}`);
  // Aucune question, mais des oublis probables : la carte passe avant la liste.
  const carte = carteSuggestions(page);
  await expect(carte).toBeVisible({ timeout: 30_000 });
  await expect(carte.getByRole("checkbox", { name: "Naissances (une par descente)" })).toBeVisible();
  await expect(boutonsDeLaQuestion(page)).toHaveCount(0);
  await carte.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(carte).toBeHidden({ timeout: 15_000 });
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 30_000 });
  await expect(liste.getByText(/^Naissances/)).toHaveCount(0);
  // Répondue une fois : en revenant sur le chantier, la carte ne revient pas.
  await page.reload();
  await expect(liste).toBeVisible({ timeout: 30_000 });
  await expect(carte).toHaveCount(0);
});

test("rien ne part vide : un devis où je ne lis aucune ligne se dit en une phrase, avec « Réessayer », jamais un bouton d'envoi", async ({ page }) => {
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-vide.pdf"));
  // §50.1 : en cas d'échec, la raison en une phrase et « Réessayer », rien d'autre.
  const failure = page.getByRole("region", { name: "Lecture du devis" });
  await expect(failure.getByText("Je n'ai rien lu dans ce devis.")).toBeVisible({ timeout: 60_000 });
  await expect(failure.getByRole("button")).toHaveText(["Réessayer"]);
  await expect(page.getByRole("button", { name: /Demander les prix à mes négoces/ })).toHaveCount(0);
  // Un devis déposé par erreur se retire depuis le menu du chantier ; le chantier attend un autre PDF.
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  await page.getByRole("menuitem", { name: "Retirer le devis" }).click();
  await page.getByRole("button", { name: "Oui, retirer" }).click();
  await expect(page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/)).toBeAttached({ timeout: 20_000 });
});

test("§50 : trois écrans, et rien de ce que le §50.4 a retiré", async ({ page }) => {
  const banned = [/L'IA peut se tromper/, /coupes/, /Info manquante/, /\d+ fournitures? ·/, /À vérifier \(/, /C'est bon \(/, /Tout est bon/, /Corriger le devis lu/, /Une mesure mal lue/];
  const clean = async () => {
    const text = await page.locator("main").innerText();
    for (const b of banned) expect(text, String(b)).not.toMatch(b);
    await expect(page.getByRole("button", { name: /^Corriger/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^(Ouvrir|Supprimer) devis/ })).toHaveCount(0);
  };
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  // 1. Le document par le « + » de la conversation (Greg, 7 novembre 2026).
  await expect(page.getByRole("button", { name: "Ajouter : photo de ton toit, de ton devis ou de tes notes, ou document" })).toBeVisible();
  await clean();
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  // 2. Les questions : une discussion, une question à la fois avec ses boutons, puis « Calculer ma liste » dans le fil.
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await clean();
  // Une seule case : la barre du bas de la discussion.
  await expect(page.getByRole("textbox")).toHaveCount(1);
  // Le façonnage est obligatoire (48.6) ; le reste peut rester sans réponse.
  await repondreAuxQuestions(page, (q) => (/façonn/i.test(q) ? /^Je commande façonné/ : null));
  await calculerEtVoirMaListe(page);
  // 3. Ma liste : les oranges d'abord, chaque raison en cinq mots au plus ; un seul bouton d'envoi, deux liens dessous.
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  await clean();
  const cards = list.getByRole("list", { name: "Fournitures" }).locator(":scope > li");
  const n = await cards.count();
  let greenSeen = false;
  for (let i = 0; i < n; i++) {
    const orange = (await cards.nth(i).getByRole("img", { name: "à vérifier" }).count()) > 0;
    if (!orange) greenSeen = true;
    // Les oranges en premier : jamais une orange après une verte.
    else expect(greenSeen, `orange après une verte (carte ${i + 1})`).toBe(false);
  }
  await expect(page.getByRole("region", { name: "Suivi du chantier" })).toContainText(/\d+ points? à vérifier/);
  // Nouveau cap (22 octobre) : un gros « + Ajouter » sous les cartes ; plus de petits liens sous l'envoi.
  await expect(list.getByRole("button", { name: "Ajouter un article" })).toHaveText("Ajouter un article");
  await expect(list.getByRole("navigation", { name: "Autres gestes sur la liste" })).toHaveCount(0);

  // §50.7 : l'écran 3 est le document : « Ton chantier », le chantier en bref, puis la liste ; aucune voix.
  await expect(list.getByRole("heading", { name: "Ton chantier" })).toBeVisible();
  await expect(list.getByRole("region", { name: "Le chantier en bref" })).toBeVisible();
  await expect(page.getByText(/à la voix/i)).toHaveCount(0);
  // Une ligne orange garde son point et sa raison sur la ligne, sans carte dépliée : ses boutons n'existent qu'ouverte.
  await expect(list.getByRole("group", { name: /^Régler : / })).toHaveCount(0);
  const first = cards.first();
  await first.getByRole("button", { name: /^Modifier : / }).click();
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : la fiche d'une ligne : nom, quantité, unité, UN « Enregistrer », « Retirer ».
  await expect(first.getByRole("button", { name: "Enregistrer", exact: true })).toBeVisible();
  await expect(first.getByRole("button", { name: "Retirer de la liste" })).toBeVisible();
  // Retour du fondateur (2026-10-11) : le bref est UN texte descriptif, en un bloc ; « Modifier » ouvre ses lignes, chacune
  // se corrige d'un tap, et le texte suit.
  await closeOpenLine(page);
  const bref = list.getByRole("region", { name: "Le chantier en bref" });
  const texte = bref.getByRole("paragraph");
  await expect(texte).toHaveCount(1);
  await expect(bref.getByRole("button", { name: /^Modifier le bref : / })).toHaveCount(0);
  await bref.getByRole("button", { name: "Modifier le bref", exact: true }).click();
  const line = bref.getByRole("button", { name: /^Modifier le bref : / }).first();
  await line.click();
  await bref.getByRole("textbox").fill("Couverture de la maison principale");
  await bref.getByRole("button", { name: "OK" }).click();
  // §51 : une ligne de la fiche garde son nom (« Ouvrage : … ») ; la valeur réécrite est celle de l'artisan.
  await expect(bref.getByRole("button", { name: /^Modifier le bref : (?:[^:]+ : )?Couverture de la maison principale$/ })).toBeVisible();
  await expect(texte).toContainText("Couverture de la maison principale");
  // Le client et l'adresse ne partent que si l'artisan les ajoute : la case existe, décochée.
  await expect(bref.getByRole("checkbox", { name: "Ajouter le nom du client et l'adresse" })).not.toBeChecked();
  await bref.getByRole("button", { name: "Terminer", exact: true }).click();
  await expect(bref.getByRole("button", { name: /^Modifier le bref : / })).toHaveCount(0);
  // « Demander les prix à mes négoces » ne montre plus d'aperçu : seulement « À qui j'envoie ? ».
  await confirmDoubts(page);
  await list.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  // Greg, 12 décembre 2026 : sans commune (ici, dite dans la discussion), un champ simple la demande d'abord.
  // Greg, 13 décembre 2026 : jamais bloqué ; les lignes non vérifiées se gardent d'un toucher (« Tout est bon, envoyer »).
  const commune = page.getByRole("dialog", { name: "Commune du chantier" });
  const aVerifier = page.getByRole("alertdialog", { name: "Lignes à vérifier" });
  const sheet = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  for (let i = 0; i < 6 && !(await sheet.isVisible()); i++) {
    await expect(commune.or(aVerifier).or(sheet).or(page.getByRole("button", { name: "Envoyer sans" })).first()).toBeVisible();
    if (await commune.isVisible()) await commune.getByRole("button", { name: "Envoyer sans commune" }).click();
    else if (await aVerifier.isVisible()) await aVerifier.getByRole("button", { name: "Tout est bon, envoyer" }).click();
    else if (await page.getByRole("button", { name: "Envoyer sans" }).isVisible()) await page.getByRole("button", { name: "Envoyer sans" }).click();
  }
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("article", { name: "Demande de devis" })).toHaveCount(0);
  await expect(page.getByText("Ce que le fournisseur va recevoir", { exact: false })).toHaveCount(0);
});

test("§49.9 : une ligne nomme une fourniture ; les heures et le forfait sont repliés sous « lignes sans fourniture »", async ({ page }) => {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-reparation.pdf"));
  await passQuestions(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list.getByText(/^Tuile terre cuite mécanique/).first()).toBeVisible();
  // Jamais dans la liste : « Repositionnement des tuiles · 1,5 h », « Accès toiture… · 1 fft ».
  await expect(list.getByRole("listitem").filter({ hasText: "Repositionnement" })).toHaveCount(0);
  const folded = list.getByText("2 lignes sans fourniture");
  await expect(folded).toBeVisible();
  await expect(list.getByRole("list", { name: "Lignes sans fourniture" })).toBeHidden();
  await folded.click();
  const without = list.getByRole("list", { name: "Lignes sans fourniture" });
  await expect(without).toContainText("Repositionnement des tuiles");
  await expect(without).toContainText("1,5 h");
  await expect(without).toContainText("Accès toiture et mise en sécurité");
});

test("§51.6 (2026-10-12) : chaque ligne orange ouverte montre sa question en premier, avec ses réponses", async ({ page }) => {
  // Retour du fondateur (capture « Crochets … · Finition à préciser ») : la fiche proposait le nom, +/−, croquis, retirer,
  // mais rien pour répondre. Une ligne orange se règle là où on l'ouvre : sa question d'abord, ses boutons, « Autre ».
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await repondreAuxQuestions(page, (q) => (/façonn/i.test(q) ? /^Je commande façonné/ : null));
  await calculerEtVoirMaListe(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  // Greg, 28 octobre 2026 (point 2) : plus de légende ; l'état est sur la ligne (bordure orange, « Valider » à droite).
  await expect(list.getByText("Prêt à commander", { exact: true })).toHaveCount(0);
  await expect(list.getByText("À préciser : coche pour valider")).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^(Valider|À préciser, ouvrir) : / }).first()).toBeVisible();
  // Les lignes à régler sont rangées dans « À valider avant l'envoi » (Greg, 5 décembre 2026) ou restent dans la liste.
  const cards = list.getByRole("list", { name: /^(Fournitures|Points à valider)$/ }).locator(":scope > li");
  const oranges = cards.filter({ has: page.getByRole("img", { name: "à vérifier" }) });
  const n = await oranges.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const card = oranges.nth(i);
    await card.getByRole("button", { name: /^Modifier : / }).click();
    const regler = card.getByRole("group", { name: /^Régler : / });
    await expect(regler).toBeVisible();
    // Au moins une réponse possible, d'un tap, dans la fiche même.
    expect(await regler.getByRole("button").count(), `carte orange ${i + 1}`).toBeGreaterThan(0);
    // La question passe avant le reste de la fiche (le nom, la quantité).
    const nom = card.getByRole("button", { name: /^Modifier le nom/ });
    // La fiche s'ouvre en glissant : sous charge, on attend qu'elle soit posée avant de comparer.
    if (await nom.count()) {
      await expect
        .poll(async () => (await regler.boundingBox())!.y - (await nom.boundingBox())!.y, { message: `question avant le nom, carte orange ${i + 1}`, timeout: 10_000 })
        .toBeLessThan(0);
    }
    await closeOpenLine(page);
  }
});

test("la discussion des questions tient dans l'écran (Greg, 16 novembre 2026) : la barre en bas, la question et ses boutons visibles, rien de caché", async ({ page }) => {
  // Retour de Greg sur petit iPhone : défilement, bouton fixe qui cachait le contenu. Maintenant : un écran plein, la barre
  // de saisie collée en bas, le fil qui défile seul ; la question posée et tous ses boutons restent au-dessus de la barre.
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  const dialogue = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  const hauteur = page.viewportSize()!.height;
  const barre = (await dialogue.getByRole("textbox").boundingBox())!;
  expect(barre.y + barre.height).toBeLessThanOrEqual(hauteur);
  expect(barre.y).toBeGreaterThan(hauteur / 2);
  // Plus de bouton fixe par-dessus le contenu, ni de menu du bas sur cet écran.
  await expect(page.getByRole("group", { name: "Calculer ma liste" })).toHaveCount(0);
  await repondreAuxQuestions(page, async (_q, boutons) => {
    const tous = boutons.getByRole("button");
    for (let i = 0; i < (await tous.count()); i++) {
      await expect(tous.nth(i)).toBeInViewport({ ratio: 1 });
      const b = (await tous.nth(i).boundingBox())!;
      expect(b.y + b.height, "un bouton de réponse passe sous la barre de saisie").toBeLessThanOrEqual((await dialogue.getByRole("textbox").boundingBox())!.y);
      expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    return null;
  });
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026, nuit) : plus de « Calculer ma liste » ; tout répondu, le calcul part seul.
  await expect(calculerMaListe(page)).toHaveCount(0);
  await expect(page.getByText("Toutes tes réponses sont là : je calcule.").or(page.getByRole("region", { name: "Liste des fournitures" })).first()).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("e-mail pas encore confirmé (ami de Greg, 23 novembre 2026) : la vraie phrase et « Renvoyer le lien », jamais « Un champ n'est pas correctement rempli »", async ({ page }) => {
  // Le serveur refuse la lecture tant que l'adresse n'est pas confirmée (garde-fou du 15 novembre) : on simule ce refus, tel
  // qu'il part en ligne, et l'envoi du lien (rien ne part vraiment).
  await page.route("**/v1/quantitatifs?ecran=1", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: { code: "validation_failed", details: { reason: "email_non_verifie", phrase: "Confirme d'abord ton adresse e-mail : on t'a envoyé un lien à l'inscription. Ensuite, tu pourras faire analyser tes documents." } } }) });
  });
  let lienDemande = false;
  await page.route("**/v1/auth/send-verification-email", async (route) => {
    lienDemande = true;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: true }) });
  });
  await signUp(page);
  await createProject(page, "Toiture Le Goff", "M. Le Goff", "3 rue du Port, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const lecture = page.getByRole("region", { name: "Lecture du devis" });
  await expect(lecture.getByRole("alert")).toHaveText(/^Confirme d'abord ton adresse e-mail/, { timeout: 30_000 });
  await expect(page.getByText("Un champ n'est pas correctement rempli.")).toHaveCount(0);
  await lecture.getByRole("button", { name: "Renvoyer le lien de confirmation" }).click();
  await expect(lecture.getByRole("status")).toContainText("C'est envoyé.");
  expect(lienDemande).toBe(true);
  await expect(lecture.getByRole("button", { name: "Réessayer" })).toBeVisible();
});

test("Autre : quand la bonne réponse n'est pas dans les boutons, elle s'écrit dans la barre (une ardoise qui se nomme)", async ({ page }) => {
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  // La pente d'un toit d'ardoise n'est plus une question (Greg, 13 décembre 2026 : 4 questions au plus, ⓘ modifiable).
  await passerLaCarteDesHabitudes(page);
  await repondreAuxQuestions(page, async (q, boutons) => {
    expect(q).not.toBe("Pente du toit ?");
    // §51.4 : le façonnage a aussi « Autre ».
    if (/façonnes|plies|Pliage/i.test(q)) {
      await expect(boutons.getByRole("button", { name: "Autre", exact: true })).toHaveCount(1);
      return /^Je commande façonné/;
    }
    // Une qualité qui se nomme (l'ardoise) : la sienne s'écrit, et part telle quelle dans la désignation.
    if (/^(?:Quelle|Ton) ardoise|Qualité de l.ardoise/.test(q)) {
      await ecrireDansLaDiscussion(page, "Ardoise d'Angers");
      await expect(questions.getByText("Noté : Ardoise d'Angers.")).toBeVisible();
      return true;
    }
    return null;
  });
  await calculerEtVoirMaListe(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  await expect(list.getByText(/Ardoise d'Angers/).first()).toBeVisible();
});

test("retour du fondateur (2026-10-12) : un refus du serveur se dit dans la discussion, et la question fautive revient", async ({ page }) => {
  // Capture iPhone : « Un champ n'est pas correctement rempli » en haut de l'écran, sans dire où. Le refus nomme la réponse
  // (`reponses.N.valeur`) : Mobiiz dit la phrase et repose CETTE question, rien d'autre.
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  // Depuis le 16 novembre 2026, les réponses partent dès que tout est répondu : c'est là que le serveur refuse (une fois).
  let refuse = false;
  await page.route("**/reponses?**", async (route) => {
    const body = route.request().postDataJSON() as { reponses: { question: string }[] };
    const n = body.reponses.findIndex((r) => r.question.includes("rampant"));
    if (refuse || n < 0) return route.continue();
    refuse = true;
    await route.fulfill({ status: 400, json: { error: { code: "validation_failed", message: "Invalid request", supportId: "TEST-0001", retryable: false, details: [{ path: `reponses.${n}.valeur`, message: "Too big: expected string to have <=300 characters" }] } } });
  });
  let pente = 0;
  // RÈGLE CHANGÉE (13 décembre 2026) : la pente n'est plus demandée (45° en Bretagne, ⓘ) ; le refus porte sur le rampant.
  await passerLaCarteDesHabitudes(page);
  await repondreAuxQuestions(page, async (q) => {
    if (!/^Longueur du rampant/.test(q)) return /façonnes|plies|Pliage/i.test(q) ? /^Je commande façonné/ : null;
    pente++;
    if (refuse) {
      // Le refus : Mobiiz dit la phrase et repose CETTE question, rien d'autre ; « Calculer ma liste » n'est pas proposé.
      await expect(questions.getByText("Réponse trop longue : 300 caractères au plus.")).toBeVisible();
      await expect(page.getByText("Un champ n'est pas correctement rempli.")).toHaveCount(0);
      await expect(calculerMaListe(page)).toHaveCount(0);
    }
    await ecrireDansLaDiscussion(page, "6");
    return true;
  });
  expect(refuse).toBe(true);
  expect(pente).toBeGreaterThanOrEqual(2);
  // La réponse corrigée repart avec les autres ; tout répondu, le calcul part seul (Greg, 12 décembre 2026, nuit).
  await expect(page.getByText("Toutes tes réponses sont là : je calcule.").or(page.getByRole("region", { name: "Liste des fournitures" })).first()).toBeVisible({ timeout: 30_000 });
});

test("« Je ne sais pas » (RÈGLE CHANGÉE le 16 novembre 2026, avant : la poubelle) : la question part sans réponse, et se reprend d'un tap", async ({ page }) => {
  // « Donne la possibilité de supprimer des questions […] car parfois tout n'est pas pertinent. » La question part sans
  // réponse ; sa ligne reste orange dans la liste, où elle se règle (§51.6). Le façonnage, obligatoire, n'en a pas.
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  let reprise = false;
  // Tout répondu, le calcul part seul (Greg, 12 décembre 2026, nuit) : on l'écoute avant la dernière réponse.
  const sent = page.waitForRequest((r) => r.url().includes("/calcul") && r.method() === "POST", { timeout: 60_000 });
  await repondreAuxQuestions(page, async (q, boutons) => {
    if (/façonnes|plies|Pliage/i.test(q)) {
      await expect(boutons.getByRole("button", { name: "Je ne sais pas" })).toHaveCount(0);
      return /^Je commande façonné/;
    }
    if (/^(?:Quelle|Ton) ardoise|Qualité de l.ardoise/.test(q) && !reprise) {
      // Toucher sa réponse la rouvre : la même question revient, telle quelle.
      reprise = true;
      await boutons.getByRole("button", { name: "Je ne sais pas", exact: true }).click();
      await questions.getByRole("button", { name: "Modifier ma réponse : Je ne sais pas" }).last().click();
      await expect(boutons).toHaveAttribute("aria-label", /^(?:Quelle|Ton) ardoise|Qualité de l.ardoise/);
      return "Je ne sais pas";
    }
    return null;
  });
  expect(reprise).toBe(true);
  await lancerLeCalcul(page);
  const body = (await sent).postDataJSON() as { reponses: { question: string; valeur: string | null }[] };
  expect(body.reponses.filter((r) => r.valeur === null).length).toBeGreaterThanOrEqual(1);
  await voirMaListe(page);
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible({ timeout: 60_000 });
});

test("le développé du faîtage zinc n'est jamais demandé (Greg, 11 décembre 2026) : 33 cm par défaut, les feuilles sortent sans question de plus", async ({ page }) => {
  // Le cas C01 du banc d'essai (faîtage zinc sans développé), lecture enregistrée (repère « JEU-BANC-C01 »). RÈGLE CHANGÉE le
  // 11 décembre 2026 : avant, « Développé ? » puis, sur « Je ne sais pas », « Combien de feuilles ? » dans la discussion.
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  const { makePdf } = await import("../../api/test/support/pdf-fixtures");
  const pdf = Buffer.from(await makePdf(["devis"], [["1", "Faîtage zinc", "8 ml", "40,00", "320,00"]], "Total HT 320,00", "DEVIS JEU-BANC-C01"));
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles({ name: "devis.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  const avant = await repondreAuxQuestions(page);
  expect(avant.some((q) => /[Dd]éveloppé/.test(q))).toBe(false);
  await calculerEtVoirMaListe(page);
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 60_000 });
  await expect(liste.getByText(/Feuilles .*2 × 1 m/).first()).toBeVisible();
});

test("les habitudes sur UNE carte (Greg, 6 décembre 2026, iPhone) : « Je pars sur tes habitudes, tu confirmes ? », chaque ligne dit ce qu'elle concerne, « Modifier » ouvre ses boutons, puis jamais redemandée", async ({ page }) => {
  // Avant : « Comme d'habitude : 0,65 mm. » seul, sans dire de quoi il s'agit. L'habitude s'établit au deuxième chantier.
  await signUp(page);
  const JOINT = { lignes: [{ libelle: "Couverture zinc joint debout", quantite: "40", unite: "m2" }] };
  for (const n of [1, 2]) {
    const q = (await (await page.request.post("/v1/quantitatifs", { data: { ...JOINT, reference: `Chantier ${n}` } })).json()) as { id: string };
    expect((await page.request.post(`/v1/quantitatifs/${q.id}/reponses`, { data: { reponses: [{ question: "engine:param:faconnage", valeur: "1" }] } })).status()).toBeLessThan(300);
  }
  // Le troisième chantier : un devis déposé, comme l'artisan (la discussion des questions s'ouvre après la lecture).
  const { makePdf } = await import("../../api/test/support/pdf-fixtures");
  const pdf = Buffer.from(
    await makePdf(["devis"], [["1", "Couverture en ardoise naturelle 32x22 au crochet", "40 m2", "95,00", "3 800,00"], ["2", "Noue zinc", "6 ml", "50,00", "300,00"], ["3", "Abergement de cheminée zinc", "1 u", "300,00", "300,00"]], "Total HT 4 400,00", "DEVIS"),
  );
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles({ name: "devis.pdf", mimeType: "application/pdf", buffer: pdf });
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  // Règle changée : avant, une bulle « Façonnage : Je façonne, comme d'habitude » par habitude, mêlée aux questions.
  await expect(questions.getByText(/je garde/i).first()).toBeVisible();
  const carte = questions.getByRole("list", { name: "Mes habitudes" });
  await expect(carte.getByText(/^Façonnage : Je façonne/)).toBeVisible();
  await expect(questions.getByText(/comme d'habitude/)).toHaveCount(0);
  await captureUx(page, "03-habitudes");
  // « Modifier » ouvre les boutons de cette question, sur la carte même.
  await carte.getByRole("button", { name: /^Modifier : Façonnage/ }).click();
  await expect(carte.getByRole("button", { name: /Je façonne/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Oui, c'est bon", exact: true }).click();
  await expect(carte).toHaveCount(0);
  // Validée : la carte reste dans le fil, et le façonnage n'est plus jamais posé.
  await expect(questions.getByText("Je pars sur tes habitudes :")).toBeVisible();
  const posees = await repondreAuxQuestions(page, () => null, true);
  expect(posees.filter((q) => /façonn|Pliage des pièces/i.test(q) && !/pièces zinc/.test(q))).toEqual([]);
});

test("check UX, point 8 (Greg, 8 décembre 2026) : « Je pars sur tes habitudes » jamais pour un compte sans habitude", async ({ page }) => {
  await signUp(page);
  const { makePdf } = await import("../../api/test/support/pdf-fixtures");
  const pdf = Buffer.from(
    await makePdf(["devis"], [["1", "Couverture en ardoise naturelle 32x22 au crochet", "40 m2", "95,00", "3 800,00"], ["2", "Noue zinc", "6 ml", "50,00", "300,00"], ["3", "Abergement de cheminée zinc", "1 u", "300,00", "300,00"]], "Total HT 4 400,00", "DEVIS"),
  );
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles({ name: "devis.pdf", mimeType: "application/pdf", buffer: pdf });
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await expect(questions.getByRole("group").first()).toBeVisible();
  await expect(questions.getByText(/tes habitudes/)).toHaveCount(0);
});

test("temps deux (2026-10-12) : « Autre » partout où il y a des boutons, consommables compris", async ({ page }) => {
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  let avecBoutons = 0;
  await repondreAuxQuestions(page, async (_q, boutons) => {
    const reponses = boutons.getByRole("button").filter({ hasNotText: /^(Autre|Je ne sais pas)$/ });
    if ((await reponses.count()) > 0) {
      avecBoutons++;
      await expect(boutons.getByRole("button", { name: "Autre", exact: true })).toHaveCount(1);
    }
    return null;
  });
  expect(avecBoutons).toBeGreaterThan(0);
});

test("une adresse inconnue : une page en français, avec le chemin du retour (audit avant commercialisation)", async ({ page }) => {
  await page.goto("/cette-page-n-existe-pas");
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await expect(page.getByText(/This page could not be found|404/)).toHaveCount(0);
  await page.getByRole("link", { name: "Retour à l'accueil" }).click();
  await expect(page).not.toHaveURL(/cette-page-n-existe-pas/);
});

test("§50.1 : « Je lis ton devis » prend tout l'écran, avec le retour pour ne jamais rester coincé", async ({ page }) => {
  // Retour du fondateur (2026-10-11) : « je veux une animation plus fun qui prend tout l'écran ». La lecture simulée est
  // instantanée : ici l'API répond « lecture en cours », pour regarder l'écran le temps qu'il faut.
  await signUp(page);
  // L'écran lit l'état du quantitatif (`/v1/quantitatifs?…&ecran=1`) : « en cours », sans liste encore.
  const reading = (q: Record<string, unknown>) => ({ ...q, etat: "en_cours", ecran: null });
  await page.route(/\/v1\/quantitatifs(\?|$)/, async (route) => {
    try {
      const res = await route.fetch();
      const body = (await res.json()) as { items?: Record<string, unknown>[] } & Record<string, unknown>;
      await route.fulfill({ response: res, json: body.items ? { ...body, items: body.items.map(reading) } : reading(body) });
    } catch {
      // Requête annulée par l'application (elle relit l'état) : rien à répondre.
    }
  });
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  const lecture = page.getByRole("region", { name: "Analyse du devis" });
  await expect(lecture.getByRole("heading", { name: "Je lis ton devis" })).toBeVisible();
  const box = (await lecture.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeLessThanOrEqual(0.5);
  expect(box.y).toBeLessThanOrEqual(0.5);
  expect(box.width).toBeGreaterThanOrEqual(vp.width - 1);
  expect(box.height).toBeGreaterThanOrEqual(vp.height - 1);
  // Une seule phrase (§50.1) ; et un retour : la lecture continue, l'artisan est prévenu quand c'est prêt.
  await expect(lecture.getByRole("heading")).toHaveCount(1);
  await expect(lecture.getByRole("button", { name: "Revenir à mes listes" })).toBeVisible();
});

// Le service worker de l'app relit lui-même les données (réseau d'abord) : ses requêtes échappent à l'interception du
// test. Ce parcours suit plusieurs relectures de suite, il se joue donc sans lui.
test.describe("lecture suivie ligne par ligne", () => {
  test.use({ serviceWorkers: "block" });
  test("pendant la lecture, les lignes déjà lues s'affichent une par une sous « Lecture… »", async ({ page }) => {
    // Greg, 17 novembre 2026 : « affiche les lignes une par une dès qu'elles sont lues, pour que l'attente se voie comme une
    // liste qui se construit ». La lecture simulée est instantanée : ici l'API répond « en cours », d'abord sans ligne, puis
    // avec ce que le serveur a déjà lu, comme pendant une vraie lecture.
    await signUp(page);
    let lues: { lignes: string[]; total: number } | null = null;
    const reading = (q: Record<string, unknown>) => ({ ...q, etat: "en_cours", ecran: null, ...(lues ? { lecture: lues } : {}) });
    await page.route(/\/v1\/quantitatifs(\?|$)/, async (route) => {
      try {
        const res = await route.fetch();
        const body = (await res.json()) as { items?: Record<string, unknown>[] } & Record<string, unknown>;
        await route.fulfill({ response: res, json: body.items ? { ...body, items: body.items.map(reading) } : reading(body) });
      } catch {
        // Requête annulée par l'application (elle relit l'état) : rien à répondre.
      }
    });
    await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
    await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
    const lecture = page.getByRole("region", { name: "Analyse du devis" });
    await expect(lecture.getByRole("heading", { name: "Je lis ton devis" })).toBeVisible();
    const dejaLu = lecture.getByRole("group", { name: "Lignes déjà lues" });
    // Rien de lu : aucun bloc, jamais « 0 ligne ».
    await expect(dejaLu).toHaveCount(0);
    lues = { lignes: ["Ardoises naturelles 32 x 22"], total: 1 };
    await expect(dejaLu.getByText("1 ligne lue", { exact: true })).toBeVisible();
    await expect(dejaLu.getByRole("listitem")).toHaveText(["Ardoises naturelles 32 x 22"]);
    lues = { lignes: ["Ardoises naturelles 32 x 22", "Gouttière zinc demi-ronde"], total: 3 };
    // Une ligne comptée sans ses mots (une page en photo) : le nombre la compte, la liste ne montre que ce qui est retrouvé.
    await expect(dejaLu.getByText("3 lignes lues", { exact: true })).toBeVisible();
    await expect(dejaLu.getByRole("listitem")).toHaveText(["Ardoises naturelles 32 x 22", "Gouttière zinc demi-ronde"]);
    // Toujours une seule phrase en titre (§50.1), et le retour.
    await expect(lecture.getByRole("heading")).toHaveCount(1);
    await expect(lecture.getByRole("button", { name: "Revenir à mes listes" })).toBeVisible();
  });

  test("un serveur lent à dire que la lecture est finie ne laisse jamais l'écran sur « Lecture… »", async ({ page }) => {
    // Recette en ligne du 18 novembre 2026 : la lecture était finie sur le serveur, l'écran restait sur « Lecture… » sans fin.
    // Il regardait l'état chaque seconde en ANNULANT le coup d'œil précédent : dès que le serveur mettait plus d'une seconde
    // à répondre, aucune réponse n'arrivait jamais. Ici : la lecture part « en cours », puis chaque coup d'œil met 1,5 s.
    test.setTimeout(90_000);
    await signUp(page);
    await page.route(/\/v1\/quantitatifs(\?|$)/, async (route) => {
      try {
        const res = await route.fetch();
        if (route.request().method() === "POST") {
          const body = (await res.json()) as Record<string, unknown>;
          await route.fulfill({ response: res, status: 202, json: { ...body, etat: "en_cours", ecran: null } });
          return;
        }
        await new Promise((r) => setTimeout(r, 1500));
        await route.fulfill({ response: res });
      } catch {
        // Requête annulée par l'application : rien à répondre.
      }
    });
    await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
    await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
    const suite = page.getByRole("region", { name: "Les questions" }).or(page.getByRole("region", { name: "Page des fournitures" })).or(page.getByRole("button", { name: "Voir ma liste", exact: true }));
    await expect(suite.first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Analyse du devis" })).toHaveCount(0);
  });
});

test("§50.1 : passé 30 s, « Gros devis, j'y suis encore… » (une seule phrase)", async ({ page }) => {
  // Décision du fondateur (2026-10-13) : une lecture longue ne laisse plus croire que plus rien ne se passe.
  await page.clock.install();
  await signUp(page);
  const reading = (q: Record<string, unknown>) => ({ ...q, etat: "en_cours", ecran: null });
  await page.route(/\/v1\/quantitatifs(\?|$)/, async (route) => {
    try {
      const res = await route.fetch();
      const body = (await res.json()) as { items?: Record<string, unknown>[] } & Record<string, unknown>;
      await route.fulfill({ response: res, json: body.items ? { ...body, items: body.items.map(reading) } : reading(body) });
    } catch {
      // Requête annulée par l'application (elle relit l'état) : rien à répondre.
    }
  });
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  const lecture = page.getByRole("region", { name: "Analyse du devis" });
  await expect(lecture.getByRole("heading", { name: "Je lis ton devis" })).toBeVisible();
  await page.clock.fastForward(31_000);
  await expect(lecture.getByRole("heading", { name: "Gros devis, j'y suis encore…" })).toBeVisible();
  await expect(lecture.getByRole("heading")).toHaveCount(1);
});

/** Un appel à l'API avec la session de la page (entreprise active comprise) ; rend le statut HTTP. */
async function apiCall(page: Page, method: string, url: string, body?: unknown): Promise<number> {
  return page.evaluate(
    async ({ method, url, body }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return res.status;
    },
    { method, url, body },
  );
}

/** La boîte aux lettres de test (décision du 2026-10-20) : les e-mails capturés par l'API, lus par le parcours. */
async function emailsVers(page: Page, to: string): Promise<{ subject: string; text: string; replyTo: string | null; attachments: string[] }[]> {
  return page.evaluate(async (to) => {
    const res = await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: "Bearer e2e-secret-de-la-tache" } });
    return (await res.json()).emails;
  }, to);
}
/** Un artisan prêt pour le groupé : compte, SIRET vérifié, un devis lu, une ligne proposée « chantier signé ». */
/** Comme `apiCall`, avec le corps de la réponse. */
async function apiJson<T = unknown>(page: Page, method: string, url: string, body?: unknown): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ method, url, body }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as T };
    },
    { method, url, body },
  );
}

/** Un compte au groupé : entreprise, adresse, SIRET vérifié. */

async function compteAuGroupe(page: Page, entreprise: string, adresse: string, siret = "73282932000074"): Promise<void> {
  await signUp(page);
  expect(await apiCall(page, "PATCH", "/v1/company/profile", { name: entreprise, address: adresse, siret, phone: null, email: null })).toBe(200);
  expect(await apiCall(page, "POST", "/v1/groupe/siret")).toBe(200);
}

test("Pages légales : mentions légales, CGU, conditions négoce et confidentialité, lisibles sans compte ; l'acceptation des CGU est gardée", async ({ page }) => {
  await page.goto("/mentions-legales");
  await expect(page.getByRole("heading", { name: "Mentions légales" })).toBeVisible();
  await expect(page.getByText(/édité par BATI INVEST, SARL au capital de .* SIRET 910 796 325 00017, dont le siège est situé .+, \d{5} /)).toBeVisible();
  await expect(page.getByText(/TVA intracommunautaire FR61910796325/)).toBeVisible();
  await expect(page.getByText(/Vercel Inc\./)).toBeVisible();
  // Greg, 26 octobre 2026 : le Kbis complet, le directeur de la publication, contact@mobiiz.fr, Neon ; plus aucun repère.
  await expect(page.getByText(/au capital de 1 000 €, immatriculée au RCS de Saint-Brieuc sous le numéro 910 796 325/)).toBeVisible();
  await expect(page.getByText("Directeur de la publication : Grégory Roy, gérant.")).toBeVisible();
  await expect(page.getByText(/Par e-mail : contact@mobiiz\.fr/)).toBeVisible();
  await expect(page.getByText(/Neon, LLC \(groupe Databricks, Inc\.\), 160 Spear Street/)).toBeVisible();
  await expect(page.getByText(/A COMPLETER/)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Pages légales" }).getByRole("link", { name: "CGU" }).click();
  await expect(page.getByRole("heading", { name: "Conditions générales d'utilisation et de vente" })).toBeVisible();
  // Paquet 2 de l'audit (Greg, 19 décembre 2026) : les CGU du modèle actuel ; plus rien de l'ancien (49 €, commande commune).
  await expect(page.getByText("Version du 27/12/2026.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Article 12. Les formules et les prix" })).toBeVisible();
  await expect(page.getByText(/19,90 € HT par mois, ou 199 € HT par an/)).toBeVisible();
  await expect(page.getByText(/votre prix de lancement est garanti tant que votre abonnement reste actif/)).toBeVisible();
  await expect(page.getByText(/Mobiiz peut se tromper\..*« Vérifie ta liste avant l'envoi\. »/)).toBeVisible();
  await expect(page.getByText(/pour un compte qui n'a rien payé pendant cette période, à 100 €/)).toBeVisible();
  await expect(page.getByText(/Pas de droit de rétractation/)).toBeVisible();
  await expect(page.getByText(/tribunal de commerce de Saint-Brieuc/)).toBeVisible();
  for (const ancien of [/49 €/, /348 €/, /à vie/, /Pro Max/, /chasseur/i, /(?<![\d,])2 %/, /avocat/]) await expect(page.getByText(ancien)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Pages légales" }).getByRole("link", { name: "Conditions négoces" }).click();
  await expect(page.getByRole("heading", { name: "Conditions négoces" })).toBeVisible();
  // RGPD et concurrence (24 octobre 2026) : la formule unique, et les prix d'un négoce jamais montrés à un autre.
  await expect(page.getByText(/^Aucun frais pour l'instant\. BATI INVEST pourra introduire une commission ultérieurement, avec un préavis de 60 jours et l'accord du négoce\./)).toBeVisible();
  await expect(page.getByText(/Les prix d'un négoce ne sont jamais communiqués à un autre négoce/)).toBeVisible();
  await expect(page.getByText(/ne vous facture aucune commission/)).toBeVisible();
  await expect(page.getByText(/(?<!à )2 %/)).toHaveCount(0);
  // Paquet 2 (19 décembre 2026) : les grilles, la garantie 30 jours et la non-sollicitation n'existent plus.
  for (const ancien of ["Non-sollicitation", "Garantie 30 jours si vous êtes retenu", "Regroupements négociés par Mobiiz"]) await expect(page.getByText(ancien)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "4. Les achats groupés" })).toBeVisible();
  await page.getByRole("navigation", { name: "Pages légales" }).getByRole("link", { name: "Confidentialité" }).click();
  await expect(page.getByRole("heading", { name: "Confidentialité" })).toBeVisible();
  // En tableau (24 octobre 2026) : chaque traitement, sa base légale, sa durée ; chaque sous-traitant, son pays, sa garantie.
  await expect(page.getByRole("table", { name: /base légale/ })).toBeVisible();
  await expect(page.getByRole("rowheader", { name: "Neon, LLC (groupe Databricks, Inc.)" })).toBeVisible();
  // LA VOIX PART CHEZ OPENAI, ET LA PAGE LE DIT (Greg, 24 décembre 2026). RÈGLE CHANGÉE : avant, « seules les phrases que dit
  // Mobiiz y sont envoyées […], jamais ce que tu dis », ce qui n'était plus vrai depuis la conversation en direct.
  await expect(page.getByRole("rowheader", { name: "La conversation à voix haute avec Mobiiz (le micro jaune)" })).toBeVisible();
  await expect(page.getByText("ta voix part en direct chez notre prestataire OpenAI", { exact: false })).toBeVisible();
  await expect(page.getByText("jamais ce que tu dis", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "OpenAI", exact: true }) })).toContainText("ta voix pendant la conversation");
  await expect(page.getByText(/Ne plus recevoir ces e-mails/)).toBeVisible();
  await expect(page.getByText(/Resend/).first()).toBeVisible();
  await expect(page.getByText(/API Sirene de l'INSEE/)).toBeVisible();
  await expect(page.getByText(/API Adresse de l'État/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cookies" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Retour à l'accueil" })).toHaveAttribute("href", "/");
  // Plan « finition », bloc 4 : un lien négoce tronqué dit qu'il ne vaut plus, jamais « un champ mal rempli ».
  await page.goto("/negoces/lien/xxx");
  await expect(page.getByText("Ce lien n'est plus valable.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  // Le compte créé (case cochée) garde la date et la version des CGU.
  await signUp(page);
  const cgu = await page.evaluate(async () => (await (await fetch("/v1/me/cgu")).json()) as { accepteLe: string | null; version: string | null });
  expect(cgu.version).toBe("2026-12-27");
  expect(cgu.accepteLe).toMatch(/^\d{4}-\d{2}-\d{2}T/);
});

test("« Nos conditions ont changé » (Greg, 19 décembre 2026) : un compte qui a accepté une ancienne version voit l'écran, le résumé en trois lignes, puis « J'accepte » enregistre la nouvelle", async ({ page }) => {
  await signUp(page);
  // Le compte a accepté la version d'avant (27 octobre 2026).
  await page.evaluate(async () => {
    await fetch("/v1/me/cgu", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: "2026-10-27" }) });
  });
  await page.goto("/");
  const ecran = page.getByRole("dialog", { name: "Nos conditions ont changé" });
  await expect(ecran).toBeVisible();
  await expect(ecran.getByText("Version du 27/12/2026.")).toBeVisible();
  await expect(ecran.getByRole("listitem")).toHaveCount(3);
  await expect(ecran.getByText(/garanti tant que ton abonnement reste actif/)).toBeVisible();
  await expect(ecran.getByRole("link", { name: "Lire les conditions" })).toHaveAttribute("href", "/cgu");
  await ecran.getByRole("button", { name: "J'accepte" }).click();
  await expect(ecran).toHaveCount(0);
  const cgu = await page.evaluate(async () => (await (await fetch("/v1/me/cgu")).json()) as { version: string | null });
  expect(cgu.version).toBe("2026-12-27");
  // Une fois acceptée, elle ne revient plus.
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Nos conditions ont changé" })).toHaveCount(0);
});

test("Aide « ? » : sur chaque écran, trois lignes au plus, tutoiement, un tap ouvre, un tap ferme", async ({ page }) => {
  await signUp(page);
  for (const [chemin, titre] of [
    ["/fournisseurs", "Aide : Tes négoces"],
    ["/compte", "Aide : Ton compte"],
    // Lot UX mobile (15 novembre 2026) : l'onglet ouvre deux choix ; l'aide est dans le suivi.
    ["/chantiers?vue=suivi", "Aide : Tes quantitatifs"],
  ] as const) {
    await page.goto(chemin);
    const bouton = page.getByRole("button", { name: "Aide" });
    await expect(bouton).toBeVisible();
    await expect(page.getByRole("dialog", { name: titre })).toHaveCount(0);
    await bouton.click();
    const aide = page.getByRole("dialog", { name: titre });
    await expect(aide).toBeVisible();
    const lignes = await aide.getByRole("listitem").allTextContents();
    expect(lignes.length).toBeLessThanOrEqual(3);
    expect(lignes.length).toBeGreaterThan(0);
    for (const l of lignes) expect(l).toMatch(/\b(tu|te|ton|ta|tes|toi)\b|\bt'/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await aide.getByRole("button", { name: "Compris" }).click();
    await expect(aide).toHaveCount(0);
  }
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026, nuit) : sur « Ton chantier », plus de « ? » ; l'aide passe par les ⓘ des lignes.
  await createProject(page, "Toiture Aide", "M. Client", "3 quai Duguay-Trouin, 35400 Saint-Malo");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  await passQuestions(page);
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 60_000 });
  await expect(liste.getByRole("button", { name: "Aide" })).toHaveCount(0);
});

test("Onboarding de la première connexion (Greg, 7 décembre 2026, maquettes validées ; ordre du 26 décembre 2026) : Quantitatif, Site web, Achats groupés (Mission coupée), « Passer » sur chaque écran, « Par quoi tu veux commencer ? », une seule fois, « Revoir le guide »", async ({ page }) => {
  await page.removeLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }));
  await signUp(page);
  const tour = page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" });
  await expect(tour).toBeVisible();
  // Ancien supprimé : le petit tour blanc (« On fait un essai ? », vignettes dessinées).
  await expect(tour.getByRole("link", { name: "On fait un essai ?" })).toHaveCount(0);
  // Écran 1 : vrai texte (titre, phrase), le logo de Mobiiz, « Exemple fictif », « Passer » et « Suivant ».
  await expect(tour.getByRole("heading", { name: "Ton quantitatif, simple et rapide." })).toBeInViewport();
  await expect(tour.getByText(/^Importe ton devis, prends une photo de ta liste ou dicte tes besoins\./)).toBeInViewport();
  await expect(tour.getByRole("img", { name: "Mobiiz" }).first()).toBeInViewport();
  await expect(tour.getByText("Exemple fictif", { exact: true }).first()).toBeInViewport();
  await expect(tour.getByRole("button", { name: "Passer", exact: true })).toBeInViewport();
  await expect(tour.getByRole("button", { name: "Suivant" })).toBeInViewport();
  // La page derrière est inerte.
  await expect(page.getByRole("button", { name: "Mon menu" })).toHaveCount(0);
  // Mission coupée ici : trois écrans, trois points, aucun mot de Mission.
  await expect(tour.getByRole("button", { name: /^Écran \d sur 3$/ })).toHaveCount(3);
  await expect(tour.getByText(/mission/i)).toHaveCount(0);
  // L'illustration n'est jamais coupée : entière à l'écran.
  const illustration = tour.locator("figure img").first();
  await expect(illustration).toBeInViewport({ ratio: 1 });
  // On fait glisser : l'écran suivant arrive, le point suit.
  const piste = tour.getByLabel("Découvrir Mobiiz");
  await piste.evaluate((el) => el.scrollTo({ left: el.clientWidth, behavior: "auto" }));
  // RÈGLE CHANGÉE (Greg, 26 décembre 2026) : le site en deuxième, le groupé en dernier, avec son état.
  await expect(tour.getByRole("heading", { name: "Ton site web, à ton image." })).toBeInViewport();
  await expect(tour.getByRole("button", { name: "Écran 2 sur 3" }).first()).toHaveAttribute("aria-current", "step");
  await expect(tour.getByRole("button", { name: "Passer", exact: true })).toBeVisible();
  // « Suivant » : le groupé, puis l'écran final.
  await tour.getByRole("button", { name: "Suivant" }).click();
  await expect(tour.getByRole("heading", { name: "Achats groupés, plus on est, moins on paie." })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await tour.getByRole("button", { name: "Suivant" }).click();
  await expect(tour.getByRole("heading", { name: "Par quoi tu veux commencer ?" })).toBeInViewport();
  for (const n of ["Faire mon premier quantitatif", "Créer mon site", "Voir les achats groupés"]) await expect(tour.getByRole("button", { name: new RegExp(`^${n}`) })).toBeInViewport();
  await expect(tour.getByText("Conseillé")).toBeInViewport();
  // « Faire mon premier quantitatif » ouvre le quantitatif ; la fin est mémorisée.
  await tour.getByRole("button", { name: /^Faire mon premier quantitatif/ }).click();
  await expect(page).toHaveURL(/\/chantiers\/nouveau/);
  await expect(tour).toHaveCount(0);
  // Une seule fois : ni au rechargement, ni ailleurs.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^(Bonjour Jean|Paie tes matériaux moins cher)/ })).toBeVisible();
  await expect(tour).toHaveCount(0);
  // « Revoir le guide » le rouvre au premier écran ; « Passer » le referme, et il ne revient pas.
  await menuArtisan(page, "Revoir le guide");
  await expect(tour.getByRole("heading", { name: "Ton quantitatif, simple et rapide." })).toBeVisible();
  await tour.getByRole("button", { name: "Passer", exact: true }).click();
  await expect(tour).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Mon menu" })).toBeVisible();
  await expect(tour).toHaveCount(0);
});

test("La page d'accueil publique : un visiteur la voit à la racine, un artisan connecté garde l'app", async ({ page }) => {
  test.setTimeout(60_000); // la landing a plusieurs animations à regarder jusqu'au bout
  // LA LANDING (Greg, 12 décembre 2026, deuxième message ; RÈGLE CHANGÉE : le matin, une page claire qui ouvrait sur le
  // quantitatif) : la direction sombre « premium V3 », centrée sur les ACHATS GROUPÉS, avec les vraies captures de l'appli,
  // les prix et six questions.
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HERO_LANDING);
  // JOUR / NUIT (Greg, 12 décembre 2026) : le bouton de l'en-tête bascule la landing, le même réglage que l'appli.
  await page.getByRole("button", { name: "Passer en mode jour" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "clair");
  await expect(page.locator(".site-header .logo-jour")).toBeVisible();
  await page.getByRole("button", { name: "Passer en mode nuit" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sombre");
  const ordre = await Promise.all(
    ["Ton devis devient ta liste de matériaux.", /^Un vrai site pour ton entreprise/, "Les achats groupés, comment ça marche ?", "Plus on est, moins on paie", "Missions entre artisans", "Tout arrive au même endroit.", /^Plus de volume/, "Tu te poses des questions ?"].map(
      async (t) => (await page.getByRole("heading", { name: t }).first().boundingBox())!.y,
    ),
  );
  expect([...ordre].sort((x, y) => x - y)).toEqual(ordre);
  // L'accroche : la vraie capture de la liste, chargée, avec son texte de remplacement ; le groupé dit où il est ouvert.
  const hero = page.locator(".mz10-tel img");
  await expect(hero).toHaveAttribute("alt", /liste de matériaux/);
  await expect.poll(() => hero.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0 && e.currentSrc)).toMatch(/\/landing\/v4\/ecran-liste-\d+\.webp$/);
  await expect(page.locator("#fonctionnement [data-etat-groupe]")).toHaveText("Ouvert dans les Côtes-d'Armor, bientôt ailleurs");
  // Chaque image a son texte de remplacement ; trois étapes du groupé ; trois modèles de site réels.
  for (const img of await page.locator("main img:not([aria-hidden=true])").all()) expect((await img.getAttribute("alt"))?.length ?? 0).toBeGreaterThan(5);
  await expect(page.locator("#fonctionnement h3")).toHaveText(["Ajoute ton besoin", "Le groupe se forme", "Tu reçois ton offre, tu décides"]);
  await expect(page.getByText("Exemple fictif : les prix réels dépendent des offres reçues, aucune économie n'est garantie.")).toBeVisible();
  // Plus de pastilles sous le bouton (Greg, 12 décembre 2026 : doublons des cartes du haut).
  await expect(page.getByRole("navigation", { name: "Ce que fait Mobiiz" })).toHaveCount(0);
  const menu = page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link");
  await expect(menu.filter({ visible: true })).toHaveText(page.viewportSize()!.width > 900 ? ["Liste", "Site", "Achats groupés", "Prix", "Questions"] : []);
  // LE DEVIS DEVIENT LA DEMANDE DE PRIX, 2e VERSION (Greg, 12 décembre 2026) : à l'écran, la scène repart de zéro, les
  // lignes du devis passent par Mobiiz et se posent une à une dans la demande de prix, qui part chez trois négoces.
  const anim4 = page.locator(".mz4-liste-anim");
  const feuille = anim4.locator(".mz4-feuille");
  await anim4.scrollIntoViewIfNeeded();
  await expect(anim4).not.toHaveAttribute("data-etape", "13", { timeout: 11_000 });
  await expect(feuille).toBeVisible();
  await expect(anim4.locator("tbody tr.on")).toHaveCount(0, { timeout: 8_000 });
  await expect(anim4.locator("tbody tr.on")).toHaveCount(4, { timeout: 8_000 });
  await expect(anim4).toHaveAttribute("data-etape", "13", { timeout: 6_000 });
  await expect(anim4.locator(".mz4-negoces li.on")).toHaveCount(3);
  // Exemple corrigé par Greg (12 décembre 2026) : crochets en boîtes de 500 (1 à pointe, 4 à agrafe), 12 ml de gouttière
  // = 3 longueurs de 4 m ; le compteur suit les lignes affichées (« 4 articles », jamais « 0 articles » sous des lignes).
  await expect(anim4.locator("tbody tr.on td:nth-child(2)")).toHaveText(["2 203", "4", "1", "3"]);
  await expect(anim4.locator("tbody tr.on td:nth-child(3)")).toHaveText(["pièces", "boîtes de 500", "boîte de 500", "longueurs de 4 m"]);
  await expect(anim4.locator(".mz4-compte")).toHaveText("4 articles");
  await expect(anim4.getByText("500 crochets")).toHaveCount(0);
  // Plus de PDF fixe ni de « Voir en grand » sous la scène : le PDF est dans l'animation.
  await expect(page.getByRole("button", { name: "Voir en grand" })).toHaveCount(0);
  await expect(page.locator(".mz3-pdf, .mz4-pdf")).toHaveCount(0);
  for (const f of ["pdf-demande-640.webp", "pdf-demande-page-1240.webp", "exemple-demande-de-prix.pdf"]) expect((await page.request.get(`/landing/v4/${f}`)).ok()).toBe(false);
  // Le bouton fixe du téléphone ne recouvre jamais un titre (capture de Greg : il cachait « Ton site pro »).
  if (page.viewportSize()!.width <= 900) {
    for (const titre of ["#siteTitle", "#listeTitle"]) {
      await page.evaluate((sel) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        window.scrollBy(0, r.bottom - window.innerHeight + 30);
      }, titre);
      await page.waitForTimeout(400);
      await expect(page.locator(".sticky-cta")).not.toHaveClass(/visible/);
    }
  }
  // Le site pro : cinq vrais modèles, l'étiquette suit l'écran, un point choisit un modèle.
  const sites = page.locator(".mz4-sites");
  await sites.scrollIntoViewIfNeeded();
  await expect(sites.locator(".mz4-modele b")).toHaveText("Original");
  await expect(sites.locator(".mz4-modele b")).toHaveText("Horizon", { timeout: 8_000 });
  await sites.getByRole("button", { name: "Voir le modèle Relief" }).click();
  await expect(sites.locator(".mz4-modele b")).toHaveText("Relief");
  await expect.poll(() => sites.locator(".mz6-ecran img.on").evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0 && e.currentSrc)).toMatch(/site-relief-ordi-\d+\.webp$/);
  // Le téléphone montre le même modèle que l'ordinateur (Greg, 12 décembre 2026).
  await expect(sites.locator(".mz7-site img.on")).toHaveAttribute("src", /site-relief-tel/);
  // Missions : « Bientôt disponible », deux cartes, « Préviens-moi » inscrit l'e-mail sur la liste d'attente.
  const missions = page.locator("#missions");
  await expect(missions.getByText("Bientôt disponible")).toBeVisible();
  await expect(missions.locator("h3")).toHaveText(["Tu te lances à ton compte ?", "Carnet de commandes plein ?"]);
  // Les deux scènes (dossier de Greg, 12 décembre 2026) : une fois, à l'entrée dans l'écran, puis un état final fixe.
  await missions.locator(".mz9-missions").scrollIntoViewIfNeeded();
  await expect(missions.locator(".mz9-missions")).toHaveAttribute("data-etape", "5", { timeout: 8000 });
  await expect(missions.getByText("Mise en relation")).toBeVisible();
  await expect(missions.getByText("Je suis disponible")).toBeVisible();
  await expect(missions.getByText("Besoin de renfort")).toBeVisible();
  const boite = page.locator(".mz9-messagerie");
  await boite.scrollIntoViewIfNeeded();
  await expect(boite).toHaveAttribute("data-etape", "8", { timeout: 9000 });
  await expect(boite.locator(".mz9-msg.range")).toHaveCount(3);
  await expect(boite.locator(".mz9-dossiers em")).toHaveText("3");
  await expect(boite.locator(".mz9-msg b")).toHaveText(["Ton offre groupée est arrivée", "Ton négoce a répondu", "Nouvelle demande de devis"]);
  await expect(boite.locator('img[src*="logo-mobiiz-sombre"]')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await missions.getByRole("button", { name: "Préviens-moi" }).click();
  await missions.getByRole("button", { name: "Me prévenir" }).click();
  await expect(missions.getByText("Vérifie ton adresse e-mail.")).toBeVisible();
  // RGPD (Greg, 12 décembre 2026) : sous le champ, à quoi sert l'e-mail et le lien vers la confidentialité.
  await expect(missions.getByText("Ton e-mail sert uniquement à te prévenir de l'ouverture.")).toBeVisible();
  await expect(missions.getByRole("link", { name: "Confidentialité" })).toHaveAttribute("href", "/confidentialite");
  await missions.getByLabel("Ton e-mail, pour être prévenu de l'ouverture").fill(`missions-${Date.now()}@example.fr`);
  await missions.getByRole("button", { name: "Me prévenir" }).click();
  await expect(missions.getByRole("status")).toHaveText("C'est noté. On t'écrit dès que Missions ouvre.");
  // Les paliers vivants : les 20 casques s'allument, le dernier palier aussi, et « Rejouer » relance.
  const anim = page.locator(".mz3-anim");
  await anim.scrollIntoViewIfNeeded();
  await expect(anim).toHaveAttribute("data-artisans", "20", { timeout: 10_000 });
  await expect(anim.locator(".mz2-palier.dernier")).toHaveClass(/\bon\b/);
  await anim.getByRole("button", { name: "Rejouer" }).click();
  await expect(anim).not.toHaveAttribute("data-artisans", "20");
  await expect(anim).toHaveAttribute("data-artisans", "20", { timeout: 10_000 });
  // Le compteur de la demande, échantillonné sur un tour d'animation : aucune ligne visible sans être comptée.
  await anim4.scrollIntoViewIfNeeded();
  for (let i = 0; i < 22; i++) {
    const { lignes, compteur } = await anim4.evaluate((el) => ({
      lignes: [...el.querySelectorAll("tbody tr")].filter((tr) => getComputedStyle(tr).opacity !== "0").length,
      compteur: el.querySelector(".mz4-compte")?.textContent ?? "",
    }));
    expect(lignes === 0 || Number(compteur.split(" ")[0] || 0) >= lignes).toBe(true);
    await page.waitForTimeout(450);
  }
  // LES PRIX SEULEMENT DANS LE MENU (Greg, 12 décembre 2026 ; RÈGLE CHANGÉE : avant, une section « Les prix ») : plus de
  // section ni de montant sur la page ; « Prix » du menu mène à la page Tarifs.
  await expect(page.locator("#prix")).toHaveCount(0);
  expect(await page.locator("main").innerText()).not.toMatch(/\d+,\d{2}\s?€|€ HT|Voir les prix/);
  await expect(page.locator('#navMenu a', { hasText: "Prix" })).toHaveAttribute("href", "/tarifs");
  // Seule trace des tarifs (Greg, 12 décembre 2026) : la petite ligne sous « Essayer gratuitement » (haut et appel final)
  // et la réponse « Combien ça coûte ? », toutes vers la page Tarifs.
  for (const zone of [".under-cta", ".final-card small"]) {
    await expect(page.locator(zone)).toHaveText("Gratuit pour commencer, sans carte bancaire · Voir les tarifs");
    await expect(page.locator(zone).getByRole("link", { name: "Voir les tarifs" })).toHaveAttribute("href", "/tarifs");
  }
  await expect(page.locator('a[href="/tarifs"]')).toHaveCount(4);
  // Intemporelle et neutre (Greg, 12 décembre 2026) : le couvreur n'est qu'un exemple.
  await expect(page.locator(".mz3-exemple")).toHaveText(/^Exemple : un couvreur/);
  expect((await page.locator("main").innerText()).match(/couvreur/gi) ?? []).toHaveLength(1);
  // Les questions : six, qui s'ouvrent ; les mêmes dans les données structurées (FAQPage).
  const faq = page.locator("#questions");
  await expect(faq.locator("summary")).toHaveText(["Comment marchent les achats groupés ?", "Je suis obligé de commander ?", "Les autres artisans voient mon nom ?", "Combien ça coûte ?", "Mes négoces doivent-ils s'inscrire ?", "Et Missions, c'est quoi ?", "Mon métier est-il concerné ?"]);
  await faq.locator("summary").nth(2).click();
  await expect(faq.getByText(/^Non\. Les artisans d'un groupé ne voient jamais/)).toBeVisible();
  await faq.locator("summary").nth(3).click();
  await expect(faq.locator("details").nth(3).getByRole("link", { name: "Voir les tarifs" })).toHaveAttribute("href", "/tarifs");
  const ld = await page.locator('script[type="application/ld+json"]').allInnerTexts();
  const graphe = ld.map((t) => JSON.parse(t) as { "@graph"?: { "@type": string; mainEntity?: unknown[]; offers?: { price: string }[] }[] }).flatMap((d) => d["@graph"] ?? []);
  expect(graphe.map((n) => n["@type"])).toEqual(expect.arrayContaining(["Organization", "SoftwareApplication", "FAQPage"]));
  expect(graphe.find((n) => n["@type"] === "FAQPage")!.mainEntity).toHaveLength(7);
  expect(graphe.find((n) => n["@type"] === "SoftwareApplication")!.offers).toBeUndefined();
  expect(JSON.stringify(graphe)).not.toMatch(/aggregateRating|review/i);
  // Les interdits : ni « IA », ni « automatique », « précis », « exact » ; ni Mission, ni magasin d'applications, ni Flouzeo,
  // ni comparaison automatique des devis ; ni avis, ni témoignage, ni chiffre d'utilisateurs.
  // Seule exception (Greg, 13 décembre 2026) : la pastille « IA » de la carte Quantitatifs du haut de page, une fois.
  await expect(page.locator(".mz10-carte.c1 .mz10-badge")).toHaveText("IA");
  await expect(page.locator(".mz10-badge")).toHaveCount(1);
  const texte = (await page.locator("main").innerText()).replace(/^IA$/m, "");
  expect(texte).not.toMatch(/\b(IA|automatiques?|automatisée?s?|précise?s?|exacte?s?)\b/i);
  expect(texte).not.toMatch(/App Store|Google Play|Flouzeo|compar|avis|témoign|utilisateurs/i);
  // Les boutons : « Essayer gratuitement » mène à l'inscription ; « Se connecter » ; le pied et ses liens utiles.
  for (const id of ["#heroPrimaryCTA", "#finalPrimaryCTA"]) {
    await expect(page.locator(id)).toHaveText("Essayer gratuitement");
    await expect(page.locator(id)).toHaveAttribute("href", "/commencer");
  }
  await expect(page.locator(".site-header a", { hasText: "Se connecter" }).first()).toHaveAttribute("href", "/connexion");
  const pied = page.getByRole("navigation", { name: "Liens utiles" });
  for (const [nom, href] of <[string, string][]>[["Accès négoce", "/negoce/connexion"], ["Mentions légales", "/mentions-legales"], ["CGU", "/cgu"], ["Conditions négoces", "/conditions-negoce"], ["Confidentialité", "/confidentialite"]])
    await expect(pied.getByRole("link", { name: nom })).toHaveAttribute("href", href);
  // DISCRÉTION (Greg, 28 novembre 2026) : ni l'adresse, ni le SIRET, ni le RCS, ni le capital.
  await expect(page.locator("footer")).toContainText("contact@mobiiz.fr");
  await expect(page.locator("footer")).not.toContainText(/SIRET|RCS|capital|Ouipoure|BATI INVEST/);
  // Rien d'extérieur ; aucun débordement, sur le téléphone le plus étroit compris.
  const externes = await page.evaluate(() => [...document.querySelectorAll("script[src], img, link[rel=stylesheet], iframe")].map((e) => (e as HTMLElement).getAttribute("src") ?? (e as HTMLElement).getAttribute("href") ?? "").filter((u) => /^https?:/.test(u) && !u.startsWith(location.origin)));
  expect(externes).toEqual([]);
  const taille = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  if (taille) await page.setViewportSize(taille);
  // L'aperçu WhatsApp : écrit dès le serveur avec l'adresse du site.
  const html = await (await page.request.get("/")).text();
  expect(html).toContain(`<meta property="og:image" content="${new URL("/marque/partage.png", page.url()).href}"`);
  // La démo guidée et le partage restent sur /couvreurs (ancienne page) : « Revoir la démo » y mène.
  await page.goto("/couvreurs");
  await page.getByRole("button", { name: "Voir comment ça marche (30 s)" }).click();
  await expect(page.getByText("Démo · écran 1 sur 3 · données fictives")).toBeVisible();
  await page.getByRole("button", { name: "Passer" }).click();
  await expect(page.getByText("Démo · écran")).toHaveCount(0);
  await page.getByRole("link", { name: "Revoir la démo" }).click();
  await expect(page.getByText("Démo · écran 1 sur 3 · données fictives")).toBeVisible();
  await page.getByRole("button", { name: "Passer" }).click();
  await expect(page.getByRole("region", { name: "Fais venir tes collègues" }).getByRole("button", { name: "Copier le lien" })).toBeVisible();
  // Connecté : la racine reste l'accueil de l'app.
  await signUp(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^(Bonjour Jean|Paie tes matériaux moins cher)/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Essayer gratuitement" })).toHaveCount(0);
  // Inviter d'autres artisans depuis l'app, après l'inscription (accueil ; chantier 05 du 28 novembre 2026).
  // Sur téléphone, l'invitation tient en une ligne (Greg, 11 décembre 2026) qui mène à Profil › Inviter des artisans.
  if (test.info().project.name === "telephone") await expect(page.getByRole("link", { name: "Invite d'autres artisans" })).toHaveAttribute("href", "/compte/inviter");
  else await expect(page.getByRole("region", { name: "Invite d'autres artisans" }).getByRole("link", { name: "WhatsApp" })).toBeVisible();
});

test("PWA : manifeste et icônes installables ; sur le téléphone, « Mets Mobiiz sur ton écran d'accueil », fermable", async ({ page }) => {
  const manifest = (await (await page.request.get("/manifest.webmanifest")).json()) as { display: string; start_url: string; icons: { src: string; sizes: string; purpose?: string }[] };
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/");
  expect(manifest.icons.map((i) => i.src)).toEqual(expect.arrayContaining(["/icon-192.png", "/icon-512.png", "/icon-512-maskable.png"]));
  for (const f of ["/icon-192.png", "/icon-512.png", "/icon-512-maskable.png", "/apple-touch-icon.png"]) expect((await page.request.get(f)).headers()["content-type"]).toContain("image/png");
  await signUp(page);
  // Accueil vide = une phrase et un bouton : le conseil « écran d'accueil » vient avec le premier chantier.
  await createProject(page, "Toiture Hint", "M. Hint", "3 rue du Port, Brest");
  await page.goto("/");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
  // Greg, 9 décembre 2026 : une petite carte « Mets Mobiiz sur ton écran d'accueil » ; ✕ = « Plus tard » (7 jours).
  const aide = page.getByRole("region", { name: "Installer Mobiiz" });
  if (test.info().project.name === "telephone") {
    await expect(aide).toBeVisible();
    await expect(aide.getByText("Mets Mobiiz sur ton écran d'accueil")).toBeVisible();
    await aide.getByRole("button", { name: "Plus tard" }).click();
    await expect(aide).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: /^Bonjour Jean/ })).toBeVisible();
    await expect(aide).toHaveCount(0);
  } else {
    await expect(page.getByRole("heading", { name: /^Bonjour Jean/ })).toBeVisible();
    await expect(aide).toHaveCount(0);
  }
});

// « J'ai déjà ma liste » (demande du fondateur, 21 octobre 2026) : crédit API à zéro, le faux lecteur rend trois listes
// enregistrées (manuscrite, bon de négoce, tableau), choisies par le nom du fichier.
test("« + Nouvelle liste » : « Donne ta liste de matériaux » lit la photo sans calcul ni question, la liste se corrige d'un doigt, puis part comme un devis", async ({ page }) => {
  test.slow();
  await signUp(page);
  // Une adresse propre à ce test : la boîte de test est partagée par toute la série.
  const negoce = `liste-${Date.now()}@example.com`;
  await menuArtisan(page, "Mes négoces");
  await page.getByRole("button", { name: "Nouveau négoce" }).click();
  await page.getByLabel("Société").fill("Point.P Paimpol");
  await page.getByLabel("E-mail de ton commercial").fill(negoce);
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText(negoce)).toBeVisible();

  // 1. Les deux gros boutons.
  // Recentrage (25 octobre 2026) : plus de « + » au centre de la barre ; le gros bouton « Nouveau chantier » de l'accueil.
  await page.goto("/");
  await departQuantitatif(page).click();
  await expect(page).toHaveURL(/\/chantiers\/nouveau(\?mode=assistant)?$/);
  // Ancien supprimé (Greg, 13 décembre 2026) : la carte « Mobiiz m'aide » ; l'assistant s'ouvre par son adresse (et par
  // « Déposer mon devis » ou « À la voix »).
  await expect(page.getByRole("link", { name: /Mobiiz m'aide/ })).toHaveCount(0);
  await page.evaluate(() => location.replace("/chantiers/nouveau?mode=assistant"));
  await expect(page).toHaveURL(/mode=assistant$/);
  // Deux parcours reliés (Greg, 7 novembre 2026) : une seule porte, la conversation ; le « + » ouvre « Ajouter ».
  await page.getByRole("button", { name: "Ajouter : photo de ton toit, de ton devis ou de tes notes, ou document" }).click();
  const feuille = page.getByRole("dialog", { name: "Ajouter" });
  for (const o of ["Photo de ton toit, de ton devis ou de tes notes", "Choisir un document"]) await expect(feuille.getByText(o, { exact: true })).toBeVisible();
  // Le catalogue n'est pas dans les pièces jointes de l'assistant (Greg, 13 novembre 2026) : il reste dans « Je saisis ma liste ».
  await expect(feuille.getByText("Parcourir le catalogue")).toHaveCount(0);
  await feuille.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByLabel("Prendre une photo")).toHaveAttribute("capture", "environment");
  await expect(page.getByLabel("Choisir une photo")).toHaveAttribute("accept", /image\/jpeg/);
  await expect(page.getByLabel("Choisir un PDF ou un fichier")).toHaveAttribute("accept", /application\/pdf.*image\/jpeg/);

  // 2. La photo d'une liste écrite à la main : les lignes telles qu'écrites, aucune question, aucun calcul.
  await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles(path.join(__dirname, "fixtures", "liste-manuscrite.png"));
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: /^Ma liste du / })).toBeVisible();
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Les questions" })).toHaveCount(0);
  for (const article of ["Tuile romane canal rouge", "Faîtière ronde à emboîtement", "Liteau sapin 27x38", "Écran sous-toiture", "Pointes inox"]) {
    await expect(liste.getByRole("button", { name: new RegExp(`^Modifier : ${article}`) })).toBeVisible();
  }
  // Rien d'ajouté, rien de calculé : cinq lignes, comme sur la feuille, toutes prêtes (aucune ligne à régler).
  await expect(liste.getByRole("img", { name: "à vérifier" })).toHaveCount(0);
  await expect(liste.getByRole("button", { name: /^Modifier : / })).toHaveCount(5);
  await expect(liste.getByText(/1[\s\u00a0\u202f]?250/).filter({ visible: true }).first()).toBeVisible();

  // RÈGLE CHANGÉE (test réel de Greg, 5 décembre 2026) : avant, toute ligne vague portait « Précise pour l'ajouter au
  // regroupement » ; maintenant seulement une ligne du catalogue ACTIF du groupé dans le département (aucun ici).
  await expect(liste.getByText("Précise pour l'ajouter au groupé")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Préciser : Tuile romane canal rouge" })).toHaveCount(0);
  await expect(liste.getByRole("button", { name: /Liteau sapin 27x38/ }).first()).toBeVisible();
  // Nouveau cap (22 octobre) : le suivi façon colis, en haut du chantier.
  const suivi = page.getByRole("region", { name: "Suivi du chantier" });
  await expect(suivi.getByRole("listitem")).toHaveText(["Liste prête", "Prix demandés", "Prix reçus", "Commandé"]);
  await expect(suivi).toContainText("Ta liste est prête.");

  // 3. Corriger d'un doigt ce qui est mal lu : renommer, retirer, ajouter une ligne.
  await page.getByRole("button", { name: "Modifier : Pointes inox" }).click();
  await page.getByLabel("Nom : Pointes inox").fill("Pointes inox 2,8x40");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await confirmDoubts(page);
  await expect(liste.getByRole("button", { name: /^(Modifier|Fermer) : Pointes inox 2,8x40/ })).toBeVisible();
  await closeOpenLine(page);
  // Check UX, point 12 (Greg, 8 décembre 2026) : « Ligne retirée · Annuler » pendant quelques secondes remet la ligne.
  await liste.getByRole("button", { name: "Modifier : Écran sous-toiture" }).click();
  await liste.getByRole("button", { name: "Retirer de la liste" }).click();
  await expect(liste.getByRole("button", { name: /^Modifier : Écran sous-toiture/ })).toHaveCount(0);
  await page.getByRole("status").filter({ hasText: "Ligne retirée : Écran sous-toiture" }).getByRole("button", { name: "Annuler" }).click();
  await expect(liste.getByRole("button", { name: /^Modifier : Écran sous-toiture/ })).toBeVisible();
  await liste.getByRole("button", { name: "Modifier : Écran sous-toiture" }).click();
  await liste.getByRole("button", { name: "Retirer de la liste" }).click();
  await expect(liste.getByRole("button", { name: /^Modifier : Écran sous-toiture/ })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Ligne retirée" })).toHaveCount(0, { timeout: 10_000 }); // le retrait part après 5 s
  await page.getByRole("button", { name: "Ajouter un article" }).click();
  await page.getByLabel("Article", { exact: true }).fill("Chatière tuile");
  await page.getByLabel("Quantité", { exact: true }).fill("6");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(liste.getByRole("button", { name: /^Modifier : Chatière/ })).toBeVisible();
  await confirmDoubts(page);

  // 4. Rien ne part sans sa validation ; puis même suite qu'un devis : envoi aux négoces.
  await page.reload();
  await openList(page);
  expect(await emailsVers(page, negoce)).toHaveLength(0);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  // Greg, 12 décembre 2026 : sans commune, un champ simple la demande d'abord.
  const commune = page.getByRole("dialog", { name: "Commune du chantier" });
  await commune.getByRole("textbox", { name: "Commune du chantier" }).fill("Paimpol");
  await commune.getByRole("button", { name: "Continuer" }).click();
  const apercu = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  await expect(apercu.getByRole("checkbox", { name: /Point.P Paimpol/ })).toBeChecked();
  await apercu.getByRole("button", { name: "Continuer" }).click();
  // Lot final, point 4 : « Voici ce que ton négoce va recevoir », puis « Envoyer ».
  await page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" }).getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tes fournisseurs" })).toBeVisible();
  const [demande] = await emailsVers(page, negoce);
  expect(demande, "la demande de devis est partie").toBeDefined();
  await page.reload();
  await expect(page.getByRole("region", { name: "Suivi du chantier" })).toContainText("Demande envoyée à 1 négoce. Tu seras prévenu à chaque réponse.");
  // Le PDF joint porte les lignes (un seul document, §43) ; la liste corrigée est celle qui est partie.
  expect(demande!.attachments.join(" ")).toMatch(/demande-de-devis/);
  // Point 8 (28 octobre 2026) : « Ma liste · N lignes », repliée ; un toucher l'ouvre.
  await page.getByRole("button", { name: /^Ma liste · \d+ lignes?/ }).click();
  const envoyee = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(envoyee.getByRole("button", { name: /^Modifier : Chatière/ })).toBeVisible();
  await expect(envoyee.getByRole("button", { name: /^Modifier : Pointes inox 2,8x40/ })).toBeVisible();
  await expect(envoyee.getByRole("button", { name: /^Modifier : Écran sous-toiture/ })).toHaveCount(0);
});

test("« J'ai déjà ma liste » : un bon de négoce (photo) et un tableau (PDF) se lisent de la même façon, sans question", async ({ page }) => {
  test.slow();
  await signUp(page);
  const cas = [
    { fichier: "bon-negoce.png", premiere: /^Modifier : Ardoise naturelle 32x22 Espagne 1er choix/, lignes: 4 },
    { fichier: "liste-tableau.pdf", premiere: /^Modifier : Plaque de plâtre BA13 2,50x1,20/, lignes: 6 },
  ];
  for (const c of cas) {
    await page.goto("/chantiers/nouveau?mode=assistant");
    await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles(path.join(__dirname, "fixtures", c.fichier));
    await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}$/, { timeout: 60_000 });
    const liste = page.getByRole("region", { name: "Liste des fournitures" });
    await expect(liste).toBeVisible({ timeout: 60_000 });
    await expect(liste.getByRole("button", { name: c.premiere })).toBeVisible();
    await expect(liste.getByRole("button", { name: /^Modifier : / })).toHaveCount(c.lignes);
    await expect(page.getByRole("region", { name: "Les questions" })).toHaveCount(0);
  }
});

test("« Importer un document » (Greg, 31 octobre 2026) : une capture d'écran (photo) et une photo prise se lisent comme une liste ; une analyse de photo, jamais une analyse de devis ; le type n'est jamais demandé", async ({ page }) => {
  test.slow();
  await signUp(page);
  // Une photo passe par le scan de liste (lecture_liste), jamais par l'analyse de devis.
  const avant = (await apiJson(page, "GET", "/v1/ai-usage/jauge")).body;
  for (const champ of ["Choisir une photo", "Prendre une photo"]) {
    await page.goto("/chantiers/nouveau?mode=assistant");
    // Le type n'est jamais demandé : le champ prend la photo telle quelle.
    await expect(page.getByText(/devis ou une liste \?|Quel type/)).toHaveCount(0);
    await page.getByLabel(champ).setInputFiles({ name: "bon-negoce-capture.png", mimeType: "image/png", buffer: fs.readFileSync(path.join(__dirname, "fixtures", "bon-negoce.png")) });
    const liste = page.getByRole("region", { name: "Liste des fournitures" });
    await expect(liste).toBeVisible({ timeout: 60_000 });
    await expect(liste.getByRole("button", { name: /^Modifier : / }).first()).toBeVisible();
  }
  // Jamais une analyse de devis (« utilisees » ne bouge pas) ; RÈGLE du 15 novembre 2026 : un compte gratuit a 3 analyses
  // EN TOUT, scans de photo compris : après deux photos lues, il en reste une (l'ancien mode les comptait à part).
  const apres = (await apiJson<{ jauge: { utilisees: number; limite: number; restantes: number } }>(page, "GET", "/v1/ai-usage/jauge")).body;
  expect(apres.jauge.utilisees).toBe((avant as { jauge: { utilisees: number } }).jauge.utilisees);
  expect(apres.jauge).toMatchObject({ limite: 1, restantes: 1 });
});

test.describe("analyses épuisées", () => {
  // La jauge est simulée par le test : le service worker de l'app ne doit pas servir la requête à sa place.
  test.use({ serviceWorkers: "block" });
  test("check UX, point 10 (Greg, 8 décembre 2026) : plus d'analyse offerte, « Analyser » devient « Passer en Pro », qui ouvre la fenêtre Pro", async ({ page }) => {
    await garderFenetreAnalyse(page);
    await signUp(page);
    // La jauge d'un compte gratuit qui a pris ses 3 analyses offertes (le serveur refuserait la 4e).
    await page.route(/\/v1\/ai-usage\/jauge/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const r = await route.fetch();
      await route.fulfill({ response: r, json: { jauge: { utilisees: 3, limite: 3, restantes: 0 } } });
    });
    await page.goto("/chantiers/nouveau?mode=assistant");
    await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
    const fenetre = page.getByRole("alertdialog", { name: "Analyser ce document ?" });
    await expect(fenetre.getByRole("button", { name: "Passer en Pro" })).toBeVisible();
    await expect(fenetre.getByRole("button", { name: "Analyser le document" })).toHaveCount(0);
    await fenetre.getByRole("button", { name: "Passer en Pro" }).click();
    await expect(fenetre).toHaveCount(0);
    await expect(page.getByRole("dialog").getByText("Mobiiz Pro").first()).toBeVisible();
  });

});

test("« Importer un document » (Greg, 1er novembre 2026) : avant toute analyse, le type reconnu et son coût ; « Annuler » ne crée et ne décompte rien ; une photo de devis part à l'analyse de devis", async ({ page }) => {
  test.slow();
  await garderFenetreAnalyse(page);
  await signUp(page);
  const jauge = (await apiJson(page, "GET", "/v1/ai-usage/jauge")).body;
  const chantiers = (await apiJson(page, "GET", "/v1/projects")).body;
  const fenetre = page.getByRole("alertdialog", { name: "Analyser ce document ?" });
  // Un PDF de devis : « devis », puis Annuler : rien de créé, rien de décompté.
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  await expect(fenetre).toContainText("Ce document semble être un devis.");
  await fenetre.getByRole("button", { name: "Annuler" }).click();
  await expect(fenetre).toHaveCount(0);
  // Une liste en PDF : « liste ».
  await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles(path.join(__dirname, "fixtures", "liste-tableau.pdf"));
  await expect(fenetre).toContainText("Ce document semble être une liste.");
  await fenetre.getByRole("button", { name: "Annuler" }).click();
  // Une photo reconnue comme liste par le classificateur de test, corrigeable d'un tap en devis ; puis Annuler.
  const png = fs.readFileSync(path.join(__dirname, "fixtures", "bon-negoce.png"));
  await page.getByLabel("Choisir une photo").setInputFiles({ name: "bon-negoce-2041.png", mimeType: "image/png", buffer: png });
  await expect(fenetre).toContainText("Ce document semble être une liste.");
  await fenetre.getByRole("button", { name: "C'est un devis ? L'analyser comme un devis" }).click();
  await expect(fenetre).toContainText("Ce document semble être un devis.");
  await fenetre.getByRole("button", { name: "Annuler" }).click();
  expect(page.url()).toMatch(/\/chantiers\/nouveau\?mode=assistant$/);
  expect((await apiJson(page, "GET", "/v1/projects")).body).toEqual(chantiers);
  expect((await apiJson(page, "GET", "/v1/ai-usage/jauge")).body).toEqual(jauge);
  // Une photo de devis (son nom le dit) : « devis », et elle part bien à l'analyse de devis (PDF d'image, devis client).
  await page.getByLabel("Choisir une photo").setInputFiles({ name: "Devis Martin.png", mimeType: "image/png", buffer: png });
  await expect(fenetre).toContainText("Ce document semble être un devis.");
  await fenetre.getByRole("button", { name: "Analyser le document" }).click();
  await page.waitForURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 60_000 });
  const projet = /\/chantiers\/([0-9a-f-]{36})/.exec(page.url())![1]!;
  const docs = (await apiJson<{ items: { purpose: string; name: string }[] }>(page, "GET", `/v1/projects/${projet}/documents`)).body.items;
  expect(docs).toEqual([expect.objectContaining({ purpose: "client_quote", name: "Devis Martin.pdf" })]);
});

test("« Ma liste de matériaux » sur téléphone : rien sous la barre du bas, ni l'écran ni le bouton de « Saisir ma liste »", async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "la barre du bas n'existe que sur téléphone");
  await signUp(page);
  // Le guide s'ouvre quand la réponse du serveur arrive : s'il tombe pendant la mesure, c'est lui qu'on touche (« Suivant »).
  // Ce test regarde la barre du bas, pas le guide : il est noté vu avant (comme dans les parcours de l'accueil).
  await apiJson(page, "POST", "/v1/me/guide/vu");
  await page.goto("/chantiers/nouveau?mode=assistant");
  // Deux parcours reliés (Greg, 7 novembre 2026) : la conversation prend tout l'écran ; sa barre reste dans l'écran.
  const plus = page.getByRole("button", { name: "Ajouter : photo de ton toit, de ton devis ou de tes notes, ou document" });
  const p = (await plus.boundingBox())!;
  expect(p.y + p.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  // La saisie à la main (le catalogue) : son bouton du bas reste entier, lui aussi.
  await page.goto("/chantiers/nouveau?mode=manuel");
  const bouton = page.getByRole("button", { name: "Ajoute un matériau pour créer le quantitatif" }).filter({ visible: true });
  await expect(bouton).toBeVisible();
  const c = (await bouton.boundingBox())!;
  const dessus = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.textContent ?? "", [c.x + c.width / 2, c.y + c.height / 2]);
  expect(dessus).toContain("Ajoute un matériau pour créer le quantitatif");
  expect(c.y + c.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test("« J'ai déjà ma liste » : un fichier qui n'est ni une photo ni un PDF se dit en clair, rien n'est créé", async ({ page }) => {
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles({ name: "liste.txt", mimeType: "text/plain", buffer: Buffer.from("du texte") });
  await expect(page.getByText(/ni une photo ni un PDF|rien lu/)).toBeVisible();
  await expect(page).toHaveURL(/\/chantiers\/nouveau(\?mode=assistant)?$/);
});

/**
 * PLAN « FINITION » (Greg, 22 octobre) : « zéro bouton mort ». Sur un écran, chaque lien est suivi (une page qui répond,
 * une ancre qui existe, un lien externe connu) et chaque bouton visible est cliqué, l'écran rouvert entre deux clics.
 * Est un défaut : l'écran d'erreur, « Page introuvable », une erreur JavaScript, une réponse 5xx de l'API, un bouton
 * qu'on ne peut pas toucher (caché sous un autre élément). Les gestes qui ferment la session ou effacent le compte
 * sont laissés aux tests qui les vérifient (déconnexion, RGPD).
 */
const NE_PAS_CLIQUER = /^(Se déconnecter|Supprimer (mon|le|définitivement)|Effacer mes données|Supprimer)\b/i;
const LIENS_EXTERNES = /^(mailto:|tel:|sms:|https:\/\/wa\.me\/|https:\/\/www\.google\.com\/maps\/|https:\/\/www\.cnil\.fr|https:\/\/www\.legifrance\.gouv\.fr|https:\/\/annuaire-entreprises\.data\.gouv\.fr|https:\/\/www\.service-public\.fr)/;

async function toutCliquer(page: Page, ecran: string, ouvrir: () => Promise<void>, aussiSans: RegExp | null = null): Promise<string[]> {
  const defauts: string[] = [];
  const surErreur = (e: Error) => defauts.push(`${ecran} : erreur JavaScript « ${e.message} »`);
  const surReponse = (r: import("@playwright/test").Response) => {
    if (r.status() >= 500 && r.url().includes("/v1/")) defauts.push(`${ecran} : ${r.status()} sur ${new URL(r.url()).pathname}`);
  };
  page.on("pageerror", surErreur);
  page.on("response", surReponse);
  page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
  const casse = async (quoi: string) => {
    if (await page.getByText(/Oups, cet écran a eu un souci|Page introuvable/).count()) defauts.push(`${ecran} : ${quoi} mène à un écran d'erreur`);
  };
  await ouvrir();
  await casse("l'ouverture");
  // Les liens : une page qui répond (ou une ancre présente), un lien externe connu.
  const liens = await page.locator("a[href]").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href") ?? ""))]);
  for (const href of liens) {
    if (href.startsWith("#")) {
      if (href.length > 1 && !(await page.locator(href).count())) defauts.push(`${ecran} : l'ancre ${href} n'existe pas`);
    } else if (href.startsWith("/")) {
      const r = await page.request.get(href, { maxRedirects: 5 }).catch(() => null);
      if (!r || r.status() >= 400) defauts.push(`${ecran} : le lien ${href} répond ${r?.status() ?? "rien"}`);
    } else if (!LIENS_EXTERNES.test(href)) {
      defauts.push(`${ecran} : lien externe inattendu ${href}`);
    }
  }
  // Les boutons visibles, un par un, l'écran rouvert entre deux clics.
  const noms = await page.getByRole("button").evaluateAll((bs) => bs.map((b) => ((b as HTMLElement).getAttribute("aria-label") ?? (b as HTMLElement).innerText ?? "").trim().replace(/\s+/g, " ")));
  for (let i = 0; i < noms.length; i++) {
    const nom = noms[i]!;
    if (!nom || NE_PAS_CLIQUER.test(nom) || aussiSans?.test(nom)) continue;
    if (i > 0) {
      await ouvrir();
    }
    const bouton = page.getByRole("button").nth(i);
    if (!(await bouton.isVisible().catch(() => false)) || !(await bouton.isEnabled().catch(() => false))) continue;
    // Un bouton derrière un écran plein écran (la conversation « Nouveau quantitatif » rend l'en-tête et le menu inertes,
    // 7 novembre 2026) est volontairement hors d'atteinte : ce n'est pas un bouton mort.
    if ((await bouton.evaluate((el) => !!el.closest("[inert]")).catch(() => false)) as boolean) continue;
    const vu = ((await bouton.getAttribute("aria-label").catch(() => null)) ?? (await bouton.innerText().catch(() => "")) ?? "").trim().replace(/\s+/g, " ");
    if (vu !== nom) continue; // l'écran a changé depuis le relevé (une ligne retirée…) : le bouton n'est plus le même
    // Un champ fichier caché s'ouvre par son étiquette visible (la zone « Donne ta liste… ») : c'est elle qu'on touche.
    if ((await bouton.evaluate((el) => el instanceof HTMLInputElement && el.type === "file").catch(() => false)) as boolean) {
      const id = await bouton.getAttribute("id");
      const etiquette = id ? page.locator(`label[for="${id}"]`).first() : null;
      if (!etiquette || !(await etiquette.isVisible().catch(() => false))) defauts.push(`${ecran} : le champ « ${nom} » n'a pas d'étiquette visible à toucher`);
      else {
        const choix = page.waitForEvent("filechooser", { timeout: 3000 }).catch(() => null);
        await etiquette.click();
        if (!(await choix)) defauts.push(`${ecran} : « ${nom} » n'ouvre pas le choix du fichier`);
      }
      continue;
    }
    const fichier = page.waitForEvent("filechooser", { timeout: 1500 }).catch(() => null);
    try {
      await bouton.click({ timeout: 3000 });
    } catch {
      // Une action qu'on découvre en glissant la ligne se donne aussi au clavier (le focus la montre) : on essaie ainsi.
      try {
        await bouton.focus();
        await bouton.click({ timeout: 2000 });
      } catch {
        defauts.push(`${ecran} : le bouton « ${nom} » ne se touche pas`);
        continue;
      }
    }
    await fichier;
    await page.waitForTimeout(400);
    await casse(`le bouton « ${nom} »`);
  }
  page.off("pageerror", surErreur);
  page.off("response", surReponse);
  return defauts;
}

test("Zéro bouton mort (visiteur) : landing, connexion, inscription, mot de passe, pages légales, liens négoce inconnus", async ({ page }) => {
  test.setTimeout(600_000);
  const defauts: string[] = [];
  const ecrans: [string, string][] = [
    ["landing", "/"],
    ["démo guidée", "/couvreurs?demo"],
    ["connexion", "/connexion"],
    ["inscription", "/inscription"],
    ["commencer (carte)", "/commencer"],
    ["mot de passe oublié", "/mot-de-passe-oublie"],
    ["nouveau mot de passe sans jeton", "/nouveau-mot-de-passe"],
    ["mentions légales", "/mentions-legales"],
    ["CGU", "/cgu"],
    ["conditions négoce", "/conditions-negoce"],
    ["confidentialité", "/confidentialite"],
    ["lien négoce inconnu", "/negoces/lien/lien-inconnu"],
    ["adresse inconnue", "/nulle-part"],
  ];
  for (const [ecran, url] of ecrans) {
    defauts.push(
      ...(await toutCliquer(page, ecran, async () => {
        await page.goto(url);
        await page.waitForLoadState("networkidle");
      })),
    );
  }
  // « Page introuvable » est attendu sur une adresse inconnue : seul le reste compte.
  expect(defauts.filter((d) => !/^adresse inconnue : l'ouverture/.test(d))).toEqual([]);
});

test("Zéro bouton mort (artisan) : accueil, chantiers, nouvelle liste, Ton chantier, fournisseurs, compte, formules, Regroupement", async ({ page }) => {
  test.setTimeout(900_000);
  await compteAuGroupe(page, "Toitures Clics", "4 rue de Kerampont, 22300 Lannion");
  // Une liste lue (photo), avec une ligne vague et des lignes précises.
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel("Choisir un PDF ou un fichier").setInputFiles(path.join(__dirname, "fixtures", "liste-manuscrite.png"));
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 60_000 });
  const chantier = new URL(page.url()).pathname;
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible({ timeout: 60_000 });
  const defauts: string[] = [];
  const ecrans: [string, string][] = [
    ["accueil", "/"],
    ["mes chantiers", "/chantiers"],
    ["nouvelle liste", "/chantiers/nouveau"],
    ["Ton chantier", chantier],
    ["page des fournitures", `${chantier}?vue=fournitures`],
    ["fournisseurs", "/fournisseurs"],
    ["compte", "/compte"],
    ["formules", "/formules"],
    ["bienvenue", "/bienvenue"],
  ];
  for (const [ecran, url] of ecrans) {
    defauts.push(
      ...(await toutCliquer(page, ecran, async () => {
        await page.goto(url);
        await page.waitForLoadState("networkidle");
      })),
    );
  }
  expect(defauts).toEqual([]);
});

test("Cas limites (plan « finition », bloc 6) : fichier trop lourd, réseau coupé, photo floue, un seul chantier malgré les essais, retour arrière, session expirée, liens expirés", async ({ page }) => {
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  const depot = page.getByLabel("Choisir un PDF ou un fichier");
  const photo = fs.readFileSync(path.join(__dirname, "fixtures", "liste-manuscrite.png"));
  // Conversation « Nouveau quantitatif » (Greg, 7 novembre 2026) : chaque document se confirme avant l'analyse.
  // La fenêtre ne revient pas pour les documents suivants de la même conversation : on la confirme quand elle est là.
  const confirmer = async () => {
    const bouton = page.getByRole("alertdialog", { name: "Analyser ce document ?" }).getByRole("button", { name: "Analyser le document" });
    if (await bouton.waitFor({ timeout: 3000 }).then(() => true, () => false)) await bouton.click();
  };
  // Un fichier de plus de 10 Mo (lot B, 16 novembre 2026 ; avant : 20 Mo) : refusé avant l'envoi, en clair.
  await depot.setInputFiles({ name: "liste.png", mimeType: "image/png", buffer: Buffer.alloc(11_000_000, 1) });
  await expect(page.getByText("C'est trop volumineux pour être envoyé.")).toBeVisible();
  // Réseau coupé : rien n'est perdu, l'écran le dit.
  await page.context().setOffline(true);
  await depot.setInputFiles({ name: "liste-manuscrite.png", mimeType: "image/png", buffer: photo });
  // Hors connexion, la conversation le dit tout de suite, sans fenêtre de confirmation (rien ne peut partir).
  await expect(page.getByText("Pas de connexion internet. Rien n'est perdu : réessaie dès que le réseau revient.", { exact: false })).toBeVisible();
  await page.context().setOffline(false);
  // Photo floue : le modèle ne lit aucune ligne. FILET DE SÉCURITÉ (Greg, 7 décembre 2026, assistant éteint) : la phrase de
  // la photo de chantier, comment reprendre une photo de devis, et la saisie à la voix s'ouvre ; jamais « PDF » abîmé.
  await depot.setInputFiles({ name: "photo-floue.png", mimeType: "image/png", buffer: photo });
  await confirmer();
  await expect(page.getByText("Je vois une photo de chantier. Pour l'instant, je lis les devis et les notes. Décris-moi ton toit à la voix ou par écrit (surface, ardoise ou zinc…), et je te fais la liste.")).toBeVisible();
  await expect(page.getByText("Si c'était ton devis ou tes notes, reprends la photo bien à plat, bien éclairée.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Parler avec Mobiiz" })).toBeVisible();
  // Le service de lecture en panne (recette en ligne, 24 octobre 2026) : la panne et son code support, jamais « reprends la photo ».
  await depot.setInputFiles({ name: "liste-panne.png", mimeType: "image/png", buffer: photo });
  await confirmer();
  await expect(page.getByText("Le service de lecture n'a pas répondu.", { exact: false })).toBeVisible();
  await expect(page.getByText(/Code support : /)).toBeVisible();
  // La conversation garde ses messages : celui de la photo floue reste, la panne n'en ajoute pas un second.
  await expect(page.getByText("Si c'était ton devis ou tes notes", { exact: false })).toHaveCount(1);
  // Puis la bonne photo : la liste arrive, et tous ces essais n'ont créé qu'un chantier.
  await depot.setInputFiles({ name: "liste-manuscrite.png", mimeType: "image/png", buffer: photo });
  await confirmer();
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 60_000 });
  const chantier = page.url();
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible({ timeout: 60_000 });
  const projets = await apiJson<{ items: unknown[] }>(page, "GET", "/v1/projects?status=all");
  expect(projets.body.items).toHaveLength(1);
  // Retour arrière : on ne retombe pas sur le dépôt (il reprendrait de zéro), et « en avant » rend la liste.
  await page.goBack();
  await expect(page).not.toHaveURL(/\/chantiers\/nouveau/);
  await expect(page.getByText("Oups, cet écran a eu un souci")).toHaveCount(0);
  await page.goForward();
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible();
  expect(page.url()).toBe(chantier);
  // Session expirée en pleine action : la phrase, et un bouton pour se reconnecter qui ramène ici.
  await page.goto("/chantiers/nouveau?mode=assistant");
  // Les lectures de l'écran (le bandeau de l'abonnement) finissent avant que la session expire.
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies();
  await depot.setInputFiles({ name: "liste-manuscrite.png", mimeType: "image/png", buffer: photo });
  await expect(page.getByText("Ta session a expiré. Reconnecte-toi.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Me reconnecter" })).toHaveAttribute("href", "/connexion?retour=%2Fchantiers%2Fnouveau");
  // Liens expirés ou tronqués (négoce) : la page le dit, sans formulaire.
  // (La page de réponse des lots, `/reponse/…`, est supprimée le 30 novembre 2026 avec l'ancien groupé.)
  await page.goto("/negoces/lien/lien-expire");
  await expect(page.getByText("Ce lien n'est plus valable.")).toBeVisible();
});

/**
 * ESPACE NÉGOCE (Greg, 23 octobre 2026) : le négoce crée son accès depuis le lien d'invitation reçu par e-mail
 * (`/negoce/rejoindre/<jeton>`) : e-mail prérempli, enseigne, un dépôt, ses paliers (gratuite jusqu'à X km, Y € jusqu'à
 * 1 000 km), le 22 coché d'office, les conditions. Puis son espace : « Prochaine clôture dans », jamais un nom d'artisan.
 */


/** Une capture de l'écran (relue par Greg), rangée par appareil : test-results/captures-retouches. */
async function capture(page: Page, nom: string) {
  await page.screenshot({ path: `test-results/captures-retouches/${test.info().project.name}-${nom}.png` });
}

test("Abonnement (RÈGLE CHANGÉE le 28 novembre 2026, offre de lancement) : « Tarifs » depuis la landing, Gratuit et Pro (Pro Max masqué), prix normal barré et prix garanti, paiement simulé de Pro, facture TEST, résiliation en deux clics, puis « Annuler la résiliation » et « Me réabonner » (Greg, 7 décembre 2026)", async ({ page }) => {
  // La landing mène aux tarifs : la phrase, les trois formules et leurs prix, trois étapes, gratuit pour les négoces, la FAQ.
  await page.goto("/");
  // Landing premium V3 (30 octobre 2026) : « Tarifs » dans le pied de page.
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : la landing n'a plus de lien « Tarifs » en pied ; « Voir les tarifs » sous le bouton.
  await page.getByRole("link", { name: "Voir les tarifs" }).first().click();
  await expect(page).toHaveURL(/\/tarifs$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tarifs" })).toBeVisible();
  // Greg, 28 novembre 2026 : Gratuit (achats groupés compris) et Pro en offre de lancement ; aucun nombre d'analyses par mois.
  await expect(page.getByText("Gratuit : tes listes, tes négoces et les achats groupés. Pro ajoute l'analyse de tes devis, photos et listes.", { exact: true })).toBeVisible();
  // Greg, 31 octobre 2026, soir : plus de marron, la DA de la landing (noir profond, ivoire, jaune).
  for (const carte of await page.getByRole("region", { name: "Les formules" }).locator(":scope > div").all()) expect(await carte.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe("rgb(46, 27, 5)");
  for (const etape of ["Commence gratuitement", "Rejoins les achats groupés", "Passe à Pro quand ça te sert"]) {
    await expect(page.getByRole("heading", { name: etape })).toBeVisible();
  }
  const formules = page.getByRole("region", { name: "Les formules" });
  // ACCÈS COMPLET À MOBIIZ (Greg, 12 décembre 2026) : la carte Pro dit « 100 % », le prix, puis tout ce que comprend Pro.
  await expect(formules.getByRole("heading", { level: 2 })).toHaveText([/^Gratuit/, /^Pro Offre de lancement\s*100 %\s*Accès complet à Mobiiz$/]);
  await expect(formules.getByText(/^19,90 € HT par mois$/).first()).toBeVisible();
  await expect(formules.getByTestId("contenu-pro").getByRole("heading", { level: 3 })).toHaveText(["Ton quantitatif", "Tes achats", "Ton site pro", "Et toujours"]);
  await expect(formules.getByText("Prix normal 29,90 € HT par mois", { exact: true })).toBeVisible();
  await expect(formules.locator("s").first()).toHaveText("29,90 € HT par mois");
  await expect(formules.getByText("Ton prix de lancement est garanti tant que ton abonnement reste actif.", { exact: true })).toBeVisible();
  await expect(formules.getByText(/^Ou 199 € HT par an \(prix normal 299 € HT par an\), deux mois offerts\.$/)).toBeVisible();
  await expect(formules.getByText("Les achats groupés : participer et voir le négoce retenu", { exact: true })).toBeVisible();
  await expect(formules.getByText("3 analyses offertes (devis, photo ou liste)", { exact: true })).toBeVisible();
  // Pro Max masqué au lancement ; les achats groupés ne sont plus payants ; jamais « baisse » d'un ancien prix.
  await expect(page.getByText(/Pro Max|commande groupée offerte|Commander demande Pro|baisse|ancien prix/)).toHaveCount(0);
  // Ni compteur ni nombre d'analyses par mois ; la limite d'usage se dit en une phrase, sans chiffre, jamais « illimité ».
  await expect(formules.getByText(/\d+ analyses de devis par mois|scans de liste par mois/)).toHaveCount(0);
  await expect(page.getByText("Y a-t-il une limite d'analyses ?")).toBeVisible();
  await expect(page.getByText(/^Oui : Pro couvre l'usage normal d'une entreprise du bâtiment/)).toBeVisible();
  await expect(page.getByText("Un gros devis compte double ?")).toBeVisible();
  await expect(page.getByText(/39,90|399 €|348 €|Essentiel|Découverte/)).toHaveCount(0);
  await expect(page.getByText("Que veut dire « prix garanti » ?")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gratuit pour les négoces" })).toBeVisible();
  await expect(page.getByText("Comment je résilie ?")).toBeVisible();

  // L'essai de l'ancien mode est supprimé avec lui (30 novembre 2026) : plus de pastille « N j », le compte est Gratuit.
  await signUp(page);
  await expect(page.getByRole("link", { name: /Essai gratuit : encore/ })).toHaveCount(0);
  await page.goto("/abonnement");
  await expect(page.getByText("Mode test : aucun paiement réel")).toBeVisible();
  await expect(page.getByText("Essai gratuit", { exact: true })).toHaveCount(0);

  // MOBIIZ PRO (Greg, 7 décembre 2026) : un seul composant, un seul message. Mensuel choisi d'office (Greg, 8 décembre 2026).
  const offre = page.getByTestId("offre-pro");
  await expect(offre.getByText("Mobiiz Pro", { exact: true })).toBeVisible();
  // ACCÈS COMPLET À MOBIIZ (Greg, 12 décembre 2026) : « 100 % » en grand, puis tout ce que comprend Pro.
  await expect(offre.getByRole("heading", { name: "Accès complet à Mobiiz", exact: true })).toBeVisible();
  await expect(offre.getByText("100 %", { exact: true })).toBeVisible();
  expect(await offre.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(17, 17, 17)");
  const paiement = offre.getByRole("radiogroup", { name: "Paiement" });
  await expect(paiement.getByRole("radio", { name: "Mensuel" })).toHaveAttribute("aria-checked", "true");
  await expect(paiement.getByRole("radio", { name: /^Annuel/ })).toContainText("2 mois offerts");
  await paiement.getByRole("radio", { name: /^Annuel/ }).click();
  const prix = offre.getByTestId("prix-pro");
  await expect(prix).toContainText("199 €");
  await expect(prix).toContainText("HT/an");
  await expect(prix.locator("s")).toHaveText("299 € HT/an");
  await expect(offre.getByText("Prix de lancement garanti tant que ton abonnement reste actif", { exact: true })).toBeVisible();
  // Tout ce que comprend Pro, gratuit compris, rangé par usage (Greg, 12 décembre 2026 ; avant : trois lignes).
  const inclus = offre.getByTestId("contenu-pro");
  await expect(inclus.getByRole("heading", { level: 3 })).toHaveText(["Ton quantitatif", "Tes achats", "Ton site pro", "Et toujours"]);
  await expect(inclus.getByRole("list", { name: "Ton quantitatif" })).toContainText("Mobiiz lit tes devis, en PDF ou en photo");
  await expect(inclus.getByRole("list", { name: "Tes achats" })).toContainText("Les achats groupés de ton métier et de ton département");
  await expect(inclus.getByRole("list", { name: "Ton site pro" })).toContainText("Ton site en ligne, à ton adresse");
  // Ancien supprimé : « Débloque tout Mobiiz », la liste courte et « Toujours gratuit : … ».
  await expect(offre.getByText(/Débloque tout Mobiiz|Toujours gratuit/)).toHaveCount(0);
  await expect(offre.getByText("Sans engagement, résiliable à tout moment.", { exact: true })).toBeVisible();
  const passerPro = offre.getByRole("button", { name: "Passer en Pro" });
  expect(await passerPro.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(254, 210, 6)");
  // Ancien supprimé : les cartes de formules, « Choisir Pro », « Continuer vers le paiement », le récapitulatif.
  await expect(page.getByRole("button", { name: /Choisir Pro|Continuer vers le paiement|Je continue/ })).toHaveCount(0);
  await expect(page.getByText("Gratuit", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await capture(page, "offre-pro-annuel");
  // Mensuel : 19,90 € HT/mois, 29,90 € barré.
  await paiement.getByRole("radio", { name: "Mensuel" }).click();
  await expect(prix).toContainText("19,90 €");
  await expect(prix).toContainText("HT/mois");
  await expect(prix.locator("s")).toHaveText("29,90 € HT/mois");
  const versPaiement = passerPro;
  // La page de paiement simulée, au prix de Pro, puis « Payer ».
  await versPaiement.click();
  await expect(page).toHaveURL(/\/paiement-simule\?session=sim_/);
  await expect(page.getByRole("heading", { name: "Paiement (simulation)" })).toBeVisible();
  await expect(page.getByText("Mode test : aucun paiement réel")).toBeVisible();
  await expect(page.getByText("Abonnement Pro : 19,90 € HT par mois (23,88 € TTC), sans engagement.")).toBeVisible();
  await expect(page.getByText("Ton prix de lancement est garanti tant que ton abonnement reste actif.")).toBeVisible();
  await page.getByRole("button", { name: "Payer", exact: true }).click();
  await expect(page).toHaveURL(/\/abonnement$/);
  // LA CARTE NOIRE (Greg, 9 décembre 2026) : « Mobiiz Pro », « Actif », le prix, le TTC, le prochain prélèvement.
  const carte = page.getByTestId("carte-abonnement");
  expect(await carte.evaluate((e) => getComputedStyle(e).backgroundColor)).toBe("rgb(17, 17, 17)");
  await expect(carte.getByTestId("pastille-abonnement")).toHaveText("Actif");
  await expect(carte).toContainText("19,90 €HT / mois");
  await expect(carte.getByText("23,88 € TTC par mois · Sans engagement", { exact: true })).toBeVisible();
  await expect(carte.getByText(/^Prochain prélèvement le$/)).toBeVisible();
  await expect(carte.getByText("Ton prix de lancement est garanti tant que ton abonnement reste actif.")).toBeVisible();
  await capture(page, "abonnement-actif");
  // Pro Max masqué au lancement : aucun passage proposé.
  await expect(page.getByRole("button", { name: "Passer à Pro Max" })).toHaveCount(0);

  // « Mes factures » : la facture TEST du mois de Pro, au prix de lancement, téléchargeable.
  await page.getByRole("tab", { name: "Mes factures" }).click();
  const factures = page.getByRole("list", { name: "Mes factures" });
  await expect(factures.getByText(/^TEST-\d{6}/)).toHaveCount(1);
  await expect(factures.getByText(/ 23,88 € TTC/)).toBeVisible();
  const download = page.waitForEvent("download");
  await factures.getByRole("link", { name: "Télécharger" }).first().click();
  expect((await download).suggestedFilename()).toMatch(/^TEST-\d{6}\.pdf$/);

  // Résilier en deux clics : effet en fin de mois payé.
  await page.getByRole("tab", { name: "Mon abonnement" }).click();
  await page.getByRole("button", { name: "Résilier" }).click();
  await expect(page.getByText(/puis rien ne sera plus prélevé\.$/)).toBeVisible();
  await page.getByRole("button", { name: "Oui, résilier" }).click();
  // Greg, 7 décembre 2026 : plus d'impasse. La date de fin, et « Annuler la résiliation » en jaune.
  await expect(carte.getByTestId("pastille-abonnement")).toHaveText("Résiliation programmée");
  await expect(carte.getByText("Accès Pro jusqu'au", { exact: true })).toBeVisible();
  await expect(carte.getByText(/^\d{1,2}(er)? \S+ \d{4}$/)).toBeVisible();
  await expect(page.getByText(/reviens ici après cette date/)).toHaveCount(0);
  const reprendre = page.getByRole("button", { name: "Annuler la résiliation" });
  expect(await reprendre.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(254, 210, 6)");
  await capture(page, "abonnement-resilie");
  await reprendre.click();
  await expect(page.getByRole("status").filter({ hasText: "C'est reparti, ton abonnement continue." })).toBeVisible();
  await expect(carte.getByTestId("pastille-abonnement")).toHaveText("Actif");
  await expect(carte.getByText(/^Prochain prélèvement le$/)).toBeVisible();
  await capture(page, "abonnement-reparti");
  // Toujours une seule facture : reprendre ne fait rien payer.
  await page.getByRole("tab", { name: "Mes factures" }).click();
  await expect(page.getByRole("list", { name: "Mes factures" }).getByText(/^TEST-\d{6}/)).toHaveCount(1);

  // Après la fin de l'accès (l'état « terminé » relu du serveur) : « Ton abonnement est terminé. » et « Me réabonner », qui
  // ouvre le choix de la formule au prix de lancement.
  // (Un nouvel onglet sans le service worker de l'application, pour que la réponse du serveur puisse être relue.)
  const fin = await page.context().browser()!.newContext({ ...(test.info().project.use as object), serviceWorkers: "block", storageState: await page.context().storageState() });
  const apres = await fin.newPage();
  await apres.route(/\/v1\/abonnement(\?.*)?$/, async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, json: { ...(await r.json()), acces: "gratuit", statut: "resilie", resiliationProgrammee: false } });
  });
  await apres.goto("/abonnement");
  await expect(apres.getByTestId("pastille-abonnement")).toHaveText("Terminé");
  await expect(apres.getByText("Abonnement terminé le", { exact: true })).toBeVisible();
  await capture(apres, "abonnement-termine");
  await apres.getByRole("button", { name: "Me réabonner" }).click();
  await expect(apres.getByTestId("offre-pro").getByRole("heading", { name: "Accès complet à Mobiiz", exact: true })).toBeVisible();
  await expect(apres.getByTestId("prix-pro")).toContainText("19,90 €");
  await capture(apres, "abonnement-reabonner");
  await fin.close();
});

test("Abonnement annuel (Greg, 12 novembre 2026) : choisi à l'année, payé une fois en simulation, dix mois facturés pour douze, facture TEST, résiliation en fin d'année", async ({ page }) => {
  await signUp(page);
  await menuArtisan(page, "Mon abonnement");
  // Annuel : un toucher (Mensuel est choisi d'office depuis le 8 décembre 2026).
  await page.getByRole("radiogroup", { name: "Paiement" }).getByRole("radio", { name: /^Annuel/ }).click();
  await expect(page.getByRole("radiogroup", { name: "Paiement" }).getByRole("radio", { name: /^Annuel/ })).toHaveAttribute("aria-checked", "true");
  // Double appui : une seule session de paiement suit.
  await page.getByRole("button", { name: "Passer en Pro" }).dblclick();
  await expect(page).toHaveURL(/\/paiement-simule\?session=sim_/);
  await expect(page.getByText("Mode test : aucun paiement réel")).toBeVisible();
  await expect(page.getByText("Abonnement Pro annuel : 199 € HT par an (238,80 € TTC), payés en une fois pour douze mois.")).toBeVisible();
  await page.getByRole("button", { name: "Payer", exact: true }).click();
  await expect(page).toHaveURL(/\/abonnement$/);
  // La carte noire, à l'année : « 199 € HT / an » (Greg, 9 décembre 2026).
  const carte = page.getByTestId("carte-abonnement");
  await expect(carte.getByTestId("pastille-abonnement")).toHaveText("Actif");
  await expect(carte).toContainText("199 €HT / an");
  await expect(carte.getByText("238,80 € TTC par an · Payé en une fois pour 12 mois", { exact: true })).toBeVisible();
  await capture(page, "abonnement-annuel");
  // Le prochain renouvellement est dans un an ; un annuel ne propose pas le passage à Pro au prorata.
  const dansUnAn = new Date();
  dansUnAn.setFullYear(dansUnAn.getFullYear() + 1);
  await expect(carte.getByText(/^Prochain prélèvement le$/)).toBeVisible();
  await expect(carte.getByText(new RegExp(`^\\d{1,2}(er)? \\S+ ${dansUnAn.getFullYear()}$`))).toBeVisible();
  await expect(page.getByRole("button", { name: "Passer à Pro Max" })).toHaveCount(0);
  // Une seule facture TEST, du montant annuel.
  await page.getByRole("tab", { name: "Mes factures" }).click();
  const factures = page.getByRole("list", { name: "Mes factures" });
  await expect(factures.getByText(/^TEST-\d{6}/)).toHaveCount(1);
  await expect(factures.getByText(/ 238,80 € TTC/)).toBeVisible();
  // Résilier : l'accès reste jusqu'au bout de l'année payée.
  await page.getByRole("tab", { name: "Mon abonnement" }).click();
  await page.getByRole("button", { name: "Résilier" }).click();
  await page.getByRole("button", { name: "Oui, résilier" }).click();
  await expect(carte.getByTestId("pastille-abonnement")).toHaveText("Résiliation programmée");
  await expect(carte.getByText(new RegExp(`^\\d{1,2}(er)? \\S+ ${dansUnAn.getFullYear()}$`))).toBeVisible();
});

test("Abonnement : un premier paiement refusé n'ouvre pas Pro et propose « Réessayer le paiement »", async ({ page }) => {
  await signUp(page);
  await menuArtisan(page, "Mon abonnement");
  await page.getByRole("radiogroup", { name: "Paiement" }).getByRole("radio", { name: "Mensuel" }).click();
  await page.getByRole("button", { name: "Passer en Pro" }).click();
  await page.getByRole("button", { name: "Échec du paiement" }).click();
  await expect(page).toHaveURL(/\/abonnement$/);
  // RÈGLE CHANGÉE (Greg, 26 décembre 2026) : avant, 7 jours de Pro après un premier paiement refusé.
  await expect(page.getByText("Ton paiement n'est pas passé. Rien n'a été prélevé et Pro n'est pas ouvert.")).toBeVisible();
  await expect(page.getByTestId("carte-abonnement")).toHaveCount(0);
  await capture(page, "abonnement-refuse");
  await page.getByRole("button", { name: "Réessayer le paiement" }).click();
  await page.getByRole("button", { name: "Payer" }).click();
  await expect(page.getByTestId("pastille-abonnement")).toHaveText("Actif");
});

test("Apprentissage (24 octobre 2026) : la même correction sur 2 chantiers s'applique d'elle-même, « Ajusté selon tes habitudes », annulable d'un clic", async ({ page }) => {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await signUp(page);
  const ardoise = "Ardoise naturelle 32×22 Espagne 1er choix";
  const liste = async () => {
    const q = await apiJson<{ projetId: string }>(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: ardoise, quantite: "2400", unite: "pièces" }] });
    const t = await apiJson<{ takeoff: { id: string; purchase: { toBuy: { key: string }[] } } }>(page, "GET", `/v1/projects/${q.body.projetId}/takeoff`);
    return { projetId: q.body.projetId, id: t.body.takeoff.id, key: t.body.takeoff.purchase.toBuy[0]!.key };
  };
  for (let i = 0; i < 2; i++) {
    const l = await liste();
    expect((await apiJson(page, "POST", `/v1/takeoffs/${l.id}/answers`, { key: `libelle:${l.key}`, value: "Ardoise Cupa Heavy 32×22" })).status).toBe(200);
  }
  const l3 = await liste();
  await page.goto(`/chantiers/${l3.projetId}`);
  const fournitures = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(fournitures.getByText("Ardoise Cupa Heavy 32×22")).toBeVisible();
  await expect(fournitures.getByText("Ajusté selon tes habitudes")).toBeVisible();
  await fournitures.getByRole("button", { name: /^Annuler l'ajustement/ }).click();
  await expect(fournitures.getByText("Ajusté selon tes habitudes")).toHaveCount(0);
  await expect(fournitures.getByText(ardoise, { exact: true })).toBeVisible();
});

test("Espace admin (24 octobre 2026, refait le 25 : « compréhensible pour un enfant de 15 ans ») : refusé à un artisan ; l'admin entre par le menu avec un code reçu par e-mail ; 4 chiffres en mots simples, 4 onglets, chaque bloc dit à quoi il sert", async ({ page }) => {
  await signUp(page);
  await page.goto("/admin/pilotage");
  await expect(page.getByText("Cette page est réservée à l'équipe.")).toBeVisible();
  expect(await page.evaluate(async () => (await fetch("/v1/admin/pilotage")).status)).toBe(403);
  // Un artisan n'a pas « Espace admin » dans son menu.
  await page.goto("/");
  await page.getByRole("button", { name: "Mon menu" }).click();
  await expect(page.getByRole("menu", { name: "Mon menu" }).getByRole("menuitem").first()).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Espace admin" })).toHaveCount(0);
  await page.context().clearCookies();
  await page.goto("/connexion");
  await page.getByLabel("E-mail").fill("admin-groupe@example.fr");
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /^(Bonjour|Paie tes matériaux moins cher)/ }).or(page.getByRole("alert").filter({ hasText: "incorrect" }))).toBeVisible();
  if (await page.getByRole("alert").filter({ hasText: "incorrect" }).count()) await signUp(page, "admin-groupe@example.fr");
  // L'admin le trouve dans son menu.
  await page.goto("/");
  await page.getByRole("button", { name: "Mon menu" }).click();
  await page.getByRole("menuitem", { name: "Espace admin" }).click();
  await expect(page.getByRole("heading", { name: "Vue d'ensemble" })).toBeVisible();
  // Sans le code, rien : la double authentification d'abord.
  expect(await page.evaluate(async () => (await fetch("/v1/admin/pilotage")).status)).toBe(403);
  await page.getByRole("button", { name: "Recevoir mon code" }).click();
  await expect(page.getByLabel("Code reçu par e-mail")).toBeVisible();
  await expect(page.getByText(/Regarde dans les indésirables/)).toBeVisible();
  const mail = (await emailsVers(page, "admin-groupe@example.fr")).filter((m) => /code d'accès au pilotage/.test(m.subject)).at(-1)!;
  await page.getByLabel("Code reçu par e-mail").fill(/(\d{6})/.exec(mail.text)![1]!);
  await page.getByRole("button", { name: "Ouvrir l'espace admin" }).click();
  // Greg, 9 décembre 2026 : le menu ouvre la VUE D'ENSEMBLE (dix cartes, période au choix ; remplace les six cartes du
  // 14 novembre) ; le menu par thème est en haut ; l'ancien tableau de bord est à un clic.
  // Centre de pilotage (Greg, 18 décembre 2026) : les mêmes dix cartes, rangées par thème ; le parcours des inscrits ; ce qui
  // n'est pas encore branché le dit, sans chiffre inventé.
  await expect(page.getByRole("list", { name: "Chiffres clés" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("list", { name: "Chiffres de l'activité" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("list", { name: "Chiffres de l'argent" }).getByRole("listitem")).toHaveCount(3);
  // La carte « Visiteurs » (mesure d'audience maison, Greg, 18 décembre 2026) en tête de l'essentiel.
  await expect(page.getByRole("link", { name: /^Visiteurs : / })).toBeVisible();
  await expect(page.getByRole("region", { name: "Où ils décrochent" }).getByText(/^(Inscrits|Aucune visite ni inscription sur cette période\.)$/)).toBeVisible();
  const nonBranche = page.getByRole("region", { name: "Pas encore branché" });
  await expect(nonBranche.getByText("Publicité Meta : dépenses et résultats", { exact: true })).toBeVisible();
  // Ancien supprimé : « Visiteurs du site » n'est plus « pas encore branché ».
  await expect(nonBranche.getByText("Visiteurs du site", { exact: true })).toHaveCount(0);
  // La clé INSEE, tant qu'elle n'est pas posée (audit du 18 décembre 2026, paquet 4) : ce qu'il faut pour la brancher.
  await expect(nonBranche.getByText("Clé INSEE : vérification du nom des entreprises", { exact: true })).toBeVisible();
  await expect(nonBranche.getByText(/INSEE_API_KEY/)).toBeVisible();
  await expect(nonBranche.getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("navigation", { name: "Menu de l'admin" }).getByRole("link")).toHaveText(["Vue d'ensemble", "Artisans", "Groupé", "Négoces", "Réglages", "Signalements"]);
  await page.getByRole("link", { name: /^Nouveaux inscrits : / }).click();
  await expect(page.getByRole("heading", { name: "Nouveaux inscrits" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^Courbe : / })).toBeVisible();
  await page.getByRole("navigation", { name: "Période" }).getByRole("link", { name: "7 derniers jours" }).click();
  await expect(page).toHaveURL(/\/admin\/tableau\/inscrits\?periode=7j$/);
  await page.getByRole("link", { name: "Chiffres clés", exact: true }).click();
  // La carte « Santé » (Greg, 6 décembre 2026) : l'état de la sauvegarde de nuit, lu du serveur.
  const sante = page.getByRole("region", { name: "Santé : sauvegarde de nuit" });
  await expect(sante.getByText(/^(Pas encore branchée|Dernière nuit)/)).toBeVisible();
  await page.getByRole("link", { name: "Tableau détaillé" }).click();
  await expect(page).toHaveURL(/\/admin\/pilotage$/);
  const bref = page.getByRole("region", { name: "En bref" });
  for (const titre of ["Artisans actifs", "Artisans qui paient", "Argent par mois", "Coût de l'IA ce mois"]) await expect(bref.getByText(titre, { exact: true })).toBeVisible();
  const onglets = page.getByRole("tablist", { name: "Parties de l'espace admin" });
  await expect(onglets.getByRole("tab")).toHaveText(["À faire", "Chiffres", "Réglages", "Test"]);
  // À faire : ce qui attend un geste, chaque bloc avec sa phrase.
  for (const bloc of ["Artisans à relancer", "Les autres écrans"]) await expect(page.getByRole("heading", { name: bloc })).toBeVisible();
  // L'ancien groupé est supprimé (30 novembre 2026) : plus de « Regroupements à négocier ».
  await expect(page.getByRole("heading", { name: "Regroupements à négocier" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /^Négoces à vérifier/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Corrections et réponses proposées par les artisans/ })).toBeVisible();
  // L'essai de l'ancien mode est supprimé (30 novembre 2026) : le détail ouvert est celui des comptes à relancer.
  await expect(page.getByText(/Essais qui finissent|En période d'essai/)).toHaveCount(0);
  await page.getByRole("button", { name: /Pas venus depuis 30 jours/ }).first().click();
  await expect(page.getByText("Détail ouvert et noté au journal. Rien ne s'exporte.")).toBeVisible();
  // Chiffres : des titres de tous les jours.
  await onglets.getByRole("tab", { name: "Chiffres" }).click();
  for (const bloc of ["Nouveaux venus (ce mois)", "Qui paie", "Qui part", "Ce qui se passe dans l'app (ce mois)", "Coût de l'IA (14 derniers jours, heure de Paris)", "Est-ce qu'on gagne de l'argent ? (ce mois)"]) await expect(page.getByRole("heading", { name: bloc })).toBeVisible();
  await expect(page.getByText(/jetons/)).toHaveCount(0);
  // Réglages.
  await onglets.getByRole("tab", { name: "Réglages" }).click();
  for (const bloc of ["Prix et durées", "Qui est venu ici"]) await expect(page.getByRole("heading", { name: bloc })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Qui négocie les regroupements ?" })).toHaveCount(0);
  // Greg, 9 décembre 2026 : « Enregistrer » collé en bas, grisé tant que rien n'a changé, puis « Enregistré ».
  const prix = page.getByRole("region", { name: "Réglages" });
  const enregistrer = prix.getByRole("button", { name: "Enregistrer", exact: true });
  await expect(enregistrer).toBeDisabled();
  await expect(prix.getByText("Rien à enregistrer")).toBeVisible();
  const hebergement = prix.getByRole("spinbutton", { name: /Coût de l'hébergement/ });
  await hebergement.fill(String(Number(await hebergement.inputValue()) + 1));
  await expect(enregistrer).toBeEnabled();
  page.once("dialog", (d) => void d.accept());
  await enregistrer.click();
  await expect(prix.getByRole("status").filter({ hasText: "Enregistré." })).toBeVisible();
  await expect(enregistrer).toBeDisabled();
  // Test : le jeu de démonstration de l'ancien groupé est supprimé (30 novembre 2026) ; restent l'échec de paiement
  // simulé et la purge des recettes.
  await onglets.getByRole("tab", { name: "Test" }).click();
  const demo = page.getByRole("region", { name: "Démo" });
  await expect(demo.getByRole("button")).toHaveText(["Simuler un échec de paiement", "Purger les recettes"]);
});

test("« Saisir ma liste » (Greg, 31 octobre 2026) : le sélecteur de l'achat groupé, sans sa logique ; une suggestion, un matériau absent, la désignation libre, quantité et unité, retour sans perte, bouton dynamique, puis l'éditeur ; aucun crédit, aucun achat groupé, aucun négoce", async ({ page }) => {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await voirTousLesMetiers(page, await signUp(page));
  const jaugeAvant = (await apiJson<{ quotas?: unknown; jauge?: unknown }>(page, "GET", "/v1/ai-usage/jauge")).body;
  await page.goto("/chantiers/nouveau?mode=manuel");
  const ecran = page.getByRole("dialog", { name: "Saisir ma liste" });
  // Le guide du premier passage se ferme avant qu'on tape (même précaution que `catalogue-rayons.spec.ts`).
  await expect(ecran.getByText("Chargement du catalogue…")).toHaveCount(0);
  await ecran.getByRole("heading", { name: "Quels matériaux veux-tu ajouter ?" }).click();
  await expect(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).toHaveCount(0);
  await expect(ecran.getByRole("heading", { name: "Quels matériaux veux-tu ajouter ?" })).toBeVisible();
  // Rien de l'achat groupé : ni étapes, ni commune, ni négoces, ni engagement.
  await expect(ecran.getByText(/Achat groupé de ton métier|Commune de livraison|négoces|Je m'engage/)).toHaveCount(0);
  await expect(ecran.getByLabel("Métier")).toBeVisible();
  const bouton = page.getByRole("button", { name: /^(Ajoute un matériau pour créer le quantitatif|Créer le quantitatif · \d+ matériaux?)$/ }).filter({ visible: true });
  await expect(bouton).toHaveText("Ajoute un matériau pour créer le quantitatif");
  await expect(bouton).toBeDisabled();
  // 1. Une suggestion du catalogue (familles › produit › format), sans quantité imposée.
  await ecran.getByRole("button", { name: "Couverture ardoise", exact: true }).filter({ visible: true }).click();
  await ecran.getByRole("button", { name: "Ardoise naturelle", exact: true }).click();
  await ecran.getByRole("button", { name: "32×22", exact: true }).click();
  await ecran.getByRole("button", { name: "Espagne 1er choix", exact: true }).click();
  await ecran.getByLabel("Quantité de Ardoise naturelle 32×22 · Espagne 1er choix").fill("900");
  await ecran.getByRole("button", { name: "pièces", exact: true }).click();
  await ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  // « Va avec » (Greg, 27 décembre 2026) : proposé, jamais imposé.
  await page.getByRole("dialog", { name: "Va avec tes ardoises" }).getByRole("button", { name: "Plus tard" }).click();
  await expect(bouton).toHaveText("Créer le quantitatif · 1 matériau");
  // 2. Un autre métier n'est jamais bloqué : la recherche trouve ailleurs.
  await ecran.getByLabel("Métier").selectOption({ label: "Électricité" });
  // 3. Un matériau absent : ce qui est tapé s'ajoute tel quel, sans produit imposé, quantité et unité facultatives.
  await ecran.getByLabel("Rechercher un matériau").fill("Faîtière ventilée modèle ancien");
  await ecran.getByRole("button", { name: /Ajouter « Faîtière ventilée modèle ancien » tel que je l'écris/ }).click();
  await expect(ecran.getByLabel("Désignation", { exact: true }).first()).toHaveValue("Faîtière ventilée modèle ancien");
  await ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  await expect(bouton).toHaveText("Créer le quantitatif · 2 matériaux");
  // 4. Chaque ligne se modifie librement : désignation, caractéristiques, quantité, unité.
  const liste = ecran.getByRole("region", { name: "Ma liste en cours" });
  // Une ligne par article ; un toucher ouvre ses détails (27 décembre 2026).
  await liste.getByRole("button", { name: "Modifier Faîtière ventilée modèle ancien" }).click();
  const desig = liste.getByLabel("Désignation");
  await desig.fill("Faîtière ventilée terre cuite, modèle ancien");
  await liste.getByLabel("Caractéristiques ou précision").fill("Rouge vieilli");
  await liste.getByLabel("Quantité de Faîtière ventilée terre cuite, modèle ancien").fill("12");
  await liste.getByLabel("Unité de Faîtière ventilée terre cuite, modèle ancien").selectOption("pièces");
  // 5. Retour en arrière : une confirmation ; « Rester » ne perd rien ; rouvert plus tard, tout est là.
  await page.waitForTimeout(700);
  await ecran.getByRole("button", { name: "Retour" }).click();
  await page.getByRole("alertdialog", { name: "Quitter la saisie ?" }).getByRole("button", { name: "Quitter" }).click();
  await page.goto("/chantiers/nouveau?liste=1");
  await expect(ecran.getByRole("region", { name: "Ma liste en cours" }).getByRole("button", { name: "Modifier Faîtière ventilée terre cuite, modèle ancien" }).filter({ visible: true })).toBeVisible();
  await expect(bouton).toHaveText("Créer le quantitatif · 2 matériaux");
  // 6. Le même éditeur que les autres méthodes ; la précision part sur la ligne (PDF du négoce), jamais dans la désignation.
  const precisions: string[] = [];
  page.on("response", async (r) => {
    if (/\/v1\/quantitatifs\/[^/]+\/corrections$/.test(r.url()) && r.request().method() === "POST" && r.ok()) precisions.push(r.request().postData() ?? "");
  });
  await bouton.click();
  await page.waitForURL(/\/chantiers\/[0-9a-f-]{36}/);
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Ardoise naturelle 32×22/).first()).toBeVisible();
  await expect(page.getByText(/Faîtière ventilée terre cuite, modèle ancien/).first()).toBeVisible();
  expect(precisions.some((b) => b.includes('"preciser"') && b.includes("Rouge vieilli"))).toBe(true);
  // La précision se lit et se modifie dans la ligne ouverte (liste compacte, Greg, 5 décembre 2026 : la ligne fermée n'a que l'essentiel).
  await page.getByRole("button", { name: "Modifier la ligne : Faîtière ventilée terre cuite, modèle ancien" }).click();
  const carte = page.getByRole("group", { name: "Ligne ouverte : Faîtière ventilée terre cuite, modèle ancien" });
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : plus de « précision » dans la fiche ; le nom se corrige, puis « Enregistrer ».
  await expect(carte.getByRole("button", { name: /^Modifier la précision/ })).toHaveCount(0);
  await carte.getByLabel("Nom : Faîtière ventilée terre cuite, modèle ancien").fill("Faîtière ventilée terre cuite, modèle Beauvoise rouge vieilli");
  await carte.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Faîtière ventilée terre cuite, modèle Beauvoise rouge vieilli").first()).toBeVisible();
  // 7. Aucun crédit, aucun achat groupé, aucune demande de prix.
  expect((await apiJson(page, "GET", "/v1/ai-usage/jauge")).body).toEqual(jaugeAvant);
  const achats = (await apiJson(page, "GET", "/v1/ag/besoins")).body;
  expect(JSON.stringify(achats)).not.toMatch(/Ardoise naturelle 32×22|Faîtière ventilée/);
  const projet = /\/chantiers\/([0-9a-f-]{36})/.exec(page.url())![1]!;
  expect((await apiJson<{ items: unknown[] }>(page, "GET", `/v1/projects/${projet}/price-requests`)).body.items).toEqual([]);
});

test("« Saisir ma liste » : les intitulés déjà écrits par l'artisan reviennent ; ceux d'autres artisans sont marqués, jamais leur entreprise", async ({ page }) => {
  await signUp(page);
  // Le guide de première visite s'ouvrait parfois PENDANT la saisie (chaînes des 14 novembre) : il est marqué vu d'abord.
  await apiJson(page, "POST", "/v1/me/guide/vu");
  expect((await apiJson(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Crochet gouttière bandeau 25", quantite: "40", unite: "pièces" }] })).status).toBe(201);
  await page.goto("/chantiers/nouveau?mode=manuel");
  const ecran = page.getByRole("dialog", { name: "Saisir ma liste" });
  // Le guide du premier passage se ferme avant qu'on tape (même précaution que `catalogue-rayons.spec.ts`).
  await expect(ecran.getByText("Chargement du catalogue…")).toHaveCount(0);
  await ecran.getByRole("heading", { name: "Quels matériaux veux-tu ajouter ?" }).click();
  await expect(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).toHaveCount(0);
  await ecran.getByLabel("Rechercher un matériau").fill("crochet band");
  await expect(ecran.getByRole("button", { name: "Crochet gouttière bandeau 25 (déjà écrit par toi)" })).toBeVisible();
  await page.context().clearCookies();
  await signUp(page);
  // Le guide de première visite s'ouvrait parfois PENDANT la saisie (chaînes des 14 novembre) : il est marqué vu d'abord.
  await apiJson(page, "POST", "/v1/me/guide/vu");
  await page.goto("/chantiers/nouveau?mode=manuel");
  await ecran.getByLabel("Rechercher un matériau").fill("crochet band");
  await page.waitForTimeout(800);
  await expect(ecran.getByRole("button", { name: "Crochet gouttière bandeau 25 (déjà écrit par toi)" })).toHaveCount(0);
  expect((await apiJson(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "tuile zephyr terre cuite modele zx12", quantite: "40", unite: "pièces" }] })).status).toBe(201);
  await page.context().clearCookies();
  await signUp(page);
  // Le guide de première visite s'ouvrait parfois PENDANT la saisie (chaînes des 14 novembre) : il est marqué vu d'abord.
  await apiJson(page, "POST", "/v1/me/guide/vu");
  expect((await apiJson(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Tuile Zéphyr terre cuite, modèle ZX 12", quantite: "10", unite: "pièces" }] })).status).toBe(201);
  await page.context().clearCookies();
  await signUp(page);
  // Le guide de première visite s'ouvrait parfois PENDANT la saisie (chaînes des 14 novembre) : il est marqué vu d'abord.
  await apiJson(page, "POST", "/v1/me/guide/vu");
  await page.goto("/chantiers/nouveau?mode=manuel");
  await ecran.getByLabel("Rechercher un matériau").fill("zephyr zx12");
  await expect(ecran.getByRole("button", { name: /Zéphyr.*\(écrit par d'autres artisans\)$/i })).toBeVisible();
  await expect(ecran.getByRole("group", { name: "Résultats" })).not.toContainText(/Toitures/);
});

test("Catalogue métier (31 octobre 2026) : « Tuile rouge, 250 u » sans modèle → la question se répond avec le catalogue (« H14 »), la quantité du devis gardée", async ({ page }) => {
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-tuile-modele.pdf"));
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  // Mobiiz ne choisit pas le modèle : il le demande ; l'artisan tape « H14 » dans la barre, le catalogue propose la référence.
  const dialogue = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  await repondreAuxQuestions(page, async (q) => {
    if (q !== "Modele de la tuile ?") return null;
    await dialogue.getByRole("textbox").fill("H14");
    const refs = dialogue.getByRole("list", { name: "Références du catalogue : Modele de la tuile ?" });
    await expect(refs.getByRole("button", { name: "Tuile H 14 Huguenot, réf. 204 (Edilians)", exact: true })).toBeVisible();
    await expect(refs.getByRole("button", { name: /HP 10/ })).toHaveCount(0);
    await refs.getByRole("button", { name: "Tuile H 14 Huguenot, réf. 204 (Edilians)", exact: true }).click();
    return true;
  });
  await calculerEtVoirMaListe(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(list).toBeVisible({ timeout: 60_000 });
  // La quantité du devis est gardée ; la réponse entre dans la fiche du chantier, qui part au négoce (le bref).
  await expect(list.getByRole("listitem").filter({ hasText: /Tuile rouge/ }).first()).toContainText("250");
  const pid = /chantiers\/([0-9a-f-]{36})/.exec(page.url())![1];
  const q0 = (await (await page.request.get(`/v1/quantitatifs?projetId=${pid}&ecran=1`)).json()).items[0] as { fiche: { cle: string; valeur: string; origine: string }[] };
  expect(q0.fiche.find((f) => f.cle === "modele_de_la_tuile")).toMatchObject({ valeur: "Tuile H 14 Huguenot, réf. 204 (Edilians)", origine: "reponse" });
});

/** Une reconnaissance vocale simulée, en écoute continue ; `coupure` : elle s'arrête seule après le premier morceau (Safari après un silence). */
async function fausseDicteeContinue(page: Page, morceaux: string[], coupure = false) {
  await page.addInitScript(
    ({ morceaux, coupure }) => {
      const w = window as unknown as { dicteeEntendue?: boolean; dicteeLancees?: number };
      w.dicteeLancees = 0;
      class FausseDictee {
        lang = "";
        interimResults = false;
        continuous = false;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          const n = (w.dicteeLancees = (w.dicteeLancees ?? 0) + 1);
          w.dicteeEntendue = false;
          // Avec coupure : la 1re écoute dit le 1er morceau puis s'arrête seule ; la 2e (relancée) dit le reste.
          const a_dire = coupure ? (n === 1 ? morceaux.slice(0, 1) : morceaux.slice(1)) : morceaux;
          a_dire.forEach((m, k) =>
            setTimeout(() => {
              const results = a_dire.slice(0, k + 1).map((t) => Object.assign([{ transcript: t }], { isFinal: true }));
              this.onresult?.({ resultIndex: k, results });
              if (k === a_dire.length - 1) {
                if (coupure && n === 1) setTimeout(() => this.onend?.(), 30);
                else w.dicteeEntendue = true;
              }
            }, 60 * (k + 1)),
          );
        }
        stop() {
          setTimeout(() => this.onend?.(), 20);
        }
        abort() {
          this.onerror?.({ error: "aborted" });
          this.onend?.();
        }
      }
      (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FausseDictee;
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FausseDictee;
    },
    { morceaux, coupure },
  );
}
const dicteeEntendue = (page: Page) => page.evaluate(() => (window as unknown as { dicteeEntendue?: boolean }).dicteeEntendue);

test("la dictée des questions (Greg, 27 novembre 2026, essai sur iPhone) : le texte s'écrit dans la case pendant qu'on parle, rien ne part avant « Envoyer »", async ({ page }) => {
  // RÈGLE CHANGÉE : la dictée en bulle du 22 novembre (onde, chrono, envoi à l'arrêt) est retirée des questions.
  // Une écoute = une réponse (comme le micro du téléphone, relancé après chaque phrase de Mobiiz).
  await page.addInitScript((morceaux: string[]) => {
    let n = 0;
    class FausseDictee {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        const t = morceaux[n++] ?? "";
        setTimeout(() => this.onstart?.(), 10);
        if (t)
          setTimeout(() => {
            this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] });
            (window as unknown as { dicteeEntendue?: boolean }).dicteeEntendue = true;
          }, 80);
      }
      stop() {
        setTimeout(() => this.onend?.(), 20);
      }
      abort() {
        this.onend?.();
      }
    }
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FausseDictee;
    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = FausseDictee;
  }, ["j'achète tout fait", "je ne sais pas", "je ne sais pas", "je ne sais pas", "je ne sais pas", "je ne sais pas", "rien"]);
  await signUp(page);
  await createProject(page, "Toiture Kerbrat", "M. Kerbrat", "4 rue du Port, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await passerLaCarteDesHabitudes(page);
  const discussion = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  const moi = discussion.getByRole("button", { name: /^(Corriger mon message|Modifier ma réponse) : / });
  const avant = await moi.count();
  // UN SEUL MICRO (Greg, 24 décembre 2026) : le gros micro jaune ; la conversation à voix haute n'est pas disponible ici
  // (pas de clé), il dicte donc tout seul. RÈGLE CHANGÉE : avant, un micro gris « Dicter » à côté du rond aux ondes.
  await expect(discussion.getByRole("button", { name: "Dicter" })).toHaveCount(0);
  await discussion.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toHaveCount(0);
  // Ni onde ni chrono ici : le texte arrive dans la case, à la vue.
  await expect(discussion.getByRole("group", { name: "Dictée en cours" })).toHaveCount(0);
  await expect(discussion.getByRole("textbox")).toHaveValue("j'achète tout fait");
  await expect.poll(() => dicteeEntendue(page)).toBe(true);
  await discussion.getByRole("button", { name: "Arrêter la dictée" }).click();
  // Rien n'est parti : ni à la fin de la parole, ni à l'arrêt.
  await expect(discussion.getByRole("textbox")).toHaveValue("j'achète tout fait");
  await expect(moi).toHaveCount(avant);
  await discussion.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(questions.getByText(/^Noté : Je commande façonné/)).toBeVisible();
});

// La conversation à voix haute « disponible » pour un parcours : le serveur le dit (`/v1/voix/etat`) et un double du transport
// temps réel joue OpenAI (`window.__transportVoix`) : ce que Mobiiz lui envoie se lit dans `envoyesVoix`, et `recevoirVoix`
// fait « entendre » une phrase. Le cache de l'appli (service worker) passerait devant la fausse réponse : coupé ici.
async function conversationEnDirectSimulee(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { envoyesVoix: Record<string, unknown>[]; recevoirVoix?: (e: Record<string, unknown>) => void; __transportVoix: () => unknown };
    w.envoyesVoix = [];
    w.__transportVoix = () => ({
      envoyer: (e: Record<string, unknown>) => w.envoyesVoix.push(e),
      surEvenement: (f: (e: Record<string, unknown>) => void) => {
        w.recevoirVoix = f;
      },
      micro: (o: boolean) => {
        (window as unknown as { microVoix: boolean }).microVoix = o;
      },
      fermer: () => undefined,
    });
  });
  await page.route("**/v1/voix/etat", async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, status: 200, json: { conversation: true } });
  });
}
type EnvoiVoix = { type: string; response?: { instructions?: string }; item?: { type?: string; call_id?: string; output?: string } };
/** Ce que Mobiiz a fait dire à la voix : ses phrases (« … MOT POUR MOT : « … » ») et les résultats de l'outil `agir`, dans l'ordre. */
const ditsEnDirect = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { envoyesVoix: EnvoiVoix[] }).envoyesVoix
      .map((e) => e.response?.instructions?.match(/« ([\s\S]+) »$/)?.[1] ?? (e.item?.type === "function_call_output" ? (JSON.parse(e.item.output ?? "{}") as { resultat?: string }).resultat ?? "" : ""))
      .filter((t) => t.trim()),
  );
/** L'artisan dit une phrase : le modèle l'entend et appelle l'outil `agir` ; rend le résultat reparti au modèle. */
async function direEnDirect(page: Page, appel: string, texte: string, reformule = texte): Promise<string> {
  await page.evaluate(
    ({ appel, texte, reformule }) => {
      const w = window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void };
      w.recevoirVoix({ type: "input_audio_buffer.speech_started" });
      w.recevoirVoix({ type: "input_audio_buffer.committed", item_id: `dit-${appel}` });
      // Le modèle appelle l'outil AVANT que la transcription n'arrive, avec ses mots à lui (`reformule`) : ceux de l'artisan comptent.
      w.recevoirVoix({ type: "response.function_call_arguments.done", call_id: appel, name: "agir", arguments: JSON.stringify({ texte: reformule }) });
      window.setTimeout(() => w.recevoirVoix({ type: "conversation.item.input_audio_transcription.completed", item_id: `dit-${appel}`, transcript: texte }), 200);
    },
    { appel, texte, reformule },
  );
  const sortie = () =>
    page.evaluate((appel) => (window as unknown as { envoyesVoix: EnvoiVoix[] }).envoyesVoix.find((e) => e.item?.type === "function_call_output" && e.item.call_id === appel)?.item?.output ?? "", appel);
  await expect.poll(sortie, { timeout: 60_000 }).not.toBe("");
  return (JSON.parse(await sortie()) as { resultat: string }).resultat;
}

test.describe("la conversation à voix haute pendant les questions", () => {
  test.use({ serviceWorkers: "block" });

  test("Discuter avec Mobiiz pendant les questions d'un devis (Greg, 21 décembre 2026) : la question dite à voix haute, la réponse comprise, la suite dite", async ({ page }) => {
    test.setTimeout(180_000);
    // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : le gros micro jaune ouvre la conversation EN DIRECT quand elle est disponible
    // (ici, un double du transport) ; sans elle, il dicte (parcours d'à côté). Avant : le rond aux ondes ouvrait toujours la
    // conversation, celle du téléphone (synthèse et dictée du navigateur) quand le direct n'était pas là.
    await conversationEnDirectSimulee(page);
    await signUp(page);
    await createProject(page, "Toiture Kerbrat", "M. Kerbrat", "4 rue du Port, Lorient");
    await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
    const questions = zoneDesQuestions(page);
    await expect(questions).toBeVisible({ timeout: 60_000 });
    await passerLesSuggestions(page);
    await passerLaCarteDesHabitudes(page);
    const discussion = page.getByRole("dialog", { name: "Questions de Mobiiz" });
    await discussion.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
    const conv = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    await expect(conv).toBeVisible();
    await expect(conv.getByLabel("Écrire à Mobiiz")).toBeVisible();
    // Aucune dictée ne part à côté : la conversation a le micro.
    await expect(discussion.getByRole("button", { name: "Arrêter la dictée" })).toHaveCount(0);
    // La première chose dite : la question en cours, avec ses choix.
    await expect.poll(async () => (await ditsEnDirect(page))[0] ?? "").toMatch(/^On y va\. .+\?/);
    // « j'achète tout fait » : compris comme au clavier, et Mobiiz le dit.
    expect(await direEnDirect(page, "appel-1", "j'achète tout fait")).toMatch(/Noté : Je commande façonné/);
    // JAMAIS BLOQUÉ (Greg, 24 décembre 2026 : « je lui ai dit 2 descentes, ensuite ça reste bloqué ») : après chaque réponse,
    // Mobiiz dit la question suivante, même celle qui revient du serveur, jusqu'aux oublis ou au calcul.
    const FIN = /Je te cite les oublis possibles, ou je calcule \?|Je calcule ta liste/;
    for (let i = 2; i <= 12 && !FIN.test((await ditsEnDirect(page)).join(" | ")); i++) {
      const suite = await direEnDirect(page, `appel-${i}`, "je ne sais pas");
      // Chaque réponse a sa suite : jamais un « C'est noté » seul suivi de rien.
      expect(suite, `la suite de la réponse ${i}`).toMatch(/\?|calcule/);
    }
    await expect.poll(async () => (await ditsEnDirect(page)).join(" | "), { timeout: 60_000 }).toMatch(FIN);
    const dits = await ditsEnDirect(page);
    if (process.env.MONTRE_DITS) console.log(dits.join("\n"));
    expect(dits.filter((t) => /\?|calcule/.test(t)).length).toBeGreaterThanOrEqual(2);
  });

  // Vraie conversation du 26 décembre 2026 (site de test) : la carte « … je garde ? » attendait à l'écran sans être dite.
  test("la carte des valeurs se dit à voix haute, « oui, c'est bon » la valide, et la question suivante arrive", async ({ page }) => {
    test.setTimeout(150_000);
    await conversationEnDirectSimulee(page);
    await signUp(page);
    const projetId = await page.evaluate(async () => {
      const r = await fetch("/v1/quantitatifs", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID(), "x-company-id": localStorage.getItem("baticlair.companyId")! },
        body: JSON.stringify({ propre: true, dictee: "Couverture ardoise 32×22, 60 m²\nFaîtage zinc 10 m\nGouttière zinc dév. 25, 12 m\n1 descente zinc 3 m" }),
      });
      return ((await r.json()) as { projetId: string }).projetId;
    });
    await page.goto(`/chantiers/${projetId}`);
    const discussion = page.getByRole("dialog", { name: "Questions de Mobiiz" });
    await expect(discussion.getByRole("button", { name: "Oui, c'est bon", exact: true })).toBeVisible({ timeout: 30_000 });
    const conv = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    if (!(await conv.isVisible())) await discussion.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
    await expect.poll(async () => (await ditsEnDirect(page)).join(" | "), { timeout: 30_000 }).toMatch(/(Je prends|Comme d'habitude) : .+ C'est bon, ou tu changes quoi \?/);
    // MOBIIZ NE SE RÉPOND PAS (Greg, 26 décembre 2026) : sa propre phrase reprise par le micro ne fait rien, et il se tait.
    const lue = (await ditsEnDirect(page)).find((t) => /tu changes quoi \?/.test(t))!;
    const avant = (await ditsEnDirect(page)).length;
    await page.evaluate((lue) => {
      const w = window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void };
      w.recevoirVoix({ type: "input_audio_buffer.committed", item_id: "echo" });
      w.recevoirVoix({ type: "conversation.item.input_audio_transcription.completed", item_id: "echo", transcript: lue });
      w.recevoirVoix({ type: "response.function_call_arguments.done", call_id: "echo", name: "agir", arguments: JSON.stringify({ texte: lue }) });
    }, lue);
    await page.waitForTimeout(1_500);
    expect((await ditsEnDirect(page)).length).toBe(avant);
    // La capture de Greg : du faux anglais entendu pendant qu'il parle n'est ni écrit, ni envoyé. Une vraie phrase le coupe.
    const entendre = (id: string, transcript: string) =>
      page.evaluate(
        ({ id, transcript }) => {
          const w = window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void; envoyesVoix: { type: string }[] };
          const debut = w.envoyesVoix.length;
          w.recevoirVoix({ type: "output_audio_buffer.started" });
          w.recevoirVoix({ type: "input_audio_buffer.speech_started" });
          w.recevoirVoix({ type: "input_audio_buffer.committed", item_id: id });
          w.recevoirVoix({ type: "conversation.item.input_audio_transcription.completed", item_id: id, transcript });
          return w.envoyesVoix.slice(debut).map((e) => e.type);
        },
        { id, transcript },
      );
    // On peut l'interrompre à la voix (Greg, 26 décembre 2026) : le micro reste ouvert pendant qu'il parle. Un toucher sur l'onde le coupe aussi.
    const micro = () => page.evaluate(() => (window as unknown as { microVoix: boolean }).microVoix);
    const recevoir = (type: string) => page.evaluate((type) => (window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void }).recevoirVoix({ type }), type);
    await recevoir("output_audio_buffer.started");
    expect(await micro()).not.toBe(false);
    // L'onde ne monte pas quand le texte s'allonge.
    const onde = conv.locator("[data-resonance]");
    const haut = (await onde.boundingBox())!.y;
    await page.evaluate(() => {
      for (let i = 0; i < 6; i++) (window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void }).recevoirVoix({ type: "response.output_audio_transcript.done", transcript: "Une phrase de Mobiiz assez longue pour prendre deux lignes à l'écran du téléphone." });
    });
    expect(Math.abs((await onde.boundingBox())!.y - haut)).toBeLessThan(2);
    await conv.getByRole("button", { name: "Couper Mobiiz et parler" }).click();
    expect(await micro()).not.toBe(false);
    expect(await entendre("bruit", "This banging punished.")).not.toContain("response.create");
    await expect(conv.getByText("This banging punished.")).toHaveCount(0);
    const arret = await entendre("arret", "Attends deux secondes");
    expect(arret).toContain("output_audio_buffer.clear");
    expect(arret).not.toContain("response.create");
    expect(await entendre("coupe", "Non, mets plutôt du PVC")).toEqual(expect.arrayContaining(["output_audio_buffer.clear", "response.create"]));
    await page.evaluate(() => (window as unknown as { recevoirVoix: (e: Record<string, unknown>) => void }).recevoirVoix({ type: "conversation.item.input_audio_transcription.failed", item_id: "coupe" }));
    // Le service n'écoute pas de lui-même pendant qu'il parle.
    const reglages = await page.evaluate(() => JSON.stringify((window as unknown as { envoyesVoix: { type: string }[] }).envoyesVoix.filter((e) => e.type === "session.update")));
    expect(reglages).toContain('"turn_detection":null');
    // Pendant sa voix et juste après une coupure, aucun indice : un bruit deviendrait une réponse que personne n'a dite.
    expect(reglages).not.toMatch(/"turn_detection":null[^}]*On vient de lui demander/);
    expect(reglages.split('"type":"session.update"').at(-1)).toContain('"prompt":""');
    // IL NE RADOTE PAS : « oui » reformulé par la voix (« On garde les lignes… ») reste un oui ; « C'est noté », puis la suite.
    const suite = await direEnDirect(page, "appel-1", "Oui, c'est bon.", "On garde les lignes de gouttière : 1 côté, espacement des crochets : tous les 50 cm.");
    expect(suite).toMatch(/^C'est noté\. .*(\?|calcule)/s);
    expect(suite).not.toMatch(/Je prends|d'habitude|pour ces valeurs/);
    await expect(discussion.getByRole("button", { name: "Oui, c'est bon", exact: true })).toHaveCount(0);
  });

  test("un chantier dit en plusieurs fois, « je me suis planté », un autre chantier (essai de Greg, 26 décembre 2026) : rien ne se perd, un seul chantier s'ouvre", { tag: "@safari" }, async ({ page }) => {
    test.setTimeout(150_000);
    await conversationEnDirectSimulee(page);
    await signUp(page);
    await page.goto("/chantiers/nouveau");
    await page.getByRole("link", { name: /^Photo ou voix/ }).click();
    await page.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
    const conv = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    await expect(conv).toBeVisible();
    const vague = "Il décrit un chantier.";
    expect(await direEnDirect(page, "a1", "Bonjour, alors j'ai un chantier en membrane.", vague)).toBe("D'accord. Quelle surface, ou quelles longueurs ?");
    expect(await direEnDirect(page, "a2", "Ah non, je me suis planté.", vague)).toMatch(/on repart de zéro/);
    expect(await direEnDirect(page, "a3", "C'est un chantier en ardoise 32x22 à Paimpol.", vague)).toMatch(/Quelle surface/);
    const creees: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/v1\/quantitatifs\?ecran=1$/.test(r.url())) creees.push(r.postData() ?? "");
    });
    expect(await direEnDirect(page, "a4", "Il y a 60 m², avec 12 m de gouttière zinc.", vague)).toBe("C'est noté, j'ouvre ton chantier.");
    // Dit pendant que le chantier s'ouvre : la phrase attend l'écran suivant, jamais un second chantier.
    const pendant = await direEnDirect(page, "a5", "Et 10 m de faîtage zinc.", vague);
    expect(pendant).not.toMatch(/j'ouvre ton chantier|mets du temps/);
    await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/);
    expect(creees).toHaveLength(1);
    expect(creees[0]).toMatch(/ardoise/i);
    expect(creees[0]).toMatch(/60 m²/);
    expect(creees[0]).not.toMatch(/membrane|planté/i);
  });

  test("à l'étape des questions, un seul micro : le gros micro jaune (Greg, 24 décembre 2026) ; il ouvre la conversation à voix haute quand elle est disponible", async ({ page }) => {
    await conversationEnDirectSimulee(page);
    await fausseDicteeContinue(page, ["j'achète tout fait"]);
    await signUp(page);
    await createProject(page, "Toiture Kerbrat", "M. Kerbrat", "4 rue du Port, Lorient");
    await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
    await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
    await passerLesSuggestions(page);
    await passerLaCarteDesHabitudes(page);
    const discussion = page.getByRole("dialog", { name: "Questions de Mobiiz" });
    await unSeulMicroJaune(page);
    await discussion.getByRole("button", { name: "Parler avec Mobiiz" }).click();
    // La conversation à voix haute s'ouvre ; rien n'est dicté dans la case.
    const conv = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    await expect(conv.getByLabel("Écrire à Mobiiz")).toBeVisible();
    await expect.poll(async () => (await ditsEnDirect(page))[0] ?? "").toMatch(/^On y va\. /);
    await expect(discussion.getByRole("button", { name: "Arrêter la dictée" })).toHaveCount(0);
    await expect(discussion.getByRole("textbox", { name: "Ton message" })).toHaveValue("");
    expect(await dicteeEntendue(page)).toBeFalsy();
    // Fermée : le micro jaune est de nouveau là, seul.
    await conv.getByRole("button", { name: "Fermer la conversation" }).click();
    await expect(conv).toHaveCount(0);
    await unSeulMicroJaune(page);
  });
});

/**
 * La barre des questions n'a qu'UN bouton de micro : le gros micro jaune « Parler avec Mobiiz » (56 px, jaune Mobiiz), à la
 * place de l'envoi tant que la case est vide. Plus de micro gris « Dicter » ni de rond noir aux ondes à côté.
 */
async function unSeulMicroJaune(page: Page) {
  const barre = page.locator("[data-barre-questions]");
  const micro = barre.getByRole("button", { name: "Parler avec Mobiiz" });
  await expect(micro).toHaveCount(1);
  await expect(barre.getByRole("button", { name: "Dicter" })).toHaveCount(0);
  await expect(barre.getByRole("button", { name: /dict|micro|parler/i })).toHaveCount(1);
  await expect(barre.getByRole("button", { name: "Envoyer le message" })).toHaveCount(0);
  // Deux boutons en tout dans la barre vide : le « + » et le micro ; une seule icône de micro, aucune icône d'ondes.
  await expect(barre.locator("form svg.lucide-mic")).toHaveCount(1);
  await expect(barre.locator("form svg.lucide-audio-lines")).toHaveCount(0);
  const boite = (await micro.boundingBox())!;
  expect(Math.round(boite.width)).toBe(56);
  expect(Math.round(boite.height)).toBe(56);
  expect(await micro.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe("rgb(254, 210, 6)");
}

test("à l'étape des questions, un seul micro : le gros micro jaune (Greg, 24 décembre 2026) ; sans conversation à voix haute, il dicte dans la case", async ({ page }) => {
  // RÈGLE CHANGÉE : avant, deux boutons côte à côte (un micro gris « Dicter », un rond noir aux ondes « Parler avec Mobiiz »).
  await fausseDicteeContinue(page, ["j'achète tout fait"]);
  await signUp(page);
  await createProject(page, "Toiture Kerbrat", "M. Kerbrat", "4 rue du Port, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await passerLaCarteDesHabitudes(page);
  const discussion = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  await unSeulMicroJaune(page);
  // Pas de conversation à voix haute sur ce serveur (pas de clé) : un toucher dicte, au même endroit, sans rien demander.
  await discussion.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect(discussion.getByRole("button", { name: "Arrêter la dictée" })).toBeVisible();
  await expect(discussion.getByRole("textbox")).toHaveValue("j'achète tout fait");
  await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toHaveCount(0);
  await discussion.getByRole("button", { name: "Arrêter la dictée" }).click();
  // La case pleine : le micro laisse la place à « Envoyer », toujours un seul bouton à droite ; rien n'est parti.
  await expect(discussion.getByRole("button", { name: "Envoyer le message" })).toBeVisible();
  await expect(discussion.getByRole("button", { name: "Parler avec Mobiiz" })).toHaveCount(0);
  await expect(discussion.getByRole("button", { name: "Dicter" })).toHaveCount(0);
  await discussion.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(zoneDesQuestions(page).getByText(/^Noté : Je commande façonné/)).toBeVisible();
  // La case vidée par l'envoi : le micro jaune revient.
  await unSeulMicroJaune(page);
});

test("« À la voix » (Greg, 27 novembre 2026) : l'onde, le chrono, Arrêter et Annuler ; la coupure de Safari garde tout sans rien envoyer ; le texte dans une bulle à corriger, puis « Envoyer à l'analyse »", async ({ page }) => {
  await fausseDicteeContinue(page, ["il me faut 12 m de gouttière zinc", "et 2 descentes de 3 m"], true);
  await signUp(page);
  await page.goto("/chantiers");
  await page.goto("/chantiers/nouveau");
  const entreeVoix = page.getByRole("link", { name: /^Photo ou voix/ });
  await entreeVoix.click();
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  const fermer = ecran.getByRole("button", { name: "Fermer l'assistant" });
  await fermer.click();
  await expect(page).toHaveURL(/\/chantiers\/nouveau$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/chantiers$/);
  await page.goto("/chantiers/nouveau");
  await entreeVoix.click();
  await fermer.click();
  await page.getByRole("link", { name: "Retour aux demandes" }).click();
  await expect(page).toHaveURL(/\/chantiers$/);
  await page.goto("/chantiers/nouveau");
  // Check UX (Greg, 8 décembre 2026) : la flèche du navigateur revient aussi à « Comment veux-tu le préparer ? ».
  await entreeVoix.click();
  await expect(ecran).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/chantiers\/nouveau$/);
  await expect(page.getByText("Comment veux-tu le préparer ?")).toBeVisible();
  await entreeVoix.click();
  const voix = ecran;
  await expect(voix).toBeVisible();
  // « Annuler » : rien ne reste, rien ne part.
  await voix.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  const ecoute = ecran.getByRole("group", { name: "Dictée en cours" });
  await expect(ecoute).toBeVisible();
  await ecoute.getByRole("button", { name: "Annuler", exact: true }).click();
  await expect(ecoute).toHaveCount(0);
  await expect(voix).toBeVisible();
  await expect(ecran.getByText("il me faut 12 m de gouttière zinc")).toHaveCount(0);
  // Une vraie dictée : Safari coupe après le premier morceau, l'écoute repart seule et garde tout ; aucun texte à l'écran.
  await page.evaluate(() => ((window as unknown as { dicteeLancees?: number }).dicteeLancees = 0));
  await voix.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect(ecoute).toBeVisible();
  await expect(ecoute.getByLabel(/^Durée \d+:\d\d$/)).toBeVisible();
  await expect.poll(() => dicteeEntendue(page)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { dicteeLancees?: number }).dicteeLancees)).toBe(2);
  await expect(ecoute).toBeVisible();
  // Greg, 11 décembre 2026 (nuit, V3) : pendant la dictée, le texte s'écrit à l'écran, rien d'autre ne s'allume.
  await expect(ecoute.getByLabel("Ce que tu dis")).toContainText("gouttière");
  await expect(ecoute.getByRole("list", { name: "Pense-bête" })).toHaveCount(0);
  if (process.env.VOIX_CAPTURES) await page.screenshot({ path: `${process.env.VOIX_CAPTURES}/${test.info().project.name}-1-ecoute.png` });
  await ecoute.getByRole("button", { name: "Arrêter la dictée" }).click();
  // La bulle à relire : tout ce qui a été dit, avant et après la coupure.
  const relire = ecran;
  const texte = relire.getByRole("textbox", { name: "Ton message" });
  await expect(texte).toHaveValue("il me faut 12 m de gouttière zinc et 2 descentes de 3 m");
  if (process.env.VOIX_CAPTURES) await page.screenshot({ path: `${process.env.VOIX_CAPTURES}/${test.info().project.name}-2-relire.png` });
  await texte.fill("il me faut 12 m de gouttière zinc et 2 descentes de 4 m");
  // Greg, 28 novembre 2026 : la dictée qui nomme un ouvrage passe par le moteur, comme un devis : les questions s'ouvrent.
  await relire.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
});

test("dictée sans IA (Greg, 14 décembre 2026) : « IA indisponible » s'affiche AVANT tout traitement, aucune liste n'est créée", async ({ page }) => {
  await fausseDicteeContinue(page, ["55 m² d'ardoise 32 22 à Paimpol"]);
  await signUp(page);
  // L'IA est hors budget : la remise au propre le dit, et aucune création de liste ne doit partir.
  let creations = 0;
  await page.route("**/v1/quantitatifs/dictee/au-propre", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ texte: "55 m² d'ardoise 32 22 à Paimpol", versLeMoteur: false, cause: "budget", iaIndisponible: "L'IA de Mobiiz est en pause jusqu'à minuit." }) }),
  );
  await page.route(/\/v1\/quantitatifs(\?.*)?$/, (r) => (r.request().method() === "POST" ? (creations++, r.abort()) : r.fallback()));
  await page.goto("/chantiers/nouveau");
  await page.getByRole("link", { name: /^Photo ou voix/ }).click();
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  const voix = ecran;
  await voix.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect.poll(() => dicteeEntendue(page)).toBe(true);
  await ecran.getByRole("group", { name: "Dictée en cours" }).getByRole("button", { name: "Arrêter la dictée" }).click();
  // Dès l'arrêt, avant toute liste : la saisie à la main s'ouvre avec la phrase qui dit pourquoi.
  await expect(page).toHaveURL(/ia=budget/);
  await expect(page.getByText(/L'IA de Mobiiz est en pause jusqu'à minuit\./)).toBeVisible();
  await expect(page.getByText(/Je lis ton chantier|Je calcule ta liste/)).toHaveCount(0);
  expect(creations).toBe(0);
});

test("le quantitatif à la voix (Greg, 28 novembre 2026, sa phrase exacte) : « châtia » remis au propre, puis questions, calcul, suggestions et une liste sans aucun m²", async ({ page }) => {
  await fausseDicteeContinue(page, ["je dois environ 50 m² d'ardoise 32x22, j'ai une gouttière bandeau avec les crochets, gouttière bandeau de 25, et je dois prévoir également deux châtia"]);
  await signUp(page);
  await page.goto("/chantiers/nouveau");
  await page.getByRole("link", { name: /^Photo ou voix/ }).click();
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  const voix = ecran;
  // « PHOTO OU VOIX » (Greg, 24 décembre 2026) : la conversation tout de suite, une seule barre (photo, champ, micro). Avant :
  // « Dis-moi ton chantier » et six boutons.
  await expect(voix.getByRole("heading", { name: "Décris-moi ton chantier, ou envoie une photo." })).toBeVisible();
  await captureUx(page, "04-voix-depart");
  await expect(voix.getByText(/^Décris ton chantier au maximum/)).toHaveCount(0);
  await voix.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect.poll(() => dicteeEntendue(page)).toBe(true);
  // Greg, 11 décembre 2026 (nuit, V3) : plus de pense-bête ; un écran calme, le micro, l'onde et le texte qui s'écrit.
  const ecoute = ecran.getByRole("group", { name: "Dictée en cours" });
  await expect(ecoute.getByRole("list", { name: "Pense-bête" })).toHaveCount(0);
  await expect(ecoute.getByLabel("Ce que tu dis")).toContainText("ardoise");
  await captureUx(page, "05-voix-ecoute");
  await ecoute.getByRole("button", { name: "Arrêter la dictée" }).click();
  // La bulle : le texte remis au propre avec les mots du métier, corrigeable avant l'envoi.
  const relire = ecran;
  await expect(relire.getByRole("textbox", { name: "Ton message" })).toHaveValue(/deux chatières$/);
  await relire.getByRole("button", { name: "Envoyer le message" }).click();
  // Le même parcours qu'un devis : les questions, puis le calcul, l'étape « Suggestions », la liste.
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  const posees = await repondreAuxQuestions(page, async (q) => {
    if (/Longueur de gouttière/.test(q)) {
      await ecrireDansLaDiscussion(page, "12 m");
      return true;
    }
    // La qualité de l'ardoise n'a pas été dite : « Je ne sais pas » ne fait rien inventer.
    if (/(?:Quelle|Ton) ardoise|Qualité de l.ardoise/.test(q)) return "Je ne sais pas";
    return null;
  });
  // RÈGLE CHANGÉE (13 décembre 2026) : « Agrafe ou pointe ? » n'est plus demandé (à agrafe, 1 à pointe pour 5, ⓘ).
  expect(posees.join(" | ")).not.toMatch(/Agrafe ou pointe \?/);
  expect(posees.join(" | ")).not.toMatch(/Gouttière de 25, de 28|sur les chevrons ou en façade/);
  await calculerEtVoirMaListe(page);
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 60_000 });
  await expect(liste.getByText(/^Ardoises naturelles .*32×22/).first()).toBeVisible();
  await expect(liste.getByText(/^Crochets d'ardoise/).first()).toBeVisible();
  await expect(liste.getByText(/^Chatières/).first()).toBeVisible();
  // Aucune QUANTITÉ en m² (l'explication du calcul, « 50 m² × 38,8 ardoises/m² », reste dans l'appli).
  await expect(liste.getByText(/^[\d  ,]+ m²$/)).toHaveCount(0);
  await expect(liste.getByText(/Espagne/)).toHaveCount(0);
  if (process.env.VOIX_CAPTURES) await page.screenshot({ path: `${process.env.VOIX_CAPTURES}/${test.info().project.name}-liste-voix.png`, fullPage: true });
});

test.describe("V3 sur un écran d'iPhone (390 × 844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
test("la vraie dictée de Greg (V3, 11 décembre 2026) : écran calme, aucune question mot par mot, cadre entier, pente en % et commune comprises", async ({ page }) => {
  const DICTEE = "Dis-moi donc j'ai une toiture là qui fait 54 m2 avec une pente à 30 % en ardoise fibrociment et du coup j'aimerais que tu me fasses un demi pour ça j'ai également 12 m linéaires de gouttière et Donc c'est sur la commune de Paimpol Et sur la commune de Paimpol";
  await fausseDicteeContinue(page, [DICTEE]);
  await signUp(page);
  await page.goto("/chantiers/nouveau");
  await page.getByRole("link", { name: /^Photo ou voix/ }).click();
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await ecran.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  const ecoute = ecran.getByRole("group", { name: "Dictée en cours" });
  await expect(ecoute).toBeVisible();
  await captureUx(page, "v3-1-avant-de-parler");
  await expect.poll(() => dicteeEntendue(page)).toBe(true);
  await expect(ecoute.getByLabel("Ce que tu dis")).toContainText("Paimpol");
  await expect(ecoute.getByText(/^Ex\. :/)).toHaveCount(0);
  await expect(ecoute.getByRole("list", { name: "Pense-bête" })).toHaveCount(0);
  await captureUx(page, "v3-2-pendant");
  await ecoute.getByRole("button", { name: "Arrêter la dictée" }).click();
  const relire = ecran;
  const texte = relire.getByRole("textbox", { name: "Ton message" });
  await expect(texte).toBeVisible();
  // Aucune question mot par mot (« coup » : corps, coude, couv ou croupe ?).
  await expect(relire.getByText(/Tu as dit/)).toHaveCount(0);
  await expect(relire.getByRole("button", { name: /croupe|coude/i })).toHaveCount(0);
  // Le cadre grandit avec le texte : tout est visible, sans défilement interne.
  expect(await texte.evaluate((t: HTMLTextAreaElement) => t.scrollHeight <= t.clientHeight + 2)).toBe(true);
  await captureUx(page, "v3-3-relire");
  await relire.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(zoneDesQuestions(page).or(page.getByRole("region", { name: "Récapitulatif" })).first()).toBeVisible({ timeout: 60_000 });
  const posees = await repondreAuxQuestions(page);
  expect(posees.join(" | ")).not.toMatch(/[Pp]ente|Commune|chantier est où|Surface|coup/);
  await captureUx(page, "v3-4-apres");
});
});

async function quantitatifALaVoix(page: Page, dictee: string) {
  await fausseDicteeContinue(page, [dictee]);
  await signUp(page);
  await page.goto("/chantiers/nouveau");
  await page.getByRole("link", { name: /^Photo ou voix/ }).click();
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await ecran.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect.poll(() => dicteeEntendue(page)).toBe(true);
  await ecran.getByRole("group", { name: "Dictée en cours" }).getByRole("button", { name: "Arrêter la dictée" }).click();
  await ecran.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(zoneDesQuestions(page).or(page.getByRole("region", { name: "Récapitulatif" })).first()).toBeVisible({ timeout: 60_000 });
}

// RÈGLE CHANGÉE (Greg, 13 décembre 2026 : « avertir sans imposer ») : avant, l'envoi était bloqué par « il faut 25° au
// moins » (30° / 35° / 45°) → la pente dite est gardée, le pureau NE SE DEMANDE PAS (il se déduit du format et du crochet,
// ⓘ modifiable), la liste se calcule, et une alerte discrète sur les ardoises se ferme par « J'ai compris ».
test("ardoise 32×22 à 20° : aucune question sur le pureau, aucune alerte de pente, la liste se calcule", async ({ page }) => {
  await quantitatifALaVoix(page, "60 m² d'ardoise 32x22 avec une pente de 20°");
  const posees = await repondreAuxQuestions(page, async (q) => (/(?:Quelle|Ton) ardoise|Qualité de l.ardoise/.test(q) ? "Je ne sais pas" : null));
  expect(posees.join(" | ")).not.toMatch(/pureau|il faut 25° au moins|Quelle est la pente/i);
  await calculerEtVoirMaListe(page);
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 60_000 });
  await expect(liste.getByText(/^Ardoises naturelles .*32×22/).first()).toBeVisible({ timeout: 30_000 });
  // Le crochet déduit, dit par une ⓘ sur les ardoises. RÈGLE CHANGÉE (Greg, 14 décembre 2026) : le nombre au m² vient
  // de la table Cupa par format et crochet ; hors table, « Crochets de N cm, valeur la plus proche des tables ».
  // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : plus de pente, donc plus de « hors table » ; la pente dite est ignorée, jamais écrite.
  await expect(liste.getByText(/pente|valeur la plus proche des tables/i)).toHaveCount(0);
  // Jamais des crochets en m², jamais de décimales dans un seuil.
  await expect(page.getByText(/24[.,]23/)).toHaveCount(0);
  await expect(liste.getByText(/^Crochets d'ardoise[^\n]*m²/)).toHaveCount(0);
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir : « Mobiiz ne vérifie jamais la pente ») : plus d'alerte « Pente faible ».
  await expect(page.getByText(/Pente faible pour ce format/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^J'ai compris/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  await expect(page.getByRole("alert", { name: "À régler avant l'envoi" })).toHaveCount(0);
});

test("un doute de la fiche (« en plus, ou à la place ? ») : de vrais boutons dans la discussion, le bouton touché vaut sa modification", async ({ page }) => {
  await quantitatifALaVoix(page, "50 m² d'ardoise 32x22");
  await repondreAuxQuestions(page, async (q) => (/(?:Quelle|Ton) ardoise|Qualité de l.ardoise/.test(q) ? "Je ne sais pas" : null));
  await lancerLeCalcul(page);
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026, nuit) : plus de récapitulatif, la liste s'ouvre directement ; la correction se
  // dit à Mobiiz, depuis la barre d'envoi.
  await expect(page.getByRole("region", { name: "Liste des fournitures" })).toBeVisible({ timeout: 60_000 });
  await parlerDepuisLaListe(page);
  const recap = page.getByRole("dialog", { name: "Assistant Mobiiz" });
  await expect(recap).toBeVisible();
  await recap.getByRole("textbox").fill("ajoute 20 m² d'ardoise");
  await recap.getByRole("button", { name: "Envoyer le message" }).click();
  const choix = recap.getByRole("group", { name: "Choisis" });
  await expect(choix.getByRole("button")).toHaveText(["En plus (70 m² en tout)", "À la place (20 m²)"], { timeout: 30_000 });
  // Plus jamais les choix écrits dans la phrase (« « En plus » ou « À la place » ? »).
  await expect(recap.getByText(/» ou «/)).toHaveCount(0);
  if (process.env.VOIX_CAPTURES) await page.screenshot({ path: `${process.env.VOIX_CAPTURES}/${test.info().project.name}-doute-boutons.png` });
  await choix.getByRole("button", { name: "En plus (70 m² en tout)" }).click();
  await expect(recap.getByText("Compris : ardoise 32x22 : 70 m² au lieu de 50 m². Je recalcule.")).toBeVisible({ timeout: 30_000 });
  await expect(choix).toHaveCount(0);
});

test("la discussion (Greg, 16 novembre 2026) : une question à la fois, une réponse écrite va à SA question, confirmée en une ligne, jamais reposée", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Kervella", "M. Kervella", "2 rue du Port, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  await passerLesSuggestions(page);
  await passerLaCarteDesHabitudes(page);
  // Une seule question posée, dans une bulle, avec ses boutons ; plus jamais « réponds avec les numéros ».
  await expect(questions.getByRole("group", { name: "Question de MOBIIZ" })).toHaveCount(1);
  await expect(boutonsDeLaQuestion(page)).toHaveCount(1);
  await expect(page.getByText(/avec les numéros|^\d+\. /)).toHaveCount(0);
  // Une réponse brève, avec les mots du chantier : elle va à la question du façonnage, où qu'elle soit dans la liste.
  await ecrireDansLaDiscussion(page, "j'achète tout fait");
  await expect(questions.getByText(/^Noté : Je commande façonné/)).toBeVisible();
  // La suite : chaque question une fois, celle du façonnage n'est plus posée.
  const posees = await repondreAuxQuestions(page);
  expect(posees.filter((q) => /façonn/i.test(q))).toHaveLength(0);
  expect(new Set(posees).size).toBe(posees.length);
  await calculerEtVoirMaListe(page);
  await expect(page.getByRole("region", { name: "Les questions" })).toHaveCount(0, { timeout: 60_000 });
});

test("un couvreur demande les prix à ses fournisseurs et range leurs devis", async ({ page }) => {
  // Parcours long (aperçu avant envoi, deux devis, comparaison) : le temps de la machine, pas un défaut.
  test.slow();
  await signUp(page);

  // Carnet de fournisseurs : « Nouveau fournisseur » vit dans sa page.
  await menuArtisan(page, "Mes négoces");
  await page.getByRole("button", { name: "Nouveau négoce" }).click();
  await page.getByLabel("Société").fill("Point.P Vannes");
  await page.getByLabel("E-mail de ton commercial").fill("pas-un-email");
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText("Cette adresse e-mail n'est pas valide.")).toBeVisible();
  await page.getByLabel("E-mail de ton commercial").fill("Devis@PointP.fr");
  // Lot final, point 2 : une adresse générale est signalée gentiment, sans bloquer.
  await expect(page.getByText("C'est une adresse générale. Si tu as celle de ton commercial, mets plutôt la sienne : il répondra plus vite.")).toBeVisible();
  await page.getByLabel("Son prénom (si tu le connais)").fill("Paul");
  await page.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(page.getByText("devis@pointp.fr")).toBeVisible();

  // Modifier une fiche.
  await page.getByRole("button", { name: "Modifier Point.P Vannes" }).click();
  await page.getByLabel("Notes (facultatif)").fill("Tuiles, zinc");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Tuiles, zinc")).toBeVisible();

  // Chantier, devis client, liste validée.
  await createProject(page, "Toiture Garnier", "M. Garnier", "5 rue du Port, Vannes");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  await passQuestions(page);
  // §50.7 : une ligne se règle sur le document même (§50.4 : plus de « Corriger le devis lu »).
  await confirmDoubts(page);
  // §50.7 : « Demander les prix à mes négoces » ne montre plus d'aperçu (le document, c'est l'écran) : on y choisit seulement les
  // fournisseurs, dont un créé sur place.
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  const apercu = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  await expect(apercu.getByRole("heading", { name: "À qui j'envoie ?" })).toBeVisible();
  // Retour du fondateur (2026-10-10) : « les fournisseurs cochés par défaut, avec possibilité d'en ajouter un facilement ».
  await expect(apercu.getByRole("checkbox", { name: /Point.P Vannes/ })).toBeChecked();
  await apercu.getByRole("button", { name: "Ajouter un fournisseur" }).click();
  await apercu.getByLabel("Société").fill("Tuiles & Co");
  await apercu.getByLabel("E-mail de ton commercial").fill("devis@tuiles.fr");
  await apercu.getByRole("button", { name: "Ajouter", exact: true }).click();
  await expect(apercu.getByRole("checkbox", { name: /Tuiles & Co/ })).toBeChecked();
  await expect(apercu.getByRole("article", { name: "Demande de devis" })).toHaveCount(0);
  await apercu.getByRole("button", { name: "Continuer" }).click();
  // Lot final, point 4 : « Voici ce que ton négoce va recevoir » : l'objet et le mail mot pour mot, au prénom du commercial,
  // signé du prénom et de l'entreprise ; seul le texte libre se modifie ; « Le tutoyer » ; un seul bouton, « Envoyer ».
  const recoit = page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" });
  const mail = recoit.getByLabel("Le mail à ton négoce");
  await expect(mail).toContainText(/Objet : .+ : demande de prix/);
  await expect(mail).toContainText("Bonjour,");
  // RÈGLE CHANGÉE (Greg, 17 novembre 2026) : e-mail court et neutre, « Bonjour, » sans prénom, sans pied « envoyé avec ».
  // Avant : « Bonjour Paul, », un texte plus long, « Demande de prix envoyée avec Mobiiz. ».
  await expect(mail).toContainText("Pour répondre : répondez simplement à cet e-mail avec votre devis");
  await expect(mail).toContainText("liste en pièce jointe");
  await expect(mail).toContainText("Une question ? 06 12 34 56 78.");
  await expect(mail).not.toContainText("envoyée avec Mobiiz");
  await expect(mail).not.toContainText("Paul");
  await expect(mail).not.toContainText("plusieurs fournisseurs");
  await expect(mail).not.toContainText("achètent ensemble");
  await recoit.getByRole("button", { name: "Modifier le message" }).click();
  await recoit.getByLabel("Ton message").fill("Pouvez-vous me chiffrer cette liste pour la semaine prochaine ?");
  await recoit.getByRole("button", { name: "Garder ce message" }).click();
  await expect(mail).toContainText("Pouvez-vous me chiffrer cette liste pour la semaine prochaine ?");
  await recoit.getByRole("button", { name: "Le tutoyer" }).click();
  await expect(mail).toContainText("réponds simplement à cet e-mail avec ton devis");
  await recoit.getByRole("button", { name: "Le vouvoyer" }).click();
  await expect(mail).toContainText("Bonjour,");
  await recoit.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tes fournisseurs" })).toBeVisible();
  // RÈGLE CHANGÉE (Greg, 9 décembre 2026) : après le premier envoi, sur le téléphone, la feuille « Mobiiz sur ton écran
  // d'accueil » (une fois) ; l'ancien « Activer les notifications » n'existe plus. Sur ordinateur : rien.
  await expect(page.getByRole("dialog", { name: "Activer les notifications" })).toHaveCount(0);
  const installer = page.getByRole("dialog", { name: "Mobiiz sur ton écran d'accueil" });
  // « Préviens ton négoce » (Greg, 13 décembre 2026) suit l'envoi ; la feuille d'installation attend qu'il soit fermé.
  // Elle peut s'ouvrir un instant après l'envoi (vérification GitHub plus lente, audit du 18 décembre 2026) : on la passe
  // dès qu'elle paraît, sans parier sur le moment.
  const previens = page.getByLabel("Préviens ton négoce");
  await page.addLocatorHandler(previens, async () => {
    await previens.getByRole("button", { name: "Passer" }).click();
  });
  if (test.info().project.name === "telephone") {
    await expect(installer).toBeVisible({ timeout: 15_000 });
    await installer.getByRole("button", { name: "Plus tard" }).click();
  }
  await expect(installer).toHaveCount(0);

  // Rechargement à chaque étape : rien ne se perd.
  await page.reload();
  await expect(page.getByRole("list", { name: "Tes fournisseurs" })).toBeVisible();
  const suppliers = page.getByRole("list", { name: "Tes fournisseurs" });
  const pointp = suppliers.getByRole("listitem").filter({ hasText: "Point.P Vannes" });
  const tuiles = suppliers.getByRole("listitem").filter({ hasText: "Tuiles & Co" });
  const menu = async (card: typeof pointp, item: string) => {
    await card.getByRole("button", { name: /^Plus d'actions/ }).click();
    await card.getByRole("menuitem", { name: item }).click();
  };
  // §45 : « Envoyer » de l'aperçu a envoyé la demande de devis à chacun, le PDF joint.
  await expect(pointp.getByText("En attente", { exact: true })).toBeVisible();
  await expect(tuiles.getByText("En attente", { exact: true })).toBeVisible();
  await menu(pointp, "Voir la demande de devis (PDF)");
  const demande = page.getByRole("dialog", { name: "Demande de devis" });
  await expect(demande.getByRole("link", { name: "Télécharger" })).toHaveAttribute("download", "demande-de-devis.pdf");
  await demande.getByRole("button", { name: "Fermer le document" }).click();
  await expect(demande).toHaveCount(0);
  // L'e-mail se relit mot pour mot : le contenu en trois blocs, sans un prix.
  await menu(pointp, "Voir l'e-mail");
  await expect(pointp.getByText("Objet :")).toBeVisible();
  await expect(pointp.getByText(/^Bonjour,/)).toBeVisible();
  await expect(pointp.getByText(/command/i)).toHaveCount(0);
  await expect(pointp.getByText(/€/)).toHaveCount(0);
  // Point 8 (Greg, 28 octobre 2026) : en attente, pas de bouton principal, seulement l'état.
  await expect(page.getByText("Demande envoyée à 2 négoces. Tu seras prévenu à chaque réponse.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toHaveCount(0);
  // La demande est partie : la liste se replie en une ligne, « Ma liste · N lignes », sous les réponses ; un appui la rouvre.
  const repliee = page.getByRole("button", { name: /^Ma liste · \d+ lignes?/ });
  await expect(repliee).toBeVisible();
  const [haut, bas] = await Promise.all([pointp.boundingBox(), repliee.boundingBox()]);
  expect(haut!.y).toBeLessThan(bas!.y);
  await repliee.click();
  // Le gros bouton de la liste ne propose plus un premier envoi.
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste.getByRole("button", { name: "Voir la demande envoyée" })).toBeVisible();
  await expect(liste.getByRole("button", { name: "Demander les prix à mes négoces" })).toHaveCount(0);
  await backToSite(page);
  // Le menu « ··· » du chantier porte les actions secondaires de l'étape.
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  const actions = page.getByRole("menu", { name: "Actions sur le chantier" });
  for (const item of ["Ajouter un négoce", "Renvoyer à un négoce", "Modifier ma liste", "Supprimer la demande"]) await expect(actions.getByRole("menuitem", { name: item })).toBeVisible();
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  // Pour tester sans attendre, un devis fictif peut être simulé (dans le menu).
  await pointp.getByRole("button", { name: /^Plus d'actions/ }).click();
  await expect(pointp.getByRole("menuitem", { name: "Test : simuler un devis fictif" })).toBeVisible();
  await pointp.getByRole("button", { name: /^Plus d'actions/ }).click();

  // Le devis du fournisseur arrive (téléphone, comptoir) : on le range sur sa carte, depuis son menu.
  await menu(pointp, "Ajouter son devis reçu");
  await pointp.getByLabel("Ajouter son devis (PDF ou photos)").setInputFiles(path.join(__dirname, "fixtures", "devis-fournisseur-couvreur.pdf"));
  await expect(pointp.getByText("Devis reçu")).toBeVisible();
  await page.reload();
  await expect(pointp.getByText("Devis reçu")).toBeVisible();
  // Point 7 : aucune lecture IA, ni « Comparer » ; le devis s'ouvre tel quel.
  await expect(page.getByRole("button", { name: /^(Comparer les offres|Voir l'offre reçue|Réessayer)$/ })).toHaveCount(0);
  await expect(pointp.getByRole("button", { name: "Ouvrir le devis (PDF)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Voir le devis reçu" })).toBeVisible();

  // Le même PDF ne peut pas aller chez un second fournisseur.
  await menu(tuiles, "Ajouter son devis reçu");
  await tuiles.getByLabel("Ajouter son devis (PDF ou photos)").setInputFiles(path.join(__dirname, "fixtures", "devis-fournisseur-couvreur.pdf"));
  await expect(tuiles.getByRole("alert")).toContainText("déjà rangé chez un autre fournisseur");
  // Un devis peut aussi arriver en photos (une par page), mais jamais mélangées à un PDF.
  await tuiles.getByLabel("Ajouter son devis (PDF ou photos)").setInputFiles([
    { name: "devis.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
    { name: "page-2.png", mimeType: "image/png", buffer: PNG_1PX },
  ]);
  await expect(tuiles.getByRole("alert")).toContainText("soit un PDF, soit des photos");
  await tuiles.getByLabel("Ajouter son devis (PDF ou photos)").setInputFiles(path.join(__dirname, "fixtures", "devis-fournisseur-2.pdf"));
  await expect(tuiles.getByText("Devis reçu")).toBeVisible();

  // L'action de l'étape : « Voir les devis reçus », puis « Commander » et sa confirmation (Greg, 14 novembre 2026).
  await expect(page.getByRole("region", { name: "Suivi du chantier" })).toContainText("2 devis reçus sur 2 demandes.");
  // Greg, 26 décembre 2026 : de quoi terminer le chantier (commander ici, ou « c'est réglé » s'il a commandé ailleurs).
  await expect(page.getByRole("region", { name: "Suivi du chantier" }).getByRole("button", { name: "Choisir chez qui commander" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Suivi du chantier" }).getByRole("button", { name: /c'est réglé$/ })).toBeVisible();
  await page.getByRole("button", { name: "Voir les devis reçus" }).click();
  const feuille = page.getByRole("dialog", { name: "Devis reçus" });
  await expect(feuille.getByLabel(/^Devis de /)).toHaveCount(2);
  await feuille.getByLabel("Devis de Point.P Vannes").getByRole("button", { name: "Commander" }).click();
  // Rien ne part sur un seul appui : l'écran de confirmation dit à qui part le bon de commande.
  await expect(page.getByRole("dialog", { name: "Confirmer la commande" })).toContainText("Le bon de commande part tout de suite par e-mail à Point.P Vannes");
  await expect(page.getByRole("status", { name: "Commandé" })).toHaveCount(0);
  // Greg, 16 novembre 2026 : la date de livraison souhaitée se choisit avant de confirmer.
  await page.getByRole("dialog", { name: "Confirmer la commande" }).getByLabel("Date de livraison souhaitée").fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole("dialog", { name: "Confirmer la commande" }).getByRole("button", { name: "Confirmer la commande" }).click();
  await expect(feuille).toHaveCount(0);
  const commande = page.getByRole("status", { name: "Commandé" });
  await expect(commande).toContainText("Commandé chez Point.P Vannes.");
  await expect(page.getByRole("button", { name: /^Voir les devis reçus$/ })).toHaveCount(0);

  // Tout est conservé ; le bon de commande est parti : la commande ne se défait plus d'un geste depuis le menu.
  await page.reload();
  await expect(commande).toContainText("Commandé chez Point.P Vannes.");
  await expect(commande).toContainText("bon de commande envoyé le");
  await page.getByRole("button", { name: "Plus d'actions sur le chantier" }).click();
  await expect(page.getByRole("menuitem", { name: "Changer de négoce" })).toHaveCount(0);
});

test("mode démo : tout le parcours avec un chantier et des fournisseurs fictifs", async ({ page }) => {
  test.slow();
  await signUp(page);
  await menuArtisan(page, "Essayer avec un chantier fictif");
  await expect(page.getByRole("heading", { name: "Démo – Toiture Martin" })).toBeVisible();
  // La lecture part d'elle-même (§48), puis les questions de comptoir, puis la liste.
  await passQuestions(page);
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toBeVisible();
  // §50.4 : le titre du chantier rouvre le devis de la démo.
  await expect(page.getByRole("button", { name: "Ouvrir le devis : Démo – Toiture Martin" })).toBeVisible();
  // Un exemple « potable » (retour du fondateur, 2026-10-04) : rien à régler. Depuis le 4 décembre 2026 (réponses de Greg),
  // les crochets d'ardoise (agrafe et 1 sur 5 à pointe) et la gouttière arrondie restent « À vérifier » : on les valide.
  const demoList = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(demoList.getByText(/lignes? à régler/)).toHaveCount(0);
  const valider = demoList.getByRole("button", { name: /^Valider : / }).and(page.locator(":enabled"));
  for (let n = await demoList.getByRole("img", { name: "à vérifier" }).count(); n > 0; n = await demoList.getByRole("img", { name: "à vérifier" }).count()) {
    await valider.first().click();
    await expect.poll(() => demoList.getByRole("img", { name: "à vérifier" }).count()).toBeLessThan(n);
  }
  await expect(demoList.getByRole("img", { name: "à vérifier" })).toHaveCount(0);
  await expect(demoList.getByText("Embase plomb de sortie de toit")).toBeVisible();
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  const apercu = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  for (const name of ["Tuilerie de l'Ouest (démo)", "Négoce Breizh (démo)", "Matériaux Atlantique (démo)"]) {
    await apercu.getByRole("checkbox", { name: new RegExp(name.replace(/[()]/g, "\\$&")) }).check();
  }
  await apercu.getByRole("button", { name: "Continuer" }).click();
  // Lot final, point 4 : « Voici ce que ton négoce va recevoir », puis « Envoyer ».
  await page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" }).getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByRole("list", { name: "Tes fournisseurs" })).toBeVisible();

  const cards = page.getByRole("list", { name: "Tes fournisseurs" }).getByRole("listitem");
  for (const name of ["Tuilerie de l'Ouest", "Négoce Breizh", "Matériaux Atlantique"]) {
    const card = cards.filter({ hasText: name });
    await card.getByRole("button", { name: "Simuler sa réponse (démo)" }).click();
    await expect(card.getByText("Devis reçu")).toBeVisible();
  }
  // Point 7 (28 octobre 2026) : plus de lecture IA ; les devis s'ouvrent et l'artisan retient un négoce.
  await page.getByRole("button", { name: "Voir les devis reçus" }).click();
  const feuille = page.getByRole("dialog", { name: "Devis reçus" });
  await expect(feuille.getByRole("button", { name: "Ouvrir le devis (PDF)" })).toHaveCount(3);
  await feuille.getByLabel("Devis de Négoce Breizh (démo)").getByRole("button", { name: "Commander" }).click();
  // Greg, 16 novembre 2026 : la date de livraison souhaitée se choisit avant de confirmer.
  await page.getByRole("dialog", { name: "Confirmer la commande" }).getByLabel("Date de livraison souhaitée").fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole("dialog", { name: "Confirmer la commande" }).getByRole("button", { name: "Confirmer la commande" }).click();
  await expect(page.getByRole("status", { name: "Commandé" })).toContainText("Commandé chez Négoce Breizh (démo).");
});

test("quantitatif en cours sur l'accueil (Greg, 6 décembre 2026) : les réponses à la suite font UNE bulle, « Reprendre » rouvre la discussion où elle en était", async ({ page }) => {
  await signUp(page);
  const { makePdf } = await import("../../api/test/support/pdf-fixtures");
  const pdf = Buffer.from(await makePdf(["devis"], [["1", "Couverture en ardoise naturelle 32x22 au crochet", "40 m2", "95,00", "3 800,00"], ["2", "Noue zinc", "6 ml", "50,00", "300,00"], ["3", "Gouttière zinc", "12 ml", "40,00", "480,00"]], "Total HT 4 580,00", "DEVIS"));
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles({ name: "devis.pdf", mimeType: "application/pdf", buffer: pdf });
  const questions = zoneDesQuestions(page);
  await expect(questions).toBeVisible({ timeout: 60_000 });
  // L'en-tête dit « Mobiiz », jamais « Assistant Mobiiz » (coupé sur iPhone).
  await expect(questions.getByText("Assistant Mobiiz")).toHaveCount(0);
  // Deux réponses d'un toucher, à la suite : une seule bulle, deux morceaux qui se rouvrent.
  const boutons = boutonsDeLaQuestion(page);
  for (let n = 0; n < 2; n++) {
    if (await carteHabitudes(page).isVisible()) await page.getByRole("button", { name: "Oui, c'est bon", exact: true }).click();
    await expect(boutons).toBeVisible({ timeout: 15_000 });
    const avant = await boutons.getAttribute("aria-label");
    await boutons.getByRole("button").first().click();
    await expect.poll(async () => ((await boutons.count()) === 0 ? null : await boutons.getAttribute("aria-label"))).not.toBe(avant);
  }
  // Une phrase de Mobiiz entre deux réponses (« Je vais calculer tes feuilles de zinc… ») les range dans deux bulles.
  const bulle = questions.locator("[data-reponses]");
  await expect(bulle.getByRole("button", { name: /^Modifier ma réponse/ })).toHaveCount(2);
  // Check UX, point 11 (Greg, 8 décembre 2026) : chaque réponse rappelle sa question (en petit, finie par « ? »), et la
  // réponse n'est plus le bouton : un petit « Modifier » à côté.
  await expect(bulle.getByText(/\?$/)).toHaveCount(2);
  await expect(bulle.first().getByRole("button", { name: /^Modifier ma réponse/ }).first()).toHaveText("Modifier");
  // Le brouillon part au serveur ; l'artisan revient à l'accueil.
  await page.waitForTimeout(1_000);
  await page.goto("/");
  // « Reprendre : … · à l'instant · N questions restantes » (Greg, 24 décembre 2026), téléphone et ordinateur.
  const carte = page.getByRole("link", { name: /^Reprendre : Réfection ardoise 32×22/ });
  await expect(carte).toBeVisible({ timeout: 15_000 });
  await expect(carte).toContainText(/(?:à l'instant|il y a \d+ min) · \d+ questions? restantes?/);
  await carte.click();
  await expect(questions).toBeVisible({ timeout: 30_000 });
  await expect(questions.getByRole("button", { name: /^Modifier ma réponse/ })).toHaveCount(2);
});

/**
 * RÈGLE DES RETOURS (Greg, 8 décembre 2026 : « partir de l'accueil vers « photo », revenir, et ne pas retomber au bon
 * endroit ») : la feuille se ferme d'abord, puis « Retour » ramène à l'accueil (avant : à l'écran « Nouveau quantitatif »).
 */
test("accueil → « Photo de ton toit, de ton devis ou de tes notes » → fermer la feuille → Retour : de nouveau sur l'accueil", async ({ page }) => {
  await signUp(page);
  await page.goto("/");
  // Sur téléphone, l'accueil allégé n'a plus le lien « Photo » (Greg, 11 décembre 2026) : on part du « + », même règle.
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Créer" }).click();
    const creer = page.getByRole("dialog", { name: "Créer" });
    await expect(creer).toBeVisible();
    await page.waitForTimeout(300);
    await page.goBack();
    await expect(creer).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
    return;
  }
  await page.getByRole("link", { name: "Photo de ton toit, de ton devis ou de tes notes" }).click();
  await expect(page).toHaveURL(/entree=photo/);
  await page.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByRole("button", { name: "Fermer", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Fermer l'assistant" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("region", { name: "Nouveau quantitatif" })).toBeVisible();
});

/**
 * Check UX du 8 décembre 2026 (bugs évidents) : 1) « + » puis « Enregistrer » tout de suite garde la quantité (avant : la
 * fiche se fermait avant la seconde d'attente et la quantité était perdue) ; 2) une feuille ouverte se ferme d'abord au
 * retour du navigateur ; 3) la flèche des questions ramène à l'écran d'où l'on vient (avant : toujours « Quantitatifs »).
 */
test("check UX : « + » puis « Enregistrer » tout de suite garde la quantité", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Morel", "Mme Morel", "3 impasse des Lilas, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-client-couvreur.pdf"));
  await passQuestions(page);
  await confirmDoubts(page);
  await closeOpenLine(page);
  const tuile = "Tuile romane canal rouge 12,5 u/m²";
  await page.getByRole("button", { name: `Modifier : ${tuile}` }).click();
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : la quantité se tape, UN « Enregistrer » enregistre tout.
  const chiffre = page.getByLabel(`Quantité : ${tuile}`);
  const avant = Number((await chiffre.inputValue()).replace(/\s/g, "").replace(",", "."));
  await chiffre.fill(String(avant + 1));
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await settle(page);
  await page.reload();
  await openList(page);
  await page.getByRole("button", { name: new RegExp(`^Modifier : ${tuile.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
  await expect(page.getByLabel(`Quantité : ${tuile}`)).toHaveValue(String(avant + 1));
});

test("check UX : la feuille « Ajouter » se ferme d'abord au retour du navigateur, puis on revient à l'accueil", async ({ page }) => {
  await signUp(page);
  await page.goto("/");
  // Sur téléphone, l'accueil allégé n'a plus le lien « Photo » (Greg, 11 décembre 2026) : on part du « + », même règle.
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: "Créer" }).click();
    const creer = page.getByRole("dialog", { name: "Créer" });
    await expect(creer).toBeVisible();
    await page.waitForTimeout(300);
    await page.goBack();
    await expect(creer).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
    return;
  }
  await page.getByRole("link", { name: "Photo de ton toit, de ton devis ou de tes notes" }).click();
  const fermer = page.getByRole("button", { name: "Fermer", exact: true });
  await expect(fermer).toBeVisible();
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(fermer).toHaveCount(0);
  await expect(page).toHaveURL(/entree=photo/);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("« Ce que reçoit le fournisseur » tient dans la largeur du téléphone (Greg, 12 décembre 2026, iPhone : il glissait de côté)", async ({ page }) => {
  // Captures 5 et 6 de Greg : la fenêtre (titre, onglets, PDF, bouton jaune) dépassait l'écran d'environ 5 % et glissait de
  // gauche à droite. Vérifié sur iPhone SE (320 et 375), iPhone 15 (393) et Android (412) : aucune largeur au-delà de l'écran,
  // sur l'onglet e-mail comme sur le PDF.
  await signUp(page);
  await createProject(page, "Toiture Kerjean", "M. Kerjean", "5 rue du Port, Douarnenez");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await passQuestions(page);
  await openList(page);
  const sortie = process.env.CAPTURES_SORTIE;
  for (const [nom, largeur, hauteur] of [["iphone-se", 375, 667], ["iphone-se-1", 320, 568], ["iphone-15", 393, 852], ["android", 412, 915]] as const) {
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.getByRole("group", { name: "Envoyer la liste" }).getByRole("button", { name: "Aperçu" }).click();
    const apercu = page.getByRole("dialog", { name: "Ce que reçoit le fournisseur" });
    for (const onglet of ["L'e-mail", "Le PDF"]) {
      await apercu.getByRole("tab", { name: onglet }).click();
      if (onglet === "Le PDF") await expect(apercu.getByRole("img").first()).toBeVisible({ timeout: 15_000 });
      const mesures = await page.evaluate(() => {
        const d = document.querySelector("[aria-label='Ce que reçoit le fournisseur'][role='dialog']") as HTMLElement;
        const trop = [...d.querySelectorAll("*")].filter((el) => {
          const r = el.getBoundingClientRect();
          // Le PDF zoomé défile dans son propre cadre : seul ce qui sort de l'écran compte.
          return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1) && !el.closest("[aria-label='Le PDF envoyé au négoce'] [tabindex='0']");
        });
        return { page: document.documentElement.scrollWidth, ecran: window.innerWidth, dialogue: d.getBoundingClientRect().width, trop: trop.map((el) => el.tagName).slice(0, 5) };
      });
      expect(mesures.dialogue, `${nom} ${onglet}`).toBeLessThanOrEqual(mesures.ecran);
      expect(mesures.page, `${nom} ${onglet}`).toBeLessThanOrEqual(mesures.ecran);
      expect(mesures.trop, `${nom} ${onglet}`).toEqual([]);
      if (sortie) await page.screenshot({ path: path.join(sortie, `apercu-${nom}-${onglet === "Le PDF" ? "pdf" : "email"}.png`) });
    }
    await apercu.getByRole("button", { name: "Revenir à mon chantier" }).click();
    await expect(apercu).toHaveCount(0);
  }
});

test("le test réel de Greg (26 décembre 2026) : sa terrasse zinc, les pattes « déjà comptées », jamais « c'est quoi ? », les bandes porte-solin et les bonnes pointes dans la liste", async ({ page }) => {
  test.setTimeout(150_000);
  await quantitatifALaVoix(page, "couverture zinc joint debout longueur 17 m rampant 5 m, les pattes, volige 18x200, les pointes, 6 m de bandes porte-solin zinc, habillage de rive gauche");
  await expect(page.getByText(/^Les pattes de joint debout sont déjà comptées/).first()).toBeVisible();
  const posees = await repondreAuxQuestions(page, async (q) => {
    expect(q).not.toMatch(/c'est quoi/i);
    if (/Commune/.test(q)) {
      await ecrireDansLaDiscussion(page, "Paimpol");
      return true;
    }
    return /en quelle matière/.test(q) ? "Zinc" : null;
  });
  expect(posees.filter((q) => /Habillage de rive : en quelle matière/.test(q))).toHaveLength(1);
  await calculerEtVoirMaListe(page);
  const liste = page.locator("main");
  await expect(liste.getByText("Pointes 50 mm pour voliges 18 mm").first()).toBeVisible();
  await expect(liste.getByText(/bande porte-solin/).first()).toBeVisible();
  await expect(liste.getByText(/^Faîtières/)).toHaveCount(0);
});

test.describe("Z-Greg-1 sur un écran d'iPhone (390 × 844)", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  test("la dictée zinc de Greg (12 décembre 2026) : questions de 8 mots au plus, une carte des habitudes jamais vide, des points à valider qui disent pourquoi", async ({ page }) => {
    test.setTimeout(150_000);
    const DICTEE =
      "couverture zinc joint debout un pan longueur 17 m rampant 5,50 m, solin zinc 4 m, gouttière pendante zinc dév. 25 sur bandeau 13 m avec crochets tous les 50 cm, 1 descente zinc 3 m avec jambon sans coude, sortie de toit zinc Ø 125 que je façonne, habillage bandeau zinc dév. 25 17 m, rive zinc dév. 25 5,50 m, bande porte-solin zinc 10 m";
    await quantitatifALaVoix(page, DICTEE);
    const sortie = process.env.CAPTURES_SORTIE;
    // Captures pour Greg seulement : le calcul retardé de 3 s, pour voir l'attente (A5).
    if (sortie) await page.route("**/calcul**", async (r) => {
      await new Promise((ok) => setTimeout(ok, 3_000));
      await r.continue();
    });
    let premiere = true;
    const posees = await repondreAuxQuestions(page, async (q) => {
      if (sortie) await page.screenshot({ path: path.join(sortie, `zgreg-question-${q.slice(0, 20).replace(/[^\p{L}\d]+/gu, "-")}.png`) });
      if (sortie && premiere) {
        // B2 : le micro de la discussion, l'onde qui suit la voix au-dessus de la case.
        premiere = false;
        const barre = page.getByRole("dialog", { name: "Questions de Mobiiz" });
        await barre.getByRole("button", { name: "Parler avec Mobiiz" }).click();
        await expect(barre.locator("[data-onde-discussion]")).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(sortie, "zgreg-b2-onde-discussion.png") });
        await barre.getByRole("button", { name: "Arrêter la dictée" }).click();
        await barre.getByRole("textbox").fill("");
      }
      if (/Commune/.test(q)) {
        await ecrireDansLaDiscussion(page, "Lannion");
        return true;
      }
      return null;
    });
    if (sortie && (await page.getByText("Toutes tes réponses sont là : je calcule.").isVisible())) await page.screenshot({ path: path.join(sortie, "zgreg-a5-attente.png") });
    // 8 mots au plus, jamais la question du pliage (il a dit façonner sa sortie), jamais deux sujets.
    for (const q of posees) expect(q.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length, q).toBeLessThanOrEqual(8);
    expect(posees.join(" | ")).not.toMatch(/pièces pliées|plies toi-même/);
    // Greg, 12 décembre 2026 : l'écartement des crochets, dit « tous les 50 cm », n'est jamais redemandé ; ni la teinte du zinc.
    expect(posees.join(" | ")).not.toMatch(/Espacement|Teinte/i);
    await calculerEtVoirMaListe(page);
    const liste = page.getByRole("region", { name: "Liste des fournitures" });
    await expect(liste).toBeVisible({ timeout: 60_000 });
    // D1 (Greg, 12 décembre 2026 : « la liste ne descend plus ») : la page n'est plus figée derrière une discussion fermée, et
    // elle défile jusqu'au bas de la liste.
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
    await page.mouse.wheel(0, 4000);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    // D2, D3 : ni bandeau jaune, ni grande carte du groupé, ni bouton « ? » ; « N fournitures » en tête.
    await expect(page.getByText("tu compares et tu choisis")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Aide/ })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /^\d+ fournitures?$/ })).toBeVisible();
    await expect(liste.getByText(/à façonner/i)).toHaveCount(0);
    await expect(liste.getByText(/^Feuilles zinc/).first()).toBeVisible();
    // Thème sombre (Greg, captures du 12 décembre 2026 : les noms des fournitures noirs sur fond noir) : le nom d'une ligne
    // est écrit clair. Cause : l'effet d'appui `active:bg-surface` passait pour une surface claire et remettait l'encre noire.
    const couleurDuNom = await liste.getByRole("button", { name: /^Modifier : / }).first().locator("span span").first().evaluate((e) => getComputedStyle(e).color);
    expect(couleurDuNom).toBe("rgb(251, 248, 243)");
    // Un point à valider dit toujours pourquoi, et « Préciser » ouvre sa correction.
    const bloc = page.getByRole("region", { name: "À valider avant l'envoi" });
    if (await bloc.isVisible()) {
      for (const point of await bloc.getByRole("listitem").all()) await expect(point.getByRole("button", { name: /^À préciser, ouvrir : / })).toBeVisible();
    }
    if (sortie) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(sortie, "zgreg-liste.png"), fullPage: true });
      await page.screenshot({ path: path.join(sortie, "zgreg-d2-haut-de-liste.png") });
      // D5 : la fiche d'une ligne, « Calcul proposé » sans valeur obscure à droite.
      await liste.getByRole("button", { name: /^Modifier la ligne : Gouttière/ }).first().click();
      await expect(page.getByRole("region", { name: /^Calcul proposé/ }).first()).toBeVisible();
      await page.screenshot({ path: path.join(sortie, "zgreg-d5-fiche-ligne.png") });
      await page.keyboard.press("Escape");
      if (await bloc.isVisible()) {
        await bloc.scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(sortie, "zgreg-d6-a-valider.png") });
      }
    }
  });
});

/**
 * LA LISTE COMME UNE LISTE DE COURSES (Greg, 12 décembre 2026) : « + Ajouter un article » (une case, on tape ou on dicte),
 * glisser à gauche puis « Annuler », − / + et le nombre tapé, toucher le nom ; une seule confirmation, « Tout effacer » ; la
 * phrase « Vérifie ta liste… avant l'envoi. » une seule fois. Captures dans `LISTE_CAPTURES`.
 */
test("la liste comme une liste de courses : ajouter, glisser et annuler, − / +, tout effacer avec confirmation", async ({ page }, info) => {
  // Long parcours (ajouter, glisser, annuler, − / +, tout effacer) : plus de 30 s quand toute la suite tourne, et il a
  // dépassé les 90 s de `test.slow()` sur ordinateur (audit du 18/12) : 3 minutes, comme les autres longs parcours.
  test.setTimeout(180_000);
  const dossier = process.env.LISTE_CAPTURES;
  const cliche = async (nom: string) => {
    if (!dossier) return;
    fs.mkdirSync(dossier, { recursive: true });
    await page.screenshot({ path: path.join(dossier, `${info.project.name}-${nom}.png`) });
  };
  await continuerQuandLesSuggestionsSOuvrent(page);
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(page.getByText("Vérifie ta liste, tirée de ton devis, avant l'envoi.")).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await cliche("1-liste");

  // + Ajouter un article (Greg, 13 décembre 2026) : Article, Quantité, l'unité en boutons, « Enregistrer ». Sans quantité, la
  // case passe en rouge « Indique la quantité » et rien ne s'enregistre.
  await page.getByRole("button", { name: "Ajouter un article" }).click();
  await page.getByRole("textbox", { name: "Article", exact: true }).fill("Crochets de gouttière");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Indique la quantité")).toBeVisible();
  await page.getByRole("textbox", { name: "Quantité", exact: true }).fill("2");
  await page.getByRole("radio", { name: "boîtes" }).click();
  await cliche("2-ajouter");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(list).toBeVisible({ timeout: 30_000 });
  await expect(list.getByRole("listitem").filter({ hasText: "Crochets de gouttière" }).first()).toBeVisible();
  // Un article ajouté à la main part tel qu'écrit, sans jamais demander à quoi il sert, pièces d'office.
  await page.getByRole("button", { name: "Ajouter un article" }).click();
  await page.getByRole("textbox", { name: "Article", exact: true }).fill("Pattes inox");
  await page.getByRole("textbox", { name: "Quantité", exact: true }).fill("10");
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(list.getByRole("listitem").filter({ hasText: "Pattes inox" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/servent à quoi/)).toHaveCount(0);

  // Glisser à gauche : la ligne part, « Annuler » la remet.
  const ligne = list.getByRole("listitem").filter({ hasText: /^Gouttière .*zinc/ }).first();
  await ligne.scrollIntoViewIfNeeded();
  if (info.project.name === "telephone") {
    const boite = (await ligne.boundingBox())!;
    await page.mouse.move(boite.x + boite.width - 30, boite.y + boite.height / 2);
    await page.mouse.down();
    await page.mouse.move(boite.x + boite.width - 100, boite.y + boite.height / 2, { steps: 4 });
    await page.mouse.move(boite.x + 20, boite.y + boite.height / 2, { steps: 6 });
    await page.mouse.up();
  } else {
    // Sur ordinateur, le crayon ouvre la ligne et « Retirer de la liste » la retire (même « Annuler »).
    await ligne.getByRole("button", { name: /^Modifier la ligne : / }).click();
    await ligne.getByRole("button", { name: "Retirer de la liste" }).click();
  }
  const retiree = page.getByRole("status").filter({ hasText: "Ligne retirée" });
  await expect(retiree).toBeVisible();
  await cliche("3-retiree-annuler");
  await retiree.getByRole("button", { name: /Annuler/ }).click();
  await expect(list.getByRole("listitem").filter({ hasText: /^Gouttière .*zinc/ }).first()).toBeVisible();

  // − / + au pas du conditionnement, ou le nombre tapé.
  const crayon = list.getByRole("button", { name: /^Modifier la ligne : Gouttière .*zinc/ }).first();
  const nom = (await crayon.getAttribute("aria-label"))!.replace(/^Modifier la ligne : /, "");
  await crayon.click();
  const feuille = page.getByRole("group", { name: `Ligne ouverte : ${nom}` });
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026) : le nombre se tape, UN « Enregistrer ».
  const nombre = feuille.getByLabel(`Quantité : ${nom}`);
  const avant = Number((await nombre.inputValue()).replace(",", "."));
  await nombre.fill(String(avant + 1));
  await cliche("4-plus-moins");
  await feuille.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(list.getByRole("listitem").filter({ hasText: /^Gouttière .*zinc/ }).first()).toContainText(String(avant + 1));
  await page.getByRole("button", { name: new RegExp(`^Fermer la fiche : `) }).first().click({ timeout: 3_000 }).catch(() => undefined);
  await closeOpenLine(page);

  // « Tout effacer » : la seule confirmation ; « Garder ma liste » ne touche à rien.
  await page.getByRole("button", { name: "Tout effacer", exact: true }).click();
  const confirmer = page.getByRole("alertdialog", { name: "Tout effacer" });
  await expect(confirmer).toBeVisible();
  await confirmer.scrollIntoViewIfNeeded();
  await cliche("5-tout-effacer");
  await confirmer.getByRole("button", { name: "Garder ma liste" }).click();
  await expect(confirmer).toHaveCount(0);
  await expect(list.getByRole("listitem").first()).toBeVisible();
  // L'iPhone (même rendu, autre taille d'écran) pour la planche.
  if (dossier && info.project.name === "telephone") {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(dossier, "iphone-1-liste.png") });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.screenshot({ path: path.join(dossier, "iphone-6-bas-de-liste.png") });
  }
});

test("SAFARI IPHONE (Greg, 13 décembre 2026) : la carte « Suggestions » tient dans la zone visible, défile, et « Continuer » se touche, même quand Safari garde un décalage faussé", async ({ page }) => {
  // Zone visible d'un iPhone avec les barres de Safari (390 × 664), et le décalage que Safari garde parfois après la dictée.
  await page.setViewportSize({ width: 390, height: 664 });
  await page.addInitScript(() => {
    const vrai = window.visualViewport!;
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: new Proxy(vrai, { get: (t, k) => (k === "offsetTop" ? 350 : k === "height" ? window.innerHeight : typeof Reflect.get(t, k) === "function" ? (Reflect.get(t, k) as (...a: unknown[]) => unknown).bind(t) : Reflect.get(t, k)) }),
    });
  });
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
  await repondreAuxQuestions(page, () => null, true);
  const carte = carteSuggestions(page);
  await expect(carte).toBeVisible();
  const zone = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  const boite = (await zone.boundingBox())!;
  expect(boite.y).toBeLessThanOrEqual(1);
  expect(boite.y + boite.height).toBeLessThanOrEqual(664 + 1);
  const continuer = carte.getByRole("button", { name: "Continuer", exact: true });
  await continuer.scrollIntoViewIfNeeded();
  await expect(continuer).toBeInViewport();
  await page.screenshot({ path: "test-results/safari-suggestions.png" });
  // L'ancien texte n'existe plus.
  await expect(page.getByText("Réponds aux questions, puis « Calculer ma liste »")).toHaveCount(0);
});

// UNE SEULE RÉPONSE VAUT POUR TOUT LE CHANTIER (Greg, 14 décembre 2026) : zinc ET ardoise, « Je ne sais pas » compris.
test("le rampant se demande une seule fois pour tout le chantier, même après « Je ne sais pas »", async ({ page }) => {
  await signUp(page);
  await createProject(page, "Toiture Kervella", "M. Kervella", "2 rue du Port, Lorient");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-questions-comptoir.pdf"));
  await expect(zoneDesQuestions(page)).toBeVisible({ timeout: 60_000 });
  const posees = await repondreAuxQuestions(page, (q) => (/rampant|bacs/i.test(q) ? "Je ne sais pas" : /ardoise/i.test(q) && !/crochet/i.test(q) ? "Espagne 1er choix" : /façonn/i.test(q) ? /Je commande façonné/ : null));
  expect(posees.filter((q) => /rampant|bacs/i.test(q))).toHaveLength(1);
});

test.describe("format Safari iPhone", () => {
  test.use({ viewport: devices["iPhone 13"].viewport, userAgent: devices["iPhone 13"].userAgent, isMobile: true, hasTouch: true });
  test("JAMAIS PERDU AU MILIEU (Greg, 14 décembre 2026, iPhone) : les suggestions ne font pas bouger la page ; après « Continuer », puis après l'assistant, le haut de la liste revient", async ({ page }) => {
    await signUp(page);
    await page.goto("/chantiers/nouveau?mode=assistant");
    await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
    await repondreAuxQuestions(page, () => null, true);
    const carte = carteSuggestions(page);
    await expect(carte).toBeVisible();
    const y = () => page.evaluate(() => Math.round(window.scrollY));
    // Ce que fait Safari : la page derrière la fenêtre défile (clavier, glissé au bout des cases).
    await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
    for (const n of [/^Naissances \(une par descente\)/, /^Talons \(fonds\) de gouttière/]) await carte.getByRole("checkbox", { name: n }).first().tap();
    await carte.getByRole("button", { name: "Continuer" }).tap();
    await repondreAuxQuestions(page, () => null, true).catch(() => null);
    const liste = page.getByRole("region", { name: "Liste des fournitures" });
    await expect(liste).toBeVisible({ timeout: 60_000 });
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(1500);
    await expect.poll(y, { timeout: 5_000 }).toBe(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await expect(liste.getByRole("button", { name: /^Modifier la ligne : / }).first()).toBeInViewport();
    // Après l'assistant de la liste (une phrase qui recalcule) : de nouveau le haut.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    expect(await y()).toBeGreaterThan(300);
    await page.getByRole("button", { name: "Modifier ma liste avec Mobiiz" }).tap();
    await page.getByRole("button", { name: "Écrire", exact: true }).tap();
    await page.getByRole("button", { name: "Fermer l'assistant" }).tap();
    await expect.poll(y, { timeout: 5_000 }).toBe(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();

    // VOIR LE CALCUL (Greg, 14 décembre 2026) : une flèche discrète sous chaque ligne calculée, fermée par défaut ; elle
    // déroule la formule en clair, jusqu'au total de la ligne.
    const fleche = liste.getByRole("button", { name: /^Voir le calcul : Ardoises/ }).first();
    await expect(fleche).toHaveAttribute("aria-expanded", "false");
    await fleche.tap();
    const detail = liste.locator("[data-voir-le-calcul]").first();
    await expect(detail).toContainText(/m² × .* = [\d  ]+ /);
    await detail.locator("xpath=../..").screenshot({ path: test.info().outputPath("voir-le-calcul.png") });

    // LISIBILITÉ (Greg, 14 décembre 2026 : « Ta liste est prête. » noir sur noir) : chaque texte visible du quantitatif,
    // en sombre puis en clair, au contraste AA (4,5 ; 3 pour un grand texte).
    for (const theme of ["sombre", "clair"] as const) {
      await page.evaluate((t) => localStorage.setItem("mobiiz-theme", t), theme);
      await page.reload();
      await expect(liste).toBeVisible({ timeout: 30_000 });
      await liste.getByRole("button", { name: /^Voir le calcul : Ardoises/ }).first().tap();
      // La sonde : un fond clair posé seulement sur ordinateur, comme la carte du suivi (« Ta liste est prête. »).
      await page.evaluate(() => {
        const p = document.createElement("p");
        p.className = "flex flex-col lg:rounded-xl lg:bg-surface lg:p-4";
        p.textContent = "Ta liste est prête (sonde).";
        document.querySelector("main")!.prepend(p);
      });
      const fautes = await page.evaluate(() => {
        const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        const rgb = (c: string) => {
          toile.clearRect(0, 0, 1, 1);
          toile.fillStyle = c;
          toile.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = toile.getImageData(0, 0, 1, 1).data;
          return [r!, g!, b!, a! / 255];
        };
        const lum = (c: number[]) => [0, 1, 2].reduce((s, i) => { const x = c[i]! / 255; return s + [0.2126, 0.7152, 0.0722][i]! * (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); }, 0);
        const fond = (el: Element | null): number[] => {
          for (let e = el; e; e = e.parentElement) {
            const c = rgb(getComputedStyle(e).backgroundColor);
            if (c[3]! > 0.9) return c;
          }
          return rgb(getComputedStyle(document.body).backgroundColor);
        };
        const out: string[] = [];
        for (const el of document.querySelectorAll("main *")) {
          const texte = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("").trim();
          if (!texte) continue;
          const st = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (st.visibility === "hidden" || st.opacity === "0" || r.width < 2 || r.height < 2 || el.closest("[aria-hidden='true'], .sr-only, [disabled]")) continue;
          const t = rgb(st.color);
          const f = fond(el);
          const m = [0, 1, 2].map((i) => t[i]! * t[3]! + f[i]! * (1 - t[3]!));
          const [a, b] = [lum(m), lum(f)].sort((x, y) => y - x);
          const ratio = (a! + 0.05) / (b! + 0.05);
          const grand = parseFloat(st.fontSize) >= 24 || (parseFloat(st.fontSize) >= 18.66 && Number(st.fontWeight) >= 700);
          if (ratio < (grand ? 3 : 4.5)) out.push(`${texte.slice(0, 40)} (${ratio.toFixed(2)})`);
        }
        return out;
      });
      expect(fautes, `textes illisibles en ${theme}`).toEqual([]);
    }
  });
});

// Test réel de Greg sur iPhone (Safari, 19 décembre 2026), dictée d'un chantier : trois défauts. Au format iPhone ; étiquetés
// @safari, ils tournent aussi sur le vrai moteur de Safari (WebKit) dans la vérification GitHub.
test.describe("iPhone : « Autre », cases des suggestions, fenêtre de toit (Greg, 19 décembre 2026)", () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  test("« Autre » puis « 120 » répond à la surface, la question suivante arrive", { tag: "@safari" }, async ({ page }) => {
    test.setTimeout(180_000);
    await quantitatifALaVoix(page, "Couverture ardoise 32x22 à Paimpol et 12 m de gouttière zinc");
    let surface = 0;
    let autre = false;
    const posees = await repondreAuxQuestions(page, async (q, boutons) => {
      if (!/^Surface/i.test(q)) return null;
      surface++;
      const bouton = boutons.getByRole("button", { name: "Autre", exact: true });
      if ((await bouton.count()) > 0) {
        autre = true;
        await bouton.click();
      }
      await ecrireDansLaDiscussion(page, "120");
      return true;
    });
    expect(posees.some((q) => /^Surface/i.test(q))).toBe(true);
    expect(autre).toBe(true);
    // Une seule fois : la valeur tapée après « Autre » a répondu.
    expect(surface).toBe(1);
    await calculerEtVoirMaListe(page);
    const liste = page.getByRole("region", { name: "Liste des fournitures" });
    await expect(liste.getByText(/^Ardoises naturelles .*32×22/).first()).toBeVisible({ timeout: 60_000 });
  });

  test("« Autre » puis un changement de sujet : compris, jamais « Écris un nombre » (Greg, 20 décembre 2026)", { tag: "@safari" }, async ({ page }) => {
    test.setTimeout(180_000);
    await quantitatifALaVoix(page, "Couverture ardoise 32x22 à Paimpol et 12 m de gouttière zinc");
    let surface = 0;
    await repondreAuxQuestions(page, async (q, boutons) => {
      if (!/^Surface/i.test(q)) return null;
      surface++;
      if (surface === 1) {
        const bouton = boutons.getByRole("button", { name: "Autre", exact: true });
        if ((await bouton.count()) > 0) await bouton.click();
        await ecrireDansLaDiscussion(page, "Attends, on va plutôt parler de l'entourage de cheminée");
        await expect(page.getByText("Écris un nombre, par exemple 120.")).toHaveCount(0);
        await expect(page.getByText(/^Je n'ai pas compris/)).toHaveCount(0);
        return true;
      }
      await ecrireDansLaDiscussion(page, "2 pans de 8 m par 6 m");
      return true;
    });
    expect(surface).toBeGreaterThanOrEqual(1);
  });

  test("chaque ligne des suggestions se coche au toucher (44 px au moins), et on dit « fenêtre de toit »", { tag: "@safari" }, async ({ page }) => {
    test.setTimeout(180_000);
    await quantitatifALaVoix(page, "60 m² d'ardoise 32x22 à Paimpol avec un velux MK04 et 10 m de gouttière zinc");
    await repondreAuxQuestions(page, () => null, true);
    const carte = carteSuggestions(page);
    await expect(carte).toBeVisible({ timeout: 30_000 });
    const cases = carte.getByRole("checkbox");
    const n = await cases.count();
    expect(n).toBeGreaterThan(1);
    for (let i = 0; i < n; i++) {
      const c = cases.nth(i);
      await c.scrollIntoViewIfNeeded();
      expect((await c.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(c).not.toBeChecked();
      await c.tap();
      await expect(c).toBeChecked();
      await c.tap();
      await expect(c).not.toBeChecked();
    }
    // Jamais « fenêtre » seule chez un couvreur : « fenêtre de toit ».
    const texte = (await zoneDesQuestions(page).innerText()).replace(/porte-fenêtre/gi, "");
    expect(texte).not.toMatch(/fenêtres?\b(?!\s+de\s+toit)/i);
    expect(texte).toMatch(/fenêtre de toit/i);
  });
});

/**
 * ON VOIT LA LISTE (Greg, 25 décembre 2026, iPhone : « on ne voit qu'une seule fourniture sur 9 ») : au moins 4 fournitures sans
 * faire défiler, aucun bouton flottant, le micro dans la rangée du bas, un seul avertissement qui ne revient pas une fois
 * fermé, plus de « Étape 1 sur 4 », et la dernière ligne jamais sous la rangée du bas.
 */
test("ON VOIT LA LISTE : 4 fournitures au moins à l'écran, rien ne les recouvre, le micro dans la rangée du bas @safari", async ({ page }, info) => {
  test.setTimeout(180_000);
  const ordinateur = info.project.name === "ordinateur";
  await continuerQuandLesSuggestionsSOuvrent(page);
  await signUp(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/).setInputFiles(path.join(__dirname, "fixtures", "devis-ardoise-zinguerie.pdf"));
  await passQuestions(page);
  await openList(page);
  const list = page.getByRole("region", { name: "Liste des fournitures" });
  const barre = list.getByRole("group", { name: "Envoyer la liste" });
  // Les points réglés d'un toucher, comme Greg : la liste est prête.
  await confirmDoubts(page);
  const rangee = barre.getByRole("button");
  await expect(rangee).toHaveCount(3);
  expect(await rangee.evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")))).toEqual(["Modifier ma liste avec Mobiiz", "Demander les prix à mes négoces", "Aperçu"]);
  const tailles = ordinateur ? [{ width: 1280, height: 800 }] : [{ width: 390, height: 664 }, { width: 393, height: 852 }, { width: 412, height: 839 }, { width: 320, height: 568 }];
  for (const t of tailles) {
    await page.setViewportSize(t);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const boites = await rangee.evaluateAll((b) => b.map((x) => x.getBoundingClientRect()).map((x) => ({ haut: x.top, bas: x.bottom, large: x.width })));
    expect(Math.max(...boites.map((b) => b.haut)) - Math.min(...boites.map((b) => b.haut)), `une seule rangée en ${t.width}`).toBeLessThan(12);
    expect(boites[1]!.large).toBeGreaterThan(Math.max(boites[0]!.large, boites[2]!.large));
    // Une fourniture est vue quand son nom et sa quantité sont entiers au-dessus de la rangée du bas.
    const vues = await list.evaluate((l) => {
      const limite = l.querySelector('[aria-label="Envoyer la liste"]')!.getBoundingClientRect().top;
      return [...l.querySelectorAll('li[id^="ligne-"]')].filter((x) => (x.querySelector("button") ?? x).getBoundingClientRect().bottom <= limite + 1).length;
    });
    console.log(`fournitures vues en ${t.width}×${t.height} : ${vues}`);
    if (process.env.LISTE_CAPTURES) await page.screenshot({ path: path.join(process.env.LISTE_CAPTURES, `apres-${info.project.name}-${t.width}x${t.height}.png`) });
    if (t.height > 600) expect(vues, `fournitures vues en ${t.width}×${t.height}`).toBeGreaterThanOrEqual(4);
    // Rien ne recouvre une ligne : amenée à l'écran, chaque ligne se touche en son milieu.
    const cachees = await list.evaluate(async (l) => {
      const rates: string[] = [];
      for (const x of l.querySelectorAll<HTMLElement>('li[id^="ligne-"]')) {
        x.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
        await new Promise((ok) => requestAnimationFrame(() => ok(null)));
        for (const b of x.querySelectorAll("button")) {
          const r = b.getBoundingClientRect();
          const la = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!la || !x.contains(la)) rates.push(b.getAttribute("aria-label") ?? b.textContent ?? "?");
        }
      }
      return rates;
    });
    expect(cachees).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize(tailles[0]!);
  if (!ordinateur) await expect(page.getByText(/^Étape \d sur \d/)).toHaveCount(0);
  await expect(page.getByText(/Mobiiz peut se tromper/)).toHaveCount(0);
  await expect(page.getByRole("note")).toHaveCount(1);
  await page.getByRole("button", { name: "Fermer la note" }).click();
  await expect(page.getByRole("note")).toHaveCount(0);
  await page.reload();
  await expect(list).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("note")).toHaveCount(0);
  // ÉCRIRE OU PARLER, IL CHOISIT (Greg, 26 décembre 2026) : rien ne s'écoute avant ; « Écrire » met le curseur dans la case.
  await barre.getByRole("button", { name: "Modifier ma liste avec Mobiiz" }).click();
  const choix = page.getByRole("dialog", { name: "Modifier ma liste" });
  await expect(choix.getByRole("button")).toHaveCount(3);
  await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("choix-ecrire-parler.png") });
  await page.keyboard.press("Escape");
  await expect(choix).toHaveCount(0);
  await barre.getByRole("button", { name: "Modifier ma liste avec Mobiiz" }).click();
  await choix.getByRole("button", { name: "Écrire" }).click();
  const ecrit = page.getByRole("dialog", { name: "Assistant Mobiiz" });
  await expect(ecrit.getByRole("textbox")).toBeFocused();
  await ecrit.getByRole("button", { name: "Fermer l'assistant" }).click();
  await barre.getByRole("button", { name: "Modifier ma liste avec Mobiiz" }).click();
  await choix.getByRole("button", { name: "Parler avec Mobiiz" }).click();
  await expect(page.getByRole("dialog", { name: /Conversation avec Mobiiz|Assistant Mobiiz/ }).first()).toBeVisible({ timeout: 15_000 });
});
