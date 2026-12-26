"use client";

import { useEffect, useState } from "react";
import { PHRASE_ANALYSES_80, SEUIL_BARRE_ANALYSES, phraseAnalysesDuMois } from "@baticlair/domain";
import { api } from "@/lib/api";

type Analyses = { pourcent: number; renouvellement: string; atteint: boolean } | null;

/** La part des analyses IA du mois déjà utilisée (`GET /v1/analyses-du-mois`) ; null sans plafond ou sans réponse. */
function useAnalysesDuMois(): Analyses {
  const [a, setA] = useState<Analyses>(null);
  useEffect(() => {
    let vivant = true;
    void api<{ analyses: Analyses }>("/v1/analyses-du-mois")
      .then((r) => vivant && setA(r.analyses))
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, []);
  return a;
}

/**
 * LE PLAFOND VISIBLE (Greg, 13 décembre 2026, comme chez Claude ; RÈGLE CHANGÉE, avant : plafond caché, dit seulement
 * atteint). `abonnement` : la barre toujours visible de « Mon abonnement » ; `quantitatif` : rien sous 80 %, puis une petite
 * barre discrète en haut de la liste.
 */
export function BarreAnalyses({ ou, couleurs }: { ou: "abonnement" | "quantitatif"; couleurs?: { texte: string; fond: string; plein: string } }) {
  const a = useAnalysesDuMois();
  if (!a) return null;
  if (ou === "quantitatif" && a.pourcent < SEUIL_BARRE_ANALYSES) return null;
  const texte = ou === "abonnement" ? phraseAnalysesDuMois(a.pourcent, new Date(a.renouvellement)) : a.atteint ? "Tu as utilisé toutes tes analyses IA du mois" : PHRASE_ANALYSES_80;
  const c = couleurs ?? { texte: "var(--color-muted)", fond: "var(--color-line)", plein: "#FED206" };
  return (
    <div data-testid={`barre-analyses-${ou}`} className="flex flex-col gap-1.5">
      <p className="text-[14px] font-semibold" style={{ color: c.texte }}>
        {texte}
      </p>
      <div role="progressbar" aria-label="Analyses IA du mois" aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.pourcent} className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: c.fond }}>
        <div className="h-full rounded-full" style={{ width: `${a.pourcent}%`, background: c.plein }} />
      </div>
    </div>
  );
}
