import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { doubleAuthentification } from "./support/admin.js";
import { couvreurAvecListe, mailsVers } from "./support/cycle.js";
import { createTestApp, resetDatabase, WEB_ORIGIN, type TestContext } from "./support/test-app.js";

/**
 * LA PAGE « ARTISANS » ET LE SUPPORT (Greg, 9 décembre 2026) : retrouver un artisan au téléphone (nom, e-mail, téléphone,
 * SIRET, ville ; Pro / gratuit, département, date d'inscription), sa fiche en un écran (remontées, note interne, e-mails
 * de Mobiiz), les gestes de support confirmés et notés au journal, et les erreurs techniques rattachées à l'artisan
 * connecté. Jamais ses messages avec les négoces. Aucun e-mail réel : ils sont capturés.
 */
let ctx: TestContext;
const VARS = ["GROUPE", "GROUPE_ADMINS"] as const;
const avant = Object.fromEntries(VARS.map((k) => [k, process.env[k]]));
beforeAll(async () => {
  process.env.GROUPE = "on";
  process.env.GROUPE_ADMINS = "greg@example.fr";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of Object.entries(avant)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const LIGNES = [{ libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "10", unite: "pièces" }];
async function admin() {
  const greg = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", LIGNES);
  await doubleAuthentification(ctx, greg.agent, "greg@example.fr");
  return greg;
}

describe("Admin › Artisans : aider un artisan au téléphone", { timeout: 180_000 }, () => {
  it("la recherche (nom, e-mail, téléphone, SIRET, ville) et les filtres (formule, département, date d'inscription)", async () => {
    const a = await couvreurAvecListe(ctx, "paul@toitures-a.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES, "06 12 34 56 78");
    await couvreurAvecListe(ctx, "jean@ardoises-b.fr", "Ardoises B", "8 quai de Brest, 29200 Brest", LIGNES);
    const greg = await admin();
    const cherche = async (q: string) => ((await greg.agent.get(`/v1/admin/vue/artisans?q=${encodeURIComponent(q)}`).expect(200)).body.items as { entreprise: string }[]).map((x) => x.entreprise);
    expect(await cherche("toitures")).toEqual(["Toitures A"]);
    expect(await cherche("paul@toitures")).toEqual(["Toitures A"]);
    expect(await cherche("0612 345 678")).toEqual(["Toitures A"]);
    expect(await cherche("+33 6 12 34 56 78")).toEqual(["Toitures A"]);
    expect(await cherche("brest")).toEqual(["Ardoises B"]);
    const liste = (await greg.agent.get("/v1/admin/vue/artisans?departement=29").expect(200)).body;
    expect(liste.items.map((x: { entreprise: string }) => x.entreprise)).toEqual(["Ardoises B"]);
    expect(liste.items[0]).toMatchObject({ ville: "Brest", email: "jean@ardoises-b.fr" });
    await ctx.prisma.company.update({ where: { id: a.companyId }, data: { createdAt: new Date(Date.now() - 200 * 86_400_000) } });
    expect(((await greg.agent.get("/v1/admin/vue/artisans?inscrit=plus").expect(200)).body.items as { entreprise: string }[]).map((x) => x.entreprise)).toEqual(["Toitures A"]);
    expect(((await greg.agent.get("/v1/admin/vue/artisans?inscrit=30j&formule=gratuit").expect(200)).body.items as { entreprise: string }[]).map((x) => x.entreprise).sort()).toEqual(["Ardoises B", "Bati Invest"]);
    // Réservé à l'admin.
    await a.agent.get("/v1/admin/vue/artisans").expect(403);
  });

  it("la fiche en un écran : remontées (signalements et erreurs), note interne, e-mails de Mobiiz, quantitatifs ; jamais un message avec un négoce", async () => {
    const a = await couvreurAvecListe(ctx, "paul@toitures-a.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    await a.agent.post("/v1/signalements").send({ message: "Mon logo ne s'affiche pas.", page: "/mon-site" }).expect(201);
    // Une erreur d'écran envoyée par le navigateur de l'artisan connecté : rattachée à sa fiche, deux fois = une ligne.
    for (let i = 0; i < 2; i++) await a.agent.post("/v1/client-errors").send({ message: "TypeError: x is undefined chez paul@toitures-a.fr", path: "/mon-site?etape=3" }).expect(204);
    const greg = await admin();
    await greg.agent.post(`/v1/admin/vue/artisans/${a.companyId}/note`).send({ texte: "Appelé le 12, problème de logo." }).expect(200);
    const fiche = (await greg.agent.get(`/v1/admin/vue/artisans/${a.companyId}`).expect(200)).body;
    expect(fiche.infos.entreprise).toBe("Toitures A");
    expect(fiche.compte).toMatchObject({ email: "paul@toitures-a.fr", emailConfirme: true, suspenduLe: null });
    expect(fiche.quantitatifs).toHaveLength(1);
    expect(fiche.remontees.map((r: { type: string; etat: string }) => `${r.type}:${r.etat}`).sort()).toEqual(["erreur:nouveau", "signalement:nouveau"]);
    const erreur = fiche.remontees.find((r: { type: string }) => r.type === "erreur");
    expect(erreur).toMatchObject({ sorte: "ecran", page: "/mon-site", nombre: 2 });
    // RGPD : le message est nettoyé (jamais l'e-mail de l'artisan).
    expect(erreur.texte).not.toContain("paul@");
    expect(fiche.note).toMatchObject({ texte: "Appelé le 12, problème de logo.", modifiePar: "greg@example.fr" });
    // L'accusé de réception du signalement est dans les e-mails envoyés par Mobiiz (objet et date, jamais le texte).
    expect(fiche.messages.map((m: { objet: string }) => m.objet)).toContain("Merci, on a bien reçu ton signalement");
    expect(JSON.stringify(fiche)).not.toContain("Mon logo ne s'affiche pas. »");
    // La liste de toutes les erreurs, avec le lien vers la fiche ; « réglé » se garde.
    const erreurs = (await greg.agent.get("/v1/admin/vue/erreurs").expect(200)).body.erreurs;
    expect(erreurs[0].artisan).toEqual({ id: a.companyId, entreprise: "Toitures A" });
    await greg.agent.post(`/v1/admin/vue/erreurs/${erreurs[0].id}`).send({ statut: "regle" }).expect(200);
    // Un artisan ne lit ni la fiche ni la note.
    await a.agent.get(`/v1/admin/vue/artisans/${a.companyId}`).expect(403);
    await a.agent.post(`/v1/admin/vue/artisans/${a.companyId}/note`).send({ texte: "x" }).expect(403);
  });

  it("les gestes de support : chacun fait ce qu'il dit, refuse ce qui n'a pas de sens, et va au journal", async () => {
    const a = await couvreurAvecListe(ctx, "paul@toitures-a.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    const greg = await admin();
    const geste = (action: string) => greg.agent.post(`/v1/admin/vue/artisans/${a.companyId}/support`).send({ action });
    ctx.emails.sent.length = 0;
    expect((await geste("lien_mot_de_passe").expect(200)).body.phrase).toContain("Choisis ton mot de passe");
    expect(mailsVers(ctx, "paul@toitures-a.fr")).toHaveLength(1);
    // Adresse déjà confirmée : le geste le dit, rien ne part.
    expect((await geste("email_confirmation").expect(400)).body.error.details.message).toBe("Son adresse e-mail est déjà confirmée.");
    await ctx.prisma.user.update({ where: { email: "paul@toitures-a.fr" }, data: { emailVerified: false } });
    await geste("email_confirmation").expect(200);
    expect(mailsVers(ctx, "paul@toitures-a.fr")).toHaveLength(2);
    // Le site : republier remet ce qui avait été publié, jamais un brouillon.
    expect((await geste("republier_site").expect(400)).body.error.details.message).toBe("Son site n'a jamais été publié.");
    await ctx.prisma.pageEntreprise.create({ data: { companyId: a.companyId, adresse: "toitures-a", visible: true, publie: { titre: "x" } } });
    await geste("depublier_site").expect(200);
    expect((await ctx.prisma.pageEntreprise.findUniqueOrThrow({ where: { companyId: a.companyId } })).visible).toBe(false);
    await geste("republier_site").expect(200);
    expect((await ctx.prisma.pageEntreprise.findUniqueOrThrow({ where: { companyId: a.companyId } })).visible).toBe(true);
    // Suspendre : déconnecté tout de suite, plus de connexion ; réactiver rend l'accès.
    await geste("suspendre").expect(200);
    await a.agent.get("/v1/me").expect(401);
    const connexion = () => request(ctx.app.getHttpServer()).post("/v1/auth/sign-in/email").set("origin", WEB_ORIGIN).send({ email: "paul@toitures-a.fr", password: "motdepasse-solide" });
    const refus = await connexion();
    expect(refus.status).toBe(403);
    expect(refus.text).toContain("Ton compte est suspendu");
    await geste("suspendre").expect(400);
    await geste("reactiver").expect(200);
    expect((await connexion()).status).toBe(200);
    const journal = (await ctx.prisma.journalAdmin.findMany({ where: { cible: a.companyId, action: { startsWith: "support:" } } })).map((j) => j.action).sort();
    expect(journal).toEqual(["support:depublier_site", "support:email_confirmation", "support:lien_mot_de_passe", "support:reactiver", "support:republier_site", "support:suspendre"]);
    const fiche = (await greg.agent.get(`/v1/admin/vue/artisans/${a.companyId}`).expect(200)).body;
    expect(fiche.gestes.map((g: { action: string }) => g.action)).toContain("suspendre");
    // Aucun geste « se connecter à sa place » ni « lire ses messages » : refusé à la validation.
    await geste("se_connecter").expect(400);
  });
});
