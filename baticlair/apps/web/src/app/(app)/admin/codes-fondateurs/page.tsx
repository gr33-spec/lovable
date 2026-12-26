"use client";

import Link from "next/link";
import { Copy, Mail, MessageSquare, Plus, Share2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Button, Card, ErrorNotice, SectionTitle, Spinner } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { useResource } from "@/lib/use-resource";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

interface Code {
  id: string;
  code: string;
  mois: number;
  pourQui: string | null;
  creeLe: string;
  etat: "libre" | "reserve" | "utilise" | "desactive";
  compte: { id: string; nom: string } | null;
  utiliseLe: string | null;
  offertJusquau: string | null;
  lien: string;
  message: string;
}

const jour = (iso: string | null) => (iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(new Date(iso)) : "");

/**
 * CODES FONDATEURS (Greg, 10 décembre 2026 ; RÈGLE CHANGÉE : avant, « Codes promo » et le code commun FONDATEUR). Un code
 * par couvreur, utilisable une fois : « Créer un code » (durée, pense-bête), puis « Envoyer le code » (SMS, e-mail, partage,
 * copier) avec un message prêt et modifiable ; la liste dit l'état de chaque code et permet de désactiver un code libre.
 */
export default function AdminCodesFondateursPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/codes-fondateurs" />
      <PorteAdmin>
        <CodesFondateurs />
      </PorteAdmin>
    </div>
  );
}

function CodesFondateurs() {
  const charger = useCallback((signal: AbortSignal) => api<{ codes: Code[]; durees: number[]; dureeDefaut: number }>("/v1/admin/vue/codes-fondateurs", { signal }), []);
  const { data, error, reload } = useResource(charger);
  // UNE seule fenêtre qui passe de « Créer un code » à « Envoyer le code » : deux fenêtres l'une après l'autre se
  // refermaient mutuellement (la fermeture de la première rendait son étape d'historique, ce qui fermait la seconde).
  const [feuille, setFeuille] = useState<{ etape: "creer" } | { etape: "envoyer"; code: Code; message: string } | null>(null);
  const [desactive, setDesactive] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const fermer = useCallback(() => setFeuille(null), []);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      <Card className="flex flex-col gap-3 p-5">
        <p className="text-[16px] leading-relaxed">Chaque code ne sert qu&apos;une fois, pour un seul compte : des mois de Mobiiz Pro offerts, puis 19,90 € HT par mois, garanti tant que l&apos;abonnement reste actif.</p>
        <Button className="self-start" onClick={() => setFeuille({ etape: "creer" })}>
          <Plus size={18} aria-hidden="true" /> Créer un code
        </Button>
      </Card>
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <section aria-labelledby="t-codes" className="flex flex-col gap-3">
        <SectionTitle id="t-codes">Les codes</SectionTitle>
        {data.codes.length === 0 ? <p className="text-[16px] text-muted">Aucun code pour l&apos;instant. « Créer un code » en fait un, prêt à envoyer.</p> : null}
        <ul aria-label="Codes fondateurs" className="flex flex-col gap-2">
          {data.codes.map((c) => (
            <li key={c.id} data-code={c.code}>
              <Card className="flex flex-col gap-1.5 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-mono text-[18px] font-extrabold tracking-wide">{c.code}</span>
                  <span className="text-[14px] text-muted">
                    {c.mois} mois · créé le {jour(c.creeLe)}
                  </span>
                </div>
                {c.pourQui ? <p className="text-[15px]">Pour : {c.pourQui}</p> : null}
                <p className="text-[15px] font-semibold" data-testid="etat-code">
                  {c.etat === "utilise" ? (
                    <>
                      Utilisé par{" "}
                      {c.compte ? (
                        <Link href={`/admin/artisans/${c.compte.id}`} className="underline underline-offset-4">
                          {c.compte.nom}
                        </Link>
                      ) : (
                        "un compte"
                      )}{" "}
                      le {jour(c.utiliseLe)} · gratuit jusqu&apos;au {jour(c.offertJusquau)}
                    </>
                  ) : c.etat === "desactive" ? (
                    "Désactivé"
                  ) : c.etat === "reserve" ? (
                    <>Saisi par {c.compte?.nom ?? "un compte"}, paiement pas encore fait</>
                  ) : (
                    "Pas encore utilisé"
                  )}
                </p>
                {c.etat === "libre" || c.etat === "reserve" ? (
                  <div className="flex flex-wrap gap-x-4">
                    {c.etat === "libre" ? (
                      <button type="button" className="min-h-11 text-[15px] font-semibold text-accent-text underline underline-offset-4" onClick={() => setFeuille({ etape: "envoyer", code: c, message: c.message })}>
                        Envoyer le code
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={desactive === c.id}
                      className="min-h-11 text-[15px] font-semibold text-danger underline underline-offset-4"
                      onClick={async () => {
                        if (!window.confirm(`Désactiver ${c.code} ? Plus personne ne pourra s'en servir.`)) return;
                        setDesactive(c.id);
                        setErreur(null);
                        try {
                          await api(`/v1/admin/vue/codes-fondateurs/${c.id}/desactiver`, { method: "POST" });
                          reload();
                        } catch (e) {
                          setErreur(messageErreur(e));
                        } finally {
                          setDesactive(null);
                        }
                      }}
                    >
                      Désactiver
                    </button>
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      </section>
      {feuille ? (
        <Feuille titre={feuille.etape === "creer" ? "Créer un code" : "Envoyer le code"} onFermer={fermer}>
          {feuille.etape === "creer" ? (
            <CreerCode
              durees={data.durees}
              dureeDefaut={data.dureeDefaut}
              onCree={(r) => {
                setFeuille({ etape: "envoyer", ...r });
                reload();
              }}
            />
          ) : (
            <EnvoyerCode key={feuille.code.id} code={feuille.code} messageInitial={feuille.message} />
          )}
        </Feuille>
      ) : null}
    </>
  );
}

function Feuille({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: React.ReactNode }) {
  useFermerAuRetour(true, onFermer);
  useEffect(() => {
    const echap = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  return (
    <div role="dialog" aria-modal="true" aria-label={titre} className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 p-3 sm:items-center sm:p-6">
      <div className="relative flex max-h-[92dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-[24px] bg-surface p-5 text-ink shadow-card sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[21px] font-extrabold">{titre}</h2>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="pressable grid size-11 shrink-0 place-items-center rounded-full">
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CreerCode({ durees, dureeDefaut, onCree }: { durees: number[]; dureeDefaut: number; onCree: (r: { code: Code; message: string }) => void }) {
  const [mois, setMois] = useState(dureeDefaut);
  const [pourQui, setPourQui] = useState("");
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <>
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-[15px] font-bold">Mois de Pro offerts</legend>
        <div role="radiogroup" aria-label="Mois de Pro offerts" className="grid grid-cols-4 gap-2">
          {durees.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={mois === d} onClick={() => setMois(d)} className={`pressable min-h-13 rounded-2xl text-[17px] font-extrabold ${mois === d ? "bg-accent text-on-accent" : "border border-line"}`}>
              {d} mois
            </button>
          ))}
        </div>
      </fieldset>
      <label className="flex flex-col gap-1.5 text-[15px] font-bold">
        Pour qui ? (facultatif)
        <input value={pourQui} onChange={(e) => setPourQui(e.target.value)} maxLength={80} placeholder="Ex. : Yann, couvreur à Paimpol" className="min-h-12 rounded-xl border border-line bg-surface px-3 text-[16px] font-normal" />
        <span className="text-[13.5px] font-normal text-muted">Un pense-bête pour toi : l&apos;artisan ne le voit jamais.</span>
      </label>
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <Button
        pending={pending}
        onClick={async () => {
          setPending(true);
          setErreur(null);
          try {
            onCree(await api<{ code: Code; message: string }>("/v1/admin/vue/codes-fondateurs", { method: "POST", body: { mois, pourQui: pourQui.trim() || null } }));
          } catch (e) {
            setErreur(messageErreur(e));
            setPending(false);
          }
        }}
      >
        Créer le code
      </Button>
    </>
  );
}

/** « Envoyer le code » : le message prêt, modifiable, puis SMS, e-mail, partage du téléphone ou copier. */
function EnvoyerCode({ code, messageInitial }: { code: Code; messageInitial: string }) {
  const [message, setMessage] = useState(messageInitial);
  const [copie, setCopie] = useState(false);
  const partageOk = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const sms = `sms:?&body=${encodeURIComponent(message)}`;
  const mail = `mailto:?subject=${encodeURIComponent("Ton code pour Mobiiz")}&body=${encodeURIComponent(message)}`;
  return (
    <>
      <p className="font-mono text-[26px] font-extrabold tracking-wider" data-testid="code-cree">
        {code.code}
      </p>
      <label className="flex flex-col gap-1.5 text-[15px] font-bold">
        Ton message (tu peux le modifier)
        <textarea {...TEXTE_LIBRE} value={message} onChange={(e) => setMessage(e.target.value)} rows={6} className="rounded-xl border border-line bg-surface px-3 py-2 text-[16px] leading-relaxed font-normal" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <a href={sms} className="pressable flex min-h-13 items-center justify-center gap-2 rounded-full bg-accent px-4 text-[16px] font-extrabold text-on-accent">
          <MessageSquare size={18} aria-hidden="true" /> Envoyer par SMS
        </a>
        <a href={mail} className="pressable flex min-h-13 items-center justify-center gap-2 rounded-full border border-line px-4 text-[16px] font-extrabold">
          <Mail size={18} aria-hidden="true" /> Envoyer par e-mail
        </a>
        {partageOk ? (
          <button type="button" onClick={() => void navigator.share({ text: message }).catch(() => undefined)} className="pressable flex min-h-13 items-center justify-center gap-2 rounded-full border border-line px-4 text-[16px] font-extrabold">
            <Share2 size={18} aria-hidden="true" /> Partager
          </button>
        ) : null}
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard?.writeText(message).catch(() => undefined);
            setCopie(true);
            window.setTimeout(() => setCopie(false), 2000);
          }}
          className={`pressable flex min-h-13 items-center justify-center gap-2 rounded-full border border-line px-4 text-[16px] font-extrabold ${partageOk ? "" : "col-span-1"}`}
        >
          <Copy size={18} aria-hidden="true" /> {copie ? "Copié" : "Copier"}
        </button>
      </div>
    </>
  );
}
