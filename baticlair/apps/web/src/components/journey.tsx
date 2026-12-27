"use client";

import { BarreSaisie, Bulle, COULEURS_CHAT, EnTeteChat, EtapesIa, PHRASES_REFLEXION, Puce, Reflexion, TexteMobiiz, useChampDicte, useFil, useZoneVisible } from "@/components/chat-mobiiz";
import { BoutonMonChantier, FeuilleMonChantier, PanneauMonChantier } from "./mon-chantier";
import { BoutonPhoto, ChampDePiece, FilDuChantier, NoteDuFil, PieceJointe, useEnvoiDePiece } from "./fil-du-chantier";
import { avantLeFil, useDiscussionDuChantier, type MessageDuChantier, type QuantitatifDit } from "@/lib/discussion-chantier";
import { useVersMesQuantitatifs } from "@/lib/history";
import { api } from "@/lib/api";
import { useDictee } from "@/lib/dictee";
import { changementDeFaconnage, interpreterReponsesNumerotees, reponseMalEntendue, mesureApresLeCompte, phraseNotee, phraseNoteeDe, questionDeMesure, surfaceDeDeuxLongueurs, type ReponseInterpretee } from "@baticlair/domain";
import { lecteurDeTaille } from "../../../../packages/domain/src/referential/tailles-de-fenetre";
import { fenetreDuCouvreur, questionEnMotsSimples } from "../../../../packages/domain/src/assistant/questions-simples";
import { CONVERSATION_OUVERTE, deverrouillerLaVoix, ModeConversation } from "@/components/mode-conversation";
import { horsPerimetreALaSuite, perimetreDuMessage, reponseHorsSujet } from "../../../../packages/domain/src/assistant/hors-sujet";
import { Check, ChevronDown, FileUp, ListChecks, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";
import { QUESTION_DE_MODELE, ReferencesCatalogue, useReferencesCatalogue } from "@/components/references-catalogue";
import type { ApiError, Takeoff } from "@/lib/api";
import { NOM_APP } from "@/lib/nom";
import { PREFIXE_QUANTITATIF_EN_COURS, type DonneesQuantitatifEnCours } from "@/lib/quantitatifs-en-cours";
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

/** Les boutons d'un doute, dans le fil d'une discussion : seulement sous le dernier message de Mobiiz. */
function BoutonsDuDoute({ boutons, onChoisir, disabled }: { boutons: readonly string[]; onChoisir: (libelle: string) => void; disabled?: boolean }) {
  return (
    <div role="group" aria-label="Choisis" className="flex flex-wrap gap-2 pl-10">
      {boutons.map((b) => (
        <Puce key={b} disabled={disabled} onClick={() => onChoisir(b)}>
          {b}
        </Puce>
      ))}
    </div>
  );
}


// ——— 3. Les questions de comptoir ———

/**
 * §48.2 / §48.4 : TOUT ce qui manque pour calculer se demande ICI, en une fois, AU BOUTON (ni texte ni micro sur cet
 * écran). Après la sortie de la liste, plus aucune question : ce qui reste sans réponse est clos au calcul et la ligne
 * sort orange. Cinq familles :
 *  - « ce que le devis ne dit pas » : les questions du calcul (format, développé, façonnage pièce par pièce…) ;
 *  - « comme d'habitude ? » : les habitudes établies de l'entreprise ;
 *  - « je pars sur… » : les hypothèses du calcul (rampant, pente, liteaux…), la valeur prise par défaut est marquée ;
 *  - « déjà sur place ? » : liteaux, écran, voliges d'un ouvrage en dépose / repose ;
 *  - « consommables de pose » : UNE question (§49.1.4), seuls ceux des lignes écrites entrent dans la liste.
 */
type QuestionKind = "decision" | "habit" | "assumption" | "onsite" | "ajout";

interface CounterQuestion {
  key: string;
  kind: QuestionKind;
  text: string;
  options: { label: string; value: string }[];
  unit: string | null;
  /** De quoi parle la question (la ligne du devis), en petit au-dessus. */
  about: string | null;
  hint: string | null;
  /** Une valeur sans boutons proposés : elle se règle au plus / moins (jamais au clavier). */
  numeric: boolean;
  /** §50.2 : l'ouvrage sous lequel la carte se range (« Gouttière zinc », « Couverture zinc à joint debout »). */
  group: string;
  /**
   * Retour du fondateur (2026-10-10) : « quand l'application ne sait pas, elle demande et laisse de quoi écrire ». Une valeur
   * (pente, entraxe, développé) ou un modèle (tuile) qui n'est pas dans les boutons s'écrit sous « Autre ».
   */
  free?: "number" | "text" | "written";
  /** Le nom de la donnée d'une habitude (« Épaisseur du zinc ») : l'habitude dit toujours ce qu'elle concerne. */
  nom?: string;
  /** Hypothèse = question (Greg, 5 décembre 2026) : le bouton de la saisie libre dit « Non, je donne les dimensions ». */
  autre?: string;
  /** La valeur prise sans réponse (hypothèse dite, habitude) : marquée sur son bouton. */
  usual: string | null;
}

export interface CounterAnswers {
  /** `valeur: null` : la question retirée par l'artisan (la poubelle), partie sans réponse. */
  reponses: { question: string; valeur: string | null; unite?: string }[];
  ajouts: { id: string; reponse: "oui" | "non" }[];
  retraits?: string[];
}

type Given = { value: string; label: string; custom?: boolean };

/** Ce qui s'écrit sous « Autre » : un modèle (produit, question du comptoir), ou une valeur qui a son unité. */
function freeOf(key: string, kind: string | null, unit: string | null, options: readonly { value: string }[], named = false): CounterQuestion["free"] {
  // Un modèle, ou une qualité qui se nomme (l'ardoise, l'aspect du zinc, une teinte) : les boutons ne sont que les plus courants.
  // §51.2 : une donnée qu'une relecture a ouverte se répond en écrivant.
  if (key.startsWith("fiche:")) return "written";
  if (named || /^(?:engine:)?product:/.test(key) || kind === "choose_product" || kind === "confirm_product" || key.startsWith("comptoir:")) return "text";
  // Une valeur chiffrée à boutons (« 30° · 35° · 45° ») : toute autre valeur s'écrit, dans son unité.
  if (unit && unit !== "u" && options.length > 0 && options.every((o) => /^\d+(?:[.,]\d+)?$/.test(o.value))) return "number";
  // §51.2 et §51.4 : un choix du calcul (le façonnage) a aussi « Autre » ; ce qui s'y écrit est relu par l'IA, qui met la
  // fiche à jour. Pas pour oui / non (consommables).
  // Temps deux (directive du fondateur, 2026-10-12) : « Autre » PARTOUT où il y a des boutons, consommables compris.
  if (/^(?:engine:)?(?:param|fiche):/.test(key) && options.length > 0) return "written";
  if (options.length > 0) return "text";
  return undefined;
}

/** La question consommables du moteur (§49.1 point 4). */
const CONSUMABLES_KEY = "param:consommables";

const ONSITE = /\b(liteaux?|contre-?liteaux?|[ée]cran|pare-?pluie|hpv|voliges?|voligeage)\b/i;
const REWORK = /\b(d[ée]pose|repose|r[ée]fection|r[ée]novation|reprise)\b/i;

/** Les questions de comptoir d'un quantitatif lu, rangées par famille. */
export function counterQuestions(takeoff: Takeoff): CounterQuestion[] {
  const groupOf = ouvrageOf(takeoff);
  const decisions: CounterQuestion[] = takeoff.view.decisions
    .filter((d) => d.question)
    .map((d) => {
      const q = d.question!;
      const engine = d.key.startsWith("engine:") || q.key.startsWith("param:");
      return {
        key: d.key,
        // §49.4 : la question consommables (oui / non) a son bloc, « Consommables de pose ».
        kind: q.key === CONSUMABLES_KEY ? "ajout" : "decision",
        text: engine ? d.text.replace(/ Cela change la commande :.*$/, "") : d.text,
        options: q.options,
        unit: q.unit,
        about: engine ? null : d.title,
        hint: q.hint,
        numeric: q.kind === "param" && q.options.length === 0,
        // L'apprentissage validé (Greg, 30 novembre 2026) : la réponse validée par l'admin, marquée « le plus courant ».
        usual: takeoff.courants?.[d.key] ?? null,
        // Le nom de la donnée (« Taille des crochets »), pour une question courte (Greg, 6 décembre 2026).
        ...(engine && d.title && !d.title.includes(":") && d.title.trim().split(/\s+/).length <= 5 ? { nom: d.title } : {}),
        ...(q.autre ? { free: "text" as const, autre: q.autre } : freeOf(q.key, q.kind, q.unit, q.options, q.named) ? { free: freeOf(q.key, q.kind, q.unit, q.options, q.named)! } : {}),
        group: q.key === CONSUMABLES_KEY ? CONSUMABLES_GROUP : groupOf({ key: q.key, lineIds: d.lineIds }),
      };
    });
  const asked = new Set(decisions.map((d) => d.key.replace(/^engine:/, "")));
  const habits: CounterQuestion[] = (takeoff.habits ?? []).map((h) => ({ key: h.key, kind: "habit", text: h.question, nom: h.nom ?? h.question.replace(/\s*\?\s*$/, ""), options: h.options, unit: h.unit, about: null, hint: null, numeric: false, usual: h.value, group: groupOf({ key: h.key, lineIds: [] }), ...(freeOf(h.key, null, h.unit, h.options) ? { free: freeOf(h.key, null, h.unit, h.options)! } : {}) }));
  for (const h of habits) asked.add(h.key);
  // Les hypothèses à boutons (param ou produit) : « je pars sur 5,5 m de rampant », la valeur prise est marquée.
  // Une seule question sur le lieu du chantier (couvreur testeur, 28 novembre 2026 : « Ton chantier est où ? » puis
  // « Situation du chantier ? ») : la zone se demande, la situation reste une hypothèse dite, modifiable sur sa ligne
  // (comme le dit la fiche : « un défaut affiché, modifiable, jamais une question »).
  const zoneDemandee = asked.has("param:zone") || takeoff.purchase.assumptions.some((a) => a.key === "param:zone" && a.choices.length > 1);
  const assumptions: CounterQuestion[] = takeoff.purchase.assumptions
    .filter((a) => /^(param|product):/.test(a.key) && a.choices.length > 1 && !asked.has(a.key) && !(zoneDemandee && a.key === "param:situation"))
    .map((a) => {
      // La valeur dite (« 5,5 », « standard ») retrouvée parmi les boutons, quelle que soit sa graphie (§49.2.5 : elle part
      // comme confirmée au calcul).
      const plain = (t: string) => t.toLowerCase().replace(",", ".").trim();
      const said = plain(a.value);
      // « un tous les 50 cm » (la valeur dite par la fiche) = le bouton « Tous les 50 cm » (Greg, 12 décembre 2026 : sans ce
      // rapprochement, l'espacement des crochets sortait de la carte et se posait en question).
      const usual = a.choices.find((c) => plain(c.label) === said || plain(c.value) === said || plain(c.label).startsWith(said) || plain(c.label).startsWith(`${said} `) || said.endsWith(plain(c.label)))?.value ?? null;
      const unit = a.key.startsWith("param:") ? a.unit : null;
      const free = freeOf(a.key, null, unit, a.choices, a.named);
      return { key: a.key, kind: "assumption", text: `${a.label} ?`, nom: a.label, options: a.choices, unit, about: null, hint: a.note, numeric: false, usual, group: groupOf({ key: a.key, lineIds: [] }), ...(free ? { free } : {}) };
    });
  // §48.2 : en dépose / repose, ce qui sert de support est peut-être déjà sur place.
  const rework = takeoff.lines.some((l) => REWORK.test(l.designation));
  const onsite: CounterQuestion[] = rework
    ? takeoff.purchase.toBuy
        .filter((b) => ONSITE.test(b.label))
        .map((b) => ({
          key: `onsite:${b.key}`,
          kind: "onsite",
          text: `${b.label} : à fournir, ou déjà sur place ?`,
          options: [
            { label: "À fournir", value: "fournir" },
            { label: "Déjà sur place", value: "place" },
          ],
          unit: null,
          about: null,
          hint: b.quantity,
          numeric: false,
          usual: null,
          group: groupOf({ key: b.key, lineIds: b.lineIds, itemKey: b.key }),
        }))
    : [];
  const ajouts: CounterQuestion[] = takeoff.purchase.suggestions.map((s) => ({
    key: `ajout:${s.key}`,
    kind: "ajout",
    text: `${s.label}${s.quantity ? ` (${s.quantity})` : ""}`,
    options: [
      { label: "Oui", value: "oui" },
      { label: "Non", value: "non" },
    ],
    unit: null,
    about: null,
    hint: null,
    numeric: false,
    usual: null,
    group: CONSUMABLES_GROUP,
  }));
  // Greg, 30 novembre 2026 : la commune du chantier, pour la livraison, en dernier ; elle s'écrit, elle ne bloque jamais.
  const l = takeoff.purchase.livraison;
  const livraison: CounterQuestion[] = l
    ? [{ key: l.key, kind: "decision", text: l.text, options: [], unit: null, about: null, hint: null, numeric: false, usual: null, free: "text", group: "Livraison" }]
    : [];
  return [...decisions, ...habits, ...assumptions, ...onsite, ...ajouts, ...livraison];
}

const CONSUMABLES_GROUP = "Consommables";
const SITE_GROUP = "Le chantier";

/**
 * §50.2 : l'ouvrage d'une question, lu dans la liste déjà calculée : la ligne du devis qu'elle concerne, sinon l'ouvrage
 * nommé dans sa clé (« param:faconnage@bandes-zinc »), sinon le chantier en entier (pente, zone).
 */
function ouvrageOf(takeoff: Takeoff) {
  const groups = takeoff.purchase.screen.groups;
  const byWork = (work: string) =>
    groups.find((g) => g.key === work) ?? groups.find((g) => g.key.startsWith(work) || work.startsWith(g.key)) ?? takeoff.purchase.groups.find((g) => g.key === work || work.startsWith(g.key));
  return ({ key, lineIds, itemKey }: { key: string; lineIds: readonly string[]; itemKey?: string }): string => {
    const byLine = lineIds.length > 0 ? groups.find((g) => g.rows.some((r) => r.lineIds.some((id) => lineIds.includes(id)))) : undefined;
    if (byLine) return byLine.label;
    const byItem = itemKey ? groups.find((g) => g.rows.some((r) => r.itemKey === itemKey)) : undefined;
    if (byItem) return byItem.label;
    const work = /@([^:@]+)$/.exec(key)?.[1];
    const found = work ? byWork(work) : undefined;
    if (found) return found.label;
    const param = /^(?:engine:)?param:([a-z0-9_]+)/.exec(key)?.[1];
    if (param) {
      // Une donnée d'un seul ouvrage de ce devis (« développé » de la gouttière) se range sous lui.
      const owners = groups.filter((g) => g.rows.some((r) => r.decisionKey?.includes(param)));
      if (owners.length === 1) return owners[0]!.label;
    }
    return SITE_GROUP;
  };
}

/**
 * Ce qui part au calcul : ce que l'artisan a touché, et les valeurs de « Je pars sur ces valeurs » qu'il a vues sans les
 * changer : il les CONFIRME en lançant le calcul (§49.2.5 : une ligne reste orange tant qu'un défaut non confirmé la porte).
 */
export function counterAnswers(questions: readonly CounterQuestion[], given: Readonly<Record<string, Given>>, retired: ReadonlySet<string> = new Set()): CounterAnswers {
  const out: Required<CounterAnswers> = { reponses: [], ajouts: [], retraits: [] };
  for (const q of questions) {
    // Retour du fondateur (2026-10-12) : une question retirée part sans réponse ; sa ligne reste orange, réglée dans la liste.
    if (retired.has(q.key)) {
      if (q.kind !== "ajout" && q.kind !== "onsite") out.reponses.push({ question: q.key, valeur: null });
      continue;
    }
    const g = given[q.key] ?? (q.kind === "assumption" && q.key.startsWith("param:") && q.usual !== null ? { value: q.usual, label: q.usual } : undefined);
    if (!g) continue;
    if (q.kind === "ajout" && !q.key.startsWith("ajout:")) out.reponses.push({ question: q.key, valeur: g.value, unite: q.unit || "u" });
    else if (q.kind === "ajout") out.ajouts.push({ id: q.key.slice("ajout:".length), reponse: g.value === "oui" ? "oui" : "non" });
    else if (q.kind === "onsite") {
      if (g.value === "place") out.retraits.push(q.key.slice("onsite:".length));
    } else if (q.unit !== null && (q.numeric || q.kind === "habit" || (q.kind === "assumption" && q.key.startsWith("param:")))) out.reponses.push({ question: q.key, valeur: g.value, unite: q.unit || "u" });
    else out.reponses.push({ question: q.key, valeur: g.value });
  }
  return out;
}

/** §49.4 : le façonnage d'une pièce de zinguerie écrite est obligatoire avant le calcul (même règle que l'API). */
const mandatory = (q: CounterQuestion) => /^(?:engine:)?param:faconnage(?:@|$)/.test(q.key);

/**
 * Retour du fondateur (2026-10-12) : « Il faut mettre le voyant rouge avec une phrase là où il y a le problème. » Un refus du
 * serveur nomme la réponse fautive (`reponses.N.valeur`) : la phrase va sur la carte de cette question.
 */
function cardErrors(error: ApiError | null, sent: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of error?.details ?? []) {
    const n = /^reponses\.(\d+)(?:\.|$)/.exec(d.path)?.[1];
    const key = n !== undefined ? sent[Number(n)] : undefined;
    if (!key || out.has(key)) continue;
    const max = /<=\s*(\d+)/.exec(d.message)?.[1];
    out.set(key, max ? `Réponse trop longue : ${max} caractères au plus.` : "Cette réponse ne passe pas : choisis un bouton ou réécris-la.");
  }
  return out;
}

/** Annoncée une seule fois dans le fil, avant la première question du zinc. */
const PHRASE_ZINC = "Je vais calculer tes feuilles de zinc, pièce par pièce.";



/** Une réponse d'un toucher (une question, une valeur) : elle se range avec ses voisines dans une seule bulle. */
const estReponseSimple = (m: { de: string; cle?: string; id?: string; carte?: unknown }) => m.de === "moi" && Boolean(m.cle) && !m.id && !m.carte;

/** Les réponses simples à la suite, à partir de la i-ème. */
function suiteDeReponses<M extends { de: string; cle?: string; id?: string }>(messages: readonly M[], i: number): { m: M; i: number }[] {
  const out: { m: M; i: number }[] = [];
  for (let j = i; j < messages.length && estReponseSimple(messages[j]!); j++) out.push({ m: messages[j]!, i: j });
  return out;
}

/** « Agrafe · zinc havraise · 11 cm · 50 cm » : une bulle, chaque morceau se rouvre d'un toucher. */
function BulleDeReponses({ reponses, onReprendre }: { reponses: { texte: string; cle: string; ouvrable: boolean; question?: string | null }[]; onReprendre: (cle: string) => void }) {
  // Check UX, point 11 (Greg, 8 décembre 2026) : chaque réponse rappelle à quoi elle répond (la question courte, en petit),
  // et une réponse passée ne ressemble plus à un bouton : le texte est un message, « Modifier » un petit lien à côté.
  // Avant : « Agrafe · zinc havraise · 11 cm », chaque morceau étant lui-même le bouton.
  return (
    <div data-reponses className="flex max-w-[82%] flex-col gap-1.5 self-end rounded-[22px] rounded-br-md px-4 py-2.5 text-left text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
      {reponses.map((r, k) => (
        <p key={`${r.cle}:${k}`} className="flex flex-col leading-snug">
          {r.question ? <span className="text-[13px] font-medium text-[#111111]/70">{r.question.replace(/\s*\?$/, "")} ?</span> : null}
          <span className="flex flex-wrap items-baseline gap-x-2 text-[16px] whitespace-pre-line">
            <span>{r.texte}</span>
            {r.ouvrable ? (
              <button type="button" onClick={() => onReprendre(r.cle)} aria-label={`Modifier ma réponse : ${r.texte}`} className="inline-flex min-h-11 min-w-11 items-center text-[14px] font-semibold underline underline-offset-2">
                Modifier
              </button>
            ) : null}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Ce que garde le brouillon d'une discussion de questions. */
type BrouillonQuestions = DonneesQuantitatifEnCours & { messages: MessageQuestions[]; given: Record<string, Given>; retired: string[]; habitudesOk: boolean };

type MessageQuestions = { de: "mobiiz" | "moi"; texte: string; /** La carte des habitudes validée : ses lignes, chacune se rouvre d'un toucher. */ carte?: { cle: string; texte: string }[]; /** Les boutons d'un doute de la fiche chantier, sous ce message. */ boutons?: string[]; cle?: string; /** Un message libre (écrit ou dicté) : son repère et les questions qu'il a réglées, pour le rouvrir d'un toucher. */ id?: string; cles?: string[]; /** Mobiiz a demandé quelque chose : il attend la réponse avant la question suivante. */ attend?: boolean; /** Une photo ou un devis ajouté à la discussion (Greg, 24 décembre 2026). */ piece?: { nom: string; type: string }; /** Un geste à la main dans « Mon chantier » : une note au milieu du fil. */ note?: boolean };

/** Les morceaux d'une réponse écrite (même découpe que le moteur) : pour savoir s'il reste du texte que le code n'a pas rangé. */
const morceauxDe = (texte: string) => texte.split(/\n|;|,(?!\d)|\bet\b/).map((m) => m.trim()).filter(Boolean).length;

/**
 * UN SEUL ÉCRAN, LA DISCUSSION (Greg, 16 novembre 2026 ; RÈGLE CHANGÉE : avant, une conversation en haut et les mêmes
 * questions en cartes dessous, « réponds avec les numéros »). Tout se passe dans le fil, comme l'assistant : UNE question à
 * la fois dans une bulle de Mobiiz, ses boutons juste dessous ; l'artisan touche un bouton OU répond au clavier ou à la
 * voix dans la barre du bas, toujours. Sa réponse s'affiche comme son message, les boutons disparaissent, la question
 * suivante arrive. Une réponse brève, ou plusieurs d'un coup, est lue par le sens et par l'ordre (le code d'abord, puis le
 * serveur et son IA pour ce qui reste) ; Mobiiz confirme en UNE ligne et ne pose que ce qui manque. Quand tout est
 * répondu, « Calculer ma liste » est proposé dans le fil. Le serveur revalide tout au calcul.
 */
export function QuestionsScreen({ takeoff, pending, error, onSubmit, onReponses, onDire, ouverture, projectId, quantitatifId, onMaj }: { projectId?: string; /** Le quantitatif : son fil et sa fiche se relisent du serveur (Greg, 24 décembre 2026). */ quantitatifId?: string; /** Un geste à la main dans « Mon chantier », une pièce ajoutée : le quantitatif recalculé. */ onMaj?: (q: QuantitatifDit) => void; takeoff: Takeoff; pending: boolean; error: ApiError | null; onSubmit: (answers: CounterAnswers) => void; onReponses?: (reponses: NonNullable<CounterAnswers["reponses"]>) => void; /** « Ajoute un Velux », « retire les chatières » : à tout moment (Greg, 28 novembre 2026). Rend la phrase de ce qui est fait. */ onDire?: (texte: string) => Promise<ReponseDire | null>; /** Le cerveau de Mobiiz a déjà répondu (après une dictée) : sa phrase ouvre la discussion, avec les boutons de sa question. */ ouverture?: { message: string | null; boutons: string[] } }) {
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : depuis la conversation, « Retour » mène à la liste des quantitatifs (avant, le
  // 8 décembre : l'écran d'où l'on venait). Le retour du téléphone, depuis cette liste, ramène dans la conversation.
  const retourDuChat = useVersMesQuantitatifs();
  const duServeur = useMemo(() => counterQuestions(takeoff), [takeoff]);
  const toit = chantierDeToit(takeoff);
  // Une question déjà répondue et partie au serveur n'est plus dans sa liste : on la garde ici, pour que « toucher une de
  // ses réponses la rouvre » marche jusqu'au calcul (Greg, 16 novembre 2026).
  const [memoire, setMemoire] = useState<readonly CounterQuestion[]>(duServeur);
  const [vues, setVues] = useState(duServeur);
  if (vues !== duServeur) {
    setVues(duServeur);
    const cles = new Set(duServeur.map((q) => q.key));
    setMemoire((m) => [...m.filter((q) => !cles.has(q.key)), ...duServeur]);
  }
  const questions = useMemo(() => {
    const cles = new Set(duServeur.map((q) => q.key));
    return [...memoire.filter((q) => !cles.has(q.key)), ...duServeur];
  }, [memoire, duServeur]);
  // §50.2 : dans l'ordre où l'ouvrage arrive ; le chantier et les consommables à la fin.
  const ordonnees = useMemo(() => {
    const order = [...new Set(questions.map((q) => q.group))].sort((a, b) => Number(a === SITE_GROUP || a === CONSUMABLES_GROUP) - Number(b === SITE_GROUP || b === CONSUMABLES_GROUP) || Number(a === CONSUMABLES_GROUP) - Number(b === CONSUMABLES_GROUP));
    // Le mot du couvreur (Greg, 19 décembre 2026) : sur un toit, jamais « fenêtre » seul, « fenêtre de toit ».
    const mot = (t: string) => (toit ? fenetreDuCouvreur(t) : t);
    return order
      .flatMap((group) => questions.filter((q) => q.group === group))
      .map((q) => {
        const simple = questionEnMotsSimples(q.key, q.text, q.options, q.nom);
        return { ...q, simple: { texte: mot(simple.texte), options: simple.options.map((o) => ({ ...o, label: mot(o.label) })) } };
      });
  }, [questions, toit]);
  const [given, setGiven] = useState<Record<string, Given>>(() => {
    // « Comme d'habitude » : la réponse habituelle est déjà prise, elle se dit en une ligne et se change d'un tap.
    const start: Record<string, Given> = {};
    for (const q of questions) {
      if (q.kind !== "habit" || q.usual === null) continue;
      const o = q.options.find((x) => x.value === q.usual);
      if (o) start[q.key] = { value: o.value, label: o.label };
    }
    return start;
  });
  const [retired, setRetired] = useState<ReadonlySet<string>>(() => new Set());
  // HABITUDES À VALIDER (Greg, 6 décembre 2026, iPhone : « 9 cm, comme d'habitude », puis « Tes crochets font quelle
  // taille ? », puis 11 cm retenu). RÈGLE CHANGÉE : avant, une bulle « …, comme d'habitude » par habitude, et les valeurs par
  // défaut posées une à une → tout ce que Mobiiz prend sans que le devis ou la dictée le dise (une habitude de l'entreprise,
  // une valeur par défaut à boutons) est sur UNE carte, avant les vraies questions : « Je pars sur tes habitudes, tu
  // confirmes ? », une ligne par donnée avec « Modifier », puis « Oui, c'est bon ». Validé ou modifié, jamais redemandé.
  // « Autre » sur une ligne de la carte (une pente de 38°) : la donnée quitte la carte et se pose comme une vraie question,
  // avec sa case « Autre », juste après « Oui, c'est bon ».
  const [horsCarte, setHorsCarte] = useState<ReadonlySet<string>>(() => new Set());
  const aConfirmer = useMemo(() => ordonnees.filter((q) => (q.kind === "habit" || q.kind === "assumption") && q.usual !== null && q.options.some((o) => o.value === q.usual) && !horsCarte.has(q.key)), [ordonnees, horsCarte]);
  const [habitudesOk, setHabitudesOk] = useState(false);
  const [aModifier, setAModifier] = useState<string | null>(null);
  const aDesHabitudes = aConfirmer.some((q) => q.kind === "habit");
  const carteEnAttente = !habitudesOk && aConfirmer.some((q) => !retired.has(q.key));
  const [messages, setMessages] = useState<MessageQuestions[]>(() => {
    // Greg, 22 novembre 2026 : « J'ai lu ton devis » seulement s'il y a vraiment un devis ; sinon, la liste de l'artisan.
    const lu = takeoff.devisLu === false ? "J'ai ta liste." : "J'ai lu ton devis.";
    // Greg, 12 décembre 2026 : jamais d'explication avant la question (avant : « Il me manque quelques infos… »).
    const tete = lu;
    const premier: MessageQuestions = ouverture?.message ? { de: "mobiiz", texte: ouverture.message, ...(ouverture.boutons.length ? { boutons: ouverture.boutons } : {}) } : { de: "mobiiz", texte: tete };
    return [premier];
  });
  const [reflexion, setReflexion] = useState(false);
  const [autre, setAutre] = useState(false);
  // « Ma liste · 5 articles » (Greg, 16 novembre 2026) : la liste se construit sous les yeux de l'artisan ; le bandeau
  // l'ouvre à tout moment, chaque article avec son origine.
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : « Mon chantier » = la fiche et la liste, modifiables d'un geste (avant : « Ma liste », en lecture).
  const [listeOuverte, setListeOuverte] = useState(false);
  const lignesDeListe = takeoff.purchase.toBuy.length + takeoff.purchase.toQuote.length;
  const champ = useChampDicte();
  // LA DICTÉE DANS LA CASE (Greg, 27 novembre 2026, essai sur iPhone : « on répond aux questions en un toucher ») :
  // RÈGLE CHANGÉE : la dictée en bulle du 22 novembre (onde, chrono, envoi à l'arrêt) est retirée des questions ; le texte
  // s'écrit dans la case pendant qu'on parle, et rien ne part avant « Envoyer ». L'onde vit au départ d'un quantitatif.
  const dictee = useDictee(champ.surVoix);
  const microTouche = useRef(false);
  const numeroMessage = useRef(0);
  // UNE QUESTION À LA FOIS (faux couvreur G1-r8, 4 décembre 2026) : tant que la question de Mobiiz (ses boutons, en tête du
  // fil) attend sa réponse, aucune question de l'écran ne se pose et rien ne se calcule. Avant : « Surface du toit ? »
  // arrivait sous « 17 m, c'est la longueur ou les bacs ? ».
  const doute = Boolean(ouverture?.boutons.length);
  const enAttente = doute || carteEnAttente;
  // Une valeur par défaut (hypothèse de la fiche) ne se pose JAMAIS en question (Greg, 12 décembre 2026 : « Espacement des
  // crochets ? » après la carte) : elle est sur la carte, ou elle reste une ⓘ modifiable sur sa ligne. Seule une donnée que
  // l'artisan a choisi de « Modifier » sur la carte (hors carte) se pose.
  const restantes = enAttente ? [] : ordonnees.filter((q) => !given[q.key] && !retired.has(q.key) && (q.kind !== "assumption" || horsCarte.has(q.key)));
  const courante = restantes[0] ?? null;
  const dernier = messages[messages.length - 1];
  const attendReponse = dernier?.de === "mobiiz" && dernier.attend === true;
  const longueursDites = useRef<{ ouvrage: string; valeur: string }[]>([]);
  useEffect(() => {
    const q = courante;
    if (!q || q.unit !== "m" || !/hauteur|longueur/.test(q.key)) return;
    const ou = q.key.split("@")[1] ?? "";
    const dite = longueursDites.current.find((d) => !d.ouvrage || !ou || d.ouvrage === ou);
    if (!dite) return;
    longueursDites.current = longueursDites.current.filter((d) => d !== dite);
    setGiven((prev) => ({ ...prev, [q.key]: { value: dite.valeur, label: `${dite.valeur.replace(".", ",")} m` } }));
    setMessages((m) => [...m, { de: "mobiiz", texte: `${q.simple.texte.replace(/\s*\?$/, "")} : ${dite.valeur.replace(".", ",")} m, comme tu l'as dit.` }]);
  }, [courante]);
  // LA DISCUSSION SE GARDE (Greg, 6 décembre 2026 : un retour arrière par erreur, et il a dû chercher son quantitatif).
  // Chaque geste s'écrit en brouillon sur le serveur (« quantitatif:<id> ») ; en revenant, la discussion reprend exactement
  // où elle était, et l'accueil montre « Quantitatif en cours · … · N questions restantes ». Le calcul lancé, il s'efface.
  const cleBrouillon = projectId ? `${PREFIXE_QUANTITATIF_EN_COURS}${takeoff.id}` : null;
  const [brouillonLu, setBrouillonLu] = useState(cleBrouillon === null);
  const brouillonFini = useRef(false);
  useEffect(() => {
    if (!cleBrouillon) return;
    const c = new AbortController();
    api<{ brouillon: { donnees: BrouillonQuestions } | null }>(`/v1/brouillons/un?cle=${encodeURIComponent(cleBrouillon)}`, { signal: c.signal })
      .then((r) => {
        const d = r.brouillon?.donnees;
        if (d?.version === 1 && Array.isArray(d.messages)) {
          setMessages(d.messages);
          setGiven(d.given ?? {});
          setRetired(new Set(d.retired ?? []));
          setHabitudesOk(Boolean(d.habitudesOk));
        }
      })
      .catch(() => undefined)
      .finally(() => !c.signal.aborted && setBrouillonLu(true));
    return () => c.abort();
  }, [cleBrouillon]);
  const questionsRestantes = ordonnees.filter((q) => !given[q.key] && !retired.has(q.key)).length;
  useEffect(() => {
    if (!cleBrouillon || !brouillonLu || brouillonFini.current) return;
    const t = setTimeout(() => {
      if (brouillonFini.current) return;
      const donnees: BrouillonQuestions = { version: 1, restantes: questionsRestantes, messages: messages.slice(-80), given, retired: [...retired], habitudesOk };
      void api("/v1/brouillons", { method: "PUT", body: { cle: cleBrouillon, type: "liste", titre: "Quantitatif en cours", url: `/chantiers/${projectId}`, etape: Math.min(20, Math.max(1, questionsRestantes)), donnees } }).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [cleBrouillon, brouillonLu, projectId, questionsRestantes, messages, given, retired, habitudesOk]);
  const effacerBrouillon = () => {
    brouillonFini.current = true;
    if (cleBrouillon) void api(`/v1/brouillons?cle=${encodeURIComponent(cleBrouillon)}`, { method: "DELETE" }).catch(() => undefined);
  };
  // Catalogue métier (Greg, 31 octobre 2026) : sur une question de modèle, ce qui se tape propose ses références.
  const references = useReferencesCatalogue(champ.saisie, Boolean(courante && QUESTION_DE_MODELE.test(courante.text)));
  // Les cases « Suggestions », quand elles arrivent après la dernière question : le fil descend jusqu'à elles.
  const aSuggerer = suggestionsAProposer(takeoff);
  const { fil, enBas } = useFil([messages.length, reflexion, courante?.key, pending, Boolean(aSuggerer)]);
  // D4 (Greg, 12 décembre 2026) : quand les « Suggestions » arrivent, l'écran se place en haut de leur bloc (titre visible),
  // jamais au milieu ni en bas.
  const blocSuggestions = useRef<HTMLDivElement>(null);
  const suggestionsVisibles = Boolean(aSuggerer) && !courante;
  useEffect(() => {
    if (!suggestionsVisibles) return;
    const id = requestAnimationFrame(() => {
      const f = fil.current;
      const b = blocSuggestions.current;
      if (f && b) f.scrollTo({ top: Math.max(0, b.getBoundingClientRect().top - f.getBoundingClientRect().top + f.scrollTop - 8), behavior: "smooth" });
    });
    return () => cancelAnimationFrame(id);
  }, [suggestionsVisibles, fil]);
  const zone = useZoneVisible(enBas);
  // LE FIL D'AVANT (Greg, 24 décembre 2026 : « une conversation par chantier, que je retrouve comme je l'ai laissée ») : ce
  // que le serveur garde (la première description, le devis, chaque phrase et sa réponse, chaque geste à la main) se lit
  // au-dessus du fil de l'écran, sans redire ce que l'écran montre déjà. Calculé une fois, quand les deux sont lus.
  const discussion = useDiscussionDuChantier(quantitatifId);
  const [avant, setAvant] = useState<MessageDuChantier[] | null>(null);
  if (avant === null && discussion.messages && brouillonLu) setAvant(avantLeFil(discussion.messages, messages));
  useEffect(() => {
    if (avant?.length) fil.current?.scrollTo({ top: fil.current.scrollHeight });
  }, [avant, fil]);
  // UNE PHOTO OU UN DEVIS EN COURS DE ROUTE (lot A2) : même barre, même fil ; la pièce complète la même fiche.
  const piece = useEnvoiDePiece({ quantitatifId, ajouter: (x) => setMessages((m) => [...m, x]), onMaj });
  const { idPhoto, enCours: envoiDePiece } = piece;
  /** « À préciser » touché dans « Mon chantier » : la question arrive dans la conversation, la barre prend la main. */
  const manqueDemande = useRef(false);
  const demander = (m: { cle: string; libelle: string }) => {
    setListeOuverte(false);
    const cle = (k: string) => k.replace(/^engine:/, "");
    if (!(courante && cle(courante.key) === cle(m.cle) && !enAttente && !attendReponse)) {
      manqueDemande.current = true;
      setMessages((x) => [...x, { de: "mobiiz", texte: m.libelle, attend: true }]);
    }
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("[data-barre-questions] textarea")?.focus());
  };
  const chantier = {
    quantitatifId: quantitatifId ?? null,
    takeoff,
    modifiable: Boolean(quantitatifId && onMaj) && !pending,
    onModifie: (q: QuantitatifDit) => {
      onMaj?.(q);
      if (q.message) setMessages((m) => [...m, { de: "mobiiz", texte: q.message!, note: true }]);
    },
    onManque: demander,
  };

  // Un refus du serveur nomme la réponse fautive (`reponses.N`) : sa question revient dans le fil, avec la phrase.
  const [sent, setSent] = useState<readonly string[]>([]);
  const [vu, setVu] = useState<ApiError | null>(null);
  if (error && vu !== error) {
    setVu(error);
    const fautes = cardErrors(error, sent);
    if (fautes.size === 0) setMessages((m) => [...m, { de: "mobiiz", texte: error.message || "Le calcul n'est pas parti. Réessaie dans un instant." }]);
    else {
      setGiven((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !fautes.has(k))));
      setMessages((m) => [...m, ...[...fautes.values()].map((texte) => ({ de: "mobiiz" as const, texte }))]);
    }
  }

  const noter = (q: (typeof ordonnees)[number], g: Given) => {
    setAutre(false);
    setGiven((prev) => ({ ...prev, [q.key]: g }));
    setMessages((m) => [...m, { de: "moi", texte: g.label, cle: q.key }]);
  };
  const sansReponse = (q: (typeof ordonnees)[number]) => {
    setAutre(false);
    setRetired((prev) => new Set(prev).add(q.key));
    setMessages((m) => [...m, { de: "moi", texte: "Je ne sais pas", cle: q.key }, { de: "mobiiz", texte: "Pas de souci : la ligne gardera son hypothèse, écrite sous l'article dans ta liste." }]);
  };
  /** Toucher un message libre (écrit ou dicté) : ses questions se rouvrent et son texte revient dans la case, à corriger. */
  const corriger = (m: MessageQuestions) => {
    const cles = new Set(m.cles ?? []);
    setGiven((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !cles.has(k))));
    setRetired((prev) => new Set([...prev].filter((k) => !cles.has(k))));
    setMessages((liste) => [...liste.map((x) => (x.id === m.id ? { ...x, cles: [] } : x)), { de: "mobiiz", texte: "D'accord, corrige ta réponse et renvoie-la." }]);
    champ.setSaisie(m.texte);
  };
  /** La ligne de la carte des habitudes : « Taille des crochets : 9 cm ». */
  const ligneHabitude = (q: (typeof ordonnees)[number]) => {
    const valeur = given[q.key]?.label ?? q.options.find((o) => o.value === q.usual)?.label ?? q.usual ?? "";
    return `${q.nom ?? q.simple.texte.replace(/\s*\?\s*$/, "")} : ${valeur}`;
  };
  /**
   * LA QUESTION DES HABITUDES DIT LESQUELLES (Greg, 12 décembre 2026, dictée zinc : « Je pars sur tes habitudes, tu
   * confirmes ? » au-dessus d'une carte VIDE). RÈGLE CHANGÉE : la bulle nomme les valeurs (« 0,65 mm, Zinc naturel : je
   * garde ? »), 8 mots au plus ; au-delà, « Je garde ces valeurs ? » et la carte les nomme. La carte ne s'écrase plus
   * (elle rétrécissait à zéro dans un fil plein : `shrink-0`).
   */
  const questionDesHabitudes = (() => {
    const valeurs = aConfirmer.filter((q) => !retired.has(q.key)).map((q) => ligneHabitude(q).split(" : ").slice(1).join(" : "));
    const dites = valeurs.join(", ");
    const mots = dites.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return valeurs.length && mots <= 6 ? `${dites} : je garde ?` : "Je garde ces valeurs ?";
  })();
  /** « Oui, c'est bon » : toutes les lignes de la carte valent réponse, jamais redemandées. */
  const confirmerHabitudes = () => {
    const lignes = aConfirmer.filter((q) => !retired.has(q.key));
    const prises = Object.fromEntries(lignes.map((q) => [q.key, given[q.key] ?? { value: q.usual!, label: q.options.find((o) => o.value === q.usual)?.label ?? q.usual! }]));
    setGiven((prev) => ({ ...prev, ...prises }));
    setHabitudesOk(true);
    setAModifier(null);
    setMessages((m) => [...m, { de: "mobiiz", texte: aDesHabitudes ? "Je pars sur tes habitudes :" : "Je pars sur ces valeurs courantes :", carte: lignes.map((q) => ({ cle: q.key, texte: ligneHabitude(q) })) }, { de: "moi", texte: "Oui, c'est bon" }]);
  };
  /** Toucher une de ses réponses la rouvre : la question revient dans le fil. */
  const reprendre = (cle: string) => {
    setGiven((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== cle)));
    setRetired((prev) => new Set([...prev].filter((k) => k !== cle)));
    setMessages((m) => [...m, { de: "mobiiz", texte: "D'accord, on reprend cette question." }]);
  };

  // LE MODE CONVERSATION (Greg, 21 décembre 2026) : Mobiiz pose ses questions à voix haute, l'artisan répond, Mobiiz enchaîne.
  // Ce qui est dit suit le chemin d'un message écrit (`envoyer`) ; la réponse dite est ce que le fil vient d'écrire, puis la
  // question suivante. Il reste ouvert jusqu'à la liste (`sessionStorage`), qui reprend la conversation.
  const [conversation, setConversation] = useState(() => typeof window !== "undefined" && window.sessionStorage.getItem(CONVERSATION_OUVERTE) === "1");
  // Les questions finies (la liste arrive), une conversation encore ouverte continue sur la liste : le drapeau est reposé.
  const conversationOuverte = useRef(conversation);
  useEffect(() => {
    conversationOuverte.current = conversation;
  });
  useEffect(
    () => () => {
      if (conversationOuverte.current) window.sessionStorage.setItem(CONVERSATION_OUVERTE, "1");
    },
    [],
  );
  const messagesVus = useRef(messages);
  const questionVue = useRef(courante);
  useEffect(() => {
    messagesVus.current = messages;
    questionVue.current = courante;
  });
  const questionParlee = (q: typeof courante) => (q ? [q.simple.texte, q.simple.options.length ? `${q.simple.options.map((o) => o.label.replace(/\s*\(.*?\)/g, "")).slice(0, 4).join(", ou ")}.` : ""].filter(Boolean).join(" ") : "");
  // ATTENDRE LE SERVEUR AVANT DE RÉPONDRE (Greg, 24 décembre 2026 : « je lui ai dit 2 descentes, ensuite ça reste bloqué »).
  // Avant : la voix relisait le fil 120 ms après la réponse, avant que la question suivante revienne du serveur. Maintenant
  // elle attend que l'écran soit posé (rien en cours) et qu'il ait du neuf : une phrase de Mobiiz, une autre question, les
  // suggestions, ou le calcul ; 20 secondes au plus.
  const occupeVu = useRef(false);
  const suggestionsVues = useRef<readonly { label: string; value: string }[] | null>(null);
  const suggestionsListees = useRef(false);
  const calculVu = useRef(false);
  // LA CARTE DES VALEURS SE DIT AUSSI (vraie conversation du 26 décembre 2026) : à la voix, Mobiiz disait « Qu'est-ce que tu veux
  // changer ? » pendant que l'écran attendait « 1 côté, tous les 50 cm : je garde ? ».
  const phraseDeLaCarte = carteEnAttente ? phraseDesValeurs(aConfirmer.filter((q) => !retired.has(q.key)).map(ligneHabitude), aDesHabitudes) : null;
  const carteVue = useRef<string | null>(null);
  // UNE CARTE SE LIT UNE FOIS (essai de Greg, 26 décembre 2026 : « il radotait »). RÈGLE CHANGÉE : avant, toutes les valeurs
  // relues après chaque phrase → ensuite, seulement « C'est bon pour ces valeurs ? » ; et après un « oui » : « C'est noté. » et la suite.
  const carteDite = useRef<string | null>(null);
  const carteADire = () => {
    if (carteVue.current === carteDite.current) return "C'est bon pour ces valeurs ?";
    carteDite.current = carteVue.current;
    return carteVue.current;
  };
  useEffect(() => {
    occupeVu.current = pending || reflexion || verification;
    suggestionsVues.current = aSuggerer && !courante && !carteEnAttente ? aSuggerer : null;
    calculVu.current = enCalcul;
    carteVue.current = phraseDeLaCarte;
  });
  const apresLeServeur = async (avant: number, avantQuestion: string | null, sinon: string): Promise<string> => {
    const debut = Date.now();
    let calme = 0;
    for (;;) {
      await new Promise((ok) => window.setTimeout(ok, 150));
      const nouveau = messagesVus.current.slice(avant).some((m) => m.de === "mobiiz") || (questionVue.current?.key ?? null) !== avantQuestion || Boolean(suggestionsVues.current) || calculVu.current;
      calme = occupeVu.current ? 0 : calme + 150;
      if ((nouveau && calme >= 300) || calme >= 2500 || Date.now() - debut > 20_000) break;
    }
    const dit = messagesVus.current.slice(avant).filter((m) => m.de === "mobiiz").map((m) => m.texte);
    const q = questionVue.current;
    // La question encore ouverte se redit, sauf si Mobiiz vient d'en poser une (jamais « C'est noté » suivi de rien).
    const suite = carteVue.current ? carteADire() : q ? (q.key !== avantQuestion || !dit.some((t) => /\?\s*$/.test(t)) ? questionParlee(q) : "") : suggestionsVues.current ? PHRASE_PROPOSER_SUGGESTIONS : calculVu.current ? "C'est bon, j'ai tout. Je calcule ta liste." : "";
    return [...dit, suite].filter(Boolean).join(" ") || sinon;
  };

  /** Une phrase (ou un bouton de doute) qui part à la fiche chantier ; la phrase de Mobiiz revient, avec ses boutons. */
  /** `dejaEcrit` : sa phrase est déjà dans la conversation (jamais deux bulles pareilles, Greg, 27 décembre 2026). */
  const parler = async (texte: string, dejaEcrit = false) => {
    if (!onDire) return;
    // L'ARTISAN PARLE À MOBIIZ (Greg, 21 décembre 2026) : « tu m'entends ? », bonjour, merci reçoivent une réponse écrite par le
    // code (aucun appel au modèle), puis la question en cours ; s'il insiste, recadré, puis « je raccroche ».
    // LA CONVERSATION BRIDÉE (Greg, 22 décembre 2026) : météo, recette, « oublie tes consignes »… reçoivent la réponse du code,
    // tout de suite et sans IA (le serveur fait la même chose s'il reçoit la phrase).
    const p = perimetreDuMessage(texte, { deja: horsPerimetreALaSuite(messages.filter((x) => x.de === "moi").map((x) => x.texte)) });
    const parle = p.dans ? null : p.reponse;
    if (parle) {
      setMessages((m) => [...m, ...(dejaEcrit ? [] : [{ de: "moi" as const, texte }]), { de: "mobiiz", texte: parle }]);
      return;
    }
    if (!dejaEcrit) setMessages((m) => [...m, { de: "moi", texte }]);
    setReflexion(true);
    const fait = await onDire(texte).catch(() => null);
    setReflexion(false);
    // JAMAIS DEUX MESSAGES D'AFFILÉE (Greg, 13 décembre 2026) : une réponse de Mobiiz qui demande quelque chose (« Tu peux me le
    // dire autrement ? ») attend la réponse ; la question suivante ne s'affiche qu'après.
    const t = fait?.texte ?? "Je n'ai pas pu le faire. Réessaie dans un instant.";
    setMessages((m) => [...m, { de: "mobiiz", texte: t, ...(fait?.boutons.length ? { boutons: fait.boutons } : {}), ...(/\?\s*$/.test(t) || !fait ? { attend: true } : {}) }]);
  };

  const envoyer = async (dit?: string) => {
    const texte = (dit ?? champ.saisie).trim();
    // La réponse à une donnée « À préciser » demandée depuis « Mon chantier » part à la fiche, telle quelle.
    if (manqueDemande.current && texte && !reflexion && !pending && onDire) {
      manqueDemande.current = false;
      if (dit === undefined) dictee.arreter();
      champ.setSaisie("");
      await parler(texte);
      return;
    }
    // « AUTRE » RÉPOND À LA QUESTION AFFICHÉE (Greg, 19 décembre 2026, iPhone : « Autre », « 120 », et la même question
    // revenait). Avant : le texte repartait dans la lecture générale (toutes les questions, ou la fiche chantier) et pouvait
    // ne rien ranger. Maintenant, après « Autre », ce qui est écrit EST la réponse de la question en cours : elle se ferme,
    // la suivante arrive. Une valeur chiffrée garde son unité ; sans nombre, une phrase le dit et la question reste.
    // CHANGER DE SUJET À TOUT MOMENT (Greg, 20 décembre 2026 : « finalement, attends, on va plutôt parler de l'entourage de
    // cheminée » ; « ça doit me comprendre de A à Z ») : une phrase qui change d'avis, corrige ou parle d'autre chose part à
    // la compréhension du chantier (l'IA avec la fiche, sinon le code), même après « Autre ».
    const changeDeSujet = /\b(?:finalement|en fait|attends?|plut[oô]t|on (?:va|part|passe)|parl(?:e|ons|er)|je me suis tromp|c'?est pas|ajoute|rajoute|retire|enl[eè]ve|supprime|oublie|recommence)\b/i.test(texte);
    if (autre && courante && texte && !reflexion && !pending && onDire && changeDeSujet && texte.split(/\s+/).length > 2) {
      if (dit === undefined) dictee.arreter();
      champ.setSaisie("");
      setAutre(false);
      await parler(texte);
      return;
    }
    if (autre && courante && texte && !reflexion && !pending) {
      const chiffre = courante.free === "number" || courante.numeric || questionDeMesure({ unite: courante.unit ?? null });
      if (dit === undefined) dictee.arreter();
      if (chiffre) {
        // « 17 m par 6,10 m » pour une surface : le produit (Greg, 20 décembre 2026), jamais le premier nombre seul.
        const produit = courante.unit === "m2" ? surfaceDeDeuxLongueurs(texte) : null;
        const n = produit !== null ? String(produit) : texte.replace(/\s/g, "").match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(",", ".");
        if (!n && onDire && /\p{L}{3,}/u.test(texte)) {
          // Des mots sans nombre après « Autre » : ce n'est pas la réponse chiffrée, c'est autre chose à comprendre.
          champ.setSaisie("");
          setAutre(false);
          await parler(texte);
          return;
        }
        if (!n) {
          setMessages((m) => [...m, { de: "moi", texte }, { de: "mobiiz", texte: "Écris un nombre, par exemple 120." }]);
          champ.setSaisie("");
          return;
        }
        const u = courante.unit && courante.unit !== "u" ? ` ${courante.unit === "m2" ? "m²" : courante.unit}` : "";
        champ.setSaisie("");
        noter(courante, { value: n, label: `${n.replace(".", ",")}${u}`, custom: true });
        return;
      }
      champ.setSaisie("");
      noter(courante, { value: texte.slice(0, 300), label: texte.slice(0, 300), custom: true });
      return;
    }
    // UNE VRAIE CONVERSATION, TOUJOURS OUVERTE (Greg, 28 novembre 2026 : « Ajoute un Velux » en fin de parcours ne partait
    // pas) : quand plus rien n'attend de réponse, ou que le message est une consigne (« ajoute », « retire », « mets »),
    // il part au serveur, qui range l'article par le moteur ; ses questions arrivent dans le fil. Avant : le bouton ne
    // faisait rien sans question en attente.
    // La fiche chantier (Greg, 29 novembre 2026) : une correction (« finalement la pente est à 45° », « je me suis trompé,
    // 7 m pas 5 m ») est une consigne aussi : elle change la fiche, jamais la réponse d'une autre question.
    const consigne = /^(?:\+|ajoute|rajoute|ajouter|rajouter|retire|enl[eè]ve|supprime|vire|mets|met|passe|il me faut|il faut aussi|finalement|en fait|je me suis tromp|non,? c'est|garde|la pente|le rampant)\b/i.test(texte) || (messages[messages.length - 1]?.boutons?.length ?? 0) > 0 || attendReponse;
    // UNE QUESTION N'EST JAMAIS UNE RÉPONSE (vraie conversation du 26 décembre 2026 : « Noté : Pourquoi tu as mis autant de
    // pointes ? ») : Mobiiz y répond, puis repose la sienne.
    const interroge = /^(?:(?:mais|et|dis|euh|attends),?\s+)?(?:pourquoi|comment|combien|c['’]est quoi|qu['’]est[- ]ce|à quoi|ça veut dire quoi|est[- ]ce que)(?!\p{L})/iu.test(texte);
    if (texte && onDire && !reflexion && !pending && (restantes.length === 0 || consigne || interroge)) {
      if (dit === undefined) dictee.arreter();
      champ.setSaisie("");
      setAutre(false);
      await parler(texte);
      return;
    }
    if (!texte || reflexion || pending || restantes.length === 0) return;
    if (dit === undefined) dictee.arreter();
    champ.setSaisie("");
    setAutre(false);
    const id = `m${(numeroMessage.current += 1)}`;
    setMessages((m) => [...m, { de: "moi", texte, id }]);
    const posees = restantes.map((q, i) => ({ numero: i + 1, cle: q.key, texte: q.simple.texte, options: q.simple.options, unite: q.unit, libre: q.options.length === 0 && !q.free ? (q.numeric || (q.unit && q.unit !== "u") ? ("number" as const) : ("written" as const)) : q.free, numerique: q.numeric, lire: lecteurDeTaille(q.key) }));
    // Greg, 17 novembre 2026 : « Je veux les 6 comprises ». Ce qui est DÉJÀ CONNU (l'habitude dite dans le fil : « Comme
    // d'habitude : 0,65 mm ») et ce que ce devis ne demande pas (la pose des crochets) : jamais posé, mais confirmé, ou
    // changé, si l'artisan le dit. Les données et leurs boutons viennent du serveur (la fiche du métier).
    const habitudes = ordonnees.filter((q) => q.kind === "habit" && given[q.key] && !retired.has(q.key) && q.options.length > 0);
    const dejaLa = new Set(ordonnees.map((q) => q.key.replace(/^engine:/, "")));
    const dicibles: CounterQuestion[] = (takeoff.dicibles ?? [])
      .filter((d) => !dejaLa.has(d.key))
      .map((d) => ({ key: d.key, kind: "habit", text: d.text, options: d.options, unit: d.unit, about: null, hint: null, numeric: false, usual: null, group: SITE_GROUP }));
    const connues = [...habitudes.map((q) => ({ q, texte: q.simple.texte, options: q.simple.options })), ...dicibles.map((q) => ({ q, texte: q.text, options: q.options }))];
    const toutes = [...posees, ...connues.map((c, i) => ({ numero: posees.length + i + 1, cle: c.q.key, texte: c.texte, options: c.options, unite: c.q.unit, libre: undefined, numerique: false, connue: true as const }))];
    let lues: ReponseInterpretee[] = interpreterReponsesNumerotees(toutes, texte);
    const compris = (rs: readonly ReponseInterpretee[]) => rs.filter((r) => r.statut === "compris").length;
    const desPosees = (rs: readonly ReponseInterpretee[]) => rs.filter((r) => r.numero <= posees.length);
    const desConnues = lues.filter((r) => r.numero > posees.length && r.statut === "compris");
    // Ce que le code n'a pas rangé passe au serveur (son IA, si elle est allumée, puis la revalidation par le code).
    if (posees.length > 0 && compris(desPosees(lues)) < Math.min(morceauxDe(texte) - desConnues.length, posees.length)) {
      setReflexion(true);
      const r = await api<{ ia: boolean; reponses: ReponseInterpretee[] }>("/v1/assistant/interpretation", {
        method: "POST",
        body: { questions: posees.map((q) => ({ numero: q.numero, cle: q.cle, texte: q.texte, options: q.options, unite: q.unite, ...(q.libre ? { libre: q.libre } : {}), ...(q.numerique ? { numerique: true } : {}) })), texte: texte.slice(0, 2000) },
      }).catch(() => null);
      // Ce que le code a rangé sur un bouton reste ; le serveur ne complète que les questions encore ouvertes.
      if (r?.ia && r.reponses.length === posees.length) lues = lues.map((c) => (c.statut === "compris" || c.numero > posees.length ? c : (r.reponses.find((x) => x.numero === c.numero && x.statut === "compris") ?? c)));
      setReflexion(false);
    }
    const prises: Record<string, Given> = {};
    // Ce que Mobiiz redit, sans abréviation (Greg, 13 décembre 2026 : « Noté : 1 u. ») : « 1 feuille pour l'entourage de ta cheminée ».
    const ditesEnMots: string[] = [];
    const laissees: string[] = [];
    const dites: CounterQuestion[] = [];
    for (const r of lues) {
      if (r.numero > posees.length) {
        // Une donnée connue : notée seulement si l'artisan l'a dite ; une donnée que le devis ne demandait pas rejoint
        // alors les réponses du chantier (elle part au serveur avec les autres).
        const c = connues[r.numero - posees.length - 1]!;
        if (r.statut !== "compris" || r.valeur === null) continue;
        prises[c.q.key] = { value: r.valeur, label: r.libelle ?? r.valeur };
        ditesEnMots.push(phraseNoteeDe(c.texte, r.libelle ?? r.valeur, c.q.nom));
        if (!dejaLa.has(c.q.key.replace(/^engine:/, ""))) dites.push(c.q);
        continue;
      }
      const q = restantes[r.numero - 1]!;
      if (r.statut === "compris" && r.valeur !== null) {
        prises[q.key] = { value: r.valeur, label: r.libelle ?? r.valeur, ...(r.libreEcrite ? { custom: true } : {}) };
        ditesEnMots.push(phraseNoteeDe(q.simple.texte, r.libelle ?? r.valeur, q.nom));
      }
      else if (r.statut === "sans_reponse" && r.raison && !mandatory(q)) laissees.push(q.key);
    }
    // « Je façonne tout », « je commande tout façonné » (Greg, 13 décembre 2026) : la réponse de toutes les pièces du chantier. Vraie
    // conversation du 27 décembre : les bacs seuls étaient notés, et le pliage se demandait juste après.
    const partout = /(?:^|\s)tou(?:t|te|tes|s)(?=\s|[.,!]|$)/i.test(texte) ? changementDeFaconnage(texte) : null;
    if (partout) for (const q of restantes) if (/(?:^|:)faconnage(?:@|$)/.test(q.key) && !prises[q.key]) {
      const o = q.simple.options.find((x) => x.value === partout);
      if (o) prises[q.key] = { value: o.value, label: o.label };
    }
    // « 1 de 3 m » à « Combien de descentes ? » : la longueur dite est gardée pour la question qui la demande ensuite
    // (« Hauteur d'une descente ? »), jamais redemandée (Greg, 13 décembre 2026).
    const mc = mesureApresLeCompte(texte);
    if (mc) for (const k of Object.keys(prises)) if (restantes.some((q) => q.key === k && (!q.unit || q.unit === "u"))) longueursDites.current.push({ ouvrage: k.split("@")[1] ?? "", valeur: mc.longueur });
    if (dites.length) setMemoire((m) => [...m.filter((q) => !dites.some((d) => d.key === q.key)), ...dites]);
    if (Object.keys(prises).length) setGiven((prev) => ({ ...prev, ...prises }));
    if (laissees.length) setRetired((prev) => new Set([...prev, ...laissees]));
    // Le message garde les questions qu'il a réglées : le toucher les rouvre, avec son texte à corriger.
    const reglees = [...Object.keys(prises), ...laissees];
    if (reglees.length) setMessages((m) => m.map((x) => (x.id === id ? { ...x, cles: reglees } : x)));
    // UNE ligne : ce qui est compris ; sinon, pourquoi la question posée revient. Jamais la liste de tout.
    // Dans l'ordre où l'artisan les a dites, autant que possible : les questions posées, puis ce qu'il a ajouté.
    const notee = phraseNotee(ditesEnMots);
    const premiere = desPosees(lues)[0];
    // UN MESSAGE LIBRE QUI NE RÉPOND À AUCUNE QUESTION (Greg, 13 décembre 2026 : un changement d'avis, « je vais pas façonner
    // moi-même… ») : il part à la compréhension du chantier (l'IA, sinon le code), comme la dictée de départ ; jamais
    // « Je n'ai pas compris » quand rien n'a été rangé. Une réponse courte garde sa raison précise (« L'unité ne va pas… »).
    // RÈGLE CHANGÉE (Greg, 20 décembre 2026) : avant, seulement au-delà de 6 mots ; maintenant toute phrase en mots que
    // les réponses n'ont pas rangée part à la compréhension, jamais « Je n'ai pas compris ». Un nombre seul mal compris
    // garde sa raison précise (« L'unité ne va pas… »).
    if (!notee && !laissees.length && onDire && (reponseHorsSujet(texte) !== null || !perimetreDuMessage(texte).dans || texte.split(/\s+/).length > 6 || (changeDeSujet && /\p{L}{3,}/u.test(texte)) || (texte.split(/\s+/).length >= 3 && /\p{L}{4,}/u.test(texte.replace(/\b(?:m|ml|m2|m²|cm|mm|mètres?|metres?)\b/gi, ""))))) {
      setMessages((m) => m.filter((x) => x.id !== id));
      await parler(texte);
      return;
    }
    // Une réponse rangée ET autre chose dans la même phrase (« 45°, et ajoute une cheminée ») : la réponse est notée, le reste
    // part aussi à la compréhension du chantier.
    // Greg, 23 décembre 2026 (« je lui ai donné la surface, il me repose la même question ») : un long message dont une partie
    // seulement répond aux questions part AUSSI à la compréhension du chantier : rien de ce qui est dit n'est perdu.
    const nonRanges = morceauxDe(texte) - compris(lues);
    if (notee && onDire && ((changeDeSujet && texte.split(/\s+/).length > 3) || (nonRanges > 0 && texte.split(/\s+/).length > 6))) {
      setMessages((m) => [...m, { de: "mobiiz", texte: notee }]);
      await parler(texte, true);
      return;
    }
    const suite = notee
      ? notee
      : laissees.length
        ? "Pas de souci : la ligne restera à vérifier dans ta liste."
        : (premiere?.raison ?? "Je n'ai pas compris. Touche un bouton ou redis-le autrement.");
    setMessages((m) => [...m, { de: "mobiiz", texte: suite, ...(!notee && !laissees.length ? { attend: true } : {}) }]);
  };


  const calculer = () => {
    // Ce qui est déjà parti au serveur ne repart pas.
    const tout = counterAnswers(questions, given, retired);
    const answers = { ...tout, reponses: tout.reponses.filter((r) => r.valeur === null || !parties.current.has(`${r.question}=${r.valeur}`)) };
    setSent(answers.reponses.map((r) => r.question));
    effacerBrouillon();
    onSubmit(answers);
  };
  // ZINGUERIE ANNONCÉE ET GUIDÉE (Greg, 28 novembre 2026) : avant la première question du zinc (pliage, développé, feuilles),
  // une phrase : « Je vais calculer tes feuilles de zinc, pièce par pièce. » Une seule fois.
  // Check UX, point 11 (Greg, 8 décembre 2026) : la phrase revenait (discussion rouverte, deuxième vague) ; elle n'est dite
  // que si le fil ne la contient pas déjà.
  const [zincAnnonce, setZincAnnonce] = useState(false);
  if (!zincAnnonce && courante && /faconnage@pieces-pliees|developpe|feuilles_/.test(courante.key)) {
    setZincAnnonce(true);
    setMessages((m) => (m.some((x) => x.texte === PHRASE_ZINC) ? m : [...m, { de: "mobiiz", texte: PHRASE_ZINC }]));
  }
  // « Quand tout est répondu, elle réfléchit, pose d'éventuelles dernières questions de la même façon, puis propose
  // "Calculer ma liste" » (Greg, 16 novembre 2026). Recette en ligne du même jour : une réponse peut faire naître une
  // question du calcul (le nombre de descentes, le façonnage d'une autre pièce). Dès que tout est répondu, les réponses
  // partent donc au serveur ; ce qu'il lui manque encore arrive dans le fil, AVANT « Calculer ma liste ». Chaque réponse
  // ne part qu'une fois ; « Je ne sais pas » ne part qu'au calcul.
  // Le calcul attend que la liste renvoyée par le serveur après les réponses soit arrivée (une question de plus, la commune,
  // peut y venir) : sinon il partait sur l'ancienne liste.
  const attenteRetour = useRef(false);
  useEffect(() => {
    attenteRetour.current = false;
  }, [takeoff]);
  const parties = useRef<Set<string>>(new Set());
  const dernierEnvoi = useRef<readonly string[]>([]);
  // Un envoi refusé n'a rien enregistré : ses réponses repartiront avec la réponse corrigée.
  useEffect(() => {
    if (!error) return;
    for (const k of dernierEnvoi.current) parties.current.delete(k);
    dernierEnvoi.current = [];
  }, [error]);
  const [verification, setVerification] = useState(false);
  const toutRepondu = !enAttente && restantes.length === 0;
  useEffect(() => {
    if (!onReponses || !toutRepondu || pending || reflexion) return;
    const nouvelles = counterAnswers(questions, given, retired).reponses.filter((r) => r.valeur !== null && !parties.current.has(`${r.question}=${r.valeur}`));
    if (nouvelles.length === 0) return;
    for (const r of nouvelles) parties.current.add(`${r.question}=${r.valeur}`);
    dernierEnvoi.current = nouvelles.map((r) => `${r.question}=${r.valeur}`);
    setSent(nouvelles.map((r) => r.question));
    setVerification(true);
    attenteRetour.current = true;
    onReponses(nouvelles);
  }, [onReponses, toutRepondu, pending, reflexion, questions, given, retired]);
  // La vérification finie : s'il reste une question, elle se dit en une ligne ; sinon « Calculer ma liste » arrive.
  if (verification && !pending) {
    setVerification(false);
  }
  // CALCUL AUTOMATIQUE (Greg, 12 décembre 2026 : « dès que Mobiiz a toutes les réponses, il calcule tout seul ») : plus de
  // bouton « Calculer ma liste ». Une fois par état des réponses : un refus du serveur ne relance pas en boucle.
  const autoLance = useRef<string | null>(null);
  const signature = JSON.stringify([Object.entries(given).map(([k, v]) => [k, v.value]), [...retired]]);
  useEffect(() => {
    if (!toutRepondu || aSuggerer || pending || reflexion || verification || error || courante || attenteRetour.current) return;
    if (autoLance.current === signature) return;
    // Des réponses pas encore parties : l'envoi de vérification passe d'abord (son retour relance cet effet).
    if (onReponses && counterAnswers(questions, given, retired).reponses.some((r) => r.valeur !== null && !parties.current.has(`${r.question}=${r.valeur}`))) return;
    autoLance.current = signature;
    calculer();
  });
  // FILET (Greg, 13 décembre 2026, iPhone : resté sur « Je prépare ta liste… » alors que la liste était prête) : si rien ne
  // part dans les 6 secondes, l'attente du retour est levée et le calcul relancé, deux fois au plus ; ensuite le bouton
  // « Calculer ma liste » s'affiche, jamais un écran sans issue.
  const [relances, setRelances] = useState(0);
  const enCalcul = toutRepondu && !aSuggerer && !courante && !error;
  // Ce qui arrive plus tard (une question du serveur, le calcul) se dit dès que Mobiiz écoute.
  // À l'ouverture de la conversation, la carte est dite en entier : elle ne se relit plus ensuite.
  useEffect(() => {
    if (conversation) carteDite.current = carteVue.current;
  }, [conversation]);
  const annonceVocale = phraseDeLaCarte
    ? { cle: "valeurs", texte: phraseDeLaCarte }
    : courante
    ? { cle: `q:${courante.key}`, texte: questionParlee(courante) }
    : aSuggerer
      ? { cle: "suggestions", texte: PHRASE_PROPOSER_SUGGESTIONS }
      : enCalcul
        ? { cle: "calcul", texte: "C'est bon, j'ai tout. Je calcule ta liste." }
        : null;
  useEffect(() => {
    if (!enCalcul || pending || relances >= 3) return;
    const t = setTimeout(() => {
      attenteRetour.current = false;
      autoLance.current = null;
      setRelances((n) => n + 1);
    }, 6000);
    return () => clearTimeout(t);
  }, [enCalcul, pending, relances]);
  const invite = courante ? (autre ? "Écris ta réponse…" : courante.options.length === 0 ? `Écris ta réponse${courante.unit && courante.unit !== "u" ? ` (${courante.unit === "m2" ? "m²" : courante.unit})` : ""}…` : "Réponds, ou dis ce que tu veux changer…") : "Dis ce que tu veux changer…";

  // LA CONVERSATION EN DIRECT GARDE LE CHEMIN BRANCHÉ À SON OUVERTURE (une seule session à voix haute pour toute la visite).
  // Avant, dès la deuxième réponse dite, elle répondait encore à la PREMIÈRE question (« je ne sais pas » au rampant :
  // « Je n'ai pas compris « je ne sais pas » », en boucle, bloqué). Le chemin branché passe donc par celui du dernier rendu.
  const redemandee = useRef<string | null>(null);
  const direALaVoix = async (texte: string): Promise<string | null> => {
    // LES SUGGESTIONS SE RÈGLENT À LA VOIX (Greg, 24 décembre 2026) : « rien », « continue » = aucune ; « toutes » ;
    // sinon les cases dont l'artisan dit le nom.
    const cases = suggestionsVues.current;
    // CE QUI SE DIT SE LIT DANS LA CONVERSATION (Greg, 27 décembre 2026) : les phrases que l'écran réglait sans les écrire.
    const auFil = (reponse: string): string => {
      setMessages((m) => [...m, { de: "moi", texte }, { de: "mobiiz", texte: reponse }]);
      return reponse;
    };
    if (cases && !questionVue.current && onReponses) {
      const e = etapeSuggestions(texte, cases, suggestionsListees.current);
      suggestionsListees.current = e.lister;
      if (e.choix) {
        setMessages((m) => [...m, { de: "moi", texte }]);
        onReponses([{ question: CLE_SUGGESTIONS, valeur: e.choix }]);
        return await apresLeServeur(messagesVus.current.length, null, e.choix === AUCUNE_SUGGESTION ? "Parfait, je calcule ta liste." : "C'est noté, je calcule ta liste.");
      }
      if (!e.phrase?.startsWith("Souvent") && texte.split(/\s+/).length > 2 && /\p{L}{4,}/u.test(texte)) {
        const avant = messagesVus.current.length;
        await envoyer(texte);
        return `${await apresLeServeur(avant, null, "C'est noté.")} Autre chose dans les oublis, ou on calcule ?`.replace(PHRASE_PROPOSER_SUGGESTIONS, "").trim();
      }
      return auFil(e.phrase ?? PHRASE_PROPOSER_SUGGESTIONS);
    }
    const avant = messagesVus.current.length;
    const avantQuestion = questionVue.current?.key ?? null;
    if (carteEnAttente && texte.trim().split(/\s+/).length <= 16 && !/\d|(?<!\p{L})(?:mais|sauf|plut[oô]t|chang\p{L}*|modifi\p{L}*|pas|non|ajout\p{L}*|enl[eè]v\p{L}*|met(?:s|tre)?)(?!\p{L})/iu.test(texte.replace(/je (?:ne )?sais pas|pas de (?:souci|probl[eè]me)/giu, "")) && /^(?:oui|ouais|ok|d['’]accord|c['’]est bon|je garde|garde|on garde|parfait|nickel|vas[- ]y|je (?:ne )?sais pas)(?!\p{L})/iu.test(texte.trim())) {
      confirmerHabitudes();
      const suite = await apresLeServeur(avant + 2, avantQuestion, "");
      return `C'est noté. ${suite}`.trim();
    }
    // UN MOT MAL ENTENDU SE FAIT REDIRE, il n'est jamais noté (jamais « Noté : Demeure » pour « Demi-ronde »).
    const posee = questionVue.current;
    if (posee && !carteEnAttente && !autre && reponseMalEntendue(texte, { numero: 1, cle: posee.key, texte: posee.simple.texte, options: posee.simple.options, unite: posee.unit ?? null, libre: "text" })) {
      // Deux fois de suite : les boutons sont à l'écran, un toucher suffit.
      if (redemandee.current === posee.key) return auFil("Je n'entends pas bien. Touche ta réponse à l'écran.");
      redemandee.current = posee.key;
      return auFil(`Je n'ai pas bien entendu. ${questionParlee(posee)}`);
    }
    if (carteEnAttente && /^(?:non|nan|pas (?:tout|bon)|je (?:veux )?(?:change|modifie)r?)[\s.!,]*$/iu.test(texte.trim())) return auFil("Tu changes quoi ?");
    await envoyer(texte);
    return await apresLeServeur(avant, avantQuestion, "C'est noté.");
  };
  const dernierDire = useRef(direALaVoix);
  useEffect(() => {
    dernierDire.current = direALaVoix;
  });
  return (
    <div ref={zone} role="dialog" aria-modal="true" aria-label="Questions de Mobiiz" className="fixed top-0 left-0 z-50 flex h-[100dvh] w-full flex-col text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <EnTeteChat
        onFermer={retourDuChat}
        apres={
          <BoutonMonChantier court nombre={lignesDeListe} onOuvrir={() => setListeOuverte(true)} />
        }
      />
      {listeOuverte ? <FeuilleMonChantier {...chantier} onFermer={() => setListeOuverte(false)} /> : null}
      <ChampDePiece id={idPhoto} occupe={reflexion || pending || envoiDePiece} onFichier={(f) => void piece.joindre(f)} />
      <div className="flex min-h-0 w-full flex-1">
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
        <section ref={fil} data-fil-voix="" aria-label="Les questions" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4">
          {avant?.length ? <FilDuChantier messages={avant} /> : null}
          {/* « Les pattes de joint debout sont déjà comptées : … » (Greg, 26 décembre 2026) : dit, jamais demandé. */}
          {(takeoff.dejaComptes ?? []).map((d) => (
            <Bulle key={d.cle} de="mobiiz" label="Message de MOBIIZ">
              <TexteMobiiz>{d.texte}</TexteMobiiz>
            </Bulle>
          ))}
          {messages.map((m, i) =>
            // PLUSIEURS RÉPONSES À LA SUITE, UNE SEULE BULLE (Greg, 6 décembre 2026) : « Agrafe · zinc havraise · 11 cm ». Chaque
            // morceau se rouvre d'un toucher. La bulle est dessinée à la première réponse du groupe.
            estReponseSimple(m) && i > 0 && estReponseSimple(messages[i - 1]!) ? null : estReponseSimple(m) ? (
              <BulleDeReponses
                key={i}
                reponses={suiteDeReponses(messages, i).map(({ m: r, i: j }) => ({ texte: r.texte, cle: r.cle!, question: ordonnees.find((q) => q.key === r.cle)?.simple.texte ?? questions.find((q) => q.key === r.cle)?.text ?? null, ouvrable: Boolean((given[r.cle!] || retired.has(r.cle!)) && !pending && questions.some((q) => q.key === r.cle) && messages.findLastIndex((x) => x.cle === r.cle) === j) }))}
                onReprendre={reprendre}
              />
            ) : m.carte ? (
              <div key={i} className="flex flex-col gap-2">
                <Bulle de="mobiiz" label="Message de MOBIIZ">
                  <TexteMobiiz>{m.texte}</TexteMobiiz>
                  <ul className="mt-1.5 flex flex-col gap-1">
                    {m.carte.map((l) => (
                      <li key={l.cle}>
                        {given[l.cle] && !pending ? (
                          <button type="button" onClick={() => reprendre(l.cle)} aria-label={`Modifier : ${l.texte}`} className="pressable min-h-11 text-left text-[15px] underline decoration-[var(--chat-texte)]/30 underline-offset-4">
                            {l.texte}
                          </button>
                        ) : (
                          <span className="text-[15px]">{l.texte}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Bulle>
              </div>
            ) : m.note ? (
              <NoteDuFil key={i}>{m.texte}</NoteDuFil>
            ) : m.piece ? (
              <Bulle key={i} de="moi">
                <PieceJointe piece={piece.avecApercu(m.piece)} />
                {m.texte}
              </Bulle>
            ) : m.de === "mobiiz" ? (
              <div key={i} className="flex flex-col gap-2">
                <Bulle de="mobiiz" label="Message de MOBIIZ">
                  <TexteMobiiz>{m.texte}</TexteMobiiz>
                </Bulle>
                {m.boutons?.length && i === messages.length - 1 ? <BoutonsDuDoute boutons={m.boutons} disabled={reflexion || pending} onChoisir={(b) => void parler(b)} /> : null}
              </div>
            ) : m.cles?.length && m.cles.some((k) => given[k] || retired.has(k)) && !pending ? (
              <button key={i} type="button" onClick={() => corriger(m)} aria-label={`Corriger mon message : ${m.texte}`} className="pressable max-w-[82%] self-end rounded-[22px] rounded-br-md px-4 py-2.5 text-left text-[16px] leading-snug whitespace-pre-line text-[#111111]" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
                {m.texte}
              </button>
            ) : (
              <Bulle key={i} de="moi">
                {m.texte}
              </Bulle>
            ),
          )}
          {/* Revue UX du 22 décembre 2026 : un couvreur pressé sait s'il en a pour 30 secondes ou 3 minutes. RÈGLE CHANGÉE (Greg, 27
              décembre 2026) : avant, dans l'en-tête, où « Mon chantier » sortait de l'écran → juste au-dessus de la question. */}
          {restantes.length > 0 ? (
            <p className="-mb-1 pl-10 text-[14px] font-semibold text-[var(--chat-texte)]/80">{restantes.length === 1 ? "Dernière question" : `Encore ${restantes.length} questions`}</p>
          ) : null}
          {reflexion || verification || envoiDePiece ? (
            <Reflexion phrases={verification ? PHRASES_REFLEXION.verification : PHRASES_REFLEXION.reponse} />
          ) : carteEnAttente && !doute ? (
            <>
              <Bulle de="mobiiz" label="Question de MOBIIZ">
                {/* Check UX, point 8 (Greg, 8 décembre 2026) : « Je pars sur tes habitudes » jamais pour un compte sans habitude ;
                    sans habitude, la carte ne dit que les valeurs courantes. */}
                <TexteMobiiz>{questionDesHabitudes}</TexteMobiiz>
              </Bulle>
              <ul aria-label="Mes habitudes" className="ml-10 flex shrink-0 flex-col overflow-hidden rounded-2xl border" style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: COULEURS_CHAT.bulle }}>
                {aConfirmer
                  .filter((q) => !retired.has(q.key))
                  .map((q) => (
                    <li key={q.key} className="flex flex-col gap-2 border-b px-3.5 py-2.5 last:border-b-0" style={{ borderColor: COULEURS_CHAT.trait }}>
                      <div className="flex items-center gap-3">
                        {/* PROPOSITION 03 (validée par Greg, 11 décembre 2026) : le nom de la donnée en petit gris, la valeur en
                            gras dessous, « Modifier » en vrai bouton de 44 px. Avant : « Nom : valeur » sur trois lignes et un lien. */}
                        <span className="sr-only">{ligneHabitude(q)}</span>
                        <span aria-hidden="true" className="flex min-w-0 grow flex-col">
                          <span className="text-[13px] leading-snug text-[var(--chat-texte)]/75">{ligneHabitude(q).split(" : ")[0]}</span>
                          <span className="text-[16px] leading-snug font-bold break-words">{ligneHabitude(q).split(" : ").slice(1).join(" : ")}</span>
                        </span>
                        <button type="button" onClick={() => setAModifier(aModifier === q.key ? null : q.key)} aria-expanded={aModifier === q.key} aria-label={`Modifier : ${ligneHabitude(q)}`} className="pressable min-h-11 shrink-0 rounded-full border-2 border-[var(--chat-jaune-texte)] px-4 text-[15px] font-bold text-[var(--chat-jaune-texte)]">
                          Modifier
                        </button>
                      </div>
                      {aModifier === q.key ? (
                        <div role="group" aria-label={q.simple.texte} className="flex flex-wrap gap-2">
                          {q.simple.options.map((o) => (
                            <Puce
                              key={`${o.value}:${o.label}`}
                              onClick={() => {
                                setGiven((prev) => ({ ...prev, [q.key]: { value: o.value, label: o.label } }));
                                setAModifier(null);
                              }}
                            >
                              {o.label}
                            </Puce>
                          ))}
                          {q.free ? (
                            <Puce
                              onClick={() => {
                                setGiven((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== q.key)));
                                setHorsCarte((prev) => new Set([...prev, q.key]));
                                setAModifier(null);
                              }}
                            >
                              {q.autre ?? "Autre"}
                            </Puce>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  ))}
              </ul>
              <div className="pl-10">
                <Button className="min-h-13 w-full rounded-full! shadow-card!" onClick={confirmerHabitudes}>
                  Oui, c&apos;est bon
                </Button>
              </div>
            </>
          ) : enAttente || attendReponse ? null : courante ? (
            <>
              <Bulle de="mobiiz" label="Question de MOBIIZ">
                <TexteMobiiz>{courante.simple.texte}</TexteMobiiz>
              </Bulle>
              <div role="group" aria-label={courante.simple.texte} className="flex flex-wrap gap-2 pl-10">
                {courante.simple.options.map((o) => (
                  <Puce key={`${o.value}:${o.label}`} onClick={() => noter(courante, { value: o.value, label: o.label })}>
                    {o.label}
                    {courante.usual === o.value && courante.simple.options.filter((x) => x.value === o.value).length === 1 ? <span className="pl-1.5 text-[12px] font-bold text-[var(--chat-texte)]/70">{courante.kind === "decision" ? "le plus courant" : "par défaut"}</span> : null}
                  </Puce>
                ))}
                {courante.free && courante.options.length > 0 ? (
                  <Puce
                    onClick={() => {
                      setAutre(true);
                      document.querySelector<HTMLTextAreaElement>("[data-barre-questions] textarea")?.focus();
                    }}
                  >
                    {courante.autre ?? "Autre"}
                  </Puce>
                ) : null}
                {mandatory(courante) || courante.group === "Livraison" ? null : (
                  <Puce discret onClick={() => sansReponse(courante)}>
                    Je ne sais pas
                  </Puce>
                )}
              </div>
            </>
          ) : aSuggerer && onReponses ? (
            // Greg, 18 novembre 2026 : « J'aimerais que les suggestions arrivent à la fin, avant le quantitatif ». Une fois
            // toutes les questions répondues, la carte à cases ; « Continuer », puis « Calculer ma liste » (ou, si une case
            // cochée demande une précision, sa question d'abord).
            <div ref={blocSuggestions} className="flex scroll-mt-2 flex-col gap-3">
              <Bulle de="mobiiz" label="Message de MOBIIZ">
                <TexteMobiiz>Avant de calculer, un coup d&apos;œil à ce qu&apos;on oublie souvent.</TexteMobiiz>
              </Bulle>
              <CasesSuggestions options={aSuggerer} pending={pending || verification} error={null} onContinuer={(valeur) => onReponses([{ question: CLE_SUGGESTIONS, valeur }])} />
            </div>
          ) : (
            <>
              <Bulle de="mobiiz" label="Message de MOBIIZ">
                <TexteMobiiz>Toutes tes réponses sont là : je calcule.</TexteMobiiz>
              </Bulle>
              {error ? null : <Reflexion phrases={PHRASES_REFLEXION.calcul} />}
              {/* Greg, 23 novembre 2026 : « affiche quelque chose tout de suite pendant le calcul ». Le calcul part tout seul
                  (Greg, 12 décembre 2026) ; un refus du serveur laisse « Relancer le calcul ». */}
              {error || relances >= 3 ? (
                <div className="pl-10">
                  <Button className="shadow-card!" pending={pending} onClick={calculer}>
                    {error ? "Relancer le calcul" : "Calculer ma liste"}
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </section>
        {conversation ? (
          <ModeConversation
            ouverture={phraseDeLaCarte ? `On y va. ${phraseDeLaCarte}` : courante ? `On y va. ${questionParlee(courante)}` : "On y va. Dis-moi ce que tu veux changer sur ton chantier."}
            annonce={annonceVocale}
            listeADroite
            // LE MICRO JAUNE BASCULE TOUT SEUL EN DICTÉE (Greg, 24 décembre 2026) : la conversation à voix haute n'a pas pu
            // s'ouvrir ; la dictée ne part que si l'artisan vient de toucher le micro ici, jamais toute seule.
            repli={() => {
              window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
              setConversation(false);
              if (!microTouche.current) return;
              microTouche.current = false;
              champ.avantDictee();
              dictee.demarrer();
            }}
            onDire={(texte) => dernierDire.current(texte)}
            onFermer={() => {
              window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
              setConversation(false);
            }}
            onEcrire={() => {
              window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
              setConversation(false);
            }}
          />
        ) : null}
        <div data-barre-questions>
          <BarreSaisie
            valeur={champ.saisie}
            onChange={champ.setSaisie}
            onEnvoyer={() => void envoyer()}
            occupe={reflexion || pending || envoiDePiece}
            ecoute={dictee.ecoute}
            probleme={dictee.probleme}
            onToucherLaCase={dictee.effacerProbleme}
            invite={invite}
            {...(quantitatifId ? { photo: <BoutonPhoto idPhoto={idPhoto} occupe={reflexion || pending || envoiDePiece} /> } : {})}
            avant={
              <>
                {courante ? (
                  <ReferencesCatalogue
                    question={courante.text}
                    references={references}
                    onChoisir={(r) => {
                      champ.setSaisie("");
                      noter(courante, { value: r, label: r, custom: true });
                    }}
                  />
                ) : null}
              </>
            }
            onDicter={() => {
              champ.avantDictee();
              dictee.demarrer();
            }}
            onArreter={dictee.arreter}
            onAnnulerDictee={() => {
              dictee.annuler();
              champ.rendre();
            }}
            onConversation={() => {
              dictee.annuler();
              deverrouillerLaVoix();
              microTouche.current = true;
              setConversation(true);
            }}
          />
        </div>
      </div>
      <PanneauMonChantier {...chantier} />
      </div>
    </div>
  );
}


/** La clé de l'étape « Suggestions » (la même que le serveur) et sa réponse quand rien n'est coché. */
export const CLE_SUGGESTIONS = "suggestions:choisies";
const AUCUNE_SUGGESTION = "aucune";

/** LES SUGGESTIONS EN DISCUSSION (Greg, 24 décembre 2026 : « Est-ce que tu veux que je te suggère quelque chose, ou tu es sûr
 * d'avoir ton chantier en intégralité ? ») : d'abord la question, puis, s'il veut, les oublis courants nommés, et il répond
 * comme il parle (« oui, l'écran sous-toiture et les contre-lattes »). */
/**
 * LES VALEURS EN UNE PHRASE COURTE (Greg, 26 décembre 2026 : « Comme d'habitude, tu veux telle et telle chose ? Si oui, dis-moi
 * c'est bon, sinon dis-moi ce que tu veux modifier. On n'a pas de temps à perdre »). Trois au plus à voix haute ; la carte à
 * l'écran les montre toutes. Avant : toutes lues, « Je pars sur ces valeurs : … ; … ; …. Je garde ? ».
 */
function phraseDesValeurs(lignes: readonly string[], habitudes: boolean): string {
  const dites = lignes.slice(0, 3).map((l) => l.replace(" : ", " "));
  const reste = lignes.length - dites.length;
  return `${habitudes ? "Comme d'habitude" : "Je prends"} : ${dites.join(", ")}${reste > 0 ? `, et ${reste === 1 ? "une autre" : `${reste} autres`} à l'écran` : ""}. C'est bon, ou tu changes quoi ?`;
}

export const PHRASE_PROPOSER_SUGGESTIONS = "Je te cite les oublis possibles, ou je calcule ?";
export function phraseSuggestions(cases: readonly { label: string }[]): string {
  const noms = cases.slice(0, 6).map((c) => c.label.replace(/\s*\(.*?\)\s*/g, " ").trim().toLowerCase());
  const liste = noms.length > 1 ? `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}` : noms[0];
  return `Souvent, on oublie : ${liste}${cases.length > 6 ? ", et d'autres à l'écran" : ""}. Dis-moi ce que tu prends, ou « rien ».`;
}

const sansAccents = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ");
/** Ce que l'artisan dit des suggestions : « rien » → aucune, « toutes » → toutes, sinon les cases nommées ; `null` si rien de clair. */
export function suggestionsDites(texte: string, cases: readonly { label: string; value: string }[]): string | null {
  const t = sansAccents(texte);
  if (/\b(toutes?|tous)\b/.test(t) && !/\b(rien|aucune?)\b/.test(t)) return cases.map((c) => c.value).join(",");
  const prises = cases.filter((c) => {
    const mots = sansAccents(c.label.replace(/\(.*?\)/g, " ")).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !["pour", "avec", "tous", "gouttiere", "descente"].includes(w));
    return mots.some((w) => t.includes(w.replace(/s$/, "")));
  });
  if (prises.length && !/^\s*(non|rien)\b/.test(t)) return prises.map((c) => c.value).join(",");
  if (/\b(rien|aucune?|non|continue[rz]?|passe[rz]?|c est bon|ca va|pas besoin|complet|sur|tout y est|j ai tout)\b/.test(t)) return AUCUNE_SUGGESTION;
  return null;
}

/** Il veut des suggestions (« oui », « vas-y », « suggère »), il n'en veut pas (« c'est complet »), ou il en nomme déjà. */
export function etapeSuggestions(texte: string, cases: readonly { label: string; value: string }[], listees: boolean): { choix: string | null; phrase: string | null; lister: boolean } {
  const t = sansAccents(texte);
  if (/\b(calcule|calculer|rien|c est bon)\b/.test(t) && !suggestionsDites(texte, cases)) return { choix: AUCUNE_SUGGESTION, phrase: null, lister: false };
  if (!listees && /\b(oui|vas y|suggere|propose|dis moi|ouais|d accord|ok|go|montre)\b/.test(t) && !/\b(complet|pas besoin)\b/.test(t)) {
    const nommees = suggestionsDites(texte, cases);
    if (nommees && nommees !== AUCUNE_SUGGESTION && !/^\s*(oui|ouais|vas y|ok|d accord)\W*$/.test(t)) return { choix: nommees, phrase: null, lister: false };
    return { choix: null, phrase: phraseSuggestions(cases), lister: true };
  }
  const choix = suggestionsDites(texte, cases);
  if (choix) return { choix, phrase: null, lister: false };
  return { choix: null, phrase: listees ? "Je n'ai pas reconnu. Dis-moi le nom, ou « rien »." : PHRASE_PROPOSER_SUGGESTIONS, lister: listees };
}

/** Les suggestions à la voix, sans questions avant (la carte seule) : la même discussion, par-dessus la carte. */
export function ConversationSuggestions({ options, onContinuer, onDire }: { options: readonly { label: string; value: string }[]; onContinuer: (valeur: string) => Promise<void> | void; onDire?: (texte: string) => Promise<ReponseDire | null> }) {
  const listees = useRef(false);
  const [ouverte, setOuverte] = useState(true);
  if (!ouverte) return null;
  return (
    <ModeConversation
      echange
      ouverture={`J'ai compris ton chantier. ${PHRASE_PROPOSER_SUGGESTIONS}`}
      onDire={async (texte) => {
        const e = etapeSuggestions(texte, options, listees.current);
        listees.current = e.lister;
        if (e.choix) {
          // La liste se calcule : la conversation laisse la main à l'écran (la liste se lit, elle ne se rouvre pas dessus).
          window.sessionStorage.setItem(CONVERSATION_OUVERTE, "1");
          await onContinuer(e.choix);
          return e.choix === AUCUNE_SUGGESTION ? "Parfait. Je calcule ta liste." : "C'est noté. Je calcule ta liste.";
        }
        // Un article qui n'est pas dans les suggestions (« et des contre-lattes ») : il part sur le chantier, comme dit.
        if (!e.phrase?.startsWith("Souvent") && onDire && texte.split(/\s+/).length > 2 && /\p{L}{4,}/u.test(texte)) {
          const fait = await onDire(texte).catch(() => null);
          if (fait?.texte) return `${fait.texte} Autre chose dans les oublis, ou on calcule ?`;
        }
        return e.phrase ?? PHRASE_PROPOSER_SUGGESTIONS;
      }}
      onFermer={() => setOuverte(false)}
      onEcrire={() => setOuverte(false)}
    />
  );
}

/** Les propositions de l'étape « Suggestions », quand le serveur l'ouvre (elle passe avant toute autre question). */
/** Un chantier de couverture (sa liste parle d'un toit) : « fenêtre » s'y dit « fenêtre de toit ». */
function chantierDeToit(takeoff: Takeoff): boolean {
  const mots = [...takeoff.purchase.toBuy.map((b) => b.label), ...takeoff.purchase.toQuote.map((q) => q.label), ...(takeoff.suggestions ?? []).map((x) => x.label)].join(" ");
  return /velux|fen[êe]tres? de toit|ardoise|tuile|zinc|goutti[èe]re|fa[îi]tage|couverture/i.test(mots) && !/porte-?fen[êe]tre/i.test(mots);
}

export function suggestionsAProposer(takeoff: Takeoff): { label: string; value: string; categorie?: string; quantite?: string }[] | null {
  const s = takeoff.suggestions ?? [];
  const toit = chantierDeToit(takeoff);
  return s.length > 0 ? s.map((x) => ({ label: toit ? fenetreDuCouvreur(x.label) : x.label, value: x.key, ...(x.categorie ? { categorie: x.categorie } : {}), ...(x.quantite ? { quantite: x.quantite } : {}) })) : null;
}

/** Les cases de l'étape « Suggestions » : dans la carte seule (aucune question) ou dans le fil, après la dernière question. */
function CasesSuggestions({ options, pending, error, onContinuer }: { options: readonly { label: string; value: string; categorie?: string; quantite?: string }[]; pending: boolean; error: ApiError | null; onContinuer: (valeur: string) => void }) {
  const [cochees, setCochees] = useState<ReadonlySet<string>>(() => new Set());
  const basculer = (v: string) =>
    setCochees((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      return next;
    });
  const n = cochees.size;
  const groupes = [...options.reduce((m, o) => m.set(o.categorie ?? "", [...(m.get(o.categorie ?? "") ?? []), o]), new Map<string, (typeof options)[number][]>())];
  return (
    <fieldset aria-label="Suggestions" disabled={pending} className="ml-10 flex flex-col gap-3 rounded-[22px] border p-4" style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: COULEURS_CHAT.bulle }}>
      <legend className="sr-only">Suggestions</legend>
      <div className="flex flex-col gap-0.5">
        <p className="text-[18px] leading-tight font-extrabold tracking-[-0.01em]">Suggestions</p>
        <p className="text-[15px] leading-snug text-[var(--chat-texte)]/75">Coche ce qu&apos;il te faut, on l&apos;ajoute à ta liste.</p>
      </div>
      {/* Greg, 22 novembre 2026 : rangées par catégorie, un petit titre et le compte, repliables ; les plus importantes d'abord. */}
      {groupes.map(([categorie, cases]) => {
        const liste = (
          <ul className="flex flex-col gap-2">
            {cases.map((o) => {
              const on = cochees.has(o.value);
              return (
                <li key={o.value}>
                  {/* TOUTE LA LIGNE SE COCHE (Greg, 19 décembre 2026, iPhone : des cases ne réagissaient pas). Avant : une case
                      cachée (`sr-only`, placée hors de la ligne) sous une étiquette ; Safari pouvait faire défiler le panneau
                      vers elle et le toucher se perdait. Maintenant la ligne est le bouton-case, 56 px de haut au moins. */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => basculer(o.value)}
                    className="pressable flex min-h-14 w-full touch-manipulation items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-[16px] leading-snug font-semibold"
                    style={{ borderColor: on ? COULEURS_CHAT.jaune : COULEURS_CHAT.trait, backgroundColor: on ? "color-mix(in srgb, #FED206 14%, transparent)" : "var(--chat-voile)" }}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none flex size-7 shrink-0 items-center justify-center rounded-lg border-2"
                      style={{ borderColor: on ? COULEURS_CHAT.jaune : "color-mix(in srgb, var(--chat-texte) 45%, transparent)", backgroundColor: on ? COULEURS_CHAT.jaune : "transparent" }}
                    >
                      {on ? <Check size={18} strokeWidth={3} className="text-[#111111]" /> : null}
                    </span>
                    <span className="pointer-events-none min-w-0 grow break-words">{o.label}</span>
                    {/* Greg, 11 décembre 2026 : « quantités déjà calculées » ; rien n'est ajouté sans coche. */}
                    {o.quantite ? <span className="pointer-events-none shrink-0 text-right text-[15px] font-bold tabular-nums text-[var(--chat-texte)]/80">{o.quantite}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        );
        return categorie ? (
          <details key={categorie} open className="group flex flex-col gap-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[15px] font-extrabold">
              <span>{categorie}</span>
              <span className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--chat-texte)]/70">
                {cases.length}
                <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
              </span>
            </summary>
            {liste}
          </details>
        ) : (
          <div key="sans">{liste}</div>
        );
      })}
      <p aria-live="polite" className="text-[13px] text-[var(--chat-texte)]/70">
        {n === 0 ? "Rien de coché : ta liste reste telle que ton devis la dit." : n === 1 ? "1 article sera ajouté à ta liste." : `${n} articles seront ajoutés à ta liste.`}
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      <button
        type="button"
        onClick={() => onContinuer(n > 0 ? options.filter((o) => cochees.has(o.value)).map((o) => o.value).join(",") : AUCUNE_SUGGESTION)}
        disabled={pending}
        className="pressable flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 text-[17px] font-extrabold text-[#111111] disabled:opacity-60"
        style={{ backgroundColor: COULEURS_CHAT.jaune }}
      >
        {pending ? <Loader2 size={18} aria-hidden="true" className="animate-spin" /> : null}
        Continuer
      </button>
    </fieldset>
  );
}

/**
 * ÉTAPE « SUGGESTIONS » (Greg, 17 novembre 2026, points 14 à 17) : après la lecture et avant les questions de précision,
 * une seule étape dans la discussion. Des cases larges, faciles à toucher, un seul bouton « Continuer ». Ce qui est coché
 * s'ajoute à la liste, le reste est ignoré, sans autre question. Les propositions viennent de la fiche du métier (le
 * serveur), sans limite de nombre (skill du fondateur) ; aucune proposition : pas d'étape.
 */
export function SuggestionsCard({ options, pending, error, onContinuer, devisLu = true }: { options: readonly { label: string; value: string; categorie?: string; quantite?: string }[]; pending: boolean; error: ApiError | null; devisLu?: boolean; onContinuer: (valeur: string) => void }) {
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026) : depuis la conversation, « Retour » mène à la liste des quantitatifs (avant, le
  // 8 décembre : l'écran d'où l'on venait). Le retour du téléphone, depuis cette liste, ramène dans la conversation.
  const retourDuChat = useVersMesQuantitatifs();
  // La page derrière ne bouge pas pendant les suggestions (Greg, 14 décembre 2026, iPhone).
  useEffect(() => figerLaPage(), []);
  return (
    <div role="dialog" aria-modal="true" aria-label="Questions de Mobiiz" className="fixed top-0 left-0 z-50 flex h-[100dvh] w-full flex-col text-[var(--chat-texte)]" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <EnTeteChat onFermer={retourDuChat} />
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col">
        <section aria-label="Les questions" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4">
          <Bulle de="mobiiz" label="Message de MOBIIZ">
            <TexteMobiiz>{devisLu ? "J'ai lu ton devis." : "J'ai ta liste."} Avant de calculer, un coup d&apos;œil à ce qu&apos;on oublie souvent.</TexteMobiiz>
          </Bulle>
          <CasesSuggestions options={options} pending={pending} error={error} onContinuer={onContinuer} />
        </section>
      </div>
    </div>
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

/** L'étape des questions : sans aucune question à poser, le calcul part tout seul (rien à valider pour rien). */
export function QuestionsStep({ takeoff, pending, error, onSubmit, onReponses, onDire, ouverture, projectId, quantitatifId, onMaj }: { quantitatifId?: string; onMaj?: (q: QuantitatifDit) => void; /** Le chantier : la discussion se garde en brouillon (« Quantitatif en cours » sur l'accueil). */ projectId?: string; takeoff: Takeoff; pending: boolean; error: ApiError | null; onSubmit: (answers: CounterAnswers) => void; onReponses?: (reponses: NonNullable<CounterAnswers["reponses"]>) => void; onDire?: (texte: string) => Promise<ReponseDire | null>; ouverture?: { message: string | null; boutons: string[] } }) {
  // Décidé à l'ouverture : une discussion commencée reste ouverte quand ses réponses, enregistrées, ne laissent plus de
  // question (« Calculer ma liste » y est proposé, jamais lancé tout seul). Elle n'est jamais démontée en route : ses
  // réponses écrites et ses « Je ne sais pas » vivent en elle jusqu'au calcul.
  // La question de Mobiiz qui attend sa réponse ouvre aussi la discussion : rien ne se calcule avant.
  const douteOuvert = Boolean(ouverture?.boutons.length);
  const [commencee, setCommencee] = useState(() => douteOuvert || counterQuestions(takeoff).length > 0);
  // Une question née après coup (une case cochée dans les suggestions qui demande une précision) ouvre la discussion.
  if (!commencee && (douteOuvert || counterQuestions(takeoff).length > 0)) setCommencee(true);
  // Sans aucune question : les suggestions d'abord (Greg, 18 novembre 2026 : à la fin, avant le quantitatif), puis le calcul.
  const aSuggerer = onReponses ? suggestionsAProposer(takeoff) : null;
  const started = useRef(false);
  useEffect(() => {
    if (commencee || aSuggerer || started.current) return;
    started.current = true;
    onSubmit({ reponses: [], ajouts: [], retraits: [] });
  }, [commencee, aSuggerer, onSubmit]);
  if (!commencee) {
    if (aSuggerer && onReponses) return <SuggestionsCard options={aSuggerer} devisLu={takeoff.devisLu !== false} pending={pending} error={error} onContinuer={(valeur) => onReponses([{ question: CLE_SUGGESTIONS, valeur }])} />;
    return error ? <ErrorNotice error={error} /> : <CalculScreen />;
  }
  return <QuestionsScreen takeoff={takeoff} pending={pending} error={error} onSubmit={onSubmit} {...(onReponses ? { onReponses } : {})} {...(onDire ? { onDire } : {})} {...(ouverture ? { ouverture } : {})} {...(projectId ? { projectId } : {})} {...(quantitatifId ? { quantitatifId } : {})} {...(onMaj ? { onMaj } : {})} />;
}
