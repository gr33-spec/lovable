"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMissionsActif } from "@/lib/missions";
import { GrandTitre, LienJaune } from "@/components/ux-kit";

/**
 * « Missions : bientôt » (audit du 18 décembre 2026, paquet 5, choix de Greg). RÈGLE CHANGÉE : avant, une adresse de
 * Mission ouverte à la main, Mission coupée, ramenait à l'accueil sans un mot → elle mène ici : le principe en deux
 * phrases et le retour à l'accueil. Mission reste invisible ailleurs (menu, accueil, « Créer »). Mission ouverte, cette
 * adresse renvoie aux missions.
 */
export default function Page() {
  const actif = useMissionsActif();
  const router = useRouter();
  useEffect(() => {
    if (actif === true) router.replace("/missions");
  }, [actif, router]);
  return (
    <section aria-labelledby="t-missions-bientot" className="mx-auto flex w-full max-w-xl flex-col gap-5 pt-2">
      <GrandTitre>
        <span id="t-missions-bientot">Missions : bientôt</span>
      </GrandTitre>
      <p className="text-[16px] leading-relaxed">
        Un artisan qui se lance, ou dont un chantier est décalé, montre ses compétences. Une entreprise qui a trop de travail
        trouve du renfort près de chez elle.
      </p>
      <p className="text-[16px] leading-relaxed text-muted">
        Mobiiz fait seulement la mise en relation : tu t&apos;arranges directement avec l&apos;autre entreprise, contrat, assurances et papiers compris.
      </p>
      <LienJaune href="/">Retour à l&apos;accueil</LienJaune>
    </section>
  );
}
