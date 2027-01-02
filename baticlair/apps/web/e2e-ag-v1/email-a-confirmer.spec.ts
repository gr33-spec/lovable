import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "../e2e/confirmer-email";

/**
 * « CONFIRME TON E-MAIL POUR ENVOYER » (Greg, 26 décembre 2026) : l'artisan prépare tout sans rien confirmer. À l'envoi, sa
 * demande attend et l'écran le dit ; « Renvoyer le lien » ; dès que le lien est ouvert, la demande part toute seule.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.AG_CAPTURES ?? "test-results/ag-v1";
const SECRET = { authorization: "Bearer e2e-secret-de-la-tache" };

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

test("e-mail pas confirmé : tout se prépare, la demande attend, puis part toute seule", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  const email = `artisan-${unique()}@example.fr`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Nolwenn Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Nolwenn/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();

  // La liste se prépare et se valide sans e-mail confirmé.
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Écran sous-toiture HPV", quantite: "2", unite: "rouleaux" }] });
  expect(q.status).toBe(201);
  let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && courant.questions.length > 0; i++) courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: courant.questions[0]!.id, valeur: courant.questions[0]!.boutons[0]?.valeur ?? "ok" }] })).body;
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  const negoce = `devis-${unique()}@negoce.example`;
  expect((await apiJson(page, "POST", "/v1/suppliers", { name: "Négoce Paimpol", email: negoce })).status).toBe(201);
  const recus = async () => ((await (await page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(negoce)}`, { headers: SECRET })).json()) as { emails: unknown[] }).emails.length;

  await page.goto(`/chantiers/${q.body.projetId}`);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
  const commune = page.getByRole("dialog", { name: "Commune du chantier" });
  await commune.getByRole("textbox", { name: "Commune du chantier" }).fill("Paimpol");
  await commune.getByRole("button", { name: "Continuer" }).click();
  const avant = page.getByRole("dialog", { name: "Avant d'envoyer" });
  await avant.getByLabel("SIRET de ton entreprise").fill("73282932000074");
  await avant.getByLabel("Ton portable").fill("06 12 34 56 78");
  await avant.getByRole("button", { name: "Continuer" }).click();
  const feuille = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  await feuille.getByRole("button", { name: "Continuer", exact: true }).click();
  await page.getByRole("button", { name: /^Envoyer/ }).last().click();

  const attente = page.getByRole("dialog", { name: "Confirme ton e-mail pour envoyer" });
  await expect(attente.getByRole("heading", { name: "Confirme ton e-mail pour envoyer (lien envoyé)" })).toBeVisible();
  expect(await recus()).toBe(0);
  await page.screenshot({ path: `${CAPTURES}/${test.info().project.name}-email-a-confirmer.png` });
  await attente.getByRole("button", { name: "Renvoyer le lien" }).click();
  await expect(attente.getByText("Lien renvoyé. Regarde aussi tes spams.")).toBeVisible();
  // La feuille fermée, un bandeau reste tant que la demande attend.
  await attente.getByRole("button", { name: "Fermer" }).click();
  await expect(page.getByRole("region", { name: "Demande en attente" })).toBeVisible();
  await page.screenshot({ path: `${CAPTURES}/${test.info().project.name}-demande-en-attente.png` });

  await confirmerEmail(page, email);
  await expect(page.getByRole("dialog", { name: "Ta demande est partie" })).toBeVisible({ timeout: 20_000 });
  expect(await recus()).toBe(1);
  await page.getByRole("button", { name: "Voir ma demande" }).click();
  await expect(page.getByRole("region", { name: "Demande en attente" })).toHaveCount(0);
});
