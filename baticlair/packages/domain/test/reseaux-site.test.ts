import { describe, expect, it } from "vitest";
import { donneesStructurees, reseauPropre, reseauxAffiches, reseauxLus } from "../src/index.js";

/**
 * LES RÉSEAUX SOCIAUX DU SITE (Greg, 11 décembre 2026) : un lien complet ou juste « @nom » (on reconstruit le lien) ; un
 * lien qui ne mène pas au bon réseau est refusé avec une phrase claire ; rien d'écrit = rien d'affiché.
 */
describe("reseauPropre", () => {
  it("« @nom » devient le lien du réseau", () => {
    expect(reseauPropre("instagram", "@toits.dupont")).toEqual({ lien: "https://www.instagram.com/toits.dupont" });
    expect(reseauPropre("tiktok", "toitsdupont")).toEqual({ lien: "https://www.tiktok.com/@toitsdupont" });
    expect(reseauPropre("youtube", "@ToitsDupont")).toEqual({ lien: "https://www.youtube.com/@ToitsDupont" });
    expect(reseauPropre("facebook", "@toitsdupont")).toEqual({ lien: "https://www.facebook.com/toitsdupont" });
    expect(reseauPropre("linkedin", "toits-dupont")).toEqual({ lien: "https://www.linkedin.com/company/toits-dupont" });
  });
  it("un lien complet est nettoyé (https, sans suivi, sans « m. »)", () => {
    expect(reseauPropre("instagram", "instagram.com/toits.dupont/?igsh=abc123")).toEqual({ lien: "https://www.instagram.com/toits.dupont" });
    expect(reseauPropre("facebook", "http://m.facebook.com/toitsdupont?fbclid=x")).toEqual({ lien: "https://www.facebook.com/toitsdupont" });
    expect(reseauPropre("facebook", "https://www.facebook.com/profile.php?id=100012345678")).toEqual({ lien: "https://www.facebook.com/profile.php?id=100012345678" });
    expect(reseauPropre("tiktok", "https://www.tiktok.com/@toitsdupont")).toEqual({ lien: "https://www.tiktok.com/@toitsdupont" });
    expect(reseauPropre("linkedin", "https://fr.linkedin.com/in/jean-dupont")).toEqual({ lien: "https://www.linkedin.com/in/jean-dupont" });
  });
  it("un lien qui ne mène pas au bon réseau, ou pas à une page : une phrase claire", () => {
    expect(reseauPropre("facebook", "https://instagram.com/dupont")).toEqual({ erreur: expect.stringMatching(/ne mène pas à Facebook/) });
    expect(reseauPropre("instagram", "https://www.instagram.com/")).toEqual({ erreur: expect.stringMatching(/ta page Instagram/) });
    expect(reseauPropre("facebook", "https://www.facebook.com/sharer/sharer.php?u=x")).toEqual({ erreur: expect.stringMatching(/ta page Facebook/) });
    expect(reseauPropre("youtube", "javascript:alert(1)")).toEqual({ erreur: expect.any(String) });
    expect(reseauPropre("instagram", "mon insta")).toEqual({ erreur: expect.any(String) });
    expect(reseauPropre("instagram", "  ")).toEqual({ lien: null });
  });
  it("affichage et données structurées (sameAs) : seulement les réseaux remplis, la fiche Google en dernier", () => {
    const r = reseauxLus({ instagram: "https://www.instagram.com/toits", facebook: "pas un lien", inconnu: "x" });
    expect(r).toEqual({ instagram: "https://www.instagram.com/toits" });
    expect(reseauxAffiches(r, "https://g.page/toits").map((x) => x.id)).toEqual(["instagram", "google"]);
    expect(reseauxAffiches({}, null)).toEqual([]);
  });
});
