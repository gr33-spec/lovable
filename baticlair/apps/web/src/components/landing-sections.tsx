"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * LES TROIS PILIERS QUI BOUGENT (Greg, 12 décembre 2026, refonte ciblée de la landing) : la liste de matériaux tirée d'un
 * devis, le site pro sur un ordinateur et un téléphone, et le « Préviens-moi » de Missions (bientôt disponible).
 *
 * Règles communes : une animation ne part qu'à l'écran et se met en pause dès qu'elle en sort (`useALEcran`) ; sous
 * « réduire les animations », l'état final d'emblée, sans minuterie. Rien de vidéo, rien d'extérieur : HTML, CSS et les
 * vraies captures de `public/landing/v5/`. Les styles sont dans `app/(public)/decouvrir/premium.css` (`.mz4-…`).
 */

function animationsReduites() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Vrai tant que l'élément est (au moins un peu) à l'écran. */
function useALEcran<T extends Element>() {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible] as const;
}

/* 1. TON DEVIS DEVIENT TA DEMANDE DE PRIX : `scene-devis.tsx` (une caméra continue, image par image). */

/* ------------------------------------------------------------------------------------------------------------------ */
/* 2. TON SITE PRO                                                                                                      */
/* ------------------------------------------------------------------------------------------------------------------ */

/** Cinq vrais modèles de Mon site, avec une entreprise de démonstration (captures de l'app, `public/landing/v5/`). */
export const MODELES_LANDING = [
  { id: "horizon", nom: "Horizon" },
  { id: "heritage", nom: "Héritage" },
  { id: "atelier", nom: "Original" },
  { id: "impact", nom: "Impact" },
  { id: "relief", nom: "Relief" },
] as const;
const PAS_SITE = 3000;
/** La notification « Nouvelle demande de devis » arrive sur le téléphone pendant ces modèles-là. */
const NOTIF_SUR = new Set([1, 3]);

export function SitesDefilants() {
  const [ref, aLEcran] = useALEcran<HTMLDivElement>();
  const [i, setI] = useState(0);
  const [notifPour, setNotifPour] = useState(-1);
  const notif = notifPour === i;
  const [arret, setArret] = useState(false);
  useEffect(() => {
    if (!aLEcran || arret || animationsReduites()) return;
    const m = window.setInterval(() => setI((x) => (x + 1) % MODELES_LANDING.length), PAS_SITE);
    return () => window.clearInterval(m);
  }, [aLEcran, arret]);
  useEffect(() => {
    if (!NOTIF_SUR.has(i) || animationsReduites()) return;
    const t = window.setTimeout(() => setNotifPour(i), 700);
    return () => window.clearTimeout(t);
  }, [i]);
  return (
    <div ref={ref} className="mz4-sites">
      {/* La scène (Greg, 12 décembre 2026, d'après la carte « Mon site » de l'accueil) : le téléphone devant, à gauche, et un
          grand écran à bord fin derrière, qui déborde du cadre ; fond sombre et chaud, une lumière jaune derrière. */}
      <div className="mz6-scene">
        <div className="mz6-lueur" aria-hidden="true" />
        <figure className="mz6-ecran">
          <div className="mz6-ecran-vitre">
            {MODELES_LANDING.map((m, k) => (
              // eslint-disable-next-line @next/next/no-img-element -- vraies captures, deux tailles en srcset
              <img
                key={m.id}
                className={k === i ? "on" : ""}
                src={`/landing/v5/site-${m.id}-ordi-640.webp`}
                srcSet={`/landing/v5/site-${m.id}-ordi-640.webp 640w, /landing/v5/site-${m.id}-ordi-1100.webp 1100w`}
                sizes="(max-width: 900px) 96vw, 700px"
                alt={k === i ? `Exemple : le site d'une entreprise de couverture, modèle ${m.nom}, sur ordinateur.` : ""}
                aria-hidden={k === i ? undefined : true}
                width={640}
                height={400}
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
        </figure>
        <figure className="mz6-tel">
          <div className="mz6-tel-vitre">
            <span className="mz6-ilot" aria-hidden="true" />
            {MODELES_LANDING.map((m, k) => (
              // eslint-disable-next-line @next/next/no-img-element -- vraies captures, deux tailles en srcset
              <img
                key={m.id}
                className={k === i ? "on" : ""}
                src={`/landing/v5/site-${m.id}-tel-240.webp`}
                srcSet={`/landing/v5/site-${m.id}-tel-240.webp 240w, /landing/v5/site-${m.id}-tel-420.webp 420w`}
                sizes="(max-width: 900px) 34vw, 220px"
                alt={k === i ? `Le même site, modèle ${m.nom}, sur téléphone.` : ""}
                aria-hidden={k === i ? undefined : true}
                width={240}
                height={519}
                loading="lazy"
                decoding="async"
              />
            ))}
            <div className={`mz4-notif${notif ? " on" : ""}`} aria-hidden="true">
              <span className="mz4-notif-ico">M</span>
              <span>
                <b>Nouvelle demande de devis</b>
                Réfection de toiture à Ploubazlanec
              </span>
            </div>
          </div>
        </figure>
      </div>
      <div className="mz4-modele">
        Modèle <b>{MODELES_LANDING[i]!.nom}</b>
        <span className="mz4-points">
          {MODELES_LANDING.map((m, k) => (
            <button
              key={m.id}
              type="button"
              className={k === i ? "on" : ""}
              aria-label={`Voir le modèle ${m.nom}`}
              aria-pressed={k === i}
              onClick={() => {
                setArret(true);
                setI(k);
              }}
            />
          ))}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* 3. MISSIONS : « PRÉVIENS-MOI »                                                                                       */
/* ------------------------------------------------------------------------------------------------------------------ */

/**
 * Missions n'ouvre pas au lancement (Greg, 12 décembre 2026) : « Préviens-moi » inscrit l'e-mail sur la liste d'attente,
 * comme pour un métier pas encore ouvert (`POST /v1/public/liste-attente`, « métier » `missions`, case cochée par le
 * visiteur). Rien d'autre : ni compte, ni département obligatoire.
 */
export function PrevenirMissions() {
  const [ouvert, setOuvert] = useState(false);
  const [email, setEmail] = useState("");
  const [etat, setEtat] = useState<"saisie" | "envoi" | "fait" | "erreur" | "email">("saisie");
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ouvert) champ.current?.focus();
  }, [ouvert]);
  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setEtat("email");
    setEtat("envoi");
    try {
      const r = await fetch("/v1/public/liste-attente", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), metier: "missions", source: "landing-missions", consentement: true }),
      });
      setEtat(r.ok ? "fait" : "erreur");
    } catch {
      setEtat("erreur");
    }
  }
  if (etat === "fait")
    return (
      <p className="mz4-prevenir-fait" role="status">
        C&apos;est noté. On t&apos;écrit dès que Missions ouvre.
      </p>
    );
  if (!ouvert)
    return (
      <button type="button" className="btn btn-outline mz4-prevenir-btn" onClick={() => setOuvert(true)}>
        Préviens-moi
      </button>
    );
  return (
    <form className="mz4-prevenir" onSubmit={envoyer} noValidate>
      <label htmlFor="email-missions">Ton e-mail, pour être prévenu de l&apos;ouverture</label>
      <div className="mz4-prevenir-ligne">
        <input
          ref={champ}
          id="email-missions"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (etat === "email" || etat === "erreur") setEtat("saisie");
          }}
          aria-invalid={etat === "email" || undefined}
          aria-describedby={etat === "email" || etat === "erreur" ? "email-missions-erreur" : undefined}
        />
        <button type="submit" className="btn btn-yellow" disabled={etat === "envoi"}>
          {etat === "envoi" ? "Envoi…" : "Me prévenir"}
        </button>
      </div>
      {etat === "email" ? (
        <p id="email-missions-erreur" className="mz4-prevenir-erreur">
          Vérifie ton adresse e-mail.
        </p>
      ) : etat === "erreur" ? (
        <p id="email-missions-erreur" className="mz4-prevenir-erreur">
          Ça n&apos;est pas passé. Réessaie dans un instant.
        </p>
      ) : null}
      <p className="mz4-prevenir-note">
        Ton e-mail sert uniquement à te prévenir de l&apos;ouverture.{" "}
        <Link href="/confidentialite">Confidentialité</Link>
      </p>
    </form>
  );
}
