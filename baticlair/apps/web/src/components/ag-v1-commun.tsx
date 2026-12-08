"use client";

import { PHRASE_POURQUOI_SIRET } from "../../../../packages/domain/src/inscription/essai";

import { BadgeCheck, ChevronRight, CircleDashed, Info, MapPin } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui";
import { EtapeIdentite, FORMULAIRE_IDENTITE, useIdentite } from "@/components/envoi-negoces";
import { api, messageErreur } from "@/lib/api";
import { dateCourte, dateLongue, zoneLisible, type AchatV1, type EtatV1 } from "@/lib/ag-v1";

/** Les éléments partagés des écrans d'achats groupés V1 (V5.2) : carte d'achat, volumes, vérification de l'entreprise. */

export const CARTE = "rounded-[20px] bg-surface shadow-card";

/** Un statut, en texte complet, dans une pastille compacte (jamais la couleur seule). */
export function PastilleStatut({ code, libelle }: { code: string; libelle: string }) {
  const ton =
    code === "offre_a_examiner" || code === "preparation" || code === "besoin_indicatif"
      ? "bg-accent text-on-accent"
      : code === "besoin_retire" || code === "achat_annule"
        ? "bg-ground text-muted"
        : code === "renegociation" || code === "offre_verification"
          ? "bg-warn-bg text-warn"
          : "bg-ok-bg text-ok";
  return <span className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-[13px] font-bold ${ton}`}>{libelle}</span>;
}

/**
 * Les volumes d'un achat : d'abord le confirmé, puis l'indicatif. Greg, 15 novembre 2026 : visibles dès la première
 * entreprise, avec le badge « Entreprises vérifiées » et la date de la dernière évolution ; jamais un nom.
 */
/** « 2 entreprises · groupé en cours » ou « 5 entreprises · 12 480 pièces » : le total seulement, jamais une quantité individuelle. */
export function ligneRegroupement(resume: NonNullable<AchatV1["resume"]>): string {
  return `${resume.entreprises} entreprise${resume.entreprises > 1 ? "s" : ""} · ${resume.volume ?? "groupé en cours"}`;
}

/**
 * ANONYMES PAR DÉFAUT (Greg, 28 novembre 2026 ; RÈGLE CHANGÉE : le 16 novembre, les noms des participants se voyaient, sauf
 * case « Rester anonyme ») : entre artisans, jamais un nom d'entreprise ; seulement le volume total, le nombre d'artisans
 * et la zone. Seul l'admin voit qui participe.
 */
export function Volumes({ achat }: { achat: AchatV1 }) {
  // Greg, 5 décembre 2026 (« rendre les écrans simples ») : une ligne, le nombre d'artisans et, à partir de 3, le volume
  // total. RÈGLE CHANGÉE : avant, « Entreprises vérifiées », « Dernière évolution », « Comprendre les volumes » et « Le
  // volume s'affiche à partir de 3 ».
  const r = achat.resume;
  const ligne = r ? (r.entreprises > 0 ? `${r.entreprises} artisan${r.entreprises > 1 ? "s" : ""} inscrit${r.entreprises > 1 ? "s" : ""}${r.entreprises >= 3 && r.volume ? ` · ${r.volume} au total` : ""}` : "Personne pour l'instant") : achat.volumes.principale;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-[16px] font-bold">{ligne}</p>
      {achat.urgent ? <p className="text-[14px] font-semibold text-warn">{achat.urgent}</p> : null}
    </div>
  );
}

/** Une carte d'achat ouvert, entièrement cliquable. */
export function CarteAchat({ achat, href }: { achat: AchatV1; href: string }) {
  return (
    <Link href={href} className={`${CARTE} pressable flex items-center gap-3 p-4`}>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[17px] leading-snug font-bold break-words">{achat.nom}</span>
        <span className="text-[15px] font-semibold">{achat.volumes.principale}</span>
        <span className="text-[14px] text-muted">
          {achat.volumes.sous ? `${achat.volumes.sous} · ` : ""}ouvert jusqu&apos;au {dateCourte(achat.ouvertJusquau)} · {achat.reception === "retrait" ? "retrait au dépôt" : "livraison sur chantier"}
        </span>
      </span>
      <ChevronRight size={22} aria-hidden="true" className="shrink-0" />
    </Link>
  );
}

/** La zone de regroupement : le département de l'entreprise, non modifiable en V1. */
export function LigneZone({ zone }: { zone: { code: string; nom: string } | null }) {
  return (
    <p className="flex items-center gap-2 text-[15px]">
      <MapPin size={18} aria-hidden="true" className="shrink-0" />
      {zone ? (
        <span>
          Zone du groupé <strong>{zoneLisible(zone)}</strong>, ton département
        </span>
      ) : (
        <span>
          Indique l&apos;adresse de ton entreprise avec son code postal dans{" "}
          <Link href="/compte/entreprise" className="font-semibold underline underline-offset-4">
            Profil
          </Link>{" "}
          : la zone du groupé est ton département.
        </span>
      )}
    </p>
  );
}

/**
 * Le SIRET vérifié sans quitter la feuille : l'entreprise trouvée à confirmer (« C'est bien mon entreprise »), puis la
 * vérification INSEE des achats groupés, et l'état relu. La quantité et le lieu déjà saisis ne bougent pas.
 */
function SiretDansLaFeuille({ onVerifie }: { onVerifie: (e: EtatV1) => void }) {
  const { data } = useIdentite();
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function apres() {
    setPending(true);
    setErreur(null);
    try {
      const r = await api<{ verifie: boolean; message?: string }>("/v1/groupe/siret", { method: "POST" });
      const e = await api<EtatV1>("/v1/ag/etat");
      if (!r.verifie) setErreur(r.message ?? "Ce SIRET n'a pas pu être vérifié auprès de l'INSEE. Vérifie le numéro.");
      onVerifie(e);
    } catch (x) {
      setErreur(messageErreur(x));
    } finally {
      setPending(false);
    }
  }
  if (!data) return <p className="text-[15px] text-muted">Un instant…</p>;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-3">
      <EtapeIdentite identite={{ ...data, phrase: "Ton SIRET, et on vérifie ton entreprise." }} onPending={setPending} onFait={() => void apres()} />
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <button type="submit" form={FORMULAIRE_IDENTITE} disabled={pending} className="pressable inline-flex min-h-12 items-center justify-center self-start rounded-full bg-accent px-6 text-[15px] font-extrabold text-on-accent disabled:opacity-60">
        {pending ? "Un instant…" : "Vérifier mon entreprise"}
      </button>
    </div>
  );
}

/**
 * « Ton entreprise » : INSEE et date, e-mail vérifié (lien de 24 heures, une fois), « Je déclare être ». Affiché seulement
 * la première fois ou après un changement important, juste avant la confirmation.
 */
export function VerificationEntreprise({ etat, onChange, sansTitre = false }: { etat: EtatV1; onChange: (e: EtatV1) => void; sansTitre?: boolean }) {
  const v = etat.verification;
  const [role, setRole] = useState<string | null>(v.habilitation);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [lien, setLien] = useState(false);
  const [verifier, setVerifier] = useState(false);
  async function declarer() {
    if (!role) return;
    setPending(true);
    setErreur(null);
    try {
      const verification = await api<EtatV1["verification"]>("/v1/ag/habilitation", { method: "POST", body: { role } });
      onChange({ ...etat, verification });
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  async function envoyerLien() {
    if (!v.email) return;
    try {
      await api("/v1/auth/send-verification-email", { method: "POST", body: { email: v.email, callbackURL: window.location.href } });
      setLien(true);
    } catch (e) {
      setErreur(messageErreur(e));
    }
  }
  return (
    <section aria-label="Ton entreprise" className={`${CARTE} flex flex-col gap-4 p-4`}>
      {sansTitre ? null : <h2 className="text-[20px] font-extrabold">Ton entreprise</h2>}
      <p className="flex items-start gap-2 text-[15px]">
        {/* La coche seulement pour ce qui est fait (check UX du 8 décembre 2026 : une coche devant « pas encore vérifié »). */}
        {v.siretVerifie ? <BadgeCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0" /> : <CircleDashed size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />}
        {v.siretVerifie ? (
          <span>
            {v.entreprise ? <><strong>{v.entreprise}</strong> · </> : null}SIRET {v.siret} vérifié auprès de l&apos;INSEE{v.siretVerifieLe ? ` le ${dateLongue(v.siretVerifieLe)}` : ""}.
          </span>
        ) : (
          <span>
            {PHRASE_POURQUOI_SIRET} Ton SIRET n&apos;est pas encore vérifié.{" "}
            {/* Dans la feuille même (Greg, 8 décembre 2026 ; avant : un lien vers le profil, qui faisait perdre la quantité et
                le lieu déjà saisis) : la même étape que pour un premier envoi aux négoces. */}
            {!verifier ? (
              <button type="button" onClick={() => setVerifier(true)} className="min-h-11 font-semibold underline underline-offset-4">
                Vérifier mon SIRET
              </button>
            ) : null}
          </span>
        )}
      </p>
      {verifier && !v.siretVerifie ? (
        <SiretDansLaFeuille
          onVerifie={(e) => {
            setVerifier(false);
            onChange(e);
          }}
        />
      ) : null}
      <p className="flex items-start gap-2 text-[15px]">
        {v.emailVerifie ? <BadgeCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0" /> : <CircleDashed size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />}
        {v.emailVerifie ? (
          <span>E-mail vérifié : {v.email}</span>
        ) : lien ? (
          <span>Lien envoyé à {v.email}, valable 24 heures. Ouvre-le, puis reviens ici.</span>
        ) : (
          <span>
            Ton e-mail {v.email} n&apos;est pas encore vérifié.{" "}
            <button type="button" onClick={() => void envoyerLien()} className="min-h-11 font-semibold underline underline-offset-4">
              Recevoir le lien
            </button>
          </span>
        )}
      </p>
      {!v.habilitation ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-[16px] font-bold">Je déclare être :</legend>
          {etat.habilitations.map((h) => (
            <label key={h.id} className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 ${role === h.id ? "border-ink" : "border-line"}`}>
              <input type="radio" name="habilitation" value={h.id} checked={role === h.id} onChange={() => setRole(h.id)} className="size-5 accent-accent" />
              <span className="text-[16px]">{h.libelle}</span>
            </label>
          ))}
          <Button variant="secondary" pending={pending} disabled={!role} onClick={() => void declarer()} className="self-start">
            Enregistrer
          </Button>
        </fieldset>
      ) : (
        <p className="flex items-start gap-2 text-[15px]">
          <BadgeCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Tu as déclaré être : {etat.habilitations.find((h) => h.id === v.habilitation)?.libelle}.</span>
        </p>
      )}
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
    </section>
  );
}

/** Une note discrète (icône + texte). */
export function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-[14px] leading-relaxed text-muted">
      <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
