/**
 * LE SLOGAN JAMAIS DANS UN E-MAIL (Greg, 12 décembre 2026, capture iPhone : « Plus on est, moins on paie » en pied d'une
 * demande de prix à un négoce). Un négoce y lit un rapport de force contre lui. Règle : ce slogan, et toute phrase du même
 * genre, n'apparaît dans AUCUN e-mail (négoces, clients des artisans, artisans) ni sur une page vue par un négoce ; il reste
 * sur la landing, dans l'appli et dans les supports marketing. Pied de page neutre : « Mobiiz · contact@mobiiz.fr ·
 * Mentions légales » (« Mentions légales » d'un seul tenant).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { miseEnPage } from "../src/platform/email/mise-en-page.js";

const INTERDIT = /plus on est|moins on paie|prix des gros|n[ée]gocier ensemble|face aux n[ée]goces|ach[eè]tent ensemble|plus on p[eè]se|gros client/i;

const racine = path.resolve(import.meta.dirname, "../../..");
function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    const p = path.join(dossier, n);
    if (statSync(p).isDirectory()) return n === "generated" || n === "node_modules" ? [] : fichiers(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
/** Le code seulement : les commentaires racontent l'historique des règles, ils ne partent jamais. */
const sansCommentaires = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const fautifs = (liste: string[]) =>
  liste.flatMap((f) =>
    sansCommentaires(readFileSync(f, "utf8"))
      .split("\n")
      .filter((l) => INTERDIT.test(l))
      .map((l) => `${path.relative(racine, f)} : ${l.trim().slice(0, 140)}`),
  );

describe("le slogan n'apparaît dans aucun e-mail ni sur une page négoce", () => {
  it("le serveur (tous les e-mails, PDF et pages qu'il produit) n'écrit aucune phrase interdite", () => {
    expect(fautifs(fichiers(path.join(racine, "apps/api/src")))).toEqual([]);
  });

  it("les textes d'e-mails du domaine (demandes, relances, groupé, espace négoce, notifications) n'en écrivent aucune", () => {
    const g = (n: string) => path.join(racine, "packages/domain/src", n);
    const modeles = ["groupe/relances.ts", "groupe/demande-perso.ts", "groupe/achat-groupe-panier.ts", "groupe/sessions-groupees.ts", "groupe/espace-negoce.ts", "groupe/notifications.ts", "groupe/alertes-groupe.ts", "groupe/adresse-mobiiz.ts", "groupe/adresse-mobiiz-phrases.ts", "groupe/reponse-negoce.ts", "groupe/contact-negoce.ts", "messagerie/notification-message.ts", "abonnement/abonnement.ts"].map(g);
    expect(fautifs(modeles)).toEqual([]);
  });

  it("le message d'invitation que l'artisan partage (il part aussi par e-mail) n'en écrit aucune", async () => {
    const { messageInvitation } = await import("@baticlair/domain");
    expect(messageInvitation("https://test.mobiiz.fr/invitation/abcdefghij")).not.toMatch(INTERDIT);
  });

  it("les pages vues par un négoce (réponse, espace négoce, session groupée, conditions) n'en écrivent aucune", () => {
    const a = (n: string) => path.join(racine, "apps/web/src/app/(auth)", n);
    expect(fautifs(["chiffrer", "negoce", "negoces", "conditions-negoce"].flatMap((d) => fichiers(a(d))))).toEqual([]);
  });

  it("le pied d'un e-mail (négoce, artisan, client) est neutre, « Mentions légales » d'un seul tenant", () => {
    for (const e of [
      { to: "negoce@exemple.fr", subject: "Demande de prix", text: "Bonjour,\n\nVoici une demande de prix." },
      { to: "client@exemple.fr", subject: "Réponse", text: "Bonjour.", client: { nom: "Toitures Martin", logo: null } },
    ]) {
      const m = miseEnPage(e, "https://test.mobiiz.fr");
      expect(m.html).not.toMatch(INTERDIT);
      expect(m.text).not.toMatch(INTERDIT);
      expect(m.html).toMatch(/white-space:nowrap">Mentions légales<\/a>/);
    }
    const negoce = miseEnPage({ to: "negoce@exemple.fr", subject: "Demande de prix", text: "Bonjour." }, "https://test.mobiiz.fr");
    expect(negoce.text).toContain("Mobiiz · contact@mobiiz.fr · Mentions légales");
  });
});
