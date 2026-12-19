"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { CARTES, ChoixPeriode, Evolution, GrandeCourbe, Jauge, montant, PERIODES, periodeDe, type CarteTableau } from "@/components/admin-tableau";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Card, ErrorNotice, Skeleton, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Ligne {
  titre: string;
  sousTitre?: string;
  valeur?: string;
  lien?: string;
}

/** LE DÉTAIL D'UNE CARTE DE LA VUE D'ENSEMBLE (Greg, 9 décembre 2026) : la courbe en grand, puis la liste. */
export default function DetailTableauPage() {
  const cle = String(useParams<{ cle: string }>().cle ?? "");
  const info = CARTES[cle];
  return (
    <div className="flex flex-col gap-5">
      <Suspense fallback={<BackButton fallback="/admin" label="Vue d'ensemble" />}>
        <Retour />
      </Suspense>
      <EnteteAdmin titre={info?.titre ?? "Détail"} phrase={info?.phrase} />
      <PorteAdmin>
        <Suspense fallback={<Spinner />}>
          <Detail cle={cle} />
        </Suspense>
      </PorteAdmin>
    </div>
  );
}

function Retour() {
  const periode = periodeDe(useSearchParams().get("periode"));
  return <BackButton fallback={`/admin?periode=${periode}`} label="Vue d'ensemble" />;
}

function Detail({ cle }: { cle: string }) {
  const periode = periodeDe(useSearchParams().get("periode"));
  const charger = useCallback((signal: AbortSignal) => api<{ carte: CarteTableau; liste: Ligne[] }>(`/v1/admin/vue/tableau/${encodeURIComponent(cle)}?periode=${periode}`, { signal }), [cle, periode]);
  const { data, error, reload } = useResource(charger);
  const long = PERIODES.find((p) => p.id === periode)!.long;
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  return (
    <>
      <ChoixPeriode periode={periode} lien={(p) => `/admin/tableau/${cle}?periode=${p}`} />
      {!data ? (
        <Skeleton card="h-72" lines={4} label="Chargement du détail…" />
      ) : (
        <>
          <Card className="flex flex-col gap-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-[15px] font-semibold text-muted">{CARTES[cle]?.stock ? "Aujourd'hui" : cle === "cout_ia" ? "Depuis minuit" : `Sur les ${long}`}</span>
                <span className="font-display text-[44px] leading-none font-extrabold tabular-nums">{montant(data.carte, data.carte.valeur)}</span>
              </div>
              <Evolution c={data.carte} inverse={cle === "resiliations"} />
            </div>
            {data.carte.budget ? <Jauge valeur={data.carte.valeur} budget={data.carte.budget} /> : null}
            {data.carte.details?.length ? (
              <dl className="flex flex-wrap gap-x-6 gap-y-1">
                {data.carte.details.map((d) => (
                  <div key={d.libelle} className="flex items-baseline gap-2">
                    <dt className="text-[15px] text-muted">{d.libelle}</dt>
                    <dd className="text-[17px] font-bold tabular-nums">{d.valeur.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            <GrandeCourbe c={data.carte} periode={periode} />
          </Card>
          <section aria-label="La liste" className="flex flex-col gap-2">
            <h2 className="text-[18px] font-extrabold">{cle === "cout_ia" ? `Par usage, sur les ${long}` : cle === "groupe" ? "Volumes réunis par matériau" : CARTES[cle]?.stock ? "Aujourd'hui" : `Sur les ${long}`}</h2>
            {data.liste.length === 0 ? (
              <Card className="p-4 text-[16px] text-muted">Rien sur cette période.</Card>
            ) : (
              <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[20px] bg-surface shadow-card">
                {data.liste.map((l, i) => {
                  const contenu = (
                    <>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-[16px] font-semibold break-words">{l.titre}</span>
                        {l.sousTitre ? <span className="text-[14px] text-muted">{l.sousTitre}</span> : null}
                      </span>
                      {l.valeur ? <span className="text-right text-[15px] font-bold tabular-nums">{l.valeur}</span> : null}
                      {l.lien ? <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" /> : null}
                    </>
                  );
                  return (
                    <li key={i}>
                      {l.lien ? (
                        <Link href={l.lien} className="pressable flex min-h-14 items-center gap-3 px-4 py-3">
                          {contenu}
                        </Link>
                      ) : (
                        <div className="flex min-h-14 items-center gap-3 px-4 py-3">{contenu}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {data.liste.length >= 100 ? <p className="text-[14px] text-muted">Les 100 plus récents.</p> : null}
          </section>
        </>
      )}
    </>
  );
}
