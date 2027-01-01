import { normalizeText } from "../trades/trade-profile.js";
import { gesteLu, neSaitPas, veutSaListe, type Geste, type MessageDeLaConversation, type QuestionDeMobiiz } from "./conversation.js";

/**
 * LE DÉBUTANT (Greg, 1er janvier 2027) : « je dois refaire un toit », et rien d'autre. RÈGLE CHANGÉE : avant, une question ouverte
 * sans bouton (« Il est en quoi ? Et quelle surface ? ») → UNE question avec des réponses toutes prêtes ; un toucher, ou ses mots
 * (« en ardoise »), posent le toit par le code, sans cerveau. Rien n'est encore enregistré à ce moment-là : la question en cours se
 * relit dans la conversation.
 */
export const QUESTION_DU_TOIT: QuestionDeMobiiz = {
  cle: "toit:matiere",
  texte: "Ton toit est en quoi : ardoise, tuile, zinc ?",
  boutons: [
    { label: "Ardoise", valeur: "toit_ardoise" },
    { label: "Tuile", valeur: "toit_tuile" },
    { label: "Zinc", valeur: "zinc" },
    { label: "Bac acier", valeur: "toit_bac_acier" },
    { label: "Autre", valeur: "autre" },
  ],
  unite: null,
  libre: true,
};
export const QUESTION_DU_ZINC: QuestionDeMobiiz = {
  cle: "toit:zinc",
  texte: "Ton zinc : à joint debout ou à tasseaux ?",
  boutons: [
    { label: "Joint debout", valeur: "toit_zinc_joint_debout" },
    { label: "À tasseaux", valeur: "toit_zinc_tasseaux" },
  ],
  unite: null,
  libre: true,
};
export const DIS_AVEC_TES_MOTS = "Dis-moi avec tes mots : il est en quoi, ton toit ?";
export const SANS_LA_MATIERE = "Pas de souci. Dis-moi ce que tu sais : la surface, une gouttière, des ardoises à changer…";

const parleDUnToit = (t: string) => /\b(?:toits?|toitures?|couvertures?|refaire|chantier)\b/.test(normalizeText(t));
const dejaPosee = (messages: readonly MessageDeLaConversation[], q: QuestionDeMobiiz) => messages.some((m) => m.de === "mobiiz" && m.texte.includes(q.texte));

/** La question du débutant encore sans réponse : la dernière chose que Mobiiz a dite. */
export function questionDuDebutant(messages: readonly MessageDeLaConversation[]): QuestionDeMobiiz | null {
  const dernier = [...messages].reverse().find((m) => m.de === "mobiiz")?.texte ?? "";
  return [QUESTION_DU_ZINC, QUESTION_DU_TOIT].find((q) => dernier.endsWith(q.texte)) ?? null;
}

/** À poser quand la fiche est vide : jamais deux fois. */
export function premiereQuestion(messages: readonly MessageDeLaConversation[], phrase: string): QuestionDeMobiiz | null {
  return parleDUnToit(phrase) && !dejaPosee(messages, QUESTION_DU_TOIT) ? QUESTION_DU_TOIT : null;
}

export type ReponseDuDebutant = { gestes: Geste[] } | { question: QuestionDeMobiiz } | { dire: string };

const MATIERES: readonly (readonly [RegExp, string])[] = [
  [/\bjoint debout\b/, "toit_zinc_joint_debout"],
  [/\btasseaux?\b/, "toit_zinc_tasseaux"],
  [/\bbacs? aciers?\b|^(?:en |un |du )?bacs?$/, "toit_bac_acier"],
  [/\bfibro\b|\bfibres? ?-?ciment\b/, "toit_ardoise_fibro"],
  [/\bardoises?\b/, "toit_ardoise"],
  [/\btuiles? plates?\b/, "toit_tuile_plate"],
  [/\btuiles? canals?\b/, "toit_tuile_canal"],
  [/\btuiles?\b/, "toit_tuile"],
  [/\bzinc\b/, "zinc"],
];
/** La surface qu'il a dite avant (« refaire un toit de 80 m² »), jamais celle au sol. */
const surfaceDite = (messages: readonly MessageDeLaConversation[]): string | null => {
  const t = messages.filter((m) => m.de === "artisan").map((m) => m.texte).join(" ; ");
  const m = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:m²|m2|m[èe]tres? carr[ée]s?)(?!\s+au sol)/giu)];
  return m.length === 1 ? m[0]![1]!.replace(",", ".") : null;
};

/**
 * Sa réponse à la question du débutant. `null` : elle dit autre chose (un vrai chantier, une surface en plus), le cerveau la lit.
 */
export function reponseDuDebutant(messages: readonly MessageDeLaConversation[], phrase: string, touche?: { cle: string; valeur: string | null }): ReponseDuDebutant | null {
  const enCours = questionDuDebutant(messages);
  const duToucher = touche && /^toit:(?:matiere|zinc)$/.test(touche.cle) ? touche.valeur : undefined;
  if (duToucher === undefined && !enCours) return null;
  if (duToucher === null || (duToucher === undefined && neSaitPas(phrase))) return { dire: SANS_LA_MATIERE };
  if (veutSaListe(phrase)) return null;
  const mots = normalizeText(phrase).replace(/[.!?,]+/g, " ").trim();
  // Une réponse courte, sans un chiffre : « en ardoise », « c'est de la tuile ». Le reste va au cerveau.
  const connue = duToucher && MATIERES.some((x) => x[1] === duToucher) ? duToucher : duToucher === "autre" ? "autre" : mots.split(/\s+/).length <= 7 && !/\d/.test(mots) ? MATIERES.find((x) => x[0].test(mots))?.[1] : undefined;
  if (connue === "autre") return { dire: DIS_AVEC_TES_MOTS };
  if (!connue) return null;
  if (connue === "zinc") return dejaPosee(messages, QUESTION_DU_ZINC) ? null : { question: QUESTION_DU_ZINC };
  const surface = surfaceDite(messages);
  const pose = gesteLu({ g: "pose", id: connue, ...(surface ? { quantite: surface, unite: "m²" } : {}) });
  return pose ? { gestes: [pose] } : null;
}
