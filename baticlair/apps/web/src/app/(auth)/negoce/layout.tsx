import type { Metadata } from "next";

/** L'aperçu de partage des liens de l'espace négoce : neutre (1er janvier 2027 ; avant, l'accroche et le slogan des artisans). */
const DESCRIPTION = "L'espace des négoces de matériaux : les demandes de prix des artisans.";
export const metadata: Metadata = { title: { absolute: "Espace négoce · Mobiiz" }, description: DESCRIPTION, openGraph: { siteName: "Mobiiz", title: "Espace négoce · Mobiiz", description: DESCRIPTION, locale: "fr_FR", type: "website" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
