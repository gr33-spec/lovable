"use client";

import { useCallback, useState } from "react";
import { BarreEnregistrer, EnteteAdmin } from "@/components/admin-menu";
import { ReglagePacks } from "@/components/admin-reglage-packs";
import { PorteAdmin } from "@/components/porte-admin";
import { jourEtHeure } from "@/components/admin-vue";
import { BackButton, Button, Card, ErrorNotice, INPUT, SectionTitle, Spinner } from "@/components/ui";
import { api, ApiError, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { LIBELLES_METIERS_CATALOGUE } from "@baticlair/domain";

interface Etat {
  adresse: string | null;
  source: "admin" | "repli";
  enAttente: { adresse: string; expireLe: string } | null;
}

/**
 * LES RÉGLAGES (Greg, 14 novembre 2026, « page simple ») : l'adresse d'alerte. Double validation : un e-mail de confirmation
 * part vers la nouvelle adresse ; au clic, le changement s'applique tout de suite, sans redéploiement.
 */
export default function AdminReglagesPage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/reglages" />
      <PorteAdmin>
        <Reglages />
      </PorteAdmin>
    </div>
  );
}

function Reglages() {
  const charger = useCallback((signal: AbortSignal) => api<Etat>("/v1/admin/vue/reglages/alerte", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [adresse, setAdresse] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  async function demander(e: React.FormEvent) {
    e.preventDefault();
    if (!adresse.trim() || occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      const r = await api<{ adresse: string }>("/v1/admin/vue/reglages/alerte", { method: "POST", body: { adresse: adresse.trim() } });
      setMessage({ ok: true, texte: `Un e-mail de confirmation est parti vers ${r.adresse}. Ouvre-le et clique sur le lien : le changement s'applique tout de suite.` });
      setAdresse("");
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: x instanceof ApiError && x.status === 400 ? "Cette adresse e-mail n'est pas valable." : `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      <Card className="flex flex-col gap-3 p-4">
        <SectionTitle>Adresse d&apos;alerte</SectionTitle>
        <p className="text-[16px]">
          Les alertes partent vers <strong>{data.adresse ?? "aucune adresse"}</strong>
          {data.source === "repli" ? " (adresse par défaut)." : "."}
        </p>
        <p className="text-[15px] text-muted">Tu y reçois : un bug signalé, une erreur serveur, un paiement refusé, un négoce en attente de vérification. Les e-mails reçus sur contact@mobiiz.fr y sont aussi transférés.</p>
        {data.enAttente ? (
          <p role="status" className="rounded-xl bg-warn-bg p-3 text-[15px] font-semibold text-warn">
            En attente de confirmation : {data.enAttente.adresse}. Le lien reçu par e-mail est valable jusqu&apos;au {jourEtHeure(data.enAttente.expireLe)}.
          </p>
        ) : null}
        <form onSubmit={(e) => void demander(e)} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Nouvelle adresse
            <input type="email" required autoComplete="email" value={adresse} onChange={(e) => setAdresse(e.target.value)} placeholder="ton.adresse@exemple.fr" className={INPUT} />
          </label>
          <BarreEnregistrer type="submit" change={!!adresse.trim()} pending={occupe} message={message}>
            Envoyer l&apos;e-mail de confirmation
          </BarreEnregistrer>
        </form>
      </Card>
      <ReglageOffreLancement />
      <ReglageAssistantIa />
      <ReglageMetiers />
      <ReglagePacks />
      <ReglageMissions />
      <ReglageFixations />
      <ReglageBudgetIaJour />
      <ReglageIaSansEmail />
      <ReglagePlafonds />
    </>
  );
}

/**
 * L'OFFRE DE LANCEMENT (Greg, 28 novembre 2026 : « Fin de l'offre : un interrupteur dans l'admin, sans code »). Allumée, un
 * nouvel abonné Pro paie le prix de lancement ; coupée, le prix normal. Les abonnés déjà au prix de lancement le gardent
 * toujours. Confirmation avant chaque changement ; noté au journal de l'admin.
 */
function ReglageOffreLancement() {
  const charger = useCallback((signal: AbortSignal) => api<{ actif: boolean; prixLancement: string; prixNormal: string; abonnesLancement: number }>("/v1/admin/vue/reglages/offre-lancement", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [occupe, setOccupe] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  async function regler(actif: boolean) {
    if (occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/offre-lancement", { method: "POST", body: { actif } });
      setMessage({ ok: true, texte: actif ? "L'offre de lancement est rallumée pour les nouveaux abonnés." : "L'offre de lancement est terminée : les nouveaux abonnés paient le prix normal. Les abonnés existants gardent leur prix." });
      setConfirmer(false);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Offre de lancement</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Spinner /> : (
        <>
          <p className="text-[16px]">
            L&apos;offre est <strong>{data.actif ? "en cours" : "terminée"}</strong> : un nouvel abonné Pro paie <strong>{data.actif ? data.prixLancement : data.prixNormal} HT par mois</strong>.
          </p>
          <p className="text-[15px] text-muted">
            {data.abonnesLancement === 0 ? "Aucun abonné" : data.abonnesLancement === 1 ? "1 abonné" : `${data.abonnesLancement} abonnés`} au prix de lancement ({data.prixLancement}) : {data.abonnesLancement > 1 ? "ils le gardent" : "il le garde"} tant qu&apos;{data.abonnesLancement > 1 ? "ils restent abonnés" : "il reste abonné"}, quoi que tu choisisses ici. Prix normal : {data.prixNormal} HT par mois.
          </p>
          {confirmer ? (
            <div role="alertdialog" aria-label={data.actif ? "Terminer l'offre de lancement ?" : "Rallumer l'offre de lancement ?"} className="flex flex-col gap-2 rounded-xl bg-warn-bg p-3">
              <p className="text-[15px] font-semibold text-warn">{data.actif ? `Terminer l'offre ? Les nouveaux abonnés paieront ${data.prixNormal} HT par mois.` : `Rallumer l'offre ? Les nouveaux abonnés paieront ${data.prixLancement} HT par mois.`}</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void regler(!data.actif)} disabled={occupe}>
                  {data.actif ? "Oui, terminer l'offre" : "Oui, rallumer l'offre"}
                </Button>
                <Button variant="secondary" onClick={() => setConfirmer(false)} disabled={occupe}>
                  Annuler
                </Button>
              </div>
            </div>
          ) : (
            <Button variant={data.actif ? "secondary" : "primary"} onClick={() => setConfirmer(true)}>
              {data.actif ? "Terminer l'offre de lancement" : "Rallumer l'offre de lancement"}
            </Button>
          )}
        </>
      )}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>
          {message.texte}
        </p>
      ) : null}
    </Card>
  );
}

/**
 * L'INTERRUPTEUR D'URGENCE DE L'ASSISTANT IA (Greg, 7 décembre 2026 : « allumé par défaut, en prod comme sur le test ; un
 * interrupteur dans l'admin pour l'éteindre, panne IA ou coûts »). Éteint, le code seul répond, rien n'est dépensé, et une
 * photo de chantier reçoit la même phrase qu'avec l'assistant. Appliqué en quinze secondes, sans redéploiement.
 */
function ReglageAssistantIa() {
  const charger = useCallback((signal: AbortSignal) => api<{ actif: boolean; source: "admin" | "defaut" }>("/v1/admin/vue/reglages/assistant-ia", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [occupe, setOccupe] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  async function regler(actif: boolean) {
    if (occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/assistant-ia", { method: "POST", body: { actif } });
      setMessage({ ok: true, texte: actif ? "L'assistant IA est rallumé." : "L'assistant IA est éteint : le code seul répond, rien n'est dépensé." });
      setConfirmer(false);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Assistant IA du quantitatif</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Spinner /> : (
        <>
          <p className="text-[16px]">
            L&apos;assistant IA est <strong>{data.actif ? "allumé" : "éteint"}</strong>
            {data.actif ? "." : " : le code seul lit les phrases et les photos, sans rien dépenser."}
          </p>
          <p className="text-[15px] text-muted">Interrupteur d&apos;urgence : à éteindre en cas de panne de l&apos;IA ou de coûts anormaux. Rallumé d&apos;un clic, rien n&apos;est perdu.</p>
          {confirmer ? (
            <div role="alertdialog" aria-label={data.actif ? "Éteindre l'assistant IA ?" : "Rallumer l'assistant IA ?"} className="flex flex-col gap-2 rounded-xl bg-warn-bg p-3">
              <p className="text-[15px] font-semibold text-warn">{data.actif ? "Éteindre l'assistant IA pour tous les artisans ?" : "Rallumer l'assistant IA pour tous les artisans ?"}</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void regler(!data.actif)} disabled={occupe}>
                  {data.actif ? "Oui, éteindre" : "Oui, rallumer"}
                </Button>
                <Button variant="secondary" onClick={() => setConfirmer(false)} disabled={occupe}>
                  Annuler
                </Button>
              </div>
            </div>
          ) : (
            <Button variant={data.actif ? "secondary" : "primary"} onClick={() => setConfirmer(true)}>
              {data.actif ? "Éteindre l'assistant IA" : "Rallumer l'assistant IA"}
            </Button>
          )}
        </>
      )}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>
          {message.texte}
        </p>
      ) : null}
    </Card>
  );
}

/**
 * LES MÉTIERS OUVERTS (Greg, 8 décembre 2026 : « Couverture seule au lancement ; les autres restent dans le code, fermés,
 * et s'ouvrent depuis l'admin »). Un métier fermé se lit « Bientôt » ; la couverture et sa zinguerie (Greg, 9 décembre 2026) restent toujours ouvertes. Appliqué en
 * quinze secondes, sans redéploiement ; confirmation avant chaque changement, noté au journal de l'admin.
 */
function ReglageMetiers() {
  const charger = useCallback((signal: AbortSignal) => api<{ ouverts: "tous" | string[]; source: "admin" | "defaut"; metiers: string[] }>("/v1/admin/vue/reglages/metiers", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [choix, setChoix] = useState<string[] | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const nom = (m: string) => (LIBELLES_METIERS_CATALOGUE as Record<string, string>)[m] ?? m;
  const actuels = data ? (data.ouverts === "tous" ? data.metiers : data.ouverts) : [];
  const coches = choix ?? actuels;
  const change = data !== undefined && data !== null && (coches.length !== actuels.length || coches.some((m) => !actuels.includes(m)));
  function basculer(m: string) {
    if (m === "couverture" || m === "zinguerie") return;
    setMessage(null);
    setChoix(coches.includes(m) ? coches.filter((x) => x !== m) : [...coches, m]);
  }
  async function enregistrer() {
    if (occupe || !data) return;
    setOccupe(true);
    setMessage(null);
    try {
      const ouverts = data.metiers.every((m) => coches.includes(m)) ? "tous" : coches;
      await api("/v1/admin/vue/reglages/metiers", { method: "POST", body: { ouverts } });
      setMessage({ ok: true, texte: "Enregistré : les métiers cochés sont ouverts, les autres se lisent « Bientôt »." });
      setConfirmer(false);
      setChoix(null);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Métiers ouverts</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Spinner /> : (
        <>
          <p className="text-[15px] text-muted">Un métier fermé reste visible avec « Bientôt ». La couverture et sa zinguerie restent toujours ouvertes.</p>
          <ul className="flex flex-col gap-1">
            {data.metiers.map((m) => (
              <li key={m}>
                <label className="flex min-h-11 items-center gap-3 text-[16px]">
                  <input type="checkbox" className="size-5" checked={coches.includes(m)} disabled={m === "couverture" || m === "zinguerie" || occupe} onChange={() => basculer(m)} />
                  {nom(m)}
                </label>
              </li>
            ))}
          </ul>
          {confirmer ? (
            <div role="alertdialog" aria-label="Changer les métiers ouverts ?" className="flex flex-col gap-2 rounded-xl bg-warn-bg p-3">
              <p className="text-[15px] font-semibold text-warn">Ouvrir pour tous les artisans : {coches.map(nom).join(", ")} ?</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void enregistrer()} disabled={occupe}>Oui, enregistrer</Button>
                <Button variant="secondary" onClick={() => setConfirmer(false)} disabled={occupe}>Annuler</Button>
              </div>
            </div>
          ) : (
            <BarreEnregistrer change={change} message={message} onClick={() => setConfirmer(true)}>Enregistrer les métiers ouverts</BarreEnregistrer>
          )}
        </>
      )}
      {message && confirmer ? <p role="alert" className="text-[15px] font-semibold text-danger">{message.texte}</p> : null}
    </Card>
  );
}

/**
 * L'INTERRUPTEUR DES MISSIONS (Greg, 16 novembre 2026) : coupées, l'application affiche « Bientôt » ; un clic les ouvre pour
 * tout le monde, sans redéploiement. Rien n'est supprimé quand on les recoupe.
 */
function ReglageMissions() {
  const charger = useCallback((signal: AbortSignal) => api<{ actif: boolean; source: "admin" | "defaut" }>("/v1/admin/vue/reglages/missions", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [occupe, setOccupe] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  async function regler(actif: boolean) {
    if (occupe) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/missions", { method: "POST", body: { actif } });
      setMessage({ ok: true, texte: actif ? "Les missions sont ouvertes. Les artisans les voient dans la minute." : "Les missions sont coupées : l'application affiche « Bientôt »." });
      setConfirmer(false);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Missions</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Spinner /> : (
        <>
          <p className="text-[16px]">
            Les missions sont <strong>{data.actif ? "ouvertes" : "coupées"}</strong>
            {data.actif ? "." : " : les artisans voient « Bientôt » et le principe."}
          </p>
          <p className="text-[15px] text-muted">Ouvre-les quand il y a assez d&apos;artisans inscrits. Tu peux les recouper à tout moment : rien n&apos;est supprimé.</p>
          {confirmer ? (
            <div role="alertdialog" aria-label={data.actif ? "Couper les missions ?" : "Ouvrir les missions ?"} className="flex flex-col gap-2 rounded-xl bg-warn-bg p-3">
              <p className="text-[15px] font-semibold text-warn">{data.actif ? "Couper les missions pour tous les artisans ?" : "Ouvrir les missions pour tous les artisans ?"}</p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void regler(!data.actif)} disabled={occupe}>
                  {data.actif ? "Oui, couper" : "Oui, ouvrir"}
                </Button>
                <Button variant="secondary" onClick={() => setConfirmer(false)} disabled={occupe}>
                  Annuler
                </Button>
              </div>
            </div>
          ) : (
            <Button variant={data.actif ? "secondary" : "primary"} onClick={() => setConfirmer(true)}>
              {data.actif ? "Couper les missions" : "Ouvrir les missions"}
            </Button>
          )}
        </>
      )}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>
          {message.texte}
        </p>
      ) : null}
    </Card>
  );
}


/**
 * LES PLAFONDS CACHÉS DES ABONNÉS (Greg, 15 novembre 2026) : en euros de consommation par mois d'abonnement et par abonné,
 * 10 € pour Pro (Greg, audit du 18 décembre 2026 ; avant 5 €) et 20 € pour Pro Max au départ. L'artisan ne voit que la part
 * utilisée (barre « Analyses IA du mois »), jamais le montant. Appliqué tout de suite, sans redéploiement.
 */
function ReglagePlafonds() {
  const charger = useCallback((signal: AbortSignal) => api<{ pro: number; promax: number; source: "admin" | "defaut" }>("/v1/admin/vue/reglages/plafonds-ia", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [saisie, setSaisie] = useState<{ pro: string; promax: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const valeurs = saisie ?? (data ? { pro: String(data.pro).replace(".", ","), promax: String(data.promax).replace(".", ",") } : null);
  const nombre = (v: string) => Number(v.trim().replace(",", "."));
  const changePlafonds = !!saisie && !!data && (nombre(saisie.pro) !== data.pro || nombre(saisie.promax) !== data.promax);
  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (occupe || !valeurs) return;
    const pro = nombre(valeurs.pro);
    const promax = nombre(valeurs.promax);
    if (!Number.isFinite(pro) || !Number.isFinite(promax) || pro < 0 || promax < pro) {
      setMessage({ ok: false, texte: "Écris deux montants en euros ; celui de Pro Max ne peut pas être plus bas que celui de Pro." });
      return;
    }
    if (!window.confirm(`Changer les plafonds cachés de l'IA : ${pro.toLocaleString("fr-FR")} € pour Pro, ${promax.toLocaleString("fr-FR")} € pour Pro Max ? Ils s'appliquent tout de suite à tous les abonnés.`)) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/plafonds-ia", { method: "POST", body: { pro, promax } });
      setMessage({ ok: true, texte: "Enregistré : les nouveaux plafonds s'appliquent tout de suite." });
      setSaisie(null);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Plafond des analyses par abonné</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : !valeurs ? <Spinner /> : (
        <form onSubmit={(e) => void enregistrer(e)} className="flex flex-col gap-3">
          <p className="text-[15px] text-muted">
            Ce que les analyses d&apos;un abonné peuvent coûter par mois d&apos;abonnement, en euros. L&apos;artisan ne voit jamais ce montant : sa barre « Analyses IA du mois » dit seulement la part utilisée, et au plafond il lit « Attends le renouvellement » (« Passe au Pro Max » seulement quand Pro Max est proposé, coupé au lancement).
            {data?.source === "defaut" ? " Ce sont les valeurs de départ (10 € Pro, 20 € Pro Max)." : ""}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[15px] font-semibold">
              Pro (€ par mois)
              <input inputMode="decimal" required value={valeurs.pro} onChange={(e) => setSaisie({ ...valeurs, pro: e.target.value })} className={INPUT} />
            </label>
            <label className="flex flex-col gap-1 text-[15px] font-semibold">
              Pro Max (€ par mois)
              <input inputMode="decimal" required value={valeurs.promax} onChange={(e) => setSaisie({ ...valeurs, promax: e.target.value })} className={INPUT} />
            </label>
          </div>
          <BarreEnregistrer type="submit" change={changePlafonds} pending={occupe} message={message}>
            Enregistrer les plafonds
          </BarreEnregistrer>
        </form>
      )}
      {message && !valeurs ? <p role="alert" className="text-[15px] font-semibold text-danger">{message.texte}</p> : null}
    </Card>
  );
}

/**
 * LA TABLE DES POINTES (Greg, 26 décembre 2026) : la pièce de bois, son épaisseur, la longueur de la pointe, le nombre au kilo.
 * Une épaisseur absente donne « longueur à préciser avec ton négoce », jamais une longueur inventée.
 */
type LigneFixation = { piece: string; epaisseur: string; longueur: string; parKg: string };
function ReglageFixations() {
  const charger = useCallback((signal: AbortSignal) => api<{ table: { piece: string; epaisseur: number; longueur: number; parKg: number }[]; source: "admin" | "defaut" }>("/v1/admin/vue/reglages/fixations", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [saisie, setSaisie] = useState<LigneFixation[] | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const enTexte = (t: { piece: string; epaisseur: number; longueur: number; parKg: number }[]): LigneFixation[] => t.map((x) => ({ piece: x.piece, epaisseur: String(x.epaisseur), longueur: String(x.longueur), parKg: String(x.parKg) }));
  const lignes = saisie ?? (data ? enTexte(data.table) : []);
  const changer = (i: number, x: Partial<LigneFixation>) => {
    setMessage(null);
    setSaisie(lignes.map((l, k) => (k === i ? { ...l, ...x } : l)));
  };
  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (occupe || !saisie) return;
    const table = saisie.map((l) => ({ piece: l.piece, epaisseur: Number(l.epaisseur.replace(",", ".")), longueur: Number(l.longueur.replace(",", ".")), parKg: Number(l.parKg.replace(",", ".")) }));
    if (!window.confirm("Changer la table des pointes ? Les listes se recalculent avec ces longueurs.")) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/fixations", { method: "POST", body: { table } });
      setMessage({ ok: true, texte: "Enregistré : les pointes suivent cette table." });
      setSaisie(null);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Pointes et fixations</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Spinner /> : (
        <form onSubmit={(e) => void enregistrer(e)} className="flex flex-col gap-3">
          <p className="text-[15px] text-muted">La pointe suit l&apos;épaisseur de la pièce à fixer. Une épaisseur qui n&apos;est pas dans la table donne « longueur à préciser avec ton négoce ».</p>
          <ul className="flex flex-col gap-3">
            {lignes.map((l, i) => (
              <li key={i} className="grid grid-cols-2 gap-2 border-b border-line pb-3 sm:grid-cols-[1.4fr_1fr_1fr_1fr_auto] sm:items-end">
                <label className="flex flex-col gap-1 text-[14px] font-semibold">
                  Pièce
                  <select value={l.piece} onChange={(e) => changer(i, { piece: e.target.value })} className={INPUT}>
                    <option value="liteau">Liteau</option>
                    <option value="contre-liteau">Contre-liteau</option>
                    <option value="volige">Volige</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-[14px] font-semibold">
                  Épaisseur (mm)
                  <input inputMode="decimal" required value={l.epaisseur} onChange={(e) => changer(i, { epaisseur: e.target.value })} className={INPUT} />
                </label>
                <label className="flex flex-col gap-1 text-[14px] font-semibold">
                  Pointe (mm)
                  <input inputMode="decimal" required value={l.longueur} onChange={(e) => changer(i, { longueur: e.target.value })} className={INPUT} />
                </label>
                <label className="flex flex-col gap-1 text-[14px] font-semibold">
                  Pointes au kilo
                  <input inputMode="decimal" required value={l.parKg} onChange={(e) => changer(i, { parKg: e.target.value })} className={INPUT} />
                </label>
                <Button type="button" variant="secondary" onClick={() => { setMessage(null); setSaisie(lignes.filter((_, k) => k !== i)); }}>Enlever</Button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="secondary" onClick={() => { setMessage(null); setSaisie([...lignes, { piece: "liteau", epaisseur: "", longueur: "", parKg: "" }]); }}>Ajouter une règle</Button>
          <BarreEnregistrer type="submit" change={saisie !== null} pending={occupe} message={message}>Enregistrer les pointes</BarreEnregistrer>
        </form>
      )}
    </Card>
  );
}

/**
 * LE BUDGET IA DU JOUR (audit du 18 décembre 2026, paquet 1, point 3) : toutes les dépenses IA du jour (heure de Paris),
 * 20 € au départ ; un e-mail à 80 %, un autre au dépassement ; au-delà, l'assistant répond sans l'IA jusqu'à minuit.
 * Appliqué en 30 secondes au plus, sans redéploiement.
 */
function ReglageBudgetIaJour() {
  const charger = useCallback((signal: AbortSignal) => api<{ eur: number; source: "admin" | "defaut" }>("/v1/admin/vue/reglages/budget-ia-jour", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const valeur = saisie ?? (data ? String(data.eur).replace(".", ",") : null);
  const nombre = (v: string) => Number(v.trim().replace(",", "."));
  const change = saisie !== null && !!data && nombre(saisie) !== data.eur;
  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (occupe || valeur === null) return;
    const eur = nombre(valeur);
    if (!Number.isFinite(eur) || eur < 0 || eur > 500) {
      setMessage({ ok: false, texte: "Écris un montant en euros, entre 0 et 500." });
      return;
    }
    if (!window.confirm(`Changer le budget IA du jour à ${eur.toLocaleString("fr-FR")} € ? Il s'applique tout de suite à toute l'application.`)) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/budget-ia-jour", { method: "POST", body: { eur } });
      setMessage({ ok: true, texte: "Enregistré : le nouveau budget s'applique tout de suite." });
      setSaisie(null);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>Budget IA du jour</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : valeur === null ? <Spinner /> : (
        <form onSubmit={(e) => void enregistrer(e)} className="flex flex-col gap-3">
          <p className="text-[15px] text-muted">
            Ce que toute l&apos;IA de Mobiiz peut coûter par jour (heure de Paris), tous comptes confondus. Tu reçois un e-mail à 80 %, puis un autre s&apos;il est atteint ; au-delà, Mobiiz répond sans l&apos;IA jusqu&apos;à minuit.
            {data?.source === "defaut" ? " C'est la valeur de départ." : ""}
          </p>
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Budget (€ par jour)
            <input inputMode="decimal" required value={valeur} onChange={(e) => setSaisie(e.target.value)} className={INPUT} />
          </label>
          <BarreEnregistrer type="submit" change={change} pending={occupe} message={message}>
            Enregistrer le budget
          </BarreEnregistrer>
        </form>
      )}
    </Card>
  );
}

/**
 * L'IA SANS E-MAIL CONFIRMÉ (Greg, 27 décembre 2026) : ce que tous les comptes à l'e-mail pas encore confirmé peuvent coûter par
 * jour, réunis (3 analyses offertes chacun, 3 par appareil). Au-delà, on leur demande de confirmer leur e-mail.
 */
function ReglageIaSansEmail() {
  const charger = useCallback((signal: AbortSignal) => api<{ eur: number; source: "admin" | "defaut" }>("/v1/admin/vue/reglages/ia-sans-email", { signal }), []);
  const { data, error, reload } = useResource(charger);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const valeur = saisie ?? (data ? String(data.eur).replace(".", ",") : null);
  const nombre = (v: string) => Number(v.trim().replace(",", "."));
  const change = saisie !== null && !!data && nombre(saisie) !== data.eur;
  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (occupe || valeur === null) return;
    const eur = nombre(valeur);
    if (!Number.isFinite(eur) || eur < 0 || eur > 500) {
      setMessage({ ok: false, texte: "Écris un montant en euros, entre 0 et 500." });
      return;
    }
    if (!window.confirm(`Changer ce plafond à ${eur.toLocaleString("fr-FR")} € par jour ? Il s'applique tout de suite à tous les comptes sans e-mail confirmé.`)) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/ia-sans-email", { method: "POST", body: { eur } });
      setMessage({ ok: true, texte: "Enregistré : le nouveau plafond s'applique tout de suite." });
      setSaisie(null);
      reload();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>IA des comptes sans e-mail confirmé</SectionTitle>
      {error ? <ErrorNotice error={error} onRetry={reload} /> : valeur === null ? <Spinner /> : (
        <form onSubmit={(e) => void enregistrer(e)} className="flex flex-col gap-3">
          <p className="text-[15px] text-muted">
            Un nouvel inscrit essaie Mobiiz avant d&apos;avoir confirmé son e-mail : 3 analyses offertes, 3 par appareil. Voici ce que tous ces comptes réunis peuvent coûter par jour ; au-delà, on leur demande de confirmer leur e-mail.
            {data?.source === "defaut" ? " C'est la valeur de départ." : ""}
          </p>
          <label className="flex flex-col gap-1 text-[15px] font-semibold">
            Plafond (€ par jour)
            <input inputMode="decimal" required value={valeur} onChange={(e) => setSaisie(e.target.value)} className={INPUT} />
          </label>
          <BarreEnregistrer type="submit" change={change} pending={occupe} message={message}>
            Enregistrer le plafond
          </BarreEnregistrer>
        </form>
      )}
    </Card>
  );
}
