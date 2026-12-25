import type { Metadata } from "next";
import { MiseEnPageStudio } from "../../titre";

// Un titre d'onglet qui dit la page (25 décembre 2026 ; avant : « Mobiiz » seul).
export const metadata: Metadata = { title: { absolute: "Accès négoce · Mobiiz" }, description: "L'accès des négoces de matériaux : les demandes de prix des artisans, par e-mail ou par lien." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MiseEnPageStudio>{children}</MiseEnPageStudio>;
}
