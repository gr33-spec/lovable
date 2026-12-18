import { describe, expect, it } from "vitest";
import { D2026_020_LECTURE, ecranDeLecture, ROOFING_REFERENTIAL, SUGGESTIONS_AUCUNE, SUGGESTIONS_KEY, SUGGESTIONS_TEXTE, suggestionsDuPlan, type EngineAnswer } from "../src/index.js";

/**
 * ÉTAPE « SUGGESTIONS » (Greg, 17 novembre 2026, points 13 à 17 ; règle changée : §49.1 points 3 et 5).
 * « Après la lecture et avant les questions de précision, une seule étape dans la discussion : « Suggestions. Coche ce
 * qu'il te faut, on l'ajoute à ta liste. » […] Ce qui est coché s'ajoute, le reste est ignoré, sans autre question. »
 * « Les suggestions viennent des règles de la fiche métier, pas de l'IA […]. Cinq au plus […]. Aucune suggestion = pas
 * d'étape. » « N'ajoute jamais un article que je n'ai pas dit. […] Les angles et les talons de gouttière sont des lignes
 * à part, proposées seulement dans les suggestions. »
 * Le devis : le chantier ardoise et zinguerie de Greg (D-2026-020, lecture réelle enregistrée) ; sa gouttière Havraise
 * a ses crochets écrits, pas ses naissances.
 */
// Le rampant répondu « Jusqu'à 5,5 m » (Greg, 8 décembre 2026 : jamais supposé).
const ecran = (answers: Record<string, EngineAnswer> = {}) => ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: D2026_020_LECTURE, answers: { "param:longueur_rampant": { value: "5.5", unit: "m" }, ...answers }, preferences: {} });
const cles = (e: ReturnType<typeof ecran>) => e.purchase.questions.map((d) => d.question?.key ?? d.key);
const noms = (e: ReturnType<typeof ecran>) => e.purchase.toBuy.map((b) => b.label);

describe("l'étape « Suggestions » : des cases à cocher tirées de la fiche, avant les questions", () => {
  it("à l'ouverture : naissances, talons, angles, puis les consommables (silicone, vis) ; jamais les crochets déjà écrits ; sans limite de nombre (skill du fondateur, 18/11/2026 ; avant : cinq au plus, les pattes n'étaient pas proposées) ; rien n'est ajouté", () => {
    const e = ecran();
    expect(e.suggestions.map((o) => o.label)).toEqual([
      // « Pointes pour liteaux » : Greg, 22 novembre 2026 : seulement s'il y a des liteaux dans la liste (avant : sur toute
      // couverture). D-2026-020 n'écrit aucune ligne de liteaux : pas de case.
      // Règle changée (Greg, 22 novembre 2026) : rangées par catégorie, Couverture, Zinguerie, Fixations, Ventilation…
      // (avant : l'ordre de la fiche). Couverture (réponse B de Greg, 5 décembre 2026 : l'écran que le devis ne dit pas ;
      // son faîtage zinc écrit, pas de case « faîtières ») :
      "Liteaux",
      "Contre-liteaux (sous l'écran)",
      "Écran sous-toiture",
      // Zinguerie :
      "Naissances (une par descente)",
      "Talons (fonds) de gouttière, 2 par tronçon",
      "Angles de gouttière (si tu ne les fabriques pas)",
      "Colliers de descente", // case quand la descente est au devis (Greg, 5 décembre 2026 : D46-r16)
      "Dauphins (pied de descente)", // skill du fondateur : dauphin en Suggestion (le devis n'en dit rien)
      "Cuvettes (jambons) en tête de descente", // Greg, 12 décembre 2026 : le jambon, en case quand il n'est pas dit
      "Cartouches de silicone zinc",
      // Fixations (A-INTEGRER §3, 22 novembre 2026 : les clous d'ardoise en case) :
      "Clous d'ardoise (égout, rives, faîtage)",
      "Vis inox 4 × 40",
      "Pattes de fixation pour bande zinc",
      // Ventilation (Greg, 21 novembre 2026, soir : sur toute couverture écrite avec sa surface et sans sortie de toit) :
      "Sortie de ventilation (VMC, extraction d'air)",
    ]);
    expect(e.suggestions.map((o) => o.categorie)).toEqual(["Couverture", "Couverture", "Couverture", "Zinguerie", "Zinguerie", "Zinguerie", "Zinguerie", "Zinguerie", "Zinguerie", "Zinguerie", "Fixations", "Fixations", "Fixations", "Ventilation"]);
    // Le silicone de deux pièces (la rive, le porte-solin) : une seule case, qui vaut pour les deux.
    expect(e.suggestions.map((o) => o.key)).toEqual(["couverture-ardoises-crochet/liteau", "couverture-ardoises-crochet/contre_liteau", "couverture-ardoises-crochet/ecran", "gouttiere/naissance", "gouttiere/talon", "gouttiere/angle", "descente/collier", "descente/dauphin", "descente/cuvette", "bandes-zinc/mastic+bande-porte-solin/mastic", "couverture-ardoises-crochet/clou", "bandes-zinc/vis", "faitage-zinc/patte", "couverture-ardoises-crochet/sortie_ventilation"]);
    expect(SUGGESTIONS_TEXTE).toBe("Suggestions. Coche ce qu'il te faut, on l'ajoute à ta liste.");
    expect(noms(e).join(" | ")).not.toMatch(/naissance|talon|angle|silicone|vis inox|pattes/i);
    // L'étape n'est pas une question de précision : elle ne s'y mêle pas ; et plus de question oui / non sur les consommables.
    expect(cles(e)).not.toContain(SUGGESTIONS_KEY);
    expect(cles(e).join(" ")).not.toMatch(/consommables/);
  });

  it("consommables (Greg, 18 novembre 2026) : jamais d'office, jamais de question ; cochés, ils entrent dans la liste ; les autres n'existent pas", () => {
    const rien = ecran({ [SUGGESTIONS_KEY]: SUGGESTIONS_AUCUNE, "param:faconnage@pieces-pliees": { value: "1", unit: "u" } });
    expect(noms(rien).join(" | ")).not.toMatch(/silicone|vis inox|pattes|étain|décapant/i);
    expect(cles(rien).join(" ")).not.toMatch(/consommables/);
    const coche = ecran({ [SUGGESTIONS_KEY]: "bandes-zinc/mastic+bande-porte-solin/mastic", "param:faconnage@pieces-pliees": { value: "1", unit: "u" } });
    const silicone = coche.purchase.toBuy.filter((b) => /silicone/i.test(b.label));
    // Une seule ligne, le total des deux pièces (une ligne par article identique).
    expect(silicone.map((b) => [b.label, b.quantity])).toEqual([["Cartouches de silicone zinc", "2 cartouches"]]);
    expect(noms(coche).join(" | ")).not.toMatch(/vis inox|pattes|étain|décapant/i);
  });

  it("rien de coché : aucun article ajouté, aucune question sur eux ; les questions de précision arrivent", () => {
    const e = ecran({ [SUGGESTIONS_KEY]: SUGGESTIONS_AUCUNE });
    expect(e.suggestions).toEqual([]);
    expect(cles(e).length).toBeGreaterThan(0);
    expect(cles(e).join(" ")).not.toMatch(/nb_angles/);
    expect(noms(e).join(" | ")).not.toMatch(/naissance|talon|angle/i);
  });

  it("naissances et angles cochés : ils entrent dans la liste comme des articles écrits ; les talons, non cochés, n'existent pas", () => {
    const choix = { [SUGGESTIONS_KEY]: "gouttiere/naissance,gouttiere/angle" };
    const e = ecran(choix);
    expect(e.suggestions).toEqual([]);
    expect(noms(e).join(" | ")).toMatch(/Naissances/);
    expect(noms(e).join(" | ")).not.toMatch(/talon/i);
    // Point 16 : ce que le calcul d'un article coché demande se pose tout de suite, avec les premières questions.
    expect(cles(e)).toContain("param:nb_angles");
    // Point 16 : la question des angles ne se pose que parce qu'ils sont cochés ; répondue, la ligne est comptée.
    const apres = ecran({ ...choix, "param:nb_angles": { value: "2", unit: "u" }, "param:nb_descentes": { value: "1", unit: "u" }, "param:developpe_gouttiere": { value: "25", unit: "cm" } });
    const angles = apres.purchase.toBuy.find((b) => /^Angles de gouttière/.test(b.label));
    expect(angles?.quantity).toMatch(/^2\b/);
  });

  it("un devis d'ardoises seules : la sortie de ventilation (Greg, 21 novembre 2026), pas les pointes de liteaux sans liteaux écrits (Greg, 22 novembre 2026) ; un devis sans oubli probable n'a pas d'étape", () => {
    const ardoisesSeules = { ...D2026_020_LECTURE, lignes: D2026_020_LECTURE.lignes.filter((l) => /ardoise/i.test(l.designation)), questions: [] };
    const e = ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: ardoisesSeules, answers: {}, preferences: {} });
    // Greg, 22 novembre 2026 : seulement s'il y a des liteaux dans la liste (avant : sur toute couverture).
    expect(suggestionsDuPlan(ROOFING_REFERENTIAL, e.plan)).toEqual([
      { key: "couverture-ardoises-crochet/liteau", label: "Liteaux", categorie: "Couverture" },
      { key: "couverture-ardoises-crochet/contre_liteau", label: "Contre-liteaux (sous l'écran)", categorie: "Couverture" },
      { key: "couverture-ardoises-crochet/ecran", label: "Écran sous-toiture", categorie: "Couverture" },
      { key: "couverture-ardoises-crochet/faitiere", label: "Faîtage en faîtières", categorie: "Couverture" },
      { key: "couverture-ardoises-crochet/clou", label: "Clous d'ardoise (égout, rives, faîtage)", categorie: "Fixations" },
      { key: "couverture-ardoises-crochet/sortie_ventilation", label: "Sortie de ventilation (VMC, extraction d'air)", categorie: "Ventilation" },
    ]);
    const rien = ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture: { ...ardoisesSeules, lignes: [] }, answers: {}, preferences: {} });
    expect(rien.suggestions).toEqual([]);
  });

  it("toute suggestion de la fiche couverture a ses mots, et ne dit jamais un article ajouté d'office dans la lecture", () => {
    const slots = ROOFING_REFERENTIAL.workItems.flatMap((w) => w.slots.filter((s) => s.suggested).map((s) => `${w.id}/${s.key} : ${s.suggested!.label}`));
    // Greg, 21 novembre 2026 (soir) : chaque couverture porte aussi sa sortie de ventilation (comparées hors de cette liste).
    const ventilation = slots.filter((x) => x.endsWith("/sortie_ventilation : Sortie de ventilation (VMC, extraction d'air)"));
    expect(ventilation.map((x) => x.split("/")[0]).sort()).toEqual(["couverture-ardoises-crochet", "couverture-ardoises-fibres-ciment", "couverture-bac-acier", "couverture-tuiles-canal", "couverture-tuiles-emboitement", "couverture-zinc-joint-debout", "couverture-zinc-tasseaux"]);
    expect(slots.filter((x) => !ventilation.includes(x))).toEqual([
      // Adhésif d'écran (Greg, 14 décembre 2026 ; fiches Edilians ADHEO COVEO et Ubbink 820315) : seulement avec un écran.
      "couverture-tuiles-emboitement/adhesif_ecran : Adhésif pour l'écran sous-toiture",
      // Pointes de liteaux (skill du fondateur ; une par croisement liteau / chevron, recherche fixations du 20/11/2026).
      "couverture-tuiles-emboitement/pointe : Pointes pour liteaux",
      // Rives (skill du fondateur : « rive absente du devis : d'abord en Suggestion »).
      "couverture-tuiles-emboitement/fixation : Fixation des tuiles (crochets)",
    "couverture-tuiles-emboitement/chatiere : Chatières (ventilation de la toiture)",
    "couverture-tuiles-emboitement/rive : Tuiles de rive",
      "couverture-tuiles-canal/rive : Bardelis (tuiles de rive)",
      "couverture-ardoises-crochet/crochet : Crochets d'ardoise (un par ardoise)",
      "couverture-ardoises-crochet/liteau : Liteaux",
      "couverture-ardoises-crochet/contre_liteau : Contre-liteaux (sous l'écran)",
      "couverture-ardoises-crochet/ecran : Écran sous-toiture",
      "couverture-ardoises-crochet/adhesif_ecran : Adhésif pour l'écran sous-toiture",
      "couverture-ardoises-crochet/faitiere : Faîtage en faîtières",
      "couverture-ardoises-crochet/pointe : Pointes pour liteaux",
      "couverture-ardoises-crochet/clou : Clous d'ardoise (égout, rives, faîtage)",
      // RÈGLE CHANGÉE (Greg, 13 décembre 2026 : « rien de ce que l'artisan n'a pas dit n'entre dans la liste ») : les clous et
      // les crochets de l'ardoise fibres-ciment reviennent en case, déjà calculés (le 12 décembre : d'office).
      "couverture-ardoises-fibres-ciment/clou : Clous inox (2 par ardoise)",
      "couverture-ardoises-fibres-ciment/antivent : Crochets (1 par ardoise)",
      "couverture-ardoises-fibres-ciment/adhesif_ecran : Adhésif pour l'écran sous-toiture",
      // Velux (skill du fondateur, 18/11/2026 ; BFX : tarif Velux France 2024) : un par fenêtre, à sa taille.
      "fenetre-de-toit/isolation : Kits d'isolation de fenêtre de toit (type BDX)",
      "fenetre-de-toit/pare_vapeur : Pare-vapeur de fenêtre de toit (type BBX)",
      "fenetre-de-toit/collerette : Collerettes d'écran de fenêtre de toit (type BFX)",
      "fenetre-de-toit/volet : Volets roulants de fenêtre de toit",
      "fenetre-de-toit/store : Stores de fenêtre de toit",
      "fenetre-de-toit/habillage : Habillages intérieurs de fenêtre de toit",
      // Greg, 21 novembre 2026 : la bande porte-solin d'un abergement, non dite au devis, se propose ici (avant : ajoutée d'office).
      "abergement-cheminee/porte_solin : Bandes porte-solin de l'abergement",
      "couverture-zinc-joint-debout/egout : Bandes d'égout zinc",
      "couverture-zinc-joint-debout/faitage : Faîtage zinc",
      "couverture-zinc-joint-debout/rive : Bandes de rive zinc",
      "couverture-zinc-joint-debout/natte : Natte structurée sous le zinc (sur panneaux ou toiture non ventilée)",
      "gouttiere/crochet : Crochets de gouttière",
      "gouttiere/naissance : Naissances (une par descente)",
      "gouttiere/talon : Talons (fonds) de gouttière, 2 par tronçon",
      "gouttiere/angle : Angles de gouttière (si tu ne les fabriques pas)",
      "gouttiere-pvc-alu/jonction : Jonctions de gouttière",
      "gouttiere-pvc-alu/talon : Talons (fonds) de gouttière, 2 par tronçon",
      "gouttiere-pvc-alu/angle : Angles de gouttière",
      "gouttiere-pvc-alu/naissance : Naissances (une par descente)",
      "descente/tube : Tuyaux de descente",
      // Greg, 5 décembre 2026 (point 10) : les coudes, non dits, se proposent aussi.
      "descente/coude : Coudes de descente",
      "descente/collier : Colliers de descente",
      "descente/dauphin : Dauphins (pied de descente)",
    // Greg, 14 décembre 2026 : des descentes sans gouttière gardent leur case « Naissances ».
    "descente/naissance : Naissances (une par descente)",
      "descente/cuvette : Cuvettes (jambons) en tête de descente",
    ]);
  });
});

describe("dauphins cochés (skill du fondateur : « Dauphin, cuvette, jonctions : en Suggestion »)", () => {
  it("la case vaut le « oui » : un dauphin par descente, sans reposer « Un dauphin en pied de chaque descente ? »", () => {
    const e = ecran({ [SUGGESTIONS_KEY]: "descente/dauphin" });
    expect(cles(e).join(" ")).not.toMatch(/dauphin/);
    expect(noms(e).some((n) => /dauphin/i.test(n))).toBe(true);
  });
});

describe("pointes de liteaux cochées (skill du fondateur ; recherche fixations du 20/11/2026)", () => {
  it("ardoise : pointes 2,8 × 60 en boîtes de 1 kg, une par croisement avec un chevron plus une par bout de liteau", () => {
    const e = ecran({ [SUGGESTIONS_KEY]: "couverture-ardoises-crochet/pointe" });
    const p = e.purchase.toBuy.find((b) => /Pointes galva 2,8 × 60/.test(b.label));
    expect(p?.quantity).toMatch(/boîtes? de 1 kg/);
    expect(p?.precision ?? "").toMatch(/croisement avec un chevron/);
  });
});

describe("suggestions par catégorie (Greg, 22 novembre 2026)", () => {
  it("la catégorie vient de la famille ; l'ordre de Greg ; une vingtaine au plus", async () => {
    const { categorieDeSuggestion, rangerLesSuggestions } = await import("../src/index.js");
    expect(["gutter_outlet", "batten_nail", "outlet_vent", "roof_window_blind", "verge_tile", "zinc_clip", "sealant"].map(categorieDeSuggestion)).toEqual([
      "Zinguerie",
      "Fixations",
      "Ventilation",
      "Fenêtres de toit",
      "Couverture",
      "Fixations",
      "Zinguerie",
    ]);
    const vingtCinq = Array.from({ length: 25 }, (_, i) => ({ key: `k${i}`, categorie: i % 2 ? "Fixations" : "Couverture" }));
    const range = rangerLesSuggestions(vingtCinq);
    expect(range).toHaveLength(20);
    expect(range.slice(0, 13).every((x) => x.categorie === "Couverture")).toBe(true);
  });
});
