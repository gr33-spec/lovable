"use client";

import { CircleHelp, Search } from "lucide-react";
import { useCallback, useState } from "react";
import { api, type DemandesPourClasser, type EmailRecu } from "@/lib/api";
import { phraseErreur } from "@/lib/missions";
import { useResource } from "@/lib/use-resource";
import { dateEnMots, titreCourt } from "@/lib/titres";
import { CARTE, Refus } from "./ux-kit";

type Demande = DemandesPourClasser["demandes"][number];

/** « Liste du 14 nov. · Tuilerie de l'Ouest » : le nom du chantier, sa date en mots, jamais « 2026-10-28 ». */
export const nomDeDemande = (chantier: string) => titreCourt(dateEnMots(chantier || "Demande"), 32);
const dateCourte = (iso: string | null) => (iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }).format(new Date(iso)) : "");

/** Prévient la liste des messages (ordinateur : à gauche) qu'un e-mail vient d'être relié, ou ne l'est plus. */
export const signalerRecusMaj = () => window.dispatchEvent(new Event("mobiiz:recus-maj"));

/**
 * C, CLASSER EN UN GESTE (Greg, 11 décembre 2026) : dans le message ouvert, jamais sur un autre écran. 2 ou 3 demandes
 * devinées, « Autre demande » (une ligne par demande, recherche ; le négoce n'est demandé que si l'adresse est inconnue,
 * parmi les négoces de cette demande) et « Aucune, c'est un simple message ». La lecture n'est jamais bloquée.
 */
export function ClasserReponse({ email, titre = "Cette réponse va avec quelle demande ?", onClasse, onFermer }: { email: EmailRecu; titre?: string; onClasse: (e: EmailRecu, texte: string, annuler: () => Promise<void>) => void; onFermer?: () => void }) {
  const charger = useCallback((signal: AbortSignal) => api<DemandesPourClasser>(`/v1/recus/demandes?email=${encodeURIComponent(email.id)}`, { signal }), [email.id]);
  const { data } = useResource(charger);
  const [autre, setAutre] = useState(false);
  const [q, setQ] = useState("");
  const [demande, setDemande] = useState<Demande | null>(null);
  const [pending, setPending] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  async function relier(recipientId: string, chantier: string) {
    if (pending) return;
    setPending(true);
    setRefus(null);
    try {
      const avant = email.demande?.recipientId ?? null;
      const e = await api<EmailRecu>(`/v1/recus/${encodeURIComponent(email.id)}/rattacher`, { method: "POST", body: { recipientId } });
      signalerRecusMaj();
      onClasse(e, `Rangé avec ${nomDeDemande(chantier)}`, async () => {
        const r = avant
          ? await api<EmailRecu>(`/v1/recus/${encodeURIComponent(email.id)}/rattacher`, { method: "POST", body: { recipientId: avant } })
          : await api<EmailRecu>(`/v1/recus/${encodeURIComponent(email.id)}/detacher`, { method: "POST", body: {} });
        signalerRecusMaj();
        onClasse(r, "", async () => undefined);
      });
    } catch (err) {
      setRefus(phraseErreur(err));
    } finally {
      setPending(false);
    }
  }
  async function simple() {
    if (pending) return;
    setPending(true);
    setRefus(null);
    try {
      const e = await api<EmailRecu>(`/v1/recus/${encodeURIComponent(email.id)}/simple-message`, { method: "POST", body: { simple: true } });
      signalerRecusMaj();
      onClasse(e, "C'est un simple message", async () => {
        const r = await api<EmailRecu>(`/v1/recus/${encodeURIComponent(email.id)}/simple-message`, { method: "POST", body: { simple: false } });
        signalerRecusMaj();
        onClasse(r, "", async () => undefined);
      });
    } catch (err) {
      setRefus(phraseErreur(err));
    } finally {
      setPending(false);
    }
  }
  function choisir(d: Demande) {
    const connu = d.negoces.find((n) => n.reconnu);
    if (connu) return void relier(connu.recipientId, d.chantier);
    if (d.negoces.length === 1) return void relier(d.negoces[0]!.recipientId, d.chantier);
    setDemande(d);
  }

  const bouton = "pressable flex min-h-12 w-full items-center rounded-xl border border-line bg-surface px-3 text-left disabled:opacity-60";
  const devinees = data?.devinees ?? [];
  const liste = (data?.demandes ?? []).filter((d) => !q.trim() || `${d.chantier} ${d.negoces.map((n) => n.negoce).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section aria-label="Relier à une demande" className={`flex flex-col gap-2 border-2 border-accent p-4 ${CARTE}`}>
      <div className="flex items-center gap-2">
        <CircleHelp size={20} aria-hidden="true" className="shrink-0" />
        <h2 className="min-w-0 flex-1 text-[16px] font-extrabold">{titre}</h2>
        {onFermer ? (
          <button type="button" onClick={onFermer} className="pressable min-h-11 shrink-0 px-2 text-[14px] font-bold text-muted underline underline-offset-4">
            Fermer
          </button>
        ) : null}
      </div>
      {!data ? (
        <p className="text-[14px] text-muted">Je cherche tes demandes…</p>
      ) : demande ? (
        <>
          <p className="text-[14px] text-muted">Quel négoce de « {nomDeDemande(demande.chantier)} » t&apos;a écrit ?</p>
          <ul aria-label="Négoces de la demande" className="flex flex-col gap-2">
            {demande.negoces.map((n) => (
              <li key={n.recipientId}>
                <button type="button" disabled={pending} onClick={() => void relier(n.recipientId, demande.chantier)} className={bouton}>
                  <span className="truncate text-[15px] font-bold">{n.negoce}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setDemande(null)} className="pressable min-h-11 self-start text-[14px] font-bold text-muted underline underline-offset-4">
            Retour
          </button>
        </>
      ) : (
        <>
          {devinees.length ? (
            <ul aria-label="Demandes proposées" className="flex flex-col gap-2">
              {devinees.map((d) => (
                <li key={d.recipientId}>
                  <button type="button" disabled={pending} onClick={() => void relier(d.recipientId, d.chantier)} className={bouton}>
                    <span className="min-w-0 truncate text-[15px]">
                      <span className="font-extrabold">{nomDeDemande(d.chantier)}</span> · {d.negoce}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[14px] text-muted">Aucune demande de prix envoyée ces derniers mois.</p>
          )}
          {data.demandes.length ? (
            <button type="button" aria-expanded={autre} onClick={() => setAutre(!autre)} className="pressable min-h-11 self-start text-[15px] font-bold underline underline-offset-4">
              Autre demande
            </button>
          ) : null}
          {autre ? (
            <div className="flex flex-col gap-2">
              <label className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface px-3">
                <Search size={18} aria-hidden="true" className="shrink-0 text-muted" />
                <input type="search" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Chercher un chantier ou un négoce" aria-label="Chercher une demande" className="min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
              </label>
              <ul aria-label="Toutes mes demandes" className="flex max-h-80 flex-col gap-2 overflow-y-auto">
                {liste.map((d) => (
                  <li key={d.priceRequestId}>
                    <button type="button" disabled={pending} onClick={() => choisir(d)} className={`${bouton} flex-col items-start justify-center py-2`}>
                      <span className="w-full truncate text-[15px] font-extrabold">{nomDeDemande(d.chantier)}</span>
                      <span className="w-full truncate text-[13px] text-muted">
                        {d.envoyeeLe ? `Envoyée le ${dateCourte(d.envoyeeLe)} · ` : ""}
                        {d.negoces.map((n) => n.negoce).join(", ")}
                      </span>
                    </button>
                  </li>
                ))}
                {!liste.length ? <li className="text-[14px] text-muted">Aucune demande ne correspond.</li> : null}
              </ul>
            </div>
          ) : null}
          {!email.demande ? (
            <button type="button" disabled={pending} onClick={() => void simple()} className="pressable min-h-11 self-start text-[15px] font-bold text-muted underline underline-offset-4">
              Aucune, c&apos;est un simple message
            </button>
          ) : null}
        </>
      )}
      {refus ? <Refus>{refus}</Refus> : null}
    </section>
  );
}
