import type { Metadata } from "next";

/**
 * L'APERÇU DE PARTAGE DU LIEN D'UNE DEMANDE (1er janvier 2027) : ce lien part par e-mail et par SMS (« Préviens ton négoce »).
 * Avant, son aperçu héritait de celui du site (l'accroche et le slogan des artisans) ; un négoce lit un texte neutre.
 */
const DESCRIPTION = "Une demande de prix d'un artisan : répondez avec votre devis, sans compte.";
export const metadata: Metadata = { title: { absolute: "Demande de prix · Mobiiz" }, description: DESCRIPTION, openGraph: { siteName: "Mobiiz", title: "Demande de prix · Mobiiz", description: DESCRIPTION, locale: "fr_FR", type: "website" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
