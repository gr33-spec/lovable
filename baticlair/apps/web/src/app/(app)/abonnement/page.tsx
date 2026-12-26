"use client";

import { BarreAnalyses } from "@/components/barre-analyses";
import { CalendarDays } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { continuerAbonnement, direAbonnementChange, useAbonnement } from "@/components/abonnement";
import { OffrePro } from "@/components/offre-pro";
import { BackButton, Button, Card, ErrorNotice, Spinner } from "@/components/ui";
import { api, ApiError, messageErreur, type Abonnement, type FactureAbonnement } from "@/lib/api";
import { EDITEUR } from "@/lib/legal";
import { useResource } from "@/lib/use-resource";

const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)) : "");
/** Le retour du paiement : dix lectures de l'état, une toutes les trois secondes, puis on dit qu'on n'a rien reçu. */
const ESSAIS_ATTENTE = 10;
const asError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("internal_error", 500));

/**
 * « MON ABONNEMENT » ET « MES FACTURES » (Greg, 24 octobre 2026) : l'état (essai, abonné, paiement refusé, terminé), « Je
 * continue », la résiliation en deux clics (effet en fin de période), le n° de TVA, et les factures émises par BATI INVEST.
 * Deux formules (Greg, 15 novembre 2026) : Pro et Pro Max au choix, et le passage de Pro à Pro Max à tout moment, au
 * prorata.
 */
export default function AbonnementPage() {
  const { data, setData, error, reload, refresh } = useAbonnement();
  // L'onglet est dans l'adresse (`?onglet=factures`) : un rafraîchissement sur « Mes factures » y reste.
  const [onglet, setOngletEtat] = useState<"abonnement" | "factures">(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("onglet") === "factures" ? "factures" : "abonnement"));
  const setOnglet = (o: "abonnement" | "factures") => {
    setOngletEtat(o);
    const u = new URL(window.location.href);
    if (o === "factures") u.searchParams.set("onglet", "factures");
    else u.searchParams.delete("onglet");
    window.history.replaceState(window.history.state, "", u);
  };
  // LE RETOUR DU PAIEMENT (`?paiement=ok` ; recette du 13 novembre 2026, B4, puis du 25 décembre 2026, D4) : la confirmation
  // de la banque peut avoir quelques secondes de retard. Pendant une attente BORNÉE (dix lectures, 30 secondes), on le dit et
  // rien ne propose de payer ; ensuite, sans confirmation, une phrase claire (avant : l'offre revenait sans un mot, et
  // l'écran disait « Paiement reçu » même sans paiement). Cette adresse ne prouve aucun paiement : seul le serveur le dit.
  const [attente, setAttente] = useState(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("paiement") === "ok" ? 1 : 0));
  const active = data?.acces === "abonne";
  useEffect(() => {
    if (attente === 0 || active || attente > ESSAIS_ATTENTE) return;
    const t = setTimeout(() => {
      refresh();
      setAttente((n) => n + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [attente, active, refresh]);
  // Confirmé : l'adresse redevient celle de l'écran (un rafraîchissement ne rejoue pas l'attente).
  useEffect(() => {
    if (!active || attente === 0) return;
    const u = new URL(window.location.href);
    if (!u.searchParams.has("paiement")) return;
    u.searchParams.delete("paiement");
    window.history.replaceState(window.history.state, "", u);
  }, [active, attente]);
  // Le bandeau du haut (paiement refusé) suit ce que cet écran vient d'apprendre (D6).
  const statut = data ? `${data.acces}:${data.statut}:${data.resiliationProgrammee}` : null;
  useEffect(() => {
    if (statut) direAbonnementChange();
  }, [statut]);
  const enActivation = attente > 0 && attente <= ESSAIS_ATTENTE && !active;
  const sansConfirmation = attente > ESSAIS_ATTENTE && !active;
  return (
    // Sur grand écran (D10), tout l'écran suit la colonne des rubriques du compte (`lg:max-w-3xl`) : avant, la carte faisait
    // 560 px, collée à gauche sous une bande « Mode test » large comme l'écran.
    <div className="flex flex-col gap-4 lg:max-w-3xl">
      {/* Audit UX (1er novembre 2026) : le retour rond à côté du titre, comme dans les rubriques de Profil. */}
      <div className="flex items-center gap-2">
        <BackButton fallback="/compte" compact />
        <h1 className="font-display text-[26px] leading-tight font-extrabold tracking-[-0.02em]">Mon abonnement</h1>
      </div>
      {data?.modeTest ? (
        <p role="status" className="rounded-xl bg-danger px-4 py-3 text-[15px] font-bold text-white">
          {data.modeTest}
        </p>
      ) : null}
      <div
        role="tablist"
        aria-label="Abonnement"
        className="flex gap-2"
        onKeyDown={(e) => {
          // Au clavier, les flèches passent d'un onglet à l'autre.
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const autre = onglet === "abonnement" ? "factures" : "abonnement";
          setOnglet(autre);
          e.currentTarget.querySelector<HTMLElement>(`[data-onglet="${autre}"]`)?.focus();
        }}
      >
        {(["abonnement", "factures"] as const).map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            data-onglet={o}
            aria-selected={onglet === o}
            tabIndex={onglet === o ? 0 : -1}
            onClick={() => setOnglet(o)}
            className={`min-h-11 rounded-full px-4 text-[15px] font-semibold whitespace-nowrap ${onglet === o ? "bg-accent text-on-accent shadow-card" : "border border-line bg-transparent text-ink"}`}
          >
            {o === "abonnement" ? "Mon abonnement" : "Mes factures"}
          </button>
        ))}
      </div>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : null}
      {!data && !error ? <Spinner /> : null}
      {data && enActivation && onglet === "abonnement" ? (
        <p role="status" data-testid="attente-paiement" className="rounded-xl border border-line bg-surface px-4 py-3 text-[16px] font-semibold">
          On attend la confirmation de ton paiement, ça prend quelques secondes. Ne paie pas une seconde fois.
        </p>
      ) : null}
      {data && sansConfirmation && onglet === "abonnement" ? (
        <div role="status" data-testid="paiement-sans-confirmation" className="flex flex-col gap-3 rounded-xl border border-line bg-surface px-4 py-4">
          <p className="text-[16px] font-semibold">On n&apos;a pas encore reçu la confirmation de ta banque. Rien n&apos;est débité deux fois : recharge dans une minute, ou écris-nous.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Button variant="secondary" onClick={() => setAttente(1)}>
              Vérifier à nouveau
            </Button>
            <a href={`mailto:${EDITEUR.contact}`} className="inline-flex min-h-11 items-center text-[15px] font-semibold underline underline-offset-4">
              Nous écrire
            </a>
          </div>
        </div>
      ) : null}
      {data && onglet === "abonnement" && !enActivation ? <Etat abonnement={data} onChange={setData} /> : null}
      {onglet === "factures" ? <Factures /> : null}
    </div>
  );
}

function Etat({ abonnement: a, onChange }: { abonnement: Abonnement; onChange: (a: Abonnement) => void }) {
  const [confirmer, setConfirmer] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [tva, setTva] = useState(a.tvaIntra ?? "");
  // Le refus d'un n° de TVA se dit sous son champ, avec la phrase du serveur (avant : « Un champ n'est pas correctement rempli » en haut).
  const [tvaRefus, setTvaRefus] = useState<string | null>(null);
  const [tvaFaite, setTvaFaite] = useState(false);
  async function enregistrerTva() {
    setPending("tva");
    setTvaRefus(null);
    setTvaFaite(false);
    try {
      onChange(await api<Abonnement>("/v1/abonnement/tva", { method: "PUT", body: { tvaIntra: tva.trim() || null } }));
      setTvaFaite(true);
    } catch (e) {
      setTvaRefus(messageErreur(e));
    } finally {
      setPending(null);
    }
  }
  const [passer, setPasser] = useState(false);
  const [reparti, setReparti] = useState(false);
  const [reabonner, setReabonner] = useState(!!a.premierPaiementRefuse);
  // Échap referme la confirmation « Oui, résilier » sans rien résilier.
  useEffect(() => {
    if (!confirmer) return;
    const echap = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmer(false);
    };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [confirmer]);
  async function run(cle: string, f: () => Promise<Abonnement | void>) {
    setPending(cle);
    setError(null);
    try {
      const r = await f();
      if (r) onChange(r);
    } catch (e) {
      setError(asError(e));
    } finally {
      setPending(null);
    }
  }
  if (!a.actif) return <Card className="p-5 text-[16px]">Tout est ouvert : aucun abonnement n&apos;est demandé pour l&apos;instant.</Card>;
  const etat: EtatCarte =
    a.resiliationProgrammee || (a.statut === "resilie" && a.acces !== "bloque" && a.acces !== "gratuit")
      ? "programmee"
      : a.acces === "grace" && !a.renouvellementEnCours
        ? "refuse"
        : "actif";
  // MOBIIZ PRO (Greg, 7 décembre 2026) : sans abonnement, la page est le composant unique « Accès complet à Mobiiz » ; un
  // abonnement terminé le dit en une ligne, puis « Me réabonner » ouvre le même composant.
  if (a.acces === "bloque" || a.acces === "gratuit") {
    const termine = a.statut === "resilie";
    return (
      <div className="flex w-full flex-col gap-4">
        {termine ? (
          <CarteAbonnement a={a} etat="termine">
            {!reabonner ? <BoutonJaune onClick={() => setReabonner(true)}>Me réabonner</BoutonJaune> : null}
          </CarteAbonnement>
        ) : null}
        {!termine || reabonner ? <OffrePro abonnement={a} bandeauTest={false} /> : null}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4 pb-10">
      {error ? <ErrorNotice error={error} /> : null}
      <CarteAbonnement a={a} etat={etat}>
        {etat === "programmee" && a.statut === "actif" ? (
          <BoutonJaune
            pending={pending === "reprendre"}
            onClick={() =>
              void run("reprendre", async () => {
                const r = await api<Abonnement>("/v1/abonnement/annuler-resiliation", { method: "POST" });
                setReparti(true);
                setConfirmer(false);
                return r;
              })
            }
          >
            Annuler la résiliation
          </BoutonJaune>
        ) : null}
        {etat === "refuse" ? (
          // « Mettre à jour ma carte » repart de la formule ET de la périodicité choisies.
          <BoutonJaune pending={pending === "payer"} onClick={() => void run("payer", a.paiement === "stripe" ? async () => window.location.assign((await api<{ url: string }>("/v1/abonnement/portail", { method: "POST" })).url) : () => continuerAbonnement(a.formule, a.periodicite))}>
            Mettre à jour ma carte
          </BoutonJaune>
        ) : null}
        {reparti && etat === "actif" ? (
          <p role="status" className="rounded-2xl px-4 py-3 text-[15px] font-bold" style={{ background: "#22C55E1F", color: "#86EFAC" }}>
            C&apos;est reparti, ton abonnement continue.
          </p>
        ) : null}
        {etat === "actif" || etat === "refuse" ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            {a.paiement === "stripe" && etat === "actif" ? (
              <button type="button" onClick={() => void run("portail", async () => window.location.assign((await api<{ url: string }>("/v1/abonnement/portail", { method: "POST" })).url))} className="min-h-11 text-[15px] font-semibold underline underline-offset-4" style={{ color: `${CREME}B3` }}>
                Changer de carte
              </button>
            ) : null}
            {!confirmer ? (
              <button type="button" onClick={() => setConfirmer(true)} className="min-h-11 text-[15px] font-semibold underline underline-offset-4" style={{ color: `${CREME}80` }}>
                Résilier
              </button>
            ) : null}
          </div>
        ) : null}
        {confirmer && (etat === "actif" || etat === "refuse") ? (
          <div className="flex flex-col gap-3 rounded-2xl p-4" style={{ background: `${CREME}0F` }}>
            <p className="text-[15px]">{etat === "actif" ? `Résilier ? Ton accès reste jusqu'au ${date(a.periodeFin)}, puis rien ne sera plus prélevé.` : "Résilier ? Rien ne sera plus prélevé."}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void run("resilier", () => api<Abonnement>("/v1/abonnement/resilier", { method: "POST" }))} disabled={pending === "resilier"} className="pressable min-h-12 rounded-full px-5 text-[15px] font-extrabold" style={{ background: CREME, color: NOIR }}>
                {pending === "resilier" ? "Un instant…" : "Oui, résilier"}
              </button>
              <button type="button" onClick={() => setConfirmer(false)} className="pressable min-h-12 rounded-full px-5 text-[15px] font-extrabold" style={{ color: CREME, boxShadow: `inset 0 0 0 1.5px ${CREME}40` }}>
                Garder mon abonnement
              </button>
            </div>
          </div>
        ) : null}
      </CarteAbonnement>
      {a.bascule && etat === "actif" ? (
        <div className="flex flex-col gap-3 rounded-xl bg-accent-soft p-4">
          <p className="text-[16px] font-bold">Passe à Pro Max : une limite d&apos;usage bien plus haute pour tes analyses.</p>
          <p className="text-[15px]">
            {a.offres.find((o) => o.formule === "promax")?.prix}. Ce qui reste de ton mois ({a.bascule.credit}) est déduit : tu paies {a.bascule.aPayerHt} HT ({a.bascule.aPayerTtc} TTC) aujourd&apos;hui, pour un mois de Pro Max jusqu&apos;au {date(a.bascule.jusquau)}.
          </p>
          {!passer ? (
            <Button variant="secondary" onClick={() => setPasser(true)} className="self-start">
              Passer à Pro Max
            </Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void run("promax", () => api<Abonnement>("/v1/abonnement/promax", { method: "POST" }))} pending={pending === "promax"}>
                Oui, payer {a.bascule.aPayerTtc} TTC
              </Button>
              <Button variant="secondary" onClick={() => setPasser(false)}>
                Rester en Pro
              </Button>
            </div>
          )}
        </div>
      ) : null}
      <Card className="p-5">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enregistrerTva();
          }}
        >
          <label htmlFor="tva" className="text-[15px] font-semibold">
            N° de TVA intracommunautaire (facultatif)
          </label>
          <input
            id="tva"
            value={tva}
            onChange={(e) => {
              setTva(e.target.value);
              setTvaRefus(null);
              setTvaFaite(false);
            }}
            placeholder="FR12345678901"
            autoComplete="off"
            aria-invalid={!!tvaRefus}
            aria-describedby="tva-aide"
            className="min-h-12 rounded-xl border border-line bg-surface px-4 text-[16px]"
          />
          {tvaRefus ? (
            <p id="tva-aide" role="alert" className="text-[15px] font-semibold text-danger">
              {tvaRefus}
            </p>
          ) : (
            <p id="tva-aide" role="status" className="text-[14px] text-muted">
              {tvaFaite ? "Enregistré. " : ""}Écrit sur tes prochaines factures.
            </p>
          )}
          <Button type="submit" variant="secondary" pending={pending === "tva"} className="self-start">
            Enregistrer
          </Button>
        </form>
      </Card>
    </div>
  );
}

function Factures() {
  const charger = useCallback((signal: AbortSignal) => api<{ factures: FactureAbonnement[] }>("/v1/abonnement/factures", { signal }), []);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  if (data.factures.length === 0) return <Card className="p-5 text-[16px] text-muted">Pas encore de facture : la première arrive avec ton premier paiement.</Card>;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface" aria-label="Mes factures">
      {data.factures.map((f) => (
        <li key={f.id} className="flex items-center justify-between gap-3 p-4">
          <div className="flex min-w-0 flex-col">
            <span className="font-bold">
              {f.numero}
              {f.test ? <span className="ml-2 rounded-full bg-danger-bg px-2 py-0.5 text-[12px] text-danger">TEST</span> : null}
            </span>
            <span className="text-[14px] text-muted">
              {f.periode} · {f.ttc} TTC
            </span>
          </div>
          <a href={`/v1/abonnement/factures/${f.id}/pdf`} className="min-h-11 shrink-0 content-center text-[15px] font-semibold underline">
            Télécharger
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * LA CARTE NOIRE DE L'ABONNEMENT (Greg, 9 décembre 2026, maquette ; RÈGLE CHANGÉE : avant, une carte blanche « Abonné Pro »
 * et des phrases) : « Mobiiz Pro » et sa pastille d'état, le prix en gros, le TTC, un trait fin, l'encadré de la date
 * (prochain prélèvement, accès jusqu'au, terminé le), puis l'action de l'état. Le même noir, jaune et crème que la fenêtre
 * « Mobiiz Pro » (`OffrePro`).
 */
const NOIR = "#111111";
const JAUNE = "#FED206";
const CREME = "#FBF8F3";
type EtatCarte = "actif" | "programmee" | "termine" | "refuse";

const PASTILLES: Record<EtatCarte, { texte: string; style: React.CSSProperties }> = {
  actif: { texte: "Actif", style: { background: "#22C55E1F", color: "#86EFAC" } },
  programmee: { texte: "Résiliation programmée", style: { color: JAUNE, boxShadow: `inset 0 0 0 1.5px ${JAUNE}` } },
  termine: { texte: "Terminé", style: { background: `${CREME}14`, color: `${CREME}A6` } },
  refuse: { texte: "Paiement refusé", style: { background: "#EF44441F", color: "#FCA5A5" } },
};

function CarteAbonnement({ a, etat, children }: { a: Abonnement; etat: EtatCarte; children?: React.ReactNode }) {
  const annuel = a.periodicite === "annuel";
  const pastille = PASTILLES[etat];
  // Un code fondateur (10 décembre 2026) : les mois offerts courent ; le premier prélèvement vient à leur fin.
  const offert = etat === "actif" && a.offert ? a.offert : null;
  const libelleDate = offert
    ? "Premier prélèvement le"
    : etat === "actif" ? (a.renouvellementEnCours ? "Renouvellement en cours" : "Prochain prélèvement le") : etat === "programmee" ? "Accès Pro jusqu'au" : etat === "termine" ? "Abonnement terminé le" : "Paiement à régulariser avant le";
  const quand = offert ? offert.jusquau : etat === "refuse" ? a.graceFinLe ?? a.periodeFin : a.periodeFin;
  return (
    <section aria-label="Mon abonnement Mobiiz Pro" data-testid="carte-abonnement" className="flex flex-col gap-5 rounded-[28px] px-6 pt-6 pb-6 sm:px-8 sm:pt-8" style={{ background: NOIR, color: CREME, boxShadow: `inset 0 0 0 1px ${CREME}14, 0 18px 40px -22px rgba(0,0,0,.55)` }}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[22px] font-extrabold tracking-[-0.02em]">{a.formule === "promax" ? "Mobiiz Pro Max" : "Mobiiz Pro"}</p>
        <span data-testid="pastille-abonnement" className="shrink-0 rounded-full px-3 py-1 text-[13px] font-bold whitespace-nowrap" style={pastille.style}>
          {pastille.texte}
        </span>
      </div>
      <div>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-[clamp(44px,12vw,56px)] leading-none font-extrabold tracking-[-0.045em]">{a.prixHt}</span>
          <span className="text-[18px] font-semibold" style={{ color: `${CREME}B3` }}>
            HT / {annuel ? "an" : "mois"}
          </span>
        </p>
        <p className="mt-2 text-[15px]" style={{ color: `${CREME}B3` }}>
          {a.prixTtc} TTC par {annuel ? "an · Payé en une fois pour 12 mois" : "mois · Sans engagement"}
        </p>
        {offert ? (
          <p data-testid="offert-jusqu-au" className="mt-3 rounded-2xl px-4 py-3 text-[16px] font-extrabold" style={{ background: JAUNE, color: NOIR }}>
            {offert.phrase}
          </p>
        ) : null}
        {a.garantie && etat === "actif" ? (
          <p className="mt-2 flex items-center gap-2 text-[14px] font-bold" style={{ color: JAUNE }}>
            <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: JAUNE }} />
            {a.garantie}
          </p>
        ) : null}
      </div>
      {etat !== "termine" ? <BarreAnalyses ou="abonnement" couleurs={{ texte: `${CREME}CC`, fond: `${CREME}26`, plein: JAUNE }} /> : null}
      <div className="flex items-center gap-4 rounded-2xl border-t px-4 py-4" style={{ background: `${CREME}0D`, borderColor: `${CREME}1A` }}>
        <CalendarDays size={26} strokeWidth={1.6} aria-hidden="true" className="shrink-0" style={{ color: `${CREME}CC` }} />
        <p className="flex flex-col">
          <span className="text-[14px]" style={{ color: `${CREME}B3` }}>
            {libelleDate}
          </span>
          {quand && !(etat === "actif" && a.renouvellementEnCours && !offert) ? <span className="text-[19px] font-extrabold">{date(quand)}</span> : null}
        </p>
      </div>
      {children}
    </section>
  );
}

function BoutonJaune({ onClick, pending = false, children }: { onClick: () => void; pending?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={pending} className="pressable min-h-14 w-full rounded-full px-6 text-[17px] font-extrabold disabled:opacity-60" style={{ background: JAUNE, color: NOIR }}>
      {pending ? "Un instant…" : children}
    </button>
  );
}
