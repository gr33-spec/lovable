"use client";

import { Clock3, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { chronoCloture } from "@baticlair/domain";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Vignette {
  id: string;
  type: "ouverture" | "ajout" | "depart" | "rappel" | "offre";
  titre: string;
  texte: string;
  href: string;
  action: "Ajouter" | "Voir";
  clotureLe: string | null;
}

/** Le petit chrono jusqu'à la clôture (« 4 j 6 h »), remis à jour chaque minute. */
function Chrono({ cloture }: { cloture: string }) {
  const [maintenant, setMaintenant] = useState<Date | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMaintenant(new Date());
    const t = window.setInterval(() => setMaintenant(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  if (!maintenant) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[13px] font-bold tabular-nums text-white/90">
      <Clock3 size={14} aria-hidden="true" />
      <span className="sr-only">Clôture dans </span>
      {chronoCloture(new Date(cloture), maintenant)}
    </span>
  );
}

/**
 * LA VIGNETTE DU GROUPÉ (Greg, 9 décembre 2026, maquette 1) : en haut de l'accueil et de l'onglet Groupés, l'alerte du jour
 * sur le noir Mobiiz, sa pastille jaune, le chrono jusqu'à la clôture et UN bouton (« Ajouter » ou « Voir »). Une seule à
 * la fois ; ✕ la ferme et elle ne revient pas pour la même alerte.
 */
export function VignetteGroupe() {
  const { data, setData } = useResource(useCallback((s: AbortSignal) => api<{ alerte: Vignette | null }>("/v1/ag/alerte", { signal: s }).catch(() => ({ alerte: null })), []));
  const v = data?.alerte;
  if (!v) return null;
  const fermer = () => {
    setData({ alerte: null });
    void api(`/v1/ag/alerte/${v.id}/fermer`, { method: "POST" }).catch(() => undefined);
  };
  return (
    <section aria-label="Alerte du groupé" data-type={v.type} className="relative flex flex-col gap-3 overflow-hidden rounded-[22px] bg-[#141414] p-4 pr-3 text-white shadow-[0_10px_30px_rgba(0,0,0,0.22)]">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="pastille-groupe mt-1.5 size-3 shrink-0 rounded-full bg-accent" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-[17px] leading-tight font-extrabold">{v.titre}</p>
          <p className="text-[15px] leading-snug text-white/80">{v.texte}</p>
        </div>
        <button type="button" onClick={fermer} aria-label="Fermer l'alerte" className="-mt-1.5 -mr-1 flex size-11 shrink-0 items-center justify-center rounded-full text-white/70">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center justify-between gap-3 pl-6">
        {v.clotureLe ? <Chrono cloture={v.clotureLe} /> : <span />}
        <Link href={v.href} onClick={fermer} className="pressable inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-[15px] font-extrabold text-[#141414]">
          {v.action}
        </Link>
      </div>
    </section>
  );
}
