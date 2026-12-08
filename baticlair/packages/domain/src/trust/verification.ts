import type { Assumption } from "../referential/engine.js";
import { DEFAUTS_AFFICHES, type PurchaseItem } from "./purchase-view.js";

/**
 * « À VÉRIFIER » OU « CALCULÉ » (Greg, 22 novembre 2026) : « À vérifier seulement quand la ligne repose sur une valeur par
 * défaut ou une hypothèse incertaine. La flèche dit laquelle. Une ligne calculée avec des règles validées et les infos du
 * devis affiche seulement Calculé. » Avant : toute ligne calculée pouvait se dire « à vérifier ».
 * Une valeur par défaut compte seulement si c'en est une vraie : ni lue au devis, ni déduite d'autres données, ni une donnée
 * que la fiche affiche sans jamais la demander (la largeur de bobine de 650).
 */
export type EtatDeLaLigne = "calcule" | "a_verifier" | "dit" | "modifie";

export function verificationDeLaLigne(item: Pick<PurchaseItem, "kind" | "state" | "toConfirm" | "waitsOn" | "assumptionKeys" | "edited"> & Partial<Pick<PurchaseItem, "label">>, assumptions: readonly Assumption[]): { etat: EtatDeLaLigne; raisons: string[] } {
  if (item.edited?.includes("quantity")) return { etat: "modifie", raisons: [] };
  const raisons: string[] = [];
  for (const r of item.toConfirm ?? []) raisons.push(r.text);
  if ((item.waitsOn ?? []).length > 0) raisons.push("Une réponse est attendue");
  for (const key of item.assumptionKeys) {
    const a = assumptions.find((x) => x.key === key);
    // Une valeur déduite des données (`derived:` : la largeur d'un pan), lue au devis, calculée, affichée sans jamais être
    // demandée, ou validée par le fondateur n'est pas une hypothèse à vérifier.
    if (!a || a.key.startsWith("derived:") || a.fromQuote || a.computed || a.shownOnly || a.sur || DEFAUTS_AFFICHES.has(a.key)) continue;
    // Déjà dite par sa règle « Valeur par défaut à confirmer : … » : une seule fois.
    if ((item.toConfirm ?? []).some((r) => r.key.startsWith(`defaut:${a.key}`))) continue;
    // Un produit pris par défaut dont le format est écrit sur la ligne (« Ardoises naturelles 32×22 ») : le devis l'a dit.
    if (a.key.startsWith("product:")) {
      const formats = a.value.match(/\d+(?:[,.]\d+)?\s*[×x]\s*\d+(?:[,.]\d+)?/g) ?? [];
      const nom = (item.label ?? "").replace(/\s/g, "").replace(/x/g, "×");
      if (formats.length > 0 && formats.every((f) => nom.includes(f.replace(/\s/g, "").replace(/x/g, "×")))) continue;
      const texte = `${a.value} : modèle par défaut`;
      if (!raisons.includes(texte)) raisons.push(texte);
      continue;
    }
    const unite = !a.unit || a.unit === "u" || !/\d/.test(a.value) ? "" : a.unit === "°" ? "°" : ` ${a.unit.replace("m2", "m²")}`;
    const texte = `${a.label} ${a.value}${unite} : valeur par défaut`;
    if (!raisons.includes(texte)) raisons.push(texte);
  }
  if (raisons.length > 0) return { etat: "a_verifier", raisons };
  return { etat: item.kind === "computed" ? "calcule" : "dit", raisons: [] };
}

/**
 * HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : la phrase discrète sous l'article, à la place du badge « À vérifier »
 * (« ⓘ Estimé sur une cheminée de 1 × 1 m · Modifier »). La dimension retenue d'abord (`hypotheses`), sinon la première
 * raison de la vérification, dite comme une hypothèse (« Pris par défaut : épaisseur du zinc 0,65 mm »). `cle` : la question
 * que « Modifier » rouvre, quand il y en a une.
 */
export function phraseDHypothese(item: Pick<PurchaseItem, "hypotheses" | "hypotheseCle" | "hypotheseVisible">, raisons: readonly string[]): { texte: string; cle: string | null } | null {
  // Une règle toujours visible (agrafe et pointe, Greg, 8 décembre 2026) ne cache jamais une vraie raison de vérifier
  // (« Taille des crochets : 10 cm, pris par défaut ») : la raison d'abord, la règle se lit sur la ligne prête.
  if (item.hypotheseVisible && raisons.length > 0) return phraseDHypothese(item.hypotheseCle ? { hypotheseCle: item.hypotheseCle } : {}, raisons);
  // Une ligne qui sert à plusieurs pièces (les feuilles : cheminée et faîtage) dit chaque part, « Compté pour… » d'abord.
  const dites = [...(item.hypotheses ?? [])].sort((a, b) => Number(!a.startsWith("Compté")) - Number(!b.startsWith("Compté")));
  if (dites.length) return { texte: dites.map((d, i) => (i === 0 ? d : d.charAt(0).toLocaleLowerCase("fr-FR") + d.slice(1))).join(" ; "), cle: item.hypotheseCle ?? null };
  const r = raisons[0];
  if (!r) return null;
  const minuscule = (s: string) => s.charAt(0).toLocaleLowerCase("fr-FR") + s.slice(1);
  const defaut = /^(.+?) : valeur par défaut$/.exec(r);
  if (defaut) return { texte: `Pris par défaut : ${minuscule(defaut[1]!)}`, cle: null };
  const modele = /^(.+?) : modèle par défaut$/.exec(r);
  if (modele) return { texte: `Modèle pris par défaut : ${modele[1]}`, cle: null };
  const aConfirmer = /^Valeur par défaut à confirmer : (.+)$/.exec(r);
  if (aConfirmer) return { texte: `Pris par défaut : ${minuscule(aConfirmer[1]!)}`, cle: null };
  // « Développé 33 cm retenu : à vérifier sur ton pliage » : l'hypothèse se dit seule, « ⓘ » et « Modifier » disent le reste
  // (faux couvreur G1-r20).
  return { texte: r.replace(/\s*:\s*à vérifier\b.*$/i, "").trim() || r, cle: null };
}
