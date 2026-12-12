import { describe, expect, it } from "vitest";
import { nouveauTour, reponseConforme } from "../src/cerveau/cerveau.js";
import { ROOFING_REFERENTIAL, calculerLaFiche, dicteeAuPropre, ficheDeLaDictee, sansBruitsDeDictee, validerModifications, vueDeLaFiche } from "../src/index.js";

/**
 * V3, LA VRAIE DICTÉE DE GREG SUR IPHONE (11 décembre 2026, nuit), fautes et répétition comprises : « du coup » donnait la
 * question « Tu as dit « coup » : c'est corps, coude, couv ou croupe ? », « un demi » (pour « un devis ») et la commune redite
 * devenaient des mots de la gouttière, et « pente à 30 % » se lisait 30°. Le chemin sans IA (le code seul) s'en sort sans
 * rien demander ; ce qui manque se demande après l'envoi, avec des boutons.
 */
const V3 =
  "Dis-moi donc j'ai une toiture là qui fait 54 m2 avec une pente à 30 % en ardoise fibrociment et du coup j'aimerais que tu me fasses un demi pour ça j'ai également 12 m linéaires de gouttière et Donc c'est sur la commune de Paimpol Et sur la commune de Paimpol";
const ref = ROOFING_REFERENTIAL;

describe("V3 : la vraie dictée de Greg, sans rien demander mot par mot", () => {
  it("aucune question mot par mot avant l'envoi (« du coup » n'est jamais « coude » ni « croupe »)", () => {
    const p = dicteeAuPropre(ref, V3);
    expect(p.doutes).toEqual([]);
    expect(p.texte).toMatch(/du coup/);
    expect(p.texte).toMatch(/12 ml de gouttière/);
  });

  it("les mots parlés et la demande de devis sortent (« un demi » compris)", () => {
    const t = sansBruitsDeDictee(V3);
    expect(t).not.toMatch(/dis-moi|du coup|un demi|j'aimerais/i);
    expect(t).toMatch(/toiture de 54 m2/);
  });

  it("deux lignes, la pente en % convertie (30 % = 16,7°), Paimpol une seule fois, en commune", () => {
    const f = ficheDeLaDictee(ref, V3);
    expect(f.donnees["param:pente"]).toEqual({ value: "16.7", unit: "°" });
    expect(f.donnees["chantier:commune"]).toBe("Paimpol (22500)");
    expect(f.lecture.lignes.map((l) => [l.designation, l.quantite, l.unite])).toEqual([
      ["Toiture en ardoise fibrociment", "54", "m²"],
      ["Gouttière", "12", "ml"],
    ]);
  });

  it("ce qui manque se demande après, et chaque question a ses boutons", () => {
    const e = calculerLaFiche(ref, ficheDeLaDictee(ref, V3), { demanderLaCommune: true });
    const textes = e.purchase.questions.map((q) => q.text).join(" | ");
    expect(textes).not.toMatch(/Tu as dit|Surface du toit|pente|commune|coup/i);
    for (const q of e.purchase.questions) expect(q.question?.options?.length ?? 0, q.text).toBeGreaterThan(1);
  });

  it("par l'IA aussi : une pente donnée en % est convertie, jamais prise pour des degrés", () => {
    const f = ficheDeLaDictee(ref, V3);
    const vue = vueDeLaFiche(ref, f);
    const a = validerModifications(ref, vue, [{ type: "donnee", cle: "param:pente", valeur: "30 %", unite: null }]);
    const b = validerModifications(ref, vue, [{ type: "donnee", cle: "param:pente", valeur: "30", unite: "%" }]);
    expect(a.valides[0]).toMatchObject({ valeur: "16.7" });
    expect(b.valides[0]).toMatchObject({ valeur: "16.7" });
  });

  it("banc vraie IA V3 : « Il me manque quelques infos pour ta commande, comme le format… » part en entier, jamais « 16,7°., comme »", () => {
    const fiche = ficheDeLaDictee(ref, V3);
    const tour = nouveauTour(fiche, V3);
    const purchase = calculerLaFiche(ref, fiche).purchase;
    const r = reponseConforme("J'ai noté ta pente de 30 % : elle fait environ 16,7°. Il me manque quelques infos pour ta commande, comme le format et la teinte de l'ardoise ou le profil de la gouttière.", tour, purchase, V3);
    expect(r, r).not.toMatch(/\.,|, comme le format/);
    expect(r, r).toMatch(/16,7°\.$/);
  });
});
