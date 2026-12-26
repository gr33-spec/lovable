import { describe, expect, it } from "vitest";
import { readQuote } from "./support/read-quote.js";

/**
 * UN SEUL ÉCRAN : LA LISTE DES FOURNITURES (retour du fondateur, 2026-10-04, « un enfant de 10 ans s'en sort »).
 * Chaque ligne a sa couleur : vert = sûr ; orange = à vérifier, un tap ouvre SA question ; gris = à préciser avec le
 * fournisseur. Groupes : ouvrage principal, points singuliers, évacuation, autres, consommables.
 */
const TEST = [
  { ref: "1", designation: "Couverture zinc à joint debout prépatiné gris quartz 0,65 mm, monopente, rampant 7 m, largeur 13 m", quantity: "91", unit: "m²" },
  { ref: "2", designation: "Voligeage en sapin traité 18×200 mm", quantity: "91", unit: "m²" },
  { ref: "3", designation: "Bande zinc d'égout", quantity: "13", unit: "ml" },
  { ref: "4", designation: "Gouttière zinc demi-ronde", quantity: "13", unit: "ml" },
  { ref: "5", designation: "Jouées de lucarnes", quantity: "2", unit: "u" },
];
const u = (value: string, unit = "u") => ({ value, unit });
const TOUT = {
  "param:faconnage": u("1"),
  "param:nb_descentes": u("2"),
  "param:developpe": u("330", "mm"),
  "param:developpe_gouttiere": u("33", "cm"),
  "param:fixation_crochet": u("2"),
  "param:diametre_descente": u("80", "mm"),
};
type V = ReturnType<typeof readQuote>;
const rows = (v: V) => v.screen.groups.flatMap((g) => g.rows);
const label = (v: V, r: ReturnType<typeof rows>[number]) =>
  r.itemKey ? v.toBuy.find((b) => b.key === r.itemKey)!.label : r.quoteKey ? v.toQuote.find((q) => q.key === r.quoteKey)!.label : r.pending!.label;

describe("la liste des fournitures, une couleur par ligne", () => {
  it("groupes dans l'ordre : ouvrage principal, points singuliers, évacuation, autres (consommables : seulement s'ils sont écrits)", () => {
    const v = readQuote(TEST);
    // §51.5 : un seul écran de fournitures, dans l'ordre du devis.
    expect(v.screen.groups.map((g) => g.kind)).toEqual(["autres"]);
    expect(v.screen.groups[0]).toMatchObject({ label: "Fournitures" });
  });

  it("à l'ouverture : chaque question est une ligne orange de son ouvrage, avec sa décision ; le compte en haut", () => {
    const v = readQuote(TEST);
    const check = rows(v).filter((r) => r.status === "check");
    // Règle du comptoir (§47.8) : la gouttière sans développé, les naissances sans nombre ne se chiffrent pas. RÈGLE NUMÉRO
    // UN : pas de crochets de gouttière (non écrits), donc pas de question sur leur pose.
    // §49.2.5 : chaque ligne écrite qui attend une réponse sort quand même, orange « Info manquante » : telle qu'écrite
    // quand rien ne se calcule sans la réponse (le façonnage), sinon calculée avec un « ? » (le développé).
    expect(check.map((r) => [label(v, r), r.decisionKey])).toEqual([
      ["Couverture zinc à joint debout gris", "engine:param:faconnage@couverture-zinc-joint-debout"],
      ["Bande zinc d'égout", "engine:param:faconnage@pieces-pliees"],
      ["Gouttière zinc demi-ronde", "engine:param:developpe_gouttiere"],
      ["Naissances", "engine:param:nb_descentes"],
    ]);
    // Chaque ligne orange ouvre une vraie question de l'écran.
    for (const r of check) expect(v.questions.map((d) => d.key)).toContain(r.decisionKey);
    expect(v.screen).toMatchObject({ total: rows(v).length, toCheck: 4 });
  });

  it("une réponse fait passer ses lignes au vert ; la question suivante d'un ouvrage (le développé) vient après", () => {
    // Je façonne, 13 ml : des feuilles 2 × 1 m estimées d'après le développé (§48.6), qui vient alors.
    const apres = readQuote(TEST, { "param:faconnage": u("1") });
    // Règle changée (Greg, 22 novembre 2026) : une ligne écrite en mètres (13 ml) dont l'article se compte en pièces (les
    // feuilles) et qui attend une réponse (le développé) n'affiche plus sa mesure comme quantité : elle reste orange avec la
    // question du développé (avant : elle sortait de l'orange dès le façonnage répondu).
    // Greg, 26 décembre 2026 : le développé vient de la base (33 cm) : la bande n'attend plus rien.
    expect(rows(apres).filter((r) => r.status === "check").map((r) => [label(apres, r), r.decisionKey])).toEqual([
      ["Gouttière zinc demi-ronde", "engine:param:developpe_gouttiere"],
      ["Naissances", "engine:param:nb_descentes"],
    ]);
    expect(apres.questions.map((d) => d.key)).not.toContain("engine:param:developpe");
    const tout = readQuote(TEST, TOUT);
    expect(rows(tout).filter((r) => r.status === "check").map((r) => label(tout, r))).toEqual([]);
    expect(rows(tout).filter((r) => r.status === "ok").map((r) => label(tout, r))).toContain("Bobine Quartz-Zinc 0,65 mm, largeur 500 mm");
  });

  it("gris : à préciser avec le fournisseur, la ligne part telle quelle ; aucun consommable ajouté d'office (règle numéro un)", () => {
    const tout = readQuote(TEST, TOUT);
    const sansDoute = readQuote(TEST.slice(0, 4).concat([{ ref: "5", designation: "Chatière de ventilation", quantity: "4", unit: "u" }]), {});
    expect(rows(sansDoute).every((r) => r.status !== "supplier" || r.quoteKey)).toBe(true);
    expect(tout.screen.groups.map((g) => g.kind)).not.toContain("consommables");
    expect(rows(tout).map((r) => label(tout, r))).not.toContain("Pointes annelées 2,5 × 28 mm pour pattes de joint debout");
  });
});
