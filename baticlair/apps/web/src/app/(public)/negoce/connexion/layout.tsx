import type { Metadata } from "next";
import { MiseEnPageStudio } from "../../titre";

// Un titre d'onglet qui dit la page (25 décembre 2026 ; avant : « Mobiiz » seul).
const DESCRIPTION = "L'accès des négoces de matériaux : les demandes de prix des artisans, par e-mail ou par lien.";
// 1er janvier 2027 : l'aperçu de partage du lien (SMS, WhatsApp) est neutre lui aussi ; avant, il héritait de celui du site
// (l'accroche et le slogan des artisans).
export const metadata: Metadata = { title: { absolute: "Accès négoce · Mobiiz" }, description: DESCRIPTION, openGraph: { siteName: "Mobiiz", title: "Accès négoce · Mobiiz", description: DESCRIPTION, locale: "fr_FR", type: "website" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <MiseEnPageStudio>{children}</MiseEnPageStudio>;
}
