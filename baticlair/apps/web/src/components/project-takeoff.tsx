"use client";

import { useRouter } from "next/navigation";

import { ArrowLeft, ChevronRight, CircleCheck, Plus } from "lucide-react";
import { useActionChantier } from "@/lib/actions-chantier";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AssistantMessage, Say } from "@/components/chat";
import { useSelectionSend } from "@/components/selection-send";
import { AnalysisScreen, CalculScreen, lectureAnnoncee, CLE_SUGGESTIONS, DouteAvantEnvoi, LotsCard, type ReponseDire, lotsAConfirmer, notifyReady, QuestionsStep, RecapScreen, SuggestionsCard, suggestionsAProposer, type CounterAnswers } from "@/components/journey";
import { DemandesPerso } from "@/components/demande-perso";
import { specialiteDuMetier, type LotAEnvoyer } from "../../../../packages/domain/src/groupe/specialites";
import { ProjectPriceRequests } from "@/components/project-price-requests";
import { type ItemEdit } from "@/components/purchase-list";
import { PREFIXE_QUANTITATIF_EN_COURS } from "@/components/carte-quantitatif-en-cours";
import { AssistantMobiiz, assistantDejaOuvert, marquerAssistantOuvert } from "@/components/assistant-mobiiz";
import { SiteUnitsView } from "@/components/site-units-view";
import { SendPreview } from "@/components/send-preview";
import { SupplyList } from "@/components/supply-list";
import { cleEnvoiApresGroupe, lireGroupeDeLaListe, lignesAPreciserPourGroupe, lignesAProposer, lignesAuGroupe, PropositionGroupe, useGroupeDeLaListe } from "@/components/proposition-groupe";
import { type DecisionHandlers } from "@/components/takeoff-view";
import { useProgressRefresh } from "@/components/project-progress";
import { Button, ButtonLink, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, type ProjectDocument, type PurchaseItem, type Quantitatif, type ReadingState, type ScreenRow, type Takeoff, type TakeoffLine } from "@/lib/api";
import { attachFile } from "@/lib/upload";
import { parseQuantity } from "@/lib/labels";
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
  // Assistant Mobiiz (Greg, 31 octobre 2026) : la conversation et le PDF, par-dessus « Ton chantier ».
  const [assistant, setAssistant] = useState(false);
  const [autoFermee, setAutoFermee] = useState(false);
  const [recap, setRecap] = useState(false);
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

  const hasList = Boolean(data?.takeoff);
  useEffect(() => {
    onHasList?.(hasList);
  }, [hasList, onHasList]);

  // Groupé depuis la liste (Greg, 5 décembre 2026) : les lignes que le catalogue actif du département peut prendre.
  const router = useRouter();
  const groupe = useGroupeDeLaListe(projectId, data?.takeoff);
  const [proposition, setProposition] = useState(false);
  const [proposes, setProposes] = useState<ReturnType<typeof lignesAProposer> | null>(null);
  // Retour de « Oui, les ajouter » : les lignes sont au groupé, le reste part en demande de prix (une seule fois).
  useEffect(() => {
    if (!data?.takeoff || !groupe) return;
    let retour: string | null = null;
    try {
      retour = window.sessionStorage.getItem(cleEnvoiApresGroupe(projectId));
      window.sessionStorage.removeItem(cleEnvoiApresGroupe(projectId));
    } catch {
      retour = null;
    }
    if (retour !== "1") return;
    const ouvrir = () => {
      setShowList(false);
      setOverview(true);
      setSendSignal((n) => n + 1);
    };
    ouvrir();
  }, [data, groupe, projectId]);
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
    // Un doute de la fiche chantier : ses choix sont de vrais boutons, comme les autres questions (Greg, 29 novembre 2026).
    return q.message ? { texte: q.message, boutons: q.boutons ?? [] } : null;
  };
  const calculate = (answers: CounterAnswers) =>
    run(() => relu(api<Quantitatif>(`/v1/quantitatifs/${qid0}/calcul?ecran=1`, { method: "POST", body: answers })), (q) => {
      update(q);
      // Greg, 16 novembre 2026 : après le calcul, un récapitulatif court DANS la discussion, puis « Voir ma liste ». La
      // discussion a déjà posé ses questions : l'assistant de la liste ne se rouvre pas tout seul derrière.
      if (q.phase === "questions") return;
      setRecap(true);
      marquerAssistantOuvert(projectId);
    });
  // Étape « Suggestions » (Greg, 17 et 18 novembre 2026) : une carte à cases, « Continuer », dès qu'il y a une suggestion.
  // Règle changée (Greg, 18 novembre 2026, soir) : elle arrive À LA FIN, après les questions et juste avant le quantitatif.
  // Avant : après la lecture, avant les questions. Tant qu'une question reste à poser, la discussion la pose et montre les
  // cases après la dernière réponse ; sans aucune question, la carte seule, avant la liste. Un devis de plusieurs lots
  // passe d'abord par sa carte « Parties du devis ».
  const suggestions = takeoff.status === "draft" && !archived && phase !== "calcul" && !lotsAConfirmer(takeoff) ? suggestionsAProposer(takeoff) : null;
  // Pendant les questions, c'est la discussion qui montre les cases (sans jamais se fermer) ; ici, seulement une liste déjà
  // calculée dont l'étape n'est pas passée.
  if (suggestions && phase !== "questions") return <SuggestionsCard options={suggestions} devisLu={takeoff.devisLu !== false} pending={pending} error={actionError} onContinuer={(valeur) => void repondre([{ question: CLE_SUGGESTIONS, valeur }])} />;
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
        {...(quantitatif?.message_mobiiz ? { ouverture: { message: quantitatif.message_mobiiz, boutons: quantitatif.doute?.cerveau ? quantitatif.doute.boutons : [] } } : {})}
      />
    );
  }
  if (phase === "calcul") return <CalculScreen />;
  if (recap && takeoff.purchase.toBuy.length > 0)
    return <RecapScreen takeoff={takeoff} pending={pending} onVoir={() => setRecap(false)} onChoix={(key, value, unit) => void repondre([{ question: key, valeur: value, unite: unit }])} onDire={dire} />;

  // Une liste lue avant la règle « rien ne part vide » et restée sans ligne : jamais de bouton d'envoi ; on repart du dépôt.
  if (takeoff.purchase.toBuy.length + takeoff.purchase.toQuote.length === 0 && takeoff.lines.length === 0) {
    return <ReadFailure sentence="Je n'ai rien lu dans ce devis." disabled={archived} {...(onRedeposit ? { onRetry: () => void run(onRedeposit, () => undefined) } : {})} />;
  }
  const draft = takeoff.status === "draft";
  const units = takeoff.logements ?? null;
  const editable = !archived;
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
  const editItem = async (item: PurchaseItem, e: ItemEdit) => {
    const direct = item.kind === "direct" ? takeoff.lines.find((l) => item.lineIds.includes(l.id)) : undefined;
    const before = item.quantity ? parseQuantity(item.quantity) : null;
    const quantityChanged = (e.quantite ?? "") !== (before?.quantity ?? "") || (e.unite ?? "") !== (before?.unit ?? "");
    // La précision se corrige à part (« preciser »), sur l'article, quelle que soit son origine ; vide = retirée.
    if (e.precision !== undefined) {
      if (e.precision.trim() !== (item.precision ?? "")) await call("corrections", { action: "preciser", id: item.key, precision: e.precision.trim() });
      return;
    }
    if (direct) {
      // Quantité inchangée : on garde celle du devis telle qu'écrite (« 1 250 u »), pas sa forme affichée (« pièces »).
      const ligne = { libelle: e.libelle, quantite: quantityChanged ? e.quantite : direct.quantity, unite: quantityChanged ? e.unite : direct.unit, reference: direct.reference };
      await call("corrections", { action: "modifier_ligne", id: direct.id, ligne });
      return;
    }
    if (e.libelle !== item.label) await call("corrections", { action: "renommer", id: item.key, libelle: e.libelle });
    if (e.quantite && e.unite && quantityChanged) {
      await call("corrections", { action: "fixer_quantite", id: item.key, quantite: e.quantite.replace(/\s/g, ""), unite: e.unite });
    }
  };
  // Un croquis par article (couvertine, habillage…) : joint à la ligne, il part avec la commande ; la liste se relit ensuite.
  const attachSketch = async (itemKey: string, file: File, commentaire: string) => {
    const form = new FormData();
    form.append("article", itemKey);
    if (commentaire) form.append("commentaire", commentaire);
    await attachFile(form, file);
    await api(`/v1/projects/${encodeURIComponent(projectId)}/infos/croquis`, { method: "POST", body: form });
    reload();
  };
  const detachSketch = (sketchId: string) =>
    run(() => api<null>(`/v1/documents/${encodeURIComponent(sketchId)}`, { method: "DELETE" }), () => reload());
  // « Envoyer aux négoces » : la liste est validée (si elle ne l'est pas encore), puis l'aperçu s'ouvre (§45.9).
  const send = () => {
    setShowList(false);
    setPage(false);
    setOverview(true);
    bloqueParLeControle.current = false;
    if (draft) void call("validation").then(() => (bloqueParLeControle.current ? undefined : setSendSignal((n) => n + 1)));
    else setSendSignal((n) => n + 1);
  };
  // GROUPÉ DEPUIS LA LISTE (test réel de Greg, 5 décembre 2026) : au clic sur « Demander les prix », si la liste a des
  // articles du catalogue actif du département, Mobiiz propose d'abord de les mettre au groupé ; le reste part chez les négoces.
  const aProposer = proposes ?? lignesAProposer(groupe);
  const demanderLesPrix = async () => {
    if (!editable || sent) return send();
    // Un toucher rapide n'attend pas la lecture en arrière-plan : on la fait ici, au besoin (jamais de proposition oubliée).
    const g = groupe ?? (await lireGroupeDeLaListe(projectId));
    const l = lignesAProposer(g);
    if (l.length > 0) {
      setProposes(l);
      setProposition(true);
    } else send();
  };
  const ouiAuGroupe = async () => {
    setProposition(false);
    if (draft) {
      bloqueParLeControle.current = false;
      await call("validation").catch(() => undefined);
      if (bloqueParLeControle.current) return;
    }
    // Le groupé confirmé, l'écran revient ici et la demande du reste s'ouvre (`cleEnvoiApresGroupe`).
    router.push(`/achats-groupes/quantitatif/${encodeURIComponent(projectId)}?cles=${encodeURIComponent(aProposer.map((l) => l.key).join(","))}&puis=negoces`);
  };
  // « Aperçu » : le mail et le PDF tels qu'ils partiraient, liste validée ou non (lignes orange comprises) ; rien ne part.
  const preview = () => setPreviewing(true);
  // Mettre une ligne de côté : un article de la liste sort de la liste (la liste validée le reste) ; une ligne du devis
  // à préciser avec le fournisseur est retirée.
  // §50.7 : une ligne du chantier en bref se corrige (texte) ou se retire (vide), comme une ligne de la liste.
  const editBrief = (cle: string, texte: string) => call("corrections", { action: "bref", cle, texte });
  const setAside = async (row: ScreenRow) => {
    // Un article recopié tel quel du devis (« line:<ligne> ») se retire avec sa ligne : sinon son doute reviendrait.
    if (row.itemKey && !row.itemKey.startsWith("line:")) await call("corrections", { action: "retirer_article", id: row.itemKey });
    // Une ligne qui attend une réponse (ou qu'aucun article ne porte) : on retire la ou les lignes du devis d'où elle vient.
    else for (const id of row.lineIds) await call("corrections", { action: "retirer", id });
  };
  // Contrôle de conformité (Greg, 31 octobre 2026, validé) : après la lecture d'un devis ou d'une photo, l'assistant s'ouvre
  // de lui-même, une fois par liste, avant l'envoi ; « Fermer » ou « Voir ma liste » passent tout de suite. Une liste notée à
  // la main ne l'ouvre pas (saisie manuelle indépendante).
  const lueParMobiiz = takeoff.lines.some((l) => l.origin === "ai" || l.origin === "liste");
  const ouvertureAuto = !autoFermee && editable && !sent && lueParMobiiz && !previewing && !showList && !assistantDejaOuvert(projectId);
  let body: React.ReactNode;
  if (showList) {
    body = (
      <>
        <button type="button" onClick={() => setShowList(false)} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 self-start text-sm font-bold text-accent-text">
          <ArrowLeft size={18} aria-hidden="true" />
          Revenir à ma liste
        </button>
        {editable ? (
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
      {(assistant || ouvertureAuto) && quantitatif ? (
        <AssistantMobiiz
          takeoff={takeoff}
          projectId={projectId}
          quantitatifId={quantitatif.id}
          onUpdated={update}
          onClose={() => {
            marquerAssistantOuvert(projectId);
            setAssistant(false);
            setAutoFermee(true);
          }}
          onSend={send}
        />
      ) : null}
      {editable && quantitatif?.doute ? <DouteAvantEnvoi doute={quantitatif.doute} onChoisir={dire} /> : null}
      <SupplyList
        takeoff={takeoff}
        editable={editable}
        pending={pending}
        handlers={handlers}
        onEditItem={editItem}
        onSetAside={setAside}
        onSend={() => void demanderLesPrix()}
        onPreview={preview}
        groupePreciser={lignesAPreciserPourGroupe(groupe)}
        onMobiiz={editable && !sent && quantitatif && !assistant && !ouvertureAuto ? () => setAssistant(true) : null}
        error={actionError}
        docked={false}
        sent={sent}
        sketches={quantitatif?.infos?.croquis ?? []}
        sketchHandlers={{ onAttach: attachSketch, onDetach: detachSketch }}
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
  if (proposition) {
    body = (
      <>
        {body}
        <PropositionGroupe
          lignes={aProposer}
          prochaine={groupe?.prochaine ?? null}
          onOui={() => void ouiAuGroupe()}
          onNon={() => {
            setProposition(false);
            send();
          }}
          onFermer={() => setProposition(false)}
        />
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
  // La demande perso et le prix de groupe : sous la liste quand elle est l'écran du chantier, sinon sur le chantier ; montés
  // une seule fois (business model final, 25 octobre 2026 : l'e2e ne les trouvait pas sous la liste).
  // « Qui reçoit quoi » (Greg, 1er novembre 2026) : les lots de la liste, chacun avec la spécialité qui le chiffre. Un devis
  // à plusieurs lots donne un lot par section ; une ligne hors section rejoint le premier lot (rien ne disparaît).
  // Une ligne déjà au groupé ne part pas chez les négoces (une ligne, un seul circuit).
  const auGroupe = lignesAuGroupe(groupe);
  const aAcheter = takeoff.purchase.toBuy.map((i) => i.key).filter((k) => !auGroupe.has(k));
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
  const persoEtGroupe = quantitatif ? (
    <div className="flex flex-col gap-4">
      <DemandesPerso projectId={projectId} articles={aAcheter} lots={lotsEnvoi} canCreate archived={archived} dejaEnvoye={sent} principal={!listShown} bouton={false} />
      {!archived ? <CircuitsDeLaListe projectId={projectId} revision={takeoff} /> : null}
    </div>
  ) : null;
  return (
    <>
      {listShown ? (
        <section aria-label="Page des fournitures" className="flex flex-col gap-3">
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
          </section>
          <div className={sent ? "order-first" : undefined}>
            <ProjectPriceRequests projectId={projectId} archived={archived} canCreate={!draft} quantitatifId={quantitatif?.id ?? null} openSignal={sendSignal} refreshSignal={requestsSignal} onSentChange={setSent} onPreviewClosed={() => setOverview(false)} />
          </div>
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
 * « UNE LIGNE, UN SEUL CIRCUIT » dit sur la fiche (Greg, 8 novembre 2026) : combien d'articles sont déjà dans les achats
 * groupés (ils ne partent pas chez les négoces) et combien sont déjà partis chez les négoces. RÈGLE CHANGÉE (Greg, 16 novembre
 * 2026) : ces derniers peuvent quand même être groupés, après confirmation.
 */
function CircuitsDeLaListe({ projectId, revision }: { projectId: string; revision: Takeoff }) {
  const { data } = useResource(useCallback((s: AbortSignal) => {
    if (!revision.purchase.toBuy.length) return Promise.resolve(null);
    return api<{ lignes: { mention: string; confirmation?: string; opportunite?: "rejoindre" | "proposer" | "preciser" | null }[] }>(`/v1/ag/projects/${projectId}/lignes`, { signal: s }).catch(() => null);
  }, [projectId, revision]));
  const lignes = data?.lignes ?? [];
  if (!lignes.length) return null;
  const groupes = lignes.filter((l) => l.mention === "deja_groupe").length;
  const envoyes = lignes.filter((l) => !!l.confirmation).length;
  const joindre = lignes.filter((l) => l.opportunite === "rejoindre").length;
  const proposer = lignes.filter((l) => l.opportunite === "proposer").length;
  const preciser = lignes.filter((l) => l.opportunite === "preciser").length;
  if (!groupes && !envoyes && !joindre && !proposer && !preciser) return null;
  const s = (n: number) => (n > 1 ? "s" : "");
  return (
    <section aria-label="Achats groupés" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
      <p className="text-[17px] font-extrabold">Achats groupés</p>
      {joindre ? <p className="text-[14px] text-muted">{joindre} article{s(joindre)} de ta liste {joindre === 1 ? "peut" : "peuvent"} rejoindre un achat ouvert dans ton département.</p> : null}
      {proposer ? <p className="text-[14px] text-muted">Tu peux proposer {proposer} article{s(proposer)} dans une prochaine session.</p> : null}
      {preciser ? <p className="text-[14px] text-muted">{preciser} article{s(preciser)} à préciser avant de pouvoir les grouper.</p> : null}
      {groupes || envoyes ? (
        <ul aria-label="Articles déjà engagés" className="text-[14px] text-muted">
          {groupes ? <li>{`${groupes} article${s(groupes)} dans les achats groupés : il${s(groupes)} ne part${groupes > 1 ? "ent" : ""} pas chez tes négoces.`}</li> : null}
          {envoyes ? <li>{`${envoyes} article${s(envoyes)} déjà envoyé${s(envoyes)} à tes négoces : tu peux quand même le${s(envoyes)} mettre en achat groupé.`}</li> : null}
        </ul>
      ) : null}
      {joindre || proposer || preciser || envoyes ? <ButtonLink href={`/achats-groupes/quantitatif/${projectId}`} variant="secondary" className="self-start">Ajouter aux achats groupés</ButtonLink> : null}
    </section>
  );
}

