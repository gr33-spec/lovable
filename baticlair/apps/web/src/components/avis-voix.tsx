"use client";

import { useEffect, useState } from "react";
import { AVIS_REPLI, EVENEMENT_REPLI } from "@/lib/voix-realtime";

/**
 * LE REPLI SE DIT (Greg, 26 décembre 2026) : quand la conversation à voix haute ne peut vraiment pas s'ouvrir, l'artisan lit
 * « Conversation vocale indisponible, je passe en dictée. », une seule fois par visite. Avant : la dictée partait sans un mot.
 */
export function AvisVoix() {
  const [visible, setVisible] = useState<string | null>(null);
  useEffect(() => {
    let t: number | undefined;
    const montrer = (e: Event) => {
      setVisible((e as CustomEvent<string>).detail || AVIS_REPLI);
      window.clearTimeout(t);
      t = window.setTimeout(() => setVisible(null), 7000);
    };
    window.addEventListener(EVENEMENT_REPLI, montrer);
    return () => {
      window.removeEventListener(EVENEMENT_REPLI, montrer);
      window.clearTimeout(t);
    };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[max(env(safe-area-inset-top),12px)] z-[90] flex justify-center px-4">
      {visible ? <p className="max-w-md rounded-2xl border border-[#FED206] bg-[#111111] px-4 py-3 text-center text-[15px] font-semibold text-white shadow-lg">{visible}</p> : null}
    </div>
  );
}
