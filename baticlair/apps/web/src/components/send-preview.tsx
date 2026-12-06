"use client";

import { ChevronDown, FileText, Send, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PdfPages } from "@/components/pdf-pages";
import { Button, ErrorNotice, Spinner } from "@/components/ui";
import { api, getActiveCompanyId, type QuotePreview } from "@/lib/api";
import { openFile } from "@/lib/open-document";
import { useResource } from "@/lib/use-resource";

/**
 * « Aperçu » (retour du fondateur, 2026-10-10 : « un bouton pour prévisualiser le PDF et le mail envoyé ») : l'objet et le
 * mail mot pour mot, et le PDF joint, sortis du même générateur que ce qui part (§45.9). Rien ne part d'ici ; « Envoyer au
 * fournisseur » mène seulement à « À qui j'envoie ? ».
 *
 * RÈGLE CHANGÉE (Greg, 5 décembre 2026, point 6) : avant, le mail en premier et le PDF derrière « Voir le PDF » → le PDF
 * s'affiche EN GRAND dès l'ouverture (c'est ce que le négoce lit), « Voir l'e-mail envoyé » le déplie dessous ;
 * « Demander les prix à mes négoces » reste en bas.
 */
export function SendPreview({ projectId, onSend, onClose }: { projectId: string; onSend: () => void; onClose: () => void }) {
  const id = encodeURIComponent(projectId);
  const fetchPreview = useCallback((signal: AbortSignal) => api<QuotePreview>(`/v1/projects/${id}/price-requests/preview`, { method: "POST", body: {}, signal }), [id]);
  const { data, error, reload } = useResource(fetchPreview);
  const urlPdf = `/v1/projects/${id}/demande-de-devis.pdf?apercu=1`;
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [pdfEnPanne, setPdfEnPanne] = useState(false);
  const [voirMail, setVoirMail] = useState(false);
  useEffect(() => {
    let annule = false;
    const headers: Record<string, string> = {};
    const companyId = getActiveCompanyId();
    if (companyId) headers["x-company-id"] = companyId;
    fetch(urlPdf, { headers, credentials: "same-origin" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        if (!annule) setPdf(blob);
      })
      .catch(() => {
        if (!annule) setPdfEnPanne(true);
      });
    return () => {
      annule = true;
    };
  }, [urlPdf]);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="Ce que reçoit le fournisseur" className="fixed top-0 left-0 z-50 flex h-dvh w-full flex-col bg-ground">
      <div className="flex items-center justify-between gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <h2 className="font-display text-[20px] font-extrabold">Ce que reçoit le fournisseur</h2>
        <button type="button" onClick={onClose} aria-label="Revenir à mon chantier" className="inline-flex size-11 items-center justify-center rounded-xl">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 grow overflow-y-auto px-3 pb-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">
          {error && !data ? <ErrorNotice error={error} onRetry={reload} /> : null}
          {!data && !error ? <Spinner /> : null}
          {data ? (
            <>
              <section aria-label="Le PDF envoyé au négoce" className="overflow-hidden rounded-xl bg-surface shadow-card">
                {pdf && !pdfEnPanne ? (
                  <PdfPages file={pdf} title="Le PDF envoyé au négoce" onError={() => setPdfEnPanne(true)} largeur />
                ) : pdfEnPanne ? (
                  <p className="p-4 text-[15px] text-muted">Le PDF ne s&apos;affiche pas ici. Ouvre-le en plein écran.</p>
                ) : (
                  <div className="p-6">
                    <Spinner />
                  </div>
                )}
              </section>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" className="grow" aria-expanded={voirMail} onClick={() => setVoirMail((v) => !v)}>
                  <ChevronDown size={18} aria-hidden="true" className={voirMail ? "rotate-180" : ""} />
                  {voirMail ? "Masquer l'e-mail" : "Voir l'e-mail envoyé"}
                </Button>
                <Button variant="secondary" className="grow" onClick={() => openFile({ url: urlPdf, title: "Le PDF joint", fileName: "demande-de-devis.pdf" })}>
                  <FileText size={18} aria-hidden="true" />
                  Voir le PDF
                </Button>
              </div>
              {voirMail ? (
                <section aria-label="Le mail" className="rounded-xl bg-surface p-4 shadow-card">
                  <p className="text-[15px]">
                    <span className="font-bold">Objet : </span>
                    {data.subject}
                  </p>
                  <pre className="mt-3 font-sans text-[14px] leading-snug whitespace-pre-wrap">{data.mail}</pre>
                </section>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1 bg-ground px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-line">
        <Button className="min-h-14 w-full max-w-2xl text-[17px]" onClick={onSend}>
          <Send size={18} aria-hidden="true" />
          Demander les prix à mes négoces
        </Button>
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center text-sm font-bold text-muted">
          Revenir à ma liste
        </button>
      </div>
    </div>
  );
}
