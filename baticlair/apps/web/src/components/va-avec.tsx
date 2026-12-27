"use client";

import { Check, ChevronDown, Info, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { usePiegeAFocus } from "@/lib/piege-a-focus";
import { figerLaPage } from "@/lib/figer-page";

/**
 * « VA AVEC » (Greg, 27 décembre 2026 : « une ardoise a forcément besoin de crochets : Mobiiz devrait le savoir et le
 * proposer »). La feuille qui s'ouvre dès qu'un matériau principal entre dans la liste : ses compléments, dimensionnés par le
 * moteur (serveur, aucun appel IA), une case par ligne, « Tout ajouter ». Rien n'entre dans la liste sans un toucher. Une cote
 * qui manque se tape en haut (la longueur du toit débloque le faîtage et les rives) et tout se recalcule.
 */
export type CleDeCote = "surface" | "longueur" | "pans" | "descentes" | "hauteur";
export interface ReglagesVaAvec {
  cotes?: Partial<Record<CleDeCote, number>>;
  reponses?: Record<string, string>;
  /** L'artisan a donné des m² de toit : le nombre d'ardoises suit le calcul (un autre crochet, un autre nombre). */
  parToit?: boolean;
}
export interface ArticleVaAvec {
  cle: string;
  designation: string;
  groupe: string;
  necessaire: boolean;
  quantite: string | null;
  unite: string;
  manque: CleDeCote | null;
  deja: boolean;
  note: string | null;
  infos: string[];
  modifiables: { texte: string; cle: string; choix: { label: string; value: string }[] }[];
  question?: { texte: string; cle: string; choix: { label: string; value: string }[] };
}
interface VaAvec {
  titre: string;
  materiau: { designation: string; quantite: string | null; unite: string | null; suit: boolean };
  alerte: { texte: string; surface?: number } | null;
  cotes: { cle: CleDeCote; valeur: number | null; deduite: boolean }[];
  articles: ArticleVaAvec[];
}
export interface LigneEnvoyee extends Omit<ReglagesVaAvec, "parToit"> {
  designation: string;
  qte: string | null;
  unite: string | null;
}

const chiffres = (s: string) => s.replace(/[^\d\s.,]/g, "");
const NOMS: Record<CleDeCote, { nom: string; unite: string; pour?: string }> = {
  surface: { nom: "Surface du toit", unite: "m²" },
  longueur: { nom: "Longueur", unite: "m" },
  pans: { nom: "Pans", unite: "" },
  descentes: { nom: "Descentes", unite: "" },
  hauteur: { nom: "Hauteur", unite: "m" },
};
const DEMANDE: Record<CleDeCote, string> = {
  surface: "Donne la surface du toit",
  longueur: "Donne la longueur du toit",
  pans: "Dis si le toit a un ou deux pans",
  descentes: "Donne le nombre de descentes",
  hauteur: "Donne la hauteur",
};
export const nombreLisible = (t: string) => {
  const n = Number(t.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n.toLocaleString("fr-FR").replace(/[  ]/g, " ") : t;
};

type Modifiable = ArticleVaAvec["modifiables"][number];
const plat = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Le choix en cours : sa réponse, sinon la valeur par défaut que la phrase nomme en premier (« Crochets de 11 cm, par défaut »). */
function choixActuel(m: Modifiable, reponse: string | undefined): string | null {
  if (reponse) return reponse;
  const phrase = plat(m.texte);
  const nommes = m.choix.map((x) => ({ v: x.value, i: phrase.indexOf(plat(x.label)) })).filter((x) => x.i >= 0);
  return nommes.sort((a, b) => a.i - b.i)[0]?.v ?? null;
}
/** Un choix déjà changé reste sous l'ⓘ, pour revenir dessus (le moteur ne le redit plus : ce n'est plus un défaut). */
function avecLesChoixFaits(vue: VaAvec, avant: VaAvec | null, reponses: Record<string, string>): VaAvec {
  return {
    ...vue,
    articles: vue.articles.map((a) => {
      const x = avant?.articles.find((y) => y.cle === a.cle);
      const faits = [...(x?.modifiables ?? []), ...(x?.question ? [x.question] : [])].filter((m) => reponses[m.cle] && !a.modifiables.some((y) => y.cle === m.cle));
      return faits.length ? { ...a, modifiables: [...faits.map((m) => ({ ...m, texte: `Ton choix : ${m.choix.find((x) => x.value === reponses[m.cle])?.label ?? reponses[m.cle]}` })), ...a.modifiables] } : a;
    }),
  };
}

/** Un complément déjà ajouté depuis cette feuille : sa ligne dans la liste, pour la remettre à jour quand le toit change. */
export interface DejaAjoute {
  index: number;
  designation: string;
  qte: string;
}
export type ArticleAjoute = { cle: string; designation: string; qte: string; unite: string };

export function FeuilleVaAvec({ ligne, liste, reglages, dejaAjoutes, onReglages, onMateriau, onAjouter, onFermer }: { ligne: LigneEnvoyee; liste: LigneEnvoyee[]; dejaAjoutes: Readonly<Record<string, DejaAjoute>>; reglages: ReglagesVaAvec; onReglages: (r: ReglagesVaAvec) => void; onMateriau: (quantite: string, unite: string) => void; onAjouter: (articles: ArticleAjoute[], mises: (ArticleAjoute & { index: number })[]) => void; onFermer: () => void }) {
  const [vue, setVue] = useState<VaAvec | null>(null);
  const [enCours, setEnCours] = useState(true);
  const [panne, setPanne] = useState(false);
  const [essai, setEssai] = useState(0);
  const [cochees, setCochees] = useState<ReadonlySet<string>>(new Set());
  const [siennes, setSiennes] = useState<Record<string, string>>({});
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [tape, setTape] = useState<Partial<Record<CleDeCote, string>>>({});
  const feuille = useRef<HTMLDivElement>(null);
  usePiegeAFocus(feuille, { onEchap: onFermer });
  useFermerAuRetour(true, onFermer);
  // La page de derrière ne défile pas sous la feuille.
  useEffect(() => figerLaPage(), []);

  const { cotes, reponses, parToit } = reglages;
  const demande = useMemo(
    () => JSON.stringify({ materiau: { designation: ligne.designation, ...(parToit && cotes?.surface ? { qte: String(cotes.surface), unite: "m² de toit" } : { qte: ligne.qte || null, unite: ligne.unite || null }), ...(cotes ? { cotes } : {}), ...(reponses ? { reponses } : {}) }, liste: liste.map((l) => ({ designation: l.designation, qte: l.qte || null, unite: l.unite || null })) }),
    [ligne, liste, cotes, reponses, parToit],
  );
  // Le nombre d'ardoises rendu par le calcul va sur la ligne ; il ne relance pas la demande (en m² de toit, c'est la surface qui compte).
  const surMateriau = useRef(onMateriau);
  const fermer = useRef(onFermer);
  useEffect(() => {
    surMateriau.current = onMateriau;
    fermer.current = onFermer;
  });
  const cle = demande.replace(/"liste":.*/, "");
  const derniere = useRef(demande);
  useEffect(() => {
    derniere.current = demande;
  }, [demande]);
  useEffect(() => {
    const c = new AbortController();
    const t = window.setTimeout(() => {
      setEnCours(true);
      api<{ vaAvec: VaAvec | null }>("/v1/catalogue/va-avec", { method: "POST", body: JSON.parse(derniere.current) as object, signal: c.signal }).then(
        (r) => {
          setEnCours(false);
          setPanne(false);
          if (!r.vaAvec) return fermer.current();
          const { vaAvec } = r;
          const faites = (JSON.parse(derniere.current) as { materiau: { reponses?: Record<string, string> } }).materiau.reponses ?? {};
          setVue((v) => avecLesChoixFaits(vaAvec, v, faites));
          if (r.vaAvec.materiau.suit && r.vaAvec.materiau.quantite) surMateriau.current(r.vaAvec.materiau.quantite, r.vaAvec.materiau.unite ?? "");
        },
        () => {
          if (c.signal.aborted) return;
          setEnCours(false);
          setPanne(true);
        },
      );
    }, essai || cle ? 250 : 0);
    return () => {
      window.clearTimeout(t);
      c.abort();
    };
  }, [cle, essai]);

  const quantiteDe = (a: ArticleVaAvec) => (a.quantite ?? (siennes[a.cle] ?? "").trim()) || null;
  const libres = (vue?.articles ?? []).filter((a) => !a.deja);
  const complets = libres.filter((a) => a.necessaire && quantiteDe(a));
  const choisis = libres.filter((a) => cochees.has(a.cle));
  // Rien de coché, ou seulement des oublis : « Tout ajouter » prend l'indispensable, plus ce qui est coché. Dès qu'une ligne
  // de « Il te faut » est cochée, l'artisan choisit lui-même : seulement ses cases.
  const enPlus = choisis.length > 0 && complets.length > 0 && choisis.every((a) => !a.necessaire);
  const aAjouter = choisis.length && !enPlus ? choisis : [...complets, ...choisis];
  const aAttendre = libres.filter((a) => a.necessaire && !quantiteDe(a) && !a.manque);
  // Le toit a changé depuis l'ajout : les lignes déjà dans la liste se remettent à jour, d'un toucher.
  const mises = (vue?.articles ?? []).flatMap((a) => {
    const d = dejaAjoutes[a.cle];
    return d && a.quantite && (d.qte !== a.quantite || d.designation !== a.designation) ? [{ cle: a.cle, index: d.index, designation: a.designation, qte: a.quantite, unite: a.unite }] : [];
  });
  const cocher = (k: string) => {
    // Un dauphin remplace le bas du tuyau : coché, les tubes se recomptent.
    if (k === "dauphin") {
      const suite = { ...reponses };
      if (cochees.has(k)) delete suite["param:dauphin"];
      else suite["param:dauphin"] = "1";
      onReglages({ ...reglages, reponses: suite });
    }
    setCochees((c) => { const n = new Set(c); if (!n.delete(k)) n.add(k); return n; });
  };
  const envoi = (l: ArticleVaAvec[]) => onAjouter(l.map((a) => ({ cle: a.cle, designation: a.designation, qte: quantiteDe(a) ?? "", unite: a.unite })), mises);
  const poserCote = (k: CleDeCote, v: string) => {
    setTape((t) => ({ ...t, [k]: v }));
    const n = Number(v.replace(/\s/g, "").replace(",", "."));
    const suite = { ...cotes };
    if (Number.isFinite(n) && n > 0) suite[k] = n;
    // Une case vidée ou à zéro : le dernier calcul reste, la valeur d'avant revient si l'artisan n'en met pas d'autre.
    else if (k === "surface" || v.trim()) return;
    else delete suite[k];
    onReglages({ ...reglages, cotes: suite });
  };
  const allerALaCote = (k: CleDeCote) => {
    const champ = feuille.current?.querySelector<HTMLInputElement>(`[data-cote="${k}"]`);
    champ?.scrollIntoView({ block: "center" });
    champ?.focus();
  };
  const quitterCote = (k: CleDeCote) => {
    const n = Number((tape[k] ?? "1").replace(/\s/g, "").replace(",", "."));
    if (!(n > 0)) setTape((t) => { const s = { ...t }; delete s[k]; return s; });
  };
  const changer = (k: string, v: string) => onReglages({ ...reglages, reponses: { ...reponses, [k]: v } });
  const manquante = vue?.cotes.find((c) => c.valeur === null && libres.some((a) => a.manque === c.cle))?.cle ?? null;

  const rangee = (a: ArticleVaAvec) => {
    const q = quantiteDe(a);
    const coche = cochees.has(a.cle);
    const details = a.infos.length > 0 || a.modifiables.length > 0;
    const deplie = ouvert === a.cle;
    const mise = mises.find((m) => m.cle === a.cle);
    // Un nom long (« Crochets d'ardoise inox à pointe standard, longueur 13 cm ») tenait sur 4 lignes à côté de sa quantité.
    const long = a.designation.length > 24;
    const quantite = q && a.quantite && !a.deja ? { n: nombreLisible(q), u: a.unite } : null;
    return (
      <li key={a.cle} className={`flex flex-col rounded-2xl border ${coche ? "border-accent" : "border-line"} bg-surface`}>
        <div className="flex items-stretch">
          <button type="button" role="checkbox" aria-checked={a.deja || coche} aria-label={`${a.designation}${q ? `, ${nombreLisible(q)} ${a.unite}` : ""}${a.deja ? ", déjà dans ta liste" : ""}`} disabled={a.deja} onClick={() => (a.manque ? allerALaCote(a.manque) : cocher(a.cle))} className="pressable flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pr-1 pl-3 text-left">
            <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-md border-2 ${coche || a.deja ? "border-accent bg-accent text-on-accent" : "border-line"}`}>
              {coche || a.deja ? <Check size={16} strokeWidth={3} /> : null}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[15px] leading-snug font-semibold break-words">{a.designation}</span>
              {a.deja ? <span className={`text-[13px] ${mise ? "font-semibold text-accent-text" : "text-muted"}`}>{mise ? `À mettre à jour : ${nombreLisible(dejaAjoutes[a.cle]!.qte)} → ${nombreLisible(mise.qte)} ${mise.unite}` : "Déjà dans ta liste"}</span> : a.manque ? <span className="text-[13px] font-semibold text-accent-text underline underline-offset-2">{DEMANDE[a.manque]}</span> : a.note ? <span className="text-[13px] text-muted">{a.note}</span> : null}
              {/* Sur un très petit écran, ou sous un nom long sur téléphone, la quantité passe sous le nom : il garde toute la largeur. */}
              {quantite ? <span className={`text-[14px] text-muted tabular-nums ${long ? "sm:hidden" : "min-[360px]:hidden"}`}><strong className="text-[16px] text-ink">{quantite.n}</strong> {quantite.u}</span> : null}
            </span>
            {quantite ? (
              <span className={`hidden shrink-0 flex-col items-end pl-1 tabular-nums ${long ? "sm:flex" : "min-[360px]:flex"}`}>
                <span className="text-[17px] leading-tight font-extrabold">{quantite.n}</span>
                <span className="max-w-[6.5rem] text-right text-[13px] leading-tight text-muted">{quantite.u}</span>
              </span>
            ) : null}
          </button>
          {details && !a.deja ? (
            <button type="button" onClick={() => setOuvert(deplie ? null : a.cle)} aria-expanded={deplie} aria-label={`Le calcul : ${a.designation}`} className="pressable grid w-11 shrink-0 place-items-center text-muted">
              {deplie ? <ChevronDown size={18} aria-hidden="true" className="rotate-180" /> : <Info size={18} aria-hidden="true" />}
            </button>
          ) : (
            <span className="w-11 shrink-0" aria-hidden="true" />
          )}
        </div>
        {a.question && !a.deja ? (
          <div role="group" aria-label={a.question.texte} className="flex flex-wrap items-center gap-2 px-3 pb-3 pl-12">
            <span className="w-full text-[14px] font-semibold">{a.question.texte}</span>
            {a.question.choix.map((x) => (
              <button key={x.value} type="button" onClick={() => changer(a.question!.cle, x.value)} className="pressable min-h-11 rounded-full border border-line px-4 text-[14px] font-semibold">
                {x.label}
              </button>
            ))}
          </div>
        ) : null}
        {!a.quantite && !a.manque && !a.deja ? (
          <label className="flex items-center gap-2 px-3 pb-3 pl-12 text-[14px]">
            <input inputMode="decimal" autoComplete="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" value={siennes[a.cle] ?? ""} onChange={(e) => { const v = chiffres(e.target.value); setSiennes((s) => ({ ...s, [a.cle]: v })); if (v.trim() && !coche) cocher(a.cle); }} placeholder="Combien ?" aria-label={`Quantité de ${a.designation}`} className="min-h-11 w-28 rounded-xl border border-line bg-white px-3 text-[16px] text-[#111111]" />
            <span className="text-muted">{a.unite}</span>
          </label>
        ) : null}
        {deplie ? (
          <div className="flex flex-col gap-2 border-t border-line px-3 py-3 text-[14px]">
            {a.infos.filter((i) => !a.modifiables.some((m) => m.texte === i)).map((i) => <p key={i} className="text-muted">{i}</p>)}
            {a.modifiables.map((m) => {
              const actuel = choixActuel(m, reponses?.[m.cle]);
              return (
              <div key={m.cle} className="flex flex-col gap-1.5">
                <p className="font-semibold">{m.texte}</p>
                <div className="flex flex-wrap gap-2">
                  {m.choix.map((x) => (
                    <button key={x.value} type="button" aria-pressed={actuel === x.value} onClick={() => changer(m.cle, x.value)} className={`pressable min-h-11 rounded-full border px-4 text-[14px] font-semibold ${actuel === x.value ? "border-accent bg-accent text-on-accent" : "border-line"}`}>
                      {x.label}
                    </button>
                  ))}
                </div>
              </div>
              );
            })}
          </div>
        ) : null}
      </li>
    );
  };

  const necessaires = (vue?.articles ?? []).filter((a) => a.necessaire);
  const oublis = (vue?.articles ?? []).filter((a) => !a.necessaire);
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[70] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label={vue?.titre ?? "Va avec"} aria-busy={enCours} onClick={(e) => e.stopPropagation()} className="feuille-monte flex max-h-[min(94dvh,100%)] w-full max-w-xl flex-col rounded-t-[28px] bg-ground text-ink lg:max-h-[min(88dvh,100%)] lg:rounded-[28px]">
        <div className="flex shrink-0 items-start justify-between gap-3 px-4 pt-4 pb-2">
          <div className="min-w-0">
            <h2 className="text-[21px] leading-tight font-extrabold tracking-[-0.02em]">{vue?.titre ?? "Va avec…"}</h2>
            {vue?.materiau.quantite ? (
              <p className="text-[14px] text-muted">
                {nombreLisible(vue.materiau.quantite)} {vue.materiau.unite} dans ta liste
              </p>
            ) : null}
          </div>
          <button data-focus-initial type="button" onClick={onFermer} aria-label="Fermer" className="pressable -mt-1 grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4">
          {!vue ? (
            panne ? (
              <div role="alert" className="flex flex-col gap-3 py-6 text-[15px]">
                <p>Je n&apos;ai pas pu calculer ce qui va avec. Ton matériau est bien dans ta liste.</p>
                <button type="button" onClick={() => setEssai((n) => n + 1)} className="pressable min-h-12 rounded-full border border-line px-5 font-semibold">
                  Réessayer
                </button>
              </div>
            ) : (
              <p role="status" className="py-10 text-center text-[15px] text-muted">Je calcule ce qui va avec…</p>
            )
          ) : (
            <>
              {vue.cotes.length ? (
                <div data-sans-revelation className="flex flex-wrap gap-2">
                  {vue.cotes.map((c) =>
                    c.cle === "pans" ? (
                      <div key={c.cle} role="group" aria-label="Pans du toit" className="flex min-h-14 items-center rounded-2xl border border-line bg-surface p-1">
                        {[1, 2].map((n) => (
                          <button key={n} type="button" aria-pressed={c.valeur === n} onClick={() => poserCote("pans", String(n))} className={`pressable min-h-11 rounded-xl px-3 text-[14px] font-semibold ${c.valeur === n ? "bg-accent text-on-accent" : ""}`}>
                            {n} pan{n > 1 ? "s" : ""}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <label key={c.cle} className={`flex min-h-14 flex-1 basis-32 flex-col justify-center rounded-2xl border-2 bg-surface px-3 pt-1.5 text-[13px] ${manquante === c.cle ? "border-accent" : "border-line"}`}>
                        <span className="leading-tight text-muted">{c.cle === "longueur" && vue.cotes.some((x) => x.cle === "pans") ? "Longueur du toit" : NOMS[c.cle].nom}</span>
                        <span className="flex items-center gap-1.5">
                        <input data-cote={c.cle} inputMode="decimal" autoComplete="off" data-1p-ignore="true" data-lpignore="true" data-form-type="other" value={tape[c.cle] ?? (c.valeur === null ? "" : String(c.valeur).replace(".", ","))} onChange={(e) => poserCote(c.cle, chiffres(e.target.value))} onBlur={() => quitterCote(c.cle)} placeholder="Combien ?" aria-label={c.cle === "surface" ? "Surface du toit en m²" : c.cle === "longueur" ? "Longueur en mètres" : c.cle === "hauteur" ? "Hauteur en mètres" : "Nombre de descentes"} className="min-h-8 w-full min-w-10 bg-transparent text-[17px] font-bold outline-none placeholder:font-normal placeholder:text-muted" />
                        <span className="text-[14px] text-muted">{NOMS[c.cle].unite}</span>
                        </span>
                      </label>
                    ),
                  )}
                </div>
              ) : null}
              {vue.alerte ? (
                <div role="status" className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-[14px]">
                  <p className="flex gap-2 font-semibold"><span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-[#E07B00]" />{vue.alerte.texte}</p>
                  {vue.alerte.surface ? (
                    <button type="button" onClick={() => { setTape({}); onReglages({ ...reglages, cotes: { ...cotes, surface: vue.alerte!.surface! } }); }} className="pressable min-h-11 rounded-full bg-accent px-4 text-[14px] font-bold text-on-accent">
                      Oui, {vue.alerte.surface} m² de toit
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div className={`flex flex-col gap-4 transition-opacity duration-150 ${enCours ? "opacity-60" : ""}`}>
                {necessaires.length ? (
                  <section aria-label="Il te faut" className="flex flex-col gap-2">
                    <h3 className="text-[16px] font-extrabold">Il te faut</h3>
                    <ul className="flex flex-col gap-2">{necessaires.map(rangee)}</ul>
                  </section>
                ) : null}
                {oublis.length ? (
                  <section aria-label="Souvent oublié" className="flex flex-col gap-2">
                    <h3 className="text-[16px] font-extrabold">Souvent oublié</h3>
                    <ul className="flex flex-col gap-2">{oublis.map(rangee)}</ul>
                  </section>
                ) : null}
              </div>
            </>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-2 border-t border-line px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          {aAttendre.length ? <p className="text-[13px] text-muted">Il manque la quantité : {aAttendre.map((a) => a.designation.toLowerCase()).join(", ")}.</p> : null}
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => (enPlus ? envoi(choisis) : onFermer())} className="pressable min-h-13 rounded-full px-3 text-[15px] font-semibold text-muted">
              {enPlus ? `Juste ${choisis.length}` : "Plus tard"}
            </button>
            <button type="button" disabled={(!aAjouter.length && !mises.length) || enCours} onClick={() => envoi(aAjouter)} className="pressable min-h-13 flex-1 rounded-full bg-accent px-4 text-[16px] font-bold text-on-accent disabled:opacity-50">
              {!aAjouter.length ? (mises.length ? `Mettre à jour · ${mises.length}` : "Coche ce qu'il te faut") : mises.length ? `Ajouter ${aAjouter.length}, mettre à jour ${mises.length}` : choisis.length && !enPlus ? `Ajouter ${choisis.length} article${choisis.length > 1 ? "s" : ""}` : `Tout ajouter · ${aAjouter.length}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
