"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { jour } from "@/components/admin-vue";
import { BackButton, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface Article {
  article: string;
  chantiers: number;
  entreprises: number;
  produit: string | null;
  catalogue: "actif" | "pause" | null;
}

const ETAT: Record<NonNullable<Article["catalogue"]>, { texte: string; classe: string }> = {
  actif: { texte: "Déjà en groupé", classe: "bg-ok-bg text-ok" },
  pause: { texte: "Au catalogue, en pause", classe: "bg-ground text-muted" },
};

/**
 * LES ARTICLES LES PLUS FRÉQUENTS (Greg, 29 novembre 2026 : « pour que je choisisse le prochain article à mettre en
 * groupé »). Tirés des listes envoyées aux négoces ces 12 derniers mois ; un article compte une fois par chantier. Des
 * comptes seulement : jamais un nom d'entreprise ni de chantier, ni une quantité, ni un prix.
 */
export default function AdminArticlesPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/articles" />
      <PorteAdmin>
        <Articles />
      </PorteAdmin>
    </div>
  );
}

function Articles() {
  const charger = useCallback((signal: AbortSignal) => api<{ depuis: string; listes: number; articles: Article[]; propositions?: { texte: string; departement: string | null; le: string }[] }>("/v1/admin/vue/articles", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [q, setQ] = useState("");
  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (data?.articles ?? []).filter((a) => !t || a.article.toLowerCase().includes(t));
  }, [data, q]);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const propositions = data.propositions ?? [];
  return (
    <>
      {/* « Proposer un article » (Greg, 7 décembre 2026) : ce que les artisans demandent, avec leur département, jamais leur nom. */}
      <section aria-label="Articles proposés par les artisans" className="flex flex-col gap-2">
        <h2 className="text-[18px] font-extrabold">Proposés par les artisans</h2>
        {propositions.length === 0 ? (
          <p className="text-[15px] text-muted">Aucun article proposé pour le moment.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {propositions.map((p, i) => (
              <li key={`${p.le}-${i}`}>
                <Card className="flex flex-col gap-0.5 p-4">
                  <p className="text-[16px] font-bold break-words">{p.texte}</p>
                  <p className="text-[14px] text-muted">
                    Le {jour(p.le)}
                    {p.departement ? ` · département ${p.departement}` : ""}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <h2 className="pt-2 text-[18px] font-extrabold">Dans les listes envoyées</h2>
      <p className="text-[15px] text-muted">
        Tirés des listes envoyées aux négoces depuis le {jour(data.depuis)} : {data.listes} chantier{data.listes > 1 ? "s" : ""}. Un article compte une fois par chantier.
      </p>
      <label className="flex flex-col gap-1.5">
        <span className="text-[15px] font-semibold">Chercher un article</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="gouttière, zinc, crochet…"
          className="min-h-12 rounded-2xl border-2 border-ink/20 bg-surface px-4 text-[16px] outline-none focus-visible:border-ink"
        />
      </label>
      {data.articles.length === 0 ? <p className="text-[15px]">Aucune liste envoyée pour le moment.</p> : null}
      {data.articles.length > 0 && visibles.length === 0 ? <p className="text-[15px]">Aucun article ne correspond.</p> : null}
      <ol aria-label="Articles les plus fréquents" className="flex flex-col gap-2">
        {visibles.map((a) => (
          <li key={a.article}>
            <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 p-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-[16px] font-bold break-words">{a.article}</p>
                <p className="text-[14px] text-muted">
                  {a.chantiers} chantier{a.chantiers > 1 ? "s" : ""} · {a.entreprises} entreprise{a.entreprises > 1 ? "s" : ""}
                  {a.produit ? "" : " · pas encore lisible par les achats groupés"}
                </p>
              </div>
              {a.catalogue ? <span className={`rounded-full px-3 py-1 text-[14px] font-bold ${ETAT[a.catalogue].classe}`}>{ETAT[a.catalogue].texte}</span> : null}
            </Card>
          </li>
        ))}
      </ol>
      <p className="text-[15px]">
        Pour mettre un article en groupé :{" "}
        <Link href="/admin/sessions-groupees" className="font-semibold underline underline-offset-4">
          Achats groupés : catalogue et sessions
        </Link>
        .
      </p>
    </>
  );
}
