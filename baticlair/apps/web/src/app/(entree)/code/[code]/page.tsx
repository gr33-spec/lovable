import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui";
import { OuvrirCode } from "./ouvrir";
import { codeFondateurLu } from "@baticlair/domain";

/** Une page de code n'est jamais indexée, et le code n'y est jamais écrit : elle ne fait que le garder et passer la main. */
export const metadata: Metadata = { title: "Mobiiz", robots: { index: false, follow: false } };

/**
 * LE LIEN MAGIQUE D'UN CODE FONDATEUR (Greg, 10 décembre 2026) : `/code/MBZ-…`. Le code est gardé sur l'appareil ; sans
 * compte, l'inscription ; connecté, « Mon abonnement ». Dans les deux cas, la fenêtre Pro s'ouvre avec le code appliqué.
 */
export default async function LienCode({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const lu = decodeURIComponent(code);
  // RÈGLE CHANGÉE (recette « public », 25 décembre 2026) : avant, un lien qui ne peut pas être un code (« /code/FAUX ») menait
  // à « Mon abonnement » sans un mot. Maintenant la page le dit ; rien n'est gardé sur l'appareil.
  if (!codeFondateurLu(lu)) {
    return (
      <section className="flex flex-col gap-5 py-10" aria-labelledby="t-code">
        <h1 id="t-code" className="text-[26px] leading-tight font-extrabold tracking-tight">
          Ce lien n&apos;est pas valable.
        </h1>
        <p className="text-[17px] leading-relaxed">Vérifie le lien que tu as reçu : il est peut-être incomplet.</p>
        <ButtonLink href="/" className="self-stretch sm:self-start">
          Retour à l&apos;accueil
        </ButtonLink>
      </section>
    );
  }
  return <OuvrirCode code={lu} />;
}
