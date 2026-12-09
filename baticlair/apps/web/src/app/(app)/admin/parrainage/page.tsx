"use client";

import { useCallback, useState } from "react";
import { EnteteAdmin, ENREGISTRER_VISIBLE } from "@/components/admin-menu";
import { PorteAdmin } from "@/components/porte-admin";
import { BackButton, Button, Card, ErrorNotice, INPUT, SectionTitle, Spinner } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import {
  BORNES_PARRAINAGE,
  phraseRecompense,
  validerReglageParrainage,
  type ReglageParrainage,
  type TypeRecompense,
} from "../../../../../../../packages/domain/src/inscription/parrainage";

interface Vue {
  version: number | null;
  reglage: ReglageParrainage;
  le: string | null;
  auteur: string | null;
  phrase: string;
  versions: { version: number; le: string; auteur: string | null; ouvert: boolean; phrase: string }[];
  chiffres: { filleuls: number; filleulsPayants: number };
  registre: {
    nature: "paiement" | "remboursement";
    rang: number | null;
    formule: string | null;
    periodicite: string | null;
    tarif: string | null;
    htCentimes: number | null;
    ttcCentimes: number;
    le: string;
    reglageVersion: number | null;
    programmeOuvert: boolean;
    parrain: string;
    filleul: string;
  }[];
}

const quand = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const euros = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const UNITE: Record<TypeRecompense, string> = { mois_offerts: "mois", prime: "€ HT", pourcentage: "%" };

/**
 * LE PARRAINAGE, DANS L'ADMIN (Greg, 29 novembre 2026). L'interrupteur (FERMÉ par défaut), la récompense (mois offerts,
 * prime ou pourcentage, jamais à vie), sa durée et ses conditions ; chaque enregistrement est une version, et chaque
 * paiement du registre garde la version de son jour. Fermé : rien ne se calcule, ne s'affiche à un artisan, ne s'envoie
 * ni ne se verse. Ouvert : la récompense elle-même sera codée au moment de l'ouverture (le registre est déjà rempli).
 */
export default function AdminParrainage() {
  return (
    <div className="flex flex-col gap-5">
      <BackButton fallback="/admin" />
      <EnteteAdmin href="/admin/parrainage" />
      <PorteAdmin>
        <Contenu />
      </PorteAdmin>
    </div>
  );
}

function Contenu() {
  const charger = useCallback((signal: AbortSignal) => api<Vue>("/v1/admin/vue/reglages/parrainage", { signal }), []);
  const { data, error, reload } = useResource(charger);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  return (
    <>
      {/* Une nouvelle version remonte le formulaire avec le réglage enregistré. */}
      <Reglage key={data.version ?? "aucune"} vue={data} onEnregistre={reload} />
      <Registre vue={data} />
      <Versions vue={data} />
    </>
  );
}

function Reglage({ vue, onEnregistre }: { vue: Vue; onEnregistre: () => void }) {
  const [r, setR] = useState<ReglageParrainage>(vue.reglage);
  const [confirmer, setConfirmer] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const v = validerReglageParrainage(r);
  const fautes = "fautes" in v ? v.fautes : [];
  const change = JSON.stringify(r) !== JSON.stringify(vue.reglage);
  const ouvre = r.ouvert && !vue.reglage.ouvert;

  async function enregistrer() {
    if (occupe || fautes.length) return;
    setOccupe(true);
    setMessage(null);
    try {
      await api("/v1/admin/vue/reglages/parrainage", { method: "POST", body: r });
      setMessage({ ok: true, texte: r.ouvert ? "Enregistré : le programme est ouvert." : "Enregistré : le programme reste fermé." });
      setConfirmer(false);
      onEnregistre();
    } catch (x) {
      setMessage({ ok: false, texte: `Rien n'est changé : ${messageErreur(x)}` });
    } finally {
      setOccupe(false);
    }
  }

  const type = r.recompense.type;
  const b = BORNES_PARRAINAGE[type];
  const nombre = (texte: string) => (texte.trim() === "" ? Number.NaN : Number(texte.replace(",", ".")));

  return (
    <Card className="flex flex-col gap-4 p-4">
      <SectionTitle>Le programme</SectionTitle>
      <p className="text-[16px]">
        Le programme est <strong>{vue.reglage.ouvert ? "ouvert" : "fermé"}</strong>
        {vue.version === null ? " (rien n'a encore été réglé)." : ` (version ${vue.version}, du ${quand(vue.le ?? "")}).`}
      </p>
      <p className="text-[15px] text-muted">
        Fermé, rien ne se calcule, rien ne s&apos;affiche aux artisans, rien ne s&apos;envoie ni ne se verse : seul le registre se remplit. Ouvrir ne verse encore rien : la récompense se code au moment de l&apos;ouverture, sur ce registre.
      </p>

      <label className="flex min-h-11 items-center gap-3 text-[16px] font-semibold">
        <input type="checkbox" className="size-5 accent-accent" checked={r.ouvert} onChange={(e) => setR({ ...r, ouvert: e.target.checked })} />
        Programme ouvert
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[16px] font-semibold">Récompense du parrain</legend>
        <div className="flex flex-wrap gap-2">
          {(["mois_offerts", "prime", "pourcentage"] as const).map((t) => (
            <label key={t} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-[15px] ${type === t ? "border-accent font-semibold" : "border-line"}`}>
              <input
                type="radio"
                name="type"
                className="accent-accent"
                checked={type === t}
                onChange={() => setR({ ...r, recompense: { ...r.recompense, type: t, valeur: BORNES_PARRAINAGE[t].min, duree: t === "pourcentage" ? "12_mois" : "une_fois" } })}
              />
              {t === "mois_offerts" ? "Mois offerts" : t === "prime" ? "Prime en euros" : "Pourcentage"}
            </label>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-[15px]">
          <span>
            Montant ({UNITE[type]}, de {b.min} à {b.max})
          </span>
          <input
            className={`${INPUT} max-w-40`}
            inputMode="decimal"
            value={Number.isNaN(r.recompense.valeur) ? "" : String(r.recompense.valeur).replace(".", ",")}
            onChange={(e) => setR({ ...r, recompense: { ...r.recompense, valeur: nombre(e.target.value) } })}
          />
        </label>
        {type === "pourcentage" ? (
          <label className="flex flex-col gap-1 text-[15px]">
            <span>Pendant</span>
            <select className={`${INPUT} max-w-56`} value={r.recompense.duree} onChange={(e) => setR({ ...r, recompense: { ...r.recompense, duree: e.target.value as ReglageParrainage["recompense"]["duree"] } })}>
              <option value="12_mois">12 mois</option>
              <option value="24_mois">24 mois</option>
            </select>
          </label>
        ) : (
          <p className="text-[15px] text-muted">Donnée une seule fois par filleul.</p>
        )}
        <label className="flex flex-col gap-1 text-[15px]">
          <span>Abonnements qui comptent</span>
          <select className={`${INPUT} max-w-56`} value={r.recompense.abonnements} onChange={(e) => setR({ ...r, recompense: { ...r.recompense, abonnements: e.target.value as ReglageParrainage["recompense"]["abonnements"] } })}>
            <option value="les_deux">Mensuel et annuel</option>
            <option value="mensuel">Mensuel seulement</option>
            <option value="annuel">Annuel seulement</option>
          </select>
        </label>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[16px] font-semibold">Conditions</legend>
        {(
          [
            ["moisOffertsFilleul", "Mois offerts au filleul (0 : rien)"],
            ["delaiJours", "Délai avant validation, en jours"],
            ["paiementsMinimum", "Paiements du filleul avant la récompense"],
            ["plafondParAn", "Plafond par parrain et par an (0 : sans limite)"],
          ] as const
        ).map(([cle, texte]) => {
          const valeur = cle === "moisOffertsFilleul" ? r.moisOffertsFilleul : r.conditions[cle];
          return (
            <label key={cle} className="flex flex-col gap-1 text-[15px]">
              <span>{texte}</span>
              <input
                className={`${INPUT} max-w-40`}
                inputMode="numeric"
                value={Number.isNaN(valeur) ? "" : String(valeur)}
                onChange={(e) => {
                  const n = nombre(e.target.value);
                  setR(cle === "moisOffertsFilleul" ? { ...r, moisOffertsFilleul: n } : { ...r, conditions: { ...r.conditions, [cle]: n } });
                }}
              />
            </label>
          );
        })}
        <label className="flex min-h-11 items-center gap-3 text-[15px]">
          <input type="checkbox" className="size-5 accent-accent" checked={r.conditions.siretVerifie} onChange={(e) => setR({ ...r, conditions: { ...r.conditions, siretVerifie: e.target.checked } })} />
          SIRET vérifié obligatoire (parrain et filleul)
        </label>
      </fieldset>

      {fautes.length ? (
        <ul role="alert" className="flex flex-col gap-1 text-[15px] font-semibold text-danger">
          {fautes.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px]">
          En clair : <strong>{phraseRecompense(r)}</strong>
        </p>
      )}

      {confirmer ? (
        <div role="alertdialog" aria-label="Ouvrir le programme ?" className="flex flex-col gap-2 rounded-xl bg-warn-bg p-3">
          <p className="text-[15px] font-semibold text-warn">Ouvrir le programme de parrainage ? Les paiements des filleuls seront notés avec cette version.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void enregistrer()} disabled={occupe}>
              Oui, ouvrir
            </Button>
            <Button variant="secondary" onClick={() => setConfirmer(false)} disabled={occupe}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <Button className={ENREGISTRER_VISIBLE} pending={occupe} disabled={!change || fautes.length > 0} onClick={() => (ouvre ? setConfirmer(true) : void enregistrer())}>
          Enregistrer une nouvelle version
        </Button>
      )}
      {message ? (
        <p role={message.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>
          {message.texte}
        </p>
      ) : null}
    </Card>
  );
}

function Registre({ vue }: { vue: Vue }) {
  return (
    <section className="flex flex-col gap-2" aria-labelledby="t-registre">
      <h2 id="t-registre" className="text-[20px] font-extrabold">
        Registre des parrainages
      </h2>
      <p className="text-[16px]">
        <strong className="tabular-nums">{vue.chiffres.filleuls}</strong> filleul{vue.chiffres.filleuls > 1 ? "s" : ""}, dont{" "}
        <strong className="tabular-nums">{vue.chiffres.filleulsPayants}</strong> payant{vue.chiffres.filleulsPayants > 1 ? "s" : ""}.
      </p>
      {vue.registre.length === 0 ? (
        <p className="text-[15px] text-muted">Aucun paiement de filleul pour l&apos;instant.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {vue.registre.map((l, i) => (
            <li key={i}>
              <Card className="flex flex-col gap-0.5 p-4 text-[15px]">
                <span className="font-semibold break-all">
                  {l.parrain} → {l.filleul}
                </span>
                <span>
                  {l.nature === "remboursement"
                    ? `Remboursement de ${euros(l.ttcCentimes)} TTC`
                    : `${l.rang === 1 ? "Premier paiement" : `Paiement n° ${l.rang ?? "?"}`} · ${l.periodicite === "annuel" ? "annuel" : "mensuel"}${l.tarif === "lancement" ? " (lancement)" : ""} · ${euros(l.htCentimes ?? l.ttcCentimes)}${l.htCentimes !== null ? " HT" : " TTC"}`}
                </span>
                <span className="text-muted">
                  {quand(l.le)} · {l.reglageVersion === null ? "aucun réglage" : `version ${l.reglageVersion}`} · programme {l.programmeOuvert ? "ouvert" : "fermé"}
                </span>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Versions({ vue }: { vue: Vue }) {
  if (!vue.versions.length) return null;
  return (
    <section className="flex flex-col gap-2" aria-labelledby="t-versions">
      <h2 id="t-versions" className="text-[20px] font-extrabold">
        Versions du réglage
      </h2>
      <ul className="flex flex-col gap-2">
        {vue.versions.map((v) => (
          <li key={v.version}>
            <Card className="flex flex-col gap-0.5 p-4 text-[15px]">
              <span className="font-semibold">
                Version {v.version} · {v.ouvert ? "ouvert" : "fermé"} · {quand(v.le)}
              </span>
              <span>{v.phrase}</span>
              {v.auteur ? <span className="text-muted break-all">{v.auteur}</span> : null}
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
