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
/** Durée de l'entrée des deux appareils, avant que les modèles défilent. */
const ENTREE_SITE = 1700;

export function SitesDefilants() {
  const [ref, aLEcran] = useALEcran<HTMLDivElement>();
  const [i, setI] = useState(0);
  // L'ENTRÉE AU DÉFILEMENT (Greg, 12 décembre 2026, dossier « MOBIIZ_Animation ») : la première fois que la scène
  // arrive à l'écran, l'ordinateur entre, puis le téléphone ; la notification se pose ensuite ; les modèles ne
  // défilent qu'une fois les deux appareils en place. Sous « réduire les animations » : tout est déjà là.
  const [vu, setVu] = useState(false);
  const [pret, setPret] = useState(false);
  const [arret, setArret] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setVu(true);
        io.disconnect();
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  useEffect(() => {
    if (!vu) return;
    const t = window.setTimeout(() => setPret(true), animationsReduites() ? 0 : ENTREE_SITE);
    return () => window.clearTimeout(t);
  }, [vu]);
  useEffect(() => {
    if (!aLEcran || !pret || arret || animationsReduites()) return;
    const m = window.setInterval(() => setI((x) => (x + 1) % MODELES_LANDING.length), PAS_SITE);
    return () => window.clearInterval(m);
  }, [aLEcran, pret, arret]);
  return (
    <div ref={ref} className="mz4-sites">
      {/* LA SCÈNE : sur le fond noir de la section, un ordinateur portable entier de biais et, devant à gauche, un iPhone
          détaillé. Les deux montrent le même vrai modèle de site, en même temps. */}
      <div className={`mz6-scene${vu ? " vu" : ""}`}>
        <div className="mz7-mac">
          <div className="mz7-mac-capot">
            <span className="mz7-camera" aria-hidden="true" />
            <figure className="mz6-ecran">
              {MODELES_LANDING.map((m, k) => (
                // eslint-disable-next-line @next/next/no-img-element -- vraies captures, deux tailles en srcset
                <img
                  key={m.id}
                  className={k === i ? "on" : ""}
                  src={`/landing/v5/site-${m.id}-ordi-640.webp`}
                  srcSet={`/landing/v5/site-${m.id}-ordi-640.webp 640w, /landing/v5/site-${m.id}-ordi-1100.webp 1100w`}
                  sizes="(max-width: 900px) 80vw, 620px"
                  alt={k === i ? `Exemple : le site d'une entreprise de couverture, modèle ${m.nom}, sur ordinateur.` : ""}
                  aria-hidden={k === i ? undefined : true}
                  width={640}
                  height={400}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </figure>
          </div>
          <div className="mz7-mac-socle" aria-hidden="true">
            <span />
          </div>
        </div>
        <div className="mz7-ombre-mac" aria-hidden="true" />
        <figure className="mz6-tel">
          <span className="mz7-bouton b1" aria-hidden="true" />
          <span className="mz7-bouton b2" aria-hidden="true" />
          <span className="mz7-bouton b3" aria-hidden="true" />
          <span className="mz7-bouton b4" aria-hidden="true" />
          <div className="mz6-tel-vitre">
            <div className="mz7-etat" aria-hidden="true">
              <span>9:41</span>
              <span className="mz7-ilot" />
              <span className="mz7-icones">
                <svg viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
                <svg viewBox="0 0 26 12" fill="none"><rect x="0.6" y="0.6" width="22" height="10.8" rx="3.2" stroke="currentColor" strokeWidth="1.2" opacity=".45" /><rect x="2.2" y="2.2" width="17" height="7.6" rx="2" fill="currentColor" /><rect x="23.8" y="4" width="1.6" height="4" rx="0.8" fill="currentColor" opacity=".45" /></svg>
              </span>
            </div>
            <div className="mz7-site">
              {MODELES_LANDING.map((m, k) => (
                // eslint-disable-next-line @next/next/no-img-element -- vraies captures, deux tailles en srcset
                <img
                  key={m.id}
                  className={k === i ? "on" : ""}
                  src={`/landing/v5/site-${m.id}-tel-240.webp`}
                  srcSet={`/landing/v5/site-${m.id}-tel-240.webp 240w, /landing/v5/site-${m.id}-tel-420.webp 420w`}
                  sizes="(max-width: 900px) 30vw, 180px"
                  alt={k === i ? `Le même site, modèle ${m.nom}, sur téléphone.` : ""}
                  aria-hidden={k === i ? undefined : true}
                  width={240}
                  height={519}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </div>
        </figure>
        <div className="mz7-carte" aria-hidden="true">
          <span className="mz7-carte-ico">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
          </span>
          <span className="mz7-carte-txt">
            <b>Nouvelle demande de devis</b>
            Depuis ton site pro
          </span>
          <span className="mz7-carte-point" />
        </div>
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
