import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { entreesDuLexique, infoDuLexique, mentionsDuTexte, questionDuLexique, termesPerdus } from "../src/lexique/lexique.js";

/**
 * LE LEXIQUE COUVERTURE / ZINGUERIE (Greg, 12 décembre 2026) : les 32 cas de recette du dossier, rejoués par la résolution
 * du moteur (par poste). DÉCISION DE GREG (prime sur le dossier) : « confirmer » devient « applique » (appliqué avec un ⓘ,
 * sans bouton) dès qu'un indice est dans le poste ; « clarifier » reste une question courte à boutons.
 */
const cas = (JSON.parse(readFileSync(new URL("../../../referentiels/lexique/cas-recette.json", import.meta.url), "utf8")) as {
  cas: { id: string; texte: string; inclut: [string, string][]; exclut: string[] }[];
}).cas;
const statutMoteur = (s: string) => (s === "confirmer" ? "applique" : s);

describe("lexique couverture / zinguerie : les 32 cas de recette", () => {
  it("121 termes (crochet cosinus ajouté le 13 décembre 2026), 408 formes ; toutes validées par Greg", () => {
    const e = entreesDuLexique();
    expect(e).toHaveLength(121);
    expect(e.flatMap((x) => x.alias)).toHaveLength(408);
    expect(e.filter((x) => x.statut === "a_reviser")).toHaveLength(0);
  });

  it.each(cas.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const vu = new Set(mentionsDuTexte(c.texte).map((m) => `${m.id}:${m.statut}`));
    for (const [id, statut] of c.inclut) expect(vu, `${c.texte}`).toContain(`${id}:${statutMoteur(statut)}`);
    const ids = new Set(mentionsDuTexte(c.texte).map((m) => m.id));
    for (const id of c.exclut) expect(ids.has(id), `${c.texte} ne doit pas donner ${id}`).toBe(false);
  });

  it("jambon avec un indice : appliqué, ⓘ « jambon » = cuvette de descente ; sans indice : question courte à boutons", () => {
    const [m] = mentionsDuTexte("Deux jambons pour la descente zinc").filter((x) => x.id === "cuvette");
    expect(m!.statut).toBe("applique");
    expect(infoDuLexique(m!)).toBe("« jambon » = cuvette de descente");
    const [q] = mentionsDuTexte("Deux jambons.").filter((x) => x.id === "cuvette");
    expect(q!.statut).toBe("clarifier");
    const question = questionDuLexique(q!);
    expect(question.texte).toBe("Jambon : une cuvette de descente ?");
    expect(question.texte.split(/\s+/).length).toBeLessThanOrEqual(8);
    expect(question.boutons.map((b) => b.valeur)).toEqual(["oui", "non"]);
  });

  it("sandwich, porc : rien ; jambonneau reste un autre terme", () => {
    expect(mentionsDuTexte("Deux sandwichs au jambon pour les couvreurs.")).toEqual([]);
    expect(mentionsDuTexte("Jambon de porc à la cantine.").some((m) => m.id === "cuvette")).toBe(false);
    expect(mentionsDuTexte("Deux jambonneaux pour la descente zinc.").some((m) => m.id === "jambonneau")).toBe(true);
    expect(mentionsDuTexte("Deux jambonneaux pour la descente zinc.").some((m) => m.id === "cuvette")).toBe(false);
  });

  it("la remise au propre ne remplace jamais un terme du lexique : jambon devenu dauphin = perdu", () => {
    const brut = "une descente zinc de 3 m avec un jambon";
    expect(termesPerdus(brut, "1 descente zinc 3 m avec jambon")).toEqual([]);
    expect(termesPerdus(brut, "1 descente zinc 3 m avec cuvette")).toEqual([]);
    expect(termesPerdus(brut, "1 descente zinc 3 m avec dauphin")).toEqual(["cuvette"]);
  });
});
