"use client";

import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { Archive, CheckCircle2, Forward, Paperclip, Reply, Trash2, X } from "lucide-react";
import { forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useBack } from "@/lib/history";
import { phraseErreur } from "@/lib/missions";
import { reduireImage } from "@/lib/reduire-image";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { useTyping } from "@/lib/typing";
import { FilsContexte, vibrer, type EtatFil, type GesteFil } from "./fil-glissable";
import { BoutonJaune, CARTE, Refus } from "./ux-kit";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * UN MESSAGE OUVERT, LA BARRE D'APPLE MAIL ET D'OUTLOOK (Greg, 12 décembre 2026 : « copier Outlook au maximum pour que ce
 * soit familier aux artisans »). Sur téléphone, à la place du menu du bas pendant la lecture : Supprimer · Archiver ·
 * Répondre · Transférer, les icônes de Mail. Sur ordinateur, les mêmes icônes en haut du message, avec les raccourcis
 * d'Outlook (Suppr, E, R, F). Les gestes sont ceux de la liste : corbeille 30 jours et « Annuler » ; un fil lié à une
 * commande est archivé, jamais effacé (le serveur décide).
 */

/** Le toast à montrer en revenant à la liste (« Supprimé · Annuler ») : un message ouvert sur son propre écran. */
const CLE_TOAST = "mobiiz:messagerie-toast";
export interface ToastEnAttente {
  texte: string;
  annuler: { cles: string[]; geste: GesteFil }[];
}
export function lireToastEnAttente(): ToastEnAttente | null {
  try {
    const t = sessionStorage.getItem(CLE_TOAST);
    sessionStorage.removeItem(CLE_TOAST);
    return t ? (JSON.parse(t) as ToastEnAttente) : null;
  } catch {
    return null;
  }
}

/** Les gestes sur le fil du message ouvert : dans la messagerie (ordinateur) par elle ; sur son écran, ici, puis retour à la liste. */
export function useGestesMessage(cle: string | null) {
  const ctx = useContext(FilsContexte);
  const retour = useBack("/messages");
  const [etat, setEtat] = useState<EtatFil | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  useEffect(() => {
    if (!cle || ctx) return;
    let annule = false;
    void api<{ fils: EtatFil[] }>("/v1/messagerie/fils")
      .then((r) => {
        if (!annule) setEtat(r.fils.find((f) => f.cle === cle) ?? null);
      })
      .catch(() => undefined);
    return () => {
      annule = true;
    };
  }, [cle, ctx]);
  const epingle = ctx ? !!(cle && ctx.etats.get(cle)?.epingle) : !!etat?.epingle;
  const faire = async (g: GesteFil) => {
    if (!cle) return;
    if (ctx) return ctx.geste([cle], g);
    setRefus(null);
    try {
      const r = await api<{ resultats: { cle: string; resultat: string }[]; fils: EtatFil[] }>("/v1/messagerie/fils", { method: "POST", body: { cles: [cle], geste: g } });
      setEtat(r.fils.find((f) => f.cle === cle) ?? null);
      if (g === "epingler" || g === "desepingler") return;
      if (g === "supprimer" || g === "archiver") vibrer();
      const lie = r.resultats.some((x) => x.resultat === "archive_lie");
      const toast: ToastEnAttente =
        g === "supprimer"
          ? { texte: lie ? "Lié à une commande, archivé" : "Supprimé", annuler: [{ cles: [cle], geste: lie ? "desarchiver" : "restaurer" }] }
          : g === "archiver"
            ? { texte: "Archivé", annuler: [{ cles: [cle], geste: "desarchiver" }] }
            : g === "nonlu"
              ? { texte: "Marqué non lu", annuler: [{ cles: [cle], geste: "lu" }] }
              : { texte: "C'est fait", annuler: [] };
      try {
        sessionStorage.setItem(CLE_TOAST, JSON.stringify(toast));
      } catch {
        /* rien */
      }
      retour();
    } catch (e) {
      setRefus(phraseErreur(e));
    }
  };
  return { faire, epingle, refus, dansLaMessagerie: !!ctx };
}

function Icone({ libelle, raccourci, onClick, disabled, danger, children, ...appui }: { libelle: string; raccourci?: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode } & React.HTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={libelle}
      title={raccourci ? `${libelle} (${raccourci})` : libelle}
      aria-keyshortcuts={raccourci === "Suppr" ? "Delete" : raccourci}
      onClick={onClick}
      disabled={disabled}
      {...appui}
      className={`pressable flex size-12 items-center justify-center rounded-full disabled:opacity-35 lg:size-11 lg:hover:bg-(--voile-1) ${danger ? "text-[#c62828]" : "text-ink"}`}
    >
      {children}
    </button>
  );
}

/**
 * La barre : téléphone, collée en bas à la place du menu (cachée pendant la saisie) ; ordinateur, en haut du message.
 * Appui long sur « Répondre » : « Répondre » / « Transférer », comme Mail.
 */
export function BarreActionsMessage({ cle, onRepondre, onTransferer, peutRepondre, peutTransferer }: { cle: string | null; onRepondre: () => void; onTransferer: () => void; peutRepondre: boolean; peutTransferer: boolean }) {
  const { faire, refus, dansLaMessagerie } = useGestesMessage(cle);
  const typing = useTyping();
  const [menu, setMenu] = useState(false);
  const appui = useRef<number | null>(null);
  const long = useRef(false);
  // Le clavier, comme Outlook : R répond, F transfère ; Suppr et E sur l'écran du message (la messagerie les gère déjà à droite).
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable='true'], [role='menu'], [role='dialog']")) return;
      const k = e.key.toLowerCase();
      if (k === "r" && peutRepondre) {
        e.preventDefault();
        onRepondre();
      } else if (k === "f" && peutTransferer) {
        e.preventDefault();
        onTransferer();
      } else if (!dansLaMessagerie && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        void faire("supprimer");
      } else if (!dansLaMessagerie && k === "e") {
        e.preventDefault();
        void faire("archiver");
      }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });
  const debut = () => {
    long.current = false;
    appui.current = window.setTimeout(() => {
      long.current = true;
      vibrer();
      setMenu(true);
    }, 500);
  };
  const fin = () => {
    if (appui.current) window.clearTimeout(appui.current);
    appui.current = null;
  };
  const repondre = (
    <Icone
      libelle="Répondre"
      raccourci="R"
      disabled={!peutRepondre && !peutTransferer}
      onClick={() => {
        if (long.current) return;
        if (peutRepondre) onRepondre();
        else setMenu(true);
      }}
      onPointerDown={debut}
      onPointerUp={fin}
      onPointerLeave={fin}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu(true);
      }}
    >
      <Reply size={24} aria-hidden="true" />
    </Icone>
  );
  const icones = (
    <>
      <Icone libelle="Supprimer" raccourci="Suppr" danger onClick={() => void faire("supprimer")} disabled={!cle}>
        <Trash2 size={23} aria-hidden="true" />
      </Icone>
      <Icone libelle="Archiver" raccourci="E" onClick={() => void faire("archiver")} disabled={!cle}>
        <Archive size={23} aria-hidden="true" />
      </Icone>
      {repondre}
      <Icone libelle="Transférer" raccourci="F" onClick={onTransferer} disabled={!peutTransferer}>
        <Forward size={24} aria-hidden="true" />
      </Icone>
    </>
  );
  return (
    <>
      {refus ? <Refus>{refus}</Refus> : null}
      {/* Ordinateur : en haut du message, comme Outlook web. */}
      <div role="toolbar" aria-label="Actions sur le message" data-barre-message="haut" className="hidden items-center gap-1 self-start rounded-full border border-line bg-surface p-1 lg:flex">
        {icones}
      </div>
      {/* Téléphone : à la place du menu du bas pendant la lecture. */}
      <div
        role="toolbar"
        aria-label="Actions sur le message"
        data-barre-message="bas"
        className={`${typing ? "pointer-events-none translate-y-full opacity-0 " : ""}fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-line bg-surface px-4 pt-1.5 pb-[max(env(safe-area-inset-bottom),0.5rem)] shadow-card transition-[translate,opacity] duration-200 lg:hidden`}
      >
        {icones}
      </div>
      {menu ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 p-4 lg:items-center" onClick={() => setMenu(false)}>
          <div role="menu" aria-label="Répondre ou transférer" className={`flex w-full max-w-sm flex-col p-2 ${CARTE}`} onClick={(e) => e.stopPropagation()}>
            <button type="button" role="menuitem" disabled={!peutRepondre} onClick={() => { setMenu(false); onRepondre(); }} className="pressable flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[16px] font-bold disabled:opacity-40">
              <Reply size={20} aria-hidden="true" /> Répondre
            </button>
            <button type="button" role="menuitem" disabled={!peutTransferer} onClick={() => { setMenu(false); onTransferer(); }} className="pressable flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-[16px] font-bold disabled:opacity-40">
              <Forward size={20} aria-hidden="true" /> Transférer
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Les éléments du « ··· » qui touchent le fil : épingler, non lu (les autres restent propres à chaque message). */
export function ElementsMenuFil({ cle, fermer }: { cle: string | null; fermer: () => void }) {
  const { faire, epingle } = useGestesMessage(cle);
  if (!cle) return null;
  return (
    <>
      <button type="button" role="menuitem" onClick={() => { fermer(); void faire(epingle ? "desepingler" : "epingler"); }} className="pressable min-h-11 rounded-xl px-3 text-left text-[15px] font-bold">
        {epingle ? "Désépingler" : "Épingler en haut"}
      </button>
      <button type="button" role="menuitem" onClick={() => { fermer(); void faire("nonlu"); }} className="pressable min-h-11 rounded-xl px-3 text-left text-[15px] font-bold">
        Marquer comme non lu
      </button>
    </>
  );
}

export interface ComposeurPoignee {
  ouvrir: () => void;
  /** Renvoie ce qui est écrit (après la confirmation de l'entreprise). */
  envoyer: () => void;
}

const ACCEPTE = "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif";
const PIECES_MAX = 3;
const OCTETS_MAX = 3 * 1024 * 1024;

/**
 * La zone de réponse en bas du fil (Greg, 12 décembre 2026) : « Répondre » y amène, curseur placé, destinataire déjà
 * rempli ; une pièce jointe possible (PDF, photo ; trois au plus, 3 Mo en tout, une photo est réduite d'abord).
 */
export const ComposeurReponse = forwardRef<ComposeurPoignee, { a: string; url: string; note: string; onParti: () => void; surRefus?: (err: unknown) => boolean }>(function ComposeurReponse({ a, url, note, onParti, surRefus }, ref) {
  const [texte, setTexte] = useState("");
  const [pieces, setPieces] = useState<File[]>([]);
  const [envoi, setEnvoi] = useState<"repos" | "envoi" | "parti">("repos");
  const [refus, setRefus] = useState<string | null>(null);
  const zone = useRef<HTMLTextAreaElement>(null);
  const section = useRef<HTMLElement>(null);
  const fichier = useRef<HTMLInputElement>(null);
  const envoyerRef = useRef<() => Promise<void>>(async () => undefined);
  useImperativeHandle(ref, () => ({
    ouvrir: () => {
      section.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      zone.current?.focus({ preventScroll: true });
    },
    envoyer: () => void envoyerRef.current(),
  }));
  // GLISSER-DÉPOSER ET CLAVIER (recette du 25 décembre 2026, ordinateur) : avant, un PDF déposé sur la zone s'ouvrait dans
  // un onglet et rien n'était joint ; Ctrl + Entrée n'envoyait pas. Un fichier déposé sur la zone est joint, avec les mêmes
  // contrôles que le bouton « Joindre » ; déposé ailleurs dans la fenêtre, il n'ouvre jamais un onglet.
  const [survol, setSurvol] = useState(false);
  useEffect(() => {
    const bloquer = (e: DragEvent) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes("Files")) return;
      e.preventDefault();
      if (e.type === "drop") setSurvol(false);
    };
    window.addEventListener("dragover", bloquer);
    window.addEventListener("drop", bloquer);
    return () => {
      window.removeEventListener("dragover", bloquer);
      window.removeEventListener("drop", bloquer);
    };
  }, []);
  const ajouter = async (liste: FileList | File[] | null) => {
    setRefus(null);
    const nouveaux: File[] = [];
    const types = ACCEPTE.split(",");
    for (const f of Array.from(liste ?? [])) {
      // Le bouton filtre par son `accept` ; un fichier déposé passe le même tri.
      if (!(f.type ? types.includes(f.type) : /\.(pdf|jpe?g|png|webp|hei[cf])$/i.test(f.name))) return setRefus("Format non accepté : joins un PDF ou une photo.");
      if (f.type.startsWith("image/") && f.size > 600_000) {
        try {
          const b = await reduireImage(f, 1600, 0.82);
          nouveaux.push(new File([b], f.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }));
          continue;
        } catch {
          /* gardée telle quelle */
        }
      }
      nouveaux.push(f);
    }
    const toutes = [...pieces, ...nouveaux];
    if (toutes.length > PIECES_MAX) return setRefus(`${PIECES_MAX} pièces jointes au plus.`);
    if (toutes.reduce((n, f) => n + f.size, 0) > OCTETS_MAX) return setRefus("Pièces trop lourdes : 3 Mo en tout au plus.");
    setPieces(toutes);
  };
  const envoyer = async () => {
    if (!texte.trim() && !pieces.length) return;
    setEnvoi("envoi");
    setRefus(null);
    try {
      const corps = new FormData();
      corps.append("texte", texte);
      for (const p of pieces) corps.append("fichiers", p, p.name);
      await api(url, { method: "POST", body: corps });
      setTexte("");
      setPieces([]);
      setEnvoi("parti");
      onParti();
    } catch (err) {
      setEnvoi("repos");
      if (!surRefus?.(err)) setRefus(phraseErreur(err));
    }
  };
  useEffect(() => {
    envoyerRef.current = envoyer;
  });
  return (
    <section
      ref={section}
      aria-label="Répondre"
      data-composeur
      data-depot={survol ? "" : undefined}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setSurvol(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSurvol(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setSurvol(false);
        void ajouter(e.dataTransfer.files);
      }}
      className={`flex scroll-mb-[calc(var(--nav-space)+1rem)] flex-col gap-2 p-4 ${CARTE} ${survol ? "outline-2 outline-offset-2 outline-accent outline-dashed" : ""}`}
    >
      <p className="text-[15px] text-muted">
        À : <span className="font-extrabold text-ink">{a}</span>
      </p>
      <textarea {...TEXTE_LIBRE}
        id="repondre-message"
        ref={zone}
        value={texte}
        onChange={(ev) => {
          setTexte(ev.target.value);
          if (envoi === "parti") setEnvoi("repos");
        }}
        onKeyDown={(ev) => {
          // Ctrl + Entrée (Cmd + Entrée sur Mac) envoie, comme Outlook et Gmail ; Entrée seule reste un saut de ligne.
          if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && envoi !== "envoi") {
            ev.preventDefault();
            void envoyer();
          }
        }}
        aria-keyshortcuts="Control+Enter Meta+Enter"
        aria-label={`Répondre à ${a}`}
        rows={4}
        maxLength={10_000}
        placeholder="Ta réponse"
        className="min-h-28 w-full rounded-xl border border-line bg-surface p-3 text-[16px] outline-none focus:border-ink"
      />
      {pieces.length ? (
        <ul aria-label="Pièces jointes" className="flex flex-wrap gap-2">
          {pieces.map((p, i) => (
            <li key={`${p.name}-${i}`} className="flex max-w-full items-center gap-1 rounded-full border border-line py-1 pr-1 pl-3 text-[14px] font-semibold">
              <span className="truncate">{p.name}</span>
              <button type="button" aria-label={`Retirer ${p.name}`} onClick={() => setPieces(pieces.filter((_, j) => j !== i))} className="pressable flex size-8 shrink-0 items-center justify-center rounded-full">
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {refus ? <Refus>{refus}</Refus> : null}
      {envoi === "parti" ? (
        <p role="status" className="flex items-center gap-2 text-[15px] font-bold text-[#0b6b43]">
          <CheckCircle2 size={18} aria-hidden="true" className="reussite shrink-0" />
          Réponse envoyée. Elle est dans « Envoyés ».
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <input ref={fichier} type="file" accept={ACCEPTE} multiple hidden aria-hidden="true" tabIndex={-1} onChange={(e) => { void ajouter(e.target.files); e.target.value = ""; }} />
        <button type="button" onClick={() => fichier.current?.click()} className="pressable inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full border border-line px-4 text-[15px] font-bold">
          <Paperclip size={18} aria-hidden="true" /> Joindre
        </button>
        <BoutonJaune onClick={() => void envoyer()} disabled={(!texte.trim() && !pieces.length) || envoi === "envoi"}>
          {envoi === "envoi" ? "Envoi…" : "Envoyer ma réponse"}
        </BoutonJaune>
      </div>
      {survol ? <p className="text-[14px] font-bold">Dépose ton fichier ici pour le joindre.</p> : null}
      <p className="hidden text-[13px] text-muted lg:block">Glisse un PDF ou une photo ici pour le joindre. Ctrl + Entrée envoie.</p>
      <p className="text-[13px] text-muted">{note}</p>
    </section>
  );
});

/** « Transférer » : une adresse e-mail, un mot facultatif ; le message et ses pièces jointes partent, objet « TR : … ». */
export function FeuilleTransfert({ url, objet, fermer }: { url: string; objet: string; fermer: () => void }) {
  const [email, setEmail] = useState("");
  const [mot, setMot] = useState("");
  const [envoi, setEnvoi] = useState<"repos" | "envoi" | "parti">("repos");
  const [refus, setRefus] = useState<string | null>(null);
  const champ = useRef<HTMLInputElement>(null);
  const fenetre = useRef<HTMLDivElement>(null);
  // Échap ferme, Tab reste dans la fenêtre, le focus revient au message à la fermeture.
  usePiegeAFocus(fenetre, { onEchap: fermer });
  // Le retour du téléphone ferme cette fenêtre d'abord (Greg, 27 décembre 2026) ; avant, il quittait tout l'écran.
  useFermerAuRetour(true, fermer);
  const valide = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email.trim());
  const transferer = async () => {
    setEnvoi("envoi");
    setRefus(null);
    try {
      await api(url, { method: "POST", body: { email: email.trim(), texte: mot } });
      setEnvoi("parti");
      vibrer();
      window.setTimeout(fermer, 1200);
    } catch (e) {
      setRefus(phraseErreur(e));
      setEnvoi("repos");
    }
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 lg:items-center lg:p-4" onClick={fermer}>
      <div ref={fenetre} role="dialog" aria-modal="true" aria-label="Transférer le message" className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-[28px] bg-surface p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] shadow-card lg:rounded-[28px]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[18px] font-extrabold">TR : {objet || "message"}</p>
          <button type="button" aria-label="Fermer" onClick={fermer} className="pressable flex size-11 shrink-0 items-center justify-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <label className="flex flex-col gap-1 text-[15px] font-bold">
          À
          <input
            ref={champ}
            data-focus-initial
            onKeyDown={(e) => {
              if (e.key === "Enter" && valide && envoi === "repos") {
                e.preventDefault();
                void transferer();
              }
            }}
            type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="adresse@exemple.fr" className="min-h-12 rounded-xl border border-line bg-surface px-3 text-[16px] font-normal outline-none focus:border-ink" />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-bold">
          Un mot (facultatif)
          <textarea
            {...TEXTE_LIBRE}
            value={mot}
            onChange={(e) => setMot(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && valide && envoi === "repos") {
                e.preventDefault();
                void transferer();
              }
            }}
            rows={3} maxLength={10_000} className="rounded-xl border border-line bg-surface p-3 text-[16px] font-normal outline-none focus:border-ink" />
        </label>
        <p className="text-[13px] text-muted">Le message et ses pièces jointes partent de ton adresse Mobiiz.</p>
        {refus ? <Refus>{refus}</Refus> : null}
        {envoi === "parti" ? (
          <p role="status" className="flex items-center gap-2 text-[15px] font-bold text-[#0b6b43]">
            <CheckCircle2 size={18} aria-hidden="true" className="reussite shrink-0" />
            Message transféré. Il est dans « Envoyés ».
          </p>
        ) : (
          <BoutonJaune onClick={() => void transferer()} disabled={!valide || envoi === "envoi"}>
            {envoi === "envoi" ? "Envoi…" : "Transférer"}
          </BoutonJaune>
        )}
      </div>
    </div>
  );
}
