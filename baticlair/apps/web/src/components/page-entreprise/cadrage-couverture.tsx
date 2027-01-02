"use client";

import { useEffect, useRef, useState } from "react";
import { PHOTO_MAX_ENTREE } from "@/lib/reduire-image";

type Position = { zoom: number; x: number; y: number };

function dessiner(toile: HTMLCanvasElement, image: ImageBitmap, position: Position, cote: number) {
  const l = image.width / position.zoom;
  const h = image.height / position.zoom;
  const echelle = Math.min(1, cote / Math.max(l, h));
  toile.width = Math.max(1, Math.round(l * echelle));
  toile.height = Math.max(1, Math.round(h * echelle));
  const contexte = toile.getContext("2d", { alpha: false });
  if (!contexte) return false;
  contexte.fillStyle = "#fff";
  contexte.fillRect(0, 0, toile.width, toile.height);
  contexte.drawImage(image, (image.width - l) * position.x / 100, (image.height - h) * position.y / 100, l, h, 0, 0, toile.width, toile.height);
  return true;
}

export function CadrageCouverture({ fichier, onAnnuler, onEnvoyer }: {
  fichier: File;
  onAnnuler: () => void;
  onEnvoyer: (fichier: File) => Promise<string | null>;
}) {
  const [image, setImage] = useState<ImageBitmap | null>(null);
  const [lecture, setLecture] = useState(true);
  const [position, setPosition] = useState<Position>({ zoom: 1, x: 50, y: 50 });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const tropLourde = fichier.size > PHOTO_MAX_ENTREE;

  useEffect(() => {
    if (tropLourde) return;
    let vivant = true;
    let bitmap: ImageBitmap | null = null;
    void (async () => {
      try {
        bitmap = await createImageBitmap(fichier, { imageOrientation: "from-image" });
        if (vivant) setImage(bitmap);
        else bitmap.close();
      } catch {
        // L’envoi habituel peut encore accepter un format que ce navigateur ne sait pas afficher.
      } finally {
        if (vivant) setLecture(false);
      }
    })();
    return () => { vivant = false; bitmap?.close(); };
  }, [fichier, tropLourde]);

  useEffect(() => {
    if (image && toile.current) dessiner(toile.current, image, position, 520);
  }, [image, position]);

  const utiliser = async () => {
    setEnvoi(true);
    setErreur(null);
    try {
      let sortie = fichier;
      if (image && position.zoom > 1) {
        const exportPhoto = document.createElement("canvas");
        if (!dessiner(exportPhoto, image, position, 2560)) throw new Error();
        const blob = await new Promise<Blob | null>((ok) => exportPhoto.toBlob(ok, "image/jpeg", 0.9));
        if (!blob) throw new Error();
        sortie = new File([blob], "couverture-recadree.jpg", { type: blob.type });
      }
      const refus = await onEnvoyer(sortie);
      if (refus) setErreur(refus);
      else onAnnuler();
    } catch {
      setErreur("Le cadrage n’a pas pu être enregistré. Réessaie ou choisis une autre photo.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div role="region" aria-label="Cadrer la nouvelle photo" className="grid gap-3 rounded-2xl border border-line bg-surface p-3">
      <h3 className="text-[16px] font-extrabold">Cadrer la nouvelle photo</h3>
      {tropLourde ? <p role="alert" className="text-[14px] font-bold text-ink">Cette photo dépasse 10 Mo.</p> : lecture ? (
        <p role="status" className="text-[14px] text-muted">Préparation de l’aperçu…</p>
      ) : image ? (
        <>
          <canvas ref={toile} role="img" aria-label="Aperçu du cadrage" className="mx-auto max-h-36 max-w-full rounded-xl object-contain" />
          <label className="grid gap-1 text-[13px] font-bold">
            Zoom <input type="range" min="1" max="3" step="0.05" value={position.zoom} disabled={envoi} onChange={(e) => setPosition({ ...position, zoom: e.currentTarget.valueAsNumber })} className="w-full accent-accent" />
          </label>
          {position.zoom > 1 ? (
            <div className="grid grid-cols-2 gap-3">
              {([["x", "Gauche / droite"], ["y", "Haut / bas"]] as const).map(([axe, libelle]) => (
                <label key={axe} className="grid min-w-0 gap-1 text-[13px] font-bold">
                  {libelle} <input type="range" min="0" max="100" value={position[axe]} disabled={envoi} onChange={(e) => setPosition({ ...position, [axe]: e.currentTarget.valueAsNumber })} className="w-full accent-accent" />
                </label>
              ))}
            </div>
          ) : null}
        </>
      ) : <p className="text-[14px] text-muted">Ton navigateur ne peut pas afficher cette photo. Tu peux l’envoyer telle quelle.</p>}
      {erreur ? <p role="alert" className="text-[14px] font-bold text-ink">{erreur}</p> : null}
      <div className="flex flex-wrap gap-2">
        {!tropLourde ? <button type="button" disabled={lecture || envoi} onClick={() => void utiliser()} className="pressable min-h-11 rounded-full bg-accent px-3 text-[14px] font-bold text-on-accent disabled:opacity-50">{envoi ? "Envoi…" : "Utiliser cette photo"}</button> : null}
        <button type="button" disabled={envoi} onClick={onAnnuler} className="pressable min-h-11 rounded-full border border-line px-3 text-[14px] font-bold">Annuler</button>
      </div>
    </div>
  );
}
