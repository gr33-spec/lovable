"use client";

import Link from "next/link";
import { useId, useState } from "react";

/**
 * LA VUE D'ENSEMBLE DE L'ADMIN (Greg, 9 décembre 2026, « inspirée de RevenueCat, tout en français ») : des cartes, un gros
 * chiffre, une petite courbe à droite et l'évolution (▲ +12 %) ; un toucher ouvre le détail. Courbes en SVG maison, sans
 * bibliothèque : rien à maintenir. Couleurs Mobiiz : encre pour la ligne, jaune pour le dessous, vert et rouge pour l'évolution.
 */
export const PERIODES = [
  { id: "7j", libelle: "7 j", long: "7 derniers jours" },
  { id: "28j", libelle: "28 j", long: "28 derniers jours" },
  { id: "90j", libelle: "90 j", long: "90 derniers jours" },
  { id: "12m", libelle: "12 mois", long: "12 derniers mois" },
] as const;
export type Periode = (typeof PERIODES)[number]["id"];
export const periodeDe = (v: string | null | undefined): Periode => (PERIODES.some((p) => p.id === v) ? (v as Periode) : "28j");

export interface Point {
  le: string;
  valeur: number;
}
export interface CarteTableau {
  cle: string;
  valeur: number;
  avant: number | null;
  unite: "euros" | "nombre";
  serie: Point[];
  details?: { libelle: string; valeur: number }[];
  budget?: number;
}

/** Le nom de chaque carte et la phrase qui dit ce qu'elle compte (jamais un mot technique). */
export const CARTES: Record<string, { titre: string; phrase: string; stock?: boolean }> = {
  visiteurs: { titre: "Visiteurs", phrase: "Les visiteurs des pages publiques de Mobiiz (accueil, tarifs, pages légales), comptés une fois par jour, sans cookie ; les sites des artisans à part." },
  abonnes: { titre: "Abonnés Pro actifs", phrase: "Les artisans qui paient leur abonnement aujourd'hui (paiement refusé compris, le temps qu'ils règlent).", stock: true },
  mrr: { titre: "Revenu mensuel récurrent", phrase: "Ce que rapportent les abonnements chaque mois, en € HT : l'abonnement à l'année compte pour un douzième.", stock: true },
  revenus: { titre: "Revenus", phrase: "Les paiements d'abonnement reçus sur la période, en € HT (factures confirmées par Stripe)." },
  inscrits: { titre: "Nouveaux inscrits", phrase: "Les entreprises inscrites sur la période (les visites de démonstration ne comptent pas)." },
  resiliations: { titre: "Résiliations", phrase: "Les abonnés qui ont demandé à arrêter sur la période." },
  quantitatifs: { titre: "Quantitatifs créés", phrase: "Les listes de matériaux faites par Mobiiz : depuis un devis, ou dites à la voix ou au clavier." },
  demandes: { titre: "Demandes aux négoces", phrase: "Les demandes de prix parties chez les négoces, et les réponses reçues sur la période." },
  groupe: { titre: "Achats groupés en cours", phrase: "Les artisans qui participent aux sessions ouvertes, et les volumes déjà réunis.", stock: true },
  sites: { titre: "Sites publiés", phrase: "Les sites d'artisans en ligne aujourd'hui (ceux masqués par l'admin ne comptent pas).", stock: true },
  cout_ia: { titre: "Coût IA du jour", phrase: "Ce que l'IA a coûté depuis minuit, face au budget du jour. Orange à 80 %, l'IA s'arrête au-delà du budget." },
};

const fr = (n: number, max = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: max, minimumFractionDigits: max });
export const montant = (c: Pick<CarteTableau, "unite">, n: number) => (c.unite === "euros" ? `${fr(n, n % 1 === 0 && n >= 100 ? 0 : 2)}\u00a0€` : fr(n));

/** L'évolution par rapport à la période d'avant : ▲ +12 % en vert, ▼ −5 % en rouge, « = » en gris. */
export function Evolution({ c, inverse = false }: { c: CarteTableau; inverse?: boolean }) {
  if (c.avant === null) return null;
  const ecart = c.valeur - c.avant;
  if (Math.abs(ecart) < 0.005) return <span className="text-[14px] font-semibold text-muted">= pareil</span>;
  const bon = inverse ? ecart < 0 : ecart > 0;
  const pct = c.avant > 0 ? `${ecart > 0 ? "+" : "−"}${fr(Math.abs((ecart / c.avant) * 100))} %` : `${ecart > 0 ? "+" : "−"}${montant(c, Math.abs(ecart))}`;
  return (
    <span className={`text-[14px] font-bold whitespace-nowrap ${bon ? "text-ok" : "text-danger"}`}>
      <span aria-hidden="true">{ecart > 0 ? "▲" : "▼"} </span>
      <span className="sr-only">{ecart > 0 ? "En hausse de " : "En baisse de "}</span>
      {pct}
    </span>
  );
}

/** Les points de la courbe dans un cadre largeur × hauteur (marge intérieure pour l'épaisseur du trait). */
function trace(serie: Point[], l: number, h: number, marge = 3) {
  const max = Math.max(...serie.map((p) => p.valeur), 0);
  const min = Math.min(...serie.map((p) => p.valeur), 0);
  const etendue = max - min || 1;
  const pas = serie.length > 1 ? (l - 2 * marge) / (serie.length - 1) : 0;
  return serie.map((p, i) => ({ x: marge + i * pas, y: h - marge - ((p.valeur - min) / etendue) * (h - 2 * marge), p }));
}
const chemin = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

/** La petite courbe d'une carte : une ligne, le dessous en jaune pâle, sans axe ni chiffre. */
export function Sparkline({ serie, alerte = false }: { serie: Point[]; alerte?: boolean }) {
  const id = useId();
  if (serie.length < 2) return null;
  const [l, h] = [96, 40];
  const pts = trace(serie, l, h);
  const aire = `${chemin(pts)} L${pts.at(-1)!.x},${h} L${pts[0]!.x},${h} Z`;
  return (
    <svg viewBox={`0 0 ${l} ${h}`} preserveAspectRatio="none" aria-hidden="true" className="h-10 w-24 min-w-12 shrink overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={aire} fill={`url(#${id})`} />
      <path d={chemin(pts)} fill="none" stroke={alerte ? "var(--color-warn)" : "currentColor"} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={pts.at(-1)!.x} cy={pts.at(-1)!.y} r="2.6" fill={alerte ? "var(--color-warn)" : "currentColor"} />
    </svg>
  );
}

/** La jauge du budget IA : verte, orange à 80 %, rouge au-delà. */
export function Jauge({ valeur, budget }: { valeur: number; budget: number }) {
  const part = budget > 0 ? valeur / budget : 0;
  const couleur = part >= 1 ? "bg-danger" : part >= 0.8 ? "bg-mark-warn" : "bg-ok";
  return (
    <div className="flex flex-col gap-1">
      <div role="meter" aria-label="Part du budget IA du jour" aria-valuemin={0} aria-valuemax={budget} aria-valuenow={Math.round(valeur * 100) / 100} className="h-3 w-full overflow-hidden rounded-full bg-ground">
        <div className={`h-full rounded-full ${couleur}`} style={{ width: `${Math.min(100, Math.max(part > 0 ? 3 : 0, part * 100))}%` }} />
      </div>
      <span className={`text-[14px] font-semibold ${part >= 0.8 ? "text-warn" : "text-muted"}`}>
        {fr(Math.round(part * 100))} % du budget de {fr(budget)} €
      </span>
    </div>
  );
}

/** Une carte : le titre, le gros chiffre, l'évolution, la courbe à droite ; un toucher ouvre le détail. */
export function CarteChiffre({ c, periode }: { c: CarteTableau; periode: Periode }) {
  const info = CARTES[c.cle] ?? { titre: c.cle, phrase: "" };
  const alerte = c.cle === "cout_ia" && !!c.budget && c.valeur >= c.budget * 0.8;
  return (
    <Link
      href={`/admin/tableau/${c.cle}?periode=${periode}`}
      aria-label={`${info.titre} : ${montant(c, c.valeur)}. Voir le détail`}
      className="pressable flex h-full flex-col gap-2 rounded-[20px] bg-surface p-4 shadow-card outline-none focus-visible:ring-2 focus-visible:ring-accent sm:p-5"
    >
      <span className="text-[15px] font-semibold text-muted">{info.titre}</span>
      <div className="flex items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className={`font-display text-[34px] leading-none font-extrabold whitespace-nowrap tabular-nums sm:text-[38px] xl:text-[34px] ${alerte ? "text-warn" : ""}`}>{montant(c, c.valeur)}</span>
          <Evolution c={c} inverse={c.cle === "resiliations"} />
        </div>
        <Sparkline serie={c.serie} alerte={alerte} />
      </div>
      {c.cle === "cout_ia" && c.budget ? <Jauge valeur={c.valeur} budget={c.budget} /> : null}
      {c.details && c.details.length > 0 && c.cle !== "cout_ia" ? (
        <p className="text-[14px] text-muted">
          {c.details.map((d, i) => (
            <span key={d.libelle}>
              {i ? " · " : ""}
              {d.libelle} <strong className="font-bold text-ink">{fr(d.valeur, d.valeur % 1 ? 1 : 0)}</strong>
            </span>
          ))}
        </p>
      ) : null}
    </Link>
  );
}

/** Le libellé d'un point selon la période (jour, semaine, mois). */
export function libelleDuPoint(le: string, periode: Periode, long = false) {
  const d = new Date(le);
  if (periode === "12m") return d.toLocaleDateString("fr-FR", { month: long ? "long" : "short", year: long ? "numeric" : undefined, timeZone: "UTC" });
  const jour = d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
  return periode === "90j" && long ? `semaine du ${jour}` : jour;
}

/** La courbe en grand du détail : quelques repères de date, la valeur de chaque point au toucher. */
export function GrandeCourbe({ c, periode }: { c: CarteTableau; periode: Periode }) {
  const [choisi, setChoisi] = useState<number | null>(null);
  const [l, h] = [640, 220];
  const pts = trace(c.serie, l, h, 10);
  if (pts.length < 2) return null;
  const i = choisi ?? pts.length - 1;
  const max = Math.max(...c.serie.map((p) => p.valeur), 0);
  const reperes = [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-3 text-[15px]">
        <span className="font-semibold">{libelleDuPoint(c.serie[i]!.le, periode, true)}</span>
        <span className="font-display text-[22px] font-extrabold tabular-nums">{montant(c, c.serie[i]!.valeur)}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${l} ${h}`}
        className="h-auto w-full touch-pan-y"
        role="img"
        aria-label={`Courbe : ${c.serie.map((p) => `${libelleDuPoint(p.le, periode)} ${montant(c, p.valeur)}`).join(", ")}`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * l;
          setChoisi(pts.reduce((best, p, k) => (Math.abs(p.x - x) < Math.abs(pts[best]!.x - x) ? k : best), 0));
        }}
        onPointerLeave={() => setChoisi(null)}
      >
        <line x1="10" x2={l - 10} y1={h - 10} y2={h - 10} stroke="var(--color-line)" />
        <line x1="10" x2={l - 10} y1="10" y2="10" stroke="var(--color-line)" strokeDasharray="4 6" />
        <text x={l - 10} y="26" textAnchor="end" fontSize="14" fill="var(--color-muted)">
          {montant(c, max)}
        </text>
        <path d={`${chemin(pts)} L${pts.at(-1)!.x},${h - 10} L${pts[0]!.x},${h - 10} Z`} fill="var(--color-accent)" fillOpacity="0.25" />
        <path d={chemin(pts)} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <line x1={pts[i]!.x} x2={pts[i]!.x} y1="10" y2={h - 10} stroke="currentColor" strokeOpacity="0.25" />
        <circle cx={pts[i]!.x} cy={pts[i]!.y} r="6" fill="var(--color-accent)" stroke="currentColor" strokeWidth="2" />
      </svg>
      <div className="flex justify-between text-[13px] text-muted" aria-hidden="true">
        {reperes.map((k) => (
          <span key={k}>{libelleDuPoint(c.serie[k]!.le, periode)}</span>
        ))}
      </div>
    </figure>
  );
}

/** Le choix de la période, en haut : quatre boutons ; la période vit dans l'adresse (retour arrière, lien partagé). */
export function ChoixPeriode({ periode, lien }: { periode: Periode; lien: (p: Periode) => string }) {
  return (
    <nav aria-label="Période" className="flex gap-1 self-start rounded-full bg-surface p-1 shadow-card">
      {PERIODES.map((p) => (
        <Link
          key={p.id}
          href={lien(p.id)}
          replace
          scroll={false}
          aria-current={p.id === periode ? "true" : undefined}
          aria-label={p.long}
          className={`flex min-h-11 items-center rounded-full px-4 text-[15px] font-bold ${p.id === periode ? "bg-ink text-ground" : "text-ink"}`}
        >
          {p.libelle}
        </Link>
      ))}
    </nav>
  );
}
