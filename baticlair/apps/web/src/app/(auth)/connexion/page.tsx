"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { Button, ErrorNotice, Field, PageTitle } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { safeReturnPath } from "@/lib/safe-return";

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
        <Link href="/commencer" className="font-semibold whitespace-nowrap text-accent-text">
          Créer un compte
        </Link>
      </p>
    </>
  );
}
