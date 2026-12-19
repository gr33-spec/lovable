"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { formule, jour, jourEtHeure, metier, PUCE } from "@/components/admin-vue";
import { BackButton, Card, ErrorNotice, INPUT, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Artisan {
  id: string;
  entreprise: string;
  metiers: string[];
  departement: string | null;
  formule: string;
  paiementRefuse: boolean;
  codePromo: string | null;
  inscritLe: string;
  derniereConnexion: string | null;
  ville: string | null;
  email: string | null;
  telephone: string | null;
  suspendu: boolean;
}
const FILTRES = [
  { id: "", texte: "Tous" },
  { id: "payant", texte: "Pro (payant)" },
  { id: "gratuit", texte: "Gratuit" },
  { id: "echec", texte: "Paiement refusé" },
];
const TRIS = [
  { id: "", texte: "Dernières inscriptions" },
  { id: "connexion", texte: "Dernières connexions" },
];
const INSCRITS = [
  { id: "", texte: "Toutes dates" },
  { id: "7j", texte: "7 jours" },
  { id: "30j", texte: "30 jours" },
  { id: "90j", texte: "90 jours" },
  { id: "plus", texte: "Plus ancien" },
];

/** LA LISTE DES ARTISANS (Greg, 14 novembre 2026) : une seule barre de recherche et quelques filtres simples. */
export default function AdminArtisansPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/artisans" />
      <PorteAdmin>
        <Suspense fallback={<Spinner />}>
          <DernieresConnexions />
          <Liste />
        </Suspense>
      </PorteAdmin>
    </div>
  );
}

function Liste() {
  const params = useSearchParams();
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState(params.get("formule") ?? "");
  const [departement, setDepartement] = useState("");
  const [inscrit, setInscrit] = useState("");
  const [tri, setTri] = useState("");
  const recents = params.get("recents") === "1";
  const charger = useCallback(
    (signal: AbortSignal) => {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (filtre) p.set("formule", filtre);
      if (/^(\d{2,3}|2[ab])$/i.test(departement.trim())) p.set("departement", departement.trim().toUpperCase());
      if (inscrit) p.set("inscrit", inscrit);
      else if (recents) p.set("recents", "1");
      if (tri) p.set("tri", tri);
      return api<{ total: number; items: Artisan[] }>(`/v1/admin/vue/artisans${p.size ? `?${p}` : ""}`, { signal });
    },
    [q, filtre, departement, inscrit, recents, tri],
  );
  const { data, error, reload } = useResource(charger);
  return (
    <>
      <input type="search" aria-label="Rechercher un artisan" placeholder="Nom, e-mail, téléphone, SIRET, ville" value={q} onChange={(e) => setQ(e.target.value)} className={INPUT} />
      <div role="group" aria-label="Filtrer par formule" className="flex flex-wrap gap-2">
        {FILTRES.map((f) => (
          <button key={f.id} type="button" aria-pressed={filtre === f.id} onClick={() => setFiltre(f.id)} className={PUCE(filtre === f.id)}>
            {f.texte}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="filtre-departement" className="text-[15px] font-semibold">
          Département
        </label>
        <input id="filtre-departement" inputMode="numeric" maxLength={3} placeholder="22" value={departement} onChange={(e) => setDepartement(e.target.value)} className={`${INPUT} w-24`} />
      </div>
      <div role="group" aria-label="Filtrer par date d'inscription" className="flex flex-wrap gap-2">
        {INSCRITS.map((f) => (
          <button key={f.id} type="button" aria-pressed={inscrit === f.id} onClick={() => setInscrit(f.id)} className={PUCE(inscrit === f.id)}>
            {f.texte}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Trier" className="flex flex-wrap gap-2">
        {TRIS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tri === t.id} onClick={() => setTri(t.id)} className={PUCE(tri === t.id)}>
            {t.texte}
          </button>
        ))}
      </div>
      {recents && !inscrit ? <p className="text-[15px] text-muted">Inscrits depuis 7 jours.</p> : null}
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      {!data && !error ? <Spinner /> : null}
      {data ? (
        <>
          <p role="status" className="text-[15px] text-muted">
            {data.total} artisan{data.total > 1 ? "s" : ""}
          </p>
          {data.items.length === 0 ? (
            <Card className="p-5 text-[16px]">Aucun artisan ne correspond.</Card>
          ) : (
            <ul aria-label="Artisans" className="flex flex-col gap-2">
              {data.items.map((a) => (
                <li key={a.id}>
                  <Link href={`/admin/artisans/${a.id}`} className="pressable flex flex-col gap-1 rounded-[20px] bg-surface p-4 shadow-card">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="text-[17px] font-extrabold">
                        {a.entreprise || "Sans nom"}
                        {a.suspendu ? <span className="ml-2 rounded-full border border-danger px-2 py-0.5 align-middle text-[12px] font-bold text-danger">Suspendu</span> : null}
                      </span>
                      <span className={`text-[14px] font-bold ${a.paiementRefuse ? "text-danger" : ""}`}>
                        {formule(a.formule)}
                        {a.paiementRefuse ? " · paiement refusé" : ""}
                      </span>
                    </span>
                    <span className="text-[14px] text-muted">
                      {[a.metiers.map(metier).join(", ") || "Métier non dit", a.ville ?? null, a.departement ? `Département ${a.departement}` : "Département non dit", a.codePromo ? `Code ${a.codePromo}` : null].filter(Boolean).join(" · ")}
                    </span>
                    {a.email || a.telephone ? <span className="text-[14px] break-all text-muted">{[a.email, a.telephone].filter(Boolean).join(" · ")}</span> : null}
                    <span className="text-[14px] text-muted">
                      Inscrit le {jour(a.inscritLe)} · Dernière connexion : {jourEtHeure(a.derniereConnexion)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </>
  );
}

interface Connexion {
  le: string;
  vuLe: string;
  personne: string | null;
  email: string;
  companyId: string | null;
  entreprise: string | null;
  appareil: string;
}

/**
 * « VOIR QUI S'EST CONNECTÉ » (Greg, 14 décembre 2026) : les dernières connexions des artisans, la plus récente d'abord
 * (qui, quelle entreprise, quand, vu pour la dernière fois, sur quel appareil) ; 10 affichées, « Voir plus » jusqu'à 100.
 * Chaque ligne ouvre la fiche de l'entreprise. Consultation notée au journal de l'admin.
 */
function DernieresConnexions() {
  const charger = useCallback((signal: AbortSignal) => api<{ items: Connexion[] }>("/v1/admin/vue/connexions", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [tout, setTout] = useState(false);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return null;
  const visibles = tout ? data.items : data.items.slice(0, 10);
  return (
    <details open className="rounded-[20px] bg-surface p-4 shadow-card">
      <summary className="cursor-pointer text-[17px] font-extrabold">Dernières connexions</summary>
      {data.items.length === 0 ? (
        <p className="mt-3 text-[15px] text-muted">Personne ne s&apos;est encore connecté.</p>
      ) : (
        <ul aria-label="Dernières connexions" className="mt-3 flex flex-col divide-y divide-line">
          {visibles.map((c, i) => {
            const contenu = (
              <>
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-[16px] font-bold">{c.entreprise || "Sans nom d'entreprise"}</span>
                  <span className="text-[14px] font-semibold">{jourEtHeure(c.le)}</span>
                </span>
                <span className="text-[14px] break-all text-muted">{[c.personne, c.email].filter(Boolean).join(" · ")}</span>
                <span className="text-[14px] text-muted">
                  {c.appareil}
                  {c.vuLe !== c.le ? ` · vu pour la dernière fois ${jourEtHeure(c.vuLe)}` : ""}
                </span>
              </>
            );
            return (
              <li key={`${c.le}-${i}`}>
                {c.companyId ? (
                  <Link href={`/admin/artisans/${c.companyId}`} className="flex min-h-11 flex-col gap-0.5 py-2.5">
                    {contenu}
                  </Link>
                ) : (
                  <div className="flex flex-col gap-0.5 py-2.5">{contenu}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!tout && data.items.length > 10 ? (
        <button type="button" onClick={() => setTout(true)} className="mt-2 min-h-11 text-[15px] font-semibold underline">
          Voir plus ({data.items.length})
        </button>
      ) : null}
    </details>
  );
}

