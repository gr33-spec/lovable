import { PROMPT_FICHE, PROMPT_FICHE_SYSTEME } from "../ia/prompts/index.js";
import type { Comprehension, DouteDeFiche, Modification, VueDeFiche } from "./fiche-de-chantier.js";

/**
 * LA COMPRÉHENSION PAR L'IA (Greg, 29 novembre 2026 : « utilise un modèle assez fort pour bien comprendre le langage oral d'un
 * couvreur : la compréhension prime sur quelques centimes »). Le modèle reçoit la fiche et la phrase (`dossierDeLaFiche`) et
 * rend `ComprehensionWire` ; le code la convertit (`comprehensionDuModele`), puis la relit (`validerModifications`) avant
 * d'y toucher. Rien du modèle n'est montré tel quel : la phrase « Compris : … » est écrite par le code.
 */
export const COMPREHENSION_PROMPT = PROMPT_FICHE;
export const COMPREHENSION_SYSTEM = PROMPT_FICHE_SYSTEME;

export interface ModificationWire {
  type: "donnee" | "mesure" | "mots" | "ajouter" | "retirer" | "retirer_article" | "quantite_article";
  cle: string;
  valeur: string;
  unite: string;
  element: string;
  quantite: string;
  mots: string;
  texte: string;
  article: string;
}

export interface ComprehensionWire {
  modifications: ModificationWire[];
  doute: { question: string; boutons: { label: string; modifications: ModificationWire[] }[] };
}

const MODIFICATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["type", "cle", "valeur", "unite", "element", "quantite", "mots", "texte", "article"],
  properties: {
    type: { type: "string", enum: ["donnee", "mesure", "mots", "ajouter", "retirer", "retirer_article", "quantite_article"] },
    cle: { type: "string" },
    valeur: { type: "string" },
    unite: { type: "string" },
    element: { type: "string" },
    quantite: { type: "string" },
    mots: { type: "string" },
    texte: { type: "string" },
    article: { type: "string" },
  },
} as const;

/** Le schéma JSON de la sortie : aucun champ « valeur ou vide » (un champ qui ne sert pas est la chaîne vide). */
export const comprehensionWireSchema = {
  type: "object",
  additionalProperties: false,
  required: ["modifications", "doute"],
  properties: {
    modifications: { type: "array", items: MODIFICATION_SCHEMA },
    doute: {
      type: "object",
      additionalProperties: false,
      required: ["question", "boutons"],
      properties: {
        question: { type: "string" },
        boutons: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "modifications"], properties: { label: { type: "string" }, modifications: { type: "array", items: MODIFICATION_SCHEMA } } } },
      },
    },
  },
} as const;

/** Ce que le modèle lit : la fiche (éléments, données et leurs boutons, articles calculés), puis la phrase de l'artisan. */
export function dossierDeLaFiche(vue: VueDeFiche, phrase: string): string {
  const u = (x: string | null) => (x === "ml" ? "m" : (x ?? ""));
  return [
    "ÉLÉMENTS DE LA FICHE :",
    ...(vue.elements.length ? vue.elements.map((e) => `- [${e.id}] ${e.mots}${e.quantite ? ` · ${e.quantite} ${u(e.unite)}` : ""}${e.nomOuvrage ? ` (ouvrage : ${e.nomOuvrage})` : ""}`) : ["(aucun)"]),
    "DONNÉES (clé · nom · valeur en cours · boutons valeur=libellé) :",
    ...vue.donnees.map((d) => `- ${d.cle} · ${d.libelle} · ${d.valeur ?? "inconnue"}${d.unite !== "u" ? ` (${d.unite})` : ""}${d.choix.length ? ` · ${d.choix.map((c) => `${c.value}=${c.label}`).join(" / ")}` : ""}${d.libre ? " · se nomme aussi en mots" : ""}`),
    "ARTICLES CALCULÉS DE LA LISTE (clé · libellé · quantité · unité de vente) :",
    ...(vue.articles.length ? vue.articles.map((a) => `- ${a.cle} · ${a.libelle}${a.quantite ? ` · ${a.quantite}` : ""}${a.unite ? ` · ${a.unite}` : ""}${a.element ? ` (c'est l'élément ${a.element})` : ""}`) : ["(aucun)"]),
    "",
    `L'ARTISAN DIT : « ${phrase.slice(0, 600)} »`,
  ].join("\n");
}

function uneModification(w: ModificationWire): Modification | null {
  const s = (x: string) => (typeof x === "string" ? x.trim() : "");
  switch (w.type) {
    case "donnee":
      return s(w.cle) && s(w.valeur) ? { type: "donnee", cle: s(w.cle), valeur: s(w.valeur), unite: s(w.unite) || null } : null;
    case "mesure":
      return s(w.element) && s(w.quantite) ? { type: "mesure", element: s(w.element), quantite: s(w.quantite), unite: s(w.unite) || null } : null;
    case "mots":
      return s(w.element) && s(w.mots) ? { type: "mots", element: s(w.element), mots: s(w.mots) } : null;
    case "ajouter":
      return s(w.texte) ? { type: "ajouter", texte: s(w.texte) } : null;
    case "retirer":
      return s(w.element) ? { type: "retirer", element: s(w.element) } : null;
    case "retirer_article":
      return s(w.article) ? { type: "retirer_article", article: s(w.article) } : null;
    case "quantite_article":
      return s(w.article) && s(w.quantite) ? { type: "quantite_article", article: s(w.article), quantite: s(w.quantite), unite: s(w.unite) || null } : null;
    default:
      return null;
  }
}

/** La sortie du modèle, convertie (pas encore relue : `validerModifications` le fait, sur la fiche du moment). */
export function comprehensionDuModele(w: ComprehensionWire): Comprehension {
  const mods = (xs: readonly ModificationWire[] | undefined) => (Array.isArray(xs) ? xs.slice(0, 12).flatMap((x) => uneModification(x) ?? []) : []);
  const q = typeof w?.doute?.question === "string" ? w.doute.question.trim().slice(0, 300) : "";
  const doute: DouteDeFiche | null = q
    ? { question: q, boutons: (Array.isArray(w.doute.boutons) ? w.doute.boutons : []).slice(0, 4).flatMap((b) => (typeof b?.label === "string" && b.label.trim() ? [{ label: b.label.trim().slice(0, 80), modifications: mods(b.modifications) }] : [])) }
    : null;
  return { modifications: mods(w?.modifications), doute };
}
