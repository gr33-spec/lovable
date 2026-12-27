import type { Geste } from "@baticlair/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, resetDatabase, signUpWithCompany, type TestContext } from "./support/test-app.js";
import { dicter } from "./support/parler.js";
import { ConversationDouble } from "../src/modules/interpretation/infrastructure/conversation-double.js";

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
/** Comment le cerveau la range (sa consigne) : un geste par article, le nombre et l'unité dans leurs cases. */
const un = (article: string, quantite: string | null = null, unite: string | null = null, longueur: string | null = null): Geste => ({ g: "ajoute", ligne: article, article: { article, quantite, unite, longueur } });
const GESTES: Geste[] = [
  { g: "ajoute", ligne: "Couverture ardoise 32x22 premier choix, 70 m², rampant 7 m" },
  un("Crochets inox 11 cm"),
  un("Rives zinc façonnées", "2", "feuilles"),
  un("Bande de zinc au faîtage façonnée", "1", "feuilles"),
  un("Bandes porte-solin toutes faites", "2", "m"),
  un("Ciment", "1", "sac"),
  un("Liteaux"),
  un("Contre-liteaux"),
  un("Écran sous-toiture"),
  un("Descente zinc", "1", "pièce", "3"),
  un("Coudes", "3", "pièces"),
  un("Dauphin", "1", "pièce"),
  un("Colliers de descente"),
  un("Gouttière pendante zinc dév. 25", "10", "m"),
];
const DONNEES = /descente|hauteur|coude|dauphin|gouttière ?\?|longueur|développé|rampant|surface|feuille|pli(?:er|age|ée)|façonn|choix|format|crochets? .*(?:taille|cm)/i;

describe("la liste de Greg du 27 décembre 2026", () => {
  // Dite d'un souffle, c'est le cerveau qui la coupe en articles : le domaine garde ce cas (banc conversationnel, C40).
  it("aucune question sur ce qui est dit, une descente de 3 m", async () => {
      const { agent } = await signUpWithCompany(ctx.app, "descente@example.fr", "BATI INVEST");
      ConversationDouble.jouer(LISTE, { dit: "Ok, je note.", gestes: GESTES });
      const res = await dicter(agent, LISTE);
      expect(res.status, JSON.stringify(res.body).slice(0, 300)).toBe(200);
      const e = res.body as Ecran;
      const posees = e.questions.filter((q) => q.id !== "suggestions:choisies").map((q) => q.texte);
      expect(posees.filter((t) => DONNEES.test(t))).toEqual([]);
      const fin = await agent.post(`/v1/quantitatifs/${e.id}/calcul?ecran=1`).send({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] });
      expect(fin.status, JSON.stringify(fin.body).slice(0, 300)).toBe(200);
      const liste = (fin.body as Ecran).lignes.map((l) => `${l.libelle} = ${l.texte ?? l.quantite}`);
      if (process.env.MONTRE) console.log([...posees.map((q) => `? ${q}`), ...liste].join("\n"));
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
