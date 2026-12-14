import { describe, expect, it } from "vitest";
import { questionsDuMoteur } from "../src/cerveau/cerveau.js";
import { MOTS_MAX_QUESTION, motsDeQuestion, questionCourte } from "../src/assistant/questions-simples.js";
import { dicteePropreValide } from "../src/ia/prompts/dictee.js";
import { ROOFING_REFERENTIAL, appliquerALaFiche, calculerLaFiche, lectureDeLaDictee, nEstPasUneCommune, nomDApresLeContenu, sansFaconnage, type FicheDeChantier } from "../src/index.js";

/**
 * Z-GREG-1, LA DICTÉE RÉELLE D'UN CHANTIER ZINC (Greg, 12 décembre 2026, six captures iPhone). Ce qu'il a voulu dire, remis au
 * propre : un pan de 17 × 5,50 m en joint debout ; en bas 4 m de solin, le reste (13 m) en gouttière pendante de 25 sur
 * bandeau, crochets tous les 50 cm ; une descente de 3 m avec un jambon, sans coude ; une sortie Ø 125 qu'il façonne ; en haut
 * un habillage bandeau dév. 25 sur 17 m ; une rive de 5,50 m dév. 25 ; de l'autre côté 10 m de bande porte-solin.
 * Avant : 7 longueurs de gouttière, 53 crochets, un faîtage, 7 bandes de rive dév. 33, tout en Ø 125, un dauphin, « Sortie zinc
 * Ø 125 à façonner » chez le négoce, « Chantier Aucun ».
 */
const ref = ROOFING_REFERENTIAL;
const PROPRE =
  "couverture zinc joint debout un pan longueur 17 m rampant 5,50 m, solin zinc 4 m, gouttière pendante zinc dév. 25 sur bandeau 13 m avec crochets tous les 50 cm, 1 descente zinc 3 m avec jambon sans coude, sortie de toit zinc Ø 125 que je façonne, habillage bandeau zinc dév. 25 17 m, rive zinc dév. 25 5,50 m, bande porte-solin zinc 10 m";

function liste(donnees: FicheDeChantier["donnees"] = {}) {
  let fiche: FicheDeChantier = { lecture: { ...lectureDeLaDictee(ref, "x"), lignes: [] }, donnees: {} };
  fiche = appliquerALaFiche(ref, fiche, [{ type: "ajouter", texte: PROPRE }]);
  fiche = { ...fiche, donnees: { ...fiche.donnees, ...donnees } };
  const e = calculerLaFiche(ref, fiche, { demanderLaCommune: true });
  return { e, articles: e.purchase.toBuy.map((b) => [b.label, b.quantity] as const), fiche };
}
const REPONSES = { "param:faconnage@couverture-zinc-joint-debout": { value: "1", unit: "u" }, "param:developpe@bande-porte-solin": { value: "250", unit: "mm" } };

describe("Z-Greg-1 : la liste attendue du chantier zinc de Greg", () => {
  const { e, articles } = liste(REPONSES);
  const de = (re: RegExp) => articles.filter(([l]) => re.test(l));

  it("gouttière : 13 m → 4 longueurs de 4 m, 27 crochets (un tous les 50 cm)", () => {
    expect(de(/^Gouttière/)).toEqual([["Gouttière zinc demi-ronde dév. 25", "4 longueurs de 4 m"]]);
    expect(de(/^Crochets de gouttière/)).toEqual([["Crochets de gouttière bandeau dév. 25", "27 pièces"]]);
  });

  it("un seul pan : aucun faîtage ; une seule ligne de gouttière", () => {
    expect(de(/fa[îi]tage/i)).toEqual([]);
    expect(de(/^Gouttière/)).toHaveLength(1);
  });

  it("descente Ø 80 par défaut, jamais le Ø 125 de la sortie ; le jambon (cuvette) ; ni dauphin ni coude", () => {
    expect(de(/descente|naissance|collier/i).every(([l]) => !/125/.test(l))).toBe(true);
    expect(de(/^Tubes de descente/)).toEqual([["Tubes de descente zinc Ø80, longueur 2 m", "2 tubes de 2 m"]]);
    expect(de(/jambon/i)).toEqual([["Cuvettes de descente (jambons) zinc Ø80", "1 pièce"]]);
    expect(de(/dauphin|coude/i)).toEqual([]);
  });

  it("RÈGLE « FAÇONNÉ » : habillage, rive, solin, porte-solin et sortie deviennent des feuilles de zinc, une seule ligne", () => {
    expect(de(/^Feuilles/)).toEqual([["Feuilles zinc naturel 2 × 1 m, 0,65 mm", "5 pièces"]]);
    expect(de(/sortie|habillage|^Rive|^Bandes de rive|solin/i)).toEqual([]);
    const feuilles = e.purchase.toBuy.find((b) => /^Feuilles/.test(b.label))!;
    // Côté artisan, la ⓘ rappelle ce qu'il façonne ; côté négoce, « quantité estimée », rien d'autre.
    expect((feuilles.hypotheses ?? []).join(" ")).toMatch(/Pour ce que tu façonnes/);
    expect((feuilles.hypothesesNegoce ?? []).join(" ")).not.toMatch(/façonn/i);
  });

  it("il dit façonner sa sortie : le pliage des pièces ne se redemande pas", () => {
    const q = questionsDuMoteur(liste().e.purchase).map((x) => x.id);
    expect(q).not.toContain("param:faconnage@pieces-pliees");
    expect(q).toContain("param:faconnage@couverture-zinc-joint-debout");
  });

  it("la bande porte-solin est nommée dans la ⓘ des feuilles (Greg : « la porte-solin manque »)", () => {
    const feuilles = e.purchase.toBuy.find((b) => /^Feuilles/.test(b.label))!;
    expect((feuilles.hypotheses ?? []).join(" ")).toMatch(/Pour ce que tu façonnes : .*bande porte-solin/);
  });

  it("la liste arrive prête : ni « Valeur par défaut à confirmer » sur le zinc, ni « à vérifier » sur la gouttière", () => {
    const regles = e.purchase.toBuy.flatMap((b) => (b.rules ?? []).map((r) => r.text));
    expect(regles.filter((t) => /Valeur par défaut à confirmer|Longueurs arrondies/.test(t))).toEqual([]);
    expect(e.purchase.toBuy.find((b) => /^Gouttière/.test(b.label))!.hypotheses?.join(" ")).toMatch(/longueurs de 4 m arrondies au-dessus/);
  });

  it("plus rien « à chiffrer » une fois répondu", () => {
    expect(e.purchase.toQuote).toEqual([]);
  });
});

describe("rien de « façonné » ne part au négoce", () => {
  it("sansFaconnage retire le travail des mots", () => {
    expect(sansFaconnage("Sortie zinc Ø 125 à façonner")).toBe("Sortie zinc Ø 125");
    expect(sansFaconnage("Sortie de toit zinc Ø 125 que je façonne")).toBe("Sortie de toit zinc Ø 125");
    expect(sansFaconnage("Habillage bandeau, 17 m à façonner")).not.toMatch(/façonn/i);
    expect(sansFaconnage("Bande de rive façonnée dév. 25")).not.toMatch(/façonn/i);
  });
});

describe("commune absente : jamais « Chantier Aucun »", () => {
  it("« Aucun », « null », « je ne sais pas » ne sont pas des communes", () => {
    for (const t of ["Aucun", "aucune", "null", "Je ne sais pas", "non"]) expect(nEstPasUneCommune(t), t).toBe(true);
    for (const t of ["Paimpol", "Lannion (22300)", "Saint-Brieuc"]) expect(nEstPasUneCommune(t), t).toBe(false);
  });
  it("le chantier prend le nom de son contenu", () => {
    expect(nomDApresLeContenu(["Couverture zinc joint debout un pan", "Solin zinc"])).toBe("Couverture zinc joint debout 1 pan");
  });
});

describe("« Ce que j'ai compris » : la remise au propre par l'IA est relue par le code", () => {
  const brut = "une longueur de 17 m avec un rampant de 5,50 m un petit morceau de slow qui fait environ 4 m le reste c'est de la gouttière pane de 25";
  it("un nombre dit, ou la différence de deux nombres dits (« le reste »), passe", () => {
    expect(dicteePropreValide(brut, "Toit de 17 m, rampant 5,50 m. Solin 4 m. Gouttière pendante de 25 sur 13 m.")).toBe(true);
  });
  it("un nombre inventé est refusé : le code seul reprend la main", () => {
    expect(dicteePropreValide(brut, "Toit de 17 m, rampant 5,50 m. Solin 4 m. 99 m de rive.")).toBe(false);
  });
});

describe("QUESTIONS DE 8 MOTS AU PLUS (Greg, 12 décembre 2026)", () => {
  it("toutes les questions de la fiche couverture", () => {
    const longues: string[] = [];
    for (const w of ref.workItems)
      for (const p of w.params) {
        if (!p.question) continue;
        for (const cle of [`param:${p.key}`, `param:${p.key}@${w.id}`]) {
          const c = questionCourte(cle, p.question, p.label);
          if (motsDeQuestion(c) > MOTS_MAX_QUESTION) longues.push(`${cle} · ${c}`);
        }
      }
    expect(longues).toEqual([]);
  });
  it("les exemples de Greg et les cas à part", () => {
    expect(questionCourte("param:monopente", "Toit à un pan ou à deux pans ?")).toBe("Un pan ou deux ?");
    expect(questionCourte("param:faconnage@pieces-pliees", "Tes pièces pliées (rive, bandes, noue, faîtage…) : tu les plies toi-même, ou tu les achètes toutes faites ?")).toBe("Pliage des pièces zinc ?");
    expect(questionCourte("param:faconnage@couverture-zinc-joint-debout", "Couverture zinc à joint debout : tu façonnes toi-même ou tu commandes façonné ?")).toBe("Tu façonnes tes bacs ?");
    expect(questionCourte("param:longueur_crochet", "Le devis dit 11 cm, le calcul donne 14 cm. Je garde lequel ?")).toBe("Devis 11 cm, calcul 14 cm : lequel ?");
    expect(questionCourte("chantier:commune", "Dernière chose : ton chantier est dans quelle commune (pour la livraison) ?")).toBe("Commune du chantier ?");
  });
});

describe("ardoise fibres-ciment : pente sous le minimum, clous et crochets d'office", () => {
  let fiche: FicheDeChantier = { lecture: { ...lectureDeLaDictee(ref, "x"), lignes: [] }, donnees: {} };
  fiche = appliquerALaFiche(ref, fiche, [{ type: "ajouter", texte: "toiture 54 m² pente 30 % en ardoise fibrociment 40x24, 12 ml de gouttière zinc" }]);
  const e = calculerLaFiche(ref, fiche, { demanderLaCommune: true });
  // RÈGLE CHANGÉE (Greg, 13 décembre 2026, soir : « Mobiiz ne vérifie jamais la pente ») : plus d'avertissement.
  it("aucun avertissement de pente, la liste se calcule", () => {
    expect(e.purchase.warnings?.join(" ") ?? "").not.toMatch(/Pente 16,7°|minimum courant/);
    expect(e.purchase.toBuy.some((b) => /ardoise/i.test(b.label))).toBe(true);
  });
  // Règle changée (Greg, 13 décembre 2026, point 16) : rien de non dit dans la liste ;
  // clous et crochets passent en Suggestions, déjà calculés.
  it("clous inox et crochets : en Suggestions, jamais d'office", () => {
    const noms = e.purchase.toBuy.map((b) => b.label).join(" | ");
    expect(noms).not.toMatch(/Clous inox/);
    expect(JSON.stringify(e.suggestions ?? [])).toMatch(/Clous inox/);
  });
});
