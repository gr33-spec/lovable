"use client";

import { Archive, ArchiveRestore, Check, Mail, MailOpen, MoreHorizontal, Pin, PinOff, ShieldAlert, Trash2, Undo2 } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

/**
 * LA MESSAGERIE FAÇON OUTLOOK (Greg, 11 décembre 2026), sans refaire la page : chaque fil se glisse (à gauche : Supprimer en
 * rouge et Archiver ; à droite : Lu / Non lu), un appui long passe en sélection (cases à cocher), le menu « ··· » donne
 * Épingler, Archiver, Supprimer, Non lu, Signaler indésirable ; sur ordinateur, le survol montre Supprimer / Archiver / Lu.
 * L'état vit côté serveur (`/v1/messagerie/fils`).
 */
export type GesteFil = "supprimer" | "restaurer" | "archiver" | "desarchiver" | "epingler" | "desepingler" | "lu" | "nonlu" | "vu" | "indesirable";
export interface EtatFil {
  cle: string;
  epingle: boolean;
  archive: boolean;
  supprimeLe: string | null;
  efface: boolean;
  nonLu: boolean;
}
export type ModeDossier = "normal" | "archives" | "corbeille";
export const JOURS_CORBEILLE = 30;

interface ContexteFils {
  etats: Map<string, EtatFil>;
  mode: ModeDossier;
  selection: Set<string> | null;
  basculer: (cle: string, ouvrirSelection?: boolean) => void;
  geste: (cles: string[], g: GesteFil) => void;
}
export const FilsContexte = createContext<ContexteFils | null>(null);

/** Un retour léger au doigt, quand l'appareil sait vibrer (jamais sur iPhone : Safari n'en a pas). */
export const vibrer = () => {
  try {
    navigator.vibrate?.(12);
  } catch {
    /* rien */
  }
};

const LARGEUR_GAUCHE = 168; // Archiver + Supprimer
const LARGEUR_DROITE = 92; // Lu / Non lu

export function joursRestants(supprimeLe: string, maintenant = Date.now()) {
  return Math.max(0, JOURS_CORBEILLE - Math.floor((maintenant - new Date(supprimeLe).getTime()) / 86_400_000));
}

export function Fil({ cle, libelle, nonLu, lisible = true, indesirable = false, className = "", children }: { cle: string; libelle: string; nonLu: boolean; lisible?: boolean; indesirable?: boolean; className?: string; children: React.ReactNode }) {
  const c = useContext(FilsContexte)!;
  const etat = c.etats.get(cle);
  const selection = c.selection;
  const choisi = !!selection?.has(cle);
  const corbeille = c.mode === "corbeille";
  const archives = c.mode === "archives" || !!etat?.archive;
  const [dx, setDx] = useState(0);
  const [glisse, setGlisse] = useState(false);
  const [menu, setMenu] = useState(false);
  const boite = useRef<HTMLDivElement>(null);
  const geste = useRef<{ x: number; y: number; sens: "?" | "h" | "v"; franchi: boolean; id: number } | null>(null);
  const appuiLong = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bouge = useRef(false);

  const seuil = () => Math.max(140, (boite.current?.offsetWidth ?? 360) * 0.45);
  const arreterAppui = () => {
    if (appuiLong.current) clearTimeout(appuiLong.current);
    appuiLong.current = null;
  };
  const supprimerOuRestaurer = () => c.geste([cle], corbeille ? "restaurer" : "supprimer");
  const luNonLu = () => c.geste([cle], nonLu ? "lu" : "nonlu");
  const archiver = () => c.geste([cle], archives ? "desarchiver" : "archiver");

  const bas = (e: React.PointerEvent) => {
    // Un nouvel appui : ce qui a bougé avant (glissement, appui long) ne retient plus le prochain clic.
    if (!geste.current) bouge.current = false;
    if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("[data-hors-geste]")) return;
    geste.current = { x: e.clientX, y: e.clientY, sens: "?", franchi: false, id: e.pointerId };
    arreterAppui();
    appuiLong.current = setTimeout(() => {
      appuiLong.current = null;
      if (geste.current?.sens !== "?") return;
      bouge.current = true;
      geste.current = null;
      vibrer();
      c.basculer(cle, true);
    }, 480);
  };
  const deplace = (e: React.PointerEvent) => {
    const g = geste.current;
    if (!g || g.id !== e.pointerId) return;
    const ddx = e.clientX - g.x;
    const ddy = e.clientY - g.y;
    if (g.sens === "?") {
      if (Math.abs(ddx) > 10 && Math.abs(ddx) > Math.abs(ddy) * 1.3 && !selection) {
        g.sens = "h";
        arreterAppui();
        setGlisse(true);
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } else if (Math.abs(ddy) > 10 || Math.abs(ddx) > 10) {
        g.sens = "v";
        arreterAppui();
        return;
      } else return;
    }
    if (g.sens !== "h") return;
    bouge.current = true;
    const base = dx !== 0 && !glisse ? dx : 0;
    const largeur = boite.current?.offsetWidth ?? 360;
    const v = Math.max(-largeur * 0.9, Math.min(lisible ? largeur * 0.9 : 0, base + ddx));
    const franchi = Math.abs(v) >= seuil();
    if (franchi !== g.franchi) {
      g.franchi = franchi;
      if (franchi) vibrer();
    }
    setDx(v);
  };
  const haut = () => {
    arreterAppui();
    const g = geste.current;
    geste.current = null;
    if (!g || g.sens !== "h") return;
    setGlisse(false);
    const s = seuil();
    if (dx <= -s) {
      setDx(0);
      supprimerOuRestaurer();
    } else if (dx >= s && lisible) {
      setDx(0);
      luNonLu();
    } else if (dx < -56) setDx(-LARGEUR_GAUCHE);
    else if (dx > 56 && lisible) setDx(LARGEUR_DROITE);
    else setDx(0);
  };
  const clic = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("[data-hors-geste]")) return;
    if (bouge.current || dx !== 0) {
      bouge.current = false;
      e.preventDefault();
      e.stopPropagation();
      setDx(0);
      return;
    }
    if (selection) {
      e.preventDefault();
      e.stopPropagation();
      c.basculer(cle);
      return;
    }
    // Ouvert : un « non lu » remis à la main s'éteint.
    if (etat?.nonLu) c.geste([cle], "vu");
  };

  // Le menu se ferme au clic dehors et à Échap.
  useEffect(() => {
    if (!menu) return;
    const fermer = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !boite.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("pointerdown", fermer);
    document.addEventListener("keydown", fermer);
    return () => {
      document.removeEventListener("pointerdown", fermer);
      document.removeEventListener("keydown", fermer);
    };
  }, [menu]);

  const ouvert = dx !== 0;
  const actionMenu = (g: GesteFil) => () => {
    setMenu(false);
    c.geste([cle], g);
  };
  const reste = etat?.supprimeLe ? joursRestants(etat.supprimeLe) : null;
  return (
    <div ref={boite} data-fil={cle} className={`group relative overflow-hidden select-none [-webkit-touch-callout:none] ${menu ? "overflow-visible" : ""} ${className}`} onClickCapture={clic} onContextMenu={(e) => (geste.current || bouge.current) && e.preventDefault()}>
      {/* Ce que le doigt découvre : Lu / Non lu à gauche, Archiver et Supprimer à droite. */}
      {ouvert ? (
        <div className="absolute inset-0 flex items-stretch justify-between">
          <button type="button" data-hors-geste onClick={() => (setDx(0), luNonLu())} className="flex items-center justify-center gap-1 bg-[#2f6fb0] text-[13px] font-extrabold text-white" style={{ width: Math.max(LARGEUR_DROITE, dx) }}>
            {nonLu ? <MailOpen size={18} aria-hidden="true" /> : <Mail size={18} aria-hidden="true" />}
            {nonLu ? "Lu" : "Non lu"}
          </button>
          <span className="flex">
            <button type="button" data-hors-geste onClick={() => (setDx(0), archiver())} className="flex w-[84px] flex-col items-center justify-center gap-1 bg-[#5b5b5b] text-[13px] font-extrabold text-white">
              {archives ? <ArchiveRestore size={18} aria-hidden="true" /> : <Archive size={18} aria-hidden="true" />}
              {archives ? "Remettre" : "Archiver"}
            </button>
            <button type="button" data-hors-geste onClick={() => (setDx(0), supprimerOuRestaurer())} className="flex flex-col items-center justify-center gap-1 bg-[#c62828] text-[13px] font-extrabold text-white" style={{ width: Math.max(84, -dx - 84) }}>
              {corbeille ? <Undo2 size={18} aria-hidden="true" /> : <Trash2 size={18} aria-hidden="true" />}
              {corbeille ? "Restaurer" : "Supprimer"}
            </button>
          </span>
        </div>
      ) : null}
      <div
        className={`relative flex items-stretch bg-surface [touch-action:pan-y] ${glisse ? "" : "transition-transform duration-200 ease-out"}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={bas}
        onPointerMove={deplace}
        onPointerUp={haut}
        onPointerCancel={haut}
      >
        {selection ? (
          <label data-hors-geste className="flex shrink-0 cursor-pointer items-center pl-4">
            <input type="checkbox" checked={choisi} onChange={() => c.basculer(cle)} aria-label={`Sélectionner : ${libelle}`} className="peer sr-only" />
            <span aria-hidden="true" className={`flex size-6 items-center justify-center rounded-full border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-accent ${choisi ? "border-accent bg-accent text-on-accent" : "border-ink/40"}`}>
              {choisi ? <Check size={15} strokeWidth={3} /> : null}
            </span>
          </label>
        ) : null}
        <div className="min-w-0 flex-1">{children}</div>
        {/* Ordinateur : au survol (ou au clavier), Supprimer / Archiver / Lu. */}
        {!selection ? (
          <div data-hors-geste className="pointer-events-none absolute top-1/2 right-12 hidden -translate-y-1/2 gap-1 rounded-full bg-surface p-1 opacity-0 shadow-card transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 lg:flex">
            <IconeAction titre={`${corbeille ? "Restaurer" : "Supprimer"} : ${libelle}`} onClick={supprimerOuRestaurer}>
              {corbeille ? <Undo2 size={18} /> : <Trash2 size={18} />}
            </IconeAction>
            <IconeAction titre={`${archives ? "Remettre dans les Reçus" : "Archiver"} : ${libelle}`} onClick={archiver}>
              {archives ? <ArchiveRestore size={18} /> : <Archive size={18} />}
            </IconeAction>
            {lisible ? (
              <IconeAction titre={`${nonLu ? "Marquer lu" : "Marquer non lu"} : ${libelle}`} onClick={luNonLu}>
                {nonLu ? <MailOpen size={18} /> : <Mail size={18} />}
              </IconeAction>
            ) : null}
          </div>
        ) : null}
        <div data-hors-geste className="relative flex w-11 shrink-0 flex-col items-center justify-center gap-1 pr-1">
          {etat?.epingle && !corbeille ? (
            <span className="text-muted" title="Épinglé en haut">
              <Pin size={14} aria-hidden="true" />
              <span className="sr-only">Épinglé</span>
            </span>
          ) : null}
          {c.mode === "normal" && etat?.archive ? (
            <span className="text-muted" title="Archivé">
              <Archive size={14} aria-hidden="true" />
              <span className="sr-only">Archivé</span>
            </span>
          ) : null}
          {corbeille && reste !== null ? (
            <span className="text-[11px] font-bold text-muted tabular-nums" title={`Effacé dans ${reste} jour${reste > 1 ? "s" : ""}`}>
              <span aria-hidden="true">{reste} j</span>
              <span className="sr-only">Effacé dans {reste} jour{reste > 1 ? "s" : ""}</span>
            </span>
          ) : null}
          {!selection ? (
            <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={`Plus d'actions : ${libelle}`} onClick={() => setMenu(!menu)} className="pressable flex size-10 items-center justify-center rounded-full text-muted hover:bg-(--voile-1) hover:text-ink">
              <MoreHorizontal size={20} aria-hidden="true" />
            </button>
          ) : null}
          {menu ? (
            <div role="menu" aria-label={`Actions : ${libelle}`} className="absolute top-full right-1 z-40 mt-1 flex w-60 flex-col rounded-[16px] border border-line bg-surface p-1 text-ink shadow-card">
              {!corbeille ? <ItemMenu icone={etat?.epingle ? PinOff : Pin} texte={etat?.epingle ? "Désépingler" : "Épingler en haut"} onClick={actionMenu(etat?.epingle ? "desepingler" : "epingler")} /> : null}
              <ItemMenu icone={archives ? ArchiveRestore : Archive} texte={archives ? "Remettre dans les Reçus" : "Archiver"} onClick={actionMenu(archives ? "desarchiver" : "archiver")} />
              <ItemMenu icone={corbeille ? Undo2 : Trash2} texte={corbeille ? "Restaurer" : "Supprimer"} onClick={actionMenu(corbeille ? "restaurer" : "supprimer")} danger={!corbeille} />
              {lisible ? <ItemMenu icone={nonLu ? MailOpen : Mail} texte={nonLu ? "Marquer lu" : "Marquer non lu"} onClick={actionMenu(nonLu ? "lu" : "nonlu")} /> : null}
              {indesirable ? <ItemMenu icone={ShieldAlert} texte="Signaler indésirable" onClick={actionMenu("indesirable")} /> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function IconeAction({ titre, onClick, children }: { titre: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={titre} title={titre.split(" : ")[0]} onClick={onClick} className="pressable flex size-9 items-center justify-center rounded-full text-ink hover:bg-(--voile-2)">
      {children}
    </button>
  );
}

function ItemMenu({ icone: Icone, texte, onClick, danger = false }: { icone: typeof Pin; texte: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={`pressable flex min-h-11 items-center gap-3 rounded-[12px] px-3 text-left text-[15px] font-bold hover:bg-(--voile-1) ${danger ? "text-[#c62828]" : ""}`}>
      <Icone size={18} aria-hidden="true" className="shrink-0" />
      {texte}
    </button>
  );
}
