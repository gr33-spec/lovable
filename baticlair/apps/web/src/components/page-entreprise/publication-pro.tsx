"use client";

import { Check, Copy, ExternalLink, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAbonnement } from "@/components/abonnement";
import { OffrePro } from "@/components/offre-pro";
import { Button, Field } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";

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
function Feuille({ titre, onFermer, children, fermable = true, nu = false }: { titre: string; onFermer: () => void; children: React.ReactNode; fermable?: boolean; nu?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useFermerAuRetour(fermable, onFermer);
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
      className={`feuille-publication m-0 mt-auto w-full max-w-none rounded-t-[28px] p-0 shadow-float backdrop:bg-black/55 sm:m-auto sm:max-w-md sm:rounded-[28px] ${nu ? "bg-[#111111] text-[#FBF8F3]" : "border border-line bg-surface text-ink"}`}
    >
      <div className={nu ? "relative pb-[env(safe-area-inset-bottom)]" : "relative grid gap-4 px-5 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]"}>
        {fermable ? (
          <button type="button" onClick={onFermer} aria-label="Fermer" className={`pressable absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-full ${nu ? "text-[#FBF8F3]/70" : "text-muted"}`}>
            <X size={20} aria-hidden="true" />
          </button>
        ) : null}
        {children}
      </div>
    </dialog>
  );
}

/**
 * « Publier » sans Pro : le composant unique « Mobiiz Pro » (Greg, 7 décembre 2026 ; avant : « Ton site est prêt ! », son
 * adresse, trois coches et « Passer en Pro et publier » / « Plus tard »). Au retour du paiement, le site se publie seul.
 */
export function PasserPro({ onFermer }: { adresse?: string; onFermer: () => void }) {
  const { data } = useAbonnement();
  return (
    <Feuille titre="Mobiiz Pro" onFermer={onFermer} nu>
      {data ? <OffrePro abonnement={data} retour="mon-site" titreId="passer-pro-titre" /> : <div className="h-[560px] rounded-[28px] bg-[#111111]" aria-busy="true" />}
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
        <span className="reussite grid size-12 place-items-center rounded-full bg-[#FED206] text-[#17150F]">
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

/**
 * LE NOM DE L'ENTREPRISE (Greg, 8 décembre 2026 : plus aucun site « Couvreur ») : un compte créé avant que le nom soit
 * demandé à l'inscription le donne ici, au premier passage dans Mon site, et au plus tard au moment de publier. Il est
 * enregistré dans « Mon entreprise » (la seule source) et remplit le site, les PDF et les demandes aux négoces.
 */
export function NomEntreprise({ onFait, onFermer, pourPublier = false }: { onFait: () => void; onFermer: () => void; pourPublier?: boolean }) {
  const [nom, setNom] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (!nom.trim()) return setErreur("Écris le nom de ton entreprise.");
    setEnvoi(true);
    setErreur(null);
    try {
      await api("/v1/company/profile", { method: "PATCH", body: { name: nom.trim() } });
      onFait();
    } catch (x) {
      setErreur(messageErreur(x));
      setEnvoi(false);
    }
  }
  return (
    <Feuille titre="Le nom de ton entreprise" onFermer={onFermer}>
      <form onSubmit={(e) => void enregistrer(e)} className="grid gap-4" noValidate>
        <h2 className="pr-10 text-[24px] leading-tight font-extrabold">Comment s&apos;appelle ton entreprise ?</h2>
        <p className="text-[15px] text-muted">
          {pourPublier ? "Il faut un nom pour mettre ton site en ligne : il s'affiche en haut de ton site." : "Il s'affiche en haut de ton site, sur tes PDF et dans tes demandes aux négoces."} Tu pourras le changer dans Profil › Mon entreprise.
        </p>
        <Field id="nom-entreprise-site" label="Nom de l'entreprise" autoComplete="organization" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Toitures Martin" error={erreur ?? undefined} />
        <Button type="submit" pending={envoi}>
          Enregistrer
        </Button>
      </form>
    </Feuille>
  );
}
