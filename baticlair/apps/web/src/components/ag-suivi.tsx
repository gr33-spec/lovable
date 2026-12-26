"use client";

// ACHATS GROUPÉS : COMPRENDRE ET SUIVRE (Greg, 15 décembre 2026). Le compte à rebours, le suivi façon colis, l'état de
// chaque négoce invité, le cas « pas assez d'artisans », et « Comment ça marche » en 4 étapes. Toutes les valeurs (dates,
// délai, minimum, nombres) viennent du serveur ; les phrases viennent du domaine (`groupe/suivi-groupe.ts`).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, EyeOff, Info, PackageCheck, Phone, Send, ShoppingCart, Timer, X } from "lucide-react";
import {
  PHRASE_AUCUN_NEGOCE,
  PHRASE_PAS_ASSEZ,
  dateEtHeure,
  etapesExplication,
  phraseNegoceHorsDelai,
  phraseNegoceNonParti,
  phraseNegoceSilencieux,
  smsNegoceGroupe,
  suiviSession,
} from "@baticlair/domain";
import type { BesoinV1, SessionBesoinV1 } from "@/lib/ag-v1";
import { api, messageErreur } from "@/lib/api";
import { figerLaPage } from "@/lib/figer-page";
import { usePiegeAFocus } from "@/lib/piege-a-focus";

/** L'heure qui avance (toutes les 30 secondes) : le compte à rebours bouge tout seul. */
export function useMaintenant(): Date {
  const [m, setM] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setM(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return m;
}

function lire(cle: string): string | null {
  try {
    return window.localStorage.getItem(cle);
  } catch {
    return null;
  }
}
function ecrire(cle: string, v: string) {
  try {
    window.localStorage.setItem(cle, v);
  } catch {
    /* stockage indisponible : le geste vaut pour cet écran seulement */
  }
}

function suivi(s: SessionBesoinV1, besoin: BesoinV1 | null, maintenant: Date) {
  return suiviSession(
    {
      statut: s.statut,
      clotureLe: new Date(s.clotureLe),
      consultationLe: s.consultationLe ? new Date(s.consultationLe) : null,
      reponsesAvant: s.reponsesAvant ? new Date(s.reponsesAvant) : null,
      negocesConsultes: s.negocesConsultes ?? 0,
      offresRecues: s.offresRecues ?? 0,
      offreRecue: Boolean(s.offre),
      commandeLe: s.commandeDeclaree ? new Date(s.commandeDeclaree) : null,
      artisans: s.artisans,
      minimum: s.minimum,
    },
    maintenant,
  );
}

/** Sur la carte : où en est le groupé, en une pastille et une ligne. Jamais « Groupé du … » sans son état. */
export function SuiviCompact({ session, chantiers }: { session: SessionBesoinV1; chantiers: number }) {
  const maintenant = useMaintenant();
  const r = suivi(session, null, maintenant);
  return (
    <div className="flex flex-col gap-1">
      <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-accent/20 px-2.5 py-0.5 text-[12.5px] font-bold text-ink" data-testid="etat-groupe">
        <Timer size={13} aria-hidden="true" /> Groupé du {new Date(session.clotureLe).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" })} · {r.enCours.toLowerCase()}
      </span>
      <p className="text-[13.5px] leading-snug font-semibold text-ink" data-testid="prochaine-etape">
        {r.prochaine}
      </p>
      {chantiers > 1 ? <p className="text-[12.5px] text-muted">Total de tes {chantiers} chantiers</p> : null}
    </div>
  );
}

/** Dans « Voir » : le suivi complet, étape par étape, puis l'état de chacun de tes négoces. */
export function SuiviComplet({ besoin, session }: { besoin: BesoinV1; session: SessionBesoinV1 }) {
  const maintenant = useMaintenant();
  const r = suivi(session, besoin, maintenant);
  return (
    <section aria-label="Suivi du groupé" className="flex flex-col gap-3 rounded-[22px] bg-surface p-4 shadow-card">
      <h2 className="text-[17px] font-extrabold">Suivi</h2>
      <ol className="flex flex-col">
        {r.etapes.map((e, i) => (
          <li key={e.cle} className="flex gap-3" aria-current={e.etat === "en_cours" ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span
                className={`grid size-6 shrink-0 place-items-center rounded-full ${e.etat === "fait" ? "bg-ok text-white" : e.etat === "en_cours" ? "bg-accent text-on-accent" : "border-2 border-line bg-surface"}`}
                aria-hidden="true"
              >
                {e.etat === "fait" ? <Check size={14} strokeWidth={3} /> : e.etat === "en_cours" ? <span className="size-2 rounded-full bg-on-accent" /> : null}
              </span>
              {i < r.etapes.length - 1 ? <span className={`w-0.5 flex-1 ${e.etat === "fait" ? "bg-ok" : "bg-line"}`} aria-hidden="true" /> : null}
            </div>
            <div className="flex min-h-11 flex-col pb-3">
              <span className={`text-[15px] leading-tight ${e.etat === "a_venir" ? "font-semibold text-muted" : "font-extrabold"}`}>{e.libelle}</span>
              {e.detail ? <span className="text-[13px] text-muted">{e.detail}</span> : null}
            </div>
          </li>
        ))}
      </ol>
      <p className="rounded-xl bg-ground px-3 py-2 text-[14px] font-semibold" data-testid="prochaine-etape">
        {r.prochaine}
      </p>
      <MesNegoces besoin={besoin} session={session} />
    </section>
  );
}

function MesNegoces({ besoin, session }: { besoin: BesoinV1; session: SessionBesoinV1 }) {
  const negoces = useMemo(() => session.mesNegoces ?? [], [session.mesNegoces]);
  const [appeles, setAppeles] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const t = window.setTimeout(() => {
      const a: Record<string, boolean> = {};
      for (const n of negoces) if (lire(`ag-appele:${besoin.id}:${n.nom}`)) a[n.nom] = true;
      setAppeles(a);
    }, 0);
    return () => window.clearTimeout(t);
  }, [besoin.id, negoces]);
  if (!negoces.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[15px] font-extrabold">Tes négoces</h3>
      <ul className="flex flex-col gap-2">
        {negoces.map((n) => (
          <li key={n.nom} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <span className="min-w-0 text-[15px] font-extrabold break-words">{n.nom}</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[12.5px] font-bold ${n.etat === "offre" ? "bg-ok-bg text-ok" : n.etat === "non_parti" || n.horsDelai ? "bg-warn-bg text-ink" : "bg-ground text-muted"}`}>
                {n.horsDelai ? "hors délai" : n.libelle}
              </span>
            </div>
            {n.horsDelai ? <p className="text-[13.5px] font-semibold">{phraseNegoceHorsDelai(n.nom)}</p> : null}
            {n.etat === "non_parti" ? (
              <>
                <p className="text-[13.5px] font-semibold">{phraseNegoceNonParti(n.nom)}</p>
                <Link href="/fournisseurs" className="pressable inline-flex min-h-11 items-center self-start rounded-full bg-ground px-4 text-[14px] font-extrabold">
                  Corriger son adresse
                </Link>
              </>
            ) : null}
            {n.aRelancer ? (
              appeles[n.nom] ? (
                <p className="text-[13px] text-muted">Tu l&apos;as appelé.</p>
              ) : (
                <>
                  <p className="text-[13.5px] font-semibold">{phraseNegoceSilencieux(n.nom)}</p>
                  <div className="flex flex-wrap gap-2">
                    {n.telephone ? (
                      <a href={`sms:${n.telephone.replace(/\s/g, "")}?&body=${encodeURIComponent(smsNegoceGroupe)}`} className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-extrabold text-on-accent">
                        <Send size={15} aria-hidden="true" /> Envoyer le lien par SMS
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        ecrire(`ag-appele:${besoin.id}:${n.nom}`, new Date().toISOString());
                        setAppeles((a) => ({ ...a, [n.nom]: true }));
                      }}
                      className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ground px-4 text-[14px] font-extrabold"
                    >
                      <Phone size={15} aria-hidden="true" /> Je l&apos;ai appelé
                    </button>
                  </div>
                </>
              )
            ) : null}
          </li>
        ))}
      </ul>
      {session.statut === "ouverte" ? <p className="text-[12.5px] text-muted">Chaque négoce ne reçoit la demande qu&apos;une fois, même invité par plusieurs artisans.</p> : null}
    </div>
  );
}

/** Le minimum n'était pas atteint : le besoin est passé au groupé suivant. Jamais perdu en silence. */
export function PasAssez({ besoin, session }: { besoin: BesoinV1; session: SessionBesoinV1 }) {
  const cle = session.reporteDe ? `ag-reporte-vu:${besoin.id}:${session.reporteDe.id}` : "";
  const [vu, setVu] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setVu(Boolean(cle && lire(cle))), 0);
    return () => window.clearTimeout(t);
  }, [cle]);
  const router = useRouter();
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  if (!session.reporteDe || vu || session.statut !== "ouverte") return null;
  const envoyerSeul = async () => {
    if (besoin.projectId) return router.push(`/chantiers/${besoin.projectId}`);
    setEnvoi(true);
    setErreur(null);
    try {
      const q = besoin.quantite;
      // Des ardoises se comptent en pièces dans une liste : « 4 800 ardoises » n'y est pas une unité.
      const unite = q.reference.code === "piece" ? "pièces" : q.reference.pluriel;
      const liste = await api<{ projetId: string }>("/v1/quantitatifs", { method: "POST", body: { lignes: [{ libelle: besoin.nom, quantite: q.valeur, unite }] }, idempotencyKey: `seul-${besoin.id}-${session.reporteDe!.id}` });
      router.push(`/chantiers/${liste.projetId}`);
    } catch (e) {
      setErreur(messageErreur(e));
      setEnvoi(false);
    }
  };
  const garder = () => {
    ecrire(cle, "1");
    setVu(true);
  };
  // AUCUN NÉGOCE À CONSULTER (25 décembre 2026) : il y avait assez d'artisans, mais personne à qui envoyer la demande.
  const sansNegoce = session.reporteDe.motif === "sans_negoce";
  const titre = sansNegoce ? PHRASE_AUCUN_NEGOCE : PHRASE_PAS_ASSEZ;
  return (
    <section aria-label={titre} className="flex flex-col gap-2 rounded-[22px] border border-accent/45 bg-surface p-4 shadow-card">
      <p className="text-[16px] font-extrabold">{titre}</p>
      <p className="text-[14px] text-muted">
        {sansNegoce ? "Invite tes négoces plus bas." : `Il fallait ${session.minimum} artisans différents : pas de demande groupée. Tu peux envoyer ta part seule, comme une demande normale à tes négoces (sans la meilleure offre du groupe).`} Ton besoin n&apos;est pas perdu : il est gardé pour le groupé du {dateEtHeure(new Date(session.clotureLe))}.
      </p>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={garder} className="pressable min-h-12 rounded-full bg-accent px-4 text-[15px] font-extrabold text-on-accent">
          Garder pour le prochain groupé ({new Date(session.clotureLe).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" })})
        </button>
        {/* Un besoin ajouté sans chantier : sa ligne devient une liste, prête à envoyer (avant : une page vide). */}
        <button type="button" disabled={envoi} onClick={() => void envoyerSeul()} className="pressable min-h-12 rounded-full bg-ground px-4 text-[15px] font-extrabold disabled:opacity-60">
          {envoi ? "Un instant…" : "Envoyer ma part à mes négoces"}
        </button>
        {erreur ? <p role="alert" className="text-[14px] font-semibold text-danger">{erreur}</p> : null}
      </div>
    </section>
  );
}

const ICONES = [ShoppingCart, EyeOff, Send, PackageCheck];
const CLE_VU = "ag-comment-ca-marche-vu";

/** Les 4 étapes, une phrase chacune (le même texte partout : plein écran, ⓘ, aide). */
export function EtapesCommentCaMarche({ minimum, delaiJoursOuvres }: { minimum: number; delaiJoursOuvres: number }) {
  return (
    <ol className="flex flex-col gap-4">
      {etapesExplication({ minimum, delaiJoursOuvres }).map((e, i) => {
        const Icone = ICONES[i]!;
        return (
          <li key={e.titre} className="flex gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent" aria-hidden="true">
              <Icone size={22} />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-[16px] font-extrabold">
                {i + 1}. {e.titre}
              </span>
              <span className="text-[14.5px] leading-snug text-muted">{e.phrase}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Plein écran à la première ouverture de « Groupés » (« J'ai compris »), puis par le ⓘ. Recette du 25 décembre 2026 : Échap
 * ferme, le focus entre dans la fenêtre et Tab y reste, la page derrière est figée ; « J'ai compris » reste visible sans
 * défiler, même sur un petit iPhone (les étapes défilent au-dessus de lui).
 */
export function CommentCaMarche({ minimum, delaiJoursOuvres }: { minimum: number; delaiJoursOuvres: number }) {
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!lire(CLE_VU)) setOuvert(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const fermer = useCallback(() => {
    ecrire(CLE_VU, new Date().toISOString());
    setOuvert(false);
  }, []);
  const fenetre = useRef<HTMLDivElement>(null);
  usePiegeAFocus(fenetre, { actif: ouvert, onEchap: fermer });
  useEffect(() => (ouvert ? figerLaPage() : undefined), [ouvert]);
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} aria-label="Comment ça marche ?" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-ground">
        <Info size={20} aria-hidden="true" />
      </button>
      {ouvert ? (
        <div ref={fenetre} role="dialog" aria-modal="true" aria-label="Comment ça marche ?" className="fixed top-0 left-0 z-[80] flex h-[100dvh] w-full flex-col bg-ground px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col gap-4">
            <div className="flex shrink-0 items-center justify-between">
              <h2 className="text-[24px] font-extrabold tracking-[-0.01em]">Comment ça marche ?</h2>
              <button type="button" onClick={fermer} aria-label="Fermer" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-surface">
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <EtapesCommentCaMarche minimum={minimum} delaiJoursOuvres={delaiJoursOuvres} />
            </div>
            <button data-focus-initial type="button" onClick={fermer} className="pressable min-h-12 shrink-0 rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent">
              J&apos;ai compris
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
