"use client";

import { useMaintenant } from "@/components/ag-suivi";
import { EcranPrix, offresDuBesoin } from "@/components/ag-prix";
import { ChevronDown, MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { CARTE, ligneRegroupement, PastilleStatut } from "@/components/ag-v1-commun";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { phraseManque, reboursEnvoi } from "@baticlair/domain";
import { InviterNegoces } from "@/components/ag-sessions";
import { QuantiteEnLigne } from "@/components/ag-v1-mes-besoins";
import { Button, PageTitle, Skeleton } from "@/components/ui";
import { api, messageErreur, newActionKey } from "@/lib/api";
import { FAMILLES_NEGOCE, dateCourte, dateLongue, titreCourt, type BesoinV1, type EtatV1 } from "@/lib/ag-v1";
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
  const bouton = b.statut.code === "offre_a_examiner" ? "Voir mes prix" : null;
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
                    <Link role="menuitem" href={href} className="flex min-h-11 items-center px-4 text-[15px]">
                      Modifier la quantité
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
            <Plus size={20} aria-hidden="true" /> {integre ? "Ajouter au groupé" : "Saisir un nouveau besoin"}
          </Link>
          <Link href="/achats-groupes" className="min-h-11 py-2 text-[15px] font-semibold underline underline-offset-4">
            {integre ? "Rejoindre un groupé près de toi" : "Voir les achats groupés"}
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
  confirme: "Besoin confirmé",
  transmis: "Volume transmis aux négoces",
  retire: "Besoin retiré",
  session: "Ajouté au groupé",
  session_suivante: "Gardé pour le prochain envoi",
  offre_session_transmise: "Prix reçus",
  commande_declaree: "Commande déclarée",
  offre_commandee: "Commande envoyée",
  offre_refusee: "Offre refusée",
};

/**
 * MA LIGNE DU GROUPÉ (Greg, 27 décembre 2026, version finale). Dès que des prix sont là : UN SEUL ÉCRAN, « Tes prix »
 * (`EcranPrix`). Avant les prix : le produit, la quantité sur place, où en est le groupé en une ligne (« Envoi le 4 janvier ·
 * dans 8 jours · 3 couvreurs »), le lieu, « Retirer » (une confirmation, sans motif à choisir), puis « Mes négoces »
 * (ceux qui seront consultés avec le groupe) et l'historique replié. Jamais « session » ni « clôture ».
 * RÈGLE CHANGÉE : avant, la pastille d'état, la ligne « Session du … · clôture dans … », le suivi façon colis, « Pas assez
 * d'artisans », « Passer à la session suivante », « Pourquoi le retirer ? » (quatre motifs), « Comment ça marche ? ».
 */
export function BesoinV1Detail({ id }: { id: string; etat?: EtatV1 }) {
  const router = useRouter();
  const fetcher = useCallback((s: AbortSignal) => api<BesoinV1>(`/v1/ag/besoins/${id}`, { signal: s }), [id]);
  const { data: b, setData, error } = useResource(fetcher);
  const [retirer, setRetirer] = useState(false);
  const [pending, setPending] = useState(false);
  useFermerAuRetour(retirer, () => setRetirer(false));
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const maintenant = useMaintenant();

  async function confirmerRetrait() {
    setPending(true);
    setErreur(null);
    try {
      setData(await api<BesoinV1>(`/v1/ag/besoins/${id}/retrait`, { method: "POST", body: { motif: "annule", precision: null }, idempotencyKey: newActionKey() }));
      setFait("Retiré du groupé.");
      setRetirer(false);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  const [chantierARetirer, setChantierARetirer] = useState<string | null>(null);
  async function retirerChantier(besoinId: string, message: string) {
    setPending(true);
    setErreur(null);
    try {
      const x = await api<BesoinV1>(`/v1/ag/besoins/${besoinId}/retrait-chantier`, { method: "POST", idempotencyKey: newActionKey() });
      setData(x);
      setChantierARetirer(null);
      setFait(message);
      // La fiche suit la ligne qui reste (le premier chantier peut être celui retiré).
      if (x.id !== id) router.replace(`/achats-groupes/besoins/${x.id}`);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }

  if (error) return <p role="alert" className="text-[16px] font-semibold text-danger">{messageErreur(error)}</p>;
  if (!b) return <Skeleton card="h-56" lines={2} label="Chargement…" />;
  // PRIX REÇUS : un seul écran, rien d'autre.
  if (b.session && b.etat !== "retire" && offresDuBesoin(b.session).length) return <EcranPrix b={b as BesoinV1 & { session: NonNullable<BesoinV1["session"]> }} onChange={setData} />;
  // Une ligne, plusieurs chantiers (Greg, 5 décembre 2026) : le détail des livraisons, vu par l'artisan seul.
  const chantiers = b.chantiers && b.chantiers.length > 1 ? b.chantiers : null;
  const famille = (FAMILLES_NEGOCE as readonly string[]).includes(b.lot) ? b.lot : null;
  const s = b.session ?? null;
  const ou = b.etat === "retire" ? "Retiré du groupé" : !s ? null : s.statut === "ouverte" ? [`Envoi le ${dateCourte(s.clotureLe)}`, reboursEnvoi(new Date(s.clotureLe), maintenant), s.artisans >= s.minimum ? `${s.artisans} couvreurs` : phraseManque(s.artisans, s.minimum)].filter(Boolean).join(" · ") : s.statut === "consultation" || s.statut === "analyse" ? `Envoyé aux négoces le ${dateCourte(s.clotureLe)}. Tes prix arrivent sous quelques jours.` : s.statut === "sans_offre" ? "Aucun prix complet cette fois." : s.libelle;

  return (
    <div className="flex flex-col gap-3 pb-6 lg:mx-auto lg:w-full lg:max-w-[40rem]">
      {fait ? (
        <p role="status" className="rounded-xl bg-ok-bg p-3 text-[15px] font-semibold text-ok">
          {fait}
        </p>
      ) : null}

      <section aria-label="Ma part" className={`${CARTE} flex flex-col gap-3 p-4`}>
        <h1 className="text-[22px] leading-snug font-extrabold tracking-[-0.01em] break-words">{titreCourt(b.nom)}</h1>
        <QuantiteEnLigne besoin={b} onChange={(x) => { setData(x); setFait(null); }} grand />
        {ou ? <p className="rounded-xl bg-ground px-3 py-2 text-[14.5px] leading-snug font-semibold" data-testid="ou-en-est">{ou}</p> : null}
        {chantiers ? (
          <div className="flex flex-col gap-1">
            <p className="text-[14px] font-bold">Tes {chantiers.length} chantiers · visible par toi seul</p>
            <ul aria-label="Mes chantiers" className="flex flex-col gap-1">
              {chantiers.map((c) => (
                <li key={c.besoinId} className="flex flex-col gap-1.5 border-t border-line py-2 text-[14px] leading-snug text-muted first:border-t-0 first:pt-0">
                  <p>
                    <span className="font-semibold text-ink">{c.quantite.toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} {c.quantite > 1 ? b.quantite.reference.pluriel : b.quantite.reference.singulier}</span>
                    {c.nom ? ` · ${c.nom}` : ""} · {libelleLieu(c.reception, !!b.session?.retraitDepot)} : {c.lieu}
                  </p>
                  {b.actions.retirer ? (
                    chantierARetirer === c.besoinId ? (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" pending={pending} className="min-h-11 flex-1" onClick={() => void retirerChantier(c.besoinId, `${c.nom ?? "Chantier"} retiré : la ligne passe à ${(b.quantite.valeur - c.quantite).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} ${b.quantite.reference.pluriel}.`)}>
                          Confirmer le retrait
                        </Button>
                        <Button className="min-h-11 flex-1" onClick={() => setChantierARetirer(null)}>
                          Garder ce chantier
                        </Button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setChantierARetirer(c.besoinId)} aria-label={`Retirer ce chantier : ${c.nom ?? c.lieu}`} className="min-h-11 self-start text-[14px] font-semibold text-ink underline underline-offset-4">
                        Retirer ce chantier
                      </button>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-[14px] leading-snug text-muted">
            {libelleLieu(b.reception, !!b.session?.retraitDepot)} : {b.lieu} · visible par toi seul
          </p>
        )}
        {s?.peutPasserSuivante ? (
          <Button
            pending={pending}
            className="w-full"
            onClick={() => {
              setPending(true);
              void api(`/v1/ag/besoins/${id}/session-suivante`, { method: "POST" })
                .then(async () => {
                  setData(await api<BesoinV1>(`/v1/ag/besoins/${id}`));
                  setFait("C'est fait : ta part est gardée pour le prochain envoi.");
                })
                .catch((e) => setErreur(messageErreur(e)))
                .finally(() => setPending(false));
            }}
          >
            Garder ma part pour le prochain envoi
          </Button>
        ) : null}
        {b.actions.retirer && !retirer ? (
          <Button variant="secondary" onClick={() => setRetirer(true)} className="w-full">
            Retirer
          </Button>
        ) : null}
        {retirer ? (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <p className="text-[16px] font-bold">Retirer du groupé ?</p>
            {b.avertissements ? <p className="rounded-xl bg-warn-bg p-3 text-[15px] font-semibold text-ink">{b.avertissements.retrait}</p> : null}
            <Button onClick={() => setRetirer(false)} className="w-full">
              Garder ma part
            </Button>
            <Button id="ag-confirmer-retrait" variant="secondary" pending={pending} onClick={() => void confirmerRetrait()} className="w-full">
              Confirmer le retrait
            </Button>
          </div>
        ) : null}
        {erreur ? (
          <p role="alert" className="text-[15px] font-semibold text-danger">
            {erreur}
          </p>
        ) : null}
      </section>

      {s && b.etat !== "retire" && (s.peutInviter || s.invitations.length > 0) ? (
        <section id="negoces" aria-label="Mes négoces" className={`${CARTE} flex flex-col gap-2 p-4`}>
          <h2 className="text-[18px] font-extrabold">Mes négoces</h2>
          <InviterNegoces b={b as BesoinV1 & { session: NonNullable<BesoinV1["session"]> }} famille={famille} />
        </section>
      ) : null}

      <div className={`${CARTE} flex flex-col divide-y divide-line`}>
        <Repli titre="Historique" id="historique">
          <ol aria-label="Historique" className="flex flex-col gap-1 text-[14px]">
            {b.historique.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-2">
                <span className="text-muted">{dateLongue(h.le)}</span>
                <span>{LIBELLES_HISTORIQUE[h.type] ?? h.type}</span>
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

/**
 * Le mot devant le lieu (Greg, 12 décembre 2026, toujours une livraison) : le lieu est le chantier. Après « Je viens
 * chercher au dépôt », c'est toujours le chantier (le dépôt est celui du négoce) ; seul un ancien besoin « retrait »
 * garde « Retrait », son lieu étant alors l'endroit choisi pour le retrait.
 */
function libelleLieu(reception: string, depotChoisi: boolean) {
  if (depotChoisi) return "Chantier";
  return reception === "retrait" ? "Retrait" : "Livraison";
}
