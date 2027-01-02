import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { LectureDevis } from "@baticlair/domain";
import { FakeLectureReader } from "../src/modules/takeoff/infrastructure/fake-lecture-reader.js";
import { LecteurSousBudget } from "../src/modules/takeoff/infrastructure/lecteur-sous-budget.js";
import { LECTURE_READER, type LectureRequest } from "../src/modules/takeoff/application/lecture-reader.js";
import type { ReadAttempt } from "../src/platform/ai/document-reader.js";
import type { AlertKind, Alerter } from "../src/platform/alerts/alerter.js";
import { VeilleBudgetIa } from "../src/platform/reglages/veille-budget-ia.js";
import { ALERTER } from "../src/platform/tokens.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * D015 (Greg, 12 décembre 2026) : « si une lecture IA échoue, l'appli ne doit JAMAIS repartir en silence sur les lignes
 * brutes (« Chantier: 51100 Reims » ne doit jamais devenir une ligne). Elle doit réessayer une fois, puis afficher un
 * message clair à l'artisan et m'envoyer une alerte. » Cause trouvée au rejeu : le modèle saute l'en-tête et rend 11
 * lignes pour 12 envoyées ; le code exigeait le même nombre et jetait la lecture sans rien dire. Puis : « vérifie le coût
 * AVANT chaque appel et arrête-toi avant de dépasser, pas après ». Aucun appel IA réel.
 */
class LecteurDuBanc extends FakeLectureReader {
  mode: "saute_entete" | "panne" | "panne_puis_ok" = "saute_entete";
  appels = 0;
  override async lire(r: LectureRequest): Promise<ReadAttempt<LectureDevis> | null> {
    this.appels++;
    const panne = this.mode === "panne" || (this.mode === "panne_puis_ok" && this.appels === 1);
    if (panne) return { provider: "fake", model: "fake", usage: { inputTokens: 0, outputTokens: 0 }, status: "invalid_output", output: null, errorCode: "schema", durationMs: 1 };
    const lu = await super.lire(r);
    if (!lu?.output || this.mode !== "saute_entete") return lu;
    // Comme le vrai modèle : l'en-tête n'est pas un article, il n'est pas rendu ; les autres gardent leur repère.
    return { ...lu, output: { ...lu.output, lignes: lu.output.lignes.filter((l) => !/^Chantier/i.test(l.designation)) } };
  }
}
const lecteur = new LecteurDuBanc();
const alertes: { kind: AlertKind; message: string }[] = [];
const alerter: Alerter = { enabled: true, alert: (kind, message) => alertes.push({ kind, message }) };
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp((b) => b.overrideProvider(LECTURE_READER).useValue(lecteur).overrideProvider(ALERTER).useValue(alerter));
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  lecteur.appels = 0;
  alertes.length = 0;
  await resetDatabase(ctx.prisma);
});

const LIGNES = [
  { libelle: "Chantier: 51100 Reims", quantite: null },
  { libelle: "Gouttière zinc demi-ronde dév. 33", quantite: "12", unite: "ml" },
  { libelle: "Référence du devis JEU-TEST-0001", quantite: null },
];

describe("une lecture de lignes ne repart jamais en silence sur les lignes brutes", () => {
  it("le modèle saute l'en-tête : la lecture est gardée, « Chantier: 51100 Reims » n'est jamais une ligne", async () => {
    lecteur.mode = "saute_entete";
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Toitures A", ["roofing"]);
    const q = (await agent.post("/v1/quantitatifs").send({ lignes: LIGNES }).expect(201)).body as { projetId: string };
    const t = await ctx.prisma.takeoff.findFirstOrThrow({ where: { projectId: q.projetId } });
    expect(t.lecture).not.toBeNull();
    expect(t.model).toBe("lecture");
    // L'en-tête reste replié sous « lignes sans fourniture » : jamais une fourniture, jamais envoyé, aucune question.
    const tk = (await agent.get(`/v1/projects/${q.projetId}/takeoff`).expect(200)).body.takeoff as { purchase: { toBuy: { label: string }[]; toQuote: { label: string }[] }; sansFourniture: { label: string }[] };
    expect([...tk.purchase.toBuy, ...tk.purchase.toQuote].map((x) => x.label).join(" | ")).not.toMatch(/Chantier|Reims/);
    expect(tk.sansFourniture.map((x) => x.label)).toContain("Chantier: 51100 Reims");
    expect(lecteur.appels).toBe(1);
    expect(alertes).toEqual([]);
  });

  it("une panne passe au deuxième essai : la lecture est gardée, pas d'alerte", async () => {
    lecteur.mode = "panne_puis_ok";
    const { agent } = await signUpWithCompany(ctx.app, "b@example.fr", "Toitures B", ["roofing"]);
    const q = (await agent.post("/v1/quantitatifs").send({ lignes: LIGNES.slice(1, 2) }).expect(201)).body as { projetId: string };
    expect(lecteur.appels).toBe(2);
    expect((await ctx.prisma.takeoff.findFirstOrThrow({ where: { projectId: q.projetId } })).lecture).not.toBeNull();
    expect(alertes).toEqual([]);
  });

  it("deux échecs : rien n'est créé, un message clair (liste_non_lue) et une alerte à l'équipe", async () => {
    lecteur.mode = "panne";
    const { agent } = await signUpWithCompany(ctx.app, "c@example.fr", "Toitures C", ["roofing"]);
    const avant = await ctx.prisma.takeoff.count();
    const r = await agent.post("/v1/quantitatifs").send({ lignes: LIGNES }).expect(502);
    expect(r.body.error.code).toBe("analysis_failed");
    expect(JSON.stringify(r.body)).toContain("liste_non_lue");
    expect(lecteur.appels).toBe(2);
    expect(await ctx.prisma.takeoff.count()).toBe(avant);
    // L'alerte de la lecture (avec la raison), et celle de l'erreur serveur qui mène à la fiche de l'artisan.
    const lecture = alertes.filter((a) => a.kind === "ai_reading_failed");
    expect(lecture).toHaveLength(1);
    expect(lecture[0]!.message).toMatch(/deux fois/);
  });
});

describe("le coût se vérifie AVANT chaque appel", () => {
  let entreprise = "";
  const depense = (eur: number, task = "lecture_devis") =>
    ctx.prisma.aiExecution.create({ data: { companyId: entreprise, task, route: "text", provider: "anthropic", model: "test", promptId: "p", promptVersion: 1, costMicroUsd: BigInt(Math.round(eur * 1_000_000)), priceTableVersion: "test", status: "success", durationMs: 1 } });

  it("0,80 € dépensés sur 1 €, une lecture coûte 0,30 € : refusée avant de partir ; une phrase de 0,03 € passe", async () => {
    entreprise = (await signUpWithCompany(ctx.app, "d@example.fr", "Toitures D", ["roofing"])).companyId;
    await ctx.prisma.aiExecution.deleteMany({});
    await depense(0.3);
    await depense(0.5, "cerveau");
    const veille = new VeilleBudgetIa(ctx.prisma, null, 1, 1);
    expect(await veille.autorise()).toBe(true);
    expect(await veille.autorise("lecture_devis")).toBe(false);
    expect(await veille.autorise("cerveau")).toBe(false);
    expect(await veille.autorise("tache_jamais_vue")).toBe(true);
  });

  it("le lecteur sous budget ne fait pas partir l'appel refusé (zéro jeton)", async () => {
    let parti = 0;
    const dedans = { provider: "anthropic", lire: async () => { parti++; return null; }, reperer: async () => { parti++; return null; } };
    const refus = new LecteurSousBudget(dedans, { autorise: async () => false, oublier: () => undefined });
    const r = await refus.lire({} as LectureRequest);
    expect(r?.errorCode).toBe("budget_ia_jour");
    expect(r?.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect((await refus.reperer!("x"))?.errorCode).toBe("budget_ia_jour");
    expect(parti).toBe(0);
    const ok = new LecteurSousBudget(dedans, { autorise: async () => true, oublier: () => undefined });
    await ok.lire({} as LectureRequest);
    expect(parti).toBe(1);
  });
});
