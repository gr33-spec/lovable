"use client";

import { useEffect } from "react";
import { garderInvitation } from "@/lib/invitation-gardee";

/** Le clic sur le lien d'invitation : le code est gardé 30 jours sur l'appareil (Greg, 29 novembre 2026). Rien ne s'affiche. */
export function GarderInvitation({ code }: { code: string }) {
  useEffect(() => {
    garderInvitation(code);
  }, [code]);
  return null;
}
