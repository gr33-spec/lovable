import type { Metadata } from "next";
import { OuvrirCode } from "./ouvrir";

/** Une page de code n'est jamais indexée, et le code n'y est jamais écrit : elle ne fait que le garder et passer la main. */
export const metadata: Metadata = { title: "Mobiiz", robots: { index: false, follow: false } };

/**
 * LE LIEN MAGIQUE D'UN CODE FONDATEUR (Greg, 10 décembre 2026) : `/code/MBZ-…`. Le code est gardé sur l'appareil ; sans
 * compte, l'inscription ; connecté, « Mon abonnement ». Dans les deux cas, la fenêtre Pro s'ouvre avec le code appliqué.
 */
export default async function LienCode({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <OuvrirCode code={decodeURIComponent(code)} />;
}
