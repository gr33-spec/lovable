import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui";
import { GarderInvitation } from "./garder";
import { codeInvitationValide, PHRASE_DISPONIBILITE } from "../../../../../../../packages/domain/src/inscription/liste-attente";

/** Une page d'invitation n'est jamais indexée : elle porte un code personnel. */
export const metadata: Metadata = { title: "Invitation · Mobiiz", robots: { index: false, follow: false } };

/**
 * CHANTIER 05 (Greg, 28 novembre 2026) : l'arrivée par le lien qu'un artisan a partagé. Rien sur celui qui invite (ni nom,
 * ni adresse) : la page présente Mobiiz, dit la disponibilité réelle sans date, et garde le code 30 jours sur l'appareil
 * (Greg, 29 novembre 2026 : l'artisan qui s'inscrit plus tard, ou par une autre page d'inscription, reste rattaché).
 * Un code faux mène à la même page, sans code. RÈGLE CHANGÉE (recette « public », 25 décembre 2026) : avant, elle ne disait
 * rien ; maintenant une phrase dit que le lien n'est pas valable, et qu'on peut quand même créer son compte.
 */
export default async function Invitation({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const valide = codeInvitationValide(code.toLowerCase());
  const commencer = valide ? `/commencer?invitation=${code.toLowerCase()}` : "/commencer";
  return (
    <section className="flex flex-col gap-5" aria-labelledby="t-invitation">
      {valide ? <GarderInvitation code={code.toLowerCase()} /> : null}
      <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">Mobiiz</p>
      {valide ? null : (
        <p role="status" className="rounded-xl bg-warn-bg p-4 font-semibold text-warn">
          Ce lien d&apos;invitation n&apos;est pas valable. Tu peux quand même créer ton compte.
        </p>
      )}
      <h1 id="t-invitation" className="text-[30px] leading-tight font-extrabold tracking-tight">
        {valide ? "Un artisan t'invite à découvrir Mobiiz." : "Découvre Mobiiz."}
      </h1>
      <p className="text-[17px] leading-relaxed">
        Par des artisans, pour les artisans : prépare ta liste de matériaux, compare tes négoces et achète en groupe avec les artisans de ton
        secteur. Plus on est, moins on paie.
      </p>
      <p className="text-[15px] leading-relaxed text-muted">{PHRASE_DISPONIBILITE}</p>
      <ButtonLink href={commencer} className="self-stretch sm:self-start">
        Commencer
      </ButtonLink>
      <p className="text-[15px]">
        Déjà un compte ?{" "}
        <Link href="/connexion" className="font-semibold text-accent-text underline">
          Se connecter
        </Link>
      </p>
    </section>
  );
}
