import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { continuerQuandLesSuggestionsSOuvrent, continuerSansSuggestionParApi, ecrireDansLaDiscussion, zoneDesQuestions } from "./discussion";

/**
 * UNE DISCUSSION PAR CHANTIER, « MON CHANTIER » À CÔTÉ (Greg, 24 décembre 2026 : « comme une conversation avec ChatGPT »).
 * La conversation se relit du serveur à chaque étape et après une sortie ; la fiche et la liste se lisent et se corrigent
 * d'un geste dans « Mon chantier » (feuille sur téléphone, panneau à droite sur ordinateur) ; chaque chiffre calculé dit
 * d'où il vient ; la barre du bas garde la photo, le texte et le gros micro jaune ; après l'envoi, la discussion reste là.
 * Tournent aussi sur le vrai moteur de Safari (WebKit) dans la vérification GitHub (@safari).
 */

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const DESCRIPTION = "Réfection ardoise 32x22, 2 pans de 60 m², 12 m de gouttière zinc";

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

/** Un compte de couvreur (copie locale : les parcours d'à côté n'exportent pas le leur). */
async function signUp(page: Page) {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`discussion-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
}

/** Le chantier décrit en une phrase : l'artisan arrive à l'étape des questions, sa phrase est déjà dans le fil. */
async function createProject(page: Page) {
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await ecran.getByRole("textbox", { name: "Ton message" }).fill(DESCRIPTION);
  await ecran.getByRole("button", { name: "Envoyer le message" }).click();
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 60_000 });
  await expect(page.getByRole("dialog", { name: "Questions de Mobiiz" })).toBeVisible({ timeout: 60_000 });
  return new URL(page.url()).pathname.split("/")[2]!;
}

/** « Mon chantier » : la feuille sur téléphone (ouverte par son bouton), le panneau toujours là sur ordinateur. */
async function ouvrirMonChantier(page: Page, tel: boolean): Promise<Locator> {
  if (!tel) return page.getByRole("complementary", { name: "Mon chantier" });
  const feuille = page.getByRole("dialog", { name: "Mon chantier" });
  if (!(await feuille.isVisible())) await page.getByRole("button", { name: /^Mon chantier · \d+ lignes?$/ }).click();
  await expect(feuille).toBeVisible();
  return feuille;
}
async function fermerMonChantier(page: Page, tel: boolean) {
  if (!tel) return;
  await page.getByRole("button", { name: "Fermer mon chantier" }).click();
  await expect(page.getByRole("dialog", { name: "Mon chantier" })).toHaveCount(0);
}

const sansDefilementHorizontal = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test("Une discussion par chantier : le fil relu du serveur, « Mon chantier » (fiche et liste), une donnée corrigée recalcule, une quantité changée à la main reste, la photo dans la barre, « d'où vient ce chiffre »", { tag: "@safari" }, async ({ page }, info) => {
  test.setTimeout(240_000);
  const tel = info.project.name !== "ordinateur";
  await signUp(page);
  const projetId = await createProject(page);
  const questions = page.getByRole("dialog", { name: "Questions de Mobiiz" });

  // A. La phrase dite au départ est dans le fil de l'étape des questions (relue du serveur, pas un fil neuf).
  await expect(zoneDesQuestions(page).getByText(DESCRIPTION)).toBeVisible({ timeout: 30_000 });

  // B. Une seule barre en bas : la photo, le texte, le gros micro jaune.
  await expect(questions.getByLabel("Envoyer une photo")).toBeVisible();
  await expect(questions.getByRole("textbox")).toBeVisible();
  await expect(questions.getByRole("button", { name: "Parler avec Mobiiz" })).toBeVisible();

  // C. Téléphone : le bouton « Mon chantier » et son nombre de lignes, jamais coupé (375 px compris) ; ordinateur : le
  // panneau à droite de la conversation, toujours visible.
  if (tel) {
    const bouton = page.getByRole("button", { name: /^Mon chantier · \d+ lignes?$/ });
    await expect(bouton).toBeVisible();
    await expect(bouton).toContainText(/Mon chantier · \d+/);
    for (const largeur of [375, page.viewportSize()!.width]) {
      await page.setViewportSize({ width: largeur, height: page.viewportSize()!.height });
      const b = (await bouton.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(largeur);
      expect(await bouton.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await sansDefilementHorizontal(page);
    }
  } else {
    const panneau = (await page.getByRole("complementary", { name: "Mon chantier" }).boundingBox())!;
    const fil = (await zoneDesQuestions(page).boundingBox())!;
    expect(panneau.x).toBeGreaterThanOrEqual(fil.x + fil.width - 1);
    expect(panneau.width).toBeGreaterThanOrEqual(420);
    expect(panneau.width).toBeLessThanOrEqual(460);
    await expect(page.getByRole("button", { name: /^Mon chantier · / })).toBeHidden();
    await sansDefilementHorizontal(page);
  }

  // La fiche : chaque donnée avec sa valeur et d'où elle vient ; ce qui manque est « À préciser ».
  let chantier = await ouvrirMonChantier(page, tel);
  const fiche = chantier.getByRole("region", { name: "Fiche du chantier" });
  await expect(fiche.getByRole("button", { name: "Modifier : Pans, Deux pans, écrit" })).toBeVisible({ timeout: 20_000 });
  await expect(fiche.getByRole("button", { name: /^Modifier : Pureau, .* cm, par défaut$/ })).toBeVisible();
  await expect(fiche.getByRole("button", { name: /^À préciser : / }).first()).toBeVisible();
  const liste = chantier.getByRole("list", { name: "Lignes de ma liste" });
  const gouttiere = liste.getByRole("listitem").filter({ hasText: "Gouttière" });
  await expect(gouttiere).toContainText("4 longueurs de 4 m");

  // D. Une donnée de la fiche corrigée d'un geste : la liste se recalcule (12 m → 20 m : 4 longueurs → 6).
  await fiche.getByRole("button", { name: /^Modifier : Longueur · Gouttière zinc, 12 m, écrit$/ }).click();
  await fiche.getByLabel(/^Nouvelle valeur : Longueur/).fill("20");
  await fiche.getByRole("button", { name: "Valider" }).click();
  await expect(gouttiere).toContainText("6 longueurs de 4 m", { timeout: 30_000 });
  await expect(fiche.getByRole("button", { name: /^Modifier : Longueur · Gouttière zinc, 20 m, / })).toBeVisible();

  // E. « D'où vient ce chiffre » : l'explication s'ouvre sur la ligne.
  const ardoises = liste.getByRole("listitem").filter({ hasText: "Ardoises naturelles" });
  await ardoises.getByRole("button", { name: /^D'où vient ce chiffre : Ardoises naturelles/ }).click();
  await expect(ardoises.getByText(/m²|pureau|par m/i).first()).toBeVisible();
  await ardoises.getByRole("button", { name: /^D'où vient ce chiffre : Ardoises naturelles/ }).click();

  // D. Une quantité changée à la main : marquée « Modifié à la main ».
  await liste.getByRole("button", { name: /^Modifier la ligne : Gouttière/ }).click();
  await chantier.getByLabel(/^Quantité : Gouttière/).fill("7");
  await chantier.getByRole("button", { name: "Enregistrer" }).click();
  await expect(gouttiere).toContainText("7 longueurs", { timeout: 30_000 });
  await expect(gouttiere).toContainText("Modifié à la main");
  await fermerMonChantier(page, tel);

  // B. La photo part de la barre, à l'étape des questions : sa bulle chez l'artisan, la réponse de Mobiiz en une ligne.
  await questions.getByLabel("Photo ou devis à ajouter au chantier").setInputFiles(path.join(__dirname, "fixtures", "chantier-toiture.jpg"));
  await expect(zoneDesQuestions(page).getByText("Photo envoyée")).toBeVisible({ timeout: 30_000 });
  const apresLaPhoto = zoneDesQuestions(page).getByText(/^(Devis lu|Photo lue|Je vois|J'ai ajouté|Je n'ai)/).first();
  await expect(apresLaPhoto).toBeVisible({ timeout: 60_000 });

  // Un message plus tard : la quantité changée à la main est toujours là, toujours marquée.
  await ecrireDansLaDiscussion(page, "ajoute 2 fenêtres de toit 78x98");
  await expect(zoneDesQuestions(page).getByText(/^Compris : j'ajoute « 2 fenêtres de toit 78x98 »/)).toBeVisible({ timeout: 60_000 });
  chantier = await ouvrirMonChantier(page, tel);
  const apres = chantier.getByRole("list", { name: "Lignes de ma liste" });
  await expect(apres.getByRole("listitem").filter({ hasText: "Fenêtres de toit 78x98" })).toBeVisible({ timeout: 30_000 });
  await expect(apres.getByRole("listitem").filter({ hasText: "Gouttière" })).toContainText("7 longueurs");
  await expect(apres.getByRole("listitem").filter({ hasText: "Gouttière" })).toContainText("Modifié à la main");
  await fermerMonChantier(page, tel);

  // A. Sorti par Demandes puis revenu : la même discussion, à l'identique (sa phrase, la photo, l'ajout).
  await page.goto("/demandes");
  await expect(page.getByRole("heading", { name: "Demandes", level: 1 })).toBeVisible();
  await page.getByText(/^\d+ listes? à terminer$/).click();
  await page.locator(`a[href*="/chantiers/${projetId}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/chantiers/${projetId}`));
  await expect(page.getByRole("dialog", { name: "Questions de Mobiiz" })).toBeVisible({ timeout: 30_000 });
  await expect(zoneDesQuestions(page).getByText(DESCRIPTION)).toBeVisible({ timeout: 30_000 });
  await expect(zoneDesQuestions(page).getByText("ajoute 2 fenêtres de toit 78x98")).toBeVisible();
  await expect(zoneDesQuestions(page).getByText(/^Compris : j'ajoute « 2 fenêtres de toit 78x98 »/)).toBeVisible();
  await expect(zoneDesQuestions(page).getByText(DESCRIPTION)).toHaveCount(1);
  if (!tel) await expect(page.getByRole("complementary", { name: "Mon chantier" })).toBeVisible();
});

/** Une liste prête (trois lignes écrites, questions répondues), par l'API. */
async function listePrete(page: Page) {
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    lignes: [
      { libelle: "Ardoise naturelle 32×22", quantite: "1200", unite: "pièces" },
      { libelle: "Crochet ardoise inox 90 mm", quantite: "1250", unite: "pièces" },
      { libelle: "Vis inox 4×40", quantite: "2", unite: "boîtes" },
    ],
  });
  expect(q.status).toBe(201);
  await continuerSansSuggestionParApi(page, q.body.id);
  let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && courant.questions.length > 0; i++) {
    const question = courant.questions[0]!;
    courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  return q.body;
}

async function ouvrirLaDiscussionEcrite(page: Page) {
  await page.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
  await page.getByRole("dialog", { name: "Conversation avec Mobiiz" }).getByRole("button", { name: "Écrire plutôt" }).click();
  const assistant = page.getByRole("dialog", { name: "Assistant Mobiiz" });
  await expect(assistant).toBeVisible();
  return assistant;
}

test("Sur la liste : une seule action principale dans le fil, « Mon chantier » à droite sur ordinateur ; après l'envoi la discussion reste, un ajout fait une version 2 et « Envoyer la mise à jour aux négoces »", { tag: "@safari" }, async ({ page }, info) => {
  test.setTimeout(240_000);
  const tel = info.project.name !== "ordinateur";
  await signUp(page);
  const { id, projetId } = await listePrete(page);
  await page.goto(`/chantiers/${projetId}`);
  let assistant = await ouvrirLaDiscussionEcrite(page);
  // Les questions du document se passent d'un toucher ; ensuite, rien n'attend.
  const passer = assistant.getByRole("button", { name: "Passer", exact: true });
  const demander = assistant.getByRole("button", { name: "Demander les prix à mes négoces" });
  await expect(passer.or(demander).first()).toBeVisible({ timeout: 30_000 });
  if (await passer.isVisible()) await passer.click();
  // F. UNE action principale dans le fil, et « Voir ma liste » en lien ; l'ancienne puce « Envoyer aux négoces » n'existe plus.
  await expect(demander).toBeVisible({ timeout: 30_000 });
  await expect(demander).toHaveCount(1);
  await expect(assistant.getByRole("button", { name: "Voir ma liste" })).toBeVisible();
  await expect(assistant.getByRole("button", { name: "Envoyer aux négoces", exact: true })).toHaveCount(0);
  // B. La même barre : photo, texte, micro jaune.
  await expect(assistant.getByLabel("Envoyer une photo")).toBeVisible();
  await expect(assistant.getByRole("button", { name: "Parler avec Mobiiz" })).toBeVisible();
  // C. « Mon chantier » : à droite de la conversation sur ordinateur ; sur téléphone, le bouton entier à 375 px.
  if (tel) {
    await page.setViewportSize({ width: 375, height: page.viewportSize()!.height });
    const bouton = assistant.getByRole("button", { name: /^Mon chantier · \d+ lignes?$/ });
    const b = (await bouton.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(375);
    expect(await bouton.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await sansDefilementHorizontal(page);
  } else {
    const panneau = (await assistant.getByRole("complementary", { name: "Mon chantier" }).boundingBox())!;
    const barre = (await assistant.getByRole("textbox").boundingBox())!;
    expect(panneau.x).toBeGreaterThanOrEqual(barre.x + barre.width - 1);
  }
  // E. Dans la liste finale aussi, chaque ligne calculée dit d'où vient son chiffre.
  await assistant.getByRole("button", { name: "Voir ma liste" }).click();
  await expect(assistant).toHaveCount(0);

  // L'envoi à un négoce (boîte de test, jamais un vrai e-mail).
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${id}/validation`)).status).toBe(200);
  const negoce = (await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name: `Négoce ${unique()}`, email: `ventes-${unique()}@negoce.example` })).body;
  const demande = await apiJson<{ recipients: { id: string }[] }>(page, "POST", `/v1/projects/${projetId}/price-requests`, { supplierIds: [negoce.id] });
  expect(demande.status).toBe(201);
  expect((await apiJson(page, "POST", `/v1/price-request-recipients/${demande.body.recipients[0]!.id}/send`)).status).toBe(200);

  // Après l'envoi : la discussion est toujours là, avec ce qui s'est dit.
  await page.goto(`/chantiers/${projetId}`);
  await page.getByRole("button", { name: "Reprendre la discussion" }).click();
  assistant = page.getByRole("dialog", { name: "Assistant Mobiiz" });
  await expect(assistant).toBeVisible();
  await expect(assistant.getByRole("button", { name: "Demander les prix à mes négoces" })).toHaveCount(0);
  await assistant.getByRole("textbox").fill("ajoute 3 sacs de mortier");
  await assistant.getByRole("button", { name: "Envoyer le message" }).click();
  // Un ajout après l'envoi : « Version 2 · modifiée depuis l'envoi », ce qui a changé, et UNE action.
  const maj = assistant.getByRole("region", { name: "Mise à jour de la liste" });
  await expect(maj).toBeVisible({ timeout: 60_000 });
  await expect(maj).toContainText("Version 2 · modifiée depuis l'envoi");
  await expect(maj).toContainText(/mortier/i);
  const envoyer = maj.getByRole("button", { name: "Envoyer la mise à jour aux négoces" });
  await expect(envoyer).toBeVisible();
  await sansDefilementHorizontal(page);
  await envoyer.click();
  // Partie : plus de mise à jour en attente, la discussion le dit.
  await expect(maj).toHaveCount(0, { timeout: 60_000 });
  await expect(assistant.getByText(/^C'est parti : la version 2 est envoyée à 1 négoce\.$/)).toBeVisible({ timeout: 30_000 });
});
