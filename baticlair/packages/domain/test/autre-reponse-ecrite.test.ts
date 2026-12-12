import { describe, expect, it } from "vitest";
import { EGOUT_COMPRIS_OUI, readQuote } from "./support/read-quote.js";

/**
 * Retour du fondateur (2026-10-10, écran des questions) : « Je dois pouvoir choisir autre chose que HP10, il existe énormément
 * de variétés de tuiles ! Quand l'application ne sait pas, elle demande et laisse de quoi écrire. » Un modèle écrit sous
 * « Autre » n'est pas au référentiel : la question se ferme, la ligne porte le nom écrit, orange « Quantité à préciser » (le
 * nombre de pièces dépend du modèle) ; « C'est bon » la laisse au fournisseur. Jamais deux lignes pour la même surface.
 */
const TOITURE = [{ ref: "1", designation: "Couverture en tuiles mécaniques terre cuite", quantity: "120", unit: "m²" }];
const read = (answers: Record<string, unknown>) => readQuote(TOITURE, answers as never, [], undefined, { acceptDraft: true });

// RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « produit inconnu de la table → valeur moyenne de sa famille, avec ⓘ ») : avant,
// un modèle écrit sous « Autre » sortait orange « Quantité à préciser », sans quantité ; maintenant la ligne porte le nom écrit
// et se calcule avec la valeur moyenne des tuiles de la table, dite sous l'article.
describe("« Autre » : un modèle écrit par l'artisan", () => {
  it("la question des tuiles se ferme ; une seule ligne, au nom écrit, calculée avec la valeur moyenne (ⓘ)", () => {
    const p = read({ "product:tuile": "Tuile Romane Canal Monier" });
    expect(p.questions.filter((q) => q.question?.key === "product:tuile")).toEqual([]);
    expect(p.toQuote).toEqual([]);
    const tuiles = p.toBuy.filter((b) => b.lineIds.includes("1") && /tuile/i.test(b.label));
    expect(tuiles.map((b) => b.label)).toEqual(["Tuile Romane Canal Monier"]);
    expect(tuiles[0]!.quantity).toMatch(/pièces$/);
    expect(tuiles[0]!.hypotheses?.[0]).toBe("Valeur moyenne, modèle non reconnu ; Moyenne des fiches (de 10,8 à 12,2 au m²). Ajuste selon ton pureau.");
  });

  it("un modèle du référentiel choisi au bouton se calcule comme avant", () => {
    const p = read({ "product:tuile": "edilians-hp10-huguenot" });
    expect(p.toBuy.some((b) => /HP10/.test(b.label) && b.quantity)).toBe(true);
    expect(p.questions.filter((q) => q.key.startsWith("a-preciser:"))).toEqual([]);
  });

  it("aucun modèle (question close sans réponse) : une seule ligne pour la surface, jamais deux", () => {
    const p = read({ "product:tuile": null });
    expect(p.toBuy.filter((b) => b.lineIds.includes("1") && /^Tuiles/.test(b.label))).toHaveLength(1);
    expect(p.toQuote.filter((q) => q.lineIds.includes("1"))).toHaveLength(0);
  });
});

/**
 * Même retour, vu sur la capture de l'écran des questions : « Quelle ardoise : Espagne 1er choix, ou NF ? » n'avait que deux
 * boutons. Une qualité ou une teinte qui se NOMME (ardoise, aspect du zinc, teinte) a aussi « Autre » : ce qui s'écrit passe
 * tel quel dans la désignation (le comptoir le lit), sans rien changer aux quantités.
 */
describe("« Autre » : une qualité écrite par l'artisan (ardoise, zinc, teinte)", () => {
  const ARDOISES = [{ ref: "1", designation: "Couverture en ardoises naturelles 32×22 au crochet", quantity: "48", unit: "m²" }];
  // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande ; ici répondu « Oui » (rien n'est ajouté).
  const readSlate = (answers: Record<string, unknown>) => readQuote(ARDOISES, { ...EGOUT_COMPRIS_OUI, ...answers } as never, [], {}, { acceptDraft: true });

  it("la question de la qualité est marquée « nommée » (la case « Autre » s'ouvre en texte)", () => {
    const q = readSlate({}).questions.find((d) => d.question?.key === "param:qualite_ardoise");
    expect(q?.question?.named).toBe(true);
  });

  it("« Ardoise d'Angers » écrite : la question se ferme, la désignation la porte, la quantité ne bouge pas", () => {
    const written = readSlate({ "param:qualite_ardoise": "Ardoise d'Angers" });
    const chosen = readSlate({ "param:qualite_ardoise": { value: "1", unit: "u" } });
    expect(written.questions.filter((d) => d.question?.key === "param:qualite_ardoise")).toEqual([]);
    const slate = (p: typeof written) => p.toBuy.find((b) => /^Ardoises naturelles/.test(b.label));
    expect(slate(written)?.label).toMatch(/Ardoise d'Angers 32×22/);
    expect(slate(written)?.quantity).toBe(slate(chosen)?.quantity);
  });
});
