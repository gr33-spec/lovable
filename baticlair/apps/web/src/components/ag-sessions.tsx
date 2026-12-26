"use client";

import { Check, Mail, Phone } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { CARTE, Note } from "@/components/ag-v1-commun";
import { Button } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { dateCourte, type BesoinV1, type OffrePersoV1, type ReponseNegoceV1, type SessionBesoinV1 } from "@/lib/ag-v1";

const lisible = (t: string) => t.replace(/ /g, " ");
const euros = (n: number) => lisible(`${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const quantite = (n: number) => lisible(n.toLocaleString("fr-FR", { maximumFractionDigits: 3 }));
const unite = (code: string) => (code === "mille" ? "mille" : code === "m" ? "m" : code === "m2" ? "m²" : "pièces");
const parUnite = (code: string) => (code === "mille" ? "le mille" : code === "m" ? "le mètre" : code === "m2" ? "le m²" : "la pièce");

/**
 * L'OFFRE D'UNE SESSION (Greg, 29 novembre 2026) : l'offre de Mobiiz avec les coordonnées du négoce retenu, la référence
 * Mobiiz à lui donner, la validité, et l'offre des négoces qu'il a invités en comparaison. « J'ai commandé ✓ » est
 * facultatif. Ensuite l'artisan et le négoce traitent directement. (Greg, 5 décembre 2026 : la session, sa clôture et son
 * avancement se lisent maintenant sur la carte du besoin, en une ligne ; plus de carte « Session » à part.)
 */
export function OffreDeLaSession({ b, onChange }: { b: BesoinV1 & { session: SessionBesoinV1 }; onChange: (b: BesoinV1) => void }) {
  const s = b.session;
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, setPending] = useState(false);
  async function geste(chemin: string, ok: string, body?: unknown) {
    setPending(true);
    setMsg(null);
    try {
      await api(`/v1/ag/besoins/${b.id}/${chemin}`, { method: "POST", ...(body === undefined ? {} : { body }) });
      onChange(await api<BesoinV1>(`/v1/ag/besoins/${b.id}`));
      setMsg({ ok: true, texte: ok });
    } catch (e) {
      setMsg({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }
  if (!s.offre) return null;
  return (
    <>
      <section aria-label="Ton offre groupée" className={`${CARTE} flex flex-col gap-3 p-4`}>
        <h2 className="text-[20px] font-extrabold">Ton offre groupée</h2>
        <p className="text-[15px]">
          Mobiiz a obtenu une offre pour tes matériaux. Valable jusqu&apos;au <strong>{dateCourte(s.offre.validiteJusquau)}</strong>.
        </p>
        <DetailOffre offre={s.offre.offre} />
        <div className="flex flex-col gap-1 rounded-xl bg-ground p-3">
          <p className="text-[16px] font-bold">
            {s.offre.negoce.nom}
            {s.offre.negoce.ville && !s.masque ? <span className="font-semibold text-muted"> · {s.offre.negoce.ville}</span> : null}
          </p>
          {s.masque ? (
            <p className="text-[15px]">
              Le nom et les coordonnées du négoce sont réservés à Pro. <Link href="/abonnement" className="font-semibold underline underline-offset-4">Voir Pro</Link>
            </p>
          ) : (
            <>
              {s.offre.negoce.telephone ? (
                <a href={`tel:${s.offre.negoce.telephone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center gap-2 text-[16px] font-semibold underline underline-offset-4">
                  <Phone size={17} aria-hidden="true" /> {s.offre.negoce.telephone}
                </a>
              ) : null}
              <a href={`mailto:${s.offre.negoce.email}?subject=${encodeURIComponent(`Commande groupée Mobiiz ${s.offre.referenceMobiiz}`)}`} className="inline-flex min-h-11 items-center gap-2 text-[16px] font-semibold underline underline-offset-4">
                <Mail size={17} aria-hidden="true" /> Écrire au négoce
              </a>
            </>
          )}
          <p className="text-[15px]">
            Ta référence Mobiiz, à donner au négoce : <strong className="font-mono tracking-wide">{s.offre.referenceMobiiz}</strong>
          </p>
          {s.offre.livraison.conditions ? <p className="text-[14px] text-muted">Livraison : {s.offre.livraison.conditions}</p> : null}
        </div>
        {/* « JE VIENS CHERCHER AU DÉPÔT » (Greg, 12 décembre 2026) : maintenant que le négoce est connu, l'artisan peut
            retirer au dépôt ; la livraison sort de son offre et le négoce est prévenu. Possible jusqu'à la commande. */}
        {s.retraitDepot ? (
          <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <p role="status" className="text-[15px] font-semibold">
              Tu viens chercher au dépôt{s.offre.negoce.ville ? ` à ${s.offre.negoce.ville}` : ""}. Le négoce est prévenu : la livraison est retirée de ta facture.
            </p>
            {s.peutChoisirDepot ? (
              <button type="button" disabled={pending} onClick={() => void geste("depot", "C'est noté : tu seras livré. Le négoce est prévenu.", { depot: false })} className="min-h-11 self-start text-[15px] font-semibold underline underline-offset-4">
                Finalement, je veux être livré
              </button>
            ) : null}
          </div>
        ) : s.peutChoisirDepot ? (
          <Button variant="secondary" pending={pending} className="w-full" onClick={() => void geste("depot", "C'est noté : le négoce retire la livraison de ta facture.", { depot: true })}>
            Je viens chercher au dépôt
          </Button>
        ) : null}
        <Note>Tu passes commande directement au négoce, sur ton compte. Mobiiz ne vend rien et n&apos;encaisse rien.</Note>
        {s.offre.comparatives.length ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-[17px] font-extrabold">Les négoces que tu as invités</h3>
            {s.offre.comparatives.map((c) => <ReponseDUnNegoce key={c.nom} r={c} />)}
          </div>
        ) : null}
        {s.commandeDeclaree ? (
          <p role="status" className="rounded-xl bg-ok-bg p-3 text-[15px] font-bold text-ok">
            <Check size={16} aria-hidden="true" className="mr-1 inline" /> Tu as indiqué avoir commandé. Merci !
          </p>
        ) : s.peutDeclarerCommande ? (
          <Button variant="secondary" pending={pending} className="w-full" onClick={() => void geste("commande-declaree", "Merci ! Ça nous aide à mesurer ce que rapportent les achats groupés.")}>
            J&apos;ai commandé ✓
          </Button>
        ) : null}
      </section>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>
          {msg.texte}
        </p>
      ) : null}
    </>
  );
}

/** Un de ses négoces : le total de ce qu'il a chiffré pour l'artisan, et ce qui manque quand la réponse est partielle. */
function ReponseDUnNegoce({ r, detail = false }: { r: ReponseNegoceV1; detail?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line p-3">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[16px] font-bold">
        <span>
          {r.nom}
          {r.offre ? ` · ${euros(r.offre.totalHt)} HT` : ""}
        </span>
        {r.partielle ? <span className="rounded-full bg-warn-bg px-2 py-0.5 text-[13px] font-extrabold text-ink">partielle</span> : null}
      </p>
      {r.manques?.length ? <p className="text-[14px]">{r.manques.join(". ")}.</p> : null}
      {detail && r.offre ? <DetailOffre offre={r.offre} /> : null}
      <p className="text-[14px] text-muted">{r.applicableIndividuellement ? `Le négoce dit que ce tarif vaut aussi pour toi seul, jusqu'au ${dateCourte(r.validiteJusquau)}.` : "Pour comparer : ce tarif vaut pour le groupe."}</p>
    </div>
  );
}

/** Aucune offre complète : l'artisan voit quand même les réponses de SES négoces (Greg, 26 décembre 2026). */
export function ReponsesDeMesNegoces({ reponses }: { reponses: readonly ReponseNegoceV1[] }) {
  if (!reponses.length) return null;
  return (
    <section aria-label="Les réponses de tes négoces" className={`${CARTE} flex flex-col gap-3 p-4`}>
      <h2 className="text-[18px] font-extrabold">Les réponses de tes négoces</h2>
      {reponses.map((r) => <ReponseDUnNegoce key={r.nom} r={r} detail />)}
      <Note>Appelle ton négoce pour compléter ou pour commander : vous traitez directement.</Note>
    </section>
  );
}

const fraisLisibles = (f: number | null) => (f === null ? "à voir avec le négoce" : f === 0 ? "offert" : `${euros(f)} HT`);

function DetailOffre({ offre }: { offre: OffrePersoV1 }) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {offre.lignes.map((l) => (
          <li key={l.referenceId} className="flex flex-col p-3">
            <span className="text-[16px] font-semibold">{l.libelle}</span>
            <span className="text-[15px] text-muted">
              {quantite(l.quantite)} {unite(l.uniteComparaison)} × {euros(l.prixUnitaireHt)} HT {parUnite(l.uniteComparaison)} = {euros(l.totalHt)} HT
            </span>
            {l.conditionnement || l.disponibilite ? <span className="text-[14px] text-muted">{[l.conditionnement, l.disponibilite].filter(Boolean).join(" · ")}</span> : null}
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-[15px]">
        {offre.livraisons && offre.livraisons.length > 1 ? (
          // Greg, 5 décembre 2026 : deux chantiers, deux lieux : une ligne de livraison par lieu (même prix unitaire au-dessus).
          offre.livraisons.map((l) => (
            <Fragment key={l.lieu}>
              <dt className="text-muted">Livraison · {l.lieu}</dt>
              <dd className="text-right">{fraisLisibles(l.fraisHt)}</dd>
            </Fragment>
          ))
        ) : (
          <>
            <dt className="text-muted">{offre.reception === "livraison" ? "Livraison" : "Retrait au dépôt"}</dt>
            <dd className="text-right">{fraisLisibles(offre.livraisonHt)}</dd>
          </>
        )}
        <dt className="text-muted">Total HT</dt>
        <dd className="text-right font-bold">{euros(offre.totalHt)}</dd>
        <dt className="text-muted">Total TTC</dt>
        <dd className="text-right">{euros(offre.totalTtc)}</dd>
      </dl>
    </div>
  );
}

type NegoceDuCarnet = { id: string; name: string; email: string; specialites?: string[] | null; createdAt?: string };

/**
 * Le carnet, une ligne par négoce (Greg, 5 décembre 2026, bug : « chaque négoce en double ») : deux fiches au même nom (« (démo) »
 * compris) n'en font qu'une : celle déjà invitée, sinon la vraie plutôt que la fiche de démonstration, sinon la plus ancienne ;
 * et seulement les négoces qui vendent la famille du besoin (un négoce sans métier coché est un généraliste : il vend tout).
 * Affichage seul : le carnet ne change pas.
 */
export function negocesAProposer(carnet: readonly NegoceDuCarnet[], famille: string | null, invites: ReadonlySet<string>): NegoceDuCarnet[] {
  const demo = (n: NegoceDuCarnet) => /\(démo\)\s*$/i.test(n.name);
  const cle = (n: NegoceDuCarnet) => n.name.replace(/\s*\(démo\)\s*$/i, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const vend = (n: NegoceDuCarnet) => !famille || !n.specialites || n.specialites.length === 0 || n.specialites.includes("generaliste") || n.specialites.includes(famille);
  const meilleur = (x: NegoceDuCarnet, y: NegoceDuCarnet) => {
    if (invites.has(x.id) !== invites.has(y.id)) return invites.has(x.id) ? x : y;
    if (demo(x) !== demo(y)) return demo(x) ? y : x;
    return (x.createdAt ?? "") <= (y.createdAt ?? "") ? x : y;
  };
  const parNom = new Map<string, NegoceDuCarnet>();
  for (const n of carnet) {
    if (!vend(n) && !invites.has(n.id)) continue;
    const k = cle(n);
    const deja = parNom.get(k);
    parNom.set(k, deja ? meilleur(deja, n) : n);
  }
  return [...parNom.values()];
}

/** « Inviter mes négoces » : ceux du carnet de l'artisan ; un négoce invité par plusieurs artisans ne reçoit qu'une demande. */
export function InviterNegoces({ b, famille }: { b: BesoinV1 & { session: SessionBesoinV1 }; famille: string | null }) {
  const [carnet, setCarnet] = useState<NegoceDuCarnet[] | null>(null);
  const [invites] = useState<Set<string>>(() => new Set(b.session.invitations.map((i) => i.supplierId).filter((x): x is string => !!x)));
  const [choisis, setChoisis] = useState<Set<string>>(() => new Set(invites));
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<{ items: NegoceDuCarnet[] }>("/v1/suppliers", { signal: c.signal }).then(
      (r) => setCarnet(r.items),
      () => setCarnet([]),
    );
    return () => c.abort();
  }, []);
  async function enregistrer() {
    setPending(true);
    setMsg(null);
    try {
      await api(`/v1/ag/besoins/${b.id}/invitations`, { method: "PUT", body: { supplierIds: [...choisis] } });
      setMsg({ ok: true, texte: choisis.size ? "C'est noté : ils seront consultés à la clôture." : "Aucun négoce invité." });
    } catch (e) {
      setMsg({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }
  if (!b.session.peutInviter) {
    return b.session.invitations.length ? <p className="text-[15px] text-muted">Négoces invités : {b.session.invitations.map((i) => i.nom).join(", ")}.</p> : <p className="text-[15px] text-muted">Les invitations sont closes pour cette session.</p>;
  }
  const liste = carnet ? negocesAProposer(carnet, famille, invites) : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[15px] leading-relaxed">Tes négoces habituels peuvent chiffrer tout le groupement. Si leur offre n&apos;est pas retenue, tu la reçois quand même pour comparer.</p>
      {liste === null ? null : liste.length === 0 ? (
        <p className="text-[15px] text-muted">
          Aucun négoce de ton carnet ne vend ce matériau. <Link href="/fournisseurs" className="font-semibold underline underline-offset-4">Ajouter un négoce</Link>
        </p>
      ) : (
        <ul aria-label="Mes négoces" className="flex flex-col gap-1">
          {liste.map((n) => (
            <li key={n.id}>
              <label className="flex min-h-11 items-center gap-3 text-[16px]">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={choisis.has(n.id)}
                  onChange={(e) =>
                    setChoisis((x) => {
                      const y = new Set(x);
                      if (e.target.checked) y.add(n.id);
                      else y.delete(n.id);
                      return y;
                    })
                  }
                />
                {n.name}
              </label>
            </li>
          ))}
        </ul>
      )}
      {liste?.length ? (
        <Button variant="secondary" pending={pending} className="w-full" onClick={() => void enregistrer()}>
          Inviter ces négoces
        </Button>
      ) : null}
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>
          {msg.texte}
        </p>
      ) : null}
    </div>
  );
}
