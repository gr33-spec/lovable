import { describe, expect, it } from "vitest";
import { ecranDeLecture, type LectureDevis } from "../src/lecture/lecture.js";
import { referentialFor } from "../src/referential/index.js";
import { articlesDeLaListe } from "./support/passe-lancement.js";

/** Passe « parfait avant lancement » (Greg, 24 décembre 2026) : les défauts trouvés par les 48 cas du testeur couvreur. */
describe("la dictée remise au propre, cas du testeur couvreur", () => {
  it("« Je façonne » seul sur sa ligne vaut pour tout : ni ligne, ni question « c'est quoi ? », ni pliage redemandé", () => {
    for (const dit of ["Je façonne", "Je façonne tout", "Je plie tout"]) {
      const e = articlesDeLaListe(`Rive zinc, 12 m\nFaîtage zinc, 10 m\n${dit}\nChantier à Trégastel`);
      expect(e.liste.join(" | "), dit).toMatch(/Feuilles zinc/);
      expect(e.liste.join(" | "), dit).not.toMatch(/façonne|plie/i);
      expect(e.questions.join(" | "), dit).not.toMatch(/c'est quoi|plies|façonn/i);
    }
  });

  it("l'épaisseur dite comme au comptoir (« zinc naturel 0,65 ») n'est jamais redemandée", () => {
    const e = articlesDeLaListe("Couverture zinc joint debout naturel 0,65 en bobine de 650, un seul pan, longueur 8 m, rampant 4 m, surface 32 m²\nJe façonne tout\nChantier à Plougrescant");
    expect(e.questions.join(" | ")).not.toMatch(/paisseur/);
    expect(e.liste.join(" | ")).toMatch(/Bobine zinc naturel 0,65 mm, largeur 650 mm/);
  });

  it("« un jambon chacune » pour deux descentes : deux jambons", () => {
    const e = articlesDeLaListe("Gouttière havraise zinc dév. 25, 18 m\n2 descentes zinc diamètre 80, 5 m chacune, avec un jambon chacune\nChantier à Perros-Guirec");
    expect(e.liste.find((l) => /jambon|cuvette/i.test(l))).toMatch(/· 2 pièces/);
  });

  it("des boîtes dites sont finales : aucun crochet calculé en plus", () => {
    const e = articlesDeLaListe("Couverture ardoise 32×22, surface 60 m²\n3 boîtes de crochets à agrafe\n1 boîte de crochets à pointe\nChantier à Bégard");
    const crochets = e.liste.filter((l) => /crochet/i.test(l));
    expect(crochets).toHaveLength(2);
    expect(crochets.join(" | ")).toMatch(/agrafe · 3 boîtes.*pointe · 1 boîte/);
  });

  it("ce qui est déjà en place n'est jamais commandé", () => {
    const e = articlesDeLaListe("Abergement de cheminée zinc 80×60 que je façonne\nToit ardoise déjà en place\nChantier à Lannion");
    expect(e.liste.join(" | ")).not.toMatch(/ardoise|crochet/i);
  });

  it("la faîtière et les rives d'un toit en bac acier sont celles du bac", () => {
    const e = articlesDeLaListe("Couverture bac acier gris anthracite avec feutre anti-condensation, deux pans, longueur 20 m, rampant 6 m\nFaîtière, 20 m\nRives, de chaque côté\nChantier à Rostrenen");
    expect(e.liste.join(" | ")).not.toMatch(/terre cuite|60 pièces/);
    expect(e.liste.filter((l) => /^(?:Fa[iî]ti|Rive)/.test(l)).join(" | ")).toMatch(/10.*12/);
  });

  it("les deux pans du toit d'ardoise ne coupent pas la petite terrasse en deux", () => {
    const e = articlesDeLaListe("Toiture ardoise 30×20, deux pans, 120 m²\nPetite terrasse zinc joint debout 0,65, rampant 3 m, largeur 4 m, bobine de 650, je façonne\nChantier à Pleubian");
    expect(e.liste.find((l) => /Bobine/.test(l))).toMatch(/· 23 m/);
  });

  it("« autant de l'autre côté » sans nommer la pièce, des mètres dits en lettres", () => {
    const e = articlesDeLaListe("à Pontrieux goutière pvc de 25 gris seize mètres et autant de l'autre côté");
    expect(e.liste.find((l) => /Goutti/.test(l))).toMatch(/· (?:8|9) longueurs de 4 m/);
  });
});

describe("la dictée remise au propre, second passage à la vraie IA", () => {
  it("« Réparation, 18 ardoises » : 18 ardoises et 18 crochets, jamais la surface du toit", () => {
    const e = articlesDeLaListe("Réparation, 18 ardoises 32×22 à remplacer\nSolin au mortier 3 m, à refaire\nChantier à Tréguier");
    expect(e.liste.join(" | ")).toMatch(/32[x×]22 · 18 pièces/);
    expect(e.questions.join(" | ")).not.toMatch(/[Ss]urface/);
  });

  it("les coudes dits après une virgule sont ceux de la descente", () => {
    const e = articlesDeLaListe("Gouttière PVC dév. 25 gris, 32 m\n4 descentes PVC Ø 80 de 2,50 m, 2 coudes par descente\nChantier à Pontrieux");
    expect(e.liste.join(" | ")).toMatch(/Tubes de descente PVC Ø80.* · 3 tubes de 4 m/);
    expect(e.liste.join(" | ")).toMatch(/Coudes de descente PVC Ø80 · 8 pièces/);
  });

  it("les jouées en ardoise s'ajoutent au toit, sans second format demandé", () => {
    const e = articlesDeLaListe("Couverture ardoise 30×20, 85 m², toit compliqué\nChien-assis, jouées en ardoise 3 m² en tout\nChantier à Pléneuf Val André");
    expect(e.liste.filter((l) => /^Ardoises/.test(l))).toHaveLength(1);
    expect(e.questions.join(" | ")).not.toMatch(/Quelle ardoise|format/i);
  });

  it("les liteaux dits avec leur section la gardent, sans contre-liteaux ajoutés", () => {
    const e = articlesDeLaListe("Couverture ardoise 32×22, surface 80 m², liteaux 18×38\nChantier à Plestin-les-Grèves");
    expect(e.liste.join(" | ")).toMatch(/Liteaux 18[x×]38/);
    expect(e.liste.join(" | ")).not.toMatch(/Contre-liteaux/);
  });
});

describe("un devis lu par l'IA", () => {
  const ligne = (ref: string, role: string, designation: string, quantite: string | null, unite: string | null, fournitures: object[]) => ({ ref, role, designation, quantite, unite, fournitures });
  const f = (nom: string, quantite: string | null, unite: string | null, ouvrage: string | null, emplacement: string | null, donnees = {}) => ({ nom, quantite, unite, ouvrage, emplacement, donnees, attend: [], aPreciser: [], precision: null });
  const liste = (lignes: object[], questions: object[] = [], answers = {}) =>
    ecranDeLecture({ ref: referentialFor("roofing")!, lecture: { source: "ia", metier: "roofing", lots: [], fiche: { donnees: [] }, bref: [], questions, contexte: null, notes: [], lignes } as unknown as LectureDevis, answers, preferences: {}, demanderLaCommune: true }).purchase.toBuy.map((b) => `${b.label} · ${b.quantity ?? "?"}`).join(" | ");

  it("une épaisseur demandée par la lecture mais jamais posée reste 0,65 : jamais « 2 × 1 m, mm »", () => {
    const porte = ligne("1", "fourniture_et_pose", "Bande porte-solin zinc façonnée sur place", "5", "ml", [f("Bande porte-solin zinc", "5", "ml", "bande-porte-solin", "porte_solin", { faconnage: "1" })]);
    const q = { cle: "epaisseur_zinc", ligne: null, texte: "Ton zinc, il fait quelle épaisseur ?", unite: "mm", donnee: "épaisseur du zinc", boutons: [{ label: "0,65 mm", valeur: "0.65" }] };
    expect(liste([porte], [q])).toMatch(/Feuilles zinc naturel 2 × 1 m, 0,65 mm/);
  });

  it("« 3 tubes » écrits restent 3 tubes, même lus « 3 u » : rien n'est demandé", () => {
    expect(liste([ligne("1", "fourniture", "Tube descente PVC 80 4 m", "3", "tubes", [f("Tube descente PVC 80 4 m", "3", "u", "descente", "tube")])])).toBe("Tube descente PVC 80 4 m · 3 tubes");
  });
});
