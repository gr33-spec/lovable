"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { choisirTheme, useTheme } from "@/lib/theme";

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

/**
 * JOUR / NUIT (Greg, 12 décembre 2026 : « mets l'option jour/nuit en haut, à côté du menu »). Un toucher passe de l'un à
 * l'autre ; le choix est le même que celui de l'appli (gardé sur l'appareil, `mobiiz-theme`).
 */
function BoutonJourNuit() {
  const theme = useTheme();
  const jour = theme === "clair";
  return (
    <button type="button" className="jour-nuit" aria-label={jour ? "Passer en mode nuit" : "Passer en mode jour"} onClick={() => choisirTheme(jour ? "sombre" : "clair")}>
      {jour ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </svg>
      )}
    </button>
  );
}

const ANCRES = [
  { href: "#fonctionnement", label: "Achats groupés" },
  { href: "#liste", label: "Liste" },
  { href: "#site", label: "Site" },
  { href: "/tarifs", label: "Prix" },
  { href: "#questions", label: "Questions" },
] as const;

export function EntetePremium() {
  const [ouvert, setOuvert] = useState(false);
  const ancres = ANCRES;
  const boutonMenu = useRef<HTMLButtonElement>(null);
  // Échap referme le menu replié et rend le clavier à son bouton (recette de nuit, 25 décembre 2026).
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOuvert(false);
      boutonMenu.current?.focus();
    };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [ouvert]);
  return (
    <header className="site-header">
      <div className="wrap nav">
        <a href="#haut" className="brand" aria-label="Mobiiz, retour en haut">
          {/* eslint-disable-next-line @next/next/no-img-element -- le logo de la maquette, déjà à la bonne taille */}
          <img className="logo-nuit" src="/marque/logo-mobiiz-sombre-334.webp" alt="Mobiiz" width={167} height={44} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logo-jour" src="/marque/logo-mobiiz-clair-334.webp" alt="" aria-hidden="true" width={167} height={44} />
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
          <BoutonJourNuit />
          <button ref={boutonMenu} type="button" className="menu-toggle" aria-label={ouvert ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={ouvert} aria-controls="navMenu" onClick={() => setOuvert((o) => !o)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

/**
 * LE BOUTON FIXE NE RECOUVRE JAMAIS DE CONTENU (Greg, 12 décembre 2026, capture iPhone : il cachait le titre « Ton site
 * pro ») : il ne se montre que si la bande où il se pose, en bas de l'écran, ne tombe que sur du fond (une section, sa
 * marge, un conteneur sans fond) ; dès qu'un titre, un texte, une image, une carte ou un bouton y passe, il s'efface.
 */
const FONDS = new Set(["SECTION", "MAIN", "BODY", "HTML", "FOOTER", "ARTICLE"]);
function estDuFond(el: Element) {
  if (FONDS.has(el.tagName)) return true;
  if (el.tagName !== "DIV") return false;
  const c = getComputedStyle(el);
  return (c.backgroundColor === "rgba(0, 0, 0, 0)" || c.backgroundColor === "transparent") && c.backgroundImage === "none" && c.borderTopWidth === "0px" && c.boxShadow === "none";
}
function placeLibre() {
  if (typeof document.elementsFromPoint !== "function") return true;
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (const y of [h - 64, h - 40, h - 14]) {
    for (const x of [w / 2 - 110, w / 2 - 55, w / 2, w / 2 + 55, w / 2 + 110]) {
      const dessus = document.elementsFromPoint(x, y).find((el) => !el.closest(".sticky-cta"));
      if (dessus && !estDuFond(dessus)) return false;
    }
  }
  return true;
}

/** `haut` et `bas` : les identifiants des deux boutons d'inscription de la page. */
/** `aussi` : d'autres boutons principaux de la page ; le bouton fixe s'efface quand l'un d'eux est à l'écran (un seul à la fois). */
export function CtaFixePremium({ haut, bas, aussi = [], bouton }: { haut: string; bas: string; aussi?: readonly string[]; bouton: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let image = 0;
    let attente = 0;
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
      const libre = !hautVisible && !basVisible && !autreVisible && !menuOuvert && window.scrollY > 240 && placeLibre();
      // Il s'efface tout de suite ; il ne revient qu'une fois le défilement arrêté, jamais par éclairs entre deux blocs
      // (Greg, 12 décembre 2026 : « ça tremble »).
      window.clearTimeout(attente);
      if (!libre) return setVisible(false);
      attente = window.setTimeout(() => {
        if (placeLibre()) setVisible(true);
      }, 350);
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
      window.clearTimeout(attente);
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
 * « PLUS ON EST, MOINS ON PAIE » EN TROIS PALIERS (maquette de Greg, 31 octobre 2026), RENDUE VIVANTE (Greg, 12 décembre
 * 2026 : « l'animation des prix dynamique, comme avant ») : quand la bande arrive à l'écran, les casques s'allument un à un
 * jusqu'à 20, le compteur d'artisans monte, le prix d'exemple descend (1 480 € seul, 1 280 € à 5, 1 190 € à 20) et chaque
 * palier s'allume quand il est atteint. Elle repart à chaque retour dans l'écran, et « Rejouer » la relance. Sous « réduire
 * les animations », l'état final d'emblée. Exemple fictif, jamais un prix réel.
 */
const PALIERS = [
  { artisans: 1, prix: 1480, ico: "i-person" },
  { artisans: 5, prix: 1280, ico: "i-people" },
  { artisans: 20, prix: 1190, ico: "i-people" },
] as const;
const TOTAL = 20;
const DUREE_MS = 4200;
const euros = (v: number) => `${Math.round(v).toLocaleString("fr-FR").replace(/\s/g, "\u00a0")}\u00a0€`;

/** Le prix d'exemple pour n artisans : en ligne droite d'un palier à l'autre. */
function prixPour(n: number) {
  for (let i = 1; i < PALIERS.length; i++) {
    const a = PALIERS[i - 1]!;
    const b = PALIERS[i]!;
    if (n <= b.artisans) return a.prix + ((b.prix - a.prix) * (n - a.artisans)) / (b.artisans - a.artisans);
  }
  return PALIERS[PALIERS.length - 1]!.prix;
}

export function PaliersCollectif() {
  const ref = useRef<HTMLDivElement>(null);
  const anim = useRef(0);
  const [n, setN] = useState(1);
  const jouer = useCallback(() => {
    if (anim.current) cancelAnimationFrame(anim.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(TOTAL);
      return;
    }
    setN(1);
    let debut = 0;
    const image = (t: number) => {
      if (!debut) debut = t;
      const p = Math.min(1, (t - debut) / DUREE_MS);
      const adouci = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      setN(1 + adouci * (TOTAL - 1));
      anim.current = p < 1 ? requestAnimationFrame(image) : 0;
    };
    anim.current = requestAnimationFrame(image);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      const id = requestAnimationFrame(() => setN(TOTAL));
      return () => cancelAnimationFrame(id);
    }
    let dedans = false;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting && !dedans) {
          dedans = true;
          jouer();
        } else if (!e?.isIntersecting) dedans = false;
      },
      { threshold: 0.45 },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      if (anim.current) cancelAnimationFrame(anim.current);
    };
  }, [jouer]);
  const entier = Math.floor(n + 1e-6);
  const fini = entier >= TOTAL;
  return (
    <div ref={ref} className="mz3-anim" data-artisans={entier}>
      <div className="mz3-compteur" aria-hidden="true">
        <span className="mz3-compteur-qui">
          <strong>{entier}</strong> artisan{entier > 1 ? "s" : ""}
        </span>
        <span className={`mz3-compteur-prix${fini ? " fini" : ""}`}>{euros(prixPour(n))}</span>
      </div>
      <div className="mz3-casques" aria-hidden="true">
        {Array.from({ length: TOTAL }, (_, i) => (
          <svg key={i} className={i < entier ? "on" : undefined} viewBox="0 0 32 32">
            <use href="#i-helmet" />
          </svg>
        ))}
      </div>
      <div className="mz2-paliers" data-palier={PALIERS.filter((p) => entier >= p.artisans).length} role="img" aria-label="Exemple fictif : 1 480 € seul, 1 280 € à 5 artisans, 1 190 € à 20 artisans">
        {PALIERS.map((p, i) => (
          <div key={p.artisans} className={`mz2-palier${entier >= p.artisans ? " on" : ""}${i === PALIERS.length - 1 ? " dernier" : ""}`}>
            <svg className="mz2-palier-ico" aria-hidden="true">
              <use href={`#${p.ico}`} />
            </svg>
            <span className="mz2-palier-qui">
              {p.artisans} artisan{p.artisans > 1 ? "s" : ""}
            </span>
            <span className="mz2-palier-prix">{euros(p.prix)}</span>
            {i < PALIERS.length - 1 ? (
              <span className="mz2-palier-fleche" aria-hidden="true">
                →
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <button type="button" className="mz3-rejouer" onClick={jouer}>
        <span aria-hidden="true">↻</span> Rejouer
      </button>
    </div>
  );
}
