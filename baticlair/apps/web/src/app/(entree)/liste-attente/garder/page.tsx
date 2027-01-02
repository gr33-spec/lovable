import type { Metadata } from "next";
import { Garder } from "./garder";

export const metadata: Metadata = { title: "Liste d'attente · Mobiiz", robots: { index: false, follow: false } };

/**
 * « Oui, garde-moi sur la liste » (Greg, 6 décembre 2026) : le bouton de l'e-mail du 11e mois. La page garde l'inscription
 * d'elle-même à l'ouverture (un robot qui lit les liens d'un e-mail sans ouvrir la page ne change rien).
 */
export default async function PageGarder({ searchParams }: { searchParams: Promise<{ jeton?: string | string[] }> }) {
  const { jeton } = await searchParams;
  return <Garder jeton={typeof jeton === "string" ? jeton : ""} />;
}
