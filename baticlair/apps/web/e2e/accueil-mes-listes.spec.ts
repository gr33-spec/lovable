import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * L'ACCUEIL ET « MES LISTES » (Greg, 1er novembre 2026, maquette « Bonjour Greg ») : 1) « À faire maintenant » (une action,
 * la règle de priorité, « Voir N autres brouillons », la reprise exacte)
 * (Greg, 6 novembre 2026 : « À faire » ne montre que des actions, sinon « Aucun besoin en cours ») ; 2) « Mes listes » : la carte et son « … », la suppression
 * définitive (annuler, confirmer, double clic, refus motivé, sélection multiple sans suppression partielle silencieuse).
 * Rien n'est envoyé à un négoce depuis l'accueil. Données de test seulement.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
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

async function inscrire(page: Page, prenom = "Jean") {
  const entreprise = `Toitures ${unique()}`;
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill(`${prenom} Martin`);
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  const email = `artisan-${unique()}@example.fr`;
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^Bonjour ${prenom}`) }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
  // Greg, 1er novembre 2026 : un e-mail confirmé pour ajouter des quantités à un achat groupé (boîte de test).
  await confirmerEmail(page, email);
  return entreprise;
}

/** Une liste saisie (aucune IA), renommée. */
async function liste(page: Page, nom: string) {
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", { lignes: [{ libelle: "Ardoise naturelle 32×22", quantite: "900", unite: "pièces" }] });
  expect(q.status).toBe(201);
  expect((await apiJson(page, "PATCH", `/v1/projects/${q.body.projetId}`, { name: nom })).status).toBe(200);
  return q.body;
}

/** Une liste validée et une demande partie chez un négoce (boîte de test, jamais un vrai e-mail). */
async function demandeEnvoyee(page: Page, nom: string) {
  const q = await liste(page, nom);
  let current = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.id}`)).body;
  for (let i = 0; i < 10 && current.questions.length > 0; i++) {
    const question = current.questions[0]!;
    current = (await apiJson<typeof current>(page, "POST", `/v1/quantitatifs/${q.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.id}/validation`)).status).toBe(200);
  const supplier = (await apiJson<{ id: string }>(page, "POST", "/v1/suppliers", { name: `Négoce ${unique()}`, email: `ventes-${unique()}@negoce.example` })).body;
  const created = await apiJson<{ id: string; recipients: { id: string }[] }>(page, "POST", `/v1/projects/${q.projetId}/price-requests`, { supplierIds: [supplier.id] });
  expect(created.status).toBe(201);
  const recipientId = created.body.recipients[0]!.id;
  expect((await apiJson(page, "POST", `/v1/price-request-recipients/${recipientId}/send`)).status).toBe(200);
  return { projectId: q.projetId, recipientId };
}

/** Le négoce a répondu : son devis rangé à la main (PDF de test). */
async function reponseRecue(page: Page, recipientId: string) {
  const companyId = await page.evaluate(() => localStorage.getItem("baticlair.companyId"));
  const res = await page.request.post(`/v1/price-request-recipients/${recipientId}/quote`, {
    headers: companyId ? { "x-company-id": companyId } : {},
    multipart: { file: { name: "devis-negoce.pdf", mimeType: "application/pdf", buffer: fs.readFileSync(path.join(__dirname, "fixtures", "devis-fournisseur-2.pdf")) } },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
}

test("À faire (Greg, 6 novembre 2026 ; UX simplifiée du 8 novembre) : un seul bouton principal, « Rien à faire pour le moment » ; « Créer un quantitatif » mène au même départ partout ; rien sous la barre du menu", async ({ page }, info) => {
  await inscrire(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bonjour Jean", level: 1 })).toBeVisible();
  // Seulement des actions : ni « Commencer » ni « Suivi en cours » (le suivi vit dans Demandes et Groupes).
  await expect(page.getByText(/Achète en groupe, paie moins cher|Par où commencer \?|Mes listes et chantiers|Achats groupés près de chez toi/)).toHaveCount(0);
  // Accueil premium (Greg, 20 novembre 2026) : sans dossier, pas de « Mon activité » ; UN bouton jaune, « Nouveau quantitatif ».
  await expect(page.getByRole("region", { name: "Mon activité", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: /^(À faire maintenant|Commencer|Suivi en cours)$/ })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("heading", { name: "Achat individuel", exact: true })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: /^Ajouter un matériau|^Depuis un quantitatif|^Mes besoins groupés/ })).toHaveCount(0);
  const vide = page.getByRole("main");
  // Sur téléphone, l'accueil allégé (Greg, 11 décembre 2026) : « Fais ton premier quantitatif », bouton « Commencer ».
  const depart =
    info.project.name === "telephone"
      ? page.getByRole("region", { name: "Fais ton premier quantitatif" }).getByRole("link", { name: "Nouveau quantitatif" })
      : vide.getByRole("link", { name: "Nouveau quantitatif", exact: true });
  await expect(depart).toHaveAttribute("href", "/chantiers/nouveau");
  // Un seul départ, un seul nom (revue UX, 8 novembre 2026) : la carte de l'écran vide, le bouton de Demandes et, sur
  // ordinateur, celui de la colonne. Sur téléphone, la barre du bas ne porte plus de bouton de création.
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  if (info.project.name === "telephone") await expect(nav.getByRole("link", { name: "Nouveau quantitatif" })).toHaveCount(0);
  else await expect(nav.getByRole("link", { name: "Nouveau quantitatif" })).toHaveAttribute("href", "/chantiers/nouveau");
  await depart.click();
  await expect(page).toHaveURL(/\/chantiers\/nouveau$/);
  // Le départ est le choix (Greg, 13 décembre 2026) : « Déposer mon devis », « Photo ou voix », « Je saisis ma liste ».
  await expect(page.getByRole("heading", { name: "Nouveau quantitatif" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Je saisis ma liste/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Photo ou voix/ })).toBeVisible();
  await page.goto("/chantiers?vue=suivi");
  await expect(page.getByRole("link", { name: "Nouveau quantitatif" }).first()).toHaveAttribute("href", "/chantiers/nouveau");
  // Téléphone : l'écran vide se lit au-dessus de la barre du menu.
  if (info.project.name === "telephone") {
    await page.goto("/");
    const fin = page.getByRole("region", { name: "Fais ton premier quantitatif" }).getByRole("link", { name: "Nouveau quantitatif" });
    await fin.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const [b, n] = [await fin.boundingBox(), await nav.boundingBox()];
    expect(b!.y + b!.height).toBeLessThanOrEqual(n!.y + 1);
  }
});

test("Accueil : plusieurs brouillons, le plus récent d'abord ; « Voir 1 autre brouillon » ; « Continuer » reprend exactement la saisie", async ({ page }) => {
  await inscrire(page);
  // Le guide de première visite s'ouvrait parfois PENDANT la saisie (chaîne du 14 novembre) : il est marqué vu d'abord.
  await apiJson(page, "POST", "/v1/me/guide/vu");
  // Un brouillon d'achat groupé, plus ancien.
  expect((await apiJson(page, "PUT", "/v1/brouillons", { cle: "achat-groupe:test", type: "achat-groupe", titre: "Achat groupé couverture · 1 ligne", url: "/achats-groupes/lancer", etape: 1, donnees: { lignes: [] } })).status).toBe(200);
  await page.waitForTimeout(50);
  // Puis une liste commencée dans « Saisir ma liste » et quittée.
  await page.goto("/chantiers/nouveau?mode=manuel");
  const ecran = page.getByRole("dialog", { name: "Saisir ma liste" });
  await ecran.getByLabel("Rechercher un matériau").fill("Liteaux 27×38 maison");
  await ecran.getByRole("button", { name: /Ajouter « Liteaux 27×38 maison » tel que je l'écris/ }).click();
  await ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  await page.waitForTimeout(800);
  await page.goto("/");
  // Accueil premium (20 novembre 2026) : « Mon activité », le plus récent d'abord ; chaque dossier a sa carte, entière cliquable.
  // Sur téléphone (Greg, 11 décembre 2026) : « À traiter », en cartes noires.
  const telephone = test.info().project.name === "telephone";
  const afaire = page.getByRole("region", { name: telephone ? "À traiter" : "Mon activité", exact: true });
  await expect(afaire).toBeVisible();
  const premiere = afaire.getByRole("link", { name: /^Continuer/ }).first();
  if (telephone) {
    await expect(premiere).toHaveAttribute("aria-label", /Quantitatif/);
    await expect(premiere).toContainText("Ta liste · 1 matériau");
    await expect(afaire.getByRole("link", { name: /^Continuer : Achat groupé, / })).toBeVisible();
  } else {
    await expect(premiere).toContainText("À terminer");
    await expect(premiere).toContainText("Quantitatif");
    await expect(premiere).toContainText("Ta liste · 1 matériau");
    await expect(afaire.getByRole("link", { name: /^Continuer : Achat groupé, .*À terminer$/ })).toBeVisible();
  }
  await premiere.click();
  await expect(page).toHaveURL(/\/chantiers\/nouveau\?liste=1$/);
  await expect(page.getByRole("dialog", { name: "Saisir ma liste" }).getByRole("region", { name: "Ma liste en cours" }).getByLabel("Désignation")).toHaveValue("Liteaux 27×38 maison");
});

test("Mon activité : une demande envoyée se suit, la réponse reçue passe en tête, une seule carte ; rien ne part depuis l'accueil", async ({ page }) => {
  await inscrire(page);
  const { projectId, recipientId } = await demandeEnvoyee(page, "Maison Dupont");
  const demandes = async () => (await apiJson<{ items: { recipients: unknown[] }[] }>(page, "GET", `/v1/projects/${projectId}/price-requests`)).body.items;
  const avant = JSON.stringify(await demandes());
  await page.goto("/");
  // Accueil premium (20 novembre 2026) : la demande partie se suit dans « Mon activité », sans action pressante.
  // Sur téléphone (Greg, 11 décembre 2026) : elle attend le négoce, pas l'artisan, donc « Rien à traiter » ; la réponse
  // reçue passe dans « À traiter ».
  const telephone = test.info().project.name === "telephone";
  const afaire = page.getByRole("region", { name: telephone ? "À traiter" : "Mon activité", exact: true });
  if (telephone) await expect(page.getByTestId("rien-a-traiter")).toBeVisible();
  else await expect(afaire.getByRole("listitem").first().getByRole("link")).toContainText("Envoyée à 1 négoce, en attente");

  await reponseRecue(page, recipientId);
  await page.goto("/");
  await expect(afaire.getByRole("listitem").first().getByRole("link")).toContainText("1 réponse reçue");
  await expect(afaire.getByRole("listitem").first().getByRole("link")).toContainText("Maison Dupont");
  // Un dossier, une carte : jamais la même demande deux fois.
  await expect(afaire.getByText("Maison Dupont")).toHaveCount(1);
  // Ouvrir l'accueil ne déclenche aucun envoi : la demande est la même qu'avant.
  expect(JSON.stringify((await demandes()).map((d) => ({ ...d, recipients: d.recipients.length })))).toBe(JSON.stringify(JSON.parse(avant).map((d: { recipients: unknown[] }) => ({ ...d, recipients: d.recipients.length }))));
  await afaire.getByRole("listitem").first().getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`/chantiers/${projectId}`));
});

test("Mes listes : le nom, la recherche, les filtres, la carte ; supprimer un brouillon (annuler, puis confirmer ; un double clic ne part qu'une fois) ; la carte disparaît tout de suite", async ({ page }) => {
  await inscrire(page);
  const garde = await liste(page, "Liste gardée");
  const brouillon = await liste(page, "Liste de test à jeter");
  await page.goto("/chantiers?vue=suivi");
  await expect(page.getByRole("heading", { name: "Mes demandes", level: 1 })).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveAttribute("placeholder", "Rechercher un chantier");
  await expect(page.getByRole("group", { name: "Filtrer" }).getByRole("button")).toHaveText(["Toutes", "À terminer", "Envoyées", "Réponses reçues", "Terminées"]);
  await expect(page.getByRole("button", { name: "Toutes" })).toHaveAttribute("aria-pressed", "true");
  // Les brouillons vivent repliés, « À terminer (N) » (Greg, 22 novembre 2026) : on les déplie. RÈGLE CHANGÉE (retour de Greg
  // du 6 décembre 2026) : « À terminer » vient EN PREMIER, juste sous les filtres, avant les demandes envoyées.
  const brouillons = page.getByText(/^\d+\+? listes? à terminer$/);
  const filtres = (await page.getByRole("group", { name: "Filtrer" }).boundingBox())!;
  const haut = (await brouillons.boundingBox())!;
  expect(haut.y).toBeGreaterThan(filtres.y);
  expect(haut.y - (filtres.y + filtres.height)).toBeLessThan(120);
  await brouillons.click();
  const carte = page.getByRole("link", { name: /^Liste de test à jeter/ });
  // Le bandeau dit ce que c'est (Greg, 9 décembre 2026) ; chaque liste a son bouton « Reprendre ».
  await expect(page.getByText("Commencées, pas encore envoyées à tes négoces")).toBeVisible();
  await expect(carte).toContainText("Reprendre");
  await expect(carte).toContainText("1 ligne");
  await expect(carte).toContainText("Saisie");
  await expect(carte).toContainText(/Modifiée le/);
  // Recherche.
  await page.getByRole("searchbox").fill("jeter");
  await expect(carte).toBeVisible();
  await expect(page.getByRole("link", { name: /^Liste gardée/ })).toHaveCount(0);
  await page.getByRole("searchbox").fill("");
  await brouillons.click();
  await expect(page.getByRole("link", { name: /^Liste gardée/ })).toBeVisible();

  // Annuler : rien ne part.
  await page.getByRole("button", { name: "Actions : Liste de test à jeter" }).click();
  await page.getByRole("menuitem", { name: "Supprimer définitivement" }).click();
  const fenetre = page.getByRole("alertdialog", { name: "Supprimer définitivement cette liste ?" });
  await expect(fenetre).toContainText("« Liste de test à jeter » et ses données associées seront supprimées. Cette action est irréversible.");
  await expect(fenetre).toContainText("Les crédits d'analyse déjà utilisés ne seront pas recrédités.");
  await fenetre.getByRole("button", { name: "Annuler" }).click();
  await expect(carte).toBeVisible();
  expect((await apiJson(page, "GET", `/v1/projects/${brouillon.projetId}`)).status).toBe(200);

  // Confirmer, d'un double clic : une seule requête.
  const appels: string[] = [];
  page.on("request", (r) => r.url().endsWith("/v1/listes/suppression") && r.method() === "POST" && appels.push(r.url()));
  await page.getByRole("button", { name: "Actions : Liste de test à jeter" }).click();
  await page.getByRole("menuitem", { name: "Supprimer définitivement" }).click();
  await fenetre.getByRole("button", { name: "Supprimer définitivement" }).dblclick();
  await expect(page.getByRole("status").filter({ hasText: "Liste supprimée définitivement" })).toBeVisible();
  await expect(carte).toHaveCount(0);
  expect(appels).toHaveLength(1);
  expect((await apiJson(page, "GET", `/v1/projects/${brouillon.projetId}`)).status).toBe(404);
  expect((await apiJson(page, "GET", `/v1/projects/${garde.projetId}`)).status).toBe(200);
  await page.reload();
  await expect(page.getByRole("link", { name: /^Liste de test à jeter/ })).toHaveCount(0);
});

test("Mes listes : une liste envoyée ne se supprime pas (raison dite) ; « Sélectionner » plusieurs : la non supprimable est expliquée avant toute action, les autres partent sur un geste explicite", async ({ page }) => {
  await inscrire(page);
  await demandeEnvoyee(page, "Liste envoyée");
  const a = await liste(page, "Brouillon A");
  const b = await liste(page, "Brouillon B");
  await page.goto("/chantiers?vue=suivi");
  // Seule : la raison précise, et « Marquer terminée » (l'action qui existe vraiment).
  await page.getByRole("button", { name: "Actions : Liste envoyée" }).click();
  await page.getByRole("menuitem", { name: "Supprimer définitivement" }).click();
  const refus = page.getByRole("alertdialog", { name: "Cette liste ne peut pas être supprimée" });
  await expect(refus).toContainText("Cette liste est liée à une demande déjà envoyée. Elle ne peut pas être supprimée.");
  await expect(refus.getByRole("button", { name: "Marquer terminée" })).toBeVisible();
  await refus.getByRole("button", { name: "Fermer" }).click();

  // Sélection multiple.
  await page.getByRole("button", { name: "Sélectionner" }).click();
  const barre = page.getByRole("region", { name: "Sélection" });
  await expect(barre.getByRole("button", { name: "Supprimer (0)" })).toBeDisabled();
  for (const nom of ["Liste envoyée", "Brouillon A", "Brouillon B"]) await page.getByRole("checkbox", { name: `Choisir : ${nom}` }).check();
  await barre.getByRole("button", { name: "Supprimer (3)" }).click();
  const explication = page.getByRole("alertdialog", { name: "1 listes ne peuvent pas être supprimées" }).or(page.getByRole("alertdialog", { name: /ne peuvent pas être supprimées|ne peut pas être supprimée/ }));
  await expect(explication).toContainText("Liste envoyée");
  await expect(explication).toContainText("Cette liste est liée à une demande déjà envoyée.");
  // Rien n'est parti tant que l'artisan n'a pas choisi.
  expect((await apiJson(page, "GET", `/v1/projects/${a.projetId}`)).status).toBe(200);
  await explication.getByRole("button", { name: "Supprimer les 2 autres listes" }).click();
  const confirmer = page.getByRole("alertdialog", { name: "Supprimer définitivement 2 listes ?" });
  await expect(confirmer).toContainText("Brouillon A");
  await expect(confirmer).toContainText("Brouillon B");
  await confirmer.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 listes supprimées définitivement" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Brouillon [AB]/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Liste envoyée/ })).toBeVisible();
  for (const id of [a.projetId, b.projetId]) expect((await apiJson(page, "GET", `/v1/projects/${id}`)).status).toBe(404);
});

test("Accueil et Mes listes, thèmes clair et sombre : le titre et le texte des cartes se lisent (contraste AA)", async ({ page }) => {
  await inscrire(page);
  // L'accueil d'un nouveau compte d'abord (« Mon premier quantitatif »), puis la liste créée pour « Mes demandes ».
  // Sur téléphone, l'accueil allégé (Greg, 11 décembre 2026) : la carte « Fais ton premier quantitatif ».
  const premier = test.info().project.name === "telephone" ? "Fais ton premier quantitatif" : "Faire mon premier quantitatif";
  for (const [url, texte, theme] of [["/", premier, "sombre"], ["/", premier, "clair"], ["/chantiers?vue=suivi", "Liste du thème", "sombre"], ["/chantiers?vue=suivi", "Liste du thème", "clair"]] as const) {
    if (url !== "/" && theme === "sombre") await liste(page, "Liste du thème");
    await page.evaluate((t) => localStorage.setItem("mobiiz-theme", t), theme);
    {
      await page.goto(url);
      // Les brouillons de « Mes demandes » sont repliés en bas (Greg, 22 novembre 2026) : on les déplie.
      if (url !== "/") await page.getByText(/^\d+\+? listes? à terminer$/).click();
      await expect(page.locator("main").getByText(texte, { exact: true }).first()).toBeVisible();
      const ratios = await page.evaluate((cible) => {
        const toile = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        const rgb = (c: string) => {
          toile.clearRect(0, 0, 1, 1);
          toile.fillStyle = c;
          toile.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = toile.getImageData(0, 0, 1, 1).data;
          return [r!, g!, b!, a! / 255];
        };
        const lum = (c: number[]) => [0, 1, 2].reduce((s, i) => { const x = c[i]! / 255; return s + [0.2126, 0.7152, 0.0722][i]! * (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); }, 0);
        const fond = (el: Element | null): number[] => {
          for (let e = el; e; e = e.parentElement) {
            const c = rgb(getComputedStyle(e).backgroundColor);
            if (c[3]! > 0.9) return c;
          }
          return rgb(getComputedStyle(document.body).backgroundColor);
        };
        const ratio = (el: Element) => {
          const t = rgb(getComputedStyle(el).color);
          const f = fond(el);
          const m = [0, 1, 2].map((i) => t[i]! * t[3]! + f[i]! * (1 - t[3]!));
          const [a, b] = [lum(m), lum(f)].sort((x, y) => y - x);
          return (a! + 0.05) / (b! + 0.05);
        };
        const h1 = document.querySelector("main h1")!;
        const carte = [...document.querySelectorAll("main a span, main section h2")].find((s) => s.textContent === cible)!;
        return { titre: ratio(h1), carte: ratio(carte) };
      }, texte);
      expect(ratios.titre, `${theme} ${url} titre`).toBeGreaterThanOrEqual(4.5);
      expect(ratios.carte, `${theme} ${url} carte`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("Audit UX (1er novembre 2026) : sur un iPhone SE, « Sélectionner » ne chevauche plus les filtres ; « Télécharger » du PDF est lisible ; le menu du bas en 12 px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await inscrire(page);
  // Deux listes : l'offre gratuite des e2e (paywall allumé) en permet trois.
  const { projetId } = await liste(page, "Liste A");
  await liste(page, "Liste B");
  await page.goto("/chantiers?vue=suivi");
  const selectionner = page.getByRole("button", { name: "Sélectionner" });
  await expect(selectionner).toBeVisible();
  const s = (await selectionner.boundingBox())!;
  // Cinq filtres : la rangée défile au doigt ; seuls ceux visibles dans la rangée peuvent chevaucher « Sélectionner ».
  const rangee = (await page.getByRole("group", { name: "Filtrer" }).boundingBox())!;
  for (const nom of ["Toutes", "À terminer", "Envoyées", "Réponses reçues", "Terminées"]) {
    const brut = (await page.getByRole("group", { name: "Filtrer" }).getByRole("button", { name: nom }).boundingBox())!;
    const gauche = Math.max(brut.x, rangee.x);
    const droite = Math.min(brut.x + brut.width, rangee.x + rangee.width);
    if (droite <= gauche) continue;
    const f = { x: gauche, y: brut.y, width: droite - gauche, height: brut.height };
    const chevauche = f.x < s.x + s.width && s.x < f.x + f.width && f.y < s.y + s.height && s.y < f.y + f.height;
    expect(chevauche, `« ${nom} » chevauche « Sélectionner »`).toBe(false);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // Le menu du bas : libellés à 12 px, sans déborder.
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  for (const nom of ["Accueil", "Demandes", "Groupés", "Messages"]) {
    const lien = nav.getByRole("link", { name: nom });
    expect(await lien.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
    const b = (await lien.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(375);
  }
  // L'afficheur PDF : « Télécharger » en encre sur le jaune (plus de blanc sur jaune), « Fermer » lisible en sombre.
  for (const theme of ["sombre", "clair"] as const) {
    await page.evaluate((t) => localStorage.setItem("mobiiz-theme", t), theme);
    await page.goto("/chantiers?vue=suivi");
    await page.getByRole("heading", { name: "Mes demandes", level: 1 }).waitFor();
    await page.evaluate((id) => window.dispatchEvent(new CustomEvent("baticlair:open-file", { detail: { url: `/v1/projects/${id}/demande-de-devis.pdf?apercu=1`, title: "Le PDF joint", fileName: "demande.pdf" } })), projetId);
    const telecharger = page.getByRole("link", { name: "Télécharger" });
    await expect(telecharger).toBeVisible({ timeout: 30_000 });
    expect(await telecharger.evaluate((el) => getComputedStyle(el).color), theme).toBe("rgb(19, 9, 1)");
    expect(await page.getByRole("button", { name: "Fermer le document" }).evaluate((el) => getComputedStyle(el).color), theme).toBe("rgb(255, 255, 255)");
    await page.getByRole("button", { name: "Fermer le document" }).click();
  }
});

test("Dossier d'une demande (Greg, 6 novembre 2026) : Suivi, Offres, Documents ; le négoce va répondre, demande une précision, l'artisan répond d'ici ; l'onglet se garde dans l'adresse", async ({ page }, info) => {
  test.setTimeout(120_000);
  await inscrire(page);
  const { projectId, recipientId } = await demandeEnvoyee(page, "Toiture Le Goff");
  // Le négoce, par son lien sécurisé (boîte de test) : une question (« Je vais répondre » est supprimé, 11 décembre 2026).
  const demande = (await apiJson<{ items: { recipients: { id: string; supplier: { email: string } }[] }[] }>(page, "GET", `/v1/projects/${projectId}/price-requests`)).body.items[0]!;
  const emailNegoce = demande.recipients[0]!.supplier.email;
  const mails = await page.evaluate(async (to) => (await (await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: "Bearer e2e-secret-de-la-tache" } })).json()).emails as { text: string }[], emailNegoce);
  const jeton = /\/chiffrer\/([A-Za-z0-9_-]+)/.exec(mails.at(-1)!.text)![1]!;
  const negoce = await page.context().newPage();
  await negoce.goto(`/chiffrer/${jeton}`);
  const reponse = negoce.getByRole("region", { name: "Votre devis" });
  await expect(negoce.getByRole("button", { name: "Je vais répondre" })).toHaveCount(0);
  await reponse.getByRole("button", { name: "J'ai besoin d'une précision" }).click();
  await reponse.getByLabel("Votre question").fill("Les liteaux : traités classe 2 ou classe 4 ?");
  await reponse.getByRole("button", { name: "Envoyer ma question" }).click();
  await expect(negoce.getByRole("region", { name: "Votre question" })).toContainText("sa réponse s'affichera ici");
  await negoce.screenshot({ path: `test-results/negoce/${info.project.name}-question.png`, fullPage: true });

  await page.goto(`/chantiers/${projectId}`);
  const onglets = page.getByRole("tablist", { name: "Dossier de la demande" });
  await expect(onglets.getByRole("tab")).toHaveText(["Suivi", "Offres", "Documents"]);
  await expect(onglets.getByRole("tab", { name: "Suivi" })).toHaveAttribute("aria-selected", "true");
  // Suivi : le négoce, son intention, sa question ; l'artisan répond d'ici.
  const suivi = page.getByRole("region", { name: "Suivi de la demande" });
  await expect(suivi.getByText("Va répondre")).toHaveCount(0);
  await expect(suivi).toContainText("Les liteaux : traités classe 2 ou classe 4 ?");
  // Plus de « Écrire à » (mailto) : les échanges passent par la messagerie de Mobiiz (Greg, 22 novembre 2026).
  await expect(suivi.getByRole("link", { name: /^Écrire à/ })).toHaveCount(0);
  await suivi.getByLabel("Ta réponse").fill("Classe 4, autoclave vert.");
  await suivi.getByRole("button", { name: /^Envoyer ma réponse à / }).click();
  await expect(suivi.getByText("Ta réponse : « Classe 4, autoclave vert. »")).toBeVisible();
  await suivi.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/negoce/${info.project.name}-suivi.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  // La réponse s'affiche sur la page du négoce.
  await negoce.reload();
  await expect(negoce.getByRole("region", { name: "Votre question" })).toContainText("Classe 4, autoclave vert.");
  await negoce.close();
  // Offres : rien encore, puis le devis rangé.
  await onglets.getByRole("tab", { name: "Offres" }).click();
  await expect(page).toHaveURL(/onglet=offres/);
  await expect(page.getByRole("tabpanel", { name: "Offres" }).getByText("Aucune offre reçue pour l'instant. Tu seras prévenu à chaque réponse.")).toBeVisible();
  await expect(page.getByRole("tabpanel", { name: "Suivi", includeHidden: true })).toBeHidden();
  await reponseRecue(page, recipientId);
  await page.reload();
  const offres = page.getByRole("tabpanel", { name: "Offres" });
  await expect(offres.getByRole("button", { name: "Ouvrir le devis (PDF)" })).toBeVisible();
  // Documents : la demande envoyée et le devis du négoce.
  await onglets.getByRole("tab", { name: "Documents" }).click();
  const documents = page.getByRole("tabpanel", { name: "Documents" });
  await expect(documents.getByRole("button", { name: /^Demande envoyée à Négoce/ })).toBeVisible();
  await expect(documents.getByRole("button", { name: /^Devis d'un négoce/ })).toBeVisible();
  // Retour au Suivi : l'écran du chantier, tel qu'avant ; une ancienne adresse (« reponses ») mène au Suivi.
  await onglets.getByRole("tab", { name: "Suivi" }).click();
  await expect(page).not.toHaveURL(/onglet=/);
  await expect(page.getByRole("tabpanel", { name: "Suivi" })).toBeVisible();
  await page.goto(`/chantiers/${projectId}?onglet=reponses`);
  await expect(onglets.getByRole("tab", { name: "Suivi" })).toHaveAttribute("aria-selected", "true");
  // Grand écran (1536 px et plus, revue UX du 8 novembre 2026) : la liste des demandes reste à gauche.
  if (page.viewportSize()!.width >= 1280) {
    await page.setViewportSize({ width: 1600, height: 900 });
    await expect(page.getByRole("navigation", { name: "Mes demandes" }).getByRole("link", { name: /Toiture Le Goff/ })).toHaveAttribute("aria-current", "page");
  }
});

test("Mission éteinte : annoncée dans le ＋ (Bientôt disponible, fiche, Préviens-moi), rien d'autre d'accessible, le serveur refuse", async ({ page }, info) => {
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « Missions n'ouvre pas, mais elle est annoncée ») : avant (7 décembre), la tuile
  // du ＋ n'existait pas quand Mission était éteinte → elle reste avec « Bientôt disponible » et ouvre une fiche courte, jamais
  // l'écran Missions. L'onglet, l'accueil et les écrans de Mission restent invisibles.
  await inscrire(page);
  const nav = page.getByRole("navigation", { name: "Navigation principale" });
  await expect(nav.getByRole("link", { name: /Missions/ })).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await nav.getByRole("button", { name: "Créer" }).click();
    const creer = page.getByRole("dialog", { name: "Créer" });
    await expect(creer.getByRole("button", { name: /^Nouveau quantitatif/ })).toBeVisible();
    const tuile = creer.getByRole("button", { name: /^Mission/ });
    await expect(tuile).toContainText("Bientôt disponible");
    await tuile.click();
    const fiche = page.getByRole("dialog", { name: "Missions" });
    await expect(fiche.getByText("Tu te lances à ton compte ? Trouve des missions près de chez toi.")).toBeVisible();
    await expect(fiche.getByText("Carnet plein ? Trouve du renfort.")).toBeVisible();
    await expect(fiche.getByText("Mise en relation entre pros du bâtiment.")).toBeVisible();
    await expect(page).not.toHaveURL(/missions/);
    await fiche.getByRole("button", { name: "En savoir plus sur Missions" }).click();
    await expect(fiche.getByText(/Ni intérim, ni recrutement/)).toBeVisible();
    await fiche.getByRole("button", { name: "En savoir plus sur Missions" }).click();
    await page.screenshot({ path: `test-results/missions-fiche/${info.project.name}-fiche.png` });
    // Un toucher, pas de formulaire : l'entreprise est sur la liste d'attente de Missions.
    await fiche.getByRole("button", { name: "Préviens-moi à l'ouverture" }).click();
    await expect(fiche.getByRole("status")).toHaveText("C'est noté : on te prévient dès que Missions ouvre.");
    await page.screenshot({ path: `test-results/missions-fiche/${info.project.name}-inscrit.png` });
    const etat = await apiJson<{ missions: { inscrit: boolean } }>(page, "GET", "/v1/communaute");
    expect(etat.body.missions.inscrit).toBe(true);
    // « Fermer » referme tout, sans quitter l'écran ; rouverte, la fiche se souvient.
    await fiche.getByRole("button", { name: "Fermer", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await nav.getByRole("button", { name: "Créer" }).click();
    await page.getByRole("dialog", { name: "Créer" }).getByRole("button", { name: /^Mission/ }).click();
    await expect(page.getByRole("dialog", { name: "Missions" }).getByRole("status")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(page.getByText("Bientôt", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Missions près de toi" })).toHaveCount(0);
  // Une adresse de Mission ouverte à la main mène à « Missions : bientôt » (RÈGLE CHANGÉE, audit du 18 décembre 2026 ;
  // avant, à l'accueil sans un mot) : le principe et « Retour à l'accueil ».
  for (const adresse of ["/missions", "/missions/nouvelle"]) {
    await page.goto(adresse);
    await expect(page).toHaveURL(/\/missions\/bientot$/);
    const bientot = page.getByRole("region", { name: "Missions : bientôt" });
    await expect(bientot).toContainText("Mobiiz fait seulement la mise en relation");
    await expect(bientot.getByRole("link", { name: "Retour à l'accueil" })).toHaveAttribute("href", "/");
  }
  await page.getByRole("link", { name: "Retour à l'accueil" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await apiJson(page, "GET", "/v1/missions/annonces?type=mission")).status).toBe(404);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
