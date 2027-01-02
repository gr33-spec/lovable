import { createHmac } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * LA PAGE DU NÉGOCE, LE DEVIS PDF D'ABORD (Greg, 11 décembre 2026 : « presque tous font leur devis dans leur logiciel et
 * envoient un PDF ; ils ne rempliront pas un formulaire ligne par ligne »). En haut, le résumé du chantier et « Voir la
 * demande (PDF) » ; l'action principale « Déposer mon devis PDF » (PDF ou photo, type vérifié, un mot facultatif), sans
 * compte ; la saisie des prix repliée en plan B ; « J'ai besoin d'une précision » et « Je ne peux pas chiffrer » en liens.
 * Côté artisan, le devis déposé OU reçu par e-mail arrive dans Messages, rangé avec sa demande, et s'ouvre d'un toucher.
 * Ancien supprimé : les trois boutons « Votre réponse », dont « Je vais répondre » (route 404).
 */
const SECRET = "Bearer e2e-secret-de-la-tache";
const WEBHOOK_SECRET = "whsec_ZTJlLXNlY3JldC1kdS13ZWJob29rLTAwMDA=";
const API = "http://localhost:4000";
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.CAPTURES_DEVIS_NEGOCE ?? null;
const PDF = fs.readFileSync(path.join(__dirname, "fixtures", "devis-fournisseur-2.pdf"));

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Avant d'envoyer" }), async () => {
    const d = page.getByRole("dialog", { name: "Avant d'envoyer" });
    await d.getByLabel("SIRET de ton entreprise").fill("73282932000074");
    if (!(await d.getByLabel("Ton prénom").inputValue())) await d.getByLabel("Ton prénom").fill("Jean");
    await d.getByLabel("Ton portable").fill("06 12 34 56 78");
    await d.getByRole("button", { name: "Continuer" }).click();
    await d.waitFor({ state: "detached" });
  });
});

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

async function inscrire(page: Page): Promise<string> {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill("BATI invest");
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  const adresse = (await page.getByLabel("Ton adresse Mobiiz").textContent())!.trim();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
  return adresse.split("@")[0]!;
}

/** Une liste validée (quatre lignes, dont « u » et des longueurs), envoyée à deux négoces ; rend les liens de chiffrage. */
async function demandeEnvoyee(page: Page) {
  expect((await apiJson(page, "PATCH", "/v1/company/profile", { phone: "06 12 34 56 78" })).status).toBe(200);
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", {
    reference: "Le Goff",
    adresse: "3 rue du Port, 22500 Paimpol",
    lignes: [
      { libelle: "Tuiles HP10", quantite: "1251", unite: "pièces" },
      { libelle: "Liteaux 27×40", quantite: "562", unite: "m" },
      { libelle: "Chatières", quantite: "4", unite: "u" },
      { libelle: "Jeux de coudes", quantite: "2", unite: "u" },
    ],
  });
  expect(q.status).toBe(201);
  let current = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  const negoces = [`ventes-${unique()}@tuilerie.example`, `devis-${unique()}@materiaux.example`];
  const ids: string[] = [];
  for (const [i, email] of negoces.entries()) ids.push((await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name: i === 0 ? "Tuilerie de l'Ouest" : "Matériaux Dupont", email })).body.id);
  const created = await apiJson<{ id: string; recipients: { id: string; supplier: { email: string; name: string } }[] }>(page, "POST", `/v1/projects/${q.body.projetId}/price-requests`, { supplierIds: ids });
  expect(created.status).toBe(201);
  const sorties: { nom: string; email: string; recipientId: string; etiquette: string; jeton: string; texte: string }[] = [];
  for (const r of created.body.recipients) {
    const sent = await apiJson<{ recipients: { id: string; etiquette: string | null }[] }>(page, "POST", `/v1/price-request-recipients/${r.id}/send`);
    expect(sent.status).toBe(200);
    const mails = await page.evaluate(async (to) => (await (await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: "Bearer e2e-secret-de-la-tache" } })).json()).emails as { text: string }[], r.supplier.email);
    const texte = mails.at(-1)!.text;
    sorties.push({ nom: r.supplier.name, email: r.supplier.email, recipientId: r.id, etiquette: sent.body.recipients.find((x) => x.id === r.id)!.etiquette!, jeton: /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)![1]!, texte });
  }
  return { projectId: q.body.projetId, requestId: created.body.id, negoces: sorties };
}

/** La réponse d'un négoce par e-mail (webhook signé, PDF joint passé par la boîte de test). */
async function reponseParEmail(page: Page, to: string, from: string) {
  await page.request.post(`${API}/v1/internal/test/email-recu`, { headers: { authorization: SECRET }, data: { subject: "Re: demande de prix", text: "Bonjour, voici notre devis.", attachments: [{ filename: "devis-dupont.pdf", contentType: "application/pdf", contentBase64: PDF.toString("base64") }] } });
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `e2e-${unique()}`, from: `Matériaux Dupont <${from}>`, to: [to], subject: "Re: demande de prix", created_at: new Date().toISOString() } });
  const ts = Math.floor(Date.now() / 1000);
  const id = `msg_${unique()}`;
  const sig = createHmac("sha256", Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  const res = await page.request.post(`${API}/v1/webhooks/resend`, { headers: { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" }, data: corps });
  expect(res.status(), await res.text()).toBe(200);
}

async function capture(p: Page, nom: string, projet: string) {
  if (!CAPTURES) return;
  fs.mkdirSync(CAPTURES, { recursive: true });
  await p.screenshot({ path: path.join(CAPTURES, `${projet}-${nom}.png`), fullPage: true });
}

test("PAGE DU NÉGOCE, LE PDF D'ABORD : résumé, « Voir la demande (PDF) », dépôt du devis (double clic, mauvais fichier), plan B replié, liens ; le devis déposé ET le devis par e-mail arrivent dans Messages ; « Je vais répondre » n'existe plus", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  const adresse = await inscrire(page);
  const { negoces } = await demandeEnvoyee(page);
  const tuilerie = negoces.find((x) => x.nom === "Tuilerie de l'Ouest");
  const dupont = negoces.find((x) => x.nom === "Matériaux Dupont");

  // L'e-mail de demande dit la même chose que la page : « répondez avec votre devis PDF », ou déposez-le.
  expect(tuilerie!.texte).toContain("Pour répondre : répondez simplement à cet e-mail avec votre devis PDF en pièce jointe, ou déposez-le sur cette page (sans compte) :");
  expect(tuilerie!.texte).not.toMatch(/chiffrez en ligne/);

  // LE NÉGOCE (un autre navigateur, sans compte).
  const contexte = await browser.newContext({ viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  const n = await contexte.newPage();
  await n.goto(`/chiffrer/${tuilerie!.jeton}`);
  await expect(n.getByRole("heading", { name: "Demande de prix", level: 1 })).toBeVisible();
  await expect(n.getByText("BATI invest vous demande un prix")).toBeVisible();
  const resume = n.getByRole("region", { name: "Le chantier" });
  await expect(resume).toContainText("Paimpol");
  await expect(resume).toContainText(/Demande du \d{1,2}(er)? \S+ \d{4}/);
  await expect(resume.getByRole("link", { name: /06 12 34 56 78/ })).toHaveAttribute("href", "tel:0612345678");
  const voirPdf = resume.getByRole("link", { name: "Voir la demande (PDF)" });
  await expect(voirPdf).toHaveAttribute("href", new RegExp(`/v1/public/chiffrer/${tuilerie!.jeton}/demande\\.pdf$`));
  const pdf = await n.request.get(`${API}/v1/public/chiffrer/${tuilerie!.jeton}/demande.pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  // La liste sous le résumé : quantité et unité en toutes lettres, jamais « u ».
  const liste = resume.getByRole("list", { name: "Les articles demandés" });
  await expect(liste.getByRole("listitem")).toHaveCount(4);
  await expect(liste).toContainText("4 pièces");
  await expect(liste).toContainText("2 pièces");
  await expect(liste).toContainText("562 m");
  await expect(liste).not.toContainText(/\d u\b/);
  // L'action principale ; les trois boutons « Votre réponse » n'existent plus.
  for (const ancien of ["Je vais répondre"]) await expect(n.getByRole("button", { name: ancien })).toHaveCount(0);
  await expect(n.getByRole("region", { name: "Votre réponse" })).toHaveCount(0);
  const depot = n.getByRole("region", { name: "Votre devis" });
  await expect(depot.getByText("Ou répondez simplement à l'e-mail avec votre devis en pièce jointe.")).toBeVisible();
  // Pas de case : une ligne discrète, avec le lien des conditions négoces.
  await expect(depot.getByText(/En déposant votre devis, vous acceptez les/)).toBeVisible();
  await expect(depot.getByRole("link", { name: "conditions" })).toHaveAttribute("href", "/conditions-negoce");
  await expect(depot.getByRole("checkbox")).toHaveCount(0);
  await expect(n.getByRole("button", { name: "J'ai besoin d'une précision" })).toBeVisible();
  await expect(n.getByRole("button", { name: "Je ne peux pas chiffrer" })).toBeVisible();
  // Le plan B est replié.
  await expect(n.getByRole("textbox", { name: /Prix unitaire HT de Tuiles HP10/ })).toHaveCount(0);
  await capture(n, "1-page", info.project.name);
  expect(await n.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(n.viewportSize()!.width);

  // Échap sur « J'ai besoin d'une précision » : le panneau se ferme, le focus revient au bouton (rejeu du 25 décembre 2026).
  await n.getByRole("button", { name: "J'ai besoin d'une précision" }).click();
  await n.getByLabel("Votre question").press("Escape");
  await expect(n.getByLabel("Votre question")).toHaveCount(0);
  await expect(n.getByRole("button", { name: "J'ai besoin d'une précision" })).toBeFocused();
  // Un fichier vide : dit tout de suite, rien ne part.
  const choisir = depot.locator('input[type="file"]');
  await choisir.setInputFiles({ name: "vide.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(0) });
  await expect(depot.getByRole("alert")).toHaveText("Ce fichier est vide. Choisissez-en un autre.");
  // Un fichier qui n'est ni un PDF ni une photo : refusé, en clair.
  await choisir.setInputFiles({ name: "devis.pdf", mimeType: "application/pdf", buffer: Buffer.from("ceci n'est pas un pdf") });
  await depot.getByRole("button", { name: "Envoyer mon devis" }).click();
  await expect(depot.getByRole("alert")).toHaveText("Format non accepté : envoyez un PDF ou une photo (JPEG ou PNG).");
  // Le bon fichier, un mot ; un double clic n'envoie qu'une fois.
  await choisir.setInputFiles({ name: "Devis 2026-118.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(depot.getByText("Devis 2026-118.pdf")).toBeVisible();
  await depot.getByLabel("Un mot pour l'artisan (facultatif)").fill("Tuiles dispo sous 5 jours, livraison offerte.");
  await capture(n, "2-fichier-choisi", info.project.name);
  await depot.getByRole("button", { name: "Envoyer mon devis" }).dblclick();
  await expect(n.getByRole("heading", { name: "Devis envoyé à BATI invest" })).toBeVisible();
  await expect(n.getByText("BATI invest vous recontacte directement.")).toBeVisible();
  // REJEU DU 25 DÉCEMBRE 2026 : la confirmation est À L'ÉCRAN (avant : au-dessus, sur un petit écran) et a le focus ;
  // elle dit le fichier et la date.
  const envoye = n.getByRole("heading", { name: "Devis envoyé à BATI invest" });
  await expect(envoye).toBeInViewport({ ratio: 1 });
  await expect(envoye).toBeFocused();
  await expect(n.getByTestId("devis-envoye-detail")).toHaveText(/^Devis 2026-118\.pdf · envoyé le \d{1,2}(er)? \S+ \d{4} à \d{2}:\d{2}$/);
  await capture(n, "3-devis-envoye", info.project.name);
  // « Envoyer une version corrigée » se quitte par « Annuler » : le devis envoyé reste affiché.
  await n.getByRole("button", { name: "Envoyer une version corrigée" }).click();
  await expect(envoye).toHaveCount(0);
  await n.getByRole("region", { name: "Votre devis" }).getByRole("button", { name: "Annuler" }).click();
  await expect(envoye).toBeVisible();
  // L'e-mail de confirmation au négoce (boîte de test, jamais un vrai e-mail).
  const confirmations = await page.evaluate(async (to) => (await (await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: "Bearer e2e-secret-de-la-tache" } })).json()).emails as { subject: string; text: string }[], tuilerie!.email);
  expect(confirmations.filter((m) => m.subject === "Devis bien reçu · BATI invest")).toHaveLength(1);
  // Rechargée, la page dit toujours que le devis est parti.
  await n.reload();
  await expect(n.getByRole("heading", { name: "Devis envoyé à BATI invest" })).toBeVisible();
  // « RECEVOIR LES PROCHAINES DEMANDES… » (Greg, 13 décembre 2026) : en un geste, l'e-mail connu, le département du
  // chantier coché d'office, ses métiers, le consentement explicite ; « Oui » grisé sans la case.
  const abo = n.getByLabel("Recevoir les prochaines demandes");
  await expect(abo.getByText("Recevoir les prochaines demandes des artisans de votre secteur ?")).toBeVisible();
  await expect(abo.getByText(`Avec votre adresse ${tuilerie!.email}.`, { exact: false })).toBeVisible();
  const oui = abo.getByRole("button", { name: "Oui, recevoir les demandes" });
  await expect(oui).toBeDisabled();
  await abo.getByRole("checkbox", { name: /J'accepte de recevoir par e-mail les demandes de prix/ }).check();
  await capture(n, "3b-abonnement", info.project.name);
  await oui.click();
  await expect(n.getByRole("status").filter({ hasText: /^C'est fait\. Vous recevrez par e-mail les demandes des artisans de votre secteur\./ })).toBeVisible();
  // Ancien supprimé : « Créer mon compte négoce ».
  await expect(n.getByRole("link", { name: "Créer mon compte négoce" })).toHaveCount(0);
  await n.reload();
  await expect(n.getByLabel("Recevoir les prochaines demandes")).toHaveCount(0);

  // « Je vais répondre » : la route est supprimée.
  const ancienne = await n.request.post(`${API}/v1/public/chiffrer/${tuilerie!.jeton}/intention`);
  expect(ancienne.status()).toBe(404);

  // LE PLAN B, sur l'autre lien : déplié, l'unité du prix à côté de chaque champ, le compte des articles chiffrés.
  await n.goto(`/chiffrer/${dupont!.jeton}`);
  await n.getByRole("button", { name: "Pas de devis PDF ? Saisir mes prix ici" }).click();
  await expect(n.getByText("€ / pièce").first()).toBeVisible();
  await expect(n.getByText("€ / m", { exact: true })).toBeVisible();
  await expect(n.getByText("0 article chiffré sur 4")).toBeVisible();
  await n.getByRole("textbox", { name: "Prix unitaire HT de Tuiles HP10" }).fill("1,10");
  await expect(n.getByText("1 article chiffré sur 4")).toBeVisible();
  await expect(n.getByText(/Disponibilité/)).toHaveCount(0);
  // Minimum de commande et déchargement : repliés.
  await expect(n.getByLabel("Minimum de commande HT (€), s'il existe")).toHaveCount(0);
  await n.getByRole("button", { name: "Minimum de commande, déchargement" }).click();
  await expect(n.getByLabel("Minimum de commande HT (€), s'il existe")).toBeVisible();
  await capture(n, "4-plan-b", info.project.name);
  await contexte.close();

  // L'AUTRE CHEMIN : Matériaux Dupont répond par e-mail, son devis en pièce jointe.
  await reponseParEmail(page, `${adresse}+r${dupont!.etiquette}@mobiiz.test`, dupont!.email);

  // CÔTÉ ARTISAN : les deux devis dans Messages, rangés avec la demande, qui s'ouvrent d'un toucher.
  await page.goto("/messages");
  const chantier = page.getByRole("button", { name: /Négoce · .*2 réponses sur 2/ });
  await expect(chantier).toBeVisible();
  await chantier.click();
  await page.getByRole("link", { name: /^Tuilerie de l'Ouest/ }).click();
  const zone = info.project.name === "ordinateur" ? page.getByRole("region", { name: "Message ouvert" }) : page;
  await expect(zone.getByText("Tuiles dispo sous 5 jours, livraison offerte.")).toBeVisible();
  await expect(zone.getByText("Devis 2026-118.pdf")).toBeVisible();
  await capture(page, "5-messages-depose", info.project.name);
  await page.goto("/messages");
  // Le chantier reste déplié d'une visite à l'autre (« Retour ramène au même endroit ») : on ne le replie pas.
  const encore = page.getByRole("button", { name: /Négoce · .*2 réponses sur 2/ });
  if ((await encore.getAttribute("aria-expanded")) !== "true") await encore.click();
  await page.getByRole("link", { name: /^Matériaux Dupont/ }).click();
  await expect(zone.getByText("devis-dupont.pdf")).toBeVisible();
  await capture(page, "6-messages-email", info.project.name);
});

test("UN VRAI GROS DEVIS (Greg, 12 décembre 2026, iPhone : « Devis Morellec .pdf » refusé par « Un problème est survenu ») : 7 Mo partent en morceaux, « Devis envoyé », l'e-mail de confirmation, le devis dans Messages ; le refus 413 de la plateforme se dit en clair et part en signalement", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  await inscrire(page);
  const { negoces } = await demandeEnvoyee(page);
  const tuilerie = negoces.find((x) => x.nom === "Tuilerie de l'Ouest")!;
  const dupont = negoces.find((x) => x.nom === "Matériaux Dupont")!;
  const contexte = await browser.newContext({ viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  const n = await contexte.newPage();

  // 1. Le refus de la plateforme (Vercel, au-delà de 4,5 Mo) tel qu'il arrive : 413, en JSON, code « 413 ».
  await n.route("**/v1/public/chiffrer/*/devis", (r) => r.fulfill({ status: 413, contentType: "application/json", body: '{"error": {"code": "413", "message": "Request Entity Too Large"}}' }));
  const signalements: string[] = [];
  n.on("request", (r) => {
    if (r.url().endsWith("/v1/public/signalements") && r.method() === "POST") signalements.push(r.postData() ?? "");
  });
  await n.goto(`/chiffrer/${dupont.jeton}`);
  const depot = n.getByRole("region", { name: "Votre devis" });
  await depot.locator('input[type="file"]').setInputFiles({ name: "Devis Morellec .pdf", mimeType: "application/pdf", buffer: Buffer.concat([PDF, Buffer.alloc(200_000)]) });
  await depot.getByRole("button", { name: "Envoyer mon devis" }).click();
  await expect(depot.getByRole("alert")).toHaveText("Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger, ou répondez à l'e-mail avec le devis en pièce jointe.");
  await expect(n.getByText(/Tes données|réessaie/)).toHaveCount(0);
  await expect.poll(() => signalements.length).toBe(1);
  expect(signalements[0]).toMatch(/Dépôt de devis échoué.*413.*Devis Morellec \.pdf/);
  expect(signalements[0]).not.toContain(dupont.jeton);
  await n.unroute("**/v1/public/chiffrer/*/devis");

  // 2. Le vrai parcours : un PDF de 7 Mo d'un logiciel de devis, au nom avec un espace avant « .pdf ».
  const gros = Buffer.concat([PDF, Buffer.alloc(7 * 1024 * 1024, 32), Buffer.from("\n%%EOF\n")]);
  const morceaux: number[] = [];
  n.on("request", (r) => {
    if (r.url().includes("/devis/morceau")) morceaux.push(r.postDataBuffer()?.length ?? 0);
  });
  await n.goto(`/chiffrer/${tuilerie.jeton}`);
  await depot.locator('input[type="file"]').setInputFiles({ name: "Devis Morellec .pdf", mimeType: "application/pdf", buffer: gros });
  await depot.getByLabel("Un mot pour l'artisan (facultatif)").fill("Bonjour, ci joint ton devis\nCordialement\nGreg");
  await depot.getByRole("button", { name: "Envoyer mon devis" }).click();
  await expect(n.getByRole("heading", { name: "Devis envoyé à BATI invest" })).toBeVisible({ timeout: 60_000 });
  // Trois morceaux, chacun sous la limite de 4,5 Mo de la plateforme.
  expect(morceaux).toHaveLength(3);
  for (const m of morceaux) expect(m).toBeLessThan(4.5 * 1024 * 1024);
  await capture(n, "7-gros-devis-envoye", info.project.name);
  const confirmations = await page.evaluate(async (to) => (await (await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: "Bearer e2e-secret-de-la-tache" } })).json()).emails as { subject: string }[], tuilerie.email);
  expect(confirmations.filter((m) => m.subject === "Devis bien reçu · BATI invest")).toHaveLength(1);
  await contexte.close();

  // 3. Côté artisan : dans Messages, le mot et le PDF, qui s'ouvre.
  await page.goto("/messages");
  const chantier = page.getByRole("button", { name: /Négoce · .*1 réponse sur 2/ });
  if ((await chantier.getAttribute("aria-expanded")) !== "true") await chantier.click();
  await page.getByRole("link", { name: /^Tuilerie de l'Ouest/ }).click();
  const zone = info.project.name === "ordinateur" ? page.getByRole("region", { name: "Message ouvert" }) : page;
  await expect(zone.getByText("Bonjour, ci joint ton devis")).toBeVisible();
  await expect(zone.getByText("Devis Morellec.pdf")).toBeVisible();
  await capture(page, "8-gros-devis-messages", info.project.name);
});

test("PHOTO D'IPHONE EN HEIC (Greg, 12 décembre 2026 : « ne refuse pas les photos iPhone ») : le champ n'accepte que PDF, JPEG et PNG (Safari convertit alors la photo prise à l'appareil) ; une photo HEIC choisie quand même est convertie en JPEG avant l'envoi ; illisible, une phrase claire", async ({ page, browser }, info) => {
  await inscrire(page);
  const { negoces } = await demandeEnvoyee(page);
  const tuilerie = negoces.find((x) => x.nom === "Tuilerie de l'Ouest")!;
  const contexte = await browser.newContext({ viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  const n = await contexte.newPage();
  await n.goto(`/chiffrer/${tuilerie.jeton}`);
  const depot = n.getByRole("region", { name: "Votre devis" });
  const champ = depot.locator('input[type="file"]');
  await expect(champ).toHaveAttribute("accept", "application/pdf,image/jpeg,image/png");
  // Illisible par le navigateur : jamais l'envoi d'un fichier que le serveur refuserait, une phrase qui dit quoi faire.
  await champ.setInputFiles({ name: "IMG_0002.HEIC", mimeType: "image/heic", buffer: Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypheic"), Buffer.alloc(64)]) });
  await expect(depot.getByRole("alert")).toContainText("Cette photo (format HEIC) n'a pas pu être lue.");
  // Lisible (Safari lit le HEIC ; ici, Chromium lit le contenu) : convertie en JPEG avant l'envoi.
  // Une vraie photo de devis pèse plus de 12 Ko (sous ce poids, une image passe pour une signature d'e-mail) : faite ici.
  const photo = await n.evaluate(() => {
    const t = document.createElement("canvas");
    t.width = 900;
    t.height = 1200;
    const c = t.getContext("2d")!;
    for (let y = 0; y < 1200; y += 6) for (let x = 0; x < 900; x += 6) {
      c.fillStyle = `rgb(${(x * 7 + y * 3) % 255},${(x * y) % 255},${(y * 11) % 255})`;
      c.fillRect(x, y, 6, 6);
    }
    return t.toDataURL("image/jpeg", 0.9).split(",")[1]!;
  });
  await champ.setInputFiles({ name: "IMG_0001.HEIC", mimeType: "image/heic", buffer: Buffer.from(photo, "base64") });
  await expect(depot.getByText("IMG_0001.jpg")).toBeVisible();
  await depot.getByRole("button", { name: "Envoyer mon devis" }).click();
  await expect(n.getByRole("heading", { name: "Devis envoyé à BATI invest" })).toBeVisible();
  await contexte.close();
  // Côté artisan : la photo est arrivée en JPEG, dans Messages, sous « Devis <négoce> <date>.jpg ».
  await page.goto("/messages");
  const chantier = page.getByRole("button", { name: /Négoce · .*1 réponse sur 2/ });
  if ((await chantier.getAttribute("aria-expanded")) !== "true") await chantier.click();
  await page.getByRole("link", { name: /^Tuilerie de l'Ouest/ }).click();
  const zone = info.project.name === "ordinateur" ? page.getByRole("region", { name: "Message ouvert" }) : page;
  await expect(zone.getByText(/^Devis Tuilerie de l'Ouest \d{2}-\d{2}-\d{4}\.jpg$/)).toBeVisible();
});


test("ESPACE NÉGOCE, CONNEXION (rejeu du 25 décembre 2026) : une adresse mal écrite se dit clairement, jamais « Ça n'a pas marché »", async ({ page }) => {
  await page.goto("/negoce/connexion");
  await page.getByLabel("E-mail").fill("comptoir@negoce");
  await page.getByRole("button", { name: "Recevoir mon lien" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "adresse" })).toHaveText("Cette adresse e-mail n'est pas valide. Vérifiez-la (exemple : nom@entreprise.fr).");
  await expect(page.getByText("Ça n'a pas marché")).toHaveCount(0);
  // RÈGLE CHANGÉE (recette du 1er janvier 2027) : avant, le pied des pages des artisans (« L'union fait la force. », « Tarifs »,
  // « Revoir la démo ») ; un négoce ne lit ni slogan, ni prix des artisans, ni démo.
  await expect(page.getByText(/union fait la force|plus on est|moins on paie/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Tarifs" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revoir la démo" })).toHaveCount(0);
  await expect(page.locator("footer").getByRole("link", { name: "Conditions négoces" })).toBeVisible();
  expect(await page.locator('meta[property="og:description"]').getAttribute("content")).not.toMatch(/union|artisans, pour les artisans/i);
});

test("RECETTE NÉGOCE DU 1er JANVIER 2027 : un prix unitaire hors d'échelle se confirme (jamais refusé) ; dans « Envoyés », le bon de commande ne montre aucun lien du négoce et son PDF se rouvre ; une demande close refuse la question et le refus", async ({ page, browser }, info) => {
  test.setTimeout(180_000);
  await inscrire(page);
  const { requestId, negoces } = await demandeEnvoyee(page);
  const tuilerie = negoces.find((x) => x.nom === "Tuilerie de l'Ouest")!;
  const dupont = negoces.find((x) => x.nom === "Matériaux Dupont")!;

  // LE NÉGOCE saisit 450 € la tuile (le prix du mille) : une question, au vouvoiement, rien n'est parti.
  const contexte = await browser.newContext({ viewport: page.viewportSize()!, isMobile: info.project.name === "telephone", hasTouch: info.project.name === "telephone" });
  const n = await contexte.newPage();
  await n.goto(`/chiffrer/${tuilerie.jeton}`);
  await n.getByRole("button", { name: "Pas de devis PDF ? Saisir mes prix ici" }).click();
  const tuiles = n.getByRole("textbox", { name: "Prix unitaire HT de Tuiles HP10" });
  await tuiles.fill("450");
  await n.getByRole("textbox", { name: "Prix unitaire HT de Chatières" }).fill("12");
  await n.getByLabel("Livraison HT (€)").fill("80");
  const conditions = n.getByRole("checkbox", { name: /J'accepte les/ });
  if (await conditions.count()) await conditions.check();
  await n.getByRole("button", { name: "Envoyer mon offre" }).click();
  const question = n.getByRole("alertdialog", { name: "Prix à confirmer" });
  await expect(question).toContainText("Ce prix unitaire paraît élevé : 450,00 € HT pour 1 pièce de « Tuiles HP10 », soit 562 950,00 € HT pour 1 251 pièces. C'est bien le prix pour 1 pièce ?");
  await expect(n.locator('[data-confirmation="prix"]')).toHaveCount(0);
  await capture(n, "7-prix-a-confirmer", info.project.name);
  // « Corriger mon prix » : le curseur revient dans la case, la question s'efface ; le bon prix part sans question.
  await question.getByRole("button", { name: "Corriger mon prix" }).click();
  await expect(tuiles).toBeFocused();
  await expect(question).toHaveCount(0);
  await tuiles.fill("0,45");
  await n.getByRole("button", { name: "Envoyer mon offre" }).click();
  await expect(n.locator('[data-confirmation="prix"]')).toContainText("Votre offre est envoyée");

  // L'ARTISAN commande chez la Tuilerie : le bon de commande part au négoce.
  const commande = await apiJson(page, "POST", `/v1/demandes-perso/${requestId}/commander`, { recipientId: tuilerie.recipientId, livraisonSouhaitee: "2099-12-03" });
  expect(commande.status, JSON.stringify(commande.body)).toBe(200);

  // « ENVOYÉS » : la copie du bon de commande, sans aucun lien du négoce, et le PDF qui s'ouvre.
  await page.goto("/messages");
  await page.getByRole("group", { name: "Dossiers" }).getByRole("button", { name: "Envoyés" }).click();
  await page.getByRole("list", { name: "Messages envoyés" }).getByRole("link", { name: /Bon de commande/ }).first().click();
  const zone = info.project.name === "ordinateur" ? page.getByRole("region", { name: "Message ouvert" }) : page;
  const texte = zone.getByRole("region", { name: "Texte envoyé" });
  await expect(texte).toContainText("Confirmez la commande d'un clic :");
  await expect(texte).toContainText("(lien personnel du négoce, non affiché ici)");
  await expect(texte).not.toContainText(/\/chiffrer\/|\/negoce\/|Ne plus recevoir ces e-mails/);
  expect(await texte.getByRole("link").count()).toBe(0);
  await capture(page, "8-envoye-bon-de-commande", info.project.name);
  const piece = zone.getByRole("button", { name: /^Ouvrir bon-de-commande-.*\.pdf$/ });
  const pdf = page.waitForResponse((r) => /\/v1\/messagerie\/envoyes\/[^/]+\/fichiers\//.test(r.url()));
  await piece.click();
  const servi = await pdf;
  expect([200, 206]).toContain(servi.status());
  expect(servi.headers()["content-type"]).toBe("application/pdf");
  await expect(page.getByRole("dialog", { name: /^bon-de-commande-.*\.pdf$/ })).toBeVisible();
  await page.getByRole("button", { name: "Fermer le document" }).click();

  // L'AUTRE NÉGOCE, après la commande : sa page dit « close », et l'API refuse sa question et son refus, d'une phrase claire.
  await n.goto(`/chiffrer/${dupont.jeton}`);
  await expect(n.getByText(/Cette demande est close/)).toBeVisible();
  for (const [chemin, corps] of [["precision", { question: "Et la livraison ?" }], ["refuser", { motif: "Pas en stock" }]] as const) {
    const r = await n.request.post(`/v1/public/chiffrer/${dupont.jeton}/${chemin}`, { data: corps });
    expect(r.status()).toBe(409);
    expect((await r.json()).error.details).toEqual({ reason: "demande_close", message: "Cette demande est close : votre client n'attend plus de réponse." });
  }
  await contexte.close();
});
