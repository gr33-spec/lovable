/**
 * RETOUR DE GREG (12 novembre 2026, capture de l'assistant) : « Ici, je veux une IA connectée. Quand je parle ça doit
 * retranscrire et convertir en quantitatif, l'IA doit poser des questions si besoin (comme un salarié de comptoir). »
 * Le modèle découpe et questionne ; le CODE garde la règle numéro un : aucune quantité, aucun format, aucun article que
 * l'artisan n'a pas dit.
 */
import { describe, expect, it } from "vitest";
import { ASSISTANT_IA_SYSTEM, PHRASE_PHOTO_CHANTIER, assistantIaDossier, nombresDits, phraseDesConstats, validerAssistantIa, type AssistantIaWire, type EchangeAssistant } from "../src/index.js";

const DICTEE = "J'aurais besoin de 52 m² d'ardoise 32 22 premier choix d'Espagne j'ai besoin d'une gouttière de 25 gouttières à braise";
const dit = (...t: string[]): EchangeAssistant[] => t.map((texte) => ({ de: "artisan", texte }));
const wire = (w: Partial<AssistantIaWire>): AssistantIaWire => ({ nature: "texte", lignes: [], questions: [], message: "", ...w });

describe("l'assistant connecté à l'IA : ce que le code accepte du modèle", () => {
  it("la phrase dictée de la capture : deux articles, la quantité dite, la question du comptoir", () => {
    const r = validerAssistantIa(
      dit(DICTEE),
      wire({
        lignes: [
          { designation: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "52", unite: "m²" },
          { designation: "Gouttière havraise développé 25", quantite: null, unite: null },
        ],
        questions: [{ texte: "Gouttière havraise de 25 : en zinc naturel ou prépatiné ?", choix: ["Zinc naturel", "Zinc prépatiné", "Cuivre"] }],
      }),
    );
    expect(r.lignes).toEqual([
      { libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "52", unite: "m²" },
      { libelle: "Gouttière havraise développé 25", quantite: null, unite: null },
    ]);
    expect(r.questions).toEqual([{ texte: "Gouttière havraise de 25 : en zinc naturel ou prépatiné ?", choix: ["Zinc naturel", "Zinc prépatiné", "Cuivre"], ligne: null }]);
    expect(r.ecartees).toBe(0);
  });

  it("RÈGLE NUMÉRO UN : une quantité non dite tombe ; un format non dit ou un article non dit écarte la ligne", () => {
    const r = validerAssistantIa(
      dit(DICTEE),
      wire({
        lignes: [
          { designation: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: "60", unite: "m²" },
          { designation: "Gouttière havraise développé 33", quantite: "1", unite: "pièces" },
          { designation: "Crochets inox 100 mm", quantite: "950", unite: "pièces" },
          { designation: "Clous cuivre", quantite: null, unite: null },
        ],
      }),
    );
    // 60 n'a pas été dit : la ligne reste, sans quantité ni unité.
    expect(r.lignes).toEqual([{ libelle: "Ardoise naturelle 32×22 Espagne 1er choix", quantite: null, unite: null }]);
    // « 33 » et « 100 » non dits ; « clous » jamais dit.
    expect(r.ecartees).toBe(3);
  });

  it("la réponse de l'artisan à une question compte comme dite (« en 33 », « zinc ») ; pas celle du vendeur", () => {
    const echanges: EchangeAssistant[] = [
      { de: "artisan", texte: "12 mètres de gouttière demi-ronde" },
      { de: "assistant", texte: "Gouttière demi-ronde : quel développé ? 25, 33 ou 40" },
    ];
    const propose = wire({ lignes: [{ designation: "Gouttière demi-ronde zinc développé 33", quantite: "12", unite: "m" }] });
    // Avant sa réponse : « 33 » n'est dit que par le vendeur.
    expect(validerAssistantIa(echanges, propose)).toMatchObject({ lignes: [], ecartees: 1 });
    expect(validerAssistantIa([...echanges, { de: "artisan", texte: "en 33 zinc" }], propose).lignes).toEqual([{ libelle: "Gouttière demi-ronde zinc développé 33", quantite: "12", unite: "m" }]);
  });

  it("un mot corrigé garde le mot de l'artisan (« Lito » → « liteaux ») ; les nombres en lettres et les milliers sont dits", () => {
    expect(validerAssistantIa(dit("36 mètres de Lito"), wire({ lignes: [{ designation: "Liteaux", quantite: "36", unite: "m" }] })).lignes).toEqual([{ libelle: "Liteaux", quantite: "36", unite: "m" }]);
    expect([...nombresDits("deux rouleaux, 1 000 ardoises, zinc de 0,65")].sort((a, b) => a - b)).toEqual([0.65, 2, 1000]);
    expect(validerAssistantIa(dit("deux rouleaux d'écran sous-toiture"), wire({ lignes: [{ designation: "Écran sous-toiture", quantite: "2", unite: "rouleaux" }] })).lignes[0]!.quantite).toBe("2");
  });

  it("les questions : UNE à la fois (Greg, 14 novembre 2026 ; avant : trois au plus) ; la quantité qui manque se demande ; jamais l'adresse, la date ni le prix", () => {
    const r = validerAssistantIa(
      dit("de la gouttière zinc et des descentes"),
      wire({
        lignes: [{ designation: "Gouttière zinc", quantite: null, unite: null }],
        questions: [
          { texte: "À quelle adresse je te livre ?", choix: [] },
          { texte: "Gouttière : quelle longueur, en mètres ?", choix: [] },
          { texte: "Gouttière zinc : quel développé ?", choix: ["25", "33", "40", "", "50", "60", "80", "100"] },
          { texte: "Descente : quel diamètre ?", choix: ["80", "100"] },
          { texte: "Tu veux être livré quand ?", choix: [] },
          { texte: "Gouttière : demi-ronde ou carrée ?", choix: ["Demi-ronde", "Carrée"] },
          { texte: "Descente : zinc ou cuivre ?", choix: ["Zinc", "Cuivre"] },
        ],
      }),
    );
    expect(r.questions.map((q) => q.texte)).toEqual(["Gouttière : quelle longueur, en mètres ?"]);
    // Les choix d'une question gardée : six au plus, jamais un choix vide.
    const choix = validerAssistantIa(dit("de la gouttière zinc"), wire({ lignes: [{ designation: "Gouttière zinc", quantite: null, unite: null }], questions: [{ texte: "Gouttière zinc : quel développé ?", choix: ["25", "33", "40", "", "50", "60", "80", "100"] }] }));
    expect(choix.questions[0]!.choix).toEqual(["25", "33", "40", "50", "60", "80"]);
  });

  it("PHOTO DE TOIT (Greg, 21 décembre 2026 ; avant, le 7 décembre : rien) : ce qui se voit, le nombre de ce qui se compte, jamais une mesure", () => {
    const vue = wire({
      nature: "chantier",
      message: "Sur ta photo, je vois une couverture en ardoise, deux fenêtres de toit, quatre chatières et un faîtage en terre cuite.",
      lignes: [
        { designation: "Couverture ardoise naturelle", quantite: "80", unite: "m²" },
        { designation: "Fenêtres de toit", quantite: "2", unite: "pièces" },
        { designation: "Chatières", quantite: "4", unite: "pièces" },
        { designation: "Faîtage terre cuite", quantite: null, unite: null },
        { designation: "Gouttière zinc 12 m", quantite: "12", unite: "m" },
        { designation: "Ardoise 32x22", quantite: null, unite: null },
      ],
      questions: [
        { texte: "Je ne vois qu'un pan : tu refais aussi l'arrière ?", choix: ["Les deux pans", "Ce pan seulement"] },
        { texte: "Quelle surface fait le toit ?", choix: ["50 m²", "80 m²"] },
        { texte: "Tu changes aussi les gouttières ?", choix: ["Oui", "Non"] },
      ],
    });
    const r = validerAssistantIa(dit("Voici une photo."), vue, { photo: true });
    expect(r.nature).toBe("chantier");
    // La surface et la longueur ne viennent jamais d'une photo ; le format non plus.
    expect(r.lignes).toEqual([
      { libelle: "Couverture ardoise naturelle", quantite: null, unite: null },
      { libelle: "Fenêtres de toit", quantite: "2", unite: "pièces" },
      { libelle: "Chatières", quantite: "4", unite: "pièces" },
      { libelle: "Faîtage terre cuite", quantite: null, unite: null },
      { libelle: "Gouttière zinc", quantite: null, unite: null },
      { libelle: "Ardoise", quantite: null, unite: null },
    ]);
    // La question de surface tombe : elle se pose après, par le moteur.
    expect(r.questions.map((q) => q.texte)).toEqual(["Je ne vois qu'un pan : tu refais aussi l'arrière ?", "Tu changes aussi les gouttières ?"]);
    expect(r.message).toMatch(/^Sur ta photo, je vois/);
    expect(phraseDesConstats(r.lignes.slice(0, 4), ["Les deux pans"])).toBe("Couverture ardoise naturelle, 2 fenêtres de toit, 4 chatières, faîtage terre cuite, les deux pans");
    // Rien de visible : la phrase de toujours, aucune question.
    expect(validerAssistantIa(dit("Voici une photo."), wire({ nature: "chantier", lignes: [], questions: [{ texte: "Tu refais tout ?", choix: ["Oui", "Non"] }] }), { photo: true })).toMatchObject({ lignes: [], questions: [], message: PHRASE_PHOTO_CHANTIER });
  });

  it("PHOTO d'une liste ou d'un devis : rien n'est recopié ici (le document est lu à part) ; sans photo, la nature est « texte »", () => {
    const liste = wire({ nature: "liste", lignes: [{ designation: "Ardoise", quantite: "1000", unite: "pièces" }], message: "C'est une liste de matériaux." });
    expect(validerAssistantIa(dit("voilà"), liste, { photo: true })).toEqual({ nature: "liste", lignes: [], questions: [], message: "C'est une liste de matériaux.", ecartees: 0 });
    expect(validerAssistantIa(dit("12 m de gouttière"), wire({ nature: "chantier", lignes: [{ designation: "Gouttière", quantite: "12", unite: "m" }] })).nature).toBe("texte");
    expect(validerAssistantIa(dit("voilà"), wire({ nature: "texte" }), { photo: true }).nature).toBe("autre");
  });

  it("une question suit SA ligne : son rang est celui de la liste gardée ; la question d'une ligne écartée tombe avec elle (Greg, 12 novembre 2026)", () => {
    const r = validerAssistantIa(
      dit("52 m² d'ardoise et une gouttière"),
      wire({
        lignes: [
          { designation: "Crochets inox", quantite: null, unite: null },
          { designation: "Ardoise", quantite: "52", unite: "m²" },
          { designation: "Gouttière", quantite: null, unite: null },
        ],
        questions: [
          { texte: "Crochets : quelle longueur ?", choix: [], ligne: 0 },
          { texte: "En quelle matière ?", choix: ["Zinc", "Cuivre"], ligne: 2 },
          { texte: "Tu refais toute la couverture ?", choix: ["Oui", "Non"], ligne: null },
        ],
      }),
    );
    expect(r.lignes.map((l) => l.libelle)).toEqual(["Ardoise", "Gouttière"]);
    expect(r.questions).toEqual([
      { texte: "En quelle matière ?", choix: ["Zinc", "Cuivre"], ligne: 1 },
    ]);
  });

  it("L17 (24 décembre 2026) : un ouvrage dit avec sa mesure, jamais une question de quantité sur ce qui s'en calcule", () => {
    const liteaux = { lignes: [{ designation: "Tuile HP10", quantite: "100", unite: "m²" }, { designation: "Liteaux", quantite: null, unite: null }], questions: [{ texte: "Liteaux : quelle longueur, en mètres ?", choix: [], ligne: 1 }, { texte: "Liteaux : quelle section ?", choix: ["27×40", "25×38"], ligne: 1 }] };
    // « tuile HP10, 100 m², avec les liteaux » : le moteur calcule les liteaux ; la question de longueur tombe, celle du comptoir reste.
    expect(validerAssistantIa(dit("du zinc joint debout non pardon de la tuile hp dix cent mètres carrés avec les liteaux"), wire(liteaux)).questions.map((q) => q.texte)).toEqual(["Liteaux : quelle section ?"]);
    expect(validerAssistantIa(dit("tuile HP10 100 m² avec les liteaux"), wire({ ...liteaux, questions: liteaux.questions.slice(0, 1) })).questions).toEqual([]);
    expect(validerAssistantIa(dit("2 pans 8 par 6 en ardoise avec la gouttière"), wire({ lignes: [{ designation: "Gouttière", quantite: null, unite: null }], questions: [{ texte: "Gouttière : combien de mètres ?", choix: [], ligne: 0 }] })).questions).toEqual([]);
    // Une fourniture dite à part d'un ouvrage mesuré garde sa question : rien ne dit que le calcul la tire du toit.
    expect(validerAssistantIa(dit("52 m² d'ardoise et de la gouttière havraise"), wire({ lignes: [{ designation: "Gouttière havraise", quantite: null, unite: null }], questions: [{ texte: "Quelle longueur, en mètres ?", choix: [], ligne: 0 }] })).questions).toHaveLength(1);
    // Une fourniture nue, sans ouvrage ni mesure : la quantité se demande toujours.
    expect(validerAssistantIa(dit("des liteaux"), wire({ lignes: [{ designation: "Liteaux", quantite: null, unite: null }], questions: [{ texte: "Liteaux : quelle longueur, en mètres ?", choix: [], ligne: 0 }] })).questions.map((q) => q.texte)).toEqual(["Liteaux : quelle longueur, en mètres ?"]);
    expect(ASSISTANT_IA_SYSTEM).toMatch(/fourniture nue/);
    expect(ASSISTANT_IA_SYSTEM).toMatch(/ne demande JAMAIS la quantité de ce qui s'en calcule/);
  });

  it("la consigne tient les règles du comptoir ; la conversation part dans l'ordre", () => {
    for (const regle of [/N'ajoute JAMAIS un article/, /N'invente JAMAIS une quantité/, /UNE SEULE question à la fois/, /FLOU, INCOMPLET ou que tu ne reconnais pas/, /Ne la devine jamais/, /Ne demande jamais une adresse/, /Chaque question porte « ligne »/, /une photo ne mesure rien/, /« liste » ou « devis » : ne recopie rien/]) expect(ASSISTANT_IA_SYSTEM).toMatch(regle);
    expect(assistantIaDossier([{ de: "artisan", texte: "12 m de gouttière" }, { de: "assistant", texte: "Quel développé ?" }, { de: "artisan", texte: "33" }])).toBe("ARTISAN : 12 m de gouttière\nVENDEUR : Quel développé ?\nARTISAN : 33");
  });
});
