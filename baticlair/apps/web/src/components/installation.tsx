"use client";

import { ArrowDown, ArrowUp, BellRing, BookOpen, Check, ChevronLeft, ChevronRight, Copy, Ellipsis, ExternalLink, Share, Smartphone, SquarePlus, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import {
  appareil as lireAppareil,
  appareilAProposer,
  cacherLaCarte,
  carteVisible,
  ciblePartager,
  direNonMerci,
  direPlusTard,
  ecouterLInstallation,
  estInstallee,
  feuilleEnAttente,
  lienVersLeNavigateur,
  notificationsPossiblesUneFoisInstallee,
  ouvrirLaFenetreDInstallation,
  peutDemanderNotifications,
  estIphoneNavigateur,
  proposerInstallation,
  type Appareil,
  type CiblePartager,
} from "@/lib/installation";
import { askPush, ensurePush, pushSupport } from "@/lib/push";

/**
 * INSTALLER MOBIIZ ET ÊTRE PRÉVENU (Greg, 9 décembre 2026 ; « le plus direct possible », 27 décembre 2026). « Installer » :
 * - Android (Chrome, Edge, Samsung Internet) : la vraie fenêtre d'installation du téléphone, tout de suite ; si le
 *   navigateur ne la donne pas, les deux étapes du menu ⋮ ;
 * - iPhone, Safari : un guide en 2 étapes par-dessus l'écran, une flèche animée vers Partager (placée d'après la version
 *   de Safari), une mini-capture par étape ; il se ferme d'un toucher ;
 * - iPhone, un autre navigateur : « Ouvre Mobiiz dans Safari pour l'installer » et « Copier le lien » ;
 * - Facebook ou Instagram : « Ouvre d'abord dans Safari » (iPhone), le lien vers Chrome (Android).
 * Jamais un mot sur les magasins d'applications.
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
function Etape({ n, children, dansUneLigne = false }: { n: number; children: React.ReactNode; dansUneLigne?: boolean }) {
  // `dansUneLigne` : l'étape est déjà dans un élément de liste (le guide de Safari, avec sa mini-capture dessous).
  const Balise = dansUneLigne ? "div" : "li";
  return (
    <Balise className="flex items-center gap-3 text-[16px] leading-snug">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] font-extrabold text-on-accent">
        {n}
      </span>
      <span className="min-w-0">{children}</span>
    </Balise>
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
  // Greg, 13 décembre 2026 (« sans insistance ») : jamais par-dessus « Préviens ton négoce », qui suit l'envoi ; la feuille
  // attend qu'il soit fermé (« Passer », « Je l'ai déjà prévenu ») avant de s'ouvrir.
  const enAttente = useRef<number | null>(null);
  const ouvrirQuandLibre = useCallback(() => {
    if (enAttente.current) window.clearInterval(enAttente.current);
    const essai = () => {
      if (document.querySelector('[aria-label="Préviens ton négoce"]')) return false;
      if (enAttente.current) window.clearInterval(enAttente.current);
      enAttente.current = null;
      setOuverte(true);
      return true;
    };
    if (!essai()) enAttente.current = window.setInterval(essai, 800);
  }, []);
  useEffect(() => () => {
    if (enAttente.current) window.clearInterval(enAttente.current);
  }, []);
  useEffect(() => {
    if (!feuilleEnAttente()) return;
    const t = window.setTimeout(ouvrirQuandLibre, 400);
    return () => window.clearTimeout(t);
  }, [chemin, ouvrirQuandLibre]);
  useEffect(() => {
    ecouterLInstallation();
    // Android, « Installer » touché (carte, Profil) : la fenêtre du téléphone, directement ; la feuille seulement si le
    // navigateur ne la donne pas (elle montre alors les deux étapes du menu).
    const ouvrir = (e: Event) => {
      const origine = (e as CustomEvent<{ origine?: string }>).detail?.origine;
      if (origine !== "premiere-action" && lireAppareil() === "android") {
        void ouvrirLaFenetreDInstallation().then((r) => {
          if (r !== "indisponible") return;
          setSansFenetre(true);
          ouvrirQuandLibre();
        });
        return;
      }
      ouvrirQuandLibre();
    };
    window.addEventListener("mobiiz:installer", ouvrir);
    const fermer = () => setOuverte(false);
    window.addEventListener("mobiiz:installee", fermer);
    return () => {
      window.removeEventListener("mobiiz:installer", ouvrir);
      window.removeEventListener("mobiiz:installee", fermer);
    };
  }, [ouvrirQuandLibre]);
  const plusTard = () => {
    direPlusTard();
    setOuverte(false);
  };
  useFermerAuRetour(ouverte, () => setOuverte(false));
  const fermer = () => setOuverte(false);
  if (!ouverte || !a || !appareilAProposer(a)) return null;
  const notifs = notificationsPossiblesUneFoisInstallee();
  const facebook = a === "facebook-android" || a === "facebook-iphone";
  const iphone = estIphoneNavigateur(a) || a === "facebook-iphone";
  const androidEtapes = a === "android" && sansFenetre;
  // iPhone, autre que Safari (Chrome, Firefox, Edge…) : seul Safari installe sans détour ; on y envoie, lien copié.
  const autreNavigateur = a === "iphone-chrome" || a === "iphone-firefox" || a === "iphone-autre";
  const titre = a === "facebook-iphone" ? "Ouvre d'abord dans Safari" : facebook ? "Ouvre Mobiiz dans ton navigateur" : autreNavigateur ? "Ouvre Mobiiz dans Safari pour l'installer" : TITRE;
  // Fermer le guide vaut « Plus tard » : la feuille automatique ne revient pas tout de suite.
  if (a === "iphone-safari") return <GuideSafari onFermer={plusTard} />;
  async function installer() {
    const r = await ouvrirLaFenetreDInstallation();
    if (r === "indisponible") setSansFenetre(true);
    else fermer();
  }
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[70] flex h-[100dvh] w-full items-end justify-center bg-black/55" onClick={plusTard}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titre}
        data-appareil={a}
        onClick={(e) => e.stopPropagation()}
        className={`feuille-monte flex w-full max-w-lg flex-col gap-4 rounded-t-[28px] bg-ground p-5 text-ink pb-[calc(20px+env(safe-area-inset-bottom))]`}
      >
        <div className="flex items-start gap-3">
          <img src="/icon-192.png" alt="" width={56} height={56} className="size-14 shrink-0 rounded-[14px] shadow-[0_4px_14px_rgba(0,0,0,0.18)]" />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="font-display text-[21px] leading-tight font-extrabold tracking-[-0.01em]">{titre}</h2>
            <p className="text-[15px] leading-snug text-muted">{facebook ? "Ici, Mobiiz ne peut pas s'installer." : autreNavigateur ? "Sur iPhone, c'est Safari qui met Mobiiz sur l'écran d'accueil." : TEXTE(notifs)}</p>
          </div>
        </div>
        {autreNavigateur ? <CopierLeLien /> : null}
        {a === "facebook-iphone" ? (
          <ol className="flex flex-col gap-3">
            <Etape n={1}>
              Touche <Ellipsis size={18} aria-label="les trois points" className="-mt-1 inline" /> <strong>en haut à droite</strong>
            </Etape>
            <Etape n={2}>
              Choisis <strong>Ouvrir dans le navigateur externe</strong> (ou <strong>Ouvrir dans Safari</strong>)
              <span className="block text-[14px] text-muted">Ensuite, dans Safari : Partager, puis Sur l&apos;écran d&apos;accueil.</span>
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

/** iPhone hors Safari : le lien de Mobiiz, à coller dans Safari. */
function CopierLeLien() {
  const [copie, setCopie] = useState(false);
  const [lien, setLien] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLien(window.location.origin);
  }, []);
  async function copier() {
    try {
      await navigator.clipboard.writeText(lien);
      setCopie(true);
    } catch {
      // Presse-papiers refusé : le lien reste écrit, il se sélectionne au doigt.
      setCopie(false);
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-[16px] font-bold break-all select-all" data-testid="lien-a-copier">
        {lien.replace(/^https?:\/\//, "")}
      </p>
      <button type="button" onClick={() => void copier()} className="pressable flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-[17px] font-extrabold text-on-accent">
        {copie ? <Check size={20} aria-hidden="true" /> : <Copy size={20} aria-hidden="true" />} {copie ? "Lien copié" : "Copier le lien"}
      </button>
      <p role="status" className="min-h-5 text-center text-[14.5px] text-muted">
        {copie ? "Ouvre Safari, colle le lien, puis touche « Installer »." : ""}
      </p>
    </div>
  );
}

/**
 * LE GUIDE DE SAFARI (Greg, 27 décembre 2026). Apple ne laisse pas un site ouvrir la fenêtre d'installation : deux étapes,
 * par-dessus l'écran, avec une mini-capture chacune et une flèche animée vers le bouton Partager de Safari. RÈGLE
 * CHANGÉE : avant (11 décembre 2026), plus aucune flèche, parce qu'elle était posée pour tous les navigateurs et tombait
 * à côté dans Chrome ; elle ne vaut maintenant que pour Safari, placée d'après sa version. Un toucher n'importe où ferme.
 */
function GuideSafari({ onFermer }: { onFermer: () => void }) {
  const [cible, setCible] = useState<CiblePartager>("bas-centre");
  useEffect(() => {
    const lire = () => setCible(ciblePartager());
    lire();
    window.addEventListener("resize", lire);
    return () => window.removeEventListener("resize", lire);
  }, []);
  const enHaut = cible === "haut-droite";
  const points = cible === "bas-droite";
  const Fleche = enHaut ? ArrowUp : ArrowDown;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={TITRE}
      data-appareil="iphone-safari"
      data-cible={cible}
      onClick={onFermer}
      className={`voile-fondu fixed top-0 left-0 z-[70] flex h-[100dvh] w-full flex-col items-center bg-black/70 px-4 ${enHaut ? "justify-start pt-24" : "justify-end pb-[calc(92px+env(safe-area-inset-bottom))]"}`}
    >
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-[24px] bg-ground p-4 text-ink shadow-[0_18px_50px_rgba(0,0,0,0.45)]">
        <div className="flex items-center gap-3">
          <img src="/icon-192.png" alt="" width={40} height={40} className="size-10 shrink-0 rounded-[10px]" />
          <h2 className="min-w-0 flex-1 font-display text-[19px] leading-tight font-extrabold tracking-[-0.01em]">{TITRE}</h2>
          <button type="button" aria-label="Fermer" className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <ol className="flex flex-col gap-3">
          <li className="flex flex-col gap-2">
            <Etape n={1} dansUneLigne>
              {points ? (
                <>
                  Touche <strong className="whitespace-nowrap">« ··· »</strong> en bas à droite, puis <strong>Partager</strong>
                </>
              ) : (
                <>
                  Touche <Share size={18} aria-hidden="true" className="-mt-1 inline" /> <strong>Partager</strong>, {enHaut ? "en haut à droite" : "en bas de l'écran"}
                </>
              )}
            </Etape>
            {/* Mini-capture : la barre de Safari, le bon bouton entouré. */}
            <div aria-hidden="true" data-testid="capture-etape-1" className="ml-11 flex h-11 items-center justify-between rounded-xl border border-line bg-surface px-3 text-muted">
              <ChevronLeft size={18} />
              {points ? <span className="h-6 flex-1 mx-2 rounded-full bg-line/70" /> : <ChevronRight size={18} />}
              {points ? null : (
                <span className="flex size-9 items-center justify-center rounded-full bg-accent text-on-accent ring-2 ring-accent/40">
                  <Share size={18} />
                </span>
              )}
              {points ? null : <BookOpen size={18} />}
              {points ? (
                <span className="flex size-9 items-center justify-center rounded-full bg-accent text-on-accent ring-2 ring-accent/40">
                  <Ellipsis size={18} />
                </span>
              ) : (
                <Copy size={18} />
              )}
            </div>
          </li>
          <li className="flex flex-col gap-2">
            <Etape n={2} dansUneLigne>
              Touche <strong>« Sur l&apos;écran d&apos;accueil »</strong>, puis <strong>« Ajouter »</strong>
            </Etape>
            {/* Mini-capture : la ligne du menu de partage, puis « Ajouter » en haut à droite. */}
            <div aria-hidden="true" data-testid="capture-etape-2" className="ml-11 flex flex-col gap-1.5">
              <div className="flex h-11 items-center justify-between rounded-xl border-2 border-accent bg-surface px-3 text-[15px] font-semibold">
                Sur l&apos;écran d&apos;accueil <SquarePlus size={19} />
              </div>
              <div className="flex h-9 items-center justify-between rounded-xl border border-line bg-surface px-3 text-[14px] text-muted">
                Annuler <span className="rounded-full bg-accent px-3 py-0.5 font-extrabold text-on-accent">Ajouter</span>
              </div>
            </div>
          </li>
        </ol>
        <button type="button" className="min-h-11 self-center text-[15px] font-bold text-muted">
          J&apos;ai compris
        </button>
      </div>
      {/* La flèche : vers le bouton de Safari, hors de la page (au bord de l'écran). */}
      <span
        aria-hidden="true"
        data-testid="fleche-partager"
        className={`fleche-guide pointer-events-none fixed flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-[0_8px_24px_rgba(0,0,0,0.4)] motion-safe:animate-bounce ${
          enHaut ? "top-3 right-4" : points ? "right-4 bottom-[calc(14px+env(safe-area-inset-bottom))]" : "bottom-[calc(14px+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2"
        }`}
      >
        <Fleche size={30} strokeWidth={3} />
      </span>
    </div>
  );
}

/**
 * Sur l'accueil : discrète, jamais sur ordinateur ni une fois Mobiiz installé. La croix la cache 30 jours, pas pour
 * toujours (Greg, 27 décembre 2026 ; avant : un « Plus tard » de 7 jours, et plus jamais après trois).
 */
export function CarteInstallation() {
  const a = useAppareil();
  const [masquee, setMasquee] = useState(true);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMasquee(!carteVisible());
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
        aria-label="Masquer pour 30 jours"
        onClick={() => {
          cacherLaCarte();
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
      // Ni pendant un quantitatif (24 décembre 2026, appli installée : elle couvrait la conversation dès le premier message).
      if (document.querySelector('[role="dialog"]') || window.location.pathname.startsWith("/chantiers")) return;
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

/**
 * Profil › Notifications : « Sur ce téléphone » (installer, recevoir les notifications), dit selon l'appareil ; sur
 * ordinateur, la carte s'appelle « Sur cet ordinateur » (recette « nouvel artisan », 25 décembre 2026 ; avant : « Sur ce
 * téléphone » partout).
 */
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
  const titre = a === "ordinateur" ? "Sur cet ordinateur" : "Sur ce téléphone";
  const ligne = (texte: string, ok = false) => (
    <p className="flex items-start gap-2 text-[15px] leading-snug">
      {ok ? <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-ok" /> : null}
      <span>{texte}</span>
    </p>
  );
  return (
    <section aria-label={titre} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
      <h2 className="text-[17px] font-extrabold">{titre}</h2>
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
