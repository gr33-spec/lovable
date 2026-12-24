import type { ItemEdit } from "@/components/purchase-list";
import type { PurchaseItem, ScreenRow, Takeoff } from "@/lib/api";
import { parseQuantity } from "@/lib/labels";

/**
 * LES GESTES À LA MAIN SUR UNE LIGNE (§41.4), un seul chemin pour la liste finale (`project-takeoff.tsx`) et pour « Mon
 * chantier » (Greg, 24 décembre 2026 : « tout se modifie d'un geste », partout pareil). Chaque geste est une correction du
 * quantitatif (`POST /v1/quantitatifs/:id/corrections`) ; le serveur garde « Modifié à la main : … » dans la discussion.
 */
export type Corriger = (corps: unknown) => Promise<unknown>;

/** Ligne reprise du devis : on corrige la ligne du devis ; ligne calculée : les mots de l'artisan passent devant le calcul. */
export async function corrigerUnArticle(takeoff: Takeoff, item: PurchaseItem, e: ItemEdit, corriger: Corriger): Promise<void> {
  const direct = item.kind === "direct" ? takeoff.lines.find((l) => item.lineIds.includes(l.id)) : undefined;
  const before = item.quantity ? parseQuantity(item.quantity) : null;
  const quantityChanged = (e.quantite ?? "") !== (before?.quantity ?? "") || (e.unite ?? "") !== (before?.unit ?? "");
  // La précision se corrige à part (« preciser »), sur l'article, quelle que soit son origine ; vide = retirée.
  if (e.precision !== undefined) {
    if (e.precision.trim() !== (item.precision ?? "")) await corriger({ action: "preciser", id: item.key, precision: e.precision.trim() });
    return;
  }
  if (direct) {
    // Quantité inchangée : on garde celle du devis telle qu'écrite (« 1 250 u »), pas sa forme affichée (« pièces »).
    const ligne = { libelle: e.libelle, quantite: quantityChanged ? e.quantite : direct.quantity, unite: quantityChanged ? e.unite : direct.unit, reference: direct.reference };
    await corriger({ action: "modifier_ligne", id: direct.id, ligne });
    return;
  }
  if (e.libelle !== item.label) await corriger({ action: "renommer", id: item.key, libelle: e.libelle });
  if (e.quantite && e.unite && quantityChanged) {
    await corriger({ action: "fixer_quantite", id: item.key, quantite: e.quantite.replace(/\s/g, ""), unite: e.unite });
  }
}

/** Retirer une ligne : l'article sort de la liste ; un article recopié tel quel du devis (« line:<ligne> ») part avec sa ligne. */
export async function retirerUneLigne(row: Pick<ScreenRow, "itemKey" | "lineIds">, corriger: Corriger): Promise<void> {
  if (row.itemKey && !row.itemKey.startsWith("line:")) await corriger({ action: "retirer_article", id: row.itemKey });
  // Une ligne qui attend une réponse (ou qu'aucun article ne porte) : on retire la ou les lignes du devis d'où elle vient.
  else for (const id of row.lineIds) await corriger({ action: "retirer", id });
}
