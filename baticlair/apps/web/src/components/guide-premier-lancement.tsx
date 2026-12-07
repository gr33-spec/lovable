"use client";

import { ArrowRight, Briefcase, FileText, HardHat, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** Le menu (« Revoir le guide ») rouvre le guide par cet événement, sans rien changer au compte. */
export const EVENEMENT_REVOIR_GUIDE = "mobiiz:revoir-guide";
export const revoirLeGuide = () => window.dispatchEvent(new Event(EVENEMENT_REVOIR_GUIDE));
/** Le guide fermé sur ce navigateur (en plus de la note du compte, qui fait foi sur les autres appareils). */
const cleGuideVu = (userId: string) => `mobiiz.guideVu.${userId}`;
const dejaVuIci = (userId: string) => {
  try {
    return localStorage.getItem(cleGuideVu(userId)) === "1";
  } catch {
    return false;
  }
};

/**
 * LE PETIT TOUR (Greg, 7 décembre 2026) : trois vignettes courtes qu'on fait glisser, une phrase chacune ; Missions
 * seulement quand le serveur les a ouvertes. RÈGLE CHANGÉE : avant, « Compare tes négoces », « Achète en collectif »,
 * « Crée ton site », un écran à la fois avec « Suivant » puis « Accéder à Mobiiz ».
 */
type Vignette = { titre: string; texte: string; dessin: "quantitatif" | "groupes" | "site" | "missions" };
const vignettesDuTour = (missions: boolean): Vignette[] => [
  { titre: "Ton quantitatif", texte: "Dépose un devis, une photo ou décris ton chantier : Mobiiz fait ta liste de matériaux.", dessin: "quantitatif" },
  { titre: "Achats groupés", texte: "Achète avec les artisans de ton département : plus on est, moins on paie.", dessin: "groupes" },
  { titre: "Ton site", texte: "La page de ton entreprise, prête en quelques minutes, à partager à tes clients.", dessin: "site" },
  ...(missions ? [{ titre: "Missions", texte: "Trouve du renfort, ou propose tes disponibilités à d'autres entreprises.", dessin: "missions" as const }] : []),
];

/**
 * LE PETIT TOUR DE LA PREMIÈRE CONNEXION (Greg, 24 octobre puis 7 décembre 2026) : à la toute première connexion, trois
 * vignettes qu'on fait glisser ; « On fait un essai ? » (ouvre le quantitatif) et « Passer » dès la première. RÈGLE
 * CHANGÉE (7 décembre 2026) : il s'ouvre aussi après l'inscription `/commencer`, avant le premier essai (avant : jamais). Vu ou
 * passé, il est noté sur le compte (`POST /v1/me/guide/vu`) et ne revient plus d'office ; « Revoir le guide », dans le
 * menu, le rouvre. Rien d'autre ne s'ouvre par-dessus tant qu'il est là.
 * Il ne s'ouvre jamais tout seul dans « Mon site » : l'éditeur y prend tout l'écran (une vraie fenêtre), le guide
 * resterait caché dessous et figerait l'éditeur ; il attendra l'écran suivant.
 */
export function GuidePremierLancement() {
  const { me, features } = useSession();
  const userId = me.user.id;
  const [ouvert, setOuvert] = useState(false);
  const [etape, setEtape] = useState(0);
  const pathname = usePathname();
  const dansMonSite = pathname.startsWith("/mon-site") || pathname.startsWith("/compte/ma-page");

  useEffect(() => {
    if (dansMonSite) return;
    const controle = new AbortController();
    // Fermé sur ce navigateur juste avant un rechargement : la note du serveur n'est peut-être pas encore arrivée ; on
    // la renvoie, et le guide ne se rouvre pas.
    if (dejaVuIci(userId)) void api("/v1/me/guide/vu", { method: "POST" }).catch(() => undefined);
    else
      api<{ aMontrer: boolean }>("/v1/me/guide", { signal: controle.signal })
        .then((r) => {
          if (r.aMontrer && !dejaVuIci(userId)) setOuvert(true);
        })
        .catch(() => undefined);
    const revoir = () => {
      setEtape(0);
      setOuvert(true);
    };
    window.addEventListener(EVENEMENT_REVOIR_GUIDE, revoir);
    return () => {
      controle.abort();
      window.removeEventListener(EVENEMENT_REVOIR_GUIDE, revoir);
    };
  }, [userId, dansMonSite]);

  const fermer = useCallback(() => {
    setOuvert(false);
    try {
      localStorage.setItem(cleGuideVu(userId), "1");
    } catch {
      // Sans stockage local, le serveur suffit.
    }
    void api("/v1/me/guide/vu", { method: "POST" }).catch(() => undefined);
  }, [userId]);

  if (!ouvert) return null;
  return <Fenetre etape={etape} setEtape={setEtape} fermer={fermer} missions={features.missions === true} />;
}

function Fenetre({ etape, setEtape, fermer, missions }: { etape: number; setEtape: (n: number) => void; fermer: () => void; missions: boolean }) {
  const VIGNETTES = vignettesDuTour(missions);
  const cadre = useRef<HTMLDivElement>(null);
  const piste = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Une vraie fenêtre : la page derrière est figée et inerte.
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const derriere = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== cadre.current && !el.inert);
    for (const el of derriere) {
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
    }
    cadre.current?.focus();
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
    };
    window.addEventListener("keydown", touche);
    return () => {
      document.body.style.overflow = avant;
      for (const el of derriere) {
        el.inert = false;
        el.removeAttribute("aria-hidden");
      }
      window.removeEventListener("keydown", touche);
    };
  }, [fermer]);

  // On fait glisser (défilement accroché, natif) ; les points et les flèches du clavier y mènent aussi.
  const aller = (n: number) => {
    const p = piste.current;
    const i = Math.max(0, Math.min(VIGNETTES.length - 1, n));
    setEtape(i);
    if (!p) return;
    const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    p.scrollTo({ left: i * p.clientWidth, behavior: doux ? "smooth" : "auto" });
  };
  const suivre = () => {
    const p = piste.current;
    if (!p || !p.clientWidth) return;
    const i = Math.round(p.scrollLeft / p.clientWidth);
    if (i !== etape) setEtape(i);
  };

  return createPortal(
    <div ref={cadre} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Petit tour" className="fixed top-0 left-0 z-50 flex h-[100dvh] w-full justify-center overflow-y-auto overscroll-contain bg-ground px-4 py-4 outline-none sm:items-center sm:py-8">
      <section aria-roledescription="carrousel" aria-label="Petit tour de Mobiiz" className="flex min-h-[calc(100dvh-2rem)] w-full max-w-md flex-col gap-5 rounded-[20px] bg-surface p-5 text-ink shadow-card sm:min-h-0 sm:p-6 lg:min-h-[460px] lg:max-w-[600px] lg:rounded-[28px] lg:p-10">
        <div
          ref={piste}
          onScroll={suivre}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") aller(etape + 1);
            if (e.key === "ArrowLeft") aller(etape - 1);
          }}
          tabIndex={0}
          aria-label="Vignettes : fais glisser"
          className="-mx-1 flex flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {VIGNETTES.map((v, i) => (
            <div key={v.titre} role="group" aria-roledescription="vignette" aria-label={`${i + 1} sur ${VIGNETTES.length}`} aria-hidden={i !== etape} className="flex w-full shrink-0 snap-center flex-col justify-center gap-6 px-1 sm:justify-start sm:gap-5">
              <Dessin sorte={v.dessin} />
              <div className="flex flex-col gap-2">
                <h2 className="text-[28px] leading-[1.08] font-extrabold tracking-[-0.03em] lg:text-[36px]">{v.titre}</h2>
                <p className="text-[17px] leading-relaxed text-muted lg:max-w-[42ch] lg:text-[18px]">{v.texte}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-auto flex flex-col gap-4">
          <div role="tablist" aria-label="Vignettes du tour" className="flex justify-center gap-1">
            {VIGNETTES.map((v, i) => (
              <button key={v.titre} type="button" role="tab" aria-selected={i === etape} aria-label={`${v.titre} (${i + 1} sur ${VIGNETTES.length})`} onClick={() => aller(i)} className="grid size-8 place-items-center">
                <span aria-hidden="true" className={`h-2.5 rounded-full transition-[width] motion-reduce:transition-none ${i === etape ? "w-6 bg-ink" : "w-2.5 bg-line"}`} />
              </button>
            ))}
          </div>
          {/* Greg, 7 décembre 2026 : « On fait un essai ? » et « Passer », visibles dès la première vignette. */}
          <Link href="/chantiers/nouveau" onClick={fermer} className="pressable inline-flex min-h-13 w-full items-center justify-center rounded-full bg-accent px-6 text-[16px] font-extrabold text-on-accent active:bg-accent-hover">
            On fait un essai ?
          </Link>
          <button type="button" onClick={fermer} className="pressable inline-flex min-h-12 w-full items-center justify-center rounded-full border border-line px-6 text-[16px] font-semibold">
            Passer
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}

/** Une illustration simple, dans le style de l'appli (jaune, surfaces, traits), sans image ni texte inventé. */
function Dessin({ sorte }: { sorte: Vignette["dessin"] }) {
  const ligne = (w: string, point = "bg-ok") => (
    <span className="flex items-center gap-2">
      <span className={`size-2 shrink-0 rounded-full ${point}`} />
      <span className={`h-2 rounded-full bg-line ${w}`} />
    </span>
  );
  return (
    <div aria-hidden="true" className="grid h-60 place-items-center rounded-[20px] bg-ground sm:h-48 lg:h-52">
      {sorte === "quantitatif" ? (
        <div className="flex items-center gap-3">
          <span className="grid size-20 place-items-center rounded-2xl bg-surface shadow-card">
            <FileText size={34} className="text-muted" />
          </span>
          <ArrowRight size={24} className="text-muted" />
          <span className="flex w-28 flex-col gap-2.5 rounded-2xl bg-surface p-3 shadow-card">
            {ligne("w-16")}
            {ligne("w-12")}
            {ligne("w-14", "bg-accent")}
            {ligne("w-10")}
          </span>
        </div>
      ) : sorte === "groupes" ? (
        <div className="flex items-center gap-3">
          <span className="flex -space-x-3">
            {[0, 1, 2].map((k) => (
              <span key={k} className="grid size-12 place-items-center rounded-full border-2 border-ground bg-surface shadow-card">
                <HardHat size={22} className="text-muted" />
              </span>
            ))}
          </span>
          <ArrowRight size={24} className="text-muted" />
          <span className="grid size-20 place-items-center rounded-2xl bg-accent text-on-accent shadow-card">
            <Users size={34} />
          </span>
        </div>
      ) : sorte === "site" ? (
        <span className="flex h-36 w-24 flex-col overflow-hidden rounded-[18px] border-4 border-ink bg-surface shadow-card lg:h-40 lg:w-28">
          <span className="h-4 bg-ink" />
          <span className="flex flex-1 flex-col gap-1.5 p-2">
            <span className="h-10 rounded-md bg-line" />
            <span className="h-1.5 w-12 rounded-full bg-line" />
            <span className="h-1.5 w-9 rounded-full bg-line" />
            <span className="mt-auto h-4 rounded-full bg-accent" />
          </span>
        </span>
      ) : (
        <span className="grid size-20 place-items-center rounded-2xl bg-accent text-on-accent shadow-card">
          <Briefcase size={34} />
        </span>
      )}
    </div>
  );
}
