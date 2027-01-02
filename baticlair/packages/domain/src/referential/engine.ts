import { baseOf } from "./model.js";
import { Decimal } from "../shared/decimal.js";
import { evaluateInterval, FormulaError, formulaVariables, parseFormula, type IntervalValue } from "./expression.js";
import type { Fact, LookupTable, NeedRule, ParamDef, PointTable, Product, Provenance, Referential, SellingUnit, Source, WorkItemType } from "./model.js";
import { parseRefUnit, sameDim, isAngleUnit, percentSlopeToDegrees } from "./units.js";

/** Place des caractéristiques du devis dans une désignation calculée (« Gouttière {devis} dév. 33 »). */
export const DEVIS_MARK = "\u241F";
/**
 * Ce que l'artisan dit de son façonnage à la fin du nom d'une pièce (« Rive zinc je commande plié », « que j'achète toutes
 * faites », « je les prends toutes faites », « déjà façonnée ») : le calcul l'a lu, le négoce ne le lit jamais (§45 : ni
 * « commande », ni une phrase de l'artisan dans une désignation ; passe 2, cas T14 du banc). Avant : seuls « je façonne » et
 * « je plie » tombaient. Un mot de comptoir (« prépliée », « préfaçonnée ») reste.
 */
const FACONNAGE_DIT = /,?\s+(?:(?:que\s+)?(?:je|j['’])\s*(?:(?:les|le|la)\s+|l['’]\s*)?(?:(?:vais|veux)\s+(?:(?:les|le|la)\s+|l['’]\s*)?)?(?:fa[cç]onn|pli|command|ach[eè]t|prend|fai)\p{L}*|(?:d[ée]j[aà]\s+)(?:fa[cç]onn|pli)[ée]e?s?|tou(?:t|te|tes|s)\s+fai(?:t|te|tes|ts))(?![\p{L}]).*$/iu;
export const withoutDevisMark = (label: string): string => label.replace(DEVIS_MARK, "").replace(/\s{2,}/g, " ").trim();

/**
 * Moteur de quantitatif : ouvrage du devis → besoins matériaux → lignes
 * d'achat. Tout nombre vient d'ici, calculé à partir de données sourcées et
 * vérifiées ; l'IA n'en fournit aucun.
 *
 * Trois issues seulement, pour chaque besoin :
 *  - « calculated » : BatiClair sait, et montre son calcul ;
 *  - « question »   : il manque UNE information, BatiClair la demande ;
 *  - « unknown »    : il ne sait pas, et le dit (jamais de valeur inventée).
 */

/** Valeur d'un paramètre, avec son origine (pour « Voir le calcul »). */
export interface ParamValue {
  value: string;
  unit: string;
  origin: "devis" | "artisan";
  /** Ce qui la justifie (« Devis, ligne 4 »). */
  evidence?: string;
  /** Une qualité écrite par l'artisan sous « Autre » (« Ardoise d'Angers ») : dite telle quelle dans la désignation. */
  text?: string;
  /** Lue dans une dictée (ou une ligne dite) : ses mots ne passent pas par « {devis} », la désignation les dit. */
  dit?: true;
}

export interface SlotChoice {
  productId: string;
  /**
   * « devis » : référence ou modèle écrit sans ambiguïté ; « artisan » :
   * choisi ou confirmé par l'artisan ; « alias » : reconnu par une
   * appellation, à faire confirmer avant de calculer.
   */
  origin: "devis" | "artisan" | "alias";
}

/**
 * HYPOTHÈSE utilisée par le calcul (donnée par défaut du référentiel ou
 * produit par défaut), dite à l'artisan en une ligne et modifiable : la clé
 * est celle de la réponse qui la remplace (« param:pente », « product:liteau »).
 */
export interface Assumption {
  key: string;
  label: string;
  value: string;
  unit: string;
  /** Pourquoi cette valeur (« Pente moyenne d'une toiture »). */
  note?: string;
  /** Réponses proposées en boutons. */
  choices?: { label: string; value: string }[];
  /** Une qualité qui se nomme (l'aspect du zinc) : « Autre » laisse l'écrire. */
  named?: true;
  /** Hypothèse tirée d'une donnée ÉCRITE au devis (le pureau d'après le crochet de 11) : pas un défaut à confirmer. */
  fromQuote?: true;
  /** Hypothèse CALCULÉE d'autres données (le pureau d'après la pente) : elle suit ses données, elle n'est pas un défaut en soi. */
  computed?: true;
  /** Donnée que la fiche interdit de demander (`neverAsk` : le pureau, la largeur de bobine) : un défaut affiché, jamais à confirmer. */
  shownOnly?: true;
  /** Valeur par défaut validée par le fondateur (`ParamDefault.sur`, `usual.sur`) : jamais « à vérifier » à elle seule. */
  sur?: true;
}

/**
 * Préférences de l'ENTREPRISE (apprises de ses réponses, modifiables).
 * Jamais une donnée fabricant ni une règle technique : elles ne font que
 * choisir à la place d'une question (« mon écran habituel »).
 */
export interface CompanyPreferences {
  /** Produit habituel ÉTABLI, par emplacement (« ecran ») ou par famille (« underlay ») : utilisé sans question. */
  products?: Record<string, string>;
  /**
   * Produit habituel PAS ENCORE ÉTABLI (en essai, périmé, contredit récemment) :
   * proposé à l'artisan en une question (« Votre écran habituel : X ? »), jamais
   * utilisé en silence.
   */
  proposals?: Record<string, string>;
  /** Marge habituelle (« 5 » = 5 %), par produit ou par famille. */
  waste?: Record<string, string>;
  /**
   * Habitude ÉTABLIE sur un paramètre d'entreprise (« faconnage » = « 1 » : je façonne), apprise à la
   * deuxième confirmation sur deux chantiers différents : la question n'est plus posée, l'habitude est dite.
   */
  params?: Record<string, string>;
}

export interface WorkItemInput {
  /** L'ouvrage, ou son instance par ligne (« bandes-zinc__12 », `baseOf`). */
  workItemId: string;
  /** Instance par ligne : la pièce telle que le devis l'écrit (« Bande de ventilation en Z »), pour ses questions. */
  label?: string;
  params: Record<string, ParamValue>;
  products: Record<string, SlotChoice>;
  /** Emplacements que le devis cite explicitement (« liteaux » écrits sur le devis). */
  mentioned: string[];
  /**
   * Le chemin de la lecture a l'étape « Suggestions » (Greg, 17 novembre 2026) : un emplacement `suggested` n'y est jamais
   * ajouté d'office, même indissociable (la naissance) : il est proposé, et n'existe que coché (alors écrit).
   */
  suggestions?: true;
  preferences?: CompanyPreferences;
  /** Emplacements où l'artisan a dit « aucun de ces modèles » : ni produit lu, ni produit par défaut. */
  declined?: string[];
  /** Données dont l'hypothèse ne vaut pas : le devis les nomme sans les préciser (« zinc prépatiné »), on demande. */
  askInstead?: string[];
  /** Données répondues « Je ne sais pas » (réponse vide) : une hypothèse `aVerifierSiInconnu` y est alors dite sur la ligne. */
  jeNeSaisPas?: string[];
  /**
   * Emplacements qu'une ligne de POSE cite sans les chiffrer (« fixation » des descentes : les colliers), avec le mot
   * qui les cite : l'article sort, calculé, orange (§49.6).
   */
  cited?: { slot: string; word: string; line: string }[];
}

/**
 * §49.1 point 4 et §49.4 point 4 : LA question consommables, posée une fois (puis mémorisée par artisan). Oui : les
 * consommables de pose liés aux lignes écrites sortent, orange ; non : rien.
 */
export const CONSUMABLES_KEY = "consommables";
export const CONSUMABLES_QUESTION: Question = {
  key: `param:${CONSUMABLES_KEY}`,
  kind: "param",
  text: "Consommables de pose (pointes, vis, pattes, étain, silicone) : je les ajoute à la liste ?",
  hint: "Seulement ceux qui servent aux lignes écrites de ton devis, en orange : tu décoches ce que tu ne veux pas.",
  unit: "u",
  options: [
    { label: "Oui", value: "1" },
    { label: "Non", value: "0" },
  ],
};
/** Un consommable de pose (§49.1 point 4) : marqué tel sur le besoin, ou d'une famille consommable. */
export const isConsumableNeed = (ref: Referential, work: WorkItemType, rule: NeedRule): boolean => {
  if (rule.consumable) return true;
  const family = work.slots.find((s) => s.key === rule.slot)?.family;
  return ref.families.find((f) => f.code === family)?.consumable === true;
};

export interface EngineOptions {
  /**
   * Accepter les données en brouillon : réservé à l'écran de vérification
   * du référentiel (le validateur voit le calcul « provisoire »). Jamais
   * pour un artisan.
   */
  acceptDraft?: boolean;
  /**
   * Validation du RÉFÉRENTIEL seulement (ses formules, ses tables) : tous les articles de l'ouvrage, écrits ou non.
   * Jamais pour un artisan : la règle numéro un (`writtenOnly`) vaut pour toute liste d'achats.
   */
  everyArticle?: boolean;
  /** La quantité seule (comparer au devis) : une donnée qui ne change que l'article (le développé) n'arrête pas le calcul. */
  quantityOnly?: boolean;
  /**
   * §49.2.5 « Info manquante » : avec `quantityOnly`, la désignation s'écrit quand même, la donnée inconnue y est un « ? »
   * (« Gouttière zinc Havraise dév. ? ») ; jamais une valeur inventée.
   */
  blankUnknown?: boolean;
}

export interface Question {
  /** Clé stable : la même question n'est posée qu'une fois pour tout l'ouvrage. */
  key: string;
  /** « choose » : un choix simple entre des lectures (« 6 ardoises » ou « 6 jouées »). */
  kind: "confirm_product" | "choose_product" | "param" | "choose";
  text: string;
  hint?: string;
  unit?: string;
  options?: { label: string; value: string; dit?: string[] }[];
  /** Une qualité qui se nomme : « Autre » laisse l'écrire en texte. */
  named?: boolean;
  /** Le libellé de la saisie libre à la place de « Autre » (« Non, je donne les dimensions », `ParamDef.autre`). */
  autre?: string;
  /** Pourquoi elle compte : « De 1 191 à 1 445 pièces selon la réponse ». */
  impact?: string;
}

/**
 * D'où vient un élément du calcul. Quatre natures, jamais mélangées :
 *  - « devis »       : lu dans le devis du client ;
 *  - « referential » : BatiClair sait (référentiel sourcé et vérifié) ;
 *  - « company »     : votre entreprise utilise habituellement (préférence apprise) ;
 *  - « project »     : choisi ou répondu par l'artisan pour CE chantier ;
 *  - « assumption »  : hypothèse par défaut du référentiel (dite, modifiable).
 */
export type Origin = "devis" | "referential" | "company" | "project" | "assumption";

export interface TraceLine {
  label: string;
  value: string;
  unit: string;
  /** Nature de la donnée (voir Origin) ; absente pour un élément sans effet (donnée inconnue sans effet). */
  origin?: Origin;
  /** Provenance lisible : « Devis, ligne 4 », « Fiche Edilians (vérifiée le 02/10/2026) ». */
  from: string;
  /** La valeur telle qu'on la dit (« III » pour la région ardoise 3), quand elle diffère de `value`. */
  shown?: string;
  /** Valeur approchée faute de table officielle (dite « estimation »). */
  estimation?: boolean;
  verified: boolean;
  url?: string;
}

/**
 * Ce qui bloque, en clair et rangé par nature : c'est la liste de ce qu'il
 * faut documenter (fiche fabricant, conditionnement, règle) pour que
 * BatiClair sache la prochaine fois.
 */
export interface MissingData {
  kind: "rule" | "product" | "product_data" | "packaging" | "constant";
  /** « Espacement maximal », « Règle de calcul : contre-liteaux », « Conditionnement ». */
  label: string;
  workItemId: string;
  slot: string;
  family: string;
  productId?: string;
  /** Caractéristique attendue (« espacement_max »). */
  attribute?: string;
  /** Source déclarée (en attente de vérification), s'il y en a une. */
  sourceId?: string;
}

export interface PurchaseQuantity {
  count: string;
  unit: { one: string; many: string };
}

export interface RuleToConfirm {
  key: string;
  text: string;
  /** Les sources se contredisent (§47.1, statut « contradiction » du tiroir). */
  conflict?: boolean;
  /** Propre à ce chantier (l'écart entre le devis et le calcul) : jamais comptée pour valider une règle (§47.4). */
  local?: true;
  /** Une phrase entière, dite telle quelle (« Le devis dit 20, le calcul donne 21 ») : pas de « Quantité à confirmer : » devant. */
  said?: true;
  /**
   * Une ALERTE technique (Greg, 13 décembre 2026 : « avertir sans imposer ») : la phrase dite telle quelle, orange discret,
   * qui ne bloque rien ; le bouton dit « J'ai compris ». Jamais comptée pour valider une règle.
   */
  alerte?: true;
}

/** Libellé d'un conditionnement dans le calcul : « Contenu : 1 longueur de 3 m ». */
const CONTENT = "Contenu : 1 ";

/** « kg/m2 » → « kg/m² », « u/m2 » → « /m² », « u » → «  ». */
function unitWords(unit: string): string {
  // « par pièce » se dit dans le nom de la règle (« 8 m de gaine par prise ») : « m/u » s'écrit « m ».
  return unit.replace(/\/u$/, "").replace(/^u\//, "/").replace(/^u$/, "").replace(/m2/g, "m²").replace(/m3/g, "m³");
}

export interface NeedResult {
  needId: string;
  slot: string;
  family: string;
  /** Nom court (« Liteaux 27×40 ») ou, sans produit, le nom de l'emplacement. */
  label: string;
  /** Nom de l'emplacement (« Contre-liteaux »), même quand le produit est connu. */
  slotLabel: string;
  /** « explicit » : cité par le devis ; « deduced » : cœur de l'ouvrage ; « suggested » : à confirmer. */
  origin: "explicit" | "deduced" | "suggested";
  /** Proposé dans « On ajoute ? » (§45.8) quand il n'est que suggéré. */
  offer?: NeedRule["offer"];
  /** La désignation avec la place (DEVIS_MARK) des caractéristiques lues au devis. */
  labelWithQuote?: string;
  status: "calculated" | "question" | "unknown";
  /** Besoin exact, marge comprise, dans l'unité du besoin (arrondi au centième). */
  quantity?: { value: string; unit: string };
  /**
   * Besoin connu à une fourchette près (donnée inconnue SANS effet sur la
   * commande) : la commande, elle, est exacte.
   */
  quantityRange?: { min: string; max: string; unit: string };
  /** Quantité à commander (arrondie au supérieur) et ordres de grandeur. */
  purchase?: { order: PurchaseQuantity; approx: PurchaseQuantity[] };
  /** Besoin juste, mais conversion en unité de vente impossible (conditionnement pas encore vérifié). */
  purchaseUnavailable?: string;
  question?: Question;
  /** Pourquoi BatiClair ne sait pas (« unknown »). */
  reason?: string;
  /** Ce qu'il faut documenter pour débloquer le besoin (« unknown ») ou sa conversion en unités de vente. */
  missing?: MissingData;
  /** Calcul fait avec au moins une donnée en brouillon (option acceptDraft). */
  provisional: boolean;
  /**
   * §47.1 / §47.3 : les règles « à vérifier » (ou en désaccord entre sources) dont dépend la quantité, chacune en un mot
   * (« colle 4 kg/m² ») : la ligne sort orange, « Quantité à confirmer », jusqu'au « C'est bon » de l'artisan ou à la
   * validation de la règle par trois artisans différents. `key` est stable tant que la valeur ne change pas.
   */
  toConfirm?: RuleToConfirm[];
  /** Hypothèses par défaut utilisées (dites à l'artisan, modifiables). */
  assumptions: Assumption[];
  /** D'où vient le produit retenu : écrit au devis, reconnu par appellation, choisi pour le chantier, préférence de l'entreprise, par défaut. */
  /** « declined » : aucun des modèles proposés ne convenait ; le générique compte, le fournisseur met sa marque. */
  productOrigin?: "devis" | "alias" | "artisan" | "preference" | "proposal" | "default" | "declined";
  /** Préférence de l'entreprise écartée (produit absent, autre famille…) : la vérification normale a repris. */
  preferenceIgnored?: string;
  formula?: string;
  exclusions?: string;
  /** Colonne « précision » de la demande de devis (§45.3). */
  precision?: string;
  /** Le détail du calcul, poste par poste, puis la perte (voir `NeedRule.postes`). */
  /** Une part de feuille, à additionner avec les autres pièces du même article avant l'arrondi (`NeedRule.partage`). */
  partage?: string;
  postes?: { id: string; texte: string; valeur: string; unite: string; cle?: string; perte?: true; info?: true; /** La mesure que le poste utilise, à corriger d'un toucher. */ mesure?: { valeur: string; unite: string }; /** Mesure réécrite par l'artisan : « modifié par toi ». */ modifie?: true }[];
  /** Comment la quantité se compte (« pour 10 ml de gouttière, un tous les 50 cm + 1 en bout »), pour dire un écart avec le devis. */
  basis?: string;
  /** Cité par une ligne de pose sans être chiffré (le mot qui le cite : « fixation ») : la ligne sort orange (§49.6). */
  citedAs?: string;
  /** Consommable de pose sorti sur le « oui » de l'artisan (§49.1 point 4) : orange, décochable. */
  consumable?: true;
  /** La règle n'est pas encore validée par le fondateur (`NeedRule.aVerifier`) : la ligne sort « À vérifier ». */
  aVerifier?: string;
  /** La dimension retenue, dite sous l'article (`NeedRule.hypothese`, Greg, 5 décembre 2026). */
  hypothese?: string;
  /** La question que « Modifier » rouvre (`param:<clé>`). */
  hypotheseCle?: string;
  /** La dimension est supposée (`NeedRule.hypotheseSupposee`) : l'hypothèse part aussi chez le négoce. */
  hypotheseSupposee?: true;
  /** La règle se lit sur la ligne fermée (`NeedRule.hypotheseVisible`). */
  hypotheseVisible?: true;
  /** Données encore inconnues, sans effet sur la commande (le développé des feuilles) : la ligne attend leur réponse. */
  unknownParams?: string[];
  trace: TraceLine[];
}

export interface WorkItemResult {
  workItemId: string;
  referentialVersion: string;
  needs: NeedResult[];
  /**
   * La prochaine question (une seule à la fois) : celle qui débloque le
   * plus de besoins cités par le devis. Jamais pour un besoin seulement
   * suggéré (« À confirmer » suffit).
   */
  nextQuestion: Question | null;
}

class Stop extends Error {
  constructor(
    readonly outcome: { status: "question"; question: Question } | { status: "unknown"; reason: string; missing?: MissingData },
  ) {
    super("stop");
  }
}
/** Une entrée de table sous son premier seuil (pente trop faible pour la table) : un arrêt qu'une donnée `horsTable` reprend. */
class HorsTable extends Stop {}

/** « 1 305,43 » : à la française, milliers séparés (texte montré à l'artisan). */
const fr = (d: Decimal, places = 2) => {
  const [int, dec] = d.toDecimalPlaces(places).toFixed().split(".");
  return `${int!.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}${dec ? `,${dec}` : ""}`;
};

/** Ce dont une règle a besoin pour être déterministe, rangé par nature (jamais mélangé). */
export interface RequiredInputs {
  /** Produits à identifier (emplacements). */
  products: { slot: string; label: string }[];
  /** Données du chantier et préférences de l'artisan (paramètres). */
  params: { key: string; label: string; kind: "site_data" | "artisan_preference" }[];
  /** Caractéristiques fabricant citées. */
  manufacturerSpecs: { slot: string; key: string; label: string }[];
  /** Conditions de pose citées. */
  installationConditions: string[];
  /** Conditionnement de l'unité de commande du produit. */
  packaging: true;
}

/**
 * Liste exacte des données dont une règle a besoin. Sans l'une d'elles, le
 * moteur ne calcule pas : il la lit dans le devis, ou la demande. Aucune
 * valeur par défaut, aucun choix à la place de l'artisan.
 */
export function requiredInputs(ref: Referential, workItemId: string, needId: string): RequiredInputs {
  const work = ref.workItems.find((w) => w.id === baseOf(workItemId));
  const rule = work?.needs.find((n) => n.id === needId);
  if (!work || !rule) throw new Error(`Besoin inconnu : ${workItemId}/${needId}`);
  const vars = new Set(formulaVariables(parseFormula(rule.formula)));
  // Une valeur intermédiaire ou une table cite d'autres données : elles font partie du besoin.
  for (let grew = true; grew; ) {
    grew = false;
    for (const v of [...vars]) {
      const derived = work.derived?.find((d) => d.key === v);
      const table = v.startsWith("table.") ? work.tables?.[v.slice("table.".length)] : undefined;
      const other = v.startsWith("commande.") ? work.needs.find((n) => n.id === v.slice("commande.".length)) : undefined;
      const pts = v.startsWith("points.") ? work.points?.[v.slice("points.".length)] : undefined;
      const more = derived || other
        ? formulaVariables(parseFormula((derived ?? other)!.formula))
        : table
          ? table.axes.map((a) => a.param)
          : pts
            ? [...pts.keys.map((k) => k.variable), ...formulaVariables(parseFormula(pts.otherwise))]
            : [];
      for (const m of more) if (!vars.has(m)) (vars.add(m), (grew = true));
    }
  }
  // Les bornes d'un paramètre utilisé (pureau entre mini et maxi de la fiche) font partie des données requises.
  for (const p of work.params) if (vars.has(p.key) && p.range) [p.range.min, p.range.max].forEach((v) => vars.add(v));
  const isSpec = (v: string) => v.includes(".") && !v.startsWith("regle.") && !v.startsWith("table.") && !v.startsWith("commande.") && !v.startsWith("points.");
  const slotKeys = new Set([rule.slot, ...[...vars].filter(isSpec).map((v) => v.split(".")[0]!)]);
  return {
    products: work.slots.filter((s) => slotKeys.has(s.key)).map((s) => ({ slot: s.key, label: s.label })),
    params: work.params.filter((p) => vars.has(p.key)).map((p) => ({ key: p.key, label: p.label, kind: p.kind })),
    manufacturerSpecs: [...vars]
      .filter(isSpec)
      .map((v) => {
        const [slot, key] = v.split(".") as [string, string];
        const family = ref.families.find((f) => f.code === work.slots.find((s) => s.key === slot)?.family);
        return { slot, key, label: family?.attributes.find((a) => a.key === key)?.label ?? key };
      }),
    installationConditions: [...vars].filter((v) => v.startsWith("regle.")).map((v) => v.slice("regle.".length)),
    packaging: true,
  };
}

export function computeWorkItem(ref: Referential, input: WorkItemInput, options: EngineOptions = {}): WorkItemResult {
  const work = ref.workItems.find((w) => w.id === baseOf(input.workItemId));
  if (!work) throw new Error(`Ouvrage inconnu du référentiel : ${input.workItemId}`);
  const sources = new Map(ref.sources.map((s) => [s.id, s]));
  // Un besoin qui exige une donnée que rien ne donne (ni devis, ni réponse, ni hypothèse) n'existe pas pour ce chantier.
  const defaultOf = (def: ParamDef | undefined) => (def && !input.askInstead?.includes(def.key) ? def.default : undefined);
  const known = (key: string) => input.params[key] !== undefined || defaultOf(work.params.find((p) => p.key === key)) !== undefined;
  // Dans l'ordre : un besoin peut partir de la commande d'un besoin précédent (« commande.ardoises »).
  const done = new Map<string, Earlier>();
  // Condition d'existence d'un besoin (« faconnage < 2 ») : jugée sur les données connues (réponse, devis,
  // hypothèse fixe) ; une donnée encore inconnue laisse le besoin exister, et il posera sa question.
  // La valeur connue d'une variable de condition : une constante, une donnée donnée, une hypothèse fixe, ou une hypothèse
  // CALCULÉE (« largeur de bobine » sur « Je ne sais pas » : 500 dès la zone 3) quand ses propres variables sont connues.
  const connue = (ruleId: string, name: string, profondeur = 0): IntervalValue | null => {
    if (name.startsWith("regle.")) {
      const c = work.constants?.[name.slice("regle.".length)];
      if (!c) throw new FormulaError(`Condition du besoin ${ruleId} : constante inconnue ${name}`);
      const u = parseRefUnit(c.unit);
      return point(new Decimal(c.value).times(u.factor), u.dim);
    }
    const def = work.params.find((p) => p.key === name);
    if (!def) throw new FormulaError(`Condition du besoin ${ruleId} : variable inconnue ${name}`);
    const factor = parseRefUnit(def.unit);
    const given = input.params[name];
    if (given) return point(new Decimal(given.value).times(parseRefUnit(given.unit).factor), factor.dim);
    const d = defaultOf(def);
    if (d?.value !== undefined) return point(new Decimal(d.value).times(factor.factor), factor.dim);
    if (d?.formula && !d.whenGiven && profondeur < 3) {
      const f = parseFormula(d.formula);
      const vals = new Map<string, IntervalValue>();
      for (const n of formulaVariables(f)) {
        const v = connue(ruleId, n, profondeur + 1);
        if (!v) return null;
        vals.set(n, v);
      }
      try {
        return evaluateInterval(f, (n) => vals.get(n)!);
      } catch {
        return null;
      }
    }
    return null;
  };
  const applies = (rule: NeedRule): boolean => {
    if (!rule.when) return true;
    const expr = parseFormula(rule.when);
    const values = new Map<string, IntervalValue>();
    for (const name of formulaVariables(expr)) {
      const v = connue(rule.id, name);
      // Donnée inconnue : toutes les valeurs restent possibles ; le besoin existe si la condition PEUT être vraie
      // (il posera alors sa question), et n'existe pas si elle est fausse quoi qu'il arrive.
      if (!v) {
        const def = work.params.find((p) => p.key === name);
        values.set(name, { lo: new Decimal(-Infinity), hi: new Decimal(Infinity), dim: parseRefUnit(def!.unit).dim });
        continue;
      }
      values.set(name, v);
    }
    const v = evaluateInterval(expr, (name) => values.get(name)!);
    return !v.hi.isZero();
  };
  // RÈGLE NUMÉRO UN : un article sort seulement s'il est écrit au devis (ou en est la forme d'achat), ou s'il en est
  // l'accessoire indissociable. Rien « du métier » d'office : pas d'écran, pas de liteaux, pas de colliers non écrits.
  // §49.1 : vaut pour TOUS les tiroirs, tous les métiers ; seule la validation du référentiel voit tous les articles.
  const writtenSlot = (key: string): boolean => {
    const slot = work.slots.find((s) => s.key === key);
    return !!slot && (input.mentioned.includes(slot.key) || (slot.indissociable === true && !(input.suggestions && slot.suggested)) || (slot.formOf !== undefined && (input.mentioned.includes(slot.formOf) || work.slots.some((x) => x.key === slot.formOf && x.formOf !== undefined && input.mentioned.includes(x.formOf)))));
  };
  const citedSlot = (key: string) => input.cited?.find((c) => c.slot === key && !input.mentioned.includes(key));
  // Consommables de pose (§49.1 point 4) : seulement sur le « oui » de l'artisan, et liés à une ligne écrite.
  // RÈGLE CHANGÉE (Greg, 18 novembre 2026) : sur le chemin de la lecture (étape « Suggestions »), plus de question
  // oui / non et plus d'habitude : un consommable n'existe que coché (alors écrit). Seule une réponse « oui » déjà
  // donnée sur un ancien chantier garde ses consommables. Avant : la question « je les ajoute à la liste ? ».
  const consumables = input.suggestions ? (input.params[CONSUMABLES_KEY]?.value ?? "0") : (input.params[CONSUMABLES_KEY]?.value ?? input.preferences?.params?.[CONSUMABLES_KEY]);
  const consumableOf = (rule: NeedRule) => !writtenSlot(rule.slot) && isConsumableNeed(ref, work, rule);
  const everything = options.everyArticle === true || ref.writtenOnly === false;
  const written = (rule: NeedRule): boolean => {
    // Un article qui n'existe que comme suggestion transversale (la sortie de ventilation, proposée sur toute couverture) ne
    // sort que coché, même sur la fiche complète : il n'est l'accessoire d'aucun article écrit.
    if (!writtenSlot(rule.slot) && work.slots.find((x) => x.key === rule.slot)?.suggested?.unlessWorks) return false;
    if (everything || writtenSlot(rule.slot)) return true;
    if (!isConsumableNeed(ref, work, rule)) return citedSlot(rule.slot) !== undefined;
    if (consumables !== undefined && Number(consumables) < 1) return false;
    // Lié à une ligne écrite : l'emplacement nommé (les soudures citées à la pose), sinon un article écrit de l'ouvrage.
    return rule.consumableFor ? writtenSlot(rule.consumableFor) || citedSlot(rule.consumableFor) !== undefined : work.slots.some((s) => input.mentioned.includes(s.key));
  };
  const needs = work.needs
    .filter((rule) => written(rule) && (rule.requires ?? []).every(known) && applies(rule))
    .map((rule): NeedResult => {
      const consumable = !everything && consumableOf(rule);
      // Pas encore de réponse à la question consommables : elle se pose (une fois pour tout le chantier).
      if (consumable && consumables === undefined) {
        const slot = work.slots.find((x) => x.key === rule.slot)!;
        return { needId: rule.id, slot: slot.key, family: slot.family, label: slot.label, slotLabel: slot.label, origin: "deduced", status: "question", question: CONSUMABLES_QUESTION, provisional: false, assumptions: [], trace: [], consumable: true };
      }
      let exact: IntervalValue | undefined;
      const result = computeNeed(ref, work, rule, input, sources, options, done, (v) => (exact = v));
      done.set(rule.id, { result, ...(exact ? { exact } : {}) });
      const cited = consumable ? undefined : citedSlot(rule.slot);
      // Cité par la pose ou consommable accepté : il sort dans la liste (orange), jamais en simple suggestion.
      const listed = (cited && !everything) || consumable ? { origin: result.origin === "suggested" ? ("deduced" as const) : result.origin } : {};
      return { ...result, ...listed, ...(cited && !everything ? { citedAs: cited.word } : {}), ...(consumable ? { consumable: true as const } : {}), ...(rule.aVerifier && !everything ? { aVerifier: rule.aVerifier } : {}) };
    })
    .filter((n) => !(work.needs.find((r) => r.id === n.needId)?.absentSiNul && n.status === "calculated" && n.quantity && Number(n.quantity.value) === 0));
  // La question qui débloque le plus de besoins demandés par le devis (à égalité : la première).
  const asked = needs.filter((n) => n.question && n.origin !== "suggested").map((n) => n.question!);
  const count = (key: string) => asked.filter((q) => q.key === key).length;
  const nextQuestion = asked.reduce<Question | null>((best, q) => (!best || count(q.key) > count(best.key) ? q : best), null);
  return { workItemId: input.workItemId, referentialVersion: ref.version, needs, nextQuestion };
}

/**
 * Tout le CHANTIER : chaque ouvrage calculé, et une seule prochaine question
 * pour l'ensemble (celle qui débloque le plus de besoins demandés par le
 * devis ; une même question n'est posée qu'une fois, même si plusieurs
 * ouvrages en ont besoin).
 */
export function computeChantier(
  ref: Referential,
  inputs: WorkItemInput[],
  options: EngineOptions = {},
): { workItems: WorkItemResult[]; nextQuestion: Question | null; questionsPending: string[] } {
  const workItems = inputs.map((i) => computeWorkItem(ref, i, options));
  const asked = workItems.flatMap((w) => w.needs.filter((n) => n.question && n.origin !== "suggested").map((n) => n.question!));
  const count = (key: string) => asked.filter((q) => q.key === key).length;
  const nextQuestion = asked.reduce<Question | null>((best, q) => (!best || count(q.key) > count(best.key) ? q : best), null);
  return { workItems, nextQuestion, questionsPending: [...new Set(asked.map((q) => q.key))] };
}

function provenanceLine(p: { source: string; verification: { status: string; verifiedAt?: string } }, sources: Map<string, Source>): Pick<TraceLine, "from" | "verified" | "url"> {
  const s = sources.get(p.source);
  const verified = p.verification.status === "verified";
  const when = verified && p.verification.verifiedAt ? `, vérifiée le ${p.verification.verifiedAt}` : verified ? "" : ", en attente de vérification";
  return { from: `${s?.title ?? p.source}${when}`, verified, ...(s?.url ? { url: s.url } : {}) };
}

const point = (value: Decimal, dim: IntervalValue["dim"]): IntervalValue => ({ lo: value, hi: value, dim });
/** Un besoin déjà calculé de l'ouvrage, et sa valeur exacte après marge (pour « commande.<besoin> »). */
type Earlier = { result: NeedResult; exact?: IntervalValue };

/** « III » pour la région ardoise 3 : la valeur dite, quand le référentiel en donne une. */
const displayed = (def: ParamDef, raw: string | undefined): { shown?: string } => {
  if (!def.display || raw === undefined) return {};
  const hit = Object.entries(def.display).find(([k]) => /^-?\d+(\.\d+)?$/.test(raw) && new Decimal(k).equals(new Decimal(raw)));
  return hit ? { shown: hit[1] } : {};
};
const isPoint = (v: IntervalValue) => v.lo.equals(v.hi);

function computeNeed(
  ref: Referential,
  work: WorkItemType,
  rule: NeedRule,
  input: WorkItemInput,
  sources: Map<string, Source>,
  options: EngineOptions,
  earlier: ReadonlyMap<string, Earlier> = new Map(),
  /** Reçoit le besoin exact après marge (dans l'unité du besoin), pour un besoin suivant qui en part. */
  onNeed: (need: IntervalValue) => void = () => {},
): NeedResult {
  const slot = work.slots.find((s) => s.key === rule.slot)!;
  let preferenceIgnored: string | undefined;
  const productFor = (slotKey: string): { product: Product; choice: SlotChoice | { origin: "preference" | "proposal" | "default" | "declined" } } | undefined => {
    const chosen = input.products[slotKey];
    if (chosen) {
      const p = ref.products.find((x) => x.id === chosen.productId);
      return p ? { product: p, choice: chosen } : undefined;
    }
    // Pas sur le devis : le produit habituel de l'entreprise évite la question (établi) ou la simplifie (à reconfirmer).
    // Il ne passe JAMAIS outre le référentiel : un produit inconnu ou d'une autre famille est écarté.
    const slotDef = work.slots.find((s) => s.key === slotKey);
    const family = slotDef?.family;
    for (const kind of ["preference", "proposal"] as const) {
      const map = kind === "preference" ? input.preferences?.products : input.preferences?.proposals;
      const preferred = map?.[slotKey] ?? (family ? map?.[family] : undefined);
      if (!preferred) continue;
      const p = ref.products.find((x) => x.id === preferred);
      if (p && p.family === family) return { product: p, choice: { origin: kind } };
      if (slotKey === slot.key) {
        preferenceIgnored = p
          ? `Produit habituel « ${p.shortLabel} » écarté : ce n'est pas un produit de cette famille.`
          : `Produit habituel écarté : il n'est plus au référentiel.`;
      }
    }
    // Rien de nommé, pas d'habitude : le produit par défaut du référentiel (pratique validée), dit comme hypothèse.
    // L'artisan a répondu « aucun de ces modèles » : le moteur calcule QUAND MÊME avec le générique de la famille
    // (« modèle à préciser » : le fournisseur met sa marque), au lieu de renvoyer la ligne à chiffrer. Le fournisseur
    // ne chiffre que ce que le référentiel ne sait pas compter.
    const usual = slotDef?.usual?.productId ? ref.products.find((x) => x.id === slotDef.usual!.productId) : undefined;
    if (usual && usual.family === family) {
      if (!input.declined?.includes(slotKey)) return { product: usual, choice: { origin: "default" } };
      if (usual.generic) return { product: usual, choice: { origin: "declined" } };
    }
    return undefined;
  };
  const resolved = productFor(slot.key);
  const product = resolved?.product;
  const origin: NeedResult["origin"] = input.mentioned.includes(slot.key) ? "explicit" : rule.core ? "deduced" : "suggested";
  const trace: TraceLine[] = [];
  const assumptions: Assumption[] = [];
  const assume = (a: Assumption) => {
    if (!assumptions.some((x) => x.key === a.key)) assumptions.push(a);
  };
  let provisional = false;
  const toConfirm: RuleToConfirm[] = [];
  /** Une règle non vérifiée entre dans le calcul : la ligne le dira (« Quantité à confirmer : … »). */
  const unverified = (key: string, text: string, p: Provenance) => {
    provisional = true;
    const full = `${ref.id}/${work.id}/${key}`;
    if (!toConfirm.some((t) => t.key === full)) toConfirm.push({ key: full, text, ...(p.conflict ? { conflict: true } : {}) });
  };
  const base = {
    needId: rule.id,
    slot: slot.key,
    family: slot.family,
    label: product ? (resolved?.choice.origin === "declined" ? `${product.shortLabel} (modèle à préciser)` : product.shortLabel) : slot.label,
    slotLabel: slot.label,
    origin,
    ...(rule.offer ? { offer: rule.offer } : {}),
    ...(resolved ? { productOrigin: resolved.choice.origin } : {}),
    ...(preferenceIgnored ? { preferenceIgnored } : {}),
    formula: rule.formula,
    ...(rule.exclusions ? { exclusions: rule.exclusions } : {}),
  };

  const gap = (m: Omit<MissingData, "workItemId" | "slot" | "family">): MissingData => ({ workItemId: work.id, slot: slot.key, family: slot.family, ...m });
  /** Une donnée du référentiel n'est utilisable que vérifiée (ou en brouillon, sur l'écran du validateur). */
  const useFact = (label: string, fact: Fact, missing: Omit<MissingData, "workItemId" | "slot" | "family" | "label" | "sourceId">): IntervalValue => {
    const blocked = (reason: string) => new Stop({ status: "unknown", reason, missing: gap({ ...missing, label, sourceId: fact.source }) });
    if (fact.verification.status === "deprecated") throw blocked(`Donnée retirée du référentiel : ${label}.`);
    if (fact.verification.status === "draft" || fact.conflict) {
      if (!options.acceptDraft) throw blocked(`Donnée en attente de vérification : ${label} (${sources.get(fact.source)?.title ?? fact.source}).`);
      // Un conditionnement se dit par son nom (« longueur de 3 m »), une règle par son nom et sa valeur (« colle 4 kg/m² »).
      // « 6,7 m de tube par m² » : quand le nom dit « par … », la valeur ne garde que son unité du dessus (« m », pas « m/m² »).
      const shownUnit = fact.label?.includes(" par ") ? fact.unit.split("/")[0]! : fact.unit;
      const value = `${fact.value.replace(".", ",")} ${unitWords(shownUnit)}`.trim();
      // Un nom de règle avec « {v} » y place la valeur ; un nom sans « {v} » se suffit (« colle +5 % de reste »).
      const text = label.startsWith(CONTENT) ? label.slice(CONTENT.length) : fact.label !== undefined ? fact.label.replace("{v}", value) : `${label} ${value}`;
      unverified(`${label}=${fact.value}`, text, fact);
    }
    const unit = parseRefUnit(fact.unit);
    trace.push({ label, value: fact.value.replace(".", ","), unit: fact.unit, origin: "referential", ...provenanceLine(fact, sources) });
    return point(new Decimal(fact.value).times(unit.factor), unit.dim);
  };

  try {
    if (rule.verification.status !== "verified") {
      if (rule.verification.status === "deprecated" || !options.acceptDraft) {
        throw new Stop({
          status: "unknown",
          // La source détaillée va dans « missing » (liste à documenter) ; l'artisan lit une phrase courte.
          reason: "Règle de calcul en attente de vérification.",
          missing: gap({ kind: "rule", label: `Règle de calcul : ${slot.label.toLowerCase()}`, sourceId: rule.source }),
        });
      }
      unverified(`besoin.${rule.id}`, rule.short ?? "", rule);
    }

    // 1. Le produit : écrit sur le devis, confirmé, ou habituel ; sinon UNE question.
    //    Si la règle n'utilise AUCUNE caractéristique du produit (2 descentes × 4 m = 8 m de tube),
    //    le besoin se calcule quand même : seule la conversion en unités de vente attend le produit.
    const usesProduct = formulaVariables(parseFormula(rule.formula)).some((v) => v.startsWith(`${slot.key}.`));
    if (!product && usesProduct) {
      const candidates = ref.products.filter((p) => p.family === slot.family && !estMoyenne(ref, p.id));
      if (candidates.length === 0) {
        throw new Stop({ status: "unknown", reason: `Calcul impossible sans les données du produit (${slot.label}).`, missing: gap({ kind: "product", label: slot.label }) });
      }
      throw new Stop({
        status: "question",
        question: {
          key: `product:${slot.key}`,
          kind: "choose_product",
          text: slot.ask ?? `Quel produit pour : ${slot.label.toLowerCase()} ?`,
          options: candidates.map((p) => ({ label: p.shortLabel, value: p.id })),
        },
      });
    }
    if (product && resolved?.choice.origin === "alias") {
      throw new Stop({
        status: "question",
        question: {
          key: `product:${slot.key}`,
          kind: "confirm_product",
          text: `J'ai identifié : ${product.shortLabel}. C'est bien ce modèle ?`,
          options: [
            { label: "Oui", value: product.id },
            { label: "Modifier", value: "" },
          ],
        },
      });
    }
    if (product && resolved?.choice.origin === "proposal") {
      throw new Stop({
        status: "question",
        question: {
          key: `product:${slot.key}`,
          kind: "confirm_product",
          // Le tutoiement de l'appli (avant : « … habituel de votre entreprise : X. On le garde … »).
          text: `D'habitude, tu prends : ${product.shortLabel}. On garde pour ce chantier ?`,
          options: [
            { label: "Oui", value: product.id },
            { label: "Modifier", value: "" },
          ],
        },
      });
    }
    if (product && resolved) {
      const o = resolved.choice.origin;
      if (o === "default") {
        const usual = slot.usual!;
        trace.push({ label: "Produit", value: product.shortLabel, unit: "", from: `Par défaut : ${usual.text}`, origin: "assumption", verified: true });
        assume({ key: `product:${slot.key}`, label: slot.label, value: product.shortLabel, unit: "", note: usual.text, ...(usual.sur ? { sur: true as const } : {}) });
      } else if (o === "declined") {
        // Pas d'hypothèse à re-poser : l'artisan a déjà dit qu'aucun modèle proposé ne convenait.
        trace.push({ label: "Produit", value: `${product.shortLabel} (modèle à préciser)`, unit: "", from: "Aucun des modèles proposés ne convient : le fournisseur propose le sien pour cette quantité", origin: "project", verified: true });
      } else {
        trace.push({
          label: "Produit",
          value: product.shortLabel,
          unit: "",
          from: o === "preference" ? "Préférence de votre entreprise" : o === "artisan" ? "Votre choix pour ce chantier" : "Devis",
          origin: o === "preference" ? "company" : o === "artisan" ? "project" : "devis",
          verified: true,
        });
      }
    }

    // 2. Les valeurs de la formule. Une donnée de chantier inconnue n'est pas devinée :
    //    elle prend TOUTES ses valeurs admissibles (intervalle), et on regarde si la commande change.
    const expr = parseFormula(rule.formula);
    const missing: { key: string; label: string; question: Question }[] = [];
    const derivedCache = new Map<string, IntervalValue>();
    let bornerLesTables = false;
    let horsTableVu = false;
    /** La phrase ⓘ d'une donnée prise hors table (le pureau tiré du format et du crochet), une fois par ouvrage. */
    let horsTableDit: string | undefined;
    /**
     * La valeur que donnerait la formule par défaut d'une donnée si les tables s'arrêtaient à leur première ligne : la
     * plus proche des tables (pureau proposé en bouton). Ses traces et ses valeurs intermédiaires ne restent pas.
     */
    const auBordDesTables = (def: ParamDef): { valeur: IntervalValue; hors: boolean } | null => {
      if (!def.default?.formula) return null;
      const avant = { trace: trace.length, assumptions: assumptions.length, toConfirm: toConfirm.length, missing: missing.length, cache: new Set(derivedCache.keys()), provisional };
      bornerLesTables = true;
      horsTableVu = false;
      try {
        return { valeur: evaluateInterval(parseFormula(def.default.formula), valueOf), hors: horsTableVu };
      } catch {
        return null;
      } finally {
        bornerLesTables = false;
        trace.length = avant.trace;
        assumptions.length = avant.assumptions;
        toConfirm.length = avant.toConfirm;
        missing.length = avant.missing;
        for (const k of [...derivedCache.keys()]) if (!avant.cache.has(k)) derivedCache.delete(k);
        provisional = avant.provisional;
      }
    };
    const valueOf = (name: string): IntervalValue => {
      const [head, attr] = name.split(".");
      if (attr !== undefined) {
        if (head === "table") {
          const table = work.tables?.[attr];
          if (!table) throw new Stop({ status: "unknown", reason: `Table absente du référentiel : ${attr}.`, missing: gap({ kind: "constant", label: attr.replace(/_/g, " "), attribute: attr }) });
          return useTable(attr, table);
        }
        if (head === "points") {
          const pts = work.points?.[attr];
          if (!pts) throw new Stop({ status: "unknown", reason: `Table absente du référentiel : ${attr}.`, missing: gap({ kind: "constant", label: attr.replace(/_/g, " "), attribute: attr }) });
          return usePoints(pts);
        }
        if (head === "commande") {
          const other = earlier.get(attr)?.result;
          const exactOther = earlier.get(attr)?.exact;
          const otherRule = work.needs.find((n) => n.id === attr);
          if (!other || !otherRule) throw new Stop({ status: "unknown", reason: `Calcul impossible : il part d'un autre besoin non calculé (${attr}).` });
          // Les ardoises attendent une réponse : les crochets aussi, avec la même question.
          if (other.status === "question" && other.question) throw new Stop({ status: "question", question: other.question });
          if (other.status !== "calculated" || !exactOther) throw new Stop({ status: "unknown", reason: `Calcul impossible tant que « ${other.slotLabel.toLowerCase()} » n'est pas calculé.` });
          const unit = parseRefUnit(otherRule.unit);
          // La valeur exacte, arrondie à l'unité comme la commande (jamais la valeur affichée, arrondie au centième).
          const lo = exactOther.lo.ceil();
          const hi = exactOther.hi.ceil();
          trace.push({
            label: `${other.slotLabel} après marge`,
            value: lo.equals(hi) ? fr(lo, 0) : `${fr(lo, 0)} à ${fr(hi, 0)}`,
            unit: otherRule.unit,
            from: "Calcul ci-dessus",
            verified: true,
          });
          return { lo: lo.times(unit.factor), hi: hi.times(unit.factor), dim: unit.dim };
        }
        if (head === "regle") {
          const fact = work.constants[attr];
          if (!fact) throw new Stop({ status: "unknown", reason: `Constante absente du référentiel : ${attr}.`, missing: gap({ kind: "constant", label: attr.replace(/_/g, " "), attribute: attr }) });
          return useFact(attr.replace(/_/g, " "), fact, { kind: "constant", attribute: attr });
        }
        const p = productFor(head!)?.product;
        const family = ref.families.find((f) => f.code === work.slots.find((s) => s.key === head)?.family);
        const def = family?.attributes.find((a) => a.key === attr);
        const fact = p?.attributes[attr];
        // Banc du calcul (C08, 21 novembre 2026, « ardoises identiques à l'existant ») : le produit n'est pas dit et le calcul
        // en a besoin par une règle dérivée (le pureau) : c'est UNE question (« quelle ardoise ? »), jamais une ligne « à
        // chiffrer » sans la question qui la débloque.
        if (!p) {
          const headSlot = work.slots.find((s) => s.key === head);
          const candidates = headSlot ? ref.products.filter((x) => x.family === headSlot.family && !estMoyenne(ref, x.id)) : [];
          if (headSlot && candidates.length > 0 && !input.declined?.includes(headSlot.key)) {
            throw new Stop({
              status: "question",
              question: { key: `product:${headSlot.key}`, kind: "choose_product", text: headSlot.ask ?? `Quel produit pour : ${headSlot.label.toLowerCase()} ?`, options: candidates.map((x) => ({ label: x.shortLabel, value: x.id })) },
            });
          }
        }
        if (!p || !fact) {
          throw new Stop({
            status: "unknown",
            // Un modèle pas choisi (« Je ne sais pas ») : rien d'inventé, la ligne le dit avec les mots du comptoir (Greg, 25
            // décembre 2026 ; avant : « Calcul impossible sans « Pureau minimal » de tuile. »).
            reason: p ? `Calcul impossible sans « ${def?.label ?? attr} » de ${p.shortLabel}.` : `À préciser avec ton négoce : le nombre dépend du modèle de ${(work.slots.find((x) => x.key === head)?.label ?? String(head)).toLowerCase()}.`,
            missing: gap({ kind: "product_data", label: def?.label ?? attr, attribute: attr, ...(p ? { productId: p.id } : {}) }),
          });
        }
        return useFact(`${def?.label ?? attr} (${p.shortLabel})`, fact, { kind: "product_data", attribute: attr, productId: p.id });
      }
      const derived = work.derived?.find((d) => d.key === name);
      if (derived) {
        const cached = derivedCache.get(name);
        if (cached) return cached;
        if (derived.verification.status !== "verified") {
          if (derived.verification.status === "deprecated" || !options.acceptDraft) {
            throw new Stop({ status: "unknown", reason: "Règle de calcul en attente de vérification.", missing: gap({ kind: "rule", label: `Règle : ${derived.label.toLowerCase()}`, sourceId: derived.source }) });
          }
          unverified(`calcul.${derived.key}`, "", derived);
        }
        const unit = parseRefUnit(derived.unit);
        const v = evaluateInterval(parseFormula(derived.formula), valueOf);
        if (!sameDim(v.dim, unit.dim)) throw new FormulaError(`La valeur ${derived.key} ne donne pas des ${derived.unit}`);
        derivedCache.set(name, v);
        const shown = (x: Decimal) => fr(x.dividedBy(unit.factor));
        trace.push({ label: derived.label, value: isPoint(v) ? shown(v.lo) : `${shown(v.lo)} à ${shown(v.hi)}`, unit: derived.unit, origin: "referential", ...provenanceLine(derived, sources) });
        if (derived.shown && isPoint(v)) assume({ key: `derived:${derived.key}`, label: derived.label, value: shown(v.lo), unit: derived.unit });
        return v;
      }
      const def = work.params.find((p) => p.key === name);
      if (!def) throw new FormulaError(`Variable inconnue : ${name}`);
      const expected = parseRefUnit(def.unit);
      const bounds = def.range ? { min: valueOf(def.range.min), max: valueOf(def.range.max) } : null;
      const given = input.params[name];
      // Une hypothèse qui ne vaut QUE tirée d'une autre donnée (`whenGiven` sans valeur ni formule : la gouttière sur la
      // longueur du toit, Greg, 22 décembre 2026) : sans cette donnée, pas d'hypothèse, la question se pose.
      const seulementTiree = !!def.default?.whenGiven && !def.default.formula && def.default.value === undefined && !input.params[def.default.whenGiven.param];
      if (!given && def.default && !seulementTiree && !input.askInstead?.includes(name)) {
        if (!def.horsTable) return useDefault(def, def.default, expected);
        try {
          return useDefault(def, def.default, expected);
        } catch (e) {
          if (!(e instanceof HorsTable)) throw e;
          // AVERTIR SANS IMPOSER (Greg, 13 décembre 2026, correction) : la pente dite est gardée et le pureau NE SE DEMANDE
          // PAS : il se déduit du format et de la taille du crochet (écrite au devis, sinon la valeur la plus proche des tables),
          // dit par une ⓘ modifiable (la taille du crochet) ; une alerte discrète, non bloquante, et le calcul part.
          derivedCache.delete(`default:${def.key}`);
          const ht = def.horsTable;
          const crochetDit = ht.depuis && input.params[ht.depuis.param];
          let v: IntervalValue;
          if (crochetDit) {
            v = useDefault(def, { ...def.default, formula: ht.depuis!.formula, note: ht.depuis!.note }, expected);
          } else {
            bornerLesTables = true;
            try {
              v = useDefault(def, def.default, expected);
            } finally {
              bornerLesTables = false;
            }
          }
          const alerteCle = `${ref.id}/${work.id}/alerte:${def.key}`;
          if (![...earlier.values()].some((x) => (x.result.toConfirm ?? []).some((t) => t.key === alerteCle))) {
            if (ht.alerte && !toConfirm.some((t) => t.key === alerteCle)) toConfirm.push({ key: alerteCle, text: ht.alerte, said: true, local: true, alerte: true });
            if (ht.dit && isPoint(v)) {
              let dit = ht.dit.replace("{v}", fr(v.lo.dividedBy(expected.factor), 1));
              if (ht.depuis) {
                try {
                  const c = valueOf(ht.depuis.param);
                  const cd = (work.params.find((p) => p.key === ht.depuis!.param) ?? null);
                  const cu = cd ? parseRefUnit(cd.unit) : null;
                  dit = dit.replace("{crochet}", isPoint(c) && cu ? fr(c.lo.dividedBy(cu.factor), 0) : "?");
                } catch {
                  dit = dit.replace("{crochet}", "?");
                }
              }
              if (!/\?/.test(dit)) horsTableDit = dit;
            }
          }
          return v;
        }
      }
      if (!given) {
        if (!missing.some((m) => m.key === name)) {
          missing.push({
            key: name,
            label: def.label,
            question: { key: `param:${name}`, kind: "param", text: (def.questionSelon && input.params[def.questionSelon.param] ? def.questionSelon.textes[input.params[def.questionSelon.param]!.value] : undefined) ?? def.question, unit: def.unit, ...(def.hint ? { hint: def.hint } : {}), ...(def.choices ? { options: def.choices } : {}), ...(def.named ? { named: true } : {}), ...(def.autre ? { autre: def.autre } : {}) },
          });
        }
        if (bounds) return { lo: bounds.min.lo, hi: bounds.max.hi, dim: expected.dim };
        // Une donnée à boutons, pas encore répondue : l'une de ses réponses proposées, pas n'importe quelle valeur.
        const options = def.withinChoices ? (def.choices ?? []).map((c) => new Decimal(c.value).times(expected.factor)) : [];
        if (options.length > 0) return { lo: Decimal.min(...options), hi: Decimal.max(...options), dim: expected.dim };
        return { lo: new Decimal(-Infinity), hi: new Decimal(Infinity), dim: expected.dim };
      }
      // Une pente donnée en % (devis, ancienne réponse) est lue en degrés : la pente est en degrés partout.
      const read = isAngleUnit(def.unit) && given.unit.trim() === "%" ? { value: percentSlopeToDegrees(new Decimal(given.value)).toString(), unit: def.unit } : given;
      const unit = parseRefUnit(read.unit);
      if (!sameDim(unit.dim, expected.dim)) throw new Stop({ status: "unknown", reason: `${def.label} : unité « ${given.unit} » incompatible (attendu ${def.unit}).` });
      const value = new Decimal(read.value).times(unit.factor);
      if (bounds && (value.lessThan(bounds.min.lo) || value.greaterThan(bounds.max.hi))) {
        throw new Stop({
          status: "question",
          question: {
            key: `param:${name}`,
            kind: "param",
            text: `${def.label} hors des valeurs de la fiche : pouvez-vous vérifier ?`,
            unit: def.unit,
            hint: `Entre ${fr(bounds.min.lo.dividedBy(expected.factor))} et ${fr(bounds.max.hi.dividedBy(expected.factor))} ${def.unit}.`,
          },
        });
      }
      trace.push({
        label: def.label,
        value: read.value.replace(".", ","),
        unit: read.unit,
        ...(given.text ? { shown: given.text } : displayed(def, read.value)),
        ...(def.estimate ? { estimation: true } : {}),
        from: given.evidence ?? (given.origin === "devis" ? "Devis" : "Votre réponse"),
        origin: given.origin === "devis" ? "devis" : "project",
        verified: true,
      });
      // La donnée dite, alors que sa valeur par défaut sortirait des tables (pente faible pour ce format) : une alerte
      // discrète sur la ligne, jamais un blocage (Greg, 13 décembre 2026).
      // Une seule fois : sur la ligne principale de l'ouvrage (les ardoises), jamais sur chaque ligne qui en dépend.
      const alerteCle = `${ref.id}/${work.id}/alerte:${def.key}`;
      if (def.horsTable?.alerte && ![...earlier.values()].some((e) => (e.result.toConfirm ?? []).some((t) => t.key === alerteCle)) && auBordDesTables(def)?.hors) {
        const full = alerteCle;
        if (!toConfirm.some((t) => t.key === full)) toConfirm.push({ key: full, text: def.horsTable.alerte!, said: true, local: true, alerte: true });
      }
      // « Je ne sais pas » à une donnée dont la valeur courante est une hypothèse (`inconnu.aVerifier`, Greg, 29 novembre
      // 2026 : égout et coupes) : la ligne est calculée et reste « À vérifier » jusqu'à son « C'est bon ».
      if (given.evidence === "Je ne sais pas" && def.inconnu?.aVerifier && read.value === def.inconnu.valeur) {
        provisional = true;
        const full = `${ref.id}/${work.id}/inconnu:${def.key}`;
        const dit = displayed(def, read.value).shown ?? read.value;
        if (!toConfirm.some((t) => t.key === full)) toConfirm.push({ key: full, text: `${def.label} : ${dit}, pris par défaut (tu ne savais pas)` });
      }
      return point(value, unit.dim);
    };
    /** Hypothèse par défaut : une valeur fixe ou une formule, tracée et dite à l'artisan. */
    function useDefault(def: ParamDef, d: NonNullable<ParamDef["default"]>, expected: ReturnType<typeof parseRefUnit>): IntervalValue {
      if (d.verification.status !== "verified") {
        if (d.verification.status === "deprecated" || !options.acceptDraft) {
          throw new Stop({ status: "unknown", reason: `Hypothèse par défaut en attente de vérification : ${def.label.toLowerCase()}.`, missing: gap({ kind: "constant", label: `Hypothèse : ${def.label}`, sourceId: d.source }) });
        }
        provisional = true;
      }
      const cached = derivedCache.get(`default:${def.key}`);
      if (cached) return cached;
      let v: IntervalValue;
      // L'hypothèse suit une donnée du chantier quand celle-ci est donnée (les crochets du devis fixent le pureau).
      // Une donnée que l'artisan choisit (`demandee`, Greg, 30 novembre 2026) et pas encore répondue : l'hypothèse l'attend
      // (le pureau attend la taille des crochets), elle ne se rabat sur la règle qu'après « Je ne sais pas ».
      const from = d.whenGiven && (input.params[d.whenGiven.param] || input.askInstead?.includes(d.whenGiven.param)) ? d.whenGiven : null;
      if (from) {
        v = evaluateInterval(parseFormula(from.formula), valueOf);
        if (!sameDim(v.dim, expected.dim)) throw new FormulaError(`L'hypothèse ${def.key} ne donne pas des ${def.unit}`);
      } else if (d.formula) {
        v = evaluateInterval(parseFormula(d.formula), valueOf);
        if (!sameDim(v.dim, expected.dim)) throw new FormulaError(`L'hypothèse ${def.key} ne donne pas des ${def.unit}`);
      } else {
        v = point(new Decimal(d.value ?? "0").times(expected.factor), expected.dim);
      }
      derivedCache.set(`default:${def.key}`, v);
      const shown = (x: Decimal) => fr(x.dividedBy(expected.factor));
      const value = isPoint(v) ? shown(v.lo) : `${shown(v.lo)} à ${shown(v.hi)}`;
      const prov = provenanceLine(d, sources);
      const note = from?.note ?? d.note;
      // Hypothèse à vérifier quelle que soit sa valeur (`aVerifier` : la bobine prise sur « Je ne sais pas »).
      if (d.aVerifier && !from) {
        provisional = true;
        const full = `${ref.id}/${work.id}/defaut:${def.key}`;
        if (!toConfirm.some((t) => t.key === full)) toConfirm.push({ key: full, text: `${def.label} : ${value} ${def.unit}${note ? `, ${note}` : ""} : à vérifier` });
      } else if (d.aVerifierSiInconnu && !from && input.jeNeSaisPas?.includes(def.key)) {
        // « Je ne sais pas » à un choix de l'artisan : la règle de secours est une hypothèse, dite sur la ligne (faux couvreur G2-r20).
        provisional = true;
        const full = `${ref.id}/${work.id}/inconnu:${def.key}`;
        if (!toConfirm.some((t) => t.key === full)) toConfirm.push({ key: full, text: `${def.label} : ${value} ${def.unit}, pris par défaut (tu ne savais pas)` });
      }
      // Une valeur par défaut qui ne dit rien (« le devis n'en parle pas » : 0 m d'arêtier) n'est ni tracée ni dite en hypothèse.
      if (!def.silentDefault) {
        trace.push({ label: def.label, value, unit: def.unit, ...displayed(def, d.value), ...(def.estimate ? { estimation: true } : {}), from: `Hypothèse${note ? ` : ${note}` : ""} (${prov.from})`, verified: prov.verified, ...(prov.url ? { url: prov.url } : {}), origin: "assumption" });
        assume({ key: `param:${def.key}`, label: def.label, value: displayed(def, d.value).shown ?? value, unit: def.unit, ...(note ? { note } : {}), ...(def.choices ? { choices: def.choices } : {}), ...(def.named ? { named: true as const } : {}), ...(def.neverAsk ? { shownOnly: true as const } : {}), ...(d.sur ? { sur: true as const } : {}), ...(from ? { fromQuote: true as const } : !from && d.formula ? { computed: true as const } : {}) });
      }
      return v;
    }
    /**
     * Table de points du fabricant : la valeur de la ligne EXACTE (format, recouvrement) ; sinon la formule
     * du fabricant (interpolation), dite comme telle. Les données de la formule sont toujours évaluées,
     * pour rester affichées et modifiables (le diamètre du crochet).
     */
    function usePoints(pts: PointTable): IntervalValue {
      if (pts.verification.status !== "verified") {
        if (pts.verification.status === "deprecated" || !options.acceptDraft) {
          throw new Stop({ status: "unknown", reason: "Règle de calcul en attente de vérification.", missing: gap({ kind: "rule", label: `Table : ${pts.label.toLowerCase()}`, sourceId: pts.source }) });
        }
        unverified(`table.${pts.label}`, pts.label.toLowerCase(), pts);
      }
      const unit = parseRefUnit(pts.unit);
      const keys = pts.keys.map((k) => ({ v: valueOf(k.variable), factor: parseRefUnit(k.unit).factor }));
      const formula = evaluateInterval(parseFormula(pts.otherwise), valueOf);
      const shown = (x: Decimal) => fr(x.dividedBy(unit.factor));
      const exact = keys.every((k) => isPoint(k.v));
      if (exact && pts.admissible) checkAdmissible(pts, keys.map((k) => k.v.lo.dividedBy(k.factor)));
      const row = exact ? pts.rows.find((r) => keys.every((k, i) => k.v.lo.dividedBy(k.factor).minus(new Decimal(r[i]!)).abs().lessThan("0.000001"))) : undefined;
      if (row) {
        const value = new Decimal(row[keys.length]!);
        trace.push({ label: `${pts.label} (table ${sources.get(pts.source)?.publisher ?? "du fabricant"})`, value: fr(value), unit: pts.unit, origin: "referential", ...provenanceLine(pts, sources) });
        return point(value.times(unit.factor), unit.dim);
      }
      trace.push({
        label: `${pts.label} (formule ${sources.get(pts.source)?.publisher ?? "du fabricant"}, hors table)`,
        value: isPoint(formula) ? shown(formula.lo) : `${shown(formula.lo)} à ${shown(formula.hi)}`,
        unit: pts.unit,
        origin: "referential",
        ...provenanceLine(pts, sources),
      });
      return formula;
    }
    /**
     * Bornes du fabricant (§34) : un recouvrement hors de la plage d'un format. Les formats admis sont
     * ceux dont la plage contient ce recouvrement, du plus proche au plus éloigné.
     *  - Format écrit sur le devis (ou choisi par l'artisan) : on le GARDE toujours. La formule calcule,
     *    la ligne est marquée « estimation, recouvrement hors table », et le format voisin est un conseil
     *    (hypothèse à boutons), jamais une question bloquante.
     *  - Format venu d'une habitude ou d'un défaut : UNE question à boutons, le voisin « conseillé » d'abord.
     */
    function checkAdmissible(pts: PointTable, values: Decimal[]): void {
      const last = values.length - 1;
      const target = values[last]!;
      const rangeOf = (lead: Decimal[]) => {
        const rs = pts.rows.filter((r) => lead.every((v, i) => v.minus(new Decimal(r[i]!)).abs().lessThan("0.000001"))).map((r) => new Decimal(r[last]!));
        return rs.length ? { min: Decimal.min(...rs), max: Decimal.max(...rs) } : null;
      };
      const range = rangeOf(values.slice(0, last));
      if (!range || (target.greaterThanOrEqualTo(range.min) && target.lessThanOrEqualTo(range.max))) return;
      const slotKey = pts.admissible!.slot;
      const slotDef = work.slots.find((x) => x.key === slotKey)!;
      const chosen = productFor(slotKey);
      const current = chosen?.product;
      const fromQuote = chosen?.choice.origin === "devis" || chosen?.choice.origin === "artisan";
      const lead = pts.keys.slice(0, last);
      // Valeurs des premières clés pour un autre produit (« ardoise.longueur » en cm).
      const leadOf = (p: Product): Decimal[] | null => {
        const out: Decimal[] = [];
        for (const k of lead) {
          const [head, attr] = k.variable.split(".");
          const fact = head === slotKey && attr ? p.attributes[attr] : undefined;
          if (!fact) return null;
          out.push(new Decimal(fact.value).times(parseRefUnit(fact.unit).factor).dividedBy(parseRefUnit(k.unit).factor));
        }
        return out;
      };
      const here = values.slice(0, last);
      const candidates = ref.products
        .filter((p) => p.family === slotDef.family && p.id !== current?.id)
        .map((p) => ({ p, lead: leadOf(p) }))
        .filter((c): c is { p: Product; lead: Decimal[] } => {
          if (!c.lead) return false;
          const r = rangeOf(c.lead);
          return !!r && target.greaterThanOrEqualTo(r.min) && target.lessThanOrEqualTo(r.max);
        })
        .map((c) => ({ ...c, distance: c.lead.reduce((sum, v, i) => sum.plus(v.minus(here[i]!).abs()), new Decimal(0)) }))
        .sort((a, b) => a.distance.comparedTo(b.distance));
      const unit = pts.keys[last]!.unit;
      const bound = target.lessThan(range.min) ? `sous le minimum de ${fr(range.min, 0)} ${unit}` : `au-delà du maximum de ${fr(range.max, 0)} ${unit}`;
      const name = current?.shortLabel ?? slotDef.label;
      const variable = pts.keys[last]!.variable;
      const what = (work.derived?.find((d) => d.key === variable)?.label ?? work.params.find((p) => p.key === variable)?.label ?? variable.replace(/_/g, " ")).toLowerCase();
      const publisher = sources.get(pts.source)?.publisher ?? "fabricant";
      const plage = `${what} ${fr(target, 0)} ${unit}, ${bound} pour ce format (${publisher})`;
      // Greg, 28 novembre 2026 : « Aucun format inventé ; jamais de "conseillé" sans raison réelle », et « ne jamais redemander
      // ce qui est déjà connu ». Les formats admis sont listés du plus proche au plus éloigné, sans étiquette.
      // AVERTIR SANS IMPOSER (Greg, 13 décembre 2026) : le format en place se garde toujours d'un toucher (« je garde ») ; et
      // sans autre format admis, il est gardé (calcul par la formule, dit comme estimation), jamais un ouvrage non calculé.
      const options = [...(current ? [{ label: `${current.shortLabel} (je garde)`, value: current.id }] : []), ...candidates.map((c) => ({ label: c.p.shortLabel, value: c.p.id }))];
      if (current && (fromQuote || candidates.length === 0)) {
        // Le devis (ou l'artisan) fait foi : le format est gardé, calcul par la formule, dit comme estimation sous la flèche.
        // Avant : une hypothèse à boutons « (devis) / (conseillé) », que l'écran posait comme une question « Ardoises ? ».
        const texte = `${what.charAt(0).toUpperCase()}${what.slice(1)} ${fr(target, 0)} ${unit} hors table ${publisher} (${bound} pour ce format).`;
        trace.push({ label: "Estimation", value: texte, unit: "", from: fromQuote ? "Format écrit sur le devis, gardé" : "Format gardé (aucun autre format admis)", origin: "referential", estimation: true, verified: true, ...(provenanceLine(pts, sources).url ? { url: provenanceLine(pts, sources).url } : {}) });
        return;
      }
      const reason = `${name} non admis ici : ${plage}.`;
      trace.push({ label: "Format non admis", value: reason, unit: "", origin: "referential", ...provenanceLine(pts, sources) });
      if (candidates.length === 0) throw new Stop({ status: "unknown", reason });
      throw new Stop({
        status: "question",
        question: {
          key: `product:${slotKey}`,
          kind: "choose_product",
          text: `${reason} Quel format ?`,
          options,
        },
      });
    }
    /** Table : la cellule des plus grands seuils atteints ; une entrée hors table arrête le calcul (rien n'est deviné). */
    function useTable(name: string, table: LookupTable): IntervalValue {
      if (table.verification.status !== "verified") {
        if (table.verification.status === "deprecated" || !options.acceptDraft) {
          throw new Stop({ status: "unknown", reason: "Règle de calcul en attente de vérification.", missing: gap({ kind: "rule", label: `Table : ${table.label.toLowerCase()}`, sourceId: table.source }) });
        }
      }
      const unit = parseRefUnit(table.unit);
      const inputs = table.axes.map((axis) => {
        // Une entrée de table : une donnée de l'ouvrage, ou une valeur calculée (le côté du carreau).
        const def = work.params.find((p) => p.key === axis.param) ?? work.derived?.find((d) => d.key === axis.param);
        if (!def) throw new FormulaError(`Table ${name} : paramètre inconnu ${axis.param}`);
        const v = valueOf(axis.param);
        const factor = parseRefUnit(def.unit).factor;
        return { axis, lo: v.lo.dividedBy(factor), hi: v.hi.dividedBy(factor) };
      });
      const index = (axis: LookupTable["axes"][number], x: Decimal): number => {
        let best = -1;
        axis.thresholds.forEach((t, i) => {
          if (x.greaterThanOrEqualTo(new Decimal(t))) best = i;
        });
        return best;
      };
      const cell = (ij: number[]): Decimal => new Decimal(table.values[ij[0]!]![ij[1] ?? 0]!);
      const los = inputs.map((i) => index(i.axis, i.lo));
      const his = inputs.map((i) => index(i.axis, i.hi));
      if (his.some((i) => i < 0)) {
        // Sous la table, rien n'est deviné ; une donnée `horsTable` (le pureau) reprend l'arrêt et se demande. Pendant que le
        // moteur cherche la valeur la plus proche à proposer en bouton, la première ligne de la table sert (`bornerLesTables`).
        if (bornerLesTables) {
          horsTableVu = true;
          his.forEach((v, k) => (his[k] = Math.max(v, 0)));
          los.forEach((v, k) => (los[k] = Math.max(v, 0)));
        } else {
          const which = inputs[his.findIndex((i) => i < 0)]!;
          const def = (work.params.find((p) => p.key === which.axis.param) ?? work.derived?.find((d) => d.key === which.axis.param))!;
          throw new HorsTable({ status: "unknown", reason: `${def.label} trop faible pour cet ouvrage (minimum ${fr(new Decimal(which.axis.thresholds[0]!), 0)} ${def.unit}).` });
        }
      }
      // Entrées connues à un intervalle près : toutes les cellules entre les deux coins restent possibles.
      const candidates: Decimal[] = [];
      const i0 = Math.max(los[0]!, 0);
      for (let i = i0; i <= his[0]!; i++) {
        if (inputs.length === 1) candidates.push(cell([i]));
        else for (let j = Math.max(los[1]!, 0); j <= his[1]!; j++) candidates.push(cell([i, j]));
      }
      if (los.some((i) => i < 0)) candidates.push(new Decimal(-Infinity));
      const v: IntervalValue = { lo: Decimal.min(...candidates).times(unit.factor), hi: Decimal.max(...candidates).times(unit.factor), dim: unit.dim };
      const shown = (x: Decimal) => fr(x.dividedBy(unit.factor));
      // Une table « à vérifier » se dit avec la valeur qu'elle a donnée (« pertes de coupe 8 % »).
      if (table.verification.status !== "verified" || table.conflict)
        unverified(
          `table.${name}=${shown(v.lo)}`,
          `${table.label} ${isPoint(v) ? shown(v.lo) : `${shown(v.lo)} à ${shown(v.hi)}`} ${unitWords(table.unit)}`.trim(),
          table,
        );
      trace.push({ label: table.label, value: isPoint(v) ? shown(v.lo) : `${shown(v.lo)} à ${shown(v.hi)}`, unit: table.unit, origin: "referential", ...provenanceLine(table, sources) });
      return v;
    }
    // Condition d'existence encore indécise (« faconnage » sans réponse) : sa question, avant tout calcul.
    if (rule.when) {
      // La condition tranchée, une donnée inconnue qu'elle a rencontrée sans en avoir besoin (« bacs longs » quand
      // le rampant fait 5,5 m) n'est pas un manque : elle ne doit ni s'afficher « inconnue » ni devenir une question.
      const missingBefore = missing.length;
      const w = evaluateInterval(parseFormula(rule.when), valueOf);
      // Sauf pour la ligne « en attente » (calcul de la quantité seule) d'un besoin dont la donnée indécise ne fait que son
      // article (`precisionRequires`) : la ligne reste, orange, avec sa question (les crochets avant « Agrafe ou pointe ? »).
      const articleSeul = options.quantityOnly === true && rule.ligneEnAttente === true && missing[0] !== undefined && (rule.precisionRequires ?? []).includes(missing[0].key);
      if (!isPoint(w) && missing[0] && !articleSeul) throw new Stop({ status: "question", question: missing[0].question });
      missing.splice(missingBefore);
    }
    const raw = evaluateInterval(expr, valueOf);
    const unknownParams: string[] = [];

    // 3. Unité du besoin.
    const needUnit = parseRefUnit(rule.unit);
    if (!sameDim(raw.dim, needUnit.dim)) throw new FormulaError(`La règle ${rule.id} ne donne pas des ${rule.unit}`);

    // 4. Marge : réglage de l'entreprise (produit, puis famille), sinon règle sourcée la plus précise, sinon 0 % dit.
    const companyRate = (product ? input.preferences?.waste?.[product.id] : undefined) ?? input.preferences?.waste?.[slot.family];
    const wasteRule = ref.wasteRules
      .filter(
        (w) =>
          w.family === slot.family &&
          (w.product === undefined || w.product === product?.id) &&
          (w.workItem === undefined || w.workItem === work.id) &&
          (w.slot === undefined || w.slot === slot.key) &&
          (w.when === undefined || input.params[w.when.param]?.value === w.when.value) &&
          (w.verification.status === "verified" || options.acceptDraft),
      )
      .sort((a, b) => Number(b.when !== undefined) * 8 + Number(b.product !== undefined) * 4 + Number(b.slot !== undefined) * 2 + Number(b.workItem !== undefined) - (Number(a.when !== undefined) * 8 + Number(a.product !== undefined) * 4 + Number(a.slot !== undefined) * 2 + Number(a.workItem !== undefined)))[0];
    let factor = new Decimal(1);
    if (companyRate !== undefined) {
      factor = new Decimal(companyRate).dividedBy(100).plus(1);
    } else if (wasteRule) {
      if (wasteRule.verification.status === "draft" || wasteRule.conflict) unverified(`pertes.${slot.family}=${wasteRule.rate}`, `pertes ${wasteRule.rate.replace(".", ",")} %`, wasteRule);
      factor = new Decimal(wasteRule.rate).dividedBy(100).plus(1);
    }
    const need: IntervalValue = { lo: raw.lo.dividedBy(needUnit.factor).times(factor), hi: raw.hi.dividedBy(needUnit.factor).times(factor), dim: raw.dim };
    onNeed(need);
    const exact = missing.length === 0;
    trace.push({
      label: "Besoin calculé",
      value: exact ? fr(raw.lo.dividedBy(needUnit.factor)) : `${fr(raw.lo.dividedBy(needUnit.factor))} à ${fr(raw.hi.dividedBy(needUnit.factor))}`,
      unit: rule.unit,
      origin: "referential",
      ...provenanceLine(rule, sources),
    });
    if (companyRate !== undefined) {
      trace.push({ label: "Marge (votre réglage)", value: companyRate.replace(".", ","), unit: "%", from: "Réglage de votre entreprise", origin: "company", verified: true });
    } else if (wasteRule) {
      trace.push({ label: "Marge recommandée", value: wasteRule.rate.replace(".", ","), unit: "%", origin: "referential", ...provenanceLine(wasteRule, sources) });
    } else {
      // Ni règle sourcée, ni réglage : 0 %, et c'est dit (c'est un réglage de l'entreprise, ici vide).
      trace.push({ label: "Marge", value: "0", unit: "%", from: "Aucune marge réglée par votre entreprise", origin: "company", verified: true });
    }

    // 5. Achat : la commande pour la plus petite ET la plus grande valeur possible.
    const converted = product
      ? toPurchase(product, need, rule.unit, (label, fact) => useFact(label, fact, { kind: "packaging", productId: product.id }))
      : { pending: `Produit à identifier (${slot.label.toLowerCase()}) pour convertir en unités de vente.`, missing: gap({ kind: "product", label: slot.label }) };
    const purchaseUnavailable = converted && "pending" in converted ? converted.pending : undefined;
    const purchaseMissing = converted && "pending" in converted && converted.missing ? { ...converted.missing, workItemId: work.id, slot: slot.key, family: slot.family } : undefined;
    const purchase = converted && "pending" in converted ? null : converted;
    if (!exact) {
      const decided = purchase && purchase.orderLo.equals(purchase.orderHi) && purchase.orderLo.isFinite();
      if (!decided) {
        // L'ordre du comptoir (Greg, 30 novembre 2026 : « le format, le choix, puis la taille des crochets ») : quand ce qui
        // manque est un choix de l'artisan (`demandee`), une caractéristique de l'article placée AVANT lui dans l'ouvrage se
        // demande d'abord.
        const premier = missing[0]!;
        const rang = (k: string) => work.params.findIndex((x) => x.key === k);
        if (work.params.find((x) => x.key === premier.key)?.demandee) {
          for (const name of rule.precisionRequires ?? []) valueOf(name);
          const avant = missing.filter((m) => rule.precisionRequires?.includes(m.key) && rang(m.key) >= 0 && rang(m.key) < rang(premier.key)).sort((a, b) => rang(a.key) - rang(b.key))[0];
          if (avant) throw new Stop({ status: "question", question: avant.question });
        }
        const q = missing[0]!.question;
        const impact =
          purchase && purchase.orderLo.isFinite() && purchase.orderHi.isFinite()
            ? `De ${fr(purchase.orderLo, 0)} à ${fr(purchase.orderHi, 0)} ${purchase.unit.many} selon la réponse.`
            : undefined;
        throw new Stop({ status: "question", question: { ...q, ...(impact ? { impact } : {}) } });
      }
      // La donnée manque, mais aucune de ses valeurs possibles ne change la commande : pas de question.
      for (const m of missing) trace.push({ label: m.label, value: "inconnue", unit: "", from: "Sans effet sur la commande", verified: true });
      unknownParams.push(...missing.map((m) => m.key));
    }
    // Une donnée qui change l'ARTICLE (le diamètre, le développé) sans changer la quantité : demandée quand même,
    // après celles qui changent la quantité (les questions qu'elle cache se découvrent en rejouant ses réponses).
    for (const name of rule.precisionRequires ?? []) valueOf(name);
    const required = missing.find((m) => rule.precisionRequires?.includes(m.key));
    // Sans produit, pas d'article à préciser : le produit à identifier passe d'abord (enrichissement progressif).
    if (required && product && !options.quantityOnly) throw new Stop({ status: "question", question: required.question });
    // Précision au comptoir (§45.3) : « {longueur_bande|m} » s'écrit avec la valeur du chantier ; une valeur
    // inconnue ou en fourchette retire la précision plutôt que d'écrire un chiffre douteux. « {x|mm#} » : le nombre
    // seul, dans cette unité (« bobineau 500 × 17 m »).
    // Les données laissées en « ? » dans la désignation (« Crochets de gouttière ? dév. ? ») : la ligne les attend (§49.2).
    const blanked: string[] = [];
    const render = (template: string, blank = false, sentence = false): string | undefined => {
      const traceLen = trace.length;
      const missingLen = missing.length;
      // Écrire une phrase (précision) ne crée pas d'hypothèse ; la désignation, elle, dit les siennes (l'aspect du zinc).
      const assumedLen = sentence ? assumptions.length : Number.POSITIVE_INFINITY;
      try {
        // Une donnée qui ne s'écrit pas (« modèle laissé au négoce » : vide) ne laisse pas deux espaces.
        return template.replace(/\{([\w.]+)(?:\|([^}]+))?\}/g, (_, name: string, unitSpec?: string) => {
          // « {devis} » : la place des caractéristiques lues au devis (« zinc demi-ronde »), remplie à la liste d'achats.
          if (name === "devis") return DEVIS_MARK;
          // « {marge} » : la marge appliquée (réglage de l'entreprise ou règle du tiroir), dite à l'artisan (§49.2.4).
          if (name === "marge") return `${fr(factor.minus(1).times(100))} %`;
          // §50.7 : « {piece} » = la pièce telle que le devis l'écrit (« Bande de ventilation en Z en zinc quartz ») ; « {piece_min} »
          // la même, sans majuscule, au milieu d'une phrase (« pour habillage de rive… »). Sans pièce écrite : le nom de l'ouvrage.
          if (name === "piece" || name === "piece_min") {
            // Marchandise seule : « Fourniture de bandes de rive… » → « bandes de rive… ».
            const piece = (input.label ?? work.label.replace(/\s*\(.*$/, "")).replace(/^(?:fourniture\s+(?:et\s+pose\s+)?(?:de\s+|d['’])|pose\s+(?:de\s+|d['’]))/i, "").replace(/\s*\([^)]*$/, "").replace(FACONNAGE_DIT, "").trim();
            return name === "piece" ? piece.charAt(0).toUpperCase() + piece.slice(1) : piece.charAt(0).toLowerCase() + piece.slice(1);
          }
          // Une donnée lue dans les mots d'un devis écrit (`luDansLesMots`) garde les mots du devis ; la désignation la dit
          // répondue par l'artisan ou dite à la voix (faux couvreur G2-r21 : « Gouttière zinc demi-ronde dév. 25 »).
          // Dite à la voix (`dit`), elle s'écrit comme si elle était au devis (Greg, 5 décembre 2026).
          // RECETTE DE LANCEMENT (Greg, 12 décembre 2026, R16, R25) : avant, une donnée lue dans les mots du devis (`luDansLesMots` :
          // « nantaise », « pendante », « zinc ») n'était pas écrite, en attendant les mots du devis par un chemin qui n'existe
          // plus depuis la lecture par le code ; le négoce lisait « Gouttière dév. 40 ». Elle s'écrit maintenant comme une réponse.
          // Une qualité écrite sous « Autre » (« Ardoise d'Angers ») : telle quelle.
          const written = input.params[name]?.text;
          if (written) return written;
          // Une donnée inconnue (« Je ne sais pas », `inconnu`) ne s'écrit jamais « dév. 0 cm » : un « ? », que la phrase retire.
          const defInconnu = work.params.find((x) => x.key === name)?.inconnu;
          if (defInconnu && input.params[name]?.evidence === "Je ne sais pas" && input.params[name]?.value === defInconnu.valeur) return "?";
          const v = valueOf(name);
          // « {nb_descentes|pluriel:descente:descentes} » : le nombre et son nom accordé (« 1 descente », « 2 descentes »).
          if (unitSpec?.startsWith("pluriel:")) {
            const [, one, many] = unitSpec.split(":");
            return isPoint(v) && v.lo.isFinite() ? `${fr(v.lo)} ${v.lo.equals(1) ? one : many}` : `? ${many}`;
          }
          // §49.2.5 : la donnée qui manque reste un « ? » dans la désignation (« dév. ? »), jamais une valeur devinée.
          if (blank && (!isPoint(v) || !v.lo.isFinite())) {
            if (!sentence) blanked.push(name);
            return "?";
          }
          if (!isPoint(v) || !v.lo.isFinite()) throw new Error("précision incalculable");
          const bare = unitSpec?.endsWith("#") ?? false;
          const unitText = bare ? unitSpec!.slice(0, -1) : unitSpec;
          // Sans unité, une donnée qui a sa façon d'être dite (« 150 » → « Ø 150 », « 0 » → « VMC ») s'écrit ainsi.
          const def = unitText ? undefined : work.params.find((p) => p.key === name);
          const shown = def?.display?.[v.lo.dividedBy(parseRefUnit(def.unit).factor).toFixed()];
          if (shown !== undefined) return shown;
          const u = unitText ? parseRefUnit(unitText) : null;
          // « 30° » collé, comme on l'écrit ; les autres unités après une espace (« 25 cm »).
          return `${fr(u ? v.lo.dividedBy(u.factor) : v.lo)}${unitText && !bare ? `${unitText === "°" ? "" : " "}${unitText.replace("m2", "m²")}` : ""}`;
        }).replace(/ {2,}/g, " ").replace(/ +$/, "");
      } catch {
        return undefined;
      } finally {
        trace.splice(traceLen);
        missing.splice(missingLen);
        assumptions.splice(assumedLen);
      }
    };
    // §49.6 : une quantité estimée (feuilles d'un zinc façonné) se dit, orange, jusqu'au « C'est bon ».
    if (rule.estimate && !options.everyArticle && ref.writtenOnly !== false) toConfirm.push({ key: `estimation:${work.id}/${rule.id}`, text: rule.estimate, local: true, said: true });
    // Une précision s'écrit dès que SES valeurs sont connues et sûres (jamais une fourchette).
    // Une donnée inconnue sans effet sur la commande (le développé des feuilles) reste un « ? » dans la phrase (§49.2.5).
    // Greg, 18 novembre 2026 : jamais « développé ? » dans une ligne ; la donnée qui manque se demande, elle ne s'écrit pas.
    const precision = rule.precision ? render(rule.precision, unknownParams.length > 0, true)?.replace(/,\s*[^,;]*\s\?(?=\s*(?:;|$))/g, "") : undefined;
    const basis = rule.basis ? render(rule.basis, false, true) : undefined;
    // La mesure d'un poste (sa donnée) : la valeur lue, répondue ou par défaut, pour la corriger d'un toucher.
    const mesureDe = (cle: string | undefined): { mesure?: { valeur: string; unite: string }; modifie?: true } => {
      if (!cle) return {};
      const def = work.params.find((x) => x.key === cle);
      const given = input.params[cle];
      const valeur = given?.value ?? (input.askInstead?.includes(cle) ? undefined : def?.default?.value);
      if (!def || valeur === undefined) return {};
      return { mesure: { valeur, unite: given?.unit ?? def.unit }, ...(given?.origin === "artisan" ? { modifie: true as const } : {}) };
    };
    // Le détail du calcul (`postes`) : calculé seulement quand le besoin est exact ; leur somme doit faire le besoin.
    const postes = (() => {
      if (!exact) return undefined;
      const out: NonNullable<NeedResult["postes"]> = [];
      // Sans postes écrits dans la fiche : un seul poste, la précision de la ligne (le même affichage partout).
      if (!rule.postes) {
        const besoin = raw.lo.dividedBy(needUnit.factor);
        out.push({ id: "calcul", texte: (precision ?? basis ?? rule.exclusions ?? rule.slot).replace(/\s*\+\s*[\d,]+\s*%\s*de marge\s*$/, ""), valeur: besoin.toDecimalPlaces(2).toFixed(), unite: rule.unit });
        if (!factor.equals(1)) out.push({ id: "perte", texte: `Perte ${fr(factor.minus(1).times(100))} %`, valeur: besoin.times(factor.minus(1)).toDecimalPlaces(2).toFixed(), unite: rule.unit, perte: true });
        return out;
      }
      let somme = new Decimal(0);
      for (const p of rule.postes) {
        const [tl, ml, al] = [trace.length, missing.length, assumptions.length];
        try {
          const v = evaluateInterval(parseFormula(p.formule), valueOf);
          if (!isPoint(v)) return undefined;
          const val = v.lo.dividedBy(needUnit.factor);
          if (!p.info) somme = somme.plus(val);
          // « {= formule} » dans un libellé : un petit calcul dit en chiffres (« {= nombre de longueurs - 1} longueurs »).
          const libelle = p.libelle.replace(/\{=\s*([^}]+)\}/g, (_m, f: string) => {
            const x = evaluateInterval(parseFormula(f), valueOf);
            return isPoint(x) ? fr(x.lo) : "?";
          });
          if (!val.isZero()) out.push({ id: p.id, texte: (render(libelle, true, true) ?? libelle).replace(/\s+\?(?=\s|,|$)/g, ""), valeur: val.toDecimalPlaces(2).toFixed(), unite: rule.unit, ...(p.cle ? { cle: `param:${p.cle}@${input.workItemId}` } : {}), ...(p.info ? { info: true as const } : {}), ...mesureDe(p.cle) });
        } catch {
          return undefined;
        } finally {
          trace.splice(tl);
          missing.splice(ml);
          assumptions.splice(al);
        }
      }
      if (somme.minus(raw.lo.dividedBy(needUnit.factor)).abs().greaterThan("0.01")) throw new FormulaError(`Les postes du besoin ${rule.id} ne font pas son total`);
      if (!factor.equals(1)) out.push({ id: "perte", texte: `Perte ${fr(factor.minus(1).times(100))} %`, valeur: raw.lo.dividedBy(needUnit.factor).times(factor.minus(1)).toDecimalPlaces(2).toFixed(), unite: rule.unit, perte: true });
      return out;
    })();
    // HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : « Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin ».
    const hypothese0 = (() => {
      if (!rule.hypothese || !exact) return undefined;
      for (const modele of Array.isArray(rule.hypothese) ? rule.hypothese : [rule.hypothese]) {
        const [tl, ml, al] = [trace.length, missing.length, assumptions.length];
        try {
          let inconnu = false;
          // Greg, 12 décembre 2026 (fourchette d'une fiche) : « {sidefaut:pureau} » écarte la phrase quand la donnée est dite ;
          // « {fiche:tuile} » nomme la fiche du produit (« de la fiche Edilians », « des fiches » pour la moyenne de la famille) ;
          // « {~ formule} » dit un nombre au dixième (« 9,9 »).
          const texte = modele
            .replace(/\{sidefaut:([a-z0-9_]+)\}/g, (_m, k: string) => {
              if (input.params[k]) inconnu = true;
              return "";
            })
            .replace(/\{fiche:([a-z_]+)\}/g, (_m, k: string) => {
              const p = productFor(k)?.product;
              if (!p) {
                inconnu = true;
                return "?";
              }
              if (estMoyenne(ref, p.id)) return "des fiches";
              const src = Object.values(p.attributes).map((a) => a.source).find(Boolean);
              const editeur = src ? sources.get(src)?.publisher : undefined;
              return editeur ? `de la fiche ${editeur}` : "de la fiche du fabricant";
            })
            .replace(/\{~\s*([^}]+)\}/g, (_m, f: string) => {
              const x = evaluateInterval(parseFormula(f), valueOf);
              if (!isPoint(x)) inconnu = true;
              return isPoint(x) ? fr(x.lo, 1) : "?";
            })
            .replace(/\{=\s*([^}]+)\}/g, (_m, f: string) => {
              const x = evaluateInterval(parseFormula(f), valueOf);
              if (!isPoint(x)) inconnu = true;
              return isPoint(x) ? fr(x.lo) : "?";
            })
            // Une fiche qui ne donne qu'une valeur : « (13,5 au m²) », jamais « de 13,5 à 13,5 ».
            .replace(/\(de ([\d ,]+) à \1 /g, "($1 ");
          const rendu = render(texte, true, true) ?? texte;
          if (!inconnu && !/\?/.test(rendu) && !/(?<![\d,])0 m\b/.test(rendu)) return rendu;
        } catch {
          /* la phrase suivante */
        } finally {
          trace.splice(tl);
          missing.splice(ml);
          assumptions.splice(al);
        }
      }
      return undefined;
    })();
    // Greg, 12 décembre 2026 : un modèle non reconnu se calcule avec la valeur moyenne de sa famille, dite sous l'article.
    const usuelle = (resolved?.choice.origin === "default" || resolved?.choice.origin === "declined") && slot.usual?.surLaLigne ? slot.usual.text.charAt(0).toUpperCase() + slot.usual.text.slice(1) : undefined;
    const hypothese = [usuelle, hypothese0, horsTableDit].filter(Boolean).join(" ; ") || undefined;
    const hypotheseCle = rule.hypotheseCle ?? (horsTableDit && !hypothese0 ? work.params.find((p) => p.horsTable)?.horsTable?.modifier : undefined);
    // Une désignation calculée (« Bobineau 500 × 17 m, 0,65 ») remplace le nom du produit générique.
    // Elle s'écrit dès que SES données sont connues (le développé inconnu ne change pas un bobineau de 500 mm).
    // Le développé dit deux fois (« Bande de rive dév. 25, …, dév. 25 cm ») : celui que le devis écrit dans la pièce reste seul.
    const unDev = (d: string | undefined) => (d && (d.match(/\bd[ée]v(?:\.|elopp[ée]|\s*\d)/gi) ?? []).length > 1 ? d.replace(/,\s*dév\. [^,]*$/, "") : d);
    const designation = rule.designation ? unDev(render(rule.designation, options.blankUnknown === true && options.quantityOnly === true)) : undefined;
    const withQuote = designation?.includes(DEVIS_MARK) ? designation : undefined;
    // Retour du fondateur (2026-10-12) : un article dont la désignation garde un « ? » n'est jamais vert ; il attend la même
    // question que l'ouvrage (le développé de la gouttière pour ses crochets), et une réponse règle toutes ses lignes.
    for (const name of blanked) if (!unknownParams.includes(name)) unknownParams.push(name);
    // L'unité de vente d'une pièce dont la longueur est une donnée du chantier (« 2 tubes de 4 m », jamais « 2 pièces ») :
    // dite seulement quand le compte est exact et que la longueur est connue.
    // Une unité de pièce générique (« pièces ») ne cache jamais l'unité de vente dite (« 3 tubes de 2 m », Greg, 14 décembre 2026).
    const venduALaPiece = !purchase || (product?.sellingUnits ?? []).every((u) => u.id === "piece");
    const pieceUnit = venduALaPiece && rule.pieceUnit && exact ? { one: render(rule.pieceUnit.one, true, true), many: render(rule.pieceUnit.many, true, true) } : null;
    const enPieces = pieceUnit?.one && pieceUnit.many && !/\?/.test(`${pieceUnit.one}${pieceUnit.many}`) ? { order: { count: need.lo.toDecimalPlaces(6).ceil().toFixed(), unit: { one: pieceUnit.one, many: pieceUnit.many } }, approx: [] } : null;
    return {
      ...base,
      ...(designation !== undefined ? { label: withoutDevisMark(designation) } : {}),
      ...(withQuote ? { labelWithQuote: withQuote } : {}),
      ...(precision !== undefined ? { precision } : {}),
      ...(basis !== undefined ? { basis } : {}),
      ...(postes ? { postes } : {}),
      ...(hypothese ? { hypothese, ...(hypotheseCle ? { hypotheseCle: `param:${hypotheseCle}` } : {}), ...(rule.hypotheseSupposee ? { hypotheseSupposee: true as const } : {}), ...(rule.hypotheseVisible ? { hypotheseVisible: true as const } : {}) } : {}),
      ...(rule.partage && exact ? { partage: need.lo.toDecimalPlaces(6).toFixed() } : {}),
      ...(unknownParams.length > 0 ? { unknownParams } : {}),
      status: "calculated",
      ...(exact
        ? { quantity: { value: (rule.covers && input.params[rule.covers] ? new Decimal(input.params[rule.covers]!.value) : need.lo).toDecimalPlaces(2).toFixed(), unit: rule.unit } }
        : { quantityRange: { min: need.lo.toDecimalPlaces(2).toFixed(), max: need.hi.toDecimalPlaces(2).toFixed(), unit: rule.unit } }),
      ...(purchase ? { purchase: { order: { count: purchase.orderLo.toFixed(), unit: purchase.unit }, approx: purchase.approx } } : {}),
      ...(enPieces ? { purchase: enPieces } : {}),
      ...(purchaseUnavailable ? { purchaseUnavailable } : {}),
      ...(purchaseMissing ? { missing: purchaseMissing } : {}),
      provisional,
      ...(toConfirm.length ? { toConfirm } : {}),
      assumptions,
      trace,
    };
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return { ...base, ...e.outcome, provisional, ...(toConfirm.length ? { toConfirm } : {}), assumptions, trace };
  }
}

/**
 * Commande dans l'unité de vente principale, arrondie au supérieur, pour les
 * deux bornes du besoin (identiques quand tout est connu). Les ordres de
 * grandeur (palettes…) ne sont donnés que s'ils sont les mêmes aux deux bornes.
 */
function toPurchase(
  product: Product,
  need: IntervalValue,
  needUnitText: string,
  useFact: (label: string, fact: Fact) => IntervalValue,
): { orderLo: Decimal; orderHi: Decimal; unit: { one: string; many: string }; approx: PurchaseQuantity[] } | { pending: string; missing?: MissingData } | null {
  const needUnit = parseRefUnit(needUnitText);
  const lo = need.lo.times(needUnit.factor);
  const hi = need.hi.times(needUnit.factor);
  const counts = (su: SellingUnit) => {
    const content = useFact(`${CONTENT}${su.label.one}`, su.contains);
    if (!sameDim(content.dim, needUnit.dim) || content.lo.isZero()) return null;
    // Arrondi au supérieur après avoir effacé le bruit décimal (333,333… × 1,05 vaut 350, pas 351).
    const pas = su.arrondi ?? 1;
    const whole = (x: Decimal) => x.dividedBy(content.lo).toDecimalPlaces(6).dividedBy(pas).ceil().times(pas);
    return { lo: whole(lo), hi: whole(hi) };
  };
  const primary = product.sellingUnits.find((s) => s.primary);
  if (!primary) {
    return {
      pending: `Conditionnement à confirmer : aucune unité de vente vérifiée pour ${product.shortLabel}.`,
      missing: { kind: "packaging", label: "Conditionnement (unité de vente)", workItemId: "", slot: "", family: product.family, productId: product.id },
    };
  }
  let order: { lo: Decimal; hi: Decimal } | null;
  try {
    order = counts(primary);
  } catch (e) {
    // Conditionnement pas encore vérifié : le BESOIN reste juste et affiché ; seule la conversion attend.
    if (e instanceof Stop && e.outcome.status === "unknown") return { pending: e.outcome.reason, ...(e.outcome.missing ? { missing: e.outcome.missing } : {}) };
    throw e;
  }
  if (!order) return null;
  const approx = product.sellingUnits
    .filter((s) => s !== primary)
    .flatMap((s) => {
      try {
        // Un ordre de grandeur ne vient que d'un conditionnement vérifié : il ne rend jamais une ligne orange.
        if (s.contains.verification.status !== "verified" || s.contains.conflict) return [];
        const c = counts(s);
        return c && c.lo.equals(c.hi) ? [{ count: c.lo.toFixed(), unit: s.label }] : [];
      } catch (e) {
        // Un ordre de grandeur sans donnée vérifiée est simplement omis ; il ne bloque pas la commande.
        if (e instanceof Stop) return [];
        throw e;
      }
    });
  return { orderLo: order.lo, orderHi: order.hi, unit: primary.label, approx };
}

/** Le produit « valeur moyenne » d'une famille (Greg, 12 décembre 2026) : pris faute de modèle reconnu, jamais proposé en bouton. */
const moyennes = new WeakMap<Referential, Set<string>>();
export function estMoyenne(ref: Referential, productId: string): boolean {
  let m = moyennes.get(ref);
  if (!m) moyennes.set(ref, (m = new Set(ref.workItems.flatMap((w) => w.slots.flatMap((s) => (s.usual?.surLaLigne && s.usual.productId ? [s.usual.productId] : []))))));
  return m.has(productId);
}
