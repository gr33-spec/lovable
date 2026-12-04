"use client";

import { useEffect, useState } from "react";
import { INPUT } from "@/components/ui";
import { api } from "@/lib/api";

type Commune = { nom: string; codePostal: string };
const libelle = (c: Commune) => `${c.nom} (${c.codePostal})`;

export function AgLieuPrive({ id, valeur, onChange, retrait }: { id: string; valeur: string; onChange: (v: string) => void; retrait: boolean }) {
  const [choisi, setChoisi] = useState("");
  const [resultat, setResultat] = useState<{ saisie: string; items: Commune[] } | null>(null);
  const saisie = valeur.trim();
  // Une adresse avec un numéro de rue reste locale. L'annuaire ne reçoit qu'un code ou un nom de commune.
  const requete = /^\d{5}$/.test(saisie) ? `codePostal=${saisie}` :
    /^[\p{L}\p{M} ’'-]{2,60}$/u.test(saisie) && !/^(?:rue|avenue|boulevard|route|chemin|impasse|allée|place|quai)\s/i.test(saisie) ? `nom=${encodeURIComponent(saisie)}&complet=1` : null;
  useEffect(() => {
    if (!requete || saisie === choisi) return;
    const arret = new AbortController();
    const attente = window.setTimeout(async () => {
      const reponse = await api<{ items: Commune[] }>(`/v1/communes?${requete}`, { signal: arret.signal }).catch(() => null);
      if (!arret.signal.aborted) setResultat({ saisie, items: reponse?.items ?? [] });
    }, 230);
    return () => { window.clearTimeout(attente); arret.abort(); };
  }, [choisi, requete, saisie]);
  const suggestions = saisie !== choisi && resultat?.saisie === saisie ? resultat.items : null;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[14px] font-semibold">{retrait ? "Lieu de retrait (privé)" : "Lieu de livraison (privé)"}</label>
      <input id={id} value={valeur} maxLength={300} onChange={(e) => { setChoisi(""); onChange(e.target.value); }} placeholder="Commune, code postal ou adresse" aria-describedby={`${id}-aide`} autoComplete="off" className={INPUT} />
      {suggestions?.length ? (
        <ul aria-label="Communes proposées" className="max-h-56 overflow-y-auto divide-y divide-line rounded-xl border border-line bg-surface">
          {suggestions.map((c) => (
            <li key={libelle(c)}>
              <button type="button" className="min-h-11 w-full px-3 text-left text-[15px] font-semibold" onClick={() => { setChoisi(libelle(c)); onChange(libelle(c)); }}>
                {libelle(c)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p id={`${id}-aide`} className="text-[13px] text-muted">
        {suggestions?.length === 0 ? "Aucune commune proposée. Tu peux conserver ta saisie." : "Choisis une commune ou garde ton adresse saisie."}
      </p>
    </div>
  );
}
