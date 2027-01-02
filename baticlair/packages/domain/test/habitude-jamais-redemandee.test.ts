import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee, ROOFING_REFERENTIAL as ref } from "../src/index.js";

/**
 * HABITUDE APPLIQUÉE, JAMAIS REDEMANDÉE (Greg, 6 décembre 2026, iPhone : « Taille des crochets : 9 cm, comme d'habitude »,
 * puis « Tes crochets d'ardoise font quelle taille ? », et 11 cm retenu). Un choix de l'artisan (`demandee`) dont l'entreprise
 * a une habitude n'est jamais une question : l'habitude vaut réponse et le calcul la prend.
 */
describe("une habitude de l'entreprise n'est jamais redemandée", () => {
  it("crochets de 9 cm par habitude : pas de question sur la taille, et le calcul prend 9 cm", () => {
    const fiche = ficheDeLaDictee(ref, "60 m² d'ardoise 32x22 espagne 1er choix");
    const avant = calculerLaFiche(ref, fiche, { demanderLaCommune: true }).purchase.questions.map((q) => q.question?.key ?? q.key);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la taille des crochets ne se demande plus jamais (tirée du DTU) ; l'habitude
    // reste ce que le calcul prend.
    expect(avant.some((k) => /param:longueur_crochet/.test(k))).toBe(false);
    const e = calculerLaFiche(ref, fiche, { demanderLaCommune: true, preferences: { params: { longueur_crochet: "9" } } });
    const cles = e.purchase.questions.map((q) => q.question?.key ?? q.key);
    expect(cles.filter((k) => /param:longueur_crochet/.test(k))).toEqual([]);
    const repondue = { ...fiche, donnees: { ...fiche.donnees, "param:egout_compris": { value: "1", unit: "u" }, "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" }, "param:longueur_rampant": { value: "5.5", unit: "m" }, "suggestions:choisies": "aucune" } };
    const fin = calculerLaFiche(ref, repondue, { demanderLaCommune: true, preferences: { params: { longueur_crochet: "9" } } });
    const crochets = fin.purchase.toBuy.find((b) => /^Crochets d'ardoise/.test(b.label));
    expect(crochets?.label ?? "").toMatch(/9 cm/);
  });
});
