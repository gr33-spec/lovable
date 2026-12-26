"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button, ErrorNotice, Field, PageTitle } from "@/components/ui";
import { Turnstile, TURNSTILE_ACTIF } from "@/components/turnstile";
import { api, ApiError, type Health } from "@/lib/api";

export default function MotDePasseOubliePage() {
  return (
    <Suspense>
      <MotDePasseOublie />
    </Suspense>
  );
}

/** `?choisir=1` (Profil › « Choisir un mot de passe », 19 novembre 2026) : le même chemin, avec ses mots. */
function MotDePasseOublie() {
  const choisir = useSearchParams().get("choisir") === "1";
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [emailAvailable, setEmailAvailable] = useState<boolean | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [vide, setVide] = useState(false);

  useEffect(() => {
    api<Health>("/v1/health")
      .then((h) => setEmailAvailable(h.features.email))
      .catch(() => setEmailAvailable(null));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setVide(false);
    // Un e-mail vide ou incomplet se dit tout de suite (check UX du 8 décembre 2026 : avant, « Un problème est survenu »).
    if (!/^\S+@\S+\.\S+$/.test(String(form.get("email") ?? "").trim())) {
      setVide(true);
      return;
    }
    setPending(true);
    try {
      await api("/v1/auth/request-password-reset", {
        method: "POST",
        body: { email: String(form.get("email")).trim(), redirectTo: `${window.location.origin}/nouveau-mot-de-passe` },
        captcha,
      });
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <PageTitle>{choisir ? "Choisir un mot de passe" : "Mot de passe oublié"}</PageTitle>
      {choisir && !sent ? (
        <p className="text-[16px] text-muted">On t&apos;envoie un lien pour choisir ton mot de passe.</p>
      ) : null}
      {emailAvailable === false ? (
        <p role="status" className="rounded-3xl bg-warn-bg p-4 font-semibold text-warn">
          L&apos;envoi d&apos;e-mails n&apos;est pas encore activé sur cette version : la réinitialisation par e-mail est indisponible pour le moment.
        </p>
      ) : sent ? (
        <p role="status" className="rounded-3xl bg-ok-bg p-4 font-semibold text-ok">
          Si un compte existe avec cette adresse, tu vas recevoir un lien : il te fait choisir un nouveau mot de passe et te reconnecte. Pense à regarder dans les indésirables.
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {error ? <ErrorNotice error={error} /> : null}
          {vide ? (
            <p role="alert" className="text-[15px] font-semibold text-danger">
              Écris l&apos;e-mail de ton compte, par exemple nom@exemple.fr.
            </p>
          ) : null}
          <Field id="email" name="email" type="email" label="E-mail du compte" autoComplete="email" inputMode="email" required />
          <Turnstile onToken={setCaptcha} />
          <Button type="submit" pending={pending} disabled={TURNSTILE_ACTIF && !captcha}>
            Recevoir un lien
          </Button>
        </form>
      )}
      <Link href="/connexion" className="min-h-11 self-center py-2 text-sm font-bold text-accent-text">
        Retour à la connexion
      </Link>
    </>
  );
}
