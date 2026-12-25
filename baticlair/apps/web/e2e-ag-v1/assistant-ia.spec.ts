import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "../e2e/confirmer-email";
import { fermerLaFeuilleDInstallation } from "./installation";

/**
 * L'ASSISTANT CONNECTÉ À L'IA (Greg, 12 novembre 2026, capture de l'assistant : « Ici, je veux une IA connectée. Quand
 * je parle ça doit retranscrire et convertir en quantitatif, l'IA doit poser des questions si besoin »). La phrase dictée
 * de la capture, sans ponctuation, sortait en UNE ligne. Avec `ASSISTANT_IA=on` : deux articles, la question du comptoir
 * avec ses boutons, la réponse qui complète l'article ; rien dans la liste sans « Ajouter ». Le modèle est joué par son
 * double (`AI_PROVIDER=fake`) : aucun appel payant.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const DICTEE = "J'aurais besoin de 52 m² d'ardoise 32 22 premier choix d'Espagne j'ai besoin d'une gouttière de 25 gouttières à braise";

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await fermerLaFeuilleDInstallation(page);
});

async function inscrire(page: Page) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  const email = `artisan-${unique()}@example.fr`;
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await confirmerEmail(page, email);
}

/**
 * La conversation est prête : le bonjour est affiché et le guide de première visite, qui s'ouvre par-dessus un instant après
 * l'arrivée, est refermé. Sans cette attente, une saisie faite AVANT l'ouverture du guide pouvait être perdue (chaîne du
 * 12 novembre 2026, iPhone SE : « Envoyer le message » resté grisé).
 */
async function pret(page: Page) {
  const chat = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await expect(chat.getByText(/Donne-moi ce que tu as/)).toBeVisible();
  // Une action déclenche la fermeture du guide (gestionnaire plus haut), puis on vérifie qu'il n'est plus là.
  await chat.getByText(/Donne-moi ce que tu as/).click();
  await page.waitForTimeout(800);
  await chat.getByText(/Donne-moi ce que tu as/).click();
  await expect(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).toHaveCount(0);
}

test("la phrase dictée de la capture : une surface à calculer, elle passe par le moteur comme un devis (jamais « 52 m² » recopiés)", async ({ page }) => {
  await inscrire(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  const chat = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await pret(page);
  await chat.getByRole("textbox", { name: "Ton message" }).fill(DICTEE);
  await chat.getByRole("button", { name: "Envoyer le message" }).click();
  // RÈGLE CHANGÉE (Greg, 28 novembre 2026, test réel sur iPhone) : « on n'envoie JAMAIS des m² à un fournisseur ». Avant :
  // la carte « Mobiiz propose · 2 articles » recopiait « 52 m² ». Maintenant : le quantitatif s'ouvre sur les questions du
  // moteur (comme un devis), puis le calcul, les suggestions et la liste.
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Les questions" })).toBeVisible({ timeout: 60_000 });
  // Passe du 24 décembre 2026 : la discussion, la fiche et la liste en cours se voient maintenant pendant les questions ;
  // la phrase de l'artisan (avec ses « 52 m² ») s'y relit, et une ligne encore en m² y est dite « à donner en pièces ».
  // Ce qui reste interdit : l'ancienne carte qui recopiait la phrase en articles.
  await expect(page.getByText(/Mobiiz propose/)).toHaveCount(0);
});

test("une photo de toit (Greg, 21 décembre 2026 ; avant, le 7 décembre : rien) : ce qui se voit, à cocher, la surface demandée, puis les questions du moteur", async ({ page }) => {
  await inscrire(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  const chat = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await pret(page);
  // Le double de test voit une couverture d'ardoise, 2 fenêtres de toit, 4 chatières et un faîtage terre cuite ; il donne
  // aussi 80 m², qui ne doit jamais passer (une photo ne mesure rien).
  await page.getByLabel("Choisir une photo").setInputFiles(path.join(__dirname, "fixtures", "toiture.jpg"));
  await expect(chat.getByText(/^Sur ta photo, je vois/)).toBeVisible();
  const vu = chat.getByRole("region", { name: "Vu sur ta photo" });
  for (const t of ["Couverture ardoise naturelle", "Fenêtres de toit", "Chatières", "Faîtage terre cuite"]) await expect(vu.getByText(t, { exact: true })).toBeVisible();
  await expect(vu.getByLabel("Nombre : Fenêtres de toit")).toHaveText("2");
  await expect(vu.getByRole("list")).not.toContainText("80");
  // Une fenêtre de plus que ce que la photo montre ; la question de ce qui ne se voit pas ; la surface, dite.
  await vu.getByRole("button", { name: "Une de plus : Fenêtres de toit" }).click();
  await expect(vu.getByLabel("Nombre : Fenêtres de toit")).toHaveText("3");
  const suite = vu.getByRole("button", { name: "C'est bon, on continue" });
  await expect(suite).toBeDisabled();
  await vu.getByRole("group", { name: "Je ne vois qu'un pan : tu refais aussi l'arrière ?" }).getByRole("button", { name: "Les deux pans" }).click();
  await vu.getByRole("group", { name: "Surface du toit à refaire ?" }).getByRole("button", { name: "Autre" }).click();
  await vu.getByLabel("Surface du toit, en m²").fill("12 par 7");
  await suite.click();
  // La phrase part au moteur, qui ouvre le quantitatif et pose ses questions.
  await expect(chat.getByText(/^84 m² de couverture ardoise naturelle, 3 fenêtres de toit, 4 chatières, faîtage terre cuite, les deux pans$/)).toBeVisible();
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 60_000 });
});

test("une photo d'une liste écrite : l'assistant la reconnaît et propose la lecture du document, comme avant", async ({ page }) => {
  await inscrire(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  await pret(page);
  await page.getByLabel("Choisir une photo").setInputFiles(path.join(__dirname, "fixtures", "liste-papier.jpg"));
  // La confirmation habituelle avant l'analyse d'une liste (son coût est dit avant) ; rien n'est recopié par l'assistant.
  await expect(page.getByRole("dialog", { name: "Nouveau quantitatif" }).getByRole("region", { name: "J'ai compris" })).toHaveCount(0);
  await expect(page.getByRole("alertdialog", { name: "Analyser ce document ?" })).toBeVisible();
});

/**
 * « ARDOISE 5 ET FRUITIER » (Greg, 14 novembre 2026) : l'objectif est un quantitatif parfait. Un article flou ou inconnu se
 * demande AVANT d'entrer dans la liste, une question à la fois, avec des choix à toucher ; les étapes du travail se voient
 * en direct et se déplient ; plus de gros boutons en vrac : la barre du bas, son « + » et le micro ; l'écran suit le thème.
 */
test("« Ardoise 5 et fruitier » : une question avant d'ajouter, une à la fois ; les étapes en direct, dépliables ; fond blanc en mode jour", async ({ page }) => {
  await inscrire(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  const chat = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await pret(page);
  // Comme dans Claude ou ChatGPT : aucun gros bouton dans le fil, tout est dans la barre du bas.
  await expect(chat.getByRole("group", { name: "Donne à Mobiiz ce que tu as" })).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Ajouter : photo de ton toit, de ton devis ou de tes notes, ou document" })).toBeVisible();
  // UN SEUL MICRO (Greg, 24 décembre 2026) : le gros micro jaune, plus de micro gris « Dicter » à côté du rond aux ondes.
  await expect(chat.getByRole("button", { name: "Parler avec Mobiiz" })).toHaveCount(1);
  await expect(chat.getByRole("button", { name: "Parler avec Mobiiz" })).toBeVisible();
  await expect(chat.getByRole("button", { name: "Dicter" })).toHaveCount(0);
  await expect(chat.getByText(/Analyses disponibles/)).toHaveCount(0);
  const dossier = process.env.CAPTURES_ASSISTANT;
  if (dossier) await page.screenshot({ path: path.join(dossier, `${test.info().project.name}-1-accueil-nuit.png`) });

  await chat.getByRole("textbox", { name: "Ton message" }).fill("Ardoise 5 et fruitier");
  await chat.getByRole("button", { name: "Envoyer le message" }).click();
  // Rien n'entre dans la liste : la question d'abord, avec ses choix.
  await expect(chat.getByText("Quelle ardoise : format, origine, choix ?")).toBeVisible();
  await expect(chat.getByRole("region", { name: "J'ai compris" })).toHaveCount(0);
  // Les étapes : repliées sur « Terminé », dépliables pour voir ce qui a été fait.
  const etapes = chat.getByRole("button", { name: /Terminé/ });
  await expect(etapes).toBeVisible();
  await etapes.click();
  const detail = chat.getByRole("list", { name: "Ce que Mobiiz a fait" });
  for (const t of ["Réflexion…", "Lecture de ta demande…", "Vérification des quantités…", "Terminé"]) await expect(detail).toContainText(t);
  if (dossier) await page.screenshot({ path: path.join(dossier, `${test.info().project.name}-2-question-etapes-nuit.png`) });

  // Un choix à toucher ; l'ardoise est proposée, et le mot inconnu se demande, avec les mots de l'artisan.
  await chat.getByRole("button", { name: "32×22 Espagne 1er choix", exact: true }).click();
  const compris = chat.getByRole("region", { name: "J'ai compris" });
  await expect(compris).toContainText(/Ardoise naturelle 32\s?×\s?22/);
  await expect(chat.getByText("« fruitier », tu veux dire quoi ?")).toBeVisible();
  await expect(compris).not.toContainText(/fruit/i);

  // MODE JOUR : l'assistant suit le thème de l'app, fond blanc.
  await page.evaluate(() => {
    window.localStorage.setItem("mobiiz-theme", "clair");
    document.documentElement.dataset.theme = "clair";
    window.dispatchEvent(new Event("mobiiz-theme"));
  });
  await expect(chat.getByText("« fruitier », tu veux dire quoi ?")).toBeVisible();
  await expect.poll(() => chat.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 255, 255)");
  if (dossier) await page.screenshot({ path: path.join(dossier, `${test.info().project.name}-3-suite-jour.png`) });
});

/**
 * L'ARTISAN PARLE À MOBIIZ (Greg, 21 décembre 2026, capture iPhone : « Est-ce que tu m'entends… » devenait « Plomberie ·
 * Raccords »). Une réponse, puis le quantitatif ; s'il insiste, recadré, puis « je raccroche ». Jamais une carte d'article.
 */
test("l'artisan parle à Mobiiz : une réponse, jamais un article ; recadré puis « je raccroche » s'il insiste", async ({ page }) => {
  await inscrire(page);
  await page.goto("/chantiers/nouveau?mode=assistant");
  const chat = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await pret(page);
  const envoyer = async (t: string) => {
    await chat.getByRole("textbox", { name: "Ton message" }).fill(t);
    await chat.getByRole("button", { name: "Envoyer le message" }).click();
  };
  await envoyer("Est-ce que tu m'entends et est-ce que tu comprends ce que je te dis");
  await expect(chat.getByText(/Oui, je t'entends et je te comprends\. On fait quel quantitatif aujourd'hui/)).toBeVisible();
  await expect(chat.getByRole("region", { name: "J'ai compris" })).toHaveCount(0);
  await envoyer("tu comprends ce que je dis ?");
  await expect(chat.getByText(/tu pars un peu en vrille/)).toBeVisible();
  await envoyer("parle-moi du match de foot d'hier soir");
  await expect(chat.getByText(/Bon, je raccroche\. Reviens quand tu as un chantier/)).toBeVisible();
  await expect(chat.getByRole("region", { name: "J'ai compris" })).toHaveCount(0);
});
