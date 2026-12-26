"use client";

import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiError, getActiveCompanyId } from "@/lib/api";

/**
 * RECADRER SON LOGO AU DOIGT, FAÇON PHOTOS DE L'IPHONE (Greg, 7 décembre 2026, test sur iPhone ; RÈGLE CHANGÉE : avant,
 * « Telle quelle / Carrée / En longueur », un zoom et deux curseurs, dans un panneau qui s'ouvrait hors de l'écran). Un
 * panneau plein écran monte du bas, visible tout de suite. Le logo s'affiche EN ENTIER au départ, dans un cadre posé
 * autour du dessin (les marges vides retirées, jamais le dessin) ; on déplace les quatre coins au doigt, on glisse dans
 * le cadre pour le déplacer, on pince (ou la molette) pour zoomer, on glisse à côté pour déplacer la vue. En dessous, en
 * direct, « Dans la barre de ton site ». « Utiliser ce logo » et « Annuler » restent toujours visibles. Tout se fait dans
 * le navigateur ; le fichier envoyé est l'image recadrée (PNG, transparence gardée).
 */

export type Boite = { x: number; y: number; l: number; h: number };
export type Coin = "hg" | "hd" | "bg" | "bd";

/** Les bords du dessin : ce qui diffère du fond (le coin en haut à gauche) ou n'est pas transparent. */
export function bordsDuDessin(pixels: Uint8ClampedArray, largeur: number, hauteur: number): Boite {
  const fond = [pixels[0]!, pixels[1]!, pixels[2]!, pixels[3]!];
  const differe = (i: number) => {
    const a = pixels[i + 3]!;
    if (fond[3]! < 16) return a > 24;
    if (a < 16) return false;
    return Math.abs(pixels[i]! - fond[0]!) + Math.abs(pixels[i + 1]! - fond[1]!) + Math.abs(pixels[i + 2]! - fond[2]!) > 48;
  };
  let x0 = largeur, y0 = hauteur, x1 = -1, y1 = -1;
  for (let y = 0; y < hauteur; y++) {
    for (let x = 0; x < largeur; x++) {
      if (!differe((y * largeur + x) * 4)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { x: 0, y: 0, l: largeur, h: hauteur };
  return { x: x0, y: y0, l: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Le cadre de départ : tout le dessin, avec une petite marge (4 %), jamais hors de l'image. Le retrait des marges ne
 * coupe jamais le dessin : la marge se réduit au bord de l'image, le dessin reste entier.
 */
export function cadreInitial(dessin: Boite, image: { l: number; h: number }): Boite {
  const m = Math.max(dessin.l, dessin.h) * 0.04;
  const x = Math.max(0, dessin.x - m);
  const y = Math.max(0, dessin.y - m);
  return { x, y, l: Math.min(image.l, dessin.x + dessin.l + m) - x, h: Math.min(image.h, dessin.y + dessin.h + m) - y };
}

/** Un coin déplacé (en pixels de l'image) : le coin opposé reste en place ; jamais hors de l'image ni plus petit que `min`. */
export function deplacerCoin(c: Boite, coin: Coin, dx: number, dy: number, image: { l: number; h: number }, min: number): Boite {
  let x0 = c.x, y0 = c.y, x1 = c.x + c.l, y1 = c.y + c.h;
  if (coin === "hg" || coin === "bg") x0 = Math.min(Math.max(0, x0 + dx), x1 - min);
  else x1 = Math.max(Math.min(image.l, x1 + dx), x0 + min);
  if (coin === "hg" || coin === "hd") y0 = Math.min(Math.max(0, y0 + dy), y1 - min);
  else y1 = Math.max(Math.min(image.h, y1 + dy), y0 + min);
  return { x: x0, y: y0, l: x1 - x0, h: y1 - y0 };
}

/** Le cadre déplacé en entier, sans jamais sortir de l'image. */
export function deplacerCadre(c: Boite, dx: number, dy: number, image: { l: number; h: number }): Boite {
  return { ...c, x: Math.min(Math.max(0, c.x + dx), image.l - c.l), y: Math.min(Math.max(0, c.y + dy), image.h - c.h) };
}

function dessiner(toile: HTMLCanvasElement, image: CanvasImageSource, cadre: Boite, hauteur: number) {
  toile.height = hauteur;
  toile.width = Math.min(1024, Math.max(1, Math.round((hauteur * cadre.l) / cadre.h)));
  const c = toile.getContext("2d");
  if (!c) return;
  c.clearRect(0, 0, toile.width, toile.height);
  c.drawImage(image, cadre.x, cadre.y, cadre.l, cadre.h, 0, 0, toile.width, toile.height);
}

/**
 * Lire l'image : `createImageBitmap` d'abord, puis l'élément image du navigateur (Safari ouvre les photos HEIC de
 * l'iPhone de cette façon). Sinon une phrase claire.
 */
async function lireImage(fichier: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(fichier, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(fichier);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const ZOOM_MAX = 6;

export function CadrageLogo({ fichier, nom, onAnnuler, onEnvoyer }: {
  fichier: File;
  /** Le nom de l'entreprise, écrit à côté du logo dans l'aperçu de la barre du site. */
  nom: string;
  onAnnuler: () => void;
  /** Envoie le logo recadré ; rend la phrase d'un refus, ou null. */
  onEnvoyer: (logo: Blob) => Promise<string | null>;
}) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const toileImage = useRef<HTMLCanvasElement>(null);
  const barre = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [depart, setDepart] = useState<Boite | null>(null);
  const [cadre, setCadre] = useState<Boite | null>(null);
  const [lecture, setLecture] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // La vue : l'image tient dans la scène (`base`), puis le zoom et le déplacement du pincement.
  const [taille, setTaille] = useState({ l: 0, h: 0 });
  const [vue, setVue] = useState({ s: 1, tx: 0, ty: 0 });
  const pointeurs = useRef(new Map<number, { x: number; y: number }>());
  const geste = useRef<null | { type: "coin"; coin: Coin; depuis: Boite; x: number; y: number } | { type: "cadre"; depuis: Boite; x: number; y: number } | { type: "vue"; depuis: typeof vue; x: number; y: number } | { type: "pince"; depuis: typeof vue; d: number; mx: number; my: number }>(null);

  // Le panneau s'ouvre en haut de tout (couche du navigateur) : jamais hors de l'écran, jamais sous un autre panneau.
  useEffect(() => {
    const d = dialogue.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  // Sur téléphone, le panneau prend la partie VISIBLE de l'écran (une page plus large que l'écran ne pousse plus un coin
  // du cadre hors de la vue).
  const [ecranVisible, setEcranVisible] = useState<{ l: number; h: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const lire = () => setEcranVisible(vv.width < 640 ? { l: vv.width, h: vv.height } : null);
    lire();
    vv.addEventListener("resize", lire);
    return () => vv.removeEventListener("resize", lire);
  }, []);

  useEffect(() => {
    let vivant = true;
    let bitmap: ImageBitmap | null = null;
    void (async () => {
      try {
        bitmap = await lireImage(fichier);
        // Les marges se cherchent sur une copie réduite (rapide), puis se reportent à la taille réelle.
        const echelle = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
        const t = document.createElement("canvas");
        t.width = Math.max(1, Math.round(bitmap.width * echelle));
        t.height = Math.max(1, Math.round(bitmap.height * echelle));
        const c = t.getContext("2d", { willReadFrequently: true });
        let boite: Boite = { x: 0, y: 0, l: bitmap.width, h: bitmap.height };
        if (c) {
          c.drawImage(bitmap, 0, 0, t.width, t.height);
          const b = bordsDuDessin(c.getImageData(0, 0, t.width, t.height).data, t.width, t.height);
          // Arrondi vers l'extérieur : le report à la taille réelle ne rogne jamais le dessin.
          const x = Math.floor(b.x / echelle), y = Math.floor(b.y / echelle);
          boite = { x, y, l: Math.min(bitmap.width, Math.ceil((b.x + b.l) / echelle)) - x, h: Math.min(bitmap.height, Math.ceil((b.y + b.h) / echelle)) - y };
        }
        const initial = cadreInitial(boite, { l: bitmap.width, h: bitmap.height });
        if (vivant) {
          setImage(bitmap);
          setDepart(initial);
          setCadre(initial);
        } else bitmap.close();
      } catch {
        if (vivant) setErreur(/hei[cf]/i.test(fichier.type) || /\.hei[cf]$/i.test(fichier.name) ? "Cette photo HEIC ne s'ouvre pas sur cet appareil. Sur iPhone, choisis-la dans Photos : elle est convertie toute seule. Sinon, envoie un PNG ou un JPEG." : "Ton navigateur ne peut pas lire cette image. Essaie un PNG ou un JPEG.");
      } finally {
        if (vivant) setLecture(false);
      }
    })();
    return () => {
      vivant = false;
      bitmap?.close();
    };
  }, [fichier]);

  // La taille de la scène (elle suit l'écran : rotation du téléphone, fenêtre de l'ordinateur).
  useLayoutEffect(() => {
    const el = scene.current;
    if (!el) return;
    const lire = () => setTaille({ l: el.clientWidth, h: el.clientHeight });
    lire();
    const o = new ResizeObserver(lire);
    o.observe(el);
    return () => o.disconnect();
  }, [image]);

  const base = image && taille.l ? Math.min((taille.l - 56) / image.width, (taille.h - 56) / image.height) : 0;
  const echelle = base * vue.s;
  const scenePrete = base > 0;

  // L'image dessinée une fois ; l'aperçu de la barre, à chaque changement du cadre.
  useEffect(() => {
    const t = toileImage.current;
    if (!t || !image) return;
    t.width = image.width;
    t.height = image.height;
    t.getContext("2d")?.drawImage(image, 0, 0);
  }, [image, scenePrete]);
  useEffect(() => {
    if (image && cadre && barre.current) dessiner(barre.current, image, cadre, 80);
  }, [image, cadre]);

  const minimum = image ? Math.max(8, Math.min(image.width, image.height) * 0.04) : 8;
  const point = (e: React.PointerEvent) => ({ x: e.clientX, y: e.clientY });

  const debut = useCallback(
    (e: React.PointerEvent, cible: { type: "coin"; coin: Coin } | { type: "cadre" } | { type: "vue" }) => {
      if (!cadre || envoi) return;
      e.stopPropagation();
      // Le doigt reste « attaché » au geste même s'il sort du cadre ; un navigateur qui refuse ne casse pas le geste.
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // Sans capture, les mouvements arrivent quand même à la scène.
      }
      pointeurs.current.set(e.pointerId, point(e));
      if (pointeurs.current.size === 2) {
        const [a, b] = [...pointeurs.current.values()];
        geste.current = { type: "pince", depuis: vue, d: Math.hypot(a!.x - b!.x, a!.y - b!.y), mx: (a!.x + b!.x) / 2, my: (a!.y + b!.y) / 2 };
        return;
      }
      const { x, y } = point(e);
      geste.current = cible.type === "coin" ? { type: "coin", coin: cible.coin, depuis: cadre, x, y } : cible.type === "cadre" ? { type: "cadre", depuis: cadre, x, y } : { type: "vue", depuis: vue, x, y };
    },
    [cadre, envoi, vue],
  );

  const bouge = useCallback(
    (e: React.PointerEvent) => {
      if (!pointeurs.current.has(e.pointerId) || !image || !echelle) return;
      pointeurs.current.set(e.pointerId, point(e));
      const g = geste.current;
      if (!g) return;
      if (g.type === "pince") {
        const [a, b] = [...pointeurs.current.values()];
        if (!a || !b) return;
        const s = Math.min(ZOOM_MAX, Math.max(1, (g.depuis.s * Math.hypot(a.x - b.x, a.y - b.y)) / (g.d || 1)));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        setVue({ s, tx: g.depuis.tx + (mx - g.mx), ty: g.depuis.ty + (my - g.my) });
        return;
      }
      const dx = (e.clientX - g.x) / echelle;
      const dy = (e.clientY - g.y) / echelle;
      const img = { l: image.width, h: image.height };
      if (g.type === "coin") setCadre(deplacerCoin(g.depuis, g.coin, dx, dy, img, minimum));
      else if (g.type === "cadre") setCadre(deplacerCadre(g.depuis, dx, dy, img));
      else setVue({ ...g.depuis, tx: g.depuis.tx + (e.clientX - g.x), ty: g.depuis.ty + (e.clientY - g.y) });
    },
    [image, echelle, minimum],
  );

  const fin = useCallback((e: React.PointerEvent) => {
    pointeurs.current.delete(e.pointerId);
    geste.current = null;
  }, []);

  const molette = (e: React.WheelEvent) => {
    const s = Math.min(ZOOM_MAX, Math.max(1, vue.s * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    setVue((v) => ({ ...v, s, ...(s === 1 ? { tx: 0, ty: 0 } : {}) }));
  };

  // Le clavier : les flèches déplacent le cadre (Maj : plus vite).
  const clavier = (e: React.KeyboardEvent) => {
    if (!cadre || !image) return;
    const pas = (e.shiftKey ? 20 : 4) / (echelle || 1);
    const d = { ArrowLeft: [-pas, 0], ArrowRight: [pas, 0], ArrowUp: [0, -pas], ArrowDown: [0, pas] }[e.key];
    if (!d) return;
    e.preventDefault();
    setCadre(deplacerCadre(cadre, d[0]!, d[1]!, { l: image.width, h: image.height }));
  };

  const utiliser = async () => {
    if (!image || !cadre) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const sortie = document.createElement("canvas");
      dessiner(sortie, image, cadre, 256);
      let blob = await new Promise<Blob | null>((ok) => sortie.toBlob(ok, "image/png"));
      if (blob && blob.size > 480_000) {
        // Trop lourd en PNG : en JPEG sur fond blanc (le fond du logo dans la barre du site).
        const blanc = document.createElement("canvas");
        blanc.width = sortie.width;
        blanc.height = sortie.height;
        const c = blanc.getContext("2d", { alpha: false });
        if (c) {
          c.fillStyle = "#fff";
          c.fillRect(0, 0, blanc.width, blanc.height);
          c.drawImage(sortie, 0, 0);
        }
        blob = await new Promise<Blob | null>((ok) => blanc.toBlob(ok, "image/jpeg", 0.9));
      }
      if (!blob) throw new Error();
      const refus = await onEnvoyer(blob);
      if (refus) setErreur(refus);
    } catch {
      setErreur("Le logo n'a pas été enregistré. Réessaie.");
    } finally {
      setEnvoi(false);
    }
  };

  const plan = image && base ? { l: image.width * base, h: image.height * base } : null;
  const coins: { id: Coin; nom: string; place: string; trait: string }[] = [
    { id: "hg", nom: "en haut à gauche", place: "-left-[22px] -top-[22px]", trait: "border-l-[4px] border-t-[4px] left-[19px] top-[19px]" },
    { id: "hd", nom: "en haut à droite", place: "-right-[22px] -top-[22px]", trait: "border-r-[4px] border-t-[4px] right-[19px] top-[19px]" },
    { id: "bg", nom: "en bas à gauche", place: "-left-[22px] -bottom-[22px]", trait: "border-l-[4px] border-b-[4px] left-[19px] bottom-[19px]" },
    { id: "bd", nom: "en bas à droite", place: "-right-[22px] -bottom-[22px]", trait: "border-r-[4px] border-b-[4px] right-[19px] bottom-[19px]" },
  ];

  return (
    <dialog
      ref={dialogue}
      aria-label="Recadrer mon logo"
      onCancel={(e) => {
        e.preventDefault();
        if (!envoi) onAnnuler();
      }}
      className="cadrage-logo m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-[#0F0F10] p-0 text-white backdrop:bg-black/70 sm:m-auto sm:h-[min(92dvh,820px)] sm:max-w-2xl sm:rounded-[28px]"
      style={ecranVisible ? { width: ecranVisible.l, height: ecranVisible.h, left: window.visualViewport?.offsetLeft ?? 0, top: window.visualViewport?.offsetTop ?? 0, position: "fixed" } : undefined}
    >
      {/* Une seule colonne, jamais plus large que l'écran : un nom d'entreprise long poussait les boutons dehors (25 décembre 2026). */}
      <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto_auto]">
        <div className="flex items-center justify-between gap-3 px-4 pt-[max(0.9rem,env(safe-area-inset-top))] pb-2">
          <div className="min-w-0">
            <h2 className="text-[18px] font-extrabold">Recadrer mon logo</h2>
            <p className="text-[13px] text-white/70">Déplace les coins au doigt. Pince pour zoomer.</p>
          </div>
          <button type="button" disabled={!depart || envoi} onClick={() => { if (depart) setCadre(depart); setVue({ s: 1, tx: 0, ty: 0 }); }} className="pressable inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-bold text-white/90 disabled:opacity-40">
            <RotateCcw size={16} aria-hidden="true" /> Tout le logo
          </button>
        </div>

        <div ref={scene} className="relative overflow-hidden touch-none select-none" onPointerDown={(e) => debut(e, { type: "vue" })} onPointerMove={bouge} onPointerUp={fin} onPointerCancel={fin} onWheel={molette}>
          {lecture ? <p role="status" className="absolute inset-0 grid place-items-center text-[15px] text-white/80">Ouverture de ton logo…</p> : null}
          {plan && cadre ? (
            <div className="absolute top-1/2 left-1/2" style={{ width: plan.l, height: plan.h, transform: `translate(calc(-50% + ${vue.tx}px), calc(-50% + ${vue.ty}px)) scale(${vue.s})` }}>
              <canvas ref={toileImage} role="img" aria-label="Ton logo en entier" className="absolute inset-0 size-full bg-[repeating-conic-gradient(#3a3a3e_0_25%,#2a2a2e_0_50%)] bg-[length:16px_16px]" />
              <div
                role="group"
                tabIndex={0}
                aria-label="Cadre du logo : glisse pour le déplacer, flèches du clavier"
                onKeyDown={clavier}
                onPointerDown={(e) => debut(e, { type: "cadre" })}
                className="absolute cursor-move outline-none focus-visible:ring-2 focus-visible:ring-[#FED206]"
                style={{ left: cadre.x * base, top: cadre.y * base, width: cadre.l * base, height: cadre.h * base, boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)" }}
              >
                <span aria-hidden="true" className="pointer-events-none absolute inset-0 border border-white/90" />
                <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,transparent_33.2%,rgba(255,255,255,.35)_33.3%,transparent_33.5%,transparent_66.5%,rgba(255,255,255,.35)_66.6%,transparent_66.8%),linear-gradient(to_bottom,transparent_33.2%,rgba(255,255,255,.35)_33.3%,transparent_33.5%,transparent_66.5%,rgba(255,255,255,.35)_66.6%,transparent_66.8%)]" />
                {coins.map((c) => (
                  <span
                    key={c.id}
                    role="button"
                    aria-label={`Coin ${c.nom}`}
                    onPointerDown={(e) => debut(e, { type: "coin", coin: c.id })}
                    className={`absolute size-11 touch-none ${c.place}`}
                    style={{ transform: `scale(${1 / vue.s})` }}
                  >
                    <span aria-hidden="true" className={`absolute size-[22px] border-white ${c.trait}`} />
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="px-4 pt-3">
          <p className="mb-1.5 text-[13px] font-bold text-white/75">Dans la barre de ton site</p>
          <div className="flex min-h-14 min-w-0 items-center gap-3 overflow-hidden rounded-xl bg-white px-3 text-[#14110F]">
            <canvas ref={barre} role="img" aria-label="Aperçu du logo recadré" className="h-10 w-auto max-w-[112px] shrink-0 object-contain sm:max-w-[140px]" />
            <span className="min-w-0 truncate text-[15px] font-extrabold">{nom}</span>
          </div>
          {erreur ? <p role="alert" className="mt-2 text-[14px] font-bold text-[#FF8A80]">{erreur}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button type="button" disabled={envoi} onClick={onAnnuler} className="pressable min-h-12 rounded-2xl border border-white/30 text-[16px] font-bold text-white">
            Annuler
          </button>
          <button type="button" disabled={!image || !cadre || envoi} onClick={() => void utiliser()} className="pressable min-h-12 rounded-2xl bg-[#FED206] text-[16px] font-extrabold text-[#17150F] disabled:opacity-50">
            {envoi ? "Envoi…" : "Utiliser ce logo"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/**
 * UN SEUL OUTIL (Greg, 6 décembre 2026 : « disponible aussi dans le Profil, le même outil, pas un deuxième ») : Mon site ›
 * Photos et Profil › Apparence passent par ces deux fonctions et par `CadrageLogo`.
 */
/** Le logo actuel du compte, en fichier, pour le recadrer à nouveau ; rend null s'il ne se charge pas. */
export async function logoActuel(version: number): Promise<File | null> {
  try {
    const id = getActiveCompanyId();
    const reponse = await fetch(`/v1/company/logo?v=${version}`, { credentials: "same-origin", headers: id ? { "x-company-id": id } : {} });
    if (!reponse.ok) return null;
    const blob = await reponse.blob();
    return new File([blob], "logo", { type: blob.type });
  } catch {
    return null;
  }
}

/** Envoie le logo recadré ; rend la phrase d'un refus (logo de Mobiiz, fichier trop lourd…), ou null. */
export async function envoyerLogoRecadre<T = unknown>(logo: Blob): Promise<{ profil: T } | { refus: string }> {
  try {
    const form = new FormData();
    form.append("file", logo, logo.type === "image/png" ? "logo.png" : "logo.jpg");
    return { profil: await api<T>("/v1/company/logo", { method: "PUT", body: form }) };
  } catch (err) {
    return { refus: (err instanceof ApiError && err.phrase) || "Le logo n'a pas été enregistré." };
  }
}
