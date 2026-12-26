import { describe, expect, it } from "vitest";
import { calculerAvecLeRampant } from "./support/rampant.js";
import { referentialFor } from "../src/index.js";
import { calculerLaFiche, ficheDe, type FicheDeChantier } from "../src/fiche-chantier/fiche-de-chantier.js";
import { readFileSync } from "node:fs";
import { executerOutil, explicationDuCode, nouveauTour, reponseConforme, type TourDuCerveau } from "../src/cerveau/cerveau.js";

/**
 * REPRISE DU QUANTITATIF (Greg, 4 décembre 2026) : ses trois réponses et les défauts du juge, en tests permanents.
 */
const ref = referentialFor("roofing")!;
const vide = (): FicheDeChantier => ficheDe({ source: "dictee", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions: [], contexte: null, notes: [], lignes: [] }, {});
const calc = (f: FicheDeChantier) => calculerAvecLeRampant(ref, f, { validated: new Set(), demanderLaCommune: true });
function jouer(appels: [string, unknown][], tour: TourDuCerveau = nouveauTour(vide())): TourDuCerveau {
  for (const [nom, entree] of appels) tour = executerOutil(ref, tour, nom, entree, calc).tour;
  return tour;
}
const avec = (f: FicheDeChantier, donnees: Record<string, unknown>): FicheDeChantier => ({ ...f, donnees: { ...f.donnees, ...donnees } as FicheDeChantier["donnees"] });
/** La dictée ardoise de Greg (G2), pente corrigée à 45°. */
const g2 = () =>
  jouer([
    ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "54 m² d'ardoise 32x22, pente 30°, gouttière bandeau de 25 sur 12 m avec les crochets, 2 chatières" }] }],
    ["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:pente", valeur: "45" }] }],
  ]).fiche;

describe("reprise du 4 décembre 2026", () => {
  it("« Je ne sais pas » à « Agrafe ou pointe ? » : à agrafe, 1 crochet à pointe sur 5, « À vérifier », la question n'est jamais reposée", () => {
    const p = calc(avec(g2(), { "param:type_crochet@crochets-ardoise": null })).purchase;
    expect(p.questions.map((q) => q.key)).not.toContain("engine:param:type_crochet@crochets-ardoise");
    const agrafe = p.toBuy.find((b) => /Crochets d'ardoise inox à agrafe/.test(b.label));
    const pointe = p.toBuy.find((b) => /Crochets d'ardoise inox à pointe/.test(b.label));
    expect(agrafe?.quantity).toMatch(/\d/);
    expect(pointe?.quantity).toMatch(/\d/);
    for (const b of [agrafe!, pointe!]) expect((b.toConfirm ?? []).map((r) => r.text)).toContain("Type de crochet : à agrafe, pris par défaut (tu ne savais pas)");
  });

  it("gouttière (Greg) : longueurs de 4 m arrondies au-dessus, une de plus si le total tombe juste ; ⓘ seule (Greg, 12 décembre 2026 : plus « À vérifier »)", () => {
    const gouttiere = (m: number) =>
      calc(jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: `gouttière zinc demi-ronde de 25 sur ${m} m avec crochets` }] }]]).fiche).purchase.toBuy.find((b) => /^Gouttière/.test(b.label))!;
    expect(gouttiere(12).quantity).toBe("4 longueurs de 4 m");
    expect(gouttiere(13).quantity).toBe("4 longueurs de 4 m");
    expect(gouttiere(8).quantity).toBe("3 longueurs de 4 m");
    expect(gouttiere(7).quantity).toBe("2 longueurs de 4 m");
    expect((gouttiere(12).toConfirm ?? []).map((r) => r.text)).not.toContain("Longueurs arrondies au-dessus, une de plus si le compte tombe juste : à vérifier");
    expect((gouttiere(12).hypotheses ?? []).join(" ")).toMatch(/longueurs de 4 m arrondies au-dessus/);
  });

  it("devis d'ardoises qui n'écrit pas les crochets (D46) : crochets ajoutés d'office, avec leurs questions, jamais en suggestion", { timeout: 60000 }, () => {
    const d = JSON.parse(readFileSync(new URL("./lectures/roofing-84ad3b9a4e3b.json", import.meta.url), "utf8"));
    const f = ficheDe({ metier: null, lots: [], ...d.lecture, source: "devis" }, { "param:pente": { value: "35", unit: "°" } });
    const e = calc(f);
    expect(e.purchase.toBuy.some((b) => /^Crochets d'ardoise/.test(b.label))).toBe(true);
    expect(e.suggestions.map((x) => x.key)).not.toContain("couverture-ardoises-crochet/crochet");
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, la taille puis agrafe ou pointe → agrafe ou pointe seulement ; la taille
    // vient du pureau du NF DTU 40.11 (ⓘ), jamais demandée.
    // RÈGLE CHANGÉE (Greg, 13 décembre 2026, « 4 questions au plus ») : « Agrafe ou pointe ? » ne se demande plus : à agrafe
    // avec 1 crochet à pointe pour 5 (ⓘ, « Modifier » rouvre le choix).
    expect(e.purchase.questions.map((q) => q.key)).not.toContain("engine:param:type_crochet@crochets-ardoise");
    expect(e.purchase.toBuy.find((b) => /^Crochets d'ardoise.*agrafe/.test(b.label))?.hypotheses?.join(" ")).toMatch(/À agrafe, 1 crochet à pointe pour 5, par défaut/);
    expect(e.purchase.questions.map((q) => q.key)).not.toContain("engine:param:longueur_crochet");
  });

  it("G2 : « ma gouttière fait 12 m, pourquoi 4 longueurs ? » : jamais « Je n'ai rien changé », le calcul expliqué", () => {
    const f = avec(g2(), { "param:modele_gouttiere": { value: "1", unit: "u" } });
    const p = calc(f).purchase;
    const phrase = "ma gouttière elle fait douze mètres pourquoi tu me mets quatre longueurs de quatre ça fait seize non";
    for (const texte of ["Je n'ai rien changé : ta liste est celle-ci.", "Il faut 5 longueurs de 4 m."]) {
      const r = reponseConforme(texte, nouveauTour(f), p, phrase);
      expect(r).not.toMatch(/rien changé/);
      expect(r).toMatch(/^Gouttière zinc demi-ronde dév\. 25 : 4 longueurs de 4 m\. 12 m ÷ 4 m = 3 longueurs pile : le compte tombe juste, donc une longueur de plus/);
      expect(r).not.toMatch(/\bml\b|Le calcul :|Gouttière 12/);
    }
    expect(explicationDuCode(p, "et la météo ?")).toBeNull();
  });

  it("G2 : tant qu'une question reste ouverte, aucun nombre d'ardoises annoncé (2 380, puis 2 444, puis 2 490 : interdit)", () => {
    const tour = jouer([["modifier_fiche", { modifications: [{ type: "donnee", cle: "param:pente", valeur: "45" }] }]], nouveauTour(g2()));
    const p = calc(tour.fiche).purchase;
    expect(p.questions.some((q) => q.question)).toBe(true);
    const r = reponseConforme("Compris : pente à 45° au lieu de 30°. Avec cette pente, je passe à 2 380 ardoises 32x22 et 5 boîtes de 500 crochets de 11 cm.", tour, p, "Finalement, la pente est à 45°");
    expect(r).toBe("C'est noté."); // plus un mot sur la pente (Greg, 25 décembre 2026)
    const r2 = reponseConforme("Compris : faîtage de 9,50 m, j'ai ajouté 29 faîtières, et les ardoises passent à 2 490.", tour, p, "le faîtage c'est neuf mètres cinquante");
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : plus d'écho de ce que l'artisan vient de dire.
    expect(r2).toBe("C'est noté.");
  });

  it("G2 : « et les clous ? » : des clous d'ardoise nommés avec l'ardoise font leur ligne ; « posée au clou » n'en fait pas une ; le format reste après une virgule", () => {
    const liste = (texte: string) => {
      let f = avec(jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte }] }]]).fiche, { "suggestions:choisies": "aucune", "param:commune": { value: "Lannion", unit: "u" } });
      const posees: string[] = [];
      for (let i = 0; i < 20; i++) {
        const q = calc(f).questions[0];
        if (!q) break;
        posees.push(q.key);
        const o = q.options?.[0];
        f = avec(f, { [q.key]: q.key.startsWith("product:") ? o!.value : o ? { value: o.value, unit: q.unit ?? "u" } : { value: "10", unit: q.unit ?? "m" } });
      }
      return { ...calc(f).purchase, posees };
    };
    const avecClous = liste("54 m² d'ardoise 32x22, avec les clous d'ardoise");
    expect(avecClous.toBuy.map((b) => b.label).join(" | ")).toMatch(/Clous/);
    expect(avecClous.posees).not.toContain("product:ardoise");
    expect(avecClous.toBuy[0]!.label).toMatch(/32×22/);
    expect(liste("54 m² d'ardoise 32x22").toBuy.map((b) => b.label).join(" | ")).not.toMatch(/Clous/);
  });

  it("G1 : deux pans = un seul faîtage ; les bacs disent leur largeur ; une bande de zinc dit son développé", () => {
    let f = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "couverture zinc naturel joint debout, environ 17 m" }] }],
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:1", quantite: "204", unite: "m²" }, { type: "donnee", cle: "param:nb_pans", valeur: "2" }, { type: "donnee", cle: "param:longueur_rampant", valeur: "6" }] }],
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "faîtage zinc joint debout" }, { type: "element", mots: "bande de rive zinc", quantite: "24", unite: "ml" }] }],
    ]).fiche;
    f = avec(f, {
      "param:faconnage@couverture-zinc-joint-debout": { value: "2", unit: "u" },
      "param:faconnage@pieces-pliees": { value: "2", unit: "u" },
      "param:largeur_bobine": { value: "650", unit: "mm" },
      "param:epaisseur_zinc": { value: "0.8", unit: "mm" },
      "param:developpe": { value: "250", unit: "mm" },
    });
    const b = calc(f).purchase.toBuy;
    expect(b.find((x) => /^Bacs/.test(x.label))!.label).toBe("Bacs joint debout zinc naturel 0,80 mm, largeur 650 mm, longueur 6,15 m");
    // 204 m² ÷ 6 m = 34 m de toit, deux pans : un faîtage de 17 m (avant : 34 m, 19 longueurs) ; + 5 % une seule fois, 9 longueurs (avant le 5 décembre : deux fois, 10).
    expect(b.find((x) => /^Faîtage/.test(x.label))!.quantity).toBe("9 longueurs de 2 m");
    expect(b.find((x) => /^Bande de rive/.test(x.label))!.label).toBe("Bande de rive zinc, zinc naturel 0,80 mm, dév. 25 cm");
    // Le développé déjà écrit dans la pièce n'est jamais dit deux fois.
    const dite = calc(avec(jouer([["modifier_fiche", { modifications: [{ type: "ajouter", texte: "bande de rive zinc dév 33, 24 ml" }] }]]).fiche, {
      "param:faconnage@pieces-pliees": { value: "2", unit: "u" }, "param:aspect_zinc": { value: "1", unit: "u" }, "param:epaisseur_zinc": { value: "0.65", unit: "mm" }, "param:developpe": { value: "330", unit: "mm" },
    })).purchase.toBuy.find((x) => /rive/i.test(x.label))!;
    expect(dite.label.match(/d[ée]v/gi)).toHaveLength(1);
    // Sans « deux pans » : un seul pan, comme avant.
    const unPan = calc(avec(f, { "param:nb_pans": null })).purchase.toBuy;
    expect(unPan.find((x) => /^Faîtage/.test(x.label))!.quantity).toBe("18 longueurs de 2 m");
  });

  it("G1 : « ajoute les crochets de gouttière, les fonds et les naissances » précise la gouttière déjà dite, jamais une seconde gouttière", () => {
    const f = jouer([
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "faîtage zinc, rives zinc, gouttières zinc" }] }],
      ["modifier_fiche", { modifications: [{ type: "mesure", element: "dit1:3", quantite: "34", unite: "ml" }] }],
      ["modifier_fiche", { modifications: [{ type: "ajouter", texte: "crochets de gouttière, fonds de gouttière, naissances et descentes zinc" }] }],
    ]).fiche;
    const b = calc(f).purchase.toBuy;
    // Une seule gouttière, à 34 m (avant : une seconde gouttière sans longueur, puis 18 longueurs une fois mesurée).
    expect(b.filter((x) => /^Gouttière/.test(x.label)).map((x) => x.quantity)).toEqual(["9 longueurs de 4 m"]);
    expect(b.some((x) => /^Crochets de gouttière/.test(x.label) && /\d/.test(x.quantity ?? ""))).toBe(true);
    // « Fond » de gouttière = talon (le catalogue : « Talon (fond) de gouttière »).
    expect(b.some((x) => /^Talons de gouttière/.test(x.label))).toBe(true);
  });

  it("G1 : une réponse qui ne conteste rien garde ce qui est compris ; seule l'annonce fausse part, jamais « Ta liste n'a pas bougé »", () => {
    const f = g2();
    const p = calc(f).purchase;
    const r = reponseConforme("Compris : livraison à Lannion. Ta liste est prête : 9999 ardoises.", nouveauTour(f), { ...p, questions: [] }, "la commune c'est Lannion");
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : plus d'écho de ce que l'artisan vient de dire.
    expect(r).toBe("C'est noté.");
  });
});
