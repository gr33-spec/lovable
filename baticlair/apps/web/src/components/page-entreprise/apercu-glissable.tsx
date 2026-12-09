"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * FAIRE COMPRENDRE QU'ON PEUT GLISSER (Greg, 9 décembre 2026), au choix du modèle (parcours en 8 étapes et rubrique
 * « Modèles ») :
 * - deux flèches rondes en verre dépoli, de chaque côté de l'aperçu (modèle précédent / suivant), masquées au premier et
 *   au dernier modèle ; indispensables sur ordinateur ;
 * - un petit bout du modèle précédent et du suivant dépasse de chaque côté, atténué ;
 * - à la toute première ouverture seulement : l'aperçu glisse un peu vers la gauche puis revient, avec « Glisse pour voir
 *   les autres modèles », qui disparaît au premier changement de modèle ou au bout de 3 secondes ; mémorisé sur l'appareil.
 * Sous « réduire les animations » : aucun mouvement, les flèches et la phrase restent.
 */
const CLE_INVITE = "mobiiz-modeles-glisse-vu";

export function ApercuGlissable({
  actif,
  index,
  total,
  onPas,
  voisin,
  children,
}: {
  /** Le choix du modèle est en cours (sinon : l'aperçu tel quel). */
  actif: boolean;
  index: number;
  total: number;
  onPas: (pas: 1 | -1) => void;
  /** Le modèle voisin (−1 : précédent, 1 : suivant), dessiné comme l'aperçu ; seul son bord se voit. */
  voisin: (pas: 1 | -1) => React.ReactNode;
  children: React.ReactNode;
}) {
  const [invite, setInvite] = useState(false);
  const [depart] = useState(index);
  useEffect(() => {
    if (!actif) return;
    let vu = true;
    try {
      vu = localStorage.getItem(CLE_INVITE) === "1";
      if (!vu) localStorage.setItem(CLE_INVITE, "1");
    } catch {
      vu = true;
    }
    if (vu) return;
    const montrer = setTimeout(() => setInvite(true), 0);
    const cacher = setTimeout(() => setInvite(false), 3000);
    return () => {
      clearTimeout(montrer);
      clearTimeout(cacher);
    };
  }, [actif]);
  // Le premier changement de modèle (doigt, flèche ou clavier) referme l'invitation.
  if (invite && index !== depart) setInvite(false);

  if (!actif) return <>{children}</>;
  const precedent = index > 0;
  const suivant = index < total - 1;
  const fleche = "apercu-fleche pressable absolute top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full border border-white/25 text-white";
  return (
    <div className="relative h-full w-full">
      {precedent ? (
        <div aria-hidden="true" inert className="apercu-voisin apercu-voisin-gauche">
          {voisin(-1)}
        </div>
      ) : null}
      {suivant ? (
        <div aria-hidden="true" inert className="apercu-voisin apercu-voisin-droite">
          {voisin(1)}
        </div>
      ) : null}
      <div className={`apercu-centre h-full ${invite ? "apercu-invite" : ""}`}>{children}</div>
      {precedent ? (
        <button type="button" aria-label="Modèle précédent" onClick={() => onPas(-1)} className={`${fleche} left-2`}>
          <ChevronLeft size={22} strokeWidth={1.6} aria-hidden="true" />
        </button>
      ) : null}
      {suivant ? (
        <button type="button" aria-label="Modèle suivant" onClick={() => onPas(1)} className={`${fleche} right-2`}>
          <ChevronRight size={22} strokeWidth={1.6} aria-hidden="true" />
        </button>
      ) : null}
      {invite ? (
        <p role="status" className="apercu-invite-texte pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-2 text-[14px] font-bold whitespace-nowrap text-white">
          Glisse pour voir les autres modèles
        </p>
      ) : null}
    </div>
  );
}
