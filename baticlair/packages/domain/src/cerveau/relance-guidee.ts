import type { VueDeFiche } from "../fiche-chantier/fiche-de-chantier.js";

/**
 * LA RELANCE GUIDÉE (passe du 24 décembre 2026, L10 et L11 : l'artisan répond à côté, ou « je sais pas » ; avant, « Je suis là
 * pour ta liste de matériaux. On reprend ? » puis la MÊME question, mot pour mot, autant de fois qu'il le fallait).
 * Quand une question du moteur attend et que la réponse ne la règle pas, le CODE (jamais l'IA) dit :
 * 1. ce qui est déjà noté, tiré de la fiche (« J'ai déjà : … ») ;
 * 2. la question, redite plus simplement, avec ses réponses à toucher ;
 * 3. que « Je ne sais pas » est possible.
 * Jamais la même question une troisième fois : à la troisième, Mobiiz la laisse de côté et avance. RÈGLE CHANGÉE (Greg, 25
 * décembre 2026) : la ligne concernée reste « à préciser », jamais calculée au hasard (avant : la valeur courante du moteur). Rien n'est inventé : chaque mot vient de la fiche ou de la
 * question du métier.
 */
export interface QuestionEnAttente {
  cle: string;
  texte: string;
  options?: readonly { label: string; value: string }[];
  /** L'aide du métier pour cette question (`ParamDef.hint`), quand il y en a une. */
  aide?: string | null;
}

export interface RelanceGuidee {
  message: string;
  boutons: { label: string; valeur: string | null }[];
  /** Vrai à la troisième fois : la question est laissée sans réponse (`null`), sa ligne reste « à préciser » (`QUESTIONS_LAISSEES`). */
  laisser: boolean;
}

const mesure = (q: string | null, u: string | null) => (q ? ` ${q.replace(".", ",")} ${u ?? ""}`.trimEnd() : "");

/** Ce que la fiche tient déjà, en une phrase courte (trois éléments au plus, puis « … »). */
export function dejaNote(vue: Pick<VueDeFiche, "elements" | "donnees">): string | null {
  const elements = vue.elements.filter((e) => e.mots.trim()).map((e) => `${e.mots.trim().toLowerCase()}${mesure(e.quantite, e.unite)}`);
  const dites = vue.donnees.filter((d) => d.origine === "dite" && d.valeur).map((d) => `${d.libelle.toLowerCase()} ${d.valeur}`);
  const tout = [...elements, ...dites];
  if (tout.length === 0) return null;
  return `J'ai déjà : ${tout.slice(0, 4).join(", ")}${tout.length > 4 ? "…" : ""}.`;
}

/** La question redite plus simplement : ses réponses dites en clair, son aide du métier quand elle en a une. */
function plusSimplement(q: QuestionEnAttente): string {
  const choix = (q.options ?? []).map((o) => o.label);
  const question = q.texte.trim().replace(/\s*\?$/, "");
  if (choix.length >= 2 && choix.length <= 4) return `${question} : ${choix.slice(0, -1).join(", ")} ou ${choix[choix.length - 1]} ?${q.aide ? ` ${q.aide}` : ""}`;
  return `${question} ? ${q.aide ?? (choix.length > 0 ? "Touche celle qui te va." : "Un chiffre suffit, même à peu près.")}`;
}

/**
 * `deja` : le nombre de fois où CETTE question a déjà été relancée à la suite (0 : première réponse à côté).
 */
export function relanceGuidee(vue: Pick<VueDeFiche, "elements" | "donnees">, question: QuestionEnAttente, deja: number): RelanceGuidee {
  const boutons = [...(question.options ?? []).map((o) => ({ label: o.label, valeur: o.value as string | null })), { label: "Je ne sais pas", valeur: null }];
  if (deja >= 2) {
    return { message: "Pas de souci, je laisse cette question de côté. La ligne reste « à préciser » : je ne calcule rien au hasard, tu la complèteras dans la liste.", boutons: [], laisser: true };
  }
  const note = dejaNote(vue);
  if (deja === 1) {
    return { message: `Plus simplement : ${plusSimplement(question)} Si tu ne sais pas, touche « Je ne sais pas » et j'avance sans.`, boutons, laisser: false };
  }
  return { message: `${note ? `${note} ` : ""}Il me manque juste ça : ${question.texte.trim()}${(question.options ?? []).length === 0 && /longueur|surface|rampant|hauteur/i.test(question.texte) ? " Même à peu près." : ""} Si tu ne sais pas, dis-le, j'avance sans.`, boutons, laisser: false };
}

/** Combien de relances de cette question Mobiiz vient de faire à la suite (les messages de Mobiiz, du plus récent au plus ancien). */
export function relancesALaSuite(messagesDeMobiiz: readonly string[], question: QuestionEnAttente): number {
  const coeur = question.texte.trim().replace(/\s*\?$/, "");
  let n = 0;
  for (let i = messagesDeMobiiz.length - 1; i >= 0; i--) {
    if (!messagesDeMobiiz[i]!.includes(coeur)) break;
    n++;
  }
  return n;
}
