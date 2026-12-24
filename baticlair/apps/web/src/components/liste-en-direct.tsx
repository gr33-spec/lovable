"use client";

import { ListChecks, X } from "lucide-react";
import { COULEURS_CHAT } from "./chat-mobiiz";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";

/**
 * LA LISTE QUI SE CONSTRUIT (Greg, 24 décembre 2026 : « dès le premier message, la liste de matériaux se construit et reste
 * visible ») : la même, du premier message jusqu'à la dernière question. Téléphone : le bouton « Ma liste · N » de
 * l'en-tête, qui l'ouvre ; ordinateur : la liste à droite de la conversation, toujours là.
 */
export type ArticleEnDirect = { cle: string; nom: string; quantite?: string | null; note?: string | null; aRegler?: boolean };

const titre = (n: number) => `Ma liste · ${n} article${n > 1 ? "s" : ""}`;

export function BoutonMaListe({ nombre, onOuvrir }: { nombre: number; onOuvrir: () => void }) {
  if (nombre === 0) return null;
  return (
    <button
      type="button"
      onClick={onOuvrir}
      className="pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap text-[var(--chat-texte)] lg:hidden"
      style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: "var(--chat-voile)" }}
    >
      <ListChecks size={16} aria-hidden="true" className="text-[var(--chat-jaune-texte)]" />
      {titre(nombre)}
    </button>
  );
}

function Lignes({ articles }: { articles: readonly ArticleEnDirect[] }) {
  return (
    <ul aria-label="Articles de ma liste" className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 py-3">
      {articles.map((a) => (
        <li key={a.cle} className="flex items-start gap-3 rounded-2xl px-4 py-3" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
          <span className="flex min-w-0 grow flex-col">
            <span className="text-[15px] leading-snug font-semibold break-words">{a.nom}</span>
            {a.note ? <span className={`text-[13px] ${a.aRegler ? "font-bold text-[#FF8A6B]" : "text-[var(--chat-texte)]/70"}`}>{a.note}</span> : null}
          </span>
          <span className="max-w-[45%] shrink-0 text-right text-[15px] font-extrabold tabular-nums">{a.quantite ?? ""}</span>
        </li>
      ))}
    </ul>
  );
}

/** Téléphone : la liste par-dessus la conversation ; le retour la ferme. */
export function FeuilleMaListe({ articles, onFermer }: { articles: readonly ArticleEnDirect[]; onFermer: () => void }) {
  useFermerAuRetour(true, onFermer);
  return (
    <div role="dialog" aria-modal="true" aria-label="Ma liste" className="absolute top-0 left-0 z-10 flex h-full w-full flex-col lg:hidden" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <div className="flex shrink-0 items-center gap-2 border-b px-3 pt-[max(env(safe-area-inset-top),8px)] pb-2" style={{ borderColor: COULEURS_CHAT.trait }}>
        <p className="min-w-0 grow truncate pl-1 text-[16px] font-bold">{titre(articles.length)}</p>
        <button type="button" onClick={onFermer} aria-label="Fermer ma liste" className="pressable flex size-11 shrink-0 items-center justify-center rounded-full active:bg-[var(--chat-texte)]/10">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <p className="shrink-0 px-4 pt-3 text-[14px] text-[var(--chat-texte)]/75">Elle se complète avec tes réponses. Tu pourras tout corriger à la fin.</p>
      <Lignes articles={articles} />
    </div>
  );
}

/** Ordinateur : la liste à droite, à côté de la conversation. */
export function PanneauMaListe({ articles }: { articles: readonly ArticleEnDirect[] }) {
  return (
    <aside aria-label="Ma liste en direct" className="hidden w-[380px] shrink-0 flex-col border-l lg:flex" style={{ borderColor: COULEURS_CHAT.trait }}>
      <p className="px-5 pt-5 text-[17px] font-extrabold">{articles.length ? titre(articles.length) : "Ma liste"}</p>
      {articles.length ? (
        <Lignes articles={articles} />
      ) : (
        <p className="px-5 pt-2 text-[15px] leading-snug text-[var(--chat-texte)]/75">Tes matériaux s&apos;ajoutent ici dès ton premier message.</p>
      )}
    </aside>
  );
}
