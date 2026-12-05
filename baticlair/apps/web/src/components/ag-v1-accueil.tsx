"use client";

import { Check, Plus, ChevronRight, Package, Search, Sparkles, Timer, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CARTE, LigneZone } from "@/components/ag-v1-commun";
import { PageTitle, Skeleton } from "@/components/ui";
import { CarteAction } from "@/components/ux-kit";
import { api } from "@/lib/api";
import { dansNJours, dateCourte, SIGNATURE, titreCourt, zoneLisible, type AchatV1, type BesoinV1, type EtatV1 } from "@/lib/ag-v1";
import { useResource } from "@/lib/use-resource";

/**
 * Le lien de « Rejoindre » d'un achat : le parcours direct prérempli avec SON produit exact. `achat` verrouille le produit
 * (Greg, 8 novembre 2026 : « je dois pouvoir ajouter des choses mais pas les modifier si c'étaient de vraies demandes
 * d'autres artisans ») : on ajoute sa quantité, on ne change jamais le produit des autres.
 */
export const lienAchat = (a: AchatV1) => `/achats-groupes/nouveau?type=${encodeURIComponent(a.type)}&${Object.entries(a.attributs).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}&reception=${a.reception}&achat=${encodeURIComponent(a.id)}`;

/** Au-delà de 15 articles au catalogue, une recherche (Greg, 5 décembre 2026) ; en dessous, la liste suffit. */
export const RECHERCHE_DES = 15;

/** Mon besoin pour cette référence du catalogue (même produit, mêmes caractéristiques), s'il existe. */
export function monBesoinPour(r: { type: string; attributs: Record<string, string> }, besoins: readonly BesoinV1[]): BesoinV1 | null {
  return besoins.find((b) => b.achat.type === r.type && Object.entries(r.attributs).every(([k, v]) => b.achat.attributs[k] === v)) ?? null;
}

const lienReference = (r: { type: string; attributs: Record<string, string> }) => `/achats-groupes/nouveau?type=${encodeURIComponent(r.type)}&${Object.entries(r.attributs).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}`;

/**
 * L'ONGLET « GROUPÉS » (Greg, 5 décembre 2026, captures iPhone : « rendre les écrans simples ») : en tête, le prochain achat
 * groupé et le département, en petit ; UNE phrase d'explication ; puis la liste des articles du catalogue actif, chacun avec
 * « Ajouter », ou « Déjà ajouté · 2 500 ardoises » qui ouvre la fiche. Une recherche seulement à partir de 15 articles.
 * RÈGLE CHANGÉE : avant, « Prochaines sessions » puis « Regroupements ouverts » (la même liste : un seul regroupement par
 * article et par session), un filtre « Métier », une recherche et la phrase sur l'adresse du profil.
 */
export function AccueilAchatsGroupesV1({ etat }: { etat: EtatV1 }) {
  const [choix, setChoix] = useState(false);
  const [cherche, setCherche] = useState("");
  const fetcher = useCallback((s: AbortSignal) => api<{ achats: AchatV1[]; sessions?: SessionFamille[] }>("/v1/ag/achats", { signal: s }), []);
  const { data } = useResource(fetcher);
  const { data: mes } = useResource(useCallback((s: AbortSignal) => api<{ aFaire: BesoinV1[]; enCours: BesoinV1[] }>("/v1/ag/besoins", { signal: s }).catch(() => ({ aFaire: [], enCours: [] })), []));
  const mesBesoins = mes ? [...mes.aFaire, ...mes.enCours] : [];
  const ajoutes = useSearchParams().get("ajoutes");
  const [confirmation, setConfirmation] = useState(true);
  useEffect(() => {
    if (!ajoutes) return;
    const t = window.setTimeout(() => setConfirmation(false), 6000);
    return () => window.clearTimeout(t);
  }, [ajoutes]);
  const fermerChoix = useCallback(() => setChoix(false), []);
  const familles = data?.sessions ?? [];
  const references = familles.flatMap((f) => f.references.map((r) => ({ ...r, famille: f })));
  const sansAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mots = sansAccent(cherche).split(/\s+/).filter(Boolean);
  const avecRecherche = references.length >= RECHERCHE_DES;
  const prochaine = familles.map((f) => f.prochaineCloture).sort()[0] ?? null;
  // Une phrase pour toutes les familles quand elles ont le même rythme et le même minimum ; sinon, une par famille.
  const unePhrase = familles.length > 0 && familles.every((f) => f.rythme === familles[0]!.rythme && f.minimum === familles[0]!.minimum);
  const phraseDe = (f: SessionFamille) => `${f.rythme}. Les négoces sont consultés dès ${f.minimum} artisans, sinon ton besoin passe à la session suivante.`;
  // Mes besoins qui ne sont pas dans la liste (famille en pause…) : une ligne vers Demandes › Groupées.
  const horsListe = mesBesoins.filter((b) => !references.some((r) => monBesoinPour(r, [b])));

  return (
    <div className="flex flex-col gap-4 lg:mx-auto lg:w-full lg:max-w-[44rem] lg:pb-24">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <PageTitle>Achats groupés</PageTitle>
          {/* Sur ordinateur : un bouton normal dans l'en-tête (Greg, 15 novembre 2026). */}
          <button type="button" onClick={() => setChoix(true)} className="pressable hidden min-h-12 items-center gap-2 rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent lg:inline-flex">
            <Plus size={20} aria-hidden="true" /> Publier un besoin
          </button>
        </div>
        {etat.zone ? <p className="text-[13px] text-muted">{zoneLisible(etat.zone)}</p> : null}
      </div>
      {ajoutes && confirmation ? (
        <p role="status" className="inline-flex items-center gap-2 self-start rounded-full bg-ok-bg px-3 py-1.5 text-[14px] font-semibold text-ok">
          <Check size={16} aria-hidden="true" /> {Number(ajoutes) > 1 ? `${ajoutes} besoins publiés` : "Besoin publié"} · tu décides à la réception de l&apos;offre
        </p>
      ) : null}
      {!etat.zone ? <LigneZone zone={null} /> : null}
      {data === null ? (
        <Skeleton card="h-24" lines={0} label="Chargement des achats groupés…" />
      ) : etat.zone && references.length === 0 ? (
        <p className={`${CARTE} p-4 text-[15px] text-muted`}>Aucun achat groupé n&apos;est ouvert dans ton département pour l&apos;instant.</p>
      ) : references.length ? (
        <>
          {prochaine ? (
            <section aria-label="Prochain achat groupé" className="flex flex-col gap-1">
              <p className="flex items-center gap-2 text-[18px] leading-snug font-extrabold">
                <Timer size={18} aria-hidden="true" className="shrink-0" />
                Prochain achat groupé : {dateCourte(prochaine)} ({dansNJours(prochaine)})
              </p>
              {unePhrase ? <p className="text-[15px] leading-relaxed text-muted">{phraseDe(familles[0]!)}</p> : null}
            </section>
          ) : null}
          {avecRecherche ? (
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-accent">
              <Search size={20} aria-hidden="true" className="shrink-0 text-muted" />
              <span className="sr-only">Chercher un matériau</span>
              <input type="search" enterKeyHint="search" value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Chercher un matériau" className="min-h-11 min-w-0 grow bg-transparent text-[16px] outline-none placeholder:text-muted" />
            </label>
          ) : null}
          {familles.map((f) => {
            const refs = f.references.filter((r) => mots.every((m) => sansAccent(r.libelle).includes(m)));
            if (!refs.length) return null;
            return (
              <section key={f.id} aria-label={f.nom} className="flex flex-col gap-1.5">
                {familles.length > 1 ? (
                  <h2 className="flex flex-wrap items-baseline justify-between gap-x-2 text-[16px] font-extrabold">
                    {f.nom}
                    {f.prochaineCloture !== prochaine ? <span className="text-[13px] font-semibold text-muted">le {dateCourte(f.prochaineCloture)}</span> : null}
                  </h2>
                ) : null}
                <ul aria-label={`Articles : ${f.nom}`} className={`${CARTE} flex flex-col divide-y divide-line`}>
                  {refs.map((r) => {
                    const mien = monBesoinPour(r, mesBesoins);
                    return (
                      <li key={r.id}>
                        <Link href={mien ? `/achats-groupes/besoins/${mien.id}` : lienReference(r)} className="pressable flex min-h-14 items-center gap-3 px-4 py-2.5">
                          <span className="min-w-0 flex-1 text-[16px] leading-snug font-bold break-words">{titreCourt(r.libelle)}</span>
                          {mien ? (
                            <span className="flex shrink-0 items-center gap-1 text-right text-[13.5px] leading-snug font-bold text-ok">
                              <Check size={15} aria-hidden="true" className="shrink-0" />
                              <span>
                                Déjà ajouté
                                <span className="block font-semibold text-ink">{mien.quantite.lisible}</span>
                              </span>
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-accent px-4 py-2 text-[14px] font-extrabold text-on-accent">Ajouter</span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {!unePhrase ? <p className="text-[13px] text-muted">{phraseDe(f)}</p> : null}
              </section>
            );
          })}
        </>
      ) : null}
      {horsListe.length ? (
        <Link href="/demandes?type=groupees" className={`pressable flex min-h-13 items-center gap-3 px-4 py-2.5 ${CARTE}`}>
          <span className="min-w-0 flex-1 text-[15px] font-semibold">
            {horsListe.length} autre{horsListe.length > 1 ? "s" : ""} besoin{horsListe.length > 1 ? "s" : ""} groupé{horsListe.length > 1 ? "s" : ""} en cours
          </span>
          <span className="flex shrink-0 items-center gap-0.5 text-[14px] font-extrabold">
            Voir
            <ChevronRight size={16} aria-hidden="true" />
          </span>
        </Link>
      ) : null}
      <p className="pt-2 text-center text-[13px] text-muted">{SIGNATURE}</p>
      {choix ? <ChoixAjout onFermer={fermerChoix} /> : null}
    </div>
  );
}

/** Les deux façons d'ajouter un matériau (Greg, 8 novembre 2026 : « soit par la liste, soit par l'IA » ; le catalogue est retiré, il y manquera toujours des produits). */
function ChoixAjout({ onFermer }: { onFermer: () => void }) {
  // Au clavier (passe mobile, 15 novembre 2026) : « Échap » ferme, le premier bouton prend le focus à l'ouverture.
  const fermer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    fermer.current?.focus();
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);
  return (
    <div className="fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div role="dialog" aria-modal="true" aria-label="Publier un besoin" onClick={(e) => e.stopPropagation()} className="flex w-full max-w-lg flex-col gap-3 rounded-t-[24px] bg-ground p-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-ink lg:rounded-[24px]">
        <div className="flex items-center justify-between">
          <p className="text-[18px] font-extrabold">Publier un besoin</p>
          <button ref={fermer} type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {/* Lot A : deux actions de même poids, deux à quatre mots chacune, une ligne d'explication au plus. */}
        <CarteAction href="/achats-groupes/quantitatif" icone={Package} titre="Choisir une liste" sous="Dans un quantitatif que tu as déjà." />
        <CarteAction href="/achats-groupes/publier" icone={Sparkles} titre="Créer mon besoin" sous="À la main ou avec l'aide de Mobiiz." />
      </div>
    </div>
  );
}

/** Une famille du catalogue des sessions (Greg, 29 novembre 2026), telle que l'artisan la voit. */
interface SessionFamille {
  id: string;
  nom: string;
  prochaineCloture: string;
  rythme: string;
  minimum: number;
  references: { id: string; libelle: string; type: string; attributs: Record<string, string>; unite: string }[];
}
