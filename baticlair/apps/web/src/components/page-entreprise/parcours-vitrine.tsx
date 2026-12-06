"use client";

import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ContenuPage } from "@baticlair/domain/page-entreprise";
import { VuePage } from "./vue-page";

export const ETAPES_VITRINE = [
  ["modeles", "Modèles"], ["couleurs", "Couleurs"], ["photos", "Photos"],
  ["prestations", "Prestations"], ["chantiers", "Chantiers"], ["apropos", "À propos"], ["contact", "Contact"],
] as const;

export type EtapeVitrine = (typeof ETAPES_VITRINE)[number][0];

const bouton = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-bold sm:px-3 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2";
const primaire = `${bouton} bg-[#FED206] text-[#17150F]`;

export function ParcoursVitrine({ etape, contenu, modeles, panneaux, statut, onEtape, onModele, onAnnuler, libelleAnnuler = "Annuler l'essai", onPublier, onRetour, onTerminer, dejaVues = 0 }: {
  etape: EtapeVitrine;
  contenu: ContenuPage;
  modeles: readonly { id: string; nom: string }[];
  panneaux: Record<Exclude<EtapeVitrine, "modeles">, ReactNode>;
  statut: ReactNode;
  onEtape: (etape: EtapeVitrine) => void;
  onModele: (id: string) => void;
  onAnnuler: (() => void) | null;
  /** « Annuler » défait le dernier essai (modèle, couleur), jamais une étape : son libellé le dit. */
  libelleAnnuler?: string;
  onPublier: () => void;
  onRetour: () => void;
  /** « Terminer » à la dernière étape (Greg, 6 décembre 2026) : retour à l'écran à barre latérale, brouillon gardé. */
  onTerminer?: () => void;
  /** L'étape la plus loin déjà vue (0 à 6) : un site commencé ou publié a toutes ses étapes en accès direct. */
  dejaVues?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cadre = useRef<HTMLDivElement>(null);
  const geste = useRef<{ x: number; y: number } | null>(null);
  const poignee = useRef<number | null>(null);
  const poigneeGlissee = useRef(false);
  const [index, setIndex] = useState(() => Math.max(0, modeles.findIndex((m) => m.id === contenu.modele)));
  const [replie, setReplie] = useState(false);
  const [apercu, setApercu] = useState(false);
  const [telephone, setTelephone] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const position = Math.max(0, ETAPES_VITRINE.findIndex(([id]) => id === etape));
  const rubrique = ETAPES_VITRINE[position]![1];
  const suivante = ETAPES_VITRINE[position + 1];
  const precedente = position > 0 ? ETAPES_VITRINE[position - 1] : undefined;
  // Les étapes déjà vues (retour de Greg sur iPhone, 5 décembre 2026) : leurs numéros se touchent pour y revenir.
  // Greg, 6 décembre 2026 : les numéros servent aussi d'accès direct à chaque rubrique, après la première publication.
  const [plusLoin, setPlusLoin] = useState(() => Math.max(position, dejaVues));
  if (position > plusLoin) setPlusLoin(position);
  const [largeur, setLargeur] = useState(0);
  const modele = modeles[index];
  const choix = etape === "modeles" && !!modele;
  const afficher = choix && !apercu ? { ...contenu, modele: modele.id as ContenuPage["modele"] } : contenu;
  const formatTelephone = apercu && telephone;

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
    const element = cadre.current;
    if (!element) return;
    const o = new ResizeObserver(() => setLargeur(element.clientWidth));
    o.observe(element);
    return () => o.disconnect();
  }, []);

  function defiler(pas: number) {
    setIndex((i) => Math.min(modeles.length - 1, Math.max(0, i + pas)));
    cadre.current?.scrollTo({ top: 0 });
  }

  function changerEtape(id: EtapeVitrine) {
    if (id === "modeles") setIndex(Math.max(0, modeles.findIndex((m) => m.id === contenu.modele)));
    setReplie(false);
    onEtape(id);
    const ancre = { prestations: "prestations", chantiers: "realisations", apropos: "a-propos", contact: "contact" }[id as "prestations" | "chantiers" | "apropos" | "contact"];
    const cible = ancre && cadre.current?.querySelector<HTMLElement>(`#${ancre}`);
    if (cible) cible.scrollIntoView({ block: "start" });
    else cadre.current?.scrollTo({ top: 0 });
  }

  // Les numéros 1 à 7 : l'étape en cours marquée, une étape déjà vue se touche, une étape pas encore vue est grisée.
  const numeros = (
    <ol aria-label="Étapes" className="flex items-center gap-1">
      {ETAPES_VITRINE.map(([id, label], i) => (
        <li key={id}>
          <button
            type="button"
            aria-label={`Étape ${i + 1} : ${label}`}
            aria-current={i === position ? "step" : undefined}
            disabled={i > plusLoin || i === position}
            onClick={() => changerEtape(id)}
            className={`grid size-8 place-items-center rounded-full text-[13px] font-extrabold tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 ${i === position ? "bg-[#FED206] text-[#17150F]" : i <= plusLoin ? "border border-line bg-surface text-ink" : "text-muted opacity-50"}`}
          >
            {i + 1}
          </button>
        </li>
      ))}
    </ol>
  );

  const selecteur = (
    <label className="text-sm font-bold">
      <span className="sr-only">Rubriques</span>
      <select className="min-h-11 rounded-xl border border-line bg-surface px-2" value="" onChange={(e) => changerEtape(e.target.value as EtapeVitrine)}>
        <option value="" disabled>Rubriques</option>
        {ETAPES_VITRINE.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select>
    </label>
  );

  return (
    <dialog ref={dialog} aria-label="Créer ou modifier mon site" className="fixed inset-0 m-0 h-[var(--hauteur-editeur,100dvh)] max-h-none w-full max-w-none flex-col overflow-hidden bg-ground pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink open:flex" onCancel={(event) => {
      event.preventDefault();
      if (apercu) setApercu(false);
      else onRetour();
    }}>
      <h1 className="sr-only">Mon site</h1>
      <header className="flex shrink-0 items-center justify-between gap-1 border-b border-line bg-ground px-2 py-1 sm:px-5">
        <button type="button" className={bouton} onClick={apercu ? () => setApercu(false) : onRetour}><ArrowLeft size={17} aria-hidden="true" /> Retour</button>
        {apercu ? (
          <div className="flex gap-1" role="group" aria-label="Format du site">
            <button type="button" aria-pressed={telephone} className={`${bouton} ${telephone ? "bg-ink text-ground" : ""}`} onClick={() => setTelephone(true)}>Téléphone</button>
            <button type="button" aria-pressed={!telephone} className={`${bouton} ${!telephone ? "bg-ink text-ground" : ""}`} onClick={() => setTelephone(false)}>Ordinateur</button>
          </div>
        ) : (
          <>
            {/* Un seul bouton « Aperçu » (Greg, 6 décembre 2026) : l'ancien interrupteur « Modifier / Aperçu » rappelait l'éditeur
                supprimé, et « Modifier » n'était qu'une étiquette. */}
            <button type="button" className={`${bouton} border border-line`} onClick={() => setApercu(true)}>Aperçu</button>
            <button type="button" className={primaire} onClick={onPublier}>Publier</button>
          </>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 justify-center overflow-hidden">
          <div ref={cadre} tabIndex={0} aria-label="Aperçu de la vitrine" data-testid="parcours-vitrine-apercu"
            className={`w-full touch-pan-y overflow-auto overscroll-contain bg-white [transform:translateZ(0)] ${formatTelephone ? "max-w-[390px]" : ""}`}
            onKeyDown={(e) => {
              if (apercu || !choix || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
              e.preventDefault();
              defiler(e.key === "ArrowRight" ? 1 : -1);
            }}
            onTouchStart={(e) => {
              const t = e.touches[0];
              geste.current = choix && !apercu && e.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
            }}
            onTouchEnd={(e) => {
              const debut = geste.current;
              geste.current = null;
              const fin = e.changedTouches[0];
              if (!debut || !fin) return;
              const dx = fin.clientX - debut.x;
              if (Math.abs(dx) >= 55 && Math.abs(dx) > 1.4 * Math.abs(fin.clientY - debut.y)) defiler(dx < 0 ? 1 : -1);
            }}
            onClickCapture={(e) => {
              const lien = (e.target as Element).closest("a");
              if (!lien) return;
              e.preventDefault();
              const ancre = lien.getAttribute("href");
              if (ancre?.startsWith("#") && ancre.length > 1) cadre.current?.querySelector(`#${CSS.escape(ancre.slice(1))}`)?.scrollIntoView();
            }}>
            <div inert={!apercu} aria-hidden={!apercu || undefined} style={apercu && !telephone && largeur > 0 && largeur < 960 ? { width: 960, zoom: largeur / 960 } : undefined}>
              <VuePage contenu={afficher} apercu />
            </div>
          </div>
        </div>
        {/* Le panneau reste monté pendant l'aperçu (caché) : ce qui vient d'être tapé n'est jamais perdu. */}
        {!choix ? (
          <section hidden={apercu} aria-label={rubrique} className={`flex min-h-0 shrink-0 flex-col border-t border-line bg-ground lg:w-[min(34vw,380px)] lg:border-t-0 lg:border-l ${replie ? "" : "max-h-[47dvh] lg:max-h-none"}`}>
            <div className="flex shrink-0 items-center justify-between gap-2 px-2 pt-1.5 sm:px-3">
              <button type="button" aria-controls="reglages-parcours-vitrine" aria-expanded={!replie} className={`${bouton} touch-none`}
                onPointerDown={(e) => { poignee.current = e.clientY; poigneeGlissee.current = false; e.currentTarget.setPointerCapture(e.pointerId); }}
                onPointerCancel={() => { poignee.current = null; }}
                onPointerUp={(e) => {
                  const debut = poignee.current;
                  poignee.current = null;
                  if (debut !== null && Math.abs(e.clientY - debut) >= 25) {
                    poigneeGlissee.current = true;
                    setReplie(e.clientY > debut);
                  }
                }}
                onClick={(e) => { if (!poigneeGlissee.current || e.detail === 0) setReplie((v) => !v); }}><ChevronDown size={16} aria-hidden="true" className={replie ? "rotate-180" : ""} /> {rubrique}</button>
              {selecteur}
            </div>
            <div id="reglages-parcours-vitrine" hidden={replie} className="min-h-0 overflow-y-auto overscroll-contain px-3 py-2">
              <div key={etape} className="grid gap-3 motion-safe:animate-rise">{panneaux[etape as Exclude<EtapeVitrine, "modeles">]}</div>
            </div>
            <footer className="flex shrink-0 flex-col gap-1.5 border-t border-line px-3 py-1.5">
              <div className="flex items-center justify-between gap-2">
                {numeros}
                <span className="sr-only">Étape {position + 1} sur 7</span>
              </div>
              <div className="flex items-center justify-between gap-1">
                {/* « Précédent » revient à l'étape d'avant sans rien défaire : le brouillon reste tel quel. */}
                {precedente ? (
                  <button type="button" className={`${bouton} border border-line`} onClick={() => changerEtape(precedente[0])}>
                    <ArrowLeft size={16} aria-hidden="true" /> Précédent
                  </button>
                ) : <span />}
                {onAnnuler ? <button type="button" className={`${bouton} text-muted underline underline-offset-2`} onClick={onAnnuler}>{libelleAnnuler}</button> : null}
                {suivante ? <button type="button" className={primaire} onClick={() => changerEtape(suivante[0])}>Suivant <ArrowRight size={16} aria-hidden="true" /></button> : (
                  <span className="flex items-center gap-1">
                    {onTerminer ? <button type="button" className={`${bouton} border border-line`} onClick={onTerminer}>Terminer</button> : null}
                    <button type="button" className={primaire} onClick={onPublier}>Publier</button>
                  </span>
                )}
              </div>
            </footer>
            <div className="px-3">{statut}</div>
          </section>
        ) : null}
      </div>
      {!apercu && choix ? (
        <footer className="grid shrink-0 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-x-2 gap-y-1 rounded-t-2xl border-t border-line bg-ground px-3 py-2">
          <button type="button" className={`${bouton} border border-line disabled:opacity-30`} aria-label="Modèle précédent" onClick={() => defiler(-1)} disabled={index === 0}><ArrowLeft size={18} aria-hidden="true" /></button>
          <div className="text-center" aria-live="polite">
            <p className="font-extrabold">Choisis ton modèle</p>
            <p className="text-xs text-muted">{modele.nom} · Modèle {index + 1} sur {modeles.length} · Étape 1 sur 7</p>
          </div>
          <button type="button" className={`${bouton} border border-line disabled:opacity-30`} aria-label="Modèle suivant" onClick={() => defiler(1)} disabled={index === modeles.length - 1}><ArrowRight size={18} aria-hidden="true" /></button>
          <div className="col-span-3 flex flex-wrap items-center justify-center gap-2">{numeros}{selecteur}</div>
          <button type="button" className={`${primaire} col-span-3 mx-auto w-full max-w-lg`} onClick={() => { onModele(modele.id); changerEtape("couleurs"); }}>Choisir ce modèle</button>
        </footer>
      ) : null}
    </dialog>
  );
}
