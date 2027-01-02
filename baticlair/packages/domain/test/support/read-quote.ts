import { ecranDeLecture, ROOFING_REFERENTIAL, SUGGESTIONS_KEY, type CompanyPreferences, type EngineAnswer, type EngineOptions, type PurchaseView, type QuoteLineReading, type SiteFact } from "../../src/index.js";
import { HABITUDES_BANC } from "./habitudes.js";
import { lectureEnregistree } from "./lectures.js";

export interface QuoteLineInput {
  ref: string;
  designation: string;
  quantity: string | null;
  unit: string | null;
}

/**
 * L'étape « Suggestions » (Greg, 17 novembre 2026) passe avant les questions. Ces bancs mesurent le calcul : ils y répondent
 * d'avance comme un artisan qui coche les naissances de sa gouttière (ce que le calcul ajoutait d'office avant l'étape), et
 * rien d'autre. L'étape elle-même a son test : `etape-suggestions.test.ts`. Un banc peut donner sa propre réponse.
 */
export const SUGGESTIONS_DU_BANC = "gouttiere/naissance,gouttiere-pvc-alu/naissance";

/**
 * Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite au devis, l'égout des ardoises se demande (« Tes m² d'ardoise
 * comprennent déjà l'égout et les coupes ? »). La réponse « Oui » : rien n'est ajouté pour l'égout, les quantités d'avant
 * restent. Un banc qui mesure autre chose la donne explicitement ; la question elle-même a ses tests.
 */
export const EGOUT_COMPRIS_OUI: Record<string, EngineAnswer> = { "param:egout_compris": { value: "1", unit: "u" } };

/**
 * Règle changée (Greg, 22 novembre 2026) : sans type de crochet écrit au devis, UNE question pour tout le devis (« Tes crochets
 * d'ardoise : à agrafe ou à pointe ? », groupe `crochets-ardoise`). La réponse « À agrafe » : 4 crochets sur 5 à agrafe (boîtes
 * de 500), le cinquième à pointe (comptés en pièces, arrondis à la centaine). Un banc qui mesure autre chose la donne explicitement ; la question elle-même
 * a ses tests (`ardoise-cupa`, `couvreur-ardoises-ouvrages-comptes`).
 */
export const CROCHETS_A_AGRAFE: Record<string, EngineAnswer> = { "param:type_crochet@crochets-ardoise": { value: "1", unit: "u" } };
export const CROCHETS_A_POINTE: Record<string, EngineAnswer> = { "param:type_crochet@crochets-ardoise": { value: "2", unit: "u" } };

/**
 * Règle changée (Greg, 8 décembre 2026, check UX point 9) : le rampant de l'ardoise et des tuiles n'est plus supposé à 5,5 m ;
 * lu au devis, sinon demandé. Ces bancs mesurent le calcul : ils y répondent d'avance « Jusqu'à 5,5 m », comme l'artisan au
 * bouton, sauf quand le banc donne sa propre réponse. La question elle-même a son test : `rampant-jamais-devine.test.ts`.
 */
export const RAMPANT_DU_BANC: Record<string, EngineAnswer> = { "param:longueur_rampant": { value: "5.5", unit: "m" } };

/** Tout le parcours d'un devis de couvreur jusqu'à la liste, comme l'API (§51.5) : la lecture enregistrée du devis, puis le calcul. */
export function readQuote(
  bench: readonly QuoteLineInput[],
  answers: Record<string, EngineAnswer> = {},
  extraFacts: readonly SiteFact[] = [],
  preferences: CompanyPreferences = HABITUDES_BANC,
  options: EngineOptions = {},
  /** La lecture §41.1 de chaque ligne (son « manque », §49.4), telle que les anciens bancs la donnaient : elle désigne la lecture enregistrée. */
  readings?: ReadonlyMap<string, QuoteLineReading>,
): PurchaseView {
  const lecture = lectureEnregistree(ROOFING_REFERENTIAL, bench, extraFacts, preferences, options, readings, answers);
  const ecran = (r: Record<string, EngineAnswer>) =>
    ecranDeLecture({ ref: ROOFING_REFERENTIAL, lecture, answers: { [SUGGESTIONS_KEY]: SUGGESTIONS_DU_BANC, ...r, ...answers }, preferences, options, extraFacts, interdits: false }).purchase;
  const vue = ecran({});
  // Seulement quand la question du rampant (ardoise, tuiles) est posée : un rampant écrit au devis n'est jamais remplacé.
  const demande = vue.questions.some((d) => d.question?.key === "param:longueur_rampant" && !(d.question.options ?? []).length && !/bacs/i.test(d.question.text ?? ""));
  return demande ? ecran(RAMPANT_DU_BANC) : vue;
}
