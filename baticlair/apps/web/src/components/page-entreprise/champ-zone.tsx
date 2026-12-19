"use client";

import { Check, MapPin, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { chercherDepartement, DEPARTEMENTS_DE_LA_ZONE, DEPARTEMENTS_EN_PREMIER, phraseZone, RAYON_ZONE_DEFAUT, RAYONS_ZONE_KM, type ZoneIntervention } from "@baticlair/domain/page-entreprise";
import { INPUT } from "@/components/ui";
import { api } from "@/lib/api";

type Commune = { nom: string; codePostal: string };

/**
 * LA ZONE D'INTERVENTION EN CHOIX SIMPLES (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, une case de texte libre). Deux
 * choix en boutons : « Autour de ma ville » (la ville du profil préremplie, la recherche de commune existante, un rayon de
 * 10 à 50 km, 30 par défaut) ou « Par départements » (les bretons en cases, puis « Autre département » avec recherche).
 * Pas de carte. Sous le choix, la phrase exacte que dira le site.
 */
export function ChampZone({ valeur, villeDuProfil, onChange }: { valeur: ZoneIntervention | null; villeDuProfil: string | null; onChange: (z: ZoneIntervention) => void }) {
  const id = useId();
  const ville = valeur?.mode === "ville" ? valeur : { mode: "ville" as const, ville: villeDuProfil ?? "", codePostal: null, rayonKm: RAYON_ZONE_DEFAUT };
  const departements = valeur?.mode === "departements" ? valeur.departements : [];
  const mode = valeur?.mode ?? "ville";
  const phrase = phraseZone(valeur)?.phrase ?? null;

  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-describedby={`${id}-phrase`}>
      <legend className="mb-2 text-[15px] font-bold">Zone d&apos;intervention</legend>
      <div role="radiogroup" aria-label="Zone d'intervention" className="grid grid-cols-2 gap-2">
        {(["ville", "departements"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => {
              if (m === mode) return;
              onChange(m === "ville" ? ville : { mode: "departements", departements: departements.length ? departements : [DEPARTEMENTS_EN_PREMIER[0]] });
            }}
            className={`pressable min-h-12 rounded-2xl border-2 px-3 text-[15px] font-bold ${mode === m ? "border-ink bg-ink text-surface" : "border-line text-ink"}`}
          >
            {m === "ville" ? "Autour de ma ville" : "Par départements"}
          </button>
        ))}
      </div>
      {mode === "ville" ? (
        <>
          <ChoixCommune id={`${id}-commune`} valeur={ville.ville} codePostal={ville.codePostal} onChoix={(c) => onChange({ ...ville, ville: c.nom, codePostal: c.codePostal })} />
          <div>
            <p id={`${id}-rayon`} className="mb-1.5 text-[14px] font-semibold">Rayon</p>
            <div role="radiogroup" aria-labelledby={`${id}-rayon`} className="grid grid-cols-5 gap-1.5">
              {RAYONS_ZONE_KM.map((km) => (
                <button key={km} type="button" role="radio" aria-checked={ville.rayonKm === km} aria-label={`${km} km`} onClick={() => ville.ville.trim() && onChange({ ...ville, rayonKm: km })} disabled={!ville.ville.trim()} className={`pressable min-h-11 rounded-xl border-2 text-[14px] font-bold disabled:opacity-50 ${ville.rayonKm === km ? "border-ink bg-ink text-surface" : "border-line text-ink"}`}>
                  {km} km
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <ChoixDepartements codes={departements} onChange={(d) => onChange({ mode: "departements", departements: d })} />
      )}
      <p id={`${id}-phrase`} className="flex items-start gap-2 rounded-2xl bg-[color-mix(in_srgb,var(--color-ink)_6%,transparent)] px-3 py-2.5 text-[14px]">
        <MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
        <span>{phrase ? <>Sur ton site : « {phrase} »</> : "Choisis ta commune pour que ton site dise où tu interviens."}</span>
      </p>
    </fieldset>
  );
}

/** La commune : la recherche de commune existante (`/v1/communes`), la saisie seule n'est jamais enregistrée. */
function ChoixCommune({ id, valeur, codePostal, onChoix }: { id: string; valeur: string; codePostal: string | null; onChoix: (c: { nom: string; codePostal: string | null }) => void }) {
  const [saisie, setSaisie] = useState<string | null>(null);
  const [resultat, setResultat] = useState<{ pour: string; items: Commune[] } | null>(null);
  const texte = saisie ?? valeur;
  const requete = saisie === null ? null : /^\d{5}$/.test(saisie.trim()) ? `codePostal=${saisie.trim()}` : /^[\p{L}\p{M} ’'-]{2,60}$/u.test(saisie.trim()) ? `nom=${encodeURIComponent(saisie.trim())}&complet=1` : null;
  useEffect(() => {
    if (!requete) return;
    const arret = new AbortController();
    const attente = window.setTimeout(async () => {
      const r = await api<{ items: Commune[] }>(`/v1/communes?${requete}`, { signal: arret.signal }).catch(() => null);
      if (!arret.signal.aborted) setResultat({ pour: requete, items: r?.items ?? [] });
    }, 230);
    return () => {
      window.clearTimeout(attente);
      arret.abort();
    };
  }, [requete]);
  const propositions = requete && resultat?.pour === requete ? resultat.items.slice(0, 6) : null;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[14px] font-semibold">Ta commune</label>
      <input id={id} value={texte} onChange={(e) => setSaisie(e.target.value)} onBlur={() => window.setTimeout(() => setSaisie(null), 200)} placeholder="Ploubazlanec" autoComplete="off" maxLength={80} className={INPUT} />
      {saisie === null && codePostal ? <p className="text-[13px] text-muted">{valeur} ({codePostal})</p> : null}
      {propositions?.length ? (
        <ul aria-label="Communes proposées" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {propositions.map((c) => (
            <li key={`${c.nom}-${c.codePostal}`}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChoix(c); setSaisie(null); }} className="min-h-11 w-full px-3 text-left text-[15px] font-semibold">
                {c.nom} ({c.codePostal})
              </button>
            </li>
          ))}
        </ul>
      ) : propositions && saisie?.trim() ? (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <span>Aucune commune trouvée.</span>
          {/^[\p{L}\p{M} ’'-]{2,60}$/u.test(saisie.trim()) ? (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChoix({ nom: saisie.trim(), codePostal: null }); setSaisie(null); }} className="min-h-11 font-bold text-ink underline">
              Garder « {saisie.trim()} »
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ChoixDepartements({ codes, onChange }: { codes: string[]; onChange: (codes: string[]) => void }) {
  const [recherche, setRecherche] = useState("");
  const nom = (c: string) => DEPARTEMENTS_DE_LA_ZONE.find((d) => d.code === c)?.nom ?? c;
  const basculer = (c: string) => {
    const suivants = codes.includes(c) ? codes.filter((x) => x !== c) : [...codes, c];
    if (suivants.length) onChange(suivants);
  };
  const autres = codes.filter((c) => !(DEPARTEMENTS_EN_PREMIER as readonly string[]).includes(c));
  const trouves = chercherDepartement(recherche).filter((d) => !codes.includes(d.code));
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        {DEPARTEMENTS_EN_PREMIER.map((c) => {
          const coche = codes.includes(c);
          return (
            <button key={c} type="button" role="checkbox" aria-checked={coche} onClick={() => basculer(c)} className={`pressable flex min-h-12 items-center gap-2 rounded-2xl border-2 px-3 text-left text-[14px] font-bold ${coche ? "border-ink" : "border-line"}`}>
              <span aria-hidden="true" className={`grid size-5 shrink-0 place-items-center rounded-md border-2 ${coche ? "border-ink bg-ink text-surface" : "border-line"}`}>{coche ? <Check size={14} strokeWidth={3} /> : null}</span>
              <span className="min-w-0">{nom(c)} <span className="font-semibold text-muted">({c})</span></span>
            </button>
          );
        })}
      </div>
      {autres.length ? (
        <ul aria-label="Autres départements choisis" className="flex flex-wrap gap-1.5">
          {autres.map((c) => (
            <li key={c}>
              <button type="button" onClick={() => basculer(c)} aria-label={`Retirer ${nom(c)}`} className="pressable inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-ink px-3 text-[14px] font-bold">
                {nom(c)} ({c}) <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="grid gap-1.5">
        <span className="text-[14px] font-semibold">Autre département</span>
        <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom ou numéro" autoComplete="off" maxLength={40} className={INPUT} />
      </label>
      {recherche.trim() ? (
        trouves.length ? (
          <ul aria-label="Départements trouvés" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {trouves.map((d) => (
              <li key={d.code}>
                <button type="button" onClick={() => { onChange([...codes, d.code]); setRecherche(""); }} className="min-h-11 w-full px-3 text-left text-[15px] font-semibold">
                  {d.nom} ({d.code})
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-muted">Aucun département trouvé.</p>
        )
      ) : null}
    </div>
  );
}
