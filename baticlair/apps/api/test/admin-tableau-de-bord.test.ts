import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { tranches } from "../src/modules/admin-vue/application/tableau-de-bord.service.js";
import { doubleAuthentification } from "./support/admin.js";
import { couvreurAvecListe } from "./support/cycle.js";
import { createTestApp, resetDatabase, type TestContext } from "./support/test-app.js";

/**
 * LA VUE D'ENSEMBLE DE L'ADMIN (Greg, 9 décembre 2026, « inspirée de RevenueCat ») : dix cartes, un gros chiffre, une courbe
 * et la comparaison avec la période d'avant ; 7 j, 28 j, 90 j ou 12 mois ; un détail par carte (courbe et liste, au journal).
 * Réservée à l'équipe. Les comptes de visite ne comptent jamais. Aucun e-mail réel, aucun appel IA, aucun appel à Stripe.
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
const JOUR = 86_400_000;
type Carte = { cle: string; valeur: number; avant: number | null; serie: { le: string; valeur: number }[]; details?: { libelle: string; valeur: number }[]; budget?: number };

describe("la vue d'ensemble de l'admin", { timeout: 120_000 }, () => {
  it("les tranches : 7 et 28 jours, 13 semaines, 12 mois ; la période d'avant a la même durée", () => {
    const t = new Date("2026-12-09T10:00:00Z");
    expect(tranches("7j", t).bornes).toHaveLength(7);
    expect(tranches("28j", t).bornes).toHaveLength(28);
    expect(tranches("90j", t).bornes).toHaveLength(13);
    const m = tranches("12m", t);
    expect(m.bornes).toHaveLength(12);
    expect(m.bornes[11]!.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    const s = tranches("7j", t);
    expect(s.debut.toISOString()).toBe("2026-12-03T00:00:00.000Z");
    expect(t.getTime() - s.debut.getTime()).toBe(s.debut.getTime() - s.avant.getTime());
  });

  it("réservée à l'équipe : un artisan est refusé, rien sans session, une carte inconnue n'existe pas", async () => {
    const a = await couvreurAvecListe(ctx, "artisan@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    await a.agent.get("/v1/admin/vue/tableau").expect(403);
    await a.agent.get("/v1/admin/vue/tableau/inscrits").expect(403);
    await request(ctx.app.getHttpServer()).get("/v1/admin/vue/tableau").expect(401);
    const g = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", LIGNES);
    await doubleAuthentification(ctx, g.agent, "greg@example.fr");
    await g.agent.get("/v1/admin/vue/tableau/inconnue").expect(404);
    await g.agent.get("/v1/admin/vue/tableau?periode=3j").expect(400);
  });

  it("les dix cartes : abonnés, revenu récurrent, revenus, inscrits, résiliations, quantitatifs, demandes, groupé, sites, coût IA", async () => {
    const g = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", LIGNES);
    await doubleAuthentification(ctx, g.agent, "greg@example.fr");
    const a = await couvreurAvecListe(ctx, "artisan@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    const b = await couvreurAvecListe(ctx, "b@toitures.fr", "Toitures B", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    const maintenant = Date.now();
    // A : abonné au mois depuis 40 jours (deux factures) ; B : abonné à l'année depuis 10 jours, puis résilie.
    await ctx.prisma.abonnement.create({ data: { companyId: a.companyId, statut: "actif", fournisseur: "simule", formule: "pro", createdAt: new Date(maintenant - 40 * JOUR), periodeDebut: new Date(maintenant - 40 * JOUR) } });
    await ctx.prisma.abonnement.create({ data: { companyId: b.companyId, statut: "actif", fournisseur: "simule", formule: "pro", periodicite: "annuel", createdAt: new Date(maintenant - 10 * JOUR), resiliationDemandeeLe: new Date(maintenant - 2 * JOUR) } });
    const facture = (rang: number, companyId: string, centimes: number, emise: number, mois: number) =>
      ctx.prisma.factureAbonnement.create({
        data: { numero: `TEST-${rang}`, serie: "TEST", rang, companyId, raisonSociale: "x", periodeDebut: new Date(maintenant - emise * JOUR), periodeFin: new Date(maintenant - emise * JOUR + mois * 30.44 * JOUR), montantHtCentimes: centimes, tvaCentimes: 0, ttcCentimes: centimes, tauxTva: 20, emiseLe: new Date(maintenant - emise * JOUR) },
      });
    await facture(1, a.companyId, 1990, 40, 1);
    await facture(2, a.companyId, 1990, 10, 1);
    await facture(3, b.companyId, 19900, 10, 12);
    // Un compte de visite de la démonstration ne compte jamais.
    await couvreurAvecListe(ctx, "visiteur-1@demo.mobiiz.fr", "Visite", "1 rue X, 22300 Lannion", LIGNES);
    await ctx.prisma.aiExecution.create({ data: { companyId: a.companyId, task: "lecture_devis", route: "text", provider: "anthropic", model: "m", promptId: "p", promptVersion: 1, costMicroUsd: BigInt(2_000_000), priceTableVersion: "v", status: "success", durationMs: 10 } });

    const r = (await g.agent.get("/v1/admin/vue/tableau?periode=28j").expect(200)).body as { periode: string; cartes: Carte[] };
    expect(r.periode).toBe("28j");
    const c = Object.fromEntries(r.cartes.map((x) => [x.cle, x]));
    expect(r.cartes.map((x) => x.cle)).toEqual(["visiteurs", "abonnes", "mrr", "revenus", "inscrits", "resiliations", "quantitatifs", "demandes", "groupe", "sites", "cout_ia"]);
    for (const x of r.cartes) expect(x.serie).toHaveLength(28);
    expect(c.abonnes).toMatchObject({ valeur: 2, avant: 1 });
    // 19,90 € au mois + 199 € ÷ 12 à l'année.
    expect(c.mrr!.valeur).toBeCloseTo(19.9 + 199 / 12, 1);
    expect(c.mrr!.avant).toBeCloseTo(19.9, 1);
    // Sur 28 jours : la facture de A (10 jours) et celle de B ; la première facture de A est de la période d'avant.
    expect(c.revenus).toMatchObject({ valeur: 218.9, avant: 19.9 });
    expect(c.revenus!.serie.reduce((s, p) => s + p.valeur, 0)).toBeCloseTo(218.9, 2);
    expect(c.inscrits!.valeur).toBe(3);
    expect(c.resiliations).toMatchObject({ valeur: 1, avant: 0 });
    expect(c.quantitatifs!.valeur).toBe(3);
    expect(c.quantitatifs!.details).toEqual([
      { libelle: "Devis", valeur: 0 },
      { libelle: "Voix ou texte", valeur: 3 },
    ]);
    expect(c.cout_ia!.budget).toBe(20);
    expect(c.cout_ia!.valeur).toBeGreaterThan(1);
    expect(c.cout_ia!.avant).toBeNull();
    // UNE SEULE SOURCE DU COÛT IA (audit du 18 décembre 2026, paquet 4) : 2 $ × 0,92 = 1,84 € aujourd'hui ET ce mois,
    // chaque chiffre avec sa période en clair ; Pilotage dit le même mois, au centime (avant : arrondi à l'euro, « 0 € »).
    expect(c.cout_ia!.valeur).toBe(1.84);
    expect(c.cout_ia!.details).toEqual([
      { libelle: "Aujourd'hui, depuis minuit (heure de Paris)", valeur: 1.84 },
      { libelle: expect.stringMatching(/^Ce mois, depuis le 1er \S+ \(heure de Paris\)$/), valeur: 1.84 },
      { libelle: "Sur la période choisie", valeur: 1.84 },
    ]);
    const pilotage = (await g.agent.get("/v1/admin/pilotage").expect(200)).body as { chiffres: { cle: string; valeur: string; detail: string }[] };
    expect(pilotage.chiffres.find((x) => x.cle === "ia")).toMatchObject({ valeur: "1,84 €", detail: c.cout_ia!.details![1]!.libelle });

    const d = (await g.agent.get("/v1/admin/vue/tableau/abonnes?periode=7j").expect(200)).body as { carte: Carte; liste: { titre: string; lien: string; valeur: string }[] };
    expect(d.carte.serie).toHaveLength(7);
    expect(d.liste.map((x) => x.titre).sort()).toEqual(["Toitures A", "Toitures B"]);
    expect(d.liste[0]!.lien).toMatch(/^\/admin\/artisans\//);
    const ia = (await g.agent.get("/v1/admin/vue/tableau/cout_ia").expect(200)).body as { liste: { titre: string }[] };
    expect(ia.liste.map((x) => x.titre)).toEqual(["Lecture des devis"]);
    // L'ouverture d'un détail est au journal de l'admin.
    const journal = await ctx.prisma.journalAdmin.findMany({ where: { action: "vue_tableau_detail" } });
    expect(journal.map((j) => j.cible).sort()).toEqual(["abonnes", "cout_ia"]);
  });

  it("centre de pilotage : où ils décrochent, l'état de chaque site, les problèmes du groupé et des erreurs (Greg, 18 décembre 2026)", async () => {
    const g = await couvreurAvecListe(ctx, "greg@example.fr", "Bati Invest", "1 rue des Ardoisiers, 22500 Paimpol", LIGNES);
    await doubleAuthentification(ctx, g.agent, "greg@example.fr");
    const a = await couvreurAvecListe(ctx, "artisan@toitures.fr", "Toitures A", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    const b = await couvreurAvecListe(ctx, "b@toitures.fr", "Toitures B", "3 rue des Ajoncs, 22300 Lannion", LIGNES);
    await ctx.prisma.abonnement.create({ data: { companyId: a.companyId, statut: "actif", fournisseur: "simule", formule: "pro" } });
    await ctx.prisma.pageEntreprise.create({ data: { companyId: a.companyId, adresse: "toitures-a", visible: true, publieLe: new Date() } });
    await ctx.prisma.pageEntreprise.create({ data: { companyId: b.companyId, adresse: "toitures-b" } });
    await couvreurAvecListe(ctx, "visiteur-1@demo.mobiiz.fr", "Visite", "1 rue X, 22300 Lannion", LIGNES);

    await a.agent.get("/v1/admin/vue/parcours").expect(403);
    const r = (await g.agent.get("/v1/admin/vue/parcours?periode=28j").expect(200)).body as { etapes: { cle: string; nombre: number }[]; autres: { cle: string; nombre: number }[] };
    // Trois vraies inscriptions (la visite ne compte pas), trois quantitatifs, aucune demande partie, un abonné.
    expect(r.etapes).toEqual([
      { cle: "visiteurs", nombre: 0 },
      { cle: "inscrits", nombre: 3 },
      { cle: "quantitatif", nombre: 3 },
      { cle: "envoi", nombre: 0 },
      { cle: "pro", nombre: 1 },
    ]);
    expect(r.autres).toEqual([
      { cle: "site_commence", nombre: 2 },
      { cle: "site_publie", nombre: 1 },
      { cle: "groupe", nombre: 0 },
    ]);

    const sites = (await g.agent.get("/v1/admin/vue/tableau/sites").expect(200)).body as { carte: Carte; liste: { titre: string; sousTitre: string; valeur: string }[] };
    expect(sites.carte.valeur).toBe(1);
    expect(sites.liste.map((x) => [x.titre, x.valeur])).toEqual([
      ["Toitures A", "En ligne"],
      ["Toitures B", "Brouillon"],
    ]);
    expect(sites.liste[0]!.sousTitre).toMatch(/^mobiiz\.fr\/e\/toitures-a · publié le /);

    const famille = await ctx.prisma.agFamille.create({ data: { metier: "couverture", nom: "Ardoise" } });
    await ctx.prisma.agSession.create({ data: { familleId: famille.id, departement: "22", clotureLe: new Date(), statut: "analyse", minimumArtisans: 2 } });
    await ctx.prisma.erreurArtisan.create({ data: { companyId: a.companyId, sorte: "ecran", page: "/chantiers", message: "x", cle: "k" } });
    const acc = (await g.agent.get("/v1/admin/vue/accueil").expect(200)).body as { problemes: { type: string; nombre: number; lien: string }[] };
    expect(acc.problemes).toEqual(
      expect.arrayContaining([
        { type: "erreur_artisan", nombre: 1, lien: "/admin/signalements?vue=erreurs" },
        { type: "groupe_a_valider", nombre: 1, lien: "/admin/sessions-groupees" },
      ]),
    );
  });
});
