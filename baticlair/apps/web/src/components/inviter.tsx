"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { NOM_APP } from "@/lib/nom";

/**
 * « INVITER UN COLLÈGUE » (Greg, 22 octobre : « L'union fait la force : fais venir tes collègues »). Le même bloc sur la
 * page publique, sur l'accueil après l'inscription et sur l'écran Regroupement : WhatsApp, SMS et copier le lien, avec
 * le message prérempli. Rien ne part tout seul : chaque bouton ouvre l'appli du téléphone, l'artisan choisit à qui.
 */
export const messageInvitation = (lien: string) =>
  `Je me suis inscrit sur ${NOM_APP}, on regroupe nos commandes de matériaux pour payer moins cher. Plus on est nombreux, plus on négocie. Rejoins-nous : ${lien}`;

/**
 * Le lien à partager : l'adresse du site lue dans le navigateur ; côté serveur, celle de la requête quand la page la donne
 * (`origine`). Avant (26 octobre 2026), le serveur écrivait « Rejoins-nous : / » dans la page.
 */
export function useLienInvitation(origine?: string): string {
  return useSyncExternalStore(
    () => () => undefined,
    () => `${window.location.origin}/`,
    () => (origine ? `${origine}/` : ""),
  );
}

/**
 * Le compteur de la page publique : « X couvreurs déjà inscrits dans les Côtes-d'Armor », le vrai chiffre de la base
 * (`GET /v1/public/compteur`), rien sous 10 (l'API rend alors `null`). `surAccent` : posé sur le bloc jaune de la landing.
 */
export function CompteurInscrits({ surAccent = false }: { surAccent?: boolean }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    let vivant = true;
    fetch("/v1/public/compteur", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { artisans: number | null } | null) => {
        if (vivant && b && typeof b.artisans === "number") setN(b.artisans);
      })
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, []);
  if (n === null) return null;
  return (
    <p role="status" aria-label={`${n} artisans déjà inscrits dans les Côtes-d'Armor`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="font-display text-[88px] leading-none font-extrabold tracking-[-0.04em] text-ink tabular-nums sm:text-[128px]">{n.toLocaleString("fr-FR")}</span>
      <span className={`text-[18px] font-semibold ${surAccent ? "text-ink/70" : "text-muted"}`}>artisans déjà inscrits dans les Côtes-d&apos;Armor</span>
    </p>
  );
}
