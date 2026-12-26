"use client";

import { MINIMUM_ARTISANS_PLANCHER } from "@baticlair/domain";
import { Check, FileText } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";
import { BarreEnregistrer } from "@/components/admin-menu";
import { Button, Card, INPUT, Skeleton } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { TRADES } from "@/lib/trades";
import { useResource } from "@/lib/use-resource";

/* ---------------------------------------------------------------------------------------------- les types */

interface Reference { id: string; libelle: string; type: string; attributs: Record<string, string>; uniteComparaison: string; actif: boolean }
interface Apercu { nom: string; prochaineCloture: string; rythme: string; minimum: number; references: { id: string; libelle: string; unite: string }[] }
interface Famille { id: string; metier: string; nom: string; departements: string[]; rythmeJours: number; minimumArtisans: number; actif: boolean; misEnAvant?: boolean; prochaineCloture: string | null; references: Reference[]; apercu: Apercu }
interface Produit { type: string; libelle: string; unite: string; caracteristiques: { attribut: string; libelle: string; options: { valeur: string; libelle: string }[] }[]; comparaisons: { code: string; libelle: string }[] }
interface Reglages { acces: "gratuit" | "pro"; delaiNegocesJoursOuvres: number; maxNegoces: number; seuilInhabituelM2?: number; pauseFetes?: { active: boolean; du: string; au: string } }
interface Catalogue { familles: Famille[]; produits: Produit[]; unites: { code: string; libelle: string }[]; rythmes: readonly { jours: number; libelle: string }[]; reglages: Reglages }
interface SessionLigne { id: string; numero: number; famille: string; departement: string; clotureLe: string; statut: string; libelle: string; artisans: number; minimum: number; negoces: number; offres: number; reponsesAvant: string | null }
interface Analyse { complete: boolean; fiable: boolean; manques: string[]; alertes: string[]; coutGlobalHt: number | null; detailHt: number | null }
interface SessionDetail {
  id: string; numero: number; famille: string; departement: string; statut: string; libelle: string; clotureLe: string; reponsesAvant: string | null; relanceFaiteLe: string | null; minimum: number;
  groupements: { id: string; reference: string; artisans: number; quantite: number | null; unite: string | null }[];
  participants?: { besoinId: string; companyId: string; entreprise: string; telephone: string | null; siret: string | null; bloque: boolean; article: string; quantite: number; unite: string; lieu: string; inhabituelle: boolean }[];
  livraisons: { livraisons: number; retraits: number; communes: string[] };
  consultations: { id: string; nom: string; email: string; invitePar: number; envoyeLe: string | null; relanceLe: string | null; refuseLe: string | null; offreId: string | null }[];
  offres: { id: string; negoce: string; email: string; siret: string; deposeLe: string; validiteJusquau: string; totalHt: number | null; applicableIndividuellement: boolean; ecartee: string | null; analyse: Analyse; rang: number | null }[];
  proposee: string | null; doublons: string[][]; transmisLe: string | null; gagnanteId: string | null;
}

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }) : "—");
const euros = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € HT`);
const nomMetier = (id: string) => TRADES.find((t) => t.id === id)?.label ?? id;
const ONGLET = (actif: boolean) => `pressable flex min-h-12 items-center justify-center gap-1.5 rounded-full border-2 px-4 text-[15px] font-bold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-accent ${actif ? "border-ink bg-ink text-ground" : "border-ink/40 bg-surface text-ink"}`;

/**
 * ADMIN › ACHATS GROUPÉS (Greg, 29 novembre 2026 : « le catalogue ne doit jamais être écrit en dur dans le code ») : le
 * catalogue par métier et par département (familles, références, rythme, minimum, pause), l'aperçu de ce que voit
 * l'artisan, les sessions (négoces consultés, offres comparées par le code, validation et transmission) et les réglages.
 * Une modification ne touche jamais une session en cours : elle vaut pour la suivante.
 */
const ONGLETS = [
  ["catalogue", "Catalogue"],
  ["sessions", "Sessions"],
  ["reglages", "Réglages"],
] as const;
type Onglet = (typeof ONGLETS)[number][0];

/**
 * L'ONGLET ET LA SESSION OUVERTE VIVENT DANS L'ADRESSE (recette de nuit, 25 décembre 2026, défaut 6) : `?onglet=sessions
 * &session=<id>`. Avant : dans la mémoire de l'écran, donc perdus au rafraîchissement, impossibles à ouvrir dans un nouvel
 * onglet ou à donner en lien. Un onglet est une étape de l'historique (« précédent » y revient) ; une session qu'on déplie
 * remplace l'adresse sans l'empiler.
 */
function useAdresse() {
  const params = useSearchParams();
  const router = useRouter();
  const chemin = usePathname();
  const ecrire = useCallback(
    (changes: Record<string, string | null>, empiler = false) => {
      const p = new URLSearchParams(params.toString());
      for (const [cle, valeur] of Object.entries(changes)) {
        if (valeur) p.set(cle, valeur);
        else p.delete(cle);
      }
      const suite = p.toString();
      const adresse = suite ? `${chemin}?${suite}` : chemin;
      if (empiler) router.push(adresse, { scroll: false });
      else router.replace(adresse, { scroll: false });
    },
    [params, router, chemin],
  );
  return { params, ecrire };
}

export function AdminSessionsGroupees() {
  const { params, ecrire } = useAdresse();
  const demande = params.get("onglet");
  const onglet: Onglet = ONGLETS.some(([id]) => id === demande) ? (demande as Onglet) : "catalogue";
  const choisir = (id: Onglet) => {
    if (id !== onglet) ecrire({ onglet: id === "catalogue" ? null : id, session: null }, true);
  };
  /** Les flèches du clavier passent d'un onglet à l'autre (et Début / Fin), comme le veut une liste d'onglets. */
  const auClavier = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = ONGLETS.findIndex(([id]) => id === onglet);
    const vers = e.key === "ArrowRight" ? (i + 1) % ONGLETS.length : e.key === "ArrowLeft" ? (i - 1 + ONGLETS.length) % ONGLETS.length : e.key === "Home" ? 0 : e.key === "End" ? ONGLETS.length - 1 : -1;
    if (vers < 0) return;
    e.preventDefault();
    const id = ONGLETS[vers]![0];
    choisir(id);
    e.currentTarget.querySelector<HTMLElement>(`#onglet-${id}`)?.focus();
  };
  const { data, error, reload } = useResource(useCallback((s: AbortSignal) => api<Catalogue>("/v1/admin/ag/sessions/catalogue", { signal: s }), []));
  if (error) return <p role="alert" className="text-[16px] font-semibold text-danger">{messageErreur(error)}</p>;
  if (!data) return <Skeleton card="h-40" label="Chargement…" />;
  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="Achats groupés" aria-orientation="horizontal" className="flex flex-wrap gap-2" onKeyDown={auClavier}>
        {ONGLETS.map(([id, libelle]) => (
          <button key={id} id={`onglet-${id}`} type="button" role="tab" aria-selected={onglet === id} aria-controls={`panneau-${id}`} tabIndex={onglet === id ? 0 : -1} className={ONGLET(onglet === id)} onClick={() => choisir(id)}>
            {onglet === id ? <Check size={16} aria-hidden="true" /> : null}
            {libelle}
          </button>
        ))}
      </div>
      {onglet === "catalogue" ? <OngletCatalogue data={data} reload={reload} /> : onglet === "sessions" ? <OngletSessions /> : <OngletReglages reglages={data.reglages} reload={reload} />}
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- catalogue */

function OngletCatalogue({ data, reload }: { data: Catalogue; reload: () => void }) {
  const metiers = [...new Set([...data.familles.map((f) => f.metier), "roofing"])];
  const [metier, setMetier] = useState(metiers[0] ?? "roofing");
  const familles = data.familles.filter((f) => f.metier === metier);
  return (
    <div role="tabpanel" id="panneau-catalogue" aria-label="Catalogue" className="flex flex-col gap-4">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-[17px] font-extrabold">Matériaux visibles par les artisans</h2>
          <p className="mt-1 text-[15px] text-muted">Publie une famille pour rendre ses références disponibles dans les départements choisis.</p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="text-[17px] font-extrabold">Du premier besoin à l’offre</h2>
          <p className="mt-1 text-[15px] text-muted">Ouvre un regroupement depuis une famille publiée ou laisse le premier besoin confirmé l’ouvrir. Retrouve son suivi dans Sessions.</p>
        </div>
      </div>
      <Link href="/admin/articles" className="flex min-h-11 items-center self-start text-[15px] font-semibold underline underline-offset-4">
        Quel article ajouter ? Voir les articles les plus fréquents
      </Link>
      <label className="flex flex-col gap-1 text-[15px] font-semibold lg:max-w-sm">
        Métier
        <select className={INPUT} value={metier} onChange={(e) => setMetier(e.target.value)}>
          {[...new Set([...metiers, ...TRADES.map((t) => t.id)])].map((m) => (
            <option key={m} value={m}>
              {nomMetier(m)}
            </option>
          ))}
        </select>
      </label>
      <NouvelleFamille metier={metier} rythmes={data.rythmes} reload={reload} />
      {familles.length === 0 ? <p className="text-[15px] text-muted">Aucune famille pour ce métier.</p> : null}
      <ul className="flex flex-col gap-4">
        {familles.map((f) => (
          <li key={f.id}>
            <CarteFamille f={f} data={data} reload={reload} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function CarteFamille({ f, data, reload }: { f: Famille; data: Catalogue; reload: () => void }) {
  const [nom, setNom] = useState(f.nom);
  const [departements, setDepartements] = useState(f.departements.join(", "));
  const [rythme, setRythme] = useState(f.rythmeJours);
  const [minimum, setMinimum] = useState(String(f.minimumArtisans));
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, setPending] = useState(false);
  const codes = [...new Set(departements.toUpperCase().split(/[,\s]+/).filter(Boolean))];
  const parametres = { nom: nom.trim(), departements: codes, rythmeJours: rythme, minimumArtisans: Number(minimum) };
  const champsValides = nom.trim().length >= 2 && codes.length > 0 && codes.length <= 30 && Number.isInteger(parametres.minimumArtisans) && parametres.minimumArtisans >= MINIMUM_ARTISANS_PLANCHER && parametres.minimumArtisans <= 50;
  const referencesActives = f.references.filter((reference) => reference.actif).length;
  const change = parametres.nom !== f.nom || codes.join(",") !== f.departements.join(",") || rythme !== f.rythmeJours || parametres.minimumArtisans !== f.minimumArtisans;
  const [msgEnregistre, setMsgEnregistre] = useState<{ ok: boolean; texte: string } | null>(null);

  async function patch(body: Record<string, unknown>, ok: string, enregistrement = false) {
    setPending(true);
    setMsg(null);
    setMsgEnregistre(null);
    const dire = enregistrement ? setMsgEnregistre : setMsg;
    try {
      await api(`/v1/admin/ag/sessions/familles/${f.id}`, { method: "PATCH", body });
      dire({ ok: true, texte: ok });
      reload();
    } catch (e) {
      dire({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }
  return (
    <Card className="flex flex-col gap-4 p-5" aria-label={`Famille ${f.nom}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-[22px] font-extrabold">{f.nom}</h2>
        <span className={`rounded-full px-3 py-1 text-[14px] font-bold ${f.actif ? "bg-ok-bg text-ok" : "bg-ground text-muted"}`}>{f.actif ? `Active · prochaine clôture le ${date(f.prochaineCloture)}` : "Brouillon ou en pause"}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Nom de la famille
          <input className={INPUT} value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Départements
          <input className={INPUT} value={departements} onChange={(e) => setDepartements(e.target.value)} placeholder="22, 29" />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Rythme
          <select className={INPUT} value={rythme} onChange={(e) => setRythme(Number(e.target.value))}>
            {data.rythmes.map((r) => (
              <option key={r.jours} value={r.jours}>
                {r.libelle}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Minimum d&apos;artisans par session (3 au moins)
          <input className={INPUT} inputMode="numeric" value={minimum} onChange={(e) => setMinimum(e.target.value.replace(/\D/g, ""))} />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {f.actif ? (
          <Button variant="secondary" pending={pending} onClick={() => window.confirm(`Mettre « ${f.nom} » en pause ? La session en cours va jusqu'au bout ; aucune nouvelle ne s'ouvre.`) && patch({ actif: false }, "Famille en pause.")}>
            Mettre en pause
          </Button>
        ) : (
          <Button pending={pending} disabled={!champsValides || !referencesActives} onClick={() => window.confirm(`Publier « ${nom.trim()} » dans les départements ${codes.join(", ")} ? Rythme : ${rythme} jours. Minimum : ${minimum} artisans.`) && patch({ ...parametres, actif: true }, "Famille active.")}>
            Publier la famille
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
        <div>
          <p className="text-[15px] font-bold">Mise en avant</p>
          <p className="text-[14px] text-muted">Une fois publiée, la famille apparaît en tête des matériaux disponibles.</p>
        </div>
        <Button variant="secondary" pending={pending} onClick={() => patch({ misEnAvant: !f.misEnAvant }, f.misEnAvant ? "Mise en avant retirée." : "Mise en avant enregistrée.")}>
          {f.misEnAvant ? "Retirer la mise en avant" : "Mettre en avant"}
        </Button>
      </div>
      {!f.actif && !referencesActives ? <p className="text-[14px] text-muted">Ajoute au moins une référence active pour publier cette famille.</p> : null}
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>
          {msg.texte}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <h3 className="text-[17px] font-extrabold">Références</h3>
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
          {f.references.map((r) => (
            <LigneReference key={r.id} r={r} reload={reload} />
          ))}
          {f.references.length === 0 ? <li className="p-3 text-[15px] text-muted">Aucune référence : ajoute-en une avant d&apos;activer la famille.</li> : null}
        </ul>
        <NouvelleReference familleId={f.id} produits={data.produits} reload={reload} />
      </div>
      {f.actif && referencesActives > 0 ? <OuvrirRegroupement key={f.departements.join(",")} famille={f} /> : null}
      <ApercuArtisan apercu={f.apercu} actif={f.actif} />
      <BarreEnregistrer change={change} pending={pending} invalide={!champsValides} message={msgEnregistre} onClick={() => void patch(parametres, f.actif ? "Enregistré. Effet à la prochaine session." : "Enregistré (brouillon).", true)}>
        Enregistrer
      </BarreEnregistrer>
    </Card>
  );
}

function OuvrirRegroupement({ famille }: { famille: Famille }) {
  const references = famille.references.filter((r) => r.actif);
  const [referenceId, setReferenceId] = useState("");
  const [departement, setDepartement] = useState(famille.departements[0] ?? "");
  const [pending, setPending] = useState(false);
  const [resultat, setResultat] = useState<{ ok: boolean; texte: string } | null>(null);
  const reference = references.find((r) => r.id === referenceId);
  async function ouvrir() {
    if (!reference || !window.confirm(`Ouvrir « ${reference.libelle} » dans le département ${departement} ? Les artisans pourront y participer.`)) return;
    setPending(true);
    setResultat(null);
    try {
      const achat = await api<{ clotureLe: string }>("/v1/admin/ag/sessions/regroupements", { method: "POST", body: { referenceId, departement } });
      setResultat({ ok: true, texte: `Regroupement visible côté artisan. Clôture le ${date(achat.clotureLe)}. Retrouve-le dans Sessions.` });
    } catch (e) {
      setResultat({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }

  return (
    <details className="rounded-2xl border border-line p-4">
      <summary className="cursor-pointer text-[16px] font-bold">Ouvrir un regroupement</summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-[14px] text-muted">Le calendrier de la famille fixe la clôture. L’ouverture n’inscrit aucun artisan.</p>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Référence à ouvrir
          <select className={INPUT} value={referenceId} onChange={(e) => setReferenceId(e.target.value)}>
            <option value="">Choisir une référence</option>
            {references.map((r) => <option key={r.id} value={r.id}>{r.libelle}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Département d’ouverture
          <select className={INPUT} value={departement} onChange={(e) => setDepartement(e.target.value)}>
            {famille.departements.map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
        <Button className="self-start" pending={pending} disabled={!reference || !departement} onClick={ouvrir}>Publier le regroupement</Button>
        {resultat ? <p role={resultat.ok ? "status" : "alert"} className={resultat.ok ? "text-ok" : "text-danger"}>{resultat.texte}</p> : null}
      </div>
    </details>
  );
}

function LigneReference({ r, reload }: { r: Reference; reload: () => void }) {
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  async function basculer() {
    if (!window.confirm(r.actif ? `Retirer « ${r.libelle} » ? La session en cours va jusqu'au bout ; elle ne sera plus proposée ensuite.` : `Remettre « ${r.libelle} » ?`)) return;
    setPending(true);
    setErreur(null);
    try {
      await api(`/v1/admin/ag/sessions/references/${r.id}`, { method: "PATCH", body: { actif: !r.actif } });
      reload();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 p-3">
      <span className={`text-[16px] font-semibold ${r.actif ? "" : "text-muted line-through"}`}>
        {r.libelle} <span className="font-normal text-muted">· {r.uniteComparaison === "mille" ? "au mille" : r.uniteComparaison === "m" ? "au mètre" : r.uniteComparaison === "m2" ? "au m²" : "à la pièce"}</span>
      </span>
      <Button variant="secondary" pending={pending} onClick={basculer} aria-label={`${r.actif ? "Mettre en pause" : "Réactiver"} ${r.libelle}`}>
        {r.actif ? "Mettre en pause" : "Réactiver"}
      </Button>
      {erreur ? <p role="alert" className="w-full text-[14px] font-semibold text-danger">{erreur}</p> : null}
    </li>
  );
}

function NouvelleReference({ familleId, produits, reload }: { familleId: string; produits: Produit[]; reload: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [type, setType] = useState(produits[0]?.type ?? "");
  const [attributs, setAttributs] = useState<Record<string, string>>({});
  const [unite, setUnite] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const p = produits.find((x) => x.type === type);
  const uniteChoisie = unite || p?.comparaisons[0]?.code || "";
  const nom = p ? [p.libelle, ...p.caracteristiques.filter((c) => attributs[c.attribut]).map((c) => c.options.find((o) => o.valeur === attributs[c.attribut])?.libelle ?? "")].join(" · ") : "";
  async function ajouter() {
    setMsg(null);
    try {
      await api(`/v1/admin/ag/sessions/familles/${familleId}/references`, { method: "POST", body: { type, attributs, uniteComparaison: uniteChoisie } });
      setAttributs({});
      setOuvert(false);
      reload();
    } catch (e) {
      setMsg(messageErreur(e));
    }
  }
  if (!ouvert)
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOuvert(true)}>
        Ajouter une référence
      </Button>
    );
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
      <p className="text-[15px] text-muted">Une référence est un produit que Mobiiz connaît déjà. Fixe seulement ce qui la définit ; « Toutes » laisse le choix à l&apos;artisan (l&apos;épaisseur d&apos;une ardoise, par exemple).</p>
      <label className="flex flex-col gap-1 text-[15px] font-semibold">
        Produit
        <select className={INPUT} value={type} onChange={(e) => { setType(e.target.value); setAttributs({}); setUnite(""); }}>
          {produits.map((x) => (
            <option key={x.type} value={x.type}>
              {x.libelle}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 lg:grid-cols-3">
        {p?.caracteristiques.map((c) => (
          <label key={c.attribut} className="flex flex-col gap-1 text-[15px] font-semibold">
            {c.libelle}
            <select className={INPUT} value={attributs[c.attribut] ?? ""} onChange={(e) => setAttributs((a) => { const n = { ...a }; if (e.target.value) n[c.attribut] = e.target.value; else delete n[c.attribut]; return n; })}>
              <option value="">Toutes</option>
              {c.options.map((o) => (
                <option key={o.valeur} value={o.valeur}>
                  {o.libelle}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Unité de comparaison
          <select className={INPUT} value={uniteChoisie} onChange={(e) => setUnite(e.target.value)}>
            {p?.comparaisons.map((u) => (
              <option key={u.code} value={u.code}>
                {u.libelle}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-[15px]">
        Nom vu par l&apos;artisan : <strong>{nom}</strong>
      </p>
      {msg ? <p role="alert" className="text-[15px] font-semibold text-danger">{msg}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={ajouter}>Ajouter</Button>
        <Button variant="secondary" onClick={() => setOuvert(false)}>
          Annuler
        </Button>
      </div>
    </div>
  );
}

/** Ce que voit l'artisan de cette famille dans « Groupés » (les références actives, la prochaine clôture). */
function ApercuArtisan({ apercu, actif }: { apercu: Apercu; actif: boolean }) {
  return (
    <details className="rounded-2xl border border-line p-4">
      <summary className="cursor-pointer text-[16px] font-bold">Aperçu : ce que voit l&apos;artisan</summary>
      <div className="mt-3 flex flex-col gap-2 rounded-[20px] bg-ground p-4">
        {!actif ? <p className="text-[14px] font-semibold text-muted">Famille en pause : l&apos;artisan ne la voit pas encore.</p> : null}
        <p className="font-display text-[19px] font-extrabold">{apercu.nom}</p>
        <p className="text-[15px] text-muted">
          {apercu.rythme} · prochaine clôture le {date(apercu.prochaineCloture)} · à partir de {apercu.minimum} artisans
        </p>
        <ul className="flex flex-col gap-1">
          {apercu.references.map((r) => (
            <li key={r.id} className="text-[15px]">
              {r.libelle}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

function NouvelleFamille({ metier, rythmes, reload }: { metier: string; rythmes: Catalogue["rythmes"]; reload: () => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [departements, setDepartements] = useState("22");
  const [rythme, setRythme] = useState(15);
  const [minimum, setMinimum] = useState(String(MINIMUM_ARTISANS_PLANCHER));
  const [msg, setMsg] = useState<string | null>(null);
  async function creer() {
    setMsg(null);
    try {
      await api("/v1/admin/ag/sessions/familles", { method: "POST", body: { metier, nom, departements: departements.split(/[,\s]+/).filter(Boolean), rythmeJours: rythme, minimumArtisans: Math.max(MINIMUM_ARTISANS_PLANCHER, Number(minimum) || 0) } });
      setOuvert(false);
      setNom("");
      reload();
    } catch (e) {
      setMsg(messageErreur(e));
    }
  }
  if (!ouvert)
    return (
      <Button variant="secondary" className="self-start" onClick={() => setOuvert(true)}>
        Nouvelle famille pour {nomMetier(metier)}
      </Button>
    );
  return (
    <Card className="flex flex-col gap-3 p-5">
      <h2 className="text-[18px] font-extrabold">Nouvelle famille</h2>
      <div className="grid gap-3 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Nom
          <input className={INPUT} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Plaques de plâtre" />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Départements
          <input className={INPUT} value={departements} onChange={(e) => setDepartements(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Rythme
          <select className={INPUT} value={rythme} onChange={(e) => setRythme(Number(e.target.value))}>
            {rythmes.map((r) => (
              <option key={r.jours} value={r.jours}>
                {r.libelle}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[15px] font-semibold">
          Minimum d&apos;artisans (3 au moins)
          <input className={INPUT} inputMode="numeric" value={minimum} onChange={(e) => setMinimum(e.target.value.replace(/\D/g, ""))} />
        </label>
      </div>
      <p className="text-[15px] text-muted">Elle naît en pause : ajoute ses références, regarde l&apos;aperçu, puis active-la.</p>
      {msg ? <p role="alert" className="text-[15px] font-semibold text-danger">{msg}</p> : null}
      <div className="flex gap-2">
        <Button onClick={creer} disabled={nom.trim().length < 2}>
          Créer la famille
        </Button>
        <Button variant="secondary" onClick={() => setOuvert(false)}>
          Annuler
        </Button>
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------------------------------------------- sessions */

function OngletSessions() {
  const { data, error, reload } = useResource(useCallback((s: AbortSignal) => api<{ sessions: SessionLigne[]; statistiques: { sessions: number; transmises: number; offres: number; besoinsAvecOffre: number; commandesDeclarees: number } }>("/v1/admin/ag/sessions", { signal: s }), []));
  const { params, ecrire } = useAdresse();
  const ouverte = params.get("session");
  const setOuverte = (id: string | null) => ecrire({ session: id });
  if (error) return <p role="alert" className="text-[16px] font-semibold text-danger">{messageErreur(error)}</p>;
  if (!data) return <Skeleton card="h-40" label="Chargement…" />;
  const st = data.statistiques;
  const aExaminer = data.sessions.filter((s) => s.statut === "analyse");
  const sessions = [...aExaminer, ...data.sessions.filter((s) => s.statut !== "analyse")];
  return (
    <div role="tabpanel" id="panneau-sessions" aria-label="Sessions" className="flex flex-col gap-4">
      <p className="text-[15px] text-muted">
        {st.sessions} session{st.sessions > 1 ? "s" : ""} close{st.sessions > 1 ? "s" : ""} · {st.transmises} transmise{st.transmises > 1 ? "s" : ""} · {st.offres} offre{st.offres > 1 ? "s" : ""} de négoces · {st.besoinsAvecOffre} offre{st.besoinsAvecOffre > 1 ? "s" : ""} reçue{st.besoinsAvecOffre > 1 ? "s" : ""} par les artisans · {st.commandesDeclarees} « J&apos;ai commandé »
      </p>
      <EnvoyerLesAlertes />
      {aExaminer.length ? <p className="rounded-xl border border-line bg-surface p-3 text-[15px] font-bold">{aExaminer.length} session{aExaminer.length > 1 ? "s" : ""} avec une offre à examiner</p> : null}
      {data.sessions.length === 0 ? <p className="text-[15px] text-muted">Aucune session pour l&apos;instant : la première s&apos;ouvre au premier besoin d&apos;une famille active.</p> : null}
      <ul className="flex flex-col gap-3">
        {sessions.map((s) => (
          <li key={s.id}>
            <Card className="flex flex-col gap-2 p-4">
              <button type="button" className="pressable flex flex-wrap items-center justify-between gap-2 text-left" aria-expanded={ouverte === s.id} onClick={() => setOuverte(ouverte === s.id ? null : s.id)}>
                <span className="text-[17px] font-extrabold">
                  Session {s.numero} · {s.famille} · {s.departement}
                </span>
                <span className="text-[15px] font-semibold text-muted">
                  {s.libelle} · clôture le {date(s.clotureLe)} · {s.artisans}/{s.minimum} artisans · {s.negoces} négoce{s.negoces > 1 ? "s" : ""} · {s.offres} offre{s.offres > 1 ? "s" : ""}
                </span>
              </button>
              {ouverte === s.id ? <DetailSession id={s.id} onChange={reload} /> : null}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * LES ALERTES DU GROUPÉ (Greg, 9 décembre 2026) : sur le site de test, les tâches planifiées ne tournent pas. Ce bouton fait
 * la tâche du matin : annonces d'ouverture, rappels 48 h, distribution de ce qui attend, e-mail « Ton groupé du jour ».
 * Refusé en production (comme « Clôturer la session maintenant »).
 */
function EnvoyerLesAlertes() {
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  async function envoyer() {
    if (!window.confirm("Envoyer les alertes du groupé maintenant (essai) ? Les heures calmes restent respectées.")) return;
    setPending(true);
    setMsg(null);
    try {
      const r = await api<{ ouvertures: number; rappels: number; parties: number; emails: number }>("/v1/admin/ag/sessions/alertes/maintenant", { method: "POST" });
      setMsg({ ok: true, texte: `${r.parties} alerte${r.parties > 1 ? "s" : ""} envoyée${r.parties > 1 ? "s" : ""} · ${r.emails} e-mail${r.emails > 1 ? "s" : ""} « Ton groupé du jour »` });
    } catch (e) {
      setMsg({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Button variant="secondary" pending={pending} className="self-start" onClick={() => void envoyer()}>
        Envoyer les alertes du groupé maintenant (essai)
      </Button>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${msg.ok ? "text-ok" : "text-danger"}`}>
          {msg.texte}
        </p>
      ) : null}
    </div>
  );
}

function DetailSession({ id, onChange }: { id: string; onChange: () => void }) {
  const { data, error, reload } = useResource(useCallback((s: AbortSignal) => api<SessionDetail>(`/v1/admin/ag/sessions/${id}`, { signal: s }), [id]));
  const [choix, setChoix] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function faire(chemin: string, body: unknown = {}) {
    setPending(true);
    setMsg(null);
    try {
      await api(`/v1/admin/ag/sessions/${chemin}`, { method: "POST", body });
      reload();
      onChange();
    } catch (e) {
      setMsg(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  if (error) return <p role="alert" className="text-[15px] font-semibold text-danger">{messageErreur(error)}</p>;
  if (!data) return <Skeleton card="h-24" label="Chargement…" />;
  const retenue = choix ?? data.proposee;
  const completes = data.offres.filter((o) => o.analyse.complete && !o.ecartee);
  const nomRetenu = data.offres.find((o) => o.id === retenue)?.negoce;
  return (
    <div className="flex flex-col gap-4 border-t border-line pt-3">
      <div className="flex flex-col gap-1">
        <h3 className="text-[16px] font-extrabold">Groupements</h3>
        <ul className="flex flex-col gap-0.5 text-[15px]">
          {data.groupements.map((g) => (
            <li key={g.id}>
              {g.reference} : {g.quantite ?? "—"} {g.unite ? `(${g.unite})` : ""} · {g.artisans} artisan{g.artisans > 1 ? "s" : ""}
            </li>
          ))}
        </ul>
        <p className="text-[15px] text-muted">
          {data.livraisons.livraisons} livraison{data.livraisons.livraisons > 1 ? "s" : ""}, {data.livraisons.retraits} retrait{data.livraisons.retraits > 1 ? "s" : ""}
          {data.livraisons.communes.length ? ` · ${data.livraisons.communes.join(", ")}` : ""}
        </p>
      </div>
      {data.participants?.length ? <Participants participants={data.participants} ouverte={data.statut === "ouverte"} faire={faire} pending={pending} /> : null}
      {data.statut === "ouverte" ? (
        <Button variant="secondary" pending={pending} className="self-start" onClick={() => window.confirm("Clôturer cette session maintenant (essai) ? Les négoces seront consultés si le minimum est atteint.") && faire(`${id}/cloture`)}>
          Clôturer la session maintenant (essai)
        </Button>
      ) : null}
      {data.consultations.length ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-[16px] font-extrabold">Négoces consultés {data.reponsesAvant ? `· réponse avant le ${date(data.reponsesAvant)}` : ""}</h3>
          <ul className="flex flex-col gap-0.5 text-[15px]">
            {data.consultations.map((c) => (
              <li key={c.id}>
                {c.nom} ({c.email}){c.invitePar ? ` · invité par ${c.invitePar} artisan${c.invitePar > 1 ? "s" : ""}` : " · annuaire"} · {c.refuseLe ? "ne chiffre pas" : c.offreId ? "a répondu" : c.relanceLe ? "relancé" : c.envoyeLe ? "envoyé" : "en attente d'envoi"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {data.statut === "consultation" ? (
        <div className="flex flex-wrap gap-2">
          {/* Site de test : les tâches planifiées n'y tournent pas ; ces gestes les remplacent (refusés en production). */}
          <Button variant="secondary" pending={pending} disabled={!!data.relanceFaiteLe} onClick={() => window.confirm("Relancer maintenant les négoces qui n'ont pas encore répondu (essai) ? Une seule relance par session.") && faire(`${id}/relance`)}>
            {data.relanceFaiteLe ? `Négoces relancés le ${date(data.relanceFaiteLe)}` : "Relancer les négoces maintenant (essai)"}
          </Button>
          <Button variant="secondary" pending={pending} onClick={() => window.confirm("Finir maintenant le délai de réponse des négoces (essai) ? Ceux qui n'ont pas répondu ne pourront plus chiffrer cette session.") && faire(`${id}/fin-du-delai`)}>
            Fin du délai maintenant (essai)
          </Button>
        </div>
      ) : null}
      {data.doublons.length ? (
        <p role="alert" className="rounded-2xl bg-warn-bg p-3 text-[15px] font-semibold">
          Deux réponses du même établissement (même SIREN) : garde-en une et écarte l&apos;autre.
        </p>
      ) : null}
      {data.offres.length ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-[16px] font-extrabold">Offres reçues, comparées par le code</legend>
          {data.offres.map((o) => (
            <label key={o.id} className={`flex flex-col gap-1 rounded-2xl border p-3 ${retenue === o.id ? "border-ink" : "border-line"}`}>
              <span className="flex flex-wrap items-center gap-2 text-[16px] font-bold">
                {["consultation", "analyse"].includes(data.statut) && o.analyse.complete && !o.ecartee ? <input type="radio" name={`retenue-${id}`} checked={retenue === o.id} onChange={() => setChoix(o.id)} aria-label={`Retenir ${o.negoce}`} /> : null}
                {o.rang ? `${o.rang}. ` : ""}
                {o.negoce} · {o.analyse.coutGlobalHt !== null ? `coût global ${euros(o.analyse.coutGlobalHt)}` : "incomplète"}
                {data.gagnanteId === o.id ? " · retenue" : ""}
              </span>
              <span className="text-[14px] text-muted">
                SIRET {o.siret} · valable jusqu&apos;au {date(o.validiteJusquau)} · total dit {euros(o.totalHt)}
                {o.applicableIndividuellement ? " · tarif valable aussi seul" : ""}
              </span>
              {o.analyse.manques.length ? <span className="text-[14px] font-semibold text-danger">Manque : {o.analyse.manques.join(", ")}</span> : null}
              {o.analyse.alertes.length ? <span className="text-[14px] font-semibold text-warn">À vérifier : {o.analyse.alertes.join(" ")}</span> : null}
              {o.ecartee ? <span className="text-[14px] font-semibold text-muted">Écartée : {o.ecartee}</span> : null}
              <span className="flex flex-wrap gap-3">
                <a href={`/v1/admin/ag/sessions/offres/${o.id}/pdf`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold underline underline-offset-4">
                  <FileText size={16} aria-hidden="true" /> Devis PDF
                </a>
                {["consultation", "analyse"].includes(data.statut) ? (
                  <button type="button" className="min-h-11 text-[15px] font-semibold underline underline-offset-4" onClick={() => faire(`offres/${o.id}/ecart`, o.ecartee ? { ecartee: false } : { raison: "Écartée par Mobiiz (doublon ou incohérence)" })}>
                    {o.ecartee ? "Reprendre" : "Écarter"}
                  </button>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {["consultation", "analyse"].includes(data.statut) && data.consultations.length ? (
        <div className="flex flex-wrap gap-2">
          {completes.length && retenue ? (
            <Button pending={pending} onClick={() => window.confirm(`Retenir ${nomRetenu} et transmettre son offre à chaque artisan ?`) && faire(`${id}/validation`, { offreId: retenue })}>
              Valider et transmettre : {nomRetenu}
            </Button>
          ) : null}
          <Button variant="secondary" pending={pending} onClick={() => window.confirm("Aucune offre retenue : prévenir les artisans (« Aucune offre complète cette fois ») ?") && faire(`${id}/validation`, { offreId: null })}>
            Aucune offre complète : prévenir les artisans
          </Button>
        </div>
      ) : null}
      {data.transmisLe ? <p className="text-[15px] font-semibold text-ok">Transmise le {date(data.transmisLe)}.</p> : null}
      {msg ? <p role="alert" className="text-[15px] font-semibold text-danger">{msg}</p> : null}
    </div>
  );
}

/* ---------------------------------------------------------------------------------------------- réglages */

function OngletReglages({ reglages, reload }: { reglages: Reglages; reload: () => void }) {
  const [r, setR] = useState(reglages);
  const [msg, setMsg] = useState<{ ok: boolean; texte: string } | null>(null);
  const [pending, setPending] = useState(false);
  const change = r.acces !== reglages.acces || r.delaiNegocesJoursOuvres !== reglages.delaiNegocesJoursOuvres || r.maxNegoces !== reglages.maxNegoces || r.seuilInhabituelM2 !== reglages.seuilInhabituelM2 || JSON.stringify(r.pauseFetes) !== JSON.stringify(reglages.pauseFetes);
  async function enregistrer() {
    setMsg(null);
    setPending(true);
    try {
      await api("/v1/admin/ag/sessions/reglages", { method: "PUT", body: r });
      setMsg({ ok: true, texte: "Enregistré." });
      reload();
    } catch (e) {
      setMsg({ ok: false, texte: messageErreur(e) });
    } finally {
      setPending(false);
    }
  }
  return (
    <div role="tabpanel" id="panneau-reglages" aria-label="Réglages" className="flex flex-col gap-4 lg:max-w-xl">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[16px] font-extrabold">Accès des artisans</legend>
        <label className="flex min-h-11 items-center gap-2 text-[16px]">
          <input type="radio" name="acces" checked={r.acces === "gratuit"} onChange={() => setR({ ...r, acces: "gratuit" })} /> Gratuit pour tous : participer et voir le négoce retenu
        </label>
        <label className="flex min-h-11 items-center gap-2 text-[16px]">
          <input type="radio" name="acces" checked={r.acces === "pro"} onChange={() => setR({ ...r, acces: "pro" })} /> Le nom et les coordonnées du négoce retenu réservés à Pro (le prix reste visible)
        </label>
      </fieldset>
      <label className="flex flex-col gap-1 text-[15px] font-semibold">
        Délai de réponse des négoces (jours ouvrés, relance automatique à mi-délai)
        <input className={INPUT} inputMode="numeric" value={r.delaiNegocesJoursOuvres} onChange={(e) => setR({ ...r, delaiNegocesJoursOuvres: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
      </label>
      <label className="flex flex-col gap-1 text-[15px] font-semibold">
        Négoces consultés au plus par session
        <input className={INPUT} inputMode="numeric" value={r.maxNegoces} onChange={(e) => setR({ ...r, maxNegoces: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
      </label>
      <label className="flex flex-col gap-1 text-[15px] font-semibold">
        Seuil d&apos;une quantité inhabituelle (m² de toiture, ou l&apos;équivalent par article ; jamais un refus : une case à cocher, et tu es prévenu)
        <input className={INPUT} inputMode="numeric" value={r.seuilInhabituelM2 ?? 3000} onChange={(e) => setR({ ...r, seuilInhabituelM2: Number(e.target.value.replace(/\D/g, "")) || 100 })} />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[16px] font-extrabold">Pause des fêtes</legend>
        <label className="flex min-h-11 items-center gap-2 text-[16px]">
          <input type="checkbox" checked={r.pauseFetes?.active ?? true} onChange={(e) => setR({ ...r, pauseFetes: { du: r.pauseFetes?.du ?? "12-24", au: r.pauseFetes?.au ?? "01-01", active: e.target.checked } })} />
          Aucune clôture pendant la pause : la session passe au premier jour ouvré après, puis le rythme reprend
        </label>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Du (MM-JJ)
            <input className={INPUT} value={r.pauseFetes?.du ?? "12-24"} onChange={(e) => setR({ ...r, pauseFetes: { active: r.pauseFetes?.active ?? true, au: r.pauseFetes?.au ?? "01-01", du: e.target.value.trim() } })} />
          </label>
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Au (MM-JJ, inclus)
            <input className={INPUT} value={r.pauseFetes?.au ?? "01-01"} onChange={(e) => setR({ ...r, pauseFetes: { active: r.pauseFetes?.active ?? true, du: r.pauseFetes?.du ?? "12-24", au: e.target.value.trim() } })} />
          </label>
        </div>
      </fieldset>
      <BarreEnregistrer change={change} pending={pending} message={msg} onClick={() => void (window.confirm("Enregistrer ces réglages ? Ils valent pour les prochaines clôtures.") && enregistrer())}>
        Enregistrer
      </BarreEnregistrer>
    </div>
  );
}

/**
 * LES PARTICIPANTS (Greg, 18 décembre 2026) : l'admin seul voit qui participe. « Retirer sa participation » (avant la
 * clôture : jamais envoyée aux négoces) et « Bloquer le compte », chacun avec son motif, inscrit au journal.
 */
function Participants({ participants, ouverte, faire, pending }: { participants: NonNullable<SessionDetail["participants"]>; ouverte: boolean; faire: (chemin: string, body?: unknown) => Promise<void>; pending: boolean }) {
  const nf = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);
  const motif = (question: string) => {
    const m = window.prompt(question)?.trim();
    return m && m.length >= 3 ? m : null;
  };
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-[16px] font-extrabold">Participants</h3>
      <ul className="flex flex-col gap-2">
        {participants.map((p) => (
          <li key={p.besoinId} className={`flex flex-col gap-1 rounded-xl border p-3 text-[15px] ${p.inhabituelle ? "border-warn bg-warn-bg" : "border-line"}`}>
            <span className="font-extrabold">
              {p.entreprise}
              {p.bloque ? <span className="ml-2 text-danger">· bloqué</span> : null}
            </span>
            <span className="text-muted">{[p.telephone, p.siret ? `SIRET ${p.siret}` : null, p.lieu].filter(Boolean).join(" · ")}</span>
            <span>
              {p.article} : <strong>{nf(p.quantite)}</strong> {p.unite}
              {p.inhabituelle ? <span className="font-semibold"> · quantité inhabituelle confirmée</span> : null}
            </span>
            <span className="flex flex-wrap gap-x-4">
              {ouverte ? (
                <button type="button" disabled={pending} className="min-h-11 font-semibold underline underline-offset-4" onClick={() => { const m = motif(`Retirer la participation de ${p.entreprise} ? Elle ne partira pas chez les négoces. Motif (inscrit au journal) :`); if (m) void faire(`besoins/${p.besoinId}/retrait`, { motif: m }); }}>
                  Retirer sa participation
                </button>
              ) : null}
              {!p.bloque ? (
                <button type="button" disabled={pending} className="min-h-11 font-semibold text-danger underline underline-offset-4" onClick={() => { const m = motif(`Bloquer le compte de ${p.entreprise} ? Il ne pourra plus se connecter et ses participations ouvertes sortent des groupés. Motif (inscrit au journal) :`); if (m) void faire(`entreprises/${p.companyId}/blocage`, { motif: m }); }}>
                  Bloquer le compte
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
