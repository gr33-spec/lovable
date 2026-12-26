import type { WorkItemInput } from "../referential/engine.js";
import { baseOf, INSTANCE_SEP } from "../referential/model.js";
import { scopedKey, type EngineAnswer } from "../trust/artisan-view.js";
import type { QuotePlan } from "../referential/plan.js";
import { TAILLES_DE_FENETRE } from "../referential/tailles-de-fenetre.js";
import { normalizeText } from "../trades/trade-profile.js";
import type { LectureDevis } from "./lecture.js";

/**
 * LA SURFACE DES FENÊTRES DE TOIT SE RETIRE DU TOIT (Greg, 26 décembre 2026) : ardoises ou tuiles, liteaux, crochets, écran,
 * volige : tout ce qui se compte au m². La taille vient du code (« MK04 » = 78 × 98) ou des dimensions dites ; inconnue, elle se
 * demande UNE fois ; sans réponse, rien n'est retiré et la ⓘ le dit. Le faîtage, la gouttière et les rives gardent le vrai toit.
 */
type Answers = Readonly<Record<string, EngineAnswer | null | undefined>>;
export interface TailleDeFenetre { largeur: number; hauteur: number; valeur: string | null; mots: string }

const FENETRE = "fenetre-de-toit";
const CLE = "taille_fenetre";
const TOITS = ["couverture-ardoises-crochet", "couverture-ardoises-fibres-ciment", "couverture-tuiles-emboitement", "couverture-tuiles-canal"];
/** Le raccord dit la couverture : 1 tuiles, 2 ardoises, 3 tuiles plates ; 4 bac acier et 5 zinc ne se comptent pas en pièces au m². */
const TOIT_DU_RACCORD: Readonly<Record<string, RegExp>> = { "1": /tuiles/, "2": /ardoises/, "3": /tuiles/, "4": /^$/, "5": /^$/ };
const nommeUneFenetre = (t: string) => /\b(?:velux|fenetres? de toit(?:ure)?|chassis de toit|integra|fakro|roto|gg[lu]|gp[lu])\b/.test(normalizeText(t));
const COTES = /(\d{1,4}(?:[.,]\d+)?)\s*(mm|cm|m)?\s*(?:x|×|\*|par|sur)\s*(\d{1,4}(?:[.,]\d+)?)\s*(mm|cm|m)?(?![\p{L}\d])/giu;

/** Une taille dite ou écrite : « MK04 », « M04 » (ancien code), « 78 x 98 », « 0,78 par 0,98 m », « 780 × 980 mm ». */
export function tailleDeFenetreDite(texte: string): TailleDeFenetre | null {
  const t = ` ${normalizeText(texte).replace(/[^a-z0-9]+/g, " ")} `;
  const connue = (f: (typeof TAILLES_DE_FENETRE)[number]): TailleDeFenetre => ({ largeur: f.largeur, hauteur: f.hauteur, valeur: f.valeur, mots: `${f.code} (${f.largeur} × ${f.hauteur})` });
  const parCode = TAILLES_DE_FENETRE.find((f) => t.includes(` ${f.code.toLowerCase()} `) || t.includes(` ${f.code.slice(0, 2).toLowerCase()} ${f.code.slice(2)} `) || t.trim() === f.valeur || f.anciens.some((a) => t.includes(` ${normalizeText(a).replace(/[^a-z0-9]+/g, " ")} `)));
  if (parCode) return connue(parCode);
  for (const m of texte.matchAll(COTES)) {
    const cm = (x: string, u: string | undefined) => {
      const v = Number(x.replace(",", "."));
      const unite = u?.toLowerCase() ?? (v < 4 ? "m" : v >= 400 ? "mm" : "cm");
      return Math.round(v * (unite === "m" ? 100 : unite === "mm" ? 0.1 : 1));
    };
    const [largeur, hauteur] = [cm(m[1]!, m[2] ?? m[4]), cm(m[3]!, m[4] ?? m[2])];
    if (largeur < 35 || largeur > 200 || hauteur < 40 || hauteur > 300) continue;
    const f = TAILLES_DE_FENETRE.find((x) => x.largeur === largeur && x.hauteur === hauteur);
    return f ? connue(f) : { largeur, hauteur, valeur: null, mots: `${largeur} × ${hauteur}` };
  }
  return null;
}

const brut = (a: EngineAnswer | null | undefined) => (a && typeof a === "object" ? String(a.value) : typeof a === "string" ? a : "");
const nombre = (x: string | null | undefined) => Number(String(x ?? "").replace(/\s/g, "").replace(",", "."));

/** Une taille répondue s'écrit sur la ligne de sa fenêtre (« Velux MK04 (78 × 98) ») : le négoce la lit, tout le reste suit. */
export function avecLesTaillesRepondues<R extends Answers>(lecture: LectureDevis, answers: R, ids?: ReadonlyMap<string, string>): { lecture: LectureDevis; answers: R } {
  const donnees = Object.entries(answers).flatMap(([k, a]) => {
    const m = new RegExp(`^param:${CLE}(?:@(.+))?$`).exec(k);
    const taille = m && a ? tailleDeFenetreDite(brut(a)) : null;
    return m && taille ? [{ k, instance: m[1]?.split(INSTANCE_SEP)[1] ?? null, taille }] : [];
  });
  if (donnees.length === 0) return { lecture, answers };
  const reste: Record<string, EngineAnswer | null | undefined> = { ...answers };
  for (const d of donnees) if (d.taille.valeur) reste[d.k] = { value: d.taille.valeur, unit: "u" }; else delete reste[d.k];
  const lignes = lecture.lignes.map((l) => {
    if (!nommeUneFenetre(l.designation) || /^\s*raccord/i.test(l.designation)) return l;
    const precise = donnees.find((d) => d.instance !== null && (d.instance === l.ref || d.instance === ids?.get(l.ref) || d.instance.replace(/\W/g, "") === l.ref.replace(/\W/g, "")));
    const ecrite = tailleDeFenetreDite(l.designation);
    const d = precise ?? (ecrite ? undefined : donnees.find((x) => x.instance === null));
    if (!d || (ecrite && ecrite.largeur === d.taille.largeur && ecrite.hauteur === d.taille.hauteur)) return l;
    const ecrire = (nom: string) => {
      if (!nommeUneFenetre(nom)) return nom;
      const sans = nom.replace(/\(?\b\d{2,4}\s*(?:mm|cm)?\s*(?:x|×|\*|par)\s*\d{2,4}\b\s*(?:mm|cm)?\)?/giu, " ").replace(/\b[BCFMPSU]K ?\d{2}\b/giu, " ").replace(/\s{2,}/g, " ").trim();
      return `${sans} ${d.taille.mots}`;
    };
    return { ...l, designation: ecrire(l.designation), fournitures: l.fournitures.map((f) => ({ ...f, nom: ecrire(f.nom) })) };
  });
  return { lecture: { ...lecture, lignes }, answers: reste as R };
}

export interface FenetresDuToit {
  /** La ⓘ de chaque toit : « 2 Velux MK04 : −1,53 m² ». */
  dits: { toit: string; texte: string; cle: string }[];
  /** Les tailles que rien ne dit, à demander une fois. */
  aDemander: string[];
}

/** Pose la surface à retirer sur la couverture (et la volige) ; demande la taille qui manque ; rend la ⓘ de la ligne du toit. */
export function lesFenetresDuToit(plan: QuotePlan, lignes: readonly { id: string; designation: string }[], answers: Answers): FenetresDuToit {
  const surfaceDe = (i: WorkItemInput) => nombre(brut(answers[scopedKey("surface", i.workItemId)] ?? answers["param:surface"]) || i.params.surface?.value);
  const toits = plan.inputs.filter((i) => TOITS.includes(baseOf(i.workItemId)) && surfaceDe(i) > 0);
  const aDemander: string[] = [];
  if (toits.length === 0) return { dits: [], aDemander };
  const vues = new Map<WorkItemInput, { m2: number; dites: string[]; inconnues: string[]; cle: string }>();
  for (const i of plan.inputs.filter((x) => baseOf(x.workItemId) === FENETRE)) {
    const siennes = plan.lines.flatMap((l) => (l.status === "planned" && l.workItemId === i.workItemId && l.slot === "fenetre" ? [lignes.find((x) => x.id === l.ref)?.designation ?? ""] : []));
    if (siennes.length === 0) continue;
    const n = nombre(brut(answers[scopedKey("nb_fenetres", i.workItemId)] ?? answers["param:nb_fenetres"]) || i.params.nb_fenetres?.value);
    if (!(n > 0)) continue;
    const raccord = brut(answers[scopedKey("raccord_couverture", i.workItemId)] ?? answers["param:raccord_couverture@couverture-des-fenetres"] ?? answers["param:raccord_couverture"]) || i.params.raccord_couverture?.value;
    const possibles = raccord && TOIT_DU_RACCORD[raccord] ? toits.filter((t) => TOIT_DU_RACCORD[raccord]!.test(t.workItemId)) : toits;
    const toit = [...possibles].sort((a, b) => surfaceDe(b) - surfaceDe(a))[0];
    if (!toit) continue;
    const cle = scopedKey(CLE, i.workItemId);
    const lue = i.params[CLE]?.value;
    const taille = siennes.map(tailleDeFenetreDite).find((x) => x) ?? (lue && lue !== "0" ? tailleDeFenetreDite(lue) : null);
    const vue = vues.get(toit) ?? { m2: 0, dites: [], inconnues: [], cle };
    vues.set(toit, vue);
    const nom = siennes.some((s) => /\bvelux\b/.test(normalizeText(s))) ? "Velux" : n > 1 ? "fenêtres de toit" : "fenêtre de toit";
    if (taille) {
      if (taille.valeur && !i.params[CLE] && !(cle in answers)) i.params[CLE] = { value: taille.valeur, unit: "u", origin: "devis", evidence: taille.mots };
      vue.m2 += (n * taille.largeur * taille.hauteur) / 10_000;
      vue.dites.push(`${n} ${nom} ${taille.valeur ? taille.mots.split(" ")[0] : taille.mots}`);
      continue;
    }
    const passee = cle in answers || `param:${CLE}` in answers;
    if (!passee) aDemander.push(cle);
    vue.inconnues.push(`${n} ${nom} sans taille : rien n'est retiré`);
    vue.cle = cle;
  }
  const dits: FenetresDuToit["dits"] = [];
  for (const [toit, vue] of vues) {
    const m2 = Math.round(vue.m2 * 100) / 100;
    if (m2 > 0 && m2 < surfaceDe(toit)) {
      const donnee = { value: String(m2), unit: "m2", origin: "devis" as const, evidence: vue.dites.join(", ") };
      toit.params.surface_fenetres = donnee;
      for (const v of plan.inputs) if (baseOf(v.workItemId) === "voligeage" && surfaceDe(v) > m2) v.params.surface_fenetres = donnee;
      dits.push({ toit: toit.workItemId, texte: `${vue.dites.join(", ")} : −${m2.toFixed(2).replace(".", ",")} m²`, cle: vue.cle });
    }
    for (const texte of vue.inconnues) dits.push({ toit: toit.workItemId, texte, cle: vue.cle });
  }
  return { dits, aDemander };
}
