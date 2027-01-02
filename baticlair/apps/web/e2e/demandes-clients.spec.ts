import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * DEMANDES DES PARTICULIERS ET E-MAIL UNIQUE DE NOTIFICATION (Greg, 6 décembre 2026) : sur le site de l'artisan, le
 * particulier écrit (photo facultative, « Appeler » à côté d'« Envoyer ma demande ») ; la demande arrive dans la messagerie
 * avec la pastille bleue « Client » ; l'artisan voit la photo et répond depuis Mobiiz (de son adresse Mobiiz) ; il reçoit
 * l'e-mail « Tu as une nouvelle demande d'un client sur Mobiiz » ; Profil › Notifications a « Un e-mail à chaque nouveau
 * message », allumé par défaut.
 *
 * Captures (rapport, iPhone) : `CAPTURES_CLIENTS=<dossier>` ; sans la variable, aucune.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const PHOTO = "e2e/fixtures/chantier-toiture.jpg";
const SECRET = "Bearer e2e-secret-de-la-tache";
const CAPTURES = process.env.CAPTURES_CLIENTS;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

const api = (page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ({ method, url, body }) => {
      const c = localStorage.getItem("baticlair.companyId");
      const r = await fetch(url, { method, headers: { "content-type": "application/json", ...(c ? { "x-company-id": c } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: r.status, body: (await r.json().catch(() => null)) as Record<string, unknown> | null };
    },
    { method, url, body },
  );

async function inscrire(page: Page, entreprise: string, email: string) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
}

/** Un visiteur sur iPhone (taille et écran d'un iPhone 13, sans compte). */
async function particulier(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: CAPTURES ? 2 : 1, isMobile: true, hasTouch: true, baseURL: "http://localhost:3000" });
  return { ctx, page: await ctx.newPage() };
}

test("le particulier écrit depuis le site (photo, « Appeler » à côté), l'artisan le lit (« Client »), répond depuis Mobiiz, et reçoit l'e-mail unique", async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const email = `artisan-${unique()}@example.fr`;
  await inscrire(page, `Toits Dupont ${unique()}`, email);
  expect((await api(page, "PATCH", "/v1/company/profile", { phone: "0296112233", address: "3 rue des Ardoises, 22500 Paimpol" })).status).toBe(200);
  expect((await api(page, "PATCH", "/v1/ma-page", { visible: true })).status).toBe(200);
  const adresse = ((await api(page, "GET", "/v1/ma-page")).body!.reglages as { adresse: string }).adresse;

  // 1. LE SITE DU PARTICULIER : le formulaire, la photo facultative, « Appeler » à côté d'« Envoyer ma demande ».
  const v = await particulier(browser);
  await v.page.goto(`/e/${adresse}`);
  await v.page.locator("#contact").scrollIntoViewIfNeeded();
  const form = v.page.locator("#contact form");
  await form.getByLabel("Votre nom").fill("Claire Martin");
  await form.getByLabel("Téléphone").fill("06 12 34 56 78");
  await form.getByLabel("E-mail").fill("claire.martin@example.org");
  await form.getByLabel("Commune du chantier (facultatif)").fill("Paimpol");
  await form.getByLabel("Votre projet", { exact: true }).fill("Bonjour, plusieurs ardoises ont glissé après la tempête, côté rue. Pouvez-vous passer voir ?");
  await form.getByLabel("Ajouter une photo (facultatif)").setInputFiles(PHOTO);
  await expect(form.getByRole("img", { name: "La photo jointe" })).toBeVisible();
  await expect(form.getByRole("link", { name: "Appeler" })).toHaveAttribute("href", "tel:0296112233");
  await expect(form.getByText(/gardés 12 mois dans son espace Mobiiz/)).toBeVisible();
  if (CAPTURES) {
    await form.getByLabel("Votre projet", { exact: true }).evaluate((e) => e.scrollIntoView({ block: "start" }));
    await v.page.evaluate(() => window.scrollBy(0, -90));
    await v.page.screenshot({ path: `${CAPTURES}/1-site-formulaire.png` });
  }
  await form.getByRole("button", { name: "Envoyer ma demande" }).click();
  await expect(v.page.getByRole("status").filter({ hasText: "Demande envoyée" })).toBeVisible();
  await v.ctx.close();

  // 2. LA MESSAGERIE DE L'ARTISAN : la pastille bleue « Client », distincte des négoces.
  await page.goto("/messages");
  const ligne = page.getByRole("link", { name: /^Client, Claire Martin, non lu/ });
  await expect(ligne).toBeVisible();
  await expect(ligne.getByText("Client", { exact: true })).toBeVisible();
  await ligne.click();
  await expect(page.getByRole("heading", { name: "Claire Martin", level: 1 })).toBeVisible();
  await expect(page.getByRole("img", { name: "Photo jointe par le client" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Appeler Claire Martin" })).toHaveAttribute("href", "tel:0612345678");

  // 3. RÉPONDRE DEPUIS MOBIIZ : la réponse part de l'adresse Mobiiz, au seul e-mail du client ; elle est dans le fil.
  await page.getByLabel("Répondre à Claire Martin").fill("Bonjour Madame Martin, je peux passer jeudi matin vers 9 h.");
  await expect(page.getByText("Elle part de ton adresse Mobiiz. Sa réponse revient ici.")).toBeVisible();
  await page.getByRole("button", { name: "Envoyer ma réponse" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Réponse envoyée" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Fil des messages" }).getByText("je peux passer jeudi matin")).toBeVisible();
  const auClient = (await page.evaluate(async (s) => (await (await fetch("/v1/internal/test/emails?to=claire.martin%40example.org", { headers: { authorization: s } })).json()) as { emails: { from: string | null; replyTo: string | null; subject: string }[] }, SECRET)).emails;
  expect(auClient.at(-1)).toMatchObject({ from: expect.stringMatching(/ via Mobiiz <.+@mobiiz\.(fr|test)>$/), replyTo: expect.stringMatching(/\+r.+@mobiiz\.(fr|test)$/) });
  // TRANSFÉRER (Greg, 12 décembre 2026) : la demande et sa photo, à l'adresse choisie, objet « TR : … ».
  await page.getByRole("toolbar", { name: "Actions sur le message" }).getByRole("button", { name: "Transférer" }).click();
  const feuille = page.getByRole("dialog", { name: "Transférer le message" });
  await feuille.getByLabel("À").fill("associe@bureau.example");
  await feuille.getByRole("button", { name: "Transférer" }).click();
  await expect(feuille.getByRole("status").filter({ hasText: "Message transféré." })).toBeVisible();
  const transfere = (await page.evaluate(async (s) => (await (await fetch("/v1/internal/test/emails?to=associe%40bureau.example", { headers: { authorization: s } })).json()) as { emails: { subject: string; text: string }[] }, SECRET)).emails;
  expect(transfere.at(-1)?.subject).toBe("TR : Demande de devis de Claire Martin");
  expect(transfere.at(-1)?.text).toContain("plusieurs ardoises ont glissé");

  // 4. L'E-MAIL REÇU PAR L'ARTISAN : l'expéditeur, le début du message, « Voir le message ».
  const mails = (await page.evaluate(async ({ s, to }) => (await (await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: s } })).json()) as { emails: { subject: string; text: string; html: string | null }[] }, { s: SECRET, to: email })).emails;
  const notif = mails.find((m) => m.subject === "Tu as une nouvelle demande d'un client sur Mobiiz")!;
  expect(notif).toBeTruthy();
  expect(notif.text).toContain("Claire Martin (Paimpol) t'a écrit depuis ton site");
  expect(notif.text).toContain("plusieurs ardoises ont glissé");
  expect(notif.html).toContain("Voir le message");

  // 5. PROFIL › NOTIFICATIONS : « Un e-mail à chaque nouveau message », allumé par défaut, et l'adresse qui le reçoit.
  await page.goto("/compte/notifications");
  await expect(page.getByRole("switch", { name: /Un e-mail à chaque nouveau message/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByLabel("Adresse qui reçoit ces e-mails")).toHaveAttribute("placeholder", "Ton adresse d'inscription");

  if (CAPTURES && info.project.name === "telephone") {
    const iphone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL: "http://localhost:3000", storageState: await page.context().storageState() });
    const p = await iphone.newPage();
    await p.addLocatorHandler(p.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
      await p.getByRole("button", { name: "Passer", exact: true }).click();
    });
    await p.goto("/messages");
    await expect(p.getByRole("link", { name: /^Client, Claire Martin/ })).toBeVisible();
    await p.screenshot({ path: `${CAPTURES}/2-messagerie.png` });
    await p.getByRole("link", { name: /^Client, Claire Martin/ }).click();
    await expect(p.getByRole("img", { name: "Photo jointe par le client" })).toBeVisible();
    await p.screenshot({ path: `${CAPTURES}/3-demande-client.png` });
    await p.getByRole("region", { name: "Répondre" }).evaluate((e) => e.scrollIntoView({ block: "center" }));
    await p.screenshot({ path: `${CAPTURES}/3b-repondre.png` });
    await p.goto("/compte/notifications");
    await expect(p.getByRole("switch", { name: /Un e-mail à chaque nouveau message/ })).toBeVisible();
    await p.screenshot({ path: `${CAPTURES}/5-profil-notifications.png` });
    // L'e-mail, dans la mise en page de Mobiiz (logo, carte blanche, pied).
    await p.setContent(
      `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=390"></head><body style="margin:0;background:#F4F4F2;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#0E0E0E"><div style="padding:14px 16px;background:#fff;border-bottom:1px solid #e3e3e0"><div style="font-size:17px;font-weight:800">${notif.subject}</div><div style="font-size:12px;color:#6b6b66;margin-top:6px">De : Mobiiz · À : ${email}</div></div><div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:16px;padding:24px;font-size:15px;line-height:1.5">${notif.html}</div></div></body></html>`,
    );
    await p.screenshot({ path: `${CAPTURES}/4-email-recu.png`, fullPage: true });
    await iphone.close();
  }
});
