"use client";

import { CARTE } from "@/components/ag-v1-commun";
import { INPUT } from "@/components/ui";
import type { ProduitV1 } from "@/lib/ag-v1";

/** Le choix exact du produit : chaque caractéristique indispensable, et seulement elles. */
export function ChoixCaracteristiques({ produit, attributs, onChange }: { produit: ProduitV1; attributs: Record<string, string>; onChange: (a: Record<string, string>) => void }) {
  return (
    <div className={`${CARTE} flex flex-col`}>
      {produit.caracteristiques.map((c) => {
        const id = `ag-${c.attribut}`;
        // Lot D (Greg, 15 novembre 2026) : une caractéristique recommandée ne bloque rien ; sans réponse, « À préciser ».
        const recommandee = c.importance === "recommandee";
        const manque = !recommandee && !attributs[c.attribut];
        return (
          <div key={c.attribut} className="flex flex-col gap-1 border-b border-line px-4 py-3 last:border-b-0">
            <label htmlFor={id} className="text-[14px] font-semibold text-muted">
              {c.libelle}
              {recommandee ? <span className="font-normal"> · facultatif</span> : null}
            </label>
            <select id={id} value={attributs[c.attribut] ?? (recommandee ? "apreciser" : "")} onChange={(e) => onChange({ ...attributs, [c.attribut]: e.target.value })} className={`${INPUT} ${manque ? "border-[#F59E0B]" : ""}`}>
              {recommandee ? null : <option value="">À préciser</option>}
              {c.options.map((o) => (
                <option key={o.valeur} value={o.valeur}>
                  {o.libelle}
                </option>
              ))}
              {attributs[c.attribut] && !c.options.some((o) => o.valeur === attributs[c.attribut]) ? <option value={attributs[c.attribut]}>{attributs[c.attribut]}</option> : null}
            </select>
            {manque ? <p className="flex items-start gap-2 text-[14px] font-semibold text-muted"><span aria-hidden="true" className="mt-[7px] size-2 shrink-0 rounded-full bg-[#F59E0B]" />{c.libelle.charAt(0).toUpperCase() + c.libelle.slice(1).toLowerCase()} à préciser pour rejoindre un achat groupé.</p> : null}
          </div>
        );
      })}
    </div>
  );
}
