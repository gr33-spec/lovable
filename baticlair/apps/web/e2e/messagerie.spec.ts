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
 * LA MESSAGERIE, COMME GMAIL (Greg, 22 novembre 2026) : la réponse du négoce rangée sous son chantier (« 1 réponse sur 1 »),
 * qui se déplie sur place ; le message ouvert en plein écran sur téléphone, à droite sur ordinateur ; « Répondre » qui part
 * de l'adresse Mobiiz et se retrouve dans « Envoyés » ; Retour ramène au même endroit, le chantier toujours déplié ;
 * « Signaler comme indésirable » et « Ce n'est pas un indésirable ».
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
async function emailRecu(page: Page, to: string, subject: string, options: { from?: string; text?: string; html?: string; attachmentsBase64?: { filename: string; contentType: string; contentBase64: string }[] } = {}) {
  const corps = JSON.stringify({ type: "email.received", data: { email_id: `e2e-${unique()}`, from: options.from ?? "Négoce Dupont <ventes@dupont.example>", to: [to], subject, created_at: new Date().toISOString() } });
  const ts = Math.floor(Date.now() / 1000);
  const id = `msg_${unique()}`;
  const sig = createHmac("sha256", Buffer.from(WEBHOOK_SECRET.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${corps}`).digest("base64");
  // Le corps relu par le lecteur de test : l'enveloppe suffit (texte et pièces jointes passés par la boîte de test).
  if (options.attachmentsBase64 || options.text || options.html) {
    await page.request.post(`${API}/v1/internal/test/email-recu`, { headers: { authorization: SECRET }, data: { subject, text: options.html ? null : (options.text ?? "Bonjour, voici notre devis. 1 200 € HT livré."), html: options.html ?? null, attachments: options.attachmentsBase64 ?? [] } });
  }
  const res = await page.request.post(`${API}/v1/webhooks/resend`, { headers: { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}`, "content-type": "application/json" }, data: corps });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as { traite: boolean; rattache?: boolean; raison?: string };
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

test("messagerie : Reçus par chantier, Répondre depuis Mobiiz, Envoyés, Retour au même endroit, Indésirables", async ({ page }, info) => {
  const { adresse } = await inscrire(page);
  const { etiquette } = await demandeEnvoyee(page);
  const nom = adresse.split("@")[0]!;
  // Relu comme chez Resend, avec son authentification (sans elle, il irait « à classer »).
  await emailRecu(page, `${nom}+r${etiquette}@mobiiz.test`, "Re: votre demande", { attachmentsBase64: [] });
  await page.goto("/messages");
  await expect(page.getByRole("heading", { name: "Messages" })).toBeVisible();
  // Greg, 8 décembre 2026 : le nombre de non-lus à côté de Reçus, et une recherche simple.
  await expect(page.getByRole("group", { name: "Dossiers" }).getByRole("button")).toHaveText([/^Reçus\s*\(?1\)?$/, "Envoyés", "Bloqués", "Indésirables", "Archives", "Corbeille"]);
  const recherche = page.getByRole("searchbox", { name: "Chercher un chantier, un négoce, un mot" });
  await recherche.fill("zzzz");
  await expect(page.getByText("Aucun message ne correspond à « zzzz »")).toBeVisible();
  await recherche.fill("dupont");
  await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ })).toBeVisible();
  await recherche.fill("");
  const chantier = page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ });
  await expect(chantier).toBeVisible();
  await expect(chantier).toHaveAttribute("aria-expanded", "false");
  await chantier.click();
  await expect(chantier).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("link", { name: /^Négoce Dupont/ }).click();
  const ordi = info.project.name === "ordinateur";
  // Ordinateur : le message s'ouvre à droite de la liste ; téléphone : en plein écran.
  const zone = ordi ? page.getByRole("region", { name: "Message ouvert" }) : page;
  if (!ordi) await expect(page).toHaveURL(/\/messages\/negoce\//);
  await expect(zone.getByRole("region", { name: "Fil des messages" })).toBeVisible();
  if (ordi) {
    // Le fil ouvert vit dans l'adresse (recette du 25 décembre 2026) : rafraîchir le garde ouvert, « Précédent » revient à
    // la liste sans quitter Messages, « Suivant » le rouvre.
    await expect(page).toHaveURL(/\/messages\?fil=negoce:/);
    await page.reload();
    await expect(zone.getByRole("region", { name: "Fil des messages" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(zone.getByRole("region", { name: "Fil des messages" })).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(/\/messages\?fil=negoce:/);
    await expect(zone.getByRole("region", { name: "Fil des messages" })).toBeVisible();
  }
  // Jamais de bouton « Appeler » dans un échange avec un négoce.
  await expect(zone.getByRole("link", { name: /^Appeler/ })).toHaveCount(0);
  // La barre d'Apple Mail et d'Outlook (Greg, 12 décembre 2026) : Supprimer · Archiver · Répondre · Transférer ; sur
  // téléphone à la place du menu du bas, sur ordinateur en haut du message (raccourcis R, F, Suppr, E).
  const barre = zone.getByRole("toolbar", { name: "Actions sur le message" });
  for (const n of ["Supprimer", "Archiver", "Répondre", "Transférer"]) await expect(barre.getByRole("button", { name: n })).toBeVisible();
  if (!ordi) {
    await expect(page.getByRole("link", { name: /^Groupés/ })).toBeHidden();
    const b = await barre.boundingBox();
    expect(b!.y + b!.height).toBeGreaterThan((page.viewportSize()?.height ?? 0) - 4);
  }
  // Jamais « Chantier Chantier … ».
  await expect(zone.getByText(/Chantier Chantier/)).toHaveCount(0);
  // « Répondre » amène à la zone de réponse, curseur placé, destinataire déjà rempli.
  if (ordi) await page.keyboard.press("r");
  else await barre.getByRole("button", { name: "Répondre" }).click();
  await expect(zone.getByLabel("Répondre à Négoce Dupont")).toBeFocused();
  await expect(zone.getByText("À : Négoce Dupont")).toBeVisible();
  await zone.getByLabel("Répondre à Négoce Dupont").fill("Merci, c'est possible livré jeudi ?");
  // Une pièce jointe : un PDF part avec la réponse.
  await zone.locator("[data-composeur] input[type=file]").setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(zone.getByRole("list", { name: "Pièces jointes" }).getByText("plan.pdf")).toBeVisible();
  await zone.getByRole("button", { name: "Envoyer ma réponse" }).click();
  await expect(zone.getByRole("status").filter({ hasText: "Réponse envoyée." })).toBeVisible();
  // Le plus récent en haut et ouvert (Greg, 12 décembre 2026) : sa réponse, signée « Toi ».
  const premier = zone.locator("[data-message-fil]").first();
  await expect(premier).toHaveAttribute("data-ouvert", "oui");
  await expect(premier.getByText("Ta réponse")).toBeVisible();
  // Transférer : une adresse, le message et ses pièces partent (« TR : … »).
  if (ordi) await page.keyboard.press("f");
  else await barre.getByRole("button", { name: "Transférer" }).click();
  const feuille = page.getByRole("dialog", { name: "Transférer le message" });
  await expect(feuille.getByText(/^TR : /)).toBeVisible();
  await feuille.getByLabel("À").fill("collegue@bureau.example");
  await feuille.getByRole("button", { name: "Transférer" }).click();
  await expect(feuille.getByRole("status").filter({ hasText: "Message transféré." })).toBeVisible();
  await expect(feuille).toBeHidden();
  if (!ordi) {
    // Retour ramène exactement où l'on était : la boîte, le chantier toujours déplié.
    await page.getByRole("button", { name: "Retour" }).click();
    await expect(page).toHaveURL(/\/messages$/);
    await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ })).toHaveAttribute("aria-expanded", "true");
    // Répondu : la petite flèche d'Outlook, sur le chantier et sur le négoce (Greg, 12 décembre 2026).
    await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ }).locator("[data-repondu]")).toBeVisible();
    await expect(page.getByLabel("Répondu")).toBeVisible();
  }
  // Envoyés : la demande de prix et la réponse, au nom de l'artisan.
  await page.getByRole("group", { name: "Dossiers" }).getByRole("button", { name: "Envoyés" }).click();
  const envoyes = page.getByRole("list", { name: "Messages envoyés" });
  await expect(envoyes.getByText("Ta réponse")).toBeVisible();
  await expect(envoyes.getByText("Demande de prix")).toBeVisible();
  // Un message sans demande, signalé indésirable, puis remis.
  await emailRecu(page, adresse, "Promo du mois", { from: "Pub <promo@pub.example>", attachmentsBase64: [] });
  await page.getByRole("group", { name: "Dossiers" }).getByRole("button", { name: /^Reçus/ }).click();
  await page.getByRole("link", { name: /E-mail à relier à une demande, Pub/ }).click();
  const zone2 = ordi ? page.getByRole("region", { name: "Message ouvert" }) : page;
  await zone2.getByRole("button", { name: "Plus d'actions sur ce message" }).click();
  await zone2.getByRole("menuitem", { name: "Signaler comme indésirable" }).click();
  await expect(zone2.getByText("Ce message est dans les indésirables")).toBeVisible();
  await zone2.getByRole("button", { name: "Ce n'est pas un indésirable" }).click();
  await expect(zone2.getByText("Ce message est dans les indésirables")).toBeHidden();
  // Supprimer depuis le message ouvert : retour à la liste, « Supprimé · Annuler », comme le geste de la liste.
  await zone2.getByRole("toolbar", { name: "Actions sur le message" }).getByRole("button", { name: "Supprimer" }).click();
  // Sur ordinateur aussi : le fil supprimé quitte l'adresse.
  await expect(page).toHaveURL(/\/messages$/);
  const toast = page.getByRole("status").filter({ hasText: "Supprimé" });
  await expect(toast).toBeVisible();
  await expect(page.getByRole("link", { name: /E-mail à relier à une demande, Pub/ })).toHaveCount(0);
  await toast.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("link", { name: /E-mail à relier à une demande, Pub/ })).toBeVisible();
});

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n").toString("base64");
const PNG_LOGO = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/**
 * UN FIL COMME APPLE MAIL ET OUTLOOK (Greg, 12 décembre 2026) : trois messages (la demande de prix, une réponse Gmail avec
 * son devis et le logo de sa signature, puis « Test réponses » écrit sur iPhone), le plus récent ouvert en haut, les autres
 * repliés ; la citation, la signature et la mention de confidentialité repliées ; « [Mobiiz] » jamais affiché.
 */
test("fil de 3 messages : le plus récent ouvert, les anciens repliés, la citation masquée", async ({ page }, info) => {
  const { adresse } = await inscrire(page);
  const { etiquette } = await demandeEnvoyee(page);
  const nom = adresse.split("@")[0]!;
  const vers = `${nom}+r${etiquette}@mobiiz.test`;
  await emailRecu(page, vers, "Re: [Mobiiz] Demande de prix", {
    text: [
      "Bonjour,",
      "",
      "Voici notre devis pour les chatières : 1 200 € HT, livré jeudi.",
      "",
      "-- ",
      "Paul Dupont",
      "Négoce Dupont · 02 96 00 00 00",
      "",
      "Le jeu. 11 déc. 2026 à 09:12, Toitures via Mobiiz <",
      `${vers}> a écrit :`,
      "",
      "> [Mobiiz] Bonjour,",
      "> Pouvez-vous me chiffrer la liste jointe ?",
    ].join("\n"),
    attachmentsBase64: [
      { filename: "devis-dupont.pdf", contentType: "application/pdf", contentBase64: PDF },
      { filename: "image001.png", contentType: "image/png", contentBase64: PNG_LOGO },
    ],
  });
  await emailRecu(page, vers, "Re: [Mobiiz] Demande de prix", {
    text: [
      "Test réponses",
      "",
      "Ce message et toutes les pièces jointes sont confidentiels et établis à l'intention exclusive de ses destinataires.",
      "",
      "Le 11 déc. 2026 à 21:38, Toitures via Mobiiz <" + vers + "> a écrit :",
      "",
      "> [Mobiiz] Bonjour,",
      "> Pouvez-vous me chiffrer la liste jointe ? Voir la ligne<https://test.mobiiz.fr/chiffrer/abc>",
    ].join("\n"),
  });
  await page.goto("/messages");
  await page.getByRole("button", { name: /Négoce · .*réponse/ }).click();
  await page.getByRole("link", { name: /^Négoce Dupont/ }).first().click();
  const ordi = info.project.name === "ordinateur";
  const zone = ordi ? page.getByRole("region", { name: "Message ouvert" }) : page;
  const capture = process.env.CAPTURE;
  if (capture) {
    await page.waitForTimeout(600);
    await page.screenshot({ path: `test-results/captures-fil/${info.project.name}-${capture}-1.png`, fullPage: !ordi });
  }
  const fil = zone.getByRole("region", { name: "Fil des messages" });
  await expect(fil.getByText("3 messages", { exact: true })).toBeVisible();
  const cartes = fil.locator("[data-message-fil]");
  await expect(cartes).toHaveCount(3);
  // Le plus récent, en haut et ouvert : seulement son texte nouveau.
  await expect(cartes.nth(0)).toHaveAttribute("data-ouvert", "oui");
  await expect(cartes.nth(0).getByText("Test réponses")).toBeVisible();
  await expect(cartes.nth(0).getByText(/Pouvez-vous me chiffrer/)).toHaveCount(0);
  await expect(cartes.nth(0).getByText(/confidentiels/)).toHaveCount(0);
  await expect(zone.getByText(/\[Mobiiz\]/)).toHaveCount(0);
  // Ancien supprimé : le lien « Voir le message d'avant » sous chaque bulle.
  await expect(zone.getByRole("button", { name: "Voir le message d'avant" })).toHaveCount(0);
  // Les anciens, repliés sur une ligne (nom, date, début du texte).
  await expect(cartes.nth(1)).toHaveAttribute("data-ouvert", "non");
  await expect(cartes.nth(1)).toContainText("Voici notre devis pour les chatières");
  await expect(cartes.nth(2)).toHaveAttribute("data-ouvert", "non");
  await expect(cartes.nth(2)).toContainText("Toi");
  // La citation se rouvre d'un toucher, le lien d'Outlook (« ligne<url> ») devient un vrai lien.
  await cartes.nth(0).getByRole("button", { name: "Afficher le message précédent" }).click();
  await expect(cartes.nth(0).getByText(/Pouvez-vous me chiffrer/)).toBeVisible();
  await expect(cartes.nth(0).getByRole("link", { name: "ligne" })).toHaveAttribute("href", "https://test.mobiiz.fr/chiffrer/abc");
  await cartes.nth(0).getByRole("button", { name: "Afficher la signature" }).click();
  await expect(cartes.nth(0).getByText(/confidentiels/)).toBeVisible();
  // Le message plus ancien s'ouvre : la pièce jointe en haut (nom, taille), jamais le logo de la signature.
  await cartes.nth(1).getByRole("button", { name: /^Ouvrir le message de Négoce Dupont/ }).click();
  await expect(cartes.nth(1)).toHaveAttribute("data-ouvert", "oui");
  const pieces = cartes.nth(1).getByRole("list", { name: "Pièces jointes" });
  await expect(pieces.getByRole("button", { name: "Ouvrir devis-dupont.pdf" })).toContainText("1 Ko");
  await expect(cartes.nth(1).getByText("image001.png")).toHaveCount(0);
  await expect(cartes.nth(1).getByText("Paul Dupont")).toHaveCount(0);
  await expect(cartes.nth(1).getByRole("button", { name: "Afficher la signature" })).toBeVisible();
  if (capture) await page.waitForTimeout(500);
  if (capture) await page.screenshot({ path: `test-results/captures-fil/${info.project.name}-${capture}-2.png`, fullPage: !ordi });
  if (capture === "apres" && !ordi) {
    await page.evaluate(() => localStorage.setItem("mobiiz-theme", "clair"));
    await page.reload();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `test-results/captures-fil/${info.project.name}-${capture}-clair.png`, fullPage: true });
  }
});

/** Glisse un fil au doigt (événements tactiles du navigateur), de dx pixels. */
async function glisser(page: Page, cle: string, dx: number) {
  const zone = page.locator(`[data-fil="${cle}"] > div`).last();
  const b = (await zone.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  const ev = (type: string, cx: number) => zone.dispatchEvent(type, { pointerType: "touch", pointerId: 7, isPrimary: true, clientX: cx, clientY: y, bubbles: true });
  await ev("pointerdown", x);
  for (let i = 1; i <= 8; i++) await ev("pointermove", x + (dx * i) / 8);
  await ev("pointerup", x + dx);
}

/**
 * FAÇON OUTLOOK (Greg, 11 décembre 2026) : menu « ··· » (épingler, supprimer et Annuler), glisser à gauche (corbeille),
 * appui long (sélection, Tout sélectionner, Archiver), archives trouvables dans la recherche, corbeille restaurable ;
 * sur ordinateur, les icônes au survol et le clavier (E, Suppr).
 */
test("messagerie façon Outlook : glisser, sélection, menu ···, Archives, Corbeille, Annuler", async ({ page }, info) => {
  const ordi = info.project.name === "ordinateur";
  const { adresse } = await inscrire(page);
  const { etiquette, projectId } = await demandeEnvoyee(page);
  const nom = adresse.split("@")[0]!;
  await emailRecu(page, `${nom}+r${etiquette}@mobiiz.test`, "Re: votre demande", { attachmentsBase64: [] });
  await emailRecu(page, adresse, "Promo du mois", { from: "Pub <promo@pub.example>", attachmentsBase64: [] });
  await page.goto("/messages");
  const dossiers = page.getByRole("group", { name: "Dossiers" });
  await expect(dossiers.getByRole("button")).toHaveText([/^Reçus/, "Envoyés", "Bloqués", "Indésirables", "Archives", "Corbeille"]);
  const pub = page.getByRole("link", { name: /E-mail à relier à une demande, Pub/ });
  await expect(pub).toBeVisible();
  const clePub = (await page.locator("[data-fil^='negoce:']").first().getAttribute("data-fil"))!;
  const cleChantier = `chantier:${projectId}`;

  // Menu « ··· » : épingler en haut (le fil passe avant le chantier), puis supprimer et Annuler.
  await page.getByRole("button", { name: /^Plus d'actions : Pub/ }).click();
  await expect(page.getByRole("menu")).toContainText("Signaler indésirable");
  await page.getByRole("menuitem", { name: "Épingler en haut" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Épinglé en haut" })).toBeVisible();
  await page.getByRole("button", { name: /^Plus d'actions : Pub/ }).click();
  await page.getByRole("menuitem", { name: "Supprimer" }).click();
  const toast = page.getByRole("status").filter({ hasText: /^Supprimé/ });
  await expect(toast).toBeVisible();
  await expect(pub).toHaveCount(0);
  await toast.getByRole("button", { name: "Annuler" }).click();
  await expect(pub).toBeVisible();

  if (!ordi) {
    // Téléphone : un petit glissement à gauche découvre Archiver et Supprimer (rouge) ; un tap ailleurs referme.
    await glisser(page, clePub, -110);
    await expect(page.locator(`[data-fil="${clePub}"]`).getByRole("button", { name: "Supprimer" })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: "test-results/messagerie-outlook/telephone-glisser.png" });
    await pub.click();
    await expect(page.locator(`[data-fil="${clePub}"]`).getByRole("button", { name: "Supprimer" })).toHaveCount(0);
    // Glisser à gauche jusqu'au bout = Supprimer ; il est dans la Corbeille, restaurable.
    await glisser(page, clePub, -320);
    await expect(page.getByRole("status").filter({ hasText: /^Supprimé/ })).toBeVisible();
    await expect(pub).toHaveCount(0);
    await dossiers.getByRole("button", { name: "Corbeille" }).click();
    await expect(page.getByText("Effacé dans 30 jours")).toBeAttached();
    await page.waitForTimeout(400);
    await page.screenshot({ path: "test-results/messagerie-outlook/telephone-corbeille.png" });
    await page.getByRole("button", { name: /^Plus d'actions : Pub/ }).click();
    await page.getByRole("menuitem", { name: "Restaurer" }).click();
    await expect(page.getByText("La corbeille est vide")).toBeVisible();
    await dossiers.getByRole("button", { name: /^Reçus/ }).click();
    // Glisser à droite jusqu'au bout = Lu / Non lu.
    await glisser(page, cleChantier, 320);
    await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ }).locator("[data-non-lu]")).toHaveCount(0);
    // Lu : ni barre noire, ni gras (Greg, 12 décembre 2026, 2e retour).
    const chantierLu = page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ });
    await expect(chantierLu.locator("[data-barre-non-lu]")).toHaveCount(0);
    expect(Number(await chantierLu.locator("span.truncate").first().evaluate((e) => getComputedStyle(e).fontWeight))).toBeLessThan(500);
    // Appui long : la sélection, « Tout sélectionner », puis Archiver dans la barre du bas.
    const zone = page.locator(`[data-fil="${cleChantier}"] > div`).last();
    await zone.dispatchEvent("pointerdown", { pointerType: "touch", pointerId: 9, isPrimary: true, clientX: 60, clientY: 10, bubbles: true });
    await page.waitForTimeout(700);
    await zone.dispatchEvent("pointerup", { pointerType: "touch", pointerId: 9, isPrimary: true, clientX: 60, clientY: 10, bubbles: true });
    await expect(page.getByRole("toolbar", { name: "Sélection", exact: true })).toContainText("1 sélectionné");
    await page.getByRole("button", { name: "Tout sélectionner" }).click();
    await expect(page.getByRole("toolbar", { name: "Sélection", exact: true })).toContainText("2 sélectionnés");
    await page.waitForTimeout(400);
    await page.screenshot({ path: "test-results/messagerie-outlook/telephone-selection.png" });
    await page.getByRole("toolbar", { name: "Actions sur la sélection" }).getByRole("button", { name: "Archiver" }).click();
  } else {
    // Ordinateur : l'icône au survol, puis le clavier (E archive).
    await page.locator(`[data-fil="${clePub}"]`).hover();
    await page.getByRole("button", { name: /^Archiver : Pub/ }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Archivé/ })).toBeVisible();
    await page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ }).focus();
    await page.keyboard.press("e");
  }
  await expect(page.getByRole("status").filter({ hasText: /archivé/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ })).toHaveCount(0);
  // Les archives restent trouvables dans la recherche.
  await page.getByRole("searchbox", { name: "Chercher un chantier, un négoce, un mot" }).fill("dupont");
  await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ })).toBeVisible();
  await page.getByRole("searchbox", { name: "Chercher un chantier, un négoce, un mot" }).fill("");
  await dossiers.getByRole("button", { name: "Archives" }).click();
  await expect(page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ })).toBeVisible();
  await expect(pub).toBeVisible();
  if (ordi) {
    await page.locator(`[data-fil="${clePub}"]`).hover();
    await page.waitForTimeout(400);
    await page.screenshot({ path: "test-results/messagerie-outlook/ordinateur-archives.png" });
    // Suppr : à la corbeille.
    await pub.focus();
    await page.keyboard.press("Delete");
    await expect(page.getByRole("status").filter({ hasText: /^Supprimé/ })).toBeVisible();
    await dossiers.getByRole("button", { name: "Corbeille" }).click();
    await expect(pub).toBeVisible();
  }
});

/**
 * UNE SEULE LISTE (Greg, 11 décembre 2026 : « comme Outlook, en restant ultra simple ») : le dernier message reçu en
 * haut, les épinglés tout en haut, plus de titres de sections, quatre puces de filtre, non lus en gras avec un point à
 * gauche, l'heure aujourd'hui, le titre sur une ligne.
 */
test("messagerie : une seule liste, la plus récente en haut, épinglés en haut, quatre filtres", async ({ page }, info) => {
  const { adresse } = await inscrire(page);
  const { etiquette } = await demandeEnvoyee(page);
  const nom = adresse.split("@")[0]!;
  await emailRecu(page, `${nom}+r${etiquette}@mobiiz.test`, "Re: votre demande", { attachmentsBase64: [] });
  // Arrivé après : il passe au-dessus du chantier.
  await emailRecu(page, adresse, "Promo du mois", { from: "Pub <promo@pub.example>", attachmentsBase64: [] });
  await page.goto("/messages");
  const liste = page.getByRole("list", { name: "Messages reçus" });
  const lignes = liste.locator(":scope > li");
  await expect(lignes).toHaveCount(2);
  // Greg, 12 décembre 2026 : les filtres en haut, la recherche, puis les dossiers (sur téléphone).
  if (info.project.name === "telephone") {
    const y = async (n: string) => (await page.getByRole("group", { name: n }).boundingBox())!.y;
    expect(await y("Filtrer les messages")).toBeLessThan(await y("Dossiers"));
  }
  await expect(lignes.nth(0)).toContainText("Pub");
  await expect(lignes.nth(1)).toContainText(/Négoce · /);
  // Plus de titres de sections.
  await expect(page.getByRole("region", { name: "Réponses des négoces" })).toHaveCount(0);
  await expect(page.getByText("Autres messages", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/n'a pas su relier à une demande/)).toBeVisible();
  // L'heure aujourd'hui, à droite.
  await expect(lignes.nth(0)).toContainText(/\d{2}:\d{2}/);
  // Non lu : point à gauche et titre en gras.
  await expect(lignes.nth(1).locator("[data-non-lu]")).toHaveCount(1);
  // Greg, 12 décembre 2026 : une vraie pastille (noire, point jaune), bien visible, sur le rond de l'expéditeur.
  const pastille = lignes.nth(1).locator("[data-non-lu]");
  await expect(pastille).toBeVisible();
  expect((await pastille.boundingBox())!.width).toBeGreaterThanOrEqual(18);
  expect(await pastille.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toMatch(/rgba?\(25[0-5], 2[01]\d, \d/);
  // Greg, 12 décembre 2026 (2e retour) : la barre noire à gauche d'un non-lu, jamais sur un lu.
  await expect(lignes.nth(1).locator("[data-barre-non-lu]")).toBeVisible();
  const titre = lignes.nth(1).locator("span.truncate").first();
  expect(Number(await titre.evaluate((e) => getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(800);
  await expect(liste.locator(":scope > li:not([data-fil-non-lu]) [data-barre-non-lu]")).toHaveCount(0);
  await expect(liste.locator(":scope > li[data-fil-non-lu]")).toHaveCount(await liste.locator(":scope > li [data-barre-non-lu]").count());
  // Le titre tient sur une ligne, coupé avec « … ».
  const h = await titre.evaluate((e) => ({ h: e.getBoundingClientRect().height, l: parseFloat(getComputedStyle(e).lineHeight) }));
  expect(h.h).toBeLessThanOrEqual(h.l * 1.2);
  // Quatre puces.
  const filtres = page.getByRole("group", { name: "Filtrer les messages" });
  await expect(filtres.getByRole("button")).toHaveText(["Tout", "Non lus", "Négoces", "Clients"]);
  await expect(filtres.getByRole("button", { name: "Tout" })).toHaveAttribute("aria-pressed", "true");
  await filtres.getByRole("button", { name: "Clients" }).click();
  await expect(page.getByText("Aucune demande de client")).toBeVisible();
  await filtres.getByRole("button", { name: "Négoces" }).click();
  await expect(lignes).toHaveCount(2);
  await filtres.getByRole("button", { name: "Tout" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test-results/messagerie-liste/${info.project.name}-liste.png` });
  // Épinglé : le chantier remonte tout en haut.
  await lignes.nth(1).getByRole("button", { name: /^Plus d'actions/ }).click();
  await page.getByRole("menuitem", { name: /Épingler/ }).click();
  await expect(lignes.nth(0)).toContainText(/Négoce · /);
  // Ouvert, le fil passe en normal (plus de point).
  const chantier = page.getByRole("button", { name: /Négoce · .*1 réponse sur 1/ });
  await chantier.click();
  await page.getByRole("link", { name: /^Négoce Dupont/ }).click();
  if (info.project.name !== "ordinateur") await page.getByRole("button", { name: "Retour" }).click();
  await page.waitForTimeout(400);
  await expect(page.getByRole("list", { name: "Messages reçus" }).locator(":scope > li").first().locator("[data-non-lu]")).toHaveCount(0);
  await page.screenshot({ path: `test-results/messagerie-liste/${info.project.name}.png` });
});
