import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_MACONNERIE } from "../../src/packs/maconnerie/pack.js";

const P = [PACK_MACONNERIE];

/** Un ouvrage posé sur une fiche vide. `inconnus` : les champs auxquels l'artisan a répondu « je ne sais pas ». */
function calc(ouvrage: string, donnees: Record<string, number | string>, inconnus: string[] = []): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  fiche.ouvrages.push({ n: 1, pack: PACK_MACONNERIE.id, ouvrage, donnees, inconnus, confirmes: [] });
  return calculerLaListe(P, fiche);
}

const ligne = (l: ListeDePacks, mot: RegExp): LigneDeListe | undefined => l.lignes.find((x) => mot.test(x.designation));

/** Un tour SANS IA : la réponse directe d'abord, sinon la lecture par le code. */
const dire = (fiche: FichePacks, message: string): TourDePack => appliquerLeTour(P, fiche, message, lireSansIa(P, fiche, message) ?? remplirParLeCode(P, fiche, message));
const jouer = (phrases: string[]): TourDePack => phrases.reduce<TourDePack>((t, p) => dire(t.fiche, p), { fiche: ficheVide(), reponse: "", question: null, liste: calculerLaListe(P, ficheVide()), refus: [] });

describe("pack maçonnerie : les règles de calcul", () => {
  it("mur en parpaings : surface × nombre de blocs au m², donné par le format du bloc", () => {
    // 35 m² × 10 blocs par m² (face 20 × 50 cm) = 350 blocs.
    const a = calc("mur-blocs-beton", { surface: 35, epaisseur: "20", format: "20x50", type: "creux" });
    expect(ligne(a, /^Bloc béton creux, épaisseur 20 cm, face 20 × 50 cm$/)?.texte).toBe("350 blocs");
    expect(ligne(a, /^Bloc/)?.calcul).toMatch(/35 m² × 10 blocs par m²/);
    expect(a.lignes).toHaveLength(1);
    expect(a.rappels.join(" ")).toMatch(/Quantités nettes/);
    expect(a.rappels.join(" ")).toMatch(/Mortier de montage/);
    // 12 m² × 8 blocs par m² (face 25 × 50 cm) = 96 blocs ; type non dit : « creux ou plein » à préciser.
    const b = calc("mur-blocs-beton", { surface: 12, epaisseur: "15", format: "25x50" });
    expect(ligne(b, /^Bloc béton, épaisseur 15 cm, face 25 × 50 cm$/)?.quantite).toBe(96);
    expect(ligne(b, /^Bloc/)?.aPreciser).toMatch(/Creux ou plein.*à préciser avec ton négoce/);
    // Avec 5 % de marge DITE : 350 × 1,05 = 367,5 → 368 blocs, et le rappel « quantités nettes » disparaît.
    const c = calc("mur-blocs-beton", { surface: 35, epaisseur: "20", format: "20x50", marge: 5 });
    expect(ligne(c, /^Bloc/)?.quantite).toBe(368);
    expect(ligne(c, /^Bloc/)?.calcul).toMatch(/\+ 5 % de perte/);
    expect(c.rappels.join(" ")).not.toMatch(/Quantités nettes/);
  });

  it("mur en parpaings, l'artisan ne sait pas : aucun nombre de blocs inventé", () => {
    // Format inconnu : la surface à monter, pas un nombre de blocs.
    const a = calc("mur-blocs-beton", { surface: 35, epaisseur: "20" }, ["format"]);
    expect(a.lignes).toHaveLength(1);
    expect(ligne(a, /format à préciser/)?.texte).toBe("35 m² de mur");
    expect(ligne(a, /format à préciser/)?.aPreciser).toMatch(/Format du bloc/);
    // Surface inconnue : pas de quantité du tout.
    const b = calc("mur-blocs-beton", { epaisseur: "20", format: "20x50" }, ["surface"]);
    expect(b.lignes).toHaveLength(1);
    expect(b.lignes[0]!.quantite).toBeNull();
    expect(b.lignes[0]!.etat).toBe("a_preciser");
  });

  it("mur en briques : surface × nombre de briques au m² DIT par l'artisan", () => {
    // 20 m² × 8 briques par m² = 160 briques.
    const a = calc("mur-briques", { surface: 20, pose: "collee", epaisseur: 20, par_m2: 8 });
    expect(ligne(a, /^Brique de mur rectifiée à coller, épaisseur 20 cm \(8 au m²\)$/)?.texte).toBe("160 briques");
    expect(a.rappels.join(" ")).toMatch(/Mortier-colle à joint mince/);
    // 15 m² × 60 = 900, + 10 % dits = 990 briques.
    const b = calc("mur-briques", { surface: 15, pose: "maconnee", epaisseur: 10.5, par_m2: 60, marge: 10 });
    expect(ligne(b, /^Brique de mur à maçonner, épaisseur 10,5 cm \(60 au m²\)$/)?.quantite).toBe(990);
  });

  it("mur en briques, nombre au m² inconnu : la ligne sort sans quantité", () => {
    const a = calc("mur-briques", { surface: 20, pose: "collee", epaisseur: 20 }, ["par_m2"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
    expect(a.lignes[0]!.aPreciser).toMatch(/il manque : nombre de briques au m²/);
  });

  it("mur en béton cellulaire : surface ÷ surface d'un bloc", () => {
    // 20 m² ÷ (0,625 × 0,25 = 0,15625 m²) = 128 blocs.
    const a = calc("mur-beton-cellulaire", { surface: 20, epaisseur: 20, format: "62.5x25" });
    expect(ligne(a, /^Bloc de béton cellulaire, épaisseur 20 cm, format 62,5 × 25 cm$/)?.texte).toBe("128 blocs");
    // 10 m² ÷ (0,60 × 0,25 = 0,15 m²) = 66,67 → 67 blocs.
    const b = calc("mur-beton-cellulaire", { surface: 10, epaisseur: 10, format: "60x25" });
    expect(ligne(b, /format 60 × 25 cm$/)?.quantite).toBe(67);
    expect(ligne(b, /^Bloc/)?.calcul).toMatch(/10 m² ÷ 0,15 m² par bloc/);
  });

  it("mur en béton cellulaire, format inconnu : la surface à monter, pas un nombre de blocs", () => {
    const a = calc("mur-beton-cellulaire", { surface: 20 }, ["epaisseur", "format"]);
    expect(a.lignes).toHaveLength(1);
    expect(ligne(a, /épaisseur à préciser, format à préciser$/)?.texte).toBe("20 m² de mur");
  });

  it("dalle béton : surface × épaisseur, en m³ de béton livré", () => {
    // 40 m² × 0,12 m = 4,8 m³ → 5 m³.
    const a = calc("dalle-beton", { surface: 40, epaisseur: 12, beton: "pret" });
    expect(ligne(a, /^Béton prêt à l'emploi pour dalle$/)?.texte).toBe("5 m³");
    expect(ligne(a, /^Béton/)?.calcul).toMatch(/40 m² × 12 cm d'épaisseur = 4,8 m³/);
    expect(a.lignes).toHaveLength(1);
    // 25 m² × 0,10 m = 2,5 m³, + 5 % dits = 2,625 → 3 m³.
    const b = calc("dalle-beton", { surface: 25, epaisseur: 10, beton: "pret", marge: 5 });
    expect(ligne(b, /^Béton prêt/)?.quantite).toBe(3);
  });

  it("dalle gâchée sur place : le ciment au dosage DIT, jamais un dosage supposé", () => {
    // 20 m² × 0,10 m = 2 m³ ; × 350 kg de ciment par m³ = 700 kg.
    const a = calc("dalle-beton", { surface: 20, epaisseur: 10, beton: "gache", dosage: 350 });
    expect(a.lignes).toHaveLength(1);
    expect(ligne(a, /^Ciment pour béton de dalle, dosé à 350 kg par m³$/)?.texte).toBe("700 kg");
    expect(a.rappels.join(" ")).toMatch(/Béton gâché sur place \(2 m³\) : sable et gravier/);
    // Dosage inconnu : la ligne de ciment sort sans quantité.
    const b = calc("dalle-beton", { surface: 20, epaisseur: 10, beton: "gache" }, ["dosage"]);
    expect(b.lignes).toHaveLength(1);
    expect(b.lignes[0]!.quantite).toBeNull();
    expect(b.lignes[0]!.aPreciser).toMatch(/dosage en ciment/);
  });

  it("dalle, l'artisan ne sait pas l'épaisseur : pas de volume inventé", () => {
    const a = calc("dalle-beton", { surface: 40, beton: "pret" }, ["epaisseur"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
    expect(a.lignes[0]!.calcul).toMatch(/Il me manque : épaisseur/);
  });

  it("semelle de fondation : longueur × largeur × hauteur", () => {
    // 24 m × 0,50 m × 0,30 m = 3,6 m³ → 4 m³.
    const a = calc("semelle-filante", { longueur: 24, largeur: 50, hauteur: 30, beton: "pret" });
    expect(ligne(a, /^Béton prêt à l'emploi pour semelles de fondation$/)?.texte).toBe("4 m³");
    expect(ligne(a, /^Béton/)?.calcul).toMatch(/24 m × 50 cm × 30 cm = 3,6 m³/);
    expect(a.rappels.join(" ")).toMatch(/Armatures de semelle/);
    // Gâché : 10 m × 0,40 × 0,20 = 0,8 m³ ; × 350 kg = 280 kg de ciment.
    const b = calc("semelle-filante", { longueur: 10, largeur: 40, hauteur: 20, beton: "gache", dosage: 350 });
    expect(ligne(b, /^Ciment pour béton de semelles de fondation/)?.texte).toBe("280 kg");
  });

  it("semelle, hauteur inconnue : sans quantité", () => {
    const a = calc("semelle-filante", { longueur: 24, largeur: 50, beton: "pret" }, ["hauteur"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
  });

  it("la dalle et les semelles ne se coulent pas le même jour : deux lignes de béton", () => {
    const fiche = ficheVide();
    fiche.ouvrages.push({ n: 1, pack: "maconnerie", ouvrage: "dalle-beton", donnees: { surface: 40, epaisseur: 12, beton: "pret" }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 2, pack: "maconnerie", ouvrage: "semelle-filante", donnees: { longueur: 24, largeur: 50, hauteur: 30, beton: "pret" }, inconnus: [], confirmes: [] });
    // Deux dalles, elles, s'additionnent avant l'arrondi : 4,8 + 2,4 = 7,2 → 8 m³ (et non 5 + 3).
    fiche.ouvrages.push({ n: 3, pack: "maconnerie", ouvrage: "dalle-beton", donnees: { surface: 20, epaisseur: 12, beton: "pret" }, inconnus: [], confirmes: [] });
    const l = calculerLaListe(P, fiche);
    expect(l.lignes.map((x) => x.texte)).toEqual(["8 m³", "4 m³"]);
  });

  it("chaînage : armatures en longueurs de 6 m, blocs en U de 50 cm", () => {
    // 44 m ÷ 6 m = 7,33 → 8 longueurs ; 44 m ÷ 0,50 m = 88 blocs en U.
    const a = calc("chainage", { longueur: 44, armature: "oui", blocs_u: "oui" });
    expect(ligne(a, /^Armature de chaînage/)?.texte).toBe("8 longueurs de 6 m");
    expect(ligne(a, /^Armature/)?.calcul).toMatch(/recouvrements non comptés/);
    expect(ligne(a, /^Bloc béton en U/)?.texte).toBe("88 blocs");
    // 25 m + 10 % dits = 27,5 m ÷ 6 = 4,58 → 5 longueurs ; pas de blocs en U.
    const b = calc("chainage", { longueur: 25, armature: "oui", blocs_u: "non", marge: 10 });
    expect(b.lignes).toHaveLength(1);
    expect(ligne(b, /^Armature/)?.quantite).toBe(5);
  });

  it("chaînage, longueur inconnue : sans quantité ; armatures non voulues : aucune ligne d'acier", () => {
    const a = calc("chainage", { armature: "oui", blocs_u: "oui" }, ["longueur"]);
    expect(a.lignes).toHaveLength(2);
    for (const l of a.lignes) expect(l.quantite).toBeNull();
    const b = calc("chainage", { longueur: 44 }, ["armature", "blocs_u"]);
    expect(b.lignes).toHaveLength(0);
    expect(b.rappels.join(" ")).toMatch(/Béton de remplissage du chaînage/);
  });

  it("treillis soudé : surface ÷ surface du panneau, sans recouvrement", () => {
    // 96 m² ÷ 14,4 m² (6 × 2,40 m) = 6,67 → 7 panneaux.
    const a = calc("treillis-soude", { surface: 96, panneau: "6x2.4" });
    expect(ligne(a, /^Treillis soudé en panneaux de 6 × 2,40 m$/)?.texte).toBe("7 panneaux de 6 × 2,40 m");
    expect(ligne(a, /^Treillis/)?.calcul).toMatch(/96 m² ÷ 14,4 m² par panneau, recouvrements non comptés/);
    expect(a.rappels.join(" ")).toMatch(/sans recouvrement/);
    // 40 m² ÷ 8,64 m² (3,60 × 2,40 m) = 4,63 → 5 panneaux.
    const b = calc("treillis-soude", { surface: 40, panneau: "3.6x2.4" });
    expect(ligne(b, /^Treillis/)?.texte).toBe("5 panneaux de 3,60 × 2,40 m");
    // 96 m² + 15 % de recouvrement DIT = 110,4 m² ÷ 14,4 = 7,67 → 8 panneaux.
    const c = calc("treillis-soude", { surface: 96, panneau: "6x2.4", marge: 15 });
    expect(ligne(c, /^Treillis/)?.quantite).toBe(8);
  });

  it("treillis, format de panneau inconnu : la surface à couvrir, pas un nombre de panneaux", () => {
    const a = calc("treillis-soude", { surface: 96 }, ["panneau"]);
    expect(a.lignes).toHaveLength(1);
    expect(ligne(a, /format de panneau à préciser/)?.texte).toBe("96 m² à couvrir");
    const b = calc("treillis-soude", { panneau: "6x2.4" }, ["surface"]);
    expect(b.lignes[0]!.quantite).toBeNull();
  });

  it("film polyane : surface ÷ surface du rouleau", () => {
    // 96 m² ÷ 150 m² = 0,64 → 1 rouleau.
    const a = calc("film-polyane", { surface: 96, rouleau: "150", micron: "150" });
    expect(ligne(a, /^Film polyane \(polyéthylène\) 150 microns$/)?.texte).toBe("1 rouleau de 150 m² (6 × 25 m)");
    // 180 m² ÷ 100 m² = 1,8 → 2 rouleaux ; épaisseur non dite : à préciser.
    const b = calc("film-polyane", { surface: 180, rouleau: "100" });
    expect(ligne(b, /^Film polyane \(polyéthylène\)$/)?.texte).toBe("2 rouleaux de 100 m² (4 × 25 m)");
    expect(ligne(b, /^Film/)?.aPreciser).toMatch(/Épaisseur du film/);
  });

  it("film polyane, rouleau inconnu : au m² à couvrir", () => {
    const a = calc("film-polyane", { surface: 96 }, ["rouleau"]);
    expect(a.lignes).toHaveLength(1);
    expect(ligne(a, /format de rouleau à préciser/)?.texte).toBe("96 m² à couvrir");
    expect(calc("film-polyane", { rouleau: "150" }, ["surface"]).lignes[0]!.quantite).toBeNull();
  });

  it("hérisson : surface × épaisseur, volume en place", () => {
    // 96 m² × 0,20 m = 19,2 m³ → 20 m³.
    const a = calc("herisson", { surface: 96, epaisseur: 20 });
    expect(ligne(a, /^Cailloux/)?.texte).toBe("20 m³");
    expect(ligne(a, /^Cailloux/)?.aPreciser).toMatch(/Calibre des cailloux/);
    // 30 m² × 0,15 m = 4,5 m³ → 5 m³.
    expect(ligne(calc("herisson", { surface: 30, epaisseur: 15 }), /^Cailloux/)?.quantite).toBe(5);
  });

  it("hérisson, épaisseur inconnue : sans quantité", () => {
    const a = calc("herisson", { surface: 96 }, ["epaisseur"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
  });

  it("chape : fluide au m³, en sacs à la consommation lue sur le sac, gâchée au dosage dit", () => {
    // Fluide : 80 m² × 0,05 m = 4 m³.
    const a = calc("chape", { surface: 80, epaisseur: 5, type: "fluide" });
    expect(ligne(a, /^Chape fluide livrée en toupie$/)?.texte).toBe("4 m³");
    // En sacs : 20 m² × 4 cm × 20 kg par m² et par cm = 1 600 kg.
    const b = calc("chape", { surface: 20, epaisseur: 4, type: "sacs", conso: 20 });
    expect(ligne(b, /^Mortier de chape prêt à gâcher, en sacs$/)?.texte).toBe("1600 kg");
    expect(ligne(b, /^Mortier/)?.aPreciser).toMatch(/Taille des sacs/);
    // Gâchée : 80 m² × 0,05 m = 4 m³ ; × 350 kg de ciment par m³ = 1 400 kg.
    const c = calc("chape", { surface: 80, epaisseur: 5, type: "gache", dosage: 350 });
    expect(ligne(c, /^Ciment pour chape, dosée à 350 kg par m³$/)?.texte).toBe("1400 kg");
    expect(c.rappels.join(" ")).toMatch(/Chape gâchée sur place \(4 m³\) : sable/);
    for (const l of [a, b, c]) expect(l.lignes).toHaveLength(1);
  });

  it("chape, l'artisan ne sait pas : consommation ou dosage inconnus, aucune quantité inventée", () => {
    const a = calc("chape", { surface: 20, epaisseur: 4, type: "sacs" }, ["conso"]);
    expect(a.lignes).toHaveLength(1);
    expect(a.lignes[0]!.quantite).toBeNull();
    const b = calc("chape", { surface: 80, epaisseur: 5, type: "gache" }, ["dosage"]);
    expect(b.lignes[0]!.quantite).toBeNull();
    // Type inconnu : le volume, géométrique, reste juste ; le produit est à préciser.
    const c = calc("chape", { surface: 80, epaisseur: 5 }, ["type"]);
    expect(ligne(c, /^Mortier de chape \(fluide, en sacs ou à gâcher : à préciser\)$/)?.texte).toBe("4 m³");
  });
});

describe("pack maçonnerie : la conversation, sans IA", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question, la liste sort", () => {
    const t = jouer(["35 m² de mur en parpaings de 20, format 20 x 50"]);
    expect(t.question).toBeNull();
    expect(t.refus).toEqual([]);
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ surface: 35, epaisseur: "20", format: "20x50" });
    expect(t.liste.lignes.map((l) => `${l.designation} : ${l.texte}`)).toEqual(["Bloc béton, épaisseur 20 cm, face 20 × 50 cm : 350 blocs"]);
  });

  it("l'artisan pressé, avec son jargon et ses fautes : dalle, treillis et polyane dans la même phrase", () => {
    let t = jouer(["dale beton de 40 m² 12 cm d'épaisseur livrée en toupi, treilli 40 m² en grands panneaux, polyanne 40 m² en rouleau de 150"]);
    expect(t.fiche.ouvrages.map((o) => o.ouvrage)).toEqual(["dalle-beton", "treillis-soude", "film-polyane"]);
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ surface: 40, epaisseur: 12, beton: "pret" });
    expect(t.question).toBeNull();
    // 40 × 0,12 = 4,8 → 5 m³ ; 40 ÷ 14,4 = 2,78 → 3 panneaux ; 40 ÷ 150 → 1 rouleau.
    expect(t.liste.lignes.map((l) => l.texte)).toEqual(["5 m³", "3 panneaux de 6 × 2,40 m", "1 rouleau de 150 m² (6 × 25 m)"]);
    // Il change d'avis : la dalle fait 15 cm. 40 × 0,15 = 6 m³.
    t = appliquerLeTour(P, t.fiche, "finalement la dalle en 15 cm", { ouvrages: [{ n: 1, pack: "maconnerie", ouvrage: "dalle-beton", donnees: [{ cle: "epaisseur", valeurs: ["15"] }] }] });
    expect(t.reponse).toMatch(/Je corrige .*12 cm → 15 cm/);
    expect(t.liste.lignes[0]!.texte).toBe("6 m³");
  });

  it("l'artisan perdu est guidé une question à la fois, et rien n'est redemandé", () => {
    let t = jouer(["bonjour, j'ai de la maçonnerie à faire chez un client"]);
    expect(t.question?.texte).toBe("Qu'est-ce que tu as à faire en maçonnerie ?");
    expect(t.question?.boutons).toContain("Dalle béton");
    t = dire(t.fiche, "Dalle béton");
    const posees: string[] = [];
    const reponses: [RegExp, string][] = [
      [/surface de dalle/, "40"],
      [/épaisseur de dalle/, "12 cm"],
      [/toupie/, "Je le gâche moi-même"],
      [/kg de ciment/, "Je ne sais pas"],
    ];
    for (let i = 0; i < 8 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([q]) => q.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(t.question).toBeNull();
    expect(posees).toHaveLength(4);
    expect(new Set(posees).size).toBe(4);
    // Le dosage n'est pas connu : le ciment sort sans quantité, jamais à un dosage supposé.
    expect(t.liste.lignes).toHaveLength(1);
    expect(t.liste.lignes[0]!.designation).toBe("Ciment pour béton de dalle");
    expect(t.liste.lignes[0]!.quantite).toBeNull();
    expect(t.liste.rappels.join(" ")).toMatch(/Béton gâché sur place \(4,8 m³\)/);
    expect(t.reponse).toMatch(/Ta liste est prête/);
  });

  it("l'artisan perdu sur un mur : trois questions, les boutons passent, la liste sort", () => {
    let t = jouer(["je dois monter un mur en parpin"]);
    expect(t.question?.texte).toMatch(/surface de mur en parpaings/);
    t = dire(t.fiche, "environ 18");
    expect(t.question?.texte).toMatch(/épaisseur de parpaing/);
    expect(t.question?.boutons).toEqual(["10 cm", "15 cm", "20 cm", "25 cm", "Je ne sais pas"]);
    t = dire(t.fiche, "20 cm");
    expect(t.question?.texte).toMatch(/20 × 50 \(10 au m²\) ou de 25 × 50/);
    t = dire(t.fiche, "20 × 50 (10 au m²)");
    expect(t.question).toBeNull();
    // 18 m² × 10 = 180 blocs.
    expect(t.liste.lignes[0]!.texte).toBe("180 blocs");
  });

  it("une valeur invraisemblable se confirme, sans bloquer", () => {
    let t = jouer(["dalle béton de 40 m², 80 cm d'épaisseur, en toupie"]);
    expect(t.question?.texte).toMatch(/80 cm, c'est inhabituel/);
    t = dire(t.fiche, "Non, je corrige");
    expect(t.question?.texte).toMatch(/épaisseur de dalle/);
    t = dire(t.fiche, "8");
    expect(t.question).toBeNull();
    // 40 × 0,08 = 3,2 → 4 m³.
    expect(t.liste.lignes[0]!.texte).toBe("4 m³");
  });

  it("semelle et chaînage dits avec les mots du chantier", () => {
    const s = jouer(["24 m de semelle filante, 50 cm de large, 30 cm de haut, béton en toupie"]);
    expect(s.question).toBeNull();
    expect(s.liste.lignes[0]!.texte).toBe("4 m³");
    const c = jouer(["44 m de chaînage avec armatures toutes faites dans des blocs en U"]);
    expect(c.fiche.ouvrages[0]!.donnees).toEqual({ longueur: 44, armature: "oui", blocs_u: "oui" });
    expect(c.liste.lignes.map((l) => l.texte)).toEqual(["8 longueurs de 6 m", "88 blocs"]);
    const sans = jouer(["30 m de chaînage sans ferraille, coffrage en planches"]);
    expect(sans.fiche.ouvrages[0]!.donnees).toEqual({ longueur: 30, armature: "non", blocs_u: "non" });
  });

  it("les mots à risque ne déclenchent rien seuls : « dalle », « mur », « chape » sous un isolant", () => {
    for (const phrase of ["20 m² de dalles sur plots", "un mur à peindre de 12 m²", "isolant sous chape 40 m²", "une cloison de 10 m²"]) {
      expect(remplirParLeCode(P, ficheVide(), phrase).ouvrages, phrase).toEqual([]);
    }
    // Le béton cellulaire n'est jamais pris pour un parpaing.
    const t = jouer(["20 m² de mur en blocs béton cellulaire de 20 cm d'épaisseur"]);
    expect(t.fiche.ouvrages.map((o) => o.ouvrage)).toEqual(["mur-beton-cellulaire"]);
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ surface: 20, epaisseur: 20 });
  });
});

/** Marques et références : mêmes vérifications que `conformite.test.ts`, sur ce seul pack. */
const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|siniat|ursa|rockwool|velux|legrand|schneider|hager|weber|parexlanko|lafarge|vicat|geberit|grohe|nicoll|wavin|somfy|tollens|zolpan|dulux|ripolin|vmzinc|rheinzink|wurth|spit|fischer|simpson|sika|bostik|tarkett|gerflor|soprema|siplast|atlantic|thermor|wago|rehau|comap|pam|bubendorff|k-?line|lapeyre|placomix|optima|stil|prégy|pregy|ytong|siporex|cellumat|xella|porotherm|wienerberger|bouyer|terreal|fabemi|rector|stepoc|calcia)\b/i;

describe("pack maçonnerie : le contrat commun", () => {
  const p = PACK_MACONNERIE;

  it("identifiants, mots sans accent, questions courtes finissant par « ? », choix avec leurs mots", () => {
    expect(p.id).toBe("maconnerie");
    expect(p.ouvrages.length).toBeGreaterThanOrEqual(6);
    expect(p.ouvrages.length).toBeLessThanOrEqual(10);
    expect(p.lexique.length).toBeGreaterThanOrEqual(12);
    expect(p.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(p.ouvrages.map((o) => o.id)).size).toBe(p.ouvrages.length);
    const motsVus = new Map<string, string>();
    for (const o of p.ouvrages) {
      expect(o.mots.length, o.id).toBeGreaterThan(0);
      for (const m of o.mots) {
        expect(m, o.id).toBe(sansAccent(m));
        expect(motsVus.get(m), `« ${m} » déclenche deux ouvrages`).toBeUndefined();
        motsVus.set(m, o.id);
        // Les mots nus à risque ne déclenchent jamais un ouvrage.
        expect(["dalle", "mur", "chape", "bloc", "semelle", "cloison", "agglo", "film"], o.id).not.toContain(m);
      }
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      expect(o.besoins.length, o.id).toBeGreaterThan(0);
      const obligatoires = o.champs.filter((c) => !c.facultatif && !c.si);
      expect(obligatoires.length, o.id).toBeGreaterThanOrEqual(2);
      expect(obligatoires.length, o.id).toBeLessThanOrEqual(6);
      expect((typeof o.rappels === "function" ? o.rappels({}) : (o.rappels ?? [])).length, o.id).toBeLessThanOrEqual(3);
      for (const c of o.champs) {
        const ou = `${o.id}.${c.cle}`;
        expect(c.question.trim().endsWith("?"), `${ou} : ${c.question}`).toBe(true);
        expect(c.question.length, ou).toBeLessThanOrEqual(110);
        expect(c.question, ou).not.toMatch(/quelle quantité|combien de (?:sacs|blocs|parpaings|panneaux|rouleaux)\b/i);
        for (const m of c.mots ?? []) expect(m, ou).toBe(sansAccent(m));
        if (c.type === "choix") {
          expect((c.choix ?? []).length, ou).toBeGreaterThanOrEqual(2);
          expect((c.choix ?? []).length, ou).toBeLessThanOrEqual(5);
          for (const x of c.choix ?? []) {
            expect(x.mots.length, `${ou}=${x.valeur}`).toBeGreaterThan(0);
            for (const m of x.mots) expect(m, `${ou}=${x.valeur}`).toBe(sansAccent(m));
          }
        } else expect(c.unite, ou).toBeDefined();
      }
      for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${o.id} : dépend de ${d}`).toBe("nombre");
    }
    for (const l of p.lexique) for (const f of l.formes) expect(motsVus.get(sansAccent(f)), `la forme « ${f} » est un mot d'ouvrage`).toBeUndefined();
  });

  it("chaque bouton de chaque question passe, sans IA", () => {
    for (const o of p.ouvrages) for (const c of o.champs.filter((x) => x.type === "choix")) for (const x of c.choix ?? []) {
      const fiche = ficheVide();
      fiche.ouvrages.push({ n: 1, pack: p.id, ouvrage: o.id, donnees: {}, inconnus: [], confirmes: [] });
      fiche.attente = { genre: "champ", n: 1, cle: c.cle };
      const r = lireSansIa(P, fiche, x.libelle);
      expect(r?.ouvrages[0]?.donnees, `${o.id}.${c.cle} : ${x.libelle}`).toEqual([{ cle: c.cle, valeurs: [x.valeur] }]);
    }
  });

  it("sans donnée, aucune quantité ; ni marque, ni « undefined », ni unité interdite", () => {
    for (const o of p.ouvrages) {
      const liste = calc(o.id, {}, o.champs.map((c) => c.cle));
      for (const l of liste.lignes) {
        const texte = `${l.designation} | ${l.texte} | ${l.calcul} | ${l.aPreciser ?? ""}`;
        expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, o.id).not.toMatch(MARQUES);
        expect(l.quantite, `${o.id} : ${l.designation}`).toBeNull();
      }
      for (const r of liste.rappels) {
        expect(r, o.id).not.toMatch(MARQUES);
        expect(r, o.id).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it("chaque choix donne une liste propre : quantité entière positive, aucune norme citée, aucun « lot »", () => {
    for (const o of p.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      const variantes = choix.length === 0 ? [{}] : choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })));
      for (const v of variantes) {
        const donnees: Record<string, number | string> = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        const liste = calc(o.id, donnees);
        for (const l of liste.lignes) {
          const ou = `${o.id} ${JSON.stringify(v)} : ${l.designation}`;
          const texte = `${l.designation} ${l.texte} ${l.calcul} ${l.aPreciser ?? ""}`;
          expect(texte, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(texte, ou).not.toMatch(MARQUES);
          expect(texte, ou).not.toMatch(/\b(?:lot|forfait|ensemble|dtu|norme|obligatoire|il faut)\b/i);
          expect(l.quantite, ou).not.toBeNull();
          expect(Number.isInteger(l.quantite) || (l.quantite! < 1 && l.unite === "m³"), ou).toBe(true);
          expect(l.quantite!, ou).toBeGreaterThan(0);
        }
        for (const r of liste.rappels) expect(r, o.id).not.toMatch(/\b(?:dtu|norme|obligatoire|il faut)\b/i);
      }
    }
  });

  it("le lexique : aucune marque, et une faute de frappe ramène au mot du métier", () => {
    for (const l of p.lexique) for (const f of [l.mot, ...l.formes, l.sens]) expect(f).not.toMatch(MARQUES);
    const t = jouer(["30 m² d'erisson, epaiseur 20 cm"]);
    expect(t.fiche.ouvrages[0]).toMatchObject({ ouvrage: "herisson", donnees: { surface: 30, epaisseur: 20 } });
    // 30 × 0,20 = 6 m³.
    expect(t.liste.lignes[0]!.texte).toBe("6 m³");
  });
});
