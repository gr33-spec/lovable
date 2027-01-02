"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useCallback, useState } from "react";
import type { ArticleCatalogueVue, ChoixVue, ProduitVue } from "@/components/catalogue-listes";
import { nombreLisible, type ArticleVaAvec, type LigneEnvoyee } from "@/components/va-avec";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

/**
 * LE CATALOGUE RANGÉ (« Je saisis ma liste », Greg, 27 décembre 2026) : une carte par article, ses variantes DEDANS (« Crochet
 * d'ardoise inox à agrafe », puis 80, 90 ou 100 mm), jamais huit cartes ; en recherche, ce qui convient au chantier d'abord ;
 * sans recherche, par ouvrage (« Couverture ardoise », puis Fixations, Support…), deux niveaux.
 */
export interface GroupeVue {
  titre: string;
  produits: ProduitVue[];
}
export interface OuvrageVue {
  libelle: string;
  familles: { libelle: string; produits: ProduitVue[] }[];
}
type Choisir = (a: ArticleCatalogueVue, precisions: ProduitVue["precisions"]) => void;

/** Le premier article sous un choix : l'unité et le métier d'une ligne laissée « à préciser ». */
const premier = (c: ChoixVue): ArticleCatalogueVue => (c.options[0]!.suite ? premier(c.options[0]!.suite) : c.options[0]!.article!);

export function CarteProduit({ produit, onArticle, ouverte = false }: { produit: ProduitVue; onArticle: Choisir; ouverte?: boolean }) {
  const [depliee, setDepliee] = useState(ouverte);
  const [choisis, setChoisis] = useState<string[]>([]);
  let choix = produit.choix;
  for (const v of choisis) choix = choix?.options.find((o) => o.valeur === v)?.suite ?? null;
  const apercu = produit.article ? null : produit.choix && produit.choix.options.length <= 5 ? produit.choix.options.map((o) => o.valeur).join(", ") : produit.indication;
  return (
    <li className="rounded-2xl border border-line bg-surface">
      <button type="button" aria-label={produit.libelle} aria-expanded={produit.article ? undefined : depliee} onClick={() => (produit.article ? onArticle(produit.article, produit.precisions) : setDepliee((d) => !d))} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left">
        <span className="flex min-w-0 flex-col">
          <span className="text-[16px] leading-snug font-semibold break-words">{produit.libelle}</span>
          {!depliee && apercu ? <span className="truncate text-[13px] text-muted">{apercu}</span> : null}
        </span>
        {produit.article ? <Plus size={20} className="shrink-0 text-muted" aria-hidden="true" /> : <ChevronDown size={20} className={`shrink-0 text-muted transition-transform duration-150 ${depliee ? "rotate-180" : ""}`} aria-hidden="true" />}
      </button>
      {depliee && choix ? (
        <div className="flex flex-col gap-2.5 px-4 pb-4">
          {choisis.length ? (
            <button type="button" aria-label="Choix précédent" onClick={() => setChoisis((c) => c.slice(0, -1))} className="pressable flex min-h-11 items-center gap-1 self-start text-[14px] font-semibold">
              <ChevronLeft size={18} aria-hidden="true" /> {choisis.join(" · ")}
            </button>
          ) : null}
          <p className="text-[14px] text-muted">{choix.nom}</p>
          <ul aria-label={`${produit.libelle} : ${choix.nom}`} className="flex flex-wrap gap-2">
            {choix.options.map((o) => (
              <li key={o.valeur}>
                <button type="button" onClick={() => (o.article && !o.suite ? onArticle(o.article, produit.precisions) : setChoisis((c) => [...c, o.valeur]))} className="pressable min-h-11 rounded-full border border-line bg-ground px-4 text-[15px] font-semibold text-ink">
                  {o.valeur}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" aria-label="Laisser à préciser" onClick={() => onArticle({ ...premier(choix!), cle: "", variante: null, designation: `${[produit.libelle, ...choisis].join(" ")} · ${choix!.nom.toLowerCase()} à préciser` }, produit.precisions)} className="pressable min-h-11 self-start text-[14px] font-semibold text-muted underline underline-offset-4">
            Je ne sais pas, le négoce me dira
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** « Pour ton chantier » : les compléments de la liste en cours qui répondent à la recherche, ajoutés d'un toucher. */
export function PourTonChantier({ q, liste, onAjouter, onVoir }: { q: string; liste: LigneEnvoyee[]; onAjouter: (a: ArticleVaAvec) => void; onVoir: (designation: string) => void }) {
  const corps = JSON.stringify({ q, liste: liste.map(({ designation, qte, unite, cotes, reponses }) => ({ designation, qte: qte || null, unite: unite || null, ...(cotes ? { cotes } : {}), ...(reponses ? { reponses } : {}) })) });
  const { data } = useResource(useCallback((signal: AbortSignal) => api<{ articles: (ArticleVaAvec & { pour: string })[] }>("/v1/catalogue/pour-mon-chantier", { method: "POST", body: JSON.parse(corps) as object, signal }), [corps]));
  if (!data?.articles.length) return null;
  return (
    <section aria-label="Pour ton chantier" className="flex flex-col gap-2">
      <h4 className="text-[16px] font-extrabold">Pour ton chantier</h4>
      <ul className="flex flex-col gap-2">
        {data.articles.map((a) => (
          <li key={a.designation} className="flex items-center gap-3 rounded-2xl border-2 border-accent bg-surface py-2 pr-2 pl-4">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-[16px] leading-snug font-semibold break-words">{a.designation}</span>
              <span className="text-[14px] text-muted">{a.quantite ? <><strong className="text-ink">{nombreLisible(a.quantite)}</strong> {a.unite}</> : "Quantité à calculer"}</span>
            </span>
            <button type="button" aria-label={a.quantite ? `Ajouter ${a.designation}` : `Compléter ${a.designation}`} onClick={() => (a.quantite ? onAjouter(a) : onVoir(a.pour))} className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-accent px-4 text-[15px] font-bold text-on-accent">
              {a.quantite ? <><Plus size={17} aria-hidden="true" /> Ajouter</> : "Compléter"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function GroupesDeResultats({ groupes, onArticle }: { groupes: GroupeVue[]; onArticle: Choisir }) {
  if (!groupes.length) return <p role="status" className="text-[15px] text-muted">Rien à ce nom dans le catalogue. Écris-le : il part tel quel.</p>;
  const seule = groupes.reduce((n, g) => n + g.produits.length, 0) === 1;
  return (
    <>
      {groupes.map((g) => (
        <section key={g.titre} aria-label={g.titre} className="flex flex-col gap-2">
          <h4 className="text-[16px] font-extrabold">{g.titre}</h4>
          <ul className="flex flex-col gap-2">
            {g.produits.map((p) => (
              <CarteProduit key={p.libelle} produit={p} onArticle={onArticle} ouverte={seule} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Par ouvrage : ce qu'on pose, puis ses familles en onglets ; le chemin reste ouvert pour l'article suivant. */
export function ParOuvrage({ ouvrages, chemin, onChemin, onArticle }: { ouvrages: OuvrageVue[]; chemin: { ouvrage: string | null; famille: string | null }; onChemin: (c: { ouvrage: string | null; famille: string | null }) => void; onArticle: Choisir }) {
  const ouvrage = ouvrages.find((o) => o.libelle === chemin.ouvrage) ?? null;
  const famille = ouvrage ? (ouvrage.familles.find((f) => f.libelle === chemin.famille) ?? ouvrage.familles[0]!) : null;
  if (!ouvrage || !famille)
    return (
      <ul aria-label="Ouvrages" className="grid grid-cols-2 gap-2 xl:grid-cols-3">
        {ouvrages.map((o) => (
          <li key={o.libelle} className="flex">
            <button type="button" onClick={() => onChemin({ ouvrage: o.libelle, famille: null })} className="pressable flex min-h-16 w-full items-center justify-between gap-2 rounded-2xl border border-line bg-surface px-3.5 py-2 text-left text-[15px] leading-snug font-semibold">
              {o.libelle}
              <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Tous les ouvrages" onClick={() => onChemin({ ouvrage: null, famille: null })} className="pressable grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface">
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <h4 aria-label="Tu es ici" className="text-[18px] font-extrabold">{ouvrage.libelle}</h4>
      </div>
      <div role="tablist" data-sans-revelation aria-label={ouvrage.libelle} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
        {ouvrage.familles.map((f) => (
          <button key={f.libelle} type="button" role="tab" aria-selected={f === famille} onClick={(e) => { onChemin({ ouvrage: ouvrage.libelle, famille: f.libelle }); e.currentTarget.scrollIntoView({ inline: "center", block: "nearest" }); }} className={`pressable min-h-11 shrink-0 rounded-full border px-4 text-[14px] font-semibold ${f === famille ? "border-accent bg-accent text-on-accent" : "border-line"}`}>
            {f.libelle}
          </button>
        ))}
      </div>
      <ul key={famille.libelle} aria-label={famille.libelle} className="flex flex-col gap-2">
        {famille.produits.map((p) => (
          <CarteProduit key={p.libelle} produit={p} onArticle={onArticle} />
        ))}
      </ul>
    </div>
  );
}
