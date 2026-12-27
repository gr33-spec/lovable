import { comprendreEnCode, dicteeAuPropre, ficheDeLaDictee, normalizeText, SEPARATEUR, type Geste, type Modification, type Referential, type VueDeFiche } from "@baticlair/domain";
import type { ModeleConversation, Replique } from "../application/conversation.service.js";

/** Ce que le double joue pour une phrase : ce qu'il dit, ses gestes. */
export type RepliqueJouee = { dit: string; gestes: readonly Geste[] };

const cle = (t: string) => normalizeText(t).replace(/[^a-z0-9]+/g, " ").trim();

/**
 * LE DOUBLE DE TEST DU CERVEAU (aucun appel IA, jamais en ligne) : une phrase connue joue sa réplique ; une autre est lue par le
 * code (`comprendreEnCode`), sur la vue que l'appelant lui donne. Il parle au fil de l'eau, comme un vrai modèle.
 */
export class ConversationDouble implements ModeleConversation {
  readonly provider = "fake";
  readonly model = "fake-conversation";
  /** Les répliques écrites par un test, par phrase (repère normalisé). */
  static repliques = new Map<string, RepliqueJouee>();
  static jouer(phrase: string, r: RepliqueJouee): void {
    ConversationDouble.repliques.set(cle(phrase), r);
  }

  async repondre(entree: Parameters<ModeleConversation["repondre"]>[0], surTexte: (morceau: string) => void): Promise<Replique> {
    const jouee = ConversationDouble.repliques.get(cle(entree.phrase)) ?? this.parLeCode(entree);
    const corrige = entree.message.includes("TES DERNIERS GESTES À CORRIGER");
    const texte = corrige ? `${SEPARATEUR}\n` : `${jouee.dit}\n${SEPARATEUR}\n${jouee.gestes.map((g) => JSON.stringify(g.g === "ajoute" && g.article ? { g: g.g, ...g.article } : g)).join("\n")}\n`;
    for (const morceau of texte.match(/[\s\S]{1,24}/g) ?? []) surTexte(morceau);
    return { usage: { inputTokens: 0, outputTokens: 0 }, status: "success", durationMs: 1, premierMs: 1, model: this.model };
  }

  private parLeCode(entree: Parameters<ModeleConversation["repondre"]>[0]): RepliqueJouee {
    const { ref, vue } = entree.contexte ?? {};
    const phrase = entree.phrase.trim();
    if (!ref) return { dit: "Ok, je note.", gestes: phrase.split(/\n+/).map((ligne) => ({ g: "ajoute" as const, ligne })) };
    if (!vue || vue.elements.length === 0) {
      if (!/\d|ardois|tuile|zinc|goutti|velux/i.test(phrase)) return { dit: "Ok, je note.", gestes: [] };
      const f = ficheDeLaDictee(ref, dicteeAuPropre(ref, phrase).texte);
      const valeur = (v: unknown) => (typeof v === "string" ? v : v && typeof v === "object" && "value" in v ? String(v.value) : null);
      return {
        dit: "Ok, je note.",
        gestes: [
          ...f.lecture.lignes.map(enArticle),
          ...Object.entries(f.donnees).flatMap(([k, v]): Geste[] => { const x = valeur(v); return x && /^(?:param|chantier):/.test(k) ? [{ g: "donnee", cle: k, valeur: x }] : []; }),
        ],
      };
    }
    const { modifications } = comprendreEnCode(ref, vue, phrase);
    return { dit: modifications.length ? "C'est fait." : "Je n'ai rien changé.", gestes: modifications.flatMap((m) => geste(m, ref)) };
  }
}

const enArticle = (l: { designation: string; quantite: string | null; unite: string | null }): Geste => ({ g: "ajoute", ligne: l.designation, article: { article: l.designation, quantite: l.quantite, unite: l.unite, longueur: null } });

function geste(m: Modification, ref: Referential): Geste[] {
  switch (m.type) {
    case "ajouter": {
      // Comme un vrai modèle : l'article d'un côté, sa quantité de l'autre (« 2 chatières » : chatières, 2 pièces).
      const lignes = ficheDeLaDictee(ref, dicteeAuPropre(ref, m.texte).texte).lecture.lignes;
      return lignes.length ? lignes.map(enArticle) : [{ g: "ajoute", ligne: m.texte }];
    }
    case "element":
      return [{ g: "ajoute", ligne: [m.mots, m.quantite && `${m.quantite} ${m.unite ?? ""}`].filter(Boolean).join(", ") }];
    case "mesure":
      return [{ g: "change", id: m.element, quantite: m.quantite, unite: m.unite }];
    case "mots":
      return [{ g: "change", id: m.element, mots: m.mots }];
    case "donnee":
      return [{ g: "donnee", cle: m.cle, valeur: m.valeur }];
    case "retirer":
      return [{ g: "retire", id: m.element }];
    case "retirer_article":
      return [{ g: "retire", id: m.article }];
    case "quantite_article":
      return [{ g: "quantite", id: m.article, quantite: m.quantite, unite: m.unite }];
    default:
      return [];
  }
}
export type ContexteDuDouble = { ref: Referential; vue: VueDeFiche };
