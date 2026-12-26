"use client";

import { Camera, Check, Loader2, Move, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CADRAGE_NEUTRE, ZOOM_CADRAGE_MAX, type CadragePhoto, type PhotoPublique } from "@baticlair/domain/page-entreprise";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { Comparateur, PhotoCadree } from "./avant-apres";
import { envoyerPhoto, type PhotoEditeur } from "./editeur-photos";
import { rafraichirPagePublique } from "./rafraichir";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * AVANT / APRÈS, CÔTÉ ARTISAN (Greg, 10 décembre 2026). Un seul interrupteur par chantier, « Montrer un avant / après »,
 * éteint par défaut (le chantier reste une galerie). Allumé : deux grandes cases côte à côte, « Avant » et « Après »
 * (prendre une photo ou en choisir une), le conseil, une description courte, puis l'aperçu avec le curseur, tout de suite.
 * Les deux photos ont exactement le même cadre (4:3, rempli) ; « Ajuster » les règle au doigt (glisser, pincer) ou par la
 * barre de zoom. Éteint, les photos restent gardées : rallumé, tout revient.
 */

const ROLES = ["avant", "apres"] as const;
type Role = (typeof ROLES)[number];
const LIBELLE: Record<Role, string> = { avant: "Avant", apres: "Après" };

/** La photo d'un rôle pour un chantier : celle qui se prépare d'abord (elle remplacera l'autre), sinon la dernière prête. */
function photoDu(photos: PhotoEditeur[], realisationId: string | null, role: Role): PhotoEditeur | null {
  if (!realisationId) return null;
  const miennes = photos.filter((p) => p.role === role && p.realisationId === realisationId && p.statut !== "erreur");
  return miennes.find((p) => p.statut === "traitement") ?? miennes[miennes.length - 1] ?? null;
}

const publique = (p: PhotoEditeur): PhotoPublique => ({ id: p.id, legende: null, largeur: p.largeur ?? 0, hauteur: p.hauteur ?? 0, variantes: p.variantes, partage: null });

export function BlocAvantApres({
  allume,
  onBasculer,
  realisationId,
  obtenirId,
  photos,
  actif,
  stockage,
  titre,
  descriptif,
  onDescriptif,
  onDescriptifQuitte,
  onChange,
  onErreur,
}: {
  allume: boolean;
  onBasculer: (v: boolean) => void;
  realisationId: string | null;
  /** Le chantier au serveur (créé s'il le faut) : il en faut un pour y ranger une photo. */
  obtenirId: () => Promise<string | null>;
  photos: PhotoEditeur[];
  actif: boolean;
  stockage: boolean;
  titre: string;
  descriptif: string;
  onDescriptif: (v: string) => void;
  onDescriptifQuitte?: () => void;
  onChange: () => void | Promise<void>;
  onErreur: (m: string | null) => void;
}) {
  const [envoi, setEnvoi] = useState<Role | null>(null);
  const [ajuste, setAjuste] = useState<Role | null>(null);
  const avant = photoDu(photos, realisationId, "avant");
  const apres = photoDu(photos, realisationId, "apres");
  const pret = (p: PhotoEditeur | null) => p?.statut === "prete" && p.variantes.length > 0;

  const envoyer = async (role: Role, fichier: File | undefined) => {
    if (!fichier) return;
    onErreur(null);
    setEnvoi(role);
    try {
      const id = await obtenirId();
      if (!id) return;
      const err = await envoyerPhoto(fichier, role, id);
      if (err) onErreur(err);
      await onChange();
      void rafraichirPagePublique();
    } finally {
      setEnvoi(null);
    }
  };

  const enregistrerCadrage = async (p: PhotoEditeur, cadrage: CadragePhoto) => {
    try {
      await api(`/v1/ma-page/photos/${p.id}/cadrage`, { method: "PATCH", body: { cadrage } });
      await onChange();
      void rafraichirPagePublique();
    } catch {
      onErreur("Le réglage n'a pas été enregistré. Réessaie.");
    }
  };

  const enAjustement = ajuste === "avant" ? avant : ajuste === "apres" ? apres : null;

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-label="Avant / après" data-bloc-avant-apres="">
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-2xl bg-surface px-3 py-2 ring-1 ring-ink/10">
        <span className="flex min-w-0 flex-col">
          <span className="text-[15px] font-bold">Montrer un avant / après</span>
          <span className="text-[13.5px] text-muted">{allume ? "Le visiteur fait glisser un curseur entre les deux photos." : "Éteint : le chantier reste une galerie de photos."}</span>
        </span>
        <input type="checkbox" role="switch" checked={allume} onChange={(e) => onBasculer(e.target.checked)} className="peer sr-only" />
        <span aria-hidden="true" className="relative h-7 w-12 shrink-0 rounded-full bg-ink/20 transition-colors peer-checked:bg-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5 motion-reduce:after:transition-none" />
      </label>

      {allume ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            {ROLES.map((role) => {
              const p = role === "avant" ? avant : apres;
              const enCours = envoi === role || p?.statut === "traitement";
              return (
                <div key={role} className="grid grid-cols-[minmax(0,1fr)] gap-1.5" data-case={role}>
                  <span className="text-[14px] font-bold">{LIBELLE[role]}</span>
                  {pret(p) && !enCours ? (
                    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                      <div className="pe-aa pe-aa-vignette pointer-events-none">
                        <PhotoCadree photo={publique(p!)} cadrage={p!.cadrage ?? CADRAGE_NEUTRE} alt={`${LIBELLE[role]} : ${titre || "chantier"}`} sizes="240px" />
                      </div>
                      <div className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-1.5">
                        <button type="button" onClick={() => setAjuste(role)} className="pressable flex min-h-11 items-center justify-center gap-1 rounded-xl bg-surface text-[14px] font-bold ring-1 ring-ink/10" aria-label={`Ajuster la photo ${LIBELLE[role].toLowerCase()}`}>
                          <Move size={16} aria-hidden="true" /> Ajuster
                        </button>
                        <label className="pressable flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-xl bg-surface text-[14px] font-bold ring-1 ring-ink/10">
                          <RefreshCw size={16} aria-hidden="true" /> Changer
                          <input type="file" accept="image/*" className="sr-only" aria-label={`Changer la photo ${LIBELLE[role].toLowerCase()}`} disabled={!actif} onChange={(e) => { void envoyer(role, e.target.files?.[0]); e.target.value = ""; }} />
                        </label>
                      </div>
                    </div>
                  ) : enCours ? (
                    <span className="flex aspect-[4/3] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-[14px] text-muted">
                      <Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true" /> Préparation…
                    </span>
                  ) : (
                    <label className={`pressable flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-line px-2 text-center ${actif ? "cursor-pointer" : "opacity-60"}`}>
                      <Camera size={26} aria-hidden="true" />
                      <span className="text-[15px] font-extrabold">{LIBELLE[role]}</span>
                      <span className="text-[13px] leading-tight text-muted">Prendre ou choisir une photo</span>
                      <input type="file" accept="image/*" className="sr-only" aria-label={`Photo ${LIBELLE[role].toLowerCase()} : prendre ou choisir`} disabled={!actif} onChange={(e) => { void envoyer(role, e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[14px] text-muted">Prends les deux photos du même endroit, sous le même angle.</p>
          {!actif ? <p className="text-[14px] text-muted">{stockage ? "Coche la case ci-dessus pour ajouter tes photos." : "L'envoi de photos n'est pas encore ouvert sur ce site."}</p> : null}
          <label className="flex flex-col gap-1.5 text-[14px] font-bold">
            Description courte
            <textarea {...TEXTE_LIBRE} value={descriptif} onChange={(e) => onDescriptif(e.target.value)} onBlur={() => onDescriptifQuitte?.()} maxLength={400} rows={2} placeholder="Réfection complète en ardoise naturelle, Paimpol" className="rounded-xl border border-line bg-surface px-3 py-2 text-[16px] font-normal" />
          </label>
          {pret(avant) && pret(apres) && avant?.statut === "prete" && apres?.statut === "prete" ? (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <span className="text-[14px] font-bold">Aperçu sur ton site</span>
              <div data-apercu-avant-apres="">
                <Comparateur avantApres={{ avant: publique(avant), apres: publique(apres), cadrageAvant: avant.cadrage ?? CADRAGE_NEUTRE, cadrageApres: apres.cadrage ?? CADRAGE_NEUTRE }} titre={titre || "Ton chantier"} sizes="(min-width: 768px) 480px, 100vw" />
              </div>
            </div>
          ) : (
            <p className="text-[14px] text-muted">L&apos;aperçu apparaît dès que les deux photos sont là.</p>
          )}
        </>
      ) : avant || apres ? (
        <p className="text-[13.5px] text-muted">Tes photos d&apos;avant / après sont gardées : rallume pour les remettre.</p>
      ) : null}

      {enAjustement && pret(enAjustement) && ajuste ? (
        <AjusterPhoto
          libelle={LIBELLE[ajuste]}
          photo={enAjustement}
          onFermer={() => setAjuste(null)}
          onValider={async (c) => {
            setAjuste(null);
            await enregistrerCadrage(enAjustement, c);
          }}
        />
      ) : null}
    </section>
  );
}

/**
 * AJUSTER AU DOIGT : la photo dans le cadre commun 4:3 ; glisser la déplace, pincer (ou la barre) zoome. Rien n'est
 * enregistré avant « Valider » ; « Annuler » laisse la photo comme avant ; « Centrer » revient au cadre de départ.
 */
function AjusterPhoto({ libelle, photo, onFermer, onValider }: { libelle: string; photo: PhotoEditeur; onFermer: () => void; onValider: (c: CadragePhoto) => void }) {
  const [c, setC] = useState<CadragePhoto>(photo.cadrage ?? CADRAGE_NEUTRE);
  const cadre = useRef<HTMLDivElement>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const pointeurs = useRef(new Map<number, { x: number; y: number }>());
  const depart = useRef<{ c: CadragePhoto; ecart: number } | null>(null);

  useEffect(() => {
    const d = dialogue.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  // Combien de pixels de photo dépassent du cadre (sur chaque axe) : c'est ce que le doigt peut faire glisser.
  const debord = (zoom: number) => {
    const el = cadre.current;
    const img = el?.querySelector("img");
    if (!el || !img || !img.naturalWidth) return { x: 0, y: 0, l: 1, h: 1 };
    const l = el.clientWidth;
    const h = el.clientHeight;
    const echelle = Math.max(l / img.naturalWidth, h / img.naturalHeight);
    return { x: img.naturalWidth * echelle * zoom - l, y: img.naturalHeight * echelle * zoom - h, l, h };
  };
  const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

  const bas = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointeurs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pointeurs.current.values()];
    depart.current = { c, ecart: a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 };
  };
  const bouge = (e: React.PointerEvent) => {
    const avant = pointeurs.current.get(e.pointerId);
    if (!avant) return;
    pointeurs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pointeurs.current.values()];
    if (a && b && depart.current?.ecart) {
      const zoom = borne((depart.current.c.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / depart.current.ecart, 1, ZOOM_CADRAGE_MAX);
      setC((x) => ({ ...x, zoom: Math.round(zoom * 100) / 100 }));
      return;
    }
    const d = debord(c.zoom);
    const dx = e.clientX - avant.x;
    const dy = e.clientY - avant.y;
    setC((x) => ({
      ...x,
      x: d.x > 1 ? Math.round(borne(x.x - (dx / d.x) * 100, 0, 100) * 100) / 100 : x.x,
      y: d.y > 1 ? Math.round(borne(x.y - (dy / d.y) * 100, 0, 100) * 100) / 100 : x.y,
    }));
  };
  const haut = (e: React.PointerEvent) => {
    pointeurs.current.delete(e.pointerId);
    depart.current = pointeurs.current.size ? { c, ecart: 0 } : null;
  };

  return (
    <dialog
      ref={dialogue}
      aria-label={`Ajuster la photo ${libelle.toLowerCase()}`}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col bg-ground text-ink open:flex"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onFermer();
      }}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2.5">
        <h2 className="text-[17px] font-extrabold">Ajuster : {libelle}</h2>
        <button type="button" onClick={() => setC({ ...CADRAGE_NEUTRE })} className="pressable min-h-11 rounded-full px-3 text-[15px] font-bold">
          Centrer
        </button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-4 overflow-y-auto px-4 py-4">
        <div className="mx-auto w-full max-w-[640px]">
          <div ref={cadre} className="pe-aa cursor-grab touch-none active:cursor-grabbing" style={{ touchAction: "none" }} onPointerDown={bas} onPointerMove={bouge} onPointerUp={haut} onPointerCancel={haut} data-ajuster="">
            <PhotoCadree photo={publique(photo)} cadrage={c} alt={`Photo ${libelle.toLowerCase()}`} sizes="(min-width: 700px) 640px, 100vw" prioritaire />
            <span className="pe-aa-grille" aria-hidden="true" />
          </div>
        </div>
        <p className="text-center text-[14px] text-muted">Fais glisser la photo du doigt ; écarte deux doigts pour zoomer.</p>
        <label className="mx-auto flex w-full max-w-[420px] items-center gap-3 text-[14px] font-bold">
          Zoom
          <input type="range" min={1} max={ZOOM_CADRAGE_MAX} step={0.01} value={c.zoom} onChange={(e) => setC((x) => ({ ...x, zoom: Number(e.target.value) }))} className="w-full accent-[var(--color-accent)]" aria-valuetext={`${Math.round(c.zoom * 100)} %`} />
        </label>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Button variant="secondary" onClick={onFermer}>
          Annuler
        </Button>
        <Button onClick={() => onValider(c)}>
          <Check size={18} aria-hidden="true" /> Valider
        </Button>
      </div>
    </dialog>
  );
}
