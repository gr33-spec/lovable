"use client";

import { BellRing, Check, ChevronRight, Copy, Hourglass, Mail, MessageCircle, MessageSquare, Share2, Sparkles, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { PHRASE_IA_METIER_BIENTOT, PHRASE_METIER_FERME } from "../../../../packages/domain/src/inscription/essai";

/**
 * CHANTIER 05 (Greg, 28 novembre 2026), deux encarts discrets en bas de l'accueil, sous les actions prioritaires :
 * 1) LA LISTE D'ATTENTE, seulement quand le métier ou le département de l'entreprise n'est pas encore ouvert : inscrit,
 *    « On t'écrit dès que Mobiiz ouvre pour les plaquistes du 22 » et « Me désinscrire » ; pas inscrit, la question, la
 *    disponibilité réelle et une case à cocher (jamais cochée d'office), puis « M'inscrire ».
 * 2) « INVITE D'AUTRES ARTISANS » : le lien personnel, partagé par l'artisan lui-même (SMS, WhatsApp, e-mail, copier).
 *    Aucune récompense, aucun envoi à ses contacts. Fermable pour de bon sur cet appareil.
 */
export interface Communaute {
  attente: { ouvert: boolean; inscrit: boolean; prevenu: boolean; phrase: string; question: string; disponibilite: string; consentement: string };
  invitation: { lien: string; message: string; phrase: string };
  /** Le quantitatif avec l'IA (devis, photo, voix) : réservé aux couvreurs au lancement (Greg, 11 décembre 2026). */
  iaOuverte?: boolean;
}

const CLE_INVITATION = "mobiiz.accueil.invitation";
const CLE_ATTENTE = "mobiiz.accueil.liste-attente";
const lire = (cle: string): string | null => {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
};
const ecrire = (cle: string, valeur: string) => {
  try {
    localStorage.setItem(cle, valeur);
  } catch {
    /* navigation privée : l'encart se refermera à la prochaine visite, rien ne casse */
  }
};
const sansAbonnement = () => () => {};

export function CommunauteAccueil({ metierFerme = false, sansAttente = false }: { metierFerme?: boolean; sansAttente?: boolean }) {
  const charger = useCallback((s: AbortSignal) => api<Communaute>("/v1/communaute", { signal: s }).catch(() => null), []);
  const { data, setData } = useResource(charger);
  if (!data) return null;
  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-6">
      {/* Un métier pas encore ouvert : sa liste d'attente est dite en haut de l'accueil (`CarteMetierBientot`). */}
      {/* Un couvreur d'un département où le groupé n'est pas ouvert : « Me prévenir à l'ouverture » est dans Groupés (Greg, 26 décembre 2026). */}
      {!data.attente.ouvert && !metierFerme && !sansAttente ? <EncartAttente etat={data} surChange={setData} fermable /> : null}
      <EncartInviter invitation={data.invitation} fermable />
    </div>
  );
}

/**
 * Profil › « Inviter des artisans » : les mêmes encarts, jamais fermables, pour retrouver son lien après avoir fermé
 * l'encart de l'accueil, et sa place sur la liste d'attente (ou « C'est ouvert »).
 */
export function CommunauteProfil() {
  const charger = useCallback((s: AbortSignal) => api<Communaute>("/v1/communaute", { signal: s }), []);
  const { data, setData, error, reload } = useResource(charger);
  if (error)
    return (
      <p className="text-[15px]">
        Ça n&apos;a pas chargé.{" "}
        <button type="button" className="font-semibold underline" onClick={reload}>
          Réessayer
        </button>
      </p>
    );
  if (!data) return null;
  return (
    <div className="flex flex-col gap-3">
      <EncartInviter invitation={data.invitation} fermable={false} />
      {data.attente.ouvert ? (
        <section aria-labelledby="t-liste-attente" className="flex flex-col gap-1 rounded-[20px] bg-surface p-4 shadow-card">
          <h2 id="t-liste-attente" className="text-[15px] font-extrabold">
            Liste d&apos;attente
          </h2>
          <p className="text-[15px] leading-snug">Mobiiz est ouvert pour ton métier dans ton département : tu n&apos;as rien à attendre.</p>
        </section>
      ) : (
        <EncartAttente etat={data} surChange={setData} fermable={false} />
      )}
    </div>
  );
}

function Fermer({ etiquette, onClick }: { etiquette: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={etiquette} onClick={onClick} className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full">
      <X size={18} aria-hidden="true" />
    </button>
  );
}

export function EncartAttente({ etat, surChange, fermable }: { etat: Communaute; surChange: (c: Communaute) => void; fermable: boolean }) {
  const a = etat.attente;
  const ferme = useSyncExternalStore(sansAbonnement, () => lire(CLE_ATTENTE) === "ferme", () => true);
  const [fermeIci, setFermeIci] = useState(false);
  const [coche, setCoche] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState(false);

  async function agir(inscrire: boolean) {
    setPending(true);
    setErreur(false);
    try {
      surChange(await api<Communaute>("/v1/communaute/liste-attente", inscrire ? { method: "POST", body: { consentement: true } } : { method: "DELETE" }));
      setCoche(false);
    } catch {
      setErreur(true);
    } finally {
      setPending(false);
    }
  }

  // Inscrit : l'état se voit toujours, il ne se ferme pas.
  if (a.inscrit) {
    return (
      <section aria-labelledby="t-liste-attente" className="accueil-apparait flex flex-col gap-2 rounded-[20px] bg-surface p-4 shadow-card">
        <h2 id="t-liste-attente" className="flex items-center gap-2 text-[15px] font-extrabold">
          <span className="grid size-7 place-items-center rounded-full bg-ok text-white" aria-hidden="true">
            <Check size={15} strokeWidth={3} />
          </span>
          Tu es sur la liste
        </h2>
        <p className="text-[15px] leading-snug">{a.phrase}</p>
        <p className="text-[14px] leading-snug text-muted">{a.disponibilite}</p>
        {erreur ? <p className="text-[14px] font-semibold text-danger">Ça n&apos;a pas marché. Réessaie dans un instant.</p> : null}
        <button type="button" onClick={() => void agir(false)} disabled={pending} className="flex min-h-11 items-center self-start text-[15px] font-semibold underline underline-offset-4 disabled:opacity-50">
          Me désinscrire
        </button>
      </section>
    );
  }
  if (fermable && (ferme || fermeIci)) return null;
  return (
    <section aria-labelledby="t-liste-attente" className="accueil-apparait flex flex-col gap-3 rounded-[20px] bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <h2 id="t-liste-attente" className="flex items-center gap-2 text-[15px] font-extrabold">
          <BellRing size={18} aria-hidden="true" />
          {a.question}
        </h2>
        {fermable ? <Fermer
          etiquette="Fermer la liste d'attente"
          onClick={() => {
            ecrire(CLE_ATTENTE, "ferme");
            setFermeIci(true);
          }}
        /> : null}
      </div>
      <p className="text-[14px] leading-snug text-muted">{a.disponibilite}</p>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-snug">
        <input type="checkbox" checked={coche} onChange={(e) => setCoche(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-accent)]" />
        <span>{a.consentement}</span>
      </label>
      {erreur ? <p className="text-[14px] font-semibold text-danger">Ça n&apos;a pas marché. Réessaie dans un instant.</p> : null}
      <Button variant="secondary" disabled={!coche} pending={pending} onClick={() => void agir(true)} className="self-start">
        M&apos;inscrire
      </Button>
    </section>
  );
}

function EncartInviter({ invitation, fermable }: { invitation: Communaute["invitation"]; fermable: boolean }) {
  const ferme = useSyncExternalStore(sansAbonnement, () => lire(CLE_INVITATION) === "ferme", () => true);
  const [fermeIci, setFermeIci] = useState(false);
  const [copie, setCopie] = useState(false);
  const partageNatif = useSyncExternalStore(sansAbonnement, () => typeof navigator !== "undefined" && typeof navigator.share === "function", () => false);
  if (fermable && (ferme || fermeIci)) return null;
  const texte = encodeURIComponent(invitation.message);
  const lien = "pressable inline-flex min-h-12 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[15px] font-semibold";

  async function copier() {
    try {
      await navigator.clipboard.writeText(invitation.lien);
      setCopie(true);
      window.setTimeout(() => setCopie(false), 2500);
    } catch {
      setCopie(false);
    }
  }

  return (
    <section aria-labelledby="t-inviter" className="accueil-apparait flex flex-col gap-3 rounded-[20px] bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <h2 id="t-inviter" className="flex items-center gap-2 text-[15px] font-extrabold">
          <UserPlus size={18} aria-hidden="true" />
          Invite d&apos;autres artisans
        </h2>
        {fermable ? (
          <Fermer
            etiquette="Fermer l'invitation"
            onClick={() => {
              ecrire(CLE_INVITATION, "ferme");
              setFermeIci(true);
            }}
          />
        ) : null}
      </div>
      <p className="text-[15px] leading-snug">{invitation.phrase}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Partager mon lien d'invitation">
        {partageNatif ? (
          <button type="button" className={lien} onClick={() => void navigator.share({ title: "Mobiiz", text: invitation.message }).catch(() => undefined)}>
            <Share2 size={17} aria-hidden="true" /> Partager
          </button>
        ) : null}
        <a className={lien} href={`sms:?&body=${texte}`}>
          <MessageSquare size={17} aria-hidden="true" /> SMS
        </a>
        <a className={lien} href={`https://wa.me/?text=${texte}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={17} aria-hidden="true" /> WhatsApp
        </a>
        <a className={lien} href={`mailto:?subject=${encodeURIComponent("Je t'invite sur Mobiiz")}&body=${texte}`}>
          <Mail size={17} aria-hidden="true" /> E-mail
        </a>
        <button type="button" className={lien} onClick={() => void copier()}>
          {copie ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />} {copie ? "Lien copié" : "Copier le lien"}
        </button>
      </div>
      {fermable ? <p className="text-[13px] text-muted">Tu retrouves ton lien dans Profil › Inviter des artisans.</p> : <p className="text-[14px] break-all text-muted">{invitation.lien}</p>}
    </section>
  );
}

/** Les données de la communauté (liste d'attente, invitation), chargées une fois par écran. */
export function useCommunaute() {
  const charger = useCallback((s: AbortSignal) => api<Communaute>("/v1/communaute", { signal: s }).catch(() => null), []);
  return useResource(charger);
}

/**
 * L'IA est-elle ouverte à ce compte (devis, photo, voix) ? Oui tant qu'on ne sait pas (les couvreurs ne voient rien bouger) ;
 * une panne vaut « ouverte » : le serveur refuse de toute façon, avec « Ton métier arrive bientôt ». Greg, 11 décembre 2026.
 */
export function useIaOuverte(): boolean {
  return useCommunaute().data?.iaOuverte !== false;
}

/** La carte « Bientôt » à la place des entrées devis, photo et voix, pour un métier pas encore ouvert. */
export function CarteIaBientot() {
  return (
    <div role="note" aria-label="Devis, photo ou voix : bientôt" className="flex items-start gap-3 rounded-2xl border border-dashed border-line bg-surface p-4">
      <Sparkles size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-muted" />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 text-[16px] font-extrabold text-ink">
          Devis, photo ou voix
          <span className="rounded-full bg-ink px-2 py-0.5 text-[12px] font-extrabold text-ground">Bientôt</span>
        </p>
        <p className="text-[14px] leading-snug text-muted">{PHRASE_IA_METIER_BIENTOT}</p>
      </div>
    </div>
  );
}

/**
 * L'INVITATION EN UNE LIGNE, sur téléphone (Greg, 11 décembre 2026 : l'accueil trop chargé ; avant, l'encart avec ses
 * cinq boutons). Elle mène à Profil › « Inviter des artisans », où sont le lien et les boutons de partage.
 */
export function LigneInviter() {
  return (
    <Link href="/compte/inviter" className="pressable flex min-h-12 items-center gap-3 rounded-2xl px-1 text-[15px] font-semibold text-muted">
      <UserPlus size={18} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1">Invite d&apos;autres artisans</span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
    </Link>
  );
}

/**
 * UN MÉTIER PAS ENCORE OUVERT (Greg, 11 décembre 2026 : au lancement, seule la couverture). Une vraie carte, jamais un écran
 * vide : la phrase de Greg, puis l'état de la liste d'attente de son métier (inscrit d'office à l'inscription), et ce qui
 * marche déjà pour lui juste en dessous (son site, le groupé s'il le concerne).
 */
export function CarteMetierBientot({ communaute, surChange }: { communaute: Communaute | null; surChange: (c: Communaute) => void }) {
  const [pending, setPending] = useState(false);
  const inscrit = communaute?.attente.inscrit === true;
  async function inscrire() {
    setPending(true);
    try {
      surChange(await api<Communaute>("/v1/communaute/liste-attente", { method: "POST", body: { consentement: true } }));
    } catch {
      /* la carte reste telle quelle ; l'artisan peut réessayer */
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-labelledby="t-metier-bientot" className="accueil-apparait flex flex-col gap-3 rounded-[22px] bg-[#111111] p-5 text-[#FBF8F3]">
      <span className="grid size-11 place-items-center rounded-2xl bg-[#FED206] text-[#111111]" aria-hidden="true">
        <Hourglass size={22} strokeWidth={2.2} />
      </span>
      <h2 id="t-metier-bientot" className="text-[19px] leading-snug font-extrabold text-balance">
        {PHRASE_METIER_FERME}
      </h2>
      {communaute ? (
        inscrit ? (
          <p className="flex items-center gap-2 text-[15px] font-semibold text-[#FBF8F3]/80" data-testid="liste-attente-metier">
            <Check size={16} strokeWidth={3} className="shrink-0 text-[#FED206]" aria-hidden="true" />
            {communaute.attente.phrase}
          </p>
        ) : (
          <button type="button" onClick={() => void inscrire()} disabled={pending} className="pressable min-h-12 self-start rounded-full bg-[#FED206] px-5 text-[15px] font-extrabold text-[#111111] disabled:opacity-60">
            Préviens-moi
          </button>
        )
      ) : null}
    </section>
  );
}
