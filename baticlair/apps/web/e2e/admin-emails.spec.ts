import { createHmac } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * L'ADMIN NE LIT JAMAIS UN E-MAIL (Greg, 24 décembre 2026). Admin › E-mails : un e-mail envoyé à une adresse Mobiiz mal
 * tapée, et un e-mail bloqué comme suspect, ne montrent que l'expéditeur, l'adresse visée, la date (et la raison du blocage) ;
 * jamais l'objet, le contenu ni les pièces jointes, à aucun moment. L'admin les remet ou les débloque sans les ouvrir.
 * Chez l'artisan : le dossier « Bloqués », l'avertissement, le contenu seulement sur « Afficher quand même ».
 */
const SECRET = "Bearer e2e-secret-de-la-tache";
const WEBHOOK_SECRET = "whsec_ZTJlLXNlY3JldC1kdS13ZWJob29rLTAwMDA=";
const API = "http://localhost:4000";
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function emailRecu(page: Page, to: string, subject: string, text: string, attachments: { filename: string; contentType: string; contentBase64: string }[] = []) {
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `e2e-${unique()}`, from: "Négoce Dupont <ventes@dupont.example>", to: [to], subject, created_at: new Date().toISOString() } });
  const ts = Math.floor(Date.now() / 1000);
  const id = `msg_${unique()}`;
  const sig = createHmac("sha256", Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  await page.request.post(`${API}/v1/internal/test/email-recu`, { headers: { authorization: SECRET }, data: { subject, text, html: null, attachments } });
  const res = await page.request.post(`${API}/v1/webhooks/resend`, { headers: { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" }, data: corps });
  expect(res.status(), await res.text()).toBe(200);
}

async function admin(browser: Browser) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.goto("/connexion");
  const email = "admin-groupe@example.fr";
  let connecte = false;
  for (const password of ["motdepasse-solide", "motdepasse-admin-solide"]) {
    if (connecte) break;
    connecte = (await page.request.post("/v1/auth/sign-in/email", { data: { email, password }, headers: { origin: "http://localhost:3000" } })).status() === 200;
  }
  if (!connecte) expect((await page.request.post("/v1/auth/sign-up/email", { data: { email, password: "motdepasse-solide", name: "Admin Groupe" }, headers: { origin: "http://localhost:3000" } })).status()).toBe(200);
  const me = (await (await page.request.get("/v1/me")).json()) as { companies: unknown[] };
  if (!me.companies.length) await page.request.post("/v1/companies", { data: { name: "Bati Invest", trades: ["roofing"], departement: "22" } });
  await page.request.post("/v1/admin/pilotage/code");
  const r = await page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(email)}`, { headers: { authorization: SECRET } });
  const mails = ((await r.json()) as { emails: { subject: string; text: string }[] }).emails;
  const code = /(\d{6})/.exec([...mails].reverse().find((m) => /code d'accès au pilotage/.test(m.subject))!.text)![1]!;
  expect((await page.request.post("/v1/admin/pilotage/code/verifier", { data: { code } })).status()).toBe(200);
  page.on("dialog", (d) => void d.accept());
  return { ctx, page };
}

/** Un couvreur inscrit à l'écran : rend son entreprise et son adresse Mobiiz. */
async function artisan(browser: Browser) {
  const ctx = await browser.newContext({ ...(test.info().project.use as object) });
  const page = await ctx.newPage();
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  const entreprise = `Zephyrin ${Math.random().toString(36).slice(2, 9)}`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  const adresse = (await page.getByLabel("Ton adresse Mobiiz").textContent())!.trim();
  await page.getByRole("button", { name: "C'est compris" }).click();
  return { ctx, page, entreprise, adresse };
}

const PIECE_DANGEREUSE = { filename: "Facture.pdf.exe", contentType: "application/x-msdownload", contentBase64: Buffer.from("MZ binaire").toString("base64") };

test("ADMIN › E-MAILS : jamais l'objet ni le contenu, mis de côté comme bloqué ; remis et débloqué sans être ouverts", async ({ browser }) => {
  test.setTimeout(180_000);
  const a = await artisan(browser);
  const [local, domaine] = a.adresse.split("@") as [string, string];
  // Une faute de frappe : une lettre en moins dans l'adresse.
  const tapee = `${local.slice(0, -1)}@${domaine}`;
  await emailRecu(a.page, tapee, "OBJET-SECRET-MIS-DE-COTE", "TEXTE-SECRET-MIS-DE-COTE");
  await emailRecu(a.page, a.adresse, "OBJET-SECRET-BLOQUE", "TEXTE-SECRET-BLOQUE", [PIECE_DANGEREUSE]);

  const ad = await admin(browser);
  await ad.page.goto("/admin/emails");
  const mis = ad.page.getByRole("list", { name: "E-mails mis de côté" }).getByRole("listitem").filter({ hasText: tapee });
  await expect(mis).toBeVisible();
  const bloques = ad.page.getByRole("region", { name: "E-mails bloqués" });
  const bloque = bloques.getByRole("listitem").filter({ hasText: a.adresse }).first();
  await expect(bloque).toBeVisible();
  // La raison du blocage, sans le nom de la pièce.
  await expect(bloque).toContainText("Pièce jointe dangereuse");
  // Jamais rien du message, nulle part dans la page.
  const jamais = async () => {
    const tout = await ad.page.locator("body").innerText();
    for (const secret of ["OBJET-SECRET", "TEXTE-SECRET", "Facture.pdf.exe"]) expect(tout).not.toContain(secret);
  };
  await jamais();
  await expect(ad.page.getByRole("button", { name: "Lire le contenu" })).toHaveCount(0);

  // Remis à l'artisan probable, d'un geste, sans ouvrir.
  await mis.getByRole("button", { name: `Envoyer à ${a.entreprise} (${local})` }).click();
  await expect(ad.page.getByRole("list", { name: "E-mails mis de côté" }).getByRole("listitem").filter({ hasText: tapee })).toHaveCount(0);
  // Débloqué sans ouvrir.
  await bloque.getByRole("button", { name: "Débloquer" }).click();
  await expect(bloques.getByRole("listitem").filter({ hasText: a.adresse })).toHaveCount(0);
  await jamais();
  await ad.ctx.close();

  // Chez l'artisan : les deux sont dans sa messagerie comme des messages normaux.
  await a.page.goto("/messages");
  await expect(a.page.getByText("TEXTE-SECRET-MIS-DE-COTE").or(a.page.getByText("OBJET-SECRET-MIS-DE-COTE")).first()).toBeVisible();
  await a.ctx.close();
});

test("CHEZ L'ARTISAN : « Bloqués », l'avertissement d'abord, le contenu seulement sur « Afficher quand même », puis « Débloquer »", async ({ browser }) => {
  test.setTimeout(120_000);
  const a = await artisan(browser);
  await emailRecu(a.page, a.adresse, "OBJET-BLOQUE-ARTISAN", "TEXTE-BLOQUE-ARTISAN", [PIECE_DANGEREUSE]);
  await a.page.goto("/messages");
  await a.page.getByRole("button", { name: "Bloqués" }).first().click();
  const ligne = a.page.getByRole("list", { name: "Messages indésirables" }).getByRole("link").first();
  await expect(ligne).toBeVisible();
  await ligne.click();
  const alerte = a.page.getByRole("alert", { name: "E-mail bloqué" }).first();
  await expect(alerte).toContainText("Cet e-mail semble dangereux. Ne l'ouvre que si tu connais l'expéditeur.");
  await expect(alerte).toContainText("Facture.pdf.exe");
  await expect(a.page.getByText("TEXTE-BLOQUE-ARTISAN")).toHaveCount(0);
  await alerte.getByRole("button", { name: "Afficher quand même" }).click();
  await expect(a.page.getByText("TEXTE-BLOQUE-ARTISAN").first()).toBeVisible();
  await alerte.getByRole("button", { name: "Débloquer" }).click();
  await expect(a.page.getByRole("alert", { name: "E-mail bloqué" })).toHaveCount(0);
  await a.ctx.close();
});
