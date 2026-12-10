"use client";

import { useEffect, useRef } from "react";
import type { AvantApresPublic, CadragePhoto, PhotoPublique } from "@baticlair/domain/page-entreprise";
import { Photo } from "./photo";
import "./avant-apres.css";

/**
 * AVANT / APRÈS (Greg, 10 décembre 2026). Les deux photos dans le même cadre 4:3, chacune avec son réglage (position et
 * zoom) ; l'« avant » est découpé à gauche du trait. Le trait se tire au doigt ou à la souris (n'importe où dans le cadre),
 * et au clavier par un vrai curseur (`input type="range"`, flèches, Début, Fin). Le défilement vertical de la page reste
 * libre (`touch-action: pan-y`). À la première apparition, le trait glisse un peu puis revient, une seule fois, jamais sous
 * « réduire les animations ». La position se règle sans rendu React (variable CSS) : rien ne saccade sur un vieux téléphone.
 */

/** Une photo cadrée (position et zoom autour du point choisi) : le même rendu dans l'éditeur et sur le site. */
export function PhotoCadree({ photo, cadrage, alt, sizes, prioritaire = false }: { photo: PhotoPublique; cadrage: CadragePhoto; alt: string; sizes: string; prioritaire?: boolean }) {
  return (
    <span className="pe-aa-calque" style={{ "--aa-x": `${cadrage.x}%`, "--aa-y": `${cadrage.y}%`, "--aa-zoom": String(cadrage.zoom) } as React.CSSProperties}>
      <Photo photo={photo} alt={alt} sizes={sizes} prioritaire={prioritaire} />
    </span>
  );
}

export function Comparateur({
  avantApres: aa,
  titre,
  sizes,
  invitation = false,
  prioritaire = false,
  classe = "",
}: {
  avantApres: AvantApresPublic;
  titre: string;
  sizes: string;
  /** Le petit glissement d'invitation, à la première apparition (la vedette seulement). */
  invitation?: boolean;
  /** Chargées tout de suite (la visionneuse, ouverte d'un toucher) : jamais la photo d'après à la place de celle d'avant. */
  prioritaire?: boolean;
  classe?: string;
}) {
  const cadre = useRef<HTMLDivElement>(null);
  const curseur = useRef<HTMLInputElement>(null);
  const touche = useRef(false);

  const poser = (p: number) => {
    const v = Math.min(100, Math.max(0, Math.round(p)));
    cadre.current?.style.setProperty("--aa-pos", `${v}%`);
    const c = curseur.current;
    if (c) {
      c.value = String(v);
      c.setAttribute("aria-valuetext", `${v} % de la photo d'avant visible`);
    }
  };

  // Le glisser : au doigt ou à la souris, n'importe où dans le cadre ; le trait suit le pointeur.
  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    let actif: number | null = null;
    const depuis = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0) poser(((e.clientX - r.left) / r.width) * 100);
    };
    const bas = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      touche.current = true;
      actif = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
      el.dataset.tire = "";
      depuis(e);
    };
    const bouge = (e: PointerEvent) => {
      if (actif === e.pointerId) depuis(e);
    };
    const haut = (e: PointerEvent) => {
      if (actif !== e.pointerId) return;
      actif = null;
      delete el.dataset.tire;
    };
    el.addEventListener("pointerdown", bas);
    el.addEventListener("pointermove", bouge);
    el.addEventListener("pointerup", haut);
    el.addEventListener("pointercancel", haut);
    return () => {
      el.removeEventListener("pointerdown", bas);
      el.removeEventListener("pointermove", bouge);
      el.removeEventListener("pointerup", haut);
      el.removeEventListener("pointercancel", haut);
    };
  }, []);

  // L'invitation : une fois, quand le cadre est bien à l'écran ; jamais si le visiteur a déjà touché, jamais sous
  // « réduire les animations ».
  useEffect(() => {
    const el = cadre.current;
    if (!invitation || !el || typeof IntersectionObserver === "undefined") return;
    if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let image = 0;
    const vue = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting || e.intersectionRatio < 0.6) return;
        vue.disconnect();
        const debut = performance.now();
        const duree = 1500;
        const pas = (t: number) => {
          if (touche.current) return;
          const k = Math.min(1, (t - debut) / duree);
          // 50 → 62 → 50, en douceur (une demi-sinusoïde adoucie).
          poser(50 + 12 * Math.sin(Math.PI * k) * (1 - 0.15 * k));
          if (k < 1) image = requestAnimationFrame(pas);
          else poser(50);
        };
        image = requestAnimationFrame(pas);
      },
      { threshold: [0, 0.6, 1] },
    );
    const attente = window.setTimeout(() => vue.observe(el), 400);
    return () => {
      window.clearTimeout(attente);
      vue.disconnect();
      cancelAnimationFrame(image);
    };
  }, [invitation]);

  return (
    <div ref={cadre} className={`pe-aa ${classe}`.trim()} style={{ "--aa-pos": "50%" } as React.CSSProperties} data-avant-apres="">
      <PhotoCadree photo={aa.apres} cadrage={aa.cadrageApres} alt={`${titre}, après les travaux`} sizes={sizes} prioritaire={prioritaire} />
      <span className="pe-aa-avant">
        <PhotoCadree photo={aa.avant} cadrage={aa.cadrageAvant} alt={`${titre}, avant les travaux`} sizes={sizes} prioritaire={prioritaire} />
      </span>
      <span className="pe-aa-etiquette pe-aa-etiquette-avant" aria-hidden="true">
        Avant
      </span>
      <span className="pe-aa-etiquette pe-aa-etiquette-apres" aria-hidden="true">
        Après
      </span>
      <span className="pe-aa-trait" aria-hidden="true">
        <span className="pe-aa-poignee">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M9 6 3 12l6 6M15 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </span>
      <input
        ref={curseur}
        type="range"
        min={0}
        max={100}
        step={1}
        defaultValue={50}
        className="pe-aa-curseur"
        aria-label={`${titre} : comparer avant et après`}
        aria-valuetext="50 % de la photo d'avant visible"
        onInput={(e) => {
          touche.current = true;
          poser(Number((e.target as HTMLInputElement).value));
        }}
        onKeyDown={(e) => e.stopPropagation()}
      />
    </div>
  );
}
