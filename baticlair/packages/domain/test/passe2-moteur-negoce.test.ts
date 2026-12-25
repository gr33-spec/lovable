import { describe, expect, it } from "vitest";
import { calculerLaFiche, ficheDeLaDictee } from "../src/fiche-chantier/fiche-de-chantier.js";
import { referentialFor } from "../src/referential/index.js";

/**
 * PASSE 2, relecture « moteur » et « négoce » des rejeux à la vraie IA (24 décembre 2026) : la forme de la liste et de ses
 * explications. Aucune valeur de métier ne change ici (ni ratio, ni conditionnement, ni valeur par défaut) : seulement ce
 * que la ligne dit au comptoir (§45 : jamais « commande », jamais une phrase de l'artisan) et ce que la ⓘ dit du calcul
 * (§49.2 : l'explication dit les mêmes chiffres que la quantité).
 */
function liste(texte: string): { label: string; quantite: string | null; hypotheses: string[] }[] {
  const ref = referentialFor("roofing")!;
  const e = calculerLaFiche(ref, ficheDeLaDictee(ref, texte), { demanderLaCommune: true });
  return e.purchase.toBuy.map((b) => ({ label: b.label, quantite: b.quantity ?? null, hypotheses: b.hypotheses ?? [] }));
}
const ligne = (texte: string, motif: RegExp) => {
  const l = liste(texte).find((x) => motif.test(x.label));
  if (!l) throw new Error(`aucune ligne ${motif} pour « ${texte} »`);
  return l;
};

describe("le négoce ne lit jamais une phrase de l'artisan dans une désignation", () => {
  // Cas T14 du banc : « Rive zinc je commande plié, zinc naturel 0,65 mm, dév. 33 cm » partait au négoce (« commande », §45).
  it.each([
    "Rive zinc je commande façonné, 10 m",
    "Rive zinc je commande plié, 10 m",
    "Rive zinc que j'achète toutes faites, 10 m",
    "Rive zinc je les prends toutes faites, 10 m",
    "Rive zinc déjà façonnée, 10 m",
  ])("« %s » : la pièce, sa matière, son développé, rien d'autre", (dit) => {
    const l = ligne(dit, /^Rive/);
    expect(l.label).toBe("Rive zinc, zinc naturel 0,65 mm, dév. 33 cm");
    expect(l.quantite).toBe("5 longueurs de 2 m");
  });

  it("un mot de comptoir de l'artisan reste (« prépliée », « préfaçonnée »)", () => {
    expect(ligne("Rive zinc prépliée, 9 m\nJe commande façonné", /^Rive/).label).toBe("Rive zinc prépliée, zinc naturel 0,65 mm, dév. 33 cm");
  });
});

describe("la ⓘ dit le même calcul que la quantité", () => {
  // Cas L05, L07, T01, T08, P01, P06 : la ⓘ disait « Tes m² comprennent l'égout » alors qu'un rang d'égout était compté le
  // long de la gouttière (règle de Greg du 21 novembre 2026 : l'égout fait la longueur de la gouttière si elle est écrite).
  it("gouttière dite : le rang d'égout est compté, la ⓘ ne dit plus que les m² le comprennent", () => {
    const avec = ligne("Couverture ardoise 32x22, 96 m²\nGouttière zinc demi-ronde dév 25, 16 m\nChantier à Lannion", /^Ardoises/);
    expect(avec.quantite).toBe("4 240 pièces");
    expect(avec.hypotheses.join(" ; ")).not.toMatch(/comprennent l'égout/);
    const sans = ligne("Couverture ardoise 32x22, 96 m²\nChantier à Lannion", /^Ardoises/);
    expect(sans.quantite).toBe("4 164 pièces");
    expect(sans.hypotheses.join(" ; ")).toMatch(/comprennent l'égout/);
  });

  // Cas L07 : 12 m → 4 longueurs, et la ⓘ disait seulement « en longueurs de 4 m arrondies au-dessus » (qui fait 3).
  it("gouttière zinc dont le compte tombe juste : la ⓘ dit la longueur de plus", () => {
    const pile = ligne("Gouttière zinc demi-ronde, 12 m", /^Gouttière/);
    expect(pile.quantite).toBe("4 longueurs de 4 m");
    expect(pile.hypotheses.join(" ; ")).toMatch(/tombe juste : une longueur de plus/);
    const pasPile = ligne("Gouttière zinc demi-ronde, 13 m", /^Gouttière/);
    expect(pasPile.quantite).toBe("4 longueurs de 4 m");
    expect(pasPile.hypotheses.join(" ; ")).not.toMatch(/tombe juste/);
  });

  // Cas T26 : « Ardoises 30x20 · 18 pièces » (le nombre dit) portait « Tes m² comprennent l'égout ; pente 45° ; rampant… ».
  it("un nombre dit par l'artisan ne porte aucune valeur par défaut d'un calcul qui n'a pas eu lieu", () => {
    const l = ligne("Réparation, 18 ardoises 30x20", /^Ardoises/);
    expect(l.quantite).toBe("18 pièces");
    expect(l.hypotheses.join(" ; ")).not.toMatch(/m²|[Pp]ente|[Rr]ampant/);
  });
});
