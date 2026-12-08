"use client";

import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Images, Mail, Menu, Phone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { lienAppel, ligneDetailsRealisation, type RealisationPublique } from "@baticlair/domain/page-entreprise";
import { Photo } from "./photo";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import Link from "next/link";

/**
 * Les gestes de la page publique, en îlots client (le reste est rendu par le serveur) : le menu déroulant du téléphone,
 * le bouton « Appeler » fixé en bas une fois l'accueil passé (sans doublon avec celui de la barre du haut), et la
 * visionneuse des photos d'un chantier. Aucun écouteur de défilement : un IntersectionObserver sur l'accueil.
 */
export function SuiviDefilement() {
  const repere = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const racine = repere.current?.closest<HTMLElement>(".pe");
    const accueil = racine?.querySelector("#accueil");
    if (!racine || !accueil || typeof IntersectionObserver === "undefined") return;
    // Le cadre qui défile : l'écran sur la vraie page, le téléphone dans l'aperçu de « Mon site » (Greg, 18 novembre 2026 :
    // dans l'aperçu, la barre « Appeler » ne suivait pas son cadre). Sans lui, l'accueil se mesurait contre l'écran entier.
    let cadre: HTMLElement | null = racine.parentElement;
    while (cadre && !/(auto|scroll)/.test(getComputedStyle(cadre).overflowY)) cadre = cadre.parentElement;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e) return;
        const haut = e.rootBounds?.top ?? 0;
        if (!e.isIntersecting && e.boundingClientRect.top < haut) racine.dataset.defile = "1";
        else delete racine.dataset.defile;
      },
      // La barre du haut du site recouvre le bas de l'accueil : caché sous elle, l'accueil est déjà passé.
      { root: cadre, rootMargin: `-${racine.querySelector<HTMLElement>(".pe-entete")?.offsetHeight ?? 0}px 0px 0px 0px` },
    );
    io.observe(accueil);
    return () => io.disconnect();
  }, []);
  return <span ref={repere} hidden />;
}

/**
 * « Retour à Mon site » (Greg, 17 novembre 2026 : « une fois sur le site, un bouton pour revenir en arrière ») : seulement
 * quand l'artisan ouvre sa page depuis l'onglet « Mon site » (`?depuis=mon-site`) ; un visiteur ne le voit jamais.
 */
export function RetourMonSite() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    // Lu après l'affichage : la page est rendue par le serveur, le paramètre ne change rien pour un visiteur.
    const params = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(params.get("depuis") === "mon-site");
    // Développeur senior (19 novembre 2026) : le paramètre sort de la barre d'adresse aussitôt lu ; un lien copié et
    // partagé à un client ne montre jamais « Retour à Mon site ».
    if (params.has("depuis")) {
      params.delete("depuis");
      const q = params.toString();
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`);
    }
  }, []);
  if (!visible) return null;
  return (
    <Link href="/mon-site" className="pe-retour-app">
      <ArrowLeft size={18} strokeWidth={2.4} aria-hidden="true" /> Retour à Mon site
    </Link>
  );
}

export function EnTeteSite({ nom, activite, logo, telephone, menu }: { nom: string; activite: string | null; logo: string | null; /** Gardé pour les appels existants ; plus affiché (28 novembre 2026). */ initiales?: string; telephone: string | null; menu: { id: string; libelle: string }[] }) {
  const [ouvert, setOuvert] = useState(false);
  const [actif, setActif] = useState<string | null>(null);
  const entete = useRef<HTMLElement>(null);
  const ids = menu.map((m) => m.id).join(" ");
  // Le menu suit la rubrique lue (finitions du 28 novembre 2026) : un IntersectionObserver par rubrique, aucun écouteur de
  // défilement ; la rubrique la plus haute encore dans le tiers haut de l'écran est soulignée.
  useEffect(() => {
    const racine = entete.current?.closest<HTMLElement>(".pe");
    if (!racine || typeof IntersectionObserver === "undefined") return;
    let cadre: HTMLElement | null = racine.parentElement;
    while (cadre && !/(auto|scroll)/.test(getComputedStyle(cadre).overflowY)) cadre = cadre.parentElement;
    const vues = new Set<string>();
    const ordre = ids.split(" ").filter(Boolean);
    const io = new IntersectionObserver(
      (entrees) => {
        for (const e of entrees) {
          if (e.isIntersecting) vues.add(e.target.id);
          else vues.delete(e.target.id);
        }
        setActif(ordre.find((id) => vues.has(id)) ?? null);
      },
      { root: cadre, rootMargin: "-20% 0px -60% 0px" },
    );
    for (const id of ordre) {
      const s = racine.querySelector(`#${CSS.escape(id)}`);
      if (s) io.observe(s);
    }
    return () => io.disconnect();
  }, [ids]);
  return (
    <header className="pe-entete" ref={entete}>
      <div className="pe-cadre pe-entete-ligne">
        <a href="#accueil" className="pe-marque" onClick={() => setOuvert(false)}>
          {/* Greg, 28 novembre 2026 : le logo de l'artisan s'il en a un, sinon son nom seul. RÈGLE CHANGÉE : avant, ses
              initiales dans un carré sombre et jaune, prises pour le logo de Mobiiz. Mobiiz n'est que dans le pied de page. */}
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" className="pe-logo" width={40} height={40} />
          ) : null}
          <span className="pe-marque-texte">
            <span className="pe-marque-nom">{nom}</span>
            {activite ? <span className="pe-marque-activite">{activite}</span> : null}
          </span>
        </a>
        <nav className="pe-nav" aria-label="Menu de la page">
          {menu.map((m) => (
            <a key={m.id} href={`#${m.id}`} aria-current={actif === m.id ? "location" : undefined}>
              {m.libelle}
            </a>
          ))}
        </nav>
        {telephone ? (
          <a href={lienAppel(telephone)} className="pe-btn pe-btn-appel pe-entete-appel" aria-label={`Appeler le ${telephone}`}>
            <Phone size={17} strokeWidth={2.4} aria-hidden="true" />
            <span className="pe-entete-appel-court">Appeler</span>
            <span className="pe-entete-appel-long">{telephone}</span>
          </a>
        ) : null}
        <a href="#contact" className="pe-btn pe-btn-appel pe-entete-devis">
          <Mail size={17} strokeWidth={2.4} aria-hidden="true" /> Demander un devis
        </a>
        <button type="button" className="pe-menu-bouton" aria-expanded={ouvert} aria-controls="pe-menu-tel" aria-label={ouvert ? "Fermer le menu" : "Ouvrir le menu"} onClick={() => setOuvert((v) => !v)}>
          {ouvert ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
        </button>
      </div>
      {ouvert ? (
        <nav id="pe-menu-tel" className="pe-menu-tel" aria-label="Menu">
          {menu.map((m) => (
            <a key={m.id} href={`#${m.id}`} onClick={() => setOuvert(false)}>
              {m.libelle}
            </a>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

/** Un chantier : sa première photo en grand, son titre dessus ; on touche pour voir toutes ses photos. */
export function ChantierRealise({ realisation: r, nom }: { realisation: RealisationPublique; nom: string }) {
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [vue, setVue] = useState(0);
  const bande = useRef<HTMLDivElement>(null);
  const suivre = () => {
    const b = bande.current;
    if (b && b.clientWidth) setVue(Math.round(b.scrollLeft / b.clientWidth));
  };
  const aller = (pas: number) => {
    const b = bande.current;
    if (b) b.scrollBy({ left: pas * b.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    if (ouvert === null) return;
    const allerDe = (pas: number) => {
      const b = bande.current;
      if (b) b.scrollBy({ left: pas * b.clientWidth, behavior: "smooth" });
    };
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOuvert(null);
      if (e.key === "ArrowRight") allerDe(1);
      if (e.key === "ArrowLeft") allerDe(-1);
    };
    document.addEventListener("keydown", touche);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    bande.current?.children[ouvert]?.scrollIntoView({ inline: "start", block: "nearest" });
    return () => {
      document.removeEventListener("keydown", touche);
      document.body.style.overflow = avant;
    };
  }, [ouvert]);
  // La visionneuse se ferme aussi au retour (flèche du navigateur, geste du téléphone), sans quitter le site (Greg, 8 décembre 2026).
  useFermerAuRetour(ouvert !== null, () => setOuvert(null));
  const premiere = r.photos[0];
  if (!premiere) return null;
  // La fiche du chantier (Greg, 5 décembre 2026) : titre, puis commune, année, type de travaux et court descriptif s'ils sont
  // écrits, puis les photos.
  const details = ligneDetailsRealisation(r);
  return (
    <>
      <button type="button" className="pe-chantier" data-chantier={r.id} onClick={() => {
          setVue(0);
          setOuvert(0);
        }} aria-label={`${r.titre} : voir ${r.photos.length > 1 ? `les ${r.photos.length} photos` : "la photo"}`}>
        <Photo photo={premiere} alt="" sizes="(min-width: 900px) 50vw, 100vw" />
        {r.exemple ? <span className="pe-chantier-exemple">Exemple</span> : null}
        {/* Le titre, puis dessous « Voir le chantier » et le nombre de photos (Greg, 7 décembre 2026 : ils se marchaient dessus). */}
        <span className="pe-chantier-legende">
          <span className="pe-chantier-titre">{r.titre}</span>
          <span className="pe-chantier-meta">
            <span className="pe-chantier-voir">
              {r.exemple ? "Voir l’exemple" : "Voir le chantier"} <ArrowRight size={15} strokeWidth={2.4} aria-hidden="true" />
            </span>
            {r.photos.length > 1 ? (
              <span className="pe-chantier-nombre">
                <Images size={15} aria-hidden="true" /> {r.photos.length} photos
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {ouvert !== null ? (
        <div className="pe-visionneuse" role="dialog" aria-modal="true" aria-label={`${r.titre}, photos de ${nom}`}>
          <div className="pe-visionneuse-haut">
            <p>
              {r.titre}
              {r.photos.length > 1 ? (
                <span className="pe-visionneuse-compte" aria-live="polite">
                  {" "}
                  {Math.min(vue, r.photos.length - 1) + 1} / {r.photos.length}
                </span>
              ) : null}
            </p>
            <button type="button" onClick={() => setOuvert(null)} aria-label="Fermer" className="pe-rond">
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          {details || r.descriptif ? (
            <div className="pe-visionneuse-fiche">
              {details ? <p className="pe-visionneuse-details">{details}</p> : null}
              {r.descriptif ? <p className="pe-visionneuse-descriptif">{r.descriptif}</p> : null}
            </div>
          ) : null}
          <div ref={bande} className="pe-visionneuse-bande" onScroll={suivre}>
            {r.photos.map((ph, i) => (
              <figure key={ph.id}>
                <Photo photo={ph} alt={ph.legende ?? `${r.titre}, photo ${i + 1}`} sizes="100vw" />
                {ph.legende && ph.legende !== r.titre ? <figcaption>{ph.legende}</figcaption> : null}
              </figure>
            ))}
          </div>
          {r.photos.length > 1 ? (
            <div className="pe-visionneuse-bas">
              <button type="button" onClick={() => aller(-1)} aria-label="Photo précédente" className="pe-rond">
                <ChevronLeft size={24} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => aller(1)} aria-label="Photo suivante" className="pe-rond">
                <ChevronRight size={24} aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * Les chantiers (modèle de Greg, 17 novembre 2026) : quatre d'abord, puis « Voir toutes nos réalisations » quand il y en a
 * davantage ; le bouton n'existe que s'il montre vraiment quelque chose de plus. Depuis le 8 décembre 2026 (Greg), un
 * carrousel dans les 10 modèles : 1 à la fois sur téléphone, 2 sur tablette, 3 sur ordinateur (`vitrines-agence.css`).
 */
export const CHANTIERS_VISIBLES = 4;
export function ListeChantiers({ realisations, nom, titre }: { realisations: RealisationPublique[]; nom: string; titre: React.ReactNode }) {
  const [tout, setTout] = useState(false);
  const [vu, setVu] = useState(0);
  // Combien de chantiers tiennent à l'écran (1 téléphone, 2 tablette, 3 ordinateur) : un point par position du carrousel.
  const [parVue, setParVue] = useState(1);
  const liste = useRef<HTMLUListElement>(null);
  const montres = tout ? realisations : realisations.slice(0, CHANTIERS_VISIBLES);
  const reste = realisations.length - CHANTIERS_VISIBLES;
  // Sur téléphone, les chantiers défilent au doigt (carrousel) : des points disent où l'on est, et se touchent.
  const suivre = () => {
    const l = liste.current;
    const premier = l?.firstElementChild as HTMLElement | null;
    if (!l || !premier) return;
    const pas = premier.offsetWidth + parseFloat(getComputedStyle(l).columnGap || "0");
    if (pas <= 0) return;
    const places = Math.max(1, Math.round((l.clientWidth + 2) / pas));
    setParVue(places);
    setVu(Math.min(Math.max(0, montres.length - places), Math.round(l.scrollLeft / pas)));
  };
  useEffect(() => {
    const l = liste.current;
    if (!l || typeof ResizeObserver === "undefined") return;
    const taille = new ResizeObserver(() => suivre());
    taille.observe(l);
    return () => taille.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [montres.length]);
  const positions = Math.max(1, montres.length - parVue + 1);
  const allerA = (i: number) => {
    const l = liste.current;
    const cible = l?.children[i] as HTMLElement | undefined;
    if (l && cible) l.scrollTo({ left: cible.offsetLeft - l.offsetLeft - parseFloat(getComputedStyle(l).paddingLeft || "0"), behavior: "smooth" });
  };
  // UN CARROUSEL VIVANT (Greg, 7 décembre 2026) : quand les chantiers défilent (téléphone), le suivant arrive tout seul toutes
  // les 4,5 secondes, en boucle, seulement quand la rubrique est à l'écran ; un toucher, un clic ou le survol l'arrêtent
  // (il repart 8 secondes après le dernier toucher, dès que la souris s'en va). Jamais sous « réduire les animations ».
  const pause = useRef(0);
  const survol = useRef(false);
  const visible = useRef(false);
  useEffect(() => {
    const l = liste.current;
    if (!l || montres.length < 2) return;
    const calme = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calme) return;
    const vue = new IntersectionObserver(([e]) => { visible.current = !!e?.isIntersecting && e.intersectionRatio > 0.5; }, { threshold: [0, 0.5, 1] });
    vue.observe(l);
    const touche = () => { pause.current = Date.now() + 8000; };
    const entre = () => { survol.current = true; };
    const sort = () => { survol.current = false; };
    l.addEventListener("pointerdown", touche);
    l.addEventListener("touchstart", touche, { passive: true });
    l.addEventListener("wheel", touche, { passive: true });
    l.addEventListener("focusin", touche);
    l.addEventListener("mouseenter", entre);
    l.addEventListener("mouseleave", sort);
    const minuteur = window.setInterval(() => {
      const defile = l.scrollWidth > l.clientWidth + 4;
      if (!defile || !visible.current || survol.current || Date.now() < pause.current || document.visibilityState !== "visible") return;
      const premier = l.firstElementChild as HTMLElement | null;
      if (!premier) return;
      const pas = premier.offsetWidth + parseFloat(getComputedStyle(l).columnGap || "0");
      const ici = pas > 0 ? Math.round(l.scrollLeft / pas) : 0;
      const fin = l.scrollLeft + l.clientWidth >= l.scrollWidth - 4;
      const suivant = fin || ici >= montres.length - 1 ? 0 : ici + 1;
      const cible = l.children[suivant] as HTMLElement | undefined;
      if (cible) l.scrollTo({ left: cible.offsetLeft - l.offsetLeft - parseFloat(getComputedStyle(l).paddingLeft || "0"), behavior: "smooth" });
    }, 4500);
    return () => {
      window.clearInterval(minuteur);
      vue.disconnect();
      l.removeEventListener("pointerdown", touche);
      l.removeEventListener("touchstart", touche);
      l.removeEventListener("wheel", touche);
      l.removeEventListener("focusin", touche);
      l.removeEventListener("mouseenter", entre);
      l.removeEventListener("mouseleave", sort);
    };
  }, [montres.length]);
  return (
    <>
      <div className="pe-section-tete">
        {titre}
        {reste > 0 && !tout ? (
          <button type="button" className="pe-voir-plus" onClick={() => setTout(true)}>
            Voir toutes nos réalisations <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <ul className="pe-chantiers" ref={liste} onScroll={suivre}>
        {montres.map((r, i) => (
          <li key={r.id} data-actif={i === vu ? "" : undefined}>
            <ChantierRealise realisation={r} nom={nom} />
          </li>
        ))}
      </ul>
      {positions > 1 ? (
        <div className="pe-points" aria-hidden="true">
          {montres.slice(0, positions).map((r, i) => (
            <button key={r.id} type="button" tabIndex={-1} className={i === vu ? "pe-point pe-point-actif" : "pe-point"} onClick={() => allerA(i)} />
          ))}
        </div>
      ) : null}
    </>
  );
}
