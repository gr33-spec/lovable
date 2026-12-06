"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";

type Etat = { quoi: "en-cours" } | { quoi: "garde"; phrase: string } | { quoi: "inconnue" } | { quoi: "erreur"; motif: string };

export function Garder({ jeton }: { jeton: string }) {
  const [etat, setEtat] = useState<Etat>({ quoi: "en-cours" });
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    let fini = false;
    api<{ garde: boolean; phrase?: string }>("/v1/public/liste-attente/garder", { method: "POST", body: { jeton } }).then(
      (r) => !fini && setEtat(r.garde && r.phrase ? { quoi: "garde", phrase: r.phrase } : { quoi: "inconnue" }),
      (e: unknown) => !fini && setEtat({ quoi: "erreur", motif: messageErreur(e) }),
    );
    return () => {
      fini = true;
    };
  }, [jeton, essai]);

  const titre = { "en-cours": "Un instant…", garde: "C'est noté.", inconnue: "Cette inscription n'existe plus.", erreur: "Ce n'est pas encore noté." }[etat.quoi];
  return (
    <section className="flex flex-col gap-4" aria-labelledby="t-garder" aria-live="polite">
      <h1 id="t-garder" className="text-[30px] leading-tight font-extrabold tracking-tight">
        {titre}
      </h1>
      {etat.quoi === "garde" ? (
        <p className="flex items-start gap-3 text-[17px] leading-relaxed">
          <span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-ok text-white" aria-hidden="true">
            <Check size={14} strokeWidth={3} />
          </span>
          {etat.phrase.replace(/^C'est noté : /, "").replace(/^./, (c) => c.toUpperCase())}
        </p>
      ) : null}
      {etat.quoi === "inconnue" ? (
        <>
          <p className="text-[17px] leading-relaxed">Elle a été effacée, ou tu t&apos;es désinscrit. Tu peux te réinscrire en créant ton compte.</p>
          <Link href="/commencer" className="flex min-h-11 items-center self-start text-[16px] font-semibold underline underline-offset-4">
            Créer mon compte
          </Link>
        </>
      ) : null}
      {etat.quoi === "erreur" ? (
        <>
          <p className="text-[17px] leading-relaxed">{etat.motif} Réessaie dans un instant.</p>
          <Button className="self-start" onClick={() => (setEtat({ quoi: "en-cours" }), setEssai((n) => n + 1))}>
            Réessayer
          </Button>
        </>
      ) : null}
      <Link href="/" className="flex min-h-11 items-center self-start text-[16px] font-semibold underline underline-offset-4">
        Retour à l&apos;accueil de Mobiiz
      </Link>
    </section>
  );
}
