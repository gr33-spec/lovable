"use client";

import { useEffect, useState } from "react";

/**
 * FAIRE COMPRENDRE QU'ON PEUT GLISSER (Greg, 9 décembre 2026), au choix du modèle (parcours en 9 étapes et rubrique
 * « Modèles ») :
 * - AUCUNE flèche sur l'aperçu (Greg, 24 décembre 2026 : sur iPhone, elles recouvraient le texte du site) : les flèches
 *   « Modèle précédent / suivant » sont dans la barre noire du bas (`BarreModeles`) sur téléphone, dans le panneau de
 *   droite sur ordinateur ; le doigt glisse toujours l'aperçu ;
 * - un petit bout du modèle précédent et du suivant dépasse de chaque côté, atténué ;
 * - à la toute première ouverture seulement : l'aperçu glisse un peu vers la gauche puis revient, avec « Glisse pour voir
 *   les autres modèles », qui disparaît au premier changement de modèle ou au bout de 3 secondes ; mémorisé sur l'appareil.
 * Sous « réduire les animations » : aucun mouvement, la phrase reste.
 */
const CLE_INVITE = "mobiiz-modeles-glisse-vu";

export function ApercuGlissable({
  actif,
  index,
  total,
  voisin,
  variante = "plein",
  children,
}: {
  /**
   * « appareil » (Greg, 11 décembre 2026 : « bizarre visuellement » sur téléphone) : l'aperçu est un petit téléphone au
   * centre ; les modèles voisins sont d'autres téléphones, plus petits et atténués, rangés derrière lui de chaque côté (un
   * carrousel). Avant : deux bandes grises DANS le cadre. « plein » : l'aperçu prend toute la place (rubrique Modèles, ordinateur).
   */
  variante?: "plein" | "appareil";
  /** Le choix du modèle est en cours (sinon : l'aperçu tel quel). */
  actif: boolean;
  index: number;
  total: number;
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
  if (variante === "appareil") {
    return (
      <div className="relative flex h-full w-full items-center justify-center">
        {index > 0 ? (
          <div aria-hidden="true" inert className="apercu-voisin-appareil apercu-voisin-gauche">
            {voisin(-1)}
          </div>
        ) : null}
        {index < total - 1 ? (
          <div aria-hidden="true" inert className="apercu-voisin-appareil apercu-voisin-droite">
            {voisin(1)}
          </div>
        ) : null}
        <div className={`relative z-10 h-full ${invite ? "apercu-invite" : ""}`}>{children}</div>
        {invite ? (
          <p role="status" className="apercu-invite-texte pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-full px-4 py-2 text-[14px] font-bold whitespace-nowrap text-white">
            Glisse pour voir les autres modèles
          </p>
        ) : null}
      </div>
    );
  }
  const precedent = index > 0;
  const suivant = index < total - 1;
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
      {invite ? (
        <p role="status" className="apercu-invite-texte pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-2 text-[14px] font-bold whitespace-nowrap text-white">
          Glisse pour voir les autres modèles
        </p>
      ) : null}
    </div>
  );
}
