"use client";

import { ArrowLeft, ChevronDown, List, ListChecks, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type Quantitatif } from "@/lib/api";
import { useBrouillon } from "@/lib/brouillon";
import { CatalogueListes, chiffres, M2_DE_TOIT, type LigneChoisie } from "./catalogue-listes";
import { NouveauQuantitatif } from "./nouveau-quantitatif";
import { INPUT } from "./ui";
import { FeuilleVaAvec, nombreLisible, type ArticleAjoute, type DejaAjoute, type LigneEnvoyee, type ReglagesVaAvec } from "./va-avec";
import { figerLaPage } from "../lib/figer-page";

/**
 * « SAISIR MA LISTE » (Greg, 31 octobre 2026 : « réutilise exactement le mécanisme de sélection de l'achat groupé ») : le
 * même sélecteur (`CatalogueListes`, mode « liste ») — métier, recherche, familles, formats —, SANS la logique de l'achat
 * groupé : ni groupe, ni participation, ni négoce, ni envoi, ni crédit. On ajoute les matériaux un par un (« Ajouter ce
 * matériau ») ; chaque ligne reste modifiable (désignation, caractéristiques, quantité, unité) ; le bouton du bas crée LA
 * LISTE et ouvre l'éditeur habituel. Le métier oriente les familles sans empêcher un autre métier ; ce qui est tapé
 * s'ajoute tel quel. Les lignes sont gardées (brouillon serveur) : changer de métier, de famille ou revenir ne perd rien.
 */
export interface LigneSaisie {
  designation: string;
  precision: string;
  qte: string;
  unite: string;
  cle?: string;
  /** la ligne vient d'une proposition de Mobiiz que l'artisan a acceptée ; elle le dit tant qu'il ne l'a pas modifiée. */
  origine?: "mobiiz";
  /** « Va avec » (Greg, 27 décembre 2026) : ce matériau en appelle d'autres ; les cotes et les choix dits dans sa feuille. */
  va?: ReglagesVaAvec;
  /** Ajoutée depuis « Va avec » ou « Pour ton chantier » : calculée par le moteur, choisie par l'artisan. */
  complement?: true;
  /** Le matériau et le complément qui l'ont comptée : elle se remet à jour avec lui, tant que l'artisan n'y touche pas. */
  auto?: { de: string; cle: string };
  /** La quantité du matériau a changé à la main : ce qui va avec est à revoir. */
  aRevoir?: true;
}
/** Le mot après un ajout ou un retrait ; `avec` : le matériau retiré, dont les compléments restent. */
interface Annonce {
  texte: string;
  avec?: string;
}
const positif = (t: string) => Number(t.replace(/\s/g, "").replace(",", ".")) > 0;

const UNITES = ["", "pièces", "m", "m²", "m³", "kg", "sacs", "rouleaux", "palettes", "boîtes", "litres", "pots"];

const sansOrigine = (l: LigneSaisie): LigneSaisie => {
  const reste = { ...l };
  delete reste.origine;
  delete reste.auto;
  return reste;
};

/** La quantité change à la main : les m² de toit donnés avant ne valent plus. */
const sansToit = (l: LigneSaisie): LigneSaisie => {
  if (!l.va) return l;
  const cotes = { ...l.va.cotes };
  // La cote qui commandait la quantité (le toit, la longueur de gouttière, les descentes) ne vaut plus.
  if (cotes.surface) delete cotes.surface;
  else delete cotes.longueur;
  if (/^(?:tube|tuyau)/i.test(l.designation)) {
    delete cotes.descentes;
    delete cotes.hauteur;
  }
  return { ...l, aRevoir: true, va: { ...(l.va.reponses ? { reponses: l.va.reponses } : {}), cotes } };
};
const envoyer = (l: LigneSaisie): LigneEnvoyee => ({ designation: l.designation, qte: positif(l.qte) ? l.qte.trim() : null, unite: l.unite.trim() || null, ...(l.va?.cotes ? { cotes: l.va.cotes } : {}), ...(l.va?.reponses ? { reponses: l.va.reponses } : {}) });

/**
 * LISTE COMPOSÉE AU CATALOGUE (Greg, 27 décembre 2026) : dès que l'artisan a choisi ses compléments, ou que chaque ligne est
 * un article du catalogue avec sa quantité, la liste part TELLE QUELLE : ni relue, ni recalculée, aucune question, rien
 * d'ajouté dans son dos. Une liste écrite à la main garde la lecture de Mobiiz.
 */
export const listeFinale = (lignes: readonly LigneSaisie[]) => lignes.some((l) => l.complement) || (lignes.length > 0 && lignes.every((l) => l.cle && positif(l.qte)));

export function boutonSaisie(n: number, pourGroupe = false): string {
  // Recette du 18 novembre 2026 : sur le chemin « Besoin groupé », on ne crée pas une liste, on continue vers la publication.
  if (pourGroupe) return n === 0 ? "Ajoute un matériau pour continuer" : `Continuer · ${n} matériau${n > 1 ? "x" : ""}`;
  // Greg, 1er novembre 2026 : « Créer ma liste avec N matériaux » (le bouton crée la liste et ouvre l'éditeur).
  // Direction A (Greg, 12 novembre 2026) : le quantitatif est le document, la liste est son contenu.
  return n === 0 ? "Ajoute un matériau pour créer le quantitatif" : n === 1 ? "Créer le quantitatif · 1 matériau" : `Créer le quantitatif · ${n} matériaux`;
}

export function SaisirMaListe({ onFermer, versListe = (id) => `/chantiers/${id}`, pourGroupe = false, avis }: { onFermer: () => void; /** Une phrase en tête (l'IA indisponible, Greg, 13 décembre 2026). */ avis?: string; /** Où mène la liste une fois créée (par défaut, sa fiche). */ versListe?: (projetId: string) => string; /** Le chemin « Publier un besoin groupé ». */ pourGroupe?: boolean }) {
  const router = useRouter();
  const b = useBrouillon<{ lignes: LigneSaisie[] }>(
    "liste:saisie",
    { type: "liste", url: "/chantiers/nouveau?liste=1", titre: (d) => `Ta liste · ${d.lignes.length} matériau${d.lignes.length > 1 ? "x" : ""}`, vide: (d) => d.lignes.length === 0 },
    { lignes: [] },
  );
  const lignes = b.donnees.lignes;
  const setLignes = (f: (l: LigneSaisie[]) => LigneSaisie[]) => b.modifier((d) => ({ ...d, lignes: f(d.lignes) }));
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [quitter, setQuitter] = useState(false);
  const [annonce, setAnnonce] = useState<Annonce | null>(null);
  /** Un double toucher ne traverse pas : le second n'atteint ni « Créer le quantitatif », ni la feuille qui vient de s'ouvrir. */
  const [bouclier, setBouclier] = useState(false);
  const proteger = () => {
    setBouclier(true);
    window.setTimeout(() => setBouclier(false), 500);
  };
  const basDeListe = useRef<HTMLDivElement>(null);
  // Direction A (Greg, 12 novembre 2026) : l'aide de Mobiiz s'ouvre par-dessus la liste en cours, qui ne bouge pas.
  const [aide, setAide] = useState(false);
  /** La ligne dont la feuille « Va avec » est ouverte, et celle dont on modifie les détails. */
  const [vaAvec, setVaAvec] = useState<number | null>(null);
  const [modifiee, setModifiee] = useState<number | null>(null);
  /** La case « Combien ? » d'une ligne sans quantité reste en place pendant qu'on y tape. */
  const [enSaisie, setEnSaisie] = useState<number | null>(null);
  /** « Tout ajouter » se défait d'un toucher : les lignes d'avant. */
  const [annuler, setAnnuler] = useState<LigneSaisie[] | null>(null);

  // Un brouillon de l'ancien « Écris ta liste » (« liste:nouvelle ») est repris ici une fois : ses lignes ne se perdent pas.
  const pret = b.pret;
  useEffect(() => {
    if (!pret || lignes.length > 0) return;
    let vivant = true;
    void api<{ brouillon: { donnees: { lignes?: { libelle: string; quantite: string; unite: string }[] } } | null }>(`/v1/brouillons/un?cle=${encodeURIComponent("liste:nouvelle")}`)
      .then((r) => {
        const anciennes = r.brouillon?.donnees.lignes ?? [];
        if (!vivant || anciennes.length === 0) return;
        b.modifier((d) => ({ ...d, lignes: [...d.lignes, ...anciennes.map((l) => ({ designation: l.libelle, precision: "", qte: l.quantite ?? "", unite: l.unite ?? "" }))] }));
        // Les lignes sont passées dans « liste:saisie » (gardé sur le serveur) : l'ancien brouillon n'a plus lieu d'être.
        void api(`/v1/brouillons?cle=${encodeURIComponent("liste:nouvelle")}`, { method: "DELETE" }).catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pret]);

  // Plein écran : la page derrière est figée, la barre du menu ne recouvre rien (CLAUDE.md).
  useEffect(() => {
    const avant = figerLaPage();
    return () => {
      avant();
    };
  }, []);

  const ajouter = (l: LigneChoisie) => {
    const qte = positif(l.qte) ? l.qte.trim() : "";
    const enToit = l.unite === M2_DE_TOIT;
    const surface = enToit ? Number(qte.replace(/\s/g, "").replace(",", ".")) : 0;
    const va: ReglagesVaAvec | null = l.vaAvec ? (surface > 0 ? { parToit: true, cotes: { surface } } : {}) : null;
    proteger();
    // Le même article une seconde fois : une seule ligne, les quantités s'additionnent (ou les surfaces de toit).
    const i = lignes.findIndex((x) => x.designation === l.designation && !x.complement && (enToit ? !!x.va?.cotes?.surface : x.unite === l.unite && !x.va?.cotes?.surface && positif(x.qte)));
    if (i >= 0 && qte) {
      setAnnuler(lignes);
      setAnnonce({ texte: `« ${l.designation} » était déjà dans ta liste : j'ai additionné.` });
      const total = (a: number, b: string) => Math.round((a + Number(b.replace(/\s/g, "").replace(",", "."))) * 100) / 100;
      setLignes((ls) => ls.map((x, j) => (j !== i ? x : enToit ? { ...x, va: { ...x.va, cotes: { ...x.va!.cotes, surface: total(x.va!.cotes!.surface!, qte) } } } : { ...sansToit(x), qte: String(total(Number(x.qte.replace(/\s/g, "").replace(",", ".")), qte)).replace(".", ",") })));
      if (va && !pourGroupe) setVaAvec(i);
      return;
    }
    // Un besoin groupé n'a qu'un article : ses compléments n'y sont pas proposés.
    if (va && !pourGroupe) setVaAvec(lignes.length);
    setLignes((ls) => [...ls, { designation: l.designation, precision: "", qte, unite: enToit ? (surface > 0 ? "m²" : "pièces") : l.unite, ...(l.cle ? { cle: l.cle } : {}), ...(va ? { va } : {}) }]);
    setAnnuler(null);
    setAnnonce({ texte: `« ${l.designation} » est dans ta liste.` });
  };
  /** Les compléments choisis, et les lignes déjà là qui se remettent à jour ; `de` : le matériau qui les appelle. */
  const ajouterComplements = (de: string, articles: ArticleAjoute[], mises: (ArticleAjoute & { index: number })[] = []) => {
    setAnnuler(lignes);
    proteger();
    setLignes((ls) => [
      ...ls.map((x, i) => {
        const m = mises.find((y) => y.index === i);
        const suite = m ? { ...x, designation: m.designation, qte: m.qte, unite: m.unite } : { ...x };
        if (x.designation === de) delete suite.aRevoir;
        return suite;
      }),
      ...articles.map((a) => ({ designation: a.designation, precision: "", qte: a.qte, unite: a.unite, complement: true as const, auto: { de, cle: a.cle } })),
    ]);
    const n = articles.length;
    const m = mises.length;
    setAnnonce({ texte: [n > 1 ? `${n} articles ajoutés à ta liste.` : n ? `« ${articles[0]!.designation} » est dans ta liste.` : "", m ? `${m} ligne${m > 1 ? "s" : ""} mise${m > 1 ? "s" : ""} à jour.` : ""].filter(Boolean).join(" ") });
  };
  const retirer = (i: number) => {
    const l = lignes[i]!;
    const suivent = lignes.some((x) => x.auto?.de === l.designation);
    setAnnuler(lignes);
    setModifiee(null);
    setLignes((ls) => ls.filter((_, j) => j !== i));
    setAnnonce({ texte: `« ${l.designation} » est retiré de ta liste.`, ...(suivent ? { avec: l.designation } : {}) });
  };
  /** Une surface de toit qui n'a pas encore son nombre de pièces (feuille refermée trop vite) : le moteur le donne. */
  const compter = async (l: LigneSaisie): Promise<LigneSaisie> => {
    const surface = l.va?.cotes?.surface;
    if (!l.va?.parToit || !surface || l.unite !== "m²") return l;
    const r = await api<{ vaAvec: { materiau: { quantite: string | null; unite: string | null; suit: boolean } } | null }>("/v1/catalogue/va-avec", { method: "POST", body: { materiau: { designation: l.designation, qte: String(surface), unite: M2_DE_TOIT, cotes: l.va.cotes, ...(l.va.reponses ? { reponses: l.va.reponses } : {}) }, liste: [] } }).catch(() => null);
    const m = r?.vaAvec?.materiau;
    return m?.suit && m.quantite ? { ...l, qte: m.quantite, unite: m.unite ?? "pièces" } : l;
  };
  const fermerVaAvec = () => {
    const i = vaAvec;
    setVaAvec(null);
    proteger();
    const l = i === null ? undefined : lignes[i];
    if (l && l.unite === "m²" && l.va?.parToit) void compter(l).then((c) => c !== l && setLignes((ls) => ls.map((x) => (x.designation === l.designation && x.unite === "m²" ? { ...x, qte: c.qte, unite: c.unite } : x))));
  };
  const modifierLigne = (i: number, f: (l: LigneSaisie) => LigneSaisie) => {
    setAnnuler(null);
    setLignes((ls) => ls.map((x, j) => (j === i ? f(x) : x)));
  };

  async function creer() {
    if (lignes.length === 0) return;
    setPending(true);
    setErreur(null);
    try {
      const finales = pourGroupe ? lignes : await Promise.all(lignes.map(compter));
      const q = await api<Quantitatif>("/v1/quantitatifs?ecran=1", {
        method: "POST",
        body: { ...(!pourGroupe && listeFinale(finales) ? { telleQuelle: true } : {}), lignes: finales.map((l) => ({ libelle: l.designation.trim(), quantite: positif(l.qte) ? l.qte.trim() : null, unite: l.unite.trim() || null, ...(l.cle || l.complement ? { duCatalogue: true } : {}) })) },
      });
      // Les caractéristiques et précisions : sur la ligne, comme une précision de la liste (rien d'inventé).
      const aPreciser = lignes.some((l) => l.precision.trim());
      const ecran = !aPreciser ? null : (q.ecran ?? (await api<Quantitatif>(`/v1/quantitatifs/${encodeURIComponent(q.id)}?ecran=1`).catch(() => null))?.ecran);
      if (ecran) {
        const parPosition = [...ecran.lines].sort((a, c) => a.position - c.position);
        for (const [i, l] of lignes.entries()) {
          const p = l.precision.trim();
          const ligne = parPosition[i];
          const item = ligne ? ecran.purchase.toBuy.find((x) => x.lineIds.includes(ligne.id)) : undefined;
          if (p && item) await api(`/v1/quantitatifs/${encodeURIComponent(q.id)}/corrections`, { method: "POST", body: { action: "preciser", id: item.key, precision: p } }).catch(() => undefined);
        }
      }
      b.effacer();
      router.push(versListe(q.projetId));
    } catch (e) {
      setErreur(e instanceof ApiError && e.message ? e.message : "La liste n'est pas créée. Réessaie dans un instant.");
      setPending(false);
    }
  }

  const aPreciser = lignes.filter((l) => !positif(l.qte)).length;
  const listeEnCours = (
          <section aria-label="Ma liste en cours" className="flex flex-col gap-2">
            <h3 className="text-[13px] font-semibold tracking-[0.06em] text-muted uppercase">
              Ma liste · {lignes.length}
              {aPreciser > 0 ? <span className="ml-2 rounded-full bg-[#FFE9D6] px-2 py-0.5 text-[12px] font-bold tracking-normal text-[#8A3D06] normal-case">{aPreciser} à préciser</span> : null}
            </h3>
            {/* Une ligne par article (Greg, 27 décembre 2026) : dix compléments d'un coup ne font plus dix grandes cartes ; un
                toucher ouvre ses détails. RÈGLE CHANGÉE : avant, les quatre champs de chaque ligne toujours dépliés. */}
            <ul className="flex flex-col gap-2">
              {lignes.map((l, i) => {
                const ouverte = modifiee === i;
                return (
                  <li key={i} className="flex flex-col rounded-2xl border border-line bg-surface">
                    <div className="flex items-center gap-1 pr-1 pl-3">
                      <button type="button" aria-expanded={ouverte} aria-label={`Modifier ${l.designation}`} onClick={() => setModifiee(ouverte ? null : i)} className="pressable flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2 text-left">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-[15px] leading-snug font-semibold break-words">{l.designation}</span>
                          {l.precision.trim() ? <span className="text-[13px] text-muted">{l.precision}</span> : null}
                          {l.origine === "mobiiz" ? <span className="text-[13px] font-semibold text-[#8A3D06]">Proposé par Mobiiz · vérifie et complète</span> : null}
                        </span>
                        {positif(l.qte) && enSaisie !== i ? (
                          <span className="flex shrink-0 flex-col items-end tabular-nums">
                            <span className="text-[17px] leading-tight font-extrabold">{nombreLisible(l.qte)}</span>
                            <span className="max-w-[6.5rem] text-right text-[13px] leading-tight text-muted">{l.unite}</span>
                          </span>
                        ) : null}
                        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-muted transition-transform duration-150 ${ouverte ? "rotate-180" : ""}`} />
                      </button>
                      <button type="button" aria-label={`Retirer ${l.designation}`} onClick={() => retirer(i)} className="pressable grid size-11 shrink-0 place-items-center rounded-full text-muted">
                        <X size={19} aria-hidden="true" />
                      </button>
                    </div>
                    {(!positif(l.qte) || enSaisie === i) && !ouverte ? (
                      <label className="flex items-center gap-2 px-3 pb-3">
                        <input inputMode="decimal" autoComplete="off" value={l.qte} placeholder="Combien ?" aria-label={`Quantité de ${l.designation}`} onFocus={() => setEnSaisie(i)} onBlur={() => setEnSaisie(null)} onChange={(e) => modifierLigne(i, (x) => sansToit({ ...sansOrigine(x), qte: chiffres(e.target.value) }))} className={`${INPUT} max-w-32`} />
                        <span className="text-[14px] text-muted">{l.unite}</span>
                        {positif(l.qte) ? null : <span className="ml-auto rounded-full bg-[#FFE9D6] px-2.5 py-0.5 text-[13px] font-bold text-[#8A3D06]">Quantité à préciser</span>}
                      </label>
                    ) : null}
                    {ouverte ? (
                      <div className="flex flex-col gap-2 border-t border-line p-3">
                        <div className="flex gap-2">
                          <label className="flex w-36 flex-col gap-1 text-[13px] font-semibold text-muted">
                            Quantité
                            <input inputMode="decimal" value={l.qte} placeholder="À préciser" aria-label={`Quantité de ${l.designation}`} onChange={(e) => modifierLigne(i, (x) => sansToit({ ...sansOrigine(x), qte: chiffres(e.target.value) }))} className={INPUT} />
                          </label>
                          <label className="flex min-w-0 grow flex-col gap-1 text-[13px] font-semibold text-muted">
                            Unité
                            <select value={l.unite} aria-label={`Unité de ${l.designation}`} onChange={(e) => modifierLigne(i, (x) => ({ ...x, unite: e.target.value }))} className={INPUT}>
                              {[...new Set([...UNITES, l.unite])].map((u) => (
                                <option key={u} value={u}>
                                  {u || "À préciser"}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
                          Désignation
                          <input value={l.designation} onChange={(e) => modifierLigne(i, (x) => ({ ...sansOrigine(x), designation: e.target.value }))} className={INPUT} />
                        </label>
                        <label className="flex flex-col gap-1 text-[13px] font-semibold text-muted">
                          Caractéristiques ou précision
                          <input value={l.precision} placeholder="Teinte, dimensions, finition… (facultatif)" onChange={(e) => modifierLigne(i, (x) => ({ ...x, precision: e.target.value }))} className={INPUT} />
                        </label>
                        <button type="button" onClick={() => setModifiee(null)} className="pressable min-h-12 rounded-full bg-ink text-[15px] font-bold text-white">
                          C&apos;est bon
                        </button>
                      </div>
                    ) : null}
                    {l.va && !pourGroupe ? (
                      <button type="button" onClick={() => setVaAvec(i)} className="pressable flex min-h-11 items-center gap-2 border-t border-line px-3 text-left text-[14px] font-semibold">
                        <ListChecks size={18} aria-hidden="true" className="shrink-0" /> {l.aRevoir && lignes.some((x) => x.auto?.de === l.designation) ? <span className="text-accent-text">La quantité a changé : mettre à jour ce qui va avec</span> : "Voir ce qui va avec"}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
  );

  const message = annonce ? (
    <div className="flex flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-surface px-4 text-ink">
      <p role="status" className="min-w-0 flex-1 py-2.5 text-[14px] leading-snug font-semibold">
        {annonce.texte}
      </p>
      {annuler ? (
        <button type="button" onClick={() => { const avant = annuler; setLignes(() => avant); setAnnuler(null); setAnnonce(null); }} className="pressable min-h-11 text-[14px] font-semibold underline underline-offset-4">
          Annuler
        </button>
      ) : null}
      {annonce.avec ? (
        <button type="button" onClick={() => { const de = annonce.avec; setLignes((ls) => ls.filter((x) => x.auto?.de !== de)); setAnnonce({ texte: "Tout ce qui allait avec est retiré aussi." }); }} className="pressable min-h-11 w-full text-left text-[14px] font-semibold underline underline-offset-4">
          Retirer aussi ce qui allait avec
        </button>
      ) : null}
    </div>
  ) : null;
  const vide = lignes.length === 0;
  const BOUTON_CREER = `pressable flex min-h-13 w-full items-center justify-center rounded-full px-4 text-[16px] font-bold ${vide ? "bg-surface text-ink opacity-60" : "bg-accent text-on-accent"}`;

  const sortir = () => (lignes.length > 0 ? setQuitter(true) : onFermer());

  return (
    <div role="dialog" aria-modal="true" aria-label="Saisir ma liste" className="fixed top-0 left-0 z-50 flex h-[100dvh] w-full flex-col bg-ground text-ink">
      <header className="flex shrink-0 items-center gap-3 border-b border-line px-4 pt-[max(env(safe-area-inset-top),10px)] pb-2.5">
        <button type="button" onClick={sortir} aria-label="Retour" className="pressable grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface">
          <ArrowLeft size={19} aria-hidden="true" />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-[19px] font-extrabold">Ma liste</h2>
        {/* l'aide a son nom, dans l'en-tête : elle ne recouvre ni la liste ni le bouton du bas. */}
        <button type="button" onClick={() => setAide(true)} className="pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[14px] font-bold whitespace-nowrap text-white">
          <Sparkles size={16} aria-hidden="true" className="text-[#FED206]" />
          Mobiiz m&apos;aide
        </button>
      </header>
      {/* Ordinateur : le catalogue à gauche, la liste en cours à droite ; avec Mobiiz ouvert, la liste à gauche et
          la conversation à droite. Le téléphone garde ses écrans successifs. */}
      <div className={`flex min-h-0 w-full flex-1 flex-col lg:flex-row ${aide ? "lg:w-1/2" : ""}`}>
      <div className={`mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-4 pb-6 lg:mx-0 lg:max-w-none lg:px-8 ${aide ? "lg:hidden" : ""}`}>
        {avis ? (
          <p role="alert" className="rounded-[20px] border border-line bg-surface px-4 py-3 text-[15px] font-semibold leading-snug">
            {avis}
          </p>
        ) : null}
        <h3 className="text-[22px] leading-tight font-extrabold tracking-[-0.02em]">Quels matériaux veux-tu ajouter&nbsp;?</h3>
        <CatalogueListes
          mode="liste"
          familleAchat={null}
          onAjouter={ajouter}
          enCours={pourGroupe ? [] : lignes.map(envoyer)}
          enToitPossible={!pourGroupe}
          onAjouterComplement={(a) => ajouterComplements((a as typeof a & { pour?: string }).pour ?? "", [{ cle: a.cle, designation: a.designation, qte: a.quantite ?? "", unite: a.unite }])}
          onVaAvec={(d) => { const i = lignes.findIndex((l) => l.designation === d); if (i >= 0) setVaAvec(i); }}
        />
        <div className="hidden lg:block">{message}</div>
        <div ref={basDeListe} className="scroll-mt-3 lg:hidden">{lignes.length > 0 ? listeEnCours : null}</div>
        {erreur ? (
          <p role="alert" className="text-[15px] font-semibold text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
      <aside aria-label="Ma liste" className={`hidden min-h-0 flex-col border-l border-line lg:flex ${aide ? "lg:w-full lg:border-l-0" : "lg:w-[28rem] xl:w-[32rem]"}`}>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-6 pt-5 pb-4">
          {lignes.length > 0 ? (
            listeEnCours
          ) : (
            <>
              <h3 className="text-[13px] font-semibold tracking-[0.06em] text-muted uppercase">Ma liste · 0</h3>
              <p className="rounded-xl border border-dashed border-line p-4 text-[15px] text-muted">Ta liste est vide. Choisis un matériau dans le catalogue, ou touche « Mobiiz m&apos;aide » pour partir d&apos;une photo de ton devis ou de tes notes, d&apos;un document ou de ce que tu dis.</p>
            </>
          )}
        </div>
        <div className="shrink-0 border-t border-line px-6 py-3">
          <button type="button" disabled={lignes.length === 0 || pending} onClick={() => void creer()} className={BOUTON_CREER}>
            {pending ? "Je crée ton quantitatif…" : boutonSaisie(lignes.length, pourGroupe)}
          </button>
        </div>
      </aside>
      </div>
      {/* Le bouton principal, toujours visible au-dessus de la zone du geste ; jamais sous la barre du menu (plein écran). */}
      <div className="shrink-0 border-t border-line bg-ground px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
          {/* Ce qui vient de se passer, à côté du pouce : la liste, elle, est plus bas dans la page. */}
          {message}
          <div className="flex items-center gap-2">
            {vide ? null : (
              <button type="button" onClick={() => basDeListe.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" })} aria-label={`Voir ma liste, ${lignes.length} matériau${lignes.length > 1 ? "x" : ""}`} className="pressable flex min-h-13 shrink-0 flex-col items-center justify-center rounded-2xl bg-surface px-3 text-[12px] font-semibold text-ink">
                <List size={19} aria-hidden="true" />
                Ma liste
              </button>
            )}
            <button type="button" disabled={vide || pending} onClick={() => void creer()} className={BOUTON_CREER}>
              {pending ? "Je crée ton quantitatif…" : boutonSaisie(lignes.length, pourGroupe)}
            </button>
          </div>
        </div>
      </div>
      {bouclier ? <div aria-hidden="true" className="fixed inset-0 z-[90]" /> : null}
      {aide ? (
        <NouveauQuantitatif
          existantes={lignes.map((l) => l.designation)}
          onFermer={() => setAide(false)}
          surAjout={(ls) => {
            setLignes((avant) => [...avant, ...ls.map((l) => ({ designation: l.libelle, precision: "", qte: l.quantite ?? "", unite: l.unite ?? "", origine: "mobiiz" as const }))]);
            setAnnuler(null);
            setAnnonce({ texte: ls.length > 1 ? `${ls.length} matériaux proposés par Mobiiz sont dans ta liste.` : `« ${ls[0]!.libelle} » est dans ta liste.` });
          }}
        />
      ) : null}
      {vaAvec !== null && lignes[vaAvec] ? (
        <FeuilleVaAvec
          key={vaAvec}
          ligne={envoyer(lignes[vaAvec])}
          liste={lignes.map(envoyer)}
          reglages={lignes[vaAvec].va ?? {}}
          onReglages={(va) => modifierLigne(vaAvec, (x) => ({ ...x, va }))}
          onMateriau={(qte, unite) => modifierLigne(vaAvec, (x) => (x.qte === qte && x.unite === unite ? x : { ...x, qte, unite }))}
          dejaAjoutes={Object.fromEntries(lignes.flatMap((x, index): [string, DejaAjoute][] => (x.auto?.de === lignes[vaAvec]!.designation ? [[x.auto.cle, { index, designation: x.designation, qte: x.qte }]] : [])))}
          onAjouter={(a, mises) => { ajouterComplements(lignes[vaAvec]!.designation, a, mises); setVaAvec(null); }}
          onFermer={fermerVaAvec}
        />
      ) : null}
      {quitter ? (
        <div className="fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/40 p-4 lg:items-center" onClick={() => setQuitter(false)}>
          <div role="alertdialog" aria-modal="true" aria-label="Quitter la saisie ?" onClick={(e) => e.stopPropagation()} className="flex w-full max-w-md flex-col gap-3 rounded-3xl bg-surface p-5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-card">
            <h3 className="text-[18px] font-extrabold">Quitter la saisie ?</h3>
            <p className="text-[15px] text-muted">
              Tes {lignes.length} matériau{lignes.length > 1 ? "x" : ""} restent en brouillon : tu les retrouves en revenant sur « Saisir ma liste ».
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setQuitter(false)} className="pressable min-h-12 grow rounded-full border border-line font-semibold">
                Rester
              </button>
              <button type="button" onClick={onFermer} className="pressable min-h-12 grow rounded-full bg-ink font-bold text-white">
                Quitter
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
