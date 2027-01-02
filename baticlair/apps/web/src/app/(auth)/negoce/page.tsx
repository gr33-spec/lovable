"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { DepartementsForm, DepotsForm, OffreForm, PaliersForm, depuisPaliers, offreValide, versPaliers, type OffreSaisie, type PaliersSaisis } from "@/components/negoce/paliers-form";
import { Button, ErrorNotice, Field, PageTitle, SectionTitle, Skeleton } from "@/components/ui";
import { api, ApiError, messageErreur } from "@/lib/api";
import { NOM, nom } from "@/lib/nom";
import { euros, type CompteNegoce } from "@/lib/negoce";

/**
 * LE COMPTE DU NÉGOCE (Greg, 23 octobre 2026, points 1 à 4) : son espace, par lien magique, session de 30 jours. Ses
 * départements, ses résultats (demandes reçues, réponses, commandes gagnées). Dépôts, paliers et départements modifiables ;
 * désabonnement d'un département ou de tout ; suppression du compte. Vouvoiement. (Les grilles et la clôture de l'ancienne
 * commande du mois sont supprimées depuis le 30 novembre 2026.)
 */
const CARTE = "flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card";

const ERREURS: Record<string, string> = {
  paliers_invalides: "Vos paliers ne vont pas : des distances croissantes, deux paliers payants au plus, des nombres positifs.",
  depot_requis: "Indiquez l'adresse d'au moins un dépôt.",
  departement_requis: "Indiquez au moins un département desservi.",
  enseigne_requise: "Indiquez le nom de votre enseigne.",
};

export default function CompteNegocePage() {
  const router = useRouter();
  const [compte, setCompte] = useState<CompteNegoce | null>(null);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const charger = useCallback(() => {
    api<CompteNegoce>("/v1/negoce/compte")
      .then(setCompte)
      .catch((e) => {
        const a = e instanceof ApiError ? e : new ApiError("internal_error", 500);
        if (a.status === 401) router.replace("/negoce/connexion");
        else setErreur(a);
      });
  }, [router]);
  useEffect(charger, [charger]);

  async function deconnecter() {
    try {
      await api("/v1/negoce/deconnexion", { method: "POST" });
    } finally {
      router.replace("/negoce/connexion");
    }
  }

  if (erreur) {
    return (
      <>
        <PageTitle>Espace négoce</PageTitle>
        <ErrorNotice error={erreur} onRetry={charger} vous />
      </>
    );
  }
  if (!compte) return <Skeleton card="h-40" lines={3} label="Chargement de votre espace…" />;
  // « Nos conditions ont changé » (Greg, 19 décembre 2026) : avant tout le reste, tant que la version n'est pas acceptée.
  if (compte.conditionsAJour === false) return <ConditionsChangees compte={compte} onAccepte={setCompte} onDeconnecter={deconnecter} />;
  return (
    <>
      <PageTitle>{compte.enseigne}</PageTitle>
      <p className="text-[15px] text-muted">{`Votre espace ${NOM} · ${compte.email}`}</p>

      <section aria-label="Mes départements" className={CARTE}>
        {compte.departements.length ? (
          <p className="text-[15px]">{`Vous recevez par e-mail les demandes de prix des artisans de vos départements (${compte.departements.join(", ")}).`}</p>
        ) : (
          <p className="text-[15px] font-semibold">Vous n&apos;êtes abonné à aucun département : vous ne recevez plus de demande.</p>
        )}
      </section>

      <VosResultats />

      <Reglages compte={compte} onChange={charger} />
      <Abonnements compte={compte} onChange={charger} />

      {/* Mes données (RGPD, 24 octobre 2026) : tout ce que BatiClair garde du négoce, en JSON ou en PDF lisible. */}
      <section aria-label="Mes données" className="flex flex-col gap-2">
        <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">Mes données</h2>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <a href="/v1/negoce/export" download className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent-text">
            Télécharger mes données
          </a>
          <a href="/v1/negoce/export.pdf" download className="inline-flex min-h-11 items-center text-[15px] font-semibold text-accent-text">
            En PDF
          </a>
        </div>
        <p className="text-[14px] text-muted">Chaque information se corrige ci-dessus. Pour le reste, la page Confidentialité dit tout.</p>
      </section>

      <section aria-label="Mon accès" className="flex flex-col gap-3">
        <Button variant="secondary" onClick={deconnecter}>
          Me déconnecter
        </Button>
        <SupprimerCompte />
      </section>
      <footer className="mt-4 flex flex-col gap-2 text-[14px] text-muted">
        <p>
          <Link href="/negoce/conditions" className="font-semibold text-accent-text underline">
            Les conditions du {nom}
          </Link>
          {compte.conditionsVersion ? ` · acceptées (version ${compte.conditionsVersion})` : ""}
        </p>
      </footer>
    </>
  );
}

/** Dépôts, paliers, départements, enseigne, téléphone : un formulaire, « Enregistrer ». */
function Reglages({ compte, onChange }: { compte: CompteNegoce; onChange: () => void }) {
  const [enseigne, setEnseigne] = useState(compte.enseigne);
  const [telephone, setTelephone] = useState(compte.telephone ?? "");
  const [depots, setDepots] = useState<string[]>(compte.depots.length ? compte.depots.map((d) => d.adresse) : [""]);
  const [paliers, setPaliers] = useState<PaliersSaisis>(depuisPaliers(compte.livraison));
  const [departements, setDepartements] = useState<string[]>(compte.departements);
  const [offre, setOffre] = useState<OffreSaisie>({ offre: compte.offre ?? null, familles: compte.familles ?? [] });
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  async function enregistrer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setErreur(null);
    setFait(false);
    try {
      await api("/v1/negoce/compte", {
        method: "PUT",
        body: { enseigne: enseigne.trim(), telephone: telephone.trim() || null, depots: depots.filter((d) => d.trim()).map((adresse) => ({ adresse })), livraison: versPaliers(paliers), departements, ...(offre.offre ? { offre: offre.offre, familles: offre.offre === "specialiste" ? offre.familles : [] } : {}) },
      });
      setFait(true);
      onChange();
    } catch (err) {
      setErreur(messageErreur(err, ERREURS, { vous: true }));
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={enregistrer} aria-label="Mes dépôts et ma livraison" className={`${CARTE} gap-5`} noValidate>
      <SectionTitle>Mes dépôts et ma livraison</SectionTitle>
      <Field id="compte-enseigne" label="Nom de l'enseigne" required maxLength={120} value={enseigne} onChange={(e) => setEnseigne(e.target.value)} />
      <Field id="compte-telephone" label="Téléphone" type="tel" inputMode="tel" maxLength={30} value={telephone} onChange={(e) => setTelephone(e.target.value)} />
      <OffreForm valeur={offre} onChange={setOffre} />
      <DepotsForm valeur={depots} onChange={setDepots} />
      {compte.depots.some((d) => !d.geocode) ? <p className="text-[13px] font-semibold text-warn">Un dépôt n&apos;a pas pu être situé sur la carte : vérifiez son adresse (rue, code postal, ville).</p> : null}
      <PaliersForm valeur={paliers} onChange={setPaliers} />
      <DepartementsForm valeur={departements} onChange={setDepartements} />
      {erreur ? (
        <p role="alert" className="rounded-xl bg-danger-bg p-4 text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      {fait ? (
        <p role="status" className="rounded-xl bg-ok-bg p-4 text-[14px] font-semibold text-ok">
          C&apos;est enregistré.
        </p>
      ) : null}
      <Button type="submit" pending={pending} disabled={!enseigne.trim() || !depots.some((d) => d.trim()) || (offre.offre !== null && !offreValide(offre))}>
        Enregistrer
      </Button>
    </form>
  );
}

/** Se désabonner d'un département, ou de tout : plus aucune grille ; le compte reste. */
function Abonnements({ compte, onChange }: { compte: CompteNegoce; onChange: () => void }) {
  const [pending, setPending] = useState<string | null>(null);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const desabonner = async (departement: string | null) => {
    setPending(departement ?? "tout");
    setErreur(null);
    try {
      await api("/v1/negoce/desabonner", { method: "POST", body: { departement } });
      onChange();
    } catch (e) {
      setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(null);
    }
  };
  if (compte.departements.length === 0) return null;
  return (
    <section aria-label="Mes abonnements" className={CARTE}>
      <SectionTitle>Mes abonnements</SectionTitle>
      <p className="text-[14px] text-muted">Vous recevez la grille de chaque département coché. Se désabonner est libre, à tout moment.</p>
      <ul className="flex flex-col divide-y divide-line">
        {compte.departements.map((d) => (
          <li key={d} className="flex items-center justify-between gap-3 py-2 text-[15px]">
            <span className="font-semibold">{`Département ${d}`}</span>
            <Button variant="secondary" className="min-h-10 px-4 text-[14px]" pending={pending === d} onClick={() => desabonner(d)}>
              {`Me désabonner du ${d}`}
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" pending={pending === "tout"} onClick={() => desabonner(null)}>
        Me désabonner de tout
      </Button>
      {erreur ? <ErrorNotice error={erreur} vous /> : null}
    </section>
  );
}

function SupprimerCompte() {
  const router = useRouter();
  const [confirmer, setConfirmer] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  async function supprimer() {
    setPending(true);
    try {
      await api("/v1/negoce/compte", { method: "DELETE" });
      router.replace("/negoce/connexion");
    } catch (e) {
      setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setPending(false);
    }
  }
  if (!confirmer) {
    return (
      <button type="button" onClick={() => setConfirmer(true)} className="self-center text-[14px] font-semibold text-muted underline">
        Supprimer mon compte
      </button>
    );
  }
  return (
    <div role="group" aria-label="Supprimer mon compte" className="flex flex-col gap-3 rounded-xl bg-warn-bg p-4">
      <p className="text-[14px] font-semibold text-warn">Votre accès, vos dépôts et vos paliers seront effacés ; vous ne recevrez plus aucune demande. Les commandes déjà passées restent dans nos livres.</p>
      <div className="flex flex-wrap gap-3">
        <Button variant="ink" pending={pending} onClick={supprimer}>
          Oui, supprimer mon compte
        </Button>
        <Button variant="secondary" onClick={() => setConfirmer(false)}>
          Annuler
        </Button>
      </div>
      {erreur ? <ErrorNotice error={erreur} vous /> : null}
    </div>
  );
}

interface Resultats {
  demandesRecues: number;
  reponses: number;
  commandesGagnees: number;
  caHt: number;
}

/**
 * « VOS RÉSULTATS » (Greg, 25 octobre 2026) : demandes reçues (perso et regroupements), réponses, commandes gagnées et
 * chiffre d'affaires HT passé par l'application. Les siens seulement ; jamais un chiffre d'un autre négoce.
 */
function VosResultats() {
  const [r, setR] = useState<Resultats | null>(null);
  useEffect(() => {
    api<Resultats>("/v1/negoce/resultats")
      .then(setR)
      .catch(() => setR(null));
  }, []);
  if (!r) return null;
  const tuiles: [string, string][] = [
    ["Demandes reçues", String(r.demandesRecues)],
    // Le taux de réponse n'est visible que dans l'admin (Greg, 15 novembre 2026) : ici, le nombre de réponses envoyées.
    ["Réponses envoyées", String(r.reponses)],
    ["Commandes gagnées", String(r.commandesGagnees)],
    ["Chiffre d'affaires", `${euros(r.caHt)} HT`],
  ];
  return (
    <section aria-label="Vos résultats" className={CARTE}>
      <SectionTitle>Vos résultats</SectionTitle>
      <dl className="grid grid-cols-2 gap-3">
        {tuiles.map(([t, v]) => (
          <div key={t} className="flex flex-col rounded-xl bg-ground p-3">
            <dt className="text-[13px] font-semibold text-muted">{t}</dt>
            <dd className="text-[20px] font-extrabold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * L'ÉCRAN « NOS CONDITIONS ONT CHANGÉ » DE L'ESPACE NÉGOCE (Greg, 19 décembre 2026, paquet 2 de l'audit) : la version du
 * jour, le résumé en trois lignes (vouvoiement), « Lire les conditions » et « J'accepte » ; la version et la date sont
 * gardées sur le compte (`POST /v1/negoce/conditions/accepter`).
 */
function ConditionsChangees({ compte, onAccepte, onDeconnecter }: { compte: CompteNegoce; onAccepte: (c: CompteNegoce) => void; onDeconnecter: () => void }) {
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const version = (compte.conditionsVersionEnVigueur ?? "").split("-").reverse().join("/");
  async function accepter() {
    setPending(true);
    setErreur(null);
    try {
      onAccepte(await api<CompteNegoce>("/v1/negoce/conditions/accepter", { method: "POST" }));
    } catch (e) {
      setErreur(messageErreur(e, {}, { vous: true }));
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-labelledby="conditions-titre" className="flex flex-col gap-5">
      <h1 id="conditions-titre" className="font-display text-[28px] leading-tight font-extrabold">
        Nos conditions ont changé
      </h1>
      <p className="text-[15px] text-muted">{`Version du ${version}.`}</p>
      <ol className="flex flex-col gap-3">
        {(compte.conditionsResume ?? []).map((ligne, i) => (
          <li key={ligne} className="flex gap-3 text-[16px] leading-snug">
            <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-[14px] font-extrabold text-on-accent">
              {i + 1}
            </span>
            <span>{ligne}</span>
          </li>
        ))}
      </ol>
      <Link href="/negoce/conditions" className="flex min-h-12 items-center justify-center rounded-2xl border border-line text-[16px] font-bold">
        Lire les conditions
      </Link>
      {erreur ? (
        <p role="alert" className="text-[15px] text-danger">
          {erreur}
        </p>
      ) : null}
      <Button className="min-h-12 w-full" pending={pending} onClick={accepter}>
        J&apos;accepte
      </Button>
      <button type="button" onClick={onDeconnecter} className="min-h-11 self-center text-[14px] font-semibold text-muted underline">
        Me déconnecter
      </button>
    </section>
  );
}
