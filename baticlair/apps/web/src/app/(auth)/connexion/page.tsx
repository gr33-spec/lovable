"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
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
      <Field id="email" name="email" type="email" label="E-mail" autoComplete="email" inputMode="email" required />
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
