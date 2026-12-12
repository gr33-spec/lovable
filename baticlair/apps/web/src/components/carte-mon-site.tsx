"use client";

import { Check, ChevronRight, Copy, Globe, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

interface EtatSite {
  etat: "rien" | "brouillon" | "publie";
  adresse: string | null;
}

/**
 * LA CARTE « MON SITE » DE L'ACCUEIL (Greg, 29 novembre 2026) : discrète, sous les trois zones, elle suit l'avancement.
 * Rien de commencé : « Fais ton site en 9 étapes » (le parcours guidé, Greg, 5 décembre 2026) ; un brouillon : « Ton site est presque prêt » ; en ligne : « Voir mon
 * site » et « Modifier ». Elle ne bloque jamais rien : si la publication est réservée au Pro, l'éditeur le dit au moment
 * de « Publier », pas ici. Sans réponse du serveur, elle ne s'affiche pas.
 */
const CLE_MASQUEE = "mobiiz.accueil.carte-site";
const masqueeSurLAppareil = () => {
  try {
    return localStorage.getItem(CLE_MASQUEE) === "masquee";
  } catch {
    return false;
  }
};

/**
 * `telephone` (Greg, 11 décembre 2026 : l'accueil allégé sur téléphone) : tant que le site n'est pas en ligne, la belle carte
 * reste (avec son visuel), avec une croix qui la masque pour de bon sur l'appareil ; en ligne, une ligne compacte « Ton site
 * est en ligne · Voir · Copier le lien ». L'ordinateur ne change pas.
 */
export function CarteMonSite({ telephone = false }: { telephone?: boolean }) {
  const { data } = useResource(useCallback((s: AbortSignal) => api<EtatSite>("/v1/ma-page/etat", { signal: s }), []));
  const masquee = useSyncExternalStore(() => () => {}, masqueeSurLAppareil, () => true);
  const [masqueeIci, setMasqueeIci] = useState(false);
  if (!data) return null;
  if (telephone && data.etat === "publie" && data.adresse) return <LigneSiteEnLigne adresse={data.adresse} />;
  if (telephone && (masquee || masqueeIci)) return null;
  const titre = data.etat === "publie" ? "Ton site est en ligne" : data.etat === "brouillon" ? "Ton site est presque prêt" : "Fais ton site en 9 étapes";
  const phrase = data.etat === "publie" ? "Tes clients te trouvent et te demandent un devis." : data.etat === "brouillon" ? "Il te reste quelques réglages, puis « Publier »." : "Tes prestations, tes chantiers en photos, ton numéro : un vrai site pour ton entreprise.";
  const bouton = "pressable inline-flex min-h-12 items-center justify-center rounded-full px-4 text-[15px] font-extrabold";
  return (
    <section aria-labelledby="t-carte-mon-site" className="accueil-apparait relative overflow-hidden rounded-[20px] bg-surface shadow-card">
      {telephone ? (
        <button
          type="button"
          aria-label="Masquer la carte « Mon site »"
          onClick={() => {
            try {
              localStorage.setItem(CLE_MASQUEE, "masquee");
            } catch {
              /* navigation privée : masquée pour cette visite */
            }
            setMasqueeIci(true);
          }}
          className="absolute top-3 right-3 z-10 grid size-11 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm"
        >
          <X size={20} aria-hidden="true" />
        </button>
      ) : null}
      {/* LE BANDEAU (Greg, 9 décembre 2026 ; avant : un petit globe) : le visuel « Site web » de l'onboarding, recadré en
          2 pour 1, comme la carte du groupé. Fichiers AVIF puis WebP, 640 et 1280 px (`public/accueil/site-web-*`). */}
      <picture>
        <source type="image/avif" srcSet="/accueil/site-web-640.avif 640w, /accueil/site-web-1280.avif 1280w" sizes="(min-width: 1024px) 480px, 100vw" />
        <source type="image/webp" srcSet="/accueil/site-web-640.webp 640w, /accueil/site-web-1280.webp 1280w" sizes="(min-width: 1024px) 480px, 100vw" />
        <img src="/accueil/site-web-640.webp" alt="Un site d'artisan, sur ordinateur et sur téléphone" width={1280} height={640} loading="lazy" decoding="async" className="aspect-[21/9] w-full object-cover object-[50%_30%]" />
      </picture>
      <div className="flex flex-col gap-2 p-4">
        <div className="flex flex-col gap-0.5">
          <h2 id="t-carte-mon-site" className="text-[17px] leading-tight font-extrabold">
            {titre}
          </h2>
          <p className="text-[15px] leading-snug text-muted">{phrase}</p>
        </div>
        {data.etat === "publie" && data.adresse ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Link href={`/e/${data.adresse}?depuis=mon-site`} className={`${bouton} bg-ink text-ground`}>
              Voir mon site
            </Link>
            <CopierLeLien adresse={data.adresse} />
            <Link href="/mon-site" className="inline-flex min-h-12 items-center text-[15px] font-semibold underline underline-offset-4">
              Modifier
            </Link>
          </div>
        ) : (
          <Link href="/mon-site?guide=1" className={`${bouton} self-start bg-ink text-ground`}>
            {data.etat === "brouillon" ? "Continuer mon site" : "Faire mon site"}
          </Link>
        )}
      </div>
    </section>
  );
}

/** Le site en ligne, en une ligne (téléphone) : « Ton site est en ligne », « Voir », « Copier le lien ». */
function LigneSiteEnLigne({ adresse }: { adresse: string }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/e/${adresse}`);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      setCopie(false);
    }
  }
  return (
    // Une seule ligne sur téléphone (Greg, 11 décembre 2026 : « Ton site est en ligne » tenait sur 3 lignes) : « Site en ligne »,
    // puis « Voir » et « Copier », alignés.
    <section aria-label="Site en ligne" className="accueil-apparait flex min-h-16 items-center gap-2 rounded-[20px] bg-surface px-4 py-2 shadow-card">
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="size-2.5 shrink-0 rounded-full bg-[#1F9D55]" aria-hidden="true" />
        <p className="truncate text-[16px] leading-tight font-extrabold whitespace-nowrap">Site en ligne</p>
      </span>
      <Link href={`/e/${adresse}?depuis=mon-site`} aria-label="Voir mon site" className="pressable flex min-h-11 shrink-0 items-center gap-0.5 rounded-full px-3 text-[15px] font-extrabold whitespace-nowrap">
        Voir <ChevronRight size={16} aria-hidden="true" />
      </Link>
      <button type="button" onClick={() => void copier()} aria-label={copie ? "Lien copié" : "Copier le lien"} className="pressable flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line px-3 text-[15px] font-extrabold whitespace-nowrap">
        {copie ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copie ? "Copié" : "Copier"}
      </button>
    </section>
  );
}

/** « Copier le lien » : l'adresse du site, prête à coller dans un SMS ou WhatsApp. */
function CopierLeLien({ adresse }: { adresse: string }) {
  const [copie, setCopie] = useState(false);
  async function copier() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/e/${adresse}`);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      setCopie(false);
    }
  }
  return (
    <button type="button" onClick={() => void copier()} className="pressable inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-line px-4 text-[15px] font-extrabold">
      {copie ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copie ? "Lien copié" : "Copier le lien"}
    </button>
  );
}
