import type { Metadata } from "next";
import { headers } from "next/headers";
import { EDITEUR } from "@/lib/legal";
import { ACCROCHE_APP, NOM_APP } from "@/lib/nom";
import { donneesOrganisation } from "@/lib/organisation";
import { origineCanonique } from "@/lib/origine";
import { metadonneesPubliques } from "@/lib/partage";
import { LandingPremium, lirePrixLanding, questionsLanding } from "./landing-premium";

/**
 * Servie à la place de « / » pour un visiteur (voir `proxy.ts`) : rendue à chaque demande, jamais gardée dans le cache du
 * navigateur de Next, sinon l'artisan qui vient de créer son compte reverrait cette page au lieu de son accueil.
 */
export const dynamic = "force-dynamic";

// La landing (Greg, 12 décembre 2026) : ce que fait Mobiiz pour un couvreur, en une phrase.
// Référencement (Greg, 28 novembre 2026) : une seule adresse pour la landing, « / » (aussi servie sous /decouvrir).
const DESCRIPTION = `${NOM_APP}, l'appli des couvreurs : dis ton chantier ou envoie ton devis, ta liste de matériaux part chez tes négoces. Achats groupés entre artisans et site pro.`;
const base = metadonneesPubliques(`${NOM_APP}, l'appli des couvreurs : ta liste de matériaux, tes négoces, ton site`, DESCRIPTION);
export const metadata: Metadata = { ...base, alternates: { canonical: "/" }, openGraph: { ...base.openGraph, url: "/" } };

export default async function BienvenuePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const prix = await lirePrixLanding();
  const prixHt = (t: string) => Number((/([\d\s]+(?:,\d+)?)\s*€/.exec(t)?.[1] ?? "0").replace(/\s/g, "").replace(",", "."));
  const donnees = donneesOrganisation(await origineCanonique(), {
    nom: NOM_APP,
    editeur: EDITEUR.nom,
    email: EDITEUR.contact,
    accroche: ACCROCHE_APP,
    description: DESCRIPTION,
    offres: [
      { nom: "Gratuit", prixHt: 0, description: "Achats groupés, liste saisie à la main, envoi à 5 négoces par demande, 3 analyses offertes." },
      { nom: "Pro", prixHt: prixHt(prix.mois), description: `${prix.mois}, sans engagement : lecture des devis, des photos et de la voix, site en ligne.` },
    ],
    faq: questionsLanding(prix),
  });
  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(donnees).replace(/</g, "\\u003c") }} />
      <LandingPremium prix={prix} />
    </>
  );
}
