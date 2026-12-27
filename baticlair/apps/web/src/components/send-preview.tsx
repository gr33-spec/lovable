"use client";

import { Pencil, Send, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PdfPages } from "@/components/pdf-pages";
import { Button, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, getActiveCompanyId, type QuotePreview } from "@/lib/api";
import { openFile } from "@/lib/open-document";
import { useResource } from "@/lib/use-resource";
import { figerLaPage } from "../lib/figer-page";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * « Aperçu » (retour du fondateur, 2026-10-10 : « un bouton pour prévisualiser le PDF et le mail envoyé ») : l'objet et le
 * mail mot pour mot, et le PDF joint, sortis du même générateur que ce qui part (§45.9). Rien ne part d'ici ; « Envoyer au
 * fournisseur » mène seulement à « À qui j'envoie ? ».
 *
 * RÈGLE CHANGÉE (Greg, 12 décembre 2026 : « Voir l'e-mail » ouvrait l'e-mail sous le PDF, hors de l'écran, il a cru que ça
 * ne marchait pas) : avant, le PDF en grand puis les boutons « Voir l'e-mail envoyé / Masquer l'e-mail » et « Voir le PDF »
 * → deux onglets sous le titre, « L'e-mail » (affiché en premier) et « Le PDF » ; le contenu change sur place, en haut de
 * l'écran. « Demander les prix à mes négoces » et « Revenir à ma liste » restent fixes en bas.
 *
 * RÈGLE CHANGÉE (Greg, 24 décembre 2026) : avant, « L'e-mail » s'affichait en premier → « Le PDF » est le premier onglet, et
 * celui qui s'ouvre toujours. NOUVEAU : « Modifier l'e-mail » ; le texte réécrit est gardé pour ce chantier.
 *
 * RÈGLE CHANGÉE (Greg, 25 décembre 2026, iPhone : clavier ouvert, on ne voyait plus ce qu'on écrivait) : avant, le champ
 * sous l'objet et l'étiquette « Ton e-mail », les onglets visibles, le gros bouton jaune d’enregistrement et
 * « Annuler » en bas → un écran d'écriture : en haut la croix (Annuler) et un petit « Enregistrer », l'objet sur une ligne,
 * puis le texte jusqu'au clavier (la fenêtre suit la zone visible, `ChampVisible`) ; plus d'onglets ni de bouton en bas ;
 * l'aide se range pendant la saisie. Le champ n'est plus nommé « mail » et porte `TEXTE_LIBRE` : Safari n'y propose plus
 * mots de passe, cartes ni adresses. Échap annule, Ctrl/Cmd + Entrée enregistre.
 */
export function SendPreview({ projectId, onSend, onClose }: { projectId: string; onSend: () => void; onClose: () => void }) {
  const id = encodeURIComponent(projectId);
  const fetchPreview = useCallback(
    (signal: AbortSignal) =>
      api<QuotePreview>(`/v1/projects/${id}/price-requests/preview`, {
        method: "POST",
        body: {},
        signal,
      }),
    [id],
  );
  const { data, setData, error, reload } = useResource(fetchPreview);
  const urlPdf = `/v1/projects/${id}/demande-de-devis.pdf?apercu=1`;
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [pdfEnPanne, setPdfEnPanne] = useState(false);
  const [onglet, setOnglet] = useState<"email" | "pdf">("pdf");
  // Le texte en cours de modification ; null : on lit seulement.
  const [brouillon, setBrouillon] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [refus, setRefus] = useState<ApiError | null>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const enModification = brouillon !== null;
  // Le clavier est sur le champ : l'aide se range, le texte prend toute la place.
  const [saisie, setSaisie] = useState(false);
  // Un texte changé ne se perd pas d'un toucher : la croix demande d'abord ; le retour du téléphone le garde.
  const [quitter, setQuitter] = useState(false);
  const change = brouillon !== null && brouillon !== data?.mail;
  // Le retour du téléphone ferme cette fenêtre d'abord (Greg, 27 décembre 2026) ; avant, il quittait tout l'écran.
  useFermerAuRetour(true, () => void fermer());
  function demanderAnnulation() {
    if (change) setQuitter(true);
    else annulerModification();
  }
  useFermerAuRetour(enModification, () => (change ? void enregistrer(brouillon) : annulerModification()));
  function annulerModification() {
    if (enCours) return;
    setQuitter(false);
    setBrouillon(null);
    setRefus(null);
    setSaisie(false);
  }
  useEffect(() => {
    if (enModification) champ.current?.focus({ preventScroll: true });
  }, [enModification]);
  async function enregistrer(texte: string | null): Promise<boolean> {
    setEnCours(true);
    setRefus(null);
    setQuitter(false);
    try {
      setData(
        await api<QuotePreview>(`/v1/projects/${id}/price-requests/mail`, {
          method: "PUT",
          body: { texte },
        }),
      );
      setBrouillon(null);
      return true;
    } catch (e) {
      setRefus(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      return false;
    } finally {
      setEnCours(false);
    }
  }
  // La croix pendant la modification : ce qui vient d'être écrit est gardé, jamais perdu.
  async function fermer() {
    if (enCours) return;
    if (brouillon !== null && brouillon !== data?.mail && !(await enregistrer(brouillon))) return;
    onClose();
  }
  // Le clavier de l'ordinateur reste dans l'aperçu ; Échap annule l'écriture, sinon revient à la liste (25 décembre 2026).
  const fenetre = useRef<HTMLDivElement>(null);
  usePiegeAFocus(fenetre, { onEchap: () => (enModification ? demanderAnnulation() : void fermer()) });
  const contenu = useRef<HTMLDivElement>(null);
  // Le contenu de l'onglet choisi s'affiche en haut, jamais sous l'écran.
  useEffect(() => {
    contenu.current?.scrollTo({ top: 0 });
  }, [onglet]);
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
    const previous = figerLaPage();
    return () => {
      previous();
    };
  }, []);
  // Cause du glissement sur iPhone (Greg, 12 décembre 2026, captures 5 et 6) : un contenu de la page DERRIÈRE qui dépasse de la
  // largeur élargit l'écran de Safari, et une fenêtre `fixed` prend alors cette largeur. Tant que l'aperçu est ouvert, la page
  // ne peut plus déborder de côté (`overflow-x: clip`, qui ne touche ni au défilement vertical ni aux éléments collés).
  useEffect(() => {
    const cibles = [document.documentElement, document.body];
    const avant = cibles.map((el) => el.style.overflowX);
    for (const el of cibles) el.style.overflowX = "clip";
    return () => cibles.forEach((el, i) => (el.style.overflowX = avant[i] ?? ""));
  }, []);
  return (
    <div
      ref={fenetre}
      role="dialog"
      aria-modal="true"
      aria-label="Ce que reçoit le fournisseur" // Greg, 12 décembre 2026 (iPhone : l'écran débordait et glissait de gauche à droite) : la fenêtre ne dépasse jamais la
      // largeur du téléphone et rien n'y défile de côté ; le PDF garde son zoom à deux doigts (dans son cadre).
      className="fixed top-0 right-0 left-0 z-50 flex h-dvh w-full max-w-[100vw] flex-col overflow-x-hidden bg-ground"
    >
      {enModification ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-line pr-3 pl-2 pt-[max(8px,env(safe-area-inset-top))] pb-2">
          <button
            type="button"
            disabled={enCours}
            onClick={demanderAnnulation}
            aria-label="Annuler la modification"
            className="pressable inline-flex size-11 shrink-0 items-center justify-center rounded-xl"
          >
            <X size={22} aria-hidden="true" />
          </button>
          <h2 className="min-w-0 grow truncate font-display text-[17px] font-extrabold">Modifier l&apos;e-mail</h2>
          <Button className="min-h-10 shrink-0 px-4 text-[15px]" disabled={enCours} onClick={() => void enregistrer(brouillon)}>
            {enCours ? "…" : "Enregistrer"}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
            <h2 className="font-display text-[20px] font-extrabold">Ce que reçoit le fournisseur</h2>
            <button type="button" onClick={() => void fermer()} aria-label="Revenir à mon chantier" className="inline-flex size-11 items-center justify-center rounded-xl">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div role="tablist" aria-label="Ce que reçoit le fournisseur" className="mx-auto flex w-full max-w-2xl shrink-0 gap-1 px-3 pb-2">
            {(
              [
                ["pdf", "Le PDF"],
                ["email", "L'e-mail"],
              ] as const
            ).map(([cle, nom]) => (
              <button
                key={cle}
                type="button"
                role="tab"
                id={`apercu-onglet-${cle}`}
                aria-selected={onglet === cle}
                aria-controls={`apercu-panneau-${cle}`}
                onClick={() => setOnglet(cle)}
                className={`min-h-11 grow rounded-xl px-4 text-[16px] font-bold transition-colors ${onglet === cle ? "border-2 border-accent bg-surface text-ink shadow-card" : "border border-line bg-transparent text-muted"}`}
              >
                {nom}
              </button>
            ))}
          </div>
        </>
      )}
      {/* Derrière le clavier : le fond de l'écran d'écriture, jamais la liste du chantier. */}
      {enModification ? <div aria-hidden="true" className="fixed inset-x-0 top-0 -z-10 h-[200vh] bg-ground" /> : null}
      {enModification && data ? (
        <div className="mx-auto flex min-h-0 w-full max-w-2xl grow flex-col gap-2 px-3 pt-2 pb-4">
          <p className="shrink-0 truncate text-[14px] text-muted">
            <span className="font-bold text-ink">Objet : </span>
            {data.subject}
          </p>
          {quitter ? (
            <div role="alert" className="flex shrink-0 flex-wrap items-center justify-between gap-x-3">
              <p className="text-[15px] font-bold">Abandonner tes changements ?</p>
              <div className="flex gap-1">
                <button type="button" onClick={annulerModification} className="inline-flex min-h-11 items-center px-3 text-[15px] font-semibold text-muted">
                  Abandonner
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuitter(false);
                    champ.current?.focus({ preventScroll: true });
                  }}
                  className="pressable inline-flex min-h-11 items-center rounded-full border border-line px-4 text-[15px] font-bold"
                >
                  Continuer
                </button>
              </div>
            </div>
          ) : refus ? (
            <div className="shrink-0">
              <ErrorNotice error={refus} />
            </div>
          ) : null}
          <label htmlFor="apercu-texte" className="sr-only">
            Texte du message au négoce
          </label>
          <textarea
            {...TEXTE_LIBRE}
            ref={champ}
            id="apercu-texte"
            name="texte-du-message"
            value={brouillon ?? ""}
            maxLength={5000}
            onChange={(e) => {
              setBrouillon(e.target.value);
              setQuitter(false);
            }}
            onFocus={() => setSaisie(true)}
            onBlur={() => setSaisie(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void enregistrer(brouillon);
            }}
            className="min-h-0 w-full grow resize-none overflow-y-auto rounded-xl border border-line bg-surface p-3 text-[16px] leading-snug text-ink outline-none focus-visible:border-accent"
          />
          {saisie ? null : <p className="shrink-0 text-[13px] text-muted">Garde « (votre lien personnel) » : chaque négoce y reçoit son lien pour déposer son devis.</p>}
        </div>
      ) : (
        <>
          <div ref={contenu} className="min-h-0 min-w-0 grow overflow-x-hidden overflow-y-auto px-3 pb-4">
            <div className="mx-auto flex w-full max-w-2xl min-w-0 flex-col gap-3">
              {error && !data ? <ErrorNotice error={error} onRetry={reload} /> : null}
              {!data && !error ? <Spinner /> : null}
              {data && onglet === "email" ? (
                <section
                  role="tabpanel"
                  id="apercu-panneau-email"
                  aria-labelledby="apercu-onglet-email"
                  aria-label="Le mail"
                  className="w-full max-w-full min-w-0 rounded-xl bg-surface p-4 shadow-card"
                >
                  <p className="text-[15px] [overflow-wrap:anywhere]">
                    <span className="font-bold">Objet : </span>
                    {data.subject}
                  </p>
                  {brouillon !== null ? null : (
                    <>
                      <pre className="mt-3 max-w-full font-sans text-[14px] leading-snug whitespace-pre-wrap [overflow-wrap:anywhere]">{data.mail}</pre>
                      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                        <button
                          type="button"
                          onClick={() => setBrouillon(data.mail)}
                          className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-[15px] font-bold"
                        >
                          <Pencil size={16} aria-hidden="true" />
                          Modifier l&apos;e-mail
                        </button>
                        {data.mailModifie ? (
                          <button
                            type="button"
                            disabled={enCours}
                            onClick={() => void enregistrer(null)}
                            className="inline-flex min-h-11 items-center text-[14px] font-semibold text-muted underline underline-offset-4"
                          >
                            Remettre le texte de Mobiiz
                          </button>
                        ) : null}
                      </div>
                    </>
                  )}
                  {refus ? (
                    <div className="mt-3">
                      <ErrorNotice error={refus} />
                    </div>
                  ) : null}
                </section>
              ) : null}
              {data && onglet === "pdf" ? (
                <section
                  role="tabpanel"
                  id="apercu-panneau-pdf"
                  aria-labelledby="apercu-onglet-pdf"
                  aria-label="Le PDF envoyé au négoce"
                  className="w-full max-w-full min-w-0 overflow-hidden rounded-xl bg-surface shadow-card"
                >
                  {pdf && !pdfEnPanne ? (
                    <>
                      <PdfPages file={pdf} title="Le PDF envoyé au négoce" onError={() => setPdfEnPanne(true)} largeur />
                      <div className="flex justify-center p-2">
                        <button
                          type="button"
                          onClick={() =>
                            openFile({
                              url: urlPdf,
                              title: "Le PDF joint",
                              fileName: "demande-de-devis.pdf",
                            })
                          }
                          className="inline-flex min-h-11 items-center px-3 text-sm font-bold text-muted underline underline-offset-4"
                        >
                          Ouvrir en plein écran
                        </button>
                      </div>
                    </>
                  ) : pdfEnPanne ? (
                    <div className="flex flex-col items-start gap-3 p-4">
                      <p className="text-[15px] text-muted">Le PDF ne s&apos;affiche pas ici.</p>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          openFile({
                            url: urlPdf,
                            title: "Le PDF joint",
                            fileName: "demande-de-devis.pdf",
                          })
                        }
                      >
                        Ouvrir en plein écran
                      </Button>
                    </div>
                  ) : (
                    <div className="p-6">
                      <Spinner />
                    </div>
                  )}
                </section>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1 bg-ground px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-line">
            {
              <>
                <Button className="min-h-14 w-full max-w-2xl text-[17px]" onClick={onSend}>
                  <Send size={18} aria-hidden="true" />
                  Demander les prix à mes négoces
                </Button>
                <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center text-sm font-bold text-muted">
                  Revenir à ma liste
                </button>
              </>
            }
          </div>
        </>
      )}
    </div>
  );
}
