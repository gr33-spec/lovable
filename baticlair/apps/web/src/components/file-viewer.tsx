"use client";

import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { Download, Printer, Share2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getActiveCompanyId } from "@/lib/api";
import { OPEN_FILE_EVENT, type OpenFileRequest } from "@/lib/open-document";
import { PdfPages } from "./pdf-pages";
import { figerLaPage } from "../lib/figer-page";
import { usePiegeAFocus } from "@/lib/piege-a-focus";

type Loaded = OpenFileRequest & { objectUrl: string; file: File };

/** Une réponse de l'API ne dépasse pas 4,5 Mo chez l'hébergeur : un gros fichier se relit par plages de 3 Mo. */
const RANGE_BYTES = 3_000_000;

export async function fetchWhole(url: string, headers: Record<string, string>): Promise<Blob> {
  const get = async (start: number) => {
    const res = await fetch(url, { headers: { ...headers, range: `bytes=${start}-${start + RANGE_BYTES - 1}` }, credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    return res;
  };
  const first = await get(0);
  const total = Number(/\/(\d+)$/.exec(first.headers.get("content-range") ?? "")?.[1]);
  // 200 : le fichier entier d'un coup (document généré, petit fichier).
  if (first.status !== 206 || !total) return first.blob();
  const type = first.headers.get("content-type") ?? "";
  const pieces: Blob[] = [await first.blob()];
  for (let at = RANGE_BYTES; at < total; at += RANGE_BYTES) pieces.push(await (await get(at)).blob());
  return new Blob(pieces, { type });
}

/**
 * L'AFFICHEUR DE DOCUMENTS : le PDF ou la photo s'ouvre par-dessus l'écran, avec une barre qui ne disparaît jamais :
 * « Fermer » en haut, « Partager » (Mail, WhatsApp, Fichiers… : la feuille de partage du téléphone) et « Télécharger »
 * en bas. On ne reste jamais coincé dans un PDF.
 */
export function FileViewer() {
  const [request, setRequest] = useState<OpenFileRequest | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState(false);
  // Le PDF se dessine page par page, en entier (`PdfPages`) ; s'il n'y arrive pas, l'afficheur du téléphone prend le relais.
  const [native, setNative] = useState(false);
  const toNative = useCallback(() => setNative(true), []);
  // « Imprimer » (recette du 25 décembre 2026) : seulement sur ordinateur (souris) ; sur téléphone, l'impression d'un fichier
  // ouvert ainsi ne marche pas, on passe par « Partager ». Le fichier est chargé dans un cadre caché, puis l'impression du
  // navigateur s'ouvre sur lui (jamais sur la page de Mobiiz).
  const [ordinateur, setOrdinateur] = useState(false);
  useEffect(() => {
    // Connu seulement dans le navigateur, une fois monté.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrdinateur(window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false);
  }, []);
  const cadre = useRef<HTMLIFrameElement | null>(null);
  const retirerCadre = () => {
    cadre.current?.remove();
    cadre.current = null;
  };
  const imprimer = (url: string) => {
    retirerCadre();
    const f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true");
    f.tabIndex = -1;
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    // Après l'impression, le clavier revient au bouton « Imprimer » (sinon Échap restait dans le cadre caché).
    const avant = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rendre = () => {
      window.focus();
      if (avant?.isConnected) avant.focus({ preventScroll: true });
    };
    f.onload = () => {
      try {
        f.contentWindow!.addEventListener("afterprint", rendre);
        f.contentWindow!.focus();
        f.contentWindow!.print();
        rendre();
      } catch {
        // Le navigateur refuse d'imprimer le cadre : le fichier s'ouvre dans un onglet, d'où il s'imprime.
        window.open(url, "_blank", "noopener");
      }
    };
    f.src = url;
    document.body.appendChild(f);
    cadre.current = f;
  };

  const close = useCallback(() => {
    cadre.current?.remove();
    cadre.current = null;
    setRequest(null);
    setError(false);
    setLoaded((current) => {
      if (current) URL.revokeObjectURL(current.objectUrl);
      return null;
    });
  }, []);

  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<OpenFileRequest>).detail;
      setLoaded((current) => {
        if (current) URL.revokeObjectURL(current.objectUrl);
        return null;
      });
      setError(false);
      setNative(false);
      setRequest(detail);
    };
    window.addEventListener(OPEN_FILE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_FILE_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!request) return;
    let cancelled = false;
    const headers: Record<string, string> = {};
    const companyId = getActiveCompanyId();
    if (companyId) headers["x-company-id"] = companyId;
    fetchWhole(request.url, headers)
      .then((blob) => {
        if (cancelled) return;
        const file = new File([blob], request.fileName, { type: blob.type || "application/pdf" });
        setLoaded({ ...request, objectUrl: URL.createObjectURL(file), file });
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [request]);

  // Retour du fondateur (2026-10-12, capture iPhone) : la liste réapparaissait sous « Partager / Télécharger ». Plein écran en
  // 100dvh (jamais 100vh), et la page derrière ne défile plus tant que le document est ouvert.
  useEffect(() => {
    if (!request) return;
    const previous = figerLaPage();
    return () => {
      previous();
    };
  }, [request]);

  // Échap ne ferme que le document (la fenêtre du dessous, « Devis reçus » par exemple, reste ouverte) ; Tab y reste.
  const fenetre = useRef<HTMLDivElement>(null);
  usePiegeAFocus(fenetre, { actif: !!request, onEchap: close });
  // Le retour du téléphone ferme cette fenêtre d'abord (Greg, 27 décembre 2026) ; avant, il quittait tout l'écran.
  useFermerAuRetour(!!request, close);

  if (!request) return null;
  const isImage = loaded?.file.type.startsWith("image/");
  const canShare = loaded && typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [loaded.file] });
  const share = async () => {
    if (!loaded) return;
    try {
      await navigator.share({ files: [loaded.file], title: loaded.title });
    } catch {
      // Partage annulé par l'artisan : rien à faire.
    }
  };
  const bar = "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-extrabold";

  return (
    <div ref={fenetre} role="dialog" aria-modal="true" aria-label={request.title} className="fixed top-0 left-0 z-[60] flex h-dvh w-full flex-col bg-ink">
      <div className="flex items-center gap-2 px-3 pt-[max(10px,env(safe-area-inset-top))] pb-2 text-white">
        <button
          type="button"
          onClick={close}
          aria-label="Fermer le document"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 text-[15px] font-bold text-white active:bg-white/25"
        >
          <X size={20} aria-hidden="true" />
          Fermer
        </button>
        <span className="min-w-0 grow truncate text-right text-sm font-semibold text-white/80">{request.title}</span>
      </div>
      <div className="flex min-h-0 grow items-stretch justify-center px-2">
        {error ? (
          <p role="alert" className="self-center px-6 text-center text-white">
            Le document n&apos;a pas pu s&apos;ouvrir. Vérifie la connexion et réessaie.
          </p>
        ) : !loaded ? (
          <span className="size-8 animate-spin self-center rounded-full border-4 border-white/30 border-t-white" aria-label="Chargement du document" />
        ) : isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={loaded.objectUrl} alt={loaded.title} className="max-h-full max-w-full self-center rounded-xl object-contain" />
        ) : !native ? (
          <PdfPages file={loaded.file} title={loaded.title} onError={toNative} />
        ) : loaded.file.type === "application/pdf" ? (
          <iframe title={loaded.title} src={loaded.objectUrl} className="h-full w-full max-w-3xl rounded-xl bg-white" />
        ) : (
          // Saboteur, 22 novembre 2026 : seul un PDF s'affiche dans un cadre ; tout autre fichier ne s'ouvre jamais comme une
          // page de Mobiiz (il se télécharge ou se partage).
          <p className="self-center px-6 text-center text-white">Ce fichier ne s&apos;affiche pas dans Mobiiz : télécharge-le pour l&apos;ouvrir.</p>
        )}
      </div>
      <div className="flex gap-2 px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))]">
        {canShare ? (
          <button type="button" onClick={() => void share()} className={`${bar} bg-white/15 text-white active:bg-white/25`}>
            <Share2 size={18} aria-hidden="true" />
            Partager
          </button>
        ) : null}
        {loaded && ordinateur && (isImage || loaded.file.type === "application/pdf") ? (
          <button type="button" onClick={() => imprimer(loaded.objectUrl)} className={`${bar} bg-white/15 text-white active:bg-white/25`}>
            <Printer size={18} aria-hidden="true" />
            Imprimer
          </button>
        ) : null}
        {loaded ? (
          <a href={loaded.objectUrl} download={loaded.fileName} className={`${bar} bg-cta text-on-accent`}>
            <Download size={18} aria-hidden="true" />
            Télécharger
          </a>
        ) : null}
      </div>
    </div>
  );
}
