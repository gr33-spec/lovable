"use client";

import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Images, Mail, Menu, Phone, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lienAppel, ligneDetailsRealisation, vedetteEtCarrousel, type RealisationPublique } from "@baticlair/domain/page-entreprise";
import { Photo } from "./photo";
import { Comparateur } from "./avant-apres";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import Link from "next/link";
import { figerLaPage } from "../../lib/figer-page";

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
    // LES LIENS DE LA PAGE (Greg, 8 décembre 2026 : dans l'aperçu, le menu ne faisait rien). Un lien vers une rubrique
    // (menu, « Demander un devis », « En savoir plus ») fait défiler en douceur jusqu'à elle, sous la barre du haut, dans
    // le cadre qui défile : l'écran sur la page en ligne, le téléphone ou l'ordinateur de l'aperçu. Le même geste partout,
    // donc l'aperçu se comporte comme le site. Le menu du téléphone se referme d'abord (`EnTeteSite`), puis on défile.
    const aller = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='#']");
      if (!a || !racine.contains(a)) return;
      const id = a.getAttribute("href")!.slice(1);
      const cible = id ? racine.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null;
      if (!cible) return;
      e.preventDefault();
      const calme = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          cible.style.scrollMarginTop = `${(racine.querySelector<HTMLElement>(".pe-entete")?.offsetHeight ?? 0) + 8}px`;
          cible.scrollIntoView({ behavior: calme ? "auto" : "smooth", block: "start" });
          // Sur la page en ligne, l'adresse garde la rubrique (un lien partagé y mène) ; jamais dans l'aperçu.
          if (!cadre) window.history.replaceState(window.history.state, "", `#${id}`);
        }),
      );
    };
    racine.addEventListener("click", aller);
    return () => {
      io.disconnect();
      racine.removeEventListener("click", aller);
    };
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

/** L'habillage du site (classes, couleurs, modèle), relu depuis un élément, pour la visionneuse rendue à la racine. */
type Hote = { classe: string; style: string; modele: string | null };
function hoteDe(el: Element | null): Hote | null {
  const racine = el?.closest<HTMLElement>(".pe");
  return racine ? { classe: racine.className, style: racine.getAttribute("style") ?? "", modele: racine.getAttribute("data-modele") } : null;
}

/**
 * La visionneuse d'un chantier, en plein écran, à la vraie taille, même depuis l'aperçu réduit de « Mon site » (Greg,
 * 8 décembre 2026) : rendue à la racine du document, habillée comme le site. Un avant / après (10 décembre 2026) s'y ouvre
 * d'abord avec son curseur, puis viennent les photos du chantier.
 */
function Visionneuse({ realisation: r, nom, hote, depart, fermer }: { realisation: RealisationPublique; nom: string; hote: Hote | null; depart: number; fermer: () => void }) {
  const [vue, setVue] = useState(depart);
  const bande = useRef<HTMLDivElement>(null);
  const aa = r.avantApres ?? null;
  const total = r.photos.length + (aa ? 1 : 0);
  const suivre = () => {
    const b = bande.current;
    if (b && b.clientWidth) setVue(Math.round(b.scrollLeft / b.clientWidth));
  };
  const aller = (pas: number) => {
    const b = bande.current;
    if (b) b.scrollBy({ left: pas * b.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    const allerDe = (pas: number) => {
      const b = bande.current;
      if (b) b.scrollBy({ left: pas * b.clientWidth, behavior: "smooth" });
    };
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Échap ferme la visionneuse seulement (pas l'aperçu de « Mon site » qui la contient).
        e.stopPropagation();
        fermer();
      }
      // Les flèches sur le curseur d'un avant / après le font glisser ; ailleurs, elles changent de photo.
      if ((e.target as Element | null)?.closest?.(".pe-aa")) return;
      if (e.key === "ArrowRight") allerDe(1);
      if (e.key === "ArrowLeft") allerDe(-1);
    };
    document.addEventListener("keydown", touche);
    const avant = figerLaPage();
    bande.current?.children[depart]?.scrollIntoView({ inline: "start", block: "nearest" });
    return () => {
      document.removeEventListener("keydown", touche);
      avant();
    };
  }, [depart, fermer]);
  // La visionneuse se ferme aussi au retour (flèche du navigateur, geste du téléphone), sans quitter le site (Greg, 8 décembre 2026).
  useFermerAuRetour(true, fermer);
  // La fiche du chantier (Greg, 5 décembre 2026) : titre, puis commune, année, type de travaux et court descriptif s'ils sont
  // écrits, puis les photos.
  const details = ligneDetailsRealisation(r);
  return createPortal(
    <div className={`${hote?.classe ?? "pe"} pe-portail`} style={styleDe(hote?.style)} data-modele={hote?.modele ?? undefined}>
      <div className="pe-visionneuse" role="dialog" aria-modal="true" aria-label={`${r.titre}, photos de ${nom}`}>
        <div className="pe-visionneuse-haut">
          <p>
            {r.titre}
            {total > 1 ? (
              <span className="pe-visionneuse-compte" aria-live="polite">
                {" "}
                {Math.min(vue, total - 1) + 1} / {total}
              </span>
            ) : null}
          </p>
          <button type="button" onClick={fermer} aria-label="Fermer" className="pe-rond">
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
          {aa ? (
            <figure>
              <Comparateur avantApres={aa} titre={r.titre} sizes="100vw" prioritaire />
            </figure>
          ) : null}
          {r.photos.map((ph, i) => (
            <figure key={ph.id}>
              <Photo photo={ph} alt={ph.legende ?? `${r.titre}, photo ${i + 1}`} sizes="100vw" />
              {ph.legende && ph.legende !== r.titre ? <figcaption>{ph.legende}</figcaption> : null}
            </figure>
          ))}
        </div>
        {total > 1 ? (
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
    </div>,
    document.body,
  );
}

/** Ouvrir la visionneuse depuis un élément du site (sa carte, ou la vedette). */
function useVisionneuse() {
  const [ouvert, setOuvert] = useState<{ depart: number; hote: Hote | null } | null>(null);
  const fermer = useCallback(() => setOuvert(null), []);
  return { ouvert, fermer, ouvrir: (el: Element | null, depart = 0) => setOuvert({ depart, hote: hoteDe(el) }) };
}

/** Le petit signe « Avant / Après » : deux moitiés d'un carré séparées par un trait. */
function SigneAvantApres() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 1v14" stroke="currentColor" strokeWidth="1.5" />
      <path d="M1.5 4.5a2 2 0 0 1 2-2H8v11H3.5a2 2 0 0 1-2-2z" fill="currentColor" opacity="0.35" />
    </svg>
  );
}

/** Un chantier : sa première photo en grand (pour un avant / après, la photo d'après), son titre dessus ; on touche pour tout voir. */
export function ChantierRealise({ realisation: r, nom }: { realisation: RealisationPublique; nom: string }) {
  const { ouvert, fermer, ouvrir } = useVisionneuse();
  const carte = useRef<HTMLButtonElement>(null);
  const aa = r.avantApres ?? null;
  const premiere = aa?.apres ?? r.photos[0];
  if (!premiere) return null;
  const total = r.photos.length + (aa ? 1 : 0);
  return (
    <>
      <button type="button" ref={carte} className="pe-chantier" data-chantier={r.id} onClick={() => ouvrir(carte.current)}
        aria-label={aa ? `${r.titre} : voir l'avant / après${r.photos.length ? ` et ${r.photos.length > 1 ? `les ${r.photos.length} photos` : "la photo"}` : ""}` : `${r.titre} : voir ${r.photos.length > 1 ? `les ${r.photos.length} photos` : "la photo"}`}>
        {aa ? (
          <span className="pe-chantier-cadre" style={{ "--aa-x": `${aa.cadrageApres.x}%`, "--aa-y": `${aa.cadrageApres.y}%`, "--aa-zoom": String(aa.cadrageApres.zoom) } as React.CSSProperties}>
            <Photo photo={premiere} alt="" sizes="(min-width: 1000px) 34vw, (min-width: 700px) 50vw, 80vw" />
          </span>
        ) : (
          <Photo photo={premiere} alt="" sizes="(min-width: 1000px) 34vw, (min-width: 700px) 50vw, 80vw" />
        )}
        {r.exemple ? <span className="pe-chantier-exemple">Exemple</span> : null}
        {aa ? (
          <span className="pe-chantier-aa">
            <SigneAvantApres /> Avant / Après
          </span>
        ) : null}
        {/* Le titre, puis dessous « Voir le chantier » et le nombre de photos (Greg, 7 décembre 2026 : ils se marchaient dessus). */}
        <span className="pe-chantier-legende">
          <span className="pe-chantier-titre">{r.titre}</span>
          <span className="pe-chantier-meta">
            <span className="pe-chantier-voir">
              {r.exemple ? "Voir l’exemple" : "Voir le chantier"} <ArrowRight size={15} strokeWidth={2.4} aria-hidden="true" />
            </span>
            {total > 1 && r.photos.length > 0 ? (
              <span className="pe-chantier-nombre">
                <Images size={15} aria-hidden="true" /> {r.photos.length} photo{r.photos.length > 1 ? "s" : ""}
              </span>
            ) : null}
          </span>
        </span>
      </button>
      {ouvert && typeof document !== "undefined" ? <Visionneuse realisation={r} nom={nom} hote={ouvert.hote} depart={ouvert.depart} fermer={fermer} /> : null}
    </>
  );
}

/**
 * LA VEDETTE (Greg, 10 décembre 2026) : le premier avant / après du site, en grand, en tête de « Nos réalisations », avec
 * son curseur ; un seul, pour ne pas noyer le site sous les photos. Le titre, les détails et le descriptif à côté (ordinateur)
 * ou dessous (téléphone) ; « Voir les N photos du chantier » ouvre la visionneuse sur ses photos.
 */
export function VedetteAvantApres({ realisation: r, nom }: { realisation: RealisationPublique; nom: string }) {
  const { ouvert, fermer, ouvrir } = useVisionneuse();
  const bouton = useRef<HTMLButtonElement>(null);
  const aa = r.avantApres;
  if (!aa) return null;
  const details = ligneDetailsRealisation(r);
  return (
    <figure className="pe-aa-vedette" data-chantier={r.id}>
      <Comparateur avantApres={aa} titre={r.titre} sizes="(min-width: 900px) 64vw, 100vw" invitation />
      <figcaption className="pe-aa-vedette-texte">
        <h3>{r.titre}</h3>
        {details ? <p className="pe-aa-vedette-details">{details}</p> : null}
        {r.descriptif ? <p className="pe-aa-vedette-descriptif">{r.descriptif}</p> : null}
        {r.photos.length ? (
          <button type="button" ref={bouton} className="pe-aa-vedette-photos" onClick={() => ouvrir(bouton.current, 1)}>
            <Images size={17} aria-hidden="true" /> {r.photos.length > 1 ? `Voir les ${r.photos.length} photos du chantier` : "Voir la photo du chantier"}
          </button>
        ) : null}
      </figcaption>
      {ouvert && typeof document !== "undefined" ? <Visionneuse realisation={r} nom={nom} hote={ouvert.hote} depart={ouvert.depart} fermer={fermer} /> : null}
    </figure>
  );
}

/**
 * LA VEDETTE SANS AVANT / APRÈS (passe 2026) : le premier chantier en grand, sa photo d'un côté, son titre, ses détails et
 * son descriptif de l'autre ; la photo et le bouton ouvrent la visionneuse, comme une carte.
 */
export function VedetteChantier({ realisation: r, nom }: { realisation: RealisationPublique; nom: string }) {
  const { ouvert, fermer, ouvrir } = useVisionneuse();
  const carte = useRef<HTMLButtonElement>(null);
  const premiere = r.photos[0];
  if (!premiere) return null;
  const details = ligneDetailsRealisation(r);
  const libelle = `${r.titre} : voir ${r.photos.length > 1 ? `les ${r.photos.length} photos` : "la photo"}`;
  return (
    <figure className="pe-vedette" data-chantier={r.id}>
      <button type="button" ref={carte} className="pe-vedette-photo" tabIndex={-1} onClick={() => ouvrir(carte.current)} aria-label={libelle}>
        <Photo photo={premiere} alt="" sizes="(min-width: 900px) 64vw, 100vw" />
        {r.exemple ? <span className="pe-chantier-exemple">Exemple</span> : null}
      </button>
      <figcaption className="pe-aa-vedette-texte">
        <h3>{r.titre}</h3>
        {details ? <p className="pe-aa-vedette-details">{details}</p> : null}
        {r.descriptif ? <p className="pe-aa-vedette-descriptif">{r.descriptif}</p> : null}
        <button type="button" className="pe-aa-vedette-photos" onClick={() => ouvrir(carte.current)}>
          <Images size={17} aria-hidden="true" /> {r.exemple ? "Voir l’exemple" : r.photos.length > 1 ? `Voir les ${r.photos.length} photos du chantier` : "Voir la photo du chantier"}
        </button>
      </figcaption>
      {ouvert && typeof document !== "undefined" ? <Visionneuse realisation={r} nom={nom} hote={ouvert.hote} depart={ouvert.depart} fermer={fermer} /> : null}
    </figure>
  );
}

/**
 * Un lien touché dans l'aperçu de « Mon site » (Greg, 8 décembre 2026 : l'aperçu marche comme le site) : une rubrique
 * (« #contact »…) est gérée par le site lui-même (`SuiviDefilement`) ; un appel, un e-mail, un lien vers un autre site
 * marchent comme en ligne ; une page de Mobiiz (mentions légales, confidentialité) s'ouvre dans un nouvel onglet, pour ne
 * jamais quitter l'éditeur.
 */
export function lienDeLApercu(e: React.MouseEvent) {
  const a = (e.target as Element | null)?.closest?.("a");
  const href = a?.getAttribute("href");
  if (!a || !href || href.startsWith("#") || /^(tel|mailto|sms):/i.test(href) || a.getAttribute("target") === "_blank") return;
  e.preventDefault();
  window.open(href, "_blank", "noopener");
}

/** Un toucher qui commence dans le carrousel des chantiers ou la visionneuse leur appartient (jamais un changement de modèle). */
export const gesteDuSite = (cible: EventTarget | null) => !!(cible as Element | null)?.closest?.(".pe-chantiers, .pe-visionneuse, .pe-menu-tel, .pe-aa");

/** Le style écrit sur la racine du site (couleurs du modèle), relu pour habiller la visionneuse. */
function styleDe(texte: string | undefined): React.CSSProperties | undefined {
  if (!texte) return undefined;
  const style: Record<string, string> = {};
  for (const regle of texte.split(";")) {
    const i = regle.indexOf(":");
    if (i <= 0) continue;
    const nom = regle.slice(0, i).trim();
    const valeur = regle.slice(i + 1).trim();
    if (!nom) continue;
    style[nom.startsWith("--") ? nom : nom.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())] = valeur;
  }
  return style as React.CSSProperties;
}

/**
 * Les chantiers (modèle de Greg, 17 novembre 2026) : quatre d'abord, puis « Voir toutes nos réalisations » quand il y en a
 * davantage ; le bouton n'existe que s'il montre vraiment quelque chose de plus. Depuis le 8 décembre 2026 (Greg), un
 * carrousel dans les 10 modèles : 1 à la fois sur téléphone, 2 sur tablette, 3 sur ordinateur (`vitrines-agence.css`).
 */
export const CHANTIERS_VISIBLES = 4;
/** Passe 2026 : la galerie montre six chantiers d'abord (deux rangées de trois sur ordinateur). */
export const CHANTIERS_VISIBLES_2026 = 6;
export function ListeChantiers({ realisations, nom, titre, vedettePhoto = false }: { realisations: RealisationPublique[]; nom: string; titre: React.ReactNode; /** Passe 2026 : sans avant / après, le premier chantier est en vedette (dès qu'il y en a quatre). */ vedettePhoto?: boolean }) {
  const [tout, setTout] = useState(false);
  const [vu, setVu] = useState(0);
  // Le premier avant / après en vedette (un seul) ; les autres chantiers dans le carrousel (10 décembre 2026).
  const partage = vedetteEtCarrousel(realisations);
  const vedette = partage.vedette;
  // PASSE 2026 (« un chantier en vedette, les autres en galerie ») : sans avant / après, le premier chantier qui a une photo
  // prend la vedette, en grand avec son texte, dès qu'il y a au moins quatre chantiers (il en reste alors trois en
  // galerie, une rangée entière sur ordinateur) ; avec moins, ils restent tous en cartes.
  const premier = vedettePhoto && !vedette && partage.carrousel.length >= 4 ? (partage.carrousel.find((r) => r.photos.length > 0) ?? null) : null;
  const carrousel = premier ? partage.carrousel.filter((r) => r !== premier) : partage.carrousel;
  const visibles = vedettePhoto ? CHANTIERS_VISIBLES_2026 : CHANTIERS_VISIBLES;
  // Combien de chantiers tiennent à l'écran (1 téléphone, 2 tablette, 3 ordinateur) : un point par position du carrousel.
  const [parVue, setParVue] = useState(1);
  const liste = useRef<HTMLUListElement>(null);
  const montres = tout ? carrousel : carrousel.slice(0, visibles);
  const reste = carrousel.length - visibles;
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
      {vedette ? <VedetteAvantApres realisation={vedette} nom={nom} /> : premier ? <VedetteChantier realisation={premier} nom={nom} /> : null}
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
