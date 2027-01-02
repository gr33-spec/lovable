"use client";

import { rafraichirPagePublique } from "@/components/page-entreprise/rafraichir";

/**
 * LES CARTES DU PROFIL (déplacées telles quelles de `app/(app)/compte/page.tsx`, Greg, 1er novembre 2026 : « Profil et
 * paramètres » devient un sommaire ; chaque carte vit dans sa rubrique, `app/(app)/compte/[rubrique]/page.tsx`).
 */

import { viderCacheAppareil } from "@/components/service-worker";
import { useEffect, useId, useState } from "react";
import { TradePicker } from "@/components/trade-picker";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
} from "@/components/ui";
import { api, ApiError, messageErreur } from "@/lib/api";
import { FAUTES_ENTREPRISE } from "@/lib/fr";
import { NOM_APP } from "@/lib/nom";
import { useSession } from "@/lib/session";
import Link from "next/link";

/**
 * Mes données (RGPD) : les emporter (un fichier), ou tout effacer. La suppression demande de
 * taper SUPPRIMER : rien ne part sur un appui distrait.
 */
export function MyData({ onDeleted, avecEmails = true }: { onDeleted: () => void; avecEmails?: boolean }) {
  const id = useId();
  const [exporting, setExporting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [word, setWord] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function download() {
    setExporting(true);
    setError(null);
    try {
      const data = await api<unknown>("/v1/me/export");
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `mobiiz-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setExporting(false);
    }
  }

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await api("/v1/me", {
        method: "DELETE",
        body: { confirm: word.trim().toUpperCase() },
      });
      await viderCacheAppareil();
      onDeleted();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
      setDeleting(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
        MES DONNÉES
      </h2>
      {error ? <ErrorNotice error={error} /> : null}
      <Button
        variant="secondary"
        pending={exporting}
        onClick={() => void download()}
      >
        Télécharger mes données
      </Button>
      <a
        href="/v1/me/export.pdf"
        download
        className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-accent-text"
      >
        En PDF
      </a>
      {avecEmails ? <EmailsActifs /> : null}
      <Link
        href="/confidentialite"
        className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-accent-text"
      >
        Ce que {NOM_APP} garde, et combien de temps
      </Link>
      {confirming ? (
        <div
          role="group"
          aria-label="Confirmer la suppression du compte"
          className="flex flex-col gap-3 rounded-2xl bg-danger-bg p-3"
        >
          <p className="text-sm font-semibold">
            Tout sera effacé : tes chantiers, tes devis, tes listes, tes
            fournisseurs. C&apos;est définitif. Télécharge tes données avant si
            tu veux les garder.
          </p>
          <label htmlFor={id} className="flex flex-col gap-1 text-sm font-bold">
            Tapez SUPPRIMER pour confirmer
            <input
              id={id}
              value={word}
              onChange={(e) => setWord(e.target.value)}
              autoComplete="off"
              className="min-h-12 rounded-xl border border-line bg-surface px-3 text-[16px] outline-none focus-visible:border-accent"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={deleting || word.trim().toUpperCase() !== "SUPPRIMER"}
              onClick={() => void remove()}
              className="pressable inline-flex min-h-11 items-center rounded-full bg-danger px-4 text-[14px] font-semibold text-white disabled:opacity-50"
            >
              {deleting ? "Suppression…" : "Supprimer définitivement"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="inline-flex min-h-11 items-center px-4 text-sm font-bold"
            >
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-danger"
        >
          Supprimer mon compte
        </button>
      )}
    </Card>
  );
}

interface MetierCouvert {
  metier: string;
  nom: string;
  etat: "brouillon" | "en validation" | "relu";
  source: "fiche" | "tiroir";
  ratios: number | null;
}

const ETATS: Record<MetierCouvert["etat"], { label: string; className: string }> = {
  relu: { label: "Relu par un artisan", className: "bg-ok-bg text-ok" },
  "en validation": { label: "En validation", className: "bg-warn-bg text-warn" },
  brouillon: { label: "Ratios en cours de validation", className: "bg-ground text-muted" },
};

/**
 * §52 (mission du fondateur, 2026-10-19) : les métiers que BatiClair sait lire et calculer, et l'état de chacun. Un
 * métier relu par un artisan perd la mention « Ratios en cours de validation » sur sa liste et chez le fournisseur.
 */
export function MetiersCard() {
  const [metiers, setMetiers] = useState<MetierCouvert[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  useEffect(() => {
    api<{ metiers: MetierCouvert[] }>("/v1/metiers").then(
      (r) => setMetiers(r.metiers),
      (e) => setError(e instanceof ApiError ? e : new ApiError("internal_error", 500)),
    );
  }, []);
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
        MÉTIERS COUVERTS
      </h2>
      <p className="text-sm text-muted">
        Les métiers dont {NOM_APP} sait lire le devis et calculer la liste.
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {/* Revue à froid (21 octobre) : vingt-cinq lignes « ratios en cours de validation » noyaient le compte ; la liste se replie. */}
      {metiers ? (
        <details className="group">
          <summary className="min-h-10 cursor-pointer list-none py-2 text-sm font-bold text-accent-text">
            <span className="group-open:hidden">{metiers.length > 1 ? `Voir les ${metiers.length} métiers` : "Voir le métier"}</span>
            <span className="hidden group-open:inline">Replier</span>
          </summary>
        <ul aria-label="Métiers couverts" className="flex flex-col divide-y divide-line">
          {metiers.map((m) => (
            <li key={m.metier} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0 text-sm font-bold">{m.nom}</span>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${ETATS[m.etat].className}`}>{ETATS[m.etat].label}</span>
            </li>
          ))}
        </ul>
        </details>
      ) : (
        // Lighthouse (CLS) : la place du bouton « Voir les N métiers » est réservée pendant le chargement.
        <p aria-busy="true" className="min-h-10 py-2" />
      )}
    </Card>
  );
}

/** Des essais faits au hasard ne doivent pas devenir des habitudes : on repart de zéro, les chantiers restent. */
export function MemoryCard() {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function forget() {
    setPending(true);
    setError(null);
    try {
      await api("/v1/memoire", { method: "DELETE" });
      setDone(true);
      setConfirming(false);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">
        {`Ce que ${NOM_APP} a appris`}
      </h2>
      <p className="text-sm text-muted">
        Pour t&apos;éviter de répondre deux fois aux mêmes questions, {NOM_APP} garde tes réponses habituelles et tes corrections. Ce ne sont jamais des règles techniques : tu vérifies toujours chaque liste. Tu peux tout remettre à zéro ; tes quantitatifs
        restent tels quels.
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {done ? (
        <p role="status" className="text-sm font-bold text-ok">
          C&apos;est effacé. Les prochains chantiers reposeront les questions.
        </p>
      ) : null}
      {confirming ? (
        <div
          role="group"
          aria-label="Confirmer l'effacement"
          className="flex gap-2"
        >
          <Button
            variant="secondary"
            pending={pending}
            onClick={() => void forget()}
          >
            Oui, tout effacer
          </Button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="inline-flex min-h-11 items-center px-4 text-sm font-bold"
          >
            Annuler
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDone(false);
            setConfirming(true);
          }}
          className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-accent-text"
        >
          Effacer ce que {NOM_APP} a appris
        </button>
      )}
    </Card>
  );
}

/** Métiers de l'entreprise : ils adaptent la lecture des prochains devis, rien d'autre ne change. */
export function TradesCard({ initial }: { initial: string[] }) {
  const { refresh } = useSession();
  const [trades, setTrades] = useState(initial);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const changed = [...trades].sort().join() !== [...initial].sort().join();

  async function save() {
    setPending(true);
    setError(null);
    try {
      const res = await api<{ trades: string[] }>("/v1/company/trades", {
        method: "PATCH",
        body: { trades },
      });
      setTrades(res.trades);
      setSaved(true);
      refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <TradePicker
        label="Tes métiers"
        value={trades}
        onChange={(v) => {
          setTrades(v);
          setSaved(false);
        }}
      />
      <p className="text-sm text-muted">
        {NOM_APP} s&apos;en sert pour mieux lire tes devis. S&apos;applique aux
        prochains devis déposés.
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {saved && !changed ? (
        <p role="status" className="text-sm font-semibold text-ok">
          Métiers enregistrés.
        </p>
      ) : null}
      {changed ? (
        <Button
          variant="secondary"
          pending={pending}
          onClick={() => void save()}
        >
          Enregistrer mes métiers
        </Button>
      ) : null}
    </Card>
  );
}

interface CompanyProfile {
  name: string;
  address: string | null;
  siret: string | null;
  phone: string | null;
  email: string | null;
  hasLogo: boolean;
  /** Le logo envoyé est celui de Mobiiz : jamais affiché (Greg, 6 décembre 2026). */
  logoMobiiz?: boolean;
}

/**
 * §45.2, §45.3 : les coordonnées et le logo de l'entreprise. Ils font l'en-tête de la demande de devis et la
 * signature du mail ; rien n'est à saisir au moment de l'envoi. Rien n'est obligatoire.
 */
/** Le logo se règle dans Profil › Apparence (et Mon site › Photos), avec le recadrage : jamais ici (Greg, 6 décembre 2026). */
export function CompanyProfileCard({ signatureName }: { signatureName: string }) {
  const { refresh } = useSession();
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [draft, setDraft] = useState({
    name: "",
    address: "",
    siret: "",
    phone: "",
    email: "",
  });
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const ids = {
    name: useId(),
    address: useId(),
    siret: useId(),
    phone: useId(),
    email: useId(),
  };

  useEffect(() => {
    void api<CompanyProfile>("/v1/company/profile").then((p) => {
      setProfile(p);
      setDraft({
        name: p.name,
        address: p.address ?? "",
        siret: p.siret ?? "",
        phone: p.phone ?? "",
        email: p.email ?? "",
      });
    });
  }, []);
  // Lighthouse (CLS) : la carte se dessine tout de suite, champs grisés, et se remplit sans décaler l'écran.
  const charge = profile !== null;
  const vu: CompanyProfile = profile ?? { name: "", address: null, siret: null, phone: null, email: null, hasLogo: false };
  const changed =
    charge &&
    (draft.name !== profile.name ||
    draft.address !== (profile.address ?? "") ||
    draft.siret !== (profile.siret ?? "") ||
    draft.phone !== (profile.phone ?? "") ||
      draft.email !== (profile.email ?? ""));
  const set =
    (key: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement>) => {
      setDraft({ ...draft, [key]: e.target.value });
      setSaved(false);
      if (key === "siret" || key === "email") setFautes((f) => ({ ...f, [key]: undefined }));
    };
  // QUEL CHAMP, ET POURQUOI (recette « nouvel artisan », 25 décembre 2026 ; avant : « Un champ n'est pas correctement
  // rempli » en bas de la carte) : la phrase s'affiche sous le champ fautif, avant l'envoi comme au refus du serveur.
  const [fautes, setFautes] = useState<{ siret?: string; email?: string }>({});

  const [numeroAValider, setNumeroAValider] = useState<string | null>(null);
  async function save() {
    if (pending) return;
    const siret = draft.siret.replace(/\s/g, "");
    const relevees = {
      siret: siret && !/^\d{14}$/.test(siret) ? FAUTES_ENTREPRISE.siret : undefined,
      email: draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim()) ? FAUTES_ENTREPRISE.email : undefined,
    };
    setFautes(relevees);
    setError(null);
    if (relevees.siret || relevees.email) {
      document.getElementById(relevees.siret ? ids.siret : ids.email)?.focus();
      return;
    }
    setPending(true);
    try {
      const p = await api<CompanyProfile>("/v1/company/profile", {
        method: "PATCH",
        body: {
          name: draft.name,
          address: draft.address || null,
          siret: draft.siret || null,
          phone: draft.phone || null,
          email: draft.email || null,
        },
      });
      setProfile(p);
      setDraft({
        name: p.name,
        address: p.address ?? "",
        siret: p.siret ?? "",
        phone: p.phone ?? "",
        email: p.email ?? "",
      });
      setSaved(true);
      refresh();
      // Ma page Mobiiz : le téléphone et le nom du profil s'y lisent ; la page publique est régénérée tout de suite.
      void rafraichirPagePublique();
    } catch (e) {
      // Un numéro validé par SMS ne change que par un code reçu sur le nouveau (Greg, 18 décembre 2026).
      if (e instanceof ApiError && e.reason === "telephone_a_valider") setNumeroAValider(draft.phone);
      else if (e instanceof ApiError && e.code === "validation_failed" && (e.champ === "siret" || e.champ === "email")) setFautes({ [e.champ]: FAUTES_ENTREPRISE[e.champ] });
      else setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }

  const signature = [
    [signatureName, vu.name].filter(Boolean).join(" "),
    vu.phone,
    vu.email,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Card
      id="coordonnees"
      className="flex scroll-mt-4 flex-col gap-3 p-4"
      aria-busy={!charge}
      // Entrée dans un des champs de la fiche enregistre (avant : il fallait aller chercher le bouton).
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing || !changed) return;
        if (!(e.target instanceof HTMLInputElement) || !Object.values(ids).includes(e.target.id)) return;
        e.preventDefault();
        void save();
      }}
    >
      <h2 className="text-[20px] font-extrabold">Mon entreprise</h2>
      <p className="text-[15px] text-muted">
        Une seule fiche : ton site, tes PDF et tes demandes aux négoces la reprennent. Un changement ici se voit partout.
      </p>
      <Field
        id={ids.name}
        disabled={!charge}
        label="Nom de l'entreprise"
        value={draft.name}
        onChange={set("name")}
        autoComplete="organization"
      />
      <Field
        id={ids.address}
        disabled={!charge}
        label="Adresse"
        value={draft.address}
        onChange={set("address")}
        autoComplete="street-address"
        placeholder="4 rue de Siam, 29200 Brest"
      />
      <Field
        id={ids.siret}
        disabled={!charge}
        label="SIRET"
        value={draft.siret}
        onChange={set("siret")}
        inputMode="numeric"
        placeholder="14 chiffres"
        error={fautes.siret}
      />
      <Field
        id={ids.phone}
        disabled={!charge}
        label="Téléphone"
        value={draft.phone}
        onChange={set("phone")}
        type="tel"
        autoComplete="tel"
      />
      {numeroAValider ? (
        <ValiderNouveauNumero
          telephone={numeroAValider}
          onValide={() => {
            setNumeroAValider(null);
            void save();
          }}
        />
      ) : null}
      <Field
        id={ids.email}
        disabled={!charge}
        label="E-mail"
        value={draft.email}
        onChange={set("email")}
        type="email"
        autoComplete="email"
        error={fautes.email}
      />
      <p className="rounded-2xl bg-ground px-3 py-2 text-sm">
        <span className="font-bold">Signature : </span>
        {signature}
      </p>
      {error ? <ErrorNotice error={error} /> : null}
      {saved && !changed ? (
        <p role="status" className="text-sm font-semibold text-ok">
          Enregistré : ton site, tes PDF et tes demandes sont à jour.
        </p>
      ) : null}
      {changed ? (
        <Button pending={pending} onClick={() => void save()}>
          Enregistrer
        </Button>
      ) : null}
    </Card>
  );
}

/**
 * « Ne plus recevoir ces e-mails » (RGPD, 24 octobre 2026) : le même réglage que le lien en bas de chaque e-mail. Coupés,
 * seuls les bons de commande partent encore.
 */
export function EmailsActifs() {
  const [actifs, setActifs] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api<{ actifs: boolean }>("/v1/me/emails")
      .then((r) => setActifs(r.actifs))
      .catch(() => setActifs(null));
  }, []);
  if (actifs === null) return null;
  async function changer(v: boolean) {
    setPending(true);
    setActifs(v);
    try {
      setActifs((await api<{ actifs: boolean }>("/v1/me/emails", { method: "PUT", body: { actifs: v } })).actifs);
    } catch {
      setActifs(!v);
    } finally {
      setPending(false);
    }
  }
  return (
    <label className="flex min-h-11 items-center gap-3 text-[15px]">
      <input type="checkbox" checked={actifs} disabled={pending} onChange={(e) => void changer(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
      Recevoir les e-mails de notification de {NOM_APP}
    </label>
  );
}

/** Changer un numéro déjà validé (Greg, 18 décembre 2026) : un code par SMS au nouveau numéro, puis l'enregistrement. */
function ValiderNouveauNumero({ telephone, onValide }: { telephone: string; onValide: () => void }) {
  const [envoye, setEnvoye] = useState<{ codeDeTest?: string } | null>(null);
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function recevoir() {
    setErreur(null);
    try {
      setEnvoye(await api<{ codeDeTest?: string }>("/v1/ag/telephone/code", { method: "POST", body: { telephone } }));
    } catch (e) {
      setErreur(messageErreur(e));
    }
  }
  async function valider() {
    setPending(true);
    setErreur(null);
    try {
      await api("/v1/ag/telephone", { method: "POST", body: { code } });
      onValide();
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div role="region" aria-label="Valider le nouveau numéro" className="flex flex-col gap-2 rounded-2xl border border-warn bg-warn-bg p-3">
      <p className="text-[15px] font-semibold">Ton numéro valide tes achats groupés. Pour le changer, entre le code reçu par SMS sur le nouveau numéro ({telephone}).</p>
      {envoye ? (
        <>
          <input aria-label="Code reçu par SMS" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="min-h-12 rounded-xl border border-line bg-surface px-3 text-[22px] font-extrabold tracking-[0.4em]" />
          {envoye.codeDeTest ? <p className="text-[13px] text-muted">Site de test : aucun SMS n&apos;est envoyé, le code est {envoye.codeDeTest}.</p> : null}
          <Button pending={pending} disabled={code.length !== 6} onClick={() => void valider()}>
            Valider le nouveau numéro
          </Button>
        </>
      ) : (
        <Button variant="secondary" onClick={() => void recevoir()}>
          Recevoir le code
        </Button>
      )}
      {erreur ? <p role="alert" className="text-[14px] font-semibold text-danger">{erreur}</p> : null}
    </div>
  );
}
