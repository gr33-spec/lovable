import { describe, expect, it } from "vitest";
import { lectureRecaleeSurLesLignes, type LectureDevis, type LectureLigne } from "../src/index.js";

/**
 * D015 (Greg, 12 décembre 2026) : le vrai modèle saute l'en-tête « Chantier: 51100 Reims » (ce n'est pas un article) et
 * rend 11 lignes pour 12 envoyées. Avant, la lecture était jetée en silence. Elle se recale maintenant sur les lignes
 * envoyées : l'en-tête sauté est hors quantitatif, une ligne sautée avec une quantité reste telle qu'écrite.
 */
const envoi = [
  { designation: "Chantier: 51100 Reims", quantity: null, unit: null },
  { designation: "Gouttière PVC de 25 sable", quantity: "12", unit: "ml" },
  { designation: "Chatières de ventilation", quantity: "10", unit: "u" },
  { designation: "Référence du devis JEU-FC-roofing-8e34", quantity: null, unit: null },
];
const ligne = (ref: string, designation: string): LectureLigne => ({ ref, designation, quantite: null, unite: null, role: "fourniture", fournitures: [] });
const lecture = (lignes: LectureLigne[]): LectureDevis => ({ metier: null, lots: [], fiche: { donnees: [] }, bref: [], questions: [], lignes, contexte: null, notes: [] });

describe("la lecture recalée sur les lignes envoyées", () => {
  it("même nombre : la lecture telle quelle", () => {
    const l = lecture(envoi.map((e, i) => ligne(String(i + 1), e.designation)));
    expect(lectureRecaleeSurLesLignes(l, envoi)).toBe(l);
  });

  it("l'en-tête sauté, les repères gardés (2, 3, 4) : l'en-tête est hors quantitatif, rien d'autre ne bouge", () => {
    const r = lectureRecaleeSurLesLignes(lecture([ligne("2", "Gouttière PVC de 25 sable"), ligne("3", "Chatières de ventilation"), ligne("4", "Référence du devis JEU-FC-roofing-8e34")]), envoi)!;
    expect(r.lignes.map((l) => [l.ref, l.role])).toEqual([["1", "hors_quantitatif"], ["2", "fourniture"], ["3", "fourniture"], ["4", "fourniture"]]);
    expect(r.lignes[0]!.fournitures).toEqual([]);
  });

  it("l'en-tête sauté, le modèle a renuméroté (1, 2, 3) : chaque ligne retrouve la sienne par ses mots", () => {
    const r = lectureRecaleeSurLesLignes(lecture([ligne("1", "Gouttière PVC 25 sable"), ligne("2", "Chatières de ventilation"), ligne("3", "Référence du devis")]), envoi)!;
    expect(r.lignes.map((l) => l.designation)).toEqual(["Chantier: 51100 Reims", "Gouttière PVC 25 sable", "Chatières de ventilation", "Référence du devis"]);
    expect(r.lignes[0]!.role).toBe("hors_quantitatif");
  });

  it("une ligne sautée qui a une quantité reste dans la liste telle qu'écrite (rien ne disparaît)", () => {
    const r = lectureRecaleeSurLesLignes(lecture([ligne("1", "Chantier: 51100 Reims"), ligne("2", "Gouttière PVC de 25 sable"), ligne("4", "Référence du devis JEU-FC-roofing-8e34")]), envoi)!;
    expect(r.lignes[2]!.role).toBe("fourniture");
    expect(r.lignes[2]!.fournitures[0]).toMatchObject({ nom: "Chatières de ventilation", quantite: "10", unite: "u" });
  });

  it("une fourniture sautée SANS quantité reste « à préciser » ; seul un en-tête est hors quantitatif (Greg, 13 décembre 2026)", () => {
    const envoi2 = [...envoi, { designation: "Closoir ventilé", quantity: null, unit: null }];
    const r = lectureRecaleeSurLesLignes(lecture([ligne("2", "Gouttière PVC de 25 sable"), ligne("3", "Chatières de ventilation")]), envoi2)!;
    expect(r.lignes.map((l) => [l.designation, l.role])).toEqual([["Chantier: 51100 Reims", "hors_quantitatif"], ["Gouttière PVC de 25 sable", "fourniture"], ["Chatières de ventilation", "fourniture"], ["Référence du devis JEU-FC-roofing-8e34", "hors_quantitatif"], ["Closoir ventilé", "fourniture"]]);
    expect(r.lignes[4]!.fournitures[0]).toMatchObject({ nom: "Closoir ventilé", quantite: null });
  });

  it("une lecture qui ne correspond pas aux lignes envoyées ne se recale pas (null : réessai, puis message)", () => {
    expect(lectureRecaleeSurLesLignes(lecture([ligne("1", "Ardoises naturelles 32x22"), ligne("2", "Crochets inox")]), envoi)).toBeNull();
    expect(lectureRecaleeSurLesLignes(lecture([]), envoi)).toBeNull();
    expect(lectureRecaleeSurLesLignes(lecture(Array.from({ length: 5 }, (_, i) => ligne(String(i + 1), "x"))), envoi)).toBeNull();
  });
});
