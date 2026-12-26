import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RecapApprentissage } from "../src/modules/learning/index.js";
import { ARDOISE } from "./support/cycle.js";
import { createTestApp, resetDatabase, signUpWithCompany, type Agent, type TestContext } from "./support/test-app.js";

/**
 * LE RÉCAPITULATIF DE L'APPRENTISSAGE (Greg, 5 décembre 2026) : « Quand une nouvelle règle attend ma validation dans Admin ›
 * Pilotage › Apprentissage, envoie-moi un e-mail : « Une nouvelle règle attend ta validation », avec la règle en une phrase et
 * le lien vers l'admin. Un récapitulatif par jour au maximum, pas un e-mail par règle. » L'e-mail part à l'adresse des
 * alertes (admin › Réglages ; ici, le repli : le premier admin).
 */
let ctx: TestContext;
const avant = { admins: process.env.GROUPE_ADMINS, cron: process.env.CRON_SECRET };
beforeAll(async () => {
  process.env.GROUPE_ADMINS = "greg@example.fr";
  process.env.CRON_SECRET = "secret-de-la-tache";
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
  for (const [k, v] of [["GROUPE_ADMINS", avant.admins], ["CRON_SECRET", avant.cron]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
  ctx.emails.sent.length = 0;
});

const recaps = () => ctx.emails.sent.filter((e) => e.to === "greg@example.fr" && /attend(ent)? ta validation/.test(e.subject));
const attendre = async (n: number) => {
  for (let i = 0; i < 50 && recaps().length < n; i++) await new Promise((r) => setTimeout(r, 20));
};

/** La même correction chez 3 artisans : une règle globale proposée (le nom de l'ardoise). */
async function troisArtisansRenomment(nouveau: string, prefixe: string) {
  for (const e of ["a", "b", "c"]) {
    const X = await signUpWithCompany(ctx.app, `${prefixe}${e}@toitures.fr`, `Toitures ${prefixe}${e}`, ["roofing"]);
    await renommer(X.agent, nouveau);
  }
}
async function renommer(agent: Agent, nouveau: string) {
  const q = (await agent.post("/v1/quantitatifs").send({ lignes: [{ libelle: ARDOISE, quantite: "2400", unite: "pièces" }] }).expect(201)).body as { projetId: string };
  const t = (await agent.get(`/v1/projects/${q.projetId}/takeoff`).expect(200)).body.takeoff as { id: string; purchase: { toBuy: { key: string }[] } };
  await agent.post(`/v1/takeoffs/${t.id}/answers`).send({ key: `libelle:${t.purchase.toBuy[0]!.key}`, value: nouveau }).expect(200);
}

/** Le même service, à une autre heure. */
const recapA = (heure: Date) => new RecapApprentissage(ctx.prisma, ctx.emails, async () => "greg@example.fr", "https://mobiiz.test", null, () => heure);

describe("le récapitulatif de l'apprentissage", () => {
  it("une règle proposée : UN e-mail, la règle en une phrase et le lien vers l'admin ; rien avant le 3e artisan", async () => {
    const X = await signUpWithCompany(ctx.app, "a@toitures.fr", "Toitures a", ["roofing"]);
    await renommer(X.agent, "Ardoise Cupa Heavy 32×22");
    const Y = await signUpWithCompany(ctx.app, "b@toitures.fr", "Toitures b", ["roofing"]);
    await renommer(Y.agent, "Ardoise Cupa Heavy 32×22");
    await new Promise((r) => setTimeout(r, 100));
    expect(recaps()).toHaveLength(0);

    const Z = await signUpWithCompany(ctx.app, "c@toitures.fr", "Toitures c", ["roofing"]);
    await renommer(Z.agent, "Ardoise Cupa Heavy 32×22");
    await attendre(1);
    expect(recaps()).toHaveLength(1);
    const mail = recaps()[0]!;
    expect(mail.subject).toBe("Une nouvelle règle attend ta validation");
    expect(mail.text).toContain("s'appelle « Ardoise Cupa Heavy 32×22 »");
    expect(mail.text).toContain("(roofing, 3 artisans)");
    expect(mail.text).toMatch(/\/admin\/pilotage#apprentissage/);
    expect(mail.text).toContain("au plus un récapitulatif par jour");
  });

  it("un e-mail par jour au plus : la règle suivante attend le lendemain, puis part seule ; une règle n'est jamais annoncée deux fois", async () => {
    await troisArtisansRenomment("Ardoise Cupa Heavy 32×22", "x");
    await attendre(1);
    await troisArtisansRenomment("Ardoise Cupa R12 32×22", "y");
    await new Promise((r) => setTimeout(r, 100));
    expect(recaps()).toHaveLength(1);
    expect(await ctx.prisma.regleApprise.count({ where: { portee: "global", statut: "proposee" } })).toBe(2);

    // Le lendemain (tâche du soir ou nouvelle proposition) : seule la nouvelle règle, l'autre « attend toujours ».
    const demain = new Date(Date.now() + 25 * 3_600_000);
    expect(await recapA(demain).envoyerSiDu()).toBe(1);
    const second = recaps()[1]!;
    expect(second.subject).toBe("Une nouvelle règle attend ta validation");
    expect(second.text).toContain("Cupa R12");
    expect(second.text).not.toContain("Cupa Heavy");
    expect(second.text).toContain("Une autre règle attend toujours ta décision.");
    // Rien de neuf : plus rien, même deux jours après.
    expect(await recapA(new Date(Date.now() + 60 * 3_600_000)).envoyerSiDu()).toBe(0);
    expect(recaps()).toHaveLength(2);
  });

  it("plusieurs règles dans le même récapitulatif ; deux déclenchements au même instant n'en font qu'un", async () => {
    // Deux règles proposées sans e-mail (déjà un envoi il y a une heure).
    await ctx.prisma.parametreGroupe.create({ data: { cle: "recap_apprentissage", valeur: { dernierEnvoi: new Date(Date.now() - 3_600_000).toISOString(), annoncees: [] } } });
    await troisArtisansRenomment("Ardoise Cupa Heavy 32×22", "x");
    await troisArtisansRenomment("Ardoise Cupa R12 32×22", "y");
    await new Promise((r) => setTimeout(r, 100));
    expect(recaps()).toHaveLength(0);
    const demain = new Date(Date.now() + 24 * 3_600_000);
    const [a, b] = await Promise.all([recapA(demain).envoyerSiDu(), recapA(demain).envoyerSiDu()]);
    expect(a + b).toBe(2);
    expect(recaps()).toHaveLength(1);
    expect(recaps()[0]!.subject).toBe("2 nouvelles règles attendent ta validation");
  });

  it("un e-mail qui ne part pas : rien n'est noté, le suivant réessaie", async () => {
    await ctx.prisma.parametreGroupe.create({ data: { cle: "recap_apprentissage", valeur: { dernierEnvoi: new Date(Date.now() - 3_600_000).toISOString(), annoncees: [] } } });
    await troisArtisansRenomment("Ardoise Cupa Heavy 32×22", "x");
    const demain = new Date(Date.now() + 24 * 3_600_000);
    ctx.emails.failNext = 1;
    expect(await recapA(demain).envoyerSiDu()).toBe(0);
    expect(recaps()).toHaveLength(0);
    expect(await recapA(demain).envoyerSiDu()).toBe(1);
    expect(recaps()).toHaveLength(1);
  });

  it("la tâche du soir envoie le récapitulatif dû ; sans secret, refusée", async () => {
    await ctx.prisma.parametreGroupe.create({ data: { cle: "recap_apprentissage", valeur: { dernierEnvoi: new Date(Date.now() - 25 * 3_600_000).toISOString(), annoncees: [] } } });
    await ctx.prisma.regleApprise.create({ data: { portee: "global", proprietaire: "global", metier: "roofing", cle: "ardoise", champ: "libelle", valeur: "Ardoise Cupa Heavy", statut: "proposee", occurrences: [] } });
    await request(ctx.app.getHttpServer()).get("/v1/internal/pilotage").expect(403);
    const res = await request(ctx.app.getHttpServer()).get("/v1/internal/pilotage").set("authorization", "Bearer secret-de-la-tache").expect(200);
    expect(res.body.apprentissage).toBe(1);
    expect(recaps()).toHaveLength(1);
  });
});
