import { expect, test, type Page } from "@playwright/test";

/** RECETTE DE NUIT (25 décembre 2026) : petits défauts vus sur téléphone et ordinateur, qui ne doivent pas revenir. */
// Le service worker répondrait à côté de la panne simulée.
test.use({ serviceWorkers: "block" });
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC", "base64");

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

async function inscrire(page: Page, entreprise: string) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
}

test("page d'accueil : Échap referme le menu replié et rend le clavier à son bouton", async ({ page }) => {
  await page.setViewportSize({ width: 683, height: 768 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  await expect(page.getByRole("button", { name: "Fermer le menu" })).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Ouvrir le menu" })).toBeFocused();
});

test("recadrer le logo : un nom d'entreprise long ne pousse aucun bouton hors de l'écran", async ({ page }) => {
  await inscrire(page, "Toitures Zinguerie Charpente du Trégor et du Goëlo, Père, Fils et Associés");
  await page.goto("/compte/apparence");
  await page.getByLabel("Ajouter un logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  const cadrage = page.getByRole("dialog", { name: "Recadrer mon logo" });
  await expect(cadrage.getByRole("img", { name: "Aperçu du logo recadré" })).toBeVisible();
  const fenetre = (await cadrage.boundingBox())!;
  for (const nom of ["Annuler", "Utiliser ce logo", "Tout le logo"]) {
    const b = (await cadrage.getByRole("button", { name: nom }).boundingBox())!;
    expect(b.x + b.width, nom).toBeLessThanOrEqual(fenetre.x + fenetre.width);
  }
});

test("achats groupés en panne : Demandes le dit et « Réessayer » suffit", async ({ page }) => {
  await inscrire(page, `Toitures ${unique()}`);
  let panne = true;
  await page.route("**/v1/ag/etat", (route) => (panne ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: { code: "internal_error" } }) }) : route.continue()));
  await page.goto("/demandes?type=groupees");
  await expect(page.getByText("Les achats groupés ne répondent pas")).toBeVisible({ timeout: 15_000 });
  panne = false;
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("Les achats groupés ne répondent pas")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Groupées" })).toHaveAttribute("aria-selected", "true");
});

test("chantier envoyé : passer du menu « ··· » d'un négoce à celui d'un autre en un seul clic", async ({ page }) => {
  await inscrire(page, `Toitures ${unique()}`);
  const q = await apiJson<{ id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "POST", "/v1/quantitatifs", { reference: "Dupont", adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] });
  let current = q.body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  const supplierIds: string[] = [];
  for (const name of ["Négoce Un", "Négoce Deux"]) supplierIds.push((await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name, email: `ventes-${unique()}@negoce.example` })).body.id);
  const demande = await apiJson<{ recipients: { id: string }[] }>(page, "POST", `/v1/projects/${q.body.projetId}/price-requests`, { supplierIds });
  expect(demande.status).toBe(201);
  for (const r of demande.body.recipients) expect((await apiJson(page, "POST", `/v1/price-request-recipients/${r.id}/send`)).status).toBe(200);
  await page.goto(`/chantiers/${q.body.projetId}`);
  const menus = page.getByRole("button", { name: /^Plus d'actions : Négoce/ });
  await expect(menus).toHaveCount(2);
  await menus.nth(0).click();
  await expect(menus.nth(0)).toHaveAttribute("aria-expanded", "true");
  await menus.nth(1).click();
  await expect(menus.nth(1)).toHaveAttribute("aria-expanded", "true");
  await expect(menus.nth(0)).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Escape");
  await expect(menus.nth(1)).toHaveAttribute("aria-expanded", "false");
});

test("n° de TVA refusé : la phrase du serveur sous le champ, et Entrée enregistre", async ({ page }) => {
  await inscrire(page, `Toitures ${unique()}`);
  await page.goto("/abonnement");
  await page.getByRole("button", { name: "Passer en Pro" }).click();
  await page.getByRole("button", { name: "Payer", exact: true }).click();
  const champ = page.getByLabel("N° de TVA intracommunautaire (facultatif)");
  await champ.fill("abc");
  await champ.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Ce n° de TVA n'est pas reconnu" })).toBeVisible();
  await champ.fill("FR12345678901");
  await champ.press("Enter");
  await expect(page.getByText("Enregistré. Écrit sur tes prochaines factures.")).toBeVisible();
});
