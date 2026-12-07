"use client";

import { Check, Copy, ExternalLink, Globe, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAbonnement } from "@/components/abonnement";
import { Button } from "@/components/ui";
import { api, ApiError, type Periodicite } from "@/lib/api";

/**
 * PUBLIER = PASSER EN PRO (Greg, 7 décembre 2026). Sans payer, l'artisan construit tout son site ; seul « Publier » est
 * réservé au Pro. Ce fichier tient les trois panneaux du moment de la mise en ligne :
 * - `PasserPro` : « Ton site est prêt ! Passe en Pro pour le mettre en ligne. », le prix de lancement et le prix normal
 *   barré, le paiement sur place (Stripe en mode test, ou la simulation) ; au retour, le serveur publie tout seul ;
 * - `SiteEnLigne` : « Ton site est en ligne », son adresse, « Voir mon site » et « Copier le lien » ;
 * - `AttentePaiement` : le retour du paiement, le temps que l'abonnement soit confirmé et le site publié.
 * Fermer un panneau, ou un paiement qui échoue, ne touche jamais au brouillon.
 */

/** Une feuille qui monte du bas (téléphone) ou s'ouvre au centre (ordinateur), toujours visible tout de suite. */
function Feuille({ titre, onFermer, children, fermable = true }: { titre: string; onFermer: () => void; children: React.ReactNode; fermable?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={titre}
      onCancel={(e) => {
        e.preventDefault();
        if (fermable) onFermer();
      }}
      className="feuille-publication m-0 mt-auto w-full max-w-none rounded-t-[28px] border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-black/55 sm:m-auto sm:max-w-md sm:rounded-[28px]"
    >
      <div className="relative grid gap-4 px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {fermable ? (
          <button type="button" onClick={onFermer} aria-label="Fermer" className="pressable absolute top-3 right-3 grid size-11 place-items-center rounded-full text-muted">
            <X size={20} aria-hidden="true" />
          </button>
        ) : null}
        {children}
      </div>
    </dialog>
  );
}

export function PasserPro({ adresse, onFermer }: { adresse: string; onFermer: () => void }) {
  const { data } = useAbonnement();
  const pro = data?.offres.find((o) => o.formule === "pro") ?? null;
  const annuelOuvert = !!data?.annuelDisponible && !!pro?.annuel;
  const [periodicite, setPeriodicite] = useState<Periodicite>("mensuel");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const annuel = periodicite === "annuel" && annuelOuvert ? pro!.annuel! : null;
  const prix = annuel ? annuel.prix : pro?.prix;
  const barre = annuel ? annuel.prixBarre : pro?.prixBarre;

  async function payer() {
    setEnvoi(true);
    setErreur(null);
    try {
      const { url } = await api<{ url: string }>("/v1/abonnement/payer", { method: "POST", body: { formule: "pro", periodicite, retour: "mon-site" } });
      window.location.assign(url);
    } catch (e) {
      setErreur((e as ApiError).phrase ?? "Le paiement n'a pas pu s'ouvrir. Ton site n'a pas bougé : réessaie dans un instant.");
      setEnvoi(false);
    }
  }

  return (
    <Feuille titre="Passer en Pro" onFermer={onFermer} fermable={!envoi}>
      <div className="grid gap-1 pr-10">
        <h2 className="text-[22px] leading-tight font-extrabold">Ton site est prêt !</h2>
        <p className="text-[16px] text-muted">Passe en Pro pour le mettre en ligne.</p>
      </div>
      <p className="truncate rounded-2xl bg-[color-mix(in_srgb,var(--color-ink)_6%,transparent)] px-4 py-3 text-[15px] font-bold" title={adresse}>
        <Globe size={16} aria-hidden="true" className="mr-2 inline align-[-2px]" />
        {adresse.replace(/^https?:\/\//, "")}
      </p>
      {annuelOuvert ? (
        <div role="radiogroup" aria-label="Paiement" className="grid grid-cols-2 gap-2 rounded-2xl border border-line p-1">
          {(["mensuel", "annuel"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={periodicite === p} onClick={() => setPeriodicite(p)} className={`pressable min-h-11 rounded-xl text-[15px] font-bold ${periodicite === p ? "bg-ink text-surface" : "text-ink"}`}>
              {p === "mensuel" ? "Au mois" : "À l'année"}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-1" data-testid="prix-pro">
        {pro?.badge ? <span className="w-fit rounded-full bg-[#FED206] px-3 py-1 text-[13px] font-extrabold text-[#17150F]">{pro.badge}</span> : null}
        <p className="text-[26px] leading-tight font-extrabold">{prix ?? " "}</p>
        {barre ? (
          <p className="text-[15px] text-muted">
            Prix normal <s>{barre}</s>
          </p>
        ) : null}
        {pro?.garantie ? <p className="text-[14px] text-muted">{pro.garantie}</p> : null}
      </div>
      <ul className="grid gap-1.5 text-[15px]">
        <li className="flex gap-2"><Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" />Ton site en ligne, tel que tu l&apos;as construit</li>
        <li className="flex gap-2"><Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" />Tes changements publiés quand tu veux</li>
        <li className="flex gap-2"><Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" />Sans engagement</li>
      </ul>
      {erreur ? <p role="alert" className="text-[15px] font-bold text-danger">{erreur}</p> : null}
      {data?.modeTest ? <p className="text-[13px] text-muted">Mode test : aucun paiement réel.</p> : null}
      <div className="grid gap-2">
        <Button pending={envoi} disabled={!pro} onClick={() => void payer()} className="w-full">Passer en Pro et publier</Button>
        <Button variant="secondary" disabled={envoi} onClick={onFermer} className="w-full">Plus tard</Button>
      </div>
    </Feuille>
  );
}

export function SiteEnLigne({ url, adresse, exemples, onFermer }: { url: string; adresse: string; exemples: string | null; onFermer: () => void }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(url);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      setCopie(false);
    }
  }
  return (
    <Feuille titre="Ton site est en ligne" onFermer={onFermer}>
      <div className="grid gap-1 pr-10" role="status">
        <span className="grid size-12 place-items-center rounded-full bg-[#FED206] text-[#17150F]">
          <Check size={24} aria-hidden="true" strokeWidth={2.5} />
        </span>
        <h2 className="mt-2 text-[22px] leading-tight font-extrabold">Ton site est en ligne</h2>
        <p className="text-[15px] text-muted">Tout le monde peut le voir avec ce lien.</p>
      </div>
      <p data-testid="adresse-en-ligne" className="rounded-2xl bg-[color-mix(in_srgb,var(--color-ink)_6%,transparent)] px-4 py-3 text-[16px] font-bold break-all">{url.replace(/^https?:\/\//, "")}</p>
      {exemples ? <p className="text-[14px] text-muted">{exemples}</p> : null}
      <div className="grid gap-2">
        <a href={`/e/${adresse}?depuis=mon-site`} className="pressable inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 text-[16px] font-bold text-surface">
          <ExternalLink size={18} aria-hidden="true" /> Voir mon site
        </a>
        <Button variant="secondary" onClick={() => void copier()} className="w-full">
          {copie ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copie ? "Lien copié" : "Copier le lien"}
        </Button>
      </div>
    </Feuille>
  );
}

export function AttentePaiement({ lent, onReessayer }: { lent: boolean; onReessayer: () => void }) {
  return (
    <Feuille titre="Mise en ligne" onFermer={() => undefined} fermable={false}>
      <div className="grid gap-2" role="status">
        <span aria-hidden="true" className="size-10 animate-spin rounded-full border-4 border-line border-t-[#FED206] motion-reduce:animate-none" />
        <h2 className="text-[20px] leading-tight font-extrabold">Paiement reçu</h2>
        <p className="text-[15px] text-muted">{lent ? "Le paiement met un peu de temps à nous arriver. Ton brouillon est gardé tel quel." : "Je mets ton site en ligne…"}</p>
      </div>
      {lent ? <Button onClick={onReessayer} className="w-full">Réessayer</Button> : null}
    </Feuille>
  );
}
