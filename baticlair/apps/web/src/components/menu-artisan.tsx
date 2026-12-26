"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";
import { BoutonTheme } from "@/components/bouton-theme";
import { SignalerProbleme, type SignalementHandle } from "@/components/signaler-probleme";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, CreditCard, Globe, LayoutGrid, LifeBuoy, Truck, UserRound, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Logo } from "@/components/logo";
import { useTheme } from "@/lib/theme";
import { Cloche } from "./notifications";
import { viderCacheAppareil } from "./service-worker";

/** « Jean Martin » → « JM » ; « Jean » → « JE ». */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]!.charAt(0) + words[words.length - 1]!.charAt(0) : name.trim().slice(0, 2);
  return letters.toUpperCase();
}

/**
 * LE MENU DU COMPTE (Greg, 10 novembre 2026, capture 17 ; avant : une petite liste déroulante, 21 octobre). Derrière
 * l'initiale, en haut à droite : une feuille ivoire, « Profil et paramètres » en tête (jaune), puis l'entreprise, les
 * documents, les opportunités commerciales (les comptes qui y ont droit), les négoces, les messages, l'abonnement avec ses
 * factures et reçus, l'aide. L'ADMINISTRATION N'APPARAÎT QUE POUR UN COMPTE AUTORISÉ (le serveur le dit, et il refuse de
 * toute façon les autres). Rien n'a disparu : « Essayer avec un chantier fictif » et « Revoir le guide » vivent dans
 * « Aide, guide et démonstration ».
 */
export function MenuArtisan() {
  const { me, company } = useSession();
  const theme = useTheme();
  const router = useRouter();
  const surMonSite = usePathname().startsWith("/mon-site");
  const [open, setOpen] = useState(false);
  const signalement = useRef<SignalementHandle>(null);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!open) return;
    let vivant = true;
    api<{ admin: boolean }>("/v1/admin/pilotage/statut")
      .then((s) => vivant && setAdmin(s.admin))
      .catch(() => undefined);
    return () => {
      vivant = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const fermer = () => {
      setOpen(false);
      bouton.current?.focus();
    };
    const clavier = (e: KeyboardEvent) => {
      if (e.key === "Escape") fermer();
    };
    document.addEventListener("keydown", clavier);
    box.current?.querySelector<HTMLElement>("a,button")?.focus();
    return () => document.removeEventListener("keydown", clavier);
  }, [open]);

  // Le retour ferme le menu d'abord (Greg, 8 décembre 2026) ; un choix du menu remplace son étape d'historique.
  const { quitter } = useFermerAuRetour(open, () => setOpen(false));
  const aller = (e: React.MouseEvent, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    quitter();
    setOpen(false);
    router.replace(href);
  };

  async function signOut() {
    setLeaving(true);
    try {
      await api("/v1/auth/sign-out", { method: "POST", body: {} });
    } finally {
      await viderCacheAppareil();
      router.replace("/connexion");
    }
  }

  const ligne = (href: string, Icone: LucideIcon, titre: string, pastille?: React.ReactNode, sous?: string) => (
    <Link role="menuitem" href={href} onClick={(e) => aller(e, href)} className="flex min-h-14 items-center gap-4 px-2 py-2 text-[16px] font-extrabold transition-[background-color] duration-150 hover:bg-black/5 active:bg-black/5">
      <Icone size={22} aria-hidden="true" className="shrink-0 text-[#6b5300]" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{titre}</span>
        {sous ? <span className="text-[13px] font-semibold text-[#5c5648]">{sous}</span> : null}
      </span>
      {pastille}
      <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
    </Link>
  );
  return (
    // La barre du haut reste en haut au défilement, en verre dépoli (Greg, 8 décembre 2026, check UX ; avant : elle partait
    // avec la page). Le verre est sur une couche à part (`barre-haut`, globals.css) : le menu, lui, s'ouvre par-dessus tout.
    <div className="barre-haut sticky top-0 z-[25] -mx-4 -mt-4 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-2 lg:-mx-0 lg:-mt-8 lg:px-0 lg:pt-6 lg:pb-3">
      {/* LE LOGO MOBIIZ EN HAUT À GAUCHE (Greg, 9 décembre 2026 ; RÈGLE CHANGÉE : avant, le nom de l'entreprise, « BATI invest »).
          Le nom reste dans le Profil (« Mon entreprise ») et sur son site. Sur ordinateur, le logo est déjà en tête de la
          colonne de gauche : il n'est pas répété. */}
      <Link href="/" aria-label="Accueil" className="flex min-h-11 min-w-0 shrink items-center lg:hidden">
        <Logo fond={theme === "clair" ? "clair" : "sombre"} hauteur={28} className="h-auto max-h-7 w-full max-w-[95px] min-w-[64px] object-contain object-left" />
      </Link>
      <span className="ml-auto flex shrink-0 items-center gap-2 pl-2 max-[389px]:gap-1.5">
        {/* « Mon site » (Greg, 18 novembre 2026) : sur téléphone, le globe de l'en-tête, à gauche du jour/nuit, sur tous les
            écrans (la barre du bas revient à quatre onglets) ; sur ordinateur, il reste dans la colonne de gauche. */}
        <Link href="/mon-site" aria-label="Mon site" aria-current={surMonSite ? "page" : undefined} className={`pressable bouton-nuit flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-px rounded-2xl px-1 lg:hidden ${surMonSite ? "ring-2 ring-accent" : ""}`}>
          {/* Le mot sous le globe (Greg, 8 décembre 2026, check UX : le globe seul n'était pas compris). */}
          <Globe size={17} aria-hidden="true" />
          <span className="text-[10px] leading-none font-bold whitespace-nowrap">Mon site</span>
        </Link>
        <BoutonTheme />
        <Cloche />
      </span>
      <button ref={bouton} type="button" aria-label="Mon menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="pressable bouton-nuit ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-[14px] font-extrabold">
        {initials(me.user.name) || <UserRound size={20} aria-hidden="true" />}
      </button>
      {/* La fenêtre de signalement vit hors du menu : elle reste ouverte quand il se referme. */}
      <SignalerProbleme connecte sansBouton ref={signalement} />
      {open && typeof document !== "undefined" ? createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 lg:items-start lg:justify-end lg:p-6" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div ref={box} role="menu" aria-label="Mon menu" className="animate-rise flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-y-auto rounded-[28px] bg-surface p-4 text-[#130901] shadow-float lg:mt-14">
            <span aria-hidden="true" className="mx-auto mb-3 h-1.5 w-16 shrink-0 rounded-full bg-black/15 lg:hidden" />
            <div className="flex items-center gap-3 pb-3">
              <span aria-hidden="true" className="flex size-13 shrink-0 items-center justify-center rounded-full bg-accent text-[15px] font-extrabold text-on-accent">
                {initials(me.user.name) || <UserRound size={24} aria-hidden="true" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[20px] leading-tight font-extrabold">{me.user.name.split(" ")[0] || "Mon compte"}</span>
                <span className="truncate text-[13px] text-[#5c5648]">
                  {/* Un compte « essai » n'a pas encore de nom d'entreprise : pas de « · » seul en tête. */}
                  {[company?.name, me.user.emailVerified ? "compte vérifié" : "e-mail à confirmer"].filter(Boolean).join(" · ")}
                </span>
              </span>
              <button type="button" aria-label="Fermer le menu" onClick={() => setOpen(false)} className="pressable flex size-11 shrink-0 items-center justify-center rounded-full">
                <X size={22} aria-hidden="true" />
              </button>
            </div>
            <Link role="menuitem" href="/compte" onClick={(e) => aller(e, "/compte")} className="pressable mb-2 flex min-h-14 items-center gap-4 rounded-[20px] bg-accent bg-[linear-gradient(135deg,#ffe45c_0%,#fed206_45%,#f1c400_100%)] px-4 text-[16px] font-extrabold text-on-accent shadow-card">
              <UserRound size={22} aria-hidden="true" className="shrink-0" />
              <span className="flex-1">Profil et paramètres</span>
              <ChevronRight size={18} aria-hidden="true" className="shrink-0" />
            </Link>
            {/* Greg, 12 novembre 2026 (dossier de corrections UX, point 9) : un panneau court. Tout le reste a UN chemin :
                l'entreprise, les documents, l'aide et le guide dans « Profil et paramètres » ; « Mes négoces » et les réponses
                des négoces depuis les quantitatifs ; les conversations depuis Missions. */}
            <div className="flex flex-col divide-y divide-black/10 border-t border-black/10">
              {/* La page « Mon abonnement » réunit déjà l'offre, les factures et les reçus de paiement. */}
              {/* Greg, 14 décembre 2026 : ses fournisseurs à portée du menu (ajouter, modifier, archiver ou supprimer), sur la
                  page « Mes négoces » ; avant, seulement depuis les quantitatifs (et la colonne de l'ordinateur). */}
              {ligne("/fournisseurs", Truck, "Mes négoces", undefined, "Tes fournisseurs : ajouter, modifier, retirer")}
              {ligne("/abonnement", CreditCard, "Abonnement, factures et reçus")}
            </div>
            {admin ? (
              <Link role="menuitem" href="/admin" onClick={(e) => aller(e, "/admin")} className="pressable mt-3 flex min-h-14 items-center gap-4 rounded-[20px] bg-[#0b0b0c] px-4 text-[16px] font-extrabold text-white">
                <LayoutGrid size={22} aria-hidden="true" className="shrink-0 text-accent" />
                <span className="flex-1">Espace administration</span>
                <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-accent" />
              </Link>
            ) : null}
            {/* Greg, 13 novembre 2026 : « Signaler un problème » sur chaque écran de l'application, par « Mon menu ». */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                signalement.current?.ouvrir();
              }}
              className="pressable mt-3 flex min-h-13 items-center gap-3 self-center px-4 text-[15px] font-extrabold"
            >
              <LifeBuoy size={18} aria-hidden="true" className="shrink-0" /> Signaler un problème
            </button>
            <button type="button" role="menuitem" onClick={() => void signOut()} disabled={leaving} className="mt-2 min-h-13 self-center px-4 text-[15px] font-extrabold text-[#a3261a] disabled:opacity-60">
              {leaving ? "Déconnexion…" : "Se déconnecter"}
            </button>
          </div>
        </div>
        , document.body) : null}
    </div>
  );
}
