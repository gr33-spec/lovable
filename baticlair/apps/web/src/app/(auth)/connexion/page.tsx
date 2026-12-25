"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Button, ErrorNotice, Field, PageTitle } from "@/components/ui";
import { api, ApiError, type Health } from "@/lib/api";
import { safeReturnPath } from "@/lib/safe-return";
import { oublierSante } from "@/lib/sante";

/** La phrase d'un retour de Google refusé (`?error=` posé par le serveur de connexion). */
function phraseRetourGoogle(code: string | null): string | null {
  if (!code) return null;
  if (code === "signup_disabled") return "Aucun compte Mobiiz avec cette adresse Google. Crée d'abord ton compte, puis tu pourras te connecter avec Google.";
  if (code === "account_not_linked") return "Confirme d'abord l'adresse e-mail de ton compte Mobiiz (le lien reçu à l'inscription), puis réessaie avec Google.";
  return "La connexion avec Google n'a pas abouti. Réessaie, ou connecte-toi avec ton mot de passe.";
}

/**
 * « CONTINUER AVEC GOOGLE » (Greg, 19 décembre 2026) : au-dessus du formulaire, seulement quand le serveur dit que la clé
 * Google est posée (`features.google`). Pour un compte qui existe déjà (même adresse) ; jamais une création de compte. Le
 * mot de passe reste. Pas de lien par e-mail (retiré le 7 décembre 2026).
 */
function BoutonGoogle({ retour }: { retour: string }) {
  const [branche, setBranche] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    // Lu à part, jamais par le cache commun (`santeUneFois`) : la réponse d'un visiteur sans compte resterait en cache
    // après la connexion et cacherait aux écrans les réglages d'un compte connecté.
    api<Health>("/v1/health").then((h) => setBranche(!!h.features.google), () => setBranche(false));
  }, []);
  if (!branche) return null;
  async function partir() {
    setPending(true);
    setError(null);
    try {
      const site = window.location.origin;
      const r = await api<{ url?: string }>("/v1/auth/sign-in/social", {
        method: "POST",
        body: { provider: "google", callbackURL: `${site}${retour}`, errorCallbackURL: `${site}/connexion` },
      });
      if (!r.url) throw new ApiError("internal_error", 500);
      window.location.assign(r.url);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      {error ? <ErrorNotice error={error} /> : null}
      <Button type="button" variant="secondary" pending={pending} onClick={() => void partir()}>
        <span className="inline-flex items-center gap-3">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          Continuer avec Google
        </span>
      </Button>
      <p className="text-center text-[15px] text-muted">ou avec ton e-mail</p>
    </div>
  );
}

/**
 * LA CONNEXION (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, « Recevoir un lien de connexion » en premier, puis « ou avec
 * ton mot de passe ») : e-mail, mot de passe, « Se connecter » en jaune, puis « Mot de passe oublié ? » (son lien mène au
 * nouveau mot de passe et reconnecte directement) et « Créer un compte ». « Signaler un problème » reste en bas (mise en page).
 */
function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [sansMotDePasse, setSansMotDePasse] = useState(false);
  const verifie = useRef("");

  /**
   * A3 (Greg, 8 décembre 2026) : un compte de l'ancien parcours « essai » n'a pas de mot de passe. Dès l'e-mail tapé (ou
   * après un refus), le serveur le dit et envoie le lien pour le créer ; ce lien reconnecte directement.
   */
  async function verifierMotDePasse(email: string): Promise<boolean> {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || verifie.current === e) return sansMotDePasse;
    verifie.current = e;
    const r = await api<{ sansMotDePasse: boolean }>("/v1/public/connexion/sans-mot-de-passe", { method: "POST", body: { email: e } }).catch(() => ({ sansMotDePasse: false }));
    setSansMotDePasse(r.sansMotDePasse);
    return r.sansMotDePasse;
  }

  // DÉJÀ CONNECTÉ (recette « nouvel artisan », 25 décembre 2026 ; avant : le formulaire s'affichait quand même, par un
  // signet ou le lien d'un e-mail) : une session ouverte mène à l'appli (ou à la page demandée, même contrôle du retour).
  useEffect(() => {
    const c = new AbortController();
    api("/v1/me", { signal: c.signal }).then(
      () => router.replace(safeReturnPath(params.get("retour"))),
      () => undefined,
    );
    return () => c.abort();
  }, [router, params]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      await api("/v1/auth/sign-in/email", {
        method: "POST",
        body: { email: String(form.get("email")).trim(), password: String(form.get("password")), rememberMe: true },
      });
      oublierSante();
      router.replace(safeReturnPath(params.get("retour")));
    } catch (e) {
      if (await verifierMotDePasse(String(form.get("email")))) {
        setPending(false);
        return;
      }
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {params.get("compte") === "supprime" ? (
        <p role="status" className="rounded-xl bg-ok-bg p-4 text-[15px] font-semibold text-ok">
          Ton compte et toutes ses données ont été supprimés.
        </p>
      ) : null}
      {phraseRetourGoogle(params.get("error")) ? (
        <p role="alert" className="rounded-xl bg-warn-bg p-4 text-[15px] font-semibold text-warn">
          {phraseRetourGoogle(params.get("error"))}
        </p>
      ) : null}
      <BoutonGoogle retour={safeReturnPath(params.get("retour"))} />
      {error ? <ErrorNotice error={error} /> : null}
      <Field id="email" name="email" type="email" label="E-mail" autoComplete="email" inputMode="email" required onBlur={(e) => void verifierMotDePasse(e.currentTarget.value)} onChange={() => { setSansMotDePasse(false); verifie.current = ""; }} />
      {sansMotDePasse ? (
        <p role="status" className="rounded-xl bg-ok-bg p-4 text-[15px] font-semibold text-ok">
          Tu n&apos;as pas encore de mot de passe : on t&apos;envoie un lien pour le créer. Ouvre l&apos;e-mail, choisis ton mot de passe, et tu es connecté.
        </p>
      ) : null}
      <Field id="password" name="password" type="password" label="Mot de passe" autoComplete="current-password" required />
      <Button type="submit" variant="accent" pending={pending}>
        Se connecter
      </Button>
      <Link href="/mot-de-passe-oublie" className="min-h-11 self-center py-2 text-[15px] font-semibold text-accent-text">
        Mot de passe oublié ?
      </Link>
    </form>
  );
}

export default function ConnexionPage() {
  return (
    <>
      <PageTitle>Connexion</PageTitle>
      {/* Passe UI/UX : la place du formulaire est réservée pendant l'hydratation (décalage 0 au chargement). */}
      <Suspense fallback={<div className="min-h-[312px]" aria-hidden="true" />}>
        <LoginForm />
      </Suspense>
      <p className="text-center text-[15px]">
        Pas encore de compte ?{" "}
        <Link href="/commencer" className="zone-toucher font-semibold whitespace-nowrap text-accent-text">
          Créer un compte
        </Link>
      </p>
    </>
  );
}
