"use client";

import { useCallback, useState } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Button, Card, ErrorNotice, Field, Spinner } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface MisDeCote {
  id: string;
  adresse: string;
  de: string;
  recuLe: string;
  /** L'adresse Mobiiz la plus proche de celle qui a été tapée (deux lettres près), si une seule convient. */
  probable: { adresse: string; entreprise: string } | null;
}

/**
 * Un e-mail reçu sur une adresse Mobiiz que personne n'a (Greg, 30 octobre 2026) n'est jamais perdu. RÈGLE CHANGÉE (Greg,
 * 24 décembre 2026) : avant, l'admin lisait son objet et, avec un motif, son contenu → il ne voit que l'expéditeur,
 * l'adresse visée et la date, et l'envoie à l'artisan probable SANS L'OUVRIR (au journal). Le négoce est prévenu que
 * l'adresse est inconnue ; l'e-mail est effacé 30 jours après son arrivée.
 */
export default function AdminEmailsPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin/pilotage" />
      <EnteteAdmin href="/admin/emails" />
      <PorteAdmin>
        <Liste />
        <Bloques />
      </PorteAdmin>
    </div>
  );
}

function Liste() {
  const charger = useCallback((signal: AbortSignal) => api<{ items: MisDeCote[] }>("/v1/admin/emails-mis-de-cote", { signal }), []);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  if (data.items.length === 0) return <Card className="p-5 text-[16px]">Aucun e-mail en attente : chaque e-mail reçu a trouvé son compte.</Card>;
  return (
    <ul className="flex flex-col gap-3" aria-label="E-mails mis de côté">
      {data.items.map((m) => (
        <li key={m.id}>
          <Ligne m={m} onFait={reload} />
        </li>
      ))}
    </ul>
  );
}

function Ligne({ m, onFait }: { m: MisDeCote; onFait: () => void }) {
  const [adresse, setAdresse] = useState("");
  const [autre, setAutre] = useState(!m.probable);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  async function rattacher(vers: string, nom: string) {
    if (!window.confirm(`Envoyer cet e-mail à ${nom} ? Tu ne l'ouvres pas : l'artisan le reçoit dans sa messagerie.`)) return;
    setErreur(null);
    setEnvoi(true);
    try {
      await api(`/v1/admin/emails-mis-de-cote/${m.id}/rattacher`, { method: "POST", body: { adresse: vers } });
      onFait();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }
  return (
    <Card className="flex flex-col gap-2 p-4">
      <p className="text-[14px] text-muted">
        À <strong className="text-ink">{m.adresse}</strong> · de {m.de} · {new Date(m.recuLe).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}
      </p>
      <p className="text-[13px] text-muted">Le contenu ne s&apos;ouvre pas. Le négoce a été prévenu que l&apos;adresse est inconnue.</p>
      {m.probable ? (
        <Button onClick={() => void rattacher(m.probable!.adresse, m.probable!.entreprise)} disabled={envoi}>
          {`Envoyer à ${m.probable.entreprise} (${m.probable.adresse})`}
        </Button>
      ) : (
        <p className="text-[14px]">Aucune adresse Mobiiz ne ressemble à celle-ci.</p>
      )}
      {autre ? (
        <>
          <Field id={`rattacher-${m.id}`} label="Envoyer à l'adresse Mobiiz" placeholder="bati-invest" value={adresse} onChange={(e) => setAdresse(e.target.value)} />
          <Button variant="secondary" onClick={() => void rattacher(adresse.trim(), adresse.trim())} disabled={envoi || adresse.trim().length < 3}>
            Envoyer à cette adresse
          </Button>
        </>
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setAutre(true)}>
          Une autre adresse
        </Button>
      )}
      {erreur ? (
        <p role="alert" className="text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
    </Card>
  );
}

interface Bloque {
  id: string;
  adresse: string;
  de: string;
  objet: string;
  raisons: string[];
  piecesBloquees: string[];
  spf: string | null;
  dkim: string | null;
  dmarc: string | null;
  recuLe: string;
}

/**
 * LES E-MAILS BLOQUÉS (Greg, 22 novembre 2026 : « rien n'est supprimé en silence ») : chaque message jugé suspect sur
 * contact@ ou une adresse Mobiiz, avec sa raison et le verdict SPF, DKIM, DMARC du serveur de réception.
 */
function Bloques() {
  const charger = useCallback((signal: AbortSignal) => api<{ items: Bloque[] }>("/v1/admin/emails-mis-de-cote/bloques", { signal }), []);
  const { data, error, reload } = useResource(charger);
  return (
    <section aria-label="E-mails bloqués" className="mt-6 flex flex-col gap-3">
      <h2 className="text-[20px] font-extrabold">E-mails bloqués</h2>
      <p className="text-[14px] text-muted">Messages suspects reçus sur contact@ ou une adresse Mobiiz : jamais renvoyés, jamais rangés dans une demande.</p>
      {error ? (
        <ErrorNotice error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <Card className="p-5 text-[16px]">Aucun e-mail bloqué.</Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((m) => (
            <li key={m.id}>
              <Card className="flex flex-col gap-1.5 p-4">
                <p className="text-[14px] text-muted">
                  À <strong className="text-ink">{m.adresse}</strong> · de {m.de} · {new Date(m.recuLe).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}
                </p>
                <p className="text-[16px] font-bold">{m.objet || "Sans objet"}</p>
                <ul className="list-disc pl-5 text-[14px] text-danger">
                  {m.raisons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                {/* Les contrôles d'expéditeur, en mots simples (le détail technique reste replié pour qui veut le lire). */}
                <details className="text-[13px] text-muted">
                  <summary className="cursor-pointer">Contrôles de l&apos;expéditeur : {[m.spf, m.dkim, m.dmarc].every((v) => v === "pass") ? "tous réussis" : "au moins un n'est pas réussi"}</summary>
                  SPF : {m.spf ?? "inconnu"} · DKIM : {m.dkim ?? "inconnu"} · DMARC : {m.dmarc ?? "inconnu"}
                </details>
                <LireAvecMotif chemin={`/v1/admin/emails-mis-de-cote/bloques/${m.id}/lire`} id={m.id} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Les motifs proposés ; « Autre » se précise en quelques mots. */
const MOTIFS = ["Signalement d'un artisan", "Vérifier un e-mail bloqué"] as const;

/**
 * LIRE LE CONTENU, AVEC UN MOTIF (Greg, 19 décembre 2026, paquet 2 de l'audit). RÈGLE CHANGÉE : avant, le texte de chaque
 * e-mail mis de côté s'affichait dans la liste → par défaut, seulement l'expéditeur, l'objet et la date ; « Lire le
 * contenu » demande pourquoi, et le serveur note l'ouverture au journal de l'admin (qui, quand, pourquoi).
 */
function LireAvecMotif({ chemin, id }: { chemin: string; id: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [motif, setMotif] = useState<string | null>(null);
  const [autre, setAutre] = useState("");
  const [lu, setLu] = useState<{ texte: string | null; pieces: string[]; relu?: boolean } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const motifFinal = motif === "Autre" ? autre.trim() : motif;
  async function lire() {
    if (!motifFinal || motifFinal.length < 3) return;
    setErreur(null);
    setEnvoi(true);
    try {
      setLu(await api<{ texte: string | null; pieces: string[]; relu?: boolean }>(chemin, { method: "POST", body: { motif: motifFinal } }));
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }
  if (lu) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-line p-3" data-testid={`contenu-${id}`}>
        <p className="text-[13px] text-muted">{`Ouvert pour : ${motifFinal}. Cette ouverture est notée au journal.`}</p>
        {lu.texte ? <p className="text-[14px] whitespace-pre-wrap">{lu.texte}</p> : <p className="text-[14px] text-muted">{lu.relu === false ? "Le contenu n'a pas pu être relu." : "Aucun texte."}</p>}
        {lu.pieces.length ? <p className="text-[13px] text-muted">Pièces jointes : {lu.pieces.join(", ")}</p> : null}
      </div>
    );
  }
  if (!ouvert) {
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOuvert(true)}>
        Lire le contenu
      </Button>
    );
  }
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <legend className="px-1 text-[15px] font-bold">Pourquoi ouvres-tu cet e-mail ?</legend>
      <div className="flex flex-wrap gap-2">
        {[...MOTIFS, "Autre"].map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={motif === x}
            onClick={() => setMotif(x)}
            className={`min-h-11 rounded-full border px-4 text-[14px] font-semibold ${motif === x ? "border-ink bg-ink text-ground" : "border-line"}`}
          >
            {x === "Autre" ? "Autre (je précise)" : x}
          </button>
        ))}
      </div>
      {motif === "Autre" ? <Field id={`motif-${id}`} label="Le motif" value={autre} onChange={(e) => setAutre(e.target.value)} maxLength={160} /> : null}
      <p className="text-[13px] text-muted">Ce que tu ouvres est noté : qui, quand, pourquoi.</p>
      {erreur ? (
        <p role="alert" className="text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button onClick={() => void lire()} disabled={envoi || !motifFinal || motifFinal.length < 3}>
          Lire le contenu
        </Button>
        <Button variant="secondary" onClick={() => setOuvert(false)}>
          Annuler
        </Button>
      </div>
    </fieldset>
  );
}
