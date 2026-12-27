"use client";

import { Bulle, COULEURS_CHAT, EnTeteChat, EtapesIa } from "@/components/chat-mobiiz";

import { Check, FileUp, ListChecks, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";

import type { ApiError, Takeoff } from "@/lib/api";
import { NOM_APP } from "@/lib/nom";

import { figerLaPage } from "../lib/figer-page";

/*
 * §50 « Ce que voit l'artisan » (fondateur, 2026-10-09) : TROIS ÉCRANS, rien d'autre.
 *  1. je dépose mon devis : un bouton ; pendant la lecture, « Je lis ton devis » ; en cas d'échec, la raison et « Réessayer » ;
 *  2. les questions : une par carte, en boutons, groupées par ouvrage, puis « Calculer ma liste » ;
 *  3. ma liste (supply-list.tsx).
 */

// ——— 1. Déposer le devis ———

/**
 * LA SEULE ACTION D'UN NOUVEAU CHANTIER : déposer le PDF. Une grande zone (toucher pour choisir, ou glisser le fichier
 * sur ordinateur), l'animation, une phrase. Le nom, l'adresse et le client viennent du devis.
 */
export function DropZone({
  onFile,
  pending,
  error,
  kind = "devis",
  small = false,
  titre,
  sousTitre,
}: {
  onFile: (file: File) => void;
  pending: boolean;
  error: ApiError | null;
  /** « liste » : « Donne ta liste de matériaux », une photo, un PDF ou une capture de ce que l'artisan a déjà compté. */
  kind?: "devis" | "liste";
  /** Nouveau cap (22 octobre) : le devis passe en petit bouton sous la liste, « Je n'ai qu'un devis ». */
  small?: boolean;
  /** Achat groupé par métier (27 octobre 2026, point 31) : le titre et la phrase du petit bouton. */
  titre?: string;
  sousTitre?: string;
}) {
  const liste = kind === "liste";
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (file: File | undefined) => {
    if (!file || pending) return;
    onFile(file);
    if (input.current) input.current.value = "";
  };
  // §50.1 : un bouton, « Déposer mon devis » (toucher pour choisir, ou glisser le fichier sur ordinateur). Rien d'autre.
  return (
    <section aria-label={liste ? "Dépôt de la liste" : "Dépôt du devis"} className="flex flex-col gap-4">
      {error ? <ErrorNotice error={error} /> : null}
      {/* La liste : une photo (JPEG, PNG, WebP : l'iPhone convertit tout seul) ou un PDF ; le devis : un PDF. */}
      <input
        ref={input}
        id={id}
        type="file"
        aria-label={liste ? "Déposer ma liste" : "Déposer mon devis"}
        accept={liste ? "image/jpeg,image/png,image/webp,application/pdf,.pdf" : "application/pdf,.pdf"}
        className="sr-only"
        disabled={pending}
        onChange={(e) => take(e.target.files?.[0])}
      />
      {small ? (
        // Le petit bouton « Je n'ai qu'un devis » (nouveau cap, 22 octobre) : le parcours du devis reste, en second.
        <label
          htmlFor={id}
          aria-disabled={pending}
          className={`pressable flex min-h-16 cursor-pointer items-center gap-3 rounded-xl bg-surface px-4 py-3 shadow-card focus-within:outline-3 focus-within:outline-accent ${pending ? "pointer-events-none opacity-80" : "active:bg-ground"}`}
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ground text-ink">
            {pending ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <FileUp size={20} aria-hidden="true" />}
          </span>
          <span className="flex flex-col">
            <span className="text-[16px] font-semibold">{pending && liste ? "Je lis ta liste…" : (titre ?? "Je n'ai qu'un devis")}</span>
            <span className="text-[14px] leading-snug text-muted">{sousTitre ?? "On t'avance la liste, sans garantie, tu la peaufines."}</span>
          </span>
        </label>
      ) : (
      <label
        htmlFor={id}
        aria-disabled={pending}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files?.[0]);
        }}
        className={`pressable flex min-h-56 cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed px-6 py-8 text-center focus-within:outline-3 focus-within:outline-accent ${
          over ? "border-accent bg-accent/5" : "border-line bg-surface"
        } ${pending ? "pointer-events-none opacity-80" : ""}`}
      >
        <span className={`flex size-16 items-center justify-center rounded-full ${liste ? "bg-ink text-white" : "bg-accent text-on-accent"}`}>
          {pending ? <Loader2 size={28} className="animate-spin" aria-hidden="true" /> : liste ? <ListChecks size={28} aria-hidden="true" /> : <FileUp size={28} aria-hidden="true" />}
        </span>
        <span className="text-[22px] leading-tight font-extrabold tracking-[-0.02em]">{pending && liste ? "Je lis ta liste…" : liste ? "Donne ta liste de matériaux" : "J'ai un devis"}</span>
        {liste && !pending ? <span className="text-[15px] leading-snug text-muted">Une photo de tes notes, un PDF ou une capture : je la remets au propre.</span> : null}
      </label>
      )}
    </section>
  );
}

// ——— 2. L'analyse ———

/**
 * LE TRAVAIL SE VOIT DANS LA DISCUSSION (Greg, 16 novembre 2026 ; RÈGLE CHANGÉE pour §50.1 : avant, une animation plein
 * écran, le devis au surligneur et des fournitures qui en sortaient) : « N'hésite pas à revoir l'animation, quelque chose
 * de plus neutre et plus moderne », « Étapes visibles pendant le travail (« Lecture… », « Vérification… ») ». Le même
 * écran que les questions : la discussion Mobiiz, une phrase dans une bulle, et l'étape en cours, dépliable. Ce sont les
 * vraies phases du serveur (la lecture, puis le calcul), jamais une barre qui ferait semblant d'avancer. Plein écran,
 * par-dessus le menu ; le retour laisse le travail continuer (le serveur prévient quand c'est prêt).
 */
function DiscussionEnCours({ region, phrase, etape, detail, children }: { region: string; phrase: string; etape: string; detail: string; children?: ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const previous = figerLaPage();
    return () => {
      previous();
    };
  }, []);
  return (
    <section aria-label={region} className="fixed top-0 left-0 z-[45] flex h-dvh w-full flex-col overflow-hidden text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <EnTeteChat onFermer={() => router.push("/chantiers?vue=suivi")} libelleFermer="Revenir à mes listes" titreEnTexte />
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-3 overflow-y-auto px-3 py-4">
        <Bulle de="mobiiz">
          <h2 aria-live="polite" className="rounded-[22px] rounded-bl-md px-4 py-2.5 text-[16px] leading-snug font-semibold text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
            {phrase}
          </h2>
        </Bulle>
        <EtapesIa etapes={[{ cle: etape, titre: etape, detail }]} fini={false} />
        {children}
      </div>
    </section>
  );
}

/**
 * UNE SEULE TRANSITION DOUCE (Greg, 6 décembre 2026, iPhone : « un ou deux à-coups entre la validation d'un devis et l'écran
 * d'analyse »). Un devis validé ouvre « Je lis ton devis » tout de suite, et l'adresse de la demande porte `lecture=1` : tant
 * que la page charge (le chantier, ses documents, sa lecture), c'est ce même écran qui reste, jamais un squelette ni une roue.
 */
export function lectureAnnoncee(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("lecture") === "1";
}

/** Au-delà, « Je lis ton devis » devient « Gros devis, j'y suis encore… » (décision du fondateur, 2026-10-13). */
export const LECTURE_LONGUE_MS = 30_000;

/**
 * LES LIGNES UNE PAR UNE (Greg, 17 novembre 2026 : « affiche les lignes dès qu'elles sont lues, pour que l'attente se voie
 * comme une liste qui se construit »). Sous l'étape « Lecture… », les lignes du devis déjà lues, dans l'ordre, avec les
 * mots du devis (le serveur ne donne que ce qu'il y retrouve). Une photo ou un scan : seulement leur nombre. Ce n'est pas
 * encore la liste de matériaux : elle vient après les questions et le calcul.
 */
function LignesLues({ lignes, total }: { lignes: readonly string[]; total: number }) {
  const fin = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    fin.current?.scrollIntoView({ block: "nearest" });
  }, [lignes.length]);
  if (total <= 0) return null;
  const titre = `${total} ligne${total > 1 ? "s" : ""} lue${total > 1 ? "s" : ""}`;
  return (
    <div role="group" aria-label="Lignes déjà lues" className="ml-10 rounded-2xl border border-[var(--chat-trait)] px-4 py-3">
      <p aria-live="polite" className="text-[13px] font-semibold text-[var(--chat-texte)] opacity-70">
        {titre}
      </p>
      {lignes.length > 0 ? (
        <ul className="mt-2 flex flex-col gap-1.5">
          {lignes.map((ligne, i) => (
            <li key={`${i}-${ligne}`} ref={i === lignes.length - 1 ? fin : null} className="flex items-start gap-2 text-[14px] leading-snug text-[var(--chat-texte)]">
              <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#FED206]" />
              <span className="min-w-0 break-words">{ligne}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function AnalysisScreen({ lignes = [], total = 0 }: { lignes?: readonly string[]; total?: number } = {}) {
  // Décision du fondateur (2026-10-13, « Je lis ton devis » longtemps, « plus rien ne se passe ») : passé 30 s, la phrase
  // dit que la lecture continue ; toujours une seule phrase (§50.1).
  const [longue, setLongue] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLongue(true), LECTURE_LONGUE_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <DiscussionEnCours region="Analyse du devis" phrase={longue ? "Gros devis, j'y suis encore…" : "Je lis ton devis"} etape="Lecture…" detail="Je lis ton document ligne par ligne. Tu peux revenir à tes listes : je te préviens quand c'est prêt.">
      <LignesLues lignes={lignes} total={total} />
    </DiscussionEnCours>
  );
}

// ——— Prévenir l'artisan quand c'est prêt ———

/**
 * Quand l'artisan a regardé ailleurs, l'onglet change de titre et, si la page tourne encore, elle montre la
 * notification elle-même. Le SERVEUR envoie la même (Web Push, même étiquette : une seule s'affiche) : c'est elle qui
 * arrive téléphone verrouillé ou application fermée.
 */
export function notifyReady(title: string, body: string, tag: string): void {
  if (typeof document === "undefined") return;
  if (!document.hidden) return;
  document.title = `✓ ${title}`;
  const restore = () => {
    document.title = NOM_APP;
    document.removeEventListener("visibilitychange", restore);
  };
  document.addEventListener("visibilitychange", restore);
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options = { body, tag, icon: "/icon-192.png", data: { url: window.location.href } };
  // Sur téléphone, une notification passe par le service worker ; sur ordinateur, directement.
  const sw = "serviceWorker" in navigator ? navigator.serviceWorker.getRegistration("/sw.js") : Promise.resolve(undefined);
  void sw
    .then((reg) => (reg ? reg.showNotification(title, options) : void new Notification(title, options)))
    .catch(() => undefined);
}

// ——— 4. Le calcul ———

/** Après « Calculer ma liste » : la même discussion, une phrase et l'étape du calcul (les quantités sont calculées par le code, avec les règles du métier). */
export function CalculScreen() {
  return <DiscussionEnCours region="Calcul de la liste" phrase="Je prépare ta liste" etape="Vérification des quantités…" detail="Chaque quantité est calculée avec les règles du métier, à partir de ton document et de tes réponses." />;
}

/**
 * LE RÉCAPITULATIF (Greg, 16 novembre 2026 : « À la fin : récapitulatif court dans la discussion, puis un bouton "Voir ma
 * liste" qui ouvre l'écran de liste habituel (le même que la saisie à la main) »). Toujours la même discussion : combien
 * d'articles, d'où ils viennent (dits, calculés, à vérifier), et un seul bouton. Rien n'est envoyé d'ici.
 */
/** Ce que Mobiiz répond à une phrase dite (la fiche chantier) : sa phrase, et les boutons d'un doute s'il en a un. */
export type ReponseDire = { texte: string; boutons: string[] };

/**
 * LE CONTRÔLE AVANT L'ENVOI, SUR L'ÉCRAN DE LA LISTE (Greg, 29 novembre 2026) : quand l'envoi est bloqué, sa question précise
 * en haut de la liste, et ses boutons, comme toute question ; un toucher règle la fiche, la liste se recalcule.
 */
export function DouteAvantEnvoi({ doute, onChoisir }: { doute: { question: string; boutons: string[]; cerveau?: boolean }; onChoisir: (libelle: string) => Promise<ReponseDire | null> }) {
  const [occupe, setOccupe] = useState(false);
  const [rate, setRate] = useState(false);
  return (
    <section role="alert" aria-label={doute.cerveau ? "Mobiiz te demande" : "À régler avant l'envoi"} className="mb-3 flex flex-col gap-3 rounded-[20px] border-l-4 border-[var(--color-mark-warn)] bg-surface p-4 shadow-card">
      <p className="text-[13px] font-bold tracking-wide text-muted uppercase">{doute.cerveau ? "Mobiiz te demande" : "À régler avant l'envoi"}</p>
      <p className="text-[16px] leading-snug font-semibold">{doute.question.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0")}</p>
      <div role="group" aria-label={doute.question} className="flex flex-wrap gap-2">
        {doute.boutons.map((b, i) => (
          <Button
            key={b}
            variant={i === 0 ? "primary" : "secondary"}
            pending={occupe}
            onClick={() => {
              setOccupe(true);
              setRate(false);
              void onChoisir(b)
                .catch(() => {
                  setRate(true);
                  return null;
                })
                .finally(() => setOccupe(false));
            }}
          >
            {b}
          </Button>
        ))}
      </div>
      {rate ? <p className="text-[14px] text-muted">Ça n&apos;est pas passé. Réessaie dans un instant.</p> : null}
    </section>
  );
}

/** La carte « Lots repérés » ne se montre que pour un devis de plus d'un lot, tant que l'artisan n'a pas dit « C'est bon ». */
export function lotsAConfirmer(takeoff: Takeoff): boolean {
  return (takeoff.lots?.length ?? 0) > 1 && !takeoff.lotsConfirmes;
}

/**
 * §52, LA CARTE « LOTS REPÉRÉS » (directive du fondateur, 2026-10-13) : après la lecture, les lots que l'IA a repérés
 * (« Lots repérés : Électricité · VMC · Sanitaire »), un bouton par lot pour le retirer, « Ajouter un lot », puis
 * « C'est bon ». Un lot retiré rend ses lignes au lot principal : rien ne disparaît de la liste. Il reste toujours un lot.
 */
export function LotsCard({ takeoff, pending, error, onConfirm }: { takeoff: Takeoff; pending: boolean; error: ApiError | null; onConfirm: (metiers: string[]) => void }) {
  const [lots, setLots] = useState(() => (takeoff.lots ?? []).map((l) => ({ metier: l.metier, libelle: l.libelle })));
  const [adding, setAdding] = useState(false);
  const ajoutables = (takeoff.metiersAjoutables ?? []).filter((m) => !lots.some((l) => l.metier === m.metier));
  return (
    <section aria-label="Parties du devis" className="flex flex-col gap-3">
      {error ? <ErrorNotice error={error} /> : null}
      <div className="flex flex-col gap-3 rounded-xl bg-surface p-4 shadow-card">
        <h3 className="font-display text-[17px] font-extrabold tracking-[-0.01em]">Parties du devis : {lots.map((l) => l.libelle).join(" · ")}</h3>
        <p className="text-[14px] leading-snug text-muted">Une liste par partie du devis. Retire une partie en trop, ajoute celle qui manque.</p>
        {(takeoff.lotsNonLus ?? []).map((phrase) => (
          <p key={phrase} role="status" className="rounded-2xl bg-warn-bg px-3 py-2 text-[14px] font-semibold text-warn">
            {phrase}
          </p>
        ))}
        <ul className="flex flex-wrap gap-2">
          {lots.map((l) => (
            <li key={l.metier}>
              <button
                type="button"
                disabled={lots.length < 2 || pending}
                onClick={() => setLots((prev) => prev.filter((x) => x.metier !== l.metier))}
                aria-label={`Retirer la partie ${l.libelle}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-ground px-4 text-[15px] font-bold disabled:opacity-60"
              >
                {l.libelle}
                {lots.length > 1 ? <X size={16} aria-hidden="true" className="text-muted" /> : null}
              </button>
            </li>
          ))}
        </ul>
        {adding ? (
          <div role="group" aria-label="Ajouter une partie" className="flex flex-wrap gap-2">
            {ajoutables.map((m) => (
              <button
                key={m.metier}
                type="button"
                onClick={() => {
                  setLots((prev) => [...prev, m]);
                  setAdding(false);
                }}
                className="inline-flex min-h-11 items-center rounded-2xl bg-surface px-4 text-[15px] font-bold shadow-card"
              >
                {m.libelle}
              </button>
            ))}
          </div>
        ) : ajoutables.length > 0 ? (
          <Button variant="ghost" className="self-start px-0" disabled={pending} onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            Ajouter une partie
          </Button>
        ) : null}
        <Button variant="secondary" pending={pending} onClick={() => onConfirm(lots.map((l) => l.metier))}>
          <Check size={18} aria-hidden="true" />
          C&apos;est bon
        </Button>
      </div>
    </section>
  );
}
