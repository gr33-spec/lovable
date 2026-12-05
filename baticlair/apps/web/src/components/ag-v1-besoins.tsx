"use client";

import { ChevronDown, MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { CARTE, ligneRegroupement, PastilleStatut } from "@/components/ag-v1-commun";
import { InviterNegoces, OffreDeLaSession } from "@/components/ag-sessions";
import { Button, INPUT, PageTitle, Skeleton } from "@/components/ui";
import { api, messageErreur, newActionKey } from "@/lib/api";
import { dansNJours, dateAbregee, FAMILLES_NEGOCE, dateCourte, dateLongue, titreCourt, type BesoinV1, type EtatV1 } from "@/lib/ag-v1";
import { useResource } from "@/lib/use-resource";


/** La ligne d'échéance d'un besoin, selon son statut (« Avant le 5 janvier, 18 h »…). */
function echeance(b: BesoinV1): string | null {
  if (b.statut.code === "besoin_confirme") return `Modifiable jusqu'au ${dateCourte(b.achat.ouvertJusquau)}`;
  if (b.statut.code === "consultation_envoyee") return "Les négoces chiffrent";
  return null;
}

function CarteBesoin({ b }: { b: BesoinV1 }) {
  const [menu, setMenu] = useState(false);
  const href = `/achats-groupes/besoins/${b.id}`;
  const e = echeance(b);
  const bouton = b.statut.code === "offre_a_examiner" ? "Voir l'offre" : null;
  return (
    <li className={`${CARTE} flex flex-col gap-2 p-4`}>
      <div className="flex items-start justify-between gap-2">
        <PastilleStatut code={b.statut.code} libelle={b.statut.libelle} />
        {b.actions.modifier || b.actions.retirer ? (
          <div className="relative">
            <button type="button" aria-label="Plus d'actions" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="flex size-11 items-center justify-center rounded-full">
              <MoreHorizontal size={22} aria-hidden="true" />
            </button>
            {menu ? (
              <ul role="menu" className="absolute right-0 z-10 flex w-56 flex-col rounded-xl bg-surface py-1 shadow-float ring-1 ring-ink/10">
                {b.actions.modifier ? (
                  <li role="none">
                    <Link role="menuitem" href={`${href}?geste=modifier`} className="flex min-h-11 items-center px-4 text-[15px]">
                      Modifier
                    </Link>
                  </li>
                ) : null}
                <li role="none">
                  <Link role="menuitem" href={`${href}?geste=retirer`} className="flex min-h-11 items-center px-4 text-[15px]">
                    Retirer
                  </Link>
                </li>
                <li role="none">
                  <Link role="menuitem" href={`${href}#historique`} className="flex min-h-11 items-center px-4 text-[15px]">
                    Voir l&apos;historique
                  </Link>
                </li>
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      <Link href={href} className="flex flex-col">
        <span className="text-[16px] font-bold break-words">{b.nom}</span>
        <span className="text-[15px]">{b.quantite.lisible}</span>
        {/* Où en est le regroupement, en une phrase (Greg, 18 novembre 2026) : le total, jamais la part d'une autre entreprise. */}
        {b.achat.resume && b.achat.resume.entreprises > 0 ? <span className="text-[14px] font-semibold">{ligneRegroupement(b.achat.resume)}</span> : null}
        {e ? <span className="text-[14px] text-muted">{e}</span> : null}
      </Link>
      {bouton ? (
        <Link href={href} className="pressable inline-flex min-h-12 items-center justify-center self-start rounded-full bg-accent px-5 text-[15px] font-extrabold text-on-accent">
          {bouton}
        </Link>
      ) : null}
    </li>
  );
}

/** MES BESOINS GROUPÉS (V5.2, écran 10) : les cartes qui demandent une action d'abord ; statuts aux noms complets. */
export function MesBesoinsV1({ integre = false }: { integre?: boolean } = {}) {
  const params = useSearchParams();
  const { data, error } = useResource(useCallback((s: AbortSignal) => api<{ aFaire: BesoinV1[]; enCours: BesoinV1[]; termines: BesoinV1[] }>("/v1/ag/besoins", { signal: s }), []));
  // Greg, 19 novembre 2026 : une liste commencée par « Besoin groupé » et pas encore publiée se reprend ICI (Demandes ›
  // Groupées), jamais dans « À faire : Vérifier ta liste » ni dans Demandes › Négoces.
  const { data: aFinir } = useResource(useCallback((s: AbortSignal) => (integre ? api<{ items: { id: string; name: string }[] }>("/v1/projects?groupe=a-finir&limit=10", { signal: s }).catch(() => ({ items: [] })) : Promise.resolve({ items: [] })), [integre]));
  if (error) return <p role="alert" className="text-[16px] font-semibold text-danger">{messageErreur(error)}</p>;
  if (!data) return <Skeleton card="h-32" lines={2} label="Chargement de tes besoins…" />;
  const listes = aFinir?.items ?? [];
  const vide = !data.aFaire.length && !data.enCours.length && !data.termines.length && listes.length === 0;
  return (
    <div className="flex flex-col gap-5 lg:mx-auto lg:w-full lg:max-w-[44rem]">
      {integre ? null : <PageTitle>Mes besoins groupés</PageTitle>}
      {params.get("nouveaux") || params.get("ajoutes") ? (
        <p role="status" className="rounded-xl bg-ok-bg p-3 text-[15px] font-semibold text-ok">
          Tes besoins sont confirmés. Ce n&apos;est pas encore une commande : tu décideras après réception d&apos;une offre complète.
        </p>
      ) : null}
      {vide ? (
        <div className={`${CARTE} flex flex-col gap-2 p-4`}>
          <p className="text-[17px] font-bold">Aucun besoin groupé pour le moment</p>
          <p className="text-[15px] text-muted">Les premiers achats groupés se forment avec les premiers besoins ouverts.</p>
          {/* Revue UX (8 novembre 2026) : un écran vide propose l'action qui le remplit. */}
          <Link href="/achats-groupes/publier" className="pressable inline-flex min-h-12 items-center gap-2 self-start rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent shadow-card">
            <Plus size={20} aria-hidden="true" /> {integre ? "Publier un besoin groupé" : "Saisir un nouveau besoin"}
          </Link>
          <Link href="/achats-groupes" className="min-h-11 py-2 text-[15px] font-semibold underline underline-offset-4">
            {integre ? "Rejoindre un regroupement près de toi" : "Voir les achats groupés"}
          </Link>
        </div>
      ) : null}
      {listes.length ? (
        <section aria-label="Listes à finir" className="flex flex-col gap-2">
          <h2 className="text-[20px] font-extrabold">Listes à finir</h2>
          <ul className={`${CARTE} flex flex-col`}>
            {listes.map((p) => (
              <li key={p.id} className="border-b border-line last:border-b-0">
                <Link href={`/achats-groupes/quantitatif/${p.id}`} className="flex min-h-13 items-center gap-3 px-4 py-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[16px] font-semibold break-words">{p.name}</span>
                    <span className="text-[14px] text-muted">Coche ce que tu veux grouper</span>
                  </span>
                  <span className="text-[15px] font-bold text-accent-text">Continuer</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {(
        [
          ["À faire", data.aFaire],
          ["En cours", data.enCours],
          ["Terminés", data.termines],
        ] as const
      ).map(([titre, liste]) =>
        liste.length ? (
          <section key={titre} aria-label={titre} className="flex flex-col gap-2">
            <h2 className="text-[20px] font-extrabold">{titre}</h2>
            <ul className="flex flex-col gap-3">
              {liste.map((b) => (
                <CarteBesoin key={b.id} b={b} />
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </div>
  );
}

const LIBELLES_HISTORIQUE: Record<string, string> = {
  ouvert: "Achat groupé ouvert avec ton besoin",
  rejoint: "Achat groupé rejoint",
  surveillance_arretee: "La surveillance de la ligne s'est arrêtée",
  quantite_modifiee: "Quantité modifiée",
  date_modifiee: "Date de besoin modifiée",
  reconfirme: "Quantité reconfirmée",
  confirme: "Besoin confirmé",
  indicatif: "Non reconfirmé à temps : besoin indicatif",
  transmis: "Volume transmis aux négoces",
  retire: "Besoin retiré",
  session: "Besoin ajouté à la session",
  session_suivante: "Passé à la session suivante",
  offre_session_transmise: "Offre groupée reçue",
  commande_declaree: "Commande déclarée",
  offre_commandee: "Commande envoyée",
  offre_refusee: "Offre refusée",
};

/** La ligne d'avancement d'une session (Greg, 5 décembre 2026) : « Session du 15 déc. · clôture dans 11 jours · 1 artisan inscrit sur 2 nécessaires ». */
export function ligneAvancement(b: BesoinV1, minimum: number | null, maintenant = new Date()): string | null {
  const s = b.session;
  if (!s) return null;
  const morceaux = [`Session du ${dateAbregee(s.clotureLe)}`];
  // L'état de la session est déjà sur la pastille : ici, seulement l'échéance qui compte.
  if (s.statut === "ouverte") morceaux.push(`clôture ${dansNJours(s.clotureLe, maintenant)}`);
  else if ((s.statut === "consultation" || s.statut === "analyse") && s.reponsesAvant) morceaux.push(`les négoces répondent avant le ${dateAbregee(s.reponsesAvant)}`);
  const n = b.achat.resume?.entreprises ?? 0;
  if (n > 0) {
    const inscrits = `${n} artisan${n > 1 ? "s" : ""} inscrit${n > 1 ? "s" : ""}`;
    morceaux.push(minimum && s.statut === "ouverte" ? (n >= minimum ? `${inscrits}, minimum atteint` : `${inscrits} sur ${minimum} nécessaires`) : inscrits);
  }
  // Le volume total ne se dit qu'à partir de 3 entreprises (le serveur ne l'envoie pas avant : anonymat).
  if (n >= 3 && b.achat.resume?.volume) morceaux.push(`${b.achat.resume.volume} au total`);
  return morceaux.join(" · ");
}

/**
 * MON BESOIN (Greg, 5 décembre 2026, captures iPhone : « rendre les écrans simples ») : UNE carte, dans cet ordre : le titre
 * court, la quantité en gros, la ligne d'avancement de la session, le lieu (« visible par toi seul »), « Modifier la
 * quantité » et « Retirer » ; puis, repliés : « Inviter mes négoces (facultatif) », « Comment ça marche ? », « Historique ».
 * RÈGLE CHANGÉE : avant, un grand titre, la carte du besoin, une carte « Session », une carte « L'achat groupé » (zone et date
 * redites, « Entreprises vérifiées », « Dernière évolution », « Comprendre les volumes ») et « Retirer ou modifier ».
 * L'offre de la session, quand elle arrive, vient sous la carte.
 */
export function BesoinV1Detail({ id, etat }: { id: string; etat: EtatV1 }) {
  const params = useSearchParams();
  const fetcher = useCallback((s: AbortSignal) => api<BesoinV1>(`/v1/ag/besoins/${id}`, { signal: s }), [id]);
  const { data: b, setData, error } = useResource(fetcher);
  // Le minimum d'artisans de la famille : lu dans le catalogue du département (le même que l'onglet « Groupés »).
  const { data: catalogue } = useResource(useCallback((s: AbortSignal) => api<{ sessions?: { nom: string; minimum: number }[] }>("/v1/ag/achats", { signal: s }).catch(() => ({ sessions: [] })), []));
  const geste0 = params.get("geste");
  const [geste, setGeste] = useState<"modifier" | "retirer" | null>(geste0 === "modifier" || geste0 === "retirer" ? geste0 : null);
  const [motif, setMotif] = useState<string | null>(null);
  const [quantite, setQuantite] = useState("");
  const [precision, setPrecision] = useState("");
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(params.get("nouveau") ? "Ton besoin est confirmé. Ce n'est pas encore une commande : tu décideras après réception d'une offre complète." : null);

  async function agir(chemin: string, body: unknown, message: string) {
    setPending(true);
    setErreur(null);
    try {
      setData(await api<BesoinV1>(`/v1/ag/besoins/${id}/${chemin}`, { method: "POST", body, idempotencyKey: newActionKey() }));
      setFait(message);
      setGeste(null);
      setMotif(null);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  async function passerALaSuivante() {
    setPending(true);
    setErreur(null);
    try {
      await api(`/v1/ag/besoins/${id}/session-suivante`, { method: "POST" });
      setData(await api<BesoinV1>(`/v1/ag/besoins/${id}`));
      setFait("C'est fait : ton besoin est dans la session suivante.");
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }

  if (error) return <p role="alert" className="text-[16px] font-semibold text-danger">{messageErreur(error)}</p>;
  if (!b) return <Skeleton card="h-56" lines={2} label="Chargement de ton besoin…" />;
  const m = etat.motifs.find((x) => x.id === motif) ?? null;
  const q = Number(quantite.replace(",", "."));
  const minimum = b.session ? (catalogue?.sessions?.find((f) => f.nom === b.session!.famille)?.minimum ?? null) : null;
  const avancement = ligneAvancement(b, minimum);
  const famille = (FAMILLES_NEGOCE as readonly string[]).includes(b.lot) ? b.lot : null;

  return (
    <div className="flex flex-col gap-3 pb-6 lg:mx-auto lg:w-full lg:max-w-[40rem]">
      {fait ? (
        <p role="status" className="rounded-xl bg-ok-bg p-3 text-[15px] font-semibold text-ok">
          {fait}
        </p>
      ) : null}

      <section aria-label="Mon besoin" className={`${CARTE} flex flex-col gap-3 p-4`}>
        <div className="flex flex-col gap-1.5">
          <PastilleStatut code={b.statut.code} libelle={b.statut.libelle} />
          <h1 className="text-[19px] leading-snug font-extrabold break-words">{titreCourt(b.nom)}</h1>
        </div>
        <p className="text-[30px] leading-none font-extrabold tracking-[-0.01em] tabular-nums">{b.quantite.lisible}</p>
        {avancement ? <p className="rounded-xl bg-ground px-3 py-2 text-[14px] leading-snug font-semibold">{avancement}</p> : null}
        <p className="text-[14px] leading-snug text-muted">
          {b.reception === "retrait" ? "Retrait" : "Livraison"} : {b.lieu} · visible par toi seul
          {b.contraintes ? ` · ${b.contraintes}` : ""}
        </p>
        {b.session?.peutPasserSuivante ? (
          <Button pending={pending} className="w-full" onClick={() => void passerALaSuivante()}>
            Passer à la session suivante
          </Button>
        ) : null}

        {(b.actions.modifier || b.actions.retirer) && geste === null ? (
          <div className="grid grid-cols-2 gap-2">
            {b.actions.modifier ? (
              <Button variant="secondary" onClick={() => { setGeste("modifier"); setMotif("quantite"); setQuantite(String(b.quantite.saisie)); }}>
                Modifier la quantité
              </Button>
            ) : null}
            {b.actions.retirer ? (
              <Button variant="secondary" onClick={() => { setGeste("retirer"); setMotif(null); }} className={b.actions.modifier ? "" : "col-span-2"}>
                Retirer
              </Button>
            ) : null}
          </div>
        ) : null}

        {geste === "modifier" ? (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <label htmlFor="ag-nouvelle-q" className="text-[14px] font-semibold">
              Nouvelle quantité ({b.quantite.reference.pluriel})
            </label>
            <input id="ag-nouvelle-q" inputMode="decimal" value={quantite} onChange={(e) => setQuantite(e.target.value)} className={INPUT} />
            {b.avertissements ? <p className="rounded-xl bg-warn-bg p-3 text-[15px] font-semibold text-warn">{b.avertissements.modification}</p> : null}
            <Button pending={pending} disabled={!(q > 0)} onClick={() => void agir("quantite", { quantite: q }, "Quantité mise à jour. Ton besoin reste dans l'achat groupé.")} className="w-full">
              Mettre à jour ma quantité
            </Button>
            <Button variant="secondary" onClick={() => { setGeste(null); setMotif(null); }} className="w-full">
              Annuler
            </Button>
          </div>
        ) : null}

        {geste === "retirer" ? (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1 text-[15px] font-bold">Pourquoi le retirer ?</legend>
              {etat.motifs
                .filter((x) => x.geste === "retirer")
                .map((x) => (
                  <label key={x.id} className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 ${motif === x.id ? "border-ink" : "border-line"}`}>
                    <input type="radio" name="motif" checked={motif === x.id} onChange={() => setMotif(x.id)} className="size-5 accent-accent" />
                    <span className="text-[16px]">{x.libelle}</span>
                  </label>
                ))}
            </fieldset>
            {m ? (
              <>
                <label htmlFor="ag-precision" className="text-[14px] font-semibold">
                  Précision (facultatif)
                </label>
                <input id="ag-precision" value={precision} onChange={(e) => setPrecision(e.target.value)} className={INPUT} />
                {b.avertissements ? <p className="rounded-xl bg-warn-bg p-3 text-[15px] font-semibold text-warn">{b.avertissements.retrait}</p> : null}
              </>
            ) : null}
            <Button onClick={() => { setGeste(null); setMotif(null); }} className="w-full">
              Garder mon besoin
            </Button>
            {m ? (
              <Button variant="secondary" pending={pending} onClick={() => void agir("retrait", { motif, precision: precision || null }, "Besoin retiré. Ton historique est conservé.")} className="w-full">
                Confirmer le retrait
              </Button>
            ) : null}
          </div>
        ) : null}

        {erreur ? (
          <p role="alert" className="text-[15px] font-semibold text-danger">
            {erreur}
          </p>
        ) : null}
      </section>

      {b.session ? <OffreDeLaSession b={b as BesoinV1 & { session: NonNullable<BesoinV1["session"]> }} onChange={setData} /> : null}

      <div className={`${CARTE} flex flex-col divide-y divide-line`}>
        {b.session && (b.session.peutInviter || b.session.invitations.length > 0) ? (
          <Repli titre="Inviter mes négoces (facultatif)">
            <InviterNegoces b={b as BesoinV1 & { session: NonNullable<BesoinV1["session"]> }} famille={famille} />
          </Repli>
        ) : null}
        <Repli titre="Comment ça marche ?">
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed">
            <li>Sans engagement : tu décides à la réception de l&apos;offre.</li>
            <li>À la clôture, Mobiiz consulte les négoces et n&apos;en retient qu&apos;un seul, celui qui fait la meilleure offre complète.</li>
            <li>Tu reçois ton offre après la clôture, avec les coordonnées du négoce. Tu commandes directement chez lui.</li>
            <li>Les autres artisans ne voient jamais ton nom ni ta quantité.</li>
          </ul>
        </Repli>
        <Repli titre="Historique" id="historique">
          <ol aria-label="Historique" className="flex flex-col gap-1 text-[14px]">
            {b.historique.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-2">
                <span className="text-muted">{dateLongue(h.le)}</span>
                <span>{LIBELLES_HISTORIQUE[h.type] ?? h.type}</span>
                {h.transmis ? <span className="text-muted">· transmis aux négoces concernés</span> : null}
              </li>
            ))}
          </ol>
        </Repli>
      </div>
    </div>
  );
}

/** Une rubrique repliée par défaut (« Comment ça marche ? ») ; ouverte d'office quand l'adresse la vise (#historique). */
function Repli({ titre, id, children }: { titre: string; id?: string; children: React.ReactNode }) {
  const [ouvert, setOuvert] = useState(() => typeof window !== "undefined" && !!id && window.location.hash === `#${id}`);
  return (
    <section id={id} aria-label={titre} className="flex flex-col">
      <button type="button" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)} className="flex min-h-13 items-center justify-between gap-3 px-4 py-2 text-left text-[16px] font-bold">
        {titre}
        <ChevronDown size={20} aria-hidden="true" className={`shrink-0 transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert ? <div className="px-4 pb-4">{children}</div> : null}
    </section>
  );
}
