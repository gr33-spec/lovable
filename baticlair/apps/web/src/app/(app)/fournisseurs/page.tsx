"use client";

import { LIBELLES_SPECIALITES, type Specialite } from "../../../../../../packages/domain/src/groupe/specialites";
import { AideBouton } from "@/components/aide";
import { Mail, Pencil, Phone, Plus, Truck } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { MesNegocesCard, useGroupeOuvert } from "@/components/mes-negoces";
import { SupplierForm } from "@/components/supplier-form";
import { Badge, Button, Card, EmptyState, ErrorNotice, PageTitle, Skeleton } from "@/components/ui";
import { api, ApiError, type Supplier } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

/** Carnet de fournisseurs : une fiche par société, l'e-mail sert aux demandes de prix. */
export default function FournisseursPage() {
  return (
    <Suspense>
      <Suppliers />
    </Suspense>
  );
}

function Suppliers() {
  // Lien direct possible vers le formulaire : /fournisseurs?nouveau.
  const wantsNew = useSearchParams().has("nouveau");
  const fetchSuppliers = useCallback((signal: AbortSignal) => api<{ items: Supplier[] }>("/v1/suppliers?archived=include", { signal }), []);
  const { data, setData, error, reload } = useResource(fetchSuppliers);
  const [creating, setCreating] = useState(wantsNew);
  const [seenWantsNew, setSeenWantsNew] = useState(wantsNew);
  if (wantsNew !== seenWantsNew) {
    setSeenWantsNew(wantsNew);
    if (wantsNew) setCreating(true);
  }
  const [editingId, setEditingId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // BatiClair Groupé, étape 3 : « Mes négoces », seulement quand le groupé existe pour l'entreprise (drapeau, SIRET vérifié).
  const groupeOuvert = useGroupeOuvert();

  if (error && !data) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Skeleton lines={3} label="Chargement de tes négoces…" />;

  const items = data.items;
  const saved = (s: Supplier) => {
    const exists = items.some((x) => x.id === s.id);
    const next = exists ? items.map((x) => (x.id === s.id ? s : x)) : [...items, s];
    setData({ items: next.sort((a, b) => a.name.localeCompare(b.name, "fr")) });
  };
  const needle = normalize(q);
  const shown = items
    .filter((s) => !needle || normalize([s.name, s.contactName, s.email, s.notes].join(" ")).includes(needle))
    .sort((a, b) => Number(a.archived) - Number(b.archived));

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        {/* Audit UX (1er novembre 2026, Greg : « Mes négoces » partout) : la page et ses boutons disent « négoce » ;
            les routes et les données (`/fournisseurs`, `suppliers`) ne changent pas. */}
        <PageTitle>Mes négoces</PageTitle>
        <AideBouton sujet="negoces" />
      </div>

      {creating ? (
        // Échap ferme le formulaire, comme « Annuler » (recette « nouvel artisan », 25 décembre 2026).
        <Card className="flex flex-col gap-3 p-4" onKeyDown={(e) => e.key === "Escape" && setCreating(false)}>
          <h2 className="text-[20px] font-extrabold tracking-[-0.02em]">Nouveau négoce</h2>
          <SupplierForm
            submitLabel="Ajouter"
            others={items}
            onDone={(s) => {
              if (s) saved(s);
              setCreating(false);
            }}
          />
        </Card>
      ) : (
        <Button onClick={() => setCreating(true)} className="lg:w-auto lg:self-start lg:px-6">
          <Plus size={20} aria-hidden="true" />
          Nouveau négoce
        </Button>
      )}

      {items.length === 0 && !creating ? (
        <EmptyState icon={<Truck size={40} />} title="Aucun négoce">
          <p className="max-w-xs text-[15px] text-muted">
            Ajoute tes négoces habituels avec leur e-mail : tu les choisiras ensuite depuis une liste pour leur demander leurs
            prix.
          </p>
        </EmptyState>
      ) : null}

      {items.length > 5 ? (
        <input
          type="search"
          aria-label="Chercher un négoce"
          placeholder="Chercher un négoce"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-13 rounded-2xl border border-line bg-surface px-4 text-[16px] outline-none placeholder:text-muted focus-visible:border-accent"
        />
      ) : null}

      {/* Ordinateur (Greg, 31 octobre 2026, soir) : les négoces en grille, deux ou trois par ligne. */}
      <ul className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 2xl:grid-cols-3">
        {shown.map((s) => (
          <li key={s.id}>
            {editingId === s.id ? (
              <Card className="flex flex-col gap-3 p-4" onKeyDown={(e) => e.key === "Escape" && setEditingId(null)}>
                <SupplierForm
                  supplier={s}
                  others={items}
                  onDone={(updated) => {
                    if (updated) saved(updated);
                    setEditingId(null);
                  }}
                />
                <ArchiveButton supplier={s} onChange={saved} />
                <DeleteButton
                  supplier={s}
                  onDeleted={() => {
                    setData({ items: items.filter((x) => x.id !== s.id) });
                    setEditingId(null);
                  }}
                />
              </Card>
            ) : (
              <SupplierCard supplier={s} onEdit={() => setEditingId(s.id)} />
            )}
          </li>
        ))}
      </ul>
      {/* Les négoces des ACHATS GROUPÉS (carnet distinct, `/v1/groupe/negoces` : favori, familles, numéro de compte) : après
          le carnet des demandes de prix, sous leur propre titre ; rien n'est fusionné (achats individuels et groupés restent
          indépendants). */}
      {groupeOuvert ? <MesNegocesCard /> : null}
    </>
  );
}

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

function SupplierCard({ supplier: s, onEdit }: { supplier: Supplier; onEdit: () => void }) {
  return (
    <Card className={`flex flex-col gap-1.5 p-4 ${s.archived ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-[17px] font-extrabold">{s.name}</span>
          {s.contactName ? <span className="text-sm text-muted">{s.contactName}</span> : null}
        </div>
        {s.archived ? <Badge>Archivé</Badge> : null}
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Modifier ${s.name}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ground"
        >
          <Pencil size={18} aria-hidden="true" />
        </button>
      </div>
      {/* Greg, 1er novembre 2026 : les spécialités déclarées, ou « à préciser » (corrigeables par « Modifier »). */}
      <span aria-label={`Spécialités de ${s.name}`} className="flex flex-wrap gap-1.5 text-[13px] font-semibold">
        {s.specialites?.length ? (
          s.specialites.map((sp) => (
            <span key={sp} className="rounded-full bg-ground px-2.5 py-1">
              {LIBELLES_SPECIALITES[sp as Specialite] ?? sp}
            </span>
          ))
        ) : (
          <span className="rounded-full bg-warn-bg px-2.5 py-1 text-warn">Spécialités à préciser</span>
        )}
      </span>
      <a href={`mailto:${s.email}`} className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold text-accent-text">
        <Mail size={16} aria-hidden="true" />
        {s.email}
      </a>
      {s.phone ? (
        <a href={`tel:${s.phone.replace(/\s+/g, "")}`} className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold text-accent-text">
          <Phone size={16} aria-hidden="true" />
          {s.phone}
        </a>
      ) : null}
      {s.notes ? <p className="text-sm text-muted">{s.notes}</p> : null}
    </Card>
  );
}

function ArchiveButton({ supplier, onChange }: { supplier: Supplier; onChange: (s: Supplier) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function toggle() {
    setPending(true);
    setError(null);
    try {
      onChange(await api<Supplier>(`/v1/suppliers/${supplier.id}`, { method: "PATCH", body: { archived: !supplier.archived } }));
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {error ? <ErrorNotice error={error} /> : null}
      <Button variant="ghost" pending={pending} onClick={() => void toggle()}>
        {supplier.archived ? "Réactiver ce négoce" : "Archiver (ne plus le proposer)"}
      </Button>
    </>
  );
}

/** Suppression d'une fiche jamais utilisée (erreur de saisie) ; sinon, archiver. */
function DeleteButton({ supplier, onDeleted }: { supplier: Supplier; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function remove() {
    setPending(true);
    setError(null);
    try {
      await api<null>(`/v1/suppliers/${supplier.id}`, { method: "DELETE" });
      onDeleted();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setPending(false);
    }
  }

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center self-center text-sm font-bold text-muted">
        Supprimer ce négoce
      </button>
    );
  }
  return (
    <div role="group" aria-label="Confirmer la suppression du négoce" className="flex flex-col gap-2 rounded-2xl bg-ground p-3">
      {error ? <ErrorNotice error={error} /> : <p className="text-sm font-semibold">Supprimer {supplier.name} ? C&apos;est définitif.</p>}
      <div className="flex gap-2">
        {!error ? (
          <button
            type="button"
            onClick={() => void remove()}
            disabled={pending}
            className="inline-flex min-h-11 items-center rounded-xl bg-danger px-4 text-sm font-extrabold text-white disabled:opacity-60"
          >
            Oui, supprimer
          </button>
        ) : null}
        <button type="button" onClick={() => setConfirming(false)} className="inline-flex min-h-11 items-center px-4 text-sm font-bold">
          {error ? "Fermer" : "Annuler"}
        </button>
      </div>
    </div>
  );
}
