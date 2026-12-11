"use client";

import { Suspense } from "react";
import { EditeurMaPage } from "@/components/page-entreprise/editeur";

/** Onglet « Mon site » (Greg, 16 novembre 2026) : l'écran à barre latérale et « Modifier en 9 étapes » (`?guide=1`), deux portes sur le même brouillon (Greg, 6 décembre 2026). */
export default function MonSite() {
  return (
    <Suspense>
      <EditeurMaPage />
    </Suspense>
  );
}
