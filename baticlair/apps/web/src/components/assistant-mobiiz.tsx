"use client";

import { Plus, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { avantLeFil, changementDit, useDiscussionDuChantier, type ConflitDeFiche, type MessageDuChantier, type QuantitatifDit, type VersionDeListe } from "@/lib/discussion-chantier";
import { BoutonPhoto, ChampDePiece, FilDuChantier, NoteDuFil, PieceJointe, useEnvoiDePiece } from "./fil-du-chantier";
import { BoutonMonChantier, FeuilleMonChantier, lignesDuChantier, PanneauMonChantier } from "./mon-chantier";
import {
  interpreter,
  LIVRAISON_CHANTIER,
  filALaReouverture,
  resumeConsignes,
  type Consigne,
  type LigneAssistant,
} from "../../../../packages/domain/src/assistant/assistant";
import { api, ApiError, getActiveCompanyId, type PurchaseItem, type Quantitatif, type Takeoff, type TakeoffLine } from "@/lib/api";
import { useDictee } from "@/lib/dictee";
import { useOrdinateur } from "@/lib/ordinateur";
import { parseQuantity } from "@/lib/labels";
import { fetchWhole } from "./file-viewer";
import { PdfPages } from "./pdf-pages";
import { BarreSaisie, Bulle, COULEURS_CHAT, EnTeteChat, PHRASES_REFLEXION, Puce, Reflexion, TexteMobiiz, useChampDicte, useFil, useZoneVisible } from "./chat-mobiiz";
import type { LigneDecrite } from "../../../../packages/domain/src/assistant/assistant";

/**
 * L'ASSISTANT MOBIIZ (Greg, 31 octobre 2026, « Refonte de l'expérience de création des quantitatifs, assistant IA et PDF
 * interactif » ; `docs/assistant-mobiiz.md`). Ordinateur : la conversation à gauche, LE VRAI PDF à droite (le même que
 * reçoit le négoce), mis à jour à chaque changement, chaque ligne se touche pour se modifier. Téléphone : la conversation,
 * « Voir PDF » en plein écran. Tout passe par les corrections existantes de la liste ; l'interprète est du code (aucun
 * appel IA, aucun crédit). Rien ne part sans l'artisan : « Envoyer aux négoces » ouvre l'envoi habituel.
 */

export type Message = { de: "mobiiz" | "moi"; texte: string; /** Une photo ou un devis ajouté à la discussion. */ piece?: { nom: string; type: string }; /** Un geste à la main dans « Mon chantier ». */ note?: boolean };
type Retour = { libelle: string; corps: unknown[] };
type Zone = { cle: string; page: number; x: number; y: number; largeur: number; hauteur: number };

const AIDE = "Écris ou dicte ce que tu veux changer : Mobiiz recalcule ta liste.";

function lireStockage(cle: string): string | null {
  try {
    return window.localStorage.getItem(cle);
  } catch {
    return null;
  }
}
function ecrireStockage(cle: string, valeur: string) {
  try {
    window.localStorage.setItem(cle, valeur);
  } catch {
    // Stockage refusé : la préférence vaut pour la page ouverte.
  }
}



/** Les lignes que l'assistant peut viser : celles de la liste, dans l'ordre du document. */
function lignesDe(t: Takeoff): LigneAssistant[] {
  return [...t.purchase.toBuy.map((b) => ({ cle: b.key, libelle: b.label })), ...t.purchase.toQuote.map((q) => ({ cle: q.key, libelle: q.label }))];
}

/**
 * LE VRAI NOMBRE DE LIGNES (Greg, 14 décembre 2026, iPhone : « Ta liste est prête : 1 ligne » sur une liste qui en avait
 * plus) : on compte les lignes que montre la liste (`purchase.screen`), et la phrase d'ouverture suit la liste à jour.
 */
function nombreDeLignes(t: Takeoff): number {
  const ecran = t.purchase.screen?.groups.flatMap((g) => g.rows).length;
  return ecran ?? lignesDe(t).length;
}
const PREFIXE_OUVERTURE = "Ta liste est prête : ";
function phraseOuverture(t: Takeoff): string {
  const n = nombreDeLignes(t);
  return `${PREFIXE_OUVERTURE}${n} ligne${n > 1 ? "s" : ""}. Dis-moi ce que tu veux changer.`;
}

const PAS_DE_RESEAU = "Pas de réseau : ton message reste dans la case. Renvoie-le dès que le réseau revient.";

export function AssistantMobiiz({
  takeoff,
  projectId,
  quantitatifId,
  onUpdated,
  onClose,
  onRetour,
  onSend,
  historique,
  propositions: propositionsInitiales = [],
  onConversation,
  dicterALOuverture = false,
  envoyee = false,
  version: versionDeListe = null,
  conflit = null,
  onMiseAJour,
}: {
  /**
   * LA DISCUSSION RESTE APRÈS L'ENVOI (Greg, 24 décembre 2026). RÈGLE CHANGÉE : avant, plus d'assistant une fois la demande
   * partie. Un ajout ouvre la version suivante : « Version 2 · modifiée depuis l'envoi », ses changements, et UNE action,
   * « Envoyer la mise à jour aux négoces ».
   */
  envoyee?: boolean;
  /** Le micro jaune a été touché, mais la conversation à voix haute n'existe pas ici : la discussion revient et dicte. */
  dicterALOuverture?: boolean;
  version?: VersionDeListe | null;
  /** La question à deux boutons qui attend (deux pièces qui se contredisent). */
  conflit?: ConflitDeFiche | null;
  /** Envoie la mise à jour aux négoces de la première demande ; rend la phrase à dire dans le fil. */
  onMiseAJour?: (() => Promise<string>) | undefined;
  takeoff: Takeoff;
  projectId: string;
  quantitatifId: string;
  onUpdated: (q: Quantitatif) => void;
  onClose: () => void;
  /** Ouverte par « Reprendre » : la flèche mène à la liste des quantitatifs (Greg, 24 décembre 2026). */
  onRetour?: (() => void) | undefined;
  onSend: () => void;
  /** « Décris ton chantier » : la conversation déjà commencée continue dans le même fil. */
  historique?: Message[];
  /** « Décris ton chantier » : ce qui a été dit sans quantité en chiffres, proposé d'un tap. */
  propositions?: LigneDecrite[];
  /** Le rond aux ondes de la barre : la discussion à voix haute (Greg, 23 décembre 2026). */
  onConversation?: () => void;
}) {
  // La liste à jour : le parent la reçoit de chaque correction (`onUpdated`) et la redonne ici.
  const courant = takeoff;
  const [aide, setAide] = useState(() => lireStockage("mobiiz-assistant-aide") !== "vue");
  const lignes = useMemo(() => lignesDe(courant), [courant]);
  // Le fil est gardé pour ce chantier (reprendre plus tard) ; à la réouverture, l'état du moment s'ajoute à la suite,
  // seulement s'il dit autre chose que le dernier message de Mobiiz (audit UX, 1er novembre 2026 : il se répétait).
  const cleFil = `mobiiz-assistant-fil:${projectId}`;
  const [messages, setMessages] = useState<Message[]>(() => {
    const ouverture: Message = { de: "mobiiz", texte: phraseOuverture(takeoff) };
    if (historique) return filALaReouverture(historique, ouverture);
    try {
      const garde = JSON.parse(lireStockage(cleFil) ?? "null") as { messages?: Message[] } | null;
      if (garde?.messages?.length) return filALaReouverture(garde.messages, ouverture);
    } catch {
      // Fil illisible : on repart du début.
    }
    return [ouverture];
  });
  const champDicte = useChampDicte();
  const { saisie, setSaisie } = champDicte;
  const [propositions, setPropositions] = useState<LigneDecrite[]>(propositionsInitiales);
  /** Les boutons du doute de la fiche chantier en attente (« en plus, ou à la place ? »). */
  const [doute, setDoute] = useState<string[]>(() => conflit?.boutons ?? []);
  useEffect(() => {
    ecrireStockage(cleFil, JSON.stringify({ messages: messages.slice(-60) }));
  }, [messages, cleFil]);
  const [occupe, setOccupe] = useState(false);
  const [retours, setRetours] = useState<Retour[]>([]);
  const [version, setVersion] = useState(0);
  const [voirPdf, setVoirPdf] = useState(false);
  const [edition, setEdition] = useState<{ cle: string | null } | null>(null);
  // Un seul aperçu monté : le panneau de droite sur ordinateur, le plein écran sur téléphone.
  const ordinateur = useOrdinateur();
  // Le PDF a sa colonne à partir de 1280 px ; en dessous, « Mon chantier » prend la droite et « Voir PDF » l'ouvre par-dessus.
  const [grand, setGrand] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1280px)");
    const maj = () => setGrand(m.matches);
    maj();
    m.addEventListener("change", maj);
    return () => m.removeEventListener("change", maj);
  }, []);
  const { fil, enBas } = useFil([messages, propositions.length]);
  // LE FIL DU CHANTIER (Greg, 24 décembre 2026) : ce que le serveur garde depuis la première phrase (la description, les
  // questions et leurs réponses, les gestes à la main) se lit au-dessus du fil de cet écran, sans redite.
  const discussion = useDiscussionDuChantier(quantitatifId);
  const [avant, setAvant] = useState<MessageDuChantier[] | null>(null);
  if (avant === null && discussion.messages) setAvant(avantLeFil(discussion.messages, conflit ? [...messages, { de: "mobiiz", texte: conflit.question }] : messages));
  useEffect(() => {
    if (avant?.length) fil.current?.scrollTo({ top: fil.current.scrollHeight });
  }, [avant, fil]);
  const [chantierOuvert, setChantierOuvert] = useState(false);
  const zone = useZoneVisible(enBas);
  const dictee = useDictee(champDicte.surVoix);

  useEffect(() => {
    if (!dicterALOuverture) return;
    champDicte.avantDictee();
    dictee.demarrer();
    // Une fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const qid = encodeURIComponent(quantitatifId);
  const corriger = useCallback(
    async (corps: unknown): Promise<Takeoff> => {
      // `{ _reponses }` : une réponse aux questions du moteur (ou son retrait, pour « Annuler ») ; sinon une correction.
      const reponses = (corps as { _reponses?: unknown })._reponses;
      const q = reponses
        ? await api<Quantitatif>(`/v1/quantitatifs/${qid}/reponses?ecran=1`, { method: "POST", body: { reponses } })
        : await api<Quantitatif>(`/v1/quantitatifs/${qid}/corrections?ecran=1`, { method: "POST", body: corps });
      onUpdated(q);
      return q.ecran ?? courant;
    },
    [qid, onUpdated, courant],
  );

  /** Une consigne appliquée, et ce qu'il faut pour l'annuler ; null si rien n'a changé. */
  const appliquer = useCallback(
    async (c: Consigne, t: Takeoff): Promise<{ t: Takeoff; retour: Retour | null }> => {
      switch (c.type) {
        // Ajouter, retirer, changer une quantité : plus jamais ici, tout passe par la fiche chantier (un seul chemin).
        case "adresse":
        case "livraison":
        case "date": {
          const champ = c.type === "adresse" ? "adresse" : "livraison";
          const texte = c.type === "date" ? `${LIVRAISON_CHANTIER}, ${c.texte}` : c.texte;
          const avant = (t.chantier ?? { adresse: null, livraison: null })[champ] ?? "";
          const apres = await corriger({ action: "chantier", champ, texte });
          return { t: apres, retour: { libelle: champ === "adresse" ? "l'adresse" : "la livraison", corps: [{ action: "chantier", champ, texte: avant }] } };
        }
        default:
          return { t, retour: null };
      }
    },
    [corriger],
  );

  const annuler = useCallback(async () => {
    const dernier = retours.at(-1);
    if (!dernier) return;
    setOccupe(true);
    try {
      for (const corps of dernier.corps) await corriger(corps);
      setRetours((r) => r.slice(0, -1));
      setMessages((m) => [...m, { de: "mobiiz", texte: `J'ai annulé ${dernier.libelle}.` }]);
      setVersion((v) => v + 1);
    } catch {
      setMessages((m) => [...m, { de: "mobiiz", texte: "Je n'ai pas pu annuler. Réessaie dans un instant." }]);
    } finally {
      setOccupe(false);
    }
  }, [retours, corriger]);

  /** Après chaque échange : la question suivante vient dans sa bulle ; plus rien : « tout est bon ». */

  /** Une proposition de « Décris ton chantier » ajoutée d'un tap (sa quantité seulement si elle a été dite). */
  const ajouterProposition = useCallback(
    async (p: LigneDecrite) => {
      setOccupe(true);
      try {
        const avant = new Set(courant.lines.map((l) => l.id));
        const apres = await corriger({ action: "ajouter", ligne: { libelle: p.libelle, quantite: p.quantite, unite: p.unite } });
        const neuve = apres.lines.find((l) => !avant.has(l.id));
        if (neuve) setRetours((r) => [...r, { libelle: `l'ajout de « ${p.libelle} »`, corps: [{ action: "retirer", id: neuve.id }] }]);
        setPropositions((x) => x.filter((y) => y !== p));
        setMessages((m) => [...m, { de: "mobiiz", texte: `C'est fait : ajouté « ${p.libelle} »${p.quantite ? `, ${p.quantite}${p.unite ? ` ${p.unite}` : ""}` : " (quantité à préciser)"}.` }]);
        setVersion((v) => v + 1);
      } catch {
        setMessages((m) => [...m, { de: "mobiiz", texte: "Ça n'est pas passé. Réessaie dans un instant." }]);
      } finally {
        setOccupe(false);
      }
    },
    [courant, corriger],
  );

  const envoyer = useCallback(
    async (texte: string) => {
      const propre = texte.trim();
      if (!propre || occupe) return;
      dictee.arreter();
      setDoute([]);
      // Recette du 13 novembre 2026 (G21) : sans réseau, on le dit et la case garde ce qui est écrit ; rien n'est répondu à l'aveugle.
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setMessages((m) => (m.at(-1)?.texte === PAS_DE_RESEAU ? m : [...m, { de: "mobiiz", texte: PAS_DE_RESEAU }]));
        return;
      }
      setSaisie("");
      setMessages((m) => [...m, { de: "moi", texte: propre }]);
      // Le message en morceaux (virgule, « et », point ; jamais la virgule décimale), comme l'artisan les a dits.
      const resteTexte = propre
        .split(/\n|;|\.(?=\s|$)|,(?!\d)|\s+et\s+/i)
        .map((m) => m.trim())
        .filter(Boolean)
        .join(", ");
      // Les consignes (ajouter, retirer, quantité, adresse, livraison, passer, annuler…).
      const consignes = resteTexte ? interpreter(resteTexte, lignes, null) : [];
      if (consignes.some((c) => c.type === "annuler")) {
        await annuler();
        return;
      }
      setOccupe(true);
      let t = courant;
      const faites: Consigne[] = [];
      const nouveaux: Retour[] = [];
      let reseau = false;
      // UN SEUL CHEMIN, LA FICHE CHANTIER (Greg, 29 novembre 2026 : « fais passer TOUTES les phrases par la fiche ») : retrait,
      // quantité, ajout, correction (« finalement, la pente est à 45° »), tout part au serveur EN UNE FOIS, avec les mots de
      // l'artisan ; il les traduit en modifications de la fiche et le moteur recalcule toute la liste. Sa phrase (« Compris :
      // … ») revient dans le fil. Restent ici : les réponses aux questions affichées (ce sont des données de la fiche), l'adresse
      // et la livraison du chantier (pour le PDF), « passer », « annuler ». Les + / − et un nombre tapé sur une ligne restent
      // des ajustements à la main.
      const parLaFiche: string[] = [];
      const pourLaFiche = consignes.filter((c) => c.type === "ajouter" || c.type === "retirer" || c.type === "quantite" || c.type === "incompris" || c.type === "ambigu");
      if (pourLaFiche.length > 0 && resteTexte.trim()) {
        try {
          const q = await api<Quantitatif & { message?: string; boutons?: string[]; annulable?: boolean }>(`/v1/quantitatifs/${qid}/dire?ecran=1`, { method: "POST", body: { texte: resteTexte } });
          onUpdated(q);
          t = q.ecran ?? t;
          // « Annuler la dernière modification » : la fiche d'avant cette phrase revient (le serveur la garde).
          if (q.annulable) nouveaux.push({ libelle: `« ${resteTexte} »`, corps: [{ action: "annuler_fiche" }] });
          if (q.message) parLaFiche.push(q.message);
          // Un doute de la fiche chantier : ses choix sont de vrais boutons, sous le message (Greg, 29 novembre 2026).
          setDoute(q.boutons ?? []);
        } catch (e) {
          if (e instanceof ApiError && e.status === 0) reseau = true;
          else faites.push({ type: "incompris", texte: e instanceof ApiError && e.message ? `${resteTexte} (${e.message})` : resteTexte });
        }
      }
      for (const c of consignes) {
        if ((pourLaFiche as Consigne[]).includes(c)) continue;
        if (c.type === "passer" || c.type === "ne_sait_pas") continue;
        try {
          const r = await appliquer(c, t);
          t = r.t;
          if (r.retour) nouveaux.push(r.retour);
          faites.push(c);
        } catch (e) {
          if (e instanceof ApiError && e.status === 0) {
            reseau = true;
            continue;
          }
          faites.push({ type: "incompris", texte: e instanceof ApiError && e.message ? `${"libelle" in c ? c.libelle : propre} (${e.message})` : "libelle" in c ? c.libelle : propre });
        }
      }
      setRetours((r) => [...r, ...nouveaux]);
      setOccupe(false);
      setVersion((v) => v + 1);
      const passe = consignes.length > 0 && consignes.every((c) => c.type === "passer" || c.type === "ne_sait_pas");
      const phrases = [faites.length ? resumeConsignes(faites) : "", ...parLaFiche].filter(Boolean).join(" ");
      if (reseau) {
        // Le réseau a lâché en route : ce qui est passé se dit, le message revient dans la case si rien n'est passé.
        if (faites.length === 0) setSaisie(propre);
        setMessages((m) => [...m, { de: "mobiiz", texte: [phrases, PAS_DE_RESEAU].filter(Boolean).join(" ") }]);
        return;
      }
      setMessages((m) => [...m, { de: "mobiiz", texte: `${passe ? "Pas de souci, on passe." : phrases || "C'est noté."}` }]);
    },
     
    [occupe, dictee, lignes, annuler, courant, appliquer, setSaisie, qid, onUpdated],
  );

  /** Un bouton du doute : son libellé part tel quel à la fiche, qui applique ses modifications. */
  const choisirDoute = async (libelle: string) => {
    if (occupe) return;
    setDoute([]);
    setMessages((m) => [...m, { de: "moi", texte: libelle }]);
    setOccupe(true);
    try {
      const q = await api<Quantitatif & { message?: string; boutons?: string[]; annulable?: boolean }>(`/v1/quantitatifs/${qid}/dire?ecran=1`, { method: "POST", body: { texte: libelle } });
      onUpdated(q);
      if (q.annulable) setRetours((r) => [...r, { libelle: `« ${libelle} »`, corps: [{ action: "annuler_fiche" }] }]);
      setDoute(q.boutons ?? []);
      setVersion((v) => v + 1);
      setMessages((m) => [...m, { de: "mobiiz", texte: q.message ?? "C'est noté." }]);
    } catch {
      setMessages((m) => [...m, { de: "mobiiz", texte: "Ça n'est pas passé. Réessaie dans un instant." }]);
    } finally {
      setOccupe(false);
    }
  };

  const piece = useEnvoiDePiece({
    quantitatifId,
    ajouter: (x) => {
      setMessages((m) => [...m, { de: x.de, texte: x.texte, ...(x.piece ? { piece: x.piece } : {}) }]);
      if (x.boutons) setDoute(x.boutons);
    },
    onMaj: (q) => {
      onUpdated(q);
      if (q.annulable) setRetours((r) => [...r, { libelle: "l'ajout de la pièce", corps: [{ action: "annuler_fiche" }] }]);
      setVersion((v) => v + 1);
    },
  });
  const chantier = {
    quantitatifId,
    takeoff: courant,
    modifiable: !occupe,
    onModifie: (q: QuantitatifDit) => {
      onUpdated(q);
      setVersion((v) => v + 1);
      if (q.message) setMessages((m) => [...m, { de: "mobiiz", texte: q.message!, note: true }]);
    },
    onManque: (m: { cle: string; libelle: string }) => {
      setChantierOuvert(false);
      setMessages((x) => (x.at(-1)?.texte === m.libelle ? x : [...x, { de: "mobiiz", texte: m.libelle }]));
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>("[data-barre-assistant] textarea")?.focus());
    },
  };
  // ENVOYER EN UN TOUCHER (Greg, 24 décembre 2026) : la liste est prête et rien n'attend (ni question, ni proposition) : UNE
  // action dans le fil. RÈGLE CHANGÉE : avant, deux puces égales, « Envoyer aux négoces » et « Voir ma liste ».
  const rienNAttend = !occupe && !piece.enCours && doute.length === 0 && propositions.length === 0 && nombreDeLignes(courant) > 0;
  const [miseAJour, setMiseAJour] = useState<"non" | "envoi" | "partie">("non");
  const envoyerLaMiseAJour = async () => {
    if (!onMiseAJour || miseAJour === "envoi") return;
    setMiseAJour("envoi");
    try {
      const phrase = await onMiseAJour();
      setMessages((m) => [...m, { de: "mobiiz", texte: phrase }]);
      setMiseAJour("partie");
    } catch (e) {
      setMessages((m) => [...m, { de: "mobiiz", texte: e instanceof ApiError && e.phrase ? e.phrase : "La mise à jour n'est pas partie. Rien n'est envoyé : réessaie dans un instant." }]);
      setMiseAJour("non");
    }
  };

  const pdf = <ApercuPdf projectId={projectId} version={version} onLigne={(cle) => setEdition({ cle })} onAjouter={() => setEdition({ cle: null })} />;

  return (
    <div
      ref={zone}
      role="dialog"
      aria-modal="true"
      aria-label="Assistant Mobiiz"
      className="fixed top-0 left-0 z-50 flex h-[100dvh] w-full flex-col text-[var(--chat-texte)]"
      style={{ backgroundColor: COULEURS_CHAT.fond }}
    >
      <EnTeteChat onFermer={onRetour ?? onClose} onVoirPdf={grand ? undefined : () => setVoirPdf(true)} pdfJusquAuGrandEcran apres={<BoutonMonChantier court nombre={lignesDuChantier({ takeoff: courant })} onOuvrir={() => setChantierOuvert(true)} />} />
      {chantierOuvert && !ordinateur ? <FeuilleMonChantier {...chantier} onFermer={() => setChantierOuvert(false)} /> : null}
      <ChampDePiece id={piece.idPhoto} occupe={occupe || piece.enCours} onFichier={(f) => void piece.joindre(f)} />
      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <section aria-label="Conversation" className="flex min-h-0 flex-col">
          <div ref={fil} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-3 py-4 lg:px-6">
            {aide ? (
              <div role="note" className="flex items-center gap-2 self-center rounded-full px-3 py-1 text-[13px] text-[var(--chat-texte)]/70" style={{ backgroundColor: "var(--chat-voile)" }}>
                <span>{AIDE}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAide(false);
                    ecrireStockage("mobiiz-assistant-aide", "vue");
                  }}
                  className="min-h-11 shrink-0 rounded-full px-3 font-semibold text-[var(--chat-jaune-texte)]"
                >
                  Compris
                </button>
              </div>
            ) : null}
            {avant?.length ? <FilDuChantier messages={avant} /> : null}
            {messages.map((m, i) => (i === messages.length - 1 && m.de === "mobiiz" && m.texte.startsWith(PREFIXE_OUVERTURE) ? { ...m, texte: phraseOuverture(courant) } : m)).map((m, i) =>
              m.note ? (
                <NoteDuFil key={i}>{m.texte}</NoteDuFil>
              ) : m.de === "moi" ? (
                <Bulle key={i} de="moi">
                  {m.piece ? <PieceJointe piece={piece.avecApercu(m.piece)} /> : null}
                  {m.texte}
                </Bulle>
              ) : (
                <Bulle key={i} de="mobiiz">
                  <TexteMobiiz>{m.texte}</TexteMobiiz>
                </Bulle>
              ),
            )}
            {conflit && doute.length > 0 && messages.at(-1)?.texte !== conflit.question && !messages.some((m) => m.texte.endsWith(conflit.question)) ? (
              <Bulle de="mobiiz">
                <TexteMobiiz>{conflit.question}</TexteMobiiz>
              </Bulle>
            ) : null}
            {doute.length > 0 ? (
              <div role="group" aria-label="Choisis" className="flex flex-wrap gap-2 pl-10">
                {doute.map((b) => (
                  <Puce key={b} disabled={occupe} onClick={() => void choisirDoute(b)}>
                    {b}
                  </Puce>
                ))}
              </div>
            ) : null}
            {propositions.length > 0 ? (
              <Bulle de="mobiiz" label="Sans quantité en chiffres">
                <TexteMobiiz>Sans quantité en chiffres, je n&apos;ai rien compté pour : {propositions.map((p) => p.libelle).join(", ")}. Je les ajoute ?</TexteMobiiz>
                <div className="flex flex-wrap gap-2">
                  {propositions.map((p) => (
                    <Puce key={p.libelle} disabled={occupe} onClick={() => void ajouterProposition(p)}>
                      Ajouter « {p.libelle} »
                    </Puce>
                  ))}
                  <Puce discret onClick={() => setPropositions([])}>
                    Non merci
                  </Puce>
                </div>
              </Bulle>
            ) : null}
            {envoyee && versionDeListe?.modifieeDepuisEnvoi && miseAJour !== "partie" ? (
              <section aria-label="Mise à jour de la liste" className="flex flex-col gap-2.5 rounded-2xl border-2 p-4" style={{ borderColor: "var(--chat-trait-fort)" }}>
                <h3 className="text-[16px] leading-snug font-extrabold">{`Version ${versionDeListe.numero} · modifiée depuis l'envoi`}</h3>
                {versionDeListe.changements.length > 0 ? (
                  <ul className="flex flex-col gap-1 text-[15px] leading-snug">
                    {versionDeListe.changements.map((c, i) => (
                      <li key={i}>{changementDit(c)}</li>
                    ))}
                  </ul>
                ) : null}
                {onMiseAJour && rienNAttend ? (
                  <button type="button" disabled={miseAJour === "envoi"} onClick={() => void envoyerLaMiseAJour()} className="pressable mt-1 flex min-h-13 w-full items-center justify-center rounded-2xl px-4 text-center text-[16px] font-extrabold text-[#111111] disabled:opacity-60" style={{ backgroundColor: COULEURS_CHAT.jaune }}>
                    {miseAJour === "envoi" ? "Envoi en cours…" : "Envoyer la mise à jour aux négoces"}
                  </button>
                ) : null}
                {onMiseAJour && rienNAttend ? <p className="text-[13px] leading-snug text-[var(--chat-texte)]/75">Elle part chez les négoces qui ont déjà reçu ta demande, avec la liste des changements.</p> : null}
              </section>
            ) : null}
            {envoyee ? (
              <div className="flex flex-wrap gap-2 pl-10">
                <Puce discret onClick={onClose}>
                  Voir ma liste
                </Puce>
              </div>
            ) : rienNAttend ? (
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSend();
                  }}
                  className="pressable flex min-h-13 w-full items-center justify-center rounded-2xl px-4 text-center text-[16px] font-extrabold text-[#111111]"
                  style={{ backgroundColor: COULEURS_CHAT.jaune }}
                >
                  Demander les prix à mes négoces
                </button>
                <button type="button" onClick={onClose} className="pressable min-h-11 self-center px-4 text-[15px] font-semibold text-[var(--chat-texte)]/80 underline underline-offset-4">
                  Voir ma liste
                </button>
              </div>
            ) : null}
            {occupe || piece.enCours ? <Reflexion phrases={PHRASES_REFLEXION.reponse} /> : null}
          </div>
          <div data-barre-assistant>
          <BarreSaisie
            photo={<BoutonPhoto idPhoto={piece.idPhoto} occupe={occupe || piece.enCours} />}
            valeur={saisie}
            onChange={setSaisie}
            onEnvoyer={() => void envoyer(saisie)}
            occupe={occupe}
            ecoute={dictee.ecoute}
            probleme={dictee.probleme}
            onToucherLaCase={dictee.effacerProbleme}
            onDicter={() => {
              champDicte.avantDictee();
              dictee.demarrer();
            }}
            onArreter={dictee.arreter}
            onAnnulerDictee={() => {
              dictee.annuler();
              champDicte.rendre();
            }}
            {...(onConversation
              ? {
                  onConversation: () => {
                    dictee.annuler();
                    onConversation();
                  },
                }
              : {})}
            avant={
              retours.length > 0 ? (
                <div className="flex pb-2">
                  <button type="button" disabled={occupe} onClick={() => void annuler()} className="pressable flex min-h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-[var(--chat-texte)]/75" style={{ backgroundColor: "var(--chat-voile)" }}>
                    <Undo2 size={14} aria-hidden="true" />
                    Annuler la dernière modification
                  </button>
                </div>
              ) : null
            }
          />
          </div>
        </section>
        <PanneauMonChantier {...chantier} />
        {grand ? (
          <section aria-label="Aperçu du PDF" className="flex min-h-0 flex-col border-l bg-[#1A1918]" style={{ borderColor: COULEURS_CHAT.trait }}>
            {pdf}
          </section>
        ) : null}
      </div>
      {/* « Voir PDF » : par-dessus la conversation, qui reste montée (messages, brouillon, position gardés). */}
      {voirPdf && !grand ? (
        <div role="dialog" aria-modal="true" aria-label="Le PDF de ta demande" className="absolute inset-x-0 top-0 z-10 flex h-full w-full flex-col bg-[var(--chat-fond)]">
          <div className="flex items-center justify-between gap-3 px-4 pt-[max(env(safe-area-inset-top),8px)] pb-2 text-white">
            <span className="text-[16px] font-bold">Ta demande de prix</span>
            <button type="button" onClick={() => setVoirPdf(false)} className="pressable flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--chat-texte)]/10 px-4 text-[14px] font-semibold text-white">
              <X size={16} aria-hidden="true" />
              Retour à l&apos;assistant
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">{pdf}</div>
        </div>
      ) : null}
      {edition ? (
        <FeuilleLigne
          takeoff={courant}
          cle={edition.cle}
          onClose={() => setEdition(null)}
          onDone={(texte, retour) => {
            setEdition(null);
            if (retour) setRetours((r) => [...r, retour]);
            setVersion((v) => v + 1);
            setMessages((m) => [...m, { de: "mobiiz", texte }]);
          }}
          corriger={corriger}
        />
      ) : null}
    </div>
  );
}

/** Le vrai PDF de l'aperçu (le même générateur que l'envoi), rechargé après chaque changement, ses lignes à toucher. */
function ApercuPdf({ projectId, version, onLigne, onAjouter }: { projectId: string; version: number; onLigne: (cle: string) => void; onAjouter: () => void }) {
  const [fichier, setFichier] = useState<Blob | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [erreur, setErreur] = useState(false);
  useEffect(() => {
    let annule = false;
    const minuteur = setTimeout(() => {
      const headers: Record<string, string> = {};
      const companyId = getActiveCompanyId();
      if (companyId) headers["x-company-id"] = companyId;
      const id = encodeURIComponent(projectId);
      Promise.all([fetchWhole(`/v1/projects/${id}/demande-de-devis.pdf?apercu=1`, headers), api<{ zones: Zone[] }>(`/v1/projects/${id}/demande-de-devis.zones`)]).then(
        ([f, z]) => {
          if (annule) return;
          setFichier(f);
          setZones(z.zones);
          setErreur(false);
        },
        () => {
          if (!annule) setErreur(true);
        },
      );
    }, 250);
    return () => {
      annule = true;
      clearTimeout(minuteur);
    };
  }, [projectId, version]);
  const surErreur = useCallback(() => setErreur(true), []);

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
        {/* Le panneau de l'aperçu est toujours sombre (#1A1918), quel que soit le thème : texte ivoire (audit UX, contraste 2,05:1). */}
        <span className="text-[13px] font-semibold text-[var(--chat-texte)]/75">Touche une ligne pour la modifier.</span>
        <button type="button" onClick={onAjouter} className="pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line px-3.5 text-[14px] font-semibold whitespace-nowrap max-lg:border-[var(--chat-texte)]/30 max-lg:text-white">
          <Plus size={16} aria-hidden="true" />
          Ajouter une ligne
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {erreur ? (
          <p className="p-6 text-[15px] text-muted max-lg:text-white">Le PDF ne s&apos;affiche pas pour l&apos;instant. Ta liste, elle, est à jour.</p>
        ) : fichier ? (
          <PdfPages
            file={fichier}
            title="Aperçu de la demande de prix"
            onError={surErreur}
            largeur
            overlay={(page, echelle, hauteur) =>
              zones
                .filter((z) => z.page === page)
                .map((z) => (
                  <button
                    key={z.cle}
                    type="button"
                    aria-label={`Modifier la ligne ${z.cle}`}
                    data-cle={z.cle}
                    onClick={() => onLigne(z.cle)}
                    className="absolute rounded-md outline-offset-0 transition-[background-color] duration-150 hover:bg-[rgba(254,210,6,0.18)] focus-visible:bg-[rgba(254,210,6,0.18)] active:bg-[rgba(254,210,6,0.28)]"
                    style={{ left: z.x * echelle, top: (hauteur - z.y - z.hauteur) * echelle, width: z.largeur * echelle, height: z.hauteur * echelle }}
                  />
                ))
            }
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <span className="size-8 animate-spin rounded-full border-4 border-line border-t-ink" aria-label="Chargement du PDF" />
          </div>
        )}
      </div>
    </>
  );
}

/** « Modifier la ligne » (maquette) : désignation, caractéristiques, quantité, unité ; retirer ; ou une ligne neuve. */
function FeuilleLigne({
  takeoff,
  cle,
  onClose,
  onDone,
  corriger,
}: {
  takeoff: Takeoff;
  cle: string | null;
  onClose: () => void;
  onDone: (texte: string, retour: Retour | null) => void;
  corriger: (corps: unknown) => Promise<Takeoff>;
}) {
  const item: PurchaseItem | undefined = cle ? takeoff.purchase.toBuy.find((b) => b.key === cle) : undefined;
  const quote = cle && !item ? takeoff.purchase.toQuote.find((q) => q.key === cle) : undefined;
  const direct = item?.kind === "direct" ? takeoff.lines.find((l) => item.lineIds.includes(l.id)) : undefined;
  const q0 = item?.quantity ? parseQuantity(item.quantity) : null;
  const [libelle, setLibelle] = useState(item?.label ?? quote?.label ?? "");
  const [precision, setPrecision] = useState(item?.precision ?? "");
  const [quantite, setQuantite] = useState(direct?.quantity ?? q0?.quantity ?? "");
  const [unite, setUnite] = useState(direct?.unit ?? q0?.unit ?? "");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = cle ? "Modifier la ligne" : "Ajouter une ligne";

  async function enregistrer() {
    if (!libelle.trim()) return;
    setOccupe(true);
    setErreur(null);
    try {
      if (!cle) {
        const avant = new Set(takeoff.lines.map((l) => l.id));
        const apres = await corriger({ action: "ajouter", ligne: { libelle: libelle.trim(), quantite: quantite.trim() || null, unite: unite.trim() || null } });
        const neuve = apres.lines.find((l) => !avant.has(l.id));
        onDone(`C'est fait : ajouté « ${libelle.trim()} ».`, neuve ? { libelle: `l'ajout de « ${libelle.trim()} »`, corps: [{ action: "retirer", id: neuve.id }] } : null);
        return;
      }
      const corps: unknown[] = [];
      const inverse: unknown[] = [];
      if (direct) {
        corps.push({ action: "modifier_ligne", id: direct.id, ligne: { libelle: libelle.trim(), quantite: quantite.trim() || null, unite: unite.trim() || null, reference: direct.reference } });
        inverse.push({ action: "modifier_ligne", id: direct.id, ligne: { libelle: direct.designation, quantite: direct.quantity, unite: direct.unit, reference: direct.reference } });
      } else if (item) {
        if (libelle.trim() !== item.label) {
          corps.push({ action: "renommer", id: item.key, libelle: libelle.trim() });
          inverse.push({ action: "renommer", id: item.key, libelle: item.label });
        }
        if (quantite.trim() && unite.trim() && (quantite.trim() !== q0?.quantity || unite.trim() !== q0?.unit)) {
          corps.push({ action: "fixer_quantite", id: item.key, quantite: quantite.replace(/\s/g, ""), unite: unite.trim() });
          if (q0) inverse.push({ action: "fixer_quantite", id: item.key, quantite: q0.quantity.replace(/\s/g, ""), unite: q0.unit });
        }
      }
      if (item && precision.trim() !== (item.precision ?? "")) {
        corps.push({ action: "preciser", id: item.key, precision: precision.trim() });
        inverse.push({ action: "preciser", id: item.key, precision: item.precision ?? "" });
      }
      for (const c of corps) await corriger(c);
      onDone(corps.length ? `C'est fait : « ${libelle.trim()} » est à jour.` : "Rien n'a changé.", corps.length ? { libelle: `la modification de « ${libelle.trim()} »`, corps: inverse.reverse() } : null);
    } catch (e) {
      setErreur(e instanceof ApiError && e.message ? e.message : "La modification n'est pas passée. Réessaie.");
    } finally {
      setOccupe(false);
    }
  }

  async function retirer() {
    if (!cle) return;
    setOccupe(true);
    try {
      const lignes = (item?.kind === "direct" || !item ? (item?.lineIds ?? quote?.lineIds ?? []) : []).map((id) => takeoff.lines.find((l) => l.id === id)).filter((l): l is TakeoffLine => !!l);
      if (item && lignes.length === 0) {
        await corriger({ action: "retirer_article", id: cle });
        onDone(`C'est fait : retiré « ${libelle} ».`, { libelle: `le retrait de « ${libelle} »`, corps: [{ action: "remettre_article", id: cle }] });
        return;
      }
      for (const l of lignes) await corriger({ action: "retirer", id: l.id });
      onDone(`C'est fait : retiré « ${libelle} ».`, { libelle: `le retrait de « ${libelle} »`, corps: lignes.map((l) => ({ action: "ajouter", ligne: { libelle: l.designation, quantite: l.quantity, unite: l.unit, reference: l.reference } })) });
    } catch {
      setErreur("Le retrait n'est pas passé. Réessaie.");
      setOccupe(false);
    }
  }

  const champ = "min-h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-[16px] text-ink outline-none focus:border-ink";
  return (
    <div className="fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/40 lg:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={titre} onClick={(e) => e.stopPropagation()} className="flex w-full max-w-lg flex-col gap-3 rounded-t-3xl bg-surface p-5 pb-[max(env(safe-area-inset-bottom),20px)] text-ink shadow-card lg:rounded-3xl">
        <div className="flex items-center justify-between">
          <h3 className="text-[18px] font-extrabold">{titre}</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex size-11 items-center justify-center rounded-full">
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
          Désignation
          <input className={champ} value={libelle} onChange={(e) => setLibelle(e.target.value)} />
        </label>
        {cle && item ? (
          <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
            Caractéristiques
            <input className={champ} value={precision} onChange={(e) => setPrecision(e.target.value)} placeholder="Teinte, dimensions, finition…" />
          </label>
        ) : null}
        {quote ? null : (
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
              Quantité
              <input className={champ} inputMode="decimal" value={quantite} onChange={(e) => setQuantite(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
              Unité
              <input className={champ} value={unite} onChange={(e) => setUnite(e.target.value)} placeholder="pièces, m, m²…" />
            </label>
          </div>
        )}
        {erreur ? (
          <p role="alert" className="text-[14px] font-semibold text-danger">
            {erreur}
          </p>
        ) : null}
        <div className="flex items-center gap-2 pt-1">
          {cle ? (
            <button type="button" disabled={occupe} onClick={() => void retirer()} className="min-h-12 rounded-full px-4 text-[15px] font-semibold text-danger">
              Retirer cette ligne
            </button>
          ) : null}
          <span className="flex-1" />
          <button type="button" disabled={occupe || !libelle.trim()} onClick={() => void enregistrer()} className="pressable min-h-12 rounded-full bg-ink px-6 text-[15px] font-bold text-white disabled:opacity-50">
            Enregistrer
          </button>
        </div>
      </div>
    </div>
  );
}

