import { describe, expect, it } from "vitest";
import { ROOFING_REFERENTIAL, supplierTest } from "../src/index.js";
import { CROCHETS_A_AGRAFE, readQuote } from "./support/read-quote.js";
import { REFERENTIEL_COMPLET, readQuoteComplet } from "./support/complet.js";

/**
 * LA RÈGLE DU COMPTOIR (§47.8, retour du fondateur, 2026-10-04) : toute question posée à l'artisan est une question que
 * le vendeur de comptoir du négoce lui poserait pour chiffrer, avec ses mots ; ce qu'il ne demanderait pas (zone,
 * entraxe, pureau, perte) est une hypothèse dite et modifiable. Et une ligne qu'il ne peut pas chiffrer telle quelle
 * est une question manquante.
 */

/** Les seules questions du catalogue couverture, chacune avec la raison pour laquelle Point.P la poserait. */
const COMPTOIR: Record<string, string> = {
  longueur_egout_ardoise: "les mètres de rang d'égout à reprendre, lus sur la ligne (Greg, 13 décembre 2026)",
  surface: "la surface à couvrir, quand le devis ne la donne pas",
  longueur_rives: "les mètres de rive à servir",
  recouvrement_canal: "à trancher par le fondateur : pas de défaut sourcé (tableau du DTU 40.22 non lu)",
  longueur_faitage: "les mètres de faîtage à servir",
  longueur_bande: "les mètres de bande à servir",
  developpe: "« tu la veux en quel développé ? »",
  faconnage: "« je te la plie, ou tu prends du bobineau ? »",
  bacs_longs: "« en un bac ou en plusieurs longueurs ? »",
  aspect_zinc: "« quartz ou anthra ? » quand le devis dit prépatiné sans la teinte",
  nb_cheminees: "le nombre d'abergements",
  perimetre_cheminee: "les dimensions de la souche",
  nb_sorties: "le nombre de sorties",
  diametre_sortie: "« en quel diamètre ? »",
  usage_sortie: "« conduit de fumée ou ventilation ? »",
  support_sortie: "« embase plomb ou platine zinc ? »",
  longueur_gouttiere: "les mètres de gouttière",
  developpe_gouttiere: "« gouttière de 25 ou de 33 ? »",
  // Greg, 20 novembre 2026 (D-2026-024).
  nb_rives_tasseau: "« ton pan finit comment : une rive de chaque côté, une rive et un mur ? » (tasseau de rive ou relevé)",
  nb_rives_jd: "« tes pans finissent comment, de chaque côté ? » (rives en bande zinc, si l'artisan coche la case)",
  longueur_faitiere: "« ton faîtage fait combien de mètres ? » (si la case « Faîtage en faîtières » est cochée)",
  longueur_cheneau: "les mètres de chéneau, quand le devis ne les donne pas",
  developpe_cheneau: "« ton chéneau fait quel développé ? » : la largeur du bobineau",
  fixation_crochet: "« crochets à queue ou bandeau ? »",
  // Greg, 22 novembre 2026 : une fois pour tout le devis, quand il ne le dit pas.
  type_crochet: "« tes crochets d'ardoise : à agrafe ou à pointe ? » quand le devis ne le dit pas",
  feuilles_noue: "« pour la noue, combien de feuilles de zinc te faut-il ? » quand le développé dépasse la feuille ou n'est pas connu (Greg, 23 novembre 2026)",
  feuilles_faitage: "« combien de feuilles de zinc te faut-il ? » pour cette pièce (Greg, 23 novembre 2026)",
  feuilles_aretier: "« combien de feuilles de zinc te faut-il ? » pour cette pièce (Greg, 23 novembre 2026)",
  feuilles_bande: "« combien de feuilles de zinc te faut-il ? » pour cette pièce (Greg, 23 novembre 2026)",
  feuilles_porte_solin: "« combien de feuilles de zinc te faut-il ? » pour cette pièce (Greg, 23 novembre 2026)",
  feuilles_cuivre: "« combien de feuilles de zinc te faut-il ? » pour cette pièce (Greg, 23 novembre 2026)",
  feuilles_cheminee: "« combien de feuilles de zinc te faut-il ? » pour cette pièce (Greg, 23 novembre 2026)",
  zone_vent: "jamais demandée : la zone de vent vient du département du chantier (A-INTEGRER §2, 23 novembre 2026)",
  ecran_sous_toiture: "« écran sous toiture ? » pour compter les chatières, quand le devis ne le dit pas (A-INTEGRER §1, 22 novembre 2026)",
  nb_descentes: "le nombre de naissances et de descentes",
  diametre_descente: "« descente de 80 ou de 100 ? »",
  hauteur_descente: "les mètres de tube",
  qualite_ardoise: "« quelle ardoise ? » (habitude de l'entreprise, demandée une fois)",
  longueur_noue: "les mètres de noue",
  longueur_aretier: "les mètres d'arêtier",
  aretier_matiere: "« arêtier en tuiles ou en zinc ? » quand le devis ne le dit pas",
  nb_aretiers: "le nombre d'abouts d'arêtier",
  developpe_aretier: "« bande de 25 ou de 33 ? »",
  nb_fenetres: "le nombre de fenêtres de toit",
  raccord_couverture: "« raccord pour tuiles ou pour ardoises ? »",
  matiere_gouttiere: "« PVC ou alu ? » (toujours lu : c'est lui qui choisit l'ouvrage)",
  teinte_gouttiere: "« grise, blanche ou sable ? »",
  nb_angles: "« combien d'angles ? »",
  // RÈGLE CHANGÉE (Greg, 8 décembre 2026, check UX point 9 : « une mesure n'est jamais devinée ») : avant, une hypothèse dite
  // pour l'ardoise et la tuile (5,5 m) ; maintenant lue au devis, sinon demandée, comme la longueur des plaques ou des bacs.
  longueur_rampant: "« ton rampant fait combien ? » (ardoise, tuile) ; « tes plaques font quelle longueur ? » (bac acier)",
  // Greg, 25 décembre 2026 : seulement pour un toit dit par sa surface au sol, jamais la pente.
  longueur_toit: "« ton toit fait combien de long ? » (surface dite au sol)",
  pans_du_toit: "« un ou deux pans ? » (surface dite au sol)",
  teinte_bac: "« quel RAL ? »",
  feutre_bac: "« avec ou sans anti-condensation ? »",
  teinte_fc: "« bleu-noir ou noir ? »",
  dauphin: "« un dauphin en pied ? » (réponse du fondateur, 2026-10-05)",
  longueur_plomb: "les mètres de bande de plomb",
  developpe_cuivre: "« ta bande cuivre, en quel développé ? »",
  // Greg, 21 novembre 2026 (soir) : l'égout des ardoises et le remaniage.
  egout_compris: "« tes m² d'ardoise comprennent déjà l'égout et les coupes ? » quand aucune gouttière n'est écrite",
  egout_a_ajouter: "« quelle longueur d'égout ? », seulement après « Non » à la question d'avant",
  ardoises_a_prevoir: "« tu vas remanier : je te prévois des ardoises ? combien ? » (ça dépend de l'état de la toiture)",
  surface_remaniee: "la surface du remaniage, celle de sa ligne (lue, jamais demandée : elle n'entre dans aucune quantité)",
  // Greg, 22 novembre 2026 : le faîtage sur ardoises fibres-ciment.
  faitiere_fc: "« quelle faîtière : demi-ronde, angulaire ou d'aération ? » (faîtage sur ardoises fibres-ciment)",
  faitage_sur_fc: "le faîtage est-il sur une couverture fibres-ciment (lu au devis, jamais demandé)",
};
/** Ce que le comptoir ne demande jamais : une hypothèse, dite et modifiable d'un tap. */
const JAMAIS: readonly string[] = ["zone", "entraxe_supports", "pureau", "epaisseur_zinc", "diametre_crochet", "coudes_par_descente"];

const u = (value: string, unit = "u") => ({ value, unit });
const TEST = [
  { ref: "1", designation: "Couverture zinc à joint debout prépatiné gris quartz 0,65 mm, monopente, rampant 7 m, largeur 13 m", quantity: "91", unit: "m²" },
  { ref: "2", designation: "Voligeage en sapin traité 18×200 mm", quantity: "91", unit: "m²" },
  { ref: "3", designation: "Bande zinc d'égout", quantity: "13", unit: "ml" },
  { ref: "4", designation: "Gouttière zinc demi-ronde", quantity: "13", unit: "ml" },
];
const BREST = [
  { ref: "1", designation: "Couverture en ardoises naturelles 30x22 posées au crochet", quantity: "200", unit: "m²" },
  { ref: "2", designation: "Gouttière demi-ronde zinc développé 33", quantity: "24", unit: "ml" },
];
const keys = (v: ReturnType<typeof readQuote>) => v.questions.map((d) => d.question?.key ?? d.key).sort();

describe("la règle du comptoir (§47.8)", () => {
  it("le catalogue : chaque question est une question de comptoir ; « égout et faîtage, on les ajoute ? » n'en est plus une", () => {
    const asked = new Set<string>();
    const never = new Set<string>();
    for (const w of REFERENTIEL_COMPLET.workItems) {
      // Une donnée que la fiche ne demande jamais (`neverAsk`) n'est pas une question.
      for (const p of w.params) ((p.default && !p.default.unlessText) || p.neverAsk ? never : asked).add(p.key);
    }
    expect([...asked].filter((k) => !COMPTOIR[k])).toEqual([]);
    expect(asked.has("egout_faitage")).toBe(false);
    // Ce que le comptoir ne demande jamais a toujours une hypothèse : jamais une question.
    for (const k of JAMAIS) expect(never.has(k), k).toBe(true);
  });

  it("chantier Test : avant, 4 questions dont « on les ajoute ? » ; après, les 6 questions du comptoir, et l'égout ou le faîtage dans « On ajoute ? »", () => {
    const v = readQuoteComplet(TEST);
    expect(keys(v)).toEqual([
      "param:developpe",
      "param:developpe_gouttiere",
      "param:diametre_descente",
      "param:faconnage@couverture-zinc-joint-debout",
      "param:faconnage@pieces-pliees",
      "param:fixation_crochet",
      // La fiche complète compte les angles de la gouttière ; le calcul les demande dès l'ouverture (Greg, 20 novembre 2026).
      "param:nb_angles",
      "param:nb_descentes",
    ]);
    // Quartz lu au devis : pas de question d'aspect.
    expect(keys(v)).not.toContain("param:aspect_zinc");
  });

  it("chantier Test répondu : chaque ligne porte ce que le comptoir doit savoir (aspect, épaisseur, développé, Ø, pose)", () => {
    const v = readQuoteComplet(TEST, {
      "param:faconnage": u("1"),
      "param:nb_descentes": u("2"),
      "param:developpe": u("330", "mm"),
      "param:developpe_gouttiere": u("33", "cm"),
      "param:fixation_crochet": u("2"),
      "param:diametre_descente": u("80", "mm"),
      // La fiche complète compte aussi les angles de la gouttière (étape « Suggestions », 18 novembre 2026) : aucun ici.
      "param:nb_angles": u("0"),
    });
    expect(v.questions).toEqual([]);
    // §49.1 : dans l'ordre du devis ; les consommables (pointes) ferment la liste.
    expect(v.toBuy.map((b) => b.label)).toEqual([
      "Bobine Quartz-Zinc 0,65 mm, largeur 500 mm",
      "Pattes coulissantes joint debout",
      "Pattes fixes joint debout",
      "Voliges sapin 18×200 mm traité",
      "Feuilles Quartz-Zinc 2 × 1 m, 0,65 mm", // §48.6 : feuilles 2 × 1 m, jamais de bobineau pour une bande ; le nom ne dit plus l'usage (Greg, 17 novembre 2026)
      "Gouttière zinc demi-ronde dév. 33",
      "Crochets de gouttière bandeau dév. 33",
      "Naissances zinc demi-ronde dév. 33 Ø80",
      "Talons de gouttière zinc demi-ronde dév. 33", // la fiche complète (tous les articles) : deux talons par ligne droite (§15) ; pour un artisan, proposés à l'étape « Suggestions »
      "Pointes annelées 2,5 × 28 mm pour pattes de joint debout",
    ]);
    for (const b of v.toBuy) expect(supplierTest(b.label, b.order?.unit ?? null)).toBeNull();
  });

  it("chantier de Brest : la qualité d'ardoise, la pose des crochets, le Ø et le nombre de descentes ; le développé est lu au devis", () => {
    const v = readQuoteComplet(BREST, {}, [], {});
    // Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : aucune question, un
    // crochet par ardoise).
    expect(keys(v)).toEqual(["param:diametre_descente", "param:fixation_crochet", "param:nb_angles", "param:nb_descentes", "param:qualite_ardoise", "param:type_crochet@crochets-ardoise"]);
    // Un devis qui dit tout ne pose aucune question.
    const complet = readQuoteComplet(
      [
        { ref: "1", designation: "Couverture en ardoises naturelles d'Espagne 1er choix 30x22 posées au crochet", quantity: "200", unit: "m²" },
        { ref: "2", designation: "Gouttière demi-ronde zinc développé 33, crochets bandeau, 2 descentes Ø80", quantity: "24", unit: "ml" },
      ],
      // La fiche complète compte aussi les angles (aucun ici), que le devis ne dit pas ; ni le type de crochet (Greg, 22 novembre
      // 2026) : répondu « À agrafe ».
      { "param:nb_angles": u("0"), ...CROCHETS_A_AGRAFE },
      [],
      {},
    );
    expect(complet.questions).toEqual([]);
    expect(complet.toBuy.map((b) => b.label)).toEqual(
      expect.arrayContaining(["Ardoises naturelles Espagne 1er choix 30×22", "Crochets d'ardoise inox à agrafe standard, longueur 10 cm", "Crochets d'ardoise inox à pointe standard, longueur 10 cm", "Gouttière zinc demi-ronde dév. 33", "Naissances zinc demi-ronde dév. 33 Ø80"]),
    );
  });

  it("l'aspect du zinc : lu au devis (quartz, anthra), naturel quand rien n'est dit (hypothèse), demandé quand le devis dit « prépatiné » sans la teinte", () => {
    const zinc = (designation: string) => readQuoteComplet([{ ref: "1", designation, quantity: "91", unit: "m²" }], { "param:faconnage": u("1"), "param:longueur_rampant": { value: "5.5", unit: "m" } });
    expect(zinc("Couverture zinc joint debout anthra-zinc").toBuy[0]!.label).toBe("Bobine Anthra-Zinc 0,65 mm, largeur 500 mm");
    const nature = zinc("Couverture zinc joint debout");
    expect(nature.toBuy[0]!.label).toBe("Bobine zinc naturel 0,65 mm, largeur 500 mm");
    expect(nature.assumptions.map((a) => a.key)).toContain("param:aspect_zinc");
    // « prépatiné » sans la teinte : c'est la lecture (§51.5) qui pose la question, plus une règle de mots en code.
  });
});
