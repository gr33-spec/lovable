"use client";

/** La fiche « Modifier l'article » d'une ligne de la liste (§41.4) et son croquis facultatif. */
/** Ce que l'artisan réécrit sur une ligne (§41.4) : le texte lui-même, et la quantité avec son unité. */
export interface ItemEdit {
  libelle: string;
  quantite: string | null;
  unite: string | null;
  /** La précision de la ligne (Greg, 1er novembre 2026 : visible sous la désignation, modifiable) ; absente = inchangée. */
  precision?: string;
}

