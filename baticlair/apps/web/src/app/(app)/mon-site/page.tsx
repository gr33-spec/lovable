"use client";

import { Suspense } from "react";
import { EditeurMaPage } from "@/components/page-entreprise/editeur";

/** Onglet « Mon site » (Greg, 16 novembre 2026) : le parcours en 7 étapes, seul éditeur du site (Greg, 6 décembre 2026). */
export default function MonSite() {
  return (
    <Suspense>
      <EditeurMaPage />
    </Suspense>
  );
}
