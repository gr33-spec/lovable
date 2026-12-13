"use client";

import { ChevronDown, Plus, Send } from "lucide-react";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { api, ApiError, messageErreur, newActionKey, type PriceRequest, type Supplier } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { NEGOCES_PAR_DEMANDE } from "../../../../packages/domain/src/groupe/offre-artisan";

/**
 * §48.5 « ENVOYER UNE SÉLECTION À UN AUTRE FOURNISSEUR » (usage occasionnel : devis multi-lots ou multi-métiers). Rien ne
 * change à l'écran tant que l'artisan ne touche pas le petit bouton ; les lignes déjà envoyées à part restent dans la
 * liste, en gris « Envoyé · fournisseur ». L'envoi normal, lui, part toujours d'un coup au fournisseur habituel.
 */
export interface SelectionSend {
  /** Clé de l'article (« quote:<clé> » pour une ligne à faire chiffrer) → fournisseur(s) qui l'ont reçue à part. */
  sent: ReadonlyMap<string, string>;
  send: (articles: string[], supplierIds: string[]) => Promise<void>;
  /**
   * Retour du fondateur (2026-10-10) : « un devis peut contenir des matériaux qui se trouvent chez plusieurs fournisseurs ».
   * La commande répartie : chaque fournisseur qui a reçu une part, et combien de lignes.
   */
  parts: readonly { supplierId: string; name: string; lines: number }[];
  /** Les négoces de la dernière demande envoyée : ceux qui reçoivent ce qui est complété après l'envoi (Greg, 13 décembre 2026). */
  derniers: readonly string[];
}

export function useSelectionSend(projectId: string, onSent?: () => void): SelectionSend {
  const fetchRequests = useCallback((signal: AbortSignal) => api<{ items: PriceRequest[] }>(`/v1/projects/${encodeURIComponent(projectId)}/price-requests`, { signal }), [projectId]);
  const requests = useResource(fetchRequests);
  const fetchSettings = useCallback((signal: AbortSignal) => api<{ deliversEmail: boolean }>("/v1/price-requests/settings", { signal }), []);
  const deliversEmail = useResource(fetchSettings).data?.deliversEmail ?? false;
  const sent = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of requests.data?.items ?? []) {
      const names = r.recipients.map((x) => x.supplier.name).join(", ");
      for (const key of r.articles ?? []) map.set(key, map.has(key) ? `${map.get(key)}, ${names}` : names);
    }
    return map;
  }, [requests.data]);
  const parts = useMemo(() => {
    const bySupplier = new Map<string, { supplierId: string; name: string; keys: Set<string> }>();
    for (const r of requests.data?.items ?? []) {
      if (!r.articles?.length) continue;
      for (const x of r.recipients) {
        const part = bySupplier.get(x.supplier.id) ?? { supplierId: x.supplier.id, name: x.supplier.name, keys: new Set<string>() };
        for (const key of r.articles) part.keys.add(key);
        bySupplier.set(x.supplier.id, part);
      }
    }
    return [...bySupplier.values()].map((p) => ({ supplierId: p.supplierId, name: p.name, lines: p.keys.size }));
  }, [requests.data]);
  const send = async (articles: string[], supplierIds: string[]) => {
    let request = await api<PriceRequest>(`/v1/projects/${encodeURIComponent(projectId)}/price-requests`, {
      method: "POST",
      body: { supplierIds, articles },
      idempotencyKey: newActionKey(),
    });
    // Le serveur envoie les mails : la sélection part tout de suite ; sinon elle attend dans « Fournisseurs », à envoyer.
    if (deliversEmail) for (const r of request.recipients) request = await api<PriceRequest>(`/v1/price-request-recipients/${r.id}/send`, { method: "POST" });
    requests.reload();
    onSent?.();
  };
  const derniers = useMemo(() => {
    const envoyees = (requests.data?.items ?? []).filter((r) => r.recipients.length > 0);
    const derniere = [...envoyees].sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))[0];
    return derniere ? derniere.recipients.map((x) => x.supplier.id) : [];
  }, [requests.data]);
  return { sent, send, parts, derniers };
}

/**
 * La barre du bas en mode sélection : combien de lignes, à quels fournisseurs, « Envoyer », « Annuler ». Retour du fondateur
 * (2026-10-10) : « les fournisseurs cochés par défaut, avec possibilité d'en ajouter un de plus facilement ».
 */
export function SelectionBar({
  count,
  onSend,
  onCancel,
  alreadyServed = [],
}: {
  count: number;
  onSend: (supplierIds: string[]) => Promise<void>;
  onCancel: () => void;
  /** Les fournisseurs qui ont déjà reçu une part : la suite va « à un autre fournisseur », ils partent décochés. */
  alreadyServed?: readonly string[];
}) {
  const id = useId();
  const fetchSuppliers = useCallback((signal: AbortSignal) => api<{ items: Supplier[] }>("/v1/suppliers", { signal }), []);
  const supplierList = useResource(fetchSuppliers);
  // Test réel de Greg (5 décembre 2026) : une ligne par négoce (deux fiches au même nom n'en font qu'une).
  const suppliers = useMemo(() => {
    const vus = new Set<string>();
    return (supplierList.data?.items ?? null)?.filter((s) => {
      const cle = s.name.trim().toLowerCase();
      if (vus.has(cle)) return false;
      vus.add(cle);
      return true;
    }) ?? null;
  }, [supplierList.data]);
  // Cochés d'office : les premiers négoces du carnet, 5 au plus (la règle de toute demande), sauf ceux qui ont déjà leur
  // part. Avant : tout le carnet, et le serveur refusait au-delà de 5 (« Un champ n'est pas correctement rempli »).
  const [choisis, setChoisis] = useState<Set<string> | null>(null);
  const parDefaut = useMemo(() => new Set((suppliers ?? []).filter((s) => !alreadyServed.includes(s.id)).slice(0, NEGOCES_PAR_DEMANDE).map((s) => s.id)), [suppliers, alreadyServed]);
  const picked = choisis ?? parDefaut;
  const toggle = (supplierId: string, on: boolean) =>
    setChoisis((prev) => {
      const next = new Set(prev ?? parDefaut);
      if (on && next.size < NEGOCES_PAR_DEMANDE) next.add(supplierId);
      else if (!on) next.delete(supplierId);
      return next;
    });
  // Le panneau reste petit : la liste se coche et se décoche au-dessus ; les négoces se déplient d'un toucher.
  const [ouvert, setOuvert] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", email: "" });
  const addKey = useRef(newActionKey());
  const add = async () => {
    setPending(true);
    setError(null);
    try {
      const created = await api<Supplier>("/v1/suppliers", { method: "POST", body: { name: draft.name.trim(), email: draft.email.trim() }, idempotencyKey: addKey.current });
      addKey.current = newActionKey();
      supplierList.reload();
      toggle(created.id, true);
      setAdding(false);
      setDraft({ name: "", email: "" });
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  };
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  return (
    <section aria-label="Envoyer la sélection" className="flex flex-col gap-2 rounded-xl bg-surface p-3 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[14px] font-extrabold">
          {count === 0 ? "Coche les lignes à envoyer" : `${count} ligne${count > 1 ? "s" : ""} cochée${count > 1 ? "s" : ""}`}
        </p>
        {suppliers && suppliers.length > 0 && !adding ? (
          <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-ground px-3 text-[14px] font-bold">
            {`${picked.size} négoce${picked.size > 1 ? "s" : ""}`}
            <ChevronDown size={16} aria-hidden="true" className={ouvert ? "rotate-180" : ""} />
          </button>
        ) : null}
      </div>
      {adding || (suppliers && suppliers.length === 0) ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label htmlFor={`${id}-nom`} className="sr-only">
            Nom du fournisseur
          </label>
          <input id={`${id}-nom`} autoFocus required maxLength={120} placeholder="Nom du fournisseur" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="min-h-12 rounded-2xl bg-ground px-3 text-[15px] font-bold text-ink" />
          <label htmlFor={`${id}-mail`} className="sr-only">
            E-mail du fournisseur
          </label>
          <input id={`${id}-mail`} required type="email" inputMode="email" maxLength={200} placeholder="E-mail du fournisseur" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} className="min-h-12 rounded-2xl bg-ground px-3 text-[15px] font-bold text-ink" />
          <div className="flex gap-2">
            {suppliers && suppliers.length > 0 ? (
              <Button className="grow" variant="secondary" disabled={pending} onClick={() => setAdding(false)}>
                Retour
              </Button>
            ) : null}
            <Button type="submit" className="grow" variant="secondary" pending={pending} disabled={!draft.name.trim() || !draft.email.trim()}>
              Ajouter
            </Button>
          </div>
        </form>
      ) : !ouvert && (suppliers === null || suppliers.length > 0) ? null : (
        // Aucun négoce au carnet (un compte neuf) : « Ajouter un fournisseur » se voit tout de suite. Avant : rien à toucher,
        // « Envoyer » restait gris (recette des 3 profils, 13 décembre 2026).
        <>
          <p className="text-[13px] text-muted">{`Jusqu'à ${NEGOCES_PAR_DEMANDE} négoces par demande.`}</p>
          <ul aria-label="Fournisseurs" className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
            {(suppliers ?? []).map((s) => (
              <li key={s.id}>
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl bg-ground px-3">
                  <input type="checkbox" aria-label={`Fournisseur : ${s.name}`} checked={picked.has(s.id)} disabled={!picked.has(s.id) && picked.size >= NEGOCES_PAR_DEMANDE} onChange={(e) => toggle(s.id, e.target.checked)} className="size-5 shrink-0 accent-accent" />
                  <span className="min-w-0 truncate text-[15px] font-bold">{s.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent/40 text-[15px] font-bold text-accent-text">
            <Plus size={18} aria-hidden="true" />
            Ajouter un fournisseur
          </button>
        </>
      )}
      {/* La vraie phrase du refus (« Jusqu'à 5 négoces par demande. »), jamais seulement « Un champ n'est pas correctement rempli ». */}
      {error ? (
        <p role="alert" className="rounded-xl bg-danger-bg p-3 text-[14px] font-semibold text-danger">
          {messageErreur(error)}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button className="grow" variant="secondary" onClick={onCancel} disabled={pending}>
          Annuler
        </Button>
        <Button
          className="grow"
          pending={pending}
          disabled={count === 0 || picked.size === 0}
          onClick={async () => {
            setPending(true);
            setError(null);
            try {
              await onSend([...picked]);
            } catch (e) {
              setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
            } finally {
              setPending(false);
            }
          }}
        >
          <Send size={18} aria-hidden="true" />
          Envoyer
        </Button>
      </div>
    </section>
  );
}
