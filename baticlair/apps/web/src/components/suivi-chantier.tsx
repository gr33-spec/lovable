"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { ProgressTickContext } from "@/components/project-progress";
import { COMMENCER_LES_POINTS } from "@/lib/points-a-verifier";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

/** Ce que l'API rend (`GET /v1/projects/:id/suivi`). */
interface Suivi {
  etape: number;
  etapes: { nom: string; fait: boolean }[];
  phrase: string;
  aFaire: string | null;
  aVerifier?: number;
}

/**
 * LE SUIVI FAÇON COLIS (nouveau cap du 22 octobre 2026) : sur chaque chantier, « Liste prête → Prix demandés → Prix reçus
 * → Commandé », avec une phrase sur ce qui se passe et ce qu'il faut faire. Relu quand l'artisan revient sur l'écran, et
 * à chaque changement signalé par le chantier (liste arrivée, envoi…) : sans cela, il disait « Ta liste se prépare » au-dessus
 * d'une liste déjà là, jusqu'à 15 s (plan « finition », bloc 5, capture iPhone SE).
 */
export function SuiviChantier({ projectId }: { projectId: string }) {
  const fetchSuivi = useCallback((signal: AbortSignal) => api<Suivi>(`/v1/projects/${encodeURIComponent(projectId)}/suivi`, { signal }), [projectId]);
  const { data, setData, reload } = useResource(fetchSuivi);
  const router = useRouter();
  const [reglant, setReglant] = useState(false);
  const tick = useContext(ProgressTickContext);
  const premier = useRef(true);
  useEffect(() => {
    if (premier.current) {
      premier.current = false;
      return;
    }
    reload();
  }, [tick, reload]);
  useEffect(() => {
    const relire = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", relire);
    window.addEventListener("focus", relire);
    const t = setInterval(relire, 15_000);
    return () => {
      document.removeEventListener("visibilitychange", relire);
      window.removeEventListener("focus", relire);
      clearInterval(t);
    };
  }, [reload]);
  if (!data) return null;
  // PROPOSITION 01 (validée par Greg, 11 décembre 2026), téléphone : l'étape tient en une fine ligne de traits et
  // « Étape 1 sur 4 · Liste prête » ; les points à vérifier deviennent un bandeau avec « Commencer ». Avant : une grande carte
  // (ronds, noms, phrase) qui prenait tout le premier écran. L'ordinateur garde la carte, dans sa colonne de droite.
  const courante = data.etape >= 0 ? data.etapes[data.etape] : undefined;
  // ON VOIT LA LISTE (Greg, 25 décembre 2026, iPhone). RÈGLE CHANGÉE : avant, « Étape 1 sur 4 · Liste prête », ses traits et la
  // phrase au-dessus de la liste, sur téléphone → plus rien tant que la demande n'est pas partie, sauf les points à vérifier.
  const avantEnvoi = Boolean(data.etapes[0]?.fait) && !data.etapes[1]?.fait;
  const commencer = () => window.dispatchEvent(new CustomEvent(COMMENCER_LES_POINTS));
  const pointsTexte = data.aVerifier ? `${data.aVerifier} point${data.aVerifier > 1 ? "s" : ""} à vérifier` : null;
  return (
    <section aria-label="Suivi du chantier" className={`flex flex-col gap-2 ${avantEnvoi && !pointsTexte ? "max-lg:sr-only" : ""} lg:gap-3 lg:rounded-xl lg:bg-surface lg:p-4 lg:shadow-card`}>
      <ol aria-label="Étapes" className={`${avantEnvoi ? "max-lg:sr-only" : ""} grid gap-1 ${data.etapes.length === 5 ? "grid-cols-5" : "grid-cols-4"}`}>
        {data.etapes.map((e, i) => (
          <li key={e.nom} aria-current={i === data.etape ? "step" : undefined} className="flex flex-col items-center gap-1 text-center">
            <span aria-hidden="true" className={`h-1 w-full rounded-full lg:hidden ${e.fait || i === data.etape ? "bg-accent" : "bg-line"}`} />
            <span className="hidden w-full items-center lg:flex">
              <span className={`h-0.5 grow rounded-full ${i === 0 ? "opacity-0" : e.fait ? "bg-mark-ok" : "bg-line"}`} />
              <span className={`flex size-6 shrink-0 items-center justify-center rounded-full ${e.fait ? "bg-mark-ok text-white" : "border-2 border-line bg-surface"}`}>
                {e.fait ? <Check size={14} strokeWidth={3.5} aria-hidden="true" /> : null}
              </span>
              <span className={`h-0.5 grow rounded-full ${i === data.etapes.length - 1 ? "opacity-0" : data.etapes[i + 1]?.fait ? "bg-mark-ok" : "bg-line"}`} />
            </span>
            <span className={`sr-only lg:not-sr-only text-[12px] leading-tight ${i === data.etape ? "font-semibold text-ink" : "text-muted"}`}>{e.nom}</span>
          </li>
        ))}
      </ol>
      {courante && !avantEnvoi ? <p aria-hidden="true" className="text-[14px] leading-snug text-muted lg:hidden">{`Étape ${data.etape + 1} sur ${data.etapes.length} · ${courante.nom}`}</p> : null}
      <p className={`text-[16px] leading-snug font-semibold ${pointsTexte ? "max-lg:sr-only" : ""}`}>{data.phrase}</p>
      {data.aFaire ? <p className={`text-[14px] leading-snug text-muted ${pointsTexte ? "max-lg:sr-only" : ""}`}>{data.aFaire}</p> : null}
      {/* LE CHANTIER SE TERMINE (Greg, 26 décembre 2026, iPhone : « 2 devis reçus sur 2 », resté à l'étape 3 sur 4, sans
          rien pour avancer). Devis reçus : « Choisir chez qui commander » ouvre l'onglet Offres (« Commander » sur chaque devis) ;
          commandé par téléphone ou abandonné, « C'est réglé » termine le chantier d'un toucher (avant : 7 jours plus tard). */}
      {data.etape === 2 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            onClick={() => router.push(`/chantiers/${encodeURIComponent(projectId)}?onglet=offres`, { scroll: false })}
            className="pressable inline-flex min-h-11 items-center justify-center rounded-full border-2 border-ink px-5 text-[16px] font-extrabold text-ink"
          >
            Choisir chez qui commander
          </button>
          <button
            type="button"
            disabled={reglant}
            onClick={() => {
              setReglant(true);
              void api<Suivi>(`/v1/projects/${encodeURIComponent(projectId)}/suivi/regle`, { method: "POST" })
                .then((s) => setData(s))
                .catch(() => reload())
                .finally(() => setReglant(false));
            }}
            className="pressable inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline underline-offset-4"
          >
            {reglant ? "Un instant…" : "Déjà commandé ailleurs ou abandonné : c'est réglé"}
          </button>
        </div>
      ) : null}
      {pointsTexte ? (
        <div className="flex items-center gap-3 rounded-[20px] border-2 border-accent bg-surface py-1 pr-1 pl-4 lg:hidden">
          <p className="min-w-0 grow text-[16px] leading-snug font-extrabold">{pointsTexte}</p>
          <button type="button" onClick={commencer} className="pressable inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent">
            Commencer
          </button>
        </div>
      ) : null}
      {/* Greg, 8 décembre 2026 : « N points à vérifier », et « Commencer » mène au premier, puis au suivant. */}
      {data.aVerifier ? (
        <button
          type="button"
          onClick={commencer}
          className="pressable hidden min-h-11 items-center justify-center self-start rounded-full bg-accent px-5 text-[15px] font-extrabold text-on-accent lg:inline-flex"
        >
          Commencer
        </button>
      ) : null}
    </section>
  );
}
