"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { PHRASE_METIER_BIENTOT } from "../../../../packages/domain/src/inscription/metiers-ouverts";
import { Button, INPUT } from "@/components/ui";
import { DEPARTEMENTS_INSCRIPTION, METIERS_INSCRIPTION, type MetierInscription } from "@/lib/metiers-inscription";

/**
 * LE CHOIX DU MÉTIER À L'INSCRIPTION. RÈGLE CHANGÉE (Greg, 25 décembre 2026) : avant, tous les métiers se choisissaient, les
 * autres que la couverture avec « Mobiiz démarre avec les couvreurs » ; maintenant, SEULS LES MÉTIERS OUVERTS (dits par le
 * serveur, `useMetiersProposes`), et « Mon métier n'est pas là » qui laisse un e-mail, sans compte.
 */
export function ChoixMetier({ value, onChange, departement }: { value: string; onChange: (id: string) => void; departement: string }) {
  const ouverts = useMetiersProposes(departement);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-[14px] font-semibold">Ton métier</legend>
      {ouverts.map((m) => {
        const on = value === m.id;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(m.id)}
            className={`pressable flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left ${on ? "border-ink bg-ink text-white" : "border-line bg-surface text-ink"}`}
          >
            <span className={`grid size-6 shrink-0 place-items-center rounded-full border ${on ? "border-white bg-white text-ink" : "border-line"}`} aria-hidden="true">
              {on ? <Check size={15} strokeWidth={3} /> : null}
            </span>
            <span className="flex flex-col">
              <span className="text-[16px] font-bold">{m.nom}</span>
              <span className={`text-[13px] ${on ? "text-white/75" : "text-muted"}`}>{m.detail}</span>
            </span>
          </button>
        );
      })}
      <MetierAbsent departement={departement} source="inscription" />
    </fieldset>
  );
}

/** Les métiers que l'inscription propose dans ce département. En attendant la réponse, ou sans réponse : la couverture. */
export function useMetiersProposes(departement: string): readonly MetierInscription[] {
  const [ids, setIds] = useState<readonly string[]>(["roofing"]);
  useEffect(() => {
    let actif = true;
    fetch(`/v1/public/metiers${departement ? `?departement=${encodeURIComponent(departement)}` : ""}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ metiers: string[] }>) : null))
      .then((r) => {
        if (actif && r?.metiers.length) setIds(r.metiers);
      })
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [departement]);
  return METIERS_INSCRIPTION.filter((m) => ids.includes(m.id));
}

/** Le département de l'entreprise : rempli quand l'artisan l'a touché sur la carte d'une page régionale. */
export function ChampDepartement({ value, onChange, id = "departement" }: { value: string; onChange: (v: string) => void; id?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[14px] font-semibold">
        Ton département
      </label>
      <select
        id={id}
        name="departement"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-hint`}
        className={`${INPUT} appearance-auto`}
      >
        <option value="">Choisir…</option>
        {DEPARTEMENTS_INSCRIPTION.map((d) => (
          <option key={d.code} value={d.code}>
            {d.code} · {d.nom}
          </option>
        ))}
      </select>
      <p id={`${id}-hint`} className="text-[14px] text-muted">
        Pour te montrer les achats groupés près de chez toi.
      </p>
    </div>
  );
}

/**
 * « MON MÉTIER N'EST PAS LÀ » (25 décembre 2026) : un artisan d'un autre métier n'a pas d'impasse. « Ce métier arrive bientôt
 * sur Mobiiz », son e-mail, et rien d'autre : pas de compte, aucun nom de métier fermé.
 */
export function MetierAbsent({ departement, source }: { departement: string; source: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [email, setEmail] = useState("");
  const [etat, setEtat] = useState<"saisie" | "envoi" | "fait" | "erreur" | "email">("saisie");
  async function envoyer() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setEtat("email");
    setEtat("envoi");
    try {
      const r = await fetch("/v1/public/liste-attente", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: email.trim(), metier: "other", departement: departement || null, source, consentement: true }) });
      setEtat(r.ok ? "fait" : "erreur");
    } catch {
      setEtat("erreur");
    }
  }
  if (!ouvert) {
    return (
      <button type="button" onClick={() => setOuvert(true)} className="pressable inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-accent-text underline">
        Mon métier n’est pas là
      </button>
    );
  }
  return (
    <section aria-label="Mon métier n’est pas là" className="flex flex-col gap-3 rounded-[20px] border border-line bg-surface p-5 text-ink shadow-card">
      <p className="text-[17px] font-bold" role="status">
        {etat === "fait" ? "C’est noté, merci !" : PHRASE_METIER_BIENTOT}
      </p>
      {etat === "fait" ? (
        <p className="text-[15px] text-muted">On t’écrit dès que Mobiiz s’ouvre à d’autres métiers.</p>
      ) : (
        <>
          <label htmlFor="email-attente" className="text-[14px] font-semibold">
            Ton e-mail, pour être prévenu
          </label>
          <input
            id="email-attente"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (etat !== "envoi") setEtat("saisie");
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              void envoyer();
            }}
            aria-invalid={etat === "email" || undefined}
            className={`${INPUT} ${etat === "email" ? "border-danger" : ""}`}
          />
          {etat === "email" ? <p className="text-[14px] font-semibold text-danger">Vérifie ton adresse e-mail.</p> : null}
          {etat === "erreur" ? <p className="text-[14px] font-semibold text-danger">Ça n’est pas passé. Réessaie dans un instant.</p> : null}
          <p className="text-[13px] text-muted">
            Ton e-mail sert uniquement à te prévenir de l’ouverture.{" "}
            <Link href="/confidentialite" className="underline">
              Confidentialité
            </Link>
          </p>
          <Button type="button" variant="ink" pending={etat === "envoi"} onClick={() => void envoyer()}>
            Préviens-moi
          </Button>
        </>
      )}
    </section>
  );
}
