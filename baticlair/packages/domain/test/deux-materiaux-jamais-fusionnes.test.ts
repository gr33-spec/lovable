import { describe, expect, it } from "vitest";
import { lireDescription } from "../src/assistant/assistant.js";

/**
 * DEUX MATÉRIAUX NE FUSIONNENT JAMAIS (Greg, 12 décembre 2026). Sans l'assistant connecté (éteint, plafond ou budget du jour
 * atteint, panne), le code seul lit la phrase dictée : avant, une dictée sans ponctuation faisait UNE ligne « Ardoise 32 22
 * … j'ai besoin d'une gouttière… ».
 */
const lire = (t: string) => {
  const r = lireDescription(t);
  return [...r.lignes, ...r.aConfirmer];
};

describe("dictée lue par le code seul : un matériau, une ligne", () => {
  it("la dictée du parcours : l'ardoise et la gouttière font deux lignes, le 25 n'est pas une quantité", () => {
    const l = lire("J'aurais besoin de 52 m² d'ardoise 32 22 premier choix d'Espagne j'ai besoin d'une gouttière de 25 gouttières à braise");
    expect(l).toEqual([
      { libelle: "Ardoise 32 22 premier choix d'Espagne", quantite: "52", unite: "m²" },
      { libelle: "Gouttière de 25 gouttières à braise", quantite: "1", unite: null },
    ]);
  });

  it("une nouvelle quantité avec son unité commence un nouvel article", () => {
    expect(lire("52 m² d'ardoise 32x22 12 m de gouttière zinc")).toEqual([
      { libelle: "Ardoise 32x22", quantite: "52", unite: "m²" },
      { libelle: "Gouttière zinc", quantite: "12", unite: "m" },
    ]);
  });

  it("une mesure de l'article (« 10 m de large ») ne coupe pas, une demande qui commence (« il me faut ») coupe", () => {
    expect(lire("1 rouleau d'écran 10 m de large")).toHaveLength(1);
    expect(lire("20 crochets de 90 il me faut 3 descentes")).toEqual([
      { libelle: "Crochets de 90", quantite: "20", unite: null },
      { libelle: "Descentes", quantite: "3", unite: null },
    ]);
  });
});
