"use client";

import { useEffect, useState } from "react";
import { INPUT } from "@/components/ui";
import { api } from "@/lib/api";

type Commune = { nom: string; codePostal: string };

/** Le code postal d'un lieu (« Paimpol (22500) », « 22500 ») ; null sans code. */
export const codePostalDuLieu = (lieu: string | null | undefined): string | null => /(?:^|\D)(\d{5})(?!\d)/.exec(lieu ?? "")?.[1] ?? null;
const communeDuLieu = (lieu: string) => /^(.+?) \(\d{5}\)$/.exec(lieu.trim())?.[1] ?? null;

/**
 * LE CODE POSTAL DU CHANTIER (Greg, 12 décembre 2026, retour terrain sur iPhone). RÈGLE CHANGÉE : avant, « Livré sur
 * chantier / Retrait au dépôt » puis un lieu libre ; l'artisan ne sait pas encore quel négoce sera retenu → toujours une
 * livraison, et un seul champ : le code postal, au clavier numérique, prérempli quand on le connaît. La commune trouvée
 * s'affiche (« 22500 – Paimpol ») ; plusieurs communes pour un code : un toucher pour choisir. Le lieu gardé est
 * « Paimpol (22500) », ou « 22500 » si l'annuaire ne répond pas.
 */
export function AgCodePostal({ id, valeur, onChange }: { id: string; valeur: string; onChange: (lieu: string) => void }) {
  // Ce que l'artisan tape ; tant qu'il n'a rien tapé, le code postal du lieu prérempli.
  const [tape, setSaisie] = useState<string | null>(null);
  const saisie = tape ?? codePostalDuLieu(valeur) ?? "";
  const [communes, setCommunes] = useState<{ cp: string; items: Commune[] } | null>(null);
  const commune = communeDuLieu(valeur);

  useEffect(() => {
    if (!/^\d{5}$/.test(saisie) || communes?.cp === saisie) return;
    const arret = new AbortController();
    api<{ items: Commune[] }>(`/v1/communes?codePostal=${saisie}`, { signal: arret.signal })
      .then((r) => {
        if (arret.signal.aborted) return;
        setCommunes({ cp: saisie, items: r.items });
        // La commune déjà dite reste ; sinon la première de l'annuaire.
        const deja = r.items.find((c) => c.nom === commune);
        const choisie = deja ?? r.items[0];
        onChange(choisie ? `${choisie.nom} (${saisie})` : saisie);
      })
      .catch(() => {
        if (!arret.signal.aborted) onChange(saisie);
      });
    return () => arret.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saisie]);

  const items = communes?.cp === saisie ? communes.items : [];
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[15px] font-bold">
        Code postal du chantier
      </label>
      <div className="flex items-center gap-3">
        <input
          id={id}
          value={saisie}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={5}
          autoComplete="postal-code"
          enterKeyHint="done"
          aria-describedby={`${id}-aide`}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 5);
            setSaisie(v);
            if (v.length < 5) onChange(v);
          }}
          className={`${INPUT} w-32 text-[18px] font-bold tabular-nums`}
        />
        {/^\d{5}$/.test(saisie) && commune ? (
          <span className="min-w-0 text-[16px] font-semibold break-words">
            {saisie} – {commune}
          </span>
        ) : null}
      </div>
      {items.length > 1 ? (
        <div role="radiogroup" aria-label="Commune du chantier" className="flex flex-wrap gap-2 pt-1">
          {items.map((c) => (
            <button
              key={c.nom}
              type="button"
              role="radio"
              aria-checked={c.nom === commune}
              onClick={() => onChange(`${c.nom} (${saisie})`)}
              className={`min-h-11 rounded-full border px-3 text-[14px] font-semibold ${c.nom === commune ? "border-ink bg-ink text-surface" : "border-line bg-surface"}`}
            >
              {c.nom}
            </button>
          ))}
        </div>
      ) : null}
      <p id={`${id}-aide`} className="text-[13px] text-muted">
        Sert au négoce pour chiffrer la livraison. Il reste privé.
      </p>
    </div>
  );
}
