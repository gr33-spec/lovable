import { describe, expect, it } from "vitest";
import { horsSujetALaSuite, lireDescription, reponseHorsSujet, sorteHorsSujet } from "../src/index.js";

describe("l'artisan parle à Mobiiz (Greg, 21 décembre 2026)", () => {
  it("la phrase de Greg reçoit une réponse, jamais un article", () => {
    const t = "Est-ce que tu m'entends et est-ce que tu comprends ce que je te dis";
    expect(sorteHorsSujet(t)).toBe("entends");
    expect(reponseHorsSujet(t)).toMatch(/^Oui, je t'entends et je te comprends\. On fait quel quantitatif aujourd'hui/);
  });

  it("bonjour, merci, qui es-tu : une réponse, puis le quantitatif", () => {
    expect(reponseHorsSujet("Bonjour")).toMatch(/^Bonjour ! On fait quel quantitatif/);
    expect(reponseHorsSujet("merci")).toMatch(/^Avec plaisir/);
    expect(reponseHorsSujet("t'es qui toi ?")).toMatch(/^Je suis Mobiiz/);
  });

  it("un vrai besoin n'est jamais hors sujet", () => {
    for (const t of ["52 m² d'ardoise 32x22", "gouttière zinc", "il me faut de la mousse expansive", "ajoute une cheminée", "trois descentes", "bonjour, 10 m de faîtage"]) expect(sorteHorsSujet(t)).toBeNull();
    // Sans nombre ni mot du métier : lu comme avant tant qu'on ne sait pas qu'il n'y a rien à commander.
    expect(reponseHorsSujet("parle-moi du match de foot d'hier soir")).toBeNull();
    expect(reponseHorsSujet("parle-moi du match de foot d'hier soir", { ailleurs: true })).toMatch(/pas mon rayon/);
    expect(lireDescription("52 m² d'ardoise").lignes.length).toBe(1);
  });

  it("s'il insiste : recadrer avec le sourire, puis raccrocher", () => {
    const dits = ["Bonjour", "tu comprends ce que je dis ?", "parle-moi du match de foot d'hier soir"];
    expect(horsSujetALaSuite(dits.slice(0, 1))).toBe(1);
    expect(reponseHorsSujet(dits[1]!, { deja: 1 })).toMatch(/tu pars un peu en vrille.*Restons focus/);
    expect(reponseHorsSujet(dits[2]!, { ailleurs: true, deja: 2 })).toMatch(/^Bon, je raccroche\. Reviens quand tu as un chantier/);
    // Un vrai besoin remet le compteur à zéro.
    expect(horsSujetALaSuite(["Bonjour", "52 m² d'ardoise"])).toBe(0);
  });
});
