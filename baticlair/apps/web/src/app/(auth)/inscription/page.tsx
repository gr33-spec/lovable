"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { EcranAdresseMobiiz } from "@/components/adresse-mobiiz";
import { ChampDepartement, ChoixMetier } from "@/components/inscription-metier";
import { PHRASE_METIER_FERME } from "../../../../../../packages/domain/src/inscription/essai";
import { Turnstile, TURNSTILE_ACTIF } from "@/components/turnstile";
import { Button, ErrorNotice, Field, PageTitle } from "@/components/ui";
import { VERSION_CGU } from "@/lib/legal";
import { api, ApiError, newActionKey, setActiveCompanyId } from "@/lib/api";
import { suivreInvitationGardee } from "@/lib/invitation-gardee";
import { DEPARTEMENTS_INSCRIPTION, departementConnu, metierInscription } from "@/lib/metiers-inscription";
import { useDepartementChoisi } from "@/lib/regions/departement-choisi";

const CODES_DEPARTEMENTS = DEPARTEMENTS_INSCRIPTION.map((d) => d.code);

/**
 * Inscription en un seul écran : compte + entreprise. L'artisan arrive
 * directement sur l'accueil, sans étape supplémentaire (onboarding court).
 *
 * L'INSCRIPTION PAR MÉTIER (Greg, 19 novembre 2026 ; RÈGLE CHANGÉE : avant, un ou plusieurs métiers au choix, tous
 * ouverts) : en haut, « Ton métier ». Aucun métier n'est choisi d'office (Greg, 11 décembre 2026 ; avant : « Couvreur ») ;
 * un métier pas encore ouvert entre aussi, avec le message « Mobiiz démarre avec les couvreurs », et la liste d'attente (RÈGLE CHANGÉE le même jour : avant, liste d'attente sans compte). Cette inscription complète
 * n'est plus liée depuis la landing (le nouvel onboarding est `/commencer`) ; elle reste servie, parcours de test compris. Le métier
 * (`?metier=`) et le département (`?departement=`, ou celui touché sur la carte d'une page régionale) arrivent déjà
 * remplis. Les comptes déjà créés ne sont pas touchés.
 */
export default function InscriptionPage() {
  return (
    <Suspense>
      <Inscription />
    </Suspense>
  );
}

function Inscription() {
  const router = useRouter();
  const params = useSearchParams();
  // Jamais de métier choisi d'office (Greg, 11 décembre 2026) : un choix explicite, ou celui de l'adresse (`?metier=`).
  const [metier, setMetier] = useState<string>(() => metierInscription(params.get("metier"))?.id ?? "");
  // Le département : celui de l'adresse (`?departement=`), sinon celui touché sur la carte d'une page régionale (gardé sur
  // l'appareil) ; ce que l'artisan choisit dans la liste l'emporte.
  const [saisi, setDepartement] = useState<string | null>(() => departementConnu(params.get("departement"))?.code ?? null);
  const garde = useDepartementChoisi(CODES_DEPARTEMENTS);
  const departement = saisi ?? garde ?? "";
  const choisi = metierInscription(metier) ?? null;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [cgu, setCgu] = useState(false);
  const [manqueMetier, setManqueMetier] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  // R7 (Greg, 27 octobre 2026) : le compte créé, l'écran « Voici ton adresse Mobiiz » avant l'accueil.
  const [adresse, setAdresse] = useState(false);
  const companyKey = useRef(newActionKey());
  // Si le compte est créé mais que l'entreprise échoue (réseau), « réessayer »
  // ne doit pas recréer le compte : on reprend à l'étape suivante.
  const accountCreated = useRef(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choisi) {
      setManqueMetier(true);
      return;
    }
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (password.length < 10) {
      setError(new ApiError("PASSWORD_TOO_SHORT", 400));
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (!accountCreated.current) {
        await api("/v1/auth/sign-up/email", {
          method: "POST",
          body: {
            name: String(form.get("name")).trim(),
            email: String(form.get("email")).trim(),
            password,
            callbackURL: "/",
          },
          captcha,
        });
        accountCreated.current = true;
      }
      const c = await api<{ id: string }>("/v1/companies", {
        method: "POST",
        body: {
          name: String(form.get("company")),
          trades: [choisi.id],
          departement: departement || null,
        },
        idempotencyKey: companyKey.current,
      });
      // La case cochée vaut acceptation des CGU de cette version : enregistrée avec le compte.
      await api("/v1/me/cgu", {
        method: "POST",
        body: { version: VERSION_CGU },
      });
      // Le parrainage (Greg, 29 novembre 2026) : arrivé par un lien d'invitation, même il y a des jours, il reste rattaché.
      setActiveCompanyId(c.id);
      // Un métier pas encore ouvert (Greg, 11 décembre 2026) : la liste d'attente de son métier, comme le dit l'écran.
      if (!choisi.ouvert) await api("/v1/communaute/liste-attente", { method: "POST", body: { consentement: true } }).catch(() => undefined);
      await suivreInvitationGardee();
      setPending(false);
      setAdresse(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setPending(false);
    }
  }

  if (adresse) return <EcranAdresseMobiiz onContinuer={() => router.replace("/")} />;

  return (
    <>
      <div className="flex flex-col gap-2">
        <PageTitle>Créer un compte</PageTitle>
        <p className="text-[17px] leading-relaxed text-muted">Gratuit, sans carte bancaire. Ta liste remise au propre en deux minutes.</p>
      </div>
      <ChoixMetier
        value={metier}
        onChange={(m) => {
          setMetier(m);
          setManqueMetier(false);
        }}
      />
      {manqueMetier ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          Choisis ton métier.
        </p>
      ) : null}
      {/* RÈGLE CHANGÉE (nouvel onboarding, 19 novembre 2026) : un autre métier entre aussi, avec ce message ; avant, liste
          d'attente sans compte. */}
      {choisi && !choisi.ouvert ? (
        <p role="status" className="rounded-2xl border border-accent/60 bg-accent/10 p-4 text-[15px] leading-relaxed font-semibold">
          {PHRASE_METIER_FERME}
        </p>
      ) : null}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error ? <ErrorNotice error={error} /> : null}
        <Field id="name" name="name" label="Prénom et nom" autoComplete="name" required />
        <Field id="company" name="company" label="Nom de ton entreprise" autoComplete="organization" required />
        <ChampDepartement value={departement} onChange={setDepartement} />
        <Field id="email" name="email" type="email" label="E-mail professionnel" autoComplete="email" inputMode="email" required />
        <Field
          id="password"
          name="password"
          type="password"
          label="Mot de passe"
          hint="10 caractères minimum. Une phrase de plusieurs mots est idéale."
          autoComplete="new-password"
          required
        />
        <label className="flex cursor-pointer items-start gap-3 text-[15px] leading-snug">
          <input type="checkbox" name="cgu" checked={cgu} onChange={(e) => setCgu(e.target.checked)} className="mt-0.5 size-5 shrink-0 rounded accent-accent" />
          <span>
            J&apos;accepte les{" "}
            <Link href="/cgu" className="font-semibold text-accent-text underline">
              conditions générales d&apos;utilisation
            </Link>{" "}
            et la{" "}
            <Link href="/confidentialite" className="font-semibold text-accent-text underline">
              politique de confidentialité
            </Link>
            .
          </span>
        </label>
        <Turnstile onToken={setCaptcha} />
        <Button type="submit" pending={pending} disabled={!cgu || (TURNSTILE_ACTIF && !captcha)} className="mt-2">
          Créer mon compte
        </Button>
      </form>
      <p className="text-center text-[15px]">
        Déjà un compte ?{" "}
        <Link href="/connexion" className="font-semibold text-accent-text">
          Se connecter
        </Link>
      </p>
    </>
  );
}
