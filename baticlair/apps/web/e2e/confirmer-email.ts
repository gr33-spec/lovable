import type { Page } from "@playwright/test";

/**
 * CONFIRMER L'E-MAIL EN E2E (Greg, 1er novembre 2026 : un e-mail confirmé pour ajouter des quantités à un achat groupé).
 * Le vrai parcours : l'e-mail « Confirme ton adresse e-mail » est lu dans la boîte aux lettres de test (données de test,
 * jamais en ligne), puis son lien est ouvert dans une autre page ; la session de l'artisan reste ouverte.
 */
export async function confirmerEmail(page: Page, email: string, secret = "Bearer e2e-secret-de-la-tache"): Promise<void> {
  const r = await page.request.get(`/v1/internal/test/emails?to=${encodeURIComponent(email)}`, { headers: { authorization: secret } });
  const { emails } = (await r.json()) as { emails: { subject: string; text: string }[] };
  const mail = [...emails].reverse().find((m) => m.subject === "Confirme ton adresse e-mail");
  if (!mail) throw new Error(`aucun e-mail de confirmation pour ${email}`);
  const lien = /https?:\/\/\S+/.exec(mail.text)?.[0];
  if (!lien) throw new Error("lien de confirmation absent");
  const onglet = await page.context().newPage();
  await onglet.goto(lien);
  await onglet.close();
}

/** Les autres métiers sont fermés aux comptes normaux (Greg, 25 décembre 2026) : ce compte devient un compte de test. */
export async function voirTousLesMetiers(page: Page, email: string, secret = "Bearer e2e-secret-de-la-tache"): Promise<void> {
  const r = await page.request.post("/v1/internal/test/compte-de-test", { headers: { authorization: secret }, data: { email } });
  if (!r.ok()) throw new Error(`compte de test refusé : ${r.status()}`);
}

/** Un compte créé avant la fermeture des autres métiers (Greg, 25 décembre 2026) : ses métiers sont posés en base. */
export async function compteDAvant(page: Page, email: string, trades: string[], secret = "Bearer e2e-secret-de-la-tache"): Promise<void> {
  const r = await page.request.post("/v1/internal/test/compte-d-avant", { headers: { authorization: secret }, data: { email, trades } });
  if (!r.ok()) throw new Error(`compte d'avant refusé : ${r.status()}`);
}
