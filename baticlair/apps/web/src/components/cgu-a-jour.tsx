"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { figerLaPage } from "@/lib/figer-page";
import { RESUME_CGU, VERSION_CGU, cguAJour } from "@/lib/legal";
import { useResource } from "@/lib/use-resource";

/**
 * « NOS CONDITIONS ONT CHANGÉ » (Greg, 19 décembre 2026, paquet 2 de l'audit). RÈGLE CHANGÉE : avant, un bandeau en haut
 * de chaque écran (case à cocher + « Accepter ») → un écran plein, avant tout le reste : la version et sa date, le
 * résumé en trois lignes (`RESUME_CGU`), « Lire les conditions » et « J'accepte ». L'acceptation est horodatée par l'API
 * (`POST /v1/me/cgu`). Sans « J'accepte », l'application reste sur cet écran ; « Se déconnecter » reste possible.
 *
 * Il ne s'ouvre que pour un compte qui a accepté une version plus ANCIENNE : chaque vrai compte accepte les CGU à son
 * inscription (`/commencer`, `/inscription`) ; un compte créé sans elles (tests, clés partenaires) n'a pas de version
 * qui « change ».
 */
export function CguAJour() {
  const router = useRouter();
  const fetchEtat = useCallback((signal: AbortSignal) => api<{ accepteLe: string | null; version: string | null }>("/v1/me/cgu", { signal }), []);
  const { data, reload } = useResource(fetchEtat);
  const [pending, setPending] = useState(false);
  const ouvert = !!data?.version && !cguAJour(data.version);
  useEffect(() => (ouvert ? figerLaPage() : undefined), [ouvert]);
  if (!ouvert) return null;
  async function accepter() {
    setPending(true);
    try {
      await api("/v1/me/cgu", { method: "POST", body: { version: VERSION_CGU } });
      reload();
    } finally {
      setPending(false);
    }
  }
  async function seDeconnecter() {
    try {
      await api("/v1/auth/sign-out", { method: "POST", body: {} });
    } finally {
      router.replace("/connexion");
    }
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cgu-titre" className="fixed inset-x-0 top-0 z-[90] flex h-[100dvh] flex-col overflow-y-auto bg-ground text-ink">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-6 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="flex flex-col gap-2">
          <h1 id="cgu-titre" className="font-display text-[28px] leading-tight font-extrabold">
            Nos conditions ont changé
          </h1>
          <p className="text-[15px] text-muted">{`Version du ${VERSION_CGU.split("-").reverse().join("/")}.`}</p>
        </div>
        <ol className="flex flex-col gap-3">
          {RESUME_CGU.map((ligne, i) => (
            <li key={ligne} className="flex gap-3 text-[16px] leading-snug">
              <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[14px] font-extrabold text-on-accent">
                {i + 1}
              </span>
              <span>{ligne}</span>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-3">
          <Link href="/cgu" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-[16px] font-bold">
            Lire les conditions
          </Link>
          <Button className="min-h-12 w-full" pending={pending} onClick={accepter}>
            J&apos;accepte
          </Button>
        </div>
        <button type="button" onClick={seDeconnecter} className="min-h-11 self-center text-[14px] font-semibold text-muted underline">
          Se déconnecter
        </button>
      </div>
    </div>
  );
}
