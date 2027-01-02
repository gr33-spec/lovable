import type { Metadata } from "next";

// Un titre d'onglet et de partage qui dit la page (25 décembre 2026 ; avant : « Mobiiz » seul).
export const metadata: Metadata = { title: { absolute: "Se connecter · Mobiiz" }, description: "Connecte-toi à Mobiiz : ta liste de matériaux, tes négoces, les achats groupés et ton site." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
