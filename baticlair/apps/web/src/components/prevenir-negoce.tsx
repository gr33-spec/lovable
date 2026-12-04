"use client";

import { MessageSquare, Phone, X } from "lucide-react";
import { useCallback, useState } from "react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { prixFr, type APrevenir, type PrixDuSecteur } from "@/lib/prevenir-negoce";
import { useResource } from "@/lib/use-resource";

const LIEN_SECONDAIRE = "pressable inline-flex min-h-13 items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-[16px] font-semibold text-ink active:bg-ground";

/**
 * « PRÉVIENS TON NÉGOCE » : après le premier envoi à un négoce qui n'a jamais répondu sur Mobiiz : l'appeler, lui
 * envoyer un SMS déjà écrit, ou « Je l'ai déjà prévenu » (l'écran ne revient plus pour lui).
 */
export function PrevenirNegoce({ demandeId, onFini }: { demandeId: string; onFini: () => void }) {
  const fetcher = useCallback((signal: AbortSignal) => api<APrevenir>(`/v1/demandes-perso/${demandeId}/prevenir`, { signal }), [demandeId]);
  const { data } = useResource(fetcher);
  const [faits, setFaits] = useState<string[]>([]);
  if (!data) return null;
  const restants = data.negoces.filter((n) => !faits.includes(n.supplierId));
  if (restants.length === 0) {
    return (
      <p role="status" className="rounded-xl bg-ok-bg p-4 text-[15px] font-semibold text-ok">
        Ta demande est partie. Les prix arrivent ici.{" "}
        <button type="button" onClick={onFini} className="underline">
          OK
        </button>
      </p>
    );
  }
  async function prevenu(id: string) {
    await api(`/v1/suppliers/${id}/prevenu`, { method: "POST" }).catch(() => undefined);
    setFaits((f) => [...f, id]);
  }
  return (
    <Card className="flex flex-col gap-4 p-4" aria-label="Préviens ton négoce">
      <div className="flex items-start justify-between gap-3">
        <SectionTitle>Préviens ton négoce</SectionTitle>
        <button type="button" onClick={onFini} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full text-muted">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <p className="text-[15px] leading-relaxed">{data.titre}</p>
      {restants.map((n) => (
        <div key={n.supplierId} className="flex flex-col gap-2 rounded-xl bg-ground p-3">
          <span className="text-[16px] font-extrabold">{n.nom}</span>
          <div className="grid grid-cols-2 gap-2">
            {n.tel ? (
              <a href={n.tel} className={LIEN_SECONDAIRE}>
                <Phone size={18} aria-hidden="true" /> L&apos;appeler
              </a>
            ) : null}
            <a href={n.sms} className={`${LIEN_SECONDAIRE} ${n.tel ? "" : "col-span-2"}`}>
              <MessageSquare size={18} aria-hidden="true" /> SMS
            </a>
          </div>
          <Button onClick={() => void prevenu(n.supplierId)}>Je l&apos;ai déjà prévenu</Button>
        </div>
      ))}
      <p className="text-[13px] text-muted">Le SMS : « {data.sms} »</p>
    </Card>
  );
}

/** « Prix observés dans ton secteur » (Mes prix) : moyennes arrondies des 3 derniers mois, sans aucun nom. */
export function PrixObservesSecteur() {
  const fetcher = useCallback((signal: AbortSignal) => api<PrixDuSecteur>("/v1/mes-prix/secteur", { signal }), []);
  const { data } = useResource(fetcher);
  if (!data || data.articles.length === 0) return null;
  return (
    <section aria-label="Prix observés dans ton secteur" className="flex flex-col gap-3">
      <SectionTitle>Prix observés dans ton secteur</SectionTitle>
      <p className="text-[14px] text-muted">Moyennes des 3 derniers mois{data.departement ? ` dans le ${data.departement}` : ""}, arrondies. Aucun nom d&apos;artisan ni de négoce.</p>
      <ul className="flex flex-col gap-2">
        {data.articles.map((a) => (
          <li key={`${a.libelle}#${a.unite}`}>
            <Card className="flex items-center justify-between gap-3 p-4">
              <span className="text-[15px] font-semibold">{a.libelle}</span>
              <span className="shrink-0 text-[15px] font-extrabold">
                environ {prixFr(a.environ)} <span className="text-[13px] font-semibold text-muted">/ {a.unite.replace(/s$/, "")}</span>
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
