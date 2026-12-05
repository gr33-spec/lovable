import { describe, expect, it } from "vitest";
import { choixDeLArtisan, phraseDeReponse, questionDeLaReponse, regleGlobaleAProposer, reponseCourante, valeurNotee } from "../src/index.js";

/**
 * L'APPRENTISSAGE VALIDÉ DES RÉPONSES (Greg, 30 novembre 2026) : seuls les choix de l'artisan sont notés ; la même réponse
 * chez 3 entreprises est proposée à l'admin ; validée, elle est proposée sur son bouton, jamais appliquée à la place de
 * l'artisan.
 */
describe("apprentissage validé des réponses", () => {
  it("un choix de l'artisan est noté ; une mesure de chantier jamais ; « Je ne sais pas » jamais", () => {
    expect(choixDeLArtisan("roofing", "engine:param:longueur_crochet")?.label).toBe("Taille des crochets");
    expect(choixDeLArtisan("roofing", "param:largeur_bobine")?.label).toBe("Largeur de bobine");
    expect(choixDeLArtisan("roofing", "param:longueur_rampant")).toBeNull();
    expect(choixDeLArtisan("roofing", "param:pente")).toBeNull();
    expect(valeurNotee(null)).toBeNull();
    expect(valeurNotee({ value: "11", unit: "cm" })).toBe("11");
    expect(questionDeLaReponse("engine:param:epaisseur_zinc@couverture-zinc-joint-debout")).toBe("param:epaisseur_zinc");
  });

  it("proposée à partir de 3 entreprises ; la phrase de l'admin dit la donnée et le bouton", () => {
    expect(regleGlobaleAProposer(["a", "b", "a"])).toBe(false);
    expect(regleGlobaleAProposer(["a", "b", "c"])).toBe(true);
    expect(phraseDeReponse({ metier: "roofing", cle: "param:longueur_crochet", valeur: "11" })).toBe("Taille des crochets : 11 cm");
  });

  it("validée : la réponse est retrouvée pour sa question et son métier, rien d'autre", () => {
    const validees = [{ metier: "roofing", cle: "param:longueur_crochet", valeur: "11" }];
    expect(reponseCourante(validees, "roofing", "engine:param:longueur_crochet")).toBe("11");
    expect(reponseCourante(validees, "painting", "param:longueur_crochet")).toBeNull();
    expect(reponseCourante([], "roofing", "param:longueur_crochet")).toBeNull();
  });
});
