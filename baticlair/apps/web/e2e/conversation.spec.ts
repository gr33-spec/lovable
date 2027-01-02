import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

/**
 * L'ÉCRAN DE LA CONVERSATION (Greg, 27 décembre 2026) : la conversation à gauche, le tableau du chantier à droite, qui se remplit sous
 * ses yeux ; sur téléphone, « Mon chantier · N » et un petit mot à chaque ligne. Un seul chemin : la voix, le clavier, un bouton, une case.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const cap = (nom: string) => (process.env.UX_CAPTURES ? path.join(process.env.UX_CAPTURES, nom) : path.join("test-results", "conversation", nom));

export async function compteCouvreur(page: Page) {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(`Toitures ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(`conversation-${unique()}@example.fr`);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour Jean/ }).or(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).first()).toBeVisible();
}
const ecran = (page: Page) => page.getByRole("dialog", { name: "Conversation du chantier" });
async function dire(page: Page, texte: string) {
  await ecran(page).getByRole("textbox", { name: "Ton message" }).fill(texte);
  await ecran(page).getByRole("button", { name: "Envoyer le message" }).click();
}
/** Le tableau : à droite sur ordinateur, en plein écran d'un toucher sur téléphone. */
async function tableau(page: Page, tel: boolean) {
  if (tel && !(await page.getByRole("dialog", { name: "Mon chantier" }).isVisible())) await page.getByRole("button", { name: /^Mon chantier/ }).click();
  return page.getByRole("region", { name: "Tableau du chantier" }).locator("visible=true");
}
const sansDebord = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

test("LA CONVERSATION ET SON TABLEAU : une phrase, les lignes apparaissent, les oublis acceptés entrent avec leur quantité, une case se corrige, la liste sort", { tag: "@safari" }, async ({ page }, info) => {
  test.setTimeout(150_000);
  const tel = info.project.name !== "ordinateur";
  await compteCouvreur(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await page.screenshot({ path: cap(`${info.project.name}-1-accueil.png`) });
  await dire(page, "12 m de gouttière zinc demi-ronde dév. 25 et une descente de 80 de 3 m");
  await expect(ecran(page).getByText(/Je t'ajoute aussi/)).toBeVisible({ timeout: 30_000 });
  // Le chantier existe dès sa première phrase : son adresse le dit.
  await expect(page).toHaveURL(/chantier=[0-9a-f-]{36}/);
  await page.screenshot({ path: cap(`${info.project.name}-2-question.png`) });
  let t = await tableau(page, tel);
  await expect(t.getByRole("listitem").filter({ hasText: /Gouttière zinc demi-ronde/ })).toContainText("4");
  await expect(t.getByRole("listitem").filter({ hasText: /Tubes de descente/ })).toContainText("2");
  await page.waitForTimeout(700);
  await page.screenshot({ path: cap(`${info.project.name}-3-tableau.png`) });
  await sansDebord(page);
  if (tel) await page.getByRole("button", { name: "Revenir à la conversation" }).click();

  // LES OUBLIS ACCEPTÉS SONT DANS LE TABLEAU, avec leur quantité, et Mobiiz le dit.
  await ecran(page).getByRole("button", { name: "Oui, ajoute tout" }).click();
  await expect(ecran(page).getByText(/C'est ajouté/)).toBeVisible();
  t = await tableau(page, tel);
  await expect(t.getByRole("listitem").filter({ hasText: /Crochets de gouttière/ })).toContainText("25");
  await expect(t.getByRole("listitem").filter({ hasText: /Naissance/ })).toHaveCount(1);

  // UNE CASE SE CORRIGE DU DOIGT, la conversation le sait.
  await t.getByRole("button", { name: /^Modifier : Crochets de gouttière/ }).click();
  await t.getByRole("textbox", { name: /Quantité : Crochets de gouttière/ }).fill("30");
  await page.screenshot({ path: cap(`${info.project.name}-4-case.png`) });
  await t.getByRole("button", { name: "Valider" }).click();
  await expect(t.getByRole("listitem").filter({ hasText: /Crochets de gouttière/ })).toContainText("30");
  if (tel) await page.getByRole("button", { name: "Revenir à la conversation" }).click();
  await expect(ecran(page).getByText(/Crochets de gouttière.* : 30/).first()).toBeVisible();
  await page.screenshot({ path: cap(`${info.project.name}-5-fin.png`) });

  // Recharger rouvre la conversation où elle en est.
  await page.reload();
  await expect(ecran(page).getByText("12 m de gouttière zinc demi-ronde dév. 25 et une descente de 80 de 3 m")).toBeVisible({ timeout: 30_000 });
  await ecran(page).getByRole("button", { name: "Voir ma liste", exact: true }).click();
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toContainText(/Crochets de gouttière/);
  await page.screenshot({ path: cap(`${info.project.name}-6-liste.png`) });
});

test("UNE CASE QUI MANQUE EST JAUNE, « je sais pas » la laisse au négoce, « sors-moi la liste » la sort tout de suite", async ({ page }, info) => {
  test.setTimeout(150_000);
  const tel = info.project.name !== "ordinateur";
  await compteCouvreur(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await dire(page, "une toiture tuile de 100 m²");
  await expect(ecran(page).getByText("Quel modèle de tuile ?")).toBeVisible({ timeout: 30_000 });
  let t = await tableau(page, tel);
  await expect(t.getByRole("button", { name: /Tuiles : modèle à donner/ })).toBeVisible();
  await expect(t.getByRole("button", { name: /Tuiles : modèle à donner/ })).toContainText("100");
  await page.screenshot({ path: cap(`${info.project.name}-7-manque.png`) });
  if (tel) await page.getByRole("button", { name: "Revenir à la conversation" }).click();
  await dire(page, "je m'en fous, sors-moi la liste");
  await expect(ecran(page).getByText("Voilà ta liste.")).toBeVisible({ timeout: 30_000 });
  t = await tableau(page, tel);
  await expect(t.getByText(/à préciser avec ton négoce/).first()).toBeVisible();
  await page.screenshot({ path: cap(`${info.project.name}-8-negoce.png`) });
  if (tel) await page.getByRole("button", { name: "Revenir à la conversation" }).click();
  // Jamais redemandé.
  await dire(page, "ajoute 4 chatières");
  await expect(ecran(page).getByText("Quel modèle de tuile ?")).toHaveCount(1);
});

test("« VOIR MA LISTE » TOUCHÉ AUSSITÔT : la liste n'ouvre qu'une fois enregistrée, le suivi la dit prête", async ({ page }) => {
  test.setTimeout(90_000);
  // La fin du tour (l'enregistrement) arrive une seconde et demie après le tableau, comme sur un réseau lent.
  await page.addInitScript(() => {
    const vrai = window.fetch.bind(window);
    window.fetch = async (...a: Parameters<typeof fetch>) => {
      const r = await vrai(...a);
      if (!String(a[0]).endsWith("/v1/quantitatifs/parler") || !r.body) return r;
      const lent = new TransformStream<Uint8Array, Uint8Array>({
        async transform(m, c) {
          const t = new TextDecoder().decode(m);
          const i = t.indexOf('{"type":"fin"');
          if (i < 0) return c.enqueue(m);
          c.enqueue(new TextEncoder().encode(t.slice(0, i)));
          await new Promise((ok) => setTimeout(ok, 1_500));
          (window as unknown as { __enregistre: boolean }).__enregistre = true;
          c.enqueue(new TextEncoder().encode(t.slice(i)));
        },
      });
      return new Response(r.body.pipeThrough(lent), { status: r.status, headers: r.headers });
    };
  });
  await compteCouvreur(page);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await dire(page, "une toiture tuile de 100 m²");
  await expect(ecran(page).getByText(/Quel modèle de tuile/)).toBeVisible({ timeout: 30_000 });
  await dire(page, "sors-moi la liste");
  await page.evaluate(() => ((window as unknown as { __enregistre: boolean }).__enregistre = false));
  await ecran(page).getByRole("button", { name: "Voir ma liste" }).click({ timeout: 30_000 });
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { __enregistre?: boolean }).__enregistre !== false)).toBe(true);
  await expect(page.getByRole("region", { name: "Suivi du chantier" })).toContainText(/Ta liste est (là|prête)/, { timeout: 5_000 });
});

test("ON LAISSE FINIR LE CHANTIER EN COURS (Greg, 28 décembre 2026) : le 3e chantier continue, le 4e est refusé avec « Passer à Pro »", async ({ page }) => {
  test.setTimeout(120_000);
  await compteCouvreur(page);
  for (let i = 1; i <= 3; i++) {
    await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
    await dire(page, `${i}2 m de gouttière zinc demi-ronde dév. 25`);
    await expect(page).toHaveURL(/chantier=[0-9a-f-]{36}/, { timeout: 30_000 });
  }
  await dire(page, "ajoute 20 crochets de gouttière");
  await expect(ecran(page).getByText("ajoute 20 crochets de gouttière")).toBeVisible();
  await expect(ecran(page).getByText(/analyses offertes sont utilisées/)).toHaveCount(0);
  await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
  await dire(page, "10 m de gouttière zinc demi-ronde dév. 25");
  await expect(ecran(page).getByText(/^Tes 3 analyses offertes sont utilisées\. Tes chantiers commencés vont jusqu'au bout\./)).toBeVisible({ timeout: 30_000 });
  await expect(ecran(page).getByRole("link", { name: "Je saisis ma liste" })).toBeVisible();
  await page.screenshot({ path: cap("quatrieme-chantier.png") });
  await ecran(page).getByRole("button", { name: "Passer à Pro" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Passer en Pro" })).toBeVisible();
});
