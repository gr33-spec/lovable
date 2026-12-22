"use client";

import { useEffect, useState } from "react";

/**
 * MOBIIZ, TOUJOURS LÀ (Greg, 22 décembre 2026 : « que Mobiiz soit toujours présent, comme un bouton flottant, et qu'on
 * comprenne bien qu'il est possible de discuter pour ajouter des choses, enlever ou modifier »). RÈGLE CHANGÉE : avant, trois
 * entrées éparpillées (« Discuter » et « Parler à Mobiiz » en haut de la liste, « Mobiiz » dans la barre d'envoi) → UN bouton
 * noir posé au-dessus de la barre d'envoi, avec la boule jaune : « Mobiiz · Ajoute, retire, modifie ». Un toucher ouvre
 * « Parler à Mobiiz », déjà à l'écoute, avec « Écrire » et « Mode mains libres » (la conversation à voix haute) ; revue UX du
 * même jour : plus de feuille de choix entre les trois. Tout passe par le même chemin : la fiche du chantier, puis le moteur
 * recalcule la liste.
 */
export function BoutonMobiiz({ onClick, className = "", replie = false }: { onClick: () => void; className?: string; /** Replié en rond dès que la page défile (la liste reste lisible sous lui). */ replie?: boolean }) {
  const [rond, setRond] = useState(false);
  useEffect(() => {
    if (!replie) return;
    // Revue UX du 22 décembre 2026 : déplié, il couvrait la colonne des quantités pendant le défilement. Il se présente en entier,
    // puis se replie en rond dès qu'on fait défiler ; revenu tout en haut, il se déplie.
    const suivre = () => setRond(window.scrollY > 24);
    suivre();
    window.addEventListener("scroll", suivre, { passive: true });
    return () => window.removeEventListener("scroll", suivre);
  }, [replie]);
  return (
    <button
      type="button"
      aria-label="Modifier avec Mobiiz"
      onClick={onClick}
      className={`pressable flex min-h-14 items-center gap-2.5 rounded-full bg-[#111111] text-left text-white shadow-[0_10px_30px_-8px_rgba(17,17,17,0.55)] ring-2 ring-[#FED206] ${rond ? "size-14 justify-center p-0" : "py-1.5 pr-4 pl-1.5"} ${className}`}
    >
      <span aria-hidden="true" className={`orbe-mini shrink-0 rounded-full ${rond ? "size-11" : "size-10"}`} style={{ background: "radial-gradient(circle at 35% 30%, #fffbe0, #fed206 45%, #e0a800)" }} />
      {rond ? null : (
        <span className="flex flex-col leading-tight">
          <span className="text-[16px] font-extrabold">Mobiiz</span>
          <span className="text-[13px] font-semibold text-white/85">Ajoute, retire, modifie</span>
        </span>
      )}
    </button>
  );
}
