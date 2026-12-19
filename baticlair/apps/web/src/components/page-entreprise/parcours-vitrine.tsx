"use client";

import { ArrowLeft, ArrowRight, Check, Eye } from "lucide-react";
import { ApercuGlissable } from "./apercu-glissable";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { ContenuPage } from "@baticlair/domain/page-entreprise";
import { BarreModeles } from "./barre-modeles";
import { gesteDuSite, lienDeLApercu } from "./navigation";
import { VuePage } from "./vue-page";

/**
 * PARCOURS EN 8 ÉTAPES (Greg, 6 décembre 2026 ; avant, 7 étapes, le logo rangé dans « Photos » et « À propos » pour les
 * textes). On REGARDE quand on choisit un style (Modèle, Couleurs : un petit téléphone montre le site), on ÉCRIT quand on
 * remplit son contenu (Logo à Contact : une étape en plein écran, une chose à la fois), et on VOIT son site à tout moment
 * (« Voir mon site », à chaque étape, ouvert pile sur la zone de l'étape). La fin dit « Ton site est prêt ».
 */
export const ETAPES_VITRINE = [
  ["modeles", "Modèle"], ["couleurs", "Couleurs"], ["logo", "Logo"], ["apropos", "Textes"],
  ["photos", "Photos"], ["prestations", "Prestations"], ["chantiers", "Chantiers"],
  // Facultative (Greg, 11 décembre 2026) : « Passer » à côté de « Suivant ».
  ["reseaux", "Réseaux"], ["contact", "Contact"],
] as const;

export type EtapeVitrine = (typeof ETAPES_VITRINE)[number][0];

/** Le titre d'une étape en plein écran (téléphone). */
const TITRES: Record<EtapeVitrine, string> = {
  modeles: "Choisis ton modèle", couleurs: "Choisis tes couleurs", logo: "Ton logo", apropos: "Les textes de ton site",
  photos: "Tes photos", prestations: "Tes prestations", chantiers: "Tes chantiers", reseaux: "Tes réseaux", contact: "Ton contact",
};

/** La zone du site que montre « Voir mon site » pour chaque étape (la même dans les dix modèles). */
const ZONES: Record<EtapeVitrine, string | null> = {
  modeles: null, couleurs: null, logo: ".pe-entete .pe-marque", apropos: "#pe-titre", photos: "#accueil",
  prestations: "#prestations", chantiers: "#realisations", reseaux: "#contact", contact: "#contact",
};

const bouton = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-bold sm:px-3 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2";
const primaire = `${bouton} bg-[#FED206] text-[#17150F]`;
const grandBouton = "inline-flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 text-[15px] font-extrabold focus-visible:outline-2 focus-visible:outline-offset-2";

function useEcranLarge() {
  const [large, setLarge] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const suivre = () => setLarge(m.matches);
    m.addEventListener("change", suivre);
    return () => m.removeEventListener("change", suivre);
  }, []);
  return large;
}

export function ParcoursVitrine({ etape, contenu, modeles, panneaux, statut, adresse, resteARemplacer, onEtape, onModele, onAnnuler, libelleAnnuler = "Annuler l'essai", onPublier, onRetour, onTerminer, dejaVues = 0 }: {
  etape: EtapeVitrine;
  contenu: ContenuPage;
  modeles: readonly { id: string; nom: string }[];
  panneaux: Record<Exclude<EtapeVitrine, "modeles">, ReactNode>;
  statut: ReactNode;
  /** L'adresse du site (écran « Ton site est prêt »). */
  adresse: string;
  /** Ce qui reste à remplacer (exemples), dit à la fin ; null quand il ne reste rien. */
  resteARemplacer: string | null;
  onEtape: (etape: EtapeVitrine) => void;
  onModele: (id: string) => void;
  onAnnuler: (() => void) | null;
  /** « Annuler » défait le dernier essai (modèle, couleur), jamais une étape : son libellé le dit. */
  libelleAnnuler?: string;
  onPublier: () => void;
  onRetour: () => void;
  /** « Retour à Mon site » à la fin (Greg, 6 décembre 2026) : l'écran à barre latérale, brouillon gardé. */
  onTerminer?: () => void;
  /** L'étape la plus loin déjà vue (0 à 7) : un site commencé ou publié a toutes ses étapes en accès direct. */
  dejaVues?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cadre, setCadre] = useState<HTMLDivElement | null>(null);
  const site = useRef<HTMLDivElement>(null);
  const geste = useRef<{ x: number; y: number } | null>(null);
  const large = useEcranLarge();
  const [index, setIndex] = useState(() => Math.max(0, modeles.findIndex((m) => m.id === contenu.modele)));
  // Le sens du dernier changement de modèle : le site arrive du côté où l'on a glissé (Greg, 8 décembre 2026).
  const [sens, setSens] = useState<1 | -1>(1);
  const [fin, setFin] = useState(false);
  // « Voir mon site » : null fermé ; sinon la zone à montrer (null = le haut du site).
  const [voir, setVoir] = useState<{ zone: string | null } | null>(null);
  const [telephone, setTelephone] = useState(() => !window.matchMedia("(min-width: 1024px)").matches);
  const position = Math.max(0, ETAPES_VITRINE.findIndex(([id]) => id === etape));
  const rubrique = ETAPES_VITRINE[position]![1];
  const suivante = ETAPES_VITRINE[position + 1];
  const precedente = position > 0 ? ETAPES_VITRINE[position - 1] : undefined;
  // Les étapes déjà vues (retour de Greg sur iPhone, 5 décembre 2026) : leurs numéros se touchent pour y revenir.
  const [plusLoin, setPlusLoin] = useState(() => Math.max(position, dejaVues));
  if (position > plusLoin) setPlusLoin(position);
  const [largeur, setLargeur] = useState(0);
  const modele = modeles[index];
  const choix = etape === "modeles" && !!modele;
  const afficher = choix ? { ...contenu, modele: modele.id as ContenuPage["modele"] } : contenu;
  // Téléphone et tablette : Modèle et Couleurs se REGARDENT (le petit téléphone), le reste s'ÉCRIT (plein écran).
  const regarder = !large && (etape === "modeles" || etape === "couleurs") && !fin;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const viewport = window.visualViewport;
    const redimensionner = () => {
      if (viewport && viewport.scale === 1 && window.innerHeight - viewport.height > 100) {
        element?.style.setProperty("--hauteur-editeur", `${Math.round(viewport.height)}px`);
      } else {
        element?.style.removeProperty("--hauteur-editeur");
      }
    };
    viewport?.addEventListener("resize", redimensionner);
    return () => {
      viewport?.removeEventListener("resize", redimensionner);
      element?.close();
    };
  }, []);

  useEffect(() => {
    if (!cadre) return;
    const o = new ResizeObserver(() => setLargeur(cadre.clientWidth));
    o.observe(cadre);
    return () => o.disconnect();
  }, [cadre]);

  // « ‹ Revenir à l'étape » et le retour du navigateur font la même chose : « Voir mon site » a sa place dans l'historique.
  useEffect(() => {
    const suivre = () => {
      if (!(window.history.state as { voirSite?: boolean } | null)?.voirSite) setVoir(null);
    };
    window.addEventListener("popstate", suivre);
    return () => window.removeEventListener("popstate", suivre);
  }, []);

  const ouvrirSite = useCallback((zone: string | null) => {
    window.history.pushState({ ...((window.history.state as object | null) ?? {}), voirSite: true }, "");
    setVoir({ zone });
  }, []);
  const revenir = useCallback(() => {
    if ((window.history.state as { voirSite?: boolean } | null)?.voirSite) window.history.back();
    else setVoir(null);
  }, []);

  // Le site s'ouvre pile sur la zone de l'étape, encadrée de jaune un instant.
  useEffect(() => {
    if (!voir) return;
    const conteneur = site.current;
    if (!conteneur) return;
    conteneur.scrollTo({ top: 0 });
    if (!voir.zone) return;
    let retrait: ReturnType<typeof setTimeout> | undefined;
    const cadreImage = requestAnimationFrame(() => {
      const cible = conteneur.querySelector<HTMLElement>(voir.zone!);
      if (!cible) return;
      const haut = cible.getBoundingClientRect().top - conteneur.getBoundingClientRect().top + conteneur.scrollTop;
      conteneur.scrollTo({ top: Math.max(0, haut - 16) });
      cible.dataset.zoneEtape = "";
      retrait = setTimeout(() => { delete cible.dataset.zoneEtape; }, 1400);
    });
    return () => {
      cancelAnimationFrame(cadreImage);
      if (retrait) clearTimeout(retrait);
      conteneur.querySelectorAll<HTMLElement>("[data-zone-etape]").forEach((e) => { delete e.dataset.zoneEtape; });
    };
  }, [voir]);

  function defiler(pas: number) {
    setSens(pas > 0 ? 1 : -1);
    setIndex((i) => Math.min(modeles.length - 1, Math.max(0, i + pas)));
    cadre?.scrollTo({ top: 0 });
  }
  function allerAuModele(i: number) {
    if (i === index) return;
    setSens(i > index ? 1 : -1);
    setIndex(i);
    cadre?.scrollTo({ top: 0 });
  }

  function changerEtape(id: EtapeVitrine) {
    if (id === "modeles") setIndex(Math.max(0, modeles.findIndex((m) => m.id === contenu.modele)));
    setFin(false);
    onEtape(id);
    // Ordinateur : l'aperçu à côté suit l'étape.
    const zone = ZONES[id];
    const cible = zone && cadre?.querySelector<HTMLElement>(zone === ".pe-entete .pe-marque" ? "#accueil" : zone);
    if (cible) cible.scrollIntoView({ block: "start" });
    else cadre?.scrollTo({ top: 0 });
  }

  // Les numéros 1 à 8 : l'étape en cours marquée, une étape déjà vue se touche, une étape pas encore vue est grisée.
  const numeros = (
    <ol aria-label="Étapes" className="flex items-center gap-1">
      {ETAPES_VITRINE.map(([id, label], i) => (
        <li key={id}>
          <button
            type="button"
            aria-label={`Étape ${i + 1} : ${label}`}
            aria-current={i === position && !fin ? "step" : undefined}
            disabled={i > plusLoin || (i === position && !fin)}
            onClick={() => changerEtape(id)}
            className={`relative grid size-8 place-items-center rounded-full text-[13px] font-extrabold tabular-nums after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 ${i === position && !fin ? "bg-[#FED206] text-[#17150F]" : i <= plusLoin ? "border border-line bg-surface text-ink" : "text-muted opacity-50"}`}
          >
            {i + 1}
          </button>
        </li>
      ))}
    </ol>
  );

  // « Précédent » revient à l'étape d'avant sans rien défaire ; « Suivant » après Contact mène à « Ton site est prêt ».
  const navigation = (
    <div className="flex items-center gap-2">
      {precedente ? (
        <button type="button" className={`${grandBouton} border border-line bg-surface`} onClick={() => changerEtape(precedente[0])}>
          <ArrowLeft size={17} aria-hidden="true" /> Précédent
        </button>
      ) : null}
      {choix ? (
        <button type="button" className={`${grandBouton} bg-[#FED206] text-[#17150F]`} onClick={() => { onModele(modele.id); changerEtape("couleurs"); }}>Choisir ce modèle</button>
      ) : suivante ? (
        <>
          {/* L'étape « Réseaux » est facultative : « Passer » mène à la suivante sans rien changer. */}
          {etape === "reseaux" ? <button type="button" className={`${grandBouton} border border-line bg-surface`} onClick={() => changerEtape(suivante[0])}>Passer</button> : null}
          <button type="button" className={`${grandBouton} bg-[#FED206] text-[#17150F]`} onClick={() => changerEtape(suivante[0])}>Suivant <ArrowRight size={17} aria-hidden="true" /></button>
        </>
      ) : (
        <button type="button" className={`${grandBouton} bg-[#FED206] text-[#17150F]`} onClick={() => setFin(true)}>Suivant <ArrowRight size={17} aria-hidden="true" /></button>
      )}
    </div>
  );
  const annuler = onAnnuler ? <button type="button" className={`${bouton} self-center text-muted underline underline-offset-2`} onClick={onAnnuler}>{libelleAnnuler}</button> : null;

  // Le choix du modèle sur ordinateur : les flèches (sur téléphone et tablette, la barre noire des modèles, `BarreModeles`).
  const choixModele = modele ? (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2" aria-live="polite">
        <p className="text-xs text-muted">{modele.nom} · Modèle {index + 1} sur {modeles.length}</p>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" className={`${bouton} border border-line disabled:opacity-30`} aria-label="Modèle précédent" onClick={() => defiler(-1)} disabled={index === 0}><ArrowLeft size={18} aria-hidden="true" /></button>
        <p className="flex-1 text-center font-bold">{modele.nom}</p>
        <button type="button" className={`${bouton} border border-line disabled:opacity-30`} aria-label="Modèle suivant" onClick={() => defiler(1)} disabled={index === modeles.length - 1}><ArrowRight size={18} aria-hidden="true" /></button>
      </div>
    </div>
  ) : null;

  // Le bord du modèle voisin, qui dépasse de chaque côté de l'aperçu (Greg, 9 décembre 2026) : le même site, l'autre modèle.
  const voisinDuModele = (petit: boolean, pas: 1 | -1) => {
    const m = modeles[index + pas];
    if (!m) return null;
    return (
      <div style={petit && largeur > 0 ? { width: 390, zoom: largeur / 390 } : { width: 1200 }}>
        <VuePage contenu={{ ...contenu, modele: m.id as ContenuPage["modele"] }} apercu />
      </div>
    );
  };
  const apercuSite = (classe: string, petit: boolean) => (
    <div ref={setCadre} tabIndex={0} aria-label="Aperçu de la vitrine" data-testid="parcours-vitrine-apercu"
      className={`touch-pan-y overflow-auto overscroll-contain bg-white ${classe}`}
      onClickCapture={lienDeLApercu}
      onKeyDown={(e) => {
        if (!choix || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        defiler(e.key === "ArrowRight" ? 1 : -1);
      }}
      onTouchStart={(e) => {
        const t = e.touches[0];
        geste.current = choix && e.touches.length === 1 && t && !gesteDuSite(e.target) ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const debut = geste.current;
        geste.current = null;
        const finGeste = e.changedTouches[0];
        if (!debut || !finGeste) return;
        const dx = finGeste.clientX - debut.x;
        if (Math.abs(dx) >= 55 && Math.abs(dx) > 1.4 * Math.abs(finGeste.clientY - debut.y)) defiler(dx < 0 ? 1 : -1);
      }}>
      {/* Le petit téléphone dessine le site à 390 px, réduit par `zoom` (jamais `transform` : Safari figeait la barre). */}
      <div key={choix ? `m-${index}` : "site"} className={choix ? "modele-arrive" : undefined} style={{ ...(petit && largeur > 0 ? { width: 390, zoom: largeur / 390 } : {}), "--modele-dx": `${sens * 36}px` } as React.CSSProperties}>
        <VuePage contenu={afficher} apercu />
      </div>
    </div>
  );

  const ecranFin = (
    <section aria-label="Ton site est prêt" className="mx-auto grid w-full max-w-md content-start gap-4 px-4 py-6 text-center">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-[#FED206] text-[#17150F]" aria-hidden="true"><Check size={34} strokeWidth={3} /></span>
      <h2 className="text-[26px] font-extrabold leading-tight">Ton site est prêt</h2>
      <p className="text-[15px] text-muted">Regarde-le en entier, puis mets-le en ligne quand tu veux.</p>
      <p className="break-all rounded-2xl border border-line bg-surface px-3 py-3 text-[15px] font-bold">{adresse}</p>
      {resteARemplacer ? <p data-testid="fin-reste" className="rounded-2xl border border-line bg-surface px-3 py-3 text-left text-[14px]">{resteARemplacer}</p> : null}
      <button type="button" className={`${grandBouton} border border-line bg-surface`} onClick={() => ouvrirSite(null)}><Eye size={18} aria-hidden="true" /> Voir mon site complet</button>
      <button type="button" className={`${grandBouton} bg-[#FED206] text-[#17150F]`} onClick={onPublier}>Publier mon site</button>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={`${bouton} border border-line`} onClick={() => setFin(false)}><ArrowLeft size={16} aria-hidden="true" /> Contact</button>
        {onTerminer ? <button type="button" className={`${bouton} underline underline-offset-2`} onClick={onTerminer}>Retour à Mon site</button> : null}
      </div>
      <div>{statut}</div>
    </section>
  );

  const panneau = etape === "modeles" ? null : <div key={etape} className="grid gap-3 motion-safe:animate-rise">{panneaux[etape]}</div>;

  return (
    <dialog ref={dialog} data-zone-visible="" aria-label="Créer ou modifier mon site" className="fixed inset-0 m-0 h-[var(--hauteur-editeur,100dvh)] max-h-none w-full max-w-none flex-col overflow-hidden bg-ground pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink open:flex" onCancel={(event) => {
      event.preventDefault();
      if (voir) revenir();
      else onRetour();
    }}>
      <h1 className="sr-only">Mon site</h1>
      {/* L'en-tête (Greg, 11 décembre 2026) : la même hauteur pour les trois boutons, une vraie marge à droite (avant :
          « Publier » collé au bord de l'écran). */}
      <header className="flex shrink-0 items-center justify-between gap-2 bg-ground px-3 pt-2 pb-1 sm:px-5">
        <button type="button" className={`${bouton} -ml-1 px-2`} onClick={onRetour}><ArrowLeft size={17} aria-hidden="true" /> Retour</button>
        <span className="flex items-center gap-2">
          {/* « Voir mon site » à toutes les étapes (Greg, 6 décembre 2026) : remplace « Aperçu ». */}
          <button type="button" className={`${bouton} border border-line bg-surface px-3`} onClick={() => ouvrirSite(fin ? null : ZONES[etape])}><Eye size={16} aria-hidden="true" /> Voir mon site</button>
          <button type="button" className={`${primaire} px-4`} onClick={onPublier}>Publier</button>
        </span>
      </header>
      <div className="flex shrink-0 items-center justify-center border-b border-line px-2 py-1.5">
        {numeros}
        <span className="sr-only">{fin ? "Fin du parcours" : `Étape ${position + 1} sur ${ETAPES_VITRINE.length}`}</span>
      </div>

      {fin && !large ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{ecranFin}</div>
      ) : regarder ? (
        // ON REGARDE : le petit téléphone en haut, la bande de choix en bas ; chaque toucher change le téléphone.
        <>
          {/* Le téléphone seul au centre (Greg, 11 décembre 2026 : « bizarre visuellement ») : les modèles voisins derrière lui,
              les flèches dans les marges ; rien n'est posé sur le site. */}
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 pt-3 pb-4">
            <ApercuGlissable variante="appareil" actif={choix} index={index} total={modeles.length} onPas={defiler} voisin={(pas) => voisinDuModele(true, pas)}>
              <div className="flex aspect-[390/844] h-full max-h-full max-w-[calc(100vw-120px)] rounded-[36px] bg-[#111111] p-[5px] shadow-[0_28px_50px_-22px_rgba(17,17,17,0.55),0_0_0_1px_rgba(17,17,17,0.08)]">
                {apercuSite("h-full w-full rounded-[31px]", true)}
              </div>
            </ApercuGlissable>
          </div>
          {etape === "modeles" && modele ? (
            // La barre noire des modèles (Greg, 8 décembre 2026), la même que dans la rubrique « Modèles » de Mon site.
            <BarreModeles
              id="reglages-parcours-vitrine"
              ariaLabel={rubrique}
              nomGroupe="Modèles"
              modeles={modeles}
              index={index}
              onChoisir={allerAuModele}
              onAction={() => { onModele(modele.id); changerEtape("couleurs"); }}
              bas={annuler}
              className="shrink-0 -mb-[env(safe-area-inset-bottom)]"
            />
          ) : (
            <section aria-label={rubrique} className="flex max-h-[46dvh] shrink-0 flex-col gap-2 rounded-t-3xl border-t border-line bg-ground px-3 pt-3 pb-2">
              <div id="reglages-parcours-vitrine" className="min-h-0 overflow-y-auto overscroll-contain">
                {panneau}
              </div>
              {annuler}
              {navigation}
            </section>
          )}
        </>
      ) : !large ? (
        // ON ÉCRIT : l'étape en plein écran, un grand titre, une seule chose à la fois, pas d'aperçu pendant la saisie.
        <section aria-label={rubrique} className="flex min-h-0 flex-1 flex-col">
          <div id="reglages-parcours-vitrine" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-4">
            <h2 className="mb-3 text-[26px] font-extrabold leading-tight">{TITRES[etape]}</h2>
            {panneau}
          </div>
          <footer className="grid shrink-0 gap-1 border-t border-line px-3 pt-2 pb-2">
            {annuler}
            {navigation}
            <div className="px-1">{statut}</div>
          </footer>
        </section>
      ) : (
        // Ordinateur : la logique d'avant, l'aperçu à côté qui suit l'étape.
        <div className="flex min-h-0 flex-1 flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 justify-center overflow-hidden">
            <ApercuGlissable actif={choix} index={index} total={modeles.length} onPas={defiler} voisin={(pas) => voisinDuModele(false, pas)}>
              {apercuSite("h-full w-full", false)}
            </ApercuGlissable>
          </div>
          <section aria-label={fin ? "Fin du parcours" : rubrique} className="flex min-h-0 w-[min(34vw,380px)] shrink-0 flex-col border-l border-line bg-ground">
            {fin ? (
              <div className="min-h-0 flex-1 overflow-y-auto">{ecranFin}</div>
            ) : (
              <>
                <div id="reglages-parcours-vitrine" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
                  <h2 className="mb-3 text-xl font-extrabold">{TITRES[etape]}</h2>
                  {etape === "modeles" ? choixModele : panneau}
                </div>
                <footer className="grid shrink-0 gap-1.5 border-t border-line px-3 py-2">
                  {annuler}
                  {navigation}
                </footer>
                <div className="px-3">{statut}</div>
              </>
            )}
          </section>
        </div>
      )}

      {voir ? (
        // « VOIR MON SITE » : le site en plein écran, pile sur la zone de l'étape ; le parcours reste monté dessous (rien n'est perdu).
        <div role="region" aria-label="Mon site en plein écran" className="absolute inset-0 z-30 flex flex-col bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-ground px-2 py-1">
            <button type="button" className={`${bouton} bg-ink px-3 text-ground`} onClick={revenir}>
              <ArrowLeft size={17} aria-hidden="true" /> {fin ? "Revenir à la fin" : `Revenir à l'étape ${rubrique}`}
            </button>
            {large ? (
              <div className="flex gap-1" role="group" aria-label="Format du site">
                <button type="button" aria-pressed={telephone} className={`${bouton} ${telephone ? "bg-ink text-ground" : ""}`} onClick={() => setTelephone(true)}>Téléphone</button>
                <button type="button" aria-pressed={!telephone} className={`${bouton} ${!telephone ? "bg-ink text-ground" : ""}`} onClick={() => setTelephone(false)}>Ordinateur</button>
              </div>
            ) : null}
          </div>
          <div className="flex min-h-0 flex-1 justify-center bg-[#e9e6df]">
            <div ref={site} data-testid="parcours-voir-site" className={`h-full w-full overflow-auto overscroll-contain bg-white ${large && telephone ? "max-w-[390px]" : ""}`}
              onClickCapture={lienDeLApercu}>
              <VuePage contenu={contenu} apercu />
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
