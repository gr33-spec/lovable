import { describe, expect, it } from "vitest";
import { appliquerLesGestes, boutonDuNombre, calculerLaFiche, douteEnAttente, ficheVide, gesteLu, motsEntendus, phraseDeTousLesJours, ROOFING_REFERENTIAL as REF, sansPetitMot, type FicheDeChantier } from "../src/index.js";

/** Greg, 27 décembre 2026 : même liste à la voix et à l'écrit. À gauche, ce que la transcription a VRAIMENT écrit pendant les conversations enregistrées. */
const VRAIES: [string, string, string?][] = [
  ["Cimetre de bande porte solin.", "6 mètres de bandes porte-solin."],
  ["Si, maître de bande porte-solin.", "6 mètres de bandes porte-solin."],
  ["Non, il lui mettre de solin.", "Non, 8 mètres de solin."],
  ["La vautige dit par 200.", "Volige 18 par 200."],
  ["Et deux lucarnes marocains.", "Et deux Velux MK."],
  ["Et deux Velux M K zéro quatre.", "Et deux Velux MK04."],
  ["Et un trou de cheminée à refaire en zinc, je façonne.", "Et un tour de cheminée à refaire en zinc, je façonne."],
  ["C'est tout, sans modéliste.", "C'est tout, sors-moi la liste."],
  ["C'est à l'oignon.", "C'est à Lannion."],
  ["C'est à Lagnon", "C'est à Lannion"],
  ["C'est à l'agneau", "C'est à Lannion"],
  ["Une salle.", "Une seule.", "Combien de descentes ?"],
  ["Une salle. Alors?", "Une seule.", "Combien de descentes ?"],
  ["Vas-y, mets-les. D'accord.", "Vas-y, mets-les."],
  ["Alors le faîtage Ok.", "Alors le faîtage"],
  ["À vue de la gouttière, ça doit faire 14 mètres.", "La gouttière fait 14 mètres."],
  ["Mais moi aussi, un écran sous-toiture.", "Mets-moi aussi un écran sous-toiture."],
  ["4 vingts mètres carrés", "80 mètres carrés"],
  ["4 20 m²", "80 m²"],
];
const INTACTES = ["J'ai un toit en ardoise 32x22, 80 mètres carrés, à Paimpol", "Une salle de bain", "420 mètres de liteaux", "Dix mètres de plus", "Oui, vas-y", "D'accord.", "Oui, d'accord.", "C'est à Plouha", "Je suis maître d'œuvre", "Deux lucarnes à refaire", "4 vis"];

describe("les mots mal transcrits (vraies conversations du 27 décembre 2026)", () => {
  it.each(VRAIES)("%s → %s", (entendu, dit, question) => expect(motsEntendus(entendu, question)).toBe(dit));
  it.each(INTACTES)("intact : %s", (t) => expect(motsEntendus(t, "Combien de descentes ?")).toBe(t));
  it("le petit mot n'est pas redit, et seules les phrases de tous les jours se gardent", () => {
    expect(sansPetitMot("Ok, deux pans.")).toBe("Deux pans.");
    expect(phraseDeTousLesJours("La gouttière fait combien de mètres ?")).toBe(true);
    expect(phraseDeTousLesJours("Voilà ta liste.")).toBe(true);
    expect(phraseDeTousLesJours("« Rives à Noé » : je l'ajoute ?")).toBe(false);
    expect(phraseDeTousLesJours("Ton toit fait 80 ou 4 m² ?")).toBe(false);
  });
});

describe("un nombre qui ne tient pas avec le chantier se fait confirmer", () => {
  const calculer = (f: FicheDeChantier) => calculerLaFiche(REF, f, { demanderLaCommune: true });
  const tour = (f: FicheDeChantier, dit: string, gestes: object[]) => appliquerLesGestes(REF, f, gestes.map((g) => gesteLu(g)!), { dit, calculer, phrase: dit });
  const toit = (m2: string, long = "12") => tour(ficheVide("roofing"), `ardoise 32x22 ${m2} mètres carrés, ${long} mètres de gouttière zinc demi-ronde de 25`, [
    { g: "ajoute", article: "Couverture ardoise 32×22", quantite: m2, unite: "m²" },
    { g: "ajoute", article: "Gouttière zinc demi-ronde dév. 25", quantite: long, unite: "m" },
  ]);
  it("« 4 m² » et 12 m de gouttière (« quatre-vingts » dit) : 80 ou 4 ?, et rien n'est calculé avant", () => {
    const r = toit("4");
    expect(r.doute?.question).toBe("Ton toit fait 80 ou 4 m² ?");
    expect(r.doute?.boutons.map((b) => b.label)).toEqual(["80 m²", "4 m²"]);
    expect(r.fiche.lecture.lignes[0]!.quantite).toBeNull();
    expect(boutonDuNombre(douteEnAttente(r.fiche)!.boutons, "quatre-vingts")?.label).toBe("80 m²");
    expect(boutonDuNombre(douteEnAttente(r.fiche)!.boutons, "oui oui")).toBeUndefined();
  });
  it("« 420 m² » : 80 ou 420 ?", () => expect(toit("420").doute?.question).toBe("Ton toit fait 80 ou 420 m² ?"));
  it("sans autre lecture possible : « c'est bien ça ? »", () => expect(toit("900").doute?.question).toBe("900 m² pour 12 m de long, c'est bien ça ?"));
  it("confirmé, il est pris et ne se redemande jamais", () => {
    const r = toit("4");
    const f = tour(r.fiche, "4 mètres carrés 4", [{ g: "change", id: r.fiche.lecture.lignes[0]!.ref, quantite: "4", unite: "m²" }]);
    expect(f.doute).toBeNull();
    expect(f.fiche.lecture.lignes[0]!.quantite).toBe("4");
  });
  it.each([["80", "12"], ["20", "10"], ["8", "4"], ["250", "12"], ["45", "20"]])("%s m² et %s m : rien à demander", (a, b) => expect(toit(a, b).doute).toBeNull());
});
