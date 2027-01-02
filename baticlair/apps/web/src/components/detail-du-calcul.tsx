"use client";

import { useState } from "react";
import type { PurchaseItem } from "@/lib/api";

type Poste = NonNullable<PurchaseItem["postes"]>[number];
export type DefautModifiable = { texte: string; cle: string; choix: readonly { label: string; value: string }[] };

const CHOIX = "pressable inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-ink active:border-accent active:bg-accent/10 disabled:opacity-60";

/**
 * D'OÙ VIENT CE CHIFFRE (Greg, 24 décembre 2026 : « chaque ligne calculée a son ⓘ ») : la formule en une ou deux lignes
 * (« Surface 55 m² × 10,3 au m² + 5 % de perte = 596 ardoises »), puis chaque valeur prise par défaut avec « Changer » : un
 * toucher recalcule la ligne. Le même détail sous « Voir le calcul » de la liste finale (14 décembre 2026) et sous le ⓘ de
 * « Mon chantier ». Une quantité réécrite par l'artisan le dit d'abord.
 */
export function DetailDuCalcul({
  label,
  postes,
  total,
  defauts,
  pending,
  onChoix,
  parLArtisan = false,
}: {
  label: string;
  postes: readonly Poste[];
  total: string;
  defauts: readonly DefautModifiable[];
  pending: boolean;
  onChoix: (cle: string, valeur: string) => Promise<void> | void;
  /** La quantité vient de l'artisan : le calcul de Mobiiz est dit pour mémoire. */
  parLArtisan?: boolean;
}) {
  const [change, setChange] = useState<string | null>(null);
  const termes = postes.filter((x) => !x.info).map((x) => (x.perte ? x.texte.replace(/^Perte\s+(.+)$/, "$1 de perte") : x.texte));
  const aide = postes.filter((x) => x.info).map((x) => x.texte);
  return (
    <div className="flex flex-col gap-1.5 pb-1 text-[13px] leading-snug text-muted">
      {parLArtisan ? <p className="font-semibold text-ink">Modifié à la main : c&apos;est ta quantité, elle part telle quelle.</p> : null}
      {termes.length > 0 ? (
        <p>
          {termes.join(" + ")}
          {parLArtisan ? null : (
            <>
              {" = "}
              <span className="font-semibold tabular-nums">{total}</span>
            </>
          )}
        </p>
      ) : parLArtisan ? null : (
        <p>Calculé d&apos;après ta fiche chantier.</p>
      )}
      {aide.map((t) => (
        <p key={t}>{t}</p>
      ))}
      {defauts.map((d) => (
        <div key={d.cle} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <p className="min-w-0 grow">{d.texte}</p>
            <button type="button" onClick={() => setChange(change === d.cle ? null : d.cle)} aria-label={`Changer : ${d.texte}`} className="inline-flex min-h-11 shrink-0 items-center px-1 font-semibold text-ink underline underline-offset-2">
              Changer
            </button>
          </div>
          {change === d.cle ? (
            <div className="flex flex-wrap gap-2">
              {d.choix.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setChange(null);
                    void onChoix(d.cle, c.value);
                  }}
                  aria-label={`${c.label} : ${label}`}
                  className={CHOIX}
                >
                  {c.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
