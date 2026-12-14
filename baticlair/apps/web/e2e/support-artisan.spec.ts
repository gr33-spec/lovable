import { expect, test, type Page } from "@playwright/test";
import { confirmerEmail } from "./confirmer-email";

/**
 * PAGE « ARTISANS » ET SERVICE CLIENT DES SIGNALEMENTS (Greg, 9 décembre 2026) : un artisan signale un souci ; l'admin le
 * retrouve par la recherche, ouvre sa fiche en un écran (remontées, note interne, gestes de support confirmés et notés),
 * puis « Marquer corrigé » propose un message déjà rempli : « Envoyer » le met dans la cloche de l'artisan, et le
 * signalement garde « Artisan prévenu le … ». Téléphone. Aucun e-mail réel (capturés par le serveur de test).
 */
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const ADMIN = "admin-groupe@example.fr";
/** Captures pour le compte rendu (`CAPTURES=dossier`), jamais dans la suite normale. */
const capture = async (page: Page, nom: string) => {
  if (process.env.CAPTURES) await page.screenshot({ path: `${process.env.CAPTURES}/${nom}.png`, fullPage: true });
};

test.beforeEach(async ({ page }) => {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Bienvenue sur Mobiiz" }), async () => {
    await page.getByRole("button", { name: "Passer", exact: true }).click();
  });
});

async function inscrire(page: Page, email: string, entreprise: string) {
  await page.goto("/inscription?metier=roofing");
  await page.getByLabel("Prénom et nom").fill("Jean Martin");
  await page.getByLabel("Nom de ton entreprise").fill(entreprise);
  await page.getByRole("button", { name: "Couverture, charpente, zinguerie" }).click();
  await page.getByLabel("E-mail professionnel").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales d'utilisation/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await page.getByRole("button", { name: "C'est compris" }).click();
  await confirmerEmail(page, email);
}

async function emailsVers(page: Page, to: string): Promise<{ subject: string; text: string }[]> {
  return page.evaluate(async (to) => {
    const res = await fetch(`/v1/internal/test/emails?to=${encodeURIComponent(to)}`, { headers: { authorization: "Bearer e2e-secret-de-la-tache" } });
    return (await res.json()).emails;
  }, to);
}

async function connecterAdmin(page: Page) {
  await page.context().clearCookies();
  await page.goto("/connexion");
  await page.getByLabel("E-mail").fill(ADMIN);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour/ }).or(page.getByRole("alert").filter({ hasText: "incorrect" }))).toBeVisible();
  if (await page.getByRole("alert").filter({ hasText: "incorrect" }).count()) {
    await page.context().clearCookies();
    await inscrire(page, ADMIN, `Admin ${unique()}`);
  }
  await page.goto("/admin");
  const recevoir = page.getByRole("button", { name: "Recevoir mon code" });
  await expect(recevoir.or(page.getByRole("list", { name: "Chiffres clés" }))).toBeVisible();
  if (await recevoir.count()) {
    await recevoir.click();
    await expect(page.getByLabel("Code reçu par e-mail")).toBeVisible();
    const mail = (await emailsVers(page, ADMIN)).filter((m) => /code d'accès au pilotage/.test(m.subject)).at(-1)!;
    await page.getByLabel("Code reçu par e-mail").fill(/(\d{6})/.exec(mail.text)![1]!);
    await page.getByRole("button", { name: "Ouvrir l'espace admin" }).click();
    await expect(page.getByRole("list", { name: "Chiffres clés" })).toBeVisible();
  }
}

test("Artisans et signalements (Greg, 9 décembre 2026) : la fiche en un écran, la note, un geste confirmé et noté, puis « Marquer corrigé » prévient l'artisan dans la cloche", async ({ page }) => {
  test.setTimeout(180_000);
  const entreprise = `Toitures Support ${unique()}`;
  const email = `artisan-${unique()}@example.fr`;
  await inscrire(page, email, entreprise);
  await page.goto("/chantiers?vue=suivi");
  await page.getByRole("button", { name: "Mon menu" }).click();
  await page.getByRole("menu", { name: "Mon menu" }).getByRole("menuitem", { name: "Signaler un problème" }).click();
  const fenetre = page.getByRole("dialog", { name: "Signaler un problème" });
  await fenetre.getByLabel("Que se passe-t-il ?").fill("Mon logo ne s'affiche pas sur mon site.");
  await fenetre.getByRole("button", { name: "Envoyer" }).click();
  await expect(fenetre.getByText("Merci, on regarde.")).toBeVisible();
  // L'accusé de réception part bien à l'artisan.
  await expect.poll(async () => (await emailsVers(page, email)).map((m) => m.subject)).toContainEqual(expect.stringContaining("Merci, on a bien reçu ton signalement"));

  await connecterAdmin(page);
  await page.goto("/admin/artisans");
  // « Dernières connexions » (Greg, 14 décembre 2026) : en haut de la liste, qui s'est connecté, quand, sur quel appareil.
  await expect(page.getByRole("list", { name: "Dernières connexions" }).getByRole("listitem").first()).toBeVisible();
  await page.screenshot({ path: `test-results/admin-connexions-${test.info().project.name}.png`, fullPage: true });
  await page.getByLabel("Rechercher un artisan").fill(email);
  await expect(page.getByRole("status").filter({ hasText: /^1 artisan$/ })).toBeVisible();
  await capture(page, "1-liste-artisans");
  await page.getByRole("list", { name: "Artisans" }).getByRole("link", { name: new RegExp(entreprise) }).click();
  await expect(page.getByRole("heading", { name: entreprise })).toBeVisible();
  for (const bloc of ["Entreprise", "Compte", "Abonnement", "Site", "Note interne", "Actions de support", "Messages envoyés par Mobiiz", "Journal des gestes"]) await expect(page.getByRole("heading", { name: bloc, exact: true })).toBeVisible();
  await expect(page.getByText("Ses messages avec les négoces et ses clients ne s'affichent jamais ici")).toBeVisible();
  const remontees = page.getByRole("list", { name: "Remontées" });
  await expect(remontees).toContainText("Mon logo ne s'affiche pas sur mon site.");
  await expect(remontees).toContainText("Nouveau");

  // La note interne : « Enregistrer » grisé tant que rien n'a changé.
  const enregistrerNote = page.getByRole("button", { name: "Enregistrer la note" });
  await expect(enregistrerNote).toBeDisabled();
  await page.getByLabel(/Visible seulement par l'admin/).fill("Appelé le 9, problème de logo.");
  await enregistrerNote.click();
  await expect(page.getByText(/^Modifiée le /)).toBeVisible();

  // Un geste : confirmé, puis noté au journal.
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Renvoyer « Choisis ton mot de passe »" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Le lien « Choisis ton mot de passe » est parti." })).toBeVisible();
  await expect(page.getByText("Lien « Choisis ton mot de passe » renvoyé")).toBeVisible();
  await expect(page.getByText("Note interne modifiée")).toBeVisible();
  await capture(page, "2-fiche-artisan");
  // Une confirmation refusée : rien ne part.
  page.once("dialog", (d) => void d.dismiss());
  await page.getByRole("button", { name: "Suspendre le compte" }).click();
  await expect(page.getByText(/^Compte suspendu depuis/)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Le signalement : qui l'a envoyé (lien vers sa fiche), l'écran, l'heure.
  await remontees.getByRole("link", { name: "Ouvrir le signalement" }).click();
  const carte = page.getByRole("list", { name: "Signalements" }).getByRole("listitem").first();
  await expect(carte.getByRole("link", { name: entreprise })).toHaveAttribute("href", /\/admin\/artisans\//);
  await expect(carte).toContainText("Écran : /chantiers");
  await carte.getByLabel(/Résumé du réparateur/).fill("Le logo trop large était coupé. Correction : il garde sa forme.");
  await carte.getByRole("button", { name: "Enregistrer le résumé" }).click();
  await carte.getByRole("button", { name: "Valider la correction" }).click();
  await carte.getByRole("button", { name: "Marquer corrigé" }).click();
  const message = carte.getByLabel(/^Message à /);
  await expect(message).toHaveValue(/^Bonjour Jean, le souci que tu nous as signalé le .+ est réglé\. Merci pour ta remontée, ça nous aide à améliorer Mobiiz !/);
  await expect(message).toHaveValue(/L'équipe Mobiiz$/);
  await expect(carte.getByRole("button", { name: "Ne pas prévenir" })).toBeVisible();
  await capture(page, "3-marquer-corrige");
  await message.fill(`${await message.inputValue()}\nPS : ton logo s'affiche maintenant.`);
  await carte.getByRole("button", { name: "Envoyer", exact: true }).click();
  await expect(carte.getByText(/^Artisan prévenu le /)).toBeVisible();
  await expect.poll(async () => (await emailsVers(page, email)).map((m) => m.subject)).toContainEqual(expect.stringContaining("C'est réglé"));

  // L'artisan le lit dans sa cloche.
  await page.context().clearCookies();
  await page.goto("/connexion");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("motdepasse-solide");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: /^Bonjour/ })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText("C'est réglé").first()).toBeVisible();
  await capture(page, "4-cloche-artisan");
});
