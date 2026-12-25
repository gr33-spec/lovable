"use client";

import { lireNombreFr, PHRASE_QUANTITE_INHABITUELLE, verdictQuantiteGroupe } from "@baticlair/domain";
import { FeuilleValidation, type BesoinAValider } from "@/components/ag-validation";
import { ChevronRight, Minus, Plus, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CARTE } from "@/components/ag-v1-commun";
import { Button } from "@/components/ui";
import { api, ApiError, messageErreur, newActionKey } from "@/lib/api";
import { SuiviCompact } from "@/components/ag-suivi";
import { CASE_BESOIN_REEL, nomDArticle, titreCourt, type BesoinV1, type LigneQuantitatifV1 } from "@/lib/ag-v1";
import { useResource } from "@/lib/use-resource";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { usePiegeAFocus } from "@/lib/piege-a-focus";

const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 }).replace(/ | /g, " ");
const enUnite = (n: number, b: BesoinV1) => `${nombre(n)} ${n > 1 ? b.quantite.reference.pluriel : b.quantite.reference.singulier}`;
/** « (chantier Lannion) » : le nom du quantitatif, tel quel, en minuscule seulement s'il commence par « Chantier ». */
const deChantier = (nom: string) => (/^Chantier /.test(nom) ? `c${nom.slice(1)}` : nom);
/**
 * Le pas de « – / + » (Greg, 5 décembre 2026) : 100 ardoises, 10 m de liteaux ou de contre-liteaux, 1 m² de volige ; 1 pour
 * le reste. Un geste d'écran, jamais une quantité proposée : la saisie directe reste possible.
 */
const PAS_PAR_TYPE: Record<string, number> = { ardoise: 100, liteau: 10, "contre-liteau": 10, volige: 1 };
export const pasDuType = (type: string) => PAS_PAR_TYPE[type] ?? 1;
const pasDe = (b: BesoinV1) => pasDuType(b.achat.type);

/** Les besoins de l'entreprise pour un même article (même regroupement) : un chantier ajouté s'additionne sur la même ligne. */
export interface LigneMesBesoins {
  achatId: string;
  nom: string;
  besoins: BesoinV1[];
  total: number;
}

/** Mes besoins en cours, une ligne par article (Greg, 5 décembre 2026). */
export function lignesMesBesoins(besoins: readonly BesoinV1[]): LigneMesBesoins[] {
  const par = new Map<string, LigneMesBesoins>();
  for (const b of besoins) {
    if (b.etat === "retire") continue;
    const l = par.get(b.achat.id) ?? { achatId: b.achat.id, nom: b.nom, besoins: [], total: 0 };
    l.besoins.push(b);
    l.total += b.quantite.saisie;
    par.set(b.achat.id, l);
  }
  return [...par.values()];
}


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

/**
 * MES BESOINS EN COURS (Greg, 5 décembre 2026), toujours en haut de l'onglet « Groupés » : une ligne par article, la quantité
 * sur place, « Voir » (la fiche) et « Ajouter depuis un autre chantier ». Rien quand il n'y a rien.
 */
export function MesBesoinsEnCours({ besoins, onChange }: { besoins: BesoinV1[]; onChange: () => void }) {
  const [locales, setLocales] = useState(besoins);
  const [recus, setRecus] = useState(besoins);
  if (recus !== besoins) {
    setRecus(besoins);
    setLocales(besoins);
  }
  const [ajout, setAjout] = useState<LigneMesBesoins | null>(null);
  const [message, setMessage] = useState<{ achatId: string; texte: string } | null>(null);
  const lignes = lignesMesBesoins(locales);
  if (!lignes.length) return null;
  // Une quantité enregistrée : la ligne suit tout de suite, puis tout l'onglet se relit (« Déjà ajouté » compris).
  const maj = (b: BesoinV1) => {
    setLocales((x) => x.map((y) => (y.id === b.id ? b : y)));
    onChange();
  };
  return (
    <section aria-label="Mes besoins en cours" className="flex flex-col gap-1.5">
      <h2 className="text-[17px] font-extrabold">Mes besoins en cours</h2>
      {/* GREG, 12 DÉCEMBRE 2026 (capture iPhone) : « − / + » en jaune, ce sont des boutons d'action ; les cartes mises en
          valeur, c'est le contenu principal de la page. RÈGLE CHANGÉE : avant, une seule carte blanche partagée par des
          filets, le nom en gras et les « − / + » en contour → une carte par article (liseré jaune), le matériau en gros et
          sa précision dessous, la date du groupé en pastille, l'avancement en jauge (artisans inscrits / minimum, un
          nombre, jamais un nom). */}
      <ul className="flex flex-col gap-3">
        {lignes.map((l) => {
          const modifiable = l.besoins.some((b) => b.actions.modifier);
          const { materiau, precision } = nomDArticle(l.nom);
          const s = l.besoins[0]!.session ?? null;
          const inscrits = s?.artisans ?? 0;
          const minimum = s?.minimum ?? 0;
          return (
            <li key={l.achatId} aria-label={titreCourt(l.nom)} className="flex flex-col gap-3 overflow-hidden rounded-[22px] border border-accent/45 bg-surface p-4 shadow-card">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-[20px] leading-tight font-extrabold tracking-[-0.01em] break-words">{materiau}</span>
                  {precision ? <span className="text-[14px] leading-snug font-semibold text-muted">{precision}</span> : null}
                </div>
                <Link href={`/achats-groupes/besoins/${l.besoins[0]!.id}`} className="pressable flex min-h-11 shrink-0 items-center gap-0.5 rounded-full bg-ground px-3 text-[14px] font-extrabold">
                  Voir
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              </div>
              {s ? <SuiviCompact session={s} chantiers={(l.besoins[0]!.chantiers ?? []).length} /> : null}
              {s && s.statut === "ouverte" && minimum > 0 ? (
                <div className="flex flex-col gap-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-ground" aria-hidden="true">
                    <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, Math.round((inscrits / minimum) * 100))}%` }} />
                  </div>
                  <p className="text-[13px] font-semibold text-muted">
                    {/* « 3 artisans sur 2 nécessaires » se lisait mal (25 décembre 2026). */}
                    {inscrits >= minimum ? `${inscrits} artisans inscrits (il en fallait ${minimum}) · le groupé part` : `${inscrits} artisan${inscrits > 1 ? "s" : ""} sur ${minimum} nécessaires`}
                  </p>
                </div>
              ) : null}
              <QuantiteEnLigne besoin={l.besoins[0]!} onChange={maj} />
              {message?.achatId === l.achatId ? (
                <p role="status" className="rounded-xl bg-ok-bg px-3 py-2 text-[14px] font-semibold text-ok">
                  {message.texte}
                </p>
              ) : null}
              {modifiable ? (
                <button type="button" onClick={() => setAjout(l)} className="min-h-11 self-start text-[14px] font-semibold underline underline-offset-4">
                  Ajouter depuis un autre chantier
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {ajout ? (
        <AjouterDepuisChantier
          ligne={ajout}
          onFermer={() => setAjout(null)}
          onAjoute={(texte) => {
            setMessage({ achatId: ajout.achatId, texte });
            setAjout(null);
            onChange();
          }}
        />
      ) : null}
    </section>
  );
}

/** La ligne d'un quantitatif qui est CET article (même produit, mêmes caractéristiques que le regroupement). */
function ligneDeLArticle(lignes: readonly LigneQuantitatifV1[], b: BesoinV1): LigneQuantitatifV1 | null {
  return lignes.find((l) => l.selectionnable && l.produit?.type === b.achat.type && !!l.quantite && l.quantite.valeur > 0 && Object.entries(b.achat.attributs).every(([k, v]) => l.produit!.attributs[k] === v)) ?? null;
}

/**
 * « AJOUTER DEPUIS UN AUTRE CHANTIER » (Greg, 5 décembre 2026) : les ardoises ou le bois d'un autre quantitatif s'additionnent
 * sur la même ligne (« + 1 200 ardoises ajoutées (chantier Lannion). Total : 3 700. »). La ligne de ce chantier entre dans le
 * groupé comme depuis « Choisir une liste » ; même lieu, même réception.
 */
function AjouterDepuisChantier({ ligne, onFermer, onAjoute }: { ligne: LigneMesBesoins; onFermer: () => void; onAjoute: (texte: string) => void }) {
  useFermerAuRetour(true, onFermer);
  const ref = ligne.besoins[0]!;
  const { data: projets } = useResource(useCallback((s: AbortSignal) => api<{ items: { id: string; name: string }[] }>("/v1/projects?limit=30", { signal: s }), []));
  const [projet, setProjet] = useState<{ id: string; name: string } | null>(null);
  const [trouvee, setTrouvee] = useState<LigneQuantitatifV1 | null | undefined>(undefined);
  const [reel, setReel] = useState(false);
  const [pending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const feuille = useRef<HTMLDivElement>(null);
  usePiegeAFocus(feuille, { onEchap: onFermer });
  useEffect(() => {
    if (!projet) return;
    const c = new AbortController();
    api<{ lignes: LigneQuantitatifV1[] }>(`/v1/ag/projects/${projet.id}/lignes`, { signal: c.signal }).then(
      (r) => setTrouvee(ligneDeLArticle(r.lignes, ref)),
      () => setTrouvee(null),
    );
    return () => c.abort();
  }, [projet, ref]);

  // « Tu t'apprêtes à valider » (Greg, 18 décembre 2026) : la feuille de validation, comme pour toute publication.
  const [aValider, setAValider] = useState<{ besoins: BesoinAValider[]; cle: string; l: LigneQuantitatifV1; p: { id: string; name: string } } | null>(null);
  function ajouter(l: LigneQuantitatifV1, p: { id: string; name: string }) {
    setErreur(null);
    setAValider({
      cle: `ajout-${newActionKey()}`.slice(0, 80),
      l,
      p,
      besoins: [{ type: l.produit!.type, attributs: l.produit!.attributs, quantite: l.quantite!.valeur, unite: l.quantite!.unite, parUnite: null, conversionConfirmee: false, reception: ref.reception, lieu: ref.lieu, contraintes: ref.contraintes, dateBesoin: (ref.dateBesoin ?? ref.achat.dateBesoin).slice(0, 10), achatId: null, projectId: p.id, articleKey: l.key }],
    });
  }
  function ajoute() {
    if (!aValider) return;
    const { l, p } = aValider;
    setAValider(null);
    // « + 1 200 ardoises ajoutées (chantier Lannion). Total : 3 700. » ; l'accord suit l'unité (ardoises, mètres…).
    const f = /s$/.test(ref.quantite.reference.pluriel) && ["ardoises", "tuiles", "pièces", "planches"].includes(ref.quantite.reference.pluriel);
    onAjoute(`+ ${enUnite(l.quantite!.valeur, ref)} ajouté${f ? "e" : ""}${l.quantite!.valeur > 1 ? "s" : ""} (${deChantier(p.name)}). Total : ${nombre(ligne.total + l.quantite!.valeur)}.`);
  }

  const autres = (projets?.items ?? []).filter((p) => !ligne.besoins.some((b) => (b.chantiers ?? [{ projectId: b.projectId }]).some((c) => c.projectId === p.id)));
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div ref={feuille} role="dialog" aria-modal="true" aria-label="Ajouter depuis un autre chantier" onClick={(e) => e.stopPropagation()} className="feuille-monte flex max-h-[85dvh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-t-[28px] bg-ground p-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-ink lg:rounded-[28px]">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[18px] font-extrabold">Ajouter depuis un autre chantier</p>
          <button data-focus-initial type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="text-[15px] text-muted">{titreCourt(ligne.nom)} : la quantité de ce chantier s&apos;ajoute à ta ligne.</p>
        {!projet ? (
          projets === null ? null : autres.length === 0 ? (
            <p className="text-[15px] text-muted">Aucun autre quantitatif pour l&apos;instant.</p>
          ) : (
            <ul aria-label="Mes quantitatifs" className={`${CARTE} flex flex-col divide-y divide-line`}>
              {autres.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => { setTrouvee(undefined); setProjet(p); }} className="flex min-h-13 w-full items-center justify-between gap-3 px-4 py-2 text-left text-[16px] font-semibold">
                    <span className="min-w-0 break-words">{p.name}</span>
                    <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : trouvee === undefined ? (
          <p className="text-[15px] text-muted">Je regarde la liste de « {projet.name} »…</p>
        ) : trouvee === null ? (
          <div className="flex flex-col gap-2">
            <p className="text-[15px]">Pas de {titreCourt(ligne.nom)} prêt à grouper dans « {projet.name} ».</p>
            <Button variant="secondary" onClick={() => setProjet(null)}>
              Choisir un autre chantier
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-[16px]">
              <strong>{enUnite(trouvee.quantite!.valeur, ref)}</strong> dans « {projet.name} ». Total après ajout : <strong>{enUnite(ligne.total + trouvee.quantite!.valeur, ref)}</strong>.
            </p>
            <label className="flex items-start gap-3 text-[15px]">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={reel} onChange={(e) => setReel(e.target.checked)} />
              {CASE_BESOIN_REEL}
            </label>
            {erreur ? (
              <p role="alert" className="text-[15px] font-semibold text-danger">
                {erreur}
              </p>
            ) : null}
            <Button pending={pending} disabled={!reel} onClick={() => void ajouter(trouvee, projet)} className="w-full">
              Ajouter {enUnite(trouvee.quantite!.valeur, ref)}
            </Button>
            <Button variant="secondary" onClick={() => setProjet(null)}>
              Choisir un autre chantier
            </Button>
          </div>
        )}
      </div>
      {aValider ? <FeuilleValidation besoins={aValider.besoins} cleIdempotence={aValider.cle} onFermer={() => setAValider(null)} onCorriger={() => setAValider(null)} onPublie={ajoute} /> : null}
    </div>
  );
}
