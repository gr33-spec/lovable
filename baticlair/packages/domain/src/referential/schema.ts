import { z } from "zod";
import { checkReferential } from "./integrity.js";
import type { Referential } from "./model.js";

/**
 * SCHÉMA DU FICHIER DE RÉFÉRENTIEL (plan v3 §3, référentiel §19 et §32) : un référentiel métier est une DONNÉE,
 * lue depuis un fichier (JSON) et vérifiée au chargement, d'abord par sa forme (ce schéma), puis par son sens
 * (checkReferential : unités, formules, sources, appellations). Un fichier faux ne se charge pas, avec le chemin
 * exact de la faute. Le moteur ne lit jamais un référentiel qui n'est pas passé par ici.
 */
const str = z.string().min(1);
const verification = z.object({ status: z.enum(["draft", "verified", "deprecated"]), verifiedAt: z.string().optional(), verifiedBy: z.string().optional(), note: z.string().optional() });
const provenance = { source: str, verification, version: z.number().int().min(1), note: z.string().optional(), conflict: z.string().optional() };
const fact = z.object({ ...provenance, kind: z.enum(["manufacturer_spec", "installation_condition", "packaging"]), value: str, unit: str, label: z.string().optional() });
const source = z.object({
  id: str,
  kind: z.enum(["manufacturer", "standard", "baticlair_rule", "retailer", "definition", "trade_practice", "other"]),
  title: str,
  publisher: z.string().optional(),
  url: z.string().optional(),
  documentRef: z.string().optional(),
  retrievedAt: str,
  note: z.string().optional(),
});
const family = z.object({
  code: str,
  label: str,
  needUnit: str,
  attributes: z.array(z.object({ key: str, label: str, unit: str })),
  keyAttributes: z.array(str),
  keywords: z.array(str).optional(),
  refines: z.string().optional(),
  consumable: z.boolean().optional(),
  ask: z.object({ question: str, hint: z.string().optional(), choices: z.array(z.object({ label: str, value: str })), answered: str }).optional(),
  dominant: z.literal(true).optional(),
  warning: z.string().optional(),
});
const sellingUnit = z.object({ id: str, label: z.object({ one: str, many: str }), contains: fact, primary: z.boolean().optional(), arrondi: z.number().int().positive().optional() });
const product = z.object({
  id: str,
  family: str,
  label: str,
  shortLabel: str,
  manufacturer: z.string().optional(),
  aliases: z.array(str),
  generic: z.boolean().optional(),
  attributes: z.record(str, fact),
  sellingUnits: z.array(sellingUnit),
  note: z.string().optional(),
});
const choice = z.object({ label: str, value: str, dit: z.array(str).optional() });
const param = z.object({
  key: str,
  label: str,
  unit: str,
  kind: z.enum(["site_data", "artisan_preference"]),
  question: str,
  hint: z.string().optional(),
  range: z.object({ min: str, max: str }).optional(),
  fromLineQuantity: z.boolean().optional(),
  forSlots: z.array(str).optional(),
  textLabels: z.array(str).optional(),
  textCount: z.array(str).optional(),
  labelGap: z.number().int().min(1).max(6).optional(),
  textRange: z.object({ min: str, max: str }).optional(),
  bareNumber: z.literal(true).optional(),
  controleEcrit: z.object({ derivee: str, marge: str, pas: str, question: str, garder: str, changer: str }).optional(),
  default: z.object({ ...provenance, value: z.string().optional(), formula: z.string().optional(), sur: z.literal(true).optional(), aVerifier: z.literal(true).optional(), aVerifierSiInconnu: z.literal(true).optional(), unlessText: z.array(str).optional(), whenGiven: z.object({ param: str, formula: str, note: str }).optional() }).optional(),
  choices: z.array(choice).optional(),
  estimate: z.string().optional(),
  display: z.record(str, z.string()).optional(),
  withinChoices: z.boolean().optional(),
  neverAsk: z.literal(true).optional(),
  jamaisDeduite: z.literal(true).optional(),
  horsTable: z.object({ alerte: str.optional(), dit: str.optional(), modifier: str.optional(), depuis: z.object({ param: str, formula: str, note: str }).optional() }).optional(),
  textValues: z.array(z.object({ value: str, keywords: z.array(str).min(1) })).optional(),
  fromWorks: z.array(z.object({ value: str, workItems: z.array(str).min(1) })).optional(),
  askOnlyAfter: z.object({ param: str, value: str }).optional(),
  toujoursDemandee: z.literal(true).optional(),
  parDefautAvec: z.object({ param: z.string(), valeur: z.string() }).optional(),
  autre: str.optional(),
  rectangle: z.object({ largeur: str, profondeur: str, oui: z.object({ perimetre: str, largeur: str, profondeur: str }), tailles: z.array(z.object({ perimetre: str, largeur: str, profondeur: str })).optional(), inconnu: z.object({ param: str, regle: str, dire: str }).optional() }).optional(),
  demandee: z.literal(true).optional(),
  luDansLesMots: z.literal(true).optional(),
  siEmplacement: z.array(z.string()).optional(),
  siOuvrage: z.array(z.string()).optional(),
  questionSelon: z.object({ param: str, textes: z.record(z.string(), z.string()) }).optional(),
  remplaceExposition: z.literal(true).optional(),
  inconnu: z.object({ valeur: str, si: z.object({ param: str, value: str }).optional(), aVerifier: z.literal(true).optional() }).optional(),
  parRetrait: z.object({ besoin: str, valeur: str, dire: z.string().optional(), pourquoi: z.string().optional() }).optional(),
  basculeVers: z.object({ valeur: str, ouvrage: str, donnees: z.record(str, str).optional() }).optional(),
  silentDefault: z.literal(true).optional(),
  retient: z.array(z.string()).optional(),
  onlyFromPrincipal: z.literal(true).optional(),
  ownOnly: z.literal(true).optional(),
  groupe: z.object({ id: z.string().regex(/^[a-z0-9-]+$/), question: str, hint: z.string().optional() }).optional(),
});
const derived = z.object({ ...provenance, key: str, label: str, unit: str, formula: str, shown: z.boolean().optional() });
const table = z.object({ ...provenance, label: str, unit: str, axes: z.array(z.object({ param: str, thresholds: z.array(str).min(1) })).min(1), values: z.array(z.array(str).min(1)).min(1) });
const points = z.object({ ...provenance, label: str, unit: str, keys: z.array(z.object({ variable: str, unit: str })).min(1), rows: z.array(z.array(str).min(2)).min(1), otherwise: str, admissible: z.object({ slot: str }).optional() });
const slot = z.object({
  key: str,
  family: str,
  label: str,
  keywords: z.array(str).optional(),
  ask: z.string().optional(),
  usual: z.object({ text: str, source: str, productShort: z.string().optional(), productId: z.string().optional(), sur: z.literal(true).optional(), surLaLigne: z.literal(true).optional() }).optional(),
  measureOnly: z.literal(true).optional(),
  orderedAsWritten: z.literal(true).optional(),
  charsFrom: z.string().optional(),
  formOf: z.string().optional(),
  indissociable: z.literal(true).optional(),
  dicteAvec: z.literal(true).optional(),
  suggested: z.object({ label: str, vaut: z.record(z.string(), z.string()).optional(), unlessWorks: z.array(str).min(1).optional(), unlessParam: z.object({ key: str, value: str }).optional(), unlessPiece: z.array(str).min(1).optional(), onlyOnMeasuredWork: z.literal(true).optional(), onlyWith: z.array(str).min(1).optional(), avecOuvrage: z.array(str).min(1).optional() }).strict().optional(),
  piecesFrom: z.object({ count: str, length: str, piece: z.object({ one: str, many: str }).optional() }).optional(),
  citedBy: z.array(str).optional(),
});
const need = z.object({ ...provenance, id: str, slot: str, ligneEnAttente: z.literal(true).optional(), postes: z.array(z.object({ id: str, libelle: str, formule: str, cle: z.string().optional(), info: z.literal(true).optional() }).strict()).optional(), short: z.string().optional(), formula: str, unit: str, core: z.boolean(), exclusions: z.string().optional(), covers: z.string().optional(), precision: z.string().optional(), pieceUnit: z.object({ one: str, many: str }).strict().optional(), basis: z.string().optional(), precisionRequires: z.array(str).optional(), designation: z.string().optional(), offer: z.object({ unlessQuoteSays: z.array(str).optional() }).optional(), aVerifier: z.string().optional(), absentSiNul: z.literal(true).optional(), requires: z.array(str).optional(), when: z.string().optional(), consumable: z.literal(true).optional(), consumableFor: z.string().optional(), estimate: z.string().optional(), hypothese: z.union([z.string(), z.array(z.string())]).optional(), hypotheseCle: z.string().optional(), hypotheseSupposee: z.literal(true).optional(), hypotheseVisible: z.literal(true).optional(), partage: z.literal(true).optional() });
const workItem = z.object({
  id: str,
  trade: str,
  label: str,
  section: z.enum(["principal", "singulier", "evacuation"]).optional(),
  triggers: z.array(str).min(1),
  perLine: z.literal(true).optional(),
  params: z.array(param),
  slots: z.array(slot).min(1),
  constants: z.record(str, fact),
  derived: z.array(derived).optional(),
  tables: z.record(str, table).optional(),
  points: z.record(str, points).optional(),
  needs: z.array(need).min(1),
});
const wasteRule = z.object({ ...provenance, family: str, product: z.string().optional(), workItem: z.string().optional(), slot: z.string().optional(), when: z.object({ param: str, value: str }).optional(), rate: z.string().regex(/^\d+(\.\d+)?$/) });
const countedWork = z.object({ key: str, label: z.object({ one: str, many: str }), keywords: z.array(str).min(1) });

export const referentialSchema = z.object({
  id: str,
  version: str,
  trade: str,
  sources: z.array(source).min(1),
  families: z.array(family).min(1),
  products: z.array(product),
  workItems: z.array(workItem).min(1),
  wasteRules: z.array(wasteRule),
  countedWorks: z.array(countedWork).optional(),
  writtenOnly: z.boolean().optional(),
  withoutSupplyUnits: z.array(z.string()).optional(),
});

export class ReferentialFileError extends Error {
  constructor(
    message: string,
    /** Chemins et fautes, un par ligne (« workItems.3.needs.0.formula : Required »). */
    readonly problems: string[],
  ) {
    super(message);
    this.name = "ReferentialFileError";
  }
}

/** La forme : chaque champ à sa place, du bon type. Renvoie le référentiel typé, ou l'erreur avec ses chemins. */
export function validateReferential(data: unknown): Referential {
  const r = referentialSchema.safeParse(data);
  if (!r.success) {
    const problems = r.error.issues.map((i) => `${i.path.join(".") || "(racine)"} : ${i.message}`);
    throw new ReferentialFileError(`Référentiel invalide (${problems.length} faute${problems.length > 1 ? "s" : ""}) : ${problems[0]}`, problems);
  }
  return r.data as Referential;
}

/** La forme, puis le sens : un référentiel qui ne passe pas les deux ne se charge pas. */
export function loadReferential(data: unknown): Referential {
  const ref = validateReferential(data);
  const problems = checkReferential(ref);
  if (problems.length > 0) throw new ReferentialFileError(`Référentiel ${ref.id}@${ref.version} incohérent : ${problems[0]}`, problems);
  return ref;
}
