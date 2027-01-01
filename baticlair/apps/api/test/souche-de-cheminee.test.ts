import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * LA SOUCHE DE CHEMINÉE SE DEMANDE (Greg, 1er janvier 2027 : « en cas de doute, Mobiiz pose la question à l'artisan, à boutons »).
 * RÈGLE CHANGÉE : avant (28 décembre 2026), l'entourage de cheminée façonné, sans dimensions, restait « dimensions à préciser »
 * sans question → UNE question à boutons ; « Je ne sais pas » : une feuille par cheminée, plus jamais demandée.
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

type Q = { id: string; questions: { id: string; texte: string; boutons?: { label: string; valeur: string }[]; autre?: string; je_ne_sais_pas?: boolean }[]; lignes: { libelle: string; texte: string | null; hypothese?: string }[] };
const DEVIS = { lignes: [{ libelle: "Entourage de cheminée zinc", quantite: "2", unite: "u" }] };
const CLE = "param:souche_cheminee";
const feuilles = (q: Q) => q.lignes.filter((l) => /^Feuilles zinc/.test(l.libelle)).map((l) => `${l.libelle} · ${l.texte}`);

describe("entourage de cheminée façonné, sans dimensions", () => {
  const ouvrir = async () => {
    const { agent } = await signUpWithCompany(ctx.app, "a@example.fr", "Couverture Le Goff");
    let q = (await agent.post("/v1/quantitatifs").send(DEVIS)).body as Q;
    const pliage = q.questions.find((x) => /faconnage/.test(x.id));
    if (pliage) q = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: pliage.id, valeur: "1", unite: "u" }] })).body as Q;
    return { agent, q };
  };
  const souche = (q: Q) => q.questions.find((x) => x.id.replace(/^engine:/, "").startsWith(CLE));

  it("UNE question à boutons, jamais le nombre de feuilles ; la liste n'attend pas", async () => {
    const { q } = await ouvrir();
    expect(souche(q)?.texte).toBe("Souche de cheminée : quelles dimensions ?");
    expect(souche(q)?.boutons?.map((o) => o.label)).toEqual(["30 × 30 cm", "40 × 40 cm", "45 × 45 cm", "60 × 40 cm"]);
    expect(souche(q)?.autre).toBe("Autre");
    expect(souche(q)?.je_ne_sais_pas).toBe(true);
    expect(q.questions.filter((x) => /cheminee/.test(x.id))).toHaveLength(1);
    expect(q.lignes.map((l) => l.libelle).join(" | ")).toMatch(/2 abergements de cheminée, dimensions à préciser/);
  });

  it("« Je ne sais pas » : une feuille par cheminée, dite sur la ligne, plus jamais demandée", async () => {
    const { agent, q } = await ouvrir();
    const r = await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: souche(q)!.id, valeur: null }] });
    expect(r.status).toBeLessThan(300);
    const apres = r.body as Q;
    expect(souche(apres)).toBeUndefined();
    expect(feuilles(apres)).toEqual(["Feuilles zinc naturel 2 × 1 m, 0,65 mm · 2 pièces"]);
    expect(JSON.stringify(apres.lignes)).toContain("1 feuille par cheminée, par défaut : ajuste selon la taille de la souche");
    expect(JSON.stringify(apres.lignes)).not.toContain("dimensions à préciser");
  });

  it("un bouton, puis « 80 x 60 » écrit sous « Autre » : les feuilles se comptent d'après la taille", async () => {
    const { agent, q } = await ouvrir();
    let r = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: souche(q)!.id, valeur: "2" }] })).body as Q;
    expect(souche(r)).toBeUndefined();
    expect(feuilles(r).join(" ")).toMatch(/Feuilles zinc naturel 2 × 1 m, 0,65 mm · \d pièces/);
    expect(JSON.stringify(r.lignes)).toContain("Compté pour 2 cheminées de 0,6 m × 0,4 m");
    r = (await agent.post(`/v1/quantitatifs/${q.id}/reponses`).send({ reponses: [{ question: CLE, valeur: "80 x 60" }] })).body as Q;
    expect(JSON.stringify(r.lignes)).toContain("Compté pour 2 cheminées de 0,8 m × 0,6 m");
  });
});
