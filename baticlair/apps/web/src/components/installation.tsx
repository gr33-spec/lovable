"use client";

import { ArrowDown, ArrowUp, BellRing, Check, Ellipsis, ExternalLink, Share, Smartphone, SquarePlus, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import {
  appareil as lireAppareil,
  appareilAProposer,
  direNonMerci,
  direPlusTard,
  ecouterLInstallation,
  estInstallee,
  feuilleEnAttente,
  lienVersLeNavigateur,
  notificationsPossiblesUneFoisInstallee,
  ouvrirLaFenetreDInstallation,
  peutDemanderNotifications,
  peutProposer,
  proposerInstallation,
  type Appareil,
} from "@/lib/installation";
import { askPush, ensurePush, pushSupport } from "@/lib/push";

/**
 * INSTALLER MOBIIZ ET ÊTRE PRÉVENU (Greg, 9 décembre 2026). Une feuille qui monte du bas après la première action utile
 * (une fois), une petite carte sur l'accueil, et un bloc dans Profil › Notifications. Le contenu suit l'appareil : la vraie
 * fenêtre d'installation sur Android, deux étapes et une flèche jaune vers « Partager » sur iPhone (en bas dans Safari, en
 * haut dans Chrome), « Ouvre Mobiiz dans ton navigateur » dans Facebook ou Instagram. Jamais un mot sur les magasins.
 */

const TITRE = "Mobiiz sur ton écran d'accueil";
const TEXTE = (avecNotifications: boolean) => (avecNotifications ? "Un toucher pour ouvrir Mobiiz comme une appli, et être prévenu des groupés." : "Un toucher pour ouvrir Mobiiz comme une appli.");

function useAppareil(): Appareil | null {
  const [a, setA] = useState<Appareil | null>(null);
  useEffect(() => {
    // Lu après le rendu : le serveur ne connaît pas l'appareil.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setA(lireAppareil());
    const installee = () => setA("installe");
    window.addEventListener("mobiiz:installee", installee);
    return () => window.removeEventListener("mobiiz:installee", installee);
  }, []);
  return a;
}

/** Une étape numérotée (c'est une vraie suite : 1, puis 2). */
function Etape({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 text-[16px] leading-snug">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] font-extrabold text-on-accent">
        {n}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/** La flèche jaune qui montre le bouton du navigateur (en bas au milieu, ou en haut à droite). */
function Fleche({ ou, libelle }: { ou: "bas" | "haut-droite"; libelle: string }) {
  const bas = ou === "bas";
  return (
    <div aria-hidden="true" data-testid={`fleche-${ou}`} className={`pointer-events-none fixed z-[71] flex flex-col items-center gap-1 ${bas ? "bottom-[max(6px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2" : "top-[max(6px,env(safe-area-inset-top))] right-3"}`}>
      {bas ? <span className="rounded-full bg-ink px-3 py-1 text-[13px] font-bold text-ground">{libelle}</span> : null}
      <span className={`fleche-guide flex size-12 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_6px_18px_rgba(0,0,0,0.35)] ${bas ? "fleche-guide-bas" : "fleche-guide-haut"}`}>
        {bas ? <ArrowDown size={26} strokeWidth={2.75} /> : <ArrowUp size={26} strokeWidth={2.75} />}
      </span>
      {!bas ? <span className="rounded-full bg-ink px-3 py-1 text-[13px] font-bold text-ground">{libelle}</span> : null}
    </div>
  );
}

/**
 * LA FEUILLE D'INSTALLATION, branchée une fois dans l'appli : elle s'ouvre sur l'évènement « mobiiz:installer » (première
 * action utile, carte de l'accueil, Profil). Sur ordinateur, sur Huawei ou une fois installée : rien.
 */
export function FeuilleInstallation() {
  const a = useAppareil();
  const [ouverte, setOuverte] = useState(false);
  const [sansFenetre, setSansFenetre] = useState(false);
  const chemin = usePathname();
  useEffect(() => {
    if (!feuilleEnAttente()) return;
    const t = window.setTimeout(() => setOuverte(true), 400);
    return () => window.clearTimeout(t);
  }, [chemin]);
  useEffect(() => {
    ecouterLInstallation();
    const ouvrir = () => setOuverte(true);
    window.addEventListener("mobiiz:installer", ouvrir);
    const fermer = () => setOuverte(false);
    window.addEventListener("mobiiz:installee", fermer);
    return () => {
      window.removeEventListener("mobiiz:installer", ouvrir);
      window.removeEventListener("mobiiz:installee", fermer);
    };
  }, []);
  const plusTard = () => {
    direPlusTard();
    setOuverte(false);
  };
  useFermerAuRetour(ouverte, () => setOuverte(false));
  const fermer = () => setOuverte(false);
  if (!ouverte || !a || !appareilAProposer(a)) return null;
  const notifs = notificationsPossiblesUneFoisInstallee();
  const facebook = a === "facebook-android" || a === "facebook-iphone";
  const iphone = a === "iphone-safari" || a === "iphone-chrome" || a === "facebook-iphone";
  const androidEtapes = a === "android" && sansFenetre;
  async function installer() {
    const r = await ouvrirLaFenetreDInstallation();
    if (r === "indisponible") setSansFenetre(true);
    else fermer();
  }
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[70] flex h-[100dvh] w-full items-end justify-center bg-black/55" onClick={plusTard}>
      {a === "iphone-safari" ? <Fleche ou="bas" libelle="Partager est ici" /> : null}
      {a === "iphone-chrome" ? <Fleche ou="haut-droite" libelle="Partager est ici" /> : null}
      {a === "facebook-iphone" ? <Fleche ou="haut-droite" libelle="Touche « … »" /> : null}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={facebook ? "Ouvre Mobiiz dans ton navigateur" : TITRE}
        data-appareil={a}
        onClick={(e) => e.stopPropagation()}
        className={`feuille-monte flex w-full max-w-lg flex-col gap-4 rounded-t-[28px] bg-ground p-5 text-ink ${a === "iphone-safari" ? "pb-[calc(96px+env(safe-area-inset-bottom))]" : "pb-[calc(20px+env(safe-area-inset-bottom))]"}`}
      >
        <div className="flex items-start gap-3">
          <img src="/icon-192.png" alt="" width={56} height={56} className="size-14 shrink-0 rounded-[14px] shadow-[0_4px_14px_rgba(0,0,0,0.18)]" />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="font-display text-[21px] leading-tight font-extrabold tracking-[-0.01em]">{facebook ? "Ouvre Mobiiz dans ton navigateur" : TITRE}</h2>
            <p className="text-[15px] leading-snug text-muted">{facebook ? "Ici, Mobiiz ne peut pas s'installer." : TEXTE(notifs)}</p>
          </div>
        </div>
        {a === "iphone-safari" ? (
          <ol className="flex flex-col gap-3">
            <Etape n={1}>
              Touche <Share size={18} aria-label="Partager" className="-mt-1 inline text-ink" /> <strong>Partager</strong>
            </Etape>
            <Etape n={2}>
              Choisis <SquarePlus size={18} aria-hidden="true" className="-mt-1 inline" /> <strong>Sur l&apos;écran d&apos;accueil</strong>
            </Etape>
          </ol>
        ) : null}
        {a === "iphone-chrome" ? (
          <ol className="flex flex-col gap-3">
            <Etape n={1}>
              Touche <Share size={18} aria-label="Partager" className="-mt-1 inline text-ink" /> <strong>Partager en haut</strong>
            </Etape>
            <Etape n={2}>
              Choisis <SquarePlus size={18} aria-hidden="true" className="-mt-1 inline" /> <strong>Sur l&apos;écran d&apos;accueil</strong>
            </Etape>
          </ol>
        ) : null}
        {a === "facebook-iphone" ? (
          <ol className="flex flex-col gap-3">
            <Etape n={1}>
              Touche <Ellipsis size={18} aria-label="les trois points" className="-mt-1 inline" /> <strong>en haut à droite</strong>
            </Etape>
            <Etape n={2}>
              Choisis <strong>Ouvrir dans le navigateur</strong>
            </Etape>
          </ol>
        ) : null}
        {androidEtapes ? (
          <ol className="flex flex-col gap-3">
            <Etape n={1}>
              Touche <strong>⋮</strong> en haut à droite
            </Etape>
            <Etape n={2}>
              Choisis <strong>Installer l&apos;application</strong> (ou <strong>Ajouter à l&apos;écran d&apos;accueil</strong>)
            </Etape>
          </ol>
        ) : null}
        {a === "android" && !sansFenetre ? (
          <button type="button" onClick={() => void installer()} className="pressable flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-[17px] font-extrabold text-on-accent">
            <Smartphone size={20} aria-hidden="true" /> Installer Mobiiz
          </button>
        ) : null}
        {a === "facebook-android" ? (
          <a href={lienVersLeNavigateur()} className="pressable flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-[17px] font-extrabold text-on-accent">
            <ExternalLink size={20} aria-hidden="true" /> Ouvrir dans le navigateur
          </a>
        ) : null}
        {iphone || androidEtapes ? (
          <button type="button" onClick={fermer} className="pressable flex min-h-13 items-center justify-center rounded-2xl border border-line bg-surface px-5 text-[17px] font-extrabold text-ink">
            J&apos;ai compris
          </button>
        ) : null}
        {!iphone && !androidEtapes ? (
          <button type="button" onClick={plusTard} className="min-h-11 self-center text-[15px] font-bold text-muted">
            Plus tard
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Sur l'accueil, sous « Mon activité » : discrète, fermable (✕ = « Plus tard »), jamais sur ordinateur ni installée. */
export function CarteInstallation() {
  const a = useAppareil();
  const [masquee, setMasquee] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMasquee(!peutProposer());
  }, []);
  if (!a || !appareilAProposer(a) || masquee) return null;
  const facebook = a === "facebook-android" || a === "facebook-iphone";
  return (
    <section aria-label="Installer Mobiiz" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 pr-2">
      <img src="/icon-192.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-[10px]" />
      <p className="min-w-0 flex-1 text-[15px] leading-snug font-semibold">{facebook ? "Ouvre Mobiiz dans ton navigateur pour l'installer" : "Mets Mobiiz sur ton écran d'accueil"}</p>
      <button type="button" onClick={() => proposerInstallation("carte")} className="pressable min-h-11 shrink-0 rounded-full bg-ink px-4 text-[14px] font-extrabold text-ground">
        Installer
      </button>
      <button
        type="button"
        aria-label="Plus tard"
        onClick={() => {
          direPlusTard();
          setMasquee(true);
        }}
        className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </section>
  );
}

/**
 * Ouverte depuis l'écran d'accueil (installée), une seule question : « Être prévenu des groupés de ton département ? ».
 * « Oui » ouvre la vraie demande du téléphone ; « Non merci » est redemandé au plus une fois, 30 jours après. Un téléphone
 * qui a déjà dit oui garde son abonnement à jour, sans rien demander.
 */
export function QuestionNotifications() {
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => {
    if (pushSupport() !== "ok") return;
    if (Notification.permission === "granted") {
      void ensurePush();
      return;
    }
    if (!estInstallee() || Notification.permission !== "default" || !peutDemanderNotifications()) return;
    // Jamais par-dessus une autre fenêtre (le guide de bienvenue, une feuille) : elle attend qu'elles soient fermées.
    const t = window.setInterval(() => {
      if (document.querySelector('[role="dialog"]')) return;
      window.clearInterval(t);
      setOuverte(true);
    }, 800);
    return () => window.clearInterval(t);
  }, []);
  if (!ouverte) return null;
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[70] flex h-[100dvh] w-full items-end justify-center bg-black/55">
      <div role="dialog" aria-modal="true" aria-label="Être prévenu des groupés" className="feuille-monte flex w-full max-w-lg flex-col gap-4 rounded-t-[28px] bg-ground p-5 pb-[calc(20px+env(safe-area-inset-bottom))] text-ink">
        <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-accent text-on-accent">
          <BellRing size={26} />
        </span>
        <h2 className="font-display text-[21px] leading-tight font-extrabold tracking-[-0.01em]">Être prévenu des groupés de ton département ?</h2>
        <p className="text-[15px] leading-snug text-muted">Une alerte par jour au plus, jamais la nuit ni le dimanche.</p>
        <button
          type="button"
          onClick={() => {
            setOuverte(false);
            void askPush();
          }}
          className="pressable flex min-h-13 items-center justify-center rounded-2xl bg-accent px-5 text-[17px] font-extrabold text-on-accent"
        >
          Oui, me prévenir
        </button>
        <button
          type="button"
          onClick={() => {
            direNonMerci();
            setOuverte(false);
          }}
          className="min-h-11 self-center text-[15px] font-bold text-muted"
        >
          Non merci
        </button>
      </div>
    </div>
  );
}

/** Profil › Notifications : « Sur ce téléphone » (installer, recevoir les notifications), dit selon l'appareil. */
export function CeTelephone() {
  const a = useAppareil();
  const [permission, setPermission] = useState<NotificationPermission | "impossible" | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPermission(pushSupport() === "ok" ? Notification.permission : "impossible");
  }, []);
  if (!a || permission === null) return null;
  const iosAncien = !notificationsPossiblesUneFoisInstallee();
  const ligne = (texte: string, ok = false) => (
    <p className="flex items-start gap-2 text-[15px] leading-snug">
      {ok ? <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-ok" /> : null}
      <span>{texte}</span>
    </p>
  );
  return (
    <section aria-label="Sur ce téléphone" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-[17px] font-extrabold">Sur ce téléphone</h2>
      {a === "huawei" ? ligne("Sur ce téléphone, tes alertes arrivent dans la cloche et par e-mail.") : null}
      {a === "ordinateur" ? ligne("Sur ordinateur, rien à installer : garde Mobiiz ouvert dans ton navigateur. Tes alertes arrivent dans la cloche et par e-mail.") : null}
      {a === "installe" ? ligne("Mobiiz est installé sur ce téléphone.", true) : null}
      {appareilAProposer(a) ? (
        <>
          <p className="text-[15px] leading-snug text-muted">{TEXTE(!iosAncien)}</p>
          <button type="button" onClick={() => proposerInstallation("profil")} className="pressable flex min-h-12 items-center justify-center gap-2 self-start rounded-full bg-ink px-5 text-[15px] font-extrabold text-ground">
            <Smartphone size={18} aria-hidden="true" /> {a.startsWith("facebook") ? "Ouvrir dans le navigateur" : "Installer Mobiiz"}
          </button>
        </>
      ) : null}
      {a !== "huawei" && a !== "ordinateur" ? (
        permission === "granted" ? (
          ligne("Notifications activées sur ce téléphone.", true)
        ) : permission === "denied" ? (
          ligne("Notifications bloquées : rouvre-les dans les réglages du téléphone, rubrique Mobiiz.")
        ) : permission === "impossible" ? (
          ligne(iosAncien ? "Ce téléphone ne reçoit pas les notifications : tes alertes arrivent dans la cloche et par e-mail." : "Installe Mobiiz pour recevoir les notifications sur ce téléphone.")
        ) : (
          <button
            type="button"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              await askPush();
              setPermission(Notification.permission);
              setPending(false);
            }}
            className="pressable flex min-h-12 items-center justify-center gap-2 self-start rounded-full bg-accent px-5 text-[15px] font-extrabold text-on-accent"
          >
            <BellRing size={18} aria-hidden="true" /> Recevoir les notifications
          </button>
        )
      ) : null}
    </section>
  );
}
