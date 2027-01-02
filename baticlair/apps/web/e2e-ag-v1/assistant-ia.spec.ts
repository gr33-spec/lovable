import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { conversation, ecrireDansLaDiscussion, jusquALaListe } from "../e2e/discussion";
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

const ouvrir = async (page: Page) => {
  await inscrire(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await expect(conversation(page).getByRole("textbox", { name: "Ton message" })).toBeVisible();
};

test("la phrase dictée de la capture : une surface à calculer, elle passe par le moteur (jamais « 52 m² » recopiés)", async ({ page }) => {
  await ouvrir(page);
  await ecrireDansLaDiscussion(page, DICTEE);
  await jusquALaListe(page);
  const liste = page.getByRole("region", { name: "Page des fournitures" });
  await expect(liste.getByText(/^Ardoises naturelles 32×22/).first()).toBeVisible();
  await expect(liste.getByText(/52\s?m²/)).toHaveCount(0);
});

test("une photo de toit : Mobiiz dit ce qu'il voit, rien n'entre sans « C'est bon », la surface vue ne compte jamais", async ({ page }) => {
  await ouvrir(page);
  // Le double de test voit une couverture d'ardoise, 2 fenêtres de toit, 4 chatières et un faîtage terre cuite ; il donne
  // aussi 80 m², qui ne doit jamais passer (une photo ne mesure rien).
  await page.getByLabel("Une photo ou un PDF du chantier").setInputFiles(path.join(__dirname, "fixtures", "toiture.jpg"));
  const vu = conversation(page).getByText(/^Je vois : /);
  await expect(vu).toContainText(/ardoise naturelle.*2 fenêtres de toit.*4 chatières.*faîtage terre cuite.*Je le note \?/);
  await expect(vu).not.toContainText("80");
  await expect(page.getByRole("listitem").filter({ hasText: /[Cc]hatières/ })).toHaveCount(0);
  await conversation(page).getByRole("button", { name: "C'est bon", exact: true }).click();
  await expect(page).toHaveURL(/chantier=[0-9a-f-]{36}/, { timeout: 60_000 });
});

test("une photo d'une liste écrite : lue comme un document, jamais recopiée dans la conversation", async ({ page }) => {
  await ouvrir(page);
  await page.getByLabel("Une photo ou un PDF du chantier").setInputFiles(path.join(__dirname, "fixtures", "liste-papier.jpg"));
  await expect(page.getByRole("alertdialog", { name: "Analyser ce document ?" })).toBeVisible();
});

/**
 * L'ARTISAN PARLE À MOBIIZ (Greg, 21 décembre 2026, capture iPhone : « Est-ce que tu m'entends… » devenait « Plomberie ·
 * Raccords »). Une réponse, puis le quantitatif ; s'il insiste, recadré, puis « je raccroche ». Jamais un article.
 */
test("l'artisan parle à Mobiiz : une réponse, jamais un article ; recadré puis « je raccroche » s'il insiste", async ({ page }) => {
  await ouvrir(page);
  const chat = conversation(page);
  await ecrireDansLaDiscussion(page, "Est-ce que tu m'entends et est-ce que tu comprends ce que je te dis");
  await expect(chat.getByText(/Oui, je t'entends et je te comprends/)).toBeVisible();
  await ecrireDansLaDiscussion(page, "tu comprends ce que je dis ?");
  await expect(chat.getByText(/tu pars un peu en vrille/)).toBeVisible();
  await ecrireDansLaDiscussion(page, "parle-moi du match de foot d'hier soir");
  await expect(chat.getByText(/je raccroche/)).toBeVisible();
  await expect(page).not.toHaveURL(/chantier=/);
});
