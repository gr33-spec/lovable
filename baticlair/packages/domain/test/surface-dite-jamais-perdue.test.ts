import { describe, expect, it } from "vitest";
import { calculerLaFiche, comprendreEnCode, ficheDeLaDictee, lesSurfacesOubliees, referentialFor, surfaceParSesCotes, unTour, vueDeLaFiche } from "../src/index.js";

/**
 * UNE SURFACE DITE N'EST JAMAIS PERDUE (Greg, 23 décembre 2026, iPhone) : « Et au total la toiture les deux pans font environ
 * 140 m² et la petite terrasse en zinc fait 3 m de rampant par 5 m de largeur », puis la même question reposée.
 */
const R = referentialFor("roofing")!;
const DICTEE = "Couverture en ardoise naturelle sur deux pans avec des lucarnes chiens-assis, un petit auvent en zinc en pied de pan, et prévois également un faîtage en zingue plutôt qu'un faîtage en terre cuite";
const PHRASE = "Et au total la toiture les deux pans font environ 140 m² et la petite terrasse en zinc fait 3 m de rampant par 5 m de largeur";

describe("une surface dite n'est jamais perdue", () => {
  it("l'auvent en zinc dit après le toit d'ardoise est une ligne à lui, jamais des mots de l'ardoise", () => {
    const f = ficheDeLaDictee(R, DICTEE);
    const lignes = f.lecture.lignes.map((l) => l.designation);
    expect(lignes.some((l) => /ardoise/i.test(l) && /auvent/i.test(l))).toBe(false);
    expect(lignes.some((l) => /zinc/i.test(l) && /auvent/i.test(l))).toBe(true);
  });

  it("« 3 m de rampant par 5 m de largeur » donne 15 m², à côté d'une autre surface dite", () => {
    expect(surfaceParSesCotes("60 m² d'ardoise 32x22, petite terrasse en zinc 3 m par 5 m")).toBe("60 m² d'ardoise 32x22, petite terrasse en zinc 15 m²");
    expect(surfaceParSesCotes("les deux pans font 140 m² en ardoise et la petite terrasse en zinc fait 3 m de rampant par 5 m de largeur")).toMatch(/terrasse en zinc fait 15 m², rampant 3 m$/);
  });

  it("le code relit la phrase : 140 m² au toit d'ardoise, 15 m² à l'auvent en zinc, le rampant noté ; plus aucune surface demandée", () => {
    const f = ficheDeLaDictee(R, DICTEE);
    const avant = calculerLaFiche(R, f, {});
    expect(avant.purchase.questions.some((q) => /Surface du toit/.test(q.question?.text ?? ""))).toBe(true);
    const t = unTour(R, f, PHRASE, (vue) => comprendreEnCode(R, vue, PHRASE));
    const apres = calculerLaFiche(R, t.fiche, {});
    const mesures = t.fiche.lecture.lignes.map((l) => `${l.designation} · ${l.quantite} ${l.unite}`);
    expect(mesures.find((l) => /ardoise/i.test(l))).toMatch(/· 140 m²/);
    expect(mesures.find((l) => /auvent/i.test(l))).toMatch(/· 15 m²/);
    const q = apres.purchase.questions.map((x) => x.question?.text ?? "").join(" | ");
    expect(q).not.toMatch(/Surface du toit|Longueur du rampant/);
    // Jamais « arêtier En zinc » pour la terrasse en zinc, jamais « toit à un seul pan Non » après « deux pans ».
    expect(t.message).not.toMatch(/arêtier|un seul pan/i);
    expect(t.message).toMatch(/140 m²/);
    expect(t.message).toMatch(/15 m²/);
  });

  it("ce que la compréhension a déjà fait n'est pas refait ; un doute (deux éléments possibles) ne touche à rien", () => {
    const f = ficheDeLaDictee(R, DICTEE);
    const vue = vueDeLaFiche(R, f);
    const toit = vue.elements.find((e) => /ardoise/i.test(e.mots))!;
    const deja = [{ type: "mesure" as const, element: toit.id, quantite: "140", unite: "m²" }];
    expect(lesSurfacesOubliees(vue, PHRASE, deja).some((m) => m.type === "mesure" && m.element === toit.id)).toBe(false);
    const deux = ficheDeLaDictee(R, "ardoise 32x22 sur la maison, ardoise 32x22 sur le garage");
    expect(lesSurfacesOubliees(vueDeLaFiche(R, deux), "ça fait 80 m²", [])).toEqual([]);
  });
});
