"use client";

import { Suspense } from "react";
import { EditeurMaPage } from "@/components/page-entreprise/editeur";

/** Onglet « Mon site » (Greg, 16 novembre 2026) : l'éditeur du site de l'entreprise, seul chemin pour le régler. */
export default function MonSite() {
  return (
    <Suspense>
      <EditeurMaPage />
    </Suspense>
  );
}
