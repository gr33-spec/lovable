"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, PageTitle } from "@/components/ui";

/**
 * LE MENU DE L'ADMIN, RANGÉ PAR THÈME (Greg, 9 décembre 2026 : « Vue d'ensemble, Artisans, Groupé, Négoces, Réglages,
 * Signalements ») : six entrées en haut de chaque page de l'admin ; sous le thème ouvert, ses pages. Chaque page a un titre
 * et une phrase qui dit à quoi elle sert, sans un mot technique. REMPLACE les raccourcis du 14 novembre (`RaccourcisAdmin`)
 * et la liste « Le reste de l'espace admin » de l'accueil.
 */
interface Page {
  href: string;
  titre: string;
  /** Le nom court dans le menu du thème (le titre sinon). */
  court?: string;
  phrase: string;
}
interface Theme {
  libelle: string;
  href: string;
  pages: Page[];
}

export const THEMES_ADMIN: Theme[] = [
  {
    libelle: "Vue d'ensemble",
    href: "/admin",
    pages: [
      { href: "/admin", titre: "Vue d'ensemble", court: "Chiffres clés", phrase: "Ce qui se passe dans Mobiiz, en un coup d'œil. Touche un chiffre pour voir le détail." },
      { href: "/admin/pilotage", titre: "Tableau détaillé", phrase: "Ce qui attend une action, les chiffres par sujet et les essais sur le site de test." },
      { href: "/admin/supervision", titre: "Cas à trancher", phrase: "Les situations que Mobiiz ne sait pas régler seul, et la fiabilité des négoces." },
      { href: "/admin/question", titre: "Pose ta question", phrase: "Demande un chiffre avec tes mots. Mobiiz répond avec les données, sans rien modifier." },
    ],
  },
  {
    libelle: "Artisans",
    href: "/admin/artisans",
    pages: [
      { href: "/admin/artisans", titre: "Artisans", court: "Liste", phrase: "Toutes les entreprises inscrites. Cherche par nom, métier, département ou formule." },
      { href: "/admin/liste-attente", titre: "Métiers et départements", phrase: "Les artisans qui attendent l'ouverture de leur métier ou de leur département." },
      { href: "/admin/prevenir", titre: "Prévenir les inscrits", phrase: "Ouvre un métier dans des départements et préviens les inscrits qui l'attendaient." },
      { href: "/admin/invitations", titre: "Invitations", phrase: "Les inscriptions arrivées par le lien d'un autre artisan." },
      { href: "/admin/parrainage", titre: "Parrainage", phrase: "Le parrainage entre artisans : ouvert ou fermé, et sa récompense." },
      { href: "/admin/codes-fondateurs", titre: "Codes fondateurs", court: "Codes", phrase: "Un code par couvreur, utilisable une fois : des mois de Pro offerts, puis le prix de lancement." },
      { href: "/admin/pages-publiques", titre: "Sites des artisans", court: "Sites", phrase: "Les sites d'artisans en ligne et ceux signalés par des visiteurs. Tu peux en masquer un." },
      { href: "/admin/corrections", titre: "Corrections les plus fréquentes", court: "Corrections", phrase: "Ce que les artisans corrigent le plus souvent sur leurs listes, pour améliorer Mobiiz." },
    ],
  },
  {
    libelle: "Groupé",
    href: "/admin/sessions-groupees",
    pages: [
      { href: "/admin/sessions-groupees", titre: "Achats groupés", court: "Catalogue et sessions", phrase: "Les matériaux proposés en achat groupé, par métier et par département, et le suivi des sessions." },
      { href: "/admin/departements-groupe", titre: "Achats groupés par département", court: "Départements", phrase: "Où le groupé est ouvert : les couvreurs inscrits et en attente par département, Ouvrir ou Fermer, le seuil d'alerte." },
      { href: "/admin/articles", titre: "Articles les plus fréquents", court: "Articles fréquents", phrase: "Les articles qui reviennent le plus dans les listes des artisans, pour choisir le prochain à grouper." },
    ],
  },
  {
    libelle: "Négoces",
    href: "/admin/negoces",
    pages: [{ href: "/admin/negoces", titre: "Négoces", phrase: "Les négoces inscrits, ceux à vérifier, et les demandes qu'ils ont reçues." }],
  },
  {
    libelle: "Réglages",
    href: "/admin/reglages",
    pages: [
      { href: "/admin/reglages", titre: "Réglages", court: "Interrupteurs", phrase: "Les interrupteurs de Mobiiz : métiers ouverts, assistant, offre de lancement, plafonds, adresse d'alerte." },
      { href: "/admin/catalogue", titre: "Catalogue des articles", court: "Catalogue", phrase: "Les articles que les artisans retrouvent dans leurs listes : renomme, masque ou ajoute." },
      { href: "/admin/emails", titre: "E-mails mis de côté", court: "E-mails", phrase: "Les e-mails arrivés sur une adresse Mobiiz que personne n'a, et ceux bloqués comme suspects." },
    ],
  },
  {
    libelle: "Signalements",
    href: "/admin/signalements",
    pages: [{ href: "/admin/signalements", titre: "Signalements", phrase: "Les problèmes signalés par les artisans. Rien n'est marqué corrigé sans ton accord." }],
  },
];

/** Le thème d'une adresse : celui qui contient sa page (fiches et détails compris). */
function themeDe(chemin: string): Theme | undefined {
  if (chemin.startsWith("/admin/tableau")) return THEMES_ADMIN[0];
  return THEMES_ADMIN.find((t) => t.pages.some((p) => p.href !== "/admin" && (chemin === p.href || chemin.startsWith(`${p.href}/`)))) ?? (chemin === "/admin" ? THEMES_ADMIN[0] : undefined);
}
export const pageAdmin = (href: string) => THEMES_ADMIN.flatMap((t) => t.pages).find((p) => p.href === href);

const PILULE = (actif: boolean) =>
  `flex min-h-11 shrink-0 items-center rounded-full border px-4 text-[15px] font-bold whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-accent ${actif ? "border-ink bg-ink text-ground" : "border-line bg-surface"}`;

/**
 * LA BANDE DU MENU (recette de nuit, 25 décembre 2026, défaut 4) : elle passe à la ligne dès 640 px de large, et à toute
 * largeur dès qu'il y a une souris (demi-fenêtre, zoom à 150 % ou plus). Avant : sous 1024 px, une bande qui défilait sans
 * barre visible ; à la souris, « Signalements », « Sites » et « Corrections » restaient hors de l'écran. Sur un téléphone
 * (doigt seul, écran étroit), elle défile toujours au doigt.
 */
const BANDE = "-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [@media(any-pointer:fine)]:mx-0 [@media(any-pointer:fine)]:flex-wrap [@media(any-pointer:fine)]:overflow-visible [@media(any-pointer:fine)]:px-0";

/** Le menu, en haut de chaque page de l'admin (posé par `admin/layout.tsx`). */
export function MenuAdmin() {
  const chemin = usePathname() ?? "/admin";
  // RÈGLE CHANGÉE (recette « public », 25 décembre 2026) : avant, un artisan qui tapait « /admin » voyait le menu de l'admin et
  // ses sous-menus (sans aucune donnée). Maintenant le menu ne s'affiche qu'à un compte admin ; une panne de la question
  // « suis-je admin ? » le laisse affiché (l'admin ne perd jamais son menu, et le serveur garde chaque page).
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    let fini = false;
    api<{ admin: boolean }>("/v1/admin/pilotage/statut").then(
      (r) => !fini && setAdmin(r.admin),
      () => !fini && setAdmin(true),
    );
    return () => {
      fini = true;
    };
  }, []);
  if (!admin) return null;
  if (chemin.startsWith("/admin/alerte")) return null;
  const theme = themeDe(chemin);
  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="Menu de l'admin" className={`flex gap-2 pb-1 ${BANDE}`}>
        {THEMES_ADMIN.map((t) => (
          <Link key={t.href} href={t.href} aria-current={theme === t ? "page" : undefined} className={PILULE(theme === t)}>
            {t.libelle}
          </Link>
        ))}
      </nav>
      {theme && theme.pages.length > 1 ? (
        <nav aria-label={`Pages : ${theme.libelle}`} className={`flex gap-x-4 ${BANDE}`}>
          {theme.pages.map((p) => {
            const ici = chemin === p.href || (p.href !== "/admin" && chemin.startsWith(`${p.href}/`)) || (p.href === "/admin" && chemin.startsWith("/admin/tableau"));
            return (
              <Link key={p.href} href={p.href} aria-current={ici ? "page" : undefined} className={`flex min-h-11 shrink-0 items-center text-[15px] whitespace-nowrap underline-offset-4 ${ici ? "font-extrabold underline decoration-accent decoration-[3px]" : "font-semibold text-muted"}`}>
                {p.court ?? p.titre}
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

/** Le titre d'une page de l'admin et sa phrase d'explication. */
export function EnteteAdmin({ href, titre, phrase }: { href?: string; titre?: string; phrase?: string }) {
  const p = href ? pageAdmin(href) : undefined;
  return (
    <div className="flex flex-col gap-1">
      <PageTitle>{titre ?? p?.titre ?? ""}</PageTitle>
      {(phrase ?? p?.phrase) ? <p className="max-w-3xl text-[16px] text-muted">{phrase ?? p?.phrase}</p> : null}
    </div>
  );
}


/**
 * LE BOUTON « ENREGISTRER » DE TOUS LES FORMULAIRES DE L'ADMIN (Greg, 9 décembre 2026, « comme sur Parrainage ») : collé en bas
 * de l'écran tant que son formulaire est à l'écran, grisé tant que rien n'a changé, et le message (« Enregistré ») juste à côté,
 * dans la même barre, pour qu'il se voie.
 */
export function BarreEnregistrer({
  change,
  pending = false,
  invalide = false,
  onClick,
  type = "button",
  message,
  children = "Enregistrer",
}: {
  change: boolean;
  pending?: boolean;
  invalide?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
  message?: { ok: boolean; texte: string } | null;
  children?: React.ReactNode;
}) {
  return (
    <div className="sticky bottom-[calc(var(--nav-space)+0.5rem)] z-10 flex flex-wrap items-center gap-3 self-start rounded-2xl bg-surface/95 p-1.5 pr-3 shadow-card backdrop-blur lg:bottom-6">
      <Button type={type} pending={pending} disabled={!change || invalide} onClick={onClick}>
        {children}
      </Button>
      {message && !(message.ok && change) ? (
        <p role={message.ok ? "status" : "alert"} className={`text-[15px] font-semibold ${message.ok ? "text-ok" : "text-danger"}`}>
          {message.texte}
        </p>
      ) : !change ? (
        <p className="text-[14px] text-muted">Rien à enregistrer</p>
      ) : null}
    </div>
  );
}
