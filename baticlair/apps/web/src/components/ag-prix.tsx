"use client";

import { Check, Mail, Phone, X } from "lucide-react";
import { Fragment, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { dateCourte, titreCourt, type BesoinV1, type OffrePersoV1, type SessionBesoinV1 } from "@/lib/ag-v1";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { PHRASE_PRIX_CONFIDENTIELS } from "@baticlair/domain";

const lisible = (t: string) => t.replace(/ | /g, " ");
const euros = (n: number) => lisible(`${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const quantite = (n: number) => lisible(n.toLocaleString("fr-FR", { maximumFractionDigits: 3 }));
const unite = (code: string) => (code === "mille" ? "mille" : code === "m" ? "m" : code === "m2" ? "m²" : "pièces");
const parUnite = (code: string) => (code === "mille" ? "le mille" : code === "m" ? "le mètre" : code === "m2" ? "le m²" : "la pièce");
const fraisLisibles = (f: number | null) => (f === null ? "à voir avec le négoce" : f === 0 ? "offerte" : `${euros(f)} HT`);

interface OffreAffichee {
  cle: string;
  nom: string;
  ville?: string | undefined;
  offre: OffrePersoV1 | null;
  validite: string;
  /** L'offre retenue pour le groupe : « Meilleur prix du groupe », avec les coordonnées du négoce et la référence à donner. */
  duGroupe: boolean;
  partielle: boolean;
  manques: string[];
  contact?: { email: string; telephone: string | null; reference: string } | undefined;
}

/** Les offres à montrer : la meilleure du groupe d'abord, puis celles de ses négoces (même partielles). */
export function offresDuBesoin(s: SessionBesoinV1): OffreAffichee[] {
  const sorties: OffreAffichee[] = [];
  if (s.offre) sorties.push({ cle: "groupe", nom: s.offre.negoce.nom, ville: s.offre.negoce.ville, offre: s.offre.offre, validite: s.offre.validiteJusquau, duGroupe: true, partielle: false, manques: [], contact: { email: s.offre.negoce.email, telephone: s.offre.negoce.telephone, reference: s.offre.referenceMobiiz } });
  for (const r of [...(s.offre?.comparatives ?? []), ...(s.reponsesNegoces ?? [])]) sorties.push({ cle: `negoce:${r.nom}`, nom: r.nom, offre: r.offre, validite: r.validiteJusquau, duGroupe: false, partielle: !!r.partielle, manques: r.manques ?? [] });
  return sorties;
}

/**
 * « PRIX REÇUS », UN SEUL ÉCRAN (Greg, 27 décembre 2026) : les offres de ses négoces, la meilleure offre du groupe mise en
 * avant (« Meilleur prix du groupe »), « Les autres prix restent confidentiels », et un gros bouton « Commander » sur
 * chaque offre. Rien d'autre. « Commander » donne de quoi joindre le négoce et la référence à lui dire, puis « C'est
 * commandé » : la commande se passe chez le négoce (Mobiiz ne vend rien et n'encaisse rien, règle du 29 novembre 2026).
 * RÈGLE CHANGÉE : avant, la fiche du besoin avec son suivi, « Ton offre groupée », « Les négoces que tu as invités »,
 * « Je viens chercher au dépôt », « J'ai commandé ✓ », « Inviter mes négoces », « Comment ça marche ? », « Historique ».
 */
export function EcranPrix({ b, onChange }: { b: BesoinV1 & { session: SessionBesoinV1 }; onChange: (b: BesoinV1) => void }) {
  const s = b.session;
  const offres = offresDuBesoin(s);
  const [commander, setCommander] = useState<OffreAffichee | null>(null);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function geste(chemin: string, body?: unknown) {
    setPending(true);
    setErreur(null);
    try {
      await api(`/v1/ag/besoins/${b.id}/${chemin}`, { method: "POST", ...(body === undefined ? {} : { body }) });
      onChange(await api<BesoinV1>(`/v1/ag/besoins/${b.id}`));
      return true;
    } catch (e) {
      setErreur(messageErreur(e));
      return false;
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-4 pb-6 lg:mx-auto lg:w-full lg:max-w-[40rem]" data-testid="ecran-prix">
      <header className="flex flex-col gap-1">
        <h1 className="text-[34px] leading-none font-extrabold tracking-[-0.03em]">Tes prix</h1>
        <p className="text-[16px]">
          <span className="font-bold">{titreCourt(b.nom)}</span> <span className="text-muted">· {b.quantite.lisible}</span>
        </p>
      </header>
      {s.commandeDeclaree ? (
        <p role="status" className="inline-flex items-center gap-2 self-start rounded-2xl bg-ok-bg px-3 py-2 text-[15px] font-bold text-ok">
          <Check size={17} aria-hidden="true" /> Commandé. Merci !
        </p>
      ) : null}
      <ul className="flex flex-col gap-3" aria-label="Offres reçues">
        {offres.map((o) => (
          <li key={o.cle} data-testid={o.duGroupe ? "offre-groupe" : "offre-negoce"} className={`flex flex-col gap-3 rounded-[24px] bg-surface p-4 shadow-card ${o.duGroupe ? "border-2 border-accent" : "border border-line"}`}>
            <div className="flex flex-col gap-1.5">
              {o.duGroupe ? <span className="self-start rounded-full bg-accent px-3 py-1 text-[13.5px] font-extrabold text-on-accent">Meilleur prix du groupe</span> : <span className="text-[13.5px] font-semibold text-muted">Ton négoce</span>}
              <p className="text-[19px] leading-tight font-extrabold break-words">
                {o.nom}
                {o.ville ? <span className="font-semibold text-muted"> · {o.ville}</span> : null}
              </p>
            </div>
            {o.offre ? (
              <>
                <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="text-[32px] leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap tabular-nums">{euros(o.offre.totalHt)}</span>
                  <span className="text-[14px] font-semibold text-muted">{o.offre.reception !== "livraison" ? "HT" : o.offre.livraisonHt === null && !o.offre.livraisons?.length ? "HT, hors livraison" : "HT, livraison comprise"}</span>
                </p>
                <Detail offre={o.offre} />
              </>
            ) : null}
            {o.partielle ? <p className="rounded-xl bg-warn-bg px-3 py-2 text-[14.5px] font-semibold">Réponse partielle. {o.manques.map((m) => m.replace(/\.$/, "")).join(". ")}{o.manques.length ? "." : ""}</p> : null}
            <p className="text-[13.5px] text-muted">Valable jusqu&apos;au {dateCourte(o.validite)}.</p>
            {!s.commandeDeclaree ? (
              <Button className="w-full" variant={o.duGroupe ? "primary" : "secondary"} onClick={() => setCommander(o)}>
                Commander
              </Button>
            ) : null}
            {!s.commandeDeclaree && o.duGroupe ? (
              <p className="text-center text-[14px] leading-snug text-muted">Rien n&apos;est commandé ici : tu appelles le négoce.</p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-center text-[14px] text-muted">{PHRASE_PRIX_CONFIDENTIELS}</p>
      {s.peutPasserSuivante ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => void api(`/v1/ag/besoins/${b.id}/session-suivante`, { method: "POST" }).then(async () => onChange(await api<BesoinV1>(`/v1/ag/besoins/${b.id}`)), (e) => setErreur(messageErreur(e)))}
          className="min-h-11 self-center text-[15px] font-semibold underline underline-offset-4"
        >
          Aucun prix ne te va ? Garder ma part pour le prochain envoi
        </button>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      {commander ? (
        <FeuilleCommander
          o={commander}
          depot={s.offre && commander.duGroupe ? { possible: !!s.peutChoisirDepot && s.offre.livraison.retraitPossible, choisi: !!s.retraitDepot, ville: s.offre.negoce.ville } : null}
          pending={pending}
          onDepot={(d) => void geste("depot", { depot: d })}
          onFermer={() => setCommander(null)}
          onCommande={async () => {
            if (s.peutDeclarerCommande ? await geste("commande-declaree") : true) setCommander(null);
          }}
        />
      ) : null}
    </div>
  );
}

function Detail({ offre }: { offre: OffrePersoV1 }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[14.5px]">
      {offre.lignes.map((l) => (
        <Fragment key={l.referenceId}>
          <dt className="text-muted">
            {quantite(l.quantite)} {unite(l.uniteComparaison)} × {euros(l.prixUnitaireHt)} {parUnite(l.uniteComparaison)}
            {l.conditionnement || l.disponibilite ? <span className="block text-[13px]">{[l.conditionnement, l.disponibilite].filter(Boolean).join(" · ")}</span> : null}
          </dt>
          <dd className="text-right tabular-nums">{euros(l.totalHt)}</dd>
        </Fragment>
      ))}
      {offre.livraisons && offre.livraisons.length > 1 ? (
        offre.livraisons.map((l) => (
          <Fragment key={l.lieu}>
            <dt className="text-muted">Livraison · {l.lieu}</dt>
            <dd className="text-right">{fraisLisibles(l.fraisHt)}</dd>
          </Fragment>
        ))
      ) : (
        <>
          <dt className="text-muted">{offre.reception === "livraison" ? "Livraison" : "Retrait au dépôt"}</dt>
          <dd className="text-right">{offre.reception === "livraison" ? fraisLisibles(offre.livraisonHt) : "sans frais"}</dd>
        </>
      )}
      <dt className="text-muted">Total TTC</dt>
      <dd className="text-right tabular-nums">{euros(offre.totalTtc)}</dd>
    </dl>
  );
}

/** « Commander chez X » : de quoi joindre le négoce, la référence à lui dire, puis « J'ai commandé chez le négoce ». */
function FeuilleCommander({ o, depot, pending, onDepot, onFermer, onCommande }: { o: OffreAffichee; depot: { possible: boolean; choisi: boolean; ville?: string | undefined } | null; pending: boolean; onDepot: (d: boolean) => void; onFermer: () => void; onCommande: () => void }) {
  useFermerAuRetour(true, onFermer);
  const feuille = useRef<HTMLDivElement>(null);
  usePiegeAFocus(feuille, { onEchap: onFermer });
  const LIEN = "pressable inline-flex min-h-13 items-center justify-center gap-2 rounded-full border border-line bg-surface px-5 text-[16px] font-bold";
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label={`Commander chez ${o.nom}`} onClick={(e) => e.stopPropagation()} className="feuille-monte flex max-h-[92dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-[28px] bg-ground p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:rounded-[28px] lg:p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[24px] leading-tight font-extrabold tracking-[-0.02em]">Commander chez {o.nom}</h2>
          <button data-focus-initial type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {o.offre ? <p className="text-[17px] font-bold tabular-nums">{euros(o.offre.totalHt)} HT</p> : null}
        {o.contact ? (
          <>
            <p className="text-[15.5px] leading-snug">
              Appelle ou écris au négoce, et donne-lui ta référence : <strong className="font-mono tracking-wide">{o.contact.reference}</strong>
            </p>
            <div className="flex flex-col gap-2">
              {o.contact.telephone ? (
                <a href={`tel:${o.contact.telephone.replace(/\s/g, "")}`} className={LIEN}>
                  <Phone size={18} aria-hidden="true" /> Appeler · {o.contact.telephone}
                </a>
              ) : null}
              <a href={`mailto:${o.contact.email}?subject=${encodeURIComponent(`Commande groupée Mobiiz ${o.contact.reference}`)}`} className={LIEN}>
                <Mail size={18} aria-hidden="true" /> Écrire au négoce
              </a>
            </div>
            {depot?.possible || depot?.choisi ? (
              <label className="flex min-h-11 items-center gap-3 text-[15.5px]">
                <input type="checkbox" checked={depot.choisi} disabled={pending || !depot.possible} onChange={(e) => onDepot(e.target.checked)} className="size-6 shrink-0 accent-accent" />
                Je viens chercher au dépôt{depot.ville ? ` à ${depot.ville}` : ""} (sans livraison)
              </label>
            ) : null}
          </>
        ) : (
          <p className="text-[15.5px] leading-snug">C&apos;est ton négoce : appelle-le comme d&apos;habitude et dis-lui que tu prends son prix du groupé Mobiiz.</p>
        )}
        <Button className="w-full" pending={pending} onClick={onCommande}>
          J&apos;ai commandé chez le négoce
        </Button>
        <p className="text-center text-[13.5px] text-muted">Tu commandes chez le négoce, sur ton compte. Mobiiz ne vend rien et n&apos;encaisse rien.</p>
      </div>
    </div>
  );
}
