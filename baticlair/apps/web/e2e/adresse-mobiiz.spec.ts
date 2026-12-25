import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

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
 * R7 (Greg, 26 et 27 octobre 2026) : L'ADRESSE MOBIIZ DE L'ARTISAN. « Voici ton adresse Mobiiz : … C'est elle qui envoie
 * tes demandes de prix. Les réponses des négoces arrivent ici, dans Mobiiz. » L'écran dédié après l'inscription, le bloc
 * « Mon adresse Mobiiz » dans Compte (copier, « Donne-la à tes négoces », la changer une fois), le rappel au premier
 * envoi, puis la réponse d'un négoce (webhook Resend signé) qui arrive sur le chantier avec son PDF, et la boîte
 * « Mes reçus » où un e-mail sans repère se rattache d'un tap. Sur téléphone et sur ordinateur.
 */
const SECRET = "Bearer e2e-secret-de-la-tache";
const WEBHOOK_SECRET = "whsec_ZTJlLXNlY3JldC1kdS13ZWJob29rLTAwMDA=";
const API = "http://localhost:4000";
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function apiJson<T = unknown>(page: Page, method: string, url: string, body?: unknown, auth?: string): Promise<{ status: number; body: T }> {
  return page.evaluate(
    async ({ method, url, body, auth }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}), ...(auth ? { authorization: auth } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: res.status, body: (await res.json().catch(() => null)) as T };
    },
    { method, url, body, auth },
  );
}

/** Le webhook Resend, signé façon Svix, posté directement à l'API (le corps brut compte pour la signature). */
async function emailRecu(page: Page, to: string, subject: string, options: { from?: string; attachmentsBase64?: { filename: string; contentType: string; contentBase64: string }[] } = {}) {
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `e2e-${unique()}`, from: options.from ?? "Négoce Dupont <ventes@dupont.example>", to: [to], subject, created_at: new Date().toISOString() } });
  const ts = Math.floor(Date.now() / 1000);
  const id = `msg_${unique()}`;
  const sig = createHmac("sha256", Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  // Le corps relu par le lecteur de test : l'enveloppe suffit (texte et pièces jointes passés par la boîte de test).
  if (options.attachmentsBase64) {
    await page.request.post(`${API}/v1/internal/test/email-recu`, { headers: { authorization: SECRET }, data: { subject, text: "Bonjour, voici notre devis. 1 200 € HT livré.", attachments: options.attachmentsBase64 } });
  }
  const res = await page.request.post(`${API}/v1/webhooks/resend`, { headers: { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" }, data: corps });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as { traite: boolean; rattache?: boolean; raison?: string; id?: string };
}

/** Un artisan inscrit par l'écran, l'écran de l'adresse vu ; rend l'entreprise et l'adresse affichée. */
async function inscrire(page: Page): Promise<{ entreprise: string; adresse: string }> {
  const entreprise = `Toitures ${unique()}`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  // L'écran dédié, mot pour mot.
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
  const adresse = (await page.getByLabel("Ton adresse Mobiiz").textContent())!.trim();
  expect(adresse).toMatch(/^toitures-[a-z0-9-]+@mobiiz\.test$/);
  await expect(page.getByText("C'est elle qui envoie tes demandes de prix. Les réponses des négoces arrivent ici, dans Mobiiz.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copier l'adresse" })).toBeVisible();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^(Bonjour Jean|Paie tes matériaux moins cher)/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
  return { entreprise, adresse };
}

/** Une liste validée, un négoce, une demande envoyée (par l'API) ; rend le chantier et la demande. */
async function demandeEnvoyee(page: Page): Promise<{ projectId: string; recipientId: string; etiquette: string }> {
  const q = await apiJson<{ id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "POST", "/v1/quantitatifs", { reference: "Dupont", adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] });
  expect(q.status).toBe(201);
  let current = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  const supplier = (await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name: "Négoce Dupont", email: "ventes@dupont.example" })).body;
  const created = await apiJson<{ id: string; recipients: { id: string }[] }>(page, "POST", `/v1/projects/${q.body.projetId}/price-requests`, { supplierIds: [supplier.id] });
  expect(created.status).toBe(201);
  const recipientId = created.body.recipients[0]!.id;
  const sent = await apiJson<{ recipients: { id: string; status: string; etiquette: string | null }[] }>(page, "POST", `/v1/price-request-recipients/${recipientId}/send`);
  expect(sent.status).toBe(200);
  const etiquette = sent.body.recipients.find((r) => r.id === recipientId)!.etiquette!;
  expect(etiquette).toMatch(/^[a-z2-9]{8}$/);
  return { projectId: q.body.projetId, recipientId, etiquette };
}

test("R7 : l'écran dédié, le bloc Compte (copier, modifier une fois), le rappel au premier envoi, la demande qui part de l'adresse", async ({ page }) => {
  const { adresse } = await inscrire(page);
  // Compte : le bloc « Mon adresse Mobiiz », avec « Donne-la à tes négoces ».
  await page.goto("/compte/adresse");
  const bloc = page.getByRole("region", { name: "Mon adresse Mobiiz" }).or(page.locator("#adresse"));
  await expect(bloc.getByLabel("Ton adresse Mobiiz")).toHaveText(adresse);
  await expect(bloc.getByText("Donne-la à tes négoces : tout ce qu'ils y envoient arrive ici.")).toBeVisible();
  await bloc.getByRole("button", { name: "Copier l'adresse" }).click();
  await expect(bloc.getByRole("button", { name: "Copiée" })).toBeVisible();
  // La changer une fois : un nom réservé refusé avec sa phrase, puis un nom libre.
  await bloc.getByRole("button", { name: "La modifier" }).click();
  await bloc.getByLabel("Nouvelle adresse (une seule fois)").fill("contact");
  await bloc.getByRole("button", { name: "Vérifier" }).click();
  await expect(bloc.getByText("Cette adresse est réservée.")).toBeVisible();
  const nouvelle = `martin-${unique()}`;
  await bloc.getByLabel("Nouvelle adresse (une seule fois)").fill(nouvelle);
  await bloc.getByRole("button", { name: "Vérifier" }).click();
  await expect(bloc.getByText("Libre.")).toBeVisible();
  await bloc.getByRole("button", { name: "Changer mon adresse" }).click();
  await expect(bloc.getByLabel("Ton adresse Mobiiz")).toHaveText(`${nouvelle}@mobiiz.test`);
  await expect(bloc.getByText(`Ancienne adresse, toujours valable : ${adresse}.`)).toBeVisible();
  await expect(bloc.getByRole("button", { name: "La modifier" })).toHaveCount(0);
  // Le rappel en une ligne au premier envoi, dans « À qui j'envoie ? ».
  const q = await apiJson<{ id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "POST", "/v1/quantitatifs", { reference: "Dupont", adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] });
  let current = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  expect((await apiJson(page, "POST", "/v1/suppliers", { name: "Négoce Dupont", email: "ventes@dupont.example" })).status).toBe(201);
  await page.goto(`/chantiers/${q.body.projetId}`);
  await page.getByRole("button", { name: /Envoyer au(x)? (fournisseur|négoce)|Demander les prix à mes négoces/ }).first().click();
  const feuille = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  await expect(feuille.getByRole("note")).toHaveText(`Les réponses arrivent dans Mobiiz, on te prévient. ${nouvelle}@mobiiz.test`);
  await feuille.getByRole("button", { name: "Continuer" }).click();
  // Lot final, point 4 : « Voici ce que ton négoce va recevoir », puis « Envoyer ».
  await page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" }).getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByRole("region", { name: "Fournisseurs" })).toBeVisible();
  // « PRÉVIENS TON NÉGOCE » (Greg, 13 décembre 2026) : juste après l'envoi, un écran court ; le SMS s'ouvre dans l'app
  // Messages avec le lien direct de réponse (Mobiiz n'envoie rien) ; « Je l'ai déjà prévenu » ; « Passer ».
  const previens = page.getByLabel("Préviens ton négoce");
  await expect(previens).toBeVisible();
  const sms = previens.getByRole("link", { name: "Envoyer le lien par SMS à Négoce Dupont" });
  const href = (await sms.getAttribute("href"))!;
  expect(href).toMatch(/^sms:/);
  expect(decodeURIComponent(href)).toMatch(/Bonjour, je viens de t'envoyer une demande de prix par Mobiiz\. Si tu ne la vois pas, regarde tes spams\. Le lien direct : https?:\/\/\S+\/chiffrer\/[\w-]+$/);
  // Sur ordinateur (souris), « Copier le message » passe devant le SMS (recette du 25 décembre 2026) ; jamais sur téléphone.
  await expect(previens.getByRole("button", { name: "Copier le message pour Négoce Dupont" })).toHaveCount(test.info().project.name === "ordinateur" ? 1 : 0);
  await expect(previens.getByRole("button", { name: "Je l'ai déjà prévenu" })).toBeVisible();
  await expect(previens.getByRole("link", { name: /L'appeler/ })).toHaveCount(0);
  // Le lien long passe à la ligne : jamais de défilement de côté.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `test-results/captures-negoces/${test.info().project.name}-previens.png`, fullPage: true });
  // Le lien du SMS ouvre bien la page du négoce, sans compte.
  const lienSms = decodeURIComponent(href).split("Le lien direct : ")[1]!;
  const n = await page.context().browser()!.newPage();
  await n.goto(lienSms.replace(/^https?:\/\/[^/]+/, ""));
  await expect(n.getByRole("heading", { name: "Demande de prix", level: 1 })).toBeVisible();
  await n.close();
  // Jamais deux propositions à la fois : la feuille « Mobiiz sur ton écran d'accueil » attend que cet écran soit fermé.
  await page.waitForTimeout(1500);
  await expect(page.getByRole("button", { name: "Plus tard" })).toHaveCount(0);
  await previens.getByRole("button", { name: "Passer" }).click();
  const plusTard = page.getByRole("button", { name: "Plus tard" });
  if (await plusTard.isVisible().catch(() => false)) await plusTard.click();
  await expect(page.getByLabel("Préviens ton négoce")).toHaveCount(0);
  // La demande est partie de l'adresse Mobiiz, « Répondre » vers l'adresse étiquetée, le repère dans l'objet.
  const mails = (await apiJson<{ emails: { to: string; subject: string; from: string | null; replyTo: string | null }[] }>(page, "GET", "/v1/internal/test/emails?to=ventes%40dupont.example", undefined, SECRET)).body.emails;
  expect(mails.length).toBeGreaterThan(0);
  const m = mails.at(-1)!;
  expect(m.from).toMatch(new RegExp(`^Toitures .* via Mobiiz <${nouvelle}@mobiiz\\.test>$`));
  expect(m.replyTo).toMatch(new RegExp(`^${nouvelle}\\+r[a-z2-9]{8}@mobiiz\\.test$`));
  expect(m.subject).toMatch(/\[réf\. [a-z2-9]{8}\]$/);
  // Au deuxième envoi, plus de rappel.
  await page.reload();
  await expect(page.getByRole("note")).toHaveCount(0);
});

test("lot final, points 1 à 4 : « Avant d'envoyer » une seule fois, l'aperçu fidèle au prénom du commercial, le message modifié, le mail parti à son nom", async ({ page }) => {
  // Ici on remplit l'identité à la main : le remplissage automatique des autres parcours est retiré.
  await page.removeLocatorHandler(page.getByRole("dialog", { name: "Avant d'envoyer" }));
  const { entreprise } = await inscrire(page);
  const q = await apiJson<{ id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "POST", "/v1/quantitatifs", { reference: "Dupont", adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] });
  let current = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  expect((await apiJson(page, "POST", "/v1/suppliers", { name: "Négoce Dupont", email: "paul@dupont.example", contactName: "Paul" })).status).toBe(201);
  await page.goto(`/chantiers/${q.body.projetId}`);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).first().click();
  // Point 1 : la première fois, SIRET, prénom (prérempli du compte ou de l'annuaire), portable ; la phrase de Greg.
  const identite = page.getByRole("dialog", { name: "Avant d'envoyer" });
  await expect(identite.getByText("Ton négoce reçoit la demande au nom de ton entreprise, il doit te reconnaître.")).toBeVisible();
  await identite.getByLabel("SIRET de ton entreprise").fill("73282932000074");
  if (!(await identite.getByLabel("Ton prénom").inputValue())) await identite.getByLabel("Ton prénom").fill("Jean");
  await identite.getByLabel("Ton portable").fill("06 12 34 56 78");
  await identite.getByRole("button", { name: "Continuer" }).click();
  // « À qui j'envoie ? » avec la phrase du ton, puis l'aperçu.
  const qui = page.getByRole("dialog", { name: "À qui j'envoie ?" });
  await expect(qui.getByText("Mets tes négoces en concurrence. Un négoce sérieux répond, et tu sauras vite qui tient la route.")).toBeVisible();
  await qui.getByRole("button", { name: "Continuer" }).click();
  const recoit = page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" });
  const mail = recoit.getByLabel("Le mail à ton négoce");
  await expect(mail).toContainText(`Objet : ${entreprise} : demande de prix`);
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
  // Point 4 : seul le texte libre se modifie ; « Le tutoyer » ; un seul bouton principal.
  await recoit.getByRole("button", { name: "Modifier le message" }).click();
  await recoit.getByLabel("Ton message").fill("Pouvez-vous me chiffrer ces chatières pour vendredi ?");
  await recoit.getByRole("button", { name: "Garder ce message" }).click();
  await expect(mail).toContainText("Pouvez-vous me chiffrer ces chatières pour vendredi ?");
  await recoit.getByRole("button", { name: "Le tutoyer" }).click();
  await expect(mail).toContainText("réponds simplement à cet e-mail avec ton devis");
  await recoit.getByRole("button", { name: "Le vouvoyer" }).click();
  await expect(mail).toContainText("Bonjour,");
  await recoit.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByRole("region", { name: "Fournisseurs" })).toBeVisible();
  // Point 3 et 5 : expéditeur « Entreprise via Mobiiz », le texte et le HTML, le message gardé.
  const mails = (await apiJson<{ emails: { subject: string; from: string | null; text: string; html?: string | null }[] }>(page, "GET", "/v1/internal/test/emails?to=paul%40dupont.example", undefined, SECRET)).body.emails;
  const m = mails.at(-1)!;
  expect(m.from).toMatch(new RegExp(`^${entreprise} via Mobiiz <`));
  expect(m.subject).toContain(`${entreprise} : demande de prix`);
  expect(m.text).toContain("Pouvez-vous me chiffrer ces chatières pour vendredi ?");
  // Asked once : la deuxième fois, plus d'« Avant d'envoyer » ; l'identité se change dans Profil.
  await page.goto("/compte/entreprise");
  await expect(page.getByLabel("Ton identité auprès des négoces")).toContainText("SIRET 73282932000074");
});

test("brouillon de l'envoi aux négoces (correction du 30 octobre, point 2) : quitté sur l'aperçu, repris sur l'aperçu", async ({ page }) => {
  await inscrire(page);
  const q = await apiJson<{ id: string; projetId: string; questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "POST", "/v1/quantitatifs", { reference: "Dupont", adresse: "12 rue de Siam, 29200 Brest", lignes: [{ libelle: "Chatière de ventilation", quantite: "4", unite: "u" }] });
  let current = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  expect((await apiJson(page, "POST", "/v1/suppliers", { name: "Négoce Dupont", email: "ventes@dupont.example", contactName: "Paul" })).status).toBe(201);
  await page.goto(`/chantiers/${q.body.projetId}`);
  await page.getByRole("button", { name: "Demander les prix à mes négoces" }).first().click();
  await page.getByRole("dialog", { name: "À qui j'envoie ?" }).getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" }).getByLabel("Le mail à ton négoce")).toContainText("Bonjour,");
  // L'app fermée puis rouverte (la feuille d'envoi est en plein écran) : la demande reprend sur l'aperçu.
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" }).getByLabel("Le mail à ton négoce")).toContainText("Bonjour,");
  // Et l'accueil la propose (accueil premium, 20 novembre 2026) : « Mon activité », une demande de prix « À terminer », « Continuer ».
  await page.goto("/");
  // Sur téléphone (Greg, 11 décembre 2026) : « À traiter », en carte noire.
  const tel = (page.viewportSize()?.width ?? 1280) < 1024;
  const afaire = page.getByRole("region", { name: tel ? "À traiter" : "Mon activité", exact: true });
  await afaire.getByRole("link", { name: tel ? /^Continuer : Demande de prix, / : /^Continuer : Demande de prix, .*À terminer$/ }).click();
  await page.waitForURL(new RegExp(`/chantiers/${q.body.projetId}$`));
  const recoit2 = page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" });
  await recoit2.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(page.getByRole("region", { name: "Fournisseurs" })).toBeVisible();
  // Envoyée : plus rien à reprendre.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "À reprendre" })).toHaveCount(0);
});

test("R7 : la réponse du négoce arrive sur le chantier avec son PDF ; sans repère, l'adresse du négoce range toute seule ; un e-mail inconnu se relie dans le message, en un geste, avec « Annuler »", async ({ page }) => {
  const { adresse } = await inscrire(page);
  const nom = adresse.replace(/@.*$/, "");
  const { projectId, recipientId, etiquette } = await demandeEnvoyee(page);
  // « Répondre » du négoce : l'adresse étiquetée.
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>").toString("base64");
  const r1 = await emailRecu(page, `${nom}+r${etiquette}@mobiiz.test`, "Re: votre demande", { attachmentsBase64: [{ filename: "devis-dupont.pdf", contentType: "application/pdf", contentBase64: pdf }] });
  expect(r1).toMatchObject({ traite: true, rattache: true });
  await page.goto(`/chantiers/${projectId}#fournisseurs`);
  // Points 7 et 8 (Greg, 28 octobre 2026) : plus de lecture IA ; un seul bouton principal, « Voir le devis reçu ».
  const fournisseurs = page.getByRole("region", { name: "Fournisseurs" });
  await expect(page.getByRole("region", { name: "Suivi du chantier" })).toContainText("1 devis reçu sur 1 demande.");
  await expect(page.getByText(/n'a pas pu être lu/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Réessayer|Comparer les offres|Voir l'offre reçue)$/ })).toHaveCount(0);
  await expect(fournisseurs.getByText("Devis reçu").first()).toBeVisible();
  await fournisseurs.getByRole("button", { name: "Voir le devis reçu" }).click();
  const feuille = page.getByRole("dialog", { name: "Devis reçu" });
  const carte = feuille.getByLabel("Devis de Négoce Dupont");
  // « Négoce Dupont t'a répondu · 28 oct. à 8 h 31 », la première ligne du message, sans l'objet ni de nom de fichier.
  await expect(carte.getByText(/^Négoce Dupont t'a répondu · \d+ \S+ à \d+ h \d{2}$/)).toBeVisible();
  await expect(carte.getByText("Bonjour, voici notre devis. 1 200 € HT livré.")).toBeVisible();
  await expect(carte.getByText(/Re: votre demande|devis-dupont\.pdf/)).toHaveCount(0);
  await carte.getByRole("button", { name: "Ouvrir le devis (PDF)" }).click();
  await expect(page.getByRole("dialog", { name: /^Devis Négoce Dupont/ })).toBeVisible();
  await page.getByRole("button", { name: "Fermer le document" }).click();
  // « Commander », puis la confirmation : la demande passe à « Commandé », sans bouton principal.
  await carte.getByRole("button", { name: "Commander" }).click();
  // Greg, 16 novembre 2026 : la date de livraison souhaitée se choisit avant de confirmer.
  await page.getByRole("dialog", { name: "Confirmer la commande" }).getByLabel("Date de livraison souhaitée").fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole("dialog", { name: "Confirmer la commande" }).getByRole("button", { name: "Confirmer la commande" }).click();
  await expect(fournisseurs.getByRole("status", { name: "Commandé" })).toContainText("Commandé chez Négoce Dupont.");
  await expect(fournisseurs.getByRole("button", { name: /^Voir les? devis reçus?$/ })).toHaveCount(0);
  // A (Greg, 11 décembre 2026) : sans repère, l'adresse exacte du négoce et une seule demande possible (déjà répondue,
  // envoyée il y a moins de 30 jours : la suite du même fil) : rangé tout seul, « rangé par Mobiiz ».
  const r2 = await emailRecu(page, `${nom}@mobiiz.test`, "Notre offre spéciale", { from: "Négoce Dupont <ventes@dupont.example>", attachmentsBase64: [] });
  expect(r2).toMatchObject({ traite: true });
  await page.goto(`/messages/negoce/${r2.id}`);
  await expect(page.getByText("· rangé par Mobiiz")).toBeVisible();
  await expect(page.getByRole("region", { name: "Relier à une demande" })).toHaveCount(0);
  // « ··· » › « Changer de demande » : le même bandeau, toujours possible.
  await page.getByRole("button", { name: "Plus d'actions sur ce message" }).click();
  await page.getByRole("menuitem", { name: "Changer de demande" }).click();
  await expect(page.getByRole("region", { name: "Relier à une demande" })).toContainText("Cette réponse va avec quelle autre demande ?");
  await page.getByRole("region", { name: "Relier à une demande" }).getByRole("button", { name: "Fermer" }).click();
  // B : un e-mail inconnu est un message normal, à sa date, avec la pastille « ? » ; D : le bandeau « Voir » filtre la liste.
  const r3 = await emailRecu(page, `${nom}@mobiiz.test`, "Question livraison", { from: "Comptoir <comptoir@ailleurs.example>", attachmentsBase64: [] });
  expect(r3).toMatchObject({ traite: true, rattache: false });
  await page.goto("/messages");
  const bandeau = page.getByRole("region", { name: "E-mails à relier" });
  await expect(bandeau).toContainText("1 e-mail que Mobiiz n'a pas su relier à une demande");
  await bandeau.getByRole("button", { name: "Voir" }).click();
  await expect(page).toHaveURL(/\/messages/);
  const liste = page.getByRole("list", { name: "Messages reçus" });
  await expect(liste.getByRole("listitem")).toHaveCount(1);
  await liste.getByRole("link", { name: /E-mail à relier à une demande, Comptoir/ }).click();
  // C : le message se lit tout de suite ; le bandeau propose la demande en un geste, date en mots.
  const relier = page.getByRole("region", { name: "Relier à une demande" });
  await expect(relier).toContainText("Cette réponse va avec quelle demande ?");
  await expect(page.getByText("Bonjour, voici notre devis. 1 200 € HT livré.").first()).toBeVisible();
  const choix = relier.getByRole("list", { name: "Demandes proposées" }).getByRole("button").first();
  await expect(choix).toContainText("Négoce Dupont");
  await expect(choix).not.toContainText(/\d{4}-\d{2}-\d{2}/);
  await choix.click();
  const toast = page.getByRole("status").filter({ hasText: /^Rangé avec / });
  await expect(toast).toBeVisible();
  await expect(relier).toHaveCount(0);
  // « Annuler » : l'e-mail redevient à relier.
  await toast.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("region", { name: "Relier à une demande" })).toBeVisible();
  await page.getByRole("region", { name: "Relier à une demande" }).getByRole("list", { name: "Demandes proposées" }).getByRole("button").first().click();
  await expect(page.getByRole("region", { name: "Relier à une demande" })).toHaveCount(0);
  // ANCIEN SUPPRIMÉ : l'écran « Réponses à classer » n'existe plus ; son adresse mène à Messages.
  await page.goto("/recus");
  await page.waitForURL(/\/messages\?a-relier=1/);
  await expect(page.getByRole("heading", { name: "Réponses à classer" })).toHaveCount(0);
  await expect(page.getByText("Rien à classer")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "E-mails à relier" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // L'artisan a été prévenu par l'e-mail unique de notification (Greg, 6 décembre 2026), à son adresse personnelle.
  const avis = (await apiJson<{ emails: { to: string; subject: string }[] }>(page, "GET", `/v1/internal/test/emails?to=${encodeURIComponent("")}`, undefined, SECRET)).body.emails.filter((e) => /^Tu as (un nouveau message|\d+ nouveaux messages)( d'un négoce)? sur Mobiiz$/.test(e.subject));
  expect(avis.length).toBeGreaterThanOrEqual(1);
  expect(avis[0]!.to).toMatch(/^artisan-.*@example\.fr$/);
  expect(recipientId).toBeTruthy();
});
