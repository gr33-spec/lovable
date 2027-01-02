import { describe, expect, it } from "vitest";
import { libelleTrompeur, morceauxDuTexte, texteDuHtml } from "../src/messagerie/citation.js";

/**
 * LIEN DÉGUISÉ DANS UN MESSAGE REÇU (recette de nuit, 25 décembre 2026, faille n° 6 de l'attaquant) : un lien dont le
 * texte était « mobiiz.fr/connexion » menait à un autre site, et seule l'infobulle le disait. Règle : un libellé qui
 * ressemble à une adresse web dont l'hôte n'est pas celui de la vraie cible laisse la place à la vraie adresse.
 */
describe("un lien déguisé affiche sa vraie adresse", () => {
  it("le cas de l'attaquant, en HTML : la vraie adresse seule, jamais le faux libellé", () => {
    const texte = texteDuHtml(`<p>Votre session a expiré : <a href="https://evil.example/login">mobiiz.fr/connexion</a></p>`)!;
    expect(texte).toBe("Votre session a expiré : https://evil.example/login");
    expect(texte).not.toContain("mobiiz.fr");
    expect(morceauxDuTexte(texte)).toEqual([
      { sorte: "texte", texte: "Votre session a expiré : " },
      { sorte: "lien", texte: "evil.example/login", url: "https://evil.example/login" },
    ]);
  });

  it("les variantes : phrase autour, « https:// », « www. », entités, espace invisible, balises dans le libellé", () => {
    for (const libelle of [
      "Connectez-vous sur mobiiz.fr",
      "https://mobiiz.fr/connexion",
      "www.mobiiz.fr",
      "mobiiz&#46;fr",
      "mobiiz&#x2e;fr/connexion",
      "mobiiz\u200B.fr",
      "<b>mobiiz</b>.fr",
      "MOBIIZ.FR",
    ]) {
      const texte = texteDuHtml(`<a href="https://evil.example/login">${libelle}</a>`)!;
      expect(texte, libelle).toBe("https://evil.example/login");
    }
    // L'hôte de la cible n'est pas ce qui précède « @ », ni un domaine qui commence pareil.
    expect(libelleTrompeur("mobiiz.fr", "https://mobiiz.fr@evil.example/")).toBe(true);
    expect(libelleTrompeur("mobiiz.fr", "https://mobiiz.fr.evil.example/")).toBe(true);
    expect(libelleTrompeur("mobiiz.fr", "https://fauxmobiiz.fr/")).toBe(true);
  });

  it("le même piège écrit en texte (« libellé<url> » d'Outlook)", () => {
    expect(morceauxDuTexte("Voir mobiiz.fr/connexion<https://evil.example/login> vite")).toEqual([
      { sorte: "texte", texte: "Voir " },
      { sorte: "lien", texte: "evil.example/login", url: "https://evil.example/login" },
      { sorte: "texte", texte: " vite" },
    ]);
    expect(morceauxDuTexte("www.mobiiz.fr<https://evil.example/x>")[0]).toEqual({ sorte: "lien", texte: "evil.example/x", url: "https://evil.example/x" });
  });

  it("un lien honnête garde son libellé", () => {
    expect(texteDuHtml(`<a href="https://negoce.fr/devis">le devis</a>`)).toBe("le devis<https://negoce.fr/devis>");
    expect(texteDuHtml(`<a href="https://www.negoce.fr/devis">negoce.fr</a>`)).toBe("negoce.fr<https://www.negoce.fr/devis>");
    expect(texteDuHtml(`<a href="https://espace.negoce.fr/devis">Voir sur negoce.fr</a>`)).toBe("Voir sur negoce.fr<https://espace.negoce.fr/devis>");
    expect(libelleTrompeur("Voir la ligne", "https://test.mobiiz.fr/n/abc")).toBe(false);
    expect(libelleTrompeur("Devis 12,5 m² (2.5 t)", "https://negoce.fr")).toBe(false);
    expect(morceauxDuTexte("Voir la ligne<https://test.mobiiz.fr/n/abc>")[1]).toEqual({ sorte: "lien", texte: "ligne", url: "https://test.mobiiz.fr/n/abc" });
  });
});
