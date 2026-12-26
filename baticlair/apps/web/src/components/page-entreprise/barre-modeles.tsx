"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { gesteDuSite } from "./navigation";

/**
 * LA BARRE DES MODÈLES SUR TÉLÉPHONE (maquette de Greg, 8 décembre 2026). Avant : une barre grise, qui se confondait avec
 * celle du navigateur, et « OK ». Maintenant, la même barre dans la rubrique « Modèles » de Mon site et dans l'étape 1 du
 * parcours en 9 étapes :
 * - noir Mobiiz, coins arrondis en haut, collée en bas (au-dessus de la barre de Safari, zone du geste comprise) ;
 * - « Modèles » et « 3 sur 10 » en petit, à gauche du bouton (barre presque deux fois moins haute, 8 décembre 2026) ;
 * - les 10 modèles en pastilles qui défilent au doigt ; le choisi en crème avec un point jaune, les autres en gris foncé ;
 *   le choisi se centre tout seul ; une pastille arrêtée au centre après un glissement devient le modèle choisi ;
 * - les flèches « Modèle précédent / suivant » de chaque côté de « 3 sur 10 » (Greg, 24 décembre 2026 : posées sur
 *   l'aperçu, elles recouvraient le texte du site sur iPhone) ; grisées au premier et au dernier modèle ;
 * - un grand bouton jaune « Choisir ce modèle ».
 * Aucun mouvement sous « réduire les animations » (le centrage se fait sans glisser).
 */
export function BarreModeles({
  modeles,
  index,
  onChoisir,
  onAction,
  action = "Choisir ce modèle",
  nomGroupe,
  testId,
  haut,
  hautVisible = false,
  bas,
  onHauteur,
  className = "",
  id,
  role,
  ariaLabel = "Modèles",
}: {
  modeles: readonly { id: string; nom: string }[];
  index: number;
  onChoisir: (i: number) => void;
  onAction: () => void;
  action?: string;
  /** Le nom du groupe de choix, lu par les lecteurs d'écran (« Modèle du site », « Modèles »). */
  nomGroupe: string;
  testId?: string;
  /** Sous le titre : l'état de l'enregistrement (lu par les lecteurs d'écran ; affiché seulement si `hautVisible`). */
  haut?: React.ReactNode;
  hautVisible?: boolean;
  /** Au-dessus du bouton : un lien secondaire (« Revenir au modèle d'avant »). */
  bas?: React.ReactNode;
  /** La hauteur de la barre, pour que l'aperçu laisse la place en dessous. */
  onHauteur?: (h: number) => void;
  className?: string;
  id?: string;
  role?: string;
  ariaLabel?: string;
}) {
  const barre = useRef<HTMLElement>(null);
  const piste = useRef<HTMLDivElement>(null);
  const attente = useRef<ReturnType<typeof setTimeout> | null>(null);
  const auto = useRef(false);
  const finAuto = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Le centrage automatique n'est jamais pris pour un glissement du doigt (25 décembre 2026) : une seule échéance, repoussée
  // tant que ça défile. Avant, la fin d'un premier centrage libérait le suivant, et des choix rapprochés revenaient en arrière.
  const centrageEnCours = (ms: number) => {
    auto.current = true;
    if (finAuto.current !== null) clearTimeout(finAuto.current);
    finAuto.current = setTimeout(() => { auto.current = false; }, ms);
  };
  const total = modeles.length;

  // Le choisi se centre tout seul (sans glisser sous « réduire les animations », ni au premier affichage) ; et encore quand
  // la barre change de taille (ouverture de la fenêtre, rotation du téléphone).
  const indexRef = useRef(index);
  const centrer = (doux: boolean) => {
    const p = piste.current;
    const b = p?.querySelectorAll<HTMLElement>('[role="radio"]')[indexRef.current];
    if (!p || !b || !p.clientWidth) return;
    if (attente.current !== null) clearTimeout(attente.current);
    centrageEnCours(doux ? 450 : 50);
    p.scrollTo({ left: b.offsetLeft - (p.clientWidth - b.offsetWidth) / 2, behavior: doux ? "smooth" : "instant" });
  };
  const premier = useRef(true);
  useLayoutEffect(() => {
    indexRef.current = index;
    const calme = premier.current || (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    premier.current = false;
    centrer(!calme);
     
  }, [index]);
  useEffect(() => {
    const p = piste.current;
    if (!p || typeof ResizeObserver === "undefined") return;
    const taille = new ResizeObserver(() => centrer(false));
    taille.observe(p);
    return () => taille.disconnect();
     
  }, []);

  useEffect(() => {
    const b = barre.current;
    if (!b || !onHauteur) return;
    const suivre = () => onHauteur(b.getBoundingClientRect().height);
    suivre();
    if (typeof ResizeObserver === "undefined") return;
    const taille = new ResizeObserver(suivre);
    taille.observe(b);
    return () => taille.disconnect();
  }, [onHauteur]);

  useEffect(() => () => {
    if (attente.current !== null) clearTimeout(attente.current);
    if (finAuto.current !== null) clearTimeout(finAuto.current);
  }, []);

  // Après un glissement du doigt : la pastille arrêtée au centre devient le modèle choisi.
  function apresDefilement() {
    if (auto.current) return centrageEnCours(300);
    if (attente.current !== null) clearTimeout(attente.current);
    attente.current = setTimeout(() => {
      const p = piste.current;
      if (!p || auto.current) return;
      const milieu = p.scrollLeft + p.clientWidth / 2;
      let proche = index;
      let ecart = Infinity;
      p.querySelectorAll<HTMLElement>('[role="radio"]').forEach((b, i) => {
        const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - milieu);
        if (d < ecart) {
          ecart = d;
          proche = i;
        }
      });
      if (proche !== index) onChoisir(proche);
    }, 160);
  }

  const fleche = "pressable grid size-11 shrink-0 place-items-center rounded-full bg-white/10 text-white disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FED206]";
  return (
    <section
      ref={barre}
      id={id}
      role={role}
      aria-label={ariaLabel}
      className={`flex flex-col gap-1.5 rounded-t-[20px] bg-[#111111] px-3 pt-2 pb-[max(env(safe-area-inset-bottom),8px)] text-white shadow-[0_-12px_32px_-12px_rgba(0,0,0,0.55)] ${className}`}
    >
      {haut ? <div className={hautVisible ? "px-1 text-[12px] text-white/75" : "sr-only"}>{haut}</div> : null}
      <div
        ref={piste}
        data-testid={testId}
        role="radiogroup"
        aria-label={nomGroupe}
        onScroll={apresDefilement}
        onTouchMove={() => { auto.current = false; }}
        onWheel={() => { auto.current = false; }}
        onKeyDown={(event) => {
          const pas = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 } as Partial<Record<string, number>>)[event.key];
          const suivant = event.key === "Home" ? 0 : event.key === "End" ? total - 1 : pas === undefined ? undefined : Math.max(0, Math.min(total - 1, index + pas));
          if (suivant === undefined) return;
          event.preventDefault();
          onChoisir(suivant);
          event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[suivant]?.focus({ preventScroll: true });
        }}
        // Les pastilles s'effacent doucement aux bords (11 décembre 2026 : « An… » coupé net au bord de l'écran).
        className="-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-[calc(50%-50px)] py-0.5 [mask-image:linear-gradient(90deg,transparent,#000_28px,#000_calc(100%-28px),transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {modeles.map((m, i) => {
          const choisi = i === index;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={choisi}
              tabIndex={choisi ? 0 : -1}
              onClick={() => onChoisir(i)}
              className={`pressable flex min-h-9 shrink-0 snap-center items-center gap-1.5 rounded-full px-4 text-[15px] font-extrabold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FED206] motion-safe:transition-colors motion-safe:duration-200 ${
                choisi ? "bg-[#FBF8F3] text-[#111111]" : "bg-white/10 text-white"
              }`}
            >
              {choisi ? <span aria-hidden="true" className="size-2 rounded-full bg-[#FED206]" /> : null}
              {m.nom}
            </button>
          );
        })}
      </div>
      {bas}
      {/* Greg, 8 décembre 2026 : la barre presque deux fois moins haute, pour voir le site ; « Modèles » et « 7 sur 10 » en
          petit à gauche du bouton, qui reste bien visible. */}
      <div className="flex items-center gap-2.5">
        <div className="flex shrink-0 items-center">
          <button type="button" aria-label="Modèle précédent" disabled={index === 0} onClick={() => onChoisir(index - 1)} className={fleche}>
            <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <div className="min-w-[3.4rem] px-0.5 text-center leading-tight">
            <h2 className="sr-only">Modèles</h2>
            <p aria-live="polite" className="text-[13px] font-bold text-white/85 tabular-nums">
              {index + 1} sur {total}
            </p>
          </div>
          <button type="button" aria-label="Modèle suivant" disabled={index === total - 1} onClick={() => onChoisir(index + 1)} className={fleche}>
            <ChevronRight size={22} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={onAction}
          className="pressable min-h-11 min-w-0 flex-1 rounded-full bg-[#FED206] px-2 text-[clamp(14px,4.2vw,16px)] font-extrabold whitespace-nowrap text-[#111111] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {action}
        </button>
      </div>
    </section>
  );
}

/**
 * Le glissement de l'aperçu du site, vers la gauche ou la droite : modèle suivant ou précédent (un glissement nettement
 * horizontal, au moins 55 px ; un défilement vertical ne change rien). `onPas` est donné à la fin du geste (rien : le geste
 * ne fait rien, la rubrique n'est pas celle des modèles).
 */
export function useGlisserModele() {
  const debut = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      // Un glissement dans le carrousel des chantiers, la visionneuse ou le menu du site leur appartient.
      debut.current = e.touches.length === 1 && t && !gesteDuSite(e.target) ? { x: t.clientX, y: t.clientY } : null;
    },
    onTouchEnd: (e: React.TouchEvent, onPas: ((pas: 1 | -1) => void) | null) => {
      const d = debut.current;
      debut.current = null;
      const f = e.changedTouches[0];
      if (!d || !f || !onPas) return;
      const dx = f.clientX - d.x;
      if (Math.abs(dx) >= 55 && Math.abs(dx) > 1.4 * Math.abs(f.clientY - d.y)) onPas(dx < 0 ? 1 : -1);
    },
  };
}
