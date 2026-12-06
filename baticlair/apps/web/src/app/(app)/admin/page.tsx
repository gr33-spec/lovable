"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, DatabaseBackup, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback } from "react";
import { PorteAdmin } from "@/components/porte-admin";
import { RaccourcisAdmin } from "@/components/admin-vue";
import { BackButton, Card, ErrorNotice, PageTitle, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Carte {
  cle: string;
  valeur: number;
  avant: number;
  reference: string;
  lien: string;
}
interface Probleme {
  type: string;
  nombre: number;
  lien: string;
}
const TITRES: Record<string, string> = { inscrits: "Inscrits", payants: "Abonnés payants", gratuit: "En Gratuit", revenus: "Revenus du mois", inscriptions_semaine: "Inscriptions de la semaine", negoces: "Négoces inscrits" };
const PROBLEMES: Record<string, (n: number) => string> = {
  signalement: (n) => `${n} bug${n > 1 ? "s" : ""} signalé${n > 1 ? "s" : ""} à regarder`,
  paiement_refuse: (n) => `${n} paiement${n > 1 ? "s" : ""} refusé${n > 1 ? "s" : ""}`,
  erreur_serveur: (n) => `${n} erreur${n > 1 ? "s" : ""} serveur depuis 24 heures`,
  negoce_a_verifier: (n) => `${n} négoce${n > 1 ? "s" : ""} en attente de vérification`,
};
const nombre = (cle: string, n: number) => (cle === "revenus" ? `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} €` : n.toLocaleString("fr-FR"));

/**
 * L'ACCUEIL DE L'ESPACE ADMIN (Greg, 14 novembre 2026 : « un écran d'accueil, tout accessible en 3 clics maximum ») : six
 * grosses cartes avec leur tendance, chacune mène à sa liste ; un bandeau rouge en haut UNIQUEMENT s'il y a un problème.
 */
export default function AdminAccueilPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/" />
      <PageTitle>Espace admin</PageTitle>
      <PorteAdmin>
        <Accueil />
      </PorteAdmin>
    </div>
  );
}

function Tendance({ c }: { c: Carte }) {
  const ecart = c.valeur - c.avant;
  const pct = c.avant > 0 ? Math.round((ecart / c.avant) * 100) : null;
  const Icone = ecart > 0 ? ArrowUpRight : ecart < 0 ? ArrowDownRight : ArrowRight;
  const signe = ecart > 0 ? "+" : ecart < 0 ? "−" : "";
  const texte = ecart === 0 ? "Pareil" : `${signe}${nombre(c.cle, Math.abs(ecart))}${pct !== null ? ` (${signe}${Math.abs(pct)} %)` : ""}`;
  return (
    <span className={`flex items-center gap-1 text-[14px] font-semibold ${ecart > 0 ? "text-ok" : ecart < 0 ? "text-danger" : "text-muted"}`}>
      <Icone size={16} aria-hidden="true" />
      {texte}
      <span className="font-normal text-muted">{c.reference}</span>
    </span>
  );
}

function Accueil() {
  const charger = useCallback((signal: AbortSignal) => api<{ cartes: Carte[]; problemes: Probleme[] }>("/v1/admin/vue/accueil", { signal }), []);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      {data.problemes.length > 0 ? (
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
      ) : null}
      <RaccourcisAdmin ici="/admin" />
      <ul aria-label="Chiffres clés" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.cartes.map((c) => (
          <li key={c.cle}>
            <Link href={c.lien} aria-label={`${TITRES[c.cle] ?? c.cle} : ${nombre(c.cle, c.valeur)}. Voir la liste`} className="pressable flex h-full flex-col gap-1 rounded-[20px] bg-surface p-5 shadow-card">
              <span className="text-[15px] font-semibold text-muted">{TITRES[c.cle] ?? c.cle}</span>
              <span className="font-display text-[40px] leading-none font-extrabold">{nombre(c.cle, c.valeur)}</span>
              <Tendance c={c} />
            </Link>
          </li>
        ))}
      </ul>
      <Sante />
      <Card className="flex flex-col gap-1 p-4">
        <p className="text-[15px] font-semibold text-muted">Le reste de l&apos;espace admin</p>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {[
            { href: "/admin/sessions-groupees", texte: "Achats groupés : catalogue et sessions" },
            { href: "/admin/pilotage", texte: "Tableau de bord détaillé" },
            { href: "/admin/signalements", texte: "Signalements" },
            { href: "/admin/pages-publiques", texte: "Pages publiques" },
            { href: "/admin/liste-attente", texte: "Métiers et départements des inscrits" },
            { href: "/admin/prevenir", texte: "Prévenir les inscrits" },
            { href: "/admin/invitations", texte: "Invitations" },
            { href: "/admin/parrainage", texte: "Parrainage" },
            { href: "/admin/supervision", texte: "Supervision" },
            { href: "/admin/promos", texte: "Codes promo" },
            { href: "/admin/articles", texte: "Articles les plus fréquents" },
            { href: "/admin/corrections", texte: "Corrections les plus fréquentes" },
            { href: "/admin/catalogue", texte: "Catalogue" },
            { href: "/admin/emails", texte: "E-mails mis de côté" },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="flex min-h-11 items-center text-[16px] font-semibold underline underline-offset-4">
              {l.texte}
            </Link>
          ))}
        </div>
      </Card>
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
