"use client";

import { useCallback, useState } from "react";
import { EnteteAdmin } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { jour } from "@/components/admin-vue";
import { BackButton, Button, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface LigneDepartement {
  code: string;
  nom: string;
  couvreurs: number;
  attente: number;
  ouvert: boolean;
  seuilAtteint: boolean;
  alerteSeuilLe: string | null;
  changeLe: string | null;
}
interface Liste {
  seuil: number;
  departements: LigneDepartement[];
}

/**
 * LES ACHATS GROUPÉS PAR DÉPARTEMENT (Greg, 26 décembre 2026) : chaque département qui a des couvreurs, le nombre inscrits et
 * en attente, « Ouvrir les achats groupés » / « Fermer » (confirmés, au journal), et le seuil qui prévient Greg. Rien ne
 * s'ouvre tout seul. Jamais un nom d'entreprise : des comptes seulement.
 */
export default function AdminDepartementsGroupePage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/departements-groupe" />
      <PorteAdmin>
        <Departements />
      </PorteAdmin>
    </div>
  );
}

function Departements() {
  const charger = useCallback((signal: AbortSignal) => api<Liste>("/v1/admin/ag/departements", { signal }), []);
  const { data, error, reload, setData } = useResource(charger);
  const [aConfirmer, setAConfirmer] = useState<{ code: string; nom: string; ouvrir: boolean; attente: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [seuil, setSeuil] = useState<string | null>(null);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;

  async function changer() {
    if (!aConfirmer) return;
    setPending(true);
    setErreur(null);
    try {
      const r = await api<{ code: string; ouvert: boolean; prevenus: number }>(`/v1/admin/ag/departements/${aConfirmer.code}`, { method: "POST", body: { ouvert: aConfirmer.ouvrir } });
      setMessage(r.ouvert ? `Achats groupés ouverts : ${aConfirmer.nom}. ${r.prevenus} artisan${r.prevenus > 1 ? "s" : ""} prévenu${r.prevenus > 1 ? "s" : ""}.` : `Achats groupés fermés : ${aConfirmer.nom}. Les besoins déjà publiés restent.`);
      setAConfirmer(null);
      reload();
    } catch (x) {
      setErreur(messageErreur(x));
    } finally {
      setPending(false);
    }
  }

  async function reglerSeuil(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(seuil);
    setErreur(null);
    try {
      setData(await api<Liste>("/v1/admin/ag/departements/seuil", { method: "PUT", body: { seuil: n } }));
      setSeuil(null);
      setMessage(`Seuil d'alerte : ${n} couvreurs.`);
    } catch (x) {
      setErreur(messageErreur(x));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[64ch] text-[15px] leading-relaxed text-muted">
        Le groupé s&apos;ouvre département par département, à la main. Un département fermé qui atteint le seuil te prévient (ici et par e-mail), une fois ; il ne s&apos;ouvre jamais tout seul. Le quantitatif, les négoces, la messagerie et le site marchent partout.
      </p>
      {message ? (
        <p role="status" className="self-start rounded-2xl bg-ok-bg px-3 py-2 text-[15px] font-semibold text-ok">
          {message}
        </p>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-[15px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <form onSubmit={(e) => void reglerSeuil(e)} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-[14px] font-semibold">
          Seuil d&apos;alerte (couvreurs inscrits)
          <input
            type="number"
            min={2}
            max={500}
            inputMode="numeric"
            value={seuil ?? String(data.seuil)}
            onChange={(e) => setSeuil(e.target.value)}
            className="h-12 w-32 rounded-xl border border-line bg-surface px-3 text-[16px]"
          />
        </label>
        <Button type="submit" variant="secondary" disabled={seuil === null || Number(seuil) === data.seuil}>
          Enregistrer le seuil
        </Button>
      </form>
      <ul aria-label="Les départements" className="flex flex-col gap-2">
        {data.departements.map((d) => (
          <li key={d.code} data-departement={d.code}>
            <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-[16px] font-extrabold">
                  {d.nom} <span className="font-semibold text-muted">({d.code})</span>
                  {d.seuilAtteint ? <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[12px] font-bold text-black">Seuil atteint</span> : null}
                </p>
                <p className="text-[14px] text-muted">
                  <span className="tabular-nums">{d.couvreurs}</span> couvreur{d.couvreurs > 1 ? "s" : ""} inscrit{d.couvreurs > 1 ? "s" : ""} · <span className="tabular-nums">{d.attente}</span> en attente
                </p>
                <p className="text-[14px]">
                  {d.ouvert ? <span className="font-semibold text-ok">Ouvert</span> : <span className="text-muted">Fermé</span>}
                  {d.changeLe ? <span className="text-muted"> depuis le {jour(d.changeLe)}</span> : null}
                </p>
              </div>
              <Button variant={d.ouvert ? "secondary" : "primary"} onClick={() => setAConfirmer({ code: d.code, nom: d.nom, ouvrir: !d.ouvert, attente: d.attente })}>
                {d.ouvert ? "Fermer" : "Ouvrir les achats groupés"}
              </Button>
            </Card>
          </li>
        ))}
      </ul>
      {aConfirmer ? (
        <Card role="dialog" aria-modal="false" aria-labelledby="t-confirmer-dep" className="flex flex-col gap-3 p-4">
          <h2 id="t-confirmer-dep" className="text-[18px] font-extrabold">
            {aConfirmer.ouvrir ? `Ouvrir les achats groupés : ${aConfirmer.nom} ?` : `Fermer les achats groupés : ${aConfirmer.nom} ?`}
          </h2>
          <p className="text-[15px] leading-relaxed">
            {aConfirmer.ouvrir
              ? `Les artisans de ce département pourront ajouter leurs articles aux sessions. ${aConfirmer.attente} artisan${aConfirmer.attente > 1 ? "s" : ""} en attente ${aConfirmer.attente > 1 ? "seront prévenus" : "sera prévenu"} (cloche et e-mail).`
              : "Plus aucune nouvelle demande groupée dans ce département. Les besoins déjà publiés restent."}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void changer()} pending={pending}>
              {aConfirmer.ouvrir ? "Ouvrir" : "Fermer"}
            </Button>
            <Button variant="secondary" onClick={() => setAConfirmer(null)}>
              Annuler
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
