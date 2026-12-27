import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";

/**
 * UNE DESCENTE DITE AVEC SA MESURE NE SE REDEMANDE JAMAIS (Greg, 27 décembre 2026, iPhone : « Descente 3 m de hauteur, 3 coudes,
 * 1 dauphin, colliers », puis « Combien de descentes ? » et « Hauteur d'une descente ? »). Sa liste complète, par le vrai chemin de
 * l'appli : zéro question sur une donnée déjà donnée.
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
type Ecran = { id: string; questions: { id: string; texte: string }[]; lignes: { libelle: string; quantite: string | null; texte?: string | null }[] };
const LISTE = `Couverture ardoise 32x22 premier choix, 70 m², rampant 7 m
Crochets inox 11 cm
Rives zinc façonnées, 2 feuilles de zinc
Bande de zinc au faîtage façonnée, 1 feuille en plus
Bandes porte-solin 2 m toutes faites
1 sac de ciment
Liteaux, contre-liteaux, écran
Descente 3 m de hauteur, 3 coudes, 1 dauphin, colliers
Gouttière pendante zinc dév. 25 de 10 m`;
const DONNEES = /descente|hauteur|coude|dauphin|gouttière ?\?|longueur|développé|rampant|surface|feuille|pli(?:er|age|ée)|façonn|choix|format|crochets? .*(?:taille|cm)/i;

describe("la liste de Greg du 27 décembre 2026", () => {
  for (const [nom, dictee, propre] of [["une ligne par article", LISTE, true], ["dite d'un souffle", LISTE.replace(/\n/g, ", "), false]] as const)
    it(`${nom} : aucune question sur ce qui est dit, une descente de 3 m`, async () => {
      const { agent } = await signUpWithCompany(ctx.app, "descente@example.fr", "BATI INVEST");
      const res = await agent.post("/v1/quantitatifs?ecran=1").send({ dictee, ...(propre ? { propre: true } : {}) });
      expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(201);
      const e = res.body as Ecran;
      const posees = e.questions.filter((q) => q.id !== "suggestions:choisies").map((q) => q.texte);
      expect(posees.filter((t) => DONNEES.test(t))).toEqual([]);
      const fin = await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] });
      expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
      const liste = (fin.body as Ecran).lignes.map((l) => `${l.libelle} = ${l.texte ?? l.quantite}`);
      if (process.env.MONTRE) console.log([nom, ...posees.map((q) => `? ${q}`), ...liste].join("\n"));
      const texte = liste.join(" | ");
      expect(texte).toMatch(/Tubes de descente zinc Ø80, longueur 2 m = 1 tube/);
      expect(texte).toMatch(/Coudes[^|]*zinc Ø80 = 3 pièces/);
      expect(texte).toMatch(/Dauphins?[^|]* = 1 pièce/);
      expect(texte).toMatch(/Colliers[^|]* = 3 pièces/);
      expect(texte).toMatch(/Gouttière zinc[^|]*dév\. 25 = 3 longueurs de 4 m/);
      expect(texte).toMatch(/Ciment[^|]* = 1 sac/);
      expect(texte).toMatch(/Liteaux 18×40/);
      expect(texte).toMatch(/Contre-liteaux/);
      expect(texte).toMatch(/Écran/);
      expect(texte).toMatch(/Feuilles zinc naturel 2 × 1 m, 0,65 mm = 3 /);
    });
});
