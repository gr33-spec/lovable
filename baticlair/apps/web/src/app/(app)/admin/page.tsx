"use client";

import { CircleCheck, DatabaseBackup, Plug, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { CarteChiffre, ChoixPeriode, PERIODES, periodeDe, type CarteTableau, type Periode } from "@/components/admin-tableau";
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
  erreur_artisan: (n) => `${n} erreur${n > 1 ? "s" : ""} technique${n > 1 ? "s" : ""} chez des artisans`,
  groupe_a_valider: (n) => `${n} achat${n > 1 ? "s" : ""} groupé${n > 1 ? "s" : ""} à valider (offres reçues)`,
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
  if (!data) return null;
  // Rien à regarder : on le dit en une ligne verte, pour que l'écran rassure au lieu de laisser deviner.
  if (data.problemes.length === 0) {
    return (
      <p role="status" className="flex min-h-11 items-center gap-2 rounded-[20px] bg-surface px-4 py-3 text-[16px] font-semibold shadow-card">
        <CircleCheck size={20} aria-hidden="true" className="text-ok" /> Rien à regarder pour l&apos;instant.
      </p>
    );
  }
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
  const charger = useCallback((signal: AbortSignal) => api<{ cartes: CarteTableau[]; branchements?: { insee: boolean } }>(`/v1/admin/vue/tableau?periode=${periode}`, { signal }), [periode]);
  const { data, error, reload } = useResource(charger);
  const long = PERIODES.find((p) => p.id === periode)!.long;
  return (
    <>
      <Problemes />
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoixPeriode periode={periode} lien={(p) => `/admin?periode=${p}`} />
        <p className="text-[15px] text-muted">Évolution comparée aux {long} d&apos;avant.</p>
      </div>
      <Section titre="L'essentiel">
        <Grille nom="Chiffres clés" cles={["visiteurs", "inscrits", "abonnes", "mrr"]} cartes={data?.cartes} periode={periode} large />
      </Section>
      <Section titre="Où ils décrochent" phrase={`Les visiteurs, puis les entreprises inscrites sur les ${long}, étape par étape.`}>
        <Parcours periode={periode} />
      </Section>
      <Section titre="Activité">
        <Grille nom="Chiffres de l'activité" cles={["quantitatifs", "demandes", "groupe", "sites"]} cartes={data?.cartes} periode={periode} large />
      </Section>
      <Section titre="Argent">
        <Grille nom="Chiffres de l'argent" cles={["revenus", "resiliations", "cout_ia"]} cartes={data?.cartes} periode={periode} />
      </Section>
      <Section titre="Pas encore branché" phrase="Ces chiffres n'existent pas encore dans Mobiiz : rien n'est inventé à leur place.">
        <PasEncoreBranche insee={data?.branchements?.insee ?? true} />
      </Section>
      <Sante />
    </>
  );
}

function Section({ titre, phrase, children }: { titre: string; phrase?: string; children: React.ReactNode }) {
  return (
    <section aria-label={titre} className="flex flex-col gap-2">
      <h2 className="text-[19px] font-extrabold">{titre}</h2>
      {phrase ? <p className="-mt-1 text-[15px] text-muted">{phrase}</p> : null}
      {children}
    </section>
  );
}

/**
 * Une rangée de cartes : une colonne sur téléphone (grandes cartes faciles à toucher), deux sur tablette, quatre sur grand
 * écran pour les rangées « larges ». La hauteur reste la même pendant le chargement : l'écran ne saute pas.
 */
function Grille({ nom, cles, cartes, periode, large = false }: { nom: string; cles: string[]; cartes: CarteTableau[] | undefined; periode: Periode; large?: boolean }) {
  return (
    <ul aria-label={nom} aria-busy={!cartes} className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${large ? "xl:grid-cols-4" : ""}`}>
      {cles.map((cle, i) => {
        const c = cartes?.find((x) => x.cle === cle);
        return <li key={cle}>{c ? <CarteChiffre c={c} periode={periode} /> : <Skeleton card="h-[132px]" label={i === 0 && !cartes ? "Chargement des chiffres…" : ""} />}</li>;
      })}
    </ul>
  );
}

interface Etape {
  cle: string;
  nombre: number;
}
const ETAPES: Record<string, string> = {
  visiteurs: "Visiteurs du site",
  inscrits: "Inscrits",
  quantitatif: "Ont fait un quantitatif",
  envoi: "Ont demandé des prix à un négoce",
  pro: "Sont passés en Pro",
  site_commence: "Ont commencé leur site",
  site_publie: "Ont publié leur site",
  groupe: "Ont ajouté un besoin au groupé",
};
const pourcent = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

/**
 * OÙ ILS DÉCROCHENT : une barre par étape (la largeur = la part des inscrits), le nombre et le pourcentage ; l'étape où l'on
 * perd le plus de monde est dite en une phrase. Des vraies données de la base, jamais une estimation.
 */
function Parcours({ periode }: { periode: Periode }) {
  const charger = useCallback((signal: AbortSignal) => api<{ etapes: Etape[]; autres: Etape[] }>(`/v1/admin/vue/parcours?periode=${periode}`, { signal }), [periode]);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Skeleton card="h-56" label="Chargement du parcours…" />;
  // La largeur : la part de la plus grande étape (les visiteurs, d'ordinaire) ; « À côté » : la part des inscrits.
  const total = Math.max(0, ...data.etapes.map((e) => e.nombre));
  const inscrits = data.etapes.find((e) => e.cle === "inscrits")?.nombre ?? 0;
  if (total === 0) return <Card className="p-4 text-[16px] text-muted">Aucune visite ni inscription sur cette période.</Card>;
  let pire: { de: string; vers: string; perdus: number } | null = null;
  for (let i = 1; i < data.etapes.length; i++) {
    const perdus = data.etapes[i - 1]!.nombre - data.etapes[i]!.nombre;
    if (perdus > 0 && (!pire || perdus > pire.perdus)) pire = { de: data.etapes[i - 1]!.cle, vers: data.etapes[i]!.cle, perdus };
  }
  const barre = (e: Etape, secondaire = false, base = total) => (
    <li key={e.cle} className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[16px] font-semibold">{ETAPES[e.cle] ?? e.cle}</span>
        <span className="shrink-0 text-[16px] font-bold tabular-nums">
          {e.nombre.toLocaleString("fr-FR")} <span className="text-[14px] font-semibold text-muted">· {pourcent(e.nombre, base)} %</span>
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className={`h-full rounded-full ${secondaire ? "bg-ink/60" : "bg-accent"}`} style={{ width: `${Math.min(100, Math.max(pourcent(e.nombre, base), e.nombre ? 2 : 0))}%` }} />
      </div>
    </li>
  );
  return (
    <Card className="grid grid-cols-1 gap-6 p-4 sm:p-5 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h3 className="text-[16px] font-extrabold">De la visite à l&apos;abonnement</h3>
        <ul className="flex flex-col gap-3">{data.etapes.map((e) => barre(e))}</ul>
        {pire ? (
          <p className="rounded-[16px] bg-ground px-3 py-2 text-[15px]">
            Le plus gros décrochage : <strong>{pire.perdus.toLocaleString("fr-FR")}</strong> entre « {ETAPES[pire.de]?.toLowerCase()} » et « {ETAPES[pire.vers]?.toLowerCase()} ».
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-[16px] font-extrabold">À côté, part des inscrits</h3>
        <ul className="flex flex-col gap-3">{data.autres.map((e) => barre(e, true, inscrits))}</ul>
      </div>
    </Card>
  );
}

/**
 * CE QUI N'EST PAS ENCORE BRANCHÉ (Greg, 18 décembre 2026 : « aucun chiffre inventé ») : chaque mesure absente le dit, avec en
 * une ligne ce qu'il faudrait pour la brancher. Jamais un faux graphique ni une donnée de démonstration.
 */
const NON_BRANCHES = [
  { titre: "Publicité Meta : dépenses et résultats", manque: "Il faudrait relier le compte publicitaire Meta en lecture seule (une clé d'accès à créer par toi)." },
  { titre: "Coût par inscription", manque: "Viendra tout seul une fois la publicité Meta branchée : dépenses divisées par les inscriptions." },
  { titre: "Quantités inhabituelles", manque: "Arrivera avec le lot sécurité du groupé (au-delà du seuil de l'admin, 3 000 m² par défaut, ou plus de 3 fois le quantitatif) : ses alertes s'afficheront dans « À regarder »." },
];
/** La clé INSEE (audit du 18 décembre 2026, paquet 4) : affichée tant que le serveur dit qu'elle n'est pas posée. */
const CLE_INSEE = {
  titre: "Clé INSEE : vérification du nom des entreprises",
  manque: "Il faut créer un compte gratuit sur le portail des API de l'INSEE, s'abonner à l'API Sirene, puis poser la clé dans Vercel (projet baticlair-api, variable INSEE_API_KEY). Sans elle, le nom d'une entreprise n'est pas vérifié auprès de l'INSEE.",
};
function PasEncoreBranche({ insee }: { insee: boolean }) {
  const liste = insee ? NON_BRANCHES : [...NON_BRANCHES, CLE_INSEE];
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {liste.map((n) => (
        <li key={n.titre} className="flex h-full flex-col gap-1 rounded-[20px] border border-dashed border-line p-4">
          <span className="flex items-center gap-2 text-[16px] font-bold">
            <Plug size={18} aria-hidden="true" className="text-muted" /> {n.titre}
          </span>
          <span className="text-[15px] font-semibold text-muted">Pas encore branché</span>
          <span className="text-[15px]">{n.manque}</span>
        </li>
      ))}
    </ul>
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
