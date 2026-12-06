import { expect, type Page } from "@playwright/test";

/**
 * « MON SITE », UN SEUL ÉDITEUR (Greg, 6 décembre 2026) : le parcours en 7 étapes. Outils communs des parcours de test :
 * l'éditeur, une rubrique (par le sélecteur « Rubriques », accès direct), l'aperçu du site, le choix d'un modèle.
 */
export const editeurSite = (page: Page) => page.getByRole("dialog", { name: "Créer ou modifier mon site" });

const ETAPES: Record<string, string> = { Modèles: "modeles", Couleurs: "couleurs", Photos: "photos", Prestations: "prestations", Chantiers: "chantiers", "À propos": "apropos", Contact: "contact" };

/** Ouvre une rubrique du parcours ; « Publier » (mise en ligne, adresse, partage) est dans la dernière étape, Contact. */
export async function rubriqueSite(page: Page, nom: string) {
  const cible = nom === "Publier" ? "Contact" : nom;
  const d = editeurSite(page);
  await expect(d).toBeVisible();
  if (cible !== "Modèles" && (await d.getByRole("region", { name: cible, exact: true }).isVisible())) return;
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await d.locator("select").selectOption(ETAPES[cible]!);
  if (cible === "Modèles") await expect(d.getByText("Choisis ton modèle")).toBeVisible();
  else await expect(d.getByRole("region", { name: cible, exact: true })).toBeVisible();
}

/** Le panneau de la rubrique ouverte. */
export const panneauSite = (page: Page, nom: string) => editeurSite(page).getByRole("region", { name: nom === "Publier" ? "Contact" : nom, exact: true });

/** L'aperçu du site dans l'éditeur (lu par sa classe : il est inerte pour les lecteurs d'écran). */
export const apercuSite = (page: Page) => editeurSite(page).getByTestId("parcours-vitrine-apercu");

const MODELES = ["Original", "Horizon", "Héritage", "Ancrage", "Impact", "Matière", "Ligne", "Trame", "Relief", "Perspective"];

/** Choisit un modèle au carrousel de l'étape 1 (« Choisir ce modèle » passe ensuite aux couleurs). */
export async function choisirModele(page: Page, nom: string) {
  await rubriqueSite(page, "Modèles");
  const d = editeurSite(page);
  const position = async () => Number(/Modèle (\d+) sur/.exec(await d.getByText(/· Modèle \d+ sur \d+ ·/).innerText())![1]) - 1;
  const cible = MODELES.indexOf(nom);
  for (let i = await position(); i !== cible; i = await position()) {
    await d.getByRole("button", { name: i < cible ? "Modèle suivant" : "Modèle précédent" }).click();
    await expect.poll(position).not.toBe(i);
  }
  await d.getByRole("button", { name: "Choisir ce modèle" }).click();
  await expect(panneauSite(page, "Couleurs")).toBeVisible();
}

/** Publier (le bouton de l'en-tête de l'éditeur), puis confirmer. */
export async function publierSite(page: Page) {
  await editeurSite(page).getByRole("button", { name: "Publier", exact: true }).first().click();
  const confirmation = page.getByRole("dialog", { name: /^(Mettre ton site en ligne|Mettre à jour ton site)$/ });
  await confirmation.getByRole("button", { name: "Publier mon site" }).click();
  await expect(confirmation).toHaveCount(0);
}
