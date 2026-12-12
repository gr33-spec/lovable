"use client";

import { useEffect, useState } from "react";
import { ContenuPro } from "@/components/contenu-pro";
import type { OffreAbonnement } from "@/lib/api";
import { BADGE_OFFRE_LANCEMENT, CONTENU_PRO, OFFRES, PHRASE_PRIX_GARANTI, PRIX_LANCEMENT_PRO_HT, TARIFS, prixAnnuelDeLOffre, prixDeLOffre, reponseAnnee } from "../../../../packages/domain/src/groupe/tarifs";

/**
 * LES FORMULES DE LA PAGE TARIFS (Greg, 28 novembre 2026, offre de lancement). Gratuit, puis Pro ; Pro Max est masqué au
 * lancement. L'état de l'offre vient du serveur (`/v1/public/tarif`) : l'interrupteur de l'admin se voit dans la minute.
 * En attendant sa réponse, l'offre est affichée allumée (sa valeur de départ). Pendant l'offre : 19,90 € HT par mois en
 * grand, le prix normal barré (29,90 €), le badge « Offre de lancement » et la garantie ; jamais « baisse » ni « avant ».
 */
interface TarifPublic {
  offres?: OffreAbonnement[];
  offreLancement?: boolean;
  reponseAnnee?: string;
}

const LANCEMENT = { ...OFFRES.pro, prixHt: PRIX_LANCEMENT_PRO_HT };
const PAR_DEFAUT: Required<TarifPublic> = {
  offreLancement: true,
  reponseAnnee: reponseAnnee(true),
  offres: [
    {
      formule: "pro",
      titre: OFFRES.pro.nom,
      badge: BADGE_OFFRE_LANCEMENT,
      prix: prixDeLOffre(LANCEMENT),
      prixBarre: prixDeLOffre(OFFRES.pro),
      garantie: PHRASE_PRIX_GARANTI,
      details: TARIFS.pro.points.slice(),
      enAvant: true,
      annuel: { prix: prixAnnuelDeLOffre(LANCEMENT), prixBarre: prixAnnuelDeLOffre(OFFRES.pro), equivalent: "", economie: "", details: [] },
    },
  ],
};

function useTarifPublic(): Required<TarifPublic> {
  const [t, setT] = useState(PAR_DEFAUT);
  useEffect(() => {
    let vivant = true;
    fetch("/v1/public/tarif", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: TarifPublic | null) => {
        if (vivant && b?.offres?.length) setT({ offres: b.offres, offreLancement: b.offreLancement ?? false, reponseAnnee: b.reponseAnnee ?? reponseAnnee(b.offreLancement ?? false) });
      })
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, []);
  return t;
}

/** « 19,90 € » · « HT par mois ». */
function enDeux(prix: string): [string, string] {
  const m = /^(.+?€)\s+(.+)$/.exec(prix);
  return m ? [m[1]!, m[2]!] : [prix, ""];
}

function Coche() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-[3px] size-[18px] shrink-0 text-accent">
      <circle cx="10" cy="10" r="9" fill="currentColor" opacity=".14" />
      <path d="M6 10.4l2.6 2.6L14 7.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const CARTE = "rounded-[24px] border border-white/[0.08] bg-gradient-to-b from-white/[0.055] to-white/[0.015] shadow-[0_30px_70px_rgba(0,0,0,0.45)]";

export function TarifsFormules() {
  const t = useTarifPublic();
  const pro = t.offres.find((o) => o.formule === "pro") ?? PAR_DEFAUT.offres[0]!;
  const [prix, detail] = enDeux(pro.prix);
  return (
    <section aria-label="Les formules" className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] lg:gap-5">
      <div className={`relative flex flex-col gap-6 p-6 sm:p-7 ${CARTE}`}>
        <h2 className="flex flex-col gap-3">
          <span className="text-[13px] font-extrabold tracking-[0.16em] text-[#FBF8F3]/60 uppercase">{TARIFS.gratuit.titre}</span>{" "}
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-display text-[40px] leading-none font-extrabold tracking-[-0.04em] text-[#FBF8F3]">Gratuit</span>{" "}
            <span className="text-[15px] font-semibold text-[#FBF8F3]/55">{TARIFS.gratuit.sous}</span>
          </span>
        </h2>
        <div aria-hidden="true" className="h-px bg-white/[0.08]" />
        <ul className="flex flex-col gap-3 text-[15.5px] leading-snug text-[#FBF8F3]/80">
          {TARIFS.gratuit.points.map((p: string) => (
            <li key={p} className="flex gap-3">
              <Coche />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* « ACCÈS COMPLET À MOBIIZ » (Greg, 12 décembre 2026) : « 100 % » en très grand, le prix, puis tout ce que comprend Pro. */}
      <div className={`relative isolate flex flex-col gap-6 overflow-hidden p-6 sm:p-8 ${CARTE} ring-1 ring-accent/50`}>
        <span aria-hidden="true" className="pointer-events-none absolute -top-36 -left-28 -z-10 size-[26rem] rounded-full bg-[radial-gradient(closest-side,rgba(254,210,6,0.16),rgba(254,210,6,0))]" />
        <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-9">
          <div className="flex flex-col gap-5">
            <h2 className="flex flex-col gap-3">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-extrabold tracking-[0.16em] text-[#FBF8F3]/60 uppercase">{pro.titre}</span>{" "}
                {pro.badge ? <span className="rounded-full bg-accent px-2.5 py-1 text-[12px] font-extrabold text-[#0C0A08]">{pro.badge}</span> : null}
              </span>{" "}
              <span aria-hidden="true" className="font-display whitespace-nowrap text-[clamp(72px,20vw,104px)] md:text-[80px] leading-[0.82] font-extrabold tracking-[-0.065em] text-accent">
                {CONTENU_PRO.pourcent}
              </span>
              <span className="text-[24px] leading-tight font-extrabold tracking-[-0.03em] text-[#FBF8F3]">{CONTENU_PRO.titre}</span>
            </h2>
            <p className="max-w-[34ch] text-[15.5px] leading-snug text-[#FBF8F3]/70">{CONTENU_PRO.sousTitre}</p>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-display text-[40px] leading-none font-extrabold tracking-[-0.04em] text-[#FBF8F3]">{prix}</span>{" "}
              <span className="text-[15px] font-semibold text-[#FBF8F3]/55">{detail}</span>
            </p>
            <div className="flex flex-col gap-1.5 text-[15px] text-[#FBF8F3]/70">
              {pro.prixBarre ? (
                <p>
                  Prix normal <s className="text-[#FBF8F3]/55">{pro.prixBarre}</s>
                </p>
              ) : null}
              {pro.annuel ? (
                <p>
                  Ou {pro.annuel.prix}
                  {pro.annuel.prixBarre ? (
                    <>
                      {" "}
                      (prix normal <s className="text-[#FBF8F3]/55">{pro.annuel.prixBarre}</s>)
                    </>
                  ) : null}
                  , deux mois offerts.
                </p>
              ) : null}
              {pro.garantie ? <p className="font-semibold text-accent">{pro.garantie}</p> : null}
            </div>
          </div>
          <ContenuPro className="border-t border-white/[0.08] pt-7 md:border-t-0 md:border-l md:pt-0 md:pl-9" />
        </div>
      </div>
    </section>
  );
}

/** La réponse « Et si je paie à l'année ? », selon l'offre en cours. */
export function ReponseAnnee() {
  return <>{useTarifPublic().reponseAnnee}</>;
}
