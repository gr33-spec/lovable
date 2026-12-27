import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * « JE SAISIS MA LISTE » : CATALOGUE INTELLIGENT (Greg, 27 décembre 2026) : « Mobiiz propose ce qui va avec ». Une liste
 * d'ardoise complète, les touchers comptés ; la recherche rangée ; le catalogue par ouvrage ; « tel que je l'écris » en dernier.
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const CAPTURES = process.env.UX_CAPTURES;

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Greg Exemple");
  await page.getByLabel("Nom de ton entreprise").fill(`Couverture ${unique()}`);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  const email = `artisan-${unique()}@example.fr`;
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await confirmerEmail(page, email);
  await page.goto("/chantiers/nouveau?mode=manuel");
  const ecran = page.getByRole("dialog", { name: "Saisir ma liste" });
  await expect(ecran.getByText("Chargement du catalogue…")).toHaveCount(0);
  await ecran.getByRole("heading", { name: "Quels matériaux veux-tu ajouter ?" }).click();
  await expect(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" })).toHaveCount(0);
});

const outils = (page: Page, projet: string) => {
  let touchers = 0;
  let caracteres = 0;
  return {
    ecran: page.getByRole("dialog", { name: "Saisir ma liste" }),
    toucher: async (l: Locator) => { await l.click(); touchers++; },
    taper: async (l: Locator, t: string, dejaDedans = false) => { if (!dejaDedans) { await l.click(); touchers++; } await l.fill(t); caracteres += t.length; },
    compte: () => ({ touchers, caracteres }),
    cap: async (nom: string) => { if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, `${projet}-${nom}.png`) }); },
    sansDebordement: async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0),
  };
};

test("une liste d'ardoise complète en 8 touchers : « Va avec », les cotes, « Tout ajouter », puis la liste telle quelle @safari", async ({ page }, info) => {
  test.setTimeout(120_000);
  const o = outils(page, info.project.name);
  await o.cap("01-accueil");
  // 1. L'ardoise : la recherche, son format, sa provenance, 80 m² de toit.
  await o.taper(o.ecran.getByLabel("Rechercher un matériau"), "ardoise 32x22");
  const naturelle = o.ecran.getByRole("region", { name: "Ardoises" }).getByRole("listitem").filter({ has: page.getByRole("button", { name: "Ardoise naturelle", exact: true }) });
  await o.toucher(naturelle.getByRole("button", { name: "Ardoise naturelle", exact: true }));
  await o.cap("02-variantes");
  await o.toucher(naturelle.getByRole("button", { name: "Espagne 1er choix", exact: true }));
  await o.toucher(o.ecran.getByRole("button", { name: "m² de toit", exact: true }));
  await o.taper(o.ecran.getByLabel("Quantité de Ardoise naturelle 32×22 · Espagne 1er choix").first(), "80", true);
  await o.toucher(o.ecran.getByRole("button", { name: "Ajouter à la sélection" }));
  // 2. « Va avec » s'ouvre tout seul ; rien n'est coché ni ajouté sans un toucher.
  const feuille = page.getByRole("dialog", { name: "Va avec tes ardoises" });
  await expect(feuille.getByText("3 470 pièces dans ta liste")).toBeVisible();
  await expect(feuille.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(feuille.getByRole("checkbox", { name: "Crochets d'ardoise inox à agrafe standard, longueur 11 cm, 6 boîtes de 500" })).toBeVisible();
  await o.cap("03-va-avec");
  await o.sansDebordement();
  // Le faîtage et les rives attendent la longueur : elle se donne une fois, tout se calcule.
  await o.taper(feuille.getByLabel("Longueur en mètres"), "10");
  await expect(feuille.getByRole("checkbox", { name: "Faîtières, 30 pièces" })).toBeVisible();
  await expect(feuille.getByRole("checkbox", { name: /^Bande de rive zinc.* 8 longueurs de 2 m$/ })).toBeVisible();
  await o.cap("04-va-avec-complet");
  const tout = feuille.getByRole("button", { name: "Tout ajouter · 9" });
  await expect(tout).toBeEnabled();
  await o.toucher(tout);
  await expect(feuille).toHaveCount(0);
  const creer = page.getByRole("button", { name: "Créer le quantitatif · 10 matériaux" }).filter({ visible: true }).first();
  await expect(creer).toBeVisible();
  await expect(o.ecran.getByText("9 articles ajoutés à ta liste.").filter({ visible: true }).first()).toBeVisible();
  await o.cap("05-ma-liste");
  const { touchers, caracteres } = o.compte();
  console.log(`APRÈS ${info.project.name} : ${touchers} touchers, ${caracteres} caractères, 10 lignes`);
  expect(touchers).toBeLessThanOrEqual(8);
  // 3. La liste part telle quelle : aucune question, mêmes quantités, rien en double ni en plus.
  await creer.click();
  await page.waitForURL(/\/chantiers\/[0-9a-f-]{36}/);
  const liste = page.getByRole("region", { name: "Liste des fournitures" });
  await expect(liste).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog", { name: "Questions de Mobiiz" })).toHaveCount(0);
  await expect(liste.getByRole("button", { name: /^Modifier la ligne : / })).toHaveCount(10);
  await expect(liste.getByText("Crochets d'ardoise inox à pointe standard, longueur 11 cm").first()).toBeVisible();
  await o.cap("06-quantitatif");
});

test("cocher une ligne, changer la longueur des crochets, « Plus tard », rouvrir, annuler ; le retour ferme la feuille sans quitter l'écran", async ({ page }, info) => {
  test.setTimeout(120_000);
  const o = outils(page, info.project.name);
  await o.ecran.getByLabel("Rechercher un matériau").fill("ardoise naturelle 32x22 espagne 1er");
  // Un seul article trouvé : sa carte est déjà ouverte sur ses choix.
  await o.ecran.getByRole("region", { name: "Ardoises" }).getByRole("button", { name: "Espagne 1er choix", exact: true }).click();
  await o.ecran.getByLabel(/^Quantité de Ardoise naturelle 32×22/).first().fill("3470");
  await o.ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  const feuille = page.getByRole("dialog", { name: "Va avec tes ardoises" });
  // En pièces, la surface du toit s'en déduit.
  await expect(feuille.getByLabel("Surface du toit en m²")).toHaveValue("80");
  await feuille.getByRole("button", { name: "Le calcul : Crochets d'ardoise inox à agrafe standard, longueur 11 cm" }).click();
  await o.cap("07-calcul");
  await expect(feuille.getByRole("button", { name: "11 cm", exact: true })).toHaveAttribute("aria-pressed", "true");
  await feuille.getByRole("button", { name: "9 cm", exact: true }).click();
  await expect(feuille.getByText("Ton choix : 9 cm")).toBeVisible(); // et il se rechange
  await expect(feuille.getByRole("checkbox", { name: /^Crochets d'ardoise inox à agrafe standard, longueur 9 cm/ })).toBeVisible();
  // « Plus tard » : rien n'est ajouté ; la ligne garde l'entrée pour y revenir.
  await feuille.getByRole("button", { name: "Plus tard" }).click();
  await expect(page.getByRole("button", { name: "Créer le quantitatif · 1 matériau" }).filter({ visible: true }).first()).toBeVisible();
  await o.ecran.getByRole("button", { name: "Voir ce qui va avec" }).filter({ visible: true }).first().click();
  await feuille.getByRole("checkbox", { name: /^Crochets d'ardoise inox à agrafe standard, longueur 9 cm/ }).click();
  await feuille.getByRole("button", { name: "Ajouter 1 article" }).click();
  await expect(page.getByRole("button", { name: "Créer le quantitatif · 2 matériaux" }).filter({ visible: true }).first()).toBeVisible();
  // Rouverte : ce qui est dans la liste le dit, et ne se propose plus.
  await o.ecran.getByRole("button", { name: "Voir ce qui va avec" }).filter({ visible: true }).first().click();
  await expect(feuille.getByText("Déjà dans ta liste").first()).toBeVisible();
  await page.goBack();
  await expect(feuille).toHaveCount(0);
  await expect(o.ecran).toBeVisible();
  await o.ecran.getByRole("button", { name: "Annuler", exact: true }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: "Créer le quantitatif · 1 matériau" }).filter({ visible: true }).first()).toBeVisible();
});

test("la recherche « crochet » : pour ton chantier d'abord, puis par famille, une carte par article ; « tel que je l'écris » en dernier @safari", async ({ page }, info) => {
  test.setTimeout(120_000);
  const o = outils(page, info.project.name);
  const q = o.ecran.getByLabel("Rechercher un matériau");
  const resultats = o.ecran.getByRole("group", { name: "Résultats" });
  // Sans liste : rien « pour ton chantier », les crochets rangés par famille.
  await q.fill("crochet");
  await expect(resultats.getByRole("region", { name: "Crochets d'ardoise" })).toBeVisible();
  await expect(resultats.getByRole("region", { name: "Crochets de gouttière" })).toBeVisible();
  await expect(resultats.getByRole("region", { name: "Pour ton chantier" })).toHaveCount(0);
  await expect(resultats.getByRole("button", { name: "Crochet d'ardoise inox à agrafe", exact: true })).toHaveCount(1);
  await resultats.getByRole("button", { name: "Crochet d'ardoise inox à agrafe", exact: true }).click();
  await expect(resultats.getByRole("list", { name: "Crochet d'ardoise inox à agrafe : Longueur" }).getByRole("button")).toHaveText(["80 mm", "90 mm", "100 mm", "110 mm"]);
  await o.cap("08-recherche-crochet");
  const boutons = resultats.getByRole("button");
  await expect(boutons.last()).toHaveAccessibleName("Ajouter « crochet » tel que je l'écris");
  // Avec une ardoise dans la liste : ses crochets, dimensionnés, en premier et d'un toucher.
  await q.fill("ardoise naturelle 32x22");
  await o.ecran.getByRole("button", { name: "Ardoise naturelle", exact: true }).click();
  await o.ecran.getByRole("button", { name: "Espagne 1er choix", exact: true }).click();
  await o.ecran.getByLabel(/^Quantité de Ardoise naturelle 32×22/).first().fill("3470");
  await o.ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  await page.getByRole("dialog", { name: "Va avec tes ardoises" }).getByRole("button", { name: "Plus tard" }).click();
  const chantier = resultats.getByRole("region", { name: "Pour ton chantier" });
  await q.fill("crochet");
  await expect(chantier.getByRole("listitem")).toHaveCount(2);
  await expect(chantier).toContainText("6 boîtes de 500");
  // Le reste ensuite, par famille.
  await expect(resultats.getByRole("region", { name: "Crochets de gouttière" })).toBeVisible();
  await expect(resultats.getByRole("region").first()).toHaveAccessibleName("Pour ton chantier");
  await o.cap("09-pour-ton-chantier");
  await chantier.getByRole("button", { name: "Ajouter Crochets d'ardoise inox à agrafe standard, longueur 11 cm" }).click();
  await expect(page.getByRole("button", { name: "Créer le quantitatif · 2 matériaux" }).filter({ visible: true }).first()).toBeVisible();
  // Le jargon et les fautes : « jambon » est une cuvette, « crochais ardoize » des crochets d'ardoise.
  await q.fill("jambon");
  await expect(resultats.getByRole("button", { name: "Cuvette de descente", exact: true })).toBeVisible();
  await q.fill("crochais ardoize");
  await expect(resultats.getByRole("region", { name: "Crochets d'ardoise" })).toBeVisible();
});

test("le catalogue par ouvrage : deux niveaux, jusqu'à l'article", async ({ page }, info) => {
  const o = outils(page, info.project.name);
  const ouvrages = o.ecran.getByRole("list", { name: "Ouvrages" });
  await expect(ouvrages.getByRole("button")).toHaveText(["Couverture ardoise", "Couverture tuile", "Couverture zinc", "Bac acier et plaques", "Gouttières et descentes", "Fenêtres et sorties de toit", "Cheminée, solins et noues", "Isolation de toiture", "Bardeaux, lauzes et bois", "Sécurité et entretien"]);
  await ouvrages.getByRole("button", { name: "Couverture ardoise" }).click();
  await expect(o.ecran.getByRole("tab")).toHaveText(["Ardoises", "Fixations", "Support", "Accessoires", "Zinguerie"]);
  await o.ecran.getByRole("tab", { name: "Fixations" }).click();
  await o.cap("10-ouvrage");
  await o.sansDebordement();
  await o.ecran.getByRole("button", { name: "Crochet d'ardoise inox à agrafe", exact: true }).click();
  await o.ecran.getByRole("button", { name: "90 mm", exact: true }).click();
  await o.ecran.getByLabel("Quantité de Crochet d'ardoise inox à agrafe 90 mm").first().fill("500");
  await o.ecran.getByRole("button", { name: "Ajouter à la sélection" }).click();
  // Un crochet n'entraîne rien ; l'ouvrage et l'onglet restent ouverts pour l'article suivant.
  await expect(page.getByRole("dialog", { name: /^Va avec/ })).toHaveCount(0);
  await expect(o.ecran.getByRole("tab", { name: "Fixations" })).toHaveAttribute("aria-selected", "true");
});
