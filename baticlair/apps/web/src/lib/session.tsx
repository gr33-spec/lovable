"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, getActiveCompanyId, setActiveCompanyId, type Health, type Me } from "./api";

interface SessionValue {
  me: Me;
  company: Me["companies"][number] | null;
  features: Health["features"];
  refresh: () => void;
  chooseCompany: (id: string) => void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession hors de <SessionGate>");
  return value;
}

/**
 * Charge l'utilisateur connecté. Sans session : renvoie vers la connexion
 * en mémorisant la page demandée (on y revient après). Sans entreprise :
 * renvoie vers l'accueil de bienvenue, sauf si l'on y est déjà.
 */
export function SessionGate({ children, requireCompany = true }: { children: React.ReactNode; requireCompany?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [features, setFeatures] = useState<Health["features"]>({ email: false, ai: false });
  const [failure, setFailure] = useState<ApiError | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([api<Me>("/v1/me"), api<Health>("/v1/health")]).then(
      ([meResult, health]) => {
        if (!active) return;
        setMe(meResult);
        setFeatures(health.features);
        setFailure(null);
      },
      (error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.code === "unauthenticated") {
          const back = window.location.pathname + window.location.search;
          router.replace(`/connexion?retour=${encodeURIComponent(back)}`);
          return;
        }
        setFailure(error instanceof ApiError ? error : new ApiError("internal_error", 500));
      },
    );
    return () => {
      active = false;
    };
  }, [router, attempt]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  const company = useMemo(() => {
    if (!me || me.companies.length === 0) return null;
    const stored = getActiveCompanyId();
    const choisie = me.companies.find((c) => c.id === stored) ?? me.companies[0] ?? null;
    // Une entreprise mémorisée qui n'est pas à ce compte (un autre compte s'est connecté sur l'appareil) est remplacée
    // AVANT les premiers appels des écrans (ils partent avant les effets de la session) : sinon chaque appel portait
    // l'entreprise de l'ancien compte, était refusé, et l'accueil restait sur « Chargement ».
    if (choisie && stored && stored !== choisie.id) setActiveCompanyId(choisie.id);
    return choisie;
  }, [me]);

  useEffect(() => {
    if (!me) return;
    if (requireCompany && me.companies.length === 0 && pathname !== "/bienvenue") {
      router.replace("/bienvenue");
    }
    // Avec plusieurs entreprises, l'entreprise active est mémorisée sur l'appareil.
    if (company && me.companies.length > 1) setActiveCompanyId(company.id);
  }, [me, company, requireCompany, pathname, router]);

  const value = useMemo<SessionValue | null>(
    () =>
      me
        ? {
            me,
            company,
            features,
            refresh,
            chooseCompany: (id) => {
              setActiveCompanyId(id);
              refresh();
              router.push("/");
            },
          }
        : null,
    [me, company, features, refresh, router],
  );

  if (failure) {
    return (
      // Recette n° 2 du 14 novembre 2026 (G38) : couleurs fixes, lisibles dans les deux thèmes. Avant : en thème sombre, la
      // phrase s'écrivait en encre sur fond noir (contraste 1,00) quand le serveur ne répondait pas.
      <div className="fixed top-0 left-0 flex h-dvh w-full flex-col items-center justify-center gap-4 p-6 text-center" style={{ background: "#FBF8F3", color: "#130901" }}>
        <p className="max-w-md text-lg font-bold">{failure.message}</p>
        {failure.supportId ? (
          <p className="text-sm" style={{ color: "#4F4B45" }}>
            Code support : {failure.supportId}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setFailure(null);
            refresh();
          }}
          className="min-h-12 rounded-2xl px-6 font-bold"
          style={{ background: "#FFC800", color: "#130901" }}>
          Réessayer
        </button>
      </div>
    );
  }
  if (!value || (requireCompany && !value.company)) {
    return (
      <div className="flex min-h-dvh items-center justify-center" role="status" aria-live="polite">
        <span className="size-10 animate-spin rounded-full border-4 border-line border-t-accent" aria-hidden="true" />
        <span className="sr-only">Chargement…</span>
      </div>
    );
  }
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
