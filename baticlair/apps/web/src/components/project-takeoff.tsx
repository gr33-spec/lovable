"use client";

import { envoyerATous } from "@/lib/envoi-en-attente";
import { useRouter } from "next/navigation";

import { ArrowLeft, ChevronRight, CircleCheck, MessageCircle, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useActionChantier } from "@/lib/actions-chantier";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { useVersMesQuantitatifs } from "@/lib/history";
import { AssistantMessage, Say } from "@/components/chat";
import { useSelectionSend } from "@/components/selection-send";
import { COMMENCER_LES_POINTS, pasEncoreEnvoyes } from "@/lib/points-a-verifier";
import { AnalysisScreen, CalculScreen, ConversationSuggestions, lectureAnnoncee, CLE_SUGGESTIONS, DouteAvantEnvoi, LotsCard, type ReponseDire, lotsAConfirmer, notifyReady, QuestionsStep, SuggestionsCard, suggestionsAProposer, type CounterAnswers } from "@/components/journey";
import { DemandesPerso } from "@/components/demande-perso";
import { specialiteDuMetier, type LotAEnvoyer } from "../../../../packages/domain/src/groupe/specialites";
import { ProjectPriceRequests } from "@/components/project-price-requests";
import { type ItemEdit } from "@/components/purchase-list";
import { PREFIXE_QUANTITATIF_EN_COURS } from "@/lib/quantitatifs-en-cours";
import { AssistantMobiiz } from "@/components/assistant-mobiiz";
import { CONVERSATION_OUVERTE, deverrouillerLaVoix, direAVoixHaute, ModeConversation } from "@/components/mode-conversation";
import { flushSync } from "react-dom";
import { sessionVoixOuverte } from "@/lib/voix-realtime";
import { ChoixEcrireParler } from "@/components/choix-ecrire-parler";
import { SiteUnitsView } from "@/components/site-units-view";
import { SendPreview } from "@/components/send-preview";
import { SupplyList } from "@/components/supply-list";
import { basculerLigneGroupe, lienValider, lignesAPreciserPourGroupe, lignesAProposer, lignesAuGroupe, lignesBientot, nomsDesLignes, useGroupeDeLaListe, type GroupeDeLaListe } from "@/components/proposition-groupe";
import { dateCourte } from "@/lib/ag-v1";
import { type DecisionHandlers } from "@/components/takeoff-view";
import { useProgressRefresh } from "@/components/project-progress";
import { Button, ButtonLink, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, type PriceRequest, type Project, type ProjectDocument, type PurchaseItem, type Quantitatif, type ReadingState, type ScreenRow, type Takeoff, type TakeoffLine } from "@/lib/api";
import { corrigerUnArticle, retirerUneLigne } from "@/lib/corrections-liste";
import type { QuantitatifDit } from "@/lib/discussion-chantier";
import { unreadableMessage } from "@/lib/fr";
import { useListPage } from "@/lib/list-page";
import { useResource } from "@/lib/use-resource";

/** Le devis client peut être lu par l'IA : texte lu, ou lecture locale en panne (l'IA lit alors le PDF). */
export function canPrepareTakeoff(doc: ProjectDocument): boolean {
  return doc.status === "read" || doc.reading?.errorCode === "read_failed";
}


/**
 * LE CHAT DU CHANTIER, après le dépôt du devis (référentiel §21) :
 *  1. BatiClair lit le devis, étapes visibles ;
 *  2. il dit ce qu'il a compris (ouvrages, mesures, hypothèses : pente 45°, zone 3) ;
 *  3. UNE question à la fois, seulement si elle change la commande, toujours à boutons ;
 *  4. la carte du quantitatif, rangée par ouvrage, hypothèses modifiables ;
 *  5. « Envoyer aux négoces ».
 * Jamais de quantité demandée à l'artisan. Le devis lu reste à un appui pour corriger une ligne.
 */
export function ProjectTakeoff({
  projectId,
  clientQuote,
  archived,
  autoStart,
  onProjectChanged,
  onRedeposit,
  onHasList,
}: {
  /** « J'ai déjà ma liste » : une liste sans devis existe ; le chantier ne propose plus de déposer un devis. */
  onHasList?: (has: boolean) => void;
  projectId: string;
  clientQuote: ProjectDocument | null;
  archived: boolean;
  /** Devis tout juste déposé : la lecture part d'elle-même. */
  autoStart: boolean;
  /** La lecture a nommé le chantier (« Chantier Dupont ») : l'en-tête se relit. */
  onProjectChanged?: () => void;
  /** Retire le devis déposé (illisible, ou rien lu dedans) pour en déposer un autre : « Réessayer » d'un fichier. */
  onRedeposit?: () => Promise<void>;
}) {
  // Le chat passe par la même porte que les partenaires (§38) : /v1/quantitatifs, avec le détail de l'écran.
  const fetchQuantitatif = useCallback(
    (signal: AbortSignal) => api<{ items: Quantitatif[]; ia_disponible: boolean }>(`/v1/quantitatifs?projetId=${encodeURIComponent(projectId)}&ecran=1`, { signal }),
    [projectId],
  );
  const { data: raw, setData, error, reload, refresh } = useResource(fetchQuantitatif);
  const quantitatif = raw?.items[0] ?? null;
  const data = useMemo(() => {
    if (!raw) return null;
    const q = raw.items[0];
    const reading: ReadingState | null = q?.etat === "en_cours" ? { status: "reading", reason: null, ...(q.lecture ?? {}) } : q?.etat === "erreur" ? { status: "failed", reason: q.erreur?.raison ?? null } : null;
    return { takeoff: q?.ecran ?? null, aiAvailable: raw.ia_disponible, reading };
  }, [raw]);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<ApiError | null>(null);
  // Le devis lu, ligne par ligne : fermé, ouvert pour corriger, ou ouvert directement sur « ajouter un article ».
  // §50.7 : « Ajouter un article » ouvre sa fiche (plus de voix).
  const [showList, setShowList] = useState<false | "ajouter">(false);
  const [sendSignal, setSendSignal] = useState(0);
  // §48.5 : « Envoyer une sélection à un autre fournisseur » ; une sélection partie fait relire les demandes.
  const [requestsSignal, setRequestsSignal] = useState(0);
  const selection = useSelectionSend(projectId, () => setRequestsSignal((n) => n + 1));
  const [sent, setSent] = useState(false);
  // « Aperçu » : le mail et le PDF du fournisseur, par-dessus la liste.
  const [previewing, setPreviewing] = useState(false);
  const [communeDemandee, setCommuneDemandee] = useState(false);
  const [commune, setCommune] = useState("");
  // Assistant Mobiiz (Greg, 31 octobre 2026) : la conversation et le PDF, par-dessus « Ton chantier ».
  const [assistant, setAssistant] = useState(false);
  // PARLER À MOBIIZ (Greg, 21 décembre 2026) : modifier la liste d'un devis à la voix, avec l'onde, pause et reprise.
  // LE MODE CONVERSATION (Greg, 21 décembre 2026) : ouvert pendant les questions, il reprend sur la liste.
  // Le drapeau ne sert qu'une fois (passage des questions à la liste) : lu puis effacé, il ne rouvre jamais
  // la conversation sur un autre écran.
  const [conversation, setConversation] = useState(false);
  const [choix, setChoix] = useState(false);
  // LE MICRO JAUNE DE LA DISCUSSION ÉCRITE (24 décembre 2026) : touché avant que le serveur ait dit si la conversation à voix
  // haute existe, il l'ouvrait quand même ; sans elle, on tombait sur l'ancienne conversation plein écran. Maintenant, comme
  // aux questions et au départ d'un quantitatif : la discussion écrite revient et la dictée part (`repli`).
  const [depuisLeMicro, setDepuisLeMicro] = useState(false);
  const [dicter, setDicter] = useState(false);
  // La liste a sa page (`?vue=fournitures`) ; sur le chantier, elle tient en une ligne. Après l'envoi, les réponses des
  // fournisseurs passent en haut du chantier (retour du fondateur, 2026-10-05).
  const [page, setPage] = useListPage();
  // Un chantier de plusieurs logements s'ouvre « par logement » ; le total à commander est à l'onglet d'à côté.
  const [unitsView, setUnitsView] = useState(true);
  // Après « Envoyer aux négoces » : l'aperçu d'envoi et les demandes passent devant la liste.
  const [overview, setOverview] = useState(false);
  /** Le contrôle avant l'envoi a bloqué la dernière validation : la feuille d'envoi ne s'ouvre pas. */
  const bloqueParLeControle = useRef(false);
  // Correction après test de Greg (30 octobre 2026, point 2) : une demande de prix commencée (feuille d'envoi ouverte)
  // reprend ici, sur l'écran d'envoi ; la feuille relit son brouillon et rouvre l'étape quittée.
  useEffect(() => {
    const c = new AbortController();
    api<{ brouillon: { donnees: { ouvert?: boolean } } | null }>(`/v1/brouillons/un?cle=${encodeURIComponent(`envoi:${projectId}`)}`, { signal: c.signal }).then(
      (r) => {
        if (r.brouillon?.donnees.ouvert) setOverview(true);
      },
      () => undefined,
    );
    return () => c.abort();
  }, [projectId]);
  // Point 8 (Greg, 28 octobre 2026) : une fois la demande partie, « Modifier ma liste » va dans le menu « ··· ».
  useActionChantier("modifier-liste", "Modifier ma liste", () => (setOverview(false), setPage(true)), !archived && (sent || overview) && !page);
  const started = useRef(false);
  const refreshProgress = useProgressRefresh();
  const readable = clientQuote ? canPrepareTakeoff(clientQuote) : false;

  const update = useCallback(
    (q: Quantitatif) => {
      setData((prev) => (prev ? { ...prev, items: [q] } : prev));
      refreshProgress();
    },
    [setData, refreshProgress],
  );

  const run = useCallback(async <T,>(action: () => Promise<T>, onDone: (value: T) => void) => {
    setPending(true);
    setActionError(null);
    try {
      onDone(await action());
    } catch (e) {
      setActionError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }, []);

  // `confirmeGros` (Greg, 30 octobre 2026, décision 3) : un devis de plus de 150 lignes compte pour 2 analyses ; le serveur
  // le dit avant la lecture, l'artisan lance (ou note sa liste à la main).
  const prepare = useCallback((confirmeGros = false) => {
    if (!clientQuote) return;
    // Gros devis : la porte répond « en_cours » et la lecture continue sur le serveur ; l'écran la suit (audit B3).
    void run(
      () => api<Quantitatif>(`/v1/quantitatifs?ecran=1`, { method: "POST", body: { documentId: clientQuote.id, ...(confirmeGros ? { confirmeGros: true } : {}) } }),
      (q) => {
        update(q);
      },
    );
  }, [clientQuote, run, update]);

  // Lecture en cours sur le serveur : on regarde chaque seconde où elle en est (Greg, 17 novembre 2026 : « 24 secondes,
  // c'est trop long » ; avant : toutes les 3 secondes, soit jusqu'à 3 secondes d'attente pour rien après la fin).
  const readingNow = data?.takeoff === null && data.reading?.status === "reading";
  useEffect(() => {
    if (!readingNow) return;
    // `refresh`, pas `reload` : une réponse lente du serveur n'est jamais annulée par le coup d'œil suivant.
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [readingNow, refresh]);

  // §48 : le calcul (appel IA n° 2) tourne sur le serveur : on regarde chaque seconde s'il a fini (avant : toutes les 3).
  const phase = quantitatif?.phase ?? "resultat";
  const calculating = Boolean(data?.takeoff) && phase === "calcul";
  useEffect(() => {
    if (!calculating) return;
    const t = setInterval(refresh, 1000);
    return () => clearInterval(t);
  }, [calculating, refresh]);
  // Les étapes qui finissent pendant que l'artisan est ailleurs : on le prévient (et le nom lu du devis s'affiche).
  const step = !data ? null : !data.takeoff ? "lecture" : phase;
  const lastStep = useRef<string | null>(null);
  useEffect(() => {
    const before = lastStep.current;
    lastStep.current = step;
    if (before === "lecture" && step && step !== "lecture") {
      onProjectChanged?.();
      if (step === "questions") notifyReady("Ton devis est lu", "Il me manque quelques infos pour ta commande.", `chantier-${projectId}`);
    }
    if (before === "calcul" && step === "resultat") notifyReady("Ta liste est prête", "Les matériaux sont calculés : il te reste à vérifier les lignes orange.", `chantier-${projectId}`);
  }, [step, onProjectChanged, projectId]);

  // JAMAIS PERDU AU MILIEU (Greg, 14 décembre 2026, iPhone) : quand la discussion, les suggestions, le calcul ou l'assistant
  // se ferment, et après chaque phrase qui recalcule la liste, l'écran remonte en douceur en haut de la liste (le titre du
  // chantier et la première ligne visibles).
  const ecranPlein = Boolean(data?.takeoff) && (phase === "questions" || phase === "calcul" || assistant || (data?.takeoff?.status === "draft" && !archived && !lotsAConfirmer(data.takeoff) && suggestionsAProposer(data.takeoff) !== null));
  const [recalculs, setRecalculs] = useState(0);
  const etaitPlein = useRef(ecranPlein);
  const recalculsVus = useRef(0);
  useEffect(() => {
    const ferme = etaitPlein.current && !ecranPlein;
    const recalcule = recalculs !== recalculsVus.current && !ecranPlein;
    etaitPlein.current = ecranPlein;
    recalculsVus.current = recalculs;
    if (!ferme && !recalcule) return;
    // Après le petit défilement nul de la fermeture du clavier (`useTyping`), qui arrêterait net un défilement doux.
    const id = window.setTimeout(() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 80);
    return () => window.clearTimeout(id);
  }, [ecranPlein, recalculs]);
  // LE RETOUR DU TÉLÉPHONE RAMÈNE DANS LA CONVERSATION (Greg, 24 décembre 2026) : la liste qui suit les questions garde une
  // étape d'historique ; le geste de retour rouvre la discussion du chantier (une fois), au lieu de quitter le chantier.
  const [apresDiscussion, setApresDiscussion] = useState(false);
  const vuLesQuestions = useRef(false);
  useEffect(() => {
    if (phase === "questions" || phase === "calcul") vuLesQuestions.current = Boolean(data?.takeoff);
    else if (vuLesQuestions.current) {
      vuLesQuestions.current = false;
      setApresDiscussion(true);
    }
  }, [phase, data?.takeoff]);
  useFermerAuRetour(apresDiscussion && !ecranPlein && !conversation, () => {
    setApresDiscussion(false);
    setAssistant(true);
  });
  // « REPRENDRE » (`?discussion=1`, Greg, 24 décembre 2026) : la conversation se rouvre directement. Pendant les questions elle
  // est déjà à l'écran ; sur une liste prête, la discussion s'ouvre par-dessus. Le paramètre ne sert qu'une fois.
  const versMesQuantitatifs = useVersMesQuantitatifs();
  const [parReprise, setParReprise] = useState(false);
  const pretPourReprise = Boolean(data?.takeoff) && phase === "resultat" && Boolean(quantitatif) && !archived;
  const repriseVoulue = useRef(false);
  useEffect(() => {
    if (!data?.takeoff) return;
    const adresse = new URL(window.location.href);
    if (adresse.searchParams.has("discussion")) {
      repriseVoulue.current = true;
      adresse.searchParams.delete("discussion");
      window.history.replaceState(window.history.state, "", adresse);
    }
    if (phase !== "resultat") repriseVoulue.current = false;
    if (!repriseVoulue.current || !pretPourReprise) return;
    const id = window.setTimeout(() => {
      repriseVoulue.current = false;
      setParReprise(true);
      setAssistant(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [data?.takeoff, phase, pretPourReprise]);
  const hasList = Boolean(data?.takeoff);
  useEffect(() => {
    onHasList?.(hasList);
  }, [hasList, onHasList]);

  // Groupé depuis la liste (Greg, 5 décembre 2026) : les lignes que le catalogue actif du département peut prendre.
  const [versionGroupe, setVersionGroupe] = useState(0);
  const groupe = useGroupeDeLaListe(projectId, data?.takeoff, versionGroupe);
  const routeurGroupe = useRouter();
  // « Aussi en groupé » : un toucher. S'il reste quelque chose à confirmer (la première fois), « Vérifie et valide » s'ouvre.
  const basculerGroupe = useCallback(
    async (key: string, on: boolean): Promise<string | null> => {
      const r = await basculerLigneGroupe(projectId, key, on);
      if ("valider" in r) {
        routeurGroupe.push(lienValider(projectId, [key]));
        return null;
      }
      setVersionGroupe((v) => v + 1);
      return "phrase" in r ? r.phrase : r.erreur;
    },
    [projectId, routeurGroupe],
  );
  // Une discussion de questions finie (la liste calculée, ou envoyée) : son brouillon « Quantitatif en cours » s'efface, pour
  // que l'accueil ne propose jamais de reprendre ce qui est fini.
  const takeoffId = data?.takeoff?.id ?? null;
  const fini = Boolean(data?.takeoff) && (quantitatif?.phase === "resultat" || data?.takeoff?.status !== "draft");
  useEffect(() => {
    if (!takeoffId || !fini) return;
    void api(`/v1/brouillons?cle=${encodeURIComponent(`${PREFIXE_QUANTITATIF_EN_COURS}${takeoffId}`)}`, { method: "DELETE" }).catch(() => undefined);
  }, [takeoffId, fini]);
  // Devis tout juste déposé : on lit sans attendre un appui de plus.
  useEffect(() => {
    if (!autoStart || started.current || !data || data.takeoff || !data.aiAvailable || !readable || archived) return;
    started.current = true;
    prepare();
  }, [autoStart, data, readable, archived, prepare]);


  if (error && !data) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return lectureAnnoncee() ? <AnalysisScreen /> : <Spinner />;

  const takeoff = data.takeoff;

  if (!takeoff) {
    if (!clientQuote) return null;
    // §50.1 : un devis illisible dit pourquoi en une phrase ; « Réessayer » repart du dépôt.
    if (!readable) {
      return clientQuote.status === "failed" ? (
        <ReadFailure sentence={unreadableMessage(clientQuote.reading?.errorCode)} disabled={archived} {...(onRedeposit ? { onRetry: () => void run(onRedeposit, () => undefined) } : {})} />
      ) : (
        <AnalysisScreen />
      );
    }
    if (!data.aiAvailable) {
      return (
        <AssistantMessage>
          <Say>La lecture automatique n&apos;est pas encore activée sur ton compte.</Say>
        </AssistantMessage>
      );
    }
    // Jamais d'analyse sans fin : une lecture refusée au départ (aucune lecture ne tourne) ou un serveur qui ne répond plus
    // pendant la lecture se disent, avec leur raison et « Réessayer ».
    const refused = actionError !== null && data.reading?.status !== "reading";
    const lost = error !== null && data.reading?.status === "reading";
    const failed = (data.reading?.status === "failed" || refused || lost) && !pending;
    if (!failed) return <AnalysisScreen lignes={data.reading?.lignes ?? []} total={data.reading?.total ?? 0} />;
    const shown = refused ? actionError : lost ? error : actionError;
    if (refused && actionError?.reason === "gros_devis") return <GrosDevis phrase={actionError.phrase ?? "Ce devis fait plus de 150 lignes : il compte pour 2 analyses."} pending={pending} disabled={archived} onLancer={() => prepare(true)} onAnnuler={onRedeposit} />;
    // §50.1 : en cas d'échec, la raison en une phrase et « Réessayer ». RIEN NE PART VIDE : une lecture qui n'a trouvé aucune
    // ligne ne fait jamais une liste, elle se relit.
    const nothingRead = (data.reading?.reason === "nothing_read" && !refused && !lost) || (refused && actionError?.reason === "nothing_read");
    const sentence = nothingRead
      ? "Je n'ai rien lu dans ce devis."
      : data.reading?.reason === "metier_bientot" && !refused && !lost
        ? "Ce métier arrive bientôt sur Mobiiz."
      : refused
        ? // La phrase du serveur d'abord (« Confirme d'abord ton adresse e-mail… »), jamais le message général de son code
          // (ami de Greg, 23 novembre 2026 : « Un champ n'est pas correctement rempli » sur un e-mail pas encore confirmé).
          (shown?.phrase ?? shown?.message ?? "Je n'ai pas pu lancer la lecture de ce devis.")
        : lost
          ? "Je n'ai plus de nouvelles de la lecture de ce devis."
          : "Je n'ai pas réussi à lire ce devis jusqu'au bout.";
    return <ReadFailure sentence={sentence} disabled={archived} onRetry={lost ? reload : () => prepare()} renvoyerLien={refused && actionError?.reason === "email_non_verifie"} />;
  }

  // §48 ÉTAPE 3 : les questions de comptoir, toutes d'un coup, AVANT le calcul. Puis ÉTAPE 4 : le calcul.
  const qid0 = encodeURIComponent(quantitatif!.id);
  // Un refus du serveur (une réponse qui ne passe pas) : l'écran reprend l'état enregistré, pour ne jamais renvoyer une
  // réponse déjà prise ni reposer une question déjà réglée (recette en ligne du 16 novembre 2026).
  const relu = <T,>(appel: Promise<T>) =>
    appel.catch((e: unknown) => {
      reload();
      throw e;
    });
  const repondre = (reponses: NonNullable<CounterAnswers["reponses"]>) => run(() => relu(api<Quantitatif>(`/v1/quantitatifs/${qid0}/reponses?ecran=1`, { method: "POST", body: { reponses } })), update);
  // « Ajoute un Velux » à tout moment (Greg, 28 novembre 2026) : l'article passe par le moteur ; la phrase de ce qui est fait revient.
  const dire = async (texte: string): Promise<ReponseDire | null> => {
    const q = await api<Quantitatif & { message?: string; boutons?: string[] }>(`/v1/quantitatifs/${qid0}/dire?ecran=1`, { method: "POST", body: { texte } });
    // La phrase est passée : un refus d'avant (le contrôle avant l'envoi) n'a plus lieu d'être affiché.
    setActionError(null);
    update(q);
    setRecalculs((n) => n + 1);
    // Un doute de la fiche chantier : ses choix sont de vrais boutons, comme les autres questions (Greg, 29 novembre 2026).
    return q.message ? { texte: q.message, boutons: q.boutons ?? [] } : null;
  };
  const calculate = (answers: CounterAnswers) =>
    // RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « on passe directement à la liste ») : l'assistant de la liste ne se rouvre
    // jamais tout seul derrière la discussion.
    run(() => relu(api<Quantitatif>(`/v1/quantitatifs/${qid0}/calcul?ecran=1`, { method: "POST", body: answers })), update);
  // Étape « Suggestions » (Greg, 17 et 18 novembre 2026) : une carte à cases, « Continuer », dès qu'il y a une suggestion.
  // Règle changée (Greg, 18 novembre 2026, soir) : elle arrive À LA FIN, après les questions et juste avant le quantitatif.
  // Avant : après la lecture, avant les questions. Tant qu'une question reste à poser, la discussion la pose et montre les
  // cases après la dernière réponse ; sans aucune question, la carte seule, avant la liste. Un devis de plusieurs lots
  // passe d'abord par sa carte « Parties du devis ».
  const suggestions = takeoff.status === "draft" && !archived && phase !== "calcul" && !lotsAConfirmer(takeoff) ? suggestionsAProposer(takeoff) : null;
  // Pendant les questions, c'est la discussion qui montre les cases (sans jamais se fermer) ; ici, seulement une liste déjà
  // calculée dont l'étape n'est pas passée.
  // Venu en parlant (la conversation suit), les suggestions se proposent à voix haute (Greg, 24 décembre 2026).
  if (suggestions && phase !== "questions")
    return (
      <>
        <SuggestionsCard options={suggestions} devisLu={takeoff.devisLu !== false} pending={pending} error={actionError} onContinuer={(valeur) => void repondre([{ question: CLE_SUGGESTIONS, valeur }])} />
        {typeof window !== "undefined" && window.sessionStorage.getItem(CONVERSATION_OUVERTE) === "1" ? <ConversationSuggestions options={suggestions} onContinuer={(valeur) => repondre([{ question: CLE_SUGGESTIONS, valeur }])} onDire={dire} /> : null}
      </>
    );
  if (phase === "questions" && takeoff.status === "draft" && !archived) {
    // §52 : un devis de plus d'un lot passe d'abord par la carte « Lots repérés » ; « C'est bon » ouvre les questions.
    if (lotsAConfirmer(takeoff)) {
      const confirmLots = (metiers: string[]) =>
        run(
          () => api<Takeoff>(`/v1/takeoffs/${encodeURIComponent(takeoff.id)}/answers`, { method: "POST", body: { key: "lots:confirmes", value: metiers.join(",") } }),
          (t) => setData((prev) => (prev ? { ...prev, items: prev.items.map((x, i) => (i === 0 ? { ...x, ecran: t } : x)) } : prev)),
        );
      return <LotsCard takeoff={takeoff} pending={pending} error={actionError} onConfirm={(m) => void confirmLots(m)} />;
    }
    return (
      <QuestionsStep
        projectId={projectId}
        takeoff={takeoff}
        pending={pending}
        error={actionError}
        onSubmit={calculate}
        onReponses={(r) => void repondre(r)}
        onDire={dire}
        {...(quantitatif ? { quantitatifId: quantitatif.id, onMaj: update } : {})}
        {...(quantitatif?.message_mobiiz
          ? { ouverture: { message: quantitatif.message_mobiiz, boutons: quantitatif.doute?.cerveau ? quantitatif.doute.boutons : [] } }
          : (quantitatif as QuantitatifDit | null)?.conflit
            ? { ouverture: { message: (quantitatif as QuantitatifDit).conflit!.question, boutons: (quantitatif as QuantitatifDit).conflit!.boutons } }
            : {})}
      />
    );
  }
  if (phase === "calcul") return <CalculScreen />;

  // Une liste lue avant la règle « rien ne part vide » et restée sans ligne : jamais de bouton d'envoi ; on repart du dépôt.
  if (takeoff.purchase.toBuy.length + takeoff.purchase.toQuote.length === 0 && takeoff.lines.length === 0) {
    return <ReadFailure sentence="Je n'ai rien lu dans ce devis." disabled={archived} {...(onRedeposit ? { onRetry: () => void run(onRedeposit, () => undefined) } : {})} />;
  }
  const draft = takeoff.status === "draft";
  const units = takeoff.logements ?? null;
  const editable = !archived;
  // LE MODE CONVERSATION SUIT JUSQU'À LA LISTE (Greg, 21 décembre 2026 : « le truc s'est arrêté tout seul ») : le drapeau
  // posé par la dictée ou les questions est lu ICI, quand la liste s'affiche (avant : lu dès l'ouverture du chantier, il
  // était effacé avant les questions, qui perdaient la conversation). La conversation l'efface en s'ouvrant.
  // RÈGLE CHANGÉE (Greg, 24 décembre 2026 : « ça m'a remis l'IA conversationnelle comme si j'avais rien dit, alors que le
  // quantitatif était caché derrière ») : avant, la conversation se rouvrait en plein écran sur la liste ; maintenant la
  // liste s'affiche, Mobiiz le dit une fois à voix haute, et « Parler avec Mobiiz » reprend la conversation.
  if (editable && quantitatif && typeof window !== "undefined" && window.sessionStorage.getItem(CONVERSATION_OUVERTE) === "1") {
    window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
    // La conversation en direct (un panneau compact, la liste visible au-dessus) continue sur la liste ; la conversation
    // d'avant (plein écran) ne s'y rouvre pas : une phrase dite, puis « Modifier ».
    if (!sent && sessionVoixOuverte()) {
      if (!conversation) setConversation(true);
    } else if (!sent) void direAVoixHaute("Voilà ta liste. Si tu veux changer quelque chose, touche Modifier.");
  }
  // Toutes les actions passent par la porte : réponses, corrections, validation.
  const qid = encodeURIComponent(quantitatif!.id);
  const call = (path: "reponses" | "corrections" | "validation", body?: unknown) =>
    run(
      () =>
        api<Quantitatif>(`/v1/quantitatifs/${qid}/${path}?ecran=1`, { method: "POST", ...(body !== undefined ? { body } : {}) }).catch((e: unknown) => {
          // Le contrôle avant l'envoi a bloqué : sa question (et ses boutons) s'affiche sur la liste, relue du serveur.
          if (e instanceof ApiError && e.reason === "controle_final") {
            bloqueParLeControle.current = true;
            // On reste sur la liste : la question du contrôle s'y affiche, avec ses boutons.
            setOverview(false);
            reload();
          }
          throw e;
        }),
      update,
    );
  const ligne = (f: LineFieldsInput) => ({ libelle: f.designation, quantite: f.quantity, unite: f.unit, reference: f.reference });
  const answer = (key: string, value: string | { value: string; unit: string } | null) =>
    call("reponses", { reponses: [value !== null && typeof value === "object" ? { question: key, valeur: value.value, unite: value.unit } : { question: key, valeur: value }] });
  const handlers: DecisionHandlers = {
    onDecide: (d) => {
      return call("reponses", { reponses: [{ question: d.key, valeur: "ok" }] });
    },
    onDecideMany: (ds) => {
      return call("reponses", { reponses: ds.map((d) => ({ question: d.key, valeur: "ok" })) });
    },
    onAnswer: (key, value) => {
      return answer(key, value);
    },
    onSaveLine: (lineId, fields) => call("corrections", { action: "modifier_ligne", id: lineId, ligne: ligne(fields) }),
    onDeleteLine: (lineId) => call("corrections", { action: "retirer", id: lineId }),
  };
  // § 41.4 : chaque ligne du quantitatif se réécrit d'un tap. Ligne reprise du devis : on corrige la ligne du
  // devis ; ligne calculée : les mots de l'artisan passent devant le calcul, qui reste visible.
  const editItem = (item: PurchaseItem, e: ItemEdit) => corrigerUnArticle(takeoff, item, e, (corps) => call("corrections", corps));
  // « Envoyer aux négoces » : la liste est validée (si elle ne l'est pas encore), puis l'aperçu s'ouvre (§45.9).
  const send = () => {
    setShowList(false);
    setPage(false);
    setOverview(true);
    bloqueParLeControle.current = false;
    if (draft) void call("validation").then(() => (bloqueParLeControle.current ? undefined : setSendSignal((n) => n + 1)));
    else setSendSignal((n) => n + 1);
  };
  // RÈGLE CHANGÉE (Greg, 7 décembre 2026 : « ajouter au groupé n'empêche JAMAIS d'envoyer aussi la demande aux négoces ») :
  // avant, « Demander les prix » ouvrait d'abord « … peuvent partir dans l'achat groupé. Tu les ajoutes ? » ; maintenant, la
  // demande part tout de suite, et le groupé se propose sur une carte du chantier (`CarteGroupeDuChantier`). Une ligne déjà
  // au groupé ne part pas en même temps chez les négoces (règle du serveur du 7 novembre, gardée) ; le reste, toujours.
  // COMMUNE ABSENTE (Greg, 12 décembre 2026, dictée zinc : « Chantier Aucun », « livraison à Aucun ») : sans commune, un champ
  // simple la demande juste avant l'envoi au négoce ; « Envoyer sans commune » reste possible (jamais bloquant).
  // Un chantier qui a déjà son adresse (« 5 rue du Port, Douarnenez ») ne la redemande pas : son négoce la lit déjà.
  const demanderLesPrix = async () => {
    if (!(takeoff?.purchase.livraison || takeoff?.purchase.communeInconnue) || !editable) return send();
    const projet = await api<Project>(`/v1/projects/${projectId}`).catch(() => null);
    if (projet?.address?.trim()) send();
    else setCommuneDemandee(true);
  };
  // « Aperçu » : le mail et le PDF tels qu'ils partiraient, liste validée ou non (lignes orange comprises) ; rien ne part.
  const preview = () => setPreviewing(true);
  // Mettre une ligne de côté : un article de la liste sort de la liste (la liste validée le reste) ; une ligne du devis
  // à préciser avec le fournisseur est retirée.
  // §50.7 : une ligne du chantier en bref se corrige (texte) ou se retire (vide), comme une ligne de la liste.
  const editBrief = (cle: string, texte: string) => call("corrections", { action: "bref", cle, texte });
  const setAside = (row: ScreenRow) => retirerUneLigne(row, (corps) => call("corrections", corps));
  // RÈGLE CHANGÉE (Greg, 12 décembre 2026) : la liste arrive prête, l'assistant ne s'ouvre plus tout seul (avant, 31 octobre :
  // une fois par liste lue, avec ses précisions à donner). Il s'ouvre par « Mobiiz » dans la barre d'envoi.
  let body: React.ReactNode;
  if (showList) {
    body = (
      <>
        <button type="button" onClick={() => setShowList(false)} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-bold text-accent-text">
          <ArrowLeft size={18} aria-hidden="true" />
          Revenir à ma liste
        </button>
        {editable && quantitatif ? (
          <AjouterUnArticle
            onAjouter={async (l) => {
              await call("corrections", { action: "ajouter", ligne: l });
            }}
            onFini={() => setShowList(false)}
          />
        ) : editable ? (
          <AddLine
            startOpen
            pending={pending}
            onAdd={async (fields) => {
              await call("corrections", { action: "ajouter", ligne: ligne(fields) });
              setShowList(false);
            }}
          />
        ) : null}
      </>
    );
  } else if (units && unitsView) {
    body = (
      <SiteUnitsView
        data={units}
        onTotal={() => {
          setUnitsView(false);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  } else {
    // §50.7 : « Ton chantier », le document que reçoit le fournisseur ; dessous, en petit, ajouter un article, envoyer une sélection.
    // Assistant Mobiiz (Greg, 31 octobre 2026) : avant l'envoi, une carte ouvre l'assistant (conversation + PDF).
    body = (
      <>
      {editable && quantitatif?.doute ? <DouteAvantEnvoi doute={quantitatif.doute} onChoisir={dire} /> : null}
      <SupplyList
        projectId={projectId}
        takeoff={takeoff}
        editable={editable}
        pending={pending}
        handlers={handlers}
        onEditItem={editItem}
        onSetAside={setAside}
        onSend={() => void demanderLesPrix()}
        onPreview={preview}
        groupePreciser={lignesAPreciserPourGroupe(groupe)}
        groupeBientot={archived ? undefined : lignesBientot(groupe)}
        {...(groupe?.bientot ? { groupeBientotInfo: groupe.bientot } : {})}
        auGroupe={lignesAuGroupe(groupe)}
        groupeDispo={archived ? undefined : new Map(lignesAProposer(groupe).map((l) => [l.key, lienValider(projectId, [l.key])] as const))}
        {...(archived ? {} : { onGroupe: basculerGroupe })}
        onMobiiz={
          editable && sent && quantitatif && !assistant
            ? // LA DISCUSSION RESTE APRÈS L'ENVOI (Greg, 24 décembre 2026) : elle rouvre le fil du chantier, à l'écrit.
              () => setAssistant(true)
            : editable && !sent && quantitatif && !assistant
            ? // ÉCRIRE OU PARLER, IL CHOISIT (Greg, 26 décembre 2026). RÈGLE CHANGÉE : avant (23 décembre), la voix partait d'office.
              () => setChoix(true)
            : null
        }
        error={actionError}
        docked={false}
        sent={sent}
        {...(!archived ? { selection } : {})}
        {...(editable
          ? {
              onAdd: () => setShowList("ajouter"),
              onBrief: editBrief,
            }
          : {})}
      />
      </>
    );
  }
  if (communeDemandee && (takeoff?.purchase.livraison || takeoff?.purchase.communeInconnue)) {
    // RÈGLE CHANGÉE le 13 décembre 2026 (soir) : la commune ne se demande plus dans la discussion ; elle s'ouvre ici, à l'envoi.
    const cle = takeoff.purchase.livraison?.key ?? "chantier:commune";
    const valide = commune.trim().length >= 2;
    body = (
      <>
        {body}
        <div role="dialog" aria-modal="true" aria-label="Commune du chantier" className="fixed top-0 right-0 left-0 z-50 flex h-dvh items-end justify-center bg-black/50 sm:items-center">
          <form
            className="flex w-full max-w-md flex-col gap-3 rounded-t-[28px] bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]"
            onSubmit={(e) => {
              e.preventDefault();
              if (!valide) return;
              void answer(cle, commune.trim()).then(() => {
                setCommuneDemandee(false);
                send();
              });
            }}
          >
            <h2 className="text-[20px] font-extrabold">Commune du chantier ?</h2>
            <p className="text-[14px] leading-snug text-muted">Pour la livraison. Ton négoce la lit sur la demande.</p>
            <input
              autoFocus
              value={commune}
              onChange={(e) => setCommune(e.target.value)}
              placeholder="Ex. : Paimpol"
              aria-label="Commune du chantier"
              autoComplete="address-level2"
              maxLength={80}
              className="min-h-12 rounded-2xl border border-line bg-bg px-4 text-[16px]"
            />
            <Button type="submit" disabled={!valide || pending}>
              Continuer
            </Button>
            <button
              type="button"
              className="pressable min-h-11 text-[14px] font-semibold text-muted underline"
              onClick={() => {
                setCommuneDemandee(false);
                send();
              }}
            >
              Envoyer sans commune
            </button>
            <button type="button" className="pressable min-h-11 text-[14px] font-semibold" onClick={() => setCommuneDemandee(false)}>
              Annuler
            </button>
          </form>
        </div>
      </>
    );
  }
  if (previewing) {
    body = (
      <>
        {body}
        <SendPreview
          projectId={projectId}
          onClose={() => setPreviewing(false)}
          onSend={() => {
            setPreviewing(false);
            void demanderLesPrix();
          }}
        />
      </>
    );
  }

  // Le résumé de la liste, sur le chantier : de quoi savoir où l'on en est et ouvrir la page des fournitures.
  const checkCount = takeoff.purchase.screen.groups.flatMap((g) => g.rows).filter((r) => r.status === "check").length;

  // §48 ÉTAPE 5 : la liste EST l'écran du chantier tant qu'elle n'est pas partie ; ensuite, les réponses des fournisseurs
  // passent devant et la liste tient en une ligne.
  const listShown = page || (!sent && !overview);
  const envoyee = sent || selection.parts.length > 0;
  const resteApresEnvoi = pasEncoreEnvoyes(takeoff, selection.sent, envoyee);
  // La demande perso et le prix de groupe : sous la liste quand elle est l'écran du chantier, sinon sur le chantier ; montés
  // une seule fois (business model final, 25 octobre 2026 : l'e2e ne les trouvait pas sous la liste).
  // « Qui reçoit quoi » (Greg, 1er novembre 2026) : les lots de la liste, chacun avec la spécialité qui le chiffre. Un devis
  // à plusieurs lots donne un lot par section ; une ligne hors section rejoint le premier lot (rien ne disparaît).
  // RÈGLE CHANGÉE (Greg, 7 décembre 2026) : une ligne au groupé part AUSSI chez les négoces (avant : retirée de la demande).
  const aAcheter = takeoff.purchase.toBuy.map((i) => i.key);
  const lotsEnvoi: LotAEnvoyer[] = (() => {
    const achetables = new Set(aAcheter);
    const sections = takeoff.purchase.screen.groups.filter((g) => g.key.startsWith("lot:"));
    if (sections.length === 0) {
      const metier = takeoff.metier ?? null;
      return [{ cle: "liste", libelle: "Ma liste", specialite: specialiteDuMetier(metier), articles: aAcheter }];
    }
    const pris = new Set<string>();
    const lots = sections.map((g) => {
      const metier = g.key.slice("lot:".length);
      const articles = g.rows.map((r) => r.itemKey ?? (r.quoteKey ? `quote:${r.quoteKey}` : null)).filter((k): k is string => Boolean(k && achetables.has(k) && !pris.has(k)));
      articles.forEach((k) => pris.add(k));
      return { cle: metier, libelle: g.label, specialite: specialiteDuMetier(metier), articles };
    });
    const reste = aAcheter.filter((k) => !pris.has(k));
    if (reste.length && lots[0]) lots[0] = { ...lots[0], articles: [...lots[0].articles, ...reste] };
    return lots.filter((l) => l.articles.length > 0);
  })();
  // LA DISCUSSION DU CHANTIER (Greg, 24 décembre 2026) : par-dessus la liste comme par-dessus le chantier après l'envoi.
  // RÈGLE CHANGÉE : avant, l'assistant ne s'ouvrait que sur la liste, et plus du tout une fois la demande partie.
  const dit = quantitatif as QuantitatifDit | null;
  const envoyerLaMiseAJour = async (): Promise<string> => {
    const negoces = dit?.version?.negoces ?? [];
    if (negoces.length === 0) throw new ApiError("conflict", 409);
    const id = encodeURIComponent(projectId);
    if (draft) update(await api<Quantitatif>(`/v1/quantitatifs/${qid}/validation?ecran=1`, { method: "POST" }));
    const reglages = await api<{ deliversEmail: boolean }>("/v1/price-requests/settings");
    const demande = await api<PriceRequest>(`/v1/projects/${id}/price-requests`, { method: "POST", body: { supplierIds: negoces, message: null, dueDate: null }, idempotencyKey: `maj-${quantitatif!.id}-${dit?.version?.numero ?? 0}` });
    const enAttente = reglages.deliversEmail && (await envoyerATous(demande)).enAttente;
    setRequestsSignal((n) => n + 1);
    reload();
    if (enAttente) return "Confirme ton e-mail : la nouvelle version part toute seule juste après.";
    const n = demande.recipients.length;
    return `C'est parti : la version ${dit?.version?.numero ?? ""} est envoyée à ${n} négoce${n > 1 ? "s" : ""}.`.replace("  ", " ");
  };
  // LA VOIX RESTE APRÈS L'ENVOI (24 décembre 2026) : le serveur garde la discussion ouverte une fois la demande partie ; la
  // conversation à voix haute aussi. RÈGLE CHANGÉE : avant, elle vivait dans l'écran de la liste, avant l'envoi seulement.
  const parlerDepuisLaListe = () => {
    setChoix(false);
    // Le même micro que dans la conversation (Greg, 25 décembre 2026) : indisponible, il bascule seul en dictée.
    deverrouillerLaVoix();
    setDicter(false);
    setDepuisLeMicro(true);
    setConversation(true);
  };
  const ecrireDepuisLaListe = () => {
    setChoix(false);
    setDicter(false);
    // Affiché tout de suite, dans le toucher : l'iPhone n'ouvre le clavier qu'à cette condition.
    flushSync(() => setAssistant(true));
    document.querySelector<HTMLTextAreaElement>("[data-barre-assistant] textarea")?.focus();
  };
  const conversationAVoixHaute = choix && editable && quantitatif && !assistant ? <ChoixEcrireParler onEcrire={ecrireDepuisLaListe} onParler={parlerDepuisLaListe} onFermer={() => setChoix(false)} /> : conversation && editable && quantitatif ? (
        <ModeConversation
          echange
          attente="fin-dite"
          {...(depuisLeMicro
            ? {
                repli: () => {
                  window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
                  setConversation(false);
                  setDepuisLeMicro(false);
                  setDicter(true);
                  setAssistant(true);
                },
              }
            : {})}
          ouverture="Ta liste est prête. Tu veux changer quelque chose ? Dis-le-moi."
          onDire={async (texte) => (await dire(texte))?.texte ?? "C'est noté, ta liste est à jour. Autre chose ?"}
          onFermer={() => {
            window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
            setConversation(false);
          }}
          onEcrire={() => {
            window.sessionStorage.removeItem(CONVERSATION_OUVERTE);
            setConversation(false);
            setAssistant(true);
          }}
        />
      ) : null;
  const discussionDuChantier =
    assistant && quantitatif && editable ? (
      <AssistantMobiiz
        takeoff={takeoff}
        projectId={projectId}
        quantitatifId={quantitatif.id}
        onUpdated={update}
        onClose={() => {
          setParReprise(false);
          setAssistant(false);
          setDicter(false);
        }}
        onRetour={parReprise ? versMesQuantitatifs : undefined}
        onSend={send}
        envoyee={sent}
        version={dit?.version ?? null}
        conflit={dit?.conflit ?? null}
        {...(sent && dit?.version?.negoces?.length ? { onMiseAJour: envoyerLaMiseAJour } : {})}
        onConversation={
          () => {
            setAssistant(false);
            setDicter(false);
            setDepuisLeMicro(true);
            deverrouillerLaVoix();
            setConversation(true);
          }
        }
        dicterALOuverture={dicter}
      />
    ) : null;
  const persoEtGroupe = quantitatif ? (
    <div className="flex flex-col gap-4">
      <DemandesPerso projectId={projectId} articles={aAcheter} lots={lotsEnvoi} canCreate archived={archived} dejaEnvoye={sent} principal={!listShown} bouton={false} />
    </div>
  ) : null;
  return (
    <>
      {discussionDuChantier}
      {conversationAVoixHaute}
      {listShown ? (
        <section aria-label="Page des fournitures" className="flex flex-col gap-3">
          {/* LA QUESTION DE FIN (Greg, 27 décembre 2026) : la liste vient d'être faite, pas encore envoyée ; en tête, une fois. */}
          {!archived && !sent && !overview ? <CarteGroupeDuChantier projectId={projectId} groupe={groupe} onChange={() => setVersionGroupe((v) => v + 1)} /> : null}
          {sent || overview ? (
            <button
              type="button"
              onClick={() => {
                setPage(false);
                setOverview(true);
              }}
              className="-ml-1 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-bold text-accent-text"
            >
              <ArrowLeft size={18} aria-hidden="true" />
              Retour au chantier
            </button>
          ) : null}
          {/* Le contrôle avant l'envoi a sa propre carte (sa question et ses boutons) : jamais une seconde fois en erreur. */}
          {actionError && !(actionError.reason === "controle_final" && quantitatif?.doute) ? <ErrorNotice error={actionError} /> : null}
          {units && !showList ? (
            // D'abord le chantier rangé par logement, puis le total regroupé pour le fournisseur.
            <div role="tablist" aria-label="Vue de la liste" className="grid grid-cols-2 gap-1 rounded-2xl bg-surface p-1 shadow-card">
              {(
                [
                  [true, `Par logement (${units.count})`],
                  [false, "Total à commander"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={unitsView === v}
                  onClick={() => setUnitsView(v)}
                  className={`min-h-11 rounded-xl px-3 text-[14px] font-extrabold ${unitsView === v ? "bg-ink text-surface" : "text-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {body}
          {persoEtGroupe}
        </section>
      ) : null}
      {/* Le chantier après l'envoi : reste monté sous la liste (l'aperçu d'envoi s'y ouvre), il est seulement caché. */}
      <div className={listShown ? "hidden" : "contents"}>
        <div className="flex flex-col gap-3">
          <section id="materiaux" aria-label="Liste de matériaux" className="flex scroll-mt-4 flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                setOverview(false);
                setPage(true);
              }}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl bg-surface px-4 py-3 text-left shadow-card active:bg-ground"
            >
              {sent || checkCount === 0 ? (
                <CircleCheck size={22} className="shrink-0 text-ok" aria-hidden="true" />
              ) : (
                <span className="flex size-[22px] shrink-0 items-center justify-center" aria-hidden="true">
                  <span className="size-3 rounded-full bg-warn" />
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                {/* Point 8 : « Ma liste · 12 lignes », repliée ; un toucher l'ouvre. */}
                <span className="font-bold">{`Ma liste · ${takeoff.purchase.toBuy.length} ligne${takeoff.purchase.toBuy.length > 1 ? "s" : ""}`}</span>
                {/* §50.4 : plus de compteur « N fournitures · N à vérifier » ; seulement ce qui reste à régler. */}
                {!sent && checkCount > 0 ? (
                  <span className="text-[13px] text-muted">
                    {checkCount} ligne{checkCount > 1 ? "s" : ""} à régler
                  </span>
                ) : null}
              </span>
              <ChevronRight size={20} className="shrink-0 text-muted" aria-hidden="true" />
            </button>
            {actionError && !listShown ? <ErrorNotice error={actionError} /> : null}
            {/* LA DISCUSSION RESTE (Greg, 24 décembre 2026) : après l'envoi, un toucher rouvre le fil du chantier ; un ajout y
                ouvre la version suivante. En contour : le jaune de l'écran reste à l'action du moment. */}
            {sent && editable && quantitatif ? (
              <button type="button" onClick={() => setAssistant(true)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left active:bg-ground">
                <MessageCircle size={22} className="shrink-0 text-muted" aria-hidden="true" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold">Reprendre la discussion</span>
                  <span className="text-[13px] text-muted">{dit?.version?.modifieeDepuisEnvoi ? `Version ${dit.version.numero} · modifiée depuis l'envoi` : "Ajouter ou changer quelque chose"}</span>
                </span>
                <ChevronRight size={20} className="shrink-0 text-muted" aria-hidden="true" />
              </button>
            ) : null}
          </section>
          {!archived && !listShown ? <CarteGroupeDuChantier projectId={projectId} groupe={groupe} onChange={() => setVersionGroupe((v) => v + 1)} /> : null}
          <div className={sent ? "order-first" : undefined}>
            <ProjectPriceRequests projectId={projectId} archived={archived} canCreate={!draft} quantitatifId={quantitatif?.id ?? null} openSignal={sendSignal} refreshSignal={requestsSignal} onSentChange={setSent} onPreviewClosed={() => setOverview(false)} />
          </div>
          {/* APRÈS L'ENVOI (Greg, 13 décembre 2026) : ce qui n'est pas parti se dit tout de suite, sous la confirmation, avec un
              toucher pour le compléter et l'envoyer chez les mêmes négoces (sur la liste). */}
          {envoyee && !archived && (resteApresEnvoi.aCompleter.length > 0 || resteApresEnvoi.pretes.length > 0) ? (
            <button
              type="button"
              aria-label="Compléter les articles pas encore envoyés"
              onClick={() => {
                setOverview(false);
                setPage(true);
                if (resteApresEnvoi.aCompleter.length > 0) setTimeout(() => window.dispatchEvent(new CustomEvent(COMMENCER_LES_POINTS)), 50);
              }}
              className="order-first flex min-h-14 w-full items-center gap-3 rounded-[20px] border-2 border-accent bg-surface px-4 py-3 text-left shadow-card active:bg-ground"
            >
              <span className="size-3 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
                <span className="text-[16px] font-extrabold">{`${resteApresEnvoi.aCompleter.length + resteApresEnvoi.pretes.length} article${resteApresEnvoi.aCompleter.length + resteApresEnvoi.pretes.length > 1 ? "s" : ""} pas encore envoyé${resteApresEnvoi.aCompleter.length + resteApresEnvoi.pretes.length > 1 ? "s" : ""}`}</span>
                <span className="text-[14px] text-muted">{resteApresEnvoi.aCompleter.length > 0 ? "Touche pour les compléter et les envoyer" : "Touche pour les envoyer à tes négoces"}</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-muted" aria-hidden="true" />
            </button>
          ) : null}
          {/* Recentrage (Greg, 25 octobre 2026) : la demande perso part sur les lignes de la liste, sans attendre la validation. */}
          {!listShown ? persoEtGroupe : null}
        </div>
      </div>
    </>
  );
}

interface LineFieldsInput {
  designation: string;
  quantity: string | null;
  unit: string | null;
  reference: string | null;
}

/** Les unités en boutons d'un toucher (Greg, 13 décembre 2026) ; « autre » ouvre une petite case. */
export const UNITES_RAPIDES: readonly { label: string; valeur: string }[] = [
  { label: "pièces", valeur: "u" },
  { label: "ml", valeur: "ml" },
  { label: "m²", valeur: "m²" },
  { label: "boîtes", valeur: "boîtes" },
];

/**
 * AJOUT À LA MAIN, ULTRA SIMPLE, SANS IA (Greg, 13 décembre 2026) : une case « Article » (texte libre), une case « Quantité »
 * (clavier chiffres), l'unité en boutons (pièces d'office, ml, m², boîtes, autre), puis « Enregistrer ». La ligne part au
 * négoce telle qu'écrite, ligne normale ; seule règle : sans quantité, la case passe en rouge « Indique la quantité ».
 * RÈGLE CHANGÉE : avant, une seule case (« 2 boîtes de crochets ») lue par le code, avec un micro.
 */
export function FormulaireArticle({
  initial,
  titre,
  onEnregistrer,
  onRetirer,
}: {
  initial?: { libelle: string; quantite: string | null; unite: string | null };
  titre?: string;
  onEnregistrer: (l: { libelle: string; quantite: string; unite: string }) => Promise<void>;
  onRetirer?: () => void;
}) {
  const uniteInitiale = initial?.unite ?? "u";
  const connue = UNITES_RAPIDES.some((u) => u.valeur === uniteInitiale) || ["pièce", "pièces", "u"].includes(uniteInitiale);
  const [libelle, setLibelle] = useState(initial?.libelle ?? "");
  const [quantite, setQuantite] = useState(initial?.quantite ?? "");
  const [unite, setUnite] = useState(connue ? (["pièce", "pièces"].includes(uniteInitiale) ? "u" : uniteInitiale) : "autre");
  const [autre, setAutre] = useState(connue ? "" : uniteInitiale);
  const [manque, setManque] = useState<{ article?: boolean; quantite?: boolean }>({});
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const enregistrer = async () => {
    const q = quantite.trim().replace(",", ".");
    const sansQuantite = !q || !(Number(q) > 0);
    if (!libelle.trim() || sansQuantite) {
      setManque({ article: !libelle.trim(), quantite: sansQuantite });
      return;
    }
    if (occupe) return;
    setOccupe(true);
    setErreur(null);
    try {
      await onEnregistrer({ libelle: libelle.trim(), quantite: q, unite: unite === "autre" ? autre.trim() || "u" : unite });
    } catch (e) {
      setErreur(e instanceof ApiError ? e : new ApiError("network", 0));
    } finally {
      setOccupe(false);
    }
  };
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void enregistrer();
      }}
    >
      {titre ? <h2 className="text-[18px] font-extrabold">{titre}</h2> : null}
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-bold">Article</span>
        <input
          autoFocus={!initial}
          aria-label="Article"
          value={libelle}
          onChange={(e) => {
            setLibelle(e.target.value);
            setManque((m) => ({ ...m, article: false }));
          }}
          placeholder="Ex. : Ventilation 125 ardoise"
          maxLength={300}
          aria-invalid={manque.article || undefined}
          className={`min-h-12 rounded-2xl bg-ground px-3 text-[16px] outline-none ${manque.article ? "ring-2 ring-danger" : ""}`}
        />
        {manque.article ? <span className="text-[14px] font-bold text-danger">Indique l’article</span> : null}
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-bold">Quantité</span>
        <input
          aria-label="Quantité"
          inputMode="decimal"
          value={quantite}
          onChange={(e) => {
            setQuantite(e.target.value.replace(/[^\d.,]/g, ""));
            setManque((m) => ({ ...m, quantite: false }));
          }}
          placeholder="Ex. : 12"
          aria-invalid={manque.quantite || undefined}
          className={`min-h-12 w-32 rounded-2xl bg-ground px-3 text-[16px] tabular-nums outline-none ${manque.quantite ? "ring-2 ring-danger" : ""}`}
        />
        {manque.quantite ? <span className="text-[14px] font-bold text-danger">Indique la quantité</span> : null}
      </label>
      <div role="radiogroup" aria-label="Unité" className="flex flex-wrap gap-2">
        {[...UNITES_RAPIDES, { label: "autre", valeur: "autre" }].map((u) => (
          <button
            key={u.valeur}
            type="button"
            role="radio"
            aria-checked={unite === u.valeur}
            onClick={() => setUnite(u.valeur)}
            className={`pressable min-h-11 rounded-full px-4 text-[15px] font-bold ${unite === u.valeur ? "bg-accent text-black" : "bg-ground text-ink"}`}
          >
            {u.label}
          </button>
        ))}
      </div>
      {unite === "autre" ? (
        <input aria-label="Autre unité" value={autre} onChange={(e) => setAutre(e.target.value)} placeholder="Ex. : sacs" maxLength={30} className="min-h-12 w-40 rounded-2xl bg-ground px-3 text-[16px] outline-none" />
      ) : null}
      {erreur ? <ErrorNotice error={erreur} /> : null}
      <Button type="submit" pending={occupe}>
        Enregistrer
      </Button>
      {onRetirer ? (
        <button type="button" onClick={onRetirer} className="min-h-11 self-center text-[15px] font-bold text-danger">
          Retirer de la liste
        </button>
      ) : null}
    </form>
  );
}

function AjouterUnArticle({ onAjouter, onFini }: { onAjouter: (l: { libelle: string; quantite: string; unite: string; reference: null }) => Promise<void>; onFini: () => void }) {
  return (
    <Card className="p-4">
      <FormulaireArticle
        titre="Ajouter un article"
        onEnregistrer={async (l) => {
          await onAjouter({ ...l, reference: null });
          onFini();
        }}
      />
    </Card>
  );
}

function AddLine({ pending, onAdd, startOpen = false }: { pending: boolean; onAdd: (fields: LineFieldsInput) => Promise<void>; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  if (!open) {
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus size={18} aria-hidden="true" />
        Ajouter une ligne
      </Button>
    );
  }
  return (
    <Card className="p-4">
      <LineForm
        submitLabel="Ajouter"
        pending={pending}
        onCancel={() => setOpen(false)}
        onSubmit={async (fields) => {
          await onAdd(fields);
          setOpen(false);
        }}
      />
    </Card>
  );
}

function LineForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
  onCancel,
}: {
  initial?: TakeoffLine;
  submitLabel: string;
  pending: boolean;
  onSubmit: (fields: LineFieldsInput) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [designation, setDesignation] = useState(initial?.designation ?? "");
  const [quantity, setQuantity] = useState(initial?.quantity ?? "");
  const [unit, setUnit] = useState(initial?.unit ?? "");
  const [reference, setReference] = useState(initial?.reference ?? "");
  const input =
    "min-h-12 w-full rounded-2xl bg-ground px-3 text-base outline-none focus-visible:border-accent";

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!designation.trim()) return;
        void onSubmit({
          designation: designation.trim(),
          quantity: quantity.trim() || null,
          unit: unit.trim() || null,
          reference: reference.trim() || null,
        });
      }}
    >
      <label className="flex flex-col gap-1 text-sm font-bold" htmlFor={`${id}-d`}>
        Désignation
        <input id={`${id}-d`} className={input} value={designation} onChange={(e) => setDesignation(e.target.value)} required maxLength={300} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-bold" htmlFor={`${id}-q`}>
          Quantité
          <input id={`${id}-q`} className={input} value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="decimal" maxLength={40} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold" htmlFor={`${id}-u`}>
          Unité
          <input id={`${id}-u`} className={input} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="u, m², ml…" maxLength={20} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm font-bold" htmlFor={`${id}-r`}>
        Référence (facultatif)
        <input id={`${id}-r`} className={input} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" pending={pending} className="grow">
          {submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Annuler
        </Button>
      </div>
    </form>
  );
}

/** §50.1 : un échec de lecture se dit en une phrase, avec « Réessayer ». Rien d'autre. */
function ReadFailure({ sentence, onRetry, disabled, renvoyerLien = false }: { sentence: string; onRetry?: () => void; disabled: boolean; renvoyerLien?: boolean }) {
  return (
    <section id="materiaux" aria-label="Lecture du devis" className="flex scroll-mt-4 flex-col gap-3 rounded-xl bg-surface p-5 shadow-card">
      <p role="alert" className="text-[17px] leading-snug font-bold">
        {sentence}
      </p>
      {renvoyerLien ? <RenvoyerLeLien /> : null}
      {onRetry ? (
        <Button className="min-h-14 w-full text-[17px]" disabled={disabled} onClick={onRetry}>
          Réessayer
        </Button>
      ) : null}
    </section>
  );
}

/** L'e-mail pas encore confirmé : renvoyer le lien d'un toucher, puis « Réessayer » une fois le lien ouvert. */
function RenvoyerLeLien() {
  const [etat, setEtat] = useState<"pret" | "envoi" | "envoye" | "echec">("pret");
  async function renvoyer() {
    setEtat("envoi");
    try {
      const me = await api<{ user: { email: string } }>("/v1/me");
      await api("/v1/auth/send-verification-email", { method: "POST", body: { email: me.user.email, callbackURL: window.location.href } });
      setEtat("envoye");
    } catch {
      setEtat("echec");
    }
  }
  if (etat === "envoye") return <p role="status" className="text-[15px] leading-snug text-muted">C&apos;est envoyé. Ouvre le lien reçu par e-mail (regarde aussi dans les indésirables), puis touche « Réessayer ».</p>;
  return (
    <>
      <Button variant="secondary" className="min-h-12 w-full" pending={etat === "envoi"} onClick={() => void renvoyer()}>
        Renvoyer le lien de confirmation
      </Button>
      {etat === "echec" ? <p role="alert" className="text-[15px] text-muted">Le lien n&apos;est pas parti. Réessaie dans un instant.</p> : null}
    </>
  );
}

/**
 * UN GROS DEVIS (Greg, 30 octobre 2026, décision 3) : plus de 150 lignes, il compte pour 2 analyses ; l'artisan le voit
 * AVANT la lecture et choisit : « Lancer l'analyse », ou noter sa liste à la main (gratuit). Rien n'est dépensé avant.
 */
/**
 * UN GROS DOCUMENT (Greg, 30 et 31 octobre 2026) : après le choix du fichier et AVANT l'analyse, « Ce document contient plus
 * de 150 lignes et utilisera 2 analyses. » ; « Analyser le document » ou « Annuler » (le document est retiré, rien n'est
 * décompté). La phrase du serveur dit ce qu'il reste.
 */
function GrosDevis({ phrase, pending, disabled, onLancer, onAnnuler }: { phrase: string; pending: boolean; disabled: boolean; onLancer: () => void; onAnnuler?: (() => Promise<void>) | undefined }) {
  const router = useRouter();
  const [annule, setAnnule] = useState(false);
  // « Ce devis fait 180 lignes : il compte pour 2 analyses. Il t'en reste 3. » → « Il t'en reste 3. »
  const reste = phrase.split(/(?<=\.)\s+/).slice(1).join(" ");
  return (
    <section aria-labelledby="gros-devis" className="flex flex-col gap-3 rounded-2xl bg-surface p-5 shadow-card">
      <h2 id="gros-devis" className="text-[20px] font-extrabold">
        Un gros document
      </h2>
      <p className="text-[16px] leading-relaxed">Ce document contient plus de 150 lignes et utilisera 2 analyses.</p>
      {reste ? <p className="text-[15px] text-muted">{reste}</p> : null}
      <Button variant="accent" disabled={pending || disabled} onClick={onLancer}>
        Analyser le document
      </Button>
      <Button
        variant="secondary"
        disabled={pending || annule}
        onClick={async () => {
          // Le document est retiré (rien n'est décompté), puis retour à « Ma liste de matériaux ».
          setAnnule(true);
          await onAnnuler?.().catch(() => undefined);
          router.push("/chantiers/nouveau");
        }}
      >
        Annuler
      </Button>
      <ButtonLink href="/chantiers/nouveau?liste=1" variant="ghost">
        Saisir ma liste à la main (gratuit)
      </ButtonLink>
    </section>
  );
}

/**
 * LA QUESTION DE FIN DU QUANTITATIF (Greg, 27 décembre 2026) : seulement quand la liste a de l'ardoise ou du bois du catalogue
 * et que le département du chantier est ouvert : « Tu veux mettre ton ardoise en groupé ? Prochain envoi le 4 janvier. »
 * Oui / Non. « Oui » : c'est fait (les lignes sont ajoutées, sans autre écran, sauf la première fois où il reste à
 * confirmer). « Non » : la question ne revient pas pour ce chantier ; l'interrupteur de chaque ligne reste là.
 * RÈGLE CHANGÉE : avant, la carte « Ton chantier n'est pas pressé ? … » et « Ajouter au groupé », qui ouvrait « Vérifie et
 * valide ». La demande de prix aux négoces reste libre, avant comme après, pour toute la liste.
 */
function CarteGroupeDuChantier({ projectId, groupe, onChange }: { projectId: string; groupe: GroupeDeLaListe | null; onChange: () => void }) {
  const router = useRouter();
  const aProposer = lignesAProposer(groupe);
  const dedans = (groupe?.lignes ?? []).filter((l) => l.mention === "deja_groupe");
  const date = groupe?.prochaine ? ` du ${dateCourte(groupe.prochaine)}` : "";
  const cleNon = `groupe-non:${projectId}`;
  const [non, setNon] = useState(false);
  const [pending, setPending] = useState(false);
  const [dit, setDit] = useState<{ ok: boolean; texte: string } | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        setNon(window.localStorage.getItem(cleNon) === "1");
      } catch {
        // Stockage coupé : la question se repose, sans gêner.
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [cleNon]);
  const { data: q } = useResource(
    useCallback(
      (s: AbortSignal) => (aProposer.length ? api<{ question: string | null; cles: string[] }>(`/v1/ag/projects/${encodeURIComponent(projectId)}/question`, { signal: s }).catch(() => null) : Promise.resolve(null)),
      [projectId, aProposer.length],
    ),
  );
  async function oui() {
    if (!q?.cles.length || pending) return;
    setPending(true);
    let phrase: string | null = null;
    for (const cle of q.cles) {
      const r = await basculerLigneGroupe(projectId, cle, true);
      if ("valider" in r) return router.push(lienValider(projectId, q.cles));
      if ("erreur" in r) {
        setDit({ ok: false, texte: r.erreur });
        setPending(false);
        onChange();
        return;
      }
      phrase = r.phrase;
    }
    setDit({ ok: true, texte: phrase ?? "Ajouté au groupé." });
    setPending(false);
    onChange();
  }
  const pasMaintenant = () => {
    setNon(true);
    try {
      window.localStorage.setItem(cleNon, "1");
    } catch {
      // Rien à garder : la question reviendra à la prochaine visite.
    }
  };
  if (dit?.ok) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-2xl bg-ok-bg px-4 py-3 text-[15px] font-semibold text-ok" data-question-groupe="fait">
        <Users size={18} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1">{dit.texte}</span>
        <Link href="/achats-groupes" className="shrink-0 underline underline-offset-4">
          Voir
        </Link>
      </p>
    );
  }
  if (aProposer.length && q?.question && !non) {
    return (
      <section aria-label="Achat groupé" data-question-groupe="ouverte" className="flex flex-col gap-3 rounded-[20px] border-2 border-accent bg-surface p-4">
        <p className="text-[18px] leading-snug font-extrabold">{q.question}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button pending={pending} onClick={() => void oui()}>
            Oui
          </Button>
          <Button variant="secondary" disabled={pending} onClick={pasMaintenant}>
            Non
          </Button>
        </div>
        {dit ? (
          <p role="alert" className="text-[14px] font-semibold text-danger">
            {dit.texte}
          </p>
        ) : (
          <p className="text-[13.5px] text-muted">Gratuit. Tu ne commandes rien : tu décides quand tes prix arrivent.</p>
        )}
      </section>
    );
  }
  if (dedans.length) {
    const { texte, pluriel } = nomsDesLignes(dedans);
    return (
      <p className="flex items-center gap-2 rounded-2xl bg-ok-bg px-4 py-3 text-[14.5px] font-semibold text-ok">
        <Users size={18} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1">{`${texte} ${pluriel ? "sont" : "est"} dans le groupé${date}.`}</span>
        <Link href="/achats-groupes" className="shrink-0 underline underline-offset-4">
          Voir
        </Link>
      </p>
    );
  }
  return null;
}

