"use client";

import { Check, Info, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { LigneAffichee } from "@/lib/conversation";
import { COULEURS_CHAT } from "./chat-mobiiz";

/**
 * LE TABLEAU DU CHANTIER, SOUS SES YEUX (Greg, 27 décembre 2026 : « le Lovable du quantitatif »). Une ligne dès qu'un article est
 * dit ; ce qui manque est une case jaune qui dit quoi ; une case remplie s'allume un instant. Chaque case se touche : la réponse
 * part dans la conversation, par le même chemin que la voix. La ⓘ dit d'où vient un chiffre déduit ou par défaut.
 */
export type Toucher = (texte: string, touche: { cle: string; valeur: string | null }) => void;

const CHAMP = "min-h-11 min-w-0 rounded-xl border-2 border-[var(--chat-jaune-texte)] bg-transparent px-3 text-[16px] font-semibold text-[var(--chat-texte)] outline-none";
const PETIT = "pressable min-h-11 rounded-full border px-4 text-[15px] font-semibold text-[var(--chat-texte)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chat-jaune-texte)]";

/** « 1 386 pièces » : le nombre en grand, son unité en petit. */
function Quantite({ texte }: { texte: string }) {
  const m = /^([\d\s\u00a0\u202f.,]+)(.*)$/u.exec(texte);
  if (!m) return <span className="text-[16px] font-bold">{texte}</span>;
  return (
    <>
      <span className="text-[19px] leading-tight font-extrabold tabular-nums">{m[1]!.trim()}</span>
      {m[2]!.trim() ? <span className="text-[13px] leading-tight text-[var(--chat-texte)]/75">{m[2]!.trim()}</span> : null}
    </>
  );
}

function Ligne({ ligne, ouverte, surOuvrir, surToucher, occupe }: { ligne: LigneAffichee; ouverte: boolean; surOuvrir: (o: boolean) => void; surToucher: Toucher; occupe: boolean }) {
  const [saisie, setSaisie] = useState("");
  const [info, setInfo] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  const id = useId();
  const manque = ligne.etat === "a_completer";
  useEffect(() => {
    if (ouverte) champ.current?.focus({ preventScroll: false });
  }, [ouverte]);
  const envoyer = (valeur: string, dit: string) => {
    const cle = manque && ligne.cle ? ligne.cle : `quantite:${ligne.id}`;
    surOuvrir(false);
    setSaisie("");
    surToucher(`${ligne.nom} : ${dit}`, { cle, valeur });
  };
  const provisoire = ligne.id.startsWith("vient:");
  return (
    <li data-ligne="" data-etat={ligne.etat} {...(ligne.neuve ? { "data-neuve": ligne.neuve } : {})} className="ligne-tableau border-b last:border-b-0" style={{ borderColor: COULEURS_CHAT.trait }}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-1">
          <p className="min-w-0 text-[16px] leading-snug font-semibold break-words">{ligne.nom}</p>
          {ligne.infos.length ? (
            <button type="button" aria-expanded={info} aria-label={`D'où vient ce chiffre : ${ligne.nom}`} onClick={() => setInfo(!info)} className="pressable -my-2 grid size-11 shrink-0 place-items-center rounded-full text-[var(--chat-texte)]/70">
              <Info size={17} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          disabled={provisoire || occupe}
          aria-expanded={ouverte}
          aria-label={manque ? `${ligne.nom} : ${ligne.manque} à donner` : `Modifier : ${ligne.nom}, ${ligne.quantite ?? "à préciser avec ton négoce"}`}
          onClick={() => surOuvrir(!ouverte)}
          className={`case-tableau pressable flex min-h-12 max-w-[46vw] min-w-[92px] flex-col items-end justify-center rounded-xl px-3 py-1 text-right focus-visible:outline-2 focus-visible:outline-[var(--chat-jaune-texte)] lg:max-w-[260px] ${manque || provisoire ? "case-vide" : ""}`}
        >
          {ligne.quantite ? <Quantite texte={ligne.quantite} /> : null}
          {provisoire ? <span className="text-[14px] font-semibold">…</span> : manque ? <span className="text-[14px] leading-tight font-bold">{ligne.manque} ?</span> : ligne.etat === "negoce" ? <span className="text-[12.5px] leading-tight text-[var(--chat-texte)]/75">{ligne.quantite && ligne.manque ? `${ligne.manque} : ` : ""}à préciser avec ton négoce</span> : null}
        </button>
      </div>
      {info ? (
        <ul className="flex flex-col gap-2 px-4 pb-3">
          {ligne.infos.map((x) => (
            <li key={x.texte} className="flex flex-col gap-2">
              <p className="text-[14px] leading-snug text-[var(--chat-texte)]/80">{x.texte}</p>
              {x.cle && x.choix.length ? (
                <div role="group" aria-label={`Changer : ${x.texte}`} className="flex flex-wrap gap-2">
                  {x.choix.map((c) => (
                    <button key={c.value} type="button" disabled={occupe} onClick={() => surToucher(c.label, { cle: x.cle!, valeur: c.value })} className={PETIT} style={{ borderColor: "var(--chat-trait-fort)" }}>
                      {c.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {ouverte ? (
        <div className="flex flex-col gap-2.5 px-4 pb-3.5" onKeyDown={(e) => e.key === "Escape" && surOuvrir(false)}>
          {manque && ligne.choix?.length ? (
            <div role="group" aria-label={`Réponses : ${ligne.manque}`} className="flex flex-wrap gap-2">
              {ligne.choix.map((c) => (
                <button key={c.valeur} type="button" onClick={() => envoyer(c.valeur, c.label)} className={PETIT} style={{ borderColor: "var(--chat-trait-fort)" }}>
                  {c.label}
                </button>
              ))}
            </div>
          ) : null}
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = saisie.trim();
              if (v) envoyer(v.replace(",", "."), `${v}${manque && ligne.unite ? ` ${ligne.unite}` : ""}`);
            }}
          >
            <label htmlFor={id} className="sr-only">{manque ? `${ligne.manque} : ${ligne.nom}` : `Quantité : ${ligne.nom}`}</label>
            <input ref={champ} id={id} value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode={manque && !ligne.unite ? "text" : "decimal"} placeholder={manque ? ligne.manque! : (/^[\d\s\u00a0\u202f.,]+/u.exec(ligne.quantite ?? "")?.[0]?.trim() ?? "Combien ?")} autoComplete="off" className={`${CHAMP} w-32 flex-1`} />
            {manque && ligne.unite ? <span className="text-[15px] font-semibold">{ligne.unite}</span> : null}
            <button type="submit" disabled={!saisie.trim()} aria-label="Valider" className="pressable grid size-11 place-items-center rounded-full bg-[#FED206] text-[#111111] disabled:opacity-40">
              <Check size={19} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => surOuvrir(false)} aria-label="Fermer" className="pressable grid size-11 place-items-center rounded-full text-[var(--chat-texte)]" style={{ backgroundColor: "var(--chat-voile)" }}>
              <X size={19} aria-hidden="true" />
            </button>
            <button type="button" onClick={() => (surOuvrir(false), surToucher(`Retire ${ligne.nom}`, { cle: `retire:${ligne.id}`, valeur: "oui" }))} aria-label={`Retirer : ${ligne.nom}`} className="pressable grid size-11 place-items-center rounded-full text-[var(--chat-texte)]" style={{ backgroundColor: "var(--chat-voile)" }}>
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </form>
          {manque && ligne.cle ? (
            <button type="button" onClick={() => (surOuvrir(false), surToucher("Je ne sais pas", { cle: ligne.cle!, valeur: null }))} className={`${PETIT} self-start border-dashed`} style={{ borderColor: "var(--chat-trait-fort)" }}>
              Je ne sais pas
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function TableauChantier({ lignes, surToucher, occupe = false, titre = true }: { lignes: readonly LigneAffichee[]; surToucher: Toucher; occupe?: boolean; titre?: boolean }) {
  const [ouverte, setOuverte] = useState<string | null>(null);
  const manquent = lignes.filter((l) => l.etat === "a_completer" && !l.id.startsWith("vient:")).length;
  return (
    <section aria-label="Tableau du chantier" className="flex min-h-0 flex-1 flex-col">
      {titre ? (
        <header className="flex shrink-0 items-baseline justify-between gap-3 px-4 pt-4 pb-3 lg:px-6 lg:pt-6">
          <h2 className="text-[20px] leading-tight font-extrabold tracking-[-0.02em] lg:text-[24px]">Mon chantier</h2>
          <p className="shrink-0 text-[14px] text-[var(--chat-texte)]/75">{lignes.length ? `${lignes.length} ligne${lignes.length > 1 ? "s" : ""}${manquent ? `, ${manquent} à compléter` : ""}` : ""}</p>
        </header>
      ) : null}
      {lignes.length ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 lg:px-6" data-defile-tableau="">
          <ul className="overflow-hidden rounded-[20px] border" style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: "var(--tableau-fond)" }}>
            {lignes.map((l) => (
              <Ligne key={l.id} ligne={l} occupe={occupe} ouverte={ouverte === l.id} surOuvrir={(o) => setOuverte(o ? l.id : null)} surToucher={surToucher} />
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-2 px-6 pb-16 lg:px-10">
          <p className="max-w-[24ch] text-[20px] leading-snug font-bold text-balance">Ta liste se remplit ici, pendant que tu parles.</p>
          <p className="max-w-[38ch] text-[15px] leading-relaxed text-[var(--chat-texte)]/75">Dis ce que tu sais, dans l&apos;ordre que tu veux. Je calcule le reste.</p>
        </div>
      )}
    </section>
  );
}
