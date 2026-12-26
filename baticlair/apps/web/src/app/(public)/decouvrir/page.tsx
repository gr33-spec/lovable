import type { Metadata } from "next";
import { headers } from "next/headers";
import { EDITEUR } from "@/lib/legal";
import { ACCROCHE_APP, NOM_APP } from "@/lib/nom";
import { donneesOrganisation } from "@/lib/organisation";
import { origineCanonique } from "@/lib/origine";
import { metadonneesPubliques } from "@/lib/partage";
import { LandingPremium, questionsLanding } from "./landing-premium";

/**
 * Servie à la place de « / » pour un visiteur (voir `proxy.ts`) : rendue à chaque demande, jamais gardée dans le cache du
 * navigateur de Next, sinon l'artisan qui vient de créer son compte reverrait cette page au lieu de son accueil.
 */
export const dynamic = "force-dynamic";

// La landing (Greg, 26 décembre 2026 ; RÈGLE CHANGÉE : avant, d'abord les achats groupés) : le quantitatif d'abord, le site,
// puis le groupé, ouvert dans les Côtes-d'Armor. « Plus on est, moins on paie » reste (Greg, 25 décembre 2026).
// Référencement (Greg, 28 novembre 2026) : une seule adresse pour la landing, « / » (aussi servie sous /decouvrir).
const DESCRIPTION = `${NOM_APP} t'aide à préparer ta liste de matériaux et l'envoie à tes négoces ; toutes leurs réponses arrivent au même endroit. Aussi : ton site pro, et les achats groupés entre artisans, ouverts dans les Côtes-d'Armor, bientôt ailleurs.`;
const base = metadonneesPubliques(`${NOM_APP} · Ton quantitatif, simple et rapide. Plus on est, moins on paie.`, DESCRIPTION);
export const metadata: Metadata = { ...base, alternates: { canonical: "/" }, openGraph: { ...base.openGraph, url: "/" } };

export default async function BienvenuePage() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const donnees = donneesOrganisation(await origineCanonique(), {
    nom: NOM_APP,
    editeur: EDITEUR.nom,
    email: EDITEUR.contact,
    accroche: ACCROCHE_APP,
    description: DESCRIPTION,
    faq: questionsLanding(),
  });
  return (
    <>
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(donnees).replace(/</g, "\\u003c") }} />
      <LandingPremium />
    </>
  );
}
