"use client";

import { apresLaFermeture, useFermerAuRetour } from "@/lib/fermer-au-retour";
import { envoyerATous } from "@/lib/envoi-en-attente";
import { PrevenirNegoce } from "@/components/prevenir-negoce";
import { FileUp, Loader2, Mail, MoreHorizontal, Plus, Send, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AssistantMessage, Say } from "@/components/chat";
import { DemoAnswer, isDemoSupplier } from "@/components/demo";
import { proposerInstallation } from "@/lib/installation";
import { ContenuAdresseMobiiz, RappelAdresseMobiiz } from "@/components/adresse-mobiiz";
import { OfferLines, ProjectComparison } from "@/components/project-offers";
import { SupplierForm } from "@/components/supplier-form";
import { Badge, Button, Card, ErrorNotice, Spinner, INPUT } from "@/components/ui";
import { attachFile } from "@/lib/upload";
import { fetchWhole } from "@/components/file-viewer";
import { api, ApiError, getActiveCompanyId, MAX_DOCUMENT_BYTES, newActionKey, type EmailRecu, type Offer, type PriceRequest, type PriceRequestRecipient, type PriceRequestSettings, type Supplier } from "@/lib/api";
import { openDocument, openFile } from "@/lib/open-document";
import { isPhoto, MAX_QUOTE_PHOTOS, preparePhotos } from "@/lib/photos";
import { useProgressRefresh } from "@/components/project-progress";
import { useResource } from "@/lib/use-resource";
import { useBrouillon } from "@/lib/brouillon";
import { useActionChantier } from "@/lib/actions-chantier";
import { EtapeApercu, EtapeIdentite, FORMULAIRE_IDENTITE, useIdentite } from "@/components/envoi-negoces";
import { NEGOCES_PAR_DEMANDE } from "../../../../packages/domain/src/groupe/offre-artisan";
import { TON, phraseRelanceArtisan } from "../../../../packages/domain/src/groupe/ton";
import { euros, type DemandePerso, type OffrePerso } from "@/lib/recentrage";
import { dateHeureCourte, premiereLigneDuMessage } from "../../../../packages/domain/src/groupe/reponse-negoce";
import { figerLaPage } from "../lib/figer-page";
import { TEXTE_LIBRE } from "@/lib/texte-libre";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { useMenuUnique } from "@/lib/menu-unique";


function toError(e: unknown): ApiError {
  return e instanceof ApiError ? e : new ApiError("internal_error", 500);
}

/** Lien qui ouvre la messagerie de l'artisan avec l'e-mail déjà rempli. */
function mailtoHref(r: PriceRequestRecipient): string {
  if (!r.email) return `mailto:${r.supplier.email}`;
  const body = r.email.body.replace(/\r?\n/g, "\r\n");
  return `mailto:${r.supplier.email}?subject=${encodeURIComponent(r.email.subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * « RENVOYER LA DEMANDE » (recette du 25 décembre 2026, ordinateur : le lien ouvrait la messagerie de l'ordinateur, qui n'existe
 * souvent pas ; rien ne se passait). Quand Mobiiz envoie les e-mails : une confirmation (« Renvoyer la demande à X ? »), puis
 * le MÊME e-mail avec son PDF repart de Mobiiz (la demande repasse « à envoyer », puis l'envoi habituel : il est noté dans
 * « Envoyés ») et un retour clair. Sans service d'envoi : le lien vers sa messagerie reste, avec « Copier l'adresse ».
 */
function Renvoyer({ recipient: r, deliversEmail, libelle, ouvert = false, onChange, onFerme }: { recipient: PriceRequestRecipient; deliversEmail: boolean; libelle: string; ouvert?: boolean; onChange: (req: PriceRequest) => void; onFerme?: () => void }) {
  const [confirme, setConfirme] = useState(ouvert);
  const [envoi, setEnvoi] = useState(false);
  const [fait, setFait] = useState<string | null>(null);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const nom = r.supplier.name;
  const chemin = `/v1/price-request-recipients/${r.id}`;
  async function renvoyer() {
    if (envoi) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await api<PriceRequest>(chemin, { method: "PATCH", body: { status: "to_send" } });
      try {
        onChange(await api<PriceRequest>(`${chemin}/send`, { method: "POST" }));
      } catch (e) {
        // L'e-mail n'est pas reparti : la demande reste « envoyée », comme avant le geste.
        onChange(await api<PriceRequest>(chemin, { method: "PATCH", body: { status: "sent" } }));
        throw e;
      }
      setConfirme(false);
      setFait(`Demande renvoyée à ${nom}. Elle est dans « Envoyés ».`);
    } catch (e) {
      setErreur(toError(e));
    } finally {
      setEnvoi(false);
    }
  }
  async function copier() {
    try {
      await navigator.clipboard.writeText(r.supplier.email);
      setFait(`Adresse de ${nom} copiée.`);
    } catch {
      setFait(`L'adresse de ${nom} : ${r.supplier.email}`);
    }
  }
  const bouton = "pressable inline-flex min-h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-[15px] font-bold";
  if (fait)
    return (
      <p role="status" className="basis-full text-[15px] font-semibold text-ok">
        {fait}
      </p>
    );
  if (!deliversEmail)
    return (
      <div role="group" aria-label={`Renvoyer la demande à ${nom}`} className="flex basis-full flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <a href={mailtoHref(r)} className={bouton}>
            {libelle}
          </a>
          <button type="button" onClick={() => void copier()} className={bouton}>
            Copier l&apos;adresse
          </button>
        </div>
        <p className="text-[14px] text-muted">Le premier bouton ouvre ta messagerie avec l&apos;e-mail déjà rempli. Rien ne s&apos;ouvre ? Copie l&apos;adresse et écris-lui depuis ta boîte.</p>
      </div>
    );
  if (!confirme)
    return (
      <button type="button" onClick={() => setConfirme(true)} className={bouton}>
        {libelle}
      </button>
    );
  return (
    <div role="group" aria-label={`Renvoyer la demande à ${nom}`} className="flex basis-full flex-col gap-2 rounded-xl border border-line bg-surface p-3">
      <p className="text-[15px] font-semibold">Renvoyer la demande à {nom} ?</p>
      <p className="text-[14px] text-muted">
        Le même e-mail repart de Mobiiz à {r.supplier.email}, avec la demande en PDF.
      </p>
      {erreur ? <ErrorNotice error={erreur} /> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" disabled={envoi} onClick={() => (setConfirme(false), setErreur(null), onFerme?.())}>
          Annuler
        </Button>
        <Button variant="accent" pending={envoi} onClick={() => void renvoyer()}>
          Renvoyer
        </Button>
      </div>
    </div>
  );
}

/** L'exemplaire PDF de la demande de devis au nom d'un destinataire, prêt à joindre. */
async function demandePdf(requestId: string, recipientId: string): Promise<File> {
  const headers: Record<string, string> = {};
  const companyId = getActiveCompanyId();
  if (companyId) headers["x-company-id"] = companyId;
  const blob = await fetchWhole(`/v1/price-requests/${encodeURIComponent(requestId)}/demande-de-devis.pdf?destinataire=${encodeURIComponent(recipientId)}`, headers);
  return new File([blob], "demande-de-devis.pdf", { type: "application/pdf" });
}

/**
 * Sans service d'envoi côté serveur, le mail part de la messagerie de l'artisan, ET LE PDF AVEC (retour du fondateur,
 * 2026-10-05) : un lien « mailto » ne sait pas joindre un fichier. Sur téléphone, la feuille de partage ouvre Mail avec le
 * PDF déjà joint et le texte (l'adresse est copiée, à coller dans « À ») ; sur ordinateur, le PDF se télécharge et la
 * messagerie s'ouvre, remplie.
 */
async function sendWithOwnMail(r: PriceRequestRecipient, pdf: File): Promise<"shared" | "downloaded" | "cancelled"> {
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (touch && typeof navigator.canShare === "function" && navigator.canShare({ files: [pdf] })) {
    await navigator.clipboard?.writeText(r.supplier.email).catch(() => undefined);
    try {
      await navigator.share({ files: [pdf], title: r.email?.subject ?? "Demande de devis", text: r.email?.body ?? "" });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
      throw e;
    }
  }
  const url = URL.createObjectURL(pdf);
  const a = document.createElement("a");
  a.href = url;
  a.download = pdf.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  window.location.href = mailtoHref(r);
  return "downloaded";
}

/**
 * Demandes de prix du chantier, après validation de la liste de matériaux :
 * choisir les fournisseurs, envoyer l'e-mail préparé depuis sa messagerie,
 * puis déposer le devis reçu de chacun (PDF ou photos).
 */
export function ProjectPriceRequests({
  projectId,
  archived,
  canCreate,
  quantitatifId,
  openSignal = 0,
  refreshSignal = 0,
  onSentChange,
  onPreviewClosed,
}: {
  projectId: string;
  archived: boolean;
  canCreate: boolean;
  quantitatifId?: string | null;
  /** « Envoyer aux négoces » du document : ouvre « À qui j'envoie ? » (ou montre les fournisseurs si la demande est partie). */
  openSignal?: number;
  /** §48.5 : une sélection vient de partir depuis la liste : on relit les demandes. */
  refreshSignal?: number;
  /** La demande est-elle déjà partie ? La liste le dit sur son gros bouton. */
  onSentChange?: (sent: boolean) => void;
  /** « Revenir à la liste » de l'aperçu : la liste revient à l'écran (§48). */
  onPreviewClosed?: () => void;
}) {
  const fetchRequests = useCallback(
    (signal: AbortSignal) => api<{ items: PriceRequest[] }>(`/v1/projects/${encodeURIComponent(projectId)}/price-requests`, { signal }),
    [projectId],
  );
  const { data, setData, error, reload } = useResource(fetchRequests);
  useEffect(() => {
    if (refreshSignal > 0) reload();
  }, [refreshSignal, reload]);
  // Recette n° 2 du 14 novembre 2026 (bloquant N1) : la demande du chantier est celle de TOUTE la liste, ou, depuis le tri
  // par métier, les demandes parties ensemble (même lot). Chacune a son suivi : ses offres, « Comparer », « Commander ».
  // Avant : une demande triée était prise pour une « sélection envoyée à part » et ses offres ne s'affichaient plus.
  const principales = demandesPrincipales(data?.items ?? []);
  const sent = principales.length > 0;
  useEffect(() => {
    if (data) onSentChange?.(sent);
  }, [data, sent, onSentChange]);
  // Ouvrir la demande, c'est lire ses réponses (recette du 18 novembre 2026 : la pastille de Messages restait allumée).
  useEffect(() => {
    for (const d of data?.items ?? []) for (const r of d.recipients) if (r.status === "received") void api("/v1/boite/lu", { method: "POST", body: { cle: `reponse:${r.id}` } }).catch(() => undefined);
  }, [data]);
  if (error && !data) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const commun = { projectId, archived, canCreate, quantitatifId: quantitatifId ?? null, openSignal, data, setData, reload, principales, ...(onPreviewClosed ? { onPreviewClosed } : {}) };
  if (principales.length <= 1) return <SuiviDemande {...commun} focus={principales[0] ?? null} premier seul />;
  return (
    <div className="flex flex-col gap-6">
      {principales.map((r, i) => (
        <SuiviDemande key={r.id} {...commun} focus={r} premier={i === 0} seul={false} titre={`Demande ${i + 1} sur ${principales.length} · ${r.lines.length} ligne${r.lines.length > 1 ? "s" : ""} · ${r.recipients.map((x) => x.supplier.name).join(", ")}`} />
      ))}
    </div>
  );
}

/** La demande de toute la liste, sinon les demandes du dernier envoi trié par métier (même lot), dans l'ordre de l'envoi. */
export function demandesPrincipales(items: PriceRequest[]): PriceRequest[] {
  const entiere = items.find((r) => !r.articles?.length);
  if (entiere) return [entiere];
  const dernier = [...items].filter((r) => r.lot).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.lot;
  return dernier ? items.filter((r) => r.lot === dernier).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) : [];
}

/** Le suivi d'UNE demande : ses négoces, leurs devis, « Comparer », « Commander ». */
function SuiviDemande({
  projectId,
  archived,
  canCreate,
  quantitatifId,
  openSignal,
  onPreviewClosed,
  data,
  setData,
  reload,
  principales,
  focus,
  premier,
  seul,
  titre,
}: {
  projectId: string;
  archived: boolean;
  canCreate: boolean;
  quantitatifId: string | null;
  openSignal: number;
  onPreviewClosed?: () => void;
  data: { items: PriceRequest[] };
  setData: (d: { items: PriceRequest[] }) => void;
  reload: () => void;
  principales: PriceRequest[];
  /** La demande suivie par ce bloc ; null : rien n'est encore parti (« À qui j'envoie la liste ? »). */
  focus: PriceRequest | null;
  /** Le premier bloc porte l'ancre « fournisseurs » et les sélections envoyées à part. */
  premier: boolean;
  /** Une seule demande : les actions du menu « ··· » du chantier portent sur elle. */
  seul: boolean;
  titre?: string;
}) {
  const refreshProgress = useProgressRefresh();
  // Des e-mails partent-ils du serveur (§43) ? Sinon, l'artisan envoie depuis sa messagerie.
  const fetchSettings = useCallback((signal: AbortSignal) => api<PriceRequestSettings & { deliversEmail: boolean }>("/v1/price-requests/settings", { signal }), []);
  const deliversEmail = useResource(fetchSettings).data?.deliversEmail ?? false;
  // § 43.4 : après un envoi (jamais avant), l'écran « Active tes notifications » peut se proposer.
  const [sentCount, setSentCount] = useState(0);
  // « Préviens ton négoce » (Greg, 13 décembre 2026) : juste après l'envoi, les demandes qui viennent de partir.
  const [aPrevenir, setAPrevenir] = useState<string[] | null>(null);
  // LA PREMIÈRE ACTION UTILE (Greg, 9 décembre 2026) : le premier envoi aux négoces propose d'installer Mobiiz (une fois).
  // Avant : « Active tes notifications… » (Activer / Plus tard), qui ne branchait pas le téléphone. Ancien supprimé.
  useEffect(() => {
    if (sentCount > 0) proposerInstallation("premiere-action");
  }, [sentCount]);
  // §48.5 : la demande du chantier est celle de TOUTE la liste ; les sélections envoyées à part se suivent à côté.
  const requestId = focus?.id ?? null;
  // Devis déjà lus, par destinataire ; `version` fait suivre la comparaison.
  const [version, setVersion] = useState(0);
  const fetchOffers = useCallback(
    (signal: AbortSignal) =>
      requestId
        ? api<{ aiAvailable: boolean; items: Offer[] }>(`/v1/price-requests/${requestId}/offers`, { signal })
        : Promise.resolve({ aiAvailable: false, items: [] as Offer[] }),
    [requestId],
  );
  const offers = useResource(fetchOffers);
  // R7 : les e-mails reçus des négoces pour ce chantier (la première ligne de leur message va sur leur carte).
  const fetchRecus = useCallback((signal: AbortSignal) => api<{ items: EmailRecu[] }>(`/v1/recus?projectId=${encodeURIComponent(projectId)}`, { signal }), [projectId]);
  const recus = useResource(fetchRecus);
  // Point 7 (Greg, 28 octobre 2026) : un négoce qui a répondu par le lien (prix ligne par ligne ou Excel) se compare
  // automatiquement, livraison comprise ; les autres devis s'ouvrent, sans lecture.
  const parLien = Boolean(focus?.recipients.some((r) => r.status === "received" && !r.document));
  // Recette du 25 décembre 2026 : un négoce relancé se dit sur sa ligne (« Relancé le 12 déc. »).
  const enAttente = Boolean(focus?.recipients.some((r) => r.status === "sent"));
  const fetchChiffrages = useCallback(
    (signal: AbortSignal) => (requestId && (parLien || enAttente) ? api<DemandePerso>(`/v1/demandes-perso/${requestId}`, { signal }) : Promise.resolve(null)),
    [requestId, parLien, enAttente],
  );
  const demandePerso = useResource(fetchChiffrages).data ?? null;
  const chiffrages: OffrePerso[] = parLien ? (demandePerso?.offres ?? []) : [];
  const relanceDe = (recipientId: string) => demandePerso?.destinataires.find((x) => x.id === recipientId)?.relanceLe ?? null;
  // Point 8 (Greg, 28 octobre 2026) : un seul bouton principal par étape ; le reste dans le menu « ··· » du chantier.
  const [feuille, setFeuille] = useState(false);
  // « Commander » depuis l'onglet Offres (Greg, 19 novembre 2026) : `?commander=<destinataire>` ouvre la MÊME confirmation
  // que « Voir le devis reçu » (négoce, total, date de livraison souhaitée, « Confirmer la commande » / « Annuler ») ;
  // ensuite le parcours de commande habituel. « Annuler » ramène à l'onglet Offres.
  const params = useSearchParams();
  const routeur = useRouter();
  const chemin = usePathname();
  const aCommander = params.get("commander");
  // Chaque appui sur « Commander » porte son repère (`t`) : la confirmation s'ouvre une fois par appui, jamais rouverte
  // pendant que la page se recharge après la commande.
  const appui = aCommander ? `${aCommander}:${params.get("t") ?? ""}` : null;
  const [traite, setTraite] = useState<string | null>(null);
  const [direct, setDirect] = useState<string | null>(null);
  const oublierCommander = (onglet: "offres" | null) => {
    const suite = new URLSearchParams(params.toString());
    suite.delete("commander");
    suite.delete("t");
    if (onglet) suite.set("onglet", onglet);
    const q = suite.toString();
    apresLaFermeture(() => routeur.replace(q ? `${chemin}?${q}` : chemin, { scroll: false }));
  };
  const [ajout, setAjout] = useState(false);
  const [renvoi, setRenvoi] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [actionError, setActionError] = useState<ApiError | null>(null);
  const whole = focus ? [focus] : [];
  // Les sélections envoyées à part (§48.5) : tout ce qui n'est pas une demande principale, montré une fois.
  const parts = premier ? data.items.filter((r) => (r.articles?.length ?? 0) > 0 && !principales.some((p) => p.id === r.id)) : [];
  const enCours = whole[0] ?? null;
  const retenue = Boolean(enCours?.retainedSupplierIds.length);
  // Une vraie commande (bon parti au négoce) ne se défait pas depuis le menu.
  const commandee = Boolean(enCours?.recipients.some((r) => r.commandeLe));
  const actif = Boolean(enCours) && !archived && seul;
  const montrer = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  async function classer(retenus: string[]) {
    if (!enCours) return;
    setActionError(null);
    try {
      const r = await api<PriceRequest>(`/v1/price-requests/${enCours.id}/classification`, { method: "PATCH", body: retenus.length ? { classified: true, retainedSupplierIds: retenus } : { classified: false } });
      setData({ items: [r, ...data.items.filter((x) => x.id !== r.id)] });
      setFeuille(false);
      refreshProgress();
    } catch (e) {
      setActionError(toError(e));
    }
  }
  /**
   * Greg, 14 novembre 2026 (recette n° 2) : « Commander » est une vraie commande. Le serveur envoie le bon de commande au
   * négoce, et ne note la commande qu'une fois le mail parti. Rend la phrase d'erreur à montrer, ou null si c'est fait.
   */
  async function commander(recipientId: string, livraisonSouhaitee: string | null): Promise<ApiError | null> {
    if (!enCours) return null;
    try {
      await api(`/v1/demandes-perso/${encodeURIComponent(enCours.id)}/commander`, { method: "POST", body: { recipientId, ...(livraisonSouhaitee ? { livraisonSouhaitee } : {}) } });
      setFeuille(false);
      reload();
      refreshProgress();
      return null;
    } catch (e) {
      return toError(e);
    }
  }
  async function supprimer() {
    if (!enCours) return;
    setActionError(null);
    try {
      await api<null>(`/v1/price-requests/${enCours.id}`, { method: "DELETE" });
      setSuppression(false);
      reload();
      refreshProgress();
    } catch (e) {
      setActionError(toError(e));
    }
  }
  useActionChantier("ajouter-negoce", "Ajouter un négoce", () => (setAjout(true), montrer("ajouter-negoce")), actif && !retenue);
  useActionChantier("renvoyer", "Renvoyer à un négoce", () => (setRenvoi(true), montrer("renvoyer")), actif && !retenue && Boolean(enCours?.recipients.some((r) => r.status === "sent")));
  useActionChantier("changer-negoce", "Changer de négoce", () => void classer([]), actif && retenue && !commandee);
  useActionChantier("supprimer-demande", "Supprimer la demande", () => (setSuppression(true), montrer("supprimer-demande")), actif);

  const request = whole[0] ?? null;
  // Une seule fois par demande d'ouverture (Greg, 13 décembre 2026) : avant, relancé à chaque rendu, la page remontait seule
  // à chaque rafraîchissement du bloc (le bouton qu'on visait filait sous le doigt).
  const defile = useRef(0);
  const aDefiler = !!request && openSignal > 0;
  useEffect(() => {
    if (!aDefiler || defile.current === openSignal) return;
    defile.current = openSignal;
    requestAnimationFrame(() => document.getElementById("fournisseurs")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [aDefiler, openSignal]);
  const offerOf = (recipientId: string) => offers.data?.items.find((o) => o.recipientId === recipientId) ?? null;
  const offerChanged = (offer: Offer) => {
    const items = (offers.data?.items ?? []).filter((o) => o.recipientId !== offer.recipientId);
    offers.setData({ aiAvailable: offers.data?.aiAvailable ?? true, items: [...items, offer] });
    setVersion((v) => v + 1);
    refreshProgress();
  };
  const replace = (r: PriceRequest) => {
    setData({ items: [r, ...data.items.filter((x) => x.id !== r.id)] });
    refreshProgress();
  };
  const reloadAll = () => {
    reload();
    offers.reload();
    setVersion((v) => v + 1);
    refreshProgress();
  };

  const partsBlock =
    parts.length > 0 ? (
      <section aria-label="Envoyé à part" className="flex flex-col gap-2">
        <h2 className="text-xs font-extrabold tracking-[0.04em] text-muted">ENVOYÉ À PART</h2>
        <ul className="flex flex-col gap-2">
          {parts.flatMap((part) =>
            part.recipients.map((r) => (
              <li key={r.id} className="flex flex-col gap-1">
                <p className="text-[13px] font-bold text-muted">
                  {part.articles!.length} ligne{part.articles!.length > 1 ? "s" : ""} de la liste
                </p>
                <RecipientCard
                  recipient={r}
                  offer={null}
                  request={part}
                  archived={archived}
                  deliversEmail={deliversEmail}
                  onSent={() => setSentCount((n) => n + 1)}
                  onChange={replace}
                  onOfferChange={offerChanged}
                  onReload={reloadAll}
                />
              </li>
            )),
          )}
        </ul>
      </section>
    ) : null;

  if (!request) {
    if (archived || !canCreate) return partsBlock;
    return (
      <>
      <section id="fournisseurs" aria-labelledby="price-request-title" className="scroll-mt-4">
        <AssistantMessage>
          <h2 id="price-request-title" className="text-base leading-relaxed font-semibold">
            À qui j&apos;envoie la liste ?
          </h2>
          <NewRequest
            key={openSignal}
            openAtStart={openSignal > 0}
            {...(onPreviewClosed ? { onPreviewClosed } : {})}
            projectId={projectId}
            quantitatifId={quantitatifId ?? null}
            deliversEmail={deliversEmail}
            onSent={() => setSentCount((n) => n + 1)}
            onCreated={replace}
            onPrevenir={setAPrevenir}
          />
        </AssistantMessage>
      </section>
      {partsBlock}
      </>
    );
  }

  const emailDe = (recipientId: string) =>
    (recus.data?.items ?? []).filter((e) => e.demande?.recipientId === recipientId).sort((x, y) => y.recuLe.localeCompare(x.recuLe))[0] ?? null;
  // Point 7 (Greg, 28 octobre 2026) : un devis reçu ne se lit plus par l'IA ; il s'ouvre, et l'artisan retient un négoce.
  const offreDe = (recipientId: string) => chiffrages.find((o) => o.recipientId === recipientId) ?? null;
  const rang = (r: PriceRequestRecipient) => {
    const i = chiffrages.findIndex((o) => o.recipientId === r.id);
    return i < 0 ? chiffrages.length : i;
  };
  const repondus = request.recipients.filter((r) => r.document || emailDe(r.id) || offreDe(r.id)).sort((a, b) => rang(a) - rang(b));
  const comparer = repondus.filter((r) => offreDe(r.id)).length >= 2;
  const retenus = request.recipients.filter((r) => request.retainedSupplierIds.includes(r.supplier.id));
  const aEnvoyer = request.recipients.filter((r) => r.status === "to_send");
  const hasOffers = (offers.data?.items.length ?? 0) > 0;
  if (aCommander && appui !== traite && request.retainedSupplierIds.length === 0 && repondus.some((r) => r.id === aCommander)) {
    setTraite(appui);
    setDirect(aCommander);
    setFeuille(true);
  }

  return (
    <section {...(premier ? { id: "fournisseurs" } : {})} aria-label={titre ?? "Fournisseurs"} className="flex scroll-mt-4 flex-col gap-3">
      {aPrevenir ? <PrevenirNegoce demandeIds={aPrevenir} onFini={() => setAPrevenir(null)} /> : null}
      {titre ? <h2 className="text-[15px] font-extrabold">{titre}</h2> : null}
      {retenus.length > 0 ? (
        <div role="status" aria-label="Commandé" className="flex flex-col gap-2 rounded-xl bg-ok-bg p-4 text-ok">
          <p className="text-[16px] font-extrabold">Commandé chez {retenus.map((r) => r.supplier.name).join(", ")}.</p>
          <p className="text-[14px]">
            {request.lines.length} ligne{request.lines.length > 1 ? "s" : ""}
            {/* Greg, 14 novembre 2026 : « commandé » ne se dit que quand le bon de commande est réellement parti. */}
            {retenus.some((r) => r.commandeLe)
              ? ` · bon de commande envoyé le ${dateHeureCourte(new Date(retenus.find((r) => r.commandeLe)!.commandeLe!))}`
              : request.classifiedAt
                ? ` · retenu le ${dateHeureCourte(new Date(request.classifiedAt))}`
                : ""}
          </p>
          {request.apresCommande?.livraisonSouhaitee ? (
            <p className="text-[14px]">Livraison souhaitée le {new Date(`${request.apresCommande.livraisonSouhaitee}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}. Vous vous appelez pour caler les détails.</p>
          ) : null}
          {retenus
            .filter((r) => r.document)
            .map((r) => (
              <button key={r.id} type="button" onClick={() => void openDocument(r.document!.id, `Devis ${r.supplier.name}`, "devis.pdf")} className="inline-flex min-h-11 items-center self-start text-[15px] font-bold text-ink underline">
                Ouvrir le devis (PDF)
              </button>
            ))}
          <PrevenirAutres request={request} onFait={reloadAll} />
        </div>
      ) : aEnvoyer.length > 0 ? (
        <AssistantMessage>
          <Say>La demande est prête. Envoie-la à chaque négoce :</Say>
        </AssistantMessage>
      ) : repondus.length > 0 ? (
        // Le suivi du chantier dit déjà « N devis reçus sur M demandes » : ici, seulement le bouton de l'étape.
        <Button onClick={() => setFeuille(true)} className="w-full">
          {comparer ? "Comparer" : repondus.length > 1 ? "Voir les devis reçus" : "Voir le devis reçu"}
        </Button>
      ) : null}
      {retenus.length === 0 ? <RappelDeSuivi request={request} onFait={reloadAll} /> : null}
      {retenus.length === 0 && request.suivi?.regleLe ? (
        <p role="status" aria-label="Demande réglée" className="rounded-xl bg-ground p-3 text-[15px] font-semibold">
          Demande réglée le {dateHeureCourte(new Date(request.suivi.regleLe))}.
        </p>
      ) : null}
      {retenus.length === 0
        ? request.recipients
            .filter((r) => r.status === "sent" && r.rappelLe && !repondus.includes(r))
            .map((r) => (
              // Lot final, point 6 : le négoce n'a pas répondu à mi-délai ; on appelle le commercial, ou on renvoie.
              <div key={`rappel-${r.id}`} role="group" aria-label={`${r.supplier.name} n'a pas encore répondu`} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
                <p className="text-[15px] font-semibold">{phraseRelanceArtisan(r.supplier.name)}</p>
                <div className="flex flex-wrap gap-2">
                  {r.supplier.phone ? (
                    <a href={`tel:${r.supplier.phone.replace(/[^\d+]/g, "")}`} className="pressable inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 text-[15px] font-extrabold text-on-accent">
                      Appeler {r.supplier.contactName?.trim() || r.supplier.name}
                    </a>
                  ) : null}
                  <Renvoyer recipient={r} deliversEmail={deliversEmail} libelle="Renvoyer la demande" onChange={replace} />
                </div>
              </div>
            ))
        : null}
      {actionError ? <ErrorNotice error={actionError} /> : null}
      {suppression ? (
        <div id="supprimer-demande" role="group" aria-label="Supprimer la demande" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <p className="text-[15px] font-semibold">Supprimer cette demande ? Les négoces ne sont pas prévenus ; ta liste reste.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setSuppression(false)}>
              Annuler
            </Button>
            <Button variant="ink" onClick={() => void supprimer()}>
              Oui, supprimer
            </Button>
          </div>
        </div>
      ) : null}
      {renvoi ? (
        <div id="renvoyer" role="group" aria-label="Renvoyer à un négoce" className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
          <p className="text-[15px] font-semibold">À qui renvoyer la demande ?</p>
          {request.recipients
            .filter((r) => r.status === "sent")
            .map((r) => (
              <Renvoyer key={r.id} recipient={r} deliversEmail={deliversEmail} libelle={`Renvoyer à ${r.supplier.name}`} onChange={replace} />
            ))}
          <button type="button" onClick={() => setRenvoi(false)} className="min-h-11 self-start text-[15px] font-semibold text-muted underline">
            Fermer
          </button>
        </div>
      ) : null}
      <div id="ajouter-negoce">{!archived ? <AddRecipients request={request} open={ajout} onClose={() => setAjout(false)} onChange={replace} /> : null}</div>
      {hasOffers && retenus.length === 0 ? <ProjectComparison request={request} version={version} archived={archived} onRequestChange={replace} /> : null}
      <ul className="flex flex-col gap-2" aria-label="Tes fournisseurs">
        {request.recipients.map((r) => (
          <li key={r.id}>
            <RecipientCard
              recipient={r}
              offer={offerOf(r.id)}
              relanceLe={relanceDe(r.id)}
              request={request}
              archived={archived}
              deliversEmail={deliversEmail}
              onSent={() => setSentCount((k) => k + 1)}
              onChange={replace}
              onOfferChange={offerChanged}
              onReload={reloadAll}
            />
          </li>
        ))}
      </ul>
      {partsBlock}
      {feuille ? (
        <DevisRecus
          request={request}
          repondus={repondus}
          emailDe={emailDe}
          offreDe={offreDe}
          initial={direct ? (repondus.find((r) => r.id === direct) ?? null) : null}
          onCommander={(id, date) =>
            commander(id, date).then((e) => {
              if (!e && direct) {
                setDirect(null);
                oublierCommander(null);
              }
              return e;
            })
          }
          onFermer={() => {
            setFeuille(false);
            if (direct) {
              setDirect(null);
              oublierCommander("offres");
            }
          }}
        />
      ) : null}
    </section>
  );
}

/**
 * UN PRIX « À VÉRIFIER » (recette n° 2 du 14 novembre 2026 : « 620 € la pièce part sans alerte ») : le prix d'une ligne très
 * éloigné des autres prix reçus pour la même ligne. Il reste affiché tel que le négoce l'a écrit ; l'artisan est prévenu
 * avant de comparer et avant de commander. Aucun prix n'est corrigé ni inventé.
 */
function PrixAVerifier({ offre }: { offre: OffrePerso }) {
  const p = offre.prixAVerifier ?? [];
  if (p.length === 0) return null;
  return (
    <div role="note" aria-label="Prix à vérifier" className="flex flex-col gap-0.5 rounded-xl bg-warn-bg p-3 text-[14px] text-warn">
      <p className="font-extrabold">Prix à vérifier avec ton négoce</p>
      {p.map((x) => (
        <p key={x.designation} className="break-words">
          {x.designation} : {x.prixHt.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} € {x.unite ? `par ${x.unite.replace(/s$/, "")}` : "l'unité"}, très loin des autres prix reçus.
        </p>
      ))}
    </div>
  );
}

/**
 * LE RAPPEL DE SUIVI (Greg, 16 novembre 2026) : 7 jours après les réponses, sans commande, « Où en es-tu avec cette
 * demande ? ». Un seul bouton, « C'est réglé ». Sans clic, la question reste. Pas de fil de discussion avec le négoce :
 * pour une demande individuelle, l'artisan et son négoce s'appellent.
 */
function RappelDeSuivi({ request, onFait }: { request: PriceRequest; onFait: () => void }) {
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  if (!request.suivi?.rappelLe || request.suivi.regleLe) return null;
  return (
    <div role="group" aria-label="Où en es-tu avec cette demande ?" className="flex flex-col gap-2 rounded-xl border-2 border-[var(--color-warn)] bg-surface p-4">
      <p className="text-[17px] font-extrabold">Où en es-tu avec cette demande ?</p>
      <p className="text-[14px] text-muted">Tes négoces ont répondu il y a plus d&apos;une semaine. Si c&apos;est commandé ou abandonné, dis-le : la demande sort de tes choses à faire.</p>
      <Button
        pending={pending}
        onClick={() => {
          setPending(true);
          setErreur(null);
          void api(`/v1/demandes-perso/${encodeURIComponent(request.id)}/regle`, { method: "POST" })
            .then(onFait)
            .catch((e: unknown) => setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500)))
            .finally(() => setPending(false));
        }}
      >
        C&apos;est réglé
      </Button>
      {erreur ? <ErrorNotice error={erreur} /> : null}
    </div>
  );
}

/**
 * « PRÉVENIR LES NÉGOCES QUI N'ONT PAS RÉPONDU ? OUI / NON », juste après la commande. RÈGLE CHANGÉE (Greg, 26 décembre
 * 2026) : ceux qui ont fait une offre reçoivent leur avis tout seuls ; la question ne vaut plus que pour les autres. Jamais
 * le prix ni le nom du négoce retenu. Elle se pose une fois ; le choix reste écrit.
 */
function PrevenirAutres({ request, onFait }: { request: PriceRequest; onFait: () => void }) {
  const [pending, setPending] = useState<"oui" | "non" | null>(null);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const a = request.apresCommande;
  if (!a || a.autres === 0 || !request.recipients.some((r) => r.commandeLe)) return null;
  if (a.autresChoix === "oui") return <p className="text-[14px] font-semibold">Les négoces qui n&apos;avaient pas répondu sont prévenus.</p>;
  if (a.autresChoix === "non") return null;
  const repondre = (prevenir: boolean) => {
    setPending(prevenir ? "oui" : "non");
    setErreur(null);
    void api(`/v1/demandes-perso/${encodeURIComponent(request.id)}/prevenir-autres`, { method: "POST", body: { prevenir } })
      .then(onFait)
      .catch((e: unknown) => setErreur(e instanceof ApiError ? e : new ApiError("internal_error", 500)))
      .finally(() => setPending(null));
  };
  return (
    <div role="group" aria-label="Prévenir les négoces qui n'ont pas répondu ?" className="flex flex-col gap-2 rounded-xl bg-surface p-3 text-ink">
      <p className="text-[16px] font-extrabold">Prévenir les négoces qui n&apos;ont pas répondu ?</p>
      <p className="text-[14px] text-muted">
        {a.autres > 1 ? `${a.autres} négoces lisent` : "Un négoce lit"} que ta demande est close. Ceux qui t&apos;ont fait une offre sont déjà prévenus, sans le prix ni le nom du négoce retenu.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button pending={pending === "oui"} disabled={pending !== null} onClick={() => repondre(true)}>
          Oui
        </Button>
        <Button variant="secondary" pending={pending === "non"} disabled={pending !== null} onClick={() => repondre(false)}>
          Non
        </Button>
      </div>
      {erreur ? <ErrorNotice error={erreur} /> : null}
    </div>
  );
}

/**
 * « Voir les devis reçus » (Greg, 28 octobre 2026, points 7 et 8) : en plein écran, une carte par négoce qui a répondu :
 * « X t'a répondu · 28 oct. à 8 h 31 », la première ligne de son message, « Ouvrir le devis (PDF) » et « Je retiens ce
 * négoce » (la demande passe à « Commandé »). Aucune lecture IA, aucun nom de fichier. Un négoce qui a répondu par le
 * lien montre son total livraison comprise, et les réponses par le lien passent devant, de la moins chère à la plus chère.
 */
function DevisRecus({
  request,
  repondus,
  emailDe,
  offreDe,
  initial = null,
  onCommander,
  onFermer,
}: {
  /** Ouverte depuis l'onglet Offres : la confirmation de ce négoce d'emblée, et « Annuler » referme tout. */
  initial?: PriceRequestRecipient | null;
  request: PriceRequest;
  repondus: PriceRequestRecipient[];
  emailDe: (id: string) => EmailRecu | null;
  offreDe: (id: string) => OffrePerso | null;
  /** Envoie le bon de commande au négoce, avec la date de livraison souhaitée ; rend l'erreur à montrer, ou null. */
  onCommander: (recipientId: string, livraisonSouhaitee: string | null) => Promise<ApiError | null>;
  onFermer: () => void;
}) {
  // « Commander » ouvre d'abord la confirmation : rien ne part sur un seul appui.
  const [choisi, setChoisi] = useState<PriceRequestRecipient | null>(initial);
  const annuler = () => (initial ? onFermer() : (setChoisi(null), setErreur(null)));
  // Greg, 16 novembre 2026 : l'artisan choisit une date de livraison souhaitée ; elle part dans le mail et sur le bon.
  const [livraison, setLivraison] = useState("");
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const livraisonValable = /^\d{4}-\d{2}-\d{2}$/.test(livraison) && livraison >= aujourdhui;
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  useEffect(() => {
    const avant = figerLaPage();
    return () => {
      avant();
    };
  }, []);
  // Au clavier (recette du 25 décembre 2026) : Tab reste dans la fenêtre affichée ; Échap ferme la confirmation, puis les devis.
  const fenetreCommande = useRef<HTMLDivElement>(null);
  const fenetreDevis = useRef<HTMLDivElement>(null);
  usePiegeAFocus(fenetreCommande, { actif: !!choisi, onEchap: () => (envoi ? undefined : annuler()) });
  usePiegeAFocus(fenetreDevis, { actif: !choisi, onEchap: onFermer });
  // Le retour du téléphone ferme cette fenêtre d'abord (Greg, 27 décembre 2026) ; avant, il quittait tout l'écran.
  useFermerAuRetour(true, onFermer);
  useFermerAuRetour(!!choisi && !initial, annuler);
  if (choisi) {
    const o = offreDe(choisi.id);
    return (
      <div ref={fenetreCommande} role="dialog" aria-modal="true" aria-label="Confirmer la commande" className="fixed top-0 left-0 z-50 flex h-dvh w-full flex-col bg-ground">
        <div className="flex items-center justify-between gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
          <h2 className="font-display text-[20px] font-extrabold">Confirmer la commande</h2>
          <button type="button" onClick={annuler} aria-label={initial ? "Annuler la commande" : "Revenir aux devis"} className="inline-flex size-11 items-center justify-center rounded-xl">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="mx-auto flex w-full max-w-2xl min-h-0 grow flex-col gap-3 overflow-y-auto px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
          <Card className="flex flex-col gap-2.5 p-4">
            <p className="text-[17px] font-extrabold">Tu commandes chez {choisi.supplier.name}.</p>
            {o ? (
              <>
                <p className="text-[18px] font-extrabold tabular-nums">{euros(o.totalLivreHt)} HT livré</p>
                <p className="text-[14px] text-muted">
                  {o.lignesChiffrees} ligne{o.lignesChiffrees > 1 ? "s" : ""} chiffrée{o.lignesChiffrees > 1 ? "s" : ""}
                  {o.livraisonHt > 0 ? ` · dont livraison ${euros(o.livraisonHt)}` : ""}
                </p>
                {o.lignesManquantes.length > 0 ? (
                  <p className="text-[14px] font-semibold text-warn">
                    {o.lignesManquantes.length} ligne{o.lignesManquantes.length > 1 ? "s" : ""} non chiffrée{o.lignesManquantes.length > 1 ? "s" : ""} : {o.lignesManquantes.length > 1 ? "elles ne sont" : "elle n'est"} pas dans la commande.
                  </p>
                ) : null}
                <PrixAVerifier offre={o} />
              </>
            ) : (
              <p className="text-[15px] text-muted">
                {request.lines.length} ligne{request.lines.length > 1 ? "s" : ""}, aux prix de son devis.
              </p>
            )}
            <label className="flex flex-col gap-1 text-[15px] font-semibold">
              Date de livraison souhaitée
              <input type="date" required min={aujourdhui} value={livraison} onChange={(e) => setLivraison(e.target.value)} className={INPUT} />
            </label>
            {livraison && !livraisonValable ? (
              <p role="alert" className="text-[14px] font-semibold text-danger">
                Cette date est déjà passée. Choisis une date à venir.
              </p>
            ) : null}
            <p className="text-[15px]">
              Le bon de commande part tout de suite par e-mail à {choisi.supplier.name} ({choisi.supplier.email}){livraisonValable ? `, avec ce mot : « C'est OK pour moi, livraison souhaitée le ${new Date(`${livraison}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}, on s'appelle pour caler les détails. »` : "."}
            </p>
          </Card>
          {erreur ? <ErrorNotice error={erreur} /> : null}
          <Button
            variant="accent"
            pending={envoi}
            disabled={!livraisonValable}
            onClick={() => {
              setEnvoi(true);
              setErreur(null);
              void onCommander(choisi.id, livraison)
                .then((e) => setErreur(e))
                .finally(() => setEnvoi(false));
            }}
          >
            Confirmer la commande
          </Button>
          <Button variant="secondary" disabled={envoi} onClick={annuler}>
            Annuler
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div ref={fenetreDevis} role="dialog" aria-modal="true" aria-label="Devis reçus" className="fixed top-0 left-0 z-50 flex h-dvh w-full flex-col bg-ground">
      <div className="flex items-center justify-between gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <h2 className="font-display text-[20px] font-extrabold">{repondus.length > 1 ? "Devis reçus" : "Devis reçu"}</h2>
        <button type="button" onClick={onFermer} aria-label="Revenir au chantier" className="inline-flex size-11 items-center justify-center rounded-xl">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <ul className="mx-auto flex w-full max-w-2xl min-h-0 grow flex-col gap-3 overflow-y-auto px-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        {repondus.map((r) => {
          const e = emailDe(r.id);
          const quand = e ? new Date(e.recuLe) : r.sentAt ? null : null;
          const ligne = premiereLigneDuMessage(e?.texte);
          const autres = (e?.fichiers ?? []).filter((f) => !f.devisRecu);
          const o = offreDe(r.id);
          return (
            <li key={r.id}>
              <Card aria-label={`Devis de ${r.supplier.name}`} className="flex flex-col gap-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[16px] font-extrabold">
                    {r.supplier.name} t&apos;a répondu{quand ? ` · ${dateHeureCourte(quand)}` : ""}
                  </p>
                  {/* « Le moins cher » ne se dit qu'entre au moins deux offres réellement comparables : complètes et encore valables. */}
                  {o && o.complete && o.valide && o.ecartHt === 0 && repondus.map((x) => offreDe(x.id)).filter((x) => x && x.complete && x.valide).length >= 2 ? <Badge tone="ok">Le moins cher</Badge> : r.document ? <Badge tone="ok">Devis reçu</Badge> : null}
                </div>
                {ligne ? <p className="text-[15px] text-muted">{ligne}</p> : null}
                {o ? (
                  <div className="flex flex-col gap-0.5">
                    <p className="text-[18px] font-extrabold tabular-nums">{euros(o.totalLivreHt)} HT livré</p>
                    <p className="text-[14px] text-muted">
                      {o.livraisonHt > 0 ? `dont livraison ${euros(o.livraisonHt)}` : "livraison offerte"}
                      {o.delaiJours !== null ? ` · ${o.delaiJours} jour${o.delaiJours > 1 ? "s" : ""}` : ""}
                      {o.ecartHt ? ` · ${euros(o.ecartHt)} de plus` : ""}
                    </p>
                    {o.lignesManquantes.length > 0 ? (
                      <p className="text-[14px] font-semibold text-warn">
                        {o.lignesManquantes.length} ligne{o.lignesManquantes.length > 1 ? "s" : ""} non chiffrée{o.lignesManquantes.length > 1 ? "s" : ""}
                      </p>
                    ) : null}
                    {!o.valide ? <p className="text-[14px] font-semibold text-warn">Offre échue</p> : null}
                    <PrixAVerifier offre={o} />
                  </div>
                ) : null}
                {r.document ? (
                  <Button variant="secondary" onClick={() => void openDocument(r.document!.id, `Devis ${r.supplier.name}`, "devis.pdf")}>
                    Ouvrir le devis (PDF)
                  </Button>
                ) : null}
                {e
                  ? autres.map((f, i) => (
                      <Button key={f.id} variant="secondary" onClick={() => openFile({ url: `/v1/recus/${encodeURIComponent(e.id)}/fichiers/${encodeURIComponent(f.id)}`, title: `Pièce jointe de ${r.supplier.name}`, fileName: f.nom })}>
                        {autres.length > 1 ? `Ouvrir la pièce jointe ${i + 1}` : "Ouvrir la pièce jointe"}
                      </Button>
                    ))
                  : null}
                {request.retainedSupplierIds.length === 0 ? (
                  <Button variant="ink" onClick={() => setChoisi(r)}>
                    Commander
                  </Button>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SupplierPicker({
  exclude = [],
  selected,
  onToggle,
  dark,
  onNames,
  allByDefault = false,
  max = NEGOCES_PAR_DEMANDE,
}: {
  /** Jusqu'à 5 négoces par demande (Greg, 11 novembre 2026) : ce qu'il reste à cocher pour cette demande. */
  max?: number;
  /** Retour du fondateur (2026-10-10) : « les fournisseurs cochés par défaut » ; l'artisan décoche ceux qui ne reçoivent pas. */
  allByDefault?: boolean;
  exclude?: string[];
  selected: Set<string>;
  onToggle: (id: string, on: boolean) => void;
  dark: boolean;
  /** Les noms des fournisseurs (le destinataire de l'aperçu, §45.3). */
  onNames?: (names: Map<string, string>) => void;
}) {
  const fetchSuppliers = useCallback((signal: AbortSignal) => api<{ items: Supplier[] }>("/v1/suppliers", { signal }), []);
  const { data, setData, error, reload } = useResource(fetchSuppliers);
  const [creating, setCreating] = useState(false);
  // Une seule fois, à l'arrivée du carnet : tout coché ; ensuite, seuls les gestes de l'artisan comptent.
  const defaulted = useRef(false);
  useEffect(() => {
    if (!data || !allByDefault || defaulted.current) return;
    defaulted.current = true;
    // Cochés par défaut, dans la limite d'une demande : au-delà, l'artisan choisit lesquels.
    for (const s of data.items.filter((x) => !exclude.includes(x.id)).slice(0, Math.max(0, max))) onToggle(s.id, true);
  }, [data, allByDefault, exclude, onToggle, max]);
  useEffect(() => {
    if (data && onNames) onNames(new Map(data.items.map((s) => [s.id, s.name])));
  }, [data, onNames]);

  if (error && !data) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const choices = data.items.filter((s) => !exclude.includes(s.id));
  const plein = selected.size >= max;

  return (
    <div className="flex flex-col gap-2">
      <p className={`text-[14px] ${dark ? "text-[#99844C]" : "text-muted"}`}>
        {max <= 0 ? `Cette demande a déjà ${NEGOCES_PAR_DEMANDE} négoces.` : `Jusqu'à ${NEGOCES_PAR_DEMANDE} négoces par demande.`}
        {max > 0 && plein && choices.length > selected.size ? " Décoche un négoce pour en choisir un autre." : ""}
      </p>
      {choices.length === 0 && !creating ? (
        <p className={`text-sm ${dark ? "text-[#99844C66]" : "text-muted"}`}>
          {data.items.length === 0 ? "Ton carnet de fournisseurs est vide. Ajoutes-en un :" : "Tous tes fournisseurs sont déjà dans cette demande."}
        </p>
      ) : null}
      {choices.map((s) => (
        <label key={s.id} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl bg-surface px-4 text-ink shadow-card">
          <input type="checkbox" checked={selected.has(s.id)} disabled={!selected.has(s.id) && plein} onChange={(e) => onToggle(s.id, e.target.checked)} className="size-5 accent-accent" />
          <span className="flex min-w-0 flex-col">
            <span className="font-bold">{s.name}</span>
            <span className="truncate text-[13px] text-muted">{s.email}</span>
          </span>
        </label>
      ))}
      {creating ? (
        <Card className="flex flex-col gap-3 p-4 text-ink">
          <h3 className="font-display text-lg font-extrabold">Nouveau fournisseur</h3>
          <SupplierForm
            submitLabel="Ajouter"
            others={data.items}
            onDone={(s) => {
              if (s) {
                setData({ items: [...data.items, s] });
                onToggle(s.id, true);
              }
              setCreating(false);
            }}
          />
        </Card>
      ) : (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className={`inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-[15px] font-bold ${dark ? "border-white/40 text-white" : "border-accent/40 text-accent-text"}`}
        >
          <Plus size={18} aria-hidden="true" />
          Ajouter un fournisseur
        </button>
      )}
    </div>
  );
}

interface SaisieEnvoi extends Record<string, unknown> {
  ouvert: boolean;
  selected: string[];
  message: string;
  etapeEnvoi: "negoces" | "apercu";
  messageLibre: string | null;
  tutoie: boolean | null;
  dueDate: string;
}

/** Le tri de la demande par métier de chaque négoce (`POST …/price-requests/repartition`). */
interface Repartition {
  toutPourTous: boolean;
  groupes: { supplierIds: string[]; negoces: string[]; articles: string[]; lignes: string[] }[];
  sansSpecialiste: { libelle: string; metier: string }[];
  sansLigne: string[];
}

/**
 * « QUI REÇOIT QUOI » (Greg, 14 novembre 2026) : sous les négoces cochés, ce que chacun recevra. Rien ne s'affiche quand
 * tous reçoivent toute la liste. Une ligne que personne ne couvre part chez tous, et c'est dit.
 */
function QuiRecoitQuoi({ projectId, ids }: { projectId: string; ids: string }) {
  const charger = useCallback(
    (signal: AbortSignal) => api<Repartition>(`/v1/projects/${encodeURIComponent(projectId)}/price-requests/repartition`, { method: "POST", body: { supplierIds: ids.split(",") }, signal }),
    [projectId, ids],
  );
  const { data } = useResource(charger);
  if (!data || data.toutPourTous) return null;
  return (
    <section aria-label="Qui reçoit quoi" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-3 text-[14px]">
      <h3 className="text-[15px] font-extrabold">Qui reçoit quoi</h3>
      <p className="text-muted">Chaque négoce reçoit les lignes de son métier.</p>
      <ul className="flex flex-col gap-1.5">
        {data.groupes.map((g) => (
          <li key={g.supplierIds.join(",")}>
            <span className="font-bold">{g.negoces.join(", ")}</span> : {g.lignes.length} ligne{g.lignes.length > 1 ? "s" : ""} ({g.lignes.slice(0, 3).join(", ")}
            {g.lignes.length > 3 ? "…" : ""})
          </li>
        ))}
      </ul>
      {data.sansLigne.length > 0 ? <p className="font-semibold text-warn">{data.sansLigne.join(", ")} : aucune ligne de son métier dans cette liste. Rien ne lui est envoyé.</p> : null}
      {data.sansSpecialiste.length > 0 ? (
        <p className="font-semibold text-warn">
          Aucun négoce coché ne fait {[...new Set(data.sansSpecialiste.map((l) => l.metier.toLowerCase()))].join(", ")} : {data.sansSpecialiste.length > 1 ? `ces ${data.sansSpecialiste.length} lignes partent` : "cette ligne part"} chez tous.
        </p>
      ) : null}
    </section>
  );
}

function NewRequest({
  openAtStart,
  projectId,
  quantitatifId,
  deliversEmail,
  onSent,
  onCreated,
  onPrevenir,
  onPreviewClosed,
}: {
  onPrevenir?: (demandeIds: string[]) => void;
  openAtStart: boolean;
  onPreviewClosed?: () => void;
  projectId: string;
  quantitatifId: string | null;
  deliversEmail: boolean;
  onSent: () => void;
  onCreated: (r: PriceRequest) => void;
}) {
  const id = useId();
  // Correction après test de Greg (30 octobre 2026, point 2) : l'envoi commencé (négoces cochés, message, étape) est gardé
  // sur le serveur ; revenir sur le chantier rouvre la feuille où on l'a laissée.
  const b = useBrouillon<SaisieEnvoi>(
    `envoi:${projectId}`,
    { type: "envoi", url: `/chantiers/${projectId}`, titre: (d) => `Demande de prix à ${d.selected.length} négoce${d.selected.length > 1 ? "s" : ""}`, vide: (d) => !d.ouvert && !d.message && d.messageLibre === null },
    { ouvert: openAtStart && quantitatifId !== null, selected: [], message: "", etapeEnvoi: "negoces", messageLibre: null, tutoie: null, dueDate: "" },
  );
  const previewing = b.donnees.ouvert;
  const setPreviewing = (v: boolean) => b.modifier((d) => ({ ...d, ouvert: v }));
  const selected = new Set(b.donnees.selected);
  const { message, messageLibre, tutoie, dueDate } = b.donnees;
  const etape = b.donnees.etapeEnvoi;
  const setMessage = (v: string) => b.modifier((d) => ({ ...d, message: v }));
  const setEtape = (v: "negoces" | "apercu") => b.modifier((d) => ({ ...d, etapeEnvoi: v }));
  const setMessageLibre = (v: string | null) => b.modifier((d) => ({ ...d, messageLibre: v }));
  const setTutoie = (v: boolean) => b.modifier((d) => ({ ...d, tutoie: v }));
  const setDueDate = (v: string) => b.modifier((d) => ({ ...d, dueDate: v }));
  // Lot final, points 1 et 4 : « Avant d'envoyer » la première fois, puis « À qui j'envoie ? », puis l'aperçu du mail.
  const identite = useIdentite();
  // « Voici ton adresse Mobiiz », une seule fois, au premier envoi (Greg, 19 novembre 2026). L'état n'est lu qu'une fois
  // l'entreprise confirmée (l'adresse se fabrique alors avec son vrai nom) ; « inconnu » le temps de la réponse.
  const [adresseEtat, setAdresseEtat] = useState<"inconnu" | "a-voir" | "vue">("inconnu");
  const [vuePending, setVuePending] = useState(false);
  const dejaVue = useCallback(() => setAdresseEtat("vue"), []);
  const identiteComplete = !!identite.data?.complete;
  useEffect(() => {
    if (!previewing || !identiteComplete || adresseEtat !== "inconnu") return;
    const c = new AbortController();
    api<{ vueLe: string | null }>("/v1/company/adresse-mobiiz", { signal: c.signal }).then(
      (a) => setAdresseEtat(a.vueLe ? "vue" : "a-voir"),
      () => setAdresseEtat("vue"),
    );
    return () => c.abort();
  }, [previewing, identiteComplete, adresseEtat]);
  const [enregistre, setEnregistre] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const key = useRef(newActionKey());
  // §42.2 : « Joindre le détail du chantier (sans prix) », cochée par défaut, mémorisée par entreprise.
  const fetchSettings = useCallback((signal: AbortSignal) => api<PriceRequestSettings>("/v1/price-requests/settings", { signal }), []);
  const settings = useResource(fetchSettings);
  const attachDetail = settings.data?.attachQuoteDetail ?? true;
  const setAttachDetail = async (value: boolean) => {
    settings.setData((prev) => (prev ? { ...prev, attachQuoteDetail: value } : prev));
    await api<PriceRequestSettings>("/v1/price-requests/settings", { method: "PATCH", body: { attachQuoteDetail: value } });
  };

  const toggle = (supplierId: string, on: boolean) =>
    b.modifier((d) => {
      const next = new Set(d.selected);
      if (on && next.size < NEGOCES_PAR_DEMANDE) next.add(supplierId);
      else if (!on) next.delete(supplierId);
      return { ...d, selected: [...next] };
    });

  // §45.9 : « Envoyer » de l'aperçu crée la demande et, quand le serveur envoie les mails, l'envoie à chacun.
  async function create() {
    setPending(true);
    setError(null);
    try {
      // Greg, 14 novembre 2026 (recette du 13, B7) : la demande trie ses lignes par métier de chaque négoce. Les négoces
      // qui reçoivent les mêmes lignes partent dans la même demande ; sans tri à faire, une seule demande, comme avant.
      const tri = await api<Repartition>(`/v1/projects/${encodeURIComponent(projectId)}/price-requests/repartition`, { method: "POST", body: { supplierIds: [...selected] } });
      const groupes: { supplierIds: string[]; articles?: string[] }[] = tri.toutPourTous || tri.groupes.length === 0 ? [{ supplierIds: [...selected] }] : tri.groupes;
      const creees: PriceRequest[] = [];
      let enAttente = false;
      // Les demandes d'un envoi trié portent le même lot : l'écran les suit ensemble (offres, « Comparer », « Commander »).
      const lot = groupes.some((g) => g.articles) ? key.current : null;
      for (const [i, g] of groupes.entries()) {
        const request = await api<PriceRequest>(`/v1/projects/${encodeURIComponent(projectId)}/price-requests`, {
          method: "POST",
          body: { supplierIds: g.supplierIds, ...(g.articles ? { articles: g.articles } : {}), ...(lot ? { lot } : {}), message: messageLibre ?? (message || null), dueDate: dueDate || null, ...(tutoie === null ? {} : { tutoie }) },
          idempotencyKey: i === 0 ? key.current : `${key.current}-${i}`,
        });
        const envoi = deliversEmail ? await envoyerATous(request) : { demande: request, enAttente: false };
        if (envoi.enAttente) enAttente = true;
        creees.push(envoi.demande);
      }
      // Un envoi aux seuls négoces de démonstration (chantier fictif) n'est pas une « première action utile ».
      if (deliversEmail && !enAttente && creees.some((c) => c.recipients.some((r) => !isDemoSupplier(r.supplier.email)))) {
        onSent();
        onPrevenir?.(creees.map((c) => c.id));
      }
      b.effacer();
      setPreviewing(false);
      for (const request of creees) onCreated(request);
    } catch (e) {
      setError(toError(e));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <SupplierPicker allByDefault={b.pret && !b.repris} selected={selected} onToggle={toggle} dark={false} />
      {selected.size > 0 ? <QuiRecoitQuoi projectId={projectId} ids={[...selected].sort().join(",")} /> : null}
      <details className="rounded-2xl bg-surface p-3 text-sm shadow-card">
        <summary className="cursor-pointer font-bold">Ajouter un message ou une date de réponse (facultatif)</summary>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={attachDetail} onChange={(e) => void setAttachDetail(e.target.checked)} className="size-5 accent-accent" />
          Joindre le détail du chantier (sans prix)
        </label>
        <div className="mt-3 flex flex-col gap-3">
          <label htmlFor={`${id}-message`} className="font-bold">
            Message
          </label>
          <textarea {...TEXTE_LIBRE}
            id={`${id}-message`}
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="ex. Livraison sur chantier possible ?"
            className="rounded-2xl bg-surface p-3 text-base text-ink outline-none placeholder:text-muted"
          />
          <label htmlFor={`${id}-due`} className="font-bold">
            Réponse souhaitée avant le (facultatif)
          </label>
          <input
            id={`${id}-due`}
            type="date"
            // Recette n° 2 du 14 novembre 2026 : une date déjà passée ne se choisit pas (le serveur la refuse aussi).
            min={new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date())}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="min-h-12 rounded-2xl bg-surface px-3 text-base text-ink outline-none"
          />
        </div>
      </details>
      {error ? <ErrorNotice error={error} /> : null}
      <Button variant="accent" pending={pending} disabled={selected.size === 0} onClick={() => (setEtape("negoces"), setPreviewing(true))}>
        <Mail size={18} aria-hidden="true" />
        {selected.size === 0 ? "Coche au moins un fournisseur" : "Envoyer la demande de devis"}
      </Button>
      {previewing ? (
        // §50.7 : l'écran « Ton chantier » EST le document ; l'envoi ne montre plus d'aperçu, seulement à qui il part.
        identite.data && !identite.data.complete ? (
          // Lot final, point 1 : la première fois, « Avant d'envoyer » (SIRET, prénom, portable), une seule fois.
          <SendSheet // Chaque étape a sa propre fenêtre : un bouton « Continuer » ne passe jamais d'une étape à l'autre sous le doigt.
            key="identite"
            titre="Avant d'envoyer"
            principal={{ label: "Continuer", form: FORMULAIRE_IDENTITE, pending: enregistre }}
            onClose={() => {
              setPreviewing(false);
              onPreviewClosed?.();
            }}
          >
            <EtapeIdentite identite={identite.data} onFait={(i) => identite.setData(i)} onPending={setEnregistre} />
          </SendSheet>
        ) : identite.data && adresseEtat === "inconnu" ? null : identite.data && adresseEtat === "a-voir" ? (
          <SendSheet
            key="adresse"
            titre="Voici ton adresse Mobiiz :"
            principal={{
              label: "C'est compris",
              pending: vuePending,
              onClick: () => {
                setVuePending(true);
                void api("/v1/company/adresse-mobiiz/vue", { method: "POST" })
                  .catch(() => undefined)
                  .finally(() => {
                    setVuePending(false);
                    setAdresseEtat("vue");
                  });
              },
            }}
            onClose={() => {
              setPreviewing(false);
              onPreviewClosed?.();
            }}
          >
            <ContenuAdresseMobiiz onDejaVue={dejaVue} />
          </SendSheet>
        ) : etape === "negoces" ? (
          <SendSheet key="negoces"
            titre="À qui j'envoie ?"
            principal={{ label: selected.size === 0 ? "Choisis un négoce" : "Continuer", disabled: selected.size === 0 || !identite.data, onClick: () => setEtape("apercu") }}
            onClose={() => {
              setPreviewing(false);
              onPreviewClosed?.();
            }}
          >
            {/* Lot final, ton : avant l'envoi à ses négoces, une phrase de collègue (docs/groupe/TON.md). */}
            <p className="text-[15px] font-semibold">{TON.avantEnvoiNegoces}</p>
            {/* R7 : le rappel en une ligne au premier envoi (Greg, 27 octobre 2026). */}
            <RappelAdresseMobiiz />
            <SupplierPicker allByDefault={b.pret && !b.repris} selected={selected} onToggle={toggle} dark={false} />
            {selected.size > 0 ? <QuiRecoitQuoi projectId={projectId} ids={[...selected].sort().join(",")} /> : null}
          </SendSheet>
        ) : (
          // Lot final, point 4 : « Voici ce que ton négoce va recevoir », l'aperçu fidèle ; un seul bouton, « Envoyer ».
          <SendSheet key="apercu"
            titre="Voici ce que ton négoce va recevoir"
            principal={{ label: "Envoyer", disabled: selected.size === 0, pending, onClick: () => void create() }}
            onClose={() => setEtape("negoces")}
          >
            <EtapeApercu projectId={projectId} supplierId={[...selected][0] ?? null} message={messageLibre} onMessage={setMessageLibre} tutoie={tutoie} onTutoie={setTutoie} />
            {error ? <ErrorNotice error={error} /> : null}
          </SendSheet>
        )
      ) : null}
    </div>
  );
}

/** « Ajouter un négoce » (menu « ··· » du chantier, point 8) : le carnet, sans ceux qui ont déjà la demande. */
function AddRecipients({ request, open, onClose, onChange }: { request: PriceRequest; open: boolean; onClose: () => void; onChange: (r: PriceRequest) => void }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const setOpen = (v: boolean) => {
    if (!v) onClose();
  };

  if (!open) return null;

  async function add() {
    setPending(true);
    setError(null);
    try {
      onChange(await api<PriceRequest>(`/v1/price-requests/${request.id}/recipients`, { method: "POST", body: { supplierIds: [...selected] } }));
      setOpen(false);
      setSelected(new Set());
    } catch (e) {
      setError(toError(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <span className="font-bold">Ajouter un négoce à la demande</span>
      <SupplierPicker
        exclude={request.recipients.map((r) => r.supplier.id)}
        selected={selected}
        dark={false}
        max={NEGOCES_PAR_DEMANDE - request.recipients.length}
        onToggle={(id, on) =>
          setSelected((prev) => {
            const next = new Set(prev);
            if (on && next.size < NEGOCES_PAR_DEMANDE - request.recipients.length) next.add(id);
            else if (!on) next.delete(id);
            return next;
          })
        }
      />
      {error ? <ErrorNotice error={error} /> : null}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
          Annuler
        </Button>
        <Button pending={pending} disabled={selected.size === 0} onClick={() => void add()}>
          Ajouter
        </Button>
      </div>
    </Card>
  );
}

type CardState = { label: string; tone: "ok" | "warn" | "neutral"; info: string };

/** Où en est le fournisseur, en deux mots, et une seule information utile. */
function cardState(r: PriceRequestRecipient, relanceLe: string | null = null): CardState {
  switch (r.status) {
    case "to_send":
      return { label: "À envoyer", tone: "warn", info: r.supplier.email };
    case "sent":
      // Le parcours du négoce : sa question d'abord (« Je vais répondre » est supprimé, Greg, 11 décembre 2026).
      if (r.negoce?.precision && !r.negoce.precision.reponse) return { label: "Question", tone: "warn", info: "Il a besoin d'une précision : réponds-lui dans le Suivi." };
      if (relanceLe) return { label: "En attente", tone: "neutral", info: `Relancé le ${new Date(relanceLe).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" })}` };
      return { label: "En attente", tone: "neutral", info: r.sentAt ? `Demande envoyée le ${dateHeureCourte(new Date(r.sentAt))}` : "Demande envoyée" };
    case "received":
      // Point 7 (28 octobre 2026) : plus de « Prêt à comparer » : le devis s'ouvre tel quel.
      return { label: "Devis reçu", tone: "ok", info: "" };
    case "declined":
      return { label: "Ne chiffre pas", tone: "neutral", info: r.negoce?.refusMotif ? `« ${r.negoce.refusMotif} »` : "" };
  }
}

type Panel = "email" | "lines" | "upload" | "renvoi" | null;

/**
 * Un fournisseur : son nom, où il en est, et au plus une action utile à
 * l'étape (envoyer, ajouter son devis). Tout le reste est dans « ••• ».
 */
function RecipientCard({
  recipient: r,
  offer,
  relanceLe = null,
  request,
  archived,
  deliversEmail,
  onSent,
  onChange,
  onOfferChange,
  onReload,
}: {
  recipient: PriceRequestRecipient;
  offer: Offer | null;
  relanceLe?: string | null;
  request: PriceRequest;
  archived: boolean;
  deliversEmail: boolean;
  onSent: () => void;
  onChange: (req: PriceRequest) => void;
  onOfferChange: (offer: Offer) => void;
  onReload: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [menu, setMenu] = useState(false);
  // Un seul menu « ··· » ouvert à la fois ; Échap et un clic à côté le ferment (recette du 25 décembre 2026).
  const zoneMenu = useRef<HTMLDivElement>(null);
  useMenuUnique(menu, () => setMenu(false), zoneMenu);
  const [panel, setPanel] = useState<Panel>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const state = cardState(r, relanceLe);
  const demo = isDemoSupplier(r.supplier.email);
  const send = () =>
    run(async () => {
      const envoi = await envoyerATous({ ...request, recipients: [r] });
      if (envoi.enAttente) return;
      onChange(envoi.demande);
      setNotice("Envoyé, avec la demande de devis en PDF.");
      if (!demo) onSent();
    });
  // Le PDF est préparé dès que la carte s'affiche : le partage doit partir au moment même de l'appui (téléphone).
  const manual = !deliversEmail && !archived && !demo && r.status === "to_send" && !!request.packet;
  const [pdf, setPdf] = useState<File | null>(null);
  useEffect(() => {
    if (!manual) return;
    let cancelled = false;
    demandePdf(request.id, r.id)
      .then((f) => !cancelled && setPdf(f))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [manual, request.id, r.id]);
  const sendOwn = () =>
    run(async () => {
      const file = pdf ?? (await demandePdf(request.id, r.id));
      const how = await sendWithOwnMail(r, file);
      if (how === "cancelled") return;
      onChange(await api<PriceRequest>(`/v1/price-request-recipients/${r.id}`, { method: "PATCH", body: { status: "sent" } }));
      setNotice(
        how === "shared"
          ? `PDF joint. L'adresse ${r.supplier.email} est copiée : collez-la dans « À » si Mail ne l'a pas remplie.`
          : "Le PDF « demande-de-devis.pdf » est téléchargé : glisse-le dans l'e-mail qui vient de s'ouvrir.",
      );
      onSent();
    });

  async function run(action: () => Promise<void>) {
    setMenu(false);
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(toError(e));
    } finally {
      setPending(false);
    }
  }
  const setStatus = (next: "to_send" | "sent" | "declined") =>
    run(async () => onChange(await api<PriceRequest>(`/v1/price-request-recipients/${r.id}`, { method: "PATCH", body: { status: next } })));
  const removeQuote = (documentId: string) =>
    run(async () => {
      await api<null>(`/v1/documents/${encodeURIComponent(documentId)}`, { method: "DELETE" });
      onReload();
    });
  const simulate = () =>
    run(async () => {
      onChange(await api<PriceRequest>(`/v1/demo/recipients/${r.id}/quote`, { method: "POST" }));
    });
  const copy = () =>
    run(async () => {
      if (!r.email) return;
      await navigator.clipboard.writeText(`${r.email.subject}\n\n${r.email.body}`);
      setNotice("Texte de l'e-mail copié.");
      setTimeout(() => setNotice(null), 2500);
    });
  const toggle = (p: Panel) => {
    setMenu(false);
    setPanel(panel === p ? null : p);
  };

  const items: { label: string; onSelect: () => void }[] = [];
  if (r.email) items.push({ label: panel === "email" ? "Masquer l'e-mail" : "Voir l'e-mail", onSelect: () => toggle("email") });
  if (offer) items.push({ label: panel === "lines" ? "Masquer les lignes" : "Voir les lignes de son devis", onSelect: () => toggle("lines") });
  if (request.packet)
    items.push({ label: "Voir la demande de devis (PDF)", onSelect: () => openFile({ url: `/v1/price-requests/${encodeURIComponent(request.id)}/demande-de-devis.pdf`, title: "Demande de devis", fileName: "demande-de-devis.pdf" }) });
  if (!archived) {
    if (r.status === "to_send") {
      items.push({ label: "Copier le texte de l'e-mail", onSelect: () => void copy() });
      items.push({ label: "Déjà envoyé", onSelect: () => void setStatus("sent") });
    }
    if (r.status === "sent") {
      items.push({ label: "Renvoyer l'e-mail", onSelect: () => toggle("renvoi") });
      if (!demo) items.push({ label: "Test : simuler un devis fictif", onSelect: () => void simulate() });
      items.push({ label: "N'a pas répondu", onSelect: () => void setStatus("declined") });
    }
    if (r.status === "declined") items.push({ label: "Remettre en attente", onSelect: () => void setStatus("sent") });
    // Devis reçu par un autre chemin (téléphone, comptoir, photo) : on peut toujours le ranger ici.
    if (!r.document) items.push({ label: panel === "upload" ? "Masquer l'ajout du devis" : "Ajouter son devis reçu", onSelect: () => toggle("upload") });
    if (r.document) items.push({ label: "Retirer ce devis", onSelect: () => void removeQuote(r.document!.id) });
  }

  return (
    <Card className="flex flex-col gap-2.5 p-4">
      <div ref={zoneMenu} className="flex flex-col gap-2.5">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 grow flex-col">
          <span className="text-[17px] leading-snug font-extrabold">{r.supplier.name}</span>
          {state.info ? <span className="text-[13px] text-muted">{state.info}</span> : null}
        </div>
        <Badge tone={state.tone}>{state.label}</Badge>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={() => setMenu(!menu)}
            aria-expanded={menu}
            aria-haspopup="menu"
            aria-label={`Plus d'actions : ${r.supplier.name}`}
            className="-mt-1.5 -mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-full text-muted"
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {menu ? (
        <ul role="menu" aria-label={`Actions : ${r.supplier.name}`} className="flex flex-col divide-y divide-line rounded-2xl bg-ground px-3">
          {items.map((item) => (
            <li key={item.label} role="none">
              <button type="button" role="menuitem" onClick={() => { setMenu(false); item.onSelect(); }} className="flex min-h-11 w-full items-center text-left text-sm font-bold">
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      </div>

      {panel === "renvoi" && r.status === "sent" ? <Renvoyer key="renvoi" recipient={r} deliversEmail={deliversEmail} libelle="Renvoyer l'e-mail" ouvert onChange={onChange} onFerme={() => setPanel(null)} /> : null}
      {error ? <ErrorNotice error={error} /> : null}
      {notice ? (
        <p role="status" className="text-sm font-semibold text-ok">
          {notice}
        </p>
      ) : null}
      {panel === "email" && r.email ? <EmailPreview to={r.supplier.email} email={r.email} /> : null}
      {panel === "lines" && offer ? <OfferLines offer={offer} request={request} archived={archived} onChange={onOfferChange} /> : null}

      {/* Au plus une action à l'écran : celle de l'étape. */}
      {!archived && demo && !r.document && (r.status === "to_send" || r.status === "sent") ? (
        <DemoAnswer recipientId={r.id} onChange={onChange} />
      ) : null}
      {!archived && !demo && r.status === "to_send" ? (
        deliversEmail ? (
          // §43 : le serveur envoie le mail (trois blocs) avec le PDF joint.
          <Button pending={pending} onClick={() => void send()}>
            <Send size={18} aria-hidden="true" />
            Envoyer à {r.supplier.name}
          </Button>
        ) : (
          // Depuis la messagerie de l'artisan, le PDF joint (partage sur téléphone, téléchargement sur ordinateur).
          <Button pending={pending} onClick={() => void sendOwn()}>
            <Send size={18} aria-hidden="true" />
            Envoyer l&apos;e-mail avec le PDF
          </Button>
        )
      ) : null}
      {r.document ? (
        // Point 7 (Greg, 28 octobre 2026) : le devis reçu s'ouvre tel quel (aucune lecture IA).
        <Button variant="secondary" onClick={() => void openDocument(r.document!.id, `Devis ${r.supplier.name}`, "devis.pdf")}>
          Ouvrir le devis (PDF)
        </Button>
      ) : null}
      {!archived && !r.document && panel === "upload" ? <QuoteUpload recipientId={r.id} onChange={onChange} /> : null}
      {pending ? <Spinner /> : null}
    </Card>
  );
}

function QuoteUpload({ recipientId, onChange }: { recipientId: string; onChange: (r: PriceRequest) => void }) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  /** Un PDF, ou une ou plusieurs photos du devis (une par page). */
  async function send(files: File[]) {
    setError(null);
    const photos = files.filter(isPhoto);
    if (files.length > 1 && photos.length < files.length) {
      setError(new ApiError("validation_failed", 400, undefined, undefined, "one_pdf_or_photos"));
      return;
    }
    if (photos.length > MAX_QUOTE_PHOTOS) {
      setError(new ApiError("validation_failed", 400, undefined, undefined, "too_many_photos"));
      return;
    }
    if (photos.length === 0 && files[0]!.size > MAX_DOCUMENT_BYTES) {
      setError(new ApiError("payload_too_large", 413));
      return;
    }
    setPending(true);
    try {
      const form = new FormData();
      if (photos.length > 0) for (const file of await preparePhotos(photos)) form.append("file", file, file.name);
      else await attachFile(form, files[0]!);
      onChange(await api<PriceRequest>(`/v1/price-request-recipients/${recipientId}/quote`, { method: "POST", body: form }));
    } catch (e) {
      setError(toError(e));
    } finally {
      setPending(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {error ? <ErrorNotice error={error} /> : null}
      <input
        ref={input}
        id={inputId}
        type="file"
        accept="application/pdf,.pdf,image/*"
        multiple
        className="sr-only"
        disabled={pending}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length > 0) void send(files);
        }}
      />
      <label
        htmlFor={inputId}
        aria-disabled={pending}
        className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-ground px-4 font-extrabold text-ink focus-within:ring-2 ${pending ? "pointer-events-none opacity-70" : ""}`}
      >
        {pending ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <FileUp size={18} aria-hidden="true" />}
        {pending ? "Enregistrement du devis…" : "Ajouter son devis (PDF ou photos)"}
      </label>
    </div>
  );
}

/** Ce qui part (ou est parti) chez le fournisseur, mot pour mot : aucune surprise. */
function EmailPreview({ to, email }: { to: string; email: { subject: string; body: string } }) {
  return (
    <div className="rounded-2xl bg-ground px-3 py-2 text-sm">
      <dl className="flex flex-col gap-1">
        <div>
          <dt className="inline font-bold">À : </dt>
          <dd className="inline">{to}</dd>
        </div>
        <div>
          <dt className="inline font-bold">Objet : </dt>
          <dd className="inline">{email.subject}</dd>
        </div>
      </dl>
      <pre className="mt-2 font-sans text-[13px] leading-snug whitespace-pre-wrap">{email.body}</pre>
    </div>
  );
}

/**
 * §50.7 : après « Envoyer aux négoces », une seule chose à faire : choisir à qui. Le document est l'écran « Ton chantier »
 * qu'on vient de quitter (plus d'écran « Ce que le fournisseur va recevoir »).
 */
function SendSheet({
  titre,
  principal,
  onClose,
  children,
}: {
  titre: string;
  principal: { label: string; disabled?: boolean; pending?: boolean; onClick?: () => void; form?: string };
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const previous = figerLaPage();
    return () => {
      previous();
    };
  }, []);
  // Au clavier (recette du 25 décembre 2026) : le focus entre dans la fenêtre, Tab y reste, Échap la ferme.
  const fenetre = useRef<HTMLDivElement>(null);
  usePiegeAFocus(fenetre, { onEchap: onClose });
  // Le retour du téléphone ferme cette fenêtre d'abord (Greg, 27 décembre 2026) ; avant, il quittait tout l'écran.
  useFermerAuRetour(true, onClose);
  return (
    <div ref={fenetre} role="dialog" aria-modal="true" aria-label={titre} className="fixed top-0 left-0 z-50 flex h-dvh w-full flex-col bg-ground">
      <div className="flex items-center justify-between gap-2 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-2">
        <h2 className="font-display text-[20px] font-extrabold">{titre}</h2>
        <button type="button" onClick={onClose} aria-label="Revenir à mon chantier" className="inline-flex size-11 items-center justify-center rounded-xl">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 grow overflow-y-auto px-3 pb-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-3">{children}</div>
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1 bg-ground px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] border-t border-line">
        <Button
          className="min-h-14 w-full max-w-2xl text-[17px]"
          pending={principal.pending ?? false}
          disabled={principal.disabled ?? false}
          {...(principal.form ? { type: "submit" as const, form: principal.form } : { onClick: principal.onClick })}
        >
          {principal.label === "Envoyer" ? <Send size={18} aria-hidden="true" /> : null}
          {principal.label}
        </Button>
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center text-sm font-bold text-muted">
          Revenir à la liste
        </button>
      </div>
    </div>
  );
}
