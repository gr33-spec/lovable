import { comprendreEnCode, ROOFING_REFERENTIAL, type ComprehensionWire, type Modification, type VueDeFiche } from "@baticlair/domain";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { Comprehenseur } from "../application/comprehension.service.js";

const vide = { cle: "", valeur: "", unite: "", element: "", quantite: "", mots: "", texte: "", article: "" };
const versWire = (m: Modification): ComprehensionWire["modifications"][number] =>
  m.type === "donnee"
    ? { ...vide, type: "donnee", cle: m.cle, valeur: m.valeur, unite: m.unite ?? "" }
    : m.type === "mesure"
      ? { ...vide, type: "mesure", element: m.element, quantite: m.quantite, unite: m.unite ?? "" }
      : m.type === "mots"
        ? { ...vide, type: "mots", element: m.element, mots: m.mots }
        : m.type === "ajouter"
          ? { ...vide, type: "ajouter", texte: m.texte }
          : m.type === "retirer"
            ? { ...vide, type: "retirer", element: m.element }
            : m.type === "quantite_article"
              ? { ...vide, type: "quantite_article", article: m.article, quantite: m.quantite, unite: m.unite ?? "" }
              : "article" in m
                ? { ...vide, type: "retirer_article", article: m.article }
                : { ...vide, type: "ajouter", texte: "mots" in m ? m.mots : "" };

/**
 * DOUBLE DE TEST (jamais en ligne, `AI_PROVIDER=fake`) : il joue le rôle du modèle sans rien coûter, avec le lecteur en code.
 * Pour prouver que le code relit tout, il glisse aussi une modification inventée quand la phrase dit « invente » : une clé
 * qui n'existe pas, que le serveur doit refuser.
 */
export class FakeComprehenseur implements Comprehenseur {
  readonly provider = "fake";
  async comprendre(vue: VueDeFiche, phrase: string): Promise<ReadAttempt<ComprehensionWire>> {
    const c = comprendreEnCode(ROOFING_REFERENTIAL, vue, phrase);
    const modifications = [...c.modifications.filter((m) => m.type !== "remettre_article").map(versWire), ...(/invente/i.test(phrase) ? [{ ...vide, type: "donnee" as const, cle: "param:marque_inventee", valeur: "Edilians" }] : [])];
    const doute = c.doute ? { question: c.doute.question, boutons: c.doute.boutons.map((b) => ({ label: b.label, modifications: b.modifications.filter((m) => m.type !== "remettre_article").map(versWire) })) } : { question: "", boutons: [] };
    return { provider: "fake", model: "claude-opus-5-5", usage: { inputTokens: 2400, outputTokens: 150 }, status: "success", output: { modifications, doute }, errorCode: null, durationMs: 1 };
  }

  /**
   * La dictée au propre, jouée sans rien coûter : seulement pour la dictée d'essai (« slow », « sauvetage ») ; « invente » y
   * glisse un nombre que l'artisan n'a pas dit, que le serveur doit refuser. Toute autre dictée : pas de réponse (le code seul).
   */
  async remettreAuPropre(texte: string): Promise<ReadAttempt<{ texte: string }>> {
    const base = { provider: "fake", model: "claude-opus-5-5", usage: { inputTokens: 1800, outputTokens: 120 }, durationMs: 1 };
    if (!/\bslow\b|\bsauvetage\b/i.test(texte)) return { ...base, status: "error", output: null, errorCode: "fake_sans_reponse" } as never;
    const propre = texte
      .replace(/\bslow\b/gi, "solin")
      .replace(/\bsauvetage\b/gi, "faîtage")
      .replace(/\bpane\b/gi, "pendante")
      .replace(/\s+/g, " ")
      .trim();
    return { ...base, status: "success", output: { texte: /invente/i.test(texte) ? `${propre}, 99 m de rive` : propre }, errorCode: null };
  }
}
