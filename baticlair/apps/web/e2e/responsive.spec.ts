import { expect, test, type Page } from "@playwright/test";
import { calculerEtVoirMaListe, repondreAuxQuestions, continuerQuandLesSuggestionsSOuvrent } from "./discussion";
import { confirmerAnalyseDoffice } from "./confirmer-analyse";

test.beforeEach(async ({ page }) => {
  await confirmerAnalyseDoffice(page);
});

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
 * LE GUIDE DU PREMIER LANCEMENT (Greg, 24 octobre 2026) s'ouvre par-dessus l'app une fois par compte : chaque parcours le
 * passe dès qu'il paraît (« Passer »), sauf le test du guide, qui retire ce réflexe.
 */
async function passeGuide(page: Page): Promise<Page> {
  await continuerQuandLesSuggestionsSOuvrent(page);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  return page;
}

test.beforeEach(async ({ page }) => {
  await passeGuide(page);
});

/**
 * PASSE RESPONSIVE (lot B) : chaque écran du parcours tient sur un téléphone, une tablette (portrait et paysage) et un
 * ordinateur, sans défilement horizontal ni bouton coupé. Les captures (test-results/responsive) servent à relire la
 * mise en page ; le test casse si une page déborde en largeur.
 */
const WIDTHS = [
  { name: "telephone", width: 375, height: 812 },
  // Plan « finition », bloc 5 : le plus petit iPhone encore vendu (SE, 375 × 667) ; les barres figées en bas y mangent le plus.
  { name: "iphone-se", width: 375, height: 667 },
  { name: "tablette", width: 768, height: 1024 },
  { name: "tablette-paysage", width: 1024, height: 768 },
  { name: "ordinateur", width: 1440, height: 900 },
] as const;

const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Aucune page ne défile en largeur, et aucun bouton visible ne sort de l'écran. */
async function fits(page: Page, label: string) {
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const wide = document.documentElement.scrollWidth > width + 1;
    const cut = [...document.querySelectorAll("button, a")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        // Un écran du guide qui n'est pas affiché (rangé à côté, dans sa piste qui défile) est inerte : hors de portée.
        if (el.closest("[inert]")) return false;
        return r.width > 0 && r.height > 0 && style.visibility !== "hidden" && (r.right > width + 1 || r.left < -1);
      })
      .map((el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40));
    return { wide, cut };
  });
  expect(overflow, label).toEqual({ wide: false, cut: [] });
}

async function shoot(page: Page, size: string, name: string) {
  await page.screenshot({ path: `test-results/responsive/${size}-${name}.png`, fullPage: true });
  await fits(page, `${size} · ${name}`);
}

for (const size of WIDTHS) {
  test(`responsive ${size.name} (${size.width} px) : du compte à la comparaison, rien ne déborde`, async ({ page }, info) => {
    test.skip(info.project.name !== "ordinateur", "Une passe par largeur suffit (les largeurs sont fixées ici).");
    test.setTimeout(120_000);
    await page.setViewportSize({ width: size.width, height: size.height });

    await page.goto("/connexion");
    await shoot(page, size.name, "01-connexion");
    // Onboarding du 19 novembre 2026 : « Créer un compte » mène à /commencer (carte, métier, e-mail) ; l'inscription
    // complète reste servie pour les parcours de test.
    await expect(page.getByRole("link", { name: "Créer un compte" })).toHaveAttribute("href", "/commencer");
    await page.goto("/inscription?metier=roofing");
    await shoot(page, size.name, "02-inscription");
    await page.getByLabel("Prénom et nom").fill("Jean Martin");
    await page.getByLabel("Nom de ton entreprise").fill("Toitures Martin");
    await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
    await page.getByLabel("E-mail professionnel").fill(`responsive-${unique()}@example.fr`);
    await page.getByLabel("Mot de passe").fill("motdepasse-solide");
    await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    // R7 (27 octobre 2026) : l'écran dédié « Voici ton adresse Mobiiz : … » avant l'accueil.
    await expect(page.getByRole("heading", { name: "Voici ton adresse Mobiiz :" })).toBeVisible();
    await shoot(page, size.name, "02b-adresse-mobiiz");
    await page.getByRole("button", { name: "C'est compris" }).click();
    await expect(page.getByRole("heading", { name: /^(Bonjour|Paie tes matériaux moins cher)/ })).toBeVisible();
    await shoot(page, size.name, "03-accueil");

    await page.goto("/chantiers/nouveau?mode=assistant");
    await expect(page.getByLabel(/^(Déposer mon devis|Choisir un PDF ou un fichier)$/)).toBeVisible();
    await shoot(page, size.name, "04-nouveau-chantier");

    await page.goto("/");
    await page.getByRole("button", { name: "Mon menu" }).click();
    await page.getByRole("menuitem", { name: "Profil et paramètres" }).click();
    await page.getByRole("link", { name: /^Guide et chantier fictif/ }).click();
    await page.getByRole("button", { name: "Essayer avec un chantier fictif" }).click();
    await expect(page.getByRole("heading", { name: "Démo – Toiture Martin" })).toBeVisible();
    // §48 : la lecture part d'elle-même ; l'écran des questions (s'il y en a) passe par « Calculer ma liste ».
    const questions = page.getByRole("region", { name: "Les questions" });
    const list = page.getByRole("region", { name: "Liste des fournitures" });
    // Sans question, le calcul part seul et finit lui aussi par le récapitulatif et « Voir ma liste ».
    const voir = page.getByRole("button", { name: "Voir ma liste", exact: true });
    await expect(list.or(questions).or(voir).first()).toBeVisible({ timeout: 60_000 });
    if (await voir.isVisible()) await voir.click();
    else if (await questions.isVisible()) {
      await shoot(page, size.name, "05a-questions");
      await repondreAuxQuestions(page);
      await calculerEtVoirMaListe(page);
    }
    await expect(list.getByRole("button", { name: "Demander les prix à mes négoces" })).toBeVisible();
    // Plan « finition », bloc 5 (capture iPhone SE) : le suivi suit la liste tout de suite, jamais « Ta liste se prépare » au-dessus d'elle.
    await expect(page.getByRole("region", { name: "Suivi du chantier" })).toContainText(/Ta liste est (là|prête)/, { timeout: 5_000 });
    await shoot(page, size.name, "05-liste-des-fournitures");
    // Reprise du 4 décembre 2026 (Greg) : crochets d'office et gouttière arrondie sont « à vérifier » ; l'envoi attend leur « Valider ».
    const valider = list.getByRole("button", { name: /^Valider : / });
    for (let i = 0; i < 20 && (await valider.count()) > 0; i++) {
      const avant = await valider.count();
      await valider.and(page.locator(":enabled")).first().click();
      await expect.poll(() => valider.count(), { timeout: 15_000 }).toBeLessThan(avant);
    }
    await expect(valider).toHaveCount(0);

    await page.getByRole("button", { name: "Demander les prix à mes négoces" }).click();
    const apercu = page.getByRole("dialog", { name: "À qui j'envoie ?" });
    await expect(apercu).toBeVisible();
    await shoot(page, size.name, "06-apercu-envoi");
    for (const name of ["Tuilerie de l'Ouest (démo)", "Négoce Breizh (démo)", "Matériaux Atlantique (démo)"]) {
      await apercu.getByRole("checkbox", { name: new RegExp(name.replace(/[()]/g, "\\$&")) }).check();
    }
    await apercu.getByRole("button", { name: "Continuer" }).click();
  // Lot final, point 4 : « Voici ce que ton négoce va recevoir », puis « Envoyer ».
  await page.getByRole("dialog", { name: "Voici ce que ton négoce va recevoir" }).getByRole("button", { name: "Envoyer", exact: true }).click();
    const cards = page.getByRole("list", { name: "Tes fournisseurs" }).getByRole("listitem");
    await expect(cards.first()).toBeVisible();
    await shoot(page, size.name, "07-apres-envoi");

    // Greg (23 octobre) : plus de « Comparer les offres » par chantier en mode mois ; les prix viennent du regroupement.
    await expect(page.getByRole("button", { name: "Comparer les offres" })).toHaveCount(0);

    await page.goto("/chantiers?vue=suivi");
    await expect(page.getByText("Démo – Toiture Martin").first()).toBeVisible();
    await shoot(page, size.name, "09-chantiers");
    await page.goto("/fournisseurs");
    await expect(page.getByRole("heading").first()).toBeVisible();
    await shoot(page, size.name, "10-fournisseurs");
    await page.goto("/compte");
    await expect(page.getByRole("heading").first()).toBeVisible();
    await shoot(page, size.name, "11-compte");
  });
}


/**
 * ZONE DE TOUCHER (audit du 18 décembre 2026, paquet 5) : un lien écrit dans une phrase (« Voir les tarifs ») répond au
 * doigt sur 44 px de haut au moins, sans que le texte bouge (zone invisible autour du lien, `globals.css`).
 */
test("zone de toucher : « Voir les tarifs » répond au doigt sur 44 px de haut", async ({ page }) => {
  await page.goto("/");
  const lien = page.getByRole("link", { name: "Voir les tarifs" }).first();
  await lien.scrollIntoViewIfNeeded();
  const box = (await lien.boundingBox())!;
  expect(box.height).toBeLessThan(44);
  const touche = (dy: number) =>
    page.evaluate(
      ([x, y]) => (document.elementFromPoint(x, y)?.closest("a")?.getAttribute("href") ?? null),
      [box.x + box.width / 2, box.y + box.height / 2 + dy] as const,
    );
  // 21 px au-dessus et au-dessous du milieu : toujours le lien des tarifs.
  expect(await touche(-21)).toBe("/tarifs");
  expect(await touche(21)).toBe("/tarifs");
});

test("zone de toucher : « Créer un compte » de la connexion répond au doigt sur 44 px de haut", async ({ page }) => {
  await page.goto("/connexion");
  const lien = page.getByRole("link", { name: "Créer un compte" });
  const box = (await lien.boundingBox())!;
  expect(box.height).toBeLessThan(44);
  const touche = (dy: number) =>
    page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("a")?.getAttribute("href") ?? null, [box.x + box.width / 2, box.y + box.height / 2 + dy] as const);
  expect(await touche(-21)).toBe("/commencer");
  expect(await touche(21)).toBe("/commencer");
});
