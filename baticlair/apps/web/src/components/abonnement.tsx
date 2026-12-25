"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { OffrePro, type CodeApplique } from "@/components/offre-pro";
import { codeFondateurGarde, oublierCodeFondateur } from "@/lib/code-fondateur";
import { Card } from "@/components/ui";
import { api, EVENEMENT_ABONNEMENT_REQUIS, messageErreur, type Abonnement, type Formule, type Periodicite } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { TARIFS } from "../../../../packages/domain/src/groupe/tarifs";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { useFenetreModale } from "@/lib/fenetre-modale";

/**
 * L'ABONNEMENT ARTISAN (Greg, 24 octobre 2026) côté écran : le bandeau « Essai gratuit : encore 12 jours » (rouge après un
 * paiement refusé), la fenêtre « Mobiiz Pro » ouverte par toute action payante refusée (`abonnement_requis`), et
 * « Je continue » qui mène au paiement (simulé ou Stripe).
 */
export function useAbonnement() {
  const charger = useCallback((signal: AbortSignal) => api<Abonnement>("/v1/abonnement", { signal }), []);
  return useResource(charger);
}

/**
 * L'abonnement vient de changer sur un écran (payé, résilié, repris) : ceux qui l'affichent ailleurs le relisent (le bandeau
 * rouge du haut). Recette du 25 décembre 2026, D6.
 */
export const EVENEMENT_ABONNEMENT_CHANGE = "mobiiz:abonnement-change";
export function direAbonnementChange(): void {
  window.dispatchEvent(new Event(EVENEMENT_ABONNEMENT_CHANGE));
}

/** « Je continue » : la page de paiement (simulée, ou Stripe Checkout) de la formule choisie. */
export async function continuerAbonnement(formule: Formule = "pro", periodicite: Periodicite = "mensuel"): Promise<void> {
  const { url } = await api<{ url: string }>("/v1/abonnement/payer", { method: "POST", body: { formule, periodicite } });
  window.location.assign(url);
}

/** Le bandeau en haut de chaque écran de l'app : l'essai qui court, ou la grâce après un paiement refusé. */
export function BandeauAbonnement({ seulementRouge = false }: { seulementRouge?: boolean }) {
  const { data, refresh } = useAbonnement();
  // Recette du 25 décembre 2026 (D6) : le bandeau rouge « Ton paiement n'est pas passé » restait après un paiement réussi,
  // jusqu'à un rechargement. L'état est relu à chaque changement d'écran, quand l'abonnement change sur un écran, et au
  // retour dans l'onglet (la carte mise à jour chez Stripe).
  const chemin = usePathname();
  const cheminLu = useRef(chemin);
  useEffect(() => {
    if (cheminLu.current === chemin) return;
    cheminLu.current = chemin;
    refresh();
  }, [chemin, refresh]);
  useEffect(() => {
    const relire = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener(EVENEMENT_ABONNEMENT_CHANGE, relire);
    document.addEventListener("visibilitychange", relire);
    return () => {
      window.removeEventListener(EVENEMENT_ABONNEMENT_CHANGE, relire);
      document.removeEventListener("visibilitychange", relire);
    };
  }, [refresh]);
  if (!data?.actif || !data.bandeau) return null;
  // Achat groupé (Greg, 27 octobre 2026) : le bandeau de l'essai seulement dans Profil ; ailleurs, la pastille « 35 j ».
  // Le paiement refusé (rouge) reste sur chaque écran.
  if (seulementRouge && !data.bandeauRouge) return null;
  return (
    <Link
      href="/abonnement"
      className={`flex min-h-11 items-center justify-between gap-3 rounded-xl px-4 py-2 text-[15px] font-semibold ${data.bandeauRouge ? "bg-danger-bg text-danger" : "bg-accent-soft text-ink"}`}
    >
      <span>{data.bandeau}</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}

/**
 * Le panneau qui s'ouvre quand l'API refuse une action payante (`abonnement_requis` : analyses offertes utilisées, lecture
 * d'un devis…). MOBIIZ PRO (Greg, 7 décembre 2026 ; avant : « Je continue », les formules et « Pas maintenant ») : le
 * composant unique « Accès complet à Mobiiz ». Un abonné qui atteint sa limite d'usage lit seulement la phrase du serveur.
 */
export function PaywallAbonnement() {
  // Rien n'est chargé tant qu'aucune action n'a été refusée : l'écran ne lit l'abonnement qu'à l'ouverture.
  const [data, setData] = useState<Abonnement | null>(null);
  const [phrase, setPhrase] = useState<string | null>(null);
  useEffect(() => {
    const ouvrir = (e: Event) => {
      setPhrase((e as CustomEvent<{ phrase: string | null } | null>).detail?.phrase ?? null);
      void api<Abonnement>("/v1/abonnement").then(setData, () => undefined);
    };
    window.addEventListener(EVENEMENT_ABONNEMENT_REQUIS, ouvrir);
    return () => window.removeEventListener(EVENEMENT_ABONNEMENT_REQUIS, ouvrir);
  }, []);
  useFermerAuRetour(!!data, () => setData(null));
  // Au clavier (recette du 25 décembre 2026, D9) : le focus entre, Tab y reste, la page derrière ne défile pas.
  const fenetre = useRef<HTMLDivElement>(null);
  useFenetreModale(!!data, fenetre);
  useEffect(() => {
    if (!data) return;
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setData(null);
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [data]);
  if (!data) return null;
  // Au-dessus de tout (z-[100]) : une action refusée peut venir d'un écran plein (« Saisir ma liste », z-50), où le
  // panneau restait caché derrière.
  const abonne = data.acces === "abonne" || data.acces === "grace";
  return (
    <div ref={fenetre} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="paywall-titre" onClick={(e) => (e.target === e.currentTarget ? setData(null) : undefined)} className="fixed top-0 right-0 left-0 z-[100] flex h-dvh items-end justify-center overflow-y-auto overscroll-contain bg-black/60 p-3 outline-none sm:items-center sm:p-6">
      <div className="relative my-auto w-full max-w-md">
        <button type="button" onClick={() => setData(null)} aria-label="Fermer" className="pressable absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-full text-[#FBF8F3]/70">
          <X size={22} aria-hidden="true" />
        </button>
        {abonne ? (
          <div className="flex flex-col gap-4 rounded-[28px] bg-[#111111] px-6 pt-7 pb-6 text-[#FBF8F3]">
            <h2 id="paywall-titre" className="pr-10 text-[22px] leading-tight font-extrabold">
              {phrase ?? "Tu as atteint la limite d'usage de ce mois."}
            </h2>
            <button type="button" onClick={() => setData(null)} className="pressable min-h-13 rounded-full bg-[#FED206] text-[17px] font-extrabold text-[#111111]">
              Compris
            </button>
          </div>
        ) : (
          <OffrePro abonnement={data} titreId="paywall-titre" actionCollee />
        )}
      </div>
    </div>
  );
}

/**
 * LE LIEN MAGIQUE (Greg, 10 décembre 2026) : un code gardé par `/code/MBZ-…` ouvre, une fois connecté, la fenêtre Pro avec
 * le code appliqué (« 3 mois offerts, puis 19,90 € HT/mois à vie », « Activer »). Code déjà utilisé ou désactivé : la phrase
 * du serveur (« Ce code a déjà été utilisé. Contacte Greg si besoin. »). Le code est oublié dès que la fenêtre s'ouvre.
 */
export function CodeFondateurDuLien() {
  const [vue, setVue] = useState<{ abonnement: Abonnement; code: CodeApplique | null; phrase: string | null } | null>(null);
  useEffect(() => {
    const code = codeFondateurGarde();
    if (!code) return;
    oublierCodeFondateur();
    void (async () => {
      const abonnement = await api<Abonnement>("/v1/abonnement").catch(() => null);
      if (!abonnement?.actif) return;
      try {
        setVue({ abonnement, code: await api<CodeApplique>("/v1/abonnement/code", { method: "POST", body: { code } }), phrase: null });
      } catch (e) {
        setVue({ abonnement, code: null, phrase: messageErreur(e) });
      }
    })();
  }, []);
  useFermerAuRetour(!!vue, () => setVue(null));
  const fenetre = useRef<HTMLDivElement>(null);
  useFenetreModale(!!vue, fenetre);
  useEffect(() => {
    if (!vue) return;
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setVue(null);
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [vue]);
  if (!vue) return null;
  return (
    <div ref={fenetre} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="code-fondateur-titre" className="fixed top-0 right-0 left-0 z-[100] flex h-dvh items-end justify-center overflow-y-auto overscroll-contain bg-black/60 p-3 outline-none sm:items-center sm:p-6">
      <div className="relative my-auto w-full max-w-md">
        <button type="button" onClick={() => setVue(null)} aria-label="Fermer" className="pressable absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-full text-[#FBF8F3]/70">
          <X size={22} aria-hidden="true" />
        </button>
        {vue.code ? (
          <OffrePro abonnement={vue.abonnement} titreId="code-fondateur-titre" codeInitial={vue.code} actionCollee />
        ) : (
          <div className="flex flex-col gap-4 rounded-[28px] bg-[#111111] px-6 pt-7 pb-6 text-[#FBF8F3]">
            <h2 id="code-fondateur-titre" className="pr-10 text-[22px] leading-tight font-extrabold">
              {vue.phrase}
            </h2>
            <button type="button" onClick={() => setVue(null)} className="pressable min-h-13 rounded-full bg-[#FED206] text-[17px] font-extrabold text-[#111111]">
              Compris
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Compte : l'abonnement en une ligne, et le lien vers « Mon abonnement » et « Mes factures ». */
export function ResumeAbonnement() {
  const { data } = useAbonnement();
  const ligne = !data ? "\u00a0" : !data.actif ? "Tout est ouvert" : data.acces === "abonne" ? `Abonné, ${data.prixHt} HT ${data.periode}` : data.acces === "grace" ? "Paiement refusé" : data.acces === "bloque" ? "Essai terminé" : data.acces === "gratuit" ? "Gratuit" : "Essai gratuit";
  return (
    <Card className="flex flex-col gap-1.5 p-4">
      <span className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">ABONNEMENT</span>
      <span className="text-[17px] font-extrabold">{ligne}</span>
      {data?.bandeau ? <span className="text-sm text-muted">{data.bandeau}</span> : null}
      {data?.acces === "gratuit" ? <span className="text-sm text-muted">{TARIFS.enUneLigne}</span> : null}
      <Link href="/abonnement" className="inline-flex min-h-11 items-center self-start text-[15px] font-semibold text-accent-text">
        Mon abonnement et mes factures
      </Link>
    </Card>
  );
}

const CLE_INSTALLATION = "mobiiz.installationComptee";
/**
 * L'app ouverte depuis l'écran d'accueil : comptée une fois par appareil (tableau de bord, « installations »). Rien sur la
 * personne n'est envoyé : un nombre par jour.
 */
export function CompterInstallation() {
  useEffect(() => {
    try {
      const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!standalone || localStorage.getItem(CLE_INSTALLATION)) return;
      localStorage.setItem(CLE_INSTALLATION, "1");
      void api("/v1/me/installation", { method: "POST" }).catch(() => undefined);
    } catch {
      /* navigation privée : rien à compter */
    }
  }, []);
  return null;
}

