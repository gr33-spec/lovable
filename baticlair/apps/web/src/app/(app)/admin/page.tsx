"use client";

import { DatabaseBackup, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { CarteChiffre, ChoixPeriode, PERIODES, periodeDe, type CarteTableau } from "@/components/admin-tableau";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Card, ErrorNotice, Skeleton, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Probleme {
  type: string;
  nombre: number;
  lien: string;
}
const PROBLEMES: Record<string, (n: number) => string> = {
  signalement: (n) => `${n} bug${n > 1 ? "s" : ""} signalé${n > 1 ? "s" : ""} à regarder`,
  paiement_refuse: (n) => `${n} paiement${n > 1 ? "s" : ""} refusé${n > 1 ? "s" : ""}`,
  erreur_serveur: (n) => `${n} erreur${n > 1 ? "s" : ""} serveur depuis 24 heures`,
  negoce_a_verifier: (n) => `${n} négoce${n > 1 ? "s" : ""} en attente de vérification`,
  quantite_inhabituelle: (n) => `${n} quantité${n > 1 ? "s" : ""} inhabituelle${n > 1 ? "s" : ""} dans un groupé ouvert`,
};

/**
 * LA VUE D'ENSEMBLE, PREMIÈRE PAGE DE L'ADMIN (Greg, 9 décembre 2026, « inspirée de RevenueCat ») : le bandeau rouge
 * seulement s'il y a un problème, le choix de la période (7 j, 28 j, 90 j, 12 mois), dix cartes chiffrées avec leur courbe et
 * leur évolution (un toucher ouvre le détail), puis la santé de la sauvegarde. REMPLACE les six cartes du 14 novembre et la
 * liste « Le reste de l'espace admin » (le menu par thème, en haut de chaque page, la remplace).
 */
export default function AdminAccueilPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/" />
      <EnteteAdmin href="/admin" />
      <PorteAdmin>
        <Suspense fallback={<Spinner />}>
          <VueDEnsemble />
        </Suspense>
      </PorteAdmin>
    </div>
  );
}

function Problemes() {
  const charger = useCallback((signal: AbortSignal) => api<{ problemes: Probleme[] }>("/v1/admin/vue/accueil", { signal }), []);
  const { data } = useResource(charger);
  if (!data || data.problemes.length === 0) return null;
  return (
    <section role="alert" aria-label="Problèmes à regarder" className="flex flex-col gap-1 rounded-[20px] bg-danger-bg p-4 text-danger">
      <p className="flex items-center gap-2 text-[16px] font-extrabold">
        <TriangleAlert size={20} aria-hidden="true" /> À regarder
      </p>
      <ul className="flex flex-col">
        {data.problemes.map((p) => (
          <li key={p.type}>
            <Link href={p.lien} className="flex min-h-11 items-center text-[16px] font-semibold underline underline-offset-4">
              {PROBLEMES[p.type]?.(p.nombre) ?? `${p.nombre} à regarder`}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function VueDEnsemble() {
  const periode = periodeDe(useSearchParams().get("periode"));
  const charger = useCallback((signal: AbortSignal) => api<{ cartes: CarteTableau[] }>(`/v1/admin/vue/tableau?periode=${periode}`, { signal }), [periode]);
  const { data, error, reload } = useResource(charger);
  const long = PERIODES.find((p) => p.id === periode)!.long;
  return (
    <>
      <Problemes />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoixPeriode periode={periode} lien={(p) => `/admin?periode=${p}`} />
        <p className="text-[15px] text-muted">Évolution comparée aux {long} d&apos;avant.</p>
      </div>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      {/* La hauteur reste la même pendant le chargement (une case par carte) : l'écran ne saute pas quand on change de période. */}
      <ul aria-label="Chiffres clés" aria-busy={!data} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data
          ? data.cartes.map((c) => (
              <li key={c.cle}>
                <CarteChiffre c={c} periode={periode} />
              </li>
            ))
          : Array.from({ length: 10 }, (_, i) => (
              <li key={i}>
                <Skeleton card="h-[132px]" label={i === 0 ? "Chargement des chiffres…" : ""} />
              </li>
            ))}
      </ul>
      <Sante />
    </>
  );
}

interface Rapport {
  statut: "reussie" | "echec" | "absente";
  recuLe: string;
  etape: string | null;
  tables: number | null;
  lignes: number | null;
  octets: number | null;
  lien: string | null;
}
interface EtatSauvegarde {
  derniere: Rapport | null;
  derniereReussie: Rapport | null;
  enRetard: boolean;
  dernierEssai: Rapport | null;
}
const quand = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Europe/Paris" }).replace(":", " h ");
const taille = (o: number) => (o >= 1_048_576 ? `${(o / 1_048_576).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);
const detail = (r: Rapport) => [r.tables != null ? `${r.tables} tables` : null, r.lignes != null ? `${r.lignes.toLocaleString("fr-FR")} lignes` : null, r.octets != null ? taille(r.octets) : null].filter(Boolean).join(" · ");

/**
 * LA CARTE « SANTÉ » (Greg, 6 décembre 2026) : l'état de la sauvegarde de nuit, lu de `GET /v1/admin/sauvegarde` (aucune
 * donnée nouvelle) : la dernière nuit, la dernière réussite, le retard (plus de 36 heures sans réussite), le dernier essai
 * de l'alerte. Rouge seulement quand il y a quelque chose à regarder ; le lien ouvre l'exécution chez GitHub.
 */
function Sante() {
  const charger = useCallback((signal: AbortSignal) => api<EtatSauvegarde>("/v1/admin/sauvegarde", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const titre = (
    <h2 className="flex items-center gap-2 text-[17px] font-extrabold">
      <DatabaseBackup size={20} aria-hidden="true" /> Santé : sauvegarde de nuit
    </h2>
  );
  if (error) {
    return (
      <Card className="flex flex-col gap-2 p-5">
        {titre}
        <ErrorNotice error={error} onRetry={reload} />
      </Card>
    );
  }
  if (!data) {
    return (
      <Card className="flex flex-col gap-2 p-5">
        {titre}
        <Spinner />
      </Card>
    );
  }
  const d = data.derniere;
  const aRegarder = data.enRetard || (d !== null && d.statut !== "reussie");
  const phrase = !d
    ? "Pas encore branchée : aucune sauvegarde reçue pour l'instant."
    : d.statut === "reussie"
      ? `Dernière nuit : réussie le ${quand(d.recuLe)}.`
      : d.statut === "echec"
        ? `Dernière nuit : échec le ${quand(d.recuLe)}${d.etape ? `, à l'étape « ${d.etape} »` : ""}.`
        : `Dernière nuit : aucune sauvegarde n'a tourné (constaté le ${quand(d.recuLe)}).`;
  return (
    <section aria-label="Santé : sauvegarde de nuit" className={`flex flex-col gap-2 rounded-[20px] p-5 shadow-card ${aRegarder ? "bg-danger-bg text-danger" : "bg-surface"}`}>
      {titre}
      <p className="text-[16px] font-semibold">{phrase}</p>
      {d && d.statut === "reussie" && detail(d) ? <p className="text-[15px] text-muted">{detail(d)}</p> : null}
      {data.enRetard ? <p className="text-[16px] font-semibold">Plus de 36 heures sans sauvegarde réussie : regarde GitHub › Actions › « Sauvegarde de la base ».</p> : null}
      {d && d.statut !== "reussie" ? (
        <p className="text-[15px]">{data.derniereReussie ? `Dernière réussite : le ${quand(data.derniereReussie.recuLe)}.` : "Aucune réussite reçue jusqu'ici."}</p>
      ) : null}
      {d?.lien && aRegarder ? (
        <a href={d.lien} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-[16px] font-semibold underline underline-offset-4">
          Voir l&apos;exécution chez GitHub
        </a>
      ) : null}
      {data.dernierEssai ? <p className={`text-[14px] ${aRegarder ? "" : "text-muted"}`}>Dernier essai de l&apos;alerte : le {quand(data.dernierEssai.recuLe)}.</p> : null}
    </section>
  );
}
