import { expect, test, type Browser, type Page } from "@playwright/test";
import { continuerSansSuggestionParApi, continuerQuandLesSuggestionsSOuvrent } from "./discussion";

/**
 * RECENTRAGE (Greg, 25 octobre 2026) : la demande perso, « Mes prix », gratuit et payant, dans un vrai navigateur,
 * contre la vraie API. (Les cas des anciens regroupements sont supprimés avec eux, le 30 novembre 2026.)
 *
 * Chaque cas a sa zone (département), différente sur téléphone et sur ordinateur : les regroupements d'une zone ne se
 * mélangent jamais d'un cas à l'autre, ni d'un appareil à l'autre. Paris (75) n'est pas une zone active (`ZONES_ACTIVES`
 * des parcours) : il sert au cas « hors zone ». Les prix repères sont des valeurs de TEST (`PRIX_REPERES`).
 */

const SECRET = "Bearer e2e-secret-de-la-tache";
const ARDOISE = "Ardoise naturelle 32×22 Espagne 1er choix";
const LITEAU = "Liteau sapin traité 27×38";

/** Une ville par département, deux par cas (téléphone, ordinateur). */
const VILLES: Record<string, string> = {
  "14": "14000 Caen",
  "16": "16000 Angoulême",
  "17": "17000 La Rochelle",
  "18": "18000 Bourges",
  "19": "19000 Tulle",
  "23": "23000 Guéret",
  "24": "24000 Périgueux",
  "27": "27000 Évreux",
  "28": "28000 Chartres",
  "33": "33000 Bordeaux",
  "36": "36000 Châteauroux",
  "37": "37000 Tours",
  "40": "40000 Mont-de-Marsan",
  "41": "41000 Blois",
  "45": "45000 Orléans",
  "49": "49000 Angers",
  "61": "61000 Alençon",
  "72": "72000 Le Mans",
  "76": "76000 Rouen",
  "79": "79000 Niort",
  "86": "86000 Poitiers",
  "87": "87000 Limoges",
};
const CAS: Record<string, [string, string]> = {
  gratuit: ["14", "61"],
  cinq: ["16", "17"],
  relance: ["18", "19"],
  mesPrix: ["23", "24"],
  nonGroupable: ["27", "28"],
  references: ["33", "36"],
  rejoindre: ["37", "40"],
  lancement: ["41", "45"],
  volume: ["49", "72"],
  consultation: ["76", "79"],
  validite: ["86", "87"],
  anonymat: ["27", "28"],
  preavis: ["16", "17"],
};

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

function zoneDuCas(cas: keyof typeof CAS, projet: string): string {
  return CAS[cas]![projet === "telephone" ? 0 : 1]!;
}
const adresse = (zone: string, n = 3) => `${n} rue de la Gare, ${VILLES[zone] ?? "75011 Paris"}`;

async function passeGuide(page: Page): Promise<void> {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Guide" }), async () => {
    await page.getByRole("button", { name: "Passer le guide" }).click();
  });
}
test.beforeEach(async ({ page }) => {
  await passeGuide(page);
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

async function emailsVers(page: Page, to: string): Promise<{ subject: string; text: string }[]> {
  return (await apiJson<{ emails: { subject: string; text: string }[] }>(page, "GET", `/v1/internal/test/emails?to=${encodeURIComponent(to)}`, undefined, SECRET)).body.emails;
}
const jetonDe = (texte: string) => /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(texte)![1]!;

/** Un couvreur inscrit dans la zone, SIRET vérifié, avec une liste (un chantier) à cette adresse. Rend l'id du chantier. */
async function couvreur(page: Page, zone: string, lignes: { libelle: string; quantite: string; unite: string }[], entreprise = `Toitures ${unique()}`): Promise<{ email: string; projectId: string }> {
  const email = `artisan-${unique()}@example.fr`;
  await page.goto("/inscription");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  // R7 (Greg, 27 octobre 2026) : l'écran dédié « Voici ton adresse Mobiiz : … » avant l'accueil.
  await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Guide" })).first()).toBeVisible();
  expect((await apiJson(page, "PATCH", "/v1/company/profile", { name: entreprise, address: adresse(zone), siret: "73282932000074", phone: null, email: null })).status).toBe(200);
  expect((await apiJson(page, "POST", "/v1/groupe/siret")).status).toBe(200);
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", { lignes });
  expect(q.status).toBe(201);
  // Règle changée (Greg, 21 novembre 2026) : une couverture sans sortie de toit écrite propose la case « Sortie de ventilation
  // (VMC, extraction d'air) » ; rien de coché, la liste reste telle qu'écrite (avant : aucune étape « Suggestions » ici).
  await continuerSansSuggestionParApi(page, q.body.id);
  expect((await apiJson(page, "PATCH", `/v1/projects/${q.body.projetId}`, { address: adresse(zone, 8) })).status).toBe(200);
  return { email, projectId: q.body.projetId };
}

/** Un deuxième artisan dans son propre navigateur. */
async function autreArtisan(browser: Browser, zone: string, lignes: { libelle: string; quantite: string; unite: string }[]) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await passeGuide(page);
  const a = await couvreur(page, zone, lignes);
  return { ...a, page, fermer: () => ctx.close() };
}

/** Le seuil de la zone franchi il y a longtemps (le gratuit s'applique) ou il y a peu (préavis de 30 jours). */
async function seuilFranchi(page: Page, zone: string, le: Date | null) {
  expect((await apiJson(page, "POST", "/v1/internal/test/zone", { zone, franchiLe: le?.toISOString() ?? null }, SECRET)).status).toBe(200);
}
async function finEssai(page: Page, email: string) {
  expect((await apiJson<{ fait: boolean }>(page, "POST", "/v1/internal/test/fin-essai", { email }, SECRET)).body).toEqual({ fait: true });
}
const ilYaLongtemps = () => new Date(Date.now() - 120 * 86_400_000);

/** Les clés des lignes du chantier (comme l'écran les envoie avec la demande perso). */
async function articlesDe(page: Page, projectId: string): Promise<string[]> {
  return (await apiJson<{ takeoff: { purchase: { toBuy: { key: string }[] } } }>(page, "GET", `/v1/projects/${projectId}/takeoff`)).body.takeoff.purchase.toBuy.map((l) => l.key);
}

test.describe("Recentrage du 25 octobre 2026", () => {
  test.setTimeout(180_000);

  // RÈGLE CHANGÉE (Greg, 11 novembre 2026) : jusqu'à 5 négoces par demande pour toutes les formules, ancien mode compris.
  test("1. gratuit : la demande part chez ses négoces, jusqu'à cinq ; au sixième, une phrase neutre, jamais le paywall", async ({ page }, info) => {
    const zone = zoneDuCas("gratuit", info.project.name);
    const a = await couvreur(page, zone, [
      { libelle: ARDOISE, quantite: "1000", unite: "pièces" },
      { libelle: LITEAU, quantite: "100", unite: "m" },
    ]);
    await seuilFranchi(page, zone, ilYaLongtemps());
    await finEssai(page, a.email);
    expect((await apiJson<{ formule: string }>(page, "GET", "/v1/droits")).body).toMatchObject({ formule: "gratuit", negocesParDemande: 5, regroupements: false });

    await page.goto(`/chantiers/${a.projectId}`);
    await page.getByRole("button", { name: "Envoyer à mes négoces" }).click();
    const form = page.getByRole("region", { name: "Envoyer à mes négoces" }).or(page.getByLabel("Envoyer à mes négoces")).first();
    await expect(form.getByText("Tes négoces (jusqu'à 5)")).toBeVisible();
    await expect(form.getByText(/un seul en gratuit/)).toHaveCount(0);
    await form.getByLabel("Nom du négoce").fill("Négoce Gratuit");
    await form.getByLabel("E-mail").fill(`gratuit-${unique()}@negoce.example.com`);
    await form.getByRole("button", { name: "Ajouter ce négoce" }).click();
    await form.getByRole("checkbox", { name: /J'accepte que mon nom/ }).check();
    await form.getByRole("button", { name: "Envoyer", exact: true }).click();
    await expect(page.getByRole("list", { name: "Négoces sollicités" }).getByText("Négoce Gratuit · Envoyée")).toBeVisible();

    // Six négoces dans la même demande : refusé d'une phrase neutre, sans écran d'abonnement.
    const six = await apiJson<{ error: { code: string; details: { refus: string; phrase: string } } }>(page, "POST", `/v1/projects/${a.projectId}/demandes-perso`, {
      but: "chiffrer",
      accord: true,
      negoces: Array.from({ length: 6 }, (_, i) => ({ nom: `N${i + 1}`, email: `n${i + 1}-${unique()}@negoce.example.com` })),
    });
    expect(six.status).toBe(400);
    expect(six.body.error.code).toBe("validation_failed");
    expect(six.body.error.details).toMatchObject({ refus: "negoces", phrase: "Jusqu'à 5 négoces par demande." });
    await expect(page.getByRole("heading", { name: "Ton essai est terminé" })).toHaveCount(0);
  });

  test("2. payant : cinq négoces, chiffrage en ligne sans compte, comparaison livraison comprise, commande, confirmation, livrée", async ({ page, browser }, info) => {
    const zone = zoneDuCas("cinq", info.project.name);
    const a = await couvreur(page, zone, [
      { libelle: ARDOISE, quantite: "1000", unite: "pièces" },
      { libelle: LITEAU, quantite: "100", unite: "m" },
    ]);
    const tag = unique();
    const negoces = ["A", "B", "C", "D", "E"].map((x) => ({ nom: `Négoce ${x}`, email: `${x.toLowerCase()}-${tag}@negoce.example.com` }));
    await page.goto(`/chantiers/${a.projectId}`);
    await page.getByRole("button", { name: "Envoyer à mes négoces" }).click();
    const form = page.getByLabel("Envoyer à mes négoces");
    await expect(form.getByText("Tes négoces (jusqu'à 5)")).toBeVisible();
    for (const n of negoces) {
      await form.getByLabel("Nom du négoce").fill(n.nom);
      await form.getByLabel("E-mail").fill(n.email);
      await form.getByRole("button", { name: "Ajouter ce négoce" }).click();
    }
    await form.getByRole("radio", { name: "Commander" }).click();
    await form.getByRole("checkbox", { name: /J'accepte que mon nom/ }).check();
    await form.getByRole("button", { name: "Envoyer à 5 négoces" }).click();
    await expect(page.getByRole("list", { name: "Négoces sollicités" }).getByRole("listitem")).toHaveCount(5);

    // Le négoce A chiffre en ligne, sans compte, dans son navigateur : vouvoiement, nom de l'artisan, total livré.
    const mailA = (await emailsVers(page, negoces[0]!.email)).at(-1)!;
    expect(mailA.text).toContain("sans compte");
    const nctx = await browser.newContext();
    const npage = await nctx.newPage();
    await npage.goto(`/chiffrer/${jetonDe(mailA.text)}`);
    await expect(npage.getByRole("heading", { name: "Demande de prix avant commande" })).toBeVisible();
    // Recette du 13 novembre 2026 (G11) : « abc » ou « -5 » ne partent pas ; la ligne est nommée, jamais « NaN ».
    await npage.getByLabel(`Prix unitaire HT de ${ARDOISE}`).fill("abc");
    await expect(npage.getByText(/NaN/)).toHaveCount(0);
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByRole("alert").filter({ hasText: `Le prix de « ${ARDOISE} » doit être un nombre plus grand que 0.` })).toBeVisible();
    await npage.getByLabel(`Prix unitaire HT de ${ARDOISE}`).fill("-5");
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByRole("alert").filter({ hasText: "doit être un nombre plus grand que 0" })).toBeVisible();
    await expect(npage.getByText(/NaN/)).toHaveCount(0);
    // Recette n° 2 du 14 novembre 2026 (« 620 € la pièce part sans alerte ») : le total de la ligne se lit pendant la
    // saisie ; un prix tapé pour le lot au lieu de l'unité saute aux yeux.
    await npage.getByLabel(`Prix unitaire HT de ${ARDOISE}`).fill("620");
    await expect(npage.getByRole("status", { name: `Total de ${ARDOISE}` })).toHaveText(/× 620,00 € = 620\s000,00\s€ HT$/);
    await npage.getByLabel(`Prix unitaire HT de ${ARDOISE}`).fill("1,10");
    await expect(npage.getByRole("status", { name: `Total de ${ARDOISE}` })).toHaveText(/× 1,10 € = 1\s100,00\s€ HT$/);
    await npage.getByLabel(/^Prix unitaire HT de Liteau/).fill("0,50");
    // La livraison se dit toujours (jamais « offerte » par défaut) ; un délai « 2,5 » se refuse avec des mots simples.
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByRole("alert").filter({ hasText: "Indiquez le prix de la livraison (0 si elle est offerte)." })).toBeVisible();
    await npage.getByLabel("Livraison HT (€)").fill("80");
    await npage.getByLabel("Délai (jours)").fill("2,5");
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByRole("alert").filter({ hasText: "Le délai se donne en jours entiers (par exemple 3)." })).toBeVisible();
    await npage.getByLabel("Délai (jours)").fill("3");
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByText(/^Votre offre est envoyée, valable jusqu'au/)).toBeVisible();
    // G12 : après l'envoi, le négoce relit son total, sa livraison et son délai.
    const recap = npage.getByLabel("Votre offre", { exact: true });
    await expect(recap).toContainText("Livraison HT");
    await expect(recap).toContainText("80,00 €");
    await expect(recap).toContainText("Total livré HT");
    await expect(recap).toContainText("3 jours");
    // Première réponse sans compte : l'invitation à créer son compte négoce.
    await expect(npage.getByRole("link", { name: "Créer mon compte négoce" })).toBeVisible();

    // B, C, D répondent, E ne chiffre pas.
    const jetons = await Promise.all(negoces.slice(1).map(async (n) => jetonDe((await emailsVers(page, n.email)).at(-1)!.text)));
    const page0 = (await apiJson<{ lignes: { cle: string }[] }>(npage, "GET", `/v1/public/chiffrer/${jetons[0]}`)).body;
    const [c0, c1] = page0.lignes.map((l) => l.cle);
    expect((await apiJson(npage, "POST", `/v1/public/chiffrer/${jetons[0]}`, { prix: { [c0!]: 1.05, [c1!]: 0.5 }, livraisonHt: 0, delaiJours: 2, validiteJours: 14 })).status).toBe(200);
    expect((await apiJson(npage, "POST", `/v1/public/chiffrer/${jetons[1]}`, { prix: { [c0!]: 1.2, [c1!]: 0.55 }, livraisonHt: 40, delaiJours: 5, validiteJours: 7 })).status).toBe(200);
    expect((await apiJson(npage, "POST", `/v1/public/chiffrer/${jetons[2]}`, { prix: { [c0!]: 0.8 }, livraisonHt: 0, delaiJours: null, validiteJours: 7 })).status).toBe(200);
    expect((await apiJson(npage, "POST", `/v1/public/chiffrer/${jetons[3]}/refuser`)).status).toBe(200);

    // L'artisan compare, livraison comprise : la moins chère d'abord, l'incomplète le dit.
    await page.reload();
    const offres = page.getByRole("list", { name: "Les offres, livraison comprise" });
    await expect(offres.getByRole("listitem")).toHaveCount(4);
    await expect(offres.getByRole("listitem").first()).toContainText("Négoce B");
    await expect(offres.getByRole("listitem").first()).toContainText("La moins chère");
    await expect(offres.getByText("1 ligne non chiffrée")).toBeVisible();
    await expect(page.getByRole("list", { name: "Négoces sollicités" }).getByText("Négoce E · Ne chiffre pas")).toBeVisible();
    await offres.getByRole("button", { name: "Commander chez Négoce B" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Commandé chez Négoce B · Commande reçue" })).toBeVisible();

    // Le bon part chez B, qui confirme sur sa page ; puis « C'est livré ».
    const bon = (await emailsVers(page, negoces[1]!.email)).find((m) => m.subject.startsWith("Bon de commande de"))!;
    await npage.goto(`/chiffrer/${jetonDe(bon.text)}`);
    await npage.getByRole("button", { name: "Confirmer la commande" }).click();
    await expect(npage.getByText("Confirmée. Merci.")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: "Commande confirmée" })).toBeVisible();
    await page.getByRole("button", { name: "C'est livré" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Livrée" })).toBeVisible();
    await nctx.close();
  });

  test("3. relance à mi-délai, une seule fois (lot final, point 6)", async ({ page }, info) => {
    const zone = zoneDuCas("relance", info.project.name);
    const a = await couvreur(page, zone, [{ libelle: ARDOISE, quantite: "1000", unite: "pièces" }]);
    const email = `relance-${unique()}@negoce.example.com`;
    const envoi = await apiJson<{ id: string }>(page, "POST", `/v1/projects/${a.projectId}/demandes-perso`, { but: "chiffrer", accord: true, articles: await articlesDe(page, a.projectId), negoces: [{ nom: "Négoce Lent", email }] });
    expect(envoi.status).toBe(201);
    const tache = async (dans: number) => (await apiJson<{ relances: number }>(page, "GET", `/v1/internal/demandes-perso?maintenant=${encodeURIComponent(new Date(Date.now() + dans).toISOString())}`, undefined, SECRET)).body.relances;
    expect(await tache(3_600_000)).toBe(0);
    // Greg, 12 novembre 2026 : plus de date de réponse par défaut. Sans date choisie, le rappel au négoce part après
    // 48 heures ouvrées (donc au plus tard six jours après, week-end compris), au nom du client, sans inventer de date.
    expect(await tache(6 * 86_400_000)).toBeGreaterThanOrEqual(1);
    expect((await emailsVers(page, email)).some((m) => / : votre proposition tarifaire$/.test(m.subject))).toBe(true);
    const avant = (await emailsVers(page, email)).length;
    await tache(7 * 86_400_000);
    expect((await emailsVers(page, email)).length).toBe(avant);
    const rappel = (await emailsVers(page, email)).find((m) => / : votre proposition tarifaire$/.test(m.subject))!;
    expect(rappel.text).toContain("restée sans réponse pour le moment");
    expect(rappel.text).not.toMatch(/avant le|closes|achètent ensemble/);
  });

  test("4. « Mes prix » ne montre que ses propres prix", async ({ page, browser }, info) => {
    const zone = zoneDuCas("mesPrix", info.project.name);
    const a = await couvreur(page, zone, [{ libelle: ARDOISE, quantite: "1000", unite: "pièces" }]);
    const email = `prix-${unique()}@negoce.example.com`;
    expect((await apiJson(page, "POST", `/v1/projects/${a.projectId}/demandes-perso`, { but: "chiffrer", accord: true, articles: await articlesDe(page, a.projectId), negoces: [{ nom: "Négoce Prix", email }] })).status).toBe(201);
    const jeton = jetonDe((await emailsVers(page, email)).at(-1)!.text);
    const cle = (await apiJson<{ lignes: { cle: string }[] }>(page, "GET", `/v1/public/chiffrer/${jeton}`)).body.lignes[0]!.cle;
    expect((await apiJson(page, "POST", `/v1/public/chiffrer/${jeton}`, { prix: { [cle]: 1.07 }, livraisonHt: 0, delaiJours: 2, validiteJours: 10 })).status).toBe(200);

    // Achat groupé (27 octobre 2026) : « Mes prix » passe dans Profil.
    await page.goto("/compte"); // Greg, 6 novembre 2026 : sur téléphone, Profil passe par l'avatar.
    // Profil et paramètres (1er novembre 2026) : « Mes prix » est dans « Adresse Mobiiz et réponses ».
    await page.getByRole("link", { name: /^E-mails Mobiiz et réponses/ }).click();
    await page.getByRole("link", { name: "Mes prix" }).click();
    const liste = page.getByRole("list", { name: "Mes prix par article" });
    await expect(liste.getByText(ARDOISE)).toBeVisible();
    await expect(liste.getByText(/1,07/).first()).toBeVisible();

    // Un autre artisan de la même zone ne voit rien de ces prix.
    const b = await autreArtisan(browser, zone, [{ libelle: ARDOISE, quantite: "500", unite: "pièces" }]);
    await b.page.goto("/mes-prix");
    await expect(b.page.getByText("Pas encore de prix")).toBeVisible();
    await expect(b.page.getByText(/1,07/)).toHaveCount(0);
    await b.fermer();
  });

  test("11. la validité fixée par le négoce : 7 jours au moins", async ({ page, browser }, info) => {
    const zone = zoneDuCas("validite", info.project.name);
    const a = await couvreur(page, zone, [{ libelle: ARDOISE, quantite: "1000", unite: "pièces" }]);
    const email = `validite-${unique()}@negoce.example.com`;
    expect((await apiJson(page, "POST", `/v1/projects/${a.projectId}/demandes-perso`, { but: "chiffrer", accord: true, articles: await articlesDe(page, a.projectId), negoces: [{ nom: "Négoce Validité", email }] })).status).toBe(201);
    const nctx = await browser.newContext();
    const npage = await nctx.newPage();
    await npage.goto(`/chiffrer/${jetonDe((await emailsVers(page, email)).at(-1)!.text)}`);
    await npage.getByLabel(`Prix unitaire HT de ${ARDOISE}`).fill("1,10");
    await npage.getByLabel("Livraison HT (€)").fill("0");
    await npage.getByLabel(/^Validité/).fill("5");
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByRole("alert").filter({ hasText: "Validité de 7 jours au moins." })).toBeVisible();
    await npage.getByLabel(/^Validité/).fill("7");
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByText(/^Votre offre est envoyée, valable jusqu'au/)).toBeVisible();
    await nctx.close();
  });
});
