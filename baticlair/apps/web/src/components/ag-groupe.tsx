"use client";

import { Bell, Check, ChevronRight, Plus, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AjoutDirect, type FamilleGroupe } from "@/components/ag-ajout-direct";
import { QuantiteEnLigne } from "@/components/ag-v1-mes-besoins";
import { useCommunaute } from "@/components/communaute-accueil";
import { Button, PageTitle, Skeleton } from "@/components/ui";
import { VignetteGroupe } from "@/components/vignette-groupe";
import { api, messageErreur, newActionKey } from "@/lib/api";
import type { BesoinV1, EtatV1 } from "@/lib/ag-v1";
import { TEXTE_LIBRE } from "@/lib/texte-libre";
import { useResource } from "@/lib/use-resource";
import { PHRASE_AUTRES_ANONYMES, PHRASE_PAS_ASSEZ_CETTE_FOIS } from "@baticlair/domain";

type Etape = "inscrit" | "envoye" | "prix";
export interface LigneMaPart {
  id: string;
  nom: string;
  quantite: number;
  unite: { code: string; singulier: string; pluriel: string };
  lisible: string;
  lieu: string;
  /** « Chantier de Paimpol » : d'où vient la part (deux cartes, deux départements). */
  chantier: string;
  chantiers: number;
  modifiable: boolean;
  retirable: boolean;
  famille: string;
  etape: Etape;
  prix: boolean;
  commande: boolean;
  manque: string | null;
  reporte: "pas_assez" | "sans_negoce" | null;
  projectId: string | null;
  negoces: string[];
}
export interface CarteGroupe {
  cle: string;
  departement: { code: string; nom: string };
  titre: string;
  envoiLe: string;
  envoi: string;
  rebours: string;
  etape: Etape;
  etapes: { id: Etape; libelle: string }[];
  participants: number;
  phraseParticipants: string;
  minimum: number;
  manque: string | null;
  maPart: LigneMaPart[];
  groupe: { nom: string; total: string | null }[];
}
export interface VueGroupe {
  cartes: CarteGroupe[];
  precedents: { id: string; nom: string; lisible: string; envoi: string | null; issue: string }[];
  monDepartement: { code: string; nom: string; ouvert: boolean; attente: boolean; bientot: string | null } | null;
  ouverts: { code: string; nom: string }[];
  bientot: { code: string; nom: string }[];
  ligneZones: string;
  lieuConnu: string | null;
  artisan: string;
}

const sansAbonnement = () => () => undefined;

/**
 * L'ONGLET « GROUPÉS », VERSION FINALE (Greg, 27 décembre 2026 : « J'ajoute mon ardoise ou mon bois, on s'occupe du reste,
 * je reçois mes prix. »). Une carte par groupé : « Groupé Côtes-d'Armor », « Prochain envoi : 4 janvier » et son compte à
 * rebours, trois étapes (Inscrit, Envoyé, Prix reçus), le nombre de couvreurs, puis deux blocs : « Ma part » (fort : mes
 * lignes, modifiables et retirables sur place) et « Le groupe » (discret : un total arrondi par produit, jamais un nom).
 * Jamais « session » ni « clôture », jamais une zone à choisir. RÈGLE CHANGÉE : avant, « Mes besoins en cours », une
 * phrase sur le fonctionnement, « Proposer un article », un catalogue par famille avec « Ajouter », « Comment ça marche ».
 */
export function OngletGroupe({ etat }: { etat: EtatV1 }) {
  const { data: vue, reload } = useResource(useCallback((s: AbortSignal) => api<VueGroupe>("/v1/ag/groupe", { signal: s }), []));
  const { data: mes, reload: rechargerMes } = useResource(useCallback((s: AbortSignal) => api<{ aFaire: BesoinV1[]; enCours: BesoinV1[] }>("/v1/ag/besoins", { signal: s }).catch(() => ({ aFaire: [], enCours: [] })), []));
  const { data: catalogue } = useResource(useCallback((s: AbortSignal) => api<{ sessions?: FamilleGroupe[] }>("/v1/ag/achats", { signal: s }).catch(() => ({ sessions: [] })), []));
  const familles = useMemo(() => (catalogue?.sessions ?? []).filter((f) => f.references.length > 0), [catalogue]);
  const besoins = useMemo(() => new Map([...(mes?.aFaire ?? []), ...(mes?.enCours ?? [])].map((b) => [b.id, b])), [mes]);
  const params = useSearchParams();
  const router = useRouter();
  const [ajout, setAjout] = useState<null | { famille: FamilleGroupe; reference: FamilleGroupe["references"][number] } | "libre">(null);
  const [message, setMessage] = useState<string | null>(null);
  const recharger = useCallback(() => {
    reload();
    rechargerMes();
  }, [reload, rechargerMes]);
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(null), 7000);
    return () => window.clearTimeout(t);
  }, [message]);
  // Venu d'un lien vers un article (une alerte, une ancienne adresse) : « Combien ? » s'ouvre sur lui.
  const [lienLu, setLienLu] = useState(false);
  const typeDuLien = params.get("ajouter") === "1" ? params.get("type") : null;
  if (params.get("ajouter") === "1" && !lienLu && catalogue) {
    setLienLu(true);
    const f = typeDuLien ? familles.find((x) => x.references.some((r) => r.type === typeDuLien && Object.entries(r.attributs).every(([k, v]) => params.get(k) === v))) : null;
    const r = f?.references.find((x) => x.type === typeDuLien && Object.entries(x.attributs).every(([k, v]) => params.get(k) === v));
    if (familles.length) setAjout(f && r ? { famille: f, reference: r } : "libre");
  }
  const fermerAjout = useCallback(() => setAjout(null), []);

  if (!vue) return <Skeleton card="h-56" lines={2} label="Chargement des achats groupés…" />;
  const dep = vue.monDepartement;
  const peutAjouter = familles.length > 0;
  const ouverte = vue.cartes.some((c) => c.etape === "inscrit");

  return (
    <div className="flex flex-col gap-5 lg:w-full lg:max-w-[44rem] lg:pb-24" data-testid="onglet-groupe">
      <PageTitle>Achats groupés</PageTitle>
      <VignetteGroupe />
      {message ? (
        <p role="status" className="inline-flex items-center gap-2 self-start rounded-2xl bg-ok-bg px-3 py-2 text-[15px] font-semibold text-ok">
          <Check size={17} aria-hidden="true" className="reussite shrink-0" /> {message}
        </p>
      ) : null}

      {dep && !dep.ouvert ? <Bientot dep={dep} surChange={recharger} /> : null}

      {/* JAMAIS UN ÉCRAN VIDE (recette du 1er janvier 2027, G1) : département ouvert, mais aucun article encore ouvert au groupé. */}
      {catalogue && (!dep || dep.ouvert) && vue.cartes.length === 0 && !peutAjouter ? <PremierGroupe nom={dep?.nom ?? null} /> : null}

      {vue.cartes.map((c) => (
        <Carte key={c.cle} carte={c} besoins={besoins} peutAjouter={peutAjouter && c.etape === "inscrit" && c.departement.code === dep?.code} onAjouter={() => { setMessage(null); setAjout("libre"); }} onChange={recharger} onMessage={setMessage} />
      ))}

      {/* Aucun groupé ouvert à l'écran, mais un catalogue : le bouton reste là, seul. */}
      {peutAjouter && !ouverte ? (
        <Button className="w-full" onClick={() => { setMessage(null); setAjout("libre"); }}>
          <Plus size={20} aria-hidden="true" /> Ajouter au groupé
        </Button>
      ) : null}

      {vue.precedents.length ? (
        <details className="rounded-[20px] border border-line px-4">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[16px] font-bold">
            Mes groupés précédents
            <ChevronRight size={18} aria-hidden="true" className="details-fleche" />
          </summary>
          <ul className="flex flex-col divide-y divide-line pb-2">
            {vue.precedents.map((p) => (
              <li key={p.id}>
                <Link href={`/achats-groupes/besoins/${p.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-[15px]">
                  <span className="min-w-0">
                    <span className="font-semibold">{p.nom}</span> <span className="text-muted">· {p.lisible}</span>
                  </span>
                  <span className="shrink-0 text-[14px] text-muted">{[p.issue, p.envoi].filter(Boolean).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {vue.ligneZones ? (
        <p className="text-center text-[13.5px] text-muted" data-testid="ligne-zones">
          {vue.ligneZones}
        </p>
      ) : null}

      {ajout ? (
        <AjoutDirect
          etat={etat}
          familles={familles}
          lieuConnu={vue.lieuConnu}
          initial={ajout === "libre" ? null : ajout}
          onFermer={fermerAjout}
          onAjoute={(phrase) => {
            setAjout(null);
            setMessage(phrase);
            if (params.get("ajouter")) router.replace("/achats-groupes");
            recharger();
          }}
        />
      ) : null}
    </div>
  );
}

/** Le département de l'entreprise n'est pas encore ouvert : une phrase, et « Me prévenir à l'ouverture ». */
function Bientot({ dep, surChange }: { dep: NonNullable<VueGroupe["monDepartement"]>; surChange: () => void }) {
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function attendre() {
    setPending(true);
    setErreur(null);
    try {
      await api("/v1/ag/ouverture/attente", { method: "POST", body: { departement: dep.code } });
      surChange();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-label={dep.bientot ?? "Groupé bientôt"} data-testid="groupe-bientot" className="flex flex-col gap-3 rounded-[24px] bg-surface p-5 shadow-card">
      <h2 className="text-[24px] leading-tight font-extrabold tracking-[-0.02em]">{dep.bientot}</h2>
      <p className="text-[16px] leading-snug">On ouvre département par département, dès qu&apos;on est assez de couvreurs.</p>
      {dep.attente ? (
        <p role="status" className="inline-flex items-center gap-2 self-start rounded-2xl bg-ok-bg px-3 py-2 text-[15px] font-semibold text-ok">
          <Check size={17} aria-hidden="true" /> C&apos;est noté : on te prévient dès l&apos;ouverture.
        </p>
      ) : (
        <Button onClick={() => void attendre()} pending={pending} className="self-start">
          <Bell size={18} aria-hidden="true" /> Me prévenir à l&apos;ouverture
        </Button>
      )}
      {erreur ? (
        <p role="alert" className="text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <Inviter libelle="Inviter un collègue" />
    </section>
  );
}

/**
 * Département ouvert, aucun article encore ouvert au groupé (recette du 1er janvier 2027, G1). RÈGLE CHANGÉE : avant, l'écran
 * ne montrait que la ligne « Ouvert : … · Bientôt : … » → une explication courte et deux actions : « Proposer un article »
 * (la même route que « Autre » de l'ajout) et « Inviter un collègue ».
 */
function PremierGroupe({ nom }: { nom: string | null }) {
  const [texte, setTexte] = useState("");
  const [pending, setPending] = useState(false);
  const [envoye, setEnvoye] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function proposer() {
    if (texte.trim().length < 3 || pending) return;
    setPending(true);
    setErreur(null);
    try {
      await api("/v1/ag/propositions", { method: "POST", body: { texte: texte.trim() }, idempotencyKey: newActionKey() });
      setEnvoye(true);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <section aria-label="Le premier groupé arrive bientôt" data-testid="groupe-sans-article" className="flex flex-col gap-3 rounded-[24px] bg-surface p-5 shadow-card">
      <h2 className="text-[24px] leading-tight font-extrabold tracking-[-0.02em]">Le premier groupé arrive bientôt</h2>
      <p className="text-[16px] leading-snug">
        Les achats groupés sont ouverts{nom ? ` dans ton département (${nom})` : " dans ton département"}, mais aucun article n&apos;y est encore proposé. Dis-nous ce que tu achètes le plus : on s&apos;en sert pour choisir les premiers articles.
      </p>
      {envoye ? (
        <p role="status" className="inline-flex items-center gap-2 self-start rounded-2xl bg-ok-bg px-3 py-2 text-[15px] font-semibold text-ok">
          <Check size={17} aria-hidden="true" /> Merci pour ton retour ! On s&apos;en sert pour choisir les prochains articles.
        </p>
      ) : (
        <>
          <label htmlFor="groupe-proposer" className="text-[15px] font-bold">
            Proposer un article
          </label>
          <textarea {...TEXTE_LIBRE} id="groupe-proposer" value={texte} onChange={(e) => setTexte(e.target.value)} rows={2} maxLength={300} placeholder="Par exemple : ardoise 32 × 22, volige, écran sous-toiture…" className="w-full rounded-2xl border border-line bg-surface p-3 text-[16px] outline-none focus:border-accent" />
          <Button pending={pending} disabled={texte.trim().length < 3} onClick={() => void proposer()} className="self-start">
            Proposer cet article
          </Button>
        </>
      )}
      {erreur ? (
        <p role="alert" className="text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <Inviter libelle="Inviter un collègue" />
    </section>
  );
}

/** « Inviter un collègue » : le partage du téléphone, sinon la page d'invitation. */
function Inviter({ libelle }: { libelle: string }) {
  const communaute = useCommunaute().data;
  const partageNatif = useSyncExternalStore(sansAbonnement, () => typeof navigator !== "undefined" && typeof navigator.share === "function", () => false);
  const CLASSE = "pressable inline-flex min-h-12 items-center gap-2 self-start rounded-full border border-line bg-surface px-5 text-[15px] font-bold";
  return partageNatif && communaute ? (
    <button type="button" onClick={() => void navigator.share({ title: "Mobiiz", text: communaute.invitation.message }).catch(() => undefined)} className={CLASSE}>
      <UserPlus size={18} aria-hidden="true" /> {libelle}
    </button>
  ) : (
    <Link href="/compte/inviter" className={CLASSE}>
      <UserPlus size={18} aria-hidden="true" /> {libelle}
    </Link>
  );
}

/** Les trois étapes, en rail : la courante en jaune, les passées cochées. Sans part, aucune n'est allumée. */
function Etapes({ etapes, courante }: { etapes: CarteGroupe["etapes"]; courante: Etape | null }) {
  const rang = courante ? etapes.findIndex((e) => e.id === courante) : -1;
  return (
    <ol aria-label="Étapes du groupé" className="grid grid-cols-3 gap-1.5">
      {etapes.map((e, i) => {
        const faite = i < rang;
        const ici = i === rang;
        return (
          <li key={e.id} aria-current={ici ? "step" : undefined} className="flex flex-col gap-1.5">
            <span aria-hidden="true" className={`h-1.5 rounded-full ${ici ? "bg-accent" : faite ? "bg-ink" : "bg-line"}`} />
            <span className={`inline-flex items-center gap-1 text-[13.5px] ${ici ? "font-extrabold" : faite ? "font-semibold" : "text-muted"}`}>
              {faite ? <Check size={14} aria-hidden="true" /> : null}
              {e.libelle}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Carte({ carte: c, besoins, peutAjouter, onAjouter, onChange, onMessage }: { carte: CarteGroupe; besoins: Map<string, BesoinV1>; peutAjouter: boolean; onAjouter: () => void; onChange: () => void; onMessage: (m: string) => void }) {
  const aMoi = c.maPart.length > 0;
  return (
    <section aria-label={c.titre} data-testid="carte-groupe" className="flex flex-col gap-4 rounded-[24px] bg-surface p-4 shadow-card sm:p-5">
      <header className="flex flex-col gap-3">
        <h2 className="text-[15px] font-bold text-muted">{c.titre}</h2>
        {c.etape === "inscrit" ? (
          <p className="flex flex-wrap items-end gap-x-3 gap-y-1">
            <span className="flex flex-col">
              <span className="text-[14px] font-semibold text-muted">Prochain envoi</span>
              <span className="text-[38px] leading-[0.95] font-extrabold tracking-[-0.03em]" data-testid="envoi">
                {c.envoi}
              </span>
            </span>
            <span className="mb-1 rounded-full bg-accent px-3 py-1 text-[14px] font-extrabold text-on-accent" data-testid="rebours">
              {c.rebours}
            </span>
          </p>
        ) : (
          <p className="flex flex-col">
            <span className="text-[30px] leading-none font-extrabold tracking-[-0.02em]">{c.etape === "envoye" ? "Envoyé aux négoces" : "Prix reçus"}</span>
            <span className="mt-1 text-[14.5px] text-muted">{c.etape === "envoye" ? `Parti le ${c.envoi}. Tes prix arrivent sous quelques jours.` : `Envoi du ${c.envoi}.`}</span>
          </p>
        )}
        <Etapes etapes={c.etapes} courante={aMoi ? c.etape : null} />
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="text-[16px] font-bold" data-testid="participants">
            {c.phraseParticipants}
            {c.manque ? <span className="font-semibold text-muted"> · {c.manque}</span> : null}
          </p>
          {/* Par matériau (retour des agents, 27 décembre 2026) : ce qui part, ce qui attend ; jamais deux phrases qui se contredisent. */}
          {!c.manque && c.etape === "inscrit" && c.maPart.some((l) => l.manque) ? (
            <p className="w-full text-[15px] font-semibold" data-testid="etat-materiaux">
              {[...new Set(c.maPart.filter((l) => !l.manque).map((l) => l.famille))].map((f) => `${f} : ça part.`).join(" ")}{" "}
              {[...new Map(c.maPart.filter((l) => l.manque).map((l) => [l.famille, l.manque!])).entries()].map(([f, m]) => `${f} : ${m.charAt(0).toLowerCase()}${m.slice(1)}.`).join(" ")}
            </p>
          ) : null}
          {c.manque ? <Inviter libelle="Inviter un collègue" /> : null}
        </div>
      </header>

      {/* MA PART : le bloc fort. */}
      <div aria-label="Ma part" role="group" data-testid="ma-part" className="flex flex-col gap-3 rounded-[20px] border-2 border-accent bg-ground p-3.5">
        <h3 className="text-[20px] font-extrabold tracking-[-0.01em]">Ma part</h3>
        {aMoi ? (
          <ul className="flex flex-col gap-4">
            {c.maPart.map((l) => (
              <LigneDeMaPart key={l.id} ligne={l} besoin={besoins.get(l.id) ?? null} envoi={c.envoi} onChange={onChange} onMessage={onMessage} />
            ))}
          </ul>
        ) : (
          <p className="text-[15.5px] leading-snug">Rien pour l&apos;instant. Ajoute ton ardoise ou ton bois : on s&apos;occupe du reste, tu reçois tes prix.</p>
        )}
        {peutAjouter ? (
          <Button className="w-full" onClick={onAjouter}>
            <Plus size={20} aria-hidden="true" /> Ajouter au groupé
          </Button>
        ) : null}
      </div>

      {/* LE GROUPE : discret. Un total arrondi par produit à partir de 3 couvreurs ; jamais un nom ni une quantité d'un autre. */}
      <div aria-label="Le groupe" role="group" data-testid="le-groupe" className="flex flex-col gap-1.5 px-1">
        <h3 className="text-[14px] font-bold text-muted">Le groupe</h3>
        {c.groupe.length ? (
          <ul className="flex flex-col gap-0.5 text-[15px]">
            {c.groupe.map((g) => (
              <li key={g.nom} className="flex flex-wrap justify-between gap-x-3">
                <span>{g.nom}</span>
                <span className="text-muted">{g.total ?? "total affiché à partir de 3 couvreurs"}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-[13.5px] text-muted">{PHRASE_AUTRES_ANONYMES}</p>
      </div>
    </section>
  );
}

function LigneDeMaPart({ ligne: l, besoin, envoi, onChange, onMessage }: { ligne: LigneMaPart; besoin: BesoinV1 | null; envoi: string; onChange: () => void; onMessage: (m: string) => void }) {
  const router = useRouter();
  const [retirer, setRetirer] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function confirmerRetrait() {
    setPending(true);
    setErreur(null);
    try {
      await api(`/v1/ag/besoins/${l.id}/retrait`, { method: "POST", body: { motif: "annule" }, idempotencyKey: newActionKey() });
      onMessage("Retiré du groupé.");
      onChange();
    } catch (e) {
      setErreur(messageErreur(e));
      setPending(false);
    }
  }
  async function envoyerSeul() {
    if (l.projectId) return router.push(`/chantiers/${l.projectId}`);
    setPending(true);
    setErreur(null);
    try {
      const unite = l.unite.code === "piece" ? "pièces" : l.unite.pluriel;
      const liste = await api<{ projetId: string }>("/v1/quantitatifs", { method: "POST", body: { lignes: [{ libelle: besoin?.nom ?? l.nom, quantite: l.quantite, unite }] }, idempotencyKey: `seul-${l.id}` });
      router.push(`/chantiers/${liste.projetId}`);
    } catch (e) {
      setErreur(messageErreur(e));
      setPending(false);
    }
  }
  return (
    <li className="flex flex-col gap-2" data-testid="ligne-ma-part">
      <div className="flex items-start justify-between gap-2">
        <Link href={`/achats-groupes/besoins/${l.id}`} className="flex min-h-11 min-w-0 flex-col justify-center">
          <span className="text-[18px] leading-tight font-extrabold break-words">{l.nom}</span>
          <span className="text-[13.5px] text-muted">
            <span data-testid="chantier-de-la-part" className="font-bold text-ink">
              {l.chantier}
            </span>
            {/* Le code postal de la livraison, quand le nom du chantier ne le dit pas déjà. */}
            {(() => {
              const code = /(?:^|\D)(\d{5})(?!\d)/.exec(l.lieu)?.[1];
              return code && !l.chantier.includes(code) ? ` · livré au ${code}` : "";
            })()}
            {l.chantiers > 1 ? ` · ${l.chantiers} chantiers` : ""}
          </span>
        </Link>
        {l.retirable && !l.prix ? (
          <button type="button" onClick={() => setRetirer((v) => !v)} aria-label={`Retirer ${l.nom}`} aria-expanded={retirer} className="grid size-11 shrink-0 place-items-center rounded-full border border-line bg-surface">
            <Trash2 size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {retirer ? (
        <div role="group" aria-label={`Retirer ${l.nom} ?`} className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold">Retirer du groupé ?</span>
          <button type="button" disabled={pending} onClick={() => void confirmerRetrait()} className="pressable min-h-11 rounded-full bg-ink px-4 text-[15px] font-extrabold text-ground disabled:opacity-60">
            Oui, retirer
          </button>
          <button type="button" onClick={() => setRetirer(false)} className="pressable min-h-11 rounded-full border border-line px-4 text-[15px] font-semibold">
            Non
          </button>
        </div>
      ) : l.modifiable && besoin ? (
        <QuantiteEnLigne besoin={besoin} onChange={onChange} grand />
      ) : (
        <p className="text-[17px] font-extrabold tabular-nums">{l.lisible}</p>
      )}
      {l.prix ? (
        <Link href={`/achats-groupes/besoins/${l.id}`} className="pressable inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent">
          {l.commande ? "Revoir mes prix" : "Voir mes prix"} <ChevronRight size={18} aria-hidden="true" />
        </Link>
      ) : null}
      {l.manque && l.etape === "inscrit" ? (
        <p className="text-[14px] font-semibold" data-testid="manque-ligne">
          {l.famille} : {l.manque.charAt(0).toLowerCase()}
          {l.manque.slice(1)}.
        </p>
      ) : null}
      {l.reporte === "pas_assez" ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-surface p-3">
          <p className="text-[15px] leading-snug">{PHRASE_PAS_ASSEZ_CETTE_FOIS.replace("le prochain envoi", `l'envoi du ${envoi}`)}</p>
          <button type="button" disabled={pending} onClick={() => void envoyerSeul()} className="pressable min-h-12 rounded-full bg-accent px-4 text-[15px] font-extrabold text-on-accent disabled:opacity-60">
            Envoyer ma part à mes négoces
          </button>
        </div>
      ) : null}
      {/* AVANT L'ENVOI, QUI SERA CONSULTÉ (Greg, 27 décembre 2026) : la liste de SES négoces consultés pour cette part, un par
          ligne, et « Changer ». RÈGLE CHANGÉE : avant, une phrase grise « Tes négoces consultés aussi : … ». */}
      {l.etape === "inscrit" ? (
        <div data-testid="negoces-consultes" className="flex flex-col gap-1 rounded-2xl border border-line p-3">
          <div className="flex items-start justify-between gap-3">
            <p className="pt-2.5 text-[14.5px] leading-snug font-bold">{l.negoces.length ? `Tes négoces consultés le ${envoi}` : "Aucun de tes négoces ne sera consulté"}</p>
            <Link href={`/achats-groupes/besoins/${l.id}#negoces`} className="inline-flex min-h-11 shrink-0 items-center text-[14.5px] font-bold underline underline-offset-4">
              {l.negoces.length ? "Changer" : "En ajouter"}
            </Link>
          </div>
          {l.negoces.length ? (
            <ul className="flex flex-col gap-0.5 text-[15px]">
              {l.negoces.map((n) => (
                <li key={n} className="flex items-center gap-2">
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
                  <span className="min-w-0 break-words">{n}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[13.5px] text-muted">Avec les négoces des autres couvreurs du groupe. Personne ne voit tes négoces.</p>
        </div>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
    </li>
  );
}
