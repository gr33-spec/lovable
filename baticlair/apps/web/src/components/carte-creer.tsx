"use client";

import { CONSENTEMENT_MISSIONS, FICHE_MISSIONS } from "@baticlair/domain";
import { Briefcase, Check, ChevronLeft, ClipboardList, Info, Users, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, messageErreur } from "@/lib/api";
import { useTheme } from "@/lib/theme";

interface Tuile {
  href: string;
  titre: string;
  sous: string;
  Icone: LucideIcon;
  /** Missions fermée (Greg, 12 décembre 2026) : la tuile reste, avec « Bientôt disponible », et ouvre la fiche. */
  bientot?: boolean;
}

/**
 * LA CARTE DU ＋ (Greg, 18 novembre 2026, navigation définitive du téléphone) : trois grandes tuiles pour créer.
 * « Nouveau quantitatif » ouvre la création ; « Besoin groupé », « Publier un besoin groupé » ; « Mission », l'écran
 * Missions quand Mission est ouverte par l'admin. RÈGLE CHANGÉE (Greg, 12 décembre 2026) : avant, fermée, la tuile Mission
 * n'existait pas (7 décembre) → elle reste, avec « Bientôt disponible », et ouvre une fiche courte (ce que c'est, ⓘ,
 * « Préviens-moi à l'ouverture », « Fermer »), jamais l'écran Missions. Fond voilé avec un
 * léger flou (clair ou sombre selon le thème), la carte monte en douceur, le ＋ de la barre tourne en croix. Elle se ferme
 * par la croix, le voile, Échap ou le bouton retour du téléphone.
 */
export function CarteCreer({ missions, groupe, onFermer }: { missions: boolean; groupe: boolean; onFermer: () => void }) {
  const router = useRouter();
  const theme = useTheme();
  const premier = useRef<HTMLButtonElement>(null);
  const historique = useRef(false);
  const [fiche, setFiche] = useState(false);

  useEffect(() => {
    premier.current?.focus();
    // Le bouton retour du téléphone ferme la carte au lieu de quitter l'écran.
    window.history.pushState({ carteCreer: true }, "");
    historique.current = true;
    const retour = () => {
      historique.current = false;
      onFermer();
    };
    const touche = (e: KeyboardEvent) => e.key === "Escape" && fermer();
    window.addEventListener("popstate", retour);
    window.addEventListener("keydown", touche);
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", retour);
      window.removeEventListener("keydown", touche);
      document.body.style.overflow = avant;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Fermer : on retire l'étape ajoutée à l'historique (le retour du navigateur referme alors la carte). */
  function fermer() {
    if (historique.current) window.history.back();
    else onFermer();
  }
  /** Ouvrir une tuile : l'écran remplace l'étape de la carte, le retour ramène à l'écran d'avant. */
  function ouvrir(href: string, bientot?: boolean) {
    if (bientot) return setFiche(true);
    historique.current = false;
    router.replace(href);
    onFermer();
  }

  const tuiles: Tuile[] = [
    { href: "/chantiers/nouveau", titre: "Nouveau quantitatif", sous: "Faire une liste de matériaux", Icone: ClipboardList },
    ...(groupe ? [{ href: "/achats-groupes/publier", titre: "Besoin groupé", sous: "Acheter à plusieurs, moins cher", Icone: Users }] : []),
    { href: "/missions", titre: "Mission", sous: "Trouver ou proposer du renfort", Icone: Briefcase, bientot: !missions },
  ];
  const sombre = theme !== "clair";
  return (
    <div
      className={`fixed top-0 left-0 z-[29] flex h-[100dvh] w-full items-end justify-center backdrop-blur-md lg:hidden ${sombre ? "bg-black/55" : "bg-[rgba(251,248,243,0.6)]"}`}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) fermer();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={fiche ? FICHE_MISSIONS.titre : "Créer"}
        className="carte-creer-monte mx-3 flex w-full max-w-md flex-col gap-2.5 rounded-[28px] bg-surface p-3 text-ink shadow-float ring-1 ring-line"
        style={{ marginBottom: "calc(var(--nav-space) + 12px)" }}
      >
        {fiche ? (
          <FicheMissions onRetour={() => setFiche(false)} onFermer={fermer} />
        ) : (
          <>
        <div className="flex items-center justify-between px-2 pt-1">
          <p className="text-[18px] font-extrabold">Créer</p>
          <button type="button" onClick={fermer} aria-label="Fermer" className="pressable grid size-11 place-items-center rounded-full bg-(--voile-3)">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {tuiles.map((t, i) => (
          <button
            key={t.href}
            ref={i === 0 ? premier : undefined}
            type="button"
            onClick={() => ouvrir(t.href, t.bientot)}
            className={`pressable flex min-h-[76px] items-center gap-4 rounded-[20px] bg-ground px-4 py-3 text-left ring-1 ring-line`}
          >
            <span aria-hidden="true" className={`grid size-12 shrink-0 place-items-center rounded-full ${t.bientot ? "bg-(--voile-3) text-ink" : "bg-accent text-on-accent"}`}>
              <t.Icone size={23} strokeWidth={2.3} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex flex-wrap items-center gap-2 text-[17px] leading-tight font-extrabold">
                {t.titre}
                {t.bientot ? <span className="rounded-full bg-accent/25 px-2 py-0.5 text-[12px] font-bold text-ink ring-1 ring-accent/60">{FICHE_MISSIONS.badge}</span> : null}
              </span>
              <span className="text-[14px] leading-snug text-muted">{t.sous}</span>
            </span>
          </button>
        ))}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * LA FICHE « MISSIONS, BIENTÔT DISPONIBLE » (Greg, 12 décembre 2026) : trois lignes, un ⓘ, « Préviens-moi à
 * l'ouverture » (liste d'attente en un toucher, la phrase du choix écrite dessous) et « Fermer ». Rien d'autre de Missions
 * n'est accessible tant que l'admin ne l'a pas ouverte.
 */
function FicheMissions({ onRetour, onFermer }: { onRetour: () => void; onFermer: () => void }) {
  const [info, setInfo] = useState(false);
  const [inscrit, setInscrit] = useState<boolean | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const bouton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    bouton.current?.focus();
    let vivant = true;
    api<{ missions?: { inscrit: boolean } }>("/v1/communaute")
      .then((r) => vivant && setInscrit(!!r.missions?.inscrit))
      .catch(() => vivant && setInscrit(false));
    return () => {
      vivant = false;
    };
  }, []);

  async function prevenir() {
    setEnvoi(true);
    setErreur(null);
    try {
      const r = await api<{ inscrit: boolean }>("/v1/communaute/missions", { method: "POST", body: { consentement: true } });
      setInscrit(r.inscrit);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 px-1 pb-1">
      <div className="flex items-center justify-between gap-2 pt-1">
        <button type="button" onClick={onRetour} aria-label="Retour à Créer" className="pressable grid size-11 place-items-center rounded-full bg-(--voile-3)">
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <p className="text-[20px] font-extrabold">{FICHE_MISSIONS.titre}</p>
          <span className="rounded-full bg-accent/25 px-2 py-0.5 text-[12px] font-bold text-ink ring-1 ring-accent/60">{FICHE_MISSIONS.badge}</span>
        </div>
        <button
          type="button"
          onClick={() => setInfo((v) => !v)}
          aria-expanded={info}
          aria-controls="fiche-missions-info"
          aria-label="En savoir plus sur Missions"
          className="pressable grid size-11 place-items-center rounded-full text-muted"
        >
          <Info size={20} aria-hidden="true" />
        </button>
      </div>
      <ul className="flex flex-col gap-1.5 rounded-[20px] bg-ground px-4 py-3.5 text-[16px] leading-snug ring-1 ring-line">
        {FICHE_MISSIONS.lignes.map((l, i) => (
          <li key={l} className={i === FICHE_MISSIONS.lignes.length - 1 ? "pt-1 text-[14px] text-muted" : "font-semibold"}>
            {l}
          </li>
        ))}
      </ul>
      {info ? (
        <p id="fiche-missions-info" className="rounded-[16px] bg-(--voile-3) px-4 py-3 text-[14px] leading-snug">
          {FICHE_MISSIONS.info}
        </p>
      ) : null}
      {inscrit ? (
        <p role="status" className="flex min-h-[52px] items-center gap-2.5 rounded-full bg-ground px-4 text-[15px] font-semibold ring-1 ring-line">
          <Check size={20} strokeWidth={2.6} aria-hidden="true" className="shrink-0" />
          {FICHE_MISSIONS.confirmation}
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <button
            ref={bouton}
            type="button"
            onClick={prevenir}
            disabled={envoi || inscrit === null}
            className="pressable min-h-[52px] rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent disabled:opacity-60"
          >
            {envoi ? "Un instant…" : FICHE_MISSIONS.bouton}
          </button>
          <p className="px-2 text-center text-[12px] leading-snug text-muted">{CONSENTEMENT_MISSIONS.texte}</p>
        </div>
      )}
      {erreur ? (
        <p role="alert" className="px-2 text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <button type="button" onClick={onFermer} className="pressable min-h-[48px] rounded-full bg-(--voile-3) px-5 text-[15px] font-bold">
        {FICHE_MISSIONS.fermer}
      </button>
    </div>
  );
}
