"use client";

import { ETIQUETTE_GROUPE_BIENTOT } from "@baticlair/domain";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { api as apiGroupe } from "@/lib/api";
import { dateCourte } from "@/lib/ag-v1";
import { QUESTION_DE_MODELE, ReferencesCatalogue, useReferencesCatalogue } from "@/components/references-catalogue";
import Link from "next/link";
import { Check, ChevronDown, Eye, Info, ListChecks, MessageSquareText, Pencil, Plus, Send, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type ItemEdit } from "@/components/purchase-list";
import { type DecisionHandlers } from "@/components/takeoff-view";
import { DetailDuCalcul } from "@/components/detail-du-calcul";
import { SelectionBar, type SelectionSend } from "@/components/selection-send";
import { Button, ErrorNotice } from "@/components/ui";
import type { ApiError, PurchaseItem, ScreenRow, Takeoff, TakeoffDecision } from "@/lib/api";
import { nombreDuCalcul, origineDeLaLigne } from "@/lib/origine-ligne";
import { enMetres, parseQuantity, shortName } from "@/lib/labels";
import { COMMENCER_LES_POINTS, noterLesLaissees, pasEncoreEnvoyes } from "@/lib/points-a-verifier";

/**
 * §50.7 L'ÉCRAN 3 EST LE DOCUMENT (fondateur, 2026-10-10) : « Ton chantier », ce que le fournisseur recevra.
 *  - en haut, « Le chantier en bref » (le même que chez le fournisseur) : chaque ligne se corrige ou se retire ;
 *  - la liste : une ligne par fourniture (point, nom, quantité, unité) ; une ligne orange garde son point et sa raison en
 *    cinq mots, sans carte dépliée ;
 *  - sur le document même : un tap ouvre la ligne (moins / plus, boutons de choix, « C'est bon », corbeille), un tap sur
 *    le nom le corrige, un glissement vers la gauche la retire ; aucun écran intermédiaire, plus de voix ;
 *  - en bas, figés, deux boutons : « Aperçu » (le mail et le PDF du fournisseur) et « Demander les prix à mes négoces » (point 8, 28 octobre) ; en petit
 *    dessous, « Ajouter un article » ; à côté du titre « Fournitures », « Envoyer une partie » (une partie chez un
 *    fournisseur, le reste chez un autre).
 */
export function SupplyList({
  projectId,
  takeoff,
  editable,
  pending,
  handlers,
  onEditItem,
  onSetAside,
  onSend,
  onPreview,
  sent = false,
  docked = true,
  selection,
  onAdd,
  onBrief,
  onMobiiz = null,
  error = null,
  groupePreciser,
  auGroupe,
  groupeDispo,
  groupeBientot,
  groupeBientotInfo,
  onGroupe,
}: {
  /** Le texte de l'étiquette (« Groupé bientôt dans le Finistère ») et le département à prévenir. */
  groupeBientotInfo?: { texte: string; departement: string };
  /** « Aussi en groupé » (Greg, 27 décembre 2026) : un toucher ajoute la ligne au groupé, un second la retire ; rend la phrase à dire, ou null. */
  onGroupe?: (key: string, groupe: boolean) => Promise<string | null>;
  /** Département pas encore ouvert au groupé (Greg, 26 décembre 2026) : « Groupé bientôt dans ton département », discret. */
  groupeBientot?: ReadonlySet<string>;
  /** Les lignes que le groupé du département peut prendre (Greg, 12 décembre 2026) : une étiquette « Dispo en groupé » sur
   *  la ligne, un toucher l'ajoute (clé de la ligne → lien). Avant : une grande carte en haut de la liste. */
  groupeDispo?: ReadonlyMap<string, string>;
  /** Les lignes du catalogue ACTIF du groupé qui attendent leur référence (Greg, 5 décembre 2026) : seules elles disent « Précise pour l'ajouter au groupé ». */
  groupePreciser?: ReadonlySet<string>;
  /** Les lignes déjà au groupé, avec la date de clôture de leur session (« Aussi dans le groupé du 22 décembre »). */
  auGroupe?: ReadonlyMap<string, string | null>;
  /** « Modifier avec Mobiiz » (Greg, 5 décembre 2026) : dans la barre d'envoi collée en bas, avec « Aperçu » ; il ne recouvre
   *  jamais une ligne ni « Ajouter un article ». */
  onMobiiz?: (() => void) | null;
  /** Le dernier geste refusé par le serveur : dit DANS la ligne ouverte, là où l'artisan vient de toucher. */
  error?: ApiError | null;
  /** §50.3 : « Ajouter un article », en petit sous le bouton d'envoi. */
  onAdd?: () => void;
  /** §50.7 : une ligne du chantier en bref, réécrite (texte) ou retirée (vide). */
  onBrief?: (cle: string, texte: string) => Promise<void>;
  /** §48.5 : « Envoyer une sélection à un autre fournisseur » (absent : la fonction n'existe pas ici). */
  selection?: SelectionSend;
  /** Une barre de chat est en bas de l'écran : le gros bouton se pose au-dessus d'elle. Sur la page des fournitures, non. */
  docked?: boolean;
  /** La demande est déjà partie : le gros bouton mène aux fournisseurs, il ne propose plus un premier envoi. */
  sent?: boolean;
  /** Liste déjà validée (elle peut partir) : dit en haut, et « Envoyer » ouvre directement l'aperçu. */
  validated?: boolean;
  /** Le chantier : l'avertissement fermé ne revient plus pour lui. */
  projectId: string;
  takeoff: Takeoff;
  editable: boolean;
  pending: boolean;
  handlers: DecisionHandlers;
  onEditItem: (item: PurchaseItem, edit: ItemEdit) => Promise<void>;
  /** Mettre la ligne de côté (après les 3 s d'« Annuler »). */
  onSetAside: (row: ScreenRow) => Promise<void>;
  onSend: () => void;
  /** « Aperçu » (retour du fondateur, 2026-10-10) : le mail et le PDF tels que le fournisseur les reçoit. */
  onPreview?: () => void;
}) {
  const p = takeoff.purchase;
  const screen = p.screen;
  const items = new Map(p.toBuy.map((b) => [b.key, b]));
  const quotes = new Map(p.toQuote.map((q) => [q.key, q]));
  const decisions = new Map(takeoff.view.decisions.map((d) => [d.key, d]));
  const [removing, setRemoving] = useState<string[]>([]);
  const [effacerTout, setEffacerTout] = useState(false);
  // §48.5 : cases à cocher seulement après le petit bouton ; par défaut l'écran ne change pas.
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  // UN SEUL AVERTISSEMENT (Greg, 25 décembre 2026) : fermé d'un toucher, il ne revient plus pour ce chantier (sur l'appareil).
  const cleNote = `note-liste-fermee:${projectId}`;
  const [noteFermee, setNoteFermee] = useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(cleNote) === "1";
    } catch {
      return false;
    }
  });
  const fermerNote = () => {
    setNoteFermee(true);
    try {
      localStorage.setItem(cleNote, "1");
    } catch {}
  };
  // « Envoyer » touché avec des lignes orange : la phrase dit pourquoi rien ne part.
  const [blocked, setBlocked] = useState(false);
  const articleOf = (r: ScreenRow) => r.itemKey ?? (r.quoteKey ? `quote:${r.quoteKey}` : null);
  const hidden = (r: ScreenRow) => removing.includes(r.key);
  const tout = screen.groups.flatMap((g) => g.rows).filter((r) => !hidden(r));
  // CE QUE VOIT L'ARTISAN ≠ CE QUE REÇOIT LE NÉGOCE (Greg, 5 décembre 2026). Un POINT NON RÉGLÉ (une ligne sans quantité, qui
  // attend sa question, ou une ligne à faire chiffrer) n'est PAS dans la liste : il est en haut, dans le bloc rouge « À valider
  // avant l'envoi », et ne part jamais chez le négoce (ni PDF, ni e-mail). Avant : orange dans la liste, puis « 2. À préciser »
  // dans le PDF.
  const sansQuantite = (r: ScreenRow) => {
    const q = (r.itemKey ? items.get(r.itemKey)?.quantity : null) ?? r.pending?.quantity ?? null;
    return !q || /\?|à préciser/i.test(q);
  };
  const nonRegle = (r: ScreenRow) => !(selection?.sent.has(articleOf(r) ?? "")) && (Boolean(r.quoteKey) || (r.status === "check" && (Boolean(r.pending) || sansQuantite(r))));
  const points = tout.filter(nonRegle);
  const rows = tout.filter((r) => !nonRegle(r));
  const toCheck = rows.filter((r) => r.status === "check");
  // APRÈS L'ENVOI (Greg, 13 décembre 2026) : « 2 articles pas encore envoyés », un toucher pour les compléter, puis les
  // envoyer chez les mêmes négoces. Avant : le bloc « À valider avant l'envoi » restait tel quel, sans dire qu'ils n'étaient
  // pas partis.
  const envoyee = sent || Boolean(selection?.parts.length);
  const pretesApres = selection ? pasEncoreEnvoyes(takeoff, selection.sent, envoyee).pretes : [];
  const [envoiApres, setEnvoiApres] = useState<"" | "envoi" | "fait">("");
  const nonEnvoyes = points.length + pretesApres.length;
  // TOUT EST PARTI PAR PARTIES (Greg, 26 décembre 2026, iPhone : chaque ligne « Envoyé · Calipro », et toujours « Demander les
  // prix » en gros) : la barre ne propose plus de redemander, elle mène aux réponses des négoces (onglet Offres).
  const toutParti = !sent && Boolean(selection?.parts.length) && points.length === 0 && rows.length > 0 && rows.every((r) => selection!.sent.has(articleOf(r) ?? ""));
  // « Tout est bon, envoyer » (Greg, 13 décembre 2026) : chaque ligne orange gardée telle quelle d'un geste : la confirmation
  // de sa décision, ou « Au choix du fournisseur » pour ce qui reste à préciser (teinte, finition).
  const gardeDe = (r: ScreenRow): (() => Promise<void>) | null => {
    const d = r.decisionKey ? decisions.get(r.decisionKey) : undefined;
    if (d?.primary && d.primary.action !== "edit" && d.primary.action !== "answer" && !d.key.startsWith(AI_ADDITION)) return () => handlers.onDecide(d);
    const ask = r.itemKey ? items.get(r.itemKey)?.asks?.find((a) => a.options.some((o) => o.value === "ok")) : undefined;
    return ask ? () => handlers.onAnswer(ask.key, "ok") : null;
  };
  const gardable = (r: ScreenRow) => gardeDe(r) !== null;
  const toutGarder = async () => {
    for (const r of toCheck) await gardeDe(r)?.();
  };
  // « Demander les prix » avec un point non réglé : « 1 point n'est pas encore réglé : il ne partira pas au négoce. »
  const [avertir, setAvertir] = useState(false);
  // « N points à vérifier », puis « Commencer » (Greg, 8 décembre 2026) : la liste ouvre le premier point, et à chaque ligne
  // refermée, le suivant encore à régler ; rien de plus à régler, le parcours s'arrête.
  const [enCours, setEnCours] = useState<string | null>(null);
  const aParcourir = [...points, ...toCheck].map((r) => r.key);
  const aParcourirRef = useRef(aParcourir);
  useEffect(() => {
    aParcourirRef.current = aParcourir;
  });
  useEffect(() => {
    const commencer = () => setEnCours(aParcourirRef.current[0] ?? null);
    window.addEventListener(COMMENCER_LES_POINTS, commencer);
    return () => window.removeEventListener(COMMENCER_LES_POINTS, commencer);
  }, []);
  const suivant = (ferme: string) => {
    if (enCours !== ferme) return;
    // La ligne refermée est peut-être encore là (« Fermer » sans rien régler) : on passe à celle d'après.
    const reste = aParcourir;
    const i = reste.indexOf(ferme);
    const apres = i >= 0 ? reste.slice(i + 1) : reste;
    setEnCours(apres[0] ?? null);
  };
  const baseLabel = (r: ScreenRow) =>
    r.itemKey ? (items.get(r.itemKey)?.kind === "direct" ? shortName(items.get(r.itemKey)!.label) : (items.get(r.itemKey)?.label ?? "")) : r.quoteKey ? shortName(quotes.get(r.quoteKey)?.label ?? "") : (r.pending?.label ?? "");
  // Deux cartes au même nom (« Bandes zinc » de la rive et de la ventilation) : chacune dit sa pièce, telle qu'écrite au devis.
  const allRows = screen.groups.flatMap((g) => g.rows);
  const twins = new Set(allRows.map(baseLabel).filter((l, i, a) => l && a.indexOf(l) !== i));
  const labelOf = (r: ScreenRow) => {
    const label = baseLabel(r);
    const line = twins.has(label) && r.lineIds.length === 1 ? takeoff.lines.find((l) => l.id === r.lineIds[0]) : undefined;
    return line ? `${label} · ${shortName(line.article ?? line.designation)}` : label;
  };

  // Retirer une ligne (glisser à gauche, ou « Retirer » dans sa fiche) : cachée tout de suite. Un retrait après l'autre : la
  // dernière réponse du serveur les contient tous.
  // RÈGLE CHANGÉE (Greg, 8 décembre 2026, check UX point 12 ; avant §50.4 : « plus d'Annuler après un retrait ») : pendant
  // 5 secondes, « Ligne retirée · Annuler » la remet, rien n'est parti au serveur ; ensuite le retrait part pour de bon. Un
  // second retrait, ou l'écran qui se ferme, envoie tout de suite celui qui attendait.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [annulable, setAnnulable] = useState<{ row: ScreenRow; label: string } | null>(null);
  const attente = useRef<{ row: ScreenRow; timer: ReturnType<typeof setTimeout> } | null>(null);
  const envoyerRetrait = (r: ScreenRow) => {
    queue.current = queue.current
      .then(() => onSetAside(r))
      .catch(() => undefined)
      .finally(() => setRemoving((keys) => keys.filter((k) => k !== r.key)));
  };
  const envoyerLAttente = () => {
    const a = attente.current;
    if (!a) return;
    clearTimeout(a.timer);
    attente.current = null;
    envoyerRetrait(a.row);
  };
  const putAside = (r: ScreenRow) => {
    envoyerLAttente();
    setRemoving((keys) => [...keys, r.key]);
    setAnnulable({ row: r, label: labelOf(r) });
    attente.current = {
      row: r,
      timer: setTimeout(() => {
        attente.current = null;
        setAnnulable(null);
        envoyerRetrait(r);
      }, 5_000),
    };
  };
  const annulerRetrait = () => {
    const a = attente.current;
    if (!a) return;
    clearTimeout(a.timer);
    attente.current = null;
    setAnnulable(null);
    setRemoving((keys) => keys.filter((k) => k !== a.row.key));
  };
  // Envoyer, l'aperçu, Mobiiz ou une partie partent après le retrait en attente : le serveur doit voir la liste telle qu'à l'écran.
  const apresLesRetraits = (fn: () => void) => {
    envoyerLAttente();
    setAnnulable(null);
    void queue.current.then(fn);
  };
  const envoyerLAttenteRef = useRef(envoyerLAttente);
  useEffect(() => {
    envoyerLAttenteRef.current = envoyerLAttente;
  });
  useEffect(() => () => envoyerLAttenteRef.current(), []);

  // §50.3 : une liste, comme un bon de commande : les oranges d'abord, puis les vertes, chacune dans l'ordre du devis.
  // §48.5 : entrer en sélection coche chaque ligne prête et pas encore envoyée à part (« je dois tout avoir de coché ») ;
  // l'artisan décoche ce qui ne part pas.
  const startSelecting = () => {
    setChecked(new Set(selectable));
    setSelecting(true);
  };
  const stopSelecting = () => setSelecting(false);
  // La commande répartie : ce qui n'est encore parti chez aucun fournisseur, dont les lignes orange à vérifier d'abord.
  const unsent = rows.filter((r) => articleOf(r) && !selection?.sent.has(articleOf(r)!));
  const unsentToCheck = unsent.filter((r) => r.status === "check").length;
  const ordered = [...rows.filter((r) => r.status === "check"), ...rows.filter((r) => r.status !== "check")];
  // §52 (directive du fondateur, 2026-10-12 : « multi métiers ») : un devis à plusieurs lots donne une section par lot
  // (« Électricité », « Sanitaire »), chacune avec ses lignes, les oranges d'abord ; un devis d'un seul lot, une liste.
  const parLot = screen.groups.some((g) => g.key.startsWith("lot:"));
  // Écran « Fournitures » (Greg, 22 novembre 2026) : les petites fournitures (les consommables) repliées en bas,
  // sous « Autres fournitures » ; jamais une ligne à vérifier, jamais en sélection (tout se coche).
  const kindOf = new Map(screen.groups.flatMap((g) => g.rows.map((r) => [r.key, g.kind] as const)));
  // Une ligne déjà partie à part reste en vue, avec son « Envoyé · négoce ».
  const autre = (r: ScreenRow) =>
    r.status !== "check" && !(articleOf(r) && selection?.sent.has(articleOf(r)!)) && kindOf.get(r.key) === "consommables";
  const replier = !parLot && !selecting && ordered.some(autre) && ordered.some((r) => !autre(r));
  const autres = replier ? ordered.filter(autre) : [];
  const sections = parLot
    ? screen.groups.map((g) => {
        const own = g.rows.filter((r) => !hidden(r) && !nonRegle(r));
        return { key: g.key, label: g.label as string | null, rows: [...own.filter((r) => r.status === "check"), ...own.filter((r) => r.status !== "check")] };
      }).filter((x) => x.rows.length > 0)
    : [{ key: "liste", label: null as string | null, rows: ordered.filter((r) => !replier || !autre(r)) }];
  // Les lignes qu'on peut cocher : prêtes (pas orange), avec un article, pas encore parties à part.
  const cochable = (r: ScreenRow) => r.status !== "check" && !nonRegle(r) && Boolean(articleOf(r)) && !selection?.sent.has(articleOf(r)!);
  const selectable = rows.filter(cochable).map((r) => articleOf(r)!);
  const rangee = (r: ScreenRow, point = false) => (
          <Row
            key={r.key}
            point={point}
            pourLeGroupe={Boolean(r.itemKey && groupePreciser?.has(r.itemKey))}
            {...(r.itemKey && auGroupe?.has(r.itemKey) ? { auGroupe: auGroupe.get(r.itemKey) ?? null } : {})}
            {...(r.itemKey && !selecting && groupeDispo?.has(r.itemKey) ? { groupeDispo: groupeDispo.get(r.itemKey)! } : {})}
            {...(r.itemKey && !selecting && onGroupe ? { onGroupe: (on: boolean) => onGroupe(r.itemKey!, on) } : {})}
            {...(r.itemKey && !selecting && groupeBientot?.has(r.itemKey) ? { groupeBientot: true, ...(groupeBientotInfo ? { groupeBientotInfo } : {}) } : {})}
            {...(selection && articleOf(r) && selection.sent.has(articleOf(r)!) ? { sentTo: selection.sent.get(articleOf(r)!)! } : {})}
            {...(selecting
              ? {
                  selectMode: {
                    checked: checked.has(articleOf(r) ?? ""),
                    // Une ligne orange se vérifie d'abord ; une ligne sans article (question) ne part pas (une ligne déjà
                    // envoyée à part reste décochée, pas grisée).
                    disabled: !articleOf(r) || r.status === "check",
                    onToggle: () =>
                      setChecked((prev) => {
                        const next = new Set(prev);
                        const k = articleOf(r)!;
                        if (next.has(k)) next.delete(k);
                        else next.add(k);
                        return next;
                      }),
                  },
                }
              : {})}
            row={r}
            takeoff={takeoff}
            label={labelOf(r)}
            editable={editable}
            pending={pending}
            handlers={handlers}
            decision={r.decisionKey ? decisions.get(r.decisionKey) : undefined}
            onEdit={onEditItem}
            onSetAside={() => putAside(r)}
            ouvrir={enCours === r.key}
            onFerme={() => suivant(r.key)}
            error={error}
          />
  );
  const allChecked = selectable.length > 0 && selectable.every((k) => checked.has(k));

  return (
    <section aria-label="Liste des fournitures" className="flex flex-col">
      {/* TOUJOURS VISIBLE (recette du 1er janvier 2027, G3). RÈGLE CHANGÉE : avant, en tête de la liste (hors de l'écran quand
          on retire une ligne du bas d'une liste longue) → collé en bas de l'écran, au-dessus de la barre d'envoi. */}
      {annulable ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav-height)+var(--nav-gap)+92px)] z-[55] flex justify-center px-4 lg:bottom-24 lg:pl-64">
          <div role="status" data-testid="ligne-retiree" className="pointer-events-auto flex min-h-12 w-full max-w-md items-center gap-3 rounded-xl border border-line bg-surface px-4 shadow-float">
            <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{`Ligne retirée : ${annulable.label}`}</span>
            <button type="button" onClick={annulerRetrait} className="pressable inline-flex min-h-11 shrink-0 items-center text-[15px] font-extrabold text-accent-text underline underline-offset-4">
              Annuler
            </button>
          </div>
        </div>
      ) : null}
      {/* PROPOSITION 01 (Greg, 11 décembre 2026) : le bandeau « Quantités à vérifier » est retiré ; « N points à vérifier ·
          Commencer », en haut du chantier, mène au premier point, puis au suivant. */}
      {envoyee && nonEnvoyes > 0 && !selecting ? (
        <section id="points-a-valider" aria-label="Pas encore envoyés" className="mb-3 flex flex-col gap-2 rounded-[20px] border-2 border-accent bg-surface p-3">
          <h3 className="flex items-center gap-2 px-1 text-[16px] font-extrabold text-ink">
            <span className="size-2.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
            {`${nonEnvoyes} article${nonEnvoyes > 1 ? "s" : ""} pas encore envoyé${nonEnvoyes > 1 ? "s" : ""}`}
          </h3>
          <p className="px-1 text-[14px] leading-snug text-muted">
            {points.length > 0 ? "Complète-les, puis envoie-les à tes négoces." : "Ils sont complétés : envoie-les à tes négoces."}
          </p>
          {points.length > 0 ? <ul aria-label="Articles à compléter" className="flex flex-col">{points.map((r) => rangee(r, true))}</ul> : null}
          <div className="flex flex-wrap gap-2">
            {points.length > 0 ? (
              <Button variant={pretesApres.length > 0 ? "secondary" : "primary"} className="min-w-0 flex-1" onClick={() => setEnCours(points[0]!.key)}>
                Les compléter
              </Button>
            ) : null}
            {pretesApres.length > 0 && selection && selection.derniers.length > 0 ? (
              <Button
                className="min-w-0 flex-1"
                pending={envoiApres === "envoi"}
                onClick={() => {
                  setEnvoiApres("envoi");
                  void selection
                    .send(pretesApres.map((r) => r.itemKey ?? `quote:${r.quoteKey}`), [...selection.derniers])
                    .then(() => setEnvoiApres("fait"))
                    .catch(() => setEnvoiApres(""));
                }}
              >
                <Send size={18} aria-hidden="true" />
                {`Les envoyer à mes négoces (${pretesApres.length})`}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
      {envoiApres === "fait" && nonEnvoyes === 0 ? (
        <p role="status" className="mb-3 rounded-xl bg-ok-bg p-3 text-[15px] font-semibold text-ok">C&apos;est parti chez tes négoces : toute la liste est envoyée.</p>
      ) : null}
      {points.length > 0 && !selecting && !envoyee ? (
        // Greg, 5 décembre 2026 : « ce qui reste à régler dans un bloc ROUGE séparé, en haut : À valider avant l'envoi (1), avec
        // pour chaque point la question et un bouton Préciser ». La ligne garde ses gestes (Préciser ouvre sa question).
        <section id="points-a-valider" aria-label="À valider avant l'envoi" className="mb-3 flex flex-col gap-1 rounded-[20px] border-2 border-danger bg-surface p-3">
          <h3 className="flex items-center gap-2 px-1 text-[15px] font-extrabold text-danger">
            <span className="size-2.5 shrink-0 rounded-full bg-danger" aria-hidden="true" />
            {`À valider avant l'envoi (${points.length})`}
          </h3>
          <p className="px-1 text-[13px] leading-snug text-muted">Ces points ne partent pas au négoce tant qu&apos;ils ne sont pas réglés.</p>
          <ul aria-label="Points à valider" className="flex flex-col">
            {points.map((r) => rangee(r, true))}
          </ul>
        </section>
      ) : null}
      {/* PROPOSITION 01 (Greg, 11 décembre 2026) : les articles tout de suite. Avant : « Ton chantier » en 24 px et « C'est ce
          que reçoit le négoce. » au-dessus de la liste ; le titre reste pour les lecteurs d'écran, l'aide va à « Fournitures ». */}
      <header className="flex flex-col gap-0.5 max-lg:-mt-2">
        <h2 className="sr-only">Ton chantier</h2>
        {/* UN SEUL AVERTISSEMENT, COURT (Greg, 25 décembre 2026, iPhone). RÈGLE CHANGÉE : avant, « Liste tirée de ton devis :
            vérifie les quantités » ici ET « Mobiiz peut se tromper : vérifie ta liste avant l'envoi » au-dessus de l'envoi. */}
        {editable && !sent && !noteFermee ? (
          <p role="note" className="flex items-center gap-1.5 text-[13px] leading-snug text-muted">
            <Info size={14} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0 flex-1">{takeoff.documentId ? "Vérifie ta liste, tirée de ton devis, avant l'envoi." : "Vérifie ta liste avant l'envoi."}</span>
            <button type="button" aria-label="Fermer la note" onClick={fermerNote} className="-my-2.5 grid size-11 shrink-0 place-items-center rounded-full active:bg-ground">
              <X size={14} aria-hidden="true" />
            </button>
          </p>
        ) : null}
        {/* §52 (retour du fondateur, 2026-10-12) : un métier pas encore relu par un artisan le dit, ici et dans le PDF. */}
        {takeoff.ratiosEnValidation ? (
          <p className="mt-2 self-start rounded-full bg-warn-bg px-3 py-1 text-[12px] font-semibold text-warn">Ratios en cours de validation</p>
        ) : null}
        {/* Lecture lot par lot (décision du fondateur, 24 octobre 2026) : une partie non lue est dite, les autres restent. */}
        {/* Ce que l'artisan doit savoir (Greg, 12 décembre 2026 : une pente sous le minimum du matériau), sans bloquer ;
            jamais envoyé au négoce. */}
        {(takeoff.purchase.warnings ?? []).map((phrase) => (
          <p key={phrase} role="alert" className="mt-2 rounded-2xl bg-warn-bg px-3 py-2 text-[14px] leading-snug font-semibold text-warn">
            {phrase}
          </p>
        ))}
        {(takeoff.lotsNonLus ?? []).map((phrase) => (
          <p key={phrase} role="status" className="mt-2 rounded-2xl bg-warn-bg px-3 py-2 text-[14px] font-semibold text-warn">
            {phrase}
          </p>
        ))}
      </header>
      {/* Retour du fondateur (2026-10-11) : « je ne vois toujours pas la possibilité d'envoyer une partie du quantitatif à un
          négoce, puis une autre partie à un autre ». Un vrai bouton à côté du titre, visible sans descendre ; en sélection,
          une phrase dit quoi faire et « Tout cocher » / « Tout décocher » règle la liste d'un geste. */}
      <div className="mb-1 flex min-h-10 items-center justify-between gap-2 max-lg:-my-1">
        <span className="flex items-center gap-1">
          {/* Greg, 12 décembre 2026 : « 12 fournitures » et « Envoyer une partie » sur une ligne, sans le bouton « ? ». */}
          <h3 className="text-[15px] font-extrabold">{`${rows.length} fourniture${rows.length > 1 ? "s" : ""}`}</h3>
        </span>
        {selecting ? (
          <button
            type="button"
            onClick={() => setChecked(allChecked ? new Set() : new Set(selectable))}
            className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-bold text-accent-text"
          >
            {allChecked ? "Tout décocher" : "Tout cocher"}
          </button>
        ) : editable && selection && rows.length > 1 ? (
          <span className="flex flex-wrap justify-end gap-1.5">
            {selection && rows.length > 1 ? (
              <button
                type="button"
                onClick={startSelecting}
                className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface bg-clip-padding px-4 text-[14px] font-semibold text-ink active:bg-ground max-lg:border-y-4 max-lg:border-y-transparent"
              >
                <ListChecks size={16} aria-hidden="true" />
                Envoyer une partie
              </button>
            ) : null}
          </span>
        ) : null}
      </div>
      {/* Greg, 28 octobre 2026 (point 2) : plus de légende (une case vide donne envie de cocher et ne fait rien) ; l'état est
          sur chaque ligne : bordure gauche orange, « À vérifier », « Valider ». Aucune case à cocher qui ne soit une action. */}
      {selecting ? (
        <p className="mb-2 text-[14px] leading-snug font-bold text-ink">
          Coche ce qui part chez ce fournisseur. Le reste pourra partir chez un autre.
        </p>
      ) : null}
      {sections.map((section) => (
      <div key={section.key} className={section.label ? "mt-3 first:mt-0" : ""}>
      {section.label ? (
        <h4 className="mb-1.5 flex min-h-10 items-center justify-between gap-2 px-1 text-[15px] font-extrabold">
          <span>{section.label}</span>
          {/* §52 : chaque lot part chez son négoce : en sélection, un tap coche tout ce lot (ses lignes prêtes). */}
          {selecting ? (
            <button
              type="button"
              onClick={() => setChecked(new Set(section.rows.filter(cochable).map((r) => articleOf(r)!)))}
              className="pressable inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink active:bg-ground"
            >
              Cocher cette partie
            </button>
          ) : (
            <span className="text-[13px] font-bold text-muted">
              {section.rows.length} ligne{section.rows.length > 1 ? "s" : ""}
            </span>
          )}
        </h4>
      ) : null}
      <ul aria-label={section.label ? `Fournitures · ${section.label}` : "Fournitures"} className={`flex flex-col ${selecting ? "gap-2" : "border-t border-line"}`}>
        {section.rows.map((r) => rangee(r))}
      </ul>
      </div>
      ))}
      {autres.length > 0 ? (
        <details className="group border-b border-line">
          <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-2 text-[15px] font-extrabold">
            <span>Autres fournitures</span>
            <span className="flex items-center gap-1.5 text-[13px] font-bold text-muted">
              {`${autres.length} ligne${autres.length > 1 ? "s" : ""}`}
              <ChevronDown size={16} aria-hidden="true" className="transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <ul aria-label="Autres fournitures" className="flex flex-col border-t border-line">
            {autres.map((r) => rangee(r))}
          </ul>
        </details>
      ) : null}
      {/* Nouveau cap (22 octobre) : un gros « + Ajouter » sous les cartes (avant : un petit lien sous l'envoi). */}
      {editable && onAdd && !selecting ? (
        <button
          type="button"
          onClick={onAdd}
          aria-label="Ajouter un article"
          className="pressable mt-2 flex min-h-13 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface text-[16px] font-semibold text-ink active:bg-ground"
        >
          <Plus size={22} strokeWidth={2.6} aria-hidden="true" />
          Ajouter un article
        </button>
      ) : null}
      {/* « Tout effacer » (Greg, 12 décembre 2026) : le seul geste de la liste qui demande une confirmation. */}
      {editable && !selecting && !sent && tout.length > 1 ? (
        effacerTout ? (
          <div role="alertdialog" aria-label="Tout effacer" className="mt-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
            <p className="text-[15px] leading-snug font-bold text-ink">{`Effacer les ${tout.length} lignes de ta liste ?`}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="secondary" className="min-w-0 flex-1" onClick={() => setEffacerTout(false)}>
                Garder ma liste
              </Button>
              <Button
                className="min-w-0 flex-1"
                onClick={() => {
                  setEffacerTout(false);
                  envoyerLAttente();
                  setAnnulable(null);
                  const toutes = [...tout];
                  setRemoving((keys) => [...keys, ...toutes.map((r) => r.key)]);
                  for (const r of toutes) envoyerRetrait(r);
                }}
              >
                Tout effacer
              </Button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setEffacerTout(true)} className="mt-1 flex min-h-11 w-full items-center justify-center text-[13px] font-semibold text-muted underline-offset-2 active:underline">
            Tout effacer
          </button>
        )
      ) : null}
      {/* Proposition 01 : « Le chantier en bref » (ce que lit le négoce en tête du PDF) vient après les articles. */}
      {takeoff.bref && takeoff.bref.length > 0 ? <div className="mt-3"><Brief takeoff={takeoff} editable={editable && Boolean(onBrief)} pending={pending} onBrief={onBrief} /></div> : null}
      {/* §49.9 : les lignes du devis sans fourniture (heures, forfait, évacuation) ne sont pas dans la liste et ne partent
          jamais ; repliées, fermées par défaut, pour que l'artisan voie qu'elles ont été lues. */}
      {takeoff.sansFourniture && takeoff.sansFourniture.length > 0 ? (
        <details className="group mt-3 rounded-2xl px-1">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 text-[13px] font-bold text-muted">
            {takeoff.sansFourniture.length} ligne{takeoff.sansFourniture.length > 1 ? "s" : ""} sans fourniture
            <ChevronDown size={15} aria-hidden="true" className="transition-transform group-open:rotate-180" />
          </summary>
          <ul aria-label="Lignes sans fourniture" className="flex flex-col gap-1.5 pt-1 pb-1">
            {takeoff.sansFourniture.map((l) => (
              <li key={l.lineId} className="flex items-baseline justify-between gap-3 text-[13px] leading-snug text-muted">
                <span className="min-w-0">{l.label}</span>
                {l.measure ? <span className="shrink-0 font-bold">{l.measure}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* Retour du fondateur (2026-10-10) : « il pourra envoyer le reste de la fourniture vers un autre fournisseur ». Dès
          qu'une part est partie, la liste dit la répartition et propose le reste, déjà coché, à un autre fournisseur. */}
      {selection && selection.parts.length > 0 && !selecting ? (
        <section aria-label="Commande répartie" className="mt-3 flex flex-col gap-2 rounded-xl bg-surface p-3 shadow-card">
          <h3 className="text-[13px] font-extrabold text-muted">Commande répartie</h3>
          <ul className="flex flex-col gap-1">
            {selection.parts.map((p) => (
              <li key={p.supplierId} className="flex items-center gap-2 text-[15px] font-bold">
                <Check size={16} className="shrink-0 text-ok" aria-hidden="true" />
                <span>{`${p.name} · ${p.lines} ligne${p.lines > 1 ? "s" : ""}`}</span>
              </li>
            ))}
          </ul>
          {unsent.length > 0 ? (
            <>
              {editable ? (
                <Button variant="secondary" className="w-full" onClick={startSelecting}>
                  <Send size={18} aria-hidden="true" />
                  {`Envoyer le reste (${unsent.length} ligne${unsent.length > 1 ? "s" : ""})`}
                </Button>
              ) : null}
              {unsentToCheck > 0 ? <p className="text-[13px] text-muted">{`Dont ${unsentToCheck} à vérifier d'abord.`}</p> : null}
            </>
          ) : (
            nonEnvoyes === 0 ? <p className="text-[14px] text-muted">Toute la liste est partie.</p> : null
          )}
        </section>
      ) : null}

      {/* §50.3 : en bas, l'aperçu et l'envoi ; dessous, en petit, les autres gestes. Seuls les deux boutons restent collés en
          bas ; les liens suivent la liste, jamais par-dessus. */}
      {selecting && selection ? (
        <div className={`sticky z-10 mt-2 fade-ground pt-6 ${docked ? "bottom-[68px] pb-5 lg:bottom-[70px]" : "bottom-(--nav-space) pb-3 lg:bottom-0 lg:pb-[max(12px,env(safe-area-inset-bottom))]"}`}>
          <SelectionBar
            count={checked.size}
            alreadyServed={selection.parts.map((p) => p.supplierId)}
            onCancel={stopSelecting}
            onSend={async (supplierIds) => {
              envoyerLAttente();
              setAnnulable(null);
              await queue.current;
              await selection.send([...checked], supplierIds);
              setSelecting(false);
              setChecked(new Set());
            }}
          />
        </div>
      ) : (
        <>
          {/* RIEN NE PART VIDE : sans aucune fourniture (un devis de main-d'œuvre seule), pas de bouton d'envoi. */}
          {/* Greg, 5 décembre 2026 : même quand tout est dans le bloc rouge, le bouton reste ; il lance le contrôle avant l'envoi,
              qui dit précisément quoi régler (une pente trop faible pour l'ardoise, …). Rien ne part vide (le serveur refuse). */}
          {editable && (rows.length > 0 || points.length > 0) ? (
            // Retour du fondateur (2026-10-10) : « deux boutons flottants d'actions en bas (figé), un pour l'envoi et l'autre pour
            // prévisualiser le PDF et le mail envoyé », TOUJOURS là (« je ne vois toujours pas les deux boutons ») : avec des lignes
            // orange, l'aperçu s'ouvre quand même et « Envoyer » mène à la première ligne à régler (rien ne part avant).
            // UNE BARRE D'ACTION UNIQUE, SUR FOND PLEIN (Greg, 6 décembre 2026, iPhone : « Modifier avec Mobiiz », « Aperçu »,
            // « Demander les prix », le « + » et la navigation s'empilaient, et la liste passait entre les boutons). RÈGLE
            // CHANGÉE : avant, un bouton jaune au-dessus de deux boutons, sur un fondu → un seul bloc opaque, filet en haut :
            // « Demander les prix » en grand, « Aperçu » et « Modifier avec Mobiiz » en plus petit ; le « + » de la navigation
            // se cache sur cet écran ; sur téléphone, le fond descend jusque sous le menu (la liste ne se voit plus entre les deux).
            // Proposition 01 (Greg, 11 décembre 2026) : la barre sur UNE ligne est retenue ; la disposition à deux lignes
            // (`?barre=deux`) est supprimée. « Aperçu » et « Mobiiz » : l'icône au-dessus du nom.
            <div
              role="group"
              aria-label="Envoyer la liste"
              className={`sticky z-10 -mx-4 mt-2 flex flex-wrap gap-2 border-t border-line bg-ground px-4 pt-3 lg:mx-0 lg:px-0 ${docked ? "bottom-[68px] pb-3 lg:bottom-[70px]" : "bottom-0 pb-[calc(var(--nav-height)+var(--nav-gap)+12px)] lg:pb-[max(8px,env(safe-area-inset-bottom))]"}`}
            >
              {/* PLUS AUCUN BOUTON FLOTTANT (Greg, 25 décembre 2026, iPhone : il cachait « Voir le calcul » et les lignes). RÈGLE
                  CHANGÉE (26 décembre 2026) : avant, un rond au micro qui lançait la voix d'office → « Modifier », premier de la
                  rangée, qui laisse choisir : écrire ou parler (`ChoixEcrireParler`). */}
              {onMobiiz ? (
                <button type="button" aria-label="Modifier ma liste avec Mobiiz" onClick={() => apresLesRetraits(onMobiiz)} className="pressable flex min-h-[52px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl bg-accent px-2.5 text-[14px] font-semibold text-on-accent shadow-card">
                  <MessageSquareText size={18} strokeWidth={2.3} aria-hidden="true" />
                  Modifier
                </button>
              ) : null}
              {toutParti ? (
                <Link
                  href={`/chantiers/${encodeURIComponent(projectId)}?onglet=offres`}
                  scroll={false}
                  className="pressable inline-flex min-h-[52px] min-w-0 flex-[2] items-center justify-center gap-1.5 rounded-full bg-accent px-3 text-center text-[16px] leading-tight font-bold text-on-accent shadow-card"
                >
                  Voir les réponses des négoces
                </Link>
              ) : sent ? (
                <Button className="min-w-0 flex-1 px-3" variant="secondary" onClick={() => apresLesRetraits(onSend)}>
                  <Send size={18} aria-hidden="true" />
                  Voir la demande envoyée
                </Button>
              ) : (
                <Button
                  aria-label="Demander les prix à mes négoces"
                  className={`min-w-0 flex-[2] rounded-full! min-h-[52px] gap-1.5 px-2 py-1.5 text-center text-[16px] leading-tight font-bold! tracking-[-0.01em] text-balance shadow-card!`}
                  pending={pending}
                  onClick={() => {
                    // RIEN NE BLOQUE L'ENVOI (Greg, 13 décembre 2026) : des lignes encore orange ouvrent une petite question,
                    // « Tout est bon, envoyer » les garde telles quelles d'un toucher. Avant : « Règle d'abord N lignes orange ».
                    if (toCheck.length > 0) return setBlocked(true);
                    // Rien de prêt : pas d'« Envoyer sans » (rien ne partirait) ; le contrôle du serveur dit ce qui bloque.
                    if (points.length > 0 && rows.length > 0) return setAvertir(true);
                    apresLesRetraits(onSend);
                  }}
                >
                  {/* Sur un iPhone étroit, l'icône cède sa place. Revue UX (8 novembre 2026) : le texte débordait du bouton
                      jaune (iPhone SE, colonne du milieu sur ordinateur) ; il passe à la ligne plutôt que d'être coupé. */}
                  <Send size={18} aria-hidden="true" className="hidden min-[400px]:block" />
                  Demander les prix
                </Button>
              )}
              {onPreview ? (
                <button type="button" aria-label="Aperçu" onClick={() => apresLesRetraits(onPreview)} className={`pressable flex min-h-[52px] items-center justify-center border border-line bg-surface shrink-0 flex-col gap-0.5 rounded-2xl px-2.5 text-[14px] font-bold text-ink min-w-16`}>
                  <Eye size={18} aria-hidden="true" className="shrink-0" />
                  Aperçu
                </button>
              ) : null}
              {avertir && points.length > 0 && !sent ? (
                <div role="alertdialog" aria-label="Point non réglé" className="w-full rounded-2xl border border-line bg-surface p-3 shadow-card">
                  <p className="text-[15px] leading-snug font-bold text-ink">
                    {points.length > 1
                      ? `${points.length} points ne sont pas encore réglés : ils ne partiront pas au négoce.`
                      : "1 point n'est pas encore réglé : il ne partira pas au négoce."}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      className="min-w-0 flex-1"
                      onClick={() => {
                        setAvertir(false);
                        document.getElementById("points-a-valider")?.scrollIntoView?.({ block: "start", behavior: "smooth" });
                      }}
                    >
                      Le régler maintenant
                    </Button>
                    <Button
                      className="min-w-0 flex-1"
                      onClick={() => {
                        setAvertir(false);
                        noterLesLaissees(takeoff.id, points);
                        // Les points sans quantité attendent une réponse : le serveur ne valide pas la liste entière ; ce qui
                        // est prêt part comme « une partie » (même contrôle avant l'envoi). Une ligne à chiffrer seule
                        // n'empêche rien : l'envoi normal part sans elle.
                        if (selection && points.some((r) => r.status === "check")) startSelecting();
                        else apresLesRetraits(onSend);
                      }}
                    >
                      Envoyer sans
                    </Button>
                  </div>
                </div>
              ) : null}
              {blocked && toCheck.length > 0 && !sent ? (
                <div role="alertdialog" aria-label="Lignes à vérifier" className="w-full rounded-2xl border border-line bg-surface p-3 shadow-card">
                  <p className="text-[15px] leading-snug font-bold text-ink">
                    {toCheck.length > 1 ? `${toCheck.length} lignes ne sont pas encore vérifiées.` : "1 ligne n'est pas encore vérifiée."}
                  </p>
                  <p className="mt-0.5 text-[14px] leading-snug text-muted">Elles partent telles quelles si tu les gardes.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      className="min-w-0 flex-1"
                      onClick={() => {
                        setBlocked(false);
                        document.getElementById(`ligne-${toCheck[0]!.key}`)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
                      }}
                    >
                      Les vérifier
                    </Button>
                    <Button
                      className="min-w-0 flex-1"
                      pending={pending}
                      onClick={async () => {
                        setBlocked(false);
                        await toutGarder();
                        // Une ligne qui ne se garde pas d'un toucher (une vraie question sans réponse par défaut) ne part pas :
                        // le reste part comme « une partie » (même contrôle du serveur).
                        if (toCheck.some((r) => !gardable(r)) && selection) startSelecting();
                        else apresLesRetraits(onSend);
                      }}
                    >
                      Tout est bon, envoyer
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

        </>
      )}
    </section>
  );
}




/**
 * Le repère dit l'état d'un coup d'œil (§50.3) : une coche verte franche, prête à commander ; un point orange vif, à
 * préciser (retour du fondateur, 2026-10-12 : « vert franc, pas pâle », « orange vif, pas marron »).
 */
const DOT: Record<ScreenRow["status"], { ok: boolean; label: string }> = {
  ok: { ok: true, label: "sûr" },
  check: { ok: false, label: "à vérifier" },
  // §50.3 : vert ou orange, rien d'autre ; une ligne laissée au fournisseur est prête à partir.
  supplier: { ok: true, label: "sûr" },
};

/** Une ligne prête n'a rien de spécial ; une ligne à vérifier porte son repère (lu par VoiceOver, vu par la bordure). */
function StatusMark({ ok, label }: { ok: boolean; label: string }) {
  return ok ? null : <span className="sr-only" role="img" aria-label={label} />;
}

const FIELD = "min-h-11 w-full min-w-0 rounded-xl border-2 border-line bg-surface px-3 text-[15px] outline-none focus:border-accent";

/** Un texte qui se corrige sur place (le nom d'une ligne, une ligne du bref) : un tap, la case, « OK ». */
function InlineText({ label, value, pending, onSave, onCancel }: { label: string; value: string; pending: boolean; onSave: (v: string) => Promise<void>; onCancel: () => void }) {
  const id = useId();
  const [text, setText] = useState(value);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim() && text.trim() !== value) void onSave(text.trim());
        else onCancel();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input id={id} autoFocus value={text} onChange={(e) => setText(e.target.value)} className={FIELD} />
      <Button type="submit" className="min-h-11 shrink-0 px-4" pending={pending}>
        OK
      </Button>
    </form>
  );
}

/** §50.7 : une ligne du chantier en bref ; un tap la corrige, la corbeille la retire (au document comme chez le fournisseur). */
/**
 * « Le chantier en bref » (retour du fondateur, 2026-10-11) : UN texte descriptif, en un bloc, le même que chez le
 * fournisseur. « Modifier le bref » ouvre ses lignes : chacune se corrige ou se retire, le texte suit (et le calcul aussi,
 * §51). Le client et l'adresse n'y sont que si l'artisan coche la case : un négoce n'en a pas besoin pour chiffrer.
 */
function Brief({ takeoff, editable, pending, onBrief }: { takeoff: Takeoff; editable: boolean; pending: boolean; onBrief: ((cle: string, texte: string) => Promise<void>) | undefined }) {
  const [editing, setEditing] = useState(false);
  const id = useId();
  const texte = takeoff.brefTexte || (takeoff.bref ?? []).map((l) => l.texte).join(". ");
  return (
    <section aria-label="Le chantier en bref" className="mb-4 flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-extrabold text-muted">Le chantier en bref</h3>
        {editable ? (
          <button
            type="button"
            onClick={() => setEditing((e) => !e)}
            aria-label={editing ? "Terminer" : "Modifier le bref"}
            className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-bold text-accent-text"
          >
            {editing ? <Check size={15} aria-hidden="true" /> : <Pencil size={14} aria-hidden="true" />}
            {editing ? "Terminer" : "Modifier"}
          </button>
        ) : null}
      </div>
      <div className="rounded-xl border border-line bg-surface px-4 py-4">
        <p className="text-[15px] leading-relaxed text-ink">{texte}</p>
        {editing ? (
          <div className="mt-3 flex flex-col gap-2 border-t border-line pt-2">
            <ul className="flex flex-col divide-y divide-line">
              {(takeoff.bref ?? []).map((l) => (
                <BriefLine key={l.cle} text={l.texte} editable pending={pending} onSave={(t) => onBrief!(l.cle, t)} />
              ))}
            </ul>
            <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-[14px] font-bold">
              <input
                id={id}
                type="checkbox"
                checked={takeoff.brefAvecClient === true}
                disabled={pending}
                onChange={(e) => void onBrief!("avec-client", e.target.checked ? "oui" : "")}
                className="size-5 shrink-0 accent-accent"
              />
              Ajouter le nom du client et l&apos;adresse
            </label>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function BriefLine({ text, editable, pending, onSave }: { text: string; editable: boolean; pending: boolean; onSave: (t: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li className="flex flex-col gap-2 py-2">
        <InlineText label={`Modifier le bref : ${text}`} value={text} pending={pending} onCancel={() => setEditing(false)} onSave={async (t) => void (await onSave(t), setEditing(false))} />
        <button type="button" onClick={() => void onSave("")} className="inline-flex min-h-11 items-center gap-1.5 self-start text-[13px] font-bold text-danger">
          <Trash2 size={15} aria-hidden="true" />
          Retirer du bref
        </button>
      </li>
    );
  return (
    <li className="flex min-h-11 items-center">
      {editable ? (
        <button type="button" onClick={() => setEditing(true)} aria-label={`Modifier le bref : ${text}`} className="flex min-h-11 w-full items-center text-left text-[14px] leading-snug">
          {text}
        </button>
      ) : (
        <span className="text-[14px] leading-snug">{text}</span>
      )}
    </li>
  );
}

/**
 * §50.7 : une ligne du document. Fermée : le point, le nom, la quantité ; si orange, sa raison en cinq mots. Un tap l'ouvre
 * (moins / plus, boutons de choix, « C'est bon », corbeille) ; ouverte, un tap sur le nom le corrige ; un glissement vers la
 * gauche la retire. Aucun écran intermédiaire.
 */
function Row({
  row,
  pourLeGroupe = false,
  takeoff,
  label,
  editable,
  pending,
  handlers,
  decision,
  onEdit,
  onSetAside,
  selectMode,
  sentTo,
  auGroupe,
  groupeDispo,
  groupeBientot = false,
  groupeBientotInfo,
  onGroupe,
  ouvrir = false,
  onFerme,
  error = null,
  point = false,
}: {
  error?: ApiError | null;
  /**
   * Un point du bloc « À valider avant l'envoi » (Greg, 12 décembre 2026, dictée zinc : « Solin zinc · 4 m » sans un mot ni
   * un bouton) : il dit TOUJOURS pourquoi il ne part pas, en une phrase, et « Préciser » ouvre sa correction.
   */
  point?: boolean;
  /** « Commencer » (Greg, 8 décembre 2026) : la ligne s'ouvre d'elle-même ; refermée, elle passe au point suivant. */
  ouvrir?: boolean;
  onFerme?: () => void;
  /**
   * La ligne est AUSSI au groupé (Greg, 7 décembre 2026 : une ligne au groupé part aussi chez les négoces ; l'artisan compare
   * et choisit) : la date de clôture de sa session, ou null si elle n'est pas connue.
   */
  auGroupe?: string | null;
  /** La ligne peut partir au groupé (catalogue actif du département du chantier) : elle porte l'interrupteur « Aussi en groupé ». */
  groupeDispo?: string;
  groupeBientotInfo?: { texte: string; departement: string };
  /** Le toucher de l'interrupteur : rend la phrase à dire (« Ajouté au groupé du 4 janvier. »), ou null. */
  onGroupe?: (groupe: boolean) => Promise<string | null>;
  /** Département pas encore ouvert : « Groupé bientôt dans ton département », discret et sans geste. */
  groupeBientot?: boolean;
  /** §48.5 : mode sélection, une case à cocher à la place du point ; toucher la ligne la coche. */
  selectMode?: { checked: boolean; disabled: boolean; onToggle: () => void; /** Ce que la case fait (« Proposer au groupé »), « Envoyer à part » sinon. */ label?: string; /** Pourquoi la case est grisée. */ note?: string };
  /** §48.5 : déjà envoyée à part (« Envoyé · fournisseur »), toujours visible dans la liste. */
  sentTo?: string;
  /** La ligne est du catalogue actif du groupé et attend sa référence. */
  pourLeGroupe?: boolean;
  row: ScreenRow;
  takeoff: Takeoff;
  label: string;
  editable: boolean;
  pending: boolean;
  handlers: DecisionHandlers;
  /** La remarque qui met la ligne en orange : elle se règle dans la ligne ouverte (§49.8). */
  decision?: TakeoffDecision | undefined;
  /** Les questions de cette ligne posées sur une autre ligne (clé → nom de la ligne qui porte les boutons). */
  onEdit: (item: PurchaseItem, edit: ItemEdit) => Promise<void>;
  onSetAside: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [demande, setDemande] = useState(false);
  if (ouvrir !== demande) {
    setDemande(ouvrir);
    if (ouvrir) setOpen(true);
  }
  const ouverteRef = useRef(open);
  const onFermeRef = useRef(onFerme);
  useEffect(() => {
    onFermeRef.current = onFerme;
  });
  useEffect(() => {
    if (ouverteRef.current && !open && ouvrir) onFermeRef.current?.();
    ouverteRef.current = open;
  }, [open, ouvrir]);
  /** Le glissement en cours sur le voile d'une ligne ouverte (voir plus bas). */
  const voile = useRef<{ y: number; glisse: boolean } | null>(null);
  // Greg, 22 novembre 2026 : le crayon ouvre une feuille qui monte du bas (la ligne reste à sa place, la page ne défile plus).
  const [brouillon, setBrouillon] = useState<Record<string, string>>({});
  /** LA FICHE D'UNE LIGNE (Greg, 13 décembre 2026) : nom, quantité, unité en boutons, enregistrés par UN « Enregistrer ». */
  const [edition, setEdition] = useState<{ nom: string; quantite: string; unite: string } | null>(null);
  const [sansQuantite, setSansQuantite] = useState(false);
  const [enregistre, setEnregistre] = useState(false);
  const [dx, setDx] = useState(0);
  /** Le doigt est posé : la ligne suit le doigt sans animation ; relâchée, elle revient en douceur. */
  const [glisse, setGlisse] = useState(false);
  // Une ligne orange réglée (« C'est bon », un choix) se referme d'elle-même : le flou derrière elle s'en va avec elle.
  const [seenStatus, setSeenStatus] = useState(row.status);
  if (row.status !== seenStatus) {
    setSeenStatus(row.status);
    if (seenStatus === "check" && open) {
      setOpen(false);
    }
  }
  const start = useRef<{ x: number; y: number } | null>(null);
  // Un glissement n'est pas un appui : il n'ouvre pas la ligne.
  const swiped = useRef(false);
  const item = row.itemKey ? takeoff.purchase.toBuy.find((b) => b.key === row.itemKey) : undefined;
  const quote = row.quoteKey ? takeoff.purchase.toQuote.find((q) => q.key === row.quoteKey) : undefined;
  const ajuste = item ? takeoff.ajustements?.find((a) => a.itemKey === item.key) : undefined;
  const lines = row.lineIds.map((id) => takeoff.lines.find((l) => l.id === id)).filter((l): l is Takeoff["lines"][number] => Boolean(l));
  const raw = item?.quantity ?? quote?.measure ?? row.pending?.quantity ?? null;
  const quantity = raw ? enMetres(raw) : null;
  // Nouveau cap (22 octobre) : une ligne prête mais vague (sans format, origine, choix ou marque) a sa pastille orange et
  // « Précise pour trouver d'autres couvreurs » ; ses questions en boutons. Elle part quand même chez le négoce.
  // Test réel de Greg (5 décembre 2026) : seulement sur une ligne du catalogue ACTIF du département (jamais une naissance).
  const vague = !sentTo && editable && row.status !== "check" && pourLeGroupe && (item?.aPreciserPourGroupe?.length ?? 0) > 0;
  // « Préciser » (Greg, 8 décembre 2026) : la fiche a pour titre la question elle-même, en haut.
  const questionBrute =
    row.status === "check"
      ? decision?.question?.options.length
        ? texteDeQuestion(decision)
        : item?.asks?.[0]?.text
      : vague
        ? item?.aPreciserPourGroupe?.[0]?.question
        : undefined;
  const questionTitre = questionBrute ? avecPoint(questionBrute) : undefined;
  // Achat groupé par métier (Greg, 27 octobre 2026, point 31) : une ligne préparée depuis le devis ou la photo reste « à
  // vérifier » tant que l'artisan ne l'a ni confirmée ni corrigée et que la liste n'est pas validée.
  // Règle changée (Greg, 22 novembre 2026) : une ligne qui dit « Calculé » ou « Dit par toi » n'est plus « à vérifier » en plus ;
  // seule une ligne qui repose sur une valeur par défaut ou une hypothèse incertaine dit « À vérifier » (son origine).
  const aVerifier =
    editable && !sentTo && takeoff.status === "draft" && row.status !== "check" && lines.some((l) => (l.origin === "ai" || l.origin === "liste") && !l.confirmed && !l.edited) && !item?.verification;
  // HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : le badge « À vérifier » est remplacé par une ligne discrète sous l'article,
  // « ⓘ Estimé sur une cheminée de 1 × 1 m · Modifier » : la dimension retenue, sinon la raison de la ligne.
  const sub = sentTo ? `Envoyé · ${sentTo}` : vague && row.status !== "check" ? (takeoff.phrasePrecision ?? "Précise pour trouver d'autres couvreurs") : null;
  const hypothese =
    sentTo || vague
      ? null
      : // e2e §49.8 (5 décembre 2026) : « Une réponse est attendue » ne dit pas laquelle ; la raison courte de la ligne la nomme
        // (« Traitement à préciser »).
        (item?.hypothese ? (item.hypothese.texte === "Une réponse est attendue" && row.reason ? { ...item.hypothese, texte: row.reason } : item.hypothese) : null) ??
        (row.status === "check" ? { texte: row.reason ?? "Une précision manque", cle: null } : aVerifier ? { texte: "Lu sur ton devis, à relire", cle: null } : null);
  const [modifierHypothese, setModifierHypothese] = useState(false);
  const raisonDuPoint = point
    ? (hypothese?.texte ?? row.reason ?? quote?.reason ?? (raw && !/\?|à préciser/i.test(raw) ? "Mobiiz ne sait pas quoi commander pour cette ligne : précise-la." : "Il manque la quantité."))
    : null;
  const dot = sentTo ? DOT.supplier : vague ? { ok: false, label: "à préciser" } : DOT[row.status];
  const parsed = item?.quantity ? parseQuantity(item.quantity) : null;
  const removable = editable && (row.itemKey !== undefined || row.lineIds.length > 0);
  const postes = !sentTo ? (item?.postes ?? []) : [];
  const origine = item ? origineDeLaLigne(item) : null;
  /** Une ligne calculée par le moteur (ses postes, ou son origine) : elle a son ⓘ. */
  const aSonCalcul = Boolean(item?.quantity) && !sentTo && (postes.length > 0 || item?.kind === "computed");
  const [calcul, setCalcul] = useState(false);
  const modifiee = item?.verification?.etat === "modifie" || (item?.postes?.some((x) => x.modifie) ?? false);
  const origineAffichee = item && !sentTo && (dot.ok || modifiee) && origine !== "Estimé" && takeoff.purchase.toBuy.some((x) => x.kind === "computed") ? origine : null;
  const raisons = item?.verification?.etat === "a_verifier" ? item.verification.raisons : [];
  const fermer = () => {
    setBrouillon({});
    setEdition(null);
    setSansQuantite(false);
    setOpen(false);
  };
  // UN RETOUR = UNE SORTIE (recette du 1er janvier 2027, G4). RÈGLE CHANGÉE : avant, le retour du téléphone, fiche ouverte,
  // sortait du chantier → il ferme d'abord la fiche ; un second retour quitte l'écran.
  useFermerAuRetour(open, fermer);
  // Échap referme la ligne ouverte, comme le voile et la croix (recette du 13 décembre 2026 : au clavier, elle restait ouverte).
  useEffect(() => {
    if (!open) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setBrouillon({});
      setEdition(null);
      setSansQuantite(false);
      setOpen(false);
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [open]);
  // « Enregistrer » : les postes corrigés partent comme des réponses (la donnée du poste), puis la feuille se ferme.
  const enregistrer = async () => {
    const changes = postes.filter((x) => x.cle && x.mesure && brouillon[x.cle] !== undefined && plainNumber(brouillon[x.cle]!) !== plainNumber(x.mesure.valeur));
    const e = edition;
    const nomDepart = item?.label ?? nameLine?.article ?? nameLine?.designation ?? label;
    const q = e ? e.quantite.trim().replace(",", ".") : "";
    if (e && (!q || !(Number(q) > 0)) && (e.quantite !== (parsed?.quantity ?? "") || !quantity)) {
      setSansQuantite(true);
      return;
    }
    // Rien de touché, mais la ligne n'a pas de quantité : la case passe aussi en rouge (point 3 de Greg, 13 décembre 2026).
    if (!e && editable && !sentTo && (item || nameLine) && !(Number((parsed?.quantity ?? "").replace(/\s/g, "").replace(",", ".")) > 0)) {
      setSansQuantite(true);
      return;
    }
    const change = e && (e.nom.trim() !== nomDepart || q !== (parsed?.quantity ?? "").replace(",", ".") || e.unite !== (parsed?.unit ?? ""));
    setEnregistre(true);
    try {
      if (change && e) {
        if (item) await onEdit(item, { libelle: e.nom.trim() || nomDepart, quantite: q, unite: e.unite || null });
        else if (nameLine) await handlers.onSaveLine(nameLine.id, { designation: e.nom.trim() || nomDepart, quantity: q, unit: e.unite || null, reference: nameLine.reference });
      }
      for (const x of changes) {
        const v = plainNumber(brouillon[x.cle!]!);
        if (v && Number.isFinite(Number(v))) await handlers.onAnswer(x.cle!, { value: v, unit: x.mesure!.unite });
      }
    } finally {
      setEnregistre(false);
    }
    fermer();
  };
  // Le nom se corrige sur l'article, sinon sur la ligne du devis (une seule) d'où vient la ligne.
  const nameLine = !item && lines.length === 1 ? lines[0] : undefined;
  const opens = editable && !sentTo;
  const surLaQuantite = opens && Boolean(quantity);
  const lHypothese = Boolean(hypothese) && !open && (!dot.ok || Boolean(item?.hypotheseVisible));
  // Une ligne orange qui se valide d'un geste (« C'est bon », garder la quantité du devis) ; jamais une question à trancher.
  const quick = row.status === "check" && decision?.primary && decision.primary.action !== "edit" && decision.primary.action !== "answer" && !decision.key.startsWith(AI_ADDITION);
  // RIEN NE BLOQUE L'ENVOI (Greg, 13 décembre 2026) : une ligne « à préciser » (teinte, finition…) se ferme aussi d'un toucher,
  // « C'est bon » = « Au choix du fournisseur ». Avant : seulement « Préciser », qui ouvrait la ligne.
  const okAsk = row.status === "check" && !quick ? item?.asks?.find((a) => a.options.some((o) => o.value === "ok")) : undefined;
  const onPointerDown = (e: React.PointerEvent) => {
    swiped.current = false;
    if (!removable || open) return;
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const x = e.clientX - start.current.x;
    if (Math.abs(e.clientY - start.current.y) > Math.abs(x)) return;
    if (x < -8) swiped.current = true;
    setGlisse(true);
    setDx(Math.min(0, x));
  };
  const onPointerEnd = () => {
    if (!start.current) return;
    start.current = null;
    setGlisse(false);
    if (dx < -90) onSetAside();
    setDx(0);
  };
  // La réponse à une question de précision s'écrit dans la désignation (« Ardoise naturelle » → « … 32×22 »).
  const preciser = async (cle: string, valeur: string) => {
    const v = valeur.trim();
    if (!item || !v) return;
    const dit = cle === "developpe" && /^\d+$/.test(v) ? `dév. ${v}` : v;
    await onEdit(item, { libelle: `${item.label.trim()} ${dit}`, quantite: parsed?.quantity ?? null, unite: parsed?.unit ?? null });
  };


  // Les lignes du devis qu'un article réunit (jamais une ligne de pose, qui ne fait que citer l'article).
  const reunies = (it: PurchaseItem) => takeoff.lines.filter((l) => it.lineIds.includes(l.id) && !/^\s*(?:pose|repose|main)/i.test(l.designation)).map((l) => l.designation);
  const body = (
    <>
      {opens ? null : <StatusMark ok={dot.ok} label={dot.label} />}
      <span className="flex min-w-0 grow flex-col">
        {/* Le nom entier : c'est ce que le comptoir lit (jamais coupé, il passe à la ligne). Maquette de Greg (22 novembre
            2026) : le nom en gras, la précision dessous, le point et la quantité à droite. */}
        <span className="text-[16px] leading-snug font-bold max-lg:leading-[1.25]">{label}</span>
        {/* LA LIGNE COMPACTE (Greg, 5 décembre 2026 : « laisse uniquement l'essentiel », « Contre-liteaux 27×40 · 24 m ») : le
            nom, le point et la quantité ; la précision, l'origine (« Calculé », « Dit par toi »), les lignes réunies, l'hypothèse,
            le calcul et le − / + sont dans la ligne ouverte (le crayon). Avant : jusqu'à cinq lignes sous chaque article. */}
        {/* Greg, 7 novembre 2026 : la famille est le titre de la section ; un badge seulement quand elle est incertaine. */}
        {row.familleIncertaine ? <span className="self-start rounded-full bg-warn-bg px-2 py-0.5 text-[12px] font-bold text-warn">Famille à vérifier</span> : null}
        {sub ? (
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-[13px] leading-snug">
            <span className={`min-w-0 truncate ${sentTo ? "font-bold text-muted" : "font-bold text-warn"}`}>{sub}</span>
          </span>
        ) : null}
      </span>
      {/* PROPOSITION 01 (validée par Greg, 11 décembre 2026) : la quantité en gros à droite, son unité dessous, en chiffres de
          largeur fixe (les colonnes s'alignent) ; le trait orange à gauche dit la ligne à préciser, toujours avec un texte. Avant :
          « 2 500 pièces » sur une ligne, en 15 px, avec un point de couleur seul. */}
      {quantity ? (
        // Téléphone (Greg, 25 décembre 2026 : « au moins 4 fournitures visibles ») : le nom prend toute la largeur, la quantité
        // passe à droite de « Voir le calcul », sur la même ligne. Avant : une colonne à droite, et des noms sur quatre lignes.
        <span className={`flex shrink-0 text-right leading-tight ${opens ? "max-lg:min-h-[26px] max-lg:items-baseline max-lg:justify-end max-lg:gap-1.5 max-lg:pl-[7.5rem] lg:max-w-[45%] lg:flex-col lg:items-end lg:self-center" : "max-w-[45%] flex-col items-end self-center"}`}>
          <span className="sr-only">{quantity}</span>
          <span aria-hidden="true" className="text-[19px] font-extrabold tabular-nums">{quantiteEnDeux(quantity).nombre}</span>
          {quantiteEnDeux(quantity).unite ? <span aria-hidden="true" className="text-[13px] font-semibold text-muted">{quantiteEnDeux(quantity).unite}</span> : null}
          {/* Greg, 11 décembre 2026 : une quantité estimée (les feuilles de zinc) le dit sur la ligne, sans « C'est bon ». */}
          {item?.estimation && !sentTo ? <span className="mt-0.5 rounded-full border border-line px-2 py-px text-[11px] font-semibold text-muted">estimation</span> : null}
        </span>
      ) : null}
    </>
  );
  // §48.5 : en mode sélection, la ligne entière coche sa case ; rien d'autre ne s'ouvre.
  if (selectMode) {
    return (
      <li id={`ligne-${row.key}`} className={`rounded-xl border-2 bg-surface px-3 py-2 ${selectMode.checked ? "border-[#FED206]" : "border-transparent"} ${selectMode.disabled ? "opacity-60" : ""}`}>
        <label className={`flex min-h-11 items-start gap-2.5 ${selectMode.disabled ? "" : "cursor-pointer"}`}>
          <input
            type="checkbox"
            checked={selectMode.checked}
            disabled={selectMode.disabled}
            onChange={selectMode.onToggle}
            aria-label={`${selectMode.label ?? "Envoyer à part"} : ${label}`}
            // Safari (vérification WebKit, 19 décembre 2026) : la case amenée à l'écran reste au-dessus de la barre d'envoi collée en bas.
            className="mt-0.5 size-5 shrink-0 scroll-mb-56 accent-accent"
          />
          <span className="flex min-w-0 grow flex-col">
            <span className="text-[14px] leading-snug font-semibold">{label}</span>
            <span className="text-[13px] leading-snug text-muted">
              {quantity ? <span className="font-extrabold text-ink tabular-nums">{quantity}</span> : null}
              {row.status === "check" ? `${quantity ? " · " : ""}à vérifier d'abord` : selectMode.note ? `${quantity ? " · " : ""}${selectMode.note}` : sentTo ? `${quantity ? " · " : ""}Envoyé · ${sentTo}` : ""}
            </span>
          </span>
        </label>
      </li>
    );
  }
  return (
    <li
      id={`ligne-${row.key}`}
      className="relative flex scroll-mt-24 flex-col gap-1 overflow-hidden border-b border-line py-1.5 max-lg:py-1 transition-[background-color] duration-200"
    >
      {/* Retour du fondateur (2026-10-11) : la ligne ouverte passe au premier plan, le reste est flouté derrière ; un tap sur le
          flou la referme. */}
      {open && typeof document !== "undefined"
        ? createPortal(
            // Retour de Greg (12 novembre 2026, capture : la ligne ouverte en bas de l'écran, « je ne peux pas scroller pour
            // modifier ») : un glissement sur le flou fait défiler la page (le navigateur du téléphone ne le faisait pas sur
            // ce voile fixe) ; seul un appui sans glisser referme.
            <button
              type="button"
              aria-label="Fermer la ligne ouverte"
              onPointerDown={(e) => (voile.current = { y: e.clientY, glisse: false })}
              onPointerMove={(e) => {
                const v = voile.current;
                if (!v) return;
                const dy = v.y - e.clientY;
                if (!v.glisse && Math.abs(dy) < 6) return;
                v.glisse = true;
                v.y = e.clientY;
                window.scrollBy(0, dy);
              }}
              onPointerCancel={() => (voile.current = null)}
              onWheel={(e) => window.scrollBy(0, e.deltaY)}
              onClick={() => {
                const glisse = voile.current?.glisse;
                voile.current = null;
                if (glisse) return;
                fermer();
              }}
              style={{ touchAction: "none" }}
              className="fixed inset-0 z-50 cursor-default bg-[#111111]/35 backdrop-blur-[3px]"
            />,
            document.body,
          )
        : null}
      {/* GLISSER POUR RETIRER, PROPRE (Greg, 6 décembre 2026, iPhone : « le rouge déborde, "Retirer" est coupé, le texte se
          décale »). RÈGLE CHANGÉE : avant, le rouge couvrait toute la hauteur de la ligne, marges comprises, et « Retirer »
          suivait le bord → le rouge est exactement derrière la ligne (mêmes coins arrondis), « Retirer » entier, collé à
          droite, et la ligne revient en douceur quand on la lâche. */}
      {/* `isolate` seulement pendant le glissement : sur une ligne ouverte, il enfermait la ligne sous le voile et son ✕
          ne se touchait plus (vu le 6 décembre 2026). */}
      <div className={`relative rounded-xl ${dx < 0 ? "isolate" : ""}`}>
        {dx < 0 ? (
          <span aria-hidden="true" className="absolute inset-0 -z-10 flex items-center justify-end rounded-xl bg-danger pr-4 text-[14px] font-extrabold whitespace-nowrap text-white" style={{ opacity: Math.min(1, -dx / 40) }}>
            Retirer
          </span>
        ) : null}
      <div
        className={`relative rounded-xl ${open ? "" : "bg-ground"} ${!open && !dot.ok && !sentTo ? "border-l-4 border-mark-warn pl-2" : ""}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: glisse ? "none" : "transform 200ms ease-out", touchAction: "pan-y", willChange: dx ? "transform" : undefined }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {opens ? (
          <div className="flex min-w-0 items-start gap-1">
            {dot.ok ? null : <span className="sr-only" role="img" aria-label={dot.label} />}
            <button
              type="button"
              onClick={() => {
                if (swiped.current) return void (swiped.current = false);
                setOpen(!open);
              }}
              aria-expanded={open}
              aria-label={`${open ? "Fermer" : "Modifier"} : ${label}`}
              className="-my-1 -ml-1 flex min-h-11 min-w-0 grow items-start gap-2.5 rounded-xl py-1 pl-1 text-left max-lg:flex-col max-lg:items-stretch max-lg:justify-center max-lg:gap-0.5 transition-colors duration-100 active:bg-[var(--voile-3)]"
            >
              {body}
            </button>
            {/* LE ⓘ DE CHAQUE LIGNE CALCULÉE (Greg, 24 décembre 2026 : « d'où vient ce chiffre ») : toujours au même endroit,
                il déroule le même détail que « Voir le calcul ». Avant : seulement le texte et sa flèche, sur certaines lignes. */}
            {aSonCalcul && !open ? (
              <button type="button" onClick={() => setCalcul((o) => !o)} aria-expanded={calcul} aria-label={`D'où vient ce chiffre : ${label}`} className="pressable flex size-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-[var(--voile-3)] max-lg:-mx-1">
                <Info size={19} aria-hidden="true" />
              </button>
            ) : null}
            {/* Ouverte, le crayon devient une croix : on voit comment refermer (retour du fondateur, 2026-10-10). */}
            <button
              type="button"
              onClick={() => {
                setOpen(!open);
              }}
              aria-label={`Modifier la ligne : ${label}`}
              className="pressable flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink active:bg-ground"
            >
              {/* UNE SEULE CROIX (Greg, 13 décembre 2026) : celle de la fiche ; la ligne garde son crayon sous le voile. */}
              <Pencil size={18} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="flex min-h-11 w-full min-w-0 items-start gap-2.5">
            {body}
            {aSonCalcul ? (
              <button type="button" onClick={() => setCalcul((o) => !o)} aria-expanded={calcul} aria-label={`D'où vient ce chiffre : ${label}`} className="pressable -my-1 flex size-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-[var(--voile-3)]">
                <Info size={19} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        )}
        {/* VOIR LE CALCUL (Greg, 21 novembre puis 14 décembre 2026) : sous chaque ligne calculée, une flèche discrète déroule le
            détail en clair ; une valeur par défaut s'y dit et se change d'un toucher (la ligne se recalcule). Fermé par défaut ;
            jamais sur une ligne écrite à la main. */}
        {!open && postes.length > 0 && !item?.parLArtisan && item?.quantity ? (
          <VoirLeCalcul
            label={label}
            postes={postes}
            total={item.quantity}
            defauts={editable ? (item?.defautsModifiables ?? []) : []}
            pending={pending}
            onChoix={(cle, v) => handlers.onAnswer(cle, v)}
            // Juste sous le nom : il partage la ligne de la quantité (téléphone).
            surLaQuantite={surLaQuantite}
            ouvert={calcul}
            onBasculer={() => setCalcul((o) => !o)}
          />
        ) : !open && aSonCalcul && calcul && item?.quantity ? (
          // Une ligne calculée sans détail à dérouler (réécrite à la main, ou sans poste) : son ⓘ dit quand même d'où vient le chiffre.
          <div className="pl-0.5" data-voir-le-calcul>
            <DetailDuCalcul label={label} postes={postes} total={item.quantity} defauts={[]} pending={pending} onChoix={(cle, v) => handlers.onAnswer(cle, v)} parLArtisan={Boolean(item.parLArtisan)} />
          </div>
        ) : null}
        {(groupeDispo || auGroupe !== undefined) && onGroupe ? (
          // « AUSSI EN GROUPÉ » (Greg, 27 décembre 2026) : un interrupteur sur la ligne, un toucher pour ajouter, un pour retirer.
          // RÈGLE CHANGÉE : avant, l'étiquette « Dispo en groupé » ouvrait l'écran « Vérifie et valide » (lieu, case, code).
          <InterrupteurGroupe actif={auGroupe !== undefined} date={auGroupe ?? null} onBasculer={onGroupe} />
        ) : auGroupe !== undefined ? (
          <span className="ml-1 text-[13px] leading-snug font-semibold text-muted">{auGroupe ? `Aussi en groupé · envoi le ${dateCourte(auGroupe)}` : "Aussi en groupé"}</span>
        ) : groupeBientot ? (
          <BientotGroupe info={groupeBientotInfo ?? null} />
        ) : null}
        {/* Check UX, point 6 (Greg, 8 décembre 2026) : une règle marquée visible (agrafe et pointe) se lit aussi sur une ligne
            prête, sans l'ouvrir ; elle s'y lit seulement (le choix se change dans la discussion ou en ouvrant la ligne). */}
        {hypothese && !open && (!dot.ok || item?.hypotheseVisible) ? (
          <LigneHypothese
            aDroite={!dot.ok}
            compacte
            label={label}
            texte={hypothese.texte}
            modifiable={editable && !dot.ok}
            onModifier={() => {
              if (hypothese.cle) setModifierHypothese(!modifierHypothese);
              else {
                setOpen(true);
              }
            }}
          />
        ) : null}
        {hypothese?.cle && modifierHypothese && !open && !dot.ok ? (
          <ModifierHypothese
            label={label}
            defauts={item?.defautsModifiables ?? []}
            onChoix={async (cle, v) => {
              await handlers.onAnswer(cle, v);
              setModifierHypothese(false);
            }}
            pending={pending}
            onValider={async (v) => {
              await handlers.onAnswer(hypothese.cle!, v);
              setModifierHypothese(false);
            }}
            onAnnuler={() => setModifierHypothese(false)}
          />
        ) : null}
        {raisonDuPoint && !open && opens && (dot.ok || !hypothese) ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 grow text-[13px] leading-snug text-muted">{raisonDuPoint}</p>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setOpen(true);
              }}
              aria-label={`À préciser, ouvrir : ${label}`}
              className="pressable inline-flex min-h-11 shrink-0 items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-white disabled:opacity-50"
            >
              Préciser
            </button>
          </div>
        ) : null}
        {/* Maquette de Greg (22 novembre 2026) : la ligne garde le nom, la quantité et le crayon ; dessous, en petit, « Voir le
            calcul » (la flèche) et, sur une ligne à vérifier, « Valider » ou « Préciser ». */}
        {opens && !open && !dot.ok ? (
          // Téléphone : à droite de la valeur par défaut, sur sa ligne (Greg, 25 décembre 2026 : plus de fournitures à l'écran).
          <div className={`flex flex-wrap items-center gap-2 ${lHypothese && !calcul && !modifierHypothese ? "pointer-events-none max-lg:-mt-[18px] max-lg:justify-end *:pointer-events-auto" : ""}`}>
            {/* Greg, 22 novembre 2026 : une petite flèche discrète déroule le détail du calcul juste en dessous. */}
            {/* Greg, 28 octobre 2026 (point 2) : à droite d'une ligne à vérifier, « Valider » (la garde telle quelle) ou
                « Préciser » (ouvre la question qui reste). Toucher la ligne ouvre la correction. */}
            {!dot.ok && !open ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (quick) void handlers.onDecide(decision!);
                  else if (okAsk) void handlers.onAnswer(okAsk.key, "ok");
                  else {
                    setOpen(true);
                  }
                }}
                aria-label={quick || okAsk ? `Valider : ${label}` : `À préciser, ouvrir : ${label}`}
                className="pressable inline-flex min-h-11 shrink-0 items-center rounded-full bg-ink px-4 text-[14px] font-semibold text-white disabled:opacity-50"
              >
                {quick || okAsk ? "C'est bon" : "Préciser"}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      </div>

      {/* Greg, 17 novembre 2026 : le nombre de feuilles de zinc est une estimation, il s'ajuste d'un toucher dans la liste,
          sans ouvrir la ligne. Vaut pour toute quantité que la fiche du métier marque comme une estimation. */}
      {/* AJUSTER D'UN TOUCHER (Greg, 28 novembre 2026, tous métiers) : sur CHAQUE ligne, − et + avancent du plus petit
          conditionnement vendu (la boîte, la longueur, la pièce : l'unité de commande de la fiche) ; toucher le nombre permet
          de le taper. Avant : seulement sur les quantités marquées « estimation » (les feuilles de zinc). */}

      {open ? (
        // Greg, 22 novembre 2026 : la feuille qui monte du bas. « Modifier la quantité », le nom, la quantité et son unité,
        // « Calcul proposé » (chaque poste corrigeable), puis tout ce que la ligne ouverte faisait déjà, et « Enregistrer ».
        <div
          role="group"
          aria-label={`Ligne ouverte : ${label}`}
          className="fiche-monte fixed inset-x-0 bottom-0 z-[52] mx-auto flex max-h-[88dvh] w-full max-w-lg flex-col gap-2 overflow-y-auto overscroll-contain rounded-t-[20px] bg-surface px-4 pt-2 text-ink shadow-[0_-12px_40px_-12px_rgba(19,9,1,0.45)] lg:bottom-6 lg:rounded-[20px]"
        >
          <span aria-hidden="true" className="mx-auto mb-1 h-1 w-10 shrink-0 rounded-full bg-line" />
          {/* Un ✕ dans la fiche même (6 décembre 2026) : quand la fiche est haute, elle recouvre la ligne et son ✕. */}
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-[22px] leading-tight font-extrabold tracking-[-0.02em]">{questionTitre ?? label}</h3>
            <button
              type="button"
              onClick={fermer}
              aria-label={`Fermer la fiche : ${label}`}
              className="pressable -mr-1 flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-ink active:bg-ground"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          {/* PROPOSITION 02 (Greg, 11 décembre 2026) : le nom de l'article est le titre (la question, quand il y en a une), la
              précision et l'origine en petit dessous. Avant : « Modifier la quantité » en titre et le nom en gris. */}
          {questionTitre ? <p className="-mt-1 text-[16px] leading-snug font-semibold text-muted">{label}</p> : null}
          {!questionTitre && (item?.precision || origineAffichee) ? (
            <p className="-mt-1 text-[14px] leading-snug text-muted">{[item?.precision, origineAffichee].filter(Boolean).join(" · ")}</p>
          ) : null}
          {/* §51.6 (retour du fondateur, 2026-10-12) : une ligne orange se règle là où on l'ouvre : sa question d'abord.
              Greg, 8 décembre 2026 : la question EST le titre de la fiche, ses boutons juste dessous ; le calcul vient après. */}
          {row.status === "check" ? <CardActions label={label} titre={questionTitre} decision={decision} item={item} pending={pending} handlers={handlers} onEdit={onEdit} /> : null}
          {vague && item ? <PrecisionActions label={label} titre={questionTitre} questions={item.aPreciserPourGroupe ?? []} pending={pending} onAnswer={preciser} /> : null}
          {/* Le détail de la ligne compacte (Greg, 5 décembre 2026) : ce qui ne tient plus sur la ligne fermée. */}
          {questionTitre && item?.precision ? <p className="text-[14px] leading-snug text-muted">{item.precision}</p> : null}
          {item && reunies(item).length > 1 ? <p className="text-[13px] leading-snug text-muted">Réunit : {reunies(item).join(" ; ")}</p> : null}
          {questionTitre && origineAffichee ? <p className={`text-[13px] leading-snug ${modifiee ? "font-bold text-accent-text" : "text-muted"}`}>{origineAffichee}</p> : null}
          {hypothese ? (
            <LigneHypothese label={label} texte={hypothese.texte} modifiable={editable && !!hypothese.cle} onModifier={() => setModifierHypothese(!modifierHypothese)} />
          ) : null}
          {hypothese?.cle && modifierHypothese ? (
            <ModifierHypothese
              label={label}
              defauts={item?.defautsModifiables ?? []}
              onChoix={async (cle, v) => {
                await handlers.onAnswer(cle, v);
                setModifierHypothese(false);
              }}
              pending={pending}
              onValider={async (v) => {
                await handlers.onAnswer(hypothese.cle!, v);
                setModifierHypothese(false);
              }}
              onAnnuler={() => setModifierHypothese(false)}
            />
          ) : null}
          {/* Retour du fondateur (2026-10-10) : « quand je clique sur un bouton, rien ne se passe ». Un geste refusé se dit ici. */}
          {error ? <ErrorNotice error={error} /> : null}
          {/* LA FICHE D'UNE LIGNE (Greg, 13 décembre 2026) : le nom, la quantité, l'unité en boutons ; « Enregistrer » en bas les
              enregistre tous, la ligne quitte « à préciser ». RÈGLE CHANGÉE : avant, « OK » d'une quantité, « Modifier le nom »,
              « Ajouter une précision » et « Croquis », et « Enregistrer » ne gardait que les postes du calcul. */}
          {editable && !sentTo && (item || nameLine) ? (
            <EditeurDeLigne
              label={label}
              valeur={edition ?? { nom: item?.label ?? nameLine?.article ?? nameLine?.designation ?? label, quantite: parsed?.quantity ?? "", unite: parsed?.unit ?? "u" }}
              sansQuantite={sansQuantite}
              onChange={(v) => {
                setEdition(v);
                setSansQuantite(false);
              }}
            />
          ) : null}
          {postes.length > 0 ? (
            <CalculPropose label={label} postes={postes} raisons={raisons} brouillon={brouillon} onChange={(cle, v) => setBrouillon((b) => ({ ...b, [cle]: v }))} />
          ) : null}
          {/* Un geste clair pour finir, en bas, là où le pouce arrive : les postes corrigés partent, la feuille se ferme. */}
          {/* PROPOSITION 02 : « Enregistrer » toujours visible, collé en bas de la fiche ; « Retirer de la liste » en rouge, à part,
              dessous. Avant : le bouton jaune coupé sous l'écran quand la fiche était haute. */}
          {/* Le pied collé porte lui-même la marge du bas : rien de la fiche ne se voit sous lui. */}
          <div className="sticky bottom-0 -mx-4 mt-1 flex flex-col gap-1 border-t border-line bg-surface px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
            <Button className="min-h-13 w-full rounded-full!" pending={enregistre} onClick={() => void enregistrer()}>
              Enregistrer
            </Button>
            {removable ? (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onSetAside();
                  }}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 self-center text-[15px] font-bold text-danger"
                >
                  <Trash2 size={17} aria-hidden="true" />
                  Retirer de la liste
                </button>
              ) : null}
          </div>
        </div>
      ) : null}
      {/* L'apprentissage (24 octobre 2026) : une ligne ajustée par une habitude le dit, et s'annule d'un clic. */}
      {ajuste && editable && !sentTo && !open ? (
        <div className="flex flex-wrap items-center gap-x-3 pl-12 text-[13px] leading-snug">
          <span className="font-semibold text-muted">{ajuste.texte}</span>
          <button type="button" disabled={pending} onClick={() => void handlers.onAnswer(`habitude:${ajuste.itemKey}`, "non")} className="min-h-11 font-bold underline disabled:opacity-50" aria-label={`Annuler l'ajustement : ${label}`}>
            Annuler
          </button>
        </div>
      ) : null}
    </li>
  );
}

const UNITES_DE_LA_FICHE: readonly { label: string; valeur: string }[] = [
  { label: "pièces", valeur: "u" },
  { label: "ml", valeur: "ml" },
  { label: "m²", valeur: "m²" },
  { label: "boîtes", valeur: "boîtes" },
];
const estPiece = (u: string) => /^(?:u|pi[eè]ces?)$/i.test(u.trim());

/** Nom, quantité (clavier chiffres) et unité en boutons d'un toucher (pièces, ml, m², boîtes, autre). */
function EditeurDeLigne({
  label,
  valeur,
  sansQuantite,
  onChange,
}: {
  label: string;
  valeur: { nom: string; quantite: string; unite: string };
  sansQuantite: boolean;
  onChange: (v: { nom: string; quantite: string; unite: string }) => void;
}) {
  const choisie = estPiece(valeur.unite) ? "u" : valeur.unite;
  const rapide = UNITES_DE_LA_FICHE.some((u) => u.valeur === choisie);
  const [autre, setAutre] = useState(!rapide);
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-bold">Nom</span>
        <input
          aria-label={`Nom : ${label}`}
          value={valeur.nom}
          maxLength={300}
          onChange={(e) => onChange({ ...valeur, nom: e.target.value })}
          className="min-h-12 rounded-2xl bg-ground px-3 text-[16px] outline-none"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[14px] font-bold">Quantité</span>
        <input
          aria-label={`Quantité : ${label}`}
          inputMode="decimal"
          value={valeur.quantite}
          placeholder="Ex. : 12"
          aria-invalid={sansQuantite || undefined}
          onChange={(e) => onChange({ ...valeur, quantite: e.target.value.replace(/[^\d.,]/g, "") })}
          className={`min-h-12 w-32 rounded-2xl bg-ground px-3 text-[16px] tabular-nums outline-none ${sansQuantite ? "ring-2 ring-danger" : ""}`}
        />
        {sansQuantite ? <span className="text-[14px] font-bold text-danger">Indique la quantité</span> : null}
      </label>
      <div role="radiogroup" aria-label={`Unité : ${label}`} className="flex flex-wrap gap-2">
        {UNITES_DE_LA_FICHE.map((u) => (
          <button
            key={u.valeur}
            type="button"
            role="radio"
            aria-checked={!autre && choisie === u.valeur}
            onClick={() => {
              setAutre(false);
              onChange({ ...valeur, unite: u.valeur });
            }}
            className={`pressable min-h-11 rounded-full px-4 text-[15px] font-bold ${!autre && choisie === u.valeur ? "bg-accent text-black" : "bg-ground text-ink"}`}
          >
            {u.label}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={autre}
          onClick={() => setAutre(true)}
          className={`pressable min-h-11 rounded-full px-4 text-[15px] font-bold ${autre ? "bg-accent text-black" : "bg-ground text-ink"}`}
        >
          {autre && !rapide && valeur.unite ? valeur.unite : "autre"}
        </button>
      </div>
      {autre ? (
        <input
          aria-label={`Autre unité : ${label}`}
          value={rapide ? "" : valeur.unite}
          placeholder="Ex. : sacs"
          maxLength={40}
          onChange={(e) => onChange({ ...valeur, unite: e.target.value })}
          className="min-h-12 w-44 rounded-2xl bg-ground px-3 text-[16px] outline-none"
        />
      ) : null}
    </div>
  );
}

/** Ajout proposé par l'appel IA n° 2 : jamais vert d'office, il attend un oui ou un non. */
const AI_ADDITION = "ia-ajout:";
/** La bulle « Touche la flèche pour voir le calcul » : vue une fois sur l'appareil, elle ne revient plus. */

type Poste = NonNullable<PurchaseItem["postes"]>[number];

/** Une valeur du calcul, lisible (« 5 925 », « 39,5 ») ; « ml » s'écrit « m » (§50.7). */
const valeurDuPoste = (x: Poste) => {
  // Des pièces se comptent en entiers, sans « u » (« = 2 020 ») ; une longueur ou une surface garde son unité.
  const piece = x.unite === "u" || x.unite === "pièce" || x.unite === "pièces";
  const n = Number(x.valeur);
  // Une part de feuille (calculateur de feuilles) reste en décimales : « = 0,67 ».
  const v = piece && Number.isFinite(n) && (n >= 10 || Number.isInteger(n)) ? Math.round(n).toLocaleString("fr-FR") : nombreDuCalcul(x.valeur);
  return piece ? `= ${v}` : `${v} ${uniteLisible(x.unite)}`.trim();
};
const uniteLisible = (u: string) => enMetres(u).replace(/^m2$/, "m²").replace(/^m3$/, "m³");

/**
 * Le détail du calcul sous la ligne (Greg, 21 et 22 novembre 2026) : un poste par ligne, en mots simples (« Surface 96 m²
 * × 39,6 au m² », « Perte 5 % »), sa part à droite ; une donnée prise par défaut est dite. Jamais dans le PDF ni l'e-mail.
 */
function CalculPropose({
  label,
  postes,
  raisons,
  brouillon,
  onChange,
}: {
  label: string;
  postes: readonly Poste[];
  raisons: readonly string[];
  brouillon: Record<string, string>;
  onChange: (cle: string, valeur: string) => void;
}) {
  return (
    <section aria-label={`Calcul proposé : ${label}`} className="mt-1 flex flex-col gap-2 rounded-xl bg-ground p-3">
      <h4 className="text-[14px] font-extrabold">Calcul proposé</h4>
      <ul className="flex flex-col gap-2">
        {postes.map((x) => (
          <li key={x.id} className={`flex flex-col gap-1 text-[14px] leading-snug ${x.info ? "text-muted italic" : ""}`}>
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                {x.texte}
                {x.modifie ? <span className="ml-1.5 text-[12px] font-bold text-accent-text not-italic">modifié par toi</span> : null}
              </span>
              {/* Greg, 12 décembre 2026 (« 2 m » à droite de « 3 longueurs », incompréhensible) : à droite, seulement un compte
                  de pièces (« = 2 020 ») ; une longueur ou une surface est déjà dans le texte du poste. */}
              {x.info || !valeurDuPoste(x).startsWith("=") ? null : <span className="shrink-0 font-bold tabular-nums">{valeurDuPoste(x)}</span>}
            </span>
            {x.cle && x.mesure ? (
              <label className="flex items-center gap-2 text-[13px] font-semibold text-muted">
                <span className="sr-only">{`${x.texte} : ${label}`}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Corriger : ${x.texte}`}
                  value={brouillon[x.cle] ?? x.mesure.valeur.replace(".", ",")}
                  onChange={(e) => onChange(x.cle!, e.target.value)}
                  className="min-h-11 w-28 rounded-xl border-2 border-line bg-surface px-3 text-[15px] font-bold text-ink tabular-nums outline-none focus:border-accent"
                />
                <span>{uniteLisible(x.mesure.unite)}</span>
              </label>
            ) : null}
          </li>
        ))}
      </ul>
      {raisons.map((r) => (
        <p key={r} className="text-[13px] font-semibold text-warn">
          {r}
        </p>
      ))}
    </section>
  );
}

/**
 * « Voir le calcul » sur la ligne fermée (Greg, 14 décembre 2026) : la formule en une ou deux lignes, en gris, petit
 * (« Surface 55 m² × 10,3 au m² + 5 % de perte = 596 ardoises ») ; les valeurs prises par défaut dessous, chacune avec ses
 * choix : un toucher recalcule la ligne.
 */
function VoirLeCalcul({
  label,
  postes,
  total,
  defauts,
  pending,
  onChoix,
  ouvert,
  onBasculer,
  surLaQuantite,
}: {
  surLaQuantite: boolean;
  label: string;
  postes: readonly Poste[];
  total: string;
  defauts: readonly { texte: string; cle: string; choix: readonly { label: string; value: string }[] }[];
  pending: boolean;
  onChoix: (cle: string, valeur: string) => Promise<void>;
  /** Ouvert aussi par le ⓘ de la ligne (Greg, 24 décembre 2026) : un seul détail, deux façons d'y arriver. */
  ouvert: boolean;
  onBasculer: () => void;
}) {
  return (
    <div className={`relative pl-0.5 ${surLaQuantite ? "pointer-events-none max-lg:-mt-[29px] *:pointer-events-auto" : ""}`} data-voir-le-calcul>
      <button
        type="button"
        aria-expanded={ouvert}
        aria-label={`${ouvert ? "Masquer" : "Voir"} le calcul : ${label}`}
        onClick={onBasculer}
        className="-my-2 inline-flex min-h-11 max-lg:-mb-3 items-center gap-1 text-[13px] font-semibold text-muted"
      >
        Voir le calcul
        <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert ? <DetailDuCalcul label={label} postes={postes} total={total} defauts={defauts} pending={pending} onChoix={onChoix} /> : null}
    </div>
  );
}

/** Le texte d'une question de décision, sans la suite « Cela change la commande » ni son point d'interrogation. */
const texteDeQuestion = (d: TakeoffDecision) => d.text.replace(/ Cela change la commande :.*$/, "").replace(/\s*\?$/, "");
const avecPoint = (t: string) => (/\?\s*$/.test(t) ? t.trim() : `${t.trim()} ?`);

/** Une quantité tapée par l'artisan, au format du serveur (« 1 234,5 » → « 1234.5 »). */
const plainNumber = (q: string) => q.replace(/[\s  ]/g, "").replace(",", ".");
const OPTION = "pressable inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-4 text-[14px] font-semibold active:border-accent active:bg-accent/10 disabled:opacity-60";

/**
 * §49.8 : CE QUI RÈGLE UNE LIGNE ORANGE, DANS SA CARTE. Un geste, jamais un autre écran : les choix en boutons (un tap,
 * la ligne se recalcule et passe au vert), un écart en deux boutons (« Garder 20 » / « Mettre 21 »), sinon « C'est bon ».
 */
function CardActions({
  label,
  titre,
  decision: d,
  item,
  pending,
  handlers,
  onEdit,
}: {
  label: string;
  /** La question déjà dite en titre de la fiche : elle ne se répète pas au-dessus de ses boutons. */
  titre?: string | undefined;
  decision: TakeoffDecision | undefined;
  item: PurchaseItem | undefined;
  pending: boolean;
  handlers: DecisionHandlers;
  onEdit: (item: PurchaseItem, edit: ItemEdit) => Promise<void>;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const [written, setWritten] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const q = d?.question;
  // Une question encore ouverte (avant le calcul) répond à sa décision ; après, la ligne porte ses propres choix.
  const asks: { key: string; text: string; unit: string | null; options: { label: string; value: string }[] }[] =
    d && q?.options.length ? [{ key: d.key, text: texteDeQuestion(d), unit: null, options: q.options }] : (item?.asks ?? []);
  const answer = (key: string, unit: string | null, v: string) => handlers.onAnswer(key, unit ? { value: v, unit } : v);
  const gap = d && item?.gap ? item.gap : null;
  const parsed = item?.quantity ? parseQuantity(item.quantity) : null;
  const done = d && d.primary && d.primary.action !== "edit" && !d.key.startsWith(AI_ADDITION);
  const btn = "min-h-11 flex-1 basis-[9rem]";
  return (
    <div role="group" aria-label={`Régler : ${label}`} aria-busy={pending || undefined} className="flex flex-col gap-2">
      {asks.map((a) => (
        // Retour du fondateur (2026-10-11) : « je ne sais pas quoi faire, on doit comprendre sans réfléchir ». La carte dit la
        // question en toutes lettres, puis ses réponses ; une question partagée avec d'autres lignes est posée sur chacune
        // (une réponse les règle toutes).
        <div key={a.key} role="group" aria-label={a.text} className="flex flex-col gap-1.5">
          {titre && avecPoint(a.text) === titre ? null : <p className="text-[15px] leading-snug font-extrabold">{`${a.text} ?`}</p>}
          <div className="flex flex-wrap gap-1.5">
            {a.options.map((o) => (
              <button key={o.value || "aucun"} type="button" disabled={pending} onClick={() => void answer(a.key, a.unit, o.value)} className={`${OPTION} grow`}>
                {o.label}
              </button>
            ))}
            {/* « Autre » partout où il y a des boutons (§51.2) : ce qui s'écrit répond à la question de la ligne. */}
            {written === a.key ? null : (
              <button type="button" disabled={pending} onClick={() => setWritten(a.key)} className={`${OPTION} grow border-dashed`}>
                Autre
              </button>
            )}
          </div>
          {written === a.key ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = other.trim();
                if (v) void answer(a.key, a.unit, a.unit ? plainNumber(v) : v);
              }}
            >
              <input
                aria-label={`Autre : ${a.text}`}
                autoFocus
                value={other}
                maxLength={300}
                onChange={(e) => setOther(e.target.value)}
                placeholder="Écris ta réponse"
                {...(a.unit ? { inputMode: "decimal" as const } : {})}
                className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-[16px] outline-none focus:border-accent"
              />
              <Button type="submit" className="shrink-0" pending={pending}>
                OK
              </Button>
              <ReponseDuCatalogue question={a.text} actif={!a.unit} texte={other} onChoisir={(r) => void answer(a.key, a.unit, r)} />
            </form>
          ) : null}
        </div>
      ))}
      {d && q && q.kind === "param" && q.options.length === 0 ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = plainNumber(value.trim());
            if (/^\d+(?:\.\d+)?$/.test(v)) void handlers.onAnswer(d.key, { value: v, unit: q.unit ?? "u" });
          }}
        >
          <label htmlFor={id} className="sr-only">
            {d.text}
          </label>
          <span className="flex min-w-0 grow items-center gap-1 rounded-xl border border-line bg-surface px-3 focus-within:border-accent">
            <input id={id} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="min-h-10 w-full min-w-0 bg-transparent text-[15px] font-extrabold outline-none" />
            {q.unit && q.unit !== "u" ? <span className="text-[13px] font-bold text-muted">{q.unit === "m2" ? "m²" : q.unit}</span> : null}
          </span>
          <Button type="submit" className="shrink-0" pending={pending}>
            OK
          </Button>
        </form>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        {gap && d && item ? (
          <>
            <button type="button" disabled={pending} className={`${OPTION} flex-1`} onClick={() => void handlers.onDecide(d)} aria-label={`Garder ${gap.written} : ${label}`}>
              Garder {gap.written}
            </button>
            <button
              type="button"
              disabled={pending}
              className={`${OPTION} flex-1`}
              onClick={() => void onEdit(item, { libelle: item.label, quantite: plainNumber(gap.computed), unite: parsed?.unit || gap.unit || null })}
              aria-label={`Mettre ${gap.computed} : ${label}`}
            >
              Mettre {gap.computed}
            </button>
          </>
        ) : done ? (
          <Button className={btn} variant="secondary" pending={pending} onClick={() => void handlers.onDecide(d)} aria-label={`C'est bon : ${label}`}>
            <Check size={18} aria-hidden="true" />
            C&apos;est bon
          </Button>
        ) : null}
        {d?.suggestion && item ? (
          <Button
            className={btn}
            variant="secondary"
            pending={pending}
            onClick={async () => {
              // La remarque est levée d'abord (au journal), puis l'article prend la désignation proposée.
              await handlers.onDecide(d);
              await onEdit(item, { libelle: d.suggestion!.label, quantite: d.suggestion!.quantity ?? parsed?.quantity ?? null, unite: d.suggestion!.unit ?? parsed?.unit ?? null });
            }}
          >
            Remplacer par : {d.suggestion.label}
          </Button>
        ) : null}
        {d?.key.startsWith(AI_ADDITION) ? (
          <>
            <Button className={btn} pending={pending} onClick={() => void handlers.onAnswer(d.key, "ok")}>
              Oui, on l&apos;ajoute
            </Button>
            <Button className={btn} variant="secondary" pending={pending} onClick={() => void handlers.onAnswer(d.key, "non")}>
              Non
            </Button>
          </>
        ) : null}
        {/* §49.8 : les choix en boutons dans la carte, puis « C'est bon » ; plus de gros bouton « Corriger » : la ligne se
            réécrit d'un tap sur son nom. */}
      </div>
    </div>
  );
}

/**
 * NOUVEAU CAP (22 octobre 2026) : « Ligne vague → question en boutons (format, origine, choix, marque). » Chaque donnée qui
 * manque, ses boutons et « Autre » ; la réponse s'écrit dans la désignation, la question suivante vient ensuite.
 */
function PrecisionActions({ label, titre, questions, pending, onAnswer }: { label: string; titre?: string | undefined; questions: readonly { cle: string; question: string; options: string[] }[]; pending: boolean; onAnswer: (cle: string, valeur: string) => Promise<void> }) {
  const [written, setWritten] = useState<string | null>(null);
  const [other, setOther] = useState("");
  return (
    <div role="group" aria-label={`Préciser : ${label}`} aria-busy={pending || undefined} className="flex flex-col gap-3">
      {questions.map((q) => (
        <div key={q.cle} role="group" aria-label={q.question} className="flex flex-col gap-1.5">
          {titre && avecPoint(q.question) === titre ? null : <p className="text-[15px] leading-snug font-extrabold">{q.question}</p>}
          <div className="flex flex-wrap gap-1.5">
            {q.options.map((o) => (
              <button key={o} type="button" disabled={pending} onClick={() => void onAnswer(q.cle, o)} className={`${OPTION} grow`}>
                {o}
              </button>
            ))}
            {written === q.cle ? null : (
              <button type="button" disabled={pending} onClick={() => setWritten(q.cle)} className={`${OPTION} grow border-dashed`}>
                Autre
              </button>
            )}
          </div>
          {written === q.cle ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (other.trim()) void onAnswer(q.cle, other).then(() => {
                  setWritten(null);
                  setOther("");
                });
              }}
            >
              <input
                aria-label={`Autre : ${q.question}`}
                autoFocus
                value={other}
                maxLength={120}
                onChange={(e) => setOther(e.target.value)}
                placeholder="Écris ta réponse"
                className="min-h-12 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-[16px] outline-none focus:border-accent"
              />
              <Button type="submit" className="shrink-0" pending={pending}>
                OK
              </Button>
              <ReponseDuCatalogue
                question={q.question}
                actif
                texte={other}
                onChoisir={(r) =>
                  void onAnswer(q.cle, r).then(() => {
                    setWritten(null);
                    setOther("");
                  })
                }
              />
            </form>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Les références du catalogue sous une réponse écrite, sur une question de modèle ou de référence (catalogue métier). */
function ReponseDuCatalogue({ question, actif, texte, onChoisir }: { question: string; actif: boolean; texte: string; onChoisir: (r: string) => void }) {
  const references = useReferencesCatalogue(texte, actif && QUESTION_DE_MODELE.test(question));
  return <ReferencesCatalogue question={question} references={references} onChoisir={onChoisir} />;
}

/**
 * HYPOTHÈSES VISIBLES (Greg, 5 décembre 2026) : sous l'article, une ligne discrète et élégante, l'icône ⓘ en gris, la phrase
 * de l'hypothèse et « Modifier » (« ⓘ Estimé sur une cheminée de 1 × 1 m · Modifier »). Remplace le badge « À vérifier ».
 */
function LigneHypothese({ label, texte, modifiable, onModifier, compacte = false, aDroite = false }: { /** « C'est bon » ou « Préciser » se pose à droite, sur la même ligne (téléphone). */ aDroite?: boolean; label: string; texte: string; modifiable: boolean; onModifier: () => void; compacte?: boolean }) {
  return (
    <p className={`flex min-w-0 items-start gap-1.5 pl-0.5 text-[13px] leading-snug text-muted ${aDroite ? "max-lg:pr-24" : ""}`} data-hypothese>
      <Info size={14} aria-hidden="true" className="mt-[2px] shrink-0 text-muted" />
      <span className={`min-w-0 ${compacte ? "line-clamp-1" : ""}`}>
        {texte}
        {modifiable ? (
          <>
            {" · "}
            <button type="button" onClick={onModifier} aria-label={`Modifier l'hypothèse : ${label}`} className="relative font-semibold text-ink underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-['']">
              Modifier
            </button>
          </>
        ) : null}
      </span>
    </p>
  );
}

/** « Modifier » d'une dimension supposée : « 1 × 1 m » d'un toucher, ou les dimensions tapées (« 1,2 × 0,8 ») ; tout est recalculé. */
function ModifierHypothese({ label, pending, onValider, onAnnuler, defauts = [], onChoix }: { label: string; pending: boolean; onValider: (v: string) => Promise<void>; onAnnuler: () => void; defauts?: readonly { texte: string; cle: string; choix: readonly { label: string; value: string }[] }[]; onChoix?: (cle: string, valeur: string) => Promise<void> }) {
  const [texte, setTexte] = useState("");
  const id = useId();
  // VALEURS PAR DÉFAUT (Greg, 13 décembre 2026) : chaque ⓘ avec ses vrais choix, un toucher recalcule ; avant, « Modifier »
  // ouvrait toujours les dimensions d'une cheminée.
  if (defauts.length > 0 && onChoix) {
    return (
      <div className="mt-1 flex flex-col gap-3 rounded-xl border border-line bg-surface p-3">
        {defauts.map((d) => (
          <div key={d.cle} className="flex flex-col gap-1.5">
            <p className="text-[14px] leading-snug font-semibold text-ink">{d.texte}</p>
            <div className="flex flex-wrap gap-2">
              {d.choix.map((c) => (
                <button key={c.value} type="button" disabled={pending} onClick={() => void onChoix(d.cle, c.value)} aria-label={`${c.label} : ${label}`} className={`${OPTION}`}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button type="button" onClick={onAnnuler} className="min-h-11 self-start px-2 text-[14px] font-semibold text-muted underline">
          Fermer
        </button>
      </div>
    );
  }
  return (
    <form
      className="mt-1 flex flex-col gap-2 rounded-xl border border-line bg-surface p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (texte.trim()) void onValider(texte.trim());
      }}
    >
      <label htmlFor={id} className="text-[14px] font-semibold">
        Les dimensions (largeur × profondeur)
      </label>
      <input
        id={id}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        inputMode="decimal"
        placeholder="par exemple 1,2 × 0,8"
        aria-label={`Dimensions : ${label}`}
        className="min-h-11 rounded-xl border border-line bg-ground px-3 text-[15px]"
      />
      <div className="flex flex-wrap gap-2">
        <Button pending={pending} type="submit" disabled={!texte.trim()}>
          Recalculer
        </Button>
        <Button variant="secondary" pending={pending} type="button" onClick={() => void onValider("4")}>
          1 × 1 m
        </Button>
        <button type="button" onClick={onAnnuler} className="min-h-11 px-2 text-[14px] font-semibold text-muted underline">
          Annuler
        </button>
      </div>
    </form>
  );
}

/** « 2 500 pièces » → { nombre: "2 500", unite: "pièces" } ; sans nombre en tête, tout reste dans le nombre (rien ne se perd). */
export function quantiteEnDeux(q: string): { nombre: string; unite: string } {
  const m = /^\s*(\d[\d\s  ]*(?:[.,]\d+)?)\s*(.*)$/.exec(q);
  return m ? { nombre: m[1]!.trim(), unite: m[2]!.trim() } : { nombre: q, unite: "" };
}


/** L'interrupteur « Aussi en groupé » d'une ligne : l'état, la date de l'envoi, et la confirmation dite juste dessous. */
function InterrupteurGroupe({ actif, date, onBasculer }: { actif: boolean; date: string | null; onBasculer: (groupe: boolean) => Promise<string | null> }) {
  const [pending, setPending] = useState(false);
  const [dit, setDit] = useState<string | null>(null);
  // L'état voulu se voit tout de suite ; le serveur confirme (ou la ligne revient à son état).
  const [voulu, setVoulu] = useState<boolean | null>(null);
  const coche = voulu ?? actif;
  async function basculer() {
    if (pending) return;
    setPending(true);
    setVoulu(!coche);
    const phrase = await onBasculer(!coche);
    setDit(phrase);
    setVoulu(null);
    setPending(false);
  }
  return (
    <div className="ml-1 flex flex-col gap-1" data-interrupteur-groupe>
      <button type="button" role="switch" aria-checked={coche} aria-busy={pending || undefined} onClick={() => void basculer()} className="pressable inline-flex min-h-11 items-center gap-2.5 self-start rounded-full pr-3 text-[14.5px] font-bold">
        <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${coche ? "bg-accent" : "bg-line"}`}>
          <span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left] ${coche ? "left-[22px]" : "left-0.5"}`} />
        </span>
        <span className="text-left leading-snug">
          Aussi en groupé
          {coche && date ? <span className="font-semibold text-muted"> · envoi le {dateCourte(date)}</span> : null}
        </span>
      </button>
      {dit ? (
        <p role="status" className="text-[13.5px] font-semibold text-ok">
          {dit}
        </p>
      ) : null}
    </div>
  );
}


/**
 * Le département du chantier n'est pas encore ouvert (Greg, 27 décembre 2026) : « Groupé bientôt dans le Finistère », et
 * « Me prévenir à l'ouverture » en un toucher, pour CE département. Avant : « Groupé bientôt dans ton département », sans geste.
 */
function BientotGroupe({ info }: { info: { texte: string; departement: string } | null }) {
  const [note, setNote] = useState(false);
  if (!info) {
    return (
      <span className="ml-1 inline-flex min-h-7 self-start items-center rounded-full border border-line px-2.5 text-[12.5px] font-medium text-muted" data-groupe-bientot>
        {ETIQUETTE_GROUPE_BIENTOT}
      </span>
    );
  }
  return (
    <span className="ml-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted" data-groupe-bientot>
      <span className="inline-flex min-h-7 items-center rounded-full border border-line px-2.5 font-medium">{info.texte}</span>
      {note ? (
        <span role="status" className="font-semibold text-ok">
          On te prévient à l&apos;ouverture.
        </span>
      ) : (
        <button
          type="button"
          onClick={() => {
            setNote(true);
            void apiGroupe("/v1/ag/ouverture/attente", { method: "POST", body: { departement: info.departement } }).catch(() => setNote(false));
          }}
          className="min-h-11 font-semibold text-ink underline underline-offset-4"
        >
          Me prévenir à l&apos;ouverture
        </button>
      )}
    </span>
  );
}
