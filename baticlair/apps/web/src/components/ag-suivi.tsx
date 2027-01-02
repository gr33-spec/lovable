"use client";

// ACHATS GROUPÉS : l'heure qui avance (le compte à rebours) et « Comment ça marche » en 4 étapes (page d'aide du Profil).
// Le suivi façon colis, l'état de chaque négoce et « Pas assez d'artisans » ont quitté l'écran le 27 décembre 2026 (version
// finale : la carte du groupé et ses trois étapes les remplacent).
import { useEffect, useState } from "react";
import { EyeOff, PackageCheck, Send, ShoppingCart } from "lucide-react";
import { etapesExplication } from "@baticlair/domain";

/** L'heure qui avance (toutes les 30 secondes) : le compte à rebours bouge tout seul. */
export function useMaintenant(): Date {
  const [m, setM] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setM(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return m;
}

const ICONES = [ShoppingCart, EyeOff, Send, PackageCheck];

/** Les 4 étapes, une phrase chacune (le même texte partout : plein écran, ⓘ, aide). */
export function EtapesCommentCaMarche({ minimum, delaiJoursOuvres }: { minimum: number; delaiJoursOuvres: number }) {
  return (
    <ol className="flex flex-col gap-4">
      {etapesExplication({ minimum, delaiJoursOuvres }).map((e, i) => {
        const Icone = ICONES[i]!;
        return (
          <li key={e.titre} className="flex gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent" aria-hidden="true">
              <Icone size={22} />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-[16px] font-extrabold">
                {i + 1}. {e.titre}
              </span>
              <span className="text-[14.5px] leading-snug text-muted">{e.phrase}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
