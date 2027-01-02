import { describe, expect, it } from "vitest";
import { questionCourte, questionEnMotsSimples } from "../src/index.js";

/** Des questions de 3 à 6 mots (Greg, 6 décembre 2026). Seuls les mots changent. */
describe("les questions courtes", () => {
  it("la forme courte de chaque donnée connue, 6 mots au plus", () => {
    const cas: [string, string, string][] = [
      ["chantier:commune", "Dernière chose : ton chantier est dans quelle commune (pour la livraison) ?", "Commune du chantier ?"],
      ["engine:chantier:commune", "Dernière chose : ton chantier est dans quelle commune (pour la livraison) ?", "Commune du chantier ?"],
      ["param:longueur_crochet", "Tes crochets d'ardoise font quelle taille ?", "Taille des crochets ?"],
      ["param:type_crochet@crochets-ardoise", "Tes crochets d'ardoise : à agrafe ou à pointe ?", "Agrafe ou pointe ?"],
      ["param:faconnage@pieces-pliees", "Tes pièces pliées (rive, bandes, noue, faîtage…) : tu les plies toi-même, ou tu les achètes toutes faites ?", "Pliage des pièces zinc ?"],
      ["param:developpe@bandes-zinc", "Rives zinc : développé de la bande zinc ?", "Développé : rives zinc ?"],
      ["param:qualite_ardoise", "Ton ardoise : 1er choix, 2e choix, ou NF (type Cupa) ?", "Qualité de l'ardoise ?"],
      ["param:developpe_gouttiere", "Gouttière de 25, de 28, de 33 ou de 40 ?", "Développé de la gouttière ?"],
      ["engine:param:espacement_crochets", "Tes crochets de gouttière : un tous les 50 cm, ou tous les 40 cm ?", "Espacement des crochets ?"],
    ];
    for (const [cle, texte, court] of cas) {
      expect(questionCourte(cle, texte)).toBe(court);
      expect(court.split(/\s+/).length).toBeLessThanOrEqual(6);
    }
  });

  it("un doute qui a besoin de son contexte garde sa phrase ; une donnée inconnue prend son nom", () => {
    const doute = "13 m d'arêtiers : c'est la longueur de chaque arêtier, ou pour les 4 en tout ?";
    expect(questionCourte("doute:aretier", doute)).toBe(doute);
    expect(questionCourte("fiche:hauteur", "Une question beaucoup trop longue pour un artisan pressé ?", "Hauteur du chéneau")).toBe("Hauteur du chéneau ?");
    // RÈGLE CHANGÉE (Greg, 12 décembre 2026 : 8 mots au plus) : avant, la phrase entière gardée.
    expect(questionCourte("param:feuilles_faitage", "Pour le faîtage, combien de feuilles de zinc te faut-il ?", "Feuilles")).toBe("Combien de feuilles pour le faîtage ?");
    expect(questionEnMotsSimples("param:longueur_crochet", "Tes crochets d'ardoise font quelle taille ?", [{ label: "9 cm", value: "9" }]).texte).toBe("Taille des crochets ?");
  });
});
