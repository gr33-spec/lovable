"use client";

import { ChevronRight, ClipboardList, Info, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import type { PurchaseItem, Takeoff } from "@/lib/api";
import { api, messageErreur } from "@/lib/api";
import { corrigerUnArticle, retirerUneLigne } from "@/lib/corrections-liste";
import { modifierLaFiche, ORIGINE_EN_MOTS, useFicheDuChantier, valeurDite, type ChampDeFiche, type FicheDuChantier, type QuantitatifDit } from "@/lib/discussion-chantier";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { enMetres, parseQuantity } from "@/lib/labels";
import { origineDeLaLigne } from "@/lib/origine-ligne";
import { COULEURS_CHAT } from "./chat-mobiiz";
import { DetailDuCalcul } from "./detail-du-calcul";

/**
 * « MON CHANTIER » = LA FICHE + LA LISTE, CONSTRUITES EN DIRECT (Greg, 24 décembre 2026 : « je veux voir où j'en suis, et
 * tout corriger d'un geste »). Téléphone : le bouton « Mon chantier · N lignes » de l'en-tête ouvre la feuille ; ordinateur :
 * le même panneau à droite de la conversation, toujours là (questions, liste finale).
 *  - LA FICHE : les rubriques du métier, rendues par le serveur (aucun mot de métier ici) ; chaque donnée avec sa valeur et
 *    d'où elle vient (« dit à la voix », « lu sur le devis », « par défaut »…). Un toucher l'ouvre : ses boutons, ou une case ;
 *    la liste se recalcule aussitôt et les lignes qui changent s'allument un instant.
 *  - « À préciser » : ce que le moteur attend encore ; un toucher pose la question dans la conversation, jamais un formulaire.
 *  - LA LISTE : chaque ligne se touche (nom, quantité, retirer), un article s'ajoute ; une ligne réécrite dit « Modifié à la
 *    main » et le reste ; chaque ligne calculée a son ⓘ (« D'où vient ce chiffre »).
 * RÈGLE CHANGÉE : avant, « Ma liste · N articles », une liste seule, en lecture, corrigée « à la fin ».
 */
export type ArticleEnDirect = { cle: string; nom: string; quantite?: string | null; note?: string | null; aRegler?: boolean };

export interface ChantierEnDirect {
  /** Le quantitatif, dès qu'il existe : la fiche se lit et se modifie. Avant (première phrase), seuls les articles lus. */
  quantitatifId?: string | null;
  takeoff?: Takeoff | null;
  /** Ce que Mobiiz a lu avant que le quantitatif existe. */
  articles?: readonly ArticleEnDirect[];
  modifiable?: boolean;
  /** Après un geste à la main : le quantitatif recalculé, et la phrase gardée dans la discussion. */
  onModifie?: (q: QuantitatifDit) => void;
  /** Une donnée « À préciser » touchée : sa question part dans la conversation. */
  onManque?: (manque: { cle: string; libelle: string }) => void;
}

const lignesDe = (c: ChantierEnDirect): number => (c.takeoff ? c.takeoff.purchase.toBuy.length + c.takeoff.purchase.toQuote.length : (c.articles?.length ?? 0));
const titreDuBouton = (n: number) => `Mon chantier · ${n} ligne${n > 1 ? "s" : ""}`;

export function BoutonMonChantier({ nombre, onOuvrir, court = false }: { nombre: number; onOuvrir: () => void; /** À côté d'un autre bouton d'en-tête, sur un petit téléphone : « Mon chantier · 12 ». */ court?: boolean }) {
  if (nombre === 0) return null;
  return (
    <button
      type="button"
      onClick={onOuvrir}
      aria-label={titreDuBouton(nombre)}
      className="pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap text-[var(--chat-texte)] focus-visible:outline-2 focus-visible:outline-offset-2 lg:hidden"
      style={{ borderColor: COULEURS_CHAT.trait, backgroundColor: "var(--chat-voile)" }}
    >
      <ClipboardList size={16} aria-hidden="true" className="text-[var(--chat-jaune-texte)]" />
      {court ? <span className="min-[420px]:hidden">{`Mon chantier · ${nombre}`}</span> : null}
      <span className={court ? "max-[419px]:hidden" : undefined}>{titreDuBouton(nombre)}</span>
    </button>
  );
}

const CASE = "min-h-11 min-w-0 rounded-xl border-2 bg-transparent px-3 text-[16px] font-semibold text-[var(--chat-texte)] outline-none focus:border-[var(--chat-jaune-texte)]";
const PETIT_BOUTON = "pressable min-h-11 rounded-full border-2 px-4 text-[15px] font-bold text-[var(--chat-texte)] disabled:opacity-50";
const ETIQUETTE = "shrink-0 rounded-full px-2 py-0.5 text-[12px] leading-5 font-semibold whitespace-nowrap text-[var(--chat-texte)]/80";

/** Une donnée de la fiche : sa valeur, d'où elle vient ; touchée, elle se change sur place. */
function Champ({ champ, ouvert, occupe, onOuvrir, onValider }: { champ: ChampDeFiche; ouvert: boolean; occupe: boolean; onOuvrir: () => void; onValider: (valeur: string) => void }) {
  const [saisie, setSaisie] = useState("");
  const id = useId();
  // L'élément mesuré se dit à côté du nom (« Longueur · Gouttière zinc ») ; jamais quand la valeur le dit déjà.
  const nom = champ.element && champ.cle.startsWith("mesure:") && !champ.libelle.toLowerCase().includes(champ.element.toLowerCase()) ? `${champ.libelle} · ${champ.element}` : champ.libelle;
  const contenu = (
    <>
      <span className="flex min-w-0 grow flex-col text-left">
        <span className="text-[13px] leading-snug text-[var(--chat-texte)]/75">{nom}</span>
        <span className="text-[16px] leading-snug font-bold break-words">{valeurDite(champ)}</span>
      </span>
      <span className={ETIQUETTE} style={{ backgroundColor: "var(--chat-voile)" }}>
        {ORIGINE_EN_MOTS[champ.origine] ?? champ.origine}
      </span>
    </>
  );
  // Une donnée chiffrée accepte un nombre hors de ses boutons ; une donnée en mots sans boutons s'écrit.
  const chiffree = /^\d+(?:[.,]\d+)?$/.test(champ.valeur);
  const libre = !champ.choix?.length || (chiffree && Boolean(champ.unite));
  return (
    <li className="flex flex-col border-b last:border-b-0" style={{ borderColor: COULEURS_CHAT.trait }}>
      {champ.modifiable ? (
        <button type="button" onClick={onOuvrir} aria-expanded={ouvert} aria-label={`Modifier : ${nom}, ${valeurDite(champ)}, ${ORIGINE_EN_MOTS[champ.origine] ?? ""}`} className="pressable flex min-h-13 w-full items-center gap-3 px-3.5 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2">
          {contenu}
        </button>
      ) : (
        <div className="flex min-h-13 items-center gap-3 px-3.5 py-2">{contenu}</div>
      )}
      {ouvert ? (
        <div className="flex flex-col gap-2.5 px-3.5 pb-3">
          {champ.choix?.length ? (
            <div role="group" aria-label={`Choix : ${nom}`} className="flex flex-wrap gap-2">
              {champ.choix.map((c) => (
                <button key={c.valeur} type="button" disabled={occupe} aria-pressed={c.valeur === champ.valeur} onClick={() => onValider(c.valeur)} className={PETIT_BOUTON} style={{ borderColor: c.valeur === champ.valeur ? "var(--chat-jaune-texte)" : "var(--chat-trait-fort)" }}>
                  {c.libelle}
                </button>
              ))}
            </div>
          ) : null}
          {libre ? (
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (saisie.trim()) onValider(saisie.trim());
              }}
            >
              <label htmlFor={id} className="sr-only">{`Nouvelle valeur : ${nom}`}</label>
              <input id={id} value={saisie} onChange={(e) => setSaisie(e.target.value)} inputMode={chiffree ? "decimal" : "text"} placeholder={chiffree ? champ.valeur.replace(".", ",") : champ.valeur} className={`${CASE} w-32 grow`} style={{ borderColor: "var(--chat-trait-fort)" }} />
              {champ.unite ? <span className="text-[15px] font-semibold">{champ.unite}</span> : null}
              <button type="submit" disabled={occupe || !saisie.trim()} className={PETIT_BOUTON} style={{ borderColor: "var(--chat-jaune-texte)" }}>
                Valider
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function Fiche({ fiche, modifiable, occupe, onChamp, onManque }: { fiche: FicheDuChantier; modifiable: boolean; occupe: boolean; onChamp: (cle: string, valeur: string) => void; onManque?: ((m: { cle: string; libelle: string }) => void) | undefined }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  return (
    <section aria-label="Fiche du chantier" className="flex flex-col gap-3">
      {fiche.manques.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <h3 className="px-1 text-[14px] font-bold">À préciser</h3>
          <ul className="flex flex-col overflow-hidden rounded-2xl border-2" style={{ borderColor: "var(--chat-trait-fort)" }}>
            {fiche.manques.map((m) => (
              <li key={m.cle} className="border-b last:border-b-0" style={{ borderColor: COULEURS_CHAT.trait }}>
                <button type="button" onClick={() => onManque?.(m)} aria-label={`À préciser : ${m.libelle}`} className="pressable flex min-h-13 w-full items-center gap-2 px-3.5 py-2 text-left text-[15px] leading-snug font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2">
                  <span className="min-w-0 grow">{m.libelle}</span>
                  <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-[var(--chat-texte)]/70" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {fiche.rubriques.map((r) => (
        <div key={r.cle} className="flex flex-col gap-1.5">
          <h3 className="px-1 text-[14px] font-bold">{r.titre}</h3>
          <ul className="flex flex-col overflow-hidden rounded-2xl" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
            {r.champs.map((c) => (
              <Champ
                key={c.cle}
                champ={modifiable ? c : { ...c, modifiable: false }}
                ouvert={ouvert === c.cle}
                occupe={occupe}
                onOuvrir={() => setOuvert(ouvert === c.cle ? null : c.cle)}
                onValider={(v) => {
                  setOuvert(null);
                  onChamp(c.cle, v);
                }}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** D'où vient une ligne, en deux mots. RÈGLE CHANGÉE (Greg, 24 décembre 2026) : une ligne réécrite dit « Modifié à la main ». */
function origineDite(item: PurchaseItem): { texte: string; orange: boolean } {
  if (item.parLArtisan || item.edited.length > 0 || item.verification?.etat === "modifie") return { texte: "Modifié à la main", orange: false };
  const o = origineDeLaLigne(item);
  return { texte: o, orange: o === "Estimé" };
}

function Ligne({ item, takeoff, modifiable, occupe, allumee, corriger, repondre }: { item: PurchaseItem; takeoff: Takeoff; modifiable: boolean; occupe: boolean; allumee: boolean; corriger: (corps: unknown) => Promise<unknown>; repondre: (cle: string, valeur: string) => Promise<void> }) {
  const [ouvert, setOuvert] = useState<false | "modifier" | "calcul">(false);
  const q = item.quantity ? parseQuantity(item.quantity) : null;
  const [nom, setNom] = useState(item.label);
  const [quantite, setQuantite] = useState(q?.quantity ?? "");
  const [unite, setUnite] = useState(q?.unit ?? "");
  const origine = origineDite(item);
  const calculee = Boolean(item.quantity) && (item.kind === "computed" || (item.postes?.length ?? 0) > 0);
  const ids = { nom: useId(), quantite: useId(), unite: useId() };
  const ouvrir = () => {
    setNom(item.label);
    setQuantite(q?.quantity ?? "");
    setUnite(q?.unit ?? "");
    setOuvert(ouvert === "modifier" ? false : "modifier");
  };
  return (
    <li data-allumee={allumee ? "" : undefined} className="ligne-chantier flex flex-col rounded-2xl" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
      <div className={`flex items-stretch gap-1 ${calculee ? "" : "pr-3"}`}>
        {modifiable ? (
          <button type="button" onClick={ouvrir} aria-expanded={ouvert === "modifier"} aria-label={`Modifier la ligne : ${item.label}`} className="pressable flex min-h-13 min-w-0 grow items-start gap-3 rounded-2xl py-3 pr-1 pl-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2">
            <CorpsDeLigne item={item} origine={origine} />
          </button>
        ) : (
          <div className="flex min-h-13 min-w-0 grow items-start gap-3 py-3 pr-1 pl-4">
            <CorpsDeLigne item={item} origine={origine} />
          </div>
        )}
        {calculee ? (
          <button type="button" onClick={() => setOuvert(ouvert === "calcul" ? false : "calcul")} aria-expanded={ouvert === "calcul"} aria-label={`D'où vient ce chiffre : ${item.label}`} className="pressable mr-1 flex size-11 shrink-0 items-center justify-center self-center rounded-full text-[var(--chat-texte)]/80 focus-visible:outline-2">
            <Info size={19} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {ouvert === "calcul" ? (
        <div className="px-4 pb-3">
          <DetailDuCalcul label={item.label} postes={item.postes ?? []} total={item.quantity ?? ""} defauts={modifiable ? (item.defautsModifiables ?? []) : []} pending={occupe} onChoix={repondre} parLArtisan={Boolean(item.parLArtisan)} />
        </div>
      ) : null}
      {ouvert === "modifier" ? (
        <form
          className="flex flex-col gap-2.5 px-4 pb-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!nom.trim()) return;
            setOuvert(false);
            void corrigerUnArticle(takeoff, item, { libelle: nom.trim(), quantite: quantite.trim() || null, unite: unite.trim() || null }, corriger);
          }}
        >
          <label htmlFor={ids.nom} className="sr-only">{`Nom : ${item.label}`}</label>
          <input id={ids.nom} value={nom} onChange={(e) => setNom(e.target.value)} className={CASE} style={{ borderColor: "var(--chat-trait-fort)" }} />
          <div className="flex items-center gap-2">
            <label htmlFor={ids.quantite} className="sr-only">{`Quantité : ${item.label}`}</label>
            <input id={ids.quantite} value={quantite} onChange={(e) => setQuantite(e.target.value)} inputMode="decimal" placeholder="Quantité" className={`${CASE} w-28`} style={{ borderColor: "var(--chat-trait-fort)" }} />
            <label htmlFor={ids.unite} className="sr-only">{`Unité : ${item.label}`}</label>
            <input id={ids.unite} value={unite} onChange={(e) => setUnite(e.target.value)} placeholder="Unité" autoCapitalize="none" className={`${CASE} w-24 grow`} style={{ borderColor: "var(--chat-trait-fort)" }} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" disabled={occupe || !nom.trim()} className={PETIT_BOUTON} style={{ borderColor: "var(--chat-jaune-texte)" }}>
              Enregistrer
            </button>
            <button
              type="button"
              disabled={occupe}
              aria-label={`Retirer de la liste : ${item.label}`}
              onClick={() => {
                setOuvert(false);
                void retirerUneLigne({ itemKey: item.key, lineIds: item.lineIds }, corriger);
              }}
              className="pressable min-h-11 rounded-full px-4 text-[15px] font-bold text-[#FF8A6B] disabled:opacity-50"
            >
              Retirer
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

function CorpsDeLigne({ item, origine }: { item: PurchaseItem; origine: { texte: string; orange: boolean } }) {
  return (
    <>
      <span className="flex min-w-0 grow flex-col gap-0.5">
        <span className="text-[15px] leading-snug font-semibold break-words">{item.label}</span>
        <span className={`text-[13px] leading-snug ${origine.orange ? "font-bold text-[#FF8A6B]" : "text-[var(--chat-texte)]/75"}`}>{origine.texte}</span>
      </span>
      <span className="max-w-[42%] shrink-0 text-right text-[15px] font-extrabold tabular-nums">{item.quantity ? enMetres(item.quantity) : ""}</span>
    </>
  );
}

function AjouterUnArticle({ occupe, onAjouter }: { occupe: boolean; onAjouter: (l: { libelle: string; quantite: string | null; unite: string | null }) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [quantite, setQuantite] = useState("");
  const [unite, setUnite] = useState("");
  const ids = { nom: useId(), quantite: useId(), unite: useId() };
  if (!ouvert)
    return (
      <button type="button" onClick={() => setOuvert(true)} className="pressable flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-[15px] font-bold focus-visible:outline-2" style={{ borderColor: "var(--chat-trait-fort)" }}>
        <Plus size={18} aria-hidden="true" />
        Ajouter un article
      </button>
    );
  return (
    <form
      aria-label="Ajouter un article"
      className="flex flex-col gap-2.5 rounded-2xl p-3.5"
      style={{ backgroundColor: COULEURS_CHAT.bulle }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!nom.trim()) return;
        onAjouter({ libelle: nom.trim(), quantite: quantite.trim() || null, unite: unite.trim() || null });
        setNom("");
        setQuantite("");
        setUnite("");
        setOuvert(false);
      }}
    >
      <label htmlFor={ids.nom} className="text-[13px] font-semibold text-[var(--chat-texte)]/80">
        Article
      </label>
      <input id={ids.nom} autoFocus value={nom} onChange={(e) => setNom(e.target.value)} className={CASE} style={{ borderColor: "var(--chat-trait-fort)" }} />
      <div className="flex items-center gap-2">
        <label htmlFor={ids.quantite} className="sr-only">
          Quantité de l&apos;article
        </label>
        <input id={ids.quantite} value={quantite} onChange={(e) => setQuantite(e.target.value)} inputMode="decimal" placeholder="Quantité" className={`${CASE} w-28`} style={{ borderColor: "var(--chat-trait-fort)" }} />
        <label htmlFor={ids.unite} className="sr-only">
          Unité de l&apos;article
        </label>
        <input id={ids.unite} value={unite} onChange={(e) => setUnite(e.target.value)} placeholder="Unité" autoCapitalize="none" className={`${CASE} w-24 grow`} style={{ borderColor: "var(--chat-trait-fort)" }} />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={occupe || !nom.trim()} className={PETIT_BOUTON} style={{ borderColor: "var(--chat-jaune-texte)" }}>
          Ajouter
        </button>
        <button type="button" onClick={() => setOuvert(false)} className="pressable min-h-11 rounded-full px-4 text-[15px] font-semibold text-[var(--chat-texte)]/80">
          Annuler
        </button>
      </div>
    </form>
  );
}

/** La fiche puis la liste : le même contenu dans la feuille du téléphone et dans le panneau de l'ordinateur. */
function Contenu({ quantitatifId, takeoff, articles = [], modifiable = true, onModifie, onManque }: ChantierEnDirect) {
  const { fiche, relire } = useFicheDuChantier(quantitatifId, takeoff);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  // LES LIGNES QUI CHANGENT S'ALLUMENT (un instant) : on compare les quantités à celles d'avant, à chaque liste reçue.
  const quantites = takeoff ? takeoff.purchase.toBuy.map((b) => `${b.key}=${b.quantity ?? ""}`).join("|") : "";
  const [vues, setVues] = useState<{ signature: string; parCle: Map<string, string>; allumees: ReadonlySet<string> }>({ signature: "", parCle: new Map(), allumees: new Set() });
  if (takeoff && vues.signature !== quantites) {
    const parCle = new Map(takeoff.purchase.toBuy.map((b) => [b.key, b.quantity ?? ""] as const));
    const allumees = vues.signature === "" ? new Set<string>() : new Set([...parCle].filter(([k, v]) => vues.parCle.get(k) !== v).map(([k]) => k));
    setVues({ signature: quantites, parCle, allumees });
  }
  const peut = Boolean(modifiable && quantitatifId);
  const faire = async (appel: () => Promise<QuantitatifDit>) => {
    setOccupe(true);
    setRefus(null);
    try {
      onModifie?.(await appel());
    } catch (e) {
      setRefus(messageErreur(e));
      void relire();
    } finally {
      setOccupe(false);
    }
  };
  const chemin = (suite: string) => `/v1/quantitatifs/${encodeURIComponent(quantitatifId ?? "")}/${suite}?ecran=1`;
  const corriger = (corps: unknown) => faire(() => api<QuantitatifDit>(chemin("corrections"), { method: "POST", body: corps }));
  const repondre = (cle: string, valeur: string) => faire(() => api<QuantitatifDit>(chemin("reponses"), { method: "POST", body: { reponses: [{ question: cle, valeur }] } }));
  const n = lignesDe({ takeoff: takeoff ?? null, articles });
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(env(safe-area-inset-bottom),16px)] lg:px-4">
      {refus ? (
        <p role="alert" className="rounded-2xl px-3.5 py-2.5 text-[14px] font-semibold text-[#FF8A6B]" style={{ backgroundColor: "var(--chat-voile)" }}>
          {refus}
        </p>
      ) : null}
      {fiche && (fiche.rubriques.length > 0 || fiche.manques.length > 0) ? <Fiche fiche={fiche} modifiable={peut} occupe={occupe} onChamp={(cle, valeur) => void faire(() => modifierLaFiche(quantitatifId!, cle, valeur))} onManque={onManque} /> : null}
      <section aria-label="Liste de matériaux" className="flex flex-col gap-2">
        <h3 className="px-1 text-[14px] font-bold">{n > 0 ? `Liste · ${n} ligne${n > 1 ? "s" : ""}` : "Liste"}</h3>
        {n === 0 ? <p className="px-1 text-[15px] leading-snug text-[var(--chat-texte)]/75">Tes matériaux s&apos;ajoutent ici dès ton premier message.</p> : null}
        {takeoff ? (
          <ul aria-label="Lignes de ma liste" className="flex flex-col gap-2">
            {takeoff.purchase.toBuy.map((b) => (
              <Ligne key={b.key} item={b} takeoff={takeoff} modifiable={peut} occupe={occupe} allumee={vues.allumees.has(b.key)} corriger={corriger} repondre={repondre} />
            ))}
            {takeoff.purchase.toQuote.map((q) => (
              <li key={q.key} className="flex items-start gap-3 rounded-2xl px-4 py-3" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
                <span className="flex min-w-0 grow flex-col gap-0.5">
                  <span className="text-[15px] leading-snug font-semibold break-words">{q.label}</span>
                  <span className="text-[13px] leading-snug text-[var(--chat-texte)]/75">{q.reason}</span>
                </span>
                <span className="max-w-[42%] shrink-0 text-right text-[15px] font-extrabold tabular-nums">{enMetres(q.measure)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <ul aria-label="Lignes de ma liste" className="flex flex-col gap-2">
            {articles.map((a) => (
              <li key={a.cle} className="flex items-start gap-3 rounded-2xl px-4 py-3" style={{ backgroundColor: COULEURS_CHAT.bulle }}>
                <span className="flex min-w-0 grow flex-col gap-0.5">
                  <span className="text-[15px] leading-snug font-semibold break-words">{a.nom}</span>
                  {a.note ? <span className={`text-[13px] leading-snug ${a.aRegler ? "font-bold text-[#FF8A6B]" : "text-[var(--chat-texte)]/75"}`}>{a.note}</span> : null}
                </span>
                <span className="max-w-[42%] shrink-0 text-right text-[15px] font-extrabold tabular-nums">{a.quantite ?? ""}</span>
              </li>
            ))}
          </ul>
        )}
        {peut && takeoff ? <AjouterUnArticle occupe={occupe} onAjouter={(ligne) => void corriger({ action: "ajouter", ligne })} /> : null}
      </section>
    </div>
  );
}

/** Téléphone : « Mon chantier » par-dessus la conversation ; le retour du téléphone le ferme. */
export function FeuilleMonChantier({ onFermer, ...chantier }: ChantierEnDirect & { onFermer: () => void }) {
  useFermerAuRetour(true, onFermer);
  return (
    <div role="dialog" aria-modal="true" aria-label="Mon chantier" className="absolute top-0 left-0 z-10 flex h-full w-full flex-col lg:hidden" style={{ backgroundColor: COULEURS_CHAT.fond }}>
      <div className="flex shrink-0 items-center gap-2 border-b px-3 pt-[max(env(safe-area-inset-top),8px)] pb-2" style={{ borderColor: COULEURS_CHAT.trait }}>
        <h2 className="min-w-0 grow truncate pl-1 text-[17px] font-extrabold">Mon chantier</h2>
        <button type="button" onClick={onFermer} aria-label="Fermer mon chantier" className="pressable flex size-11 shrink-0 items-center justify-center rounded-full active:bg-[var(--chat-texte)]/10 focus-visible:outline-2">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <Contenu {...chantier} />
    </div>
  );
}

/** Ordinateur : « Mon chantier » à droite de la conversation, toujours là. */
export function PanneauMonChantier({ className = "", ...chantier }: ChantierEnDirect & { className?: string }) {
  return (
    <aside aria-label="Mon chantier" className={`hidden min-h-0 w-[420px] shrink-0 flex-col border-l min-[1440px]:w-[460px] lg:flex ${className}`} style={{ borderColor: COULEURS_CHAT.trait }}>
      <h2 className="shrink-0 px-5 pt-5 text-[18px] font-extrabold">Mon chantier</h2>
      <Contenu {...chantier} />
    </aside>
  );
}

export const lignesDuChantier = lignesDe;
