import { describe, expect, it } from "vitest";
import { appliquerLeTour, calculerLaListe, ficheVide, lireSansIa, remplirParLeCode, sansAccent, type FichePacks, type LigneDeListe, type ListeDePacks, type TourDePack } from "../../src/packs/index.js";
import { PACK_PLOMBERIE } from "../../src/packs/plomberie/pack.js";

const P = [PACK_PLOMBERIE];

/** Un ouvrage posé d'un coup ; `inconnus` : ce à quoi l'artisan a répondu « je ne sais pas ». */
function calc(ouvrage: string, donnees: Record<string, number | string>, inconnus: string[] = []): ListeDePacks {
  const fiche: FichePacks = ficheVide();
  fiche.ouvrages.push({ n: 1, pack: PACK_PLOMBERIE.id, ouvrage, donnees, inconnus, confirmes: [] });
  return calculerLaListe(P, fiche);
}

const ligne = (l: ListeDePacks, mot: RegExp): LigneDeListe | undefined => l.lignes.find((x) => mot.test(x.designation));

/** Un tour SANS IA : la réponse directe d'abord, sinon la lecture par le code. */
const dire = (fiche: FichePacks, message: string): TourDePack => appliquerLeTour(P, fiche, message, lireSansIa(P, fiche, message) ?? remplirParLeCode(P, fiche, message));
const jouer = (phrases: string[]): TourDePack => phrases.reduce<TourDePack>((t, p) => dire(t.fiche, p), { fiche: ficheVide(), reponse: "", question: null, liste: calculerLaListe(P, ficheVide()), refus: [] });

describe("pack plomberie : les tubes, à la longueur dite", () => {
  it("cuivre écroui : la longueur dite ÷ 4 m par barre, les raccords au nombre dit", () => {
    // 13 m ÷ 4 m = 3,25 → 4 barres. 6 coudes et 2 tés dits : 6 et 2. Aucun manchon dit : aucune ligne.
    const l = calc("tube-cuivre", { diametre: "14", longueur: 13, presentation: "barre", coudes: 6, tes: 2 });
    expect(ligne(l, /^Tube cuivre écroui Ø 14 \(diamètre extérieur\)$/)?.texte).toBe("4 barres de 4 m");
    expect(ligne(l, /^Coudes pour tube cuivre Ø 14/)?.quantite).toBe(6);
    expect(ligne(l, /^Tés pour tube cuivre Ø 14/)?.quantite).toBe(2);
    expect(ligne(l, /^Manchons/)).toBeUndefined();
    expect(ligne(l, /^Coudes/)?.aPreciser).toMatch(/à souder, à sertir, à visser/);
    expect(l.lignes).toHaveLength(3);
  });

  it("cuivre : 8 m pile = 2 barres ; avec 10 % de chute dits, 8,8 m = 3 barres, et la perte se lit dans le calcul", () => {
    // 8 ÷ 4 = 2 barres. 8 × 1,10 = 8,8 m ÷ 4 = 2,2 → 3 barres.
    expect(ligne(calc("tube-cuivre", { diametre: "16", longueur: 8, presentation: "barre" }), /^Tube cuivre/)?.quantite).toBe(2);
    const marge = ligne(calc("tube-cuivre", { diametre: "16", longueur: 8, presentation: "barre", marge: 10 }), /^Tube cuivre/)!;
    expect(marge.quantite).toBe(3);
    expect(marge.calcul).toMatch(/\+ 10 % de perte = 8,8 m/);
  });

  it("cuivre recuit : au mètre tant que la couronne n'est pas dite ; en couronnes quand elle l'est", () => {
    // 12,5 m, couronne non dite → 13 m, longueur de couronne à préciser. Couronne de 25 m dite : 30 ÷ 25 = 1,2 → 2.
    const sans = ligne(calc("tube-cuivre", { diametre: "12", longueur: 12.5, presentation: "couronne" }), /^Tube cuivre recuit Ø 12/)!;
    expect(sans.texte).toBe("13 m");
    expect(sans.aPreciser).toMatch(/Longueur de couronne : à préciser avec ton négoce/);
    const avec = ligne(calc("tube-cuivre", { diametre: "12", longueur: 30, presentation: "couronne", couronne: "25" }), /^Tube cuivre recuit/)!;
    expect(avec.texte).toBe("2 couronnes de 25 m");
    expect(avec.aPreciser).toBeUndefined();
  });

  it("cuivre, l'artisan ne sait pas : pas de longueur, pas de quantité ; pas de diamètre ni de présentation, rien d'inventé", () => {
    const l = calc("tube-cuivre", {}, ["diametre", "longueur", "presentation"]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.quantite).toBeNull();
    expect(l.lignes[0]!.designation).toBe("Tube cuivre Ø à préciser (diamètre extérieur)");
    expect(l.lignes[0]!.aPreciser).toMatch(/Quantité à préciser avec ton négoce.*longueur de tube.*écroui en barres ou recuit en couronne/);
    // La longueur dite sans savoir barres ou couronne : au mètre, jamais un nombre de barres supposé.
    expect(ligne(calc("tube-cuivre", { diametre: "14", longueur: 9 }, ["presentation"]), /^Tube cuivre Ø 14/)?.texte).toBe("9 m");
  });

  it("PER : au mètre, gaine et couronne à préciser tant qu'elles ne sont pas dites", () => {
    // 35 m dits → 35 m. Gaine et couronne non dites : à préciser.
    const l = calc("tube-per", { diametre: "16", longueur: 35 });
    expect(ligne(l, /^Tube PER Ø 16$/)?.texte).toBe("35 m");
    expect(ligne(l, /^Tube PER/)?.aPreciser).toMatch(/Nu ou gainé \(bleu, rouge\), longueur de couronne : à préciser avec ton négoce/);
    expect(l.rappels).toContain("Coudes, tés, manchons et raccords : je ne compte que ceux que tu me dis.");
    expect(l.rappels.some((r) => /sans marge de chute/.test(r))).toBe(true);
  });

  it("PER gainé bleu en couronnes de 50 m : 120 m ÷ 50 = 2,4 → 3 couronnes ; 8 manchons dits = 8", () => {
    const l = calc("tube-per", { diametre: "16", longueur: 120, gaine: "bleu", couronne: "50", manchons: 8 });
    expect(ligne(l, /^Tube PER Ø 16 gainé bleu$/)?.texte).toBe("3 couronnes de 50 m");
    expect(ligne(l, /^Tube PER/)?.aPreciser).toBeUndefined();
    expect(ligne(l, /^Manchons pour tube PER Ø 16/)?.quantite).toBe(8);
    expect(l.rappels).not.toContain("Coudes, tés, manchons et raccords : je ne compte que ceux que tu me dis.");
  });

  it("PER, l'artisan ne sait pas la longueur : la ligne sort sans quantité", () => {
    const l = calc("tube-per", { diametre: "20" }, ["longueur"]);
    expect(ligne(l, /^Tube PER Ø 20/)?.quantite).toBeNull();
    expect(ligne(l, /^Tube PER/)?.etat).toBe("a_preciser");
  });

  it("multicouche : 42,5 m → 43 m au mètre ; en couronnes de 25 m, 42,5 ÷ 25 = 1,7 → 2", () => {
    expect(ligne(calc("tube-multicouche", { diametre: "20", longueur: 42.5 }), /^Tube multicouche Ø 20$/)?.texte).toBe("43 m");
    expect(ligne(calc("tube-multicouche", { diametre: "26", longueur: 42.5, couronne: "25", gaine: "nu" }), /^Tube multicouche Ø 26 nu$/)?.texte).toBe("2 couronnes de 25 m");
  });

  it("multicouche, l'artisan ne sait ni le diamètre ni la longueur : rien de compté", () => {
    const l = calc("tube-multicouche", { coudes: 4 }, ["diametre", "longueur"]);
    expect(ligne(l, /^Tube multicouche Ø à préciser/)?.quantite).toBeNull();
    // Les coudes dits restent dits : 4.
    expect(ligne(l, /^Coudes pour tube multicouche Ø à préciser/)?.quantite).toBe(4);
  });

  it("évacuation PVC : barres de 4 m ; coudes, culottes au nombre dit", () => {
    // 9 m ÷ 4 = 2,25 → 3 barres. 4 coudes, 1 culotte dits.
    const l = calc("evacuation-pvc", { diametre: "100", longueur: 9, coudes: 4, culottes: 1 });
    expect(ligne(l, /^Tube PVC d'évacuation Ø 100$/)?.texte).toBe("3 barres de 4 m");
    expect(ligne(l, /^Tube PVC/)?.calcul).toBe("9 m de tube, comme tu l'as dit = 9 m ; → 3 barres de 4 m");
    expect(ligne(l, /^Coudes pour tube PVC d'évacuation Ø 100/)?.quantite).toBe(4);
    expect(ligne(l, /^Culottes pour tube PVC/)?.texte).toBe("1 pièce");
    expect(l.rappels).toContain("Colle PVC, décapant et colliers : à voir avec ton négoce.");
  });

  it("deux évacuations du même diamètre s'additionnent AVANT l'arrondi ; deux diamètres restent deux lignes", () => {
    // 3 m + 3 m de Ø 40 = 6 m → 2 barres (et non 1 + 1 par hasard : 5 + 5 = 10 m → 3 barres, pas 4).
    const fiche = ficheVide();
    fiche.ouvrages.push({ n: 1, pack: "plomberie", ouvrage: "evacuation-pvc", donnees: { diametre: "40", longueur: 5 }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 2, pack: "plomberie", ouvrage: "evacuation-pvc", donnees: { diametre: "40", longueur: 5 }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 3, pack: "plomberie", ouvrage: "evacuation-pvc", donnees: { diametre: "32", longueur: 2 }, inconnus: [], confirmes: [] });
    const l = calculerLaListe(P, fiche);
    expect(ligne(l, /Ø 40$/)?.texte).toBe("3 barres de 4 m");
    expect(ligne(l, /Ø 32$/)?.texte).toBe("1 barre de 4 m");
  });

  it("évacuation, l'artisan ne sait pas : sans longueur, pas de barres", () => {
    expect(ligne(calc("evacuation-pvc", { diametre: "40" }, ["longueur"]), /^Tube PVC d'évacuation Ø 40/)?.quantite).toBeNull();
  });
});

describe("pack plomberie : les appareils, à la quantité dite", () => {
  it("WC à poser : la quantité dite, la pipe seulement sur un oui", () => {
    // 2 WC dits → 2 ; pipe oui → 2 pipes (une par WC).
    const oui = calc("wc", { nombre: 2, type: "poser", pipe: "oui" });
    expect(ligne(oui, /^WC à poser \(cuvette et réservoir\)$/)?.quantite).toBe(2);
    expect(ligne(oui, /^Pipe de raccordement de WC$/)?.quantite).toBe(2);
    const non = calc("wc", { nombre: 2, type: "poser", pipe: "non" });
    expect(non.lignes).toHaveLength(1);
  });

  it("WC suspendu : une ligne, 3 dits = 3, jamais de pipe", () => {
    const l = calc("wc", { nombre: 3, type: "suspendu" });
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.designation).toBe("WC suspendu (bâti-support, cuvette, plaque de commande)");
    expect(l.lignes[0]!.texte).toBe("3 pièces");
    expect(l.lignes[0]!.aPreciser).toMatch(/vendus en pack ou séparément : à préciser avec ton négoce/);
  });

  it("WC, l'artisan ne sait pas : ni nombre ni type inventés", () => {
    const l = calc("wc", {}, ["nombre", "type"]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.designation).toBe("WC, à poser ou suspendu : à préciser");
    expect(l.lignes[0]!.quantite).toBeNull();
  });

  it("lavabo, vasque, lave-mains : une ligne à son nom, à la quantité dite", () => {
    expect(ligne(calc("lavabo", { nombre: 2, genre: "vasque" }), /^Vasque$/)?.quantite).toBe(2);
    expect(ligne(calc("lavabo", { nombre: 1, genre: "lave-mains" }), /^Lave-mains$/)?.texte).toBe("1 pièce");
    const l = calc("lavabo", { nombre: 1, genre: "lavabo" });
    expect(l.lignes).toHaveLength(1);
    expect(l.rappels[0]).toMatch(/Robinetterie, bonde, siphon/);
  });

  it("lavabo, l'artisan ne sait pas combien : sans quantité", () => {
    const l = calc("lavabo", { genre: "lavabo" }, ["nombre"]);
    expect(ligne(l, /^Lavabo$/)?.quantite).toBeNull();
    expect(ligne(calc("lavabo", { nombre: 1 }, ["genre"]), /^Lavabo ou vasque : à préciser$/)?.quantite).toBe(1);
  });

  it("receveur : les dimensions dites font la désignation, dans le même ordre quel que soit le sens dit", () => {
    // 1 receveur 90 × 120 dit « longueur 90, largeur 120 » = le même article que 120 × 90.
    expect(ligne(calc("receveur", { nombre: 1, longueur: 90, largeur: 120 }), /^Receveur de douche 120 × 90 cm$/)?.quantite).toBe(1);
    expect(ligne(calc("receveur", { nombre: 2, longueur: 80, largeur: 80 }), /^Receveur de douche 80 × 80 cm$/)?.quantite).toBe(2);
  });

  it("receveur, l'artisan ne sait pas les dimensions : la quantité dite reste, les dimensions sont à préciser", () => {
    const l = calc("receveur", { nombre: 1, longueur: 90 }, ["largeur"]);
    expect(l.lignes[0]!.designation).toBe("Receveur de douche, dimensions à préciser");
    expect(l.lignes[0]!.quantite).toBe(1);
    expect(calc("receveur", {}, ["nombre", "longueur", "largeur"]).lignes[0]!.quantite).toBeNull();
  });

  it("baignoire : à ses dimensions, une ligne", () => {
    expect(ligne(calc("baignoire", { nombre: 1, longueur: 170, largeur: 70 }), /^Baignoire 170 × 70 cm$/)?.quantite).toBe(1);
    const l = calc("baignoire", { nombre: 2, longueur: 160, largeur: 75 });
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.texte).toBe("2 pièces");
    expect(l.rappels[0]).toMatch(/Vidage, pieds, tablier/);
  });

  it("baignoire, l'artisan ne sait pas : rien d'inventé", () => {
    const l = calc("baignoire", {}, ["nombre", "longueur", "largeur"]);
    expect(l.lignes[0]!.designation).toBe("Baignoire, dimensions à préciser");
    expect(l.lignes[0]!.quantite).toBeNull();
  });

  it("évier : la quantité dite ; les bacs dits entrent dans la désignation, sinon ils sont à préciser", () => {
    const deux = calc("evier", { nombre: 1, bacs: "2" });
    expect(ligne(deux, /^Évier 2 bacs$/)?.quantite).toBe(1);
    expect(ligne(deux, /^Évier/)?.aPreciser).not.toMatch(/nombre de bacs/i);
    const sans = calc("evier", { nombre: 3 });
    expect(ligne(sans, /^Évier$/)?.quantite).toBe(3);
    expect(ligne(sans, /^Évier$/)?.aPreciser).toMatch(/Nombre de bacs, matière, dimensions/);
  });

  it("évier, l'artisan ne sait pas combien : sans quantité", () => {
    expect(calc("evier", {}, ["nombre"]).lignes[0]!.quantite).toBeNull();
  });

  it("chauffe-eau : type et capacité dits dans la désignation ; le groupe de sécurité seulement sur un oui", () => {
    // 1 chauffe-eau dit → 1 ; groupe oui → 1 (un par chauffe-eau).
    const oui = calc("chauffe-eau", { nombre: 1, type: "electrique", capacite: 200, groupe: "oui", pose: "vertical" });
    expect(ligne(oui, /^Chauffe-eau électrique, 200 L, vertical mural$/)?.quantite).toBe(1);
    expect(ligne(oui, /^Groupe de sécurité pour chauffe-eau$/)?.quantite).toBe(1);
    const non = calc("chauffe-eau", { nombre: 2, type: "thermodynamique", capacite: 270, groupe: "non" });
    expect(non.lignes).toHaveLength(1);
    expect(non.lignes[0]!.designation).toBe("Chauffe-eau thermodynamique, 270 L");
    expect(non.lignes[0]!.quantite).toBe(2);
    expect(non.lignes[0]!.aPreciser).toMatch(/pose \(vertical mural, horizontal ou sur socle\)/);
  });

  it("chauffe-eau, l'artisan ne sait pas : capacité et type à préciser, jamais supposés ; pas de groupe sans oui", () => {
    const l = calc("chauffe-eau", { nombre: 1 }, ["type", "capacite", "groupe"]);
    expect(l.lignes).toHaveLength(1);
    expect(l.lignes[0]!.designation).toBe("Chauffe-eau (électrique ou thermodynamique : à préciser), capacité à préciser");
    expect(l.lignes[0]!.quantite).toBe(1);
  });

  it("nourrice : le nombre dit, les départs dits dans la désignation ; deux modèles = deux lignes", () => {
    expect(ligne(calc("nourrice", { nombre: 2, departs: 4 }), /^Nourrice \(collecteur\) 4 départs$/)?.quantite).toBe(2);
    const fiche = ficheVide();
    fiche.ouvrages.push({ n: 1, pack: "plomberie", ouvrage: "nourrice", donnees: { nombre: 1, departs: 4 }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 2, pack: "plomberie", ouvrage: "nourrice", donnees: { nombre: 1, departs: 6 }, inconnus: [], confirmes: [] });
    fiche.ouvrages.push({ n: 3, pack: "plomberie", ouvrage: "nourrice", donnees: { nombre: 2, departs: 6 }, inconnus: [], confirmes: [] });
    const l = calculerLaListe(P, fiche);
    expect(ligne(l, /4 départs$/)?.quantite).toBe(1);
    // 1 + 2 nourrices 6 départs = 3.
    expect(ligne(l, /6 départs$/)?.quantite).toBe(3);
  });

  it("nourrice, l'artisan ne sait pas les départs : la quantité dite reste, les départs sont à préciser", () => {
    const l = calc("nourrice", { nombre: 1 }, ["departs"]);
    expect(l.lignes[0]!.designation).toBe("Nourrice (collecteur) nombre de départs à préciser");
    expect(l.lignes[0]!.quantite).toBe(1);
  });

  it("vannes d'arrêt : le nombre dit, le diamètre au négoce", () => {
    expect(ligne(calc("vanne-arret", { nombre: 6 }), /^Vanne d'arrêt$/)?.texte).toBe("6 pièces");
    expect(ligne(calc("vanne-arret", { nombre: 1 }), /^Vanne d'arrêt$/)?.aPreciser).toMatch(/Diamètre, raccordement/);
  });

  it("vannes, l'artisan ne sait pas combien : sans quantité", () => {
    expect(calc("vanne-arret", {}, ["nombre"]).lignes[0]!.quantite).toBeNull();
  });
});

describe("pack plomberie : la conversation sans IA", () => {
  it("l'artisan pressé dit tout d'un coup : aucune question, la liste sort", () => {
    const t = jouer(["24 m de tube cuivre de 12/14 en barres, 8 coudes et 3 tés"]);
    expect(t.question).toBeNull();
    // 24 ÷ 4 = 6 barres ; « 12/14 » = Ø 14 extérieur.
    expect(ligne(t.liste, /^Tube cuivre écroui Ø 14/)?.texte).toBe("6 barres de 4 m");
    expect(ligne(t.liste, /^Coudes/)?.quantite).toBe(8);
    expect(ligne(t.liste, /^Tés/)?.quantite).toBe(3);
  });

  it("l'artisan pressé, deux ouvrages dans la phrase : PVC et WC", () => {
    let t = jouer(["9 m de tuyau pvc de 100 avec 4 coudes, et 2 wc suspendus"]);
    // Le nombre collé devant le nom du deuxième ouvrage (« et 2 wc ») est le sien : rien à redemander.
    expect(t.question).toBeNull();
    expect(ligne(t.liste, /^Tube PVC d'évacuation Ø 100$/)?.texte).toBe("3 barres de 4 m");
    expect(ligne(t.liste, /^Coudes pour tube PVC/)?.quantite).toBe(4);
    expect(ligne(t.liste, /^WC suspendu/)?.quantite).toBe(2);
    // Il change d'avis : la valeur se corrige, la liste suit.
    t = appliquerLeTour(P, t.fiche, "non finalement 3 wc", { ouvrages: [{ n: 2, pack: "plomberie", ouvrage: "wc", donnees: [{ cle: "nombre", valeurs: ["3"] }] }] });
    expect(t.reponse).toMatch(/Je corrige/);
    expect(ligne(t.liste, /^WC suspendu/)?.quantite).toBe(3);
  });

  it("le diamètre se lit comme on le dit : « de 16 », « 16x2 », « 14/16 », et un nombre de pièces n'est jamais un diamètre", () => {
    expect(jouer(["30 m de per de 16 avec 20 coudes"]).fiche.ouvrages[0]!.donnees).toMatchObject({ diametre: "16", longueur: 30, coudes: 20 });
    expect(jouer(["50 m de multicouche 16x2"]).fiche.ouvrages[0]!.donnees).toMatchObject({ diametre: "16", longueur: 50 });
    expect(jouer(["10 m de tube cuivre de 14/16"]).fiche.ouvrages[0]!.donnees).toMatchObject({ diametre: "16", longueur: 10 });
    // « 25 coudes » n'est pas une couronne de 25 m ; « couronnes de 50 » en est une.
    const d = jouer(["60 m de per de 16 gainé rouge en couronnes de 50, 25 coudes"]).fiche.ouvrages[0]!.donnees;
    expect(d).toMatchObject({ diametre: "16", longueur: 60, gaine: "rouge", couronne: "50", coudes: 25 });
  });

  it("une taille n'est jamais prise pour un nombre d'appareils", () => {
    // « chauffe-eau de 200 », « receveur 90 par 90 », « vasque de 80 », « vanne de 16 » : la taille n'est jamais le nombre
    // d'appareils. « un », « une » devant l'appareil dit qu'il y en a un.
    for (const phrase of ["un chauffe-eau de 200", "un receveur 90 par 90", "une vasque de 80", "une vanne de 16", "une baignoire 170 par 70"]) {
      const t = jouer([phrase]);
      expect(t.fiche.ouvrages[0]!.donnees.nombre, phrase).toBe(1);
    }
    for (const phrase of ["chauffe-eau de 200", "vanne de 16", "vasque de 80"]) expect(jouer([phrase]).fiche.ouvrages[0]!.donnees.nombre, phrase).toBeUndefined();
    // « une nourrice 4 départs » : 4 départs, et UNE nourrice (« une » lu par le code).
    expect(jouer(["une nourrice 4 départs"]).fiche.ouvrages[0]!.donnees).toEqual({ departs: 4, nombre: 1 });
  });

  it("l'artisan perdu est guidé une question à la fois, sans rien redemander", () => {
    let t = jouer(["je refais une salle de bain"]);
    expect(t.question?.texte).toBe("Qu'est-ce que tu as à poser en plomberie ?");
    expect(t.question?.boutons).toContain("WC");
    const posees: string[] = [t.question!.texte];
    t = dire(t.fiche, "WC");
    const reponses: [RegExp, string][] = [
      [/Combien de WC/, "1"],
      [/poser ou suspendu/, "À poser"],
      [/pipe/, "Oui"],
    ];
    for (let i = 0; i < 6 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([q]) => q.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(t.question).toBeNull();
    expect(posees).toHaveLength(4);
    expect(new Set(posees).size).toBe(posees.length);
    expect(ligne(t.liste, /^WC à poser/)?.quantite).toBe(1);
    expect(ligne(t.liste, /^Pipe de raccordement de WC/)?.quantite).toBe(1);

    // Il ajoute l'évacuation, puis ne sait pas le diamètre : rien n'est inventé.
    t = dire(t.fiche, "et 6 m d'évacuation pvc");
    expect(t.question?.texte).toMatch(/Quel diamètre de PVC : 32, 40, 50 ou 100 \?$/);
    expect(t.question?.boutons).toEqual(["Ø 32", "Ø 40", "Ø 50", "Ø 100", "Je ne sais pas"]);
    t = dire(t.fiche, "Je ne sais pas");
    expect(t.question).toBeNull();
    // 6 m ÷ 4 = 1,5 → 2 barres, diamètre à préciser.
    expect(ligne(t.liste, /^Tube PVC d'évacuation Ø à préciser$/)?.texte).toBe("2 barres de 4 m");
  });

  it("l'artisan perdu avec un chauffe-eau : quatre questions, « cumulus » dit déjà électrique", () => {
    let t = jouer(["faut que je change le cumulus"]);
    const posees: string[] = [];
    const reponses: [RegExp, string][] = [
      [/Combien de chauffe-eau/, "1"],
      [/capacité, en litres/, "200"],
      [/groupe de sécurité/, "Oui"],
    ];
    for (let i = 0; i < 6 && t.question; i += 1) {
      posees.push(t.question.texte);
      const r = reponses.find(([q]) => q.test(t.question!.texte))?.[1];
      expect(r, t.question.texte).toBeDefined();
      t = dire(t.fiche, r!);
    }
    expect(posees).toHaveLength(3);
    expect(ligne(t.liste, /^Chauffe-eau électrique, 200 L$/)?.quantite).toBe(1);
    expect(ligne(t.liste, /^Groupe de sécurité/)?.quantite).toBe(1);
  });

  it("une valeur hors du vraisemblable se confirme sans bloquer", () => {
    let t = jouer(["900 m de multicouche de 16"]);
    expect(t.question?.texte).toMatch(/900 m, c'est inhabituel/);
    t = dire(t.fiche, "Oui, je garde");
    expect(t.question).toBeNull();
    expect(ligne(t.liste, /^Tube multicouche Ø 16/)?.texte).toBe("900 m");
  });

  it("RIEN N'EST INVENTÉ : une valeur que l'artisan n'a pas dite est jetée, même rendue par l'IA", () => {
    const t = appliquerLeTour(P, ficheVide(), "un lavabo et du per", {
      ouvrages: [
        { pack: "plomberie", ouvrage: "lavabo", donnees: [{ cle: "nombre", valeurs: ["1"] }, { cle: "genre", valeurs: ["lavabo"] }] },
        { pack: "plomberie", ouvrage: "tube-per", donnees: [{ cle: "longueur", valeurs: ["8.4"] }, { cle: "diametre", valeurs: ["16"] }, { cle: "coudes", valeurs: ["4"] }] },
      ],
    });
    expect(t.fiche.ouvrages[0]!.donnees).toEqual({ nombre: 1, genre: "lavabo" });
    expect(t.fiche.ouvrages[1]!.donnees).toEqual({});
    expect(t.refus).toHaveLength(3);
  });
});

/** Les vérifications de `conformite.test.ts`, appliquées au seul pack plomberie. */
const MARQUES = /\b(?:placo(?:platre)?|knauf|isover|siniat|ursa|rockwool|velux|legrand|schneider|hager|weber|parexlanko|lafarge|vicat|geberit|grohe|nicoll|wavin|somfy|tollens|zolpan|dulux|ripolin|vmzinc|rheinzink|wurth|spit|fischer|simpson|sika|bostik|tarkett|gerflor|soprema|siplast|atlantic|thermor|wago|rehau|comap|pam|bubendorff|k-?line|lapeyre|placomix|optima|stil|prégy|pregy|henco|griffon|jacob delafon|roca|villeroy|sauter|chaffoteaux|ariston)\b/i;

describe("pack plomberie : le contrat commun", () => {
  const p = PACK_PLOMBERIE;

  it("identifiants uniques, mots en minuscules sans accent, questions courtes finissant par « ? »", () => {
    expect(p.lexique.length).toBeGreaterThanOrEqual(12);
    expect(p.lexique.length).toBeLessThanOrEqual(25);
    expect(new Set(p.ouvrages.map((o) => o.id)).size).toBe(p.ouvrages.length);
    const mots = p.ouvrages.flatMap((o) => o.mots);
    expect(new Set(mots).size, "un mot ne déclenche qu'un ouvrage").toBe(mots.length);
    for (const o of p.ouvrages) {
      expect(o.mots.length, o.id).toBeGreaterThan(0);
      for (const m of o.mots) expect(m, o.id).toBe(sansAccent(m));
      expect(new Set(o.champs.map((c) => c.cle)).size, o.id).toBe(o.champs.length);
      expect(o.besoins.length, o.id).toBeGreaterThan(0);
      expect(o.champs.filter((c) => !c.facultatif).length, `${o.id} : champs obligatoires`).toBeLessThanOrEqual(6);
      for (const c of o.champs) {
        expect(c.question.trim().endsWith("?"), `${o.id}.${c.cle} : ${c.question}`).toBe(true);
        expect(c.question.length, `${o.id}.${c.cle}`).toBeLessThanOrEqual(110);
        expect(c.question, `${o.id}.${c.cle}`).not.toMatch(/quelle quantité/i);
        for (const m of c.mots ?? []) expect(m, `${o.id}.${c.cle}`).toBe(sansAccent(m));
        if (c.type === "choix") {
          expect((c.choix ?? []).length, `${o.id}.${c.cle}`).toBeGreaterThanOrEqual(2);
          expect((c.choix ?? []).length, `${o.id}.${c.cle}`).toBeLessThanOrEqual(5);
          for (const x of c.choix ?? []) {
            expect(x.mots.length, `${o.id}.${c.cle}=${x.valeur}`).toBeGreaterThan(0);
            for (const m of x.mots) expect(m, `${o.id}.${c.cle}=${x.valeur}`).toBe(sansAccent(m));
          }
        } else expect(c.unite, `${o.id}.${c.cle}`).toBeDefined();
      }
      for (const r of o.besoins) for (const d of r.depend) expect(o.champs.find((c) => c.cle === d)?.type, `${o.id} : dépend de ${d}`).toBe("nombre");
      const rappels = typeof o.rappels === "function" ? o.rappels({}) : (o.rappels ?? []);
      expect(rappels.length, `${o.id} : rappels`).toBeLessThanOrEqual(3);
      for (const r of rappels) expect(r, o.id).not.toMatch(/il faut|obligatoire|\bDTU\b|norme/i);
    }
  });

  it("aucune marque, ni « undefined », ni quantité sur du vide, quand l'artisan ne sait rien", () => {
    for (const o of p.ouvrages) {
      const l = calc(o.id, {}, o.champs.map((c) => c.cle));
      expect(l.lignes.length, o.id).toBeGreaterThan(0);
      for (const x of l.lignes) {
        const texte = `${x.designation} | ${x.texte} | ${x.calcul} | ${x.aPreciser ?? ""}`;
        expect(texte, o.id).not.toMatch(/undefined|NaN|null|\[object/);
        expect(texte, o.id).not.toMatch(MARQUES);
        expect(texte, o.id).not.toMatch(/(?<![a-zà-ÿ])(?:lot|forfait|ensemble)(?![a-zà-ÿ])/i);
        expect(x.quantite, `${o.id} : ${x.designation}`).toBeNull();
      }
      for (const r of l.rappels) expect(r).not.toMatch(MARQUES);
    }
  });

  it("chaque choix donne une liste propre : ni marque ni trou, une quantité entière positive", () => {
    for (const o of p.ouvrages) {
      const choix = o.champs.filter((c) => c.type === "choix");
      const variantes = choix.length === 0 ? [{}] : choix.flatMap((c) => (c.choix ?? []).map((x) => ({ [c.cle]: x.valeur })));
      for (const v of variantes) {
        const donnees: Record<string, number | string> = {};
        for (const c of o.champs) donnees[c.cle] = c.type === "choix" ? ((v as Record<string, string>)[c.cle] ?? c.choix![0]!.valeur) : c.cle === "marge" ? 10 : 7;
        for (const x of calc(o.id, donnees).lignes) {
          const ou = `${o.id} ${JSON.stringify(v)} : ${x.designation}`;
          expect(`${x.designation} ${x.texte} ${x.calcul} ${x.aPreciser ?? ""}`, ou).not.toMatch(/undefined|NaN|null|\[object|Infinity/);
          expect(`${x.designation} ${x.texte}`, ou).not.toMatch(MARQUES);
          expect(Number.isInteger(x.quantite), ou).toBe(true);
          expect(x.quantite, ou).toBeGreaterThan(0);
        }
      }
    }
  });
});
