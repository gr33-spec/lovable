"use client";

import { useEffect } from "react";

// Une liste déroulante n'est pas suivie (Greg, 9 décembre 2026, admin sur iPhone) : après son choix, elle GARDE le focus
// sans clavier ; chaque mouvement de la barre d'adresse de Safari pendant le défilement ramenait alors l'écran sur elle.
const editable = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement && (el.isContentEditable || el.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range])"));

/** La fenêtre ou la feuille plein écran (fixe, haute comme l'écran) qui contient le champ, s'il y en a une. */
function fenetrePleinEcran(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (s.position !== "fixed") continue;
    if (p.dataset.zoneVisible !== undefined) return null; // la conversation suit déjà la zone visible (`useZoneVisible`)
    if (p.dataset.calePourClavier !== undefined || p.offsetHeight >= window.innerHeight - 2) return p;
  }
  return null;
}

/**
 * RÈGLE POUR TOUTE L'APP (Greg, 28 octobre 2026, point 1 : « quand j'écris, je ne vois pas ce que je tape ») : un champ qui
 * prend le focus reste visible au-dessus du clavier. Sur iPhone Safari, le clavier rétrécit la zone visible
 * (`visualViewport`) sans décaler la page : on amène le champ dans la zone visible au focus, puis à chaque fois que le
 * clavier change de taille.
 *
 * FENÊTRES ET FEUILLES (Greg, 8 décembre 2026, capture iPhone « Nouveau chantier » : le curseur de « Année » clignotait SOUS
 * la case, et le champ suivant restait caché derrière « Annuler / Enregistrer ») : une fenêtre plein écran garde la hauteur
 * de l'écran quand le clavier s'ouvre ; Safari fait alors glisser la page derrière elle et dessine le curseur à l'ancienne
 * place, et le bas de la fenêtre (ses boutons) passe sous le clavier. Pendant la saisie, la fenêtre prend donc la ZONE
 * VISIBLE (hauteur et décalage de `visualViewport`, comme la conversation de Mobiiz) : ses boutons restent juste au-dessus du
 * clavier, sa partie qui défile va jusqu'au dernier champ, et le champ actif est amené dans cette partie. Rendue telle
 * quelle dès que le champ est quitté.
 */
export function ChampVisible() {
  useEffect(() => {
    const vv = window.visualViewport;
    let courant: HTMLElement | null = null;
    let calee: HTMLElement | null = null;
    let avant: { top: string; bottom: string; height: string } | null = null;

    const rendre = () => {
      if (calee && avant) Object.assign(calee.style, avant);
      calee = null;
      avant = null;
    };
    const caler = () => {
      if (!calee || !vv) return;
      // Clavier fermé : la fenêtre reprend sa taille. Aussi quand le champ GARDE le focus (Greg, 27 décembre 2026, iPhone
      // Chrome, « Va avec » : le bouton « fermer le clavier » laisse le curseur dans la case ; la feuille restait rétrécie
      // et la page de derrière se voyait dessous).
      if (vv.height >= window.innerHeight - 150) {
        if (avant) Object.assign(calee.style, avant);
        return;
      }
      calee.style.top = `${vv.offsetTop}px`;
      calee.style.bottom = "auto";
      calee.style.height = `${vv.height}px`;
    };
    // Le clavier est vraiment ouvert : la zone visible a perdu plus de 150 px. La barre d'adresse de Safari, qui se replie
    // et se déplie pendant le défilement, n'en fait que 50 à 100 : elle ne doit jamais déplacer l'écran.
    const clavierOuvert = () => !vv || vv.height < window.innerHeight - 150;
    // L'artisan fait défiler lui-même : on cesse de suivre le champ jusqu'au prochain toucher d'un champ (sinon l'écran
    // « remonte ou redescend tout seul » vers le champ encore actif).
    let suivre = true;
    const onToucheBouge = () => {
      suivre = false;
    };
    const amener = (e?: Event) => {
      if (e?.type === "resize") caler();
      if (!courant || document.activeElement !== courant) return;
      if (e?.type === "resize" && (!suivre || !clavierOuvert())) return;
      caler();
      const r = courant.getBoundingClientRect();
      const haut = vv?.offsetTop ?? 0;
      const bas = haut + (vv?.height ?? window.innerHeight);
      // Dans une fenêtre calée, seule sa partie qui défile bouge (« nearest » ne fait pas glisser la page derrière).
      if (r.bottom > bas - 12 || r.top < haut + 12) courant.scrollIntoView({ block: calee ? "nearest" : "center", behavior: "smooth" });
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!editable(e.target as Element | null)) return;
      courant = e.target as HTMLElement;
      suivre = true;
      const fenetre = fenetrePleinEcran(courant);
      if (fenetre !== calee) {
        rendre();
        if (fenetre) {
          calee = fenetre;
          avant = { top: fenetre.style.top, bottom: fenetre.style.bottom, height: fenetre.style.height };
        }
      }
      // Le clavier met quelques dixièmes à s'ouvrir : on regarde tout de suite, puis une fois ouvert.
      window.setTimeout(() => suivre && amener(), 50);
      window.setTimeout(() => suivre && amener(), 350);
    };
    const onFocusOut = () => {
      courant = null;
      // Un autre champ de la même fenêtre prend souvent la main aussitôt : on attend avant de rendre la fenêtre.
      window.setTimeout(() => {
        if (!courant) rendre();
      }, 120);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("touchmove", onToucheBouge, { passive: true });
    vv?.addEventListener("resize", amener);
    vv?.addEventListener("scroll", caler);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("touchmove", onToucheBouge);
      vv?.removeEventListener("resize", amener);
      vv?.removeEventListener("scroll", caler);
      rendre();
    };
  }, []);
  return null;
}
