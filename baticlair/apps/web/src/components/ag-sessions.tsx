"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import type { BesoinV1, SessionBesoinV1 } from "@/lib/ag-v1";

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
      setMsg({ ok: true, texte: choisis.size ? "C'est noté : ils seront consultés avec le groupe." : "Aucun négoce invité." });
    } catch (e) {
      setMsg({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }
  if (!b.session.peutInviter) {
    return b.session.invitations.length ? <p className="text-[15px] text-muted">Négoces consultés : {b.session.invitations.map((i) => i.nom).join(", ")}.</p> : <p className="text-[15px] text-muted">Le groupé est parti : les négoces sont déjà consultés.</p>;
  }
  const liste = carnet ? negocesAProposer(carnet, famille, invites) : null;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[15px] leading-relaxed">Ils sont consultés avec le groupe : tu reçois leur réponse, et le meilleur prix du groupe.</p>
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
          Enregistrer mes négoces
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
