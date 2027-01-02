import { describe, expect, it } from "vitest";
import { applyRuleConfirmations, ROOFING_REFERENTIAL, type QuoteLineReading, type SiteFact } from "../src/index.js";
import { planOf } from "./support/plan-of.js";
import { D2026_020_LINES } from "./devis-reels/d2026-020.js";
import { CROCHETS_A_AGRAFE, EGOUT_COMPRIS_OUI, readQuote } from "./support/read-quote.js";

/**
 * DEVIS D-2026-020 (BATI INVEST, ardoises 32×22 + zinguerie), retour du fondateur 2026-10-06 : « 8 coudes au lieu de
 * 4 alors que le devis dit 4 unités, soit 2 jeux de 2 coudes », « il me dit voir des crochets de 11 et il me met des
 * crochets de 9 ». Diagnostic : les deux erreurs venaient du MOTEUR, pas de l'IA (l'appel n° 2 ne fait que signaler).
 *  - « Tubes de descente (Coude zinc Ø80) — 4 unités » était rangé « tubes » : ses 4 unités devenaient 4 DESCENTES,
 *    donc 4 × 2 = 8 coudes, 4 naissances, 4 dauphins. La parenthèse nomme l'article : ce sont 4 coudes.
 *  - La longueur de crochet n'était jamais lue : elle se calculait (zone 1 du code postal, 45° → recouvrement 8 cm →
 *    crochet 9 cm). Le crochet écrit au devis fixe maintenant le recouvrement (crochet − 1 cm, Cupa), donc le pureau.
 */
const ZONE_1: SiteFact[] = [{ key: "zone", value: "1", unit: "u", origin: "devis", evidence: "code postal" }];
const ardoises = (designation: string) => ({ ref: "1", designation, quantity: "48", unit: "m²" });
const crochets = (v: ReturnType<typeof readQuote>) => v.toBuy.find((b) => b.needIds.includes("crochets-ardoise"));
const pointes = (v: ReturnType<typeof readQuote>) => v.toBuy.find((b) => b.needIds.includes("crochets-ardoise-pointe"));
// Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : aucune question, un
// crochet par ardoise). Ces tests mesurent la longueur du crochet : l'artisan a répondu « À agrafe » ; la longueur vaut pour
// les deux lignes (agrafes et pointes).
const REPONDU = { ...EGOUT_COMPRIS_OUI, ...CROCHETS_A_AGRAFE };
const slates = (v: ReturnType<typeof readQuote>) => v.toBuy.find((b) => b.needIds.includes("ardoises"));

describe("D-2026-020 : les coudes du devis sont des coudes, pas des descentes", () => {
  const LIGNES = [
    { ref: "5", designation: "Tuyau de descente zinc diam. 80mm, 2 descentes de 3 m", quantity: "6", unit: "ml" },
    { ref: "6", designation: "Tubes de descente (Coude zinc diam. 80mm) - 4 unités, soit 2 jeux de 2 coudes", quantity: "4", unit: "unités" },
  ];
  it("la parenthèse nomme l'article : la ligne 6 est une ligne de coudes, et elle ne compte pas les descentes", () => {
    const plan = planOf(ROOFING_REFERENTIAL, LIGNES);
    expect(plan.lines[1]).toMatchObject({ status: "planned", workItemId: "descente", slot: "coude", mentions: [] });
    // « 2 descentes de 3 m » écrit au devis : 2 descentes, jamais les 4 coudes.
    expect(plan.inputs.find((i) => i.workItemId === "descente")?.params.nb_descentes?.value).toBe("2");
  });
  it("4 coudes à commander, tels que le devis les compte", () => {
    const v = readQuote(LIGNES);
    expect(v.toBuy.filter((b) => /coude/i.test(b.label)).map((b) => b.quantity)).toEqual(["4 pièces"]);
  });
  it("la descente se lit au devis : Ø « diam. 80mm », hauteur « 2 descentes de 3 m », 2 naissances (indissociables de la gouttière) ; ni colliers ni question", () => {
    const v = readQuote([{ ref: "3", designation: "Gouttière zinc demi-ronde dév. 25 (Longueur : 10 m)", quantity: "10", unit: "m" }, ...LIGNES]);
    const keys = v.questions.map((q) => q.key);
    for (const k of ["engine:param:diametre_descente", "engine:param:hauteur_descente", "engine:param:nb_descentes"]) expect(keys).not.toContain(k);
    const qty = (re: RegExp) => v.toBuy.filter((b) => re.test(b.label)).map((b) => b.quantity);
    // RÈGLE NUMÉRO UN : le devis n'écrit pas de colliers, ils ne sortent pas (avant : 12, puis 6, ajoutés d'office).
    expect(qty(/^Colliers/)).toEqual([]);
    expect(qty(/^Naissances/)).toEqual(["2 pièces"]);
  });
  it("« (Fourniture & Pose) » ne nomme rien ; « avec coudes … (2 ensembles) » reste 2 descentes complètes", () => {
    const plan = planOf(ROOFING_REFERENTIAL, [
      { ref: "8", designation: "Descente d'eau pluviale PVC Ø80 avec coudes (Fourniture & Pose) - comprenant 2 jeux de coudes et les colliers de fixation par descente (2 ensembles au total)", quantity: "2", unit: "unités" },
    ]);
    expect(plan.lines[0]).toMatchObject({ slot: "tube" });
    expect(plan.inputs[0]?.params.nb_descentes?.value).toBe("2");
  });
});

describe("D-2026-020 : la longueur de crochet écrite au devis fait foi, et le reste suit", () => {
  // Règle changée (Greg, 21 novembre 2026) : ces devis d'une ligne n'écrivent pas de gouttière, l'égout se demande ; ici
  // répondu « Oui » (les m² le comprennent déjà) : rien n'est ajouté.
  // NF DTU 40.11 (fiche couverture) : zone 1, 45° → recouvrement 73 mm → crochet 73 + 3 = 76 mm, soit 8 cm (avant 9).
  // RÈGLE CHANGÉE (Greg, 25 décembre 2026) : plus de pente : le crochet courant, 9 cm hors zone 3 (avant 8 cm, tiré de 45°).
  it("sans longueur écrite : le crochet courant, 9 cm hors zone 3", () => {
    const v = readQuote([ardoises("Couverture en ardoises naturelles 32x22 au crochet")], REPONDU, ZONE_1);
    expect(crochets(v)?.label).toBe("Crochets d'ardoise inox à agrafe standard, longueur 9 cm");
    expect(pointes(v)?.label).toBe("Crochets d'ardoise inox à pointe standard, longueur 9 cm");
  });
  // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : avant, le crochet écrit fixait le recouvrement (crochet − 5 mm, pureau 10,75 cm) et
  // les ardoises suivaient → le pureau vient du NF DTU 40.11 (zone 1, 45° : 73 mm, pureau 12,35 cm), le crochet écrit est
  // commandé tel quel tant que l'artisan n'a pas tranché la question de cohérence (crochets de 8 cm d'après ce pureau).
  // RÈGLE CHANGÉE (Greg, 14 décembre 2026, comparaison Mobiiz / ChatGPT sur D-2026-020 : « les RATIOS doivent être justes » ;
  // remplace la règle du 6 décembre) : le crochet écrit fixe le recouvrement posé (table Cupa : 32×22 au crochet de 11 cm,
  // 103 mm), donc le pureau (320 − 103) / 2 = 10,85 cm et le nombre d'ardoises ; le DTU ne sert plus qu'à choisir le crochet
  // quand le devis ne le dit pas.
  it("« crochet inox de 11 cm » : crochets de 11 cm commandés, pureau de la table Cupa pour ce crochet, ardoises recalculées, aucune question", () => {
    const sans = readQuote([ardoises("Couverture en ardoises naturelles 32x22 au crochet")], REPONDU, ZONE_1);
    const v = readQuote([ardoises("Couverture en ardoises naturelles 32x22 posées au crochet inox de 11 cm")], REPONDU, ZONE_1);
    expect(crochets(v)?.label).toBe("Crochets d'ardoise inox à agrafe standard, longueur 11 cm");
    expect(pointes(v)?.label).toBe("Crochets d'ardoise inox à pointe standard, longueur 11 cm");
    expect(v.assumptions.find((a) => a.key === "param:pureau")?.value).toBe("10,85");
    expect(slates(v)!.quantity).not.toBe(slates(sans)!.quantity);
    expect(v.questions.filter((q) => q.question?.key === "param:longueur_crochet").map((q) => q.question!.text)).toEqual([]); // plus de question de cohérence (13 décembre 2026, soir)
    // « inox » qualifie le crochet, pas l'ardoise.
    expect(slates(v)?.label).toBe("Ardoises naturelles Espagne 1er choix 32×22");
  });
  it("sur une ligne de crochets à part (« 110 mm ») : lue aussi", () => {
    const v = readQuote([ardoises("Couverture en ardoises naturelles 32x22"), { ref: "2", designation: "Crochets d'ardoise inox teintés noirs 110 mm", quantity: "1", unit: "lot" }], REPONDU, ZONE_1);
    expect(crochets(v)?.label).toMatch(/longueur 11 cm/);
    expect(pointes(v)?.label).toMatch(/longueur 11 cm/);
  });
  it("« Ø 2,7 mm » n'est pas une longueur de crochet", () => {
    const v = readQuote([ardoises("Couverture en ardoises naturelles 32x22 au crochet inox 2,7 mm")], REPONDU, ZONE_1);
    expect(crochets(v)?.label).toMatch(/longueur 9 cm/);
    expect(pointes(v)?.label).toMatch(/longueur 9 cm/);
  });
});

/**
 * §49.6 TEST PERMANENT D-2026-020 (devis réel, anonymisé) : la charte du quantitatif (§49) vérifiée ligne par ligne.
 * Toute modification future qui casse une de ces attentes fait échouer le test avant la mise en ligne. Calcul comme
 * l'API (règles « à vérifier » calculées, en orange).
 */
describe("§49.6 D-2026-020 : la liste, ligne par ligne, dans l'ordre du devis", () => {
  const read = (answers: Record<string, unknown> = {}, readings?: Map<string, QuoteLineReading>) =>
    applyRuleConfirmations(readQuote(D2026_020_LINES, answers as never, ZONE_1, undefined, { acceptDraft: true }, readings), answers as never);
  const v = read();
  const plan = planOf(ROOFING_REFERENTIAL, D2026_020_LINES, ZONE_1, undefined, { acceptDraft: true });
  const rows = (view = v) => view.screen.groups.flatMap((g) => g.rows);
  const row = (key: string, view = v) => rows(view).find((r) => r.itemKey === key);
  const keys = (view = v) => view.questions.filter((q) => q.question).map((q) => q.key).sort();
  const u = (value: string, unit = "u") => ({ value, unit });
  const liste = (view = v) => view.toBuy.map((b) => [b.label.split(" - ")[0], b.quantity]);
  // L'artisan répond à tout : gouttière de 33, bandes de 25, il façonne faîtage et porte-solin, et dit oui aux consommables.
  const REPONSES = {
    "param:developpe_gouttiere": u("330", "mm"),
    "param:developpe": u("250", "mm"),
    "param:faconnage@faitage-zinc": u("1"),
    "param:faconnage@bande-porte-solin": u("1"),
  };
  const repondu = read({ ...REPONSES, "param:consommables": u("0") });

  it("1. la liste attendue, dans l'ordre du devis (avant réponse) : chaque article écrit, la naissance d'office, rien d'autre", () => {
    expect(liste()).toEqual([
      // Règle changée (Greg, 21 novembre 2026) : un rang d'ardoises au faîtage (ligne 8 : 8 m) et à l'égout (ligne 3 : 10 m de
      // gouttière), avant 2 122 → 2 208 : 48 m² × 42,09 = 2 020,4 ; + (8 + 10) m ÷ 0,22 m = 81,8 ; 2 102,2 + 5 % = 2 207,4 → 2 208.
      // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : le pureau vient du recouvrement du NF DTU 40.11 (30°, zone 1 : 97 mm →
      // pureau 11,15 cm, 40,2 au m²), plus du crochet de 11 écrit (avant 42,09 au m², 2 208) : 48 × 40,2 = 1 929,6 ; + 81,8 ;
      // 2 011,4 + 5 % = 2 112.
      // RÈGLE CHANGÉE (Greg, 14 décembre 2026) : le nombre au m² vient de la table Cupa pour le format ET le crochet écrit
      // (32×22, crochet 11 cm → recouvrement posé 103 mm, 41,3 au m²) : 48 × 41,3 = 1 982,4 ; + 81,8 ; 2 064,2 + 5 % = 2 168.
      ["Ardoises naturelles Espagne 1er choix 32×22", "2 168 pièces"],
      // UNE SEULE VALEUR PARTOUT (Greg, 8 décembre 2026, check UX point 5) : le devis dit 11 cm, le calcul 10 cm ; tant que
      // « Je garde lequel ? » attend, la ligne n'a pas de quantité (avant : « 5 boîtes de 500 » sur les 11 cm du devis).
      ["Crochets d'ardoise inox standard, longueur 11 cm", "5 boîtes de 500"], // plus de question de cohérence : calculés tout de suite (13 décembre 2026, soir),
      ["Gouttière zinc Havraise", "3 longueurs de 4 m"],
      ["Naissances zinc havraise Ø80", "2 pièces"],
      ["Crochets de gouttière Havraise", "20 pièces"],
      // Le nom des feuilles ne dit plus leur usage (Greg, 17 novembre 2026) : il est dans le détail de la ligne.
      ["Feuilles zinc naturel 2 × 1 m, 0,65 mm", "1 pièce"],
      // Règle changée (Greg, 22 novembre 2026) : une ligne écrite en mètres dont l'article se compte en pièces et qui attend
      // sa réponse (le pliage) n'affiche plus sa mesure comme quantité (avant « 8 ml » et « 4 ml » ; « 8 m au devis » et
      // « 4 m au devis » en précision, vérifiés plus bas).
      ["Faîtage en bande zinc, dév. 25 cm", null],
      ["Bande porte-solin zinc", null],
      // Le mortier n'est plus renommé « mortier d'étanchéité » (Greg, 17 novembre 2026 : « ne transforme pas mes mots »).
      ["Mortier de ciment pour solin", "1 sac de 25 kg"],
      ["Tuyau de descente zinc diam. 80mm", "3 tubes de 2 m"],
      ["Coude zinc diam. 80mm", "4 pièces"],
      ["Colliers de descente zinc Ø80", "6 pièces"],
    ]);
    expect(v.toQuote).toEqual([]);
    expect(v.suggestions).toEqual([]);
    expect(v.toBuy.find((b) => b.label.startsWith("Faîtage en bande zinc"))?.precision).toBe("8 m au devis");
    expect(v.toBuy.find((b) => b.label.startsWith("Bande porte-solin zinc"))?.precision).toBe("4 m au devis");
  });

  it("ardoises : pièces d'après 48 m², crochet 11, la marge écrite ; crochets inox 11 cm = un par ardoise", () => {
    const ardoises = v.toBuy[0]!;
    // Greg, 21 novembre 2026 : la précision détaille les ouvrages au mètre (avant : « … (crochet 11 cm) + 5 % de marge »).
    expect(ardoises.precision).toBe("48 m² × 41,3 ardoises/m² (crochet 11 cm), arêtiers, noues, faîtage et égout du devis compris, + 5 % de marge");
    expect(v.toBuy[1]!.precision).toBe("un par ardoise commandée");
    // Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit, « Agrafe ou pointe ? » (avant : aucune question, un
    // crochet par ardoise). Tant qu'elle attend : la ligne sans le type, un par ardoise, orange, avec sa question.
    expect(row(v.toBuy[1]!.key)).toMatchObject({ status: "check", decisionKey: "engine:param:type_crochet@crochets-ardoise" });
    // Point 5 (Greg, 8 décembre 2026) : la question de cohérence passe d'abord.
    expect(v.toBuy[1]!.asks).toEqual([{ key: "param:type_crochet@crochets-ardoise", text: "Tes crochets d'ardoise : à agrafe ou à pointe", unit: "u", options: [{ label: "À agrafe", value: "1" }, { label: "À pointe", value: "2" }] }]);
    // « À agrafe » : 2 112 × 0,8 = 1 689,6 → 1 690 agrafes, 1 690 / 500 = 3,38 → 4 boîtes de 500 ; 2 112 × 0,2 = 422,4 → 423
    // pointes, comptées en pièces et arrondies à la centaine : 500 crochets (Greg, 7 décembre 2026 : la boîte dépend du modèle ;
    // avant : 1 boîte de 700). 1 690 + 423 = 2 113 ≥ 2 112. Avant (pureau d'après le crochet) : 1 767 et 442.
    // 14 décembre 2026 (2 168 ardoises) : 2 168 × 0,8 = 1 734,4 → 1 735 agrafes, 4 boîtes ; 2 168 × 0,2 = 433,6 → 434 pointes,
    // 1 boîte de 500 (Greg, 14 décembre 2026 : à pointe en boîtes de 500, comme à agrafe ; avant : 500 crochets).
    const agrafe = read({ ...CROCHETS_A_AGRAFE, "param:longueur_crochet": "11" }); // point 5 : l'artisan garde les 11 cm du devis
    expect(liste(agrafe).slice(1, 3)).toEqual([
      ["Crochets d'ardoise inox à agrafe standard, longueur 11 cm", "4 boîtes de 500"],
      ["Crochets d'ardoise inox à pointe standard, longueur 11 cm", "1 boîte de 500"],
    ]);
    expect(agrafe.toBuy.slice(1, 3).map((b) => b.approx)).toEqual(["1 735 pièces", "434 pièces"]);
    expect(plan.inputs.find((i) => i.workItemId === "couverture-ardoises-crochet")?.params.pente).toBeUndefined() // Greg, 25 décembre 2026;
  });

  it("gouttière Havraise : longueurs de barre, orange « Info manquante : développé » tant que l'artisan n'a pas répondu, avec le retour d'angle écrit ; naissance d'office", () => {
    const [gouttiere, naissance] = [v.toBuy[2]!, v.toBuy[3]!];
    expect(gouttiere.precision).toBe("y compris retour d'angle et gouttière au-dessus de la verrière");
    for (const b of [gouttiere, naissance]) expect(row(b.key)).toMatchObject({ status: "check", decisionKey: "engine:param:developpe_gouttiere", reason: "Développé à préciser" });
    expect(liste(repondu).slice(2, 4)).toEqual([
      ["Gouttière zinc Havraise dév. 33", "3 longueurs de 4 m"],
      ["Naissances zinc havraise dév. 33 Ø80", "2 pièces"],
    ]);
  });

  it("crochets de gouttière : 20 comme au devis, orange « Le devis dit 20, le calcul donne 21 » ; « C'est bon » tranche", () => {
    const crochets = v.toBuy[4]!;
    expect(row(crochets.key)).toMatchObject({ status: "check", reason: "Le devis dit 20, le calcul donne 21 (pour 10 ml de gouttière, un tous les 50 cm + 1 en bout par côté)" });
    expect(row(crochets.key, read({ [`ratio:${crochets.key}`]: "ok" }))?.status).toBe("ok");
  });

  // RÈGLE CHANGÉE (Greg, 11 décembre 2026) : avant, orange « ajuste selon ton façonnage » jusqu'au « C'est bon » → prête,
  // avec une ⓘ visible « …, quantité estimée d'après le développé, à vérifier », et « quantité estimée » chez le négoce.
  it("bandes de rive : façonnées (le devis le dit, pas de question), feuilles 2 × 1 m estimées, ⓘ « quantité estimée », sans « C'est bon »", () => {
    const rive = v.toBuy[5]!;
    expect(rive.lineIds).toEqual(["6"]);
    expect(row(rive.key)?.status).toBe("ok");
    expect(v.questions.some((q) => q.key === `ratio:${rive.key}`)).toBe(false);
    expect(rive.hypotheses?.[0]).toMatch(/^Zinc .*0,65 mm, pièces de 2 m, quantité estimée d'après le développé, à vérifier$/);
    expect(rive.hypotheseVisible).toBe(true);
    expect((rive.hypothesesNegoce ?? []).join(" ")).toMatch(/quantité estimée/);
    expect(plan.inputs.find((i) => i.workItemId === "bandes-zinc")?.params.faconnage?.value).toBe("1");
  });

  it("faîtage dév. 25 cm et porte-solin : la même question de pliage pour les deux (Greg, 17 novembre 2026) ; pliés, leurs feuilles rejoignent celles de la rive sur UNE ligne, avec le total", () => {
    expect(row(v.toBuy[6]!.key)).toMatchObject({ status: "check", decisionKey: "engine:param:faconnage@pieces-pliees" });
    expect(row(v.toBuy[7]!.key)).toMatchObject({ status: "check", decisionKey: "engine:param:faconnage@pieces-pliees" });
    // RÈGLE CHANGÉE (Greg, 17 novembre 2026) : une seule ligne par article identique, avec le total (1 + 1 + 1 feuille,
    // chaque pièce comptée à part, chutes non réemployées). Avant : trois lignes de feuilles, une par pièce.
    expect(repondu.toBuy.filter((b) => b.label.startsWith("Feuilles")).map((b) => [b.lineIds, b.quantity, b.precision])).toEqual([
      // Règle changée (Greg, 22 novembre 2026, calculateur de feuilles) : les pièces partagent les feuilles, un seul arrondi :
      // 4 + 8 + 4 = 16 ml, 8 pièces de 2 m de dév. 25, 4 par feuille = 2 feuilles (avant : 1 + 1 + 1 = 3).
      [["6", "8", "10"], "2 pièces", "pour 4 ml de bande, développé 25 cm ; pour 8 ml de faîtage, développé 25 cm ; pour 4 ml de porte-solin, développé 25 cm"],
    ]);
    // Commandé tout fait : des longueurs, pas des feuilles.
    const achete = read({ ...REPONSES, "param:faconnage@faitage-zinc": u("2") });
    expect(achete.toBuy.find((b) => b.lineIds.includes("8"))?.label).toMatch(/^Faîtage zinc naturel 0,65 mm, bande dév\. 25 cm/);
  });

  it("§49.7 mortier du porte-solin : au nom du devis (« mortier de ciment », jamais renommé : Greg, 17 novembre 2026), 4 ml × 2 kg/ml = 8 kg ⇒ 1 sac de 25 kg, vert ; tuyau Ø80 en 4 tubes de 2 m (zinc : longueurs de 2 m, Greg, 13 décembre 2026) ; 4 coudes ; colliers Ø80 orange (fixation non chiffrée)", () => {
    const mortier = v.toBuy[8]!;
    expect(mortier).toMatchObject({ label: "Mortier de ciment pour solin", quantity: "1 sac de 25 kg", precision: "4 ml × 2 kg/ml", lineIds: ["10"] });
    expect(row(mortier.key)?.status).toBe("ok");
    for (const b of [v.toBuy[9]!, v.toBuy[10]!]) expect(row(b.key)?.status).toBe("ok");
    expect(v.toBuy[9]!.order).toEqual({ count: "3", unit: "tubes de 2 m" });
    expect(v.toBuy[11]!).toMatchObject({ lineIds: ["14"] });
    expect(row(v.toBuy[11]!.key)).toMatchObject({ status: "check", reason: "Le devis parle de colliers de descente zinc sans les chiffrer : quantité calculée, à vérifier" });
  });

  it("consommables : jamais d'office ni de question oui / non (Greg, 18 novembre 2026 : ils se cochent) ; un « oui » déjà donné les garde, liés aux lignes écrites, orange et en fin de liste", () => {
    expect(keys()).not.toContain("engine:param:consommables");
    expect(repondu.toBuy.filter((b) => b.consumable)).toEqual([]);
    const oui = read({ ...REPONSES, "param:consommables": u("1") });
    const consommables = oui.toBuy.filter((b) => b.consumable);
    expect(consommables.map((b) => [b.label, b.lineIds])).toEqual([
      ["Décapant zinc, flacon de 250 ml", ["3"]],
      ["Étain à souder en baguettes de 250 g", ["3"]],
      // Retour du fondateur (2026-10-12, §49.9) : « une fourniture = une ligne, additionnée » : les cartouches des lignes 6 et 10.
      ["Cartouches de silicone zinc", ["6", "10"]],
      ["Vis inox 4 × 40", ["6"]],
      ["Pattes de fixation pour bande zinc", ["8"]],
    ]);
    expect(oui.toBuy.slice(-consommables.length)).toEqual(consommables);
    for (const c of consommables) expect(row(c.key, oui)?.status).toBe("check");
  });

  it("lignes interdites : ni liteaux, ni contre-liteaux, ni écran, ni pare-pluie (ni nulle part ailleurs)", () => {
    const INTERDITS = /liteau|[ée]cran|hpv|pare-?pluie/i;
    for (const view of [v, repondu, read({ ...REPONSES, "param:consommables": u("1") })]) {
      const partout = [...view.toBuy.map((b) => b.label), ...view.toQuote.map((q) => q.label), ...view.suggestions.map((s) => s.label), ...view.questions.map((q) => `${q.title} ${q.text}`)];
      expect(partout.filter((t) => INTERDITS.test(t))).toEqual([]);
    }
  });

  it("questions interdites : ni Ø80, ni longueur de crochet, ni façonnage des rives, ni nombre de descentes (même si l'IA les mettait dans « manque »)", () => {
    const readings = new Map<string, QuoteLineReading>([
      ["3", { role: "fourniture", articles: [], faconnage: "fourni", manque: ["développé de la gouttière (25, 28, 33, 40)"] }],
      ["6", { role: "fourniture", articles: [], faconnage: null, manque: ["façonnage des bandes de rive"] }],
      ["12", { role: "fourniture", articles: [], faconnage: "fourni", manque: ["diamètre des descentes (80, 100)", "nombre de descentes"] }],
    ]);
    const lu = read({}, readings);
    const textes = lu.questions.filter((q) => q.question).map((q) => q.question!.text);
    for (const interdit of [/Ø|diam[eè]tre/i, /longueur de crochet/i, /nombre de descentes|combien de descentes/i]) expect(textes.filter((t) => interdit.test(t))).toEqual([]);
    expect(keys(lu).filter((k) => k.includes("faconnage@bandes-zinc") || k === "engine:param:faconnage")).toEqual([]);
    for (const k of ["diametre_descente", "hauteur_descente", "nb_descentes", "pente"]) expect(keys(lu)).not.toContain(`engine:param:${k}`);
    // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la longueur n'est jamais demandée, mais un crochet écrit qui ne va pas avec le
    // pureau du DTU (30°, zone 1 : crochets de 10 cm) fait UNE question de cohérence, avec les deux valeurs.
    expect(lu.questions.filter((q) => q.question?.key === "param:longueur_crochet").map((q) => q.question!.text)).toEqual([]); // plus de question de cohérence (13 décembre 2026, soir)
    // Le tiroir pose déjà le développé de la gouttière : « manque » ne le redemande pas.
    expect(textes.filter((t) => /d[ée]velopp|de 25, de 28/i.test(t) && /goutti/i.test(t))).toEqual(["Gouttière de 25, de 28, de 33 ou de 40 ?"]);
  });

  it("§49.4 : une question de comptoir venue de « manque » (absente du tiroir) : boutons tirés de la parenthèse ; sans réponse, ses lignes sont orange ; la réponse part en précision", () => {
    // La qualité d'ardoise est une donnée du tiroir (sa question, ou l'habitude) : jamais une 2e question du comptoir.
    const readings = new Map<string, QuoteLineReading>([["1", { role: "fourniture", articles: [], faconnage: null, manque: ["marque des ardoises (Cupa, Samaca)", "qualité de l'ardoise (Espagne 1er choix, NF Cupa)", "épaisseur du zinc (0,65, 0,80)"] }]]);
    const lu = read({}, readings);
    const q = lu.questions.find((d) => d.key.startsWith("engine:fiche:"))!;
    expect(q.question).toMatchObject({ text: "Marque des ardoises ?", options: [{ label: "Cupa" }, { label: "Samaca" }] });
    // L'épaisseur du zinc est déjà annoncée (« Je pars sur ces valeurs ») : pas de seconde question.
    expect(lu.questions.filter((d) => d.key.startsWith("engine:fiche:"))).toHaveLength(1);
    expect(row(lu.toBuy[0]!.key, lu)).toMatchObject({ status: "check", decisionKey: q.key });
    const repondu = read({ [q.question!.key]: "Cupa" }, readings);
    expect(repondu.toBuy[0]!.precision).toMatch(/; Marque des ardoises : Cupa$/);
    expect(repondu.questions.some((d) => d.key === q.key)).toBe(false);
  });

  it("§49.8 : chaque ligne orange porte de quoi se régler dans sa carte, d'un geste (boutons, ou « Garder 20 » / « Mettre 21 »)", () => {
    const [ardoises, , gouttiere, naissance, crochets] = v.toBuy;
    expect(gouttiere!.asks).toEqual([{ key: "param:developpe_gouttiere", text: "Gouttière de 25, de 28, de 33 ou de 40", unit: "cm", options: expect.arrayContaining([expect.objectContaining({ label: "De 25" }), expect.objectContaining({ label: "De 40" })]) }]);
    expect(naissance!.asks?.map((q) => q.key)).toEqual(["param:developpe_gouttiere"]);
    expect(crochets!.gap).toEqual({ written: "20", computed: "21", unit: "pièces" });
    void ardoises;
    expect(v.toBuy[6]!.asks?.[0]?.options.map((o) => o.label)).toEqual(["Je façonne (feuilles ou bobineau)", "Je commande façonné"]);
    // Un tap : la gouttière se recalcule et passe au vert.
    const tap = read({ "param:developpe_gouttiere": u("330", "mm") });
    // Greg, 12 décembre 2026 : plus de « À vérifier » sur les longueurs arrondies (ⓘ seule) ; la gouttière passe au vert.
    expect(row(tap.toBuy[2]!.key, tap)?.status).toBe("ok");
    expect(tap.toBuy[2]!.asks ?? []).toEqual([]);
  });

  it("répondu et confirmé : rien ne reste orange, la liste peut partir", () => {
    const base = { ...REPONSES, ...CROCHETS_A_AGRAFE, "param:longueur_crochet": u("11", "cm"), "param:consommables": u("0"), "param:diametre_crochet": u("1", "mm"), "param:aspect_zinc": u("1"), "param:epaisseur_zinc": u("0.65", "mm") };
    let tout = read(base);
    const ok = Object.fromEntries(tout.questions.filter((q) => q.key.startsWith("ratio:")).map((q) => [q.key, "ok"]));
    tout = read({ ...base, ...ok });
    expect(tout.questions).toEqual([]);
    expect(tout.canValidate).toBe(true);
  });
});
