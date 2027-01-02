import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { brefComplet } from "@baticlair/domain";
import { QUESTION_EXPOSITION } from "./support/exposition.js";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { dicter } from "./support/parler.js";

/**
 * LA COMMUNE DITE VA PARTOUT (Greg, 5 décembre 2026, point 4) : « le chantier est à Paimpol », dit à la voix, va à la fiche
 * avec son code postal ; le chantier s'appelle « Chantier Paimpol (22500) » (jamais « Liste du 5 décembre »), et l'objet, le
 * corps et la livraison de la demande de prix disent « Paimpol (22500) ». La commune n'est jamais redemandée (point 3).
 */
let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestApp();
});
afterAll(async () => {
  await ctx.app.close();
});
beforeEach(async () => {
  await resetDatabase(ctx.prisma);
});

type Q = { id: string; texte: string; boutons?: { label: string; valeur: string }[] };

describe("la commune dite à la voix", () => {
  it("dans le nom du chantier, l'objet, le corps et la livraison ; jamais redemandée", async () => {
    const { agent } = await signUpWithCompany(ctx.app, "paimpol@example.fr", "BATI INVEST");
    const res = await dicter(agent, "50 m² d'ardoise 32x22, le chantier est à Paimpol");
    expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
    const id = res.body.id as string;
    const projetId = res.body.projetId as string;
    let e = res.body as { questions: Q[] };
    const posees: string[] = [];
    for (let i = 0; i < 15 && e.questions.length > 0; i++) {
      const q = e.questions[0]!;
      posees.push(`${q.id} ${q.texte}`);
      const valeur = q.id === QUESTION_EXPOSITION ? "3" : (q.boutons?.[0]?.valeur ?? null);
      const r = await agent.post(`/v1/quantitatifs/${id}/reponses?ecran=1`).send({ reponses: [{ question: q.id, valeur }] });
      expect(r.status, JSON.stringify(r.body).slice(0, 300)).toBeLessThan(300);
      e = r.body as { questions: Q[] };
    }
    expect(posees.join(" | ")).not.toMatch(/chantier:commune|Dans quelle commune/i);
    await agent.post(`/v1/quantitatifs/${id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] }).expect(200);
    const vue = await agent.get(`/v1/quantitatifs/${id}?ecran=1`);
    expect(vue.status).toBe(200);
    const projet = await ctx.prisma.project.findUnique({ where: { id: projetId }, select: { name: true } });
    expect(projet?.name).toBe("Chantier Paimpol (22500)");
    const apercu = (await agent.post(`/v1/projects/${projetId}/price-requests/preview`).send({}).expect(200)).body as { subject: string; mail: string; document: unknown };
    expect(apercu.subject).toContain("Paimpol (22500)");
    expect(apercu.mail).toContain("Paimpol (22500)");
    expect(JSON.stringify(apercu.document)).toContain("Livraison sur chantier à Paimpol (22500)");
    expect(`${apercu.subject} ${apercu.mail} ${JSON.stringify(apercu.document)}`).not.toMatch(/Liste du /);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, la description du haut sans quantité ni dimension (point 5 du 5 décembre)
    // → une phrase propre et complète, une info par morceau, dimensions comprises (`brefDuNegoce`).
    const bref = (apercu.document as { blocs: { numero: number; lignes: unknown[] }[] }).blocs.find((b) => b.numero === 0);
    expect(bref?.lignes).toHaveLength(1);
    expect(brefComplet(bref!.lignes[0] as string), bref!.lignes[0] as string).toBe(true);
    expect(bref!.lignes[0]).toMatch(/50 m²/);
    // La phrase de l'artisan n'est jamais une ligne.
    expect(JSON.stringify(apercu.document)).not.toMatch(/le chantier est à/i);
  }, 120_000);
});
