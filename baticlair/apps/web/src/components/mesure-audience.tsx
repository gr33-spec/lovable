"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Les pages publiques mesurées (le serveur range et vérifie ; ici, on n'envoie rien pour les autres). */
const MESUREES = /^\/(decouvrir|tarifs|couvreurs-cotes-d-armor|cgu|confidentialite|conditions-negoce|mentions-legales|e\/[a-z0-9-]+)?\/?$/;

/**
 * LA MESURE D'AUDIENCE MAISON (Greg, 18 décembre 2026) : une visite des pages publiques est signalée au serveur, qui ne
 * garde que le jour, la page, la provenance et le type d'appareil. Aucun cookie posé, rien gardé sur l'appareil, aucun
 * script tiers. Une page ouverte depuis Mon site (aperçu de l'artisan) ne compte pas.
 */
export function MesureAudience() {
  const chemin = usePathname();
  useEffect(() => {
    const ici = window.location.pathname;
    if (!MESUREES.test(ici) || new URLSearchParams(window.location.search).has("depuis")) return;
    const corps = JSON.stringify({ chemin: ici, provenance: document.referrer || undefined });
    void fetch("/v1/public/visite", { method: "POST", headers: { "content-type": "application/json" }, body: corps, keepalive: true, credentials: "same-origin" }).catch(() => undefined);
  }, [chemin]);
  return null;
}
