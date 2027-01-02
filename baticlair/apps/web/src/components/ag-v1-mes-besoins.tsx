"use client";

import { lireNombreFr, PHRASE_QUANTITE_INHABITUELLE, verdictQuantiteGroupe } from "@baticlair/domain";
import { Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, messageErreur, newActionKey } from "@/lib/api";
import type { BesoinV1 } from "@/lib/ag-v1";

const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/ | /g, " ");
const enUnite = (n: number, b: BesoinV1) => `${nombre(n)} ${n > 1 ? b.quantite.reference.pluriel : b.quantite.reference.singulier}`;
/**
 * Le pas de « – / + » (Greg, 5 décembre 2026) : 100 ardoises, 10 m de liteaux ou de contre-liteaux, 1 m² de volige ; 1 pour
 * le reste. Un geste d'écran, jamais une quantité proposée : la saisie directe reste possible.
 */
const PAS_PAR_TYPE: Record<string, number> = { ardoise: 100, liteau: 10, "contre-liteau": 10, volige: 1 };
export const pasDuType = (type: string) => PAS_PAR_TYPE[type] ?? 1;
const pasDe = (b: BesoinV1) => pasDuType(b.achat.type);

/**
 * LA QUANTITÉ SUR PLACE (Greg, 5 décembre 2026 : « modifier la quantité à la hausse comme à la baisse jusqu'à la clôture, sans
 * formulaire ») : « – », le nombre qu'on tape directement, « + » ; enregistré tout seul (une seconde après le dernier geste, ou
 * en quittant la case). Après la clôture, le nombre seul. RÈGLE CHANGÉE : avant, « Retirer ou modifier », un motif à cocher,
 * puis « Mettre à jour ma quantité ».
 */
export function QuantiteEnLigne({ besoin, onChange, grand = false }: { besoin: BesoinV1; onChange: (b: BesoinV1) => void; grand?: boolean }) {
  // UNE ligne par article et par session (Greg, 5 décembre 2026) : la quantité dite est le TOTAL de la ligne ; le premier
  // chantier suit, les autres gardent la leur (le serveur refuse de descendre sous eux).
  const p = besoin.actions.modifier ? besoin : null;
  const autres = (besoin.chantiers ?? []).slice(1).reduce((t, c) => t + c.quantite, 0);
  const total = besoin.quantite.saisie;
  const [saisie, setSaisie] = useState(nombre(total));
  const [etat, setEtat] = useState<{ ok: boolean; texte: string } | null>(null);
  const minuteur = useRef<number | null>(null);
  const [inhabituelle, setInhabituelle] = useState<number | null>(null);
  const [confirmee, setConfirmee] = useState<number | null>(null);
  // Le total change ailleurs (un chantier ajouté, une réponse du serveur) : la case suit, pendant le rendu.
  const [vu, setVu] = useState(total);
  if (vu !== total) {
    setVu(total);
    setSaisie(nombre(total));
  }
  const ref = besoin;
  // La dernière quantité partie au serveur : jamais envoyée deux fois (l'enregistrement normal, puis celui du départ).
  const envoye = useRef<number | null>(null);

  const enregistrer = useCallback(
    async (voulu: number) => {
      if (!p) return;
      if (minuteur.current) window.clearTimeout(minuteur.current);
      minuteur.current = null;
      if (voulu === 0) {
        setEtat({ ok: false, texte: "Pour ne plus rien grouper, touche « Retirer »." });
        setSaisie(nombre(total));
        return;
      }
      // Le même contrôle que le serveur (25 décembre 2026) : un entier pour ce qui se compte, 2 décimales pour ce qui se
      // mesure, jamais démesuré. La saisie reste à l'écran avec sa phrase : l'artisan la corrige.
      const verdict = verdictQuantiteGroupe(voulu, ref.quantite.reference);
      if (!verdict.ok) {
        setEtat({ ok: false, texte: verdict.phrase });
        return;
      }
      if (!(voulu > autres)) {
        setEtat({ ok: false, texte: `Tes autres chantiers en comptent déjà ${enUnite(autres, ref)} : la ligne ne descend pas en dessous.` });
        setSaisie(nombre(total));
        return;
      }
      if (voulu === total) return;
      envoye.current = voulu;
      try {
        onChange(await api<BesoinV1>(`/v1/ag/besoins/${p.id}/quantite`, { method: "POST", body: { quantite: voulu, ...(confirmee === voulu ? { quantiteInhabituelleConfirmee: true } : {}) }, idempotencyKey: newActionKey() }));
        setEtat({ ok: true, texte: `Enregistré : ${enUnite(voulu, ref)}.` });
        setInhabituelle(null);
      } catch (e) {
        // QUANTITÉ INHABITUELLE (Greg, 18 décembre 2026) : jamais un refus, une case à cocher pour confirmer.
        if (e instanceof ApiError && e.reason === "quantite_inhabituelle") {
          setInhabituelle(voulu);
          return;
        }
        setEtat({ ok: false, texte: messageErreur(e) });
        setSaisie(nombre(total));
      }
    },
    [p, autres, total, ref, onChange, confirmee],
  );
  const enregistrerConfirme = (v: number) => {
    if (!p) return;
    api<BesoinV1>(`/v1/ag/besoins/${p.id}/quantite`, { method: "POST", body: { quantite: v, quantiteInhabituelleConfirmee: true }, idempotencyKey: newActionKey() }).then(
      (b) => {
        onChange(b);
        setInhabituelle(null);
        setEtat({ ok: true, texte: `Enregistré : ${enUnite(v, ref)}.` });
      },
      (e) => setEtat({ ok: false, texte: messageErreur(e) }),
    );
  };
  // UN SEUL lecteur de nombre (25 décembre 2026) : « 1.000 » et « 1 000 » font 1000, jamais 1 ; illisible : null.
  const lu = () => lireNombreFr(saisie);
  /**
   * « + » PUIS RETOUR DANS LA SECONDE, OU SAISIE PUIS RAFRAÎCHISSEMENT (25 décembre 2026) : ce qui attend part quand même,
   * quand la ligne quitte l'écran ou que la page se ferme (`pagehide`), par une requête qui survit à la page (`keepalive`).
   * Avant : le minuteur d'une seconde était annulé sans envoi, l'écran disait 877 et le serveur gardait 777.
   */
  const partir = useRef<() => void>(() => undefined);
  useEffect(() => {
    partir.current = () => {
      if (minuteur.current) window.clearTimeout(minuteur.current);
      minuteur.current = null;
      const v = lireNombreFr(saisie);
      if (!p || v === null || v === total || v === envoye.current || !(v > autres)) return;
      if (!verdictQuantiteGroupe(v, ref.quantite.reference).ok) return;
      envoye.current = v;
      void api<BesoinV1>(`/v1/ag/besoins/${p.id}/quantite`, { method: "POST", body: { quantite: v }, idempotencyKey: newActionKey(), keepalive: true }).catch(() => undefined);
    };
  });
  useEffect(() => {
    // F5 dans la seconde (Chrome) : `pagehide` seul ne suffisait pas. La requête part dès que la page se cache ou se
    // décharge (`visibilitychange`, `beforeunload`, `pagehide`) ; une seule fois (`envoye`).
    const depart = () => partir.current();
    const cache = () => {
      if (document.visibilityState === "hidden") depart();
    };
    window.addEventListener("pagehide", depart);
    window.addEventListener("beforeunload", depart);
    document.addEventListener("visibilitychange", cache);
    return () => {
      window.removeEventListener("pagehide", depart);
      window.removeEventListener("beforeunload", depart);
      document.removeEventListener("visibilitychange", cache);
      depart();
    };
  }, []);
  const plusTard = (v: number) => {
    setSaisie(nombre(v));
    setEtat(null);
    if (minuteur.current) window.clearTimeout(minuteur.current);
    minuteur.current = window.setTimeout(() => void enregistrer(v), 1000);
  };

  if (!p) return <p className={grand ? "text-[30px] leading-none font-extrabold tabular-nums" : "text-[15px] font-bold tabular-nums"}>{enUnite(total, ref)}</p>;
  const pas = pasDe(ref);
  const rond = grand ? "size-12" : "size-11";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <button type="button" aria-label={`Enlever ${nombre(pas)}`} onClick={() => plusTard(Math.max(0, (lu() ?? total) - pas))} className={`pressable grid ${rond} shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-[0_2px_8px_rgba(254,210,6,0.35)] active:bg-accent-hover`}>
          <Minus size={20} strokeWidth={2.6} aria-hidden="true" />
        </button>
        <label className={`flex min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 focus-within:border-accent ${grand ? "flex-col justify-center py-1" : "items-baseline gap-1.5"}`}>
          <span className="sr-only">Quantité ({ref.quantite.reference.pluriel})</span>
          <input
            inputMode="decimal"
            enterKeyHint="done"
            value={saisie}
            onChange={(e) => {
              setSaisie(e.target.value);
              setEtat(null);
            }}
            onBlur={() => {
              const v = lu();
              if (v === null) setEtat({ ok: false, texte: "Écris ta quantité en chiffres." });
              else void enregistrer(v);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            className={`w-full min-w-0 bg-transparent font-extrabold tabular-nums outline-none ${grand ? "min-h-9 text-[26px] leading-none" : "min-h-11 text-[17px]"}`}
          />
          <span className={`shrink-0 font-semibold text-muted ${grand ? "text-[13px] leading-tight" : "text-[14px]"}`}>{ref.quantite.reference.pluriel}</span>
        </label>
        <button type="button" aria-label={`Ajouter ${nombre(pas)}`} onClick={() => plusTard((lu() ?? total) + pas)} className={`pressable grid ${rond} shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-[0_2px_8px_rgba(254,210,6,0.35)] active:bg-accent-hover`}>
          <Plus size={20} strokeWidth={2.6} aria-hidden="true" />
        </button>
      </div>
      {etat ? (
        <p role={etat.ok ? "status" : "alert"} className={`text-[13.5px] font-semibold ${etat.ok ? "text-ok" : "text-danger"}`}>
          {etat.texte}
        </p>
      ) : null}
      {inhabituelle !== null ? (
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-warn bg-warn-bg px-3 py-2 text-[14.5px] font-semibold">
          <input
            type="checkbox"
            onChange={(e) => {
              if (!e.target.checked) return;
              setConfirmee(inhabituelle);
              window.setTimeout(() => void enregistrerConfirme(inhabituelle), 0);
            }}
            className="mt-0.5 size-6 shrink-0 accent-accent"
          />
          <span>{PHRASE_QUANTITE_INHABITUELLE} ({enUnite(inhabituelle, ref)})</span>
        </label>
      ) : null}
    </div>
  );
}
