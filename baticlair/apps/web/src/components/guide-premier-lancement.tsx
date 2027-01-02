"use client";

import { ArrowRight, FileText, Globe, Users } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Logo } from "@/components/logo";
import { api } from "@/lib/api";
import { useOuvertureGroupe } from "@/lib/ag-v1";
import { etatGroupeCourt } from "@baticlair/domain";
import { useSession } from "@/lib/session";
import { figerLaPage } from "../lib/figer-page";

/** Le profil (« Revoir le guide ») rouvre le guide par cet événement, sans rien changer au compte. */
export const EVENEMENT_REVOIR_GUIDE = "mobiiz:revoir-guide";
export const revoirLeGuide = () => window.dispatchEvent(new Event(EVENEMENT_REVOIR_GUIDE));
/** Le guide fini sur ce navigateur (en plus de la note du compte, qui fait foi sur les autres appareils). */
const cleGuideVu = (userId: string) => `mobiiz.guideVu.${userId}`;
const dejaVuIci = (userId: string) => {
  try {
    return localStorage.getItem(cleGuideVu(userId)) === "1";
  } catch {
    return false;
  }
};

/**
 * LES ÉCRANS DE L'ONBOARDING (Greg, 7 décembre 2026, maquettes validées « MOBIIZ · Onboarding · 4 écrans validés ») :
 * RÈGLE CHANGÉE (Greg, 26 décembre 2026 : « le quantitatif en premier, le site en bonus, le groupé en dernier ») : Quantitatif,
 * Site web, Mission, Achats groupés (avant : Quantitatif, Achats groupés, Mission, Site web) ; le groupé dit son état. Textes repris mot pour mot des maquettes, en vrai texte ;
 * seule l'illustration est une image (découpée dans la maquette, WebP, une version téléphone et une version ordinateur).
 * Mission n'existe que si Mission est ouverte (interrupteur de l'admin) : sinon trois écrans, et les points suivent.
 */
interface Ecran {
  cle: "quantitatif" | "groupes" | "mission" | "site";
  titre: string;
  accent: string;
  texte: string;
  /** « Exemple fictif » sous l'illustration (les prix de l'écran 1, le site de l'écran 4). */
  exemple: boolean;
  /**
   * La légende à la place d'« Exemple fictif » (recette du 1er janvier 2027, G9) : l'image de l'écran 1 est une illustration
   * d'avant (« Comparer les offres », une liste de plaquiste) ; tant qu'elle n'est pas refaite, la légende dit ce qu'elle est.
   */
  legende?: string;
  mobile: { largeurs: number[]; ratio: number };
  pc: { largeurs: number[]; ratio: number };
}
const ECRANS: readonly Ecran[] = [
  {
    cle: "quantitatif",
    titre: "Ton quantitatif,",
    accent: "simple et rapide.",
    texte: "Importe ton devis, prends une photo de ta liste ou dicte tes besoins. Mobiiz t'aide à préparer ton quantitatif. Envoie tes demandes à plusieurs négoces, reçois toutes leurs réponses au même endroit.",
    exemple: true,
    legende: "Image d'illustration, exemple fictif d'un autre métier. Dans Mobiiz, tu lis les réponses de tes négoces au même endroit.",
    mobile: { largeurs: [480, 800, 1290], ratio: 1290 / 1150 },
    pc: { largeurs: [720, 1100, 1450], ratio: 1450 / 1270 },
  },
  {
    cle: "site",
    titre: "Ton site web,",
    accent: "à ton image.",
    texte: "Mobiiz crée ton site vitrine professionnel. Présente ton entreprise, tes réalisations et permets à tes clients de te contacter.",
    exemple: true,
    mobile: { largeurs: [480, 800, 1112], ratio: 1112 / 1656 },
    pc: { largeurs: [720, 1100, 1505], ratio: 1505 / 1001 },
  },
  {
    cle: "mission",
    titre: "Mission,",
    accent: "trouve un renfort ou propose ton aide.",
    texte: "Tu cherches un coup de main, ou tu as un créneau de libre ? Publie une mission ou indique tes disponibilités. Mobiiz met les artisans en relation.",
    exemple: false,
    mobile: { largeurs: [480, 800, 941], ratio: 941 / 800 },
    pc: { largeurs: [720, 935], ratio: 935 / 730 },
  },
  {
    cle: "groupes",
    titre: "Achats groupés,",
    accent: "plus on est, moins on paie.",
    texte: "Plusieurs artisans regroupent leurs besoins. Mobiiz additionne les volumes pour négocier ensemble de meilleures conditions d'achat.",
    exemple: false,
    mobile: { largeurs: [480, 800, 941], ratio: 941 / 850 },
    pc: { largeurs: [720, 865], ratio: 865 / 685 },
  },
];
export const ecransDuGuide = (missions: boolean) => ECRANS.filter((e) => missions || e.cle !== "mission");

const srcset = (cle: string, sorte: "mobile" | "pc", largeurs: number[]) => largeurs.map((w) => `/onboarding/${cle}-${sorte}-${w}.webp ${w}w`).join(", ");

/**
 * L'ONBOARDING DE LA PREMIÈRE CONNEXION (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, le « petit tour » en trois vignettes
 * blanches dessinées, « On fait un essai ? »). Plein écran noir #111111, jaune #FED206, le logo actuel de Mobiiz. Un seul
 * composant : sur téléphone, tout empilé ; sur ordinateur, le texte à gauche et l'illustration à droite. On fait glisser ou on
 * touche « Suivant » ; « Passer », discret, sur chaque écran. Après le dernier : « Par quoi tu veux commencer ? ».
 * À la première connexion seulement (après l'inscription `/commencer` aussi) : la fin est notée sur le compte
 * (`POST /v1/me/guide/vu`) et sur l'appareil ; il ne revient plus. « Revoir le guide » (Profil) le rouvre.
 * Il ne s'ouvre jamais tout seul dans « Mon site » (l'éditeur y prend tout l'écran) : il attend l'écran suivant.
 */
export function GuidePremierLancement() {
  const { me, features } = useSession();
  const userId = me.user.id;
  const [ouvert, setOuvert] = useState(false);
  const pathname = usePathname();
  // Il s'ouvre tout seul sur l'accueil seulement (Greg, 8 décembre 2026 ; avant : partout sauf Mon site, donc aussi par-dessus
  // « Nouveau quantitatif »). « Revoir le guide » l'ouvre où que l'on soit.
  const surAccueil = pathname === "/";

  useEffect(() => {
    const revoir = () => setOuvert(true);
    window.addEventListener(EVENEMENT_REVOIR_GUIDE, revoir);
    if (!surAccueil) return () => window.removeEventListener(EVENEMENT_REVOIR_GUIDE, revoir);
    const controle = new AbortController();
    // Fini sur ce navigateur juste avant un rechargement : la note du serveur n'est peut-être pas encore arrivée ; on la
    // renvoie, et le guide ne se rouvre pas.
    if (dejaVuIci(userId)) void api("/v1/me/guide/vu", { method: "POST" }).catch(() => undefined);
    else
      api<{ aMontrer: boolean }>("/v1/me/guide", { signal: controle.signal })
        .then((r) => {
          if (r.aMontrer && !dejaVuIci(userId)) setOuvert(true);
        })
        .catch(() => undefined);
    return () => {
      controle.abort();
      window.removeEventListener(EVENEMENT_REVOIR_GUIDE, revoir);
    };
  }, [userId, surAccueil]);

  const fermer = useCallback(() => {
    setOuvert(false);
    try {
      localStorage.setItem(cleGuideVu(userId), "1");
    } catch {
      // Sans stockage local, le serveur suffit.
    }
    void api("/v1/me/guide/vu", { method: "POST" }).catch(() => undefined);
  }, [userId]);

  if (!ouvert) return null;
  return <Onboarding fermer={fermer} missions={features.missions === true} />;
}

function Onboarding({ fermer, missions }: { fermer: () => void; missions: boolean }) {
  const ecrans = ecransDuGuide(missions);
  const total = ecrans.length;
  // L'état du groupé dans le département de l'artisan (Greg, 26 décembre 2026) : jamais un groupé actif là où il est fermé.
  const ouverture = useOuvertureGroupe();
  const etatGroupe = ouverture?.departement ? etatGroupeCourt(ouverture.ouvert) : null;
  // L'écran final (« Par quoi tu veux commencer ? ») est la dernière page de la piste ; il n'a pas de point.
  const pages = total + 1;
  const [page, setPage] = useState(0);
  const cadre = useRef<HTMLDivElement>(null);
  const piste = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    // Une vraie fenêtre : la page derrière est figée et inerte.
    const avant = figerLaPage();
    const derriere = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== cadre.current && !el.inert);
    for (const el of derriere) {
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
    }
    cadre.current?.focus();
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
    };
    window.addEventListener("keydown", touche);
    return () => {
      avant();
      for (const el of derriere) {
        el.inert = false;
        el.removeAttribute("aria-hidden");
      }
      window.removeEventListener("keydown", touche);
    };
  }, [fermer]);

  // Glissement natif (défilement accroché) ; « Suivant », les points et les flèches du clavier y mènent aussi.
  const aller = (n: number) => {
    const p = piste.current;
    const i = Math.max(0, Math.min(pages - 1, n));
    setPage(i);
    if (!p) return;
    const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    p.scrollTo({ left: i * p.clientWidth, behavior: doux ? "smooth" : "auto" });
  };
  const suivre = () => {
    const p = piste.current;
    if (!p || !p.clientWidth) return;
    const i = Math.round(p.scrollLeft / p.clientWidth);
    if (i !== page) setPage(i);
  };
  const commencer = (href: string | null) => {
    fermer();
    if (href) router.push(href);
  };

  return createPortal(
    <div
      ref={cadre}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenue sur Mobiiz"
      className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col bg-[#111111] text-white outline-none"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}
    >
      {/* Greg, 7 décembre 2026 : « Passer », discret, visible sur chaque écran (pas sur l'écran final, qui a son « Passer »). */}
      {page < total ? (
        <button type="button" onClick={fermer} className="absolute top-[max(8px,env(safe-area-inset-top))] right-[max(8px,env(safe-area-inset-right))] z-10 inline-flex min-h-11 items-center rounded-full px-4 text-[15px] font-semibold text-white/65 hover:text-white focus-visible:text-white">
          Passer
        </button>
      ) : null}
      <div
        ref={piste}
        onScroll={suivre}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") aller(page + 1);
          if (e.key === "ArrowLeft") aller(page - 1);
        }}
        aria-roledescription="carrousel"
        aria-label="Découvrir Mobiiz"
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {ecrans.map((e, i) => (
          <section
            key={e.cle}
            role="group"
            aria-roledescription="écran"
            aria-label={`${i + 1} sur ${total}`}
            aria-hidden={i !== page}
            inert={i !== page}
            className="flex h-full w-full shrink-0 snap-center flex-col overflow-y-auto px-5 pt-[clamp(12px,2.5dvh,28px)] pb-[clamp(12px,2dvh,24px)] lg:grid lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:items-center lg:gap-[clamp(32px,4vw,80px)] lg:overflow-hidden lg:px-[clamp(40px,5.5vw,104px)] lg:py-[clamp(32px,8dvh,96px)]"
          >
            <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
              <Logo fond="sombre" hauteur={34} className="h-[clamp(26px,4dvh,36px)] w-auto lg:h-[clamp(34px,5dvh,46px)]" />
              <h2 className="mt-[clamp(12px,2.4dvh,32px)] text-[clamp(28px,4.6dvh,44px)] leading-[1.04] font-extrabold tracking-[-0.035em] text-balance lg:text-[clamp(40px,3.9vw,62px)] lg:leading-[1.04]">
                <span className="block">{e.titre}</span>
                <span className="block text-[#FED206]">{e.accent}</span>
              </h2>
              <p className="mt-[clamp(10px,1.8dvh,24px)] max-w-[36ch] text-[clamp(15px,2.15dvh,19px)] leading-[1.45] text-white/85 lg:max-w-[44ch] lg:text-[clamp(17px,1.4vw,22px)] lg:leading-[1.5]">{e.texte}</p>
              {e.cle === "groupes" && etatGroupe ? (
                <p className="mt-3 inline-flex items-center rounded-full border border-white/25 px-3 py-1 text-[14px] font-semibold text-white/90" data-etat-groupe>
                  {etatGroupe}
                  {ouverture && !ouverture.ouvert && ouverture.ouverts.length ? ` · ouvert : ${ouverture.ouverts.map((o) => o.nom).join(", ")}` : ""}
                </p>
              ) : null}
              <div className="hidden w-full lg:mt-[clamp(28px,6dvh,72px)] lg:block">
                <Commandes page={i} total={total} aller={aller} />
              </div>
            </div>
            <figure className="mt-[clamp(10px,2dvh,24px)] flex min-h-[140px] flex-1 flex-col items-center justify-center gap-2 lg:mt-0 lg:h-full lg:min-h-0">
              <picture className="flex min-h-0 w-full flex-1 items-center justify-center lg:flex-none">
                <source media="(min-width: 1024px)" type="image/webp" srcSet={srcset(e.cle, "pc", e.pc.largeurs)} sizes="(min-width: 1024px) 55vw, 100vw" />
                <img
                  src={`/onboarding/${e.cle}-mobile-${e.mobile.largeurs[1]}.webp`}
                  srcSet={srcset(e.cle, "mobile", e.mobile.largeurs)}
                  sizes="100vw"
                  alt=""
                  width={e.mobile.largeurs.at(-1)}
                  height={Math.round(e.mobile.largeurs.at(-1)! / e.mobile.ratio)}
                  decoding="async"
                  {...(i === 0 ? { fetchPriority: "high" as const } : { loading: "lazy" as const })}
                  className="h-full max-h-full w-auto max-w-full object-contain lg:h-auto lg:max-h-[72dvh] lg:w-auto"
                />
              </picture>
              {e.exemple ? <figcaption className="max-w-[44ch] text-center text-[13px] text-white/70 lg:text-[14px]">{e.legende ?? "Exemple fictif"}</figcaption> : null}
            </figure>
            <div className="mt-[clamp(10px,2dvh,24px)] lg:hidden">
              <Commandes page={i} total={total} aller={aller} />
            </div>
          </section>
        ))}
        <section
          role="group"
          aria-roledescription="écran"
          aria-label="Par quoi tu veux commencer ?"
          aria-hidden={page !== total}
          inert={page !== total}
          className="flex h-full w-full shrink-0 snap-center flex-col items-center justify-center overflow-y-auto px-5 py-6 lg:px-10"
        >
          <div className="flex w-full max-w-md flex-col items-center gap-[clamp(16px,3dvh,32px)] text-center">
            <Logo fond="sombre" hauteur={34} className="h-[clamp(26px,4dvh,36px)] w-auto" />
            <h2 className="text-[clamp(28px,4.4dvh,44px)] leading-[1.06] font-extrabold tracking-[-0.035em] text-balance">Par quoi tu veux commencer ?</h2>
            <div className="flex w-full flex-col gap-3">
              <button type="button" onClick={() => commencer("/chantiers/nouveau")} className="pressable flex min-h-16 w-full items-center gap-3 rounded-[20px] bg-[#FED206] px-5 py-3 text-left text-[#111111]">
                <FileText size={24} aria-hidden="true" className="shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[17px] leading-snug font-extrabold">Faire mon premier quantitatif</span>
                  <span className="text-[14px] font-semibold opacity-80">Conseillé</span>
                </span>
                <ArrowRight size={20} aria-hidden="true" className="shrink-0" />
              </button>
              <button type="button" onClick={() => commencer("/mon-site")} className="pressable flex min-h-14 w-full items-center gap-3 rounded-[20px] border border-white/20 px-5 text-left text-[16px] font-bold">
                <Globe size={22} aria-hidden="true" className="shrink-0 text-[#FED206]" />
                Créer mon site
              </button>
              <button type="button" onClick={() => commencer("/achats-groupes")} className="pressable flex min-h-14 w-full items-center gap-3 rounded-[20px] border border-white/20 px-5 text-left text-[16px] font-bold">
                <Users size={22} aria-hidden="true" className="shrink-0 text-[#FED206]" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span>Voir les achats groupés</span>
                  {etatGroupe ? <span className="text-[13px] font-semibold text-white/65">{etatGroupe}</span> : null}
                </span>
              </button>
              <button type="button" onClick={() => commencer(null)} className="inline-flex min-h-12 w-full items-center justify-center rounded-full text-[15px] font-semibold text-white/70 hover:text-white">
                Passer
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}

/** Les points (autant que d'écrans) et « Suivant » ; le dernier « Suivant » ouvre « Par quoi tu veux commencer ? ». */
function Commandes({ page, total, aller }: { page: number; total: number; aller: (n: number) => void }) {
  return (
    <div className="flex flex-col items-center gap-[clamp(10px,2dvh,24px)] lg:items-stretch">
      <div className="flex justify-center gap-0.5">
        {Array.from({ length: total }, (_, i) => (
          <button key={i} type="button" aria-label={`Écran ${i + 1} sur ${total}`} aria-current={i === page ? "step" : undefined} onClick={() => aller(i)} className="grid size-7 place-items-center">
            <span aria-hidden="true" className={`size-2.5 rounded-full ${i === page ? "bg-[#FED206]" : "bg-white/35"}`} />
          </button>
        ))}
      </div>
      <button type="button" onClick={() => aller(page + 1)} className="pressable inline-flex min-h-[clamp(52px,7dvh,64px)] w-full items-center justify-center rounded-full bg-[#FED206] px-6 text-[clamp(17px,2.4dvh,20px)] font-extrabold text-[#111111] lg:min-h-14 lg:max-w-[560px]">
        Suivant
      </button>
    </div>
  );
}
