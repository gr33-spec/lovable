"use client";

import { Camera, Check, ChevronRight, FileText, Mic, X } from "lucide-react";
import { prenomAffiche } from "@/lib/prenom";
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  monActivite,
  type CarteActivite,
} from "../../../../packages/domain/src/accueil/accueil";
import {
  accompagnement,
  artisansDuMetier,
  CHRONO_MS,
  compteARebours,
  deDepartement,
  phraseGroupe,
} from "../../../../packages/domain/src/accueil/mon-activite";
import { CarteInstallation } from "@/components/installation";
import { VignetteGroupe } from "@/components/vignette-groupe";
import { CarteMonSite } from "@/components/carte-mon-site";
import { CarteMetierBientot, CommunauteAccueil, EncartAttente, LigneInviter, useCommunaute, useIaOuverte } from "@/components/communaute-accueil";
import { type DonneesQuantitatifEnCours } from "@/lib/quantitatifs-en-cours";
import { metierInscriptionOuvert } from "../../../../packages/domain/src/inscription/metiers-ouverts";
import { BandeauReprises } from "@/components/reprises";
import { useGroupeActif } from "@/components/app-nav";
import { lienAchat } from "@/components/ag-v1-accueil";
import { dateAbregee, nomDArticle, useOuvertureGroupe, type AchatV1, type BesoinV1, type OuvertureGroupe } from "@/lib/ag-v1";
import { etatGroupeCourt } from "@baticlair/domain";
import { api, type NextAction, type Project, type ProjectPage } from "@/lib/api";
import type { Brouillon } from "@/lib/brouillon";
import { CarteReprendre, dernierEnCours } from "@/components/carte-reprendre";
import { quantitatifsEnCours } from "@/lib/quantitatifs-en-cours";
import { dicteeDisponible } from "@/lib/dictee";
import { photoDuQuantitatif, PHOTO_GROUPES, type PhotoAccueil } from "@/lib/photos-accueil";
import { useSession } from "@/lib/session";
import { useResource } from "@/lib/use-resource";
import { moisAbrege, titreCourt } from "@/lib/titres";

/**
 * L'ACCUEIL PREMIUM (Greg, 20 novembre 2026 : « un écran magnifique, premium, évident », compris en 2 secondes sur
 * téléphone). RÈGLE CHANGÉE pour le tableau de bord du 15 novembre (« À faire maintenant », « Mes demandes en cours »,
 * « Messages et réponses », « Achats groupés qui peuvent t'intéresser », « Missions près de toi », « Activité récente ») :
 * TROIS ZONES, dans cet ordre.
 * A. « Nouveau quantitatif » : la photo du métier, le bouton (le même mot que dans le « + »), et devis / photo / dictée
 *    seulement s'ils marchent vraiment ici ; chacun ouvre le parcours existant.
 * B. « Mon activité » : la fusion de « À faire maintenant » et « Mes demandes en cours » ; un dossier n'apparaît JAMAIS
 *    deux fois (`monActivite`) ; deux cartes sur téléphone, les plus pressantes, puis « Voir tout » (onglet Demandes) ;
 *    rien à montrer : la zone n'existe pas.
 * C. « Achats groupés » : le métier et le département de l'entreprise ; un groupé ouvert de son métier avec « Rejoindre »
 *    (règle des 3, chrono à moins de 48 h), sinon « Sois le premier dans ton département » vers le parcours « Besoin
 *    groupé » du « + ». Plus de bloc Missions ni de grande carte « Messages et réponses » sur l'accueil.
 * Rien n'est inventé : chaque carte vient des dossiers de l'entreprise connectée, ou de ce que l'API rend déjà anonymisé.
 */

/** Les lots d'achat groupé d'un métier de l'entreprise. */
const LOTS_DU_METIER: Record<string, string[]> = {
  roofing: ["couverture", "zinguerie"],
  waterproofing: ["couverture"],
  carpentry: ["bois"],
  decking: ["bois"],
  cladding: ["bois"],
  drywall: ["platrerie", "isolation"],
  ceiling: ["platrerie"],
  electrical: ["electricite"],
  solar: ["electricite"],
  plumbing: ["plomberie"],
  hvac: ["plomberie"],
  masonry: ["maconnerie"],
  facade: ["maconnerie"],
  joinery: ["menuiserie"],
  interior_joinery: ["menuiserie"],
  painting: ["peinture"],
};

/** Deux cartes sur téléphone, quatre sur ordinateur (à côté de la grande carte, sans vide). */
const CARTES_TELEPHONE = 2;
const CARTES_ORDINATEUR = 4;

const CLE_ACCOMPAGNEMENT = "mobiiz:accueil:accompagnement";
const CLE_GROUPES_VUS = "mobiiz:accueil:groupes-vus";
const lire = (cle: string): string | null => {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
};
const ecrire = (cle: string, valeur: string) => {
  try {
    localStorage.setItem(cle, valeur);
  } catch {
    /* navigation privée : l'accompagnement suit les dossiers, rien ne casse */
  }
};

/** Ordinateur (1024 px et plus) : l'accueil d'avant ; en dessous, l'accueil allégé du téléphone (11 décembre 2026). */
const ECRAN_LARGE = "(min-width: 1024px)";
function useEcranLarge(): boolean {
  return useSyncExternalStore(
    (rappel) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const m = window.matchMedia(ECRAN_LARGE);
      m.addEventListener("change", rappel);
      return () => m.removeEventListener("change", rappel);
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(ECRAN_LARGE).matches,
    () => false,
  );
}

/** Une valeur lue sur l'appareil (stockage, navigateur) : rien à écouter, lue à l'affichage, jamais au serveur. */
const sansAbonnement = () => () => {};

const jourCourt = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "short",
        timeZone: "Europe/Paris",
      }).format(new Date(iso))
    : null;
const pluriel = (n: number, un: string, plusieurs: string) =>
  `${n} ${n > 1 ? plusieurs : un}`;
const projetDeUrl = (url: string) =>
  /^\/chantiers\/([0-9a-f-]{36})/.exec(url)?.[1] ?? null;
/** Une date seule (« 2026-11-21 ») se lit jusqu'à la fin du jour, comme `finDans`. */
const finDuJour = (iso: string) =>
  iso.length === 10 ? new Date(`${iso}T23:59:59`).toISOString() : iso;

type Carte = CarteActivite;
const minuscule = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

function cartesDesBrouillons(brouillons: Brouillon<unknown>[]): Carte[] {
  return brouillons.map((b) => {
    const base = {
      cle: `b-${b.cle}`,
      dossier: projetDeUrl(b.url) ?? `b-${b.cle}`,
      immediate: false,
      echeance: null,
      modifieLe: b.modifieLe,
      action: "Continuer",
      href: b.url,
      titre: b.titre,
    };
    if (b.type === "envoi")
      return {
        ...base,
        sorte: "brouillon-demande" as const,
        type: "Demande de prix" as const,
        info: "À terminer",
      };
    if (b.type === "achat-groupe")
      return {
        ...base,
        sorte: "brouillon-achat" as const,
        type: "Achat groupé" as const,
        info: "À terminer",
      };
    return {
      ...base,
      sorte: "brouillon-liste" as const,
      type: "Quantitatif" as const,
      info: "À terminer",
    };
  });
}

/** Une question d'un négoce attend la réponse de l'artisan (« X a besoin d'une précision »). */
function cartesDesQuestions(
  items: { cle: string; texte: string; href: string }[],
): Carte[] {
  return items.map((r) => ({
    cle: r.cle,
    dossier: projetDeUrl(r.href) ?? r.href,
    sorte: "rapprochement" as const,
    immediate: true,
    echeance: null,
    modifieLe: null,
    type: "Demande de prix" as const,
    titre: r.texte,
    info: "Une question sur ta demande",
    action: "Répondre",
    href: r.href,
  }));
}

function cartesDesListes(
  next: NextAction[],
  projets: Map<string, { lastActivityAt: string }>,
  dejaBrouillon: Set<string>,
): Carte[] {
  const out: Carte[] = [];
  // Une liste dont un parcours est en cours (brouillon) se reprend par lui : sa carte passe devant.
  for (const n of next.filter((x) => !dejaBrouillon.has(x.projectId))) {
    const modifieLe = projets.get(n.projectId)?.lastActivityAt ?? null;
    if (n.kind === "validate_list")
      out.push({
        cle: `n-${n.projectId}`,
        dossier: n.projectId,
        sorte: "liste-a-verifier",
        immediate: false,
        echeance: null,
        modifieLe,
        type: "Quantitatif",
        titre: n.projectName,
        info: "À vérifier",
        action: "Vérifier",
        href: `/chantiers/${n.projectId}`,
      });
    else if (n.kind === "send_requests")
      out.push({
        cle: `n-${n.projectId}`,
        dossier: n.projectId,
        sorte: "demande-a-envoyer",
        immediate: false,
        echeance: null,
        modifieLe,
        type: "Quantitatif",
        titre: n.projectName,
        info: "Prête, à envoyer à tes négoces",
        action: "Demander les prix",
        href: `/chantiers/${n.projectId}#fournisseurs`,
      });
  }
  return out;
}

/** Une demande partie et pas encore tranchée : avec ou sans réponse. Une seule information par carte. */
function cartesDesDemandes(projets: ProjectPage["items"]): Carte[] {
  return projets.flatMap((p): Carte[] => {
    const d = p.resume?.demande;
    if (!d || d.choisi || d.regle) return [];
    const base = {
      cle: `d-${p.id}`,
      dossier: p.id,
      sorte: "demande-reponses" as const,
      echeance: null,
      modifieLe: p.lastActivityAt,
      type: "Demande de prix" as const,
      titre: p.name,
    };
    const recues =
      d.reponses > 1 ? `${d.reponses} réponses reçues` : "1 réponse reçue";
    if (d.aSuivre)
      return [
        {
          ...base,
          immediate: true,
          info: "Où en es-tu avec cette demande ?",
          action: "Ouvrir",
          href: `/chantiers/${p.id}#fournisseurs`,
        },
      ];
    if (d.reponses > 0)
      return [
        {
          ...base,
          immediate: true,
          info: recues,
          action: d.reponses > 1 ? "Comparer" : "Voir",
          href: `/chantiers/${p.id}?onglet=offres`,
        },
      ];
    return [
      {
        ...base,
        immediate: false,
        info: `Envoyée à ${pluriel(d.negoces, "négoce", "négoces")}, en attente`,
        action: "Suivre",
        href: `/chantiers/${p.id}`,
      },
    ];
  });
}

function cartesDesBesoins(besoins: {
  aFaire: BesoinV1[];
  enCours: BesoinV1[];
}): Carte[] {
  return [
    ...besoins.aFaire.map((b) => ({ b, action: true })),
    ...besoins.enCours.map((b) => ({ b, action: false })),
  ]
    .filter(({ b }) => b.etat !== "retire")
    .map(({ b, action }) => ({
      cle: `g-${b.id}`,
      dossier: `besoin-${b.id}`,
      sorte: "rapprochement" as const,
      immediate: action,
      echeance: null,
      modifieLe: b.achat.resume?.derniereEvolution ?? null,
      type: "Achat groupé" as const,
      titre: b.nom,
      info: action
        ? b.statut.libelle
        : `${b.statut.libelle} · ${minuscule(phraseGroupe(b.achat.resume))}`,
      action: action ? "Ouvrir" : "Suivre",
      href: `/achats-groupes/besoins/${b.id}`,
    }));
}

export function AccueilMaquette() {
  const { me, company, features } = useSession();
  // « Bonjour Greg » (audit du 18/12) : le prénom donné au premier envoi, sinon celui du compte ; sinon « Bonjour » seul
  // (jamais le nom de l'entreprise ni un blanc).
  const prenom = prenomAffiche(company?.prenom ?? me.companies[0]?.prenom, me.user.name);
  const metiers = company?.trades ?? me.companies[0]?.trades ?? [];
  const groupe = useGroupeActif();
  // Le groupé ouvert, ou « bientôt », dans le département de l'artisan (Greg, 26 décembre 2026).
  const ouverture = useOuvertureGroupe(groupe);
  // Sans département connu (pas d'adresse), rien ne se dit « bientôt » : l'écran demande d'abord l'adresse.
  const groupeBientot = !!ouverture?.departement && !ouverture.ouvert;
  const large = useEcranLarge();
  const metierFerme = metiers.length > 0 && !metiers.some(metierInscriptionOuvert);
  // Devis, photo et voix : réservés aux couvreurs au lancement (Greg, 11 décembre 2026) ; la main reste.
  const ia = useIaOuverte();
  const { data: brouillons } = useResource(
    useCallback(
      (s: AbortSignal) =>
        api<{ items: Brouillon<unknown>[] }>("/v1/brouillons", {
          signal: s,
        }).catch(() => ({ items: [] })),
      [],
    ),
  );
  const { data: next } = useResource(
    useCallback(
      (s: AbortSignal) =>
        api<{ items: NextAction[] }>("/v1/next-actions", { signal: s }).catch(
          () => ({ items: [] }),
        ),
      [],
    ),
  );
  // PANNE DITE (recette « public », 25 décembre 2026). Avant : le serveur en panne, l'accueil s'affichait comme vide, sans un
  // mot. Maintenant une phrase le dit, avec « Réessayer » ; l'accueil reste utilisable (les boutons de création marchent).
  const [panne, setPanne] = useState(false);
  const { data: projets, reload: rechargerProjets } = useResource(
    useCallback(
      (s: AbortSignal) =>
        api<ProjectPage>("/v1/projects?limit=30&resume=1", { signal: s }).then(
          (r) => {
            setPanne(false);
            return r;
          },
          () => {
            if (!s.aborted) setPanne(true);
            return { items: [], nextCursor: null };
          },
        ),
      [],
    ),
  );
  const avisPanne = panne ? (
    <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-line bg-warn-bg p-4 text-warn">
      <p className="text-[16px] font-semibold">Je n&apos;arrive pas à charger tes demandes pour l&apos;instant. Rien n&apos;est perdu.</p>
      <button type="button" onClick={rechargerProjets} className="min-h-11 self-start rounded-xl border border-current px-4 text-[15px] font-bold">
        Réessayer
      </button>
    </div>
  ) : null;
  const { data: questions } = useResource(
    useCallback(
      (s: AbortSignal) =>
        api<{ items: { cle: string; texte: string; href: string }[] }>(
          "/v1/questions-des-negoces",
          { signal: s },
        ).catch(() => ({ items: [] })),
      [],
    ),
  );
  const { data: ouverts } = useResource(
    useCallback(
      (s: AbortSignal) =>
        groupe
          ? api<{
              zone: { code: string; nom: string } | null;
              achats: AchatV1[];
              sessions?: SessionAccueil[];
            }>("/v1/ag/achats", { signal: s }).catch(() => ({
              zone: null,
              achats: [],
            }))
          : Promise.resolve(null),
      [groupe],
    ),
  );
  const { data: besoins } = useResource(
    useCallback(
      (s: AbortSignal) =>
        groupe
          ? api<{ aFaire: BesoinV1[]; enCours: BesoinV1[] }>("/v1/ag/besoins", {
              signal: s,
            }).catch(() => ({ aFaire: [], enCours: [] }))
          : Promise.resolve({
              aFaire: [] as BesoinV1[],
              enCours: [] as BesoinV1[],
            }),
      [groupe],
    ),
  );

  const charge =
    brouillons !== null &&
    next !== null &&
    projets !== null &&
    besoins !== null;
  const parProjet = new Map(projets?.items.map((p) => [p.id, p]) ?? []);
  // « REPRENDRE » (Greg, 24 décembre 2026) : le dernier quantitatif en cours a sa carte en haut ; il n'est pas redit en
  // dessous (une demande de prix ou un achat groupé commencés sur ce chantier gardent leur propre carte).
  const reprise = charge ? dernierEnCours(projets.items) : null;
  const questionsDe = (id: string) => {
    const b = brouillons ? quantitatifsEnCours(brouillons.items).find((x) => projetDeUrl(x.url) === id) : undefined;
    const n = (b?.donnees as Partial<DonneesQuantitatifEnCours> | null | undefined)?.restantes ?? 0;
    return n > 0 ? `${n} question${n > 1 ? "s" : ""} restante${n > 1 ? "s" : ""}` : null;
  };
  const activite = charge
    ? monActivite([
        // Un quantitatif en cours a sa grande carte sous « Nouveau quantitatif » : jamais deux fois.
        ...cartesDesBrouillons(brouillons.items.filter((b) => !quantitatifsEnCours([b]).length)),
        ...cartesDesDemandes(projets.items),
        ...cartesDesListes(
          next.items,
          parProjet,
          new Set(
            brouillons.items
              .map((b) => projetDeUrl(b.url))
              .filter((x): x is string => x !== null),
          ),
        ),
        ...cartesDesQuestions(questions?.items ?? []),
        ...cartesDesBesoins(besoins),
      ]).filter((c) => !(reprise && c.type === "Quantitatif" && c.dossier === reprise.id))
    : [];

  if (!large)
    return (
      <AccueilTelephone
        prenom={prenom}
        charge={charge}
        activite={activite}
        reprise={reprise}
        questionsRestantes={reprise ? questionsDe(reprise.id) : null}
        enCours={(brouillons ? quantitatifsEnCours(brouillons.items) : []).filter((b) => !reprise || projetDeUrl(b.url) !== reprise.id).map((b) => {
          const id = projetDeUrl(b.url);
          const nom = id ? parProjet.get(id)?.name : undefined;
          const restantes = (b.donnees as Partial<DonneesQuantitatifEnCours> | null)?.restantes ?? 0;
          return { href: b.url, titre: nom ? titreCourt(nom) : "Quantitatif en cours", info: restantes > 0 ? `${restantes} question${restantes > 1 ? "s" : ""} restante${restantes > 1 ? "s" : ""}` : "Prêt à calculer" };
        })}
        nouveau={charge && projets.items.length === 0 && quantitatifsEnCours(brouillons.items).length === 0 && !activite.some(aTraiter)}
        listes={projets?.items.length ?? 0}
        groupe={groupe}
        ouverture={ouverture}
        ouverts={ouverts}
        metiers={metiers}
        avisPanne={avisPanne}
      />
    );
  return (
    <div className="flex flex-col gap-4 lg:w-full lg:gap-6">
      {/* Greg : seule retouche de l'en-tête de page, un « Bonjour » moins haut. */}
      <h1 className="font-display text-[22px] leading-tight font-extrabold tracking-[-0.02em] lg:text-[28px]">
        {prenom ? `Bonjour ${prenom}` : "Bonjour"}
      </h1>
      {avisPanne}
      <BandeauReprises />
      {/* Greg, 9 décembre 2026 : l'alerte du groupé du jour, une à la fois, fermable. */}
      <VignetteGroupe />
      {/* Un métier pas encore ouvert (Greg, 11 décembre 2026) : la phrase et sa liste d'attente, en haut. */}
      {metierFerme ? <MetierBientotOrdinateur /> : null}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-6">
        <div className="flex flex-col gap-5 lg:row-span-2">
          <ZoneQuantitatif
            photo={photoDuQuantitatif()}
            analyses={!!features.ai && ia}
            ia={ia}
          />
          {/* RÈGLE CHANGÉE (Greg, 24 décembre 2026) : avant, « Quantitatif en cours » (seulement pendant les questions) →
              « Reprendre : Réfection ardoise · il y a 10 min », tant que rien n'est parti chez un négoce. */}
          <CarteReprendre projet={reprise} info={reprise ? questionsDe(reprise.id) : null} />
          {/* L'accompagnement vient SOUS la grande carte : « Nouveau quantitatif » se voit sans défiler, même sur un petit iPhone. */}
          {charge ? (
            <Accompagnement
              listes={projets.items.length}
              demandes={projets.items.filter((p) => p.resume?.demande).length}
              besoinsGroupes={besoins.aFaire.length + besoins.enCours.length}
              groupe={groupe}
            />
          ) : null}
        </div>
        {!charge ? (
          <ActiviteChargement />
        ) : activite.length > 0 ? (
          <ZoneActivite cartes={activite} />
        ) : null}
        {/* Greg, 9 décembre 2026 : « Mets Mobiiz sur ton écran d'accueil », sous « Mon activité », discrète et fermable. */}
        <CarteInstallation />
      </div>

      {/* RÈGLE CHANGÉE (Greg, 26 décembre 2026) : le quantitatif d'abord, le site ensuite, le groupé en dernier avec son état
          (avant : le groupé avant le site). */}
      <CarteMonSite />
      {groupe ? (
        groupeBientot ? (
          <ZoneGroupeBientot ouverture={ouverture!} />
        ) : (
          <ZoneGroupes ouverts={ouverts} metiers={metiers} etat={ouverture ? etatGroupeCourt(true) : null} />
        )
      ) : null}
      {/* Chantier 05 : liste d'attente et invitation, discrètes, sous les actions prioritaires. */}
      <CommunauteAccueil metierFerme={metierFerme} sansAttente={groupeBientot} />
    </div>
  );
}

/** Une photo légère : AVIF puis WebP, la taille qui suit l'écran, chargée tout de suite (en haut) ou plus tard. */
function Photo({
  photo,
  prioritaire,
  className,
  tailles,
}: {
  photo: PhotoAccueil;
  prioritaire: boolean;
  className: string;
  tailles: string;
}) {
  const srcset = (f: "avif" | "webp") =>
    photo.tailles.map((t) => `${t[f]} ${t.largeur}w`).join(", ");
  return (
    <picture>
      <source type="image/avif" srcSet={srcset("avif")} sizes={tailles} />
      <source type="image/webp" srcSet={srcset("webp")} sizes={tailles} />
      <img
        src={photo.tailles[0]!.webp}
        alt={photo.alt}
        width={photo.largeur}
        height={photo.hauteur}
        loading={prioritaire ? "eager" : "lazy"}
        fetchPriority={prioritaire ? "high" : "auto"}
        decoding="async"
        className={className}
        style={{ objectPosition: photo.cadrage }}
      />
    </picture>
  );
}

/** A. « Nouveau quantitatif » : la photo du métier, une phrase, LE bouton jaune, puis trois accès discrets qui marchent ici. */
function ZoneQuantitatif({
  photo,
  analyses,
  ia = true,
}: {
  photo: PhotoAccueil;
  analyses: boolean;
  /** Métier pas encore ouvert (Greg, 11 décembre 2026) : ni devis, ni photo, ni voix ; « à la main » seulement. */
  ia?: boolean;
}) {
  // La dictée dépend du navigateur : connue seulement après l'affichage (jamais un accès montré puis retiré au serveur).
  const dictee = useSyncExternalStore(
    sansAbonnement,
    dicteeDisponible,
    () => false,
  );
  const acces = [
    analyses
      ? {
          id: "devis",
          icone: FileText,
          texte: "Mon devis",
          label: "Partir de mon devis",
        }
      : null,
    analyses
      ? {
          id: "photo",
          icone: Camera,
          texte: "Photo de ton toit, de ton devis ou de tes notes",
          label: "Photo de ton toit, de ton devis ou de tes notes",
          large: true,
        }
      : null,
    dictee && ia
      ? { id: "voix", icone: Mic, texte: "À la voix", label: "Décrire mon chantier à la voix" }
      : null,
  ]
    .filter((a): a is NonNullable<typeof a> => a !== null)
    // Greg, 7 décembre 2026 : « Photo de ton toit, de ton devis ou de tes notes » en entier, sur sa propre ligne, sous les autres.
    .sort((x, y) => Number("large" in x) - Number("large" in y));
  const etroits = acces.filter((a) => !("large" in a)).length;
  return (
    <section
      aria-label="Nouveau quantitatif"
      className="accueil-apparait overflow-hidden rounded-[20px] bg-surface shadow-card lg:flex lg:h-full lg:flex-col"
    >
      {/* L'image de Greg (23 novembre 2026) porte déjà ses mots (« DEVIS », « QUANTITATIF ») : rien n'est posé dessus,
          le titre vient juste dessous. */}
      <Photo
        photo={photo}
        prioritaire
        tailles="(min-width: 1024px) 640px, 100vw"
        className="aspect-[2/1] w-full object-cover"
      />
      <div className="flex flex-col gap-1 px-4 pt-4 lg:px-6 lg:pt-6">
        <h2 className="font-display text-[24px] leading-[1.1] font-extrabold tracking-[-0.02em] text-ink text-balance lg:text-[30px]">
          Prépare ta liste de matériaux
        </h2>
        <p className="text-[15px] leading-snug text-muted lg:text-[17px]">
          Prête pour tes négoces.
        </p>
      </div>
      <div className="flex flex-col gap-3 p-4 lg:flex-1 lg:justify-end lg:p-6">
        {/* Greg, 4 décembre 2026 : le gros bouton reste « Nouveau quantitatif », avec en sous-titre les quatre façons de
            commencer (avant : le mot seul). */}
        <Link
          href="/chantiers/nouveau"
          aria-label="Nouveau quantitatif"
          aria-describedby="nouveau-quantitatif-sous-titre"
          className="pressable flex min-h-16 items-center justify-center gap-2 rounded-2xl bg-accent px-5 py-2 text-on-accent"
        >
          <span className="flex flex-col items-center leading-tight">
            <span className="text-[17px] font-extrabold">Nouveau quantitatif</span>
            <span id="nouveau-quantitatif-sous-titre" className="text-[13px] font-semibold opacity-80">
              {ia ? "Devis, photo de tes notes, voix ou à la main" : "À la main, prête pour tes négoces"}
            </span>
          </span>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
        {acces.length > 0 ? (
          <div
            role="group"
            aria-label="Autres façons de commencer"
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${Math.max(1, etroits)}, minmax(0, 1fr))`,
            }}
          >
            {acces.map(({ id, icone: Icone, texte, label, ...a }) => (
              <Link
                key={id}
                href={`/chantiers/nouveau?mode=assistant&entree=${id}&depuis=accueil`}
                aria-label={label}
                className={`pressable flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-ink/30 px-2 text-[14px] font-bold text-ink ${"large" in a ? "col-span-full" : "whitespace-nowrap"}`}
              >
                <Icone size={18} aria-hidden="true" />
                {texte}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function EnTeteZone({
  id,
  titre,
  href,
  lien,
  label,
  etat,
}: {
  id: string;
  titre: string;
  href?: string;
  lien?: string;
  label?: string;
  /** L'état du groupé dans le département (Greg, 26 décembre 2026) : « Ouvert dans ton département ». */
  etat?: string | null;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2
          id={id}
          className="text-[20px] leading-tight font-extrabold tracking-[-0.02em]"
        >
          {titre}
        </h2>
        {etat ? <p className="text-[13px] font-semibold text-muted" data-etat-groupe>{etat}</p> : null}
      </div>
      {href ? (
        <Link
          href={href}
          aria-label={label}
          className="flex min-h-12 shrink-0 items-center gap-1 text-[14px] font-extrabold text-accent-text"
        >
          {lien}
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}

/** Le chargement de « Mon activité » : deux silhouettes de la taille des vraies cartes. */
function ActiviteChargement() {
  const [lent, setLent] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setLent(true), 10_000);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <section
      role="status"
      aria-busy="true"
      aria-live="polite"
      className="flex flex-col gap-3"
    >
      <span className="sr-only">Chargement de ton activité…</span>
      {lent ? (
        <div className="flex items-center justify-between gap-3 rounded-[20px] bg-surface p-4 shadow-card">
          <p className="text-[15px] font-bold">Connexion lente</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="pressable flex min-h-12 items-center rounded-full border border-ink/30 px-4 text-[14px] font-extrabold"
          >
            Réessayer
          </button>
        </div>
      ) : null}
      <div aria-hidden="true" className="h-11 w-40 rounded-full" />
      {[0, 1].map((i) => (
        <div
          key={i}
          aria-hidden="true"
          className="animate-pulse-soft h-[88px] rounded-[20px] bg-surface shadow-card"
        />
      ))}
    </section>
  );
}

/** B. « Mon activité » : un dossier une fois, les plus pressants d'abord, « Voir tout » vers l'onglet Demandes. */
function ZoneActivite({ cartes }: { cartes: Carte[] }) {
  const visibles = cartes.slice(0, CARTES_ORDINATEUR);
  return (
    <section
      aria-labelledby="zone-activite"
      className="accueil-apparait flex flex-col gap-3"
    >
      <EnTeteZone
        id="zone-activite"
        titre="Mon activité"
        href="/demandes"
        lien="Voir tout"
        label="Voir toutes mes demandes"
      />
      <ul className="flex flex-col gap-3">
        {visibles.map((c, i) => (
          <li
            key={c.dossier}
            className={i >= CARTES_TELEPHONE ? "hidden lg:block" : undefined}
          >
            <Link
              href={c.href}
              aria-label={`${c.action} : ${c.type}, ${c.titre}, ${c.info}`}
              className="pressable flex min-h-[88px] items-center gap-3 rounded-[20px] bg-surface p-4 shadow-card"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[12px] font-bold tracking-[0.04em] text-muted uppercase">
                  {c.type}
                </span>
                <span className="truncate text-[17px] leading-tight font-extrabold">
                  {moisAbrege(c.titre)}
                </span>
                <span className="text-[14px] leading-snug text-muted">
                  {c.info}
                </span>
              </span>
              {/* Une seule action forte par zone : la première carte, la plus pressante. */}
              <span
                className={`flex min-h-12 shrink-0 items-center rounded-full px-4 text-[14px] font-extrabold ${i === 0 ? "bg-accent text-on-accent" : "border border-ink/25 text-ink"}`}
              >
                {c.action}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Le chrono d'un groupé qui ferme dans moins de 48 h : la vraie clôture, chaque seconde, puis « Clôturé ». */
function useChrono(clotureIso: string | null) {
  const [maintenant, setMaintenant] = useState<number | null>(() =>
    typeof window === "undefined" ? null : Date.now(),
  );
  // Plus de 48 h avant la clôture : aucun décompte (rien ne tourne pour rien sur un vieux téléphone).
  const proche =
    clotureIso !== null &&
    maintenant !== null &&
    Date.parse(clotureIso) - maintenant <= CHRONO_MS;
  useEffect(() => {
    if (!clotureIso || !proche) return;
    const t = window.setInterval(() => setMaintenant(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [clotureIso, proche]);
  return clotureIso && maintenant !== null
    ? compteARebours(clotureIso, maintenant)
    : null;
}

/** Une famille du catalogue des sessions, telle que l'API la donne (date de clôture, références). */
interface SessionAccueil {
  prochaineCloture: string;
  references: { libelle: string; lot?: string | null }[];
}

/**
 * Le prochain groupé du catalogue du département (Greg, 8 décembre 2026 ; avant : « Aucun achat groupé en cours. Publie ton
 * besoin »), en une ligne : « Groupé du 23 déc. · Ardoise 32 × 22, Volige ». Rien si le catalogue est vide.
 */
export function prochainGroupe(sessions: readonly SessionAccueil[] | undefined): { cloture: string; articles: string[] } | null {
  if (!sessions?.length) return null;
  const cloture = [...sessions].map((f) => f.prochaineCloture).sort()[0]!;
  const articles = [...new Set(sessions.filter((f) => f.prochaineCloture === cloture).flatMap((f) => f.references.map((r) => nomDArticle(r.libelle).materiau)))];
  return articles.length ? { cloture, articles } : null;
}

/** C. « Achats groupés » : son métier et son département ; un groupé ouvert avec « Rejoindre », ou le prochain du catalogue. */
function ZoneGroupes({
  ouverts,
  metiers,
  etat = null,
}: {
  etat?: string | null;
  ouverts: {
    zone: { code: string; nom: string } | null;
    achats: AchatV1[];
    sessions?: SessionAccueil[];
  } | null;
  metiers: string[];
}) {
  const zone = ouverts?.zone ?? null;
  const artisans = artisansDuMetier(metiers);
  const lieu = zone ? deDepartement(zone.code, zone.nom) : null;
  const mesLots = new Set(metiers.flatMap((t) => LOTS_DU_METIER[t] ?? []));
  // Son métier seulement ; ceux où il n'est pas encore d'abord ; la clôture la plus proche d'abord (ordre de l'API).
  const duMetier = (ouverts?.achats ?? []).filter(
    (a) => mesLots.size === 0 || mesLots.has(a.lot),
  );
  const achat = duMetier.find((a) => !a.monBesoinId) ?? duMetier[0] ?? null;
  // Déjà dedans : on ne l'invite pas à « rejoindre » ce qu'il a rejoint.
  const titre = achat?.monBesoinId
    ? `Les ${artisans} ${lieu ?? "de ton secteur"} achètent ensemble`
    : `Rejoins les ${artisans} ${lieu ?? "de ton secteur"}`;
  const chrono = useChrono(achat ? finDuJour(achat.ouvertJusquau) : null);
  const vu = () => ecrire(CLE_GROUPES_VUS, "1");

  if (ouverts === null)
    return (
      <div
        aria-hidden="true"
        className="animate-pulse-soft h-[260px] rounded-[20px] bg-surface shadow-card"
      />
    );

  const prochain = prochainGroupe(ouverts.sessions);
  if (!achat && prochain)
    return (
      <section
        aria-labelledby="zone-groupes"
        className="accueil-apparait flex flex-col gap-3"
      >
        <EnTeteZone id="zone-groupes" titre="Achats groupés" etat={etat} />
        <div className="flex items-center gap-4 rounded-[20px] bg-surface p-4 shadow-card">
          <Photo
            photo={PHOTO_GROUPES}
            prioritaire={false}
            tailles="80px"
            className="size-20 shrink-0 rounded-2xl object-cover"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-[17px] leading-tight font-extrabold text-balance">
              {`Groupé du ${dateAbregee(prochain.cloture)}`}
            </p>
            <p className="text-[15px] leading-snug">{prochain.articles.slice(0, 4).join(", ")}</p>
            <Link
              href="/achats-groupes"
              onClick={vu}
              className="pressable flex min-h-12 items-center self-start rounded-full bg-accent px-4 text-[14px] font-extrabold text-on-accent"
            >
              Ajouter
            </Link>
          </div>
        </div>
      </section>
    );

  if (!achat)
    return (
      <section
        aria-labelledby="zone-groupes"
        className="accueil-apparait flex flex-col gap-3"
      >
        <EnTeteZone id="zone-groupes" titre="Achats groupés" etat={etat} />
        <div className="flex items-center gap-4 rounded-[20px] bg-surface p-4 shadow-card">
          <Photo
            photo={PHOTO_GROUPES}
            prioritaire={false}
            tailles="80px"
            className="size-20 shrink-0 rounded-2xl object-cover"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-[17px] leading-tight font-extrabold text-balance">
              Pas encore de groupé dans ton département
            </p>
            <p className="text-[14px] leading-snug text-muted">
              Le catalogue grandit avec les {artisans} : propose l&apos;article qui te manque.
            </p>
            <Link
              href="/achats-groupes"
              onClick={vu}
              className="pressable flex min-h-12 items-center self-start rounded-full bg-accent px-4 text-[14px] font-extrabold text-on-accent"
            >
              Voir les achats groupés
            </Link>
          </div>
        </div>
      </section>
    );

  const clos = chrono?.clos === true;
  return (
    <section
      aria-labelledby="zone-groupes"
      className="accueil-apparait flex flex-col gap-3"
    >
      <EnTeteZone
        id="zone-groupes"
        titre="Achats groupés"
        href="/achats-groupes"
        lien="Voir tout"
        label="Voir tous les achats groupés"
        etat={etat}
      />
      {/* Toute la carte mène à l'onglet Groupés ; « Rejoindre » mène au regroupement lui-même. */}
      <div className="relative overflow-hidden rounded-[20px] bg-surface shadow-card">
        <div className="relative">
          <Photo
            photo={PHOTO_GROUPES}
            prioritaire={false}
            tailles="(min-width: 1024px) 480px, 100vw"
            className="aspect-[21/9] w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"
          />
          <Link
            href="/achats-groupes"
            onClick={vu}
            className="absolute inset-x-0 bottom-0 p-4 text-[18px] leading-tight font-extrabold text-white text-balance after:absolute after:inset-0 after:content-['']"
          >
            {titre}
          </Link>
        </div>
        <div className="flex flex-col gap-2 p-4">
          <div className="flex min-w-0 flex-col gap-0.5">
            {/* Le titre en deux lignes, comme le catalogue (Greg, 9 décembre 2026 ; avant : « Ardoise naturelle 32 × 22 ·
                Espagne · 1… » coupé) : « Ardoise 32 × 22 », puis « Espagne · 1er choix » plus petit. */}
            <p className="text-[17px] leading-tight font-extrabold break-words">
              {nomDArticle(achat.nom).materiau}
            </p>
            {nomDArticle(achat.nom).precision ? (
              <p className="text-[14px] leading-snug font-semibold">{nomDArticle(achat.nom).precision}</p>
            ) : null}
            <p className="text-[14px] leading-snug text-muted">
              {phraseGroupe(achat.resume)}
            </p>
          </div>
          {/* Le chrono a sa propre ligne, à côté du bouton : jamais coupé par « Rejoindre » sur un petit iPhone. */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            {chrono ? (
              <p
                className="flex items-center gap-1.5 text-[14px] font-bold whitespace-nowrap"
                aria-live="off"
              >
                {clos ? (
                  "Clôturé"
                ) : (
                  <>
                    <span
                      className="size-2 rounded-full bg-accent"
                      aria-hidden="true"
                    />
                    Clôture dans{" "}
                    <span className="tabular-nums">{chrono.texte}</span>
                  </>
                )}
              </p>
            ) : (
              <p className="text-[14px] text-muted">
                Clôture le {jourCourt(finDuJour(achat.ouvertJusquau))}
              </p>
            )}
            {clos ? null : (
              <Link
                href={
                  achat.monBesoinId
                    ? `/achats-groupes/besoins/${achat.monBesoinId}`
                    : lienAchat(achat)
                }
                onClick={vu}
                className="pressable relative z-10 flex min-h-12 shrink-0 items-center rounded-full bg-accent px-5 text-[15px] font-extrabold text-on-accent"
              >
                {achat.monBesoinId ? "Voir" : "Rejoindre"}
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * L'ACCOMPAGNEMENT D'UN NOUVEAU COMPTE : compact, facultatif, trois étapes qui se cochent d'après les vrais dossiers, une
 * croix qui le ferme pour de bon (sur cet appareil). Il apparaît à un compte sans aucune liste ; une fois commencé, il reste
 * jusqu'à la fermeture ou la dernière coche.
 */
/**
 * Le groupé dans un département pas encore ouvert (Greg, 26 décembre 2026) : en dernier, discret, son état seulement ;
 * « Me prévenir à l'ouverture » et l'invitation sont dans l'onglet Groupés. Rien qui laisse croire à un groupé actif.
 */
function ZoneGroupeBientot({ ouverture }: { ouverture: OuvertureGroupe }) {
  return (
    <section aria-labelledby="zone-groupes" className="accueil-apparait flex flex-col gap-2.5" data-testid="groupe-accueil-bientot">
      <EnTeteZone id="zone-groupes" titre="Achats groupés" etat={etatGroupeCourt(false)} />
      <Link href="/achats-groupes" className="pressable flex items-center gap-3 rounded-[20px] bg-surface p-4 shadow-card">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-[15px] leading-snug">{ouverture.phrase?.texte}</span>
          <span className="text-[14px] leading-snug font-semibold text-muted">{ouverture.phrase?.pourLInstant}</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
      </Link>
    </section>
  );
}

function Accompagnement({
  listes,
  demandes,
  besoinsGroupes,
  groupe,
}: {
  listes: number;
  demandes: number;
  besoinsGroupes: number;
  groupe: boolean;
}) {
  const lu = useSyncExternalStore(
    sansAbonnement,
    () => lire(CLE_ACCOMPAGNEMENT),
    () => undefined,
  );
  const [fermeIci, setFermeIci] = useState(false);
  const etat = fermeIci ? "ferme" : lu;
  const etapes = accompagnement({
    listes,
    demandes,
    groupesVus: lire(CLE_GROUPES_VUS) === "1",
    besoinsGroupes,
  }).filter((e) => groupe || e.id !== "groupes");
  const fini = etapes.every((e) => e.faite);
  const montre =
    etat !== undefined &&
    etat !== "ferme" &&
    !fini &&
    (etat === "ouvert" || listes === 0);
  useEffect(() => {
    if (montre && etat !== "ouvert") ecrire(CLE_ACCOMPAGNEMENT, "ouvert");
    if (fini && etat === "ouvert") ecrire(CLE_ACCOMPAGNEMENT, "ferme");
  }, [montre, fini, etat]);
  if (!montre) return null;
  const faites = etapes.filter((e) => e.faite).length;
  return (
    <section
      aria-labelledby="accompagnement"
      className="accueil-apparait rounded-[20px] bg-surface p-4 shadow-card"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="accompagnement" className="text-[15px] font-extrabold">
          Pour bien démarrer{" "}
          <span className="font-bold text-muted">
            · {faites}/{etapes.length}
          </span>
        </h2>
        <button
          type="button"
          aria-label="Fermer l'accompagnement"
          onClick={() => {
            ecrire(CLE_ACCOMPAGNEMENT, "ferme");
            setFermeIci(true);
          }}
          className="-mr-2 grid size-11 place-items-center rounded-full"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <ol className="mt-1 flex flex-col gap-1 sm:flex-row sm:gap-2">
        {etapes.map((e) => (
          <li key={e.id} className="sm:flex-1">
            <Link
              href={e.href}
              onClick={
                e.id === "groupes"
                  ? () => ecrire(CLE_GROUPES_VUS, "1")
                  : undefined
              }
              aria-label={`${e.titre}${e.faite ? " (fait)" : ""}`}
              className="pressable flex min-h-12 items-center gap-3 rounded-2xl px-1 text-[15px] font-bold"
            >
              <span
                aria-hidden="true"
                className={`grid size-6 shrink-0 place-items-center rounded-full ${e.faite ? "bg-ok text-white" : "border-2 border-ink/30"}`}
              >
                {e.faite ? <Check size={14} strokeWidth={3} /> : null}
              </span>
              <span
                className={
                  e.faite ? "text-muted line-through decoration-1" : undefined
                }
              >
                {e.titre}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ======================================================================================================================
 * L'ACCUEIL SUR TÉLÉPHONE, ALLÉGÉ (Greg, 11 décembre 2026, retour d'un artisan : « trop chargé »). RÈGLE CHANGÉE : avant,
 * sur téléphone, la grande carte « Nouveau quantitatif » (photo, bouton, devis / photo / dictée), « Mon activité »,
 * « Pour bien démarrer », la grande carte des achats groupés, l'encart d'installation et l'encart d'invitation. Maintenant :
 * 1. « À traiter » : seulement ce qui attend l'artisan, en cartes NOIRES ; rien à traiter : une ligne discrète ;
 * 2. un nouvel artisan (aucune liste) : « Fais ton premier quantitatif », qui disparaît après sa première liste ;
 *    un métier pas encore ouvert : la carte « Mobiiz démarre avec les couvreurs… » à la place ;
 * 3. « Groupés près de toi », compact : la petite photo, « Groupé en cours » ou « Clôture proche », le vrai article ;
 * 4. « Mon site » : la belle carte tant que le site n'est pas en ligne (croix mémorisée), puis une ligne compacte ;
 * 5. l'installation seulement après une première liste, et l'invitation en une ligne.
 * Le « + » du menu reste l'entrée du nouveau quantitatif. L'ordinateur ne change pas (Greg regardera ensuite).
 * ==================================================================================================================== */

/** Ce qui attend vraiment l'artisan (pas ce qui attend un négoce) : une action à faire, maintenant. */
export const aTraiter = (c: Carte): boolean =>
  c.immediate || c.sorte === "liste-a-verifier" || c.sorte === "demande-a-envoyer" || c.sorte.startsWith("brouillon-");

const AU_MAX_A_TRAITER = 3;

function CarteNoire({ href, titre, info, action, label }: { href: string; titre: string; info: string; action: string; label: string }) {
  return (
    <Link href={href} aria-label={label} className="pressable flex min-h-[76px] items-center gap-3 rounded-[22px] bg-[#111111] p-3.5 pr-4 text-[#FBF8F3] shadow-[0_14px_30px_-18px_rgba(0,0,0,0.65)]">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/[0.07] text-[#FED206]" aria-hidden="true">
        <FileText size={22} strokeWidth={2.1} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[17px] leading-tight font-extrabold">{moisAbrege(titre)}</span>
        <span className="truncate text-[14px] leading-snug text-[#FBF8F3]/70">{info}</span>
      </span>
      <span className="flex shrink-0 items-center gap-0.5 text-[15px] font-extrabold">
        {action}
        <ChevronRight size={17} aria-hidden="true" />
      </span>
    </Link>
  );
}

function ZoneATraiter({ cartes, enCours }: { cartes: Carte[]; enCours: { href: string; titre: string; info: string }[] }) {
  const lignes = [
    ...enCours.map((q) => ({ cle: q.href, href: q.href, titre: q.titre, info: q.info, action: "Reprendre", label: `Reprendre : ${q.titre}, ${q.info}` })),
    ...cartes.filter(aTraiter).map((c) => ({ cle: c.dossier, href: c.href, titre: c.titre, info: c.info, action: c.action, label: `${c.action} : ${c.type}, ${c.titre}, ${c.info}` })),
  ];
  if (!lignes.length)
    return (
      <div className="flex min-h-12 items-center justify-between gap-3 px-1" data-testid="rien-a-traiter">
        <p className="flex items-center gap-2 text-[15px] font-semibold text-muted">
          <Check size={16} strokeWidth={3} aria-hidden="true" />
          Rien à traiter pour l&apos;instant
        </p>
        <Link href="/demandes" className="flex min-h-11 shrink-0 items-center gap-0.5 text-[14px] font-extrabold">
          Mes dossiers <ChevronRight size={16} aria-hidden="true" />
        </Link>
      </div>
    );
  return (
    <section aria-labelledby="zone-a-traiter" className="accueil-apparait flex flex-col gap-2.5">
      <EnTeteZone id="zone-a-traiter" titre="À traiter" href="/demandes" lien="Voir tout" label="Voir toutes mes demandes" />
      <ul className="flex flex-col gap-2.5">
        {lignes.slice(0, AU_MAX_A_TRAITER).map((l) => (
          <li key={l.cle}>
            <CarteNoire href={l.href} titre={l.titre} info={l.info} action={l.action} label={l.label} />
          </li>
        ))}
      </ul>
      {lignes.length > AU_MAX_A_TRAITER ? (
        <Link href="/demandes" className="flex min-h-11 items-center self-start px-1 text-[14px] font-semibold underline underline-offset-4">
          {`+ ${lignes.length - AU_MAX_A_TRAITER} autre${lignes.length - AU_MAX_A_TRAITER > 1 ? "s" : ""} à traiter`}
        </Link>
      ) : null}
    </section>
  );
}

/** Un nouvel artisan : son premier quantitatif. Disparaît dès sa première liste. */
function CartePremierQuantitatif() {
  const ia = useIaOuverte();
  return (
    <section aria-labelledby="t-premier-quantitatif" className="accueil-apparait flex gap-4 rounded-[22px] bg-surface p-4 shadow-card">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-ink" aria-hidden="true">
        <FileText size={22} strokeWidth={2.1} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h2 id="t-premier-quantitatif" className="text-[18px] leading-tight font-extrabold">
          Fais ton premier quantitatif
        </h2>
        <p className="text-[15px] leading-snug text-muted">{ia ? "Pars d'un devis ou décris ton chantier. Mobiiz prépare ta liste de matériaux." : "Saisis ta liste de matériaux à la main : elle part à tes négoces."}</p>
        <Link href="/chantiers/nouveau" className="pressable mt-2 flex min-h-12 items-center gap-1 self-start rounded-full bg-accent px-6 text-[16px] font-extrabold text-on-accent">
          Nouveau quantitatif <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

/** « Groupés près de toi », compact : un groupé ouvert de son métier, sinon le prochain article du catalogue de son métier. */
function ZoneGroupesTelephone({ ouverts, metiers, etat = null }: { ouverts: { zone: { code: string; nom: string } | null; achats: AchatV1[]; sessions?: SessionAccueil[] } | null; metiers: string[]; etat?: string | null }) {
  const mesLots = new Set(metiers.flatMap((t) => LOTS_DU_METIER[t] ?? []));
  const duMetier = (ouverts?.achats ?? []).filter((a) => mesLots.size === 0 || mesLots.has(a.lot));
  const achat = duMetier.find((a) => !a.monBesoinId) ?? duMetier[0] ?? null;
  const sessions = (ouverts?.sessions ?? [])
    .map((f) => ({ ...f, references: f.references.filter((r) => !r.lot || mesLots.size === 0 || mesLots.has(r.lot)) }))
    .filter((f) => f.references.length > 0);
  const prochain = achat ? null : [...sessions].sort((a, b) => a.prochaineCloture.localeCompare(b.prochaineCloture))[0] ?? null;
  const cloture = achat ? finDuJour(achat.ouvertJusquau) : (prochain?.prochaineCloture ?? null);
  const chrono = useChrono(cloture);
  const [ouvertLe] = useState(() => Date.now());
  const vu = () => ecrire(CLE_GROUPES_VUS, "1");
  if (ouverts === null) return <div aria-hidden="true" className="animate-pulse-soft h-[190px] rounded-[22px] bg-surface shadow-card" />;
  if (!achat && !prochain) return null;
  const libelle = achat ? achat.nom : prochain!.references[0]!.libelle;
  const article = nomDArticle(libelle);
  const autres = prochain ? prochain.references.length - 1 : 0;
  const proche = !!cloture && Date.parse(cloture) - ouvertLe <= CHRONO_MS;
  const zone = ouverts.zone;
  const href = achat ? (achat.monBesoinId ? `/achats-groupes/besoins/${achat.monBesoinId}` : lienAchat(achat)) : "/achats-groupes";
  const action = achat && !achat.monBesoinId ? "Rejoindre" : "Voir";
  return (
    <section aria-labelledby="zone-groupes" className="accueil-apparait flex flex-col gap-2.5">
      <EnTeteZone id="zone-groupes" titre="Groupés près de toi" href="/achats-groupes" lien="Voir tout" label="Voir tous les achats groupés" etat={etat} />
      <div className="rounded-[22px] bg-surface p-4 shadow-card" data-testid="groupe-accueil">
        <div className="flex gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className={`self-start rounded-full px-2.5 py-1 text-[12px] font-extrabold tracking-[0.04em] uppercase ${proche ? "bg-[#111111] text-[#FED206]" : "bg-accent-soft text-ink"}`}>
              {proche ? "Clôture proche" : "Groupé en cours"}
            </span>
            <p className="mt-1 text-[20px] leading-tight font-extrabold break-words">{article.materiau}</p>
            {article.precision ? <p className="text-[15px] leading-snug text-muted">{article.precision}</p> : null}
            {autres > 0 ? <p className="text-[14px] leading-snug text-muted">{`+ ${autres} autre${autres > 1 ? "s" : ""} article${autres > 1 ? "s" : ""}`}</p> : null}
            {zone ? <p className="text-[14px] leading-snug text-muted">{`${zone.nom} (${zone.code})`}</p> : null}
          </div>
          <Photo photo={PHOTO_GROUPES} prioritaire={false} tailles="96px" className="size-[84px] shrink-0 rounded-2xl object-cover" />
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold" aria-live="off">
            {chrono?.clos ? (
              "Clôturé"
            ) : proche && chrono ? (
              <>
                <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                Clôture dans <span className="tabular-nums">{chrono.texte}</span>
              </>
            ) : (
              `Clôture le ${jourCourt(cloture)}`
            )}
          </p>
          {chrono?.clos ? null : (
            <Link href={href} onClick={vu} className="pressable flex min-h-12 shrink-0 items-center rounded-full bg-accent px-6 text-[16px] font-extrabold text-on-accent">
              {action}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

function AccueilTelephone({
  prenom,
  charge,
  activite,
  reprise,
  questionsRestantes,
  enCours,
  nouveau,
  listes,
  groupe,
  ouverture,
  ouverts,
  metiers,
  avisPanne,
}: {
  ouverture: OuvertureGroupe | null;
  avisPanne: React.ReactNode;
  prenom: string | null;
  charge: boolean;
  activite: Carte[];
  reprise: Project | null;
  questionsRestantes: string | null;
  enCours: { href: string; titre: string; info: string }[];
  nouveau: boolean;
  listes: number;
  groupe: boolean;
  ouverts: { zone: { code: string; nom: string } | null; achats: AchatV1[]; sessions?: SessionAccueil[] } | null;
  metiers: string[];
}) {
  const { data: communaute, setData: setCommunaute } = useCommunaute();
  // Un métier pas encore ouvert (au lancement, seule la couverture) : jamais un accueil vide. Ouvert par l'admin dans son
  // département (« Prévenir les inscrits »), la carte s'efface.
  const metierFerme = metiers.length > 0 && !metiers.some(metierInscriptionOuvert) && communaute?.attente.ouvert !== true;
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-[30px] leading-tight font-extrabold tracking-[-0.025em]">{prenom ? `Bonjour ${prenom}` : "Bonjour"}</h1>
      {avisPanne}
      <BandeauReprises />
      <VignetteGroupe />
      {metierFerme ? <CarteMetierBientot communaute={communaute} surChange={setCommunaute} /> : null}
      {!charge ? (
        <div aria-hidden="true" className="animate-pulse-soft h-[76px] rounded-[22px] bg-surface shadow-card" />
      ) : nouveau ? (
        // Un métier pas encore ouvert garde sa liste à la main (Greg, 11 décembre 2026, complément).
        <CartePremierQuantitatif />
      ) : (
        <>
          <CarteReprendre projet={reprise} info={questionsRestantes} />
          {reprise && enCours.length === 0 && !activite.some(aTraiter) ? null : <ZoneATraiter cartes={activite} enCours={enCours} />}
        </>
      )}
      {/* Le site avant le groupé, qui dit son état (Greg, 26 décembre 2026). */}
      <CarteMonSite telephone />
      {groupe ? ouverture?.departement && !ouverture.ouvert ? <ZoneGroupeBientot ouverture={ouverture} /> : <ZoneGroupesTelephone ouverts={ouverts} metiers={metiers} etat={ouverture ? etatGroupeCourt(true) : null} /> : null}
      {/* L'installation au bon moment : après une première liste (Greg, 11 décembre 2026). */}
      {listes > 0 ? <CarteInstallation /> : null}
      {/* Un couvreur hors des départements ouverts garde la question de la liste d'attente. */}
      {communaute && !metierFerme && !communaute.attente.ouvert && !(ouverture?.departement && !ouverture.ouvert) ? <EncartAttente etat={communaute} surChange={setCommunaute} fermable /> : null}
      <LigneInviter />
    </div>
  );
}

function MetierBientotOrdinateur() {
  const { data, setData } = useCommunaute();
  if (data?.attente.ouvert) return null;
  return (
    <div className="lg:max-w-[720px]">
      <CarteMetierBientot communaute={data} surChange={setData} />
    </div>
  );
}
