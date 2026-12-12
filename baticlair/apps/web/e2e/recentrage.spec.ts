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
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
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
  await page.goto("/inscription?metier=roofing");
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
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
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

/** Les clés des lignes du chantier (comme l'écran les envoie avec la demande perso). */
async function articlesDe(page: Page, projectId: string): Promise<string[]> {
  return (await apiJson<{ takeoff: { purchase: { toBuy: { key: string }[] } } }>(page, "GET", `/v1/projects/${projectId}/takeoff`)).body.takeoff.purchase.toBuy.map((l) => l.key);
}

test.describe("Recentrage du 25 octobre 2026", () => {
  // Les cas 1 et 2 (envoi à cinq négoces, chiffrage, comparaison, commande) passaient par l'écran de l'ancien mode,
  // supprimé le 30 novembre 2026 ; le vrai parcours les vérifie : `negoces-par-demande.spec.ts`, `devis-par-lien.spec.ts`.
  test.setTimeout(180_000);

  // RÈGLE CHANGÉE (Greg, 11 novembre 2026) : jusqu'à 5 négoces par demande pour toutes les formules, ancien mode compris.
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
    expect((await apiJson(page, "POST", `/v1/public/chiffrer/${jeton}`, { conditionsAcceptees: true, prix: { [cle]: 1.07 }, livraisonHt: 0, delaiJours: 2, validiteJours: 10 })).status).toBe(200);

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
    // Greg, 11 décembre 2026 : la saisie des prix est le plan B, repliée sous « Pas de devis PDF ? ».
    await npage.getByRole("button", { name: "Pas de devis PDF ? Saisir mes prix ici" }).click();
    await npage.getByLabel(`Prix unitaire HT de ${ARDOISE}`).fill("1,10");
    await npage.getByLabel("Livraison HT (€)").fill("0");
    await npage.getByLabel(/^Validité/).fill("5");
    // Greg, 30 novembre 2026 : la case des conditions, obligatoire pour une adresse qui ne les a pas encore acceptées.
    const conditions = npage.getByRole("checkbox", { name: /J'accepte les conditions/ });
    await expect(conditions).not.toBeChecked();
    await expect(npage.getByRole("form", { name: "Saisir mes prix" }).getByRole("link", { name: "conditions", exact: true })).toHaveAttribute("href", "/conditions-negoce");
    await conditions.check();
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByRole("alert").filter({ hasText: "Validité de 7 jours au moins." })).toBeVisible();
    await npage.getByLabel(/^Validité/).fill("7");
    await npage.getByRole("button", { name: "Envoyer mon offre" }).click();
    await expect(npage.getByText(/^Votre offre est envoyée, valable jusqu'au/)).toBeVisible();
    await nctx.close();
  });
});
