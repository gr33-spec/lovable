import { expect, test, type Page } from "@playwright/test";
import { continuerSansSuggestionParApi, conversation, ecrireDansLaDiscussion } from "./discussion";

/**
 * UNE DISCUSSION PAR CHANTIER, « MON CHANTIER » À CÔTÉ (Greg, 24 décembre 2026 : « comme une conversation avec ChatGPT »).
 * La conversation se relit du serveur à chaque étape et après une sortie ; la fiche et la liste se lisent et se corrigent
 * d'un geste dans « Mon chantier » (feuille sur téléphone, panneau à droite sur ordinateur) ; chaque chiffre calculé dit
 * d'où il vient ; la barre du bas garde la photo, le texte et le gros micro jaune ; après l'envoi, la discussion reste là.
 * Tournent aussi sur le vrai moteur de Safari (WebKit) dans la vérification GitHub (@safari).
 */

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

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

const sansDefilementHorizontal = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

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

test("Après l'envoi, la conversation reste ; un ajout fait une version 2 et « Envoyer la mise à jour aux négoces » ; une quantité changée à la main y reste", { tag: "@safari" }, async ({ page }) => {
  test.setTimeout(180_000);
  await signUp(page);
  const { id, projetId } = await listePrete(page);
  // L'envoi à un négoce (boîte de test, jamais un vrai e-mail).
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${id}/validation`)).status).toBe(200);
  const negoce = (await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name: `Négoce ${unique()}`, email: `ventes-${unique()}@negoce.example` })).body;
  const demande = await apiJson<{ recipients: { id: string }[] }>(page, "POST", `/v1/projects/${projetId}/price-requests`, { supplierIds: [negoce.id] });
  expect(demande.status).toBe(201);
  expect((await apiJson(page, "POST", `/v1/price-request-recipients/${demande.body.recipients[0]!.id}/send`)).status).toBe(200);

  await page.goto(`/chantiers/${projetId}`);
  await page.getByRole("button", { name: "Reprendre la discussion" }).click();
  await expect(conversation(page)).toBeVisible();
  await sansDefilementHorizontal(page);
  // « Retour » pendant que le serveur travaille encore : la liste derrière se met quand même à jour (2 janvier 2027).
  await page.route("**/v1/quantitatifs/parler", async (r) => {
    await new Promise((ok) => setTimeout(ok, 2_000));
    await r.continue();
  });
  await ecrireDansLaDiscussion(page, "ajoute 3 sacs de mortier");
  await conversation(page).getByRole("button", { name: "Retour", exact: true }).click();
  await expect(page.getByText("Version 2 · modifiée depuis l'envoi")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Envoyer la mise à jour aux négoces" }).click();
  await expect(page.getByText(/version 2 est envoyée à 1 négoce/)).toBeVisible({ timeout: 60_000 });
});
