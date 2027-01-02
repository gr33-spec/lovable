"use client";

import { Copy, MessageSquare } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, Card, SectionTitle } from "@/components/ui";
import { api } from "@/lib/api";
import { prixFr, type APrevenir, type PrixDuSecteur } from "@/lib/prevenir-negoce";
import { useResource } from "@/lib/use-resource";

const LIEN_SECONDAIRE = "pressable inline-flex min-h-13 items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-[16px] font-semibold text-ink active:bg-ground";

/**
 * « PRÉVIENS TON NÉGOCE » (Greg, 13 décembre 2026) : un écran court après l'envoi, sans insistance. Pour chaque négoce
 * qui n'a jamais répondu sur Mobiiz : « Envoyer le lien par SMS » (l'app Messages du téléphone s'ouvre, texte rempli
 * avec le lien direct de réponse ; le SMS part du numéro de l'artisan, Mobiiz n'envoie rien) et « Je l'ai déjà prévenu ».
 * « Passer » ferme l'écran. RÈGLE CHANGÉE : avant, « L'appeler » et un SMS sans lien.
 */
export function PrevenirNegoce({ demandeIds, onFini }: { demandeIds: string[]; onFini: () => void }) {
  // Un envoi trié par métier part en plusieurs demandes : un seul écran, un bouton par négoce (une fois chacun).
  const cle = demandeIds.join(",");
  const fetcher = useCallback(
    async (signal: AbortSignal): Promise<APrevenir> => {
      const toutes = await Promise.all(cle.split(",").map((id) => api<APrevenir>(`/v1/demandes-perso/${encodeURIComponent(id)}/prevenir`, { signal })));
      const vus = new Set<string>();
      return { ...toutes[0]!, negoces: toutes.flatMap((t) => t.negoces).filter((n) => !vus.has(n.supplierId) && vus.add(n.supplierId)) };
    },
    [cle],
  );
  const { data } = useResource(fetcher);
  const [faits, setFaits] = useState<string[]>([]);
  // Sur ordinateur (souris), le lien « sms: » n'ouvre le plus souvent rien : « Copier le message » passe devant
  // (recette du 25 décembre 2026). Le SMS reste, et reste seul sur téléphone.
  const [ordinateur, setOrdinateur] = useState(false);
  const [copie, setCopie] = useState<string | null>(null);
  useEffect(() => {
    // Lu une fois monté : la réponse n'existe que dans le navigateur.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrdinateur(window.matchMedia?.("(hover: hover) and (pointer: fine)").matches ?? false);
  }, []);
  async function copier(id: string, texte: string) {
    try {
      await navigator.clipboard.writeText(texte);
      setCopie(id);
    } catch {
      setCopie(null);
    }
  }
  if (!data) return null;
  const restants = data.negoces.filter((n) => !faits.includes(n.supplierId));
  if (data.negoces.length === 0) return null;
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
      <SectionTitle>Préviens ton négoce</SectionTitle>
      <p className="text-[15px] leading-relaxed">{data.titre}</p>
      {restants.map((n) => (
        <div key={n.supplierId} className="flex flex-col gap-2 rounded-xl bg-ground p-3">
          <span className="text-[16px] font-extrabold">{n.nom}</span>
          {ordinateur ? (
            <>
              <button type="button" onClick={() => void copier(n.supplierId, n.texte)} className={LIEN_SECONDAIRE} aria-label={`Copier le message pour ${n.nom}`}>
                <Copy size={18} aria-hidden="true" /> Copier le message
              </button>
              {copie === n.supplierId ? (
                <p role="status" className="text-[14px] font-semibold text-ok">
                  Message copié, avec le lien. Colle-le dans un e-mail, WhatsApp ou un SMS.
                </p>
              ) : null}
            </>
          ) : null}
          <a href={n.sms} className={LIEN_SECONDAIRE} aria-label={`Envoyer le lien par SMS à ${n.nom}`}>
            <MessageSquare size={18} aria-hidden="true" /> Envoyer le lien par SMS
          </a>
          <Button variant="secondary" onClick={() => void prevenu(n.supplierId)}>
            Je l&apos;ai déjà prévenu
          </Button>
        </div>
      ))}
      <p className="text-[13px] leading-relaxed text-muted [overflow-wrap:anywhere]">{ordinateur ? "Le message" : "Le SMS part de ton téléphone"} : « {restants[0]!.texte} »</p>
      <Button variant="ghost" onClick={onFini}>
        Passer
      </Button>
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
