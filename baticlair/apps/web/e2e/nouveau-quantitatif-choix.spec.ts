import { expect, test, type Page } from "@playwright/test";

/**
 * « NOUVEAU QUANTITATIF » (Greg, 13 décembre 2026, capture iPhone Safari) : trois choix dans cet ordre, « Déposer mon
 * devis » (jaune, un toucher ouvre le choix du fichier), « À la voix », « Je saisis ma liste » ; plus de « Mobiiz m'aide »
 * ni du paragraphe « Tu peux changer en cours de route… ». Et, au format Safari iPhone (zone visible réduite par les
 * barres de Safari), rien d'un écran du quantitatif n'est caché par la barre du bas ni par le ＋, une fois en bas de page.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// Safari sur iPhone 14 : 390 px de large, environ 664 px visibles une fois les barres de Safari affichées.
test.use({
  viewport: { width: 390, height: 664 },
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
});

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "telephone", "format Safari iPhone seulement");
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function inscrire(page: Page) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill("BATI invest");
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`artisan-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
}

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

/**
 * En bas de la page, chaque bouton, lien ou champ visible se touche vraiment : le point au centre est bien lui, jamais la
 * barre du bas ni le ＋ par-dessus. Rend les éléments cachés (vide = rien de masqué).
 */
async function masquesEnBas(page: Page, racine = "main"): Promise<string[]> {
  await page.waitForTimeout(300);
  // La page et chaque zone qui défile (un écran plein a la sienne) jusqu'en bas.
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    for (const el of document.querySelectorAll<HTMLElement>("*")) if (el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(600);
  return page.evaluate((racine) => {
    const nav = document.querySelector('nav[aria-label="Navigation principale"]');
    const caches: string[] = [];
    const sel = ["a", "button", "input:not([type=file]):not(.sr-only)", "textarea", "[role=button]"].map((x) => `${racine} ${x}`).join(", ");
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      if (nav?.contains(el) || el.closest("[data-barre-action]")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
      if (getComputedStyle(el).visibility === "hidden" || el.closest("[aria-hidden=true]")) continue;
      // Seuls les éléments entiers dans l'écran : un élément coupé en haut se voit en remontant.
      if (r.top < 0) continue;
      const x = r.left + r.width / 2;
      const y = Math.min(r.bottom - 2, r.top + r.height / 2);
      const dessus = document.elementFromPoint(x, y);
      // Seul compte ce qui vient d'ailleurs (la barre du bas, le ＋, une barre fixe) : une rangée qui défile de côté se rogne elle-même.
      const zone = document.querySelector(racine);
      if (dessus && !el.contains(dessus) && !dessus.contains(el) && !zone?.contains(dessus)) caches.push(`${(el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 40)} sous ${(dessus.closest("[aria-label]")?.getAttribute("aria-label") ?? dessus.tagName).slice(0, 30)}`);
    }
    return caches;
  }, racine);
}

test("trois choix (Déposer mon devis, Photo ou voix, Je saisis ma liste), le fichier part à l'analyse sans écran entre deux, et rien du quantitatif n'est caché par la barre du bas ni le ＋ au format Safari iPhone", async ({ page }) => {
  test.setTimeout(180_000);
  await inscrire(page);
  await page.goto("/chantiers/nouveau");
  await expect(page.getByRole("heading", { name: "Nouveau quantitatif", level: 1 })).toBeVisible();
  const main = page.locator("main");
  // L'ordre et les mots de Greg.
  const titres = await main.locator("a, label").filter({ hasText: /^(Déposer mon devis|Photo ou voix|Je saisis ma liste)/ }).allInnerTexts();
  expect(titres.map((t) => t.split("\n")[0])).toEqual(["Déposer mon devis", "Photo ou voix", "Je saisis ma liste"]);
  await expect(main.getByText("PDF ou photo de ton devis.")).toBeVisible();
  await expect(main.getByText("Une photo de ton chantier, ou tu le décris en parlant.")).toBeVisible();
  await expect(main.getByText("Je choisis mes matériaux moi-même.")).toBeVisible();
  // Ancien supprimé.
  await expect(main.getByText("Mobiiz m'aide")).toHaveCount(0);
  await expect(main.getByText(/Tu peux changer en cours de route/)).toHaveCount(0);
  // « Déposer mon devis » : le choix du fichier du téléphone (PDF ou image, sans forcer l'appareil photo).
  const champ = main.getByLabel("Déposer mon devis");
  await expect(champ).toHaveAttribute("type", "file");
  await expect(champ).toHaveAttribute("accept", "application/pdf,.pdf,image/*");
  await expect(champ).not.toHaveAttribute("capture", /.*/);
  expect(await masquesEnBas(page)).toEqual([]);
  await page.screenshot({ path: "test-results/nouveau-quantitatif-choix.png" });
  // Le fichier choisi part directement à l'analyse (la fenêtre « Analyser ce document ? » s'ouvre, rien n'est dépensé).
  await champ.setInputFiles({ name: "devis.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
  await expect(page).toHaveURL(/mode=assistant&entree=fichier/);
  await expect(page.getByRole("alertdialog", { name: "Analyser ce document ?" }).or(page.getByText(/Je lis ton devis/)).first()).toBeVisible({ timeout: 15_000 });

  // Les autres écrans du quantitatif : la saisie à la main, « À la voix », et la liste d'un chantier.
  await page.goto("/chantiers/nouveau?mode=manuel");
  const saisie = page.getByRole("dialog", { name: "Saisir ma liste" });
  await expect(saisie.or(page.locator("main")).first()).toBeVisible();
  expect(await masquesEnBas(page, (await saisie.count()) ? '[role="dialog"][aria-label="Saisir ma liste"]' : "main")).toEqual([]);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await expect(page.locator("main")).toBeVisible();
  expect(await masquesEnBas(page)).toEqual([]);
  // UNE SEULE BARRE (Greg, 24 décembre 2026) : un appareil photo (l'appareil ou la galerie, sans « capture »), le champ, un micro.
  const ecran = page.getByRole("dialog", { name: "Nouveau quantitatif" });
  await expect(ecran.getByRole("heading", { name: "Décris-moi ton chantier, ou envoie une photo." })).toBeVisible();
  for (const ancien of ["Dicter", "Écrire plutôt", "Prendre une photo", "Ma galerie", "Voir un exemple", "Dis-moi ton chantier"]) await expect(ecran.getByText(ancien, { exact: false })).toHaveCount(0);
  await expect(ecran.getByText(/pente|exposition|DTU/i)).toHaveCount(0);
  await expect(ecran.getByRole("button", { name: "Parler avec Mobiiz" })).toHaveCount(1);
  const photo = ecran.getByLabel("Photo de ton chantier");
  await expect(photo).not.toHaveAttribute("capture", /.*/);
  await expect(photo).toHaveAttribute("accept", "image/*,application/pdf");
  expect(await ecran.getByLabel("Envoyer une photo").evaluate((l) => (l as HTMLLabelElement).htmlFor)).toBe(await photo.getAttribute("id"));
  // Un exemple remplit la case ; le micro laisse la place à l'envoi ; la liste se construit dès le premier message.
  await ecran.getByRole("button", { name: /^Réfection ardoise 32×22/ }).tap();
  await expect(ecran.getByRole("textbox", { name: "Ton message" })).toHaveValue("Réfection ardoise 32×22, 2 pans de 60 m²");
  await expect(ecran.getByRole("button", { name: "Parler avec Mobiiz" })).toHaveCount(0);
  let suite: () => void = () => undefined;
  const attente = new Promise<void>((f) => (suite = f));
  await page.route("**/v1/quantitatifs?ecran=1", async (r) => {
    await attente;
    await r.continue();
  });
  await ecran.getByRole("button", { name: "Envoyer le message" }).tap();
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : « Ma liste, N articles » → « Mon chantier · N lignes » (la fiche et la liste).
  await expect(ecran.getByRole("button", { name: "Mon chantier · 1 ligne" })).toBeVisible();
  await expect(ecran.getByRole("textbox", { name: "Ton message" })).toHaveValue("");
  suite();
  await expect(page).toHaveURL(/\/chantiers\/[0-9a-f-]{36}/, { timeout: 40_000 });
  const maListe = page.getByRole("button", { name: /^Mon chantier · \d+ lignes?/ });
  await expect(maListe).toBeVisible({ timeout: 20_000 });
  await maListe.tap();
  await expect(page.getByRole("dialog", { name: "Mon chantier" }).getByRole("list", { name: "Lignes de ma liste" }).getByRole("listitem").first()).toContainText("Ardoises naturelles 32×22");
  const q = await apiJson<{ id: string; projetId: string }>(page, "POST", "/v1/quantitatifs", { reference: "Le Goff", adresse: "3 rue du Port, 22500 Paimpol", lignes: Array.from({ length: 8 }, (_, i) => ({ libelle: `Chatière de ventilation ${i + 1}`, quantite: "4", unite: "u" })) });
  expect(q.status).toBe(201);
  let courant = (await apiJson<{ questions: { id: string; boutons: { valeur: string }[] }[] }>(page, "GET", `/v1/quantitatifs/${q.body.id}`)).body;
  for (let i = 0; i < 15 && courant.questions.length > 0; i++) {
    const question = courant.questions[0]!;
    courant = (await apiJson<typeof courant>(page, "POST", `/v1/quantitatifs/${q.body.id}/reponses`, { reponses: [{ question: question.id, valeur: question.boutons[0]?.valeur ?? "ok" }] })).body;
  }
  expect((await apiJson(page, "POST", `/v1/quantitatifs/${q.body.id}/validation`)).status).toBe(200);
  await page.goto(`/chantiers/${q.body.projetId}`);
  await expect(page.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
  expect(await masquesEnBas(page)).toEqual([]);
  await page.screenshot({ path: "test-results/nouveau-quantitatif-liste.png" });
});
