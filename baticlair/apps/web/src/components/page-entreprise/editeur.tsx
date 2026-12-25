"use client";

import { AvisLogoMobiiz } from "@/components/avis-logo-mobiiz";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  Hammer,
  Image as ImageIcon,
  ImagePlus,
  Images,
  Loader2,
  Maximize2,
  Monitor,
  Palette,
  PencilLine,
  Phone,
  Plus,
  Send,
  Share2,
  Smartphone,
  Trash2,
  Undo2,
  UserRound,
  Wrench,
  X,
  type LucideIcon,
  LayoutTemplate,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { lienGooglePropre, PALETTES_SITE, RESEAUX_SITE, reseauxLus, phraseZone, type ZoneIntervention, photoAccueil, photoDefautDe, photoPubliqueDefaut, presentationExemple, realisationsExemple, texteSurCouleur, titreAccueil, type ContenuPage, type Prestation } from "@baticlair/domain/page-entreprise";
import { Button, Skeleton } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useTyping } from "@/lib/typing";
import { CadrageCouverture } from "./cadrage-couverture";
import { ChampZone } from "./champ-zone";
import { CadrageLogo, envoyerLogoRecadre, logoActuel } from "./cadrage-logo";
import { AvantApresDirect, AVERTISSEMENT_PHOTOS, ChantiersTelephone, DetailsChantierDirect, type ChantierEditeur } from "./editeur-chantiers";
import { envoyerPhoto, GaleriePhotos, type PhotoEditeur } from "./editeur-photos";
import { AttentePaiement, NomEntreprise, PasserPro, SiteEnLigne } from "./publication-pro";
import { ApercuGlissable } from "./apercu-glissable";
import { rafraichirPagePublique } from "./rafraichir";
import { BarreModeles, useGlisserModele } from "./barre-modeles";
import { lienDeLApercu } from "./navigation";
import { ETAPES_VITRINE, ParcoursVitrine, type EtapeVitrine } from "./parcours-vitrine";
import { LIBELLES, VuePage, initiales } from "./vue-page";
import { figerLaPage } from "../../lib/figer-page";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * « MON SITE » (Greg, 16 novembre 2026), onglet de la navigation principale. RÈGLE CHANGÉE (Greg, 17 novembre 2026 :
 * « plus intuitif, style Lovable ») : avant, une longue colonne de cartes et l'aperçu à côté ; maintenant le site est
 * TOUJOURS visible et se met à jour à chaque changement, les réglages sont rangés en sept onglets (Couleurs, Photos,
 * Prestations, Chantiers, À propos, Contact, Publier). Ordinateur : le panneau des réglages à gauche (un quart de la
 * largeur), le site en grand à droite. Téléphone, RÈGLE CHANGÉE (Greg, 18 novembre 2026) : avant, le site en haut et une
 * barre d'onglets flottante en bas, qui recouvrait les couleurs ; maintenant une colonne d'onglets collée à gauche (en L
 * avec le menu de l'app), le téléphone en entier à droite, et le tiroir des réglages qui monte du bas sous lui (la moitié
 * de l'écran au plus). Rien ne recouvre rien : l'état « Enregistré » vit au-dessus du site. Chaque changement
 * s'enregistre tout seul.
 */
interface Reglages {
  visible: boolean;
  masquee: boolean;
  adresse: string;
  adresseModifiable: boolean;
  couleur: string | null;
  couleurBoutons: string | null;
  photoDefaut: string | null;
  modele?: string | null;
  prestations: Prestation[];
  titrePersonnalise?: string | null;
  accroche: string | null;
  presentation: string | null;
  telephone: string | null;
  /** La zone en choix simples (Greg, 7 décembre 2026) : celle choisie, sinon l'ancien texte repris par le serveur. */
  zoneIntervention: ZoneIntervention | null;
  zoneChoisie?: boolean;
  horaires: string | null;
  siteWeb: string | null;
  lienGoogle: string | null;
  /** Les réseaux sociaux (Greg, 11 décembre 2026) : ce que l'artisan a écrit, nettoyé par le serveur une fois enregistré. */
  reseaux?: Record<string, string>;
  engagements: string[];
  creeeEn: number | null;
  certifications: string[];
  afficherAdresse: boolean;
  masquerBadgeVerifie?: boolean;
  photosAccord: boolean;
  couvertureId: string | null;
  /** Le modèle d'avant le dernier changement (« Revenir au modèle précédent »). */
  modelePrecedent?: string | null;
  /** Le design du site (passe 2026) : vide = le design d'origine, « 2026 » = le nouveau. Change seulement au toucher de l'artisan. */
  design?: string | null;
}
interface PhotoGalerie {
  id: string;
  nom: string;
  metier: string | null;
  vignette: string;
}
interface MaPage {
  reglages: Reglages;
  /** Brouillon et publié (Greg, 27 novembre 2026) : la dernière publication et ce qui reste à mettre en ligne. */
  publication?: { publieLe: string | null; changementsAPublier: boolean; autorisee: boolean; retraitLe?: string | null; enAttentePaiement?: boolean };
  profil: { nom: string; metiers: string[]; telephone: string | null; zone: string | null; adressePostale: string | null; siret: string | null; verifiee: boolean; logo: boolean; logoMobiiz?: boolean };
  contenu: ContenuPage;
  photos: (PhotoEditeur & { largeur: number; hauteur: number; partage: string | null })[];
  realisations: ChantierEditeur[];
  choix: {
    teintes: readonly { id: string; nom: string; hex: string }[];
    couleursBoutons: readonly { id: string; nom: string; hex: string }[];
    /** Les modèles de site (Greg, 27 novembre 2026) ; le choix ne se montre qu'à partir de deux. */
    modeles?: readonly { id: string; nom: string; description: string }[];
    photosDefaut: readonly PhotoGalerie[];
    certifications: readonly string[];
    engagements: readonly string[];
    theme: { nom: string; teinte: string; accroche: string; presentation: string; prestations: Prestation[] };
    limites: { accroche: number; presentation: number; photos: number; prestations: number };
    stockagePhotos: boolean;
    missions: boolean;
  };
}

type Etat = "pret" | "enregistrement" | "enregistre" | "erreur";
const CHAMPS_TEXTE = new Set<keyof Reglages>(["titrePersonnalise", "accroche", "presentation", "telephone", "horaires", "siteWeb", "lienGoogle", "reseaux", "prestations"]);

type Onglet = "modeles" | "couleurs" | "photos" | "prestations" | "chantiers" | "apropos" | "contact" | "publier";
const ONGLETS: { id: Onglet; libelle: string; Icone: LucideIcon }[] = [
  // Greg, 28 novembre 2026 : « un onglet Modèles, c'était évident » (avant : le choix caché dans « Couleurs »).
  { id: "modeles", libelle: "Modèles", Icone: LayoutTemplate },
  { id: "couleurs", libelle: "Couleurs", Icone: Palette },
  { id: "photos", libelle: "Photos", Icone: ImageIcon },
  { id: "prestations", libelle: "Prestations", Icone: Wrench },
  { id: "chantiers", libelle: "Chantiers", Icone: Hammer },
  { id: "apropos", libelle: "À propos", Icone: UserRound },
  { id: "contact", libelle: "Contact", Icone: Phone },
  { id: "publier", libelle: "Publier", Icone: Send },
];

/** La partie du site que règle chaque onglet : le téléphone y défile quand l'onglet s'ouvre. */
const CIBLE_APERCU: Record<Onglet, string> = { modeles: "haut", couleurs: ".pe-actions", photos: "haut", prestations: "#prestations", chantiers: "#realisations", apropos: "#a-propos", contact: "#contact", publier: "haut" };

/** Écran d'ordinateur (1024 px et plus) : le panneau à gauche, le site en grand à droite. */
function useOrdinateur(): boolean {
  return useSyncExternalStore(
    (rappel) => {
      // Spécialiste UI/UX (19 novembre 2026, validé par Greg) : dès la tablette (768 px), la disposition de l'ordinateur ;
      // avant, la tablette gardait celle du téléphone (petits onglets, beaucoup de vide).
      const m = window.matchMedia("(min-width: 768px)");
      m.addEventListener("change", rappel);
      return () => m.removeEventListener("change", rappel);
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => false,
  );
}

/** Le logo d'exemple de l'aperçu (jamais publié) : le logo Mobiiz officiel, sur une plaque blanche. */
export const LOGO_EXEMPLE = "/marque/logo-email.png";

/** Ce qui reste en exemple, dit avant de publier : jamais en ligne (Greg, 29 novembre 2026). */
function phraseExemples(x: string[]): string {
  const liste = x.length > 1 ? `${x.slice(0, -1).join(", ")} et ${x.at(-1)}` : x[0];
  return `Encore à remplacer : ${liste}. Les exemples ne sont jamais publiés : ton site en ligne ne montrera que ce que tu as rempli.`;
}

/** Le message quand l'envoi de photos n'est pas ouvert sur ce site (stockage pas encore créé) : jamais un échec muet. */
const PHRASE_STOCKAGE = "L'envoi de tes propres photos n'est pas encore ouvert sur ce site. En attendant, choisis une photo dans la galerie : ton site reste beau.";

function Interrupteur({ actif, onChange, label, aide }: { actif: boolean; onChange: (v: boolean) => void; label: string; aide?: string }) {
  return (
    <button type="button" role="switch" aria-checked={actif} onClick={() => onChange(!actif)} className="pressable flex w-full items-center justify-between gap-4 rounded-2xl py-2 text-left">
      <span>
        <span className="block text-[16px] font-bold">{label}</span>
        {aide ? <span className="block text-[14px] text-muted">{aide}</span> : null}
      </span>
      <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${actif ? "bg-accent" : "bg-black/25"}`}>
        <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-[left] ${actif ? "left-7" : "left-1"}`} />
      </span>
    </button>
  );
}

function Champ({ label, valeur, onChange, placeholder, max, multi = false, type = "text", aide, inputMode }: { label: string; valeur: string; onChange: (v: string) => void; placeholder?: string; max: number; multi?: boolean; type?: string; aide?: string; inputMode?: "tel" | "url" | "numeric" }) {
  const cls = "w-full rounded-xl border border-line bg-surface px-4 py-3 text-[16px] outline-none placeholder:text-muted focus-visible:border-accent";
  return (
    <label className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      <span className="flex items-baseline justify-between gap-2 text-[14px] font-bold">
        {label}
        {multi || max <= 120 ? (
          <span className="text-[12px] font-normal text-muted">
            {valeur.length}/{max}
          </span>
        ) : null}
      </span>
      {multi ? <textarea {...TEXTE_LIBRE} rows={5} maxLength={max} value={valeur} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={cls} /> : <input type={type} inputMode={inputMode} maxLength={max} value={valeur} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${cls} min-h-13`} />}
      {aide ? <span className="text-[14px] text-muted">{aide}</span> : null}
    </label>
  );
}

/** L'année de création : tapée librement, enregistrée quand elle est complète (4 chiffres, 1900 à cette année). */
function AnneeChamp({ valeur, onChange }: { valeur: number | null; onChange: (n: number | null) => void }) {
  const [texte, setTexte] = useState(valeur ? String(valeur) : "");
  return (
    <Champ
      label="Année de création"
      inputMode="numeric"
      valeur={texte}
      max={4}
      placeholder="2008"
      aide="Facultatif : « Depuis 2008 » s'affiche avec tes garanties."
      onChange={(v) => {
        const t = v.replace(/\D/g, "").slice(0, 4);
        setTexte(t);
        const n = Number(t);
        if (!t) onChange(null);
        else if (t.length === 4 && n >= 1900 && n <= new Date().getFullYear()) onChange(n);
      }}
    />
  );
}

/** Un titre de bloc dans un onglet. */
function Bloc({ titre, aide, children }: { titre: string; aide?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-label={titre}>
      <h3 className="text-[17px] font-extrabold">{titre}</h3>
      {aide ? <p className="-mt-1 text-[14px] text-muted">{aide}</p> : null}
      {children}
    </section>
  );
}

/**
 * Un VRAI bouton d'envoi de fichier (Greg, 17 novembre 2026 : « visiblement cliquable ») : plein, avec son icône. Sans
 * stockage, il reste visible mais grisé, et la raison se lit dessous.
 */
function BoutonFichier({ libelle, actif, onFichier, multiple = false }: { libelle: string; actif: boolean; onFichier: (f: File) => void | Promise<void>; multiple?: boolean }) {
  const [envoi, setEnvoi] = useState(false);
  return (
    <label className={`pressable inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 text-[15px] font-extrabold ${actif ? "cursor-pointer bg-ink text-ground" : "cursor-not-allowed bg-black/10 text-muted"}`} aria-disabled={!actif || undefined}>
      {envoi ? <Loader2 size={18} className="motion-safe:animate-spin" aria-hidden="true" /> : <ImagePlus size={18} aria-hidden="true" />} {libelle}
      <input
        type="file"
        accept="image/*"
        multiple={multiple}
        disabled={!actif || envoi}
        className="sr-only"
        onChange={async (e) => {
          const fichiers = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!fichiers.length) return;
          setEnvoi(true);
          try {
            for (const f of fichiers) await onFichier(f);
          } finally {
            setEnvoi(false);
          }
        }}
      />
    </label>
  );
}

/** Le site dans son cadre : il défile au doigt, il se dessine à la taille choisie (téléphone ou ordinateur). */
function CadreApercu({ contenu, ecran, hauteur = "100%", testid = "apercu-page", ajuste = false, cible = null }: { contenu: ContenuPage; ecran: "telephone" | "ordinateur"; hauteur?: string; testid?: string; ajuste?: boolean; cible?: string | null }) {
  const cadre = useRef<HTMLDivElement>(null);
  const defile = useRef<HTMLDivElement>(null);
  const [largeur, setLargeur] = useState(360);
  useEffect(() => {
    const el = cadre.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLargeur(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ordinateur = ecran === "ordinateur";
  // Le site d'ordinateur se dessine sur 1440 px (Greg, 27 novembre 2026 : un écran d'ordinateur courant), puis se réduit ;
  // sur un téléphone, c'est une miniature entière, jamais une page coupée.
  const echelle = ordinateur ? Math.min(1, largeur / LARGEUR_ORDINATEUR) : 1;
  /** Un lien dans l'aperçu : comme sur le site en ligne (Greg, 8 décembre 2026). */
  const clic = lienDeLApercu;
  if (ajuste) return <TelephoneEntier contenu={contenu} testid={testid} clic={clic} defile={defile} cible={cible} />;
  return (
    <div ref={cadre} className={`mx-auto w-full overflow-hidden rounded-[20px] border-[5px] border-black/85 bg-black/85 ${ordinateur ? "" : "max-w-[430px]"}`}>
      {/* Le défilement est sur ce cadre ; le site y marche comme en ligne : menu, carrousel, visionneuse, formulaire, appel
          (Greg, 8 décembre 2026). Avant : un `transform` qui servait de repère à une barre fixe (elle est collée depuis le
          18 novembre) et que Safari gérait mal pour les touchers. */}
      <div ref={defile} className="overscroll-contain overflow-y-auto bg-white" style={{ height: hauteur }} data-testid={testid} onClickCapture={clic}>
        {/* Ordinateur : le site se dessine sur 1200 px puis se RÉDUIT par `zoom` (Greg, 18 novembre 2026 : sur iPhone, l'aperçu
            « Ordinateur » restait blanc un long moment). Avant : `transform: scale`, qui faisait de la page entière une
            image géante que Safari met du temps à peindre ; `zoom` se dessine comme une page normale, et le défilement
            suit la vraie hauteur. */}
        <div style={ordinateur ? { width: LARGEUR_ORDINATEUR, zoom: echelle } : undefined}>
          <VuePage contenu={contenu} apercu />
        </div>
      </div>
    </div>
  );
}

/** La largeur d'un écran d'ordinateur de référence pour l'aperçu. */
const LARGEUR_ORDINATEUR = 1440;

/** Largeur et hauteur d'un téléphone de référence : le site s'y dessine à sa vraie taille, puis le tout est réduit. */
const TEL_L = 390;
const TEL_H = 844;

/**
 * Le téléphone EN ENTIER, de haut en bas (Greg, 18 novembre 2026) : le site se dessine sur un écran de 390 px, puis le
 * téléphone est réduit pour tenir dans la place qui reste (largeur et hauteur). Il défile au doigt comme le vrai site.
 */
function TelephoneEntier({ contenu, testid, clic, defile, cible }: { contenu: ContenuPage; testid: string; clic: (e: React.MouseEvent) => void; defile: React.RefObject<HTMLDivElement | null>; cible: string | null }) {
  const zone = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ l: 0, h: 0, pleine: 0 });
  useEffect(() => {
    const el = zone.current;
    // La hauteur « pleine » est celle du téléphone tiroir fermé : tiroir ouvert, il garde sa taille (lisible) et on voit
    // son haut au-dessus du tiroir, au lieu d'un téléphone devenu minuscule.
    const colonne = el?.closest<HTMLElement>("[data-colonne-apercu]");
    if (!el || !colonne) return;
    const mesurer = () => setPlace({ l: el.clientWidth, h: el.clientHeight, pleine: colonne.clientHeight - el.offsetTop + colonne.offsetTop });
    const ro = new ResizeObserver(mesurer);
    ro.observe(el);
    ro.observe(colonne);
    return () => ro.disconnect();
  }, []);
  const bord = 6;
  // La plus grande taille qui tient en largeur ET dans la hauteur pleine, sans jamais agrandir le site.
  const echelle = place.l && place.pleine ? Math.min(1, (place.l - 2 * bord) / TEL_L, (place.pleine - 2 * bord) / TEL_H) : 0;
  const hauteurEcran = Math.min(TEL_H * echelle, Math.max(0, place.h - 2 * bord));
  // Un onglet ouvert : le téléphone défile jusqu'à la partie du site qu'il règle (les boutons pour Couleurs…).
  useEffect(() => {
    const d = defile.current;
    if (!d || !cible || !echelle) return;
    const el = cible === "haut" ? null : d.querySelector<HTMLElement>(cible);
    // La barre du haut du site reste collée en haut : on s'arrête juste sous elle.
    const barre = d.querySelector<HTMLElement>(".pe-entete")?.offsetHeight ?? 0;
    // La position dans le site, en pixels du site (sans la réduction par `zoom`) : on remonte les parents positionnés.
    let y = 0;
    for (let n: HTMLElement | null = el; n && n !== d; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
    const haut = el ? y - barre - 16 : 0;
    d.scrollTo({ top: Math.max(0, haut), behavior: "smooth" });
  }, [cible, echelle, defile]);
  return (
    <div ref={zone} className="flex h-full min-h-0 w-full items-start justify-center">
      {echelle ? (
        <div className="overflow-hidden rounded-[20px] bg-black shadow-card" style={{ padding: bord, width: TEL_L * echelle + 2 * bord, height: hauteurEcran + 2 * bord }}>
          <div className="overflow-hidden rounded-[20px] bg-white" style={{ width: TEL_L * echelle, height: hauteurEcran }}>
            {/* Réduit par `zoom`, jamais par `transform` (Greg, 18 novembre 2026 : sur iPhone, la barre « Appeler » restait
                figée au milieu du petit téléphone) : Safari colle mal une barre `sticky` dans un cadre transformé. Avec
                `zoom`, la barre se colle au bas du cadre qui défile, comme sur la vraie page. */}
            <div ref={defile} data-testid={testid} data-reglage={cible ? "" : undefined} onClickCapture={clic} className="relative overscroll-contain overflow-y-auto bg-white [scrollbar-width:none]" style={{ width: TEL_L, height: hauteurEcran / echelle, zoom: echelle, WebkitOverflowScrolling: "touch" }}>
              <VuePage contenu={contenu} apercu />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * L'éditeur sur téléphone occupe l'écran entre l'en-tête de l'app et son menu du bas, sans défilement de la page : la
 * couche est fixe, posée là où commence la page ; une cale garde sa place dans le flux. Clavier ouvert (menu caché), elle
 * descend jusqu'en bas.
 */
function CoucheTelephone({ basse, sansNav = false, children }: { basse: boolean; /** Le bandeau de choix remplace la barre du bas (même hauteur). */ sansNav?: boolean; children: React.ReactNode }) {
  const cale = useRef<HTMLDivElement>(null);
  const [haut, setHaut] = useState<number | null>(null);
  useEffect(() => {
    const mesurer = () => {
      const el = cale.current;
      if (el) setHaut(Math.max(0, el.getBoundingClientRect().top + window.scrollY));
    };
    mesurer();
    // Un bandeau de l'app qui apparaît ou disparaît au-dessus déplace le début de la page.
    const ro = new ResizeObserver(mesurer);
    const main = cale.current?.closest("main");
    if (main) ro.observe(main);
    window.addEventListener("resize", mesurer);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", mesurer);
    };
  }, []);
  return (
    <>
      <div ref={cale} aria-hidden="true" style={{ height: `calc(100dvh - ${haut ?? 0}px - var(--nav-space))` }} />
      {haut === null ? null : (
        <div className="fixed left-0 right-0 z-20 flex gap-2 pr-3" style={{ top: haut, bottom: basse ? 8 : sansNav ? "calc(78px + env(safe-area-inset-bottom))" : "calc(var(--nav-height) + var(--nav-gap) + 2px)" }}>
          {children}
        </div>
      )}
    </>
  );
}

function ChoixEcran({ ecran, onChange, sombre = false }: { ecran: "telephone" | "ordinateur"; onChange: (e: "telephone" | "ordinateur") => void; sombre?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Taille de l'aperçu" className={`flex gap-1 rounded-full p-1 ${sombre ? "bg-white/12" : "bg-black/10"}`}>
      {(["telephone", "ordinateur"] as const).map((e) => (
        <button key={e} type="button" role="radio" aria-checked={ecran === e} onClick={() => onChange(e)} className={`flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-bold ${ecran === e ? "bg-surface text-ink shadow" : sombre ? "text-white" : ""}`}>
          {e === "telephone" ? <Smartphone size={15} aria-hidden="true" /> : <Monitor size={15} aria-hidden="true" />} {e === "telephone" ? "Téléphone" : "Ordinateur"}
        </button>
      ))}
    </div>
  );
}

/** Le site en plein écran : il défile, on le parcourt (menu, « Voir plus ») ; « Retour » ou Échap ramène aux réglages. */
function ApercuPlein({ contenu, onFermer }: { contenu: ContenuPage; onFermer: () => void }) {
  // Greg, 27 novembre 2026 : sur ordinateur, l'aperçu s'ouvre en version ordinateur ; sur téléphone, en version téléphone.
  // Le sélecteur bascule de l'un à l'autre.
  const [ecran, setEcran] = useState<"telephone" | "ordinateur">(() => (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches ? "ordinateur" : "telephone"));
  useEffect(() => {
    const avant = figerLaPage();
    const touche = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", touche);
    return () => {
      avant();
      window.removeEventListener("keydown", touche);
    };
  }, [onFermer]);
  return (
    <div className="fixed top-0 left-0 z-[70] flex h-dvh w-full flex-col gap-3 bg-[#0b0b0c]/95 px-3 pt-[max(12px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] backdrop-blur" role="dialog" aria-modal="true" aria-label="Aperçu de mon site">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onFermer} className="pressable flex min-h-11 items-center gap-1.5 rounded-full bg-white pr-4 pl-3 text-[15px] font-extrabold text-black">
          <ArrowLeft size={18} aria-hidden="true" /> Retour
        </button>
        <ChoixEcran ecran={ecran} onChange={setEcran} sombre />
      </div>
      <div className="min-h-0 flex-1">
        <CadreApercu contenu={contenu} ecran={ecran} hauteur="calc(100dvh - 90px)" />
      </div>
    </div>
  );
}

/** « Enregistrement… » / « Enregistré » : au-dessus du site, jamais par-dessus un champ ou un texte. */
function Statut({ etat, erreur, compact = false }: { etat: Etat; erreur: string | null; compact?: boolean }) {
  return (
    <div className="min-w-0 flex-1" aria-live="polite">
      {erreur ? (
        <p className="text-[14px] leading-tight font-bold text-red-700 dark:text-red-300" role="alert">
          {erreur}
        </p>
      ) : etat === "enregistrement" || etat === "enregistre" ? (
        <p className="flex items-center gap-1.5 text-[14px] leading-tight text-muted" role="status">
          {etat === "enregistrement" ? <Loader2 size={14} className="shrink-0 motion-safe:animate-spin" aria-hidden="true" /> : <Check size={14} className="shrink-0 text-ok" aria-hidden="true" />}
          {etat === "enregistrement" ? "Enregistrement…" : "Enregistré dans ton brouillon."}
        </p>
      ) : compact ? null : (
        <p className="text-[14px] leading-tight text-muted">Chaque changement s&apos;enregistre tout seul dans ton brouillon.</p>
      )}
    </div>
  );
}

function Partager({ url, nom, onFermer }: { url: string; nom: string; onFermer: () => void }) {
  const [copie, setCopie] = useState(false);
  const texte = `${nom} : notre site, nos réalisations et nos coordonnées ${url}`;
  // Une vraie fenêtre (couche du dessus) : elle passe devant l'éditeur, qui prend lui-même tout l'écran.
  const fenetre = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = fenetre.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={fenetre} aria-label="Partager mon site" className="fixed top-0 left-0 m-0 flex h-dvh max-h-none w-full max-w-none items-end justify-center bg-black/60 p-0 text-ink backdrop:bg-transparent sm:items-center" onClick={onFermer} onCancel={(e) => { e.preventDefault(); onFermer(); }}>
      <div className="w-full max-w-md rounded-t-[28px] bg-surface p-5 sm:rounded-[20px]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-extrabold">Partager mon site</h2>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="flex size-11 items-center justify-center rounded-full bg-black/10">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <p className="mb-3 rounded-xl bg-black/5 px-3 py-2 text-[14px] break-all">{url}</p>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <Button
            onClick={async () => {
              await navigator.clipboard?.writeText(url).catch(() => undefined);
              setCopie(true);
            }}
          >
            {copie ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />} {copie ? "Lien copié" : "Copier le lien"}
          </Button>
          <a href={`https://wa.me/?text=${encodeURIComponent(texte)}`} target="_blank" rel="noopener" className="pressable flex min-h-13 items-center justify-center gap-2 rounded-2xl border border-line px-4 text-[16px] font-bold">
            Envoyer sur WhatsApp
          </a>
          {typeof navigator !== "undefined" && "share" in navigator ? (
            <Button variant="secondary" onClick={() => navigator.share({ title: nom, text: texte, url }).catch(() => undefined)}>
              <Share2 size={18} aria-hidden="true" /> Autres applications
            </Button>
          ) : null}
        </div>
        <figure className="mt-4 flex flex-col items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/v1/ma-page/qr.svg" alt={`QR code de l'adresse ${url}`} width={180} height={180} className="rounded-xl bg-white p-2" />
          <figcaption className="text-[14px] text-muted">À imprimer sur un devis, un véhicule ou une carte.</figcaption>
        </figure>
      </div>
    </dialog>
  );
}

/** L'accord avant d'envoyer ses propres photos (droits, personnes reconnaissables). */
function AccordPhotos({ onAccord }: { onAccord: () => void }) {
  return (
    <label className="flex items-start gap-3 rounded-2xl border-2 border-line p-3 text-[14px]">
      <input
        type="checkbox"
        className="mt-0.5 size-6 shrink-0 accent-[#FED206]"
        onChange={(e) => {
          if (e.target.checked) onAccord();
        }}
      />
      <span>J&apos;ai pris ces photos ou j&apos;ai le droit de les utiliser. Les clients concernés sont d&apos;accord, et les personnes reconnaissables aussi (salariés compris). Je retire une photo dès qu&apos;on me le demande.</span>
    </label>
  );
}

/**
 * LA GALERIE DES PHOTOS PAR DÉFAUT (Greg, 17 novembre 2026) : « Selon mon métier » (elle suit le métier principal), puis
 * les photos des métiers et les photos neutres du bâtiment. Un toucher la met en couverture.
 */
function GalerieDefaut({ photos, choisie, onChoisir, metierPhoto }: { photos: readonly PhotoGalerie[]; choisie: string | null; onChoisir: (id: string | null) => void; metierPhoto: PhotoGalerie | null }) {
  const neutres = photos.filter((p) => p.metier === null);
  // Galerie Couvreur au premier plan (dossier vitrines, 5 décembre 2026) : seulement pour un couvreur.
  const couvreur = metierPhoto?.metier === "roofing" || metierPhoto?.metier === "waterproofing";
  const couverture = couvreur ? photos.filter((p) => p.metier === "roofing" || p.metier === "waterproofing") : [];
  const metiers = photos.filter((p) => p.metier !== null && !couverture.includes(p));
  const vignette = (p: PhotoGalerie | null, id: string | null, libelle: string) => {
    const actif = choisie === id;
    return (
      <li key={id ?? "metier"}>
        <button type="button" role="radio" aria-checked={actif} aria-label={libelle} onClick={() => onChoisir(id)} className={`pressable grid w-full gap-1 rounded-2xl border-2 p-1 text-left ${actif ? "border-accent bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)]" : "border-transparent"}`}>
          <span className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-black/10">
            {p ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.vignette} alt="" loading="lazy" className="size-full object-cover" />
            ) : null}
            {actif ? (
              <span className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-accent text-on-accent">
                <Check size={15} aria-hidden="true" />
              </span>
            ) : null}
          </span>
          <span className="px-1 pb-0.5 text-[12.5px] leading-tight font-bold text-ink">{libelle}</span>
        </button>
      </li>
    );
  };
  return (
    <div role="radiogroup" aria-label="Galerie de photos" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{vignette(metierPhoto, null, "Selon mon métier")}</ul>
      {couverture.length ? (
        <div className="grid gap-2">
          <h3 className="text-sm font-extrabold">Couvreur</h3>
          <ul className="grid grid-cols-2 gap-2">{couverture.map((p) => vignette(p, p.id, p.nom))}</ul>
        </div>
      ) : null}
      {neutres.length ? (
        <>
          <p className="text-[14px] font-bold text-muted">Bâtiment (tous métiers)</p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{neutres.map((p) => vignette(p, p.id, p.nom))}</ul>
        </>
      ) : null}
      <p className="text-[14px] font-bold text-muted">Par métier</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">{metiers.map((p) => vignette(p, p.id, `${LIBELLES[p.metier!] ?? p.nom}`))}</ul>
    </div>
  );
}

/** Les chantiers : un titre (« Toiture ardoise · Paimpol ») et leurs photos ; on les crée, renomme, range et retire. */
function Chantiers({ data, actif, onErreur, onChange }: { data: MaPage; actif: boolean; onErreur: (m: string | null) => void; onChange: (d?: MaPage) => void }) {
  const [titre, setTitre] = useState("");
  const total = data.photos.filter((p) => p.role === "galerie" && p.statut !== "erreur").length;
  const sansChantier = data.photos.filter((p) => p.role === "galerie" && !p.realisationId);
  const apres = async (appel: Promise<MaPage | { page: MaPage }>) => {
    try {
      const d = await appel;
      onChange("page" in d ? d.page : d);
      void rafraichirPagePublique();
    } catch (e) {
      onErreur((e as ApiError).phrase ?? "Ce changement n'a pas été enregistré.");
    }
  };
  const ordre = (i: number, pas: number) => {
    const ids = data.realisations.map((x) => x.id);
    const j = i + pas;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    void apres(api<MaPage>("/v1/ma-page/realisations/ordre", { method: "PUT", body: { ids } }));
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {data.realisations.map((r, i) => (
        <div key={r.id} className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-line p-3">
          <div className="flex items-center gap-1">
            <input
              aria-label="Titre du chantier"
              defaultValue={r.titre}
              maxLength={80}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v && v !== r.titre) void apres(api<MaPage>(`/v1/ma-page/realisations/${r.id}`, { method: "PATCH", body: { titre: v } }));
              }}
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[16px] font-bold"
            />
            <button type="button" aria-label={`Monter « ${r.titre} »`} disabled={i === 0} onClick={() => ordre(i, -1)} className="flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-30">
              <ArrowUp size={18} aria-hidden="true" />
            </button>
            <button type="button" aria-label={`Descendre « ${r.titre} »`} disabled={i === data.realisations.length - 1} onClick={() => ordre(i, 1)} className="flex size-11 shrink-0 items-center justify-center rounded-full disabled:opacity-30">
              <ArrowDown size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Retirer le chantier « ${r.titre} »`}
              onClick={() => {
                if (window.confirm(`Retirer « ${r.titre} » et ses photos ?`)) void apres(api<MaPage>(`/v1/ma-page/realisations/${r.id}`, { method: "DELETE" }));
              }}
              className="flex size-11 shrink-0 items-center justify-center rounded-full"
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </div>
          <DetailsChantierDirect key={`${r.id}-${r.avantApres ? "aa" : "galerie"}`} chantier={r} sansDescriptif={!!r.avantApres} onEnregistrer={(corps) => void apres(api<MaPage>(`/v1/ma-page/realisations/${r.id}`, { method: "PATCH", body: corps }))} />
          <AvantApresDirect key={`aa-${r.id}-${r.avantApres ? 1 : 0}`} chantier={r} photos={data.photos} actif={actif} stockage={data.choix.stockagePhotos} onEnregistrer={(corps) => void apres(api<MaPage>(`/v1/ma-page/realisations/${r.id}`, { method: "PATCH", body: corps }))} onChange={() => onChange()} onErreur={onErreur} />
          {r.avantApres ? <span className="text-[14px] font-bold">Autres photos du chantier (facultatif)</span> : null}
          <GaleriePhotos photos={data.photos} realisationId={r.id} total={total} max={data.choix.limites.photos} actif={actif} stockage={data.choix.stockagePhotos} onErreur={onErreur} onChange={() => onChange()} />
        </div>
      ))}
      {sansChantier.length ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-dashed border-line p-3">
          <span className="text-[14px] font-bold">Photos sans chantier</span>
          <GaleriePhotos photos={data.photos} realisationId={null} total={total} max={data.choix.limites.photos} actif={false} stockage={data.choix.stockagePhotos} onErreur={onErreur} onChange={() => onChange()} />
        </div>
      ) : null}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!titre.trim()) return;
          void apres(api<{ page: MaPage }>("/v1/ma-page/realisations", { method: "POST", body: { titre } })).then(() => setTitre(""));
        }}
      >
        <input aria-label="Titre du nouveau chantier" value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={80} placeholder="Toiture ardoise · Paimpol" className="min-h-12 min-w-0 basis-full rounded-xl border border-line bg-surface px-3 text-[16px]" />
        <Button type="submit" variant="secondary" disabled={!titre.trim()}>
          <Plus size={18} aria-hidden="true" /> Nouveau chantier
        </Button>
      </form>
    </div>
  );
}

/** La photo « À propos » : l'artisan ou son équipe, facultative. */
function PhotoEquipe({ data, actif, onErreur, recharger }: { data: MaPage; actif: boolean; onErreur: (m: string | null) => void; recharger: () => Promise<void> }) {
  const photo = data.photos.find((p) => p.role === "equipe");
  return (
    <Bloc titre="Photo de toi ou de ton équipe" aide="Facultatif. Elle s'affiche dans « À propos ».">
      <div className="flex flex-wrap items-center gap-3">
        {photo?.variantes[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.variantes[0].webp} alt="Photo de l'équipe" className="h-20 w-28 rounded-xl object-cover" />
        ) : photo ? (
          <Loader2 size={18} className="motion-safe:animate-spin" aria-label="Préparation…" />
        ) : null}
        <BoutonFichier
          libelle={photo ? "Changer la photo" : "Ajouter une photo"}
          actif={actif}
          onFichier={async (f) => {
            const err = await envoyerPhoto(f, "equipe");
            if (err) onErreur(err);
            await recharger();
          }}
        />
        {photo ? (
          <button
            type="button"
            className="min-h-11 text-[14px] font-bold text-muted underline"
            onClick={async () => {
              await api("/v1/ma-page/equipe", { method: "DELETE" }).catch(() => undefined);
              await recharger();
              void rafraichirPagePublique();
            }}
          >
            Retirer
          </button>
        ) : null}
      </div>
      {!data.choix.stockagePhotos ? <p className="text-[14px] text-muted">L&apos;envoi de tes propres photos n&apos;est pas encore ouvert sur ce site.</p> : null}
    </Bloc>
  );
}

export function EditeurMaPage() {
  const [data, setData] = useState<MaPage | null>(null);
  const [r, setR] = useState<Reglages | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // Un réseau refusé par le serveur (Greg, 11 décembre 2026) : sa phrase s'affiche sous son champ.
  const [refusReseau, setRefusReseau] = useState<{ id: string; phrase: string } | null>(null);
  const [chargement, setChargement] = useState<ApiError | null>(null);
  const [etat, setEtat] = useState<Etat>("pret");
  const [etapeGuidee, setEtapeGuidee] = useState<EtapeVitrine | null>(null);
  // Depuis la carte de l'accueil (« Fais ton site en 9 étapes », « Continuer mon site ») : le parcours s'ouvre tout seul.
  // (Le paramètre se lit par le routeur : juste après une navigation, l'adresse du navigateur n'est pas encore à jour.)
  const parametres = useSearchParams();
  const router = useRouter();
  // DEUX PORTES (Greg, 6 décembre 2026 ; remplace en partie « un seul éditeur ») : l'écran à barre latérale (accès direct
  // à chaque rubrique) et « Modifier en 9 étapes » (guidé), qui modifient le MÊME brouillon. Le parcours est ouvert quand
  // l'adresse porte `?guide=1` : le retour du navigateur le referme et ramène à la barre latérale, jamais ailleurs.
  const guide = parametres.get("guide") === "1";
  const [guideOuvert, setGuideOuvert] = useState(false);
  const guidePousse = useRef(false);
  const [couleursAvant, setCouleursAvant] = useState<Pick<Reglages, "couleur" | "couleurBoutons"> | null>(null);
  const [modeleAvant, setModeleAvant] = useState<{ valeur: Reglages["modele"] } | null>(null);
  // PUBLIER = PASSER EN PRO (Greg, 7 décembre 2026 ; RÈGLE CHANGÉE : avant, une confirmation « Mettre ton site en ligne »
  // puis plus rien, sans l'adresse) : « Publier » met en ligne directement et dit « Ton site est en ligne » ; sans Pro, le
  // panneau « Passe en Pro » ; au retour du paiement, l'attente puis « Ton site est en ligne ».
  // Le retour du paiement lancé depuis « Publier » (`?paiement=ok|annule|echec`) ouvre l'attente, ou dit ce qui s'est passé.
  const retourPaiement = parametres.get("paiement");
  const [panneau, setPanneau] = useState<null | "pro" | "en-ligne" | "attente" | "nom" | "nom-publier">(() => (retourPaiement === "ok" ? "attente" : null));
  const [attenteLente, setAttenteLente] = useState(false);
  const [avisPaiement, setAvisPaiement] = useState<string | null>(() =>
    retourPaiement === "echec" ? "Le paiement n'est pas passé. Ton site n'a pas bougé : tu peux réessayer quand tu veux." : retourPaiement === "annule" ? "Paiement annulé. Ton site n'a pas bougé." : null,
  );
  const [apercuPlein, setApercuPlein] = useState(false);
  const fermerApercu = useCallback(() => setApercuPlein(false), []);
  const [partage, setPartage] = useState(false);
  const [nouvelleAdresse, setNouvelleAdresse] = useState<string | null>(null);
  const [versionLogo, setVersionLogo] = useState(0);
  const [galerie, setGalerie] = useState(false);
  const [photoEssayee, setPhotoEssayee] = useState<{ id: string | null } | null>(null);
  const [photoACadrer, setPhotoACadrer] = useState<File | null>(null);
  const [logoACadrer, setLogoACadrer] = useState<File | null>(null);
  const [ecran, setEcran] = useState<"telephone" | "ordinateur">("ordinateur");
  // Téléphone : aucun onglet ouvert au départ (le site en grand) ; ordinateur : « Couleurs ».
  const [onglet, setOnglet] = useState<Onglet | null>(null);
  const ordinateur = useOrdinateur();
  const typing = useTyping();
  const enAttente = useRef<Partial<Reglages>>({});
  // Le champ que le serveur a refusé (un lien Google qui n'en est pas un) : son erreur reste à l'écran tant que l'artisan
  // ne l'a pas changé, même si les autres réglages, eux, passent.
  const refuse = useRef<string | null>(null);
  const relance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sauvegarde = useRef<Promise<void> | null>(null);
  const enregistrerRef = useRef<() => Promise<void>>(async () => undefined);
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const charger = useCallback(async () => {
    try {
      const d = await api<MaPage>("/v1/ma-page");
      setData(d);
      setChargement(null);
    } catch (e) {
      setChargement(e instanceof ApiError ? e : new ApiError("network", 0));
    }
  }, []);
  useEffect(() => {
    const c = new AbortController();
    api<MaPage>("/v1/ma-page", { signal: c.signal }).then(
      (d) => {
        setData(d);
        setR(d.reglages);
      },
      (e: unknown) => {
        if (!c.signal.aborted) setChargement(e instanceof ApiError ? e : new ApiError("network", 0));
      },
    );
    return () => c.abort();
  }, []);

  // Une photo en préparation (serveur) : on relit jusqu'à ce qu'elle soit prête.
  const enPreparation = data?.photos.some((p) => p.statut === "traitement") ?? false;
  useEffect(() => {
    if (!enPreparation) return;
    // Pas plus de 2 minutes (développeur senior, 19 novembre 2026) : une photo bloquée ne fait plus relire la page sans fin ;
    // le serveur la passe en erreur au ménage.
    const debut = Date.now();
    const t = setInterval(() => {
      if (Date.now() - debut > 120_000) clearInterval(t);
      else void charger();
    }, 1500);
    return () => clearInterval(t);
  }, [enPreparation, charger]);

  const enregistrer = useCallback(async () => {
    while (sauvegarde.current) await sauvegarde.current;
    const corps = enAttente.current;
    enAttente.current = {};
    if (!Object.keys(corps).length) return;
    const requete = (async () => {
      setEtat("enregistrement");
      try {
        const d = await api<MaPage>("/v1/ma-page", { method: "PATCH", body: corps });
        setData(d);
        // Les valeurs nettoyées par le serveur (site web, téléphone) reviennent, sauf un champ qu'on est en train de taper.
        setR((avant) => {
          if (!avant) return d.reglages;
          const suite = { ...d.reglages, ...enAttente.current } as Reglages;
          // « Autre prestation » (Greg, 9 décembre 2026 : « le bouton ne fonctionne pas ») : le serveur ne garde pas une
          // prestation sans titre, et sa réponse effaçait la ligne vide qu'on venait d'ajouter. Elle reste à l'écran
          // tant que son titre n'est pas écrit.
          const vides = "prestations" in enAttente.current ? [] : avant.prestations.filter((x) => !x.titre.trim());
          return vides.length ? { ...suite, prestations: [...suite.prestations, ...vides] } : suite;
        });
        // « Enregistré : ton site est à jour » seulement quand la page publique est régénérée.
        await rafraichirPagePublique();
        if ("reseaux" in corps) setRefusReseau(null);
        if (refuse.current) setEtat("erreur");
        else {
          if (!Object.keys(enAttente.current).length) setEtat("enregistre");
          setErreur(null);
        }
      } catch (e) {
        // DÉVELOPPEUR SENIOR (19 novembre 2026) : un envoi raté ne perd plus rien. Avant, le lot partait à la poubelle ;
        // un changement suivant affichait « Enregistré » sans lui. Le lot revient en attente (ce qui a été changé depuis
        // passe devant) ; un champ refusé par le serveur reste de côté avec son erreur, et le reste repart aussitôt.
        const err = e instanceof ApiError ? e : new ApiError("network", 0);
        // « reseaux.instagram » : c'est le champ « reseaux » qui est mis de côté (le reste du lot repart).
        const base = err.champ?.split(".")[0];
        const champ = err.status === 400 && base && base in corps ? (base as keyof Reglages) : null;
        if (err.status === 400 && err.champ?.startsWith("reseaux.")) setRefusReseau({ id: err.champ.slice(8), phrase: err.phrase ?? "Ce lien n'est pas valable." });
        const reste: Partial<Reglages> = { ...corps };
        if (champ) {
          delete reste[champ];
          refuse.current = champ;
        }
        enAttente.current = { ...reste, ...enAttente.current };
        setEtat("erreur");
        setErreur(err.phrase ?? (err.retryable ? "Pas de réseau : ton changement n'est pas encore enregistré. Je réessaie tout seul." : "Ce changement n'a pas été enregistré. Réessaie."));
        if (relance.current) clearTimeout(relance.current);
        if (Object.keys(enAttente.current).length && (champ || err.retryable)) relance.current = setTimeout(() => void enregistrerRef.current(), champ ? 50 : 5000);
      }
    })();
    sauvegarde.current = requete;
    try { await requete; } finally { sauvegarde.current = null; }
  }, []);
  useEffect(() => {
    enregistrerRef.current = enregistrer;
  }, [enregistrer]);
  // Le réseau revient : ce qui attend repart.
  useEffect(() => {
    const repartir = () => {
      if (Object.keys(enAttente.current).length) void enregistrerRef.current();
    };
    window.addEventListener("online", repartir);
    return () => window.removeEventListener("online", repartir);
  }, []);

  const changer = useCallback(
    <K extends keyof Reglages>(cle: K, valeur: Reglages[K]) => {
      setR((avant) => (avant ? { ...avant, [cle]: valeur } : avant));
      enAttente.current = { ...enAttente.current, [cle]: valeur };
      if (refuse.current === cle) refuse.current = null;
      setEtat("enregistrement");
      if (minuteur.current) clearTimeout(minuteur.current);
      minuteur.current = setTimeout(() => void enregistrer(), CHAMPS_TEXTE.has(cle) ? 700 : 50);
    },
    [enregistrer],
  );

  /**
   * « Publier » (Greg, 27 novembre 2026) : ce qui attend encore d'être enregistré part d'abord, puis le brouillon devient le
   * site en ligne. Rien ne se publie tout seul.
   */
  const [publication, setPublication] = useState<"repos" | "en-cours">("repos");
  const publier = useCallback(async () => {
    setPublication("en-cours");
    try {
      if (minuteur.current) clearTimeout(minuteur.current);
      await enregistrer();
      if (refuse.current || Object.keys(enAttente.current).length) return;
      const d = await api<MaPage>("/v1/ma-page/publication", { method: "POST" });
      setData(d);
      setR(d.reglages);
      await rafraichirPagePublique();
      setErreur(null);
      setPanneau("en-ligne");
    } catch (e) {
      // Pas (ou plus) Pro : le panneau « Passe en Pro », le brouillon intact.
      if ((e as ApiError).reason === "publication_reservee") setPanneau("pro");
      else if ((e as ApiError).reason === "nom_entreprise_requis") setPanneau("nom-publier");
      else setErreur((e as ApiError).phrase ?? "Ton site n'a pas été publié. Réessaie.");
    } finally {
      setPublication("repos");
    }
  }, [enregistrer]);
  /** « Publier » : en ligne tout de suite pour un Pro ; sinon le panneau « Passe en Pro » (le brouillon enregistré d'abord). */
  const demanderPublication = useCallback(async () => {
    // Un site sans nom ne se publie pas : le nom d'abord (Greg, 8 décembre 2026).
    if (data && !data.profil.nom.trim()) {
      setPanneau("nom-publier");
      return;
    }
    if (data?.publication?.autorisee === false) {
      if (minuteur.current) clearTimeout(minuteur.current);
      await enregistrer();
      setPanneau("pro");
      return;
    }
    await publier();
  }, [data, enregistrer, publier]);
  // Un compte d'avant (sans nom) : le nom est demandé au premier passage dans Mon site, une fois par visite.
  const nomDemande = useRef(false);
  useEffect(() => {
    if (!data || nomDemande.current || data.profil.nom.trim() || panneau) return;
    nomDemande.current = true;
    setPanneau("nom");
  }, [data, panneau]);

  const demanderPublicationRef = useRef(demanderPublication);
  useEffect(() => {
    demanderPublicationRef.current = demanderPublication;
  }, [demanderPublication]);
  // Lu une seule fois : l'adresse est nettoyée ; abandonné ou refusé, rien ne se publiera plus tard tout seul.
  const retourLu = useRef(false);
  useEffect(() => {
    if (retourLu.current || !retourPaiement) return;
    retourLu.current = true;
    router.replace(guide ? "/mon-site?guide=1" : "/mon-site", { scroll: false });
    if (retourPaiement !== "ok") void api<MaPage>("/v1/ma-page/publication/apres-paiement", { method: "DELETE" }).then((d) => setData(d), () => undefined);
  }, [retourPaiement, router, guide]);
  // « Copier le lien » de l'e-mail « Ton site est en ligne » (Greg, 9 décembre 2026) : un e-mail ne copie rien lui-même ;
  // `?partager=1` ouvre ici le panneau du site en ligne, où le lien se copie d'un toucher. Lu une fois, l'adresse nettoyée.
  const [partageOuvert, setPartageOuvert] = useState(() => parametres.get("partager") === "1");
  const partageLu = useRef(false);
  useEffect(() => {
    if (partageLu.current || !partageOuvert) return;
    partageLu.current = true;
    router.replace(guide ? "/mon-site?guide=1" : "/mon-site", { scroll: false });
  }, [partageOuvert, router, guide]);
  // L'attente : le serveur publie dès que l'abonnement est confirmé (Stripe peut mettre quelques secondes).
  useEffect(() => {
    if (panneau !== "attente") return;
    let fini = false;
    const debut = Date.now();
    const lire = async () => {
      try {
        const d = await api<MaPage>("/v1/ma-page");
        if (fini) return;
        if (d.reglages.visible && !d.publication?.enAttentePaiement) {
          setData(d);
          setR(d.reglages);
          await rafraichirPagePublique();
          setPanneau("en-ligne");
          return;
        }
        // Abonné mais la publication n'a pas suivi (marque effacée) : on publie d'ici.
        if (d.publication?.autorisee && !d.publication.enAttentePaiement && Date.now() - debut > 4000) {
          const p = await api<MaPage>("/v1/ma-page/publication", { method: "POST" });
          setData(p);
          setR(p.reglages);
          setPanneau("en-ligne");
          return;
        }
      } catch {
        // On relit au prochain tour.
      }
      if (Date.now() - debut > 45_000) setAttenteLente(true);
    };
    const t = setInterval(() => void lire(), 1500);
    void lire();
    return () => {
      fini = true;
      clearInterval(t);
    };
  }, [panneau]);

  const aPublier = !!data?.reglages.visible && !!data?.publication?.changementsAPublier;

  const couverture = data?.photos.find((p) => p.role === "couverture" && p.id === data.reglages.couvertureId) ?? null;

  // L'aperçu se dessine avec ce qui est à l'écran, à chaque toucher (une couleur change : le site change aussitôt).
  const contenu = useMemo<ContenuPage | null>(() => {
    if (!data || !r) return null;
    const vide = (s: string | null) => (s?.trim() ? s.trim() : null);
    const defaut = photoDefautDe(r.photoDefaut, data.contenu.metiers);
    return {
      ...data.contenu,
      couleur: r.couleur,
      couleurBoutons: r.couleurBoutons,
      modele: r.modele ?? null,
      design: r.design ?? null,
      photoDefaut: defaut ? photoPubliqueDefaut(defaut) : null,
      creditPhoto: !data.contenu.couverture && defaut ? defaut.credit : null,
      prestations: r.prestations.filter((x) => x.titre.trim()),
      // Greg, 29 novembre 2026 : sans chantier à lui, l'aperçu montre deux ou trois exemples de son métier, marqués
      // « Exemple » ; ils ne sont jamais publiés (le serveur ne les connaît pas).
      realisations: data.contenu.realisations.length ? data.contenu.realisations : realisationsExemple(data.contenu.metiers),
      // LE LOGO D'EXEMPLE (Greg, 9 décembre 2026) : sans logo à lui, l'aperçu montre le logo Mobiiz (sur sa plaque blanche,
      // lisible sur toutes les barres), pour que le site ait l'air fini. Comme les chantiers d'exemple, il n'existe que
      // dans le navigateur : le serveur ne le connaît pas, le site publié montre le nom de l'entreprise.
      titrePersonnalise: vide(r.titrePersonnalise ?? null),
      accroche: vide(r.accroche),
      // Greg, 29 novembre 2026 : sans présentation à lui, l'aperçu montre un texte d'exemple de son métier, marqué « Exemple ».
      presentation: vide(r.presentation) ?? presentationExemple(data.contenu.metiers, r.zoneIntervention?.mode === "ville" ? r.zoneIntervention.ville : data.profil.zone),
      exemples: { presentation: !vide(r.presentation) && !!presentationExemple(data.contenu.metiers, null) },
      telephone: vide(r.telephone) ?? data.profil.telephone,
      zone: r.zoneIntervention?.mode === "ville" ? r.zoneIntervention.ville : data.contenu.zone,
      zoneIntervention: phraseZone(r.zoneIntervention),
      horaires: vide(r.horaires),
      siteWeb: vide(r.siteWeb),
      // L'aperçu ne montre le bouton que pour un lien que le serveur acceptera.
      lienGoogle: lienGooglePropre(r.lienGoogle),
      // Seulement les réseaux valables (comme le serveur) : l'aperçu n'affiche jamais un lien qui serait refusé.
      reseaux: reseauxLus(r.reseaux),
      engagements: r.engagements,
      creeeEn: r.creeeEn,
      certifications: r.certifications,
      verifiee: data.profil.verifiee && !r.masquerBadgeVerifie,
      adressePostale: r.afficherAdresse ? data.profil.adressePostale : null,
      // La page privée n'a pas de logo public : l'aperçu lit celui du compte.
      // LE LOGO D'EXEMPLE (Greg, 9 décembre 2026) : sans logo à lui (ou avec celui de Mobiiz, refusé), l'aperçu montre le
      // logo Mobiiz sur sa plaque blanche, pour que le site ait l'air fini. Comme les chantiers d'exemple, il n'existe que
      // dans le navigateur : le serveur ne le connaît pas, le site publié montre le nom de l'entreprise.
      logo: data.profil.logo && !data.profil.logoMobiiz ? `/v1/company/logo?v=${versionLogo}` : LOGO_EXEMPLE,
    };
  }, [data, r, versionLogo]);
  const exemples = useMemo(() => {
    if (!contenu) return [];
    const x: string[] = [];
    const chantiers = contenu.realisations.filter((c) => c.exemple).length;
    if (chantiers) x.push(`${chantiers} chantier${chantiers > 1 ? "s" : ""} d'exemple`);
    if (contenu.exemples?.presentation) x.push("la présentation d'exemple");
    if (contenu.logo === LOGO_EXEMPLE) x.push("le logo d'exemple");
    return x;
  }, [contenu]);

  /** « Retour » ou « OK » : ce qui attend part au brouillon tout de suite, puis l'écran d'entrée revient. */
  const fermerRubrique = useCallback(() => {
    if (minuteur.current) {
      clearTimeout(minuteur.current);
      minuteur.current = null;
      void enregistrer();
    }
    setOnglet(null);
    setGalerie(false);
  }, [enregistrer]);

  const ouvrir = (o: Onglet) => {
    // Téléphone : toucher l'onglet ouvert referme le tiroir.
    setOnglet((avant) => (!ordinateur && avant === o ? null : o));
    setGalerie(false);
  };

  // La barre noire des modèles (Greg, 8 décembre 2026) : sa hauteur réservée sous l'aperçu ; le sens du dernier changement,
  // pour que le site arrive du bon côté ; et le glissement de l'aperçu lui-même (modèle suivant ou précédent).
  const [hauteurBarreModeles, setHauteurBarreModeles] = useState(0);
  const [sensModele, setSensModele] = useState<1 | -1>(1);
  const glisser = useGlisserModele();
  if (chargement && !data) return <p className="text-[15px] text-muted">Ton site ne s&apos;est pas chargé. Vérifie ta connexion et réessaie.</p>;
  if (!data || !r || !contenu) return <Skeleton lines={6} label="Chargement de ton site…" />;

  const url = `${window.location.origin}/e/${r.adresse}`;
  const cleEtape = `mobiiz-vitrine-etape:${r.adresse}`;
  const clePlusLoin = `mobiiz-vitrine-plus-loin:${r.adresse}`;
  function allerEtape(etape: EtapeVitrine) {
    if (etape !== "photos") { setPhotoEssayee(null); setGalerie(false); }
    if (etape === "couleurs" && etapeGuidee !== "couleurs") setCouleursAvant({ couleur: r!.couleur, couleurBoutons: r!.couleurBoutons });
    try { localStorage.setItem(cleEtape, etape); } catch { /* Le brouillon reste sauvegardé par le serveur. */ }
    try {
      const i = ETAPES_VITRINE.findIndex(([id]) => id === etape);
      if (i > Number(localStorage.getItem(clePlusLoin) ?? "0")) localStorage.setItem(clePlusLoin, String(i));
    } catch { /* Sans stockage, les étapes s'ouvrent au fil du parcours. */ }
    setEtapeGuidee(etape);
  }
  function reprendre() {
    let ancienne: string | null = null;
    try { ancienne = localStorage.getItem(cleEtape); } catch { /* Le parcours peut repartir de Modèles. */ }
    allerEtape(ETAPES_VITRINE.find(([id]) => id === ancienne)?.[0] ?? "modeles");
  }
  if (guide !== guideOuvert) {
    setGuideOuvert(guide);
    if (guide) reprendre();
    else { setEtapeGuidee(null); setGalerie(false); setPhotoEssayee(null); setPhotoACadrer(null); }
  }
  /** « Modifier en 9 étapes » : le parcours guidé, sur le même brouillon. */
  function ouvrirGuide() {
    guidePousse.current = true;
    router.push("/mon-site?guide=1", { scroll: false });
  }
  /** « Retour » ou « Terminer » du parcours : ce qui attend part au brouillon, puis l'écran à barre latérale revient. */
  function fermerGuide() {
    if (minuteur.current) {
      clearTimeout(minuteur.current);
      minuteur.current = null;
      void enregistrer();
    }
    if (guidePousse.current) {
      guidePousse.current = false;
      router.back();
    } else router.replace("/mon-site", { scroll: false });
  }
  const dejaCommence = !!(data.publication?.publieLe || r.modelePrecedent || r.accroche || r.presentation || r.titrePersonnalise || r.couleur || r.couleurBoutons || r.photoDefaut || r.telephone || data.photos.length || data.realisations.length);
  // Un site déjà commencé ou publié : les huit numéros du parcours sont un accès direct à chaque rubrique.
  let dejaVues = dejaCommence ? ETAPES_VITRINE.length - 1 : 0;
  try { dejaVues = Math.max(dejaVues, Number(localStorage.getItem(clePlusLoin) ?? "0") || 0); } catch { /* idem */ }

  const theme = data.choix.theme;
  const couleurActive = r.couleur ?? null;
  const teinteMetier = data.choix.teintes.find((x) => x.id === theme.teinte)!;
  const couvertureEnCours = data.photos.some((p) => p.role === "couverture" && p.statut === "traitement");
  const actif = ordinateur ? (onglet ?? "modeles") : onglet;
  const photosOk = data.choix.stockagePhotos && data.reglages.photosAccord;
  const photoMetier = (() => {
    const p = photoDefautDe(null, data.contenu.metiers);
    return p ? (data.choix.photosDefaut.find((x) => x.id === p.id) ?? null) : null;
  })();
  const photoEnCouverture = couverture?.variantes[1]?.webp ?? couverture?.variantes[0]?.webp ?? (contenu.photoDefaut ? contenu.photoDefaut.variantes[0]!.webp : null);
  const accord = async () => {
    const d = await api<MaPage>("/v1/ma-page/accord-photos", { method: "POST" }).catch(() => null);
    if (d) setData(d);
    else setErreur("Ton accord n'a pas été enregistré. Réessaie.");
  };
  const choisirPhotoDefaut = async (id: string | null) => {
    // Choisir dans la galerie remplace la couverture envoyée : la photo de la galerie prend sa place.
    if (couverture) {
      const d = await api<MaPage>("/v1/ma-page/couverture", { method: "DELETE" }).catch(() => null);
      if (d) setData(d);
    }
    changer("photoDefaut", id);
  };

  const illustrationEssayee = etapeGuidee === "photos" && photoEssayee ? photoDefautDe(photoEssayee.id, contenu.metiers) : null;
  const contenuGuide = illustrationEssayee ? { ...contenu, couverture: null, photoDefaut: photoPubliqueDefaut(illustrationEssayee), creditPhoto: illustrationEssayee.credit } : contenu;

  const photoMiniature = contenu ? photoAccueil(contenu)?.variantes[0]?.webp : undefined;

  const champTitre = <Champ label="Titre du site" valeur={r.titrePersonnalise ?? ""} onChange={(v) => changer("titrePersonnalise", v || null)} max={90} placeholder={titreAccueil({ ...contenu, titrePersonnalise: null })} aide="Laisse vide pour afficher automatiquement ton métier et ta ville." />;
  const champAccroche = <Champ label="Accroche" valeur={r.accroche ?? ""} onChange={(v) => changer("accroche", v || null)} max={data.choix.limites.accroche} placeholder={theme.accroche.replace("{zone}", contenu.zone ? ` à ${contenu.zone}` : "")} aide="Une phrase sous ton nom. Vide : ton métier et ta ville." />;
  const champTelephone = <Champ label="Téléphone" type="tel" inputMode="tel" valeur={r.telephone ?? ""} onChange={(v) => changer("telephone", v || null)} max={25} placeholder={data.profil.telephone ?? "06 12 34 56 78"} aide={data.profil.telephone ? "Vide : celui de ton profil, mis à jour tout seul." : "Le bouton « Appeler » apparaît avec un numéro."} />;
  const champZone = <ChampZone valeur={r.zoneIntervention} villeDuProfil={data.profil.zone} onChange={(z) => changer("zoneIntervention", z)} />;
  const envoyerCouverture = async (fichier: File) => {
    setErreur(null);
    const refus = await envoyerPhoto(fichier, "couverture");
    if (!refus) await charger();
    return refus;
  };
  const blocCouverture = (edition = false) => edition && photoACadrer ? (
    <CadrageCouverture fichier={photoACadrer} onAnnuler={() => setPhotoACadrer(null)} onEnvoyer={envoyerCouverture} />
  ) : (
    <Bloc titre="Photo de couverture" aide="La grande photo en haut de ton site. Sans photo à toi, une belle photo de ton métier s'affiche.">
      <div className="relative aspect-[16/9] overflow-hidden rounded-2xl border border-line bg-black/5">
        {photoEnCouverture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoEnCouverture} alt="Photo de couverture" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center p-4 text-center text-[14px] text-muted">{couvertureEnCours ? "Préparation de la photo…" : "Pas encore de photo."}</span>
        )}
        {couvertureEnCours ? <Loader2 size={20} className="absolute top-3 right-3 motion-safe:animate-spin" aria-hidden="true" /> : null}
        <span className="absolute bottom-2 left-2 rounded-full bg-black/65 px-2.5 py-1 text-[12px] font-bold text-white">{couverture ? "Ta photo" : "Photo de la galerie"}</span>
      </div>
      {data.choix.stockagePhotos && !data.reglages.photosAccord ? <AccordPhotos onAccord={() => void accord()} /> : null}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
        <BoutonFichier
          libelle={couverture ? "Changer ma photo" : "Ajouter une photo"}
          actif={photosOk}
          onFichier={edition ? (f) => { setGalerie(false); setPhotoACadrer(f); } : async (f) => {
            const refus = await envoyerCouverture(f);
            if (refus) setErreur(refus);
          }}
        />
        <button type="button" onClick={() => setGalerie((v) => !v)} aria-expanded={galerie} className="pressable inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-ink/80 px-4 text-[15px] font-extrabold">
          <Images size={18} aria-hidden="true" /> Choisir dans la galerie <ChevronDown size={16} aria-hidden="true" className={galerie ? "rotate-180" : ""} />
        </button>
      </div>
      {!data.choix.stockagePhotos ? <p className="rounded-xl border border-accent/60 bg-surface px-3 py-2 text-[13.5px] font-semibold text-ink">{PHRASE_STOCKAGE}</p> : data.choix.stockagePhotos && !data.reglages.photosAccord ? <p className="text-[14px] text-muted">Coche la case ci-dessus pour envoyer tes photos.</p> : null}
      {galerie ? <GalerieDefaut photos={data.choix.photosDefaut} choisie={photoEssayee ? photoEssayee.id : couverture ? "__aucune__" : r.photoDefaut} metierPhoto={photoMetier}
        onChoisir={(id) => { if (etapeGuidee) setPhotoEssayee({ id }); else void choisirPhotoDefaut(id); }} /> : null}
      {etapeGuidee === "photos" && photoEssayee ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPhotoEssayee(null)}>Annuler l’essai</Button>
          <Button onClick={async () => {
            if (couverture && !window.confirm("Remplacer ta photo de couverture par cette illustration ?")) return;
            await choisirPhotoDefaut(photoEssayee.id);
            setPhotoEssayee(null);
          }}>Choisir cette photo</Button>
        </div>
      ) : null}
      {couverture ? (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1 justify-self-start text-[14px] font-bold text-muted underline"
          onClick={async () => {
            const d = await api<MaPage>("/v1/ma-page/couverture", { method: "DELETE" }).catch(() => null);
            if (d) {
              setData(d);
              void rafraichirPagePublique();
            }
          }}
        >
          <Trash2 size={14} aria-hidden="true" /> Retirer ma photo (la galerie reprend sa place)
        </button>
      ) : null}
    </Bloc>
  );

  const blocGaranties = (
    <Bloc titre="Tes garanties">
      <span className="text-[14px] font-bold">Tes engagements</span>
      <div className="flex flex-wrap gap-2">
        {data.choix.engagements.map((c) => {
          const coche = r.engagements.includes(c);
          return (
            <button key={c} type="button" aria-pressed={coche} onClick={() => changer("engagements", coche ? r.engagements.filter((x) => x !== c) : [...r.engagements, c])} className={`pressable min-h-11 rounded-full border-2 px-3 text-[14px] font-bold ${coche ? "border-accent bg-accent/20" : "border-line"}`}>
              {coche ? "✓ " : ""}
              {c}
            </button>
          );
        })}
      </div>
      <span className="text-[14px] text-muted">Coche seulement ce que tu fais vraiment : ils s&apos;affichent en haut de ton site.</span>
      <AnneeChamp valeur={r.creeeEn} onChange={(n) => changer("creeeEn", n)} />
      <span className="text-[14px] font-bold">Certifications et assurances</span>
      <div className="flex flex-wrap gap-2">
        {[...new Set([...data.choix.certifications, ...r.certifications])].map((c) => {
          const coche = r.certifications.includes(c);
          return (
            <button key={c} type="button" aria-pressed={coche} onClick={() => changer("certifications", coche ? r.certifications.filter((x) => x !== c) : [...r.certifications, c].slice(0, 10))} className={`pressable min-h-11 rounded-full border-2 px-3 text-[14px] font-bold ${coche ? "border-accent bg-accent/20" : "border-line"}`}>
              {coche ? "✓ " : ""}
              {c}
            </button>
          );
        })}
      </div>
      {r.certifications.length < 10 ? (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          const formulaire = event.currentTarget;
          const valeur = String(new FormData(formulaire).get("certification") ?? "").trim();
          if (!valeur || r.certifications.some((c) => c.toLowerCase() === valeur.toLowerCase())) return;
          changer("certifications", [...r.certifications, valeur]);
          formulaire.reset();
        }}>
          <input name="certification" placeholder="Ex. : Handibat" aria-label="Autre certification" maxLength={60} required className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[16px]" />
          <button type="submit" className="pressable min-h-11 rounded-full border border-line px-3 text-[14px] font-bold">Ajouter</button>
        </form>
      ) : <p className="text-[14px] text-muted">Dix certifications et assurances au maximum.</p>}
      <p className="text-[14px] text-muted">Indique uniquement les certifications et assurances que tu détiens et qui sont à jour.</p>
      {data.profil.verifiee ? (
        <Interrupteur actif={!r.masquerBadgeVerifie} onChange={(v) => changer("masquerBadgeVerifie", !v)} label="Afficher le badge Entreprise vérifiée" aide="Ce réglage concerne uniquement la vitrine." />
      ) : (
        <p className="text-[14px] text-muted">Le badge « Entreprise vérifiée » est réservé aux entreprises dont le SIRET a été vérifié.</p>
      )}
    </Bloc>
  );

  // L'étape « Logo » du parcours en 9 étapes (Greg, 6 décembre 2026) : le logo en grand, « Changer de logo », « Recadrer »,
  // « Retirer », les uns sous les autres. La barre latérale garde le petit bloc.
  const logoBloc = (grand: boolean) => {
    const contenuLogo = (
      <>
      {data.profil.logoMobiiz ? <AvisLogoMobiiz /> : null}
      {grand ? (
        <p className="text-[15px] text-muted">
          {data.profil.logo
            ? "Il s'affiche en haut de ton site et sur tes demandes de prix."
            : "Le logo Mobiiz est là pour l'exemple. Mets le tien, ou ton nom s'affichera à la place."}
        </p>
      ) : null}
      <div className={grand ? "grid gap-3" : "flex flex-wrap items-center gap-3"}>
        {data.profil.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/v1/company/logo?v=${versionLogo}`} alt="Logo actuel" className={grand ? "h-48 w-full rounded-3xl border border-line bg-white object-contain p-6" : "size-16 rounded-xl border border-line bg-white object-contain"} />
        ) : grand ? (
          <span className="relative grid h-48 w-full place-items-center rounded-3xl border border-dashed border-line bg-surface px-4" aria-label="Logo d'exemple : le logo Mobiiz">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={LOGO_EXEMPLE} alt="" className="h-16 w-auto" />
            <span className="absolute top-3 left-3 rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-extrabold text-on-accent">Exemple</span>
          </span>
        ) : (
          <span className="flex size-16 items-center justify-center rounded-xl bg-[#1b2229] text-[18px] font-extrabold text-accent" aria-label="Sans logo : tes initiales">
            {initiales(data.profil.nom)}
          </span>
        )}
        <BoutonFichier
          libelle={grand ? (data.profil.logo ? "Changer de logo" : "Ajouter mon logo") : data.profil.logo ? "Changer le logo" : "Ajouter un logo"}
          actif
          // Recadrer son logo (Greg, 6 décembre 2026) : le logo choisi passe d'abord par le recadrage, marges retirées.
          onFichier={(f) => { setErreur(null); setLogoACadrer(f); }}
        />
        {data.profil.logo && !logoACadrer ? (
          <button
            type="button"
            className={grand ? "pressable min-h-12 rounded-2xl border border-line bg-surface px-4 text-[15px] font-extrabold" : "pressable min-h-11 rounded-full border border-line px-3 text-[14px] font-bold"}
            onClick={async () => {
              const f = await logoActuel(versionLogo);
              if (f) setLogoACadrer(f);
              else setErreur("Ton logo ne s'est pas chargé. Réessaie.");
            }}
          >
            {grand ? "Recadrer" : "Recadrer mon logo"}
          </button>
        ) : null}
        {data.profil.logo || data.profil.logoMobiiz ? (
          <button
            type="button"
            className={grand ? "pressable min-h-12 rounded-2xl border border-line bg-surface px-4 text-[15px] font-extrabold text-danger" : "min-h-11 text-[14px] font-bold text-muted underline"}
            onClick={async () => {
              if (!window.confirm("Retirer le logo ? Il disparaît aussi de tes demandes de prix.")) return;
              await api("/v1/company/logo", { method: "DELETE" }).catch(() => undefined);
              await charger();
              void rafraichirPagePublique();
            }}
          >
            {grand ? "Retirer" : "Retirer le logo"}
          </button>
        ) : null}
      </div>
      {logoACadrer ? (
        <CadrageLogo
          key={logoACadrer.name + logoACadrer.size}
          fichier={logoACadrer}
          nom={data.profil.nom}
          onAnnuler={() => setLogoACadrer(null)}
          onEnvoyer={async (logo) => {
            const r = await envoyerLogoRecadre(logo);
            if ("refus" in r) return r.refus;
            setVersionLogo((v) => v + 1);
            setErreur(null);
            setLogoACadrer(null);
            await charger();
            void rafraichirPagePublique();
            return null;
          }}
        />
      ) : null}
      </>
    );
    return grand ? <div className="grid gap-3">{contenuLogo}</div> : (
      <Bloc titre="Logo" aide="Le même que sur tes demandes de prix. Sans logo, ton nom s'affiche.">{contenuLogo}</Bloc>
    );
  };
  const blocLogo = logoBloc(false);

  // LES RÉSEAUX SOCIAUX (Greg, 11 décembre 2026) : un lien ou juste « @nom » ; vide = rien sur le site. La fiche Google
  // (avis) est ici aussi (avant : dans « Coordonnées »).
  const blocReseaux = (
    <Bloc titre="Réseaux sociaux">
      <p className="text-[14px] text-muted">Facultatif. Colle le lien de ta page ou écris juste ton @nom : les icônes apparaissent près du contact et en bas de ton site.</p>
      {RESEAUX_SITE.map((x) => (
        <div key={x.id} className="grid gap-1">
          <Champ label={x.nom} type="text" inputMode="url" valeur={r.reseaux?.[x.id] ?? ""} onChange={(v) => changer("reseaux", { ...(r.reseaux ?? {}), [x.id]: v })} max={300} placeholder={x.exemple} />
          {refusReseau?.id === x.id ? <p role="alert" className="text-[14px] font-bold text-[#B42318]">{refusReseau.phrase}</p> : null}
        </div>
      ))}
      <Champ label="Fiche Google (avis)" type="url" inputMode="url" valeur={r.lienGoogle ?? ""} onChange={(v) => changer("lienGoogle", v || null)} max={500} placeholder="https://maps.app.goo.gl/…" aide="Dans Google Maps, ouvre ta fiche, touche « Partager » et colle le lien ici." />
    </Bloc>
  );
  const contactCoordonnees = (
      <Bloc titre="Coordonnées">
        <div className="rounded-2xl bg-black/5 p-3 text-[14px]">
          <p>
            <span className="font-bold">{data.profil.nom}</span> · {data.profil.metiers.map((m) => LIBELLES[m] ?? m).join(", ") || "métier à choisir"}
          </p>
          <p className="text-muted">
            Repris de ton profil et synchronisés. <Link href="/compte/entreprise" className="font-bold underline">Modifier dans Mon entreprise</Link>
          </p>
        </div>
        {champTelephone}
        {champZone}
        <Champ label="Horaires" valeur={r.horaires ?? ""} onChange={(v) => changer("horaires", v || null)} max={200} placeholder="Du lundi au vendredi, 8 h – 18 h" />
        <Champ label="Ton autre site internet" type="url" inputMode="url" valeur={r.siteWeb ?? ""} onChange={(v) => changer("siteWeb", v || null)} max={200} placeholder="www.mon-entreprise.fr" aide="Si tu en as déjà un : un lien « Voir mon site » apparaît en bas de ton site Mobiiz." />
        {data.profil.adressePostale ? <Interrupteur actif={r.afficherAdresse} onChange={(v) => changer("afficherAdresse", v)} label="Afficher mon adresse" aide={`${data.profil.adressePostale}. Désactivé : seule ta zone s'affiche.`} /> : null}
        <p className="text-[14px] text-muted">« Demander un devis » : le message du client t&apos;arrive par e-mail et dans « Messages et réponses ». Ton e-mail n&apos;est jamais montré.</p>
      </Bloc>
  );
  // LE DESIGN 2026 (Greg, 24 décembre 2026) : un site déjà créé garde son design tant que l'artisan n'a pas touché ce bouton.
  // Comme le reste, le changement va au brouillon : rien ne change en ligne avant « Publier », et on revient en arrière d'un toucher.
  const design2026 = r.design === "2026";
  const blocDesign = (
    <section data-testid="design-site" aria-label="Design du site" className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-line bg-surface p-4">
      <h3 className="text-[17px] font-extrabold">{design2026 ? "Design 2026 choisi" : "Nouveau : le design 2026"}</h3>
      <p className="text-[14px] text-muted">
        {design2026
          ? "Grande mise en page sur ordinateur, galerie et typographies refaites. Tes textes et tes photos sont les mêmes."
          : "Une mise en page plus soignée, qui prend toute la largeur sur ordinateur. Tes textes et tes photos ne changent pas, et rien ne change en ligne avant « Publier »."}
      </p>
      {design2026 ? (
        <Button variant="secondary" onClick={() => changer("design", null)}>
          <Undo2 size={18} aria-hidden="true" /> Revenir au design d&apos;origine
        </Button>
      ) : (
        <Button onClick={() => changer("design", "2026")}>Passer au design 2026</Button>
      )}
    </section>
  );
  const panneaux: Record<Onglet, React.ReactNode> = {
    modeles: (
      <>
        {blocDesign}
        {/* Les modèles de site (Greg, 27 novembre 2026) : même contenu, autre habillage, un toucher. Le site à côté change
            aussitôt ; rien n'est en ligne avant « Publier ». */}
        <Bloc titre="Modèle du site" aide="Ton contenu reste le même : seul l'habillage change. Rien ne change en ligne avant « Publier ».">
          <div
            role="radiogroup"
            aria-label="Modèle du site"
            className="grid grid-cols-2 gap-3"
            onKeyDown={(event) => {
              const directions: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 };
              const pas = directions[event.key];
              if (pas === undefined) return;
              const cartes = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
              const position = cartes.findIndex((carte) => carte === event.target);
              if (position < 0) return;
              event.preventDefault();
              const suivante = cartes[(position + pas + cartes.length) % cartes.length];
              suivante?.focus();
              suivante?.click();
            }}
          >
            {(data.choix.modeles ?? []).map((m, i) => {
              const choisi = (r.modele ?? data.choix.modeles![0]!.id) === m.id;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={choisi} tabIndex={choisi ? 0 : -1} onClick={() => changer("modele", i === 0 ? null : m.id)} className={`pressable flex flex-col items-stretch gap-2 rounded-2xl border-2 p-2.5 text-left shadow-sm transition-shadow hover:shadow-card focus-visible:outline-2 focus-visible:outline-offset-2 ${choisi ? "border-accent bg-accent text-on-accent shadow-card" : "border-line bg-surface text-ink hover:border-ink/40"}`}>
                  <Miniature modele={m.id} teinte={r.couleur ?? "#1F2A37"} boutons={r.couleurBoutons ?? "#FED206"} photo={photoMiniature} />
                  <span className="px-1 text-[15px] font-extrabold">
                    {m.nom}
                    {choisi ? <span className="ml-2 rounded-full bg-[#14110F] px-2 py-0.5 text-[12px] font-extrabold text-white">Choisi</span> : null}
                  </span>
                  <span className={`px-1 pb-1 text-[13px] leading-snug ${choisi ? "" : "text-muted"}`}>{m.description}</span>
                </button>
              );
            })}
          </div>
        </Bloc>
        {r.modelePrecedent && (data.choix.modeles?.length ?? 0) > 1 && r.modelePrecedent !== (r.modele ?? data.choix.modeles![0]!.id) ? (
          <Button variant="secondary" onClick={() => changer("modele", r.modelePrecedent === data.choix.modeles![0]!.id ? null : r.modelePrecedent!)}>
            <Undo2 size={18} aria-hidden="true" /> Revenir au modèle {data.choix.modeles!.find((m) => m.id === r.modelePrecedent)?.nom ?? "précédent"}
          </Button>
        ) : null}
      </>
    ),
    couleurs: (
      <>
        {/* Les palettes (Greg, 27 novembre 2026) : la teinte et les boutons d'un toucher ; le jaune Mobiiz n'est qu'un choix. */}
        <Bloc titre="Palettes" aide="Une teinte et une couleur de boutons qui vont ensemble. Tu peux ensuite changer l'une ou l'autre.">
          <div role="radiogroup" aria-label="Palettes" className="grid grid-cols-2 gap-2">
            {PALETTES_SITE.map((p) => {
              const choisie = (r.couleur ?? "").toLowerCase() === p.teinte.toLowerCase() && (r.couleurBoutons ?? "#FED206").toLowerCase() === p.boutons.toLowerCase();
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={choisie}
                  onClick={() => {
                    changer("couleur", p.teinte);
                    changer("couleurBoutons", p.boutons.toLowerCase() === "#fed206" ? null : p.boutons);
                  }}
                  className={`pressable flex min-h-14 items-center gap-2.5 rounded-2xl border-2 p-2 pr-3 text-left text-[14px] font-bold text-ink ${choisie ? "border-accent bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)]" : "border-line"}`}
                >
                  <span className="grid size-10 shrink-0 place-items-end overflow-hidden rounded-xl p-1.5 ring-1 ring-line" style={{ background: p.teinte }} aria-hidden="true">
                    <span className="h-2 w-5 rounded-full" style={{ background: p.boutons }} />
                  </span>
                  <span className="min-w-0 leading-tight">{p.nom}</span>
                </button>
              );
            })}
          </div>
        </Bloc>
        <Bloc titre="Couleur des boutons" aide="« Appeler », « Demander un devis », les petits traits et la ville du titre.">
          <div role="radiogroup" aria-label="Couleur des boutons" className="grid grid-cols-3 gap-2">
            {data.choix.couleursBoutons.map((c, i) => {
              // Le jaune Mobiiz est la valeur par défaut : choisi, rien n'est enregistré (null).
              const choisi = (r.couleurBoutons?.toLowerCase() ?? "#fed206") === c.hex.toLowerCase();
              return (
                <button key={c.id} type="button" role="radio" aria-checked={choisi} aria-label={c.nom} onClick={() => changer("couleurBoutons", i === 0 ? null : c.hex)} className={`pressable grid justify-items-center gap-1.5 rounded-2xl border-2 px-1 py-2.5 text-[12.5px] font-bold text-ink ${choisi ? "border-accent bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)]" : "border-line"}`}>
                  {/* Un vrai petit bouton, dans sa couleur. */}
                  <span className="flex h-8 w-full max-w-[84px] items-center justify-center rounded-full text-[11px] font-extrabold ring-1 ring-line" style={{ background: c.hex, color: texteSurCouleur(c.hex) }} aria-hidden="true">
                    Appeler
                  </span>
                  <span className="text-center leading-tight">{c.nom}</span>
                </button>
              );
            })}
          </div>
        </Bloc>
        <Bloc titre="Teinte" aide="La couleur des fonds sombres : le contact, ton logo, l'accueil sans photo.">
          <div role="radiogroup" aria-label="Teinte de la page" className="grid grid-cols-2 gap-2">
            {[{ id: "metier", nom: "Selon le métier", hex: teinteMetier.hex, valeur: null as string | null }, ...data.choix.teintes.map((c) => ({ ...c, valeur: c.hex as string | null }))].map((c) => {
              const choisi = couleurActive === c.valeur;
              return (
                <button key={c.id} type="button" role="radio" aria-checked={choisi} onClick={() => changer("couleur", c.valeur)} className={`pressable flex min-h-14 items-center gap-2.5 rounded-2xl border-2 p-2 pr-3 text-left text-[14px] font-bold text-ink ${choisi ? "border-accent bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)]" : "border-line"}`}>
                  {/* La pastille montre le rendu : la teinte et la couleur des boutons. */}
                  <span className="relative grid size-10 shrink-0 place-items-end overflow-hidden rounded-xl p-1.5 ring-1 ring-line" style={{ background: `radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, ${c.hex} 85%, white 10%), ${c.hex} 70%)` }} aria-hidden="true">
                    <span className="h-1.5 w-4 rounded-full" style={{ background: r.couleurBoutons ?? "#FED206" }} />
                  </span>
                  <span className="min-w-0">{c.nom}</span>
                  {choisi ? <Check size={16} className="ml-auto shrink-0" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </Bloc>
      </>
    ),
    photos: (
      <>
        {blocCouverture()}
        {blocLogo}
      </>
    ),
    prestations: (
      <Bloc titre="Prestations" aide={`Ce que tu fais, en quelques blocs : un titre et une phrase. ${data.choix.limites.prestations} au plus.`}>
        {r.prestations.map((x, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-2xl bg-black/5 p-3">
            <div className="flex items-center gap-2">
              <input
                aria-label={`Titre de la prestation ${i + 1}`}
                value={x.titre}
                maxLength={60}
                placeholder="Couverture ardoise"
                autoFocus={!x.titre && i === r.prestations.length - 1}
                onChange={(e) => changer("prestations", r.prestations.map((y, k) => (k === i ? { ...y, titre: e.target.value } : y)))}
                className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[16px] font-bold"
              />
              <button type="button" aria-label={`Retirer la prestation ${x.titre || i + 1}`} onClick={() => changer("prestations", r.prestations.filter((_, k) => k !== i))} className="flex size-11 shrink-0 items-center justify-center rounded-full">
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
            <textarea {...TEXTE_LIBRE}
              aria-label={`Phrase de la prestation ${i + 1}`}
              value={x.texte}
              maxLength={200}
              rows={2}
              // La case prend la hauteur de son texte (avant : deux lignes, le reste coupé à l'écran).
              ref={(el) => {
                if (!el) return;
                el.style.height = "auto";
                el.style.height = `${el.scrollHeight + 2}px`;
              }}
              placeholder="Une phrase pour dire ce que tu fais."
              onChange={(e) => changer("prestations", r.prestations.map((y, k) => (k === i ? { ...y, texte: e.target.value } : y)))}
              className="w-full min-w-0 resize-none overflow-hidden rounded-xl border border-line bg-surface px-3 py-2 text-[15px]"
            />
          </div>
        ))}
        {r.prestations.length < data.choix.limites.prestations ? (
          <div className="flex flex-wrap gap-2">
            {theme.prestations
              .filter((x) => !r.prestations.some((y) => y.titre === x.titre))
              .map((x) => (
                <button key={x.titre} type="button" onClick={() => changer("prestations", [...r.prestations, x])} className="pressable inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-line px-3 text-[14px] font-bold">
                  <Plus size={16} aria-hidden="true" /> {x.titre}
                </button>
              ))}
            <button type="button" onClick={() => changer("prestations", [...r.prestations, { titre: "", texte: "" }])} className="pressable inline-flex min-h-11 items-center gap-1 rounded-full border-2 border-line px-3 text-[14px] font-bold">
              <Plus size={16} aria-hidden="true" /> Autre prestation
            </button>
          </div>
        ) : null}
      </Bloc>
    ),
    chantiers: (
      <Bloc titre="Mes chantiers" aide="Un chantier = un titre et quelques photos. Sur ton site, la première photo s'affiche en grand ; on la touche pour voir les autres.">
        {data.realisations.length === 0 && realisationsExemple(data.contenu.metiers).length ? (
          <p className="rounded-xl bg-black/5 px-3 py-2 text-[14px]">Ton aperçu montre des chantiers d&apos;exemple, marqués « Exemple ». Ils ne sont jamais publiés : ton premier chantier les remplace.</p>
        ) : null}
        {/* Sur téléphone, l'avertissement est dans la fiche du chantier, là où l'on ajoute les photos. */}
        {ordinateur ? <p className="rounded-xl bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)] px-3 py-2 text-[14px]">{AVERTISSEMENT_PHOTOS}</p> : null}
        {!data.choix.stockagePhotos ? <p className="rounded-xl bg-black/5 px-3 py-2 text-[14px]">L&apos;envoi de tes propres photos n&apos;est pas encore ouvert sur ce site. Tes chantiers s&apos;afficheront dès qu&apos;il le sera.</p> : null}
        {ordinateur && data.choix.stockagePhotos && !data.reglages.photosAccord ? <AccordPhotos onAccord={() => void accord()} /> : null}
        {ordinateur ? (
          <Chantiers data={data} actif={photosOk} onErreur={setErreur} onChange={(d) => (d ? setData(d) : void charger())} />
        ) : (
          <ChantiersTelephone page={data} actif={photosOk} accord={data.choix.stockagePhotos && !data.reglages.photosAccord ? <AccordPhotos onAccord={() => void accord()} /> : null} onErreur={setErreur} onChange={charger} />
        )}
      </Bloc>
    ),
    apropos: (
      <>
        <Bloc titre="Tes textes">
          {champTitre}
          {champAccroche}
          <Champ label="Présentation" multi valeur={r.presentation ?? ""} onChange={(v) => changer("presentation", v || null)} max={data.choix.limites.presentation} placeholder={theme.presentation} aide="Ta première phrase s'affiche dans une carte sous tes prestations, la suite dans « À propos »." />
        </Bloc>
        <PhotoEquipe data={data} actif={photosOk} onErreur={setErreur} recharger={charger} />
        {blocGaranties}
      </>
    ),
    // Mon site : les coordonnées, puis les réseaux. Le parcours a son étape « Réseaux » à part (une seule fois chacun).
    contact: (
      <>
        {contactCoordonnees}
        {blocReseaux}
      </>
    ),
    publier: (
      <>
        {blocDesign}
        <Bloc titre="Mettre en ligne">
          <div id="visibilite" data-testid="visibilite" className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {exemples.length ? (
              <p data-testid="exemples-non-publies" className="rounded-xl bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)] px-3 py-2 text-[14px]">
                {phraseExemples(exemples)}
              </p>
            ) : null}
            <Interrupteur actif={r.visible} onChange={(v) => v ? void demanderPublication() : changer("visible", false)} label="Page visible" aide={r.visible ? "En ligne : tout le monde peut voir ton site avec le lien." : "Privé : personne ne le voit pour l'instant. Le rendre visible publie ton brouillon."} />
            {aPublier ? (
              <div role="status" className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-2xl bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] p-3">
                <p className="text-[14px] font-bold">Tu as des changements pas encore en ligne.</p>
                <Button pending={publication === "en-cours"} onClick={() => void demanderPublication()}>
                  <Send size={18} aria-hidden="true" /> Publier les changements
                </Button>
              </div>
            ) : r.visible && data.publication?.publieLe ? (
              <p className="text-[14px] text-muted">En ligne, à jour depuis le {new Date(data.publication.publieLe).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}.</p>
            ) : null}
            {data.publication && !data.publication.autorisee ? (
              <p className="text-[14px] text-muted">
                Mettre ton site en ligne fait partie de l&apos;abonnement Pro.{" "}
                <Link href="/abonnement" className="font-bold text-ink underline underline-offset-4">
                  Voir l&apos;abonnement
                </Link>
              </p>
            ) : null}
            {r.masquee ? <p className="rounded-xl bg-red-500/10 px-3 py-2 text-[14px] font-bold text-red-700 dark:text-red-300">Ton site a été masqué par l&apos;équipe Mobiiz après un signalement. Écris-nous à contact@mobiiz.fr.</p> : null}
            <p className="text-[14px] break-all">
              <span className="text-muted">Adresse : </span>
              <span className="font-bold">{url.replace(/^https?:\/\//, "")}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {r.visible && !r.masquee ? (
                <a href={`/e/${r.adresse}?depuis=mon-site`} className="pressable inline-flex min-h-12 items-center gap-2 rounded-2xl border-2 border-line px-4 font-bold">
                  <ExternalLink size={18} aria-hidden="true" /> Ouvrir en ligne
                </a>
              ) : null}
              <Button variant="secondary" onClick={() => setPartage(true)} disabled={!r.visible}>
                <Share2 size={18} aria-hidden="true" /> Partager
              </Button>
            </div>
            {!r.visible ? <p className="text-[14px] text-muted">Rends ton site visible pour le partager.</p> : null}
          </div>
        </Bloc>
        <Bloc titre="Adresse du site">
          {r.adresseModifiable ? (
            nouvelleAdresse === null ? (
              <Button variant="secondary" onClick={() => setNouvelleAdresse(r.adresse)}>
                Modifier l&apos;adresse (une seule fois)
              </Button>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <label className="grid grid-cols-[minmax(0,1fr)] gap-1 text-[14px] font-bold">
                  Nouvelle adresse
                  <span className="flex items-center rounded-xl border border-line bg-surface px-3">
                    <span className="text-muted">/e/</span>
                    <input value={nouvelleAdresse} maxLength={50} onChange={(e) => setNouvelleAdresse(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} className="min-h-12 min-w-0 flex-1 bg-transparent px-1 text-[16px] outline-none" />
                  </span>
                </label>
                <p className="text-[14px] text-muted">Tu ne pourras plus la changer ensuite. L&apos;ancienne adresse continuera de mener à ton site.</p>
                <div className="flex gap-2">
                  <Button
                    onClick={async () => {
                      try {
                        const d = await api<MaPage>("/v1/ma-page/adresse", { method: "PUT", body: { adresse: nouvelleAdresse } });
                        setData(d);
                        setR(d.reglages);
                        setNouvelleAdresse(null);
                        void rafraichirPagePublique();
                      } catch (e) {
                        setErreur((e as ApiError).phrase ?? "Cette adresse n'est pas possible.");
                      }
                    }}
                  >
                    Valider
                  </Button>
                  <Button variant="secondary" onClick={() => setNouvelleAdresse(null)}>
                    Annuler
                  </Button>
                </div>
              </div>
            )
          ) : (
            <p className="text-[14px] text-muted">Adresse déjà modifiée une fois.</p>
          )}
        </Bloc>
      </>
    ),
  };

  const libelleActif = ONGLETS.find((o) => o.id === actif)?.libelle ?? "";
  // Téléphone (Greg, 28 novembre 2026) : Modèles et Couleurs se règlent dans le bandeau du bas, sur l'aperçu en grand ; les
  // autres rubriques prennent toute la hauteur, sans aperçu.
  const bandeau = !ordinateur && (actif === "modeles" || actif === "couleurs");
  const listeModeles = data?.choix.modeles ?? [];
  const indexModele = Math.max(0, listeModeles.findIndex((m) => m.id === (data?.reglages.modele ?? null)));
  const choisirModele = (i: number) => {
    const m = listeModeles[i];
    if (!m || i === indexModele) return;
    setSensModele(i > indexModele ? 1 : -1);
    changer("modele", i === 0 ? null : m.id);
    remonterApercu();
  };
  const glisserModele = { onTouchStart: glisser.onTouchStart, onTouchEnd: (e: React.TouchEvent) => glisser.onTouchEnd(e, bandeau && actif === "modeles" ? (pas) => choisirModele(Math.max(0, Math.min(listeModeles.length - 1, indexModele + pas))) : null) };
  // Téléphone (Greg, 29 novembre 2026, version finale) : une rubrique à remplir s'ouvre EN PLEIN ÉCRAN, par-dessus l'écran
  // d'entrée (colonne, en-tête et barre du bas disparaissent) ; l'écran d'entrée reste tel quel dessous.
  const pleinEcran = !ordinateur && !!actif && !bandeau;
  const rubriqueSeule = false;
  const barreOnglets = (
    <div role="tablist" aria-label="Réglages du site" aria-orientation={ordinateur ? "horizontal" : "vertical"} className={ordinateur ? "grid grid-cols-4 gap-1.5" : "flex h-full flex-col gap-0.5"}>
      {ONGLETS.map(({ id, libelle, Icone }) => {
        const choisi = actif === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={choisi}
            aria-controls="reglages-site"
            onClick={() => ouvrir(id)}
            className={
              ordinateur
                ? `pressable flex min-h-15 flex-col items-center justify-center gap-1 rounded-2xl text-[12.5px] font-bold ${choisi ? "bg-ink text-ground" : "bg-black/5 hover:bg-black/10"}`
                : // Téléphone (Greg, 18 novembre 2026) : une colonne collée à gauche ; l'onglet ouvert en noir, un trait jaune au bord.
                  `pressable relative flex max-h-[76px] min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[11.5px] leading-none font-bold tracking-[-0.01em] whitespace-nowrap ${choisi ? "bg-ink text-ground before:absolute before:inset-y-2 before:-left-1 before:w-1 before:rounded-r-full before:bg-accent" : "text-muted"}`
            }
          >
            <Icone size={ordinateur ? 19 : 21} aria-hidden="true" strokeWidth={choisi ? 2.4 : 2} />
            {libelle}
          </button>
        );
      })}
    </div>
  );
  const reglages = actif ? (
    ordinateur ? (
      <section id="reglages-site" role="tabpanel" aria-label={libelleActif} className="grid grid-cols-[minmax(0,1fr)] gap-6">
        {panneaux[actif]}
      </section>
    ) : (
      // Téléphone (Greg, 18 novembre 2026) : un tiroir qui monte du bas, la moitié de l'écran au plus ; le téléphone reste
      // visible au-dessus, en entier, et change en direct. Il ne recouvre rien : il prend sa place sous l'aperçu.
      <section key={actif} id="reglages-site" role="tabpanel" aria-label={libelleActif} className={`flex min-h-0 animate-rise flex-col overflow-hidden rounded-[20px] bg-surface shadow-float ring-1 ring-ink/5 ${rubriqueSeule ? "flex-1" : "max-h-[min(50dvh,58%)] shrink"}`}>
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line py-1.5 pr-1.5 pl-4">
          <h2 className="text-[17px] font-extrabold">{libelleActif}</h2>
          <button type="button" onClick={() => setOnglet(null)} aria-label={`Fermer les réglages ${libelleActif}`} className="pressable flex min-h-11 items-center gap-1 rounded-full bg-black/5 px-3 text-[14px] font-bold">
            <ChevronDown size={18} aria-hidden="true" /> Fermer
          </button>
        </div>
        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-6 overflow-y-auto overscroll-contain px-3 pt-3 pb-4">{panneaux[actif]}</div>
      </section>
    )
  ) : null;

  const modifierEnEtapes = (
    <button type="button" onClick={ouvrirGuide} className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-accent px-3 text-[13px] font-extrabold text-on-accent shadow-card">
      <PencilLine size={15} aria-hidden="true" /> Modifier en 9 étapes
    </button>
  );

  return (
    <>
      {ordinateur ? (
        // Tablette : la colonne de l'app est étroite (672 px) ; l'éditeur prend toute la largeur de l'écran.
        <div className="grid grid-cols-[minmax(320px,27%)_minmax(0,1fr)] items-start gap-6 xl:grid-cols-[clamp(340px,31%,440px)_minmax(0,1fr)] max-lg:mx-[calc(50%_-_50vw_+_1rem)] max-lg:gap-4">
          <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4" aria-label="Réglages">
            <div>
              <h1 className="font-display text-[28px] leading-tight font-extrabold tracking-[-0.02em]">Mon site</h1>
              <p className="text-[14px] text-muted">Un vrai site pour ton entreprise. Touche un onglet, ton site change à droite.</p>
            </div>
            <BandeauRetrait retraitLe={data?.publication?.retraitLe ?? null} />
            {barreOnglets}
            {reglages}
          </aside>
          <section className="sticky top-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" aria-label="Aperçu de mon site">
            {/* Tablette : l'état sur sa propre ligne, les boutons dessous (rien ne se chevauche). */}
            <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2">
              {/* Tour d'un artisan (8 décembre 2026) : à 1280 px, la phrase de l'état s'écrasait sur un mot de large ; elle garde
                  au moins 14 rem et les boutons passent à la ligne. */}
              <div className="flex min-w-0 max-lg:basis-full lg:min-w-[14rem] lg:flex-1">
                <Statut etat={etat} erreur={erreur} />
              </div>
              <ChoixEcran ecran={ecran} onChange={setEcran} />
              {modifierEnEtapes}
              {aPublier ? (
                <button type="button" onClick={() => void demanderPublication()} disabled={publication === "en-cours"} className="pressable flex min-h-11 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-extrabold text-on-accent shadow-card">
                  <Send size={16} aria-hidden="true" /> Publier
                </button>
              ) : null}
              <button type="button" onClick={() => setApercuPlein(true)} className="pressable flex min-h-11 items-center gap-1.5 rounded-full bg-white text-[#14110F] shadow-card ring-1 ring-[#14110F]/15 px-4 text-[14px] font-extrabold">
                <Maximize2 size={16} aria-hidden="true" /> Voir mon site
              </button>
            </div>
            <CadreApercu contenu={contenu} ecran={ecran} hauteur="calc(100dvh - 6.5rem)" />
          </section>
        </div>
      ) : (
        // L'écran d'entrée reste monté (son défilement et ses réglages) mais caché quand une rubrique prend tout l'écran.
        <div className={bandeau || pleinEcran ? "hidden" : "contents"}>
        <CoucheTelephone basse={typing} sansNav={bandeau}>
          {/* Une colonne d'onglets collée à gauche, qui fait un L avec le menu de l'app ; à droite, le téléphone en entier ; le
              tiroir des réglages sous lui. Rien ne recouvre rien (Greg, 18 novembre 2026). */}
          <nav aria-label="Onglets des réglages" className="w-[76px] shrink-0 rounded-r-[20px] bg-surface p-1 shadow-card ring-1 ring-ink/5">
            {barreOnglets}
          </nav>
          {/* Le ＋ de la barre du bas dépasse au milieu : la colonne de droite s'arrête au-dessus de lui. */}
          <div data-colonne-apercu className="flex min-w-0 flex-1 flex-col gap-2 pb-8">
            <h1 className="sr-only">Mon site</h1>
            <BandeauRetrait retraitLe={data?.publication?.retraitLe ?? null} compact />
            {/* Spécialiste UI/UX (19 novembre 2026) : tiroir ouvert sur un petit iPhone, il ne restait qu'une bande du téléphone.
                L'aperçu garde au moins 38 % de la colonne, le tiroir défile en dessous ; sa barre « Appeler » s'efface. */}
            {/* Greg, 28 novembre 2026 : sur une rubrique à remplir (Photos, Prestations, Chantiers, À propos, Contact, Publier),
                plus d'aperçu, le contenu prend toute la hauteur ; « Publier » et « Voir mon site » restent en haut. Sur Modèles
                et Couleurs, l'aperçu prend tout l'écran et le bandeau de choix remplace la barre du bas. */}
            <section className={`flex min-h-0 flex-col gap-1.5 ${rubriqueSeule ? "shrink-0" : "flex-1"}`} aria-label={rubriqueSeule ? "Mon site" : "Aperçu de mon site"}>
              <div className="flex min-h-11 shrink-0 items-center gap-1.5">
                <button type="button" onClick={ouvrirGuide} className="pressable flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-full bg-accent px-2 text-center text-[13px] leading-tight font-extrabold text-on-accent shadow-card max-[389px]:px-3 max-[389px]:text-[12.5px]">
                  {/* Petit iPhone (tour du 8 décembre 2026) : le texte tenait sur trois lignes ; sans le crayon, deux au plus. */}
                  <PencilLine size={15} className="shrink-0 max-[389px]:hidden" aria-hidden="true" /> Modifier en 9 étapes
                </button>
                <button type="button" onClick={() => setApercuPlein(true)} className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-white px-2.5 text-[13px] font-extrabold whitespace-nowrap text-[#14110F] shadow-card ring-1 ring-[#14110F]/15 max-[389px]:px-2 max-[389px]:text-[12px]">
                  <Eye size={14} aria-hidden="true" /> Voir mon site
                </button>
              </div>
              {erreur || etat === "enregistrement" ? <Statut etat={etat} erreur={erreur} compact /> : (
                <p className="px-1 text-[12px] font-semibold text-muted">
                  {!r.visible ? "Site privé" : aPublier ? "Modifications à publier" : "Site en ligne"}
                </p>
              )}
              {/* Caché (pas retiré) sur une rubrique à remplir : il garde sa place et son défilement pour le retour. */}
              <div className={rubriqueSeule ? "pointer-events-none invisible fixed inset-x-0 top-0 -z-10 h-[70dvh]" : "min-h-0 flex-1"} aria-hidden={rubriqueSeule || undefined} data-apercu-cache={rubriqueSeule ? "" : undefined}>
                <CadreApercu contenu={contenu} ecran="telephone" ajuste cible={bandeau ? "haut" : actif ? CIBLE_APERCU[actif] : null} />
              </div>
            </section>
          </div>
        </CoucheTelephone>
        </div>
      )}
      {pleinEcran && actif ? (
        <RubriquePleinEcran titre={libelleActif} onRetour={fermerRubrique} onVoir={() => setApercuPlein(true)} statut={<Statut etat={etat} erreur={erreur} compact />}>
          {panneaux[actif]}
        </RubriquePleinEcran>
      ) : null}
      {bandeau ? (
        // Modèles et Couleurs : l'aperçu du site prend tout l'écran, le bandeau de choix est en bas.
        <div className={`fixed top-0 left-0 z-[60] flex h-dvh w-full flex-col bg-ground pt-[env(safe-area-inset-top)] ${actif === "modeles" ? "" : "pb-[calc(100px+env(safe-area-inset-bottom))]"}`} style={actif === "modeles" ? { paddingBottom: Math.max(0, hauteurBarreModeles - 24) } : undefined} aria-label="Aperçu de mon site" role="region">
          {/* Le site à la vraie taille de l'écran (sans cadre ni réduction) ; il défile au doigt. Modèles : un glissement
              horizontal passe au modèle suivant ou précédent ; le site arrive du bon côté, en douceur. La barre noire
              recouvre seulement ses coins arrondis (24 px). */}
          <div className="relative min-h-0 flex-1">
            <ApercuGlissable
              actif={actif === "modeles"}
              index={indexModele}
              total={listeModeles.length}
              onPas={(pas) => choisirModele(indexModele + pas)}
              voisin={(pas) => {
                const m = listeModeles[indexModele + pas];
                return m ? <div style={{ width: 430 }}><VuePage contenu={{ ...contenu, modele: m.id as ContenuPage["modele"] }} apercu /></div> : null;
              }}
            >
              <div data-testid="apercu-page" className="h-full overflow-y-auto overscroll-contain bg-white" onClickCapture={lienDeLApercu} {...glisserModele}>
                <div key={actif === "modeles" ? `m-${r.modele ?? "atelier"}` : "c"} className={actif === "modeles" ? "modele-arrive" : undefined} style={{ "--modele-dx": `${sensModele * 36}px` } as React.CSSProperties}>
                  <VuePage contenu={contenu} apercu />
                </div>
              </div>
            </ApercuGlissable>
          </div>
        </div>
      ) : null}
      {bandeau && actif === "modeles" ? (
        <BarreModeles
          id="reglages-site"
          role="tabpanel"
          ariaLabel="Modèles"
          nomGroupe="Modèle du site"
          testId="roue-modeles"
          modeles={listeModeles}
          index={indexModele}
          onChoisir={choisirModele}
          onAction={fermerRubrique}
          onHauteur={setHauteurBarreModeles}
          haut={<Statut etat={etat} erreur={erreur} compact />}
          hautVisible={Boolean(erreur) || etat === "enregistrement"}
          className="fixed inset-x-0 bottom-0 z-[61] mx-auto max-w-xl"
        />
      ) : null}
      {bandeau && actif === "couleurs" ? (
        <BandeauChoix titre="Couleurs" onOk={fermerRubrique} statut={<Statut etat={etat} erreur={erreur} compact />}>
          <div role="radiogroup" aria-label="Palettes" className="flex items-center gap-2.5">
            {PALETTES_SITE.map((p) => {
              const choisie = (r.couleur ?? "").toLowerCase() === p.teinte.toLowerCase() && (r.couleurBoutons ?? "#FED206").toLowerCase() === p.boutons.toLowerCase();
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={choisie}
                  aria-label={p.nom}
                  onClick={() => {
                    changer("couleur", p.teinte);
                    changer("couleurBoutons", p.boutons.toLowerCase() === "#fed206" ? null : p.boutons);
                    remonterApercu();
                  }}
                  className={`pressable grid size-12 shrink-0 place-items-center rounded-full ${choisie ? "ring-[3px] ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line"}`}
                >
                  {/* Une pastille : la teinte, et la couleur des boutons en demi-lune. */}
                  <span aria-hidden="true" className="size-10 rounded-full" style={{ background: `linear-gradient(135deg, ${p.teinte} 0 55%, ${p.boutons} 55% 100%)` }} />
                </button>
              );
            })}
          </div>
        </BandeauChoix>
      ) : null}
      {etapeGuidee ? (
        <ParcoursVitrine dejaVues={dejaVues} adresse={url} resteARemplacer={exemples.length ? phraseExemples(exemples) : null} etape={etapeGuidee} contenu={contenuGuide} modeles={data.choix.modeles ?? []} statut={<><Statut etat={etat} erreur={erreur} compact />{r.visible && !aPublier && !r.masquee ? <a href={`/e/${r.adresse}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-sm font-bold underline">Voir le site en ligne</a> : null}</>}
          panneaux={{
            couleurs: panneaux.couleurs, logo: logoBloc(true), photos: blocCouverture(true), prestations: panneaux.prestations,
            chantiers: <ChantiersTelephone page={data} actif={photosOk} accord={data.choix.stockagePhotos && !data.reglages.photosAccord ? <AccordPhotos onAccord={() => void accord()} /> : null} onErreur={setErreur} onChange={charger} />,
            apropos: panneaux.apropos,
            reseaux: blocReseaux,
            contact: <>{contactCoordonnees}<BandeauRetrait retraitLe={data?.publication?.retraitLe ?? null} />{panneaux.publier}</>,
          }}
          onEtape={allerEtape}
          onModele={(id) => {
            const valeur = id === data.choix.modeles?.[0]?.id ? null : id;
            if (valeur === r.modele) return;
            setModeleAvant({ valeur: r.modele });
            changer("modele", valeur);
          }}
          onAnnuler={etapeGuidee === "couleurs" && couleursAvant && (couleursAvant.couleur !== r.couleur || couleursAvant.couleurBoutons !== r.couleurBoutons)
            ? () => { changer("couleur", couleursAvant.couleur); changer("couleurBoutons", couleursAvant.couleurBoutons); }
            : modeleAvant ? () => { changer("modele", modeleAvant.valeur); setModeleAvant(null); } : null}
          libelleAnnuler={etapeGuidee === "couleurs" && couleursAvant && (couleursAvant.couleur !== r.couleur || couleursAvant.couleurBoutons !== r.couleurBoutons) ? "Annuler l'essai de couleur" : "Revenir au modèle d'avant"}
          onPublier={() => void demanderPublication()}
          onRetour={fermerGuide}
          onTerminer={fermerGuide}
        />
      ) : null}
      {avisPaiement ? (
        <div role="status" className="fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[80] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-[15px] text-ink shadow-float">
          <p className="flex-1">{avisPaiement}</p>
          <button type="button" onClick={() => setAvisPaiement(null)} className="pressable min-h-11 rounded-xl px-3 font-bold underline">OK</button>
        </div>
      ) : null}
      {panneau === "pro" ? <PasserPro adresse={url} onFermer={() => setPanneau(null)} /> : null}
      {panneau === "nom" || panneau === "nom-publier" ? (
        <NomEntreprise
          pourPublier={panneau === "nom-publier"}
          onFermer={() => setPanneau(null)}
          onFait={() => {
            const publierEnSuite = panneau === "nom-publier";
            setPanneau(null);
            void charger().then(() => {
              void rafraichirPagePublique();
              if (publierEnSuite) void demanderPublicationRef.current();
            });
          }}
        />
      ) : null}
      {panneau === "en-ligne" || (partageOuvert && !panneau && data?.reglages.visible) ? (
        <SiteEnLigne
          url={url}
          adresse={r.adresse}
          exemples={exemples.length ? phraseExemples(exemples) : null}
          onFermer={() => {
            setPanneau(null);
            setPartageOuvert(false);
          }}
        />
      ) : null}
      {panneau === "attente" ? <AttentePaiement lent={attenteLente} onReessayer={() => { setAttenteLente(false); setPanneau(null); setTimeout(() => setPanneau("attente"), 0); }} /> : null}
      {apercuPlein ? <ApercuPlein contenu={contenu} onFermer={fermerApercu} /> : null}
      {partage ? <Partager url={url} nom={data.profil.nom} onFermer={() => setPartage(false)} /> : null}
    </>
  );
}

/**
 * LE BANDEAU DE CHOIX DU TÉLÉPHONE (Greg, 28 novembre 2026 : « petite correction, sans refonte »). Sur « Modèles » et
 * « Couleurs », il prend la place de la barre de navigation du bas, et l'aperçu prend tout le reste de l'écran. Couleurs :
 * une rangée de pastilles rondes, sans texte (les palettes : la teinte et la couleur des boutons) ; Modèles : leurs noms en
 * boutons. Le choix actif est entouré de jaune ; un toucher change l'aperçu tout de suite et le ramène en haut du site.
 * « OK » referme le bandeau et rend la barre de navigation.
 */
function BandeauChoix({ titre, children, onOk, statut }: { titre: string; children: React.ReactNode; onOk: () => void; statut: React.ReactNode }) {
  const ok = (
    <button type="button" onClick={onOk} className="pressable flex min-h-12 shrink-0 items-center rounded-full bg-ink px-5 text-[16px] font-extrabold text-ground">
      OK
    </button>
  );
  return (
    // Le bandeau EST le panneau de la rubrique ouverte (les onglets de gauche le pilotent : `aria-controls`).
    <div id="reglages-site" role="tabpanel" aria-label={titre} className="fixed inset-x-0 bottom-0 z-[61] flex flex-col gap-1 border-t border-line bg-surface px-3 pt-1.5 pb-[max(env(safe-area-inset-bottom),10px)] shadow-float">
      {/* L'état de l'enregistrement, discret, au-dessus des choix. */}
      <div className="min-h-5 pl-0.5">{statut}</div>
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto overscroll-contain py-1 pl-0.5 [scrollbar-width:none]">{children}</div>
        {ok}
      </div>
    </div>
  );
}

/** L'aperçu du téléphone revient en haut du site après un choix du bandeau. */
const remonterApercu = () => requestAnimationFrame(() => document.querySelectorAll<HTMLElement>('[data-testid="apercu-page"]').forEach((el) => el.scrollTo({ top: 0, behavior: "smooth" })));

/**
 * UNE RUBRIQUE EN PLEIN ÉCRAN, SUR TÉLÉPHONE (Greg, 29 novembre 2026, version finale) : la colonne des rubriques, l'en-tête
 * de l'app et la barre du bas disparaissent ; en haut, seulement « Retour », le nom de la rubrique et « Voir mon site ».
 * « Retour » (ou Échap) ramène à l'écran d'entrée ; ce qui a été saisi part d'abord au brouillon.
 */
function RubriquePleinEcran({ titre, onRetour, onVoir, statut, children }: { titre: string; onRetour: () => void; onVoir: () => void; statut: React.ReactNode; children: React.ReactNode }) {
  useEffect(() => {
    const avant = figerLaPage("html");
    const echap = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[aria-label="Aperçu de mon site"][role="dialog"], [aria-label="Fiche du chantier"]')) onRetour();
    };
    window.addEventListener("keydown", echap);
    return () => {
      avant();
      window.removeEventListener("keydown", echap);
    };
  }, [onRetour]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`Rubrique ${titre}`} className="fixed top-0 left-0 z-[60] flex h-dvh w-full flex-col bg-ground">
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 pt-[max(8px,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={onRetour} className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2.5 text-[15px] font-bold">
          <ArrowLeft size={19} aria-hidden="true" /> Retour
        </button>
        <h2 className="min-w-0 flex-1 truncate text-center text-[17px] font-extrabold">{titre}</h2>
        <button type="button" onClick={onVoir} className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-white text-[#14110F] shadow-card ring-1 ring-[#14110F]/15 px-3 text-[13px] font-extrabold">
          <Eye size={14} aria-hidden="true" /> Voir mon site
        </button>
      </div>
      {/* L'état de l'enregistrement reste lisible pendant la saisie (« Enregistré dans ton brouillon. »). */}
      <div className="shrink-0 border-b border-line px-4 py-1.5">{statut}</div>
      <div id="reglages-site" role="tabpanel" aria-label={titre} className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-6 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(28px,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </div>
  );
}

/**
 * Le dessin d'un modèle, en blocs, aux couleurs choisies : de quoi reconnaître l'habillage avant de le toucher (le vrai
 * site, à côté, change aussitôt). « Original » : accueil sombre sur photo ; « Horizon » : blanc, la photo coupée en biais ;
 * « Héritage » : ivoire, titre à empattements, photo dans un cadre bronze.
 */
const MINIATURES: Record<string, { fond: string; encre: string; grille: string; photo: string; texte: string }> = {
  ancrage: { fond: "#ede5d7", encre: "#32271f", grille: "grid-cols-2 gap-1", photo: "", texte: "" },
  impact: { fond: "#161a1c", encre: "#fff", grille: "", photo: "absolute inset-0 brightness-50", texte: "self-end" },
  matiere: { fond: "#e8eee8", encre: "#23322a", grille: "grid-cols-2 gap-1", photo: "order-2 rounded-t-full", texte: "" },
  ligne: { fond: "#fff", encre: "#15191e", grille: "grid-rows-2", photo: "order-2", texte: "items-center" },
  trame: { fond: "#e8eff4", encre: "#193247", grille: "grid-cols-[3fr_2fr] gap-1", photo: "", texte: "" },
  relief: { fond: "#ded8ce", encre: "#2e2a24", grille: "", photo: "absolute inset-y-2 left-2 w-3/4", texte: "ml-[42%] self-center bg-[#fffdf8]" },
  perspective: { fond: "#f3efe6", encre: "#30283b", grille: "grid-cols-[3fr_2fr] gap-2", photo: "order-2 m-1 outline outline-offset-2", texte: "" },
};

function Miniature({ modele, teinte, boutons, photo }: { modele: string; teinte: string; boutons: string; photo?: string }) {
  const image = photo ? `url(${JSON.stringify(photo)})` : undefined;
  const fondPhoto = (couleur: string) => ({ backgroundColor: couleur, backgroundImage: image, backgroundSize: "cover", backgroundPosition: "center" });
  const trait = (w: string, h = 4, c = "rgba(255,255,255,.85)") => <span className="block rounded-full" style={{ width: w, height: h, background: c }} />;
  const styles = MINIATURES[modele];
  if (styles) {
    return (
      <span aria-hidden="true" className={`relative grid h-28 overflow-hidden rounded-lg border border-line p-2 ${styles.grille}`} style={{ background: styles.fond }}>
        <span className={`min-h-4 ${styles.photo}`} style={fondPhoto(teinte)} />
        <span className={`z-10 flex min-w-0 flex-col justify-center gap-1 p-1 ${styles.texte}`}>
          {trait("85%", 6, styles.encre)}
          {trait("58%", 6, styles.encre)}
          {trait("38%", 5, boutons)}
        </span>
      </span>
    );
  }
  if (modele === "heritage")
    return (
      <span aria-hidden="true" className="flex h-28 flex-col gap-1.5 overflow-hidden rounded-[3px] border border-[#95774f]/50 bg-[#f4f0e7] p-2">
        <span className="flex items-center justify-between">{trait("30%", 4, "#252522")}{trait("14%", 6, boutons)}</span>
        <span className="grid flex-1 grid-cols-2 gap-2">
          <span className="flex flex-col justify-center gap-1">
            {trait("80%", 8, "#252522")}
            {trait("55%", 8, teinte)}
            <span className="block h-px w-1/4 bg-[#95774f]" />
            {trait("40%", 6, boutons)}
          </span>
          <span className="relative mr-1 mb-1">
            <span className="absolute inset-0 translate-x-1 translate-y-1 border border-[#95774f]" />
            <span className="absolute inset-0" style={fondPhoto(`color-mix(in srgb, ${teinte} 40%, #d9d2c3)`)} />
          </span>
        </span>
        <span className="h-2" style={{ background: teinte }} />
      </span>
    );
  if (modele === "horizon")
    return (
      <span aria-hidden="true" className="flex h-28 flex-col gap-1.5 overflow-hidden rounded-xl border border-line bg-white p-2">
        <span className="flex items-center justify-between">{trait("30%", 4, "#152839")}{trait("14%", 6, boutons)}</span>
        <span className="relative grid flex-1 grid-cols-2 gap-2">
          <span className="flex flex-col justify-center gap-1">
            {trait("85%", 7, "#152839")}
            {trait("60%", 7, "#152839")}
            {trait("40%", 6, boutons)}
          </span>
          <span className="relative">
            <span className="absolute inset-0" style={{ background: teinte, clipPath: "polygon(18% 0, 100% 0, 100% 100%, 0 100%)", transform: "translateX(-6px)" }} />
            <span className="absolute inset-0" style={{ ...fondPhoto(`color-mix(in srgb, ${teinte} 35%, #c9d0d6)`), clipPath: "polygon(22% 0, 100% 0, 100% 100%, 6% 100%)" }} />
          </span>
        </span>
        <span className="h-2 rounded-sm bg-[#e9edf0]" />
      </span>
    );
  return (
    <span aria-hidden="true" className="flex h-28 flex-col gap-1.5 overflow-hidden rounded-xl p-2" style={{ ...fondPhoto(teinte), backgroundImage: image ? `linear-gradient(#10182088, #101820dd), ${image}` : undefined }}>
      <span className="flex items-center justify-between">{trait("30%")}{trait("14%", 6, boutons)}</span>
      <span className="flex flex-1 flex-col items-start justify-center gap-1">
        {trait("60%", 7)}
        {trait("45%", 7, boutons)}
        {trait("35%", 8, boutons)}
      </span>
      <span className="grid grid-cols-3 gap-1">
        <span className="h-3 rounded-sm bg-white/80" />
        <span className="h-3 rounded-sm bg-white/80" />
        <span className="h-3 rounded-sm bg-white/80" />
      </span>
    </span>
  );
}

/**
 * Le site d'un abonnement fini (publication réservée allumée) : la date où il sera retiré, la même que l'e-mail et
 * l'alerte, et le chemin pour le garder (Greg, 28 novembre 2026 : l'alerte menait à « Mon site », qui n'en disait rien).
 */
function BandeauRetrait({ retraitLe, compact = false }: { retraitLe: string | null; compact?: boolean }) {
  if (!retraitLe) return null;
  const date = new Date(retraitLe).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
  return (
    <p role="status" className={`rounded-2xl bg-warn-bg px-3 py-2 font-semibold text-ink ${compact ? "text-[13px] leading-snug" : "text-[15px]"}`}>
      Ton abonnement est fini : ton site sera retiré le {date}. Rien n&apos;est effacé.{" "}
      <Link href="/abonnement" className="font-extrabold underline underline-offset-4">
        Reprendre l&apos;abonnement
      </Link>
    </p>
  );
}
