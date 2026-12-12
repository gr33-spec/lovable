"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * Les mouvements de la landing « premium V3 » (Greg, 30 octobre 2026 ; revenue le 12 décembre 2026, centrée sur les
 * achats groupés) : le menu du téléphone, le bouton d'inscription fixe en bas (visible seulement quand celui de l'accroche
 * a quitté l'écran, caché devant celui du bas et menu ouvert) et les trois paliers « plus on est, moins on paie ». Les
 * styles sont dans `app/(public)/decouvrir/premium.css`.
 */

function Fleche() {
  return (
    <svg className="arrow" aria-hidden="true">
      <use href="#i-arrow" />
    </svg>
  );
}

const ANCRES = [
  { href: "#fonctionnement", label: "Achats groupés" },
  { href: "#outils", label: "Liste et site" },
  { href: "#prix", label: "Prix" },
  { href: "#questions", label: "Questions" },
] as const;

export function EntetePremium() {
  const [ouvert, setOuvert] = useState(false);
  const ancres = ANCRES;
  return (
    <header className="site-header">
      <div className="wrap nav">
        <a href="#haut" className="brand" aria-label="Mobiiz, retour en haut">
          {/* eslint-disable-next-line @next/next/no-img-element -- le logo de la maquette, déjà à la bonne taille */}
          <img src="/landing/v3/logo-mobiiz.png" alt="Mobiiz" width={151} height={44} />
        </a>
        <nav className={`nav-links${ouvert ? " open" : ""}`} id="navMenu" aria-label="Navigation principale">
          {ancres.map((a) => (
            <a key={a.href} href={a.href} onClick={() => setOuvert(false)}>
              {a.label}
            </a>
          ))}
          {/* Sur téléphone, l'en-tête cache « Se connecter » (maquette) : il revient dans le menu, sinon on ne peut plus se connecter. */}
          <Link href="/connexion" className="nav-mobile">
            Se connecter
          </Link>
        </nav>
        <div className="nav-right">
          <Link href="/connexion">Se connecter</Link>
          <Link className="btn btn-yellow" href="/commencer">
            Essayer gratuitement <Fleche />
          </Link>
          <button type="button" className="menu-toggle" aria-label={ouvert ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={ouvert} aria-controls="navMenu" onClick={() => setOuvert((o) => !o)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

/** `haut` et `bas` : les identifiants des deux boutons d'inscription de la page. */
/** `aussi` : d'autres boutons principaux de la page ; le bouton fixe s'efface quand l'un d'eux est à l'écran (un seul à la fois). */
export function CtaFixePremium({ haut, bas, aussi = [], bouton }: { haut: string; bas: string; aussi?: readonly string[]; bouton: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let image = 0;
    const synchro = () => {
      image = 0;
      const h = document.getElementById(haut)?.getBoundingClientRect();
      const b = document.getElementById(bas)?.getBoundingClientRect();
      if (!h || !b || window.innerWidth > 900) return setVisible(false);
      const hautVisible = h.bottom > 100 && h.top < window.innerHeight - 15;
      const basVisible = b.bottom > 100 && b.top < window.innerHeight - 20;
      const menuOuvert = !!document.querySelector(".mzp .nav-links.open");
      const autreVisible = aussi.some((id) => {
        const r = document.getElementById(id)?.getBoundingClientRect();
        return !!r && r.bottom > 60 && r.top < window.innerHeight - 15;
      });
      setVisible(!hautVisible && !basVisible && !autreVisible && !menuOuvert && window.scrollY > 240);
    };
    const planifier = () => {
      if (!image) image = requestAnimationFrame(synchro);
    };
    synchro();
    window.addEventListener("scroll", planifier, { passive: true });
    window.addEventListener("resize", planifier, { passive: true });
    return () => {
      window.removeEventListener("scroll", planifier);
      window.removeEventListener("resize", planifier);
      if (image) cancelAnimationFrame(image);
    };
  }, [haut, bas, aussi]);
  return (
    <div className={`sticky-cta${visible ? " visible" : ""}`} aria-hidden={!visible} data-visible={visible ? "" : undefined}>
      <Link className="btn btn-yellow" href="/commencer" tabIndex={visible ? 0 : -1}>
        {bouton} <Fleche />
      </Link>
      <div className="under">Gratuit, sans carte bancaire.</div>
    </div>
  );
}

/**
 * « PLUS ON EST, MOINS ON PAIE » EN TROIS PALIERS (maquette de Greg, 31 octobre 2026) : 1 artisan, 5, puis 20 ; les prix
 * d'exemple baissent, le dernier en jaune. Les paliers s'allument l'un après l'autre quand la bande arrive à l'écran
 * (`data-palier` de 0 à 3) ; sous « réduire les animations », tout est allumé d'emblée. Exemple fictif, jamais un prix réel.
 */
const PALIERS = [
  { artisans: 1, prix: "1 480 €", ico: "i-person" },
  { artisans: 5, prix: "1 280 €", ico: "i-people" },
  { artisans: 20, prix: "1 190 €", ico: "i-people" },
] as const;

export function PaliersCollectif() {
  const ref = useRef<HTMLDivElement>(null);
  const [palier, setPalier] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setPalier(PALIERS.length));
      return () => cancelAnimationFrame(id);
    }
    let minuteries: number[] = [];
    const obs = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        obs.disconnect();
        minuteries = PALIERS.map((_, i) => window.setTimeout(() => setPalier(i + 1), 250 + i * 650));
      },
      { threshold: 0.4 },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      minuteries.forEach((t) => window.clearTimeout(t));
    };
  }, []);
  return (
    <div ref={ref} className="mz2-paliers" data-palier={palier} role="img" aria-label="Exemple fictif : 1 480 € seul, 1 280 € à 5 artisans, 1 190 € à 20 artisans">
      {PALIERS.map((p, i) => (
        <div key={p.artisans} className={`mz2-palier${i < palier ? " on" : ""}${i === PALIERS.length - 1 ? " dernier" : ""}`}>
          <svg className="mz2-palier-ico" aria-hidden="true">
            <use href={`#${p.ico}`} />
          </svg>
          <span className="mz2-palier-qui">
            {p.artisans} artisan{p.artisans > 1 ? "s" : ""}
          </span>
          <span className="mz2-palier-prix">{p.prix}</span>
          {i < PALIERS.length - 1 ? (
            <span className="mz2-palier-fleche" aria-hidden="true">
              →
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}
