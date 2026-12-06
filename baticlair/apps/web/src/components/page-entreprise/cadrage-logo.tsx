"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, getActiveCompanyId } from "@/lib/api";

/**
 * RECADRER SON LOGO (Greg, 6 décembre 2026 : « mon logo s'affichait en tout petit, je veux pouvoir le recadrer ») : les
 * marges vides autour du logo sont retirées d'office (fond uni ou transparent), puis l'artisan choisit la forme (telle
 * quelle, carrée, en longueur), le zoom et la position, et voit le résultat dans la barre de son site avant de l'envoyer.
 * Tout se fait dans le navigateur ; le fichier envoyé est l'image recadrée (PNG, transparence gardée).
 */

export type Forme = "auto" | "carre" | "large";
const FORMES: { id: Forme; libelle: string }[] = [
  { id: "auto", libelle: "Telle quelle" },
  { id: "carre", libelle: "Carrée" },
  { id: "large", libelle: "En longueur" },
];
export type Boite = { x: number; y: number; l: number; h: number };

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
 * Le cadre à découper : la forme voulue autour du dessin (marge de 6 %), réduit par le zoom, déplacé par la position.
 * Une image au fond plein (photo, JPEG) : le cadre reste DANS l'image (retour du 6 décembre 2026 : en « Carrée », une
 * photo sortait avec une bande vide et ne paraissait pas carrée) ; trop grand, il rétrécit en gardant sa forme, débordant,
 * il glisse vers l'intérieur. Un logo au fond transparent (`dans` absent) garde sa marge : rien du dessin n'est coupé.
 */
export function cadreDe(dessin: Boite, forme: Forme, zoom: number, px: number, py: number, dans?: { l: number; h: number }): Boite {
  const marge = Math.max(dessin.l, dessin.h) * 0.06;
  let l = dessin.l + 2 * marge;
  let h = dessin.h + 2 * marge;
  const ratio = forme === "carre" ? 1 : forme === "large" ? 3 : l / h;
  if (l / h < ratio) l = h * ratio;
  else h = l / ratio;
  const image = dans ?? { l: Infinity, h: Infinity };
  const reduction = Math.min(1, image.l / l, image.h / h);
  l *= reduction;
  h *= reduction;
  const lz = l / zoom;
  const hz = h / zoom;
  const cx = dessin.x + dessin.l / 2 + ((px - 50) / 50) * (l - lz) / 2;
  const cy = dessin.y + dessin.h / 2 + ((py - 50) / 50) * (h - hz) / 2;
  if (!dans) return { x: cx - lz / 2, y: cy - hz / 2, l: lz, h: hz };
  const x = Math.min(Math.max(cx - lz / 2, 0), dans.l - lz);
  const y = Math.min(Math.max(cy - hz / 2, 0), dans.h - hz);
  return { x, y, l: lz, h: hz };
}

function dessiner(toile: HTMLCanvasElement, image: ImageBitmap, cadre: Boite, hauteur: number) {
  toile.height = hauteur;
  toile.width = Math.min(1024, Math.max(1, Math.round((hauteur * cadre.l) / cadre.h)));
  const c = toile.getContext("2d");
  if (!c) return;
  c.clearRect(0, 0, toile.width, toile.height);
  c.drawImage(image, cadre.x, cadre.y, cadre.l, cadre.h, 0, 0, toile.width, toile.height);
}

export function CadrageLogo({ fichier, nom, onAnnuler, onEnvoyer }: {
  fichier: File;
  /** Le nom de l'entreprise, écrit à côté du logo dans l'aperçu de la barre du site. */
  nom: string;
  onAnnuler: () => void;
  /** Envoie le logo recadré ; rend la phrase d'un refus, ou null. */
  onEnvoyer: (logo: Blob) => Promise<string | null>;
}) {
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [dessin, setDessin] = useState<Boite | null>(null);
  const [fondTransparent, setFondTransparent] = useState(false);
  const [lecture, setLecture] = useState(true);
  const [forme, setForme] = useState<Forme>("auto");
  const [zoom, setZoom] = useState(1);
  const [px, setPx] = useState(50);
  const [py, setPy] = useState(50);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const apercu = useRef<HTMLCanvasElement>(null);
  const barre = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let vivant = true;
    let bitmap: ImageBitmap | null = null;
    void (async () => {
      try {
        bitmap = await createImageBitmap(fichier, { imageOrientation: "from-image" });
        // Les marges se cherchent sur une copie réduite (rapide), puis se reportent à la taille réelle.
        const echelle = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
        const t = document.createElement("canvas");
        t.width = Math.max(1, Math.round(bitmap.width * echelle));
        t.height = Math.max(1, Math.round(bitmap.height * echelle));
        const c = t.getContext("2d", { willReadFrequently: true });
        let boite: Boite = { x: 0, y: 0, l: bitmap.width, h: bitmap.height };
        let transparent = false;
        if (c) {
          c.drawImage(bitmap, 0, 0, t.width, t.height);
          const pixels = c.getImageData(0, 0, t.width, t.height).data;
          transparent = pixels[3]! < 16;
          const b = bordsDuDessin(pixels, t.width, t.height);
          boite = { x: b.x / echelle, y: b.y / echelle, l: b.l / echelle, h: b.h / echelle };
        }
        if (vivant) {
          setImage(bitmap);
          setDessin(boite);
          setFondTransparent(transparent);
        } else bitmap.close();
      } catch {
        if (vivant) setErreur("Ton navigateur ne peut pas lire cette image. Essaie un PNG ou un JPEG.");
      } finally {
        if (vivant) setLecture(false);
      }
    })();
    return () => { vivant = false; bitmap?.close(); };
  }, [fichier]);

  const cadre = useMemo(() => (dessin && image ? cadreDe(dessin, forme, zoom, px, py, fondTransparent ? undefined : { l: image.width, h: image.height }) : null), [dessin, image, fondTransparent, forme, zoom, px, py]);
  useEffect(() => {
    if (!image || !cadre) return;
    if (apercu.current) dessiner(apercu.current, image, cadre, 160);
    if (barre.current) dessiner(barre.current, image, cadre, 80);
  }, [image, cadre]);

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
        if (c) { c.fillStyle = "#fff"; c.fillRect(0, 0, blanc.width, blanc.height); c.drawImage(sortie, 0, 0); }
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

  return (
    <div role="region" aria-label="Recadrer mon logo" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-line bg-surface p-3">
      <h3 className="text-[16px] font-extrabold">Recadrer mon logo</h3>
      {lecture ? <p role="status" className="text-[14px] text-muted">Préparation de l&apos;aperçu…</p> : null}
      {image && cadre ? (
        <>
          <p className="text-[14px] text-muted">Les marges vides sont déjà retirées. Ajuste si besoin.</p>
          <div className="grid min-w-0 place-items-center overflow-hidden rounded-xl bg-[repeating-conic-gradient(#e7e5e0_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-3">
            <canvas ref={apercu} role="img" aria-label="Aperçu du logo recadré" className="h-auto max-h-24 w-auto max-w-full object-contain" />
          </div>
          <div role="group" aria-label="Forme du logo" className="flex flex-wrap gap-2">
            {FORMES.map((f) => (
              <button key={f.id} type="button" aria-pressed={forme === f.id} disabled={envoi} onClick={() => { setForme(f.id); setPx(50); setPy(50); }} className={`pressable min-h-11 rounded-full px-3 text-[14px] font-bold ${forme === f.id ? "bg-accent text-on-accent" : "border border-line bg-transparent text-ink"}`}>
                {f.libelle}
              </button>
            ))}
          </div>
          <label className="grid gap-1 text-[14px] font-bold">
            Zoom <input type="range" min="1" max="3" step="0.05" value={zoom} disabled={envoi} onChange={(e) => setZoom(e.currentTarget.valueAsNumber)} className="w-full accent-accent" />
          </label>
          {zoom > 1 || forme !== "auto" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="grid min-w-0 gap-1 text-[14px] font-bold">
                Gauche / droite <input type="range" min="0" max="100" value={px} disabled={envoi} onChange={(e) => setPx(e.currentTarget.valueAsNumber)} className="w-full accent-accent" />
              </label>
              <label className="grid min-w-0 gap-1 text-[14px] font-bold">
                Haut / bas <input type="range" min="0" max="100" value={py} disabled={envoi} onChange={(e) => setPy(e.currentTarget.valueAsNumber)} className="w-full accent-accent" />
              </label>
            </div>
          ) : null}
          <div>
            <p className="mb-1 text-[13px] font-bold text-muted">Dans la barre de ton site</p>
            <div className="flex min-h-14 min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-line bg-white px-3 text-[#14110F]">
              <canvas ref={barre} aria-hidden="true" className="h-10 w-auto max-w-[112px] shrink-0 object-contain sm:max-w-[140px]" />
              <span className="truncate text-[15px] font-extrabold">{nom}</span>
            </div>
          </div>
        </>
      ) : null}
      {erreur ? <p role="alert" className="text-[14px] font-bold text-danger">{erreur}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!image || envoi} onClick={() => void utiliser()} className="pressable min-h-11 rounded-full bg-accent px-4 text-[14px] font-bold text-on-accent disabled:opacity-50">
          {envoi ? "Envoi…" : "Utiliser ce logo"}
        </button>
        <button type="button" disabled={envoi} onClick={onAnnuler} className="pressable min-h-11 rounded-full border border-line px-4 text-[14px] font-bold">Annuler</button>
      </div>
    </div>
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
