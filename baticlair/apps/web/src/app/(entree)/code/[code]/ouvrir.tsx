"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { garderCodeFondateur } from "@/lib/code-fondateur";

/** Garde le code, puis : connecté → « Mon abonnement » ; sans compte → l'inscription. La fenêtre Pro fait le reste. */
export function OuvrirCode({ code }: { code: string }) {
  const router = useRouter();
  useEffect(() => {
    garderCodeFondateur(code);
    let fini = false;
    void api("/v1/abonnement").then(
      () => !fini && router.replace("/abonnement"),
      (e: unknown) => !fini && router.replace(e instanceof ApiError && e.status === 401 ? "/commencer" : "/abonnement"),
    );
    return () => {
      fini = true;
    };
  }, [code, router]);
  return (
    <p role="status" className="py-10 text-center text-[17px] font-semibold">
      Un instant…
    </p>
  );
}
