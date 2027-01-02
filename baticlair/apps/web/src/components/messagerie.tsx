"use client";

import { Archive, ArchiveRestore, Bell, ChevronDown, CircleHelp, FileText, Handshake, Inbox, Mail, MailOpen, Reply, Send, ShieldAlert, ShieldX, Trash2, Truck, Undo2, UserRound, X } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type ElementBoite } from "../../../../packages/domain/src/missions/missions";
import { api, messageErreur, type ApiError } from "@/lib/api";
import { titreCourt, coupeAuMot } from "@/lib/titres";
import { useResource } from "@/lib/use-resource";
import { Fil, FilsContexte, JOURS_CORBEILLE, vibrer, type EtatFil, type GesteFil, type ModeDossier } from "./fil-glissable";
import { Conversation, EtiquetteClient, MessageDuSite, ReponseNegoce } from "./messages";
import { lireToastEnAttente } from "./actions-message";
import { CARTE, EtatEcran, Puces, Recherche, TitreSection } from "./ux-kit";
import { PageTitle } from "@/components/ui";
import { CorpsEmail } from "./fil-email";
import { openFile } from "@/lib/open-document";
import { sansPrefixeMobiiz } from "../../../../packages/domain/src/messagerie/citation";

/**
 * LA MESSAGERIE, COMME GMAIL ET OUTLOOK (Greg, 22 novembre 2026, maquettes validées : « Messages pour lire, Demandes pour
 * décider »). Trois dossiers : Reçus (les réponses des négoces regroupées par chantier, « 3 réponses sur 5 », qui se
 * déplient sur place ; puis Missions, Clients, Mobiiz), Envoyés (tout ce qui est parti au nom de l'artisan), Indésirables.
 * Sur ordinateur : la liste au milieu, le message ouvert à droite. Sur téléphone : le message en plein écran, et Retour
 * ramène exactement où l'on était (dossier, chantier déplié, défilement).
 * FAÇON OUTLOOK (Greg, 11 décembre 2026) : chaque fil se glisse, se sélectionne, a son menu « ··· » ; Archives et Corbeille
 * (30 jours) ; un fil lié à une commande ou à un achat groupé en cours est archivé, jamais effacé (`fil-glissable.tsx`).
 */
export type Dossier = "recus" | "envoyes" | "bloques" | "indesirables" | "archives" | "corbeille";
/** Archives et Corbeille à la suite d'Indésirables (Greg, 11 décembre 2026). */
const DOSSIERS: readonly { id: Dossier; libelle: string }[] = [
  { id: "recus", libelle: "Reçus" },
  { id: "envoyes", libelle: "Envoyés" },
  // Greg, 24 décembre 2026 : les e-mails que Mobiiz a BLOQUÉS (suspects) ont leur dossier, à part des indésirables signalés.
  { id: "bloques", libelle: "Bloqués" },
  { id: "indesirables", libelle: "Indésirables" },
  { id: "archives", libelle: "Archives" },
  { id: "corbeille", libelle: "Corbeille" },
];

interface NegoceDuChantier {
  recipientId: string;
  negoce: string;
  etat: "repondu" | "attente" | "commande" | "refuse";
  le: string;
  extrait: string;
  pdf: boolean;
  nonLu: boolean;
  repondu?: boolean;
  href: string | null;
}
interface ChantierRecu {
  projectId: string;
  nom: string;
  sujet: string;
  consultes: number;
  repondus: number;
  le: string;
  nonLu: boolean;
  repondu?: boolean;
  negoces: NegoceDuChantier[];
}
interface VueMessagerie {
  chantiers: ChantierRecu[];
  autres: ElementBoite[];
  missions: boolean;
}
export interface EnvoiVue {
  id: string;
  sorte: string;
  libelle: string;
  destinataire: string;
  objet: string;
  extrait: string;
  le: string;
  projectId: string | null;
  chantier: string | null;
  pieces: string[];
}
interface IndesirableVue {
  id: string;
  expediteur: string;
  objet: string;
  extrait: string;
  le: string;
  raison: string;
  piecesBloquees: string[];
  /** Bloqué par Mobiiz comme suspect (dossier « Bloqués ») ; sinon signalé par l'artisan (« Indésirables »). */
  bloque?: boolean;
}

/** La recherche simple (Greg, 8 décembre 2026) : sans accents ni majuscules, sur le chantier, le négoce et les mots du message. */
const sansAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function correspond(q: string, ...textes: (string | null | undefined)[]): boolean {
  const mots = sansAccent(q).split(/\s+/).filter(Boolean);
  if (!mots.length) return true;
  const tout = sansAccent(textes.filter(Boolean).join(" "));
  return mots.every((m) => tout.includes(m));
}
const RienNeCorrespond = ({ q }: { q: string }) => (
  <div className={`flex flex-col gap-1 p-5 ${CARTE}`}>
    <p className="text-[17px] font-extrabold">Aucun message ne correspond à « {q.trim()} »</p>
    <p className="text-[15px] text-muted">Essaie le nom du chantier, du négoce, ou un mot du message.</p>
  </div>
);

/** Ce qui est ouvert à droite sur ordinateur. */
type Ouvert = { sorte: "negoce" | "envoye" | "mission" | "site"; id: string } | null;

const CLE_ETAT = "mobiiz:messagerie";
interface EtatGarde {
  dossier: Dossier;
  ouverts: string[];
  defilement: number;
}
function lireEtat(): EtatGarde | null {
  try {
    const v = sessionStorage.getItem(CLE_ETAT);
    return v ? (JSON.parse(v) as EtatGarde) : null;
  } catch {
    return null;
  }
}
function garderEtat(e: EtatGarde) {
  try {
    sessionStorage.setItem(CLE_ETAT, JSON.stringify(e));
  } catch {
    /* navigation privée : on revient en haut, rien de grave */
  }
}

/**
 * La pastille ronde : camion jaune pour un négoce, poignée de main grise pour une mission (Greg, 22 novembre 2026), personne
 * sur fond bleu pour un client du site (Greg, 6 décembre 2026 : « Client », distinct des négoces).
 */
export function Pastille({ sorte }: { sorte: "negoce" | "mission" | "site" | "mobiiz" | "envoye" | "aclasser" | "message" }) {
  const fond = sorte === "negoce" ? "bg-accent text-on-accent" : sorte === "site" ? "bg-[#2f6fb0] text-white" : sorte === "aclasser" ? "border-2 border-dashed border-accent bg-(--voile-2) text-ink" : "bg-(--voile-2) text-ink";
  return (
    <span aria-hidden="true" className={`flex size-11 shrink-0 items-center justify-center rounded-full ${fond}`}>
      {sorte === "negoce" ? <Truck size={20} /> : sorte === "mission" ? <Handshake size={20} /> : sorte === "site" ? <UserRound size={20} /> : sorte === "envoye" || sorte === "message" ? <Mail size={20} /> : sorte === "aclasser" ? <CircleHelp size={20} /> : <Bell size={20} />}
    </span>
  );
}

const Point = () => <span data-non-lu aria-hidden="true" className="flex size-3.5 shrink-0 items-center justify-center rounded-full bg-ink"><span className="size-1.5 rounded-full bg-accent" /></span>;

/** La date d'une ligne, comme Outlook : l'heure aujourd'hui, « Hier », puis « 30 oct. » (l'année quand elle n'est pas celle-ci). */
export function dateDuFil(iso: string, maintenant: Date): string {
  const d = new Date(iso);
  const jour = (x: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(x);
  const ecart = Math.round((Date.parse(`${jour(maintenant)}T00:00:00Z`) - Date.parse(`${jour(d)}T00:00:00Z`)) / 86_400_000);
  if (ecart <= 0) return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(d);
  if (ecart === 1) return "Hier";
  const memeAnnee = jour(d).slice(0, 4) === jour(maintenant).slice(0, 4);
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", ...(memeAnnee ? {} : { year: "numeric" }), timeZone: "Europe/Paris" }).format(d);
}

/** Sur ordinateur (≥ 1024 px), un message s'ouvre à droite de la liste ; sur téléphone, sur son propre écran. */
function useOrdinateur() {
  const [ordi, setOrdi] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const maj = () => setOrdi(m.matches);
    maj();
    m.addEventListener("change", maj);
    return () => m.removeEventListener("change", maj);
  }, []);
  return ordi;
}

export function Messagerie() {
  const [dossier, setDossier] = useState<Dossier>("recus");
  const [ouverts, setOuverts] = useState<string[]>([]);
  const [ouvert, setOuvert] = useState<Ouvert>(null);
  const [pret, setPret] = useState(false);
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("tout");
  const ordi = useOrdinateur();
  // Reçus, lu ici une fois : la liste et le nombre de non-lus à côté du dossier (Greg, 8 décembre 2026).
  const vue = useResource(useCallback((signal: AbortSignal) => api<VueMessagerie>("/v1/messagerie", { signal }), []));
  // Façon Outlook (Greg, 11 décembre 2026) : Archives et Corbeille mêlent les trois sources, lues ici une fois.
  const envoyes = useResource(useCallback((signal: AbortSignal) => api<{ items: EnvoiVue[] }>("/v1/messagerie/envoyes", { signal }), []));
  const indesirables = useResource(useCallback((signal: AbortSignal) => api<{ items: IndesirableVue[] }>("/v1/recus/indesirables", { signal }), []));
  const filsLus = useResource(useCallback((signal: AbortSignal) => api<{ fils: EtatFil[] }>("/v1/messagerie/fils", { signal }), []));
  const [fils, setFils] = useState<EtatFil[] | null>(null);
  const etats = useMemo(() => new Map((fils ?? filsLus.data?.fils ?? []).map((f) => [f.cle, f])), [fils, filsLus.data]);
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [toast, setToast] = useState<{ id: number; texte: string; annuler?: () => void } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  const mode: ModeDossier = dossier === "archives" ? "archives" : dossier === "corbeille" ? "corbeille" : "normal";
  const cherche = !!q.trim();

  /** Ce que montre le dossier : la corbeille seulement ses fils, les archives les leurs ; les archives restent trouvables. */
  const visibleRecu = (cle: string) => {
    const e = etats.get(cle);
    return !e || (!e.efface && !e.supprimeLe && !e.archive);
  };
  const montre = (cle: string) => {
    const e = etats.get(cle);
    if (e?.efface) return false;
    if (mode === "corbeille") return !!e?.supprimeLe;
    if (e?.supprimeLe) return false;
    if (mode === "archives") return !!e?.archive;
    return !e?.archive || cherche;
  };
  const epingleDabord = <T,>(l: T[], cle: (x: T) => string) => (mode === "normal" ? [...l].sort((a, b) => Number(!!etats.get(cle(b))?.epingle) - Number(!!etats.get(cle(a))?.epingle)) : l);
  // Ouvert à droite (ordinateur), un message est lu tout de suite : la ligne passe en normal sans attendre le serveur.
  const [lusIci, setLusIci] = useState<ReadonlySet<string>>(new Set());
  const nonLuDe = (cle: string, serveur: boolean) => (serveur && !lusIci.has(cle)) || !!etats.get(cle)?.nonLu;
  const epingle = (cle: string) => mode === "normal" && !!etats.get(cle)?.epingle;

  const nonLus = vue.data
    ? vue.data.chantiers.filter((c) => visibleRecu(`chantier:${c.projectId}`)).reduce((n, c) => n + Math.max(c.negoces.filter((x) => x.nonLu).length, etats.get(`chantier:${c.projectId}`)?.nonLu ? 1 : 0), 0) +
      vue.data.autres.filter((i) => visibleRecu(i.cle) && nonLuDe(i.cle, i.nonLu)).length
    : 0;
  const dossiers = DOSSIERS.map((d) => ({ ...d, libelle: d.id === "recus" && nonLus ? `${d.libelle} (${nonLus})` : d.libelle }));

  // Ce que le dossier montre, recherche comprise : un chantier reste s'il correspond, ou avec ses seuls négoces qui correspondent.
  const avecRecus = dossier === "recus" || mode !== "normal";
  const chantiers = avecRecus && vue.data
    ? epingleDabord(
        vue.data.chantiers
          .filter((c) => montre(`chantier:${c.projectId}`))
          .map((c) => (correspond(q, c.nom, c.sujet) ? c : { ...c, negoces: c.negoces.filter((n) => correspond(q, n.negoce, n.extrait)) }))
          .filter((c) => c.negoces.length > 0 || correspond(q, c.nom, c.sujet)),
        (c) => `chantier:${c.projectId}`,
      )
    : [];
  const autres = avecRecus && vue.data ? epingleDabord(vue.data.autres.filter((i) => montre(i.cle) && correspond(q, i.titre, i.sujet, i.extrait)), (i) => i.cle) : [];
  const envoyesF = (dossier === "envoyes" || mode !== "normal") && envoyes.data ? epingleDabord(envoyes.data.items.filter((m) => montre(`envoye:${m.id}`) && correspond(q, m.destinataire, m.chantier, m.objet, m.extrait, m.libelle)), (m) => `envoye:${m.id}`) : [];
  const indesF = (dossier === "indesirables" || dossier === "bloques" || mode !== "normal") && indesirables.data ? epingleDabord(indesirables.data.items.filter((m) => (mode !== "normal" || (dossier === "bloques") === !!m.bloque) && montre(`negoce:${m.id}`) && correspond(q, m.expediteur, m.objet, m.extrait)), (m) => `negoce:${m.id}`) : [];
  // Le filtre des Reçus s'applique aux deux sources (et donc à « Tout sélectionner »).
  const filtreRecus: Filtre = dossier === "recus" ? filtre : "tout";
  const nonLuChantier = (c: ChantierRecu) => nonLuDe(`chantier:${c.projectId}`, c.nonLu);
  const chantiersF = filtreRecus === "clients" || filtreRecus === "arelier" ? [] : filtreRecus === "nonlus" ? chantiers.filter(nonLuChantier) : chantiers;
  const autresF = autres.filter((i) => (filtreRecus === "nonlus" ? nonLuDe(i.cle, i.nonLu) : filtreRecus === "negoces" ? i.sorte === "negoce" : filtreRecus === "clients" ? i.sorte === "site" : filtreRecus === "arelier" ? !!i.aClasser : true));
  const nAClasser = autres.filter((i) => i.aClasser).length;
  const visibles = [...chantiersF.map((c) => `chantier:${c.projectId}`), ...autresF.map((i) => i.cle), ...envoyesF.map((m) => `envoye:${m.id}`), ...indesF.map((m) => `negoce:${m.id}`)];

  // Retour ramène exactement où l'on était (Greg, 22 novembre 2026).
  useLayoutEffect(() => {
    const e = lireEtat();
    if (e) {
      // L'état gardé n'existe que dans le navigateur : relu une fois monté (comme l'encart d'installation).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDossier(e.dossier);
      setOuverts(e.ouverts);
    }
    // L'ancienne adresse « /recus » et les liens « Voir » ouvrent Messages filtré sur les e-mails à relier.
    if (new URLSearchParams(window.location.search).get("a-relier")) {
      setDossier("recus");
      setFiltre("arelier");
    }
    // Le fil de l'adresse : ouvert à droite sur ordinateur ; sur téléphone, son propre écran.
    const fil = filDeLAdresse();
    if (fil) {
      if (window.matchMedia("(min-width: 1024px)").matches) setOuvert(fil);
      else window.location.replace(ecranDuFil(fil));
    }
    setPret(true);
    // Revenu d'un message ouvert sur son écran (supprimé, archivé…) : le même « Supprimé · Annuler » que dans la liste.
    const t = lireToastEnAttente();
    if (t) setToast({ id: Date.now(), texte: t.texte, annuler: t.annuler.length ? () => { for (const a of t.annuler) void faireRef.current(a.cles, a.geste, true); } : undefined });
  }, []);
  // Un e-mail classé (ou « simple message ») dans le message ouvert : la liste et les compteurs suivent tout de suite.
  const recharger = vue.reload;
  useEffect(() => {
    const maj = () => recharger();
    window.addEventListener("mobiiz:recus-maj", maj);
    return () => window.removeEventListener("mobiiz:recus-maj", maj);
  }, [recharger]);
  useEffect(() => {
    if (pret) garderEtat({ dossier, ouverts, defilement: lireEtat()?.defilement ?? 0 });
  }, [dossier, ouverts, pret]);
  useDefilementRetrouve(dossier === "envoyes" ? !!envoyes.data : dossier === "indesirables" || dossier === "bloques" ? !!indesirables.data : !!vue.data);
  // « Précédent » et « Suivant » du navigateur : le fil affiché suit l'adresse.
  useEffect(() => {
    const suivre = () => setOuvert(filDeLAdresse());
    window.addEventListener("popstate", suivre);
    return () => window.removeEventListener("popstate", suivre);
  }, []);
  /** Le fil se referme (autre dossier, supprimé, archivé) : l'adresse redevient celle de la liste. */
  const fermerLeFil = () => {
    setOuvert(null);
    if (!filDeLAdresse()) return;
    if (filDansLHistorique()) window.history.back();
    else window.history.replaceState(window.history.state, "", "/messages");
  };
  const avantDePartir = () => garderEtat({ dossier, ouverts, defilement: window.scrollY });
  /** Sur ordinateur, le message s'ouvre à droite ; sur téléphone, le lien mène à son écran. */
  const ouvrir = (o: NonNullable<Ouvert>) => (ev: React.MouseEvent) => {
    // Ctrl, Cmd, Maj ou le clic du milieu : le navigateur ouvre le fil dans un nouvel onglet, comme tout lien.
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
    if (ordi) {
      ev.preventDefault();
      setOuvert(o);
      // Un premier fil ajoute un pas à l'historique (« Précédent » revient à la liste) ; d'un fil à l'autre, on le remplace.
      if (filDansLHistorique()) window.history.replaceState(window.history.state, "", adresseDuFil(o));
      else window.history.pushState({ ...(window.history.state as object | null), fil: true }, "", adresseDuFil(o));
      const lu = new Set(lusIci).add(`${o.sorte}:${o.id}`);
      const c = o.sorte === "negoce" ? vue.data?.chantiers.find((x) => x.negoces.some((n) => n.href === `/messages/negoce/${o.id}`)) : undefined;
      if (c && c.negoces.every((n) => !n.nonLu || !n.href || lu.has(`negoce:${n.href.split("/").pop()}`))) lu.add(`chantier:${c.projectId}`);
      setLusIci(lu);
    } else avantDePartir();
  };
  const choisirDossier = (d: Dossier) => {
    setDossier(d);
    fermerLeFil();
    setSelection(null);
    // Le dossier choisi est relu : un message arrivé ou parti entre-temps s'y voit (et le compte des non-lus suit).
    if (d === "recus" || d === "archives" || d === "corbeille") vue.reload();
    if (d === "envoyes" || d === "archives" || d === "corbeille") envoyes.reload();
    if (d === "indesirables" || d === "bloques" || d === "archives" || d === "corbeille") indesirables.reload();
  };

  /** Le fil du message ouvert à droite (ordinateur) : une réponse de négoce rangée sous un chantier, c'est le chantier. */
  const cleOuvert = !ouvert
    ? null
    : ouvert.sorte === "negoce"
      ? (() => {
          const c = vue.data?.chantiers.find((x) => x.negoces.some((n) => n.href === `/messages/negoce/${ouvert.id}`));
          return c ? `chantier:${c.projectId}` : `negoce:${ouvert.id}`;
        })()
      : `${ouvert.sorte}:${ouvert.id}`;

  const montrerToast = (texte: string, annuler?: () => void) => setToast({ id: Date.now(), texte, annuler });
  async function faire(cles: string[], g: GesteFil, silencieux = false): Promise<void> {
    if (!cles.length) return;
    try {
      const r = await api<{ resultats: { cle: string; resultat: string }[]; fils: EtatFil[] }>("/v1/messagerie/fils", { method: "POST", body: { cles, geste: g } });
      setFils(r.fils);
      if (g === "lu" || g === "nonlu" || g === "indesirable") vue.reload();
      if (g === "indesirable") indesirables.reload();
      if ((g === "supprimer" || g === "archiver" || g === "indesirable") && cleOuvert && cles.includes(cleOuvert)) fermerLeFil();
      if (g === "supprimer" || g === "archiver") vibrer();
      if (silencieux) return;
      const supp = r.resultats.filter((x) => x.resultat === "supprime").map((x) => x.cle);
      const lies = r.resultats.filter((x) => x.resultat === "archive_lie").map((x) => x.cle);
      const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
      if (g === "supprimer") {
        const texte = lies.length && !supp.length ? (lies.length > 1 ? `${lies.length} fils liés à une commande, archivés` : "Lié à une commande, archivé") : lies.length ? `${pluriel(supp.length, "supprimé")} · ${lies.length} lié${lies.length > 1 ? "s" : ""} à une commande, archivé${lies.length > 1 ? "s" : ""}` : supp.length > 1 ? `${supp.length} supprimés` : "Supprimé";
        montrerToast(texte, async () => {
          await faire(supp, "restaurer", true);
          await faire(lies, "desarchiver", true);
        });
      } else if (g === "archiver") montrerToast(cles.length > 1 ? `${cles.length} archivés` : "Archivé", () => void faire(cles, "desarchiver", true));
      else if (g === "restaurer") montrerToast(cles.length > 1 ? `${cles.length} restaurés` : "Restauré", () => void faire(cles, "supprimer", true));
      else if (g === "desarchiver") montrerToast("Remis dans les Reçus", () => void faire(cles, "archiver", true));
      else if (g === "epingler") montrerToast("Épinglé en haut");
      else if (g === "indesirable")
        montrerToast("Rangé dans Indésirables", async () => {
          for (const c of cles) await api(`/v1/recus/${c.slice("negoce:".length)}/indesirable`, { method: "POST", body: { indesirable: false } }).catch(() => undefined);
          vue.reload();
          indesirables.reload();
        });
    } catch (e) {
      // Jamais une phrase vague (règle des écrans, `scripts/erreurs-precises.test.mjs`) : la vraie raison, ou le code support.
      montrerToast(messageErreur(e));
    }
  }
  const faireRef = useRef(faire);
  useEffect(() => {
    faireRef.current = faire;
  });
  const basculer = (cle: string, ouvrirSelection = false) =>
    setSelection((s) => {
      const n = new Set(s ?? []);
      if (n.has(cle) && !ouvrirSelection) n.delete(cle);
      else n.add(cle);
      return n;
    });
  const gesteSelection = (g: GesteFil) => {
    const cles = [...(selection ?? [])];
    setSelection(null);
    void faire(cles, g);
  };

  // Le clavier, comme Outlook : Suppr supprime, E archive, Échap quitte la sélection.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable='true'], [role='menu']")) return;
      if (e.key === "Escape" && selection) return setSelection(null);
      const supprimer = e.key === "Delete" || e.key === "Backspace";
      const archiver = e.key === "e" || e.key === "E";
      if (!supprimer && !archiver) return;
      const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>("[data-fil]")?.dataset.fil;
      const cibles = selection?.size ? [...selection] : focus ? [focus] : cleOuvert ? [cleOuvert] : [];
      if (!cibles.length) return;
      e.preventDefault();
      if (selection) setSelection(null);
      void faire(cibles, supprimer ? (mode === "corbeille" ? "restaurer" : "supprimer") : mode === "archives" ? "desarchiver" : "archiver");
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  const contexte = { etats, mode, selection, basculer, geste: (cles: string[], g: GesteFil) => void faire(cles, g) };
  const toutChoisi = !!selection && visibles.length > 0 && visibles.every((c) => selection.has(c));
  const selectionNonLue = [...(selection ?? [])].some((c) => {
    if (etats.get(c)?.nonLu) return true;
    if (c.startsWith("chantier:")) return !!vue.data?.chantiers.find((x) => `chantier:${x.projectId}` === c)?.nonLu;
    return !!vue.data?.autres.find((x) => x.cle === c)?.nonLu;
  });
  const vide = chantiers.length + autres.length + envoyesF.length + indesF.length === 0;

  /**
   * ORDINATEUR (Greg, 27 novembre 2026 : « la liste à gauche et le détail à droite, comme Gmail ») : trois volets sur toute
   * la hauteur, les dossiers, la liste, le message ouvert. Le téléphone ne change pas (les dossiers en puces, le message
   * sur son écran).
   */
  return (
    <FilsContexte.Provider value={contexte}>
      <div className="flex flex-col gap-4 lg:grid lg:h-[calc(100dvh-10rem)] lg:min-h-[34rem] lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-stretch lg:gap-6 xl:grid-cols-[11rem_minmax(0,20rem)_minmax(0,1fr)] xl:gap-5 2xl:grid-cols-[12.5rem_minmax(0,26rem)_minmax(0,1fr)] 2xl:gap-6">
        <div className="hidden min-w-0 flex-col gap-5 xl:flex">
          <PageTitle>Messages</PageTitle>
          <div role="group" aria-label="Dossiers" className="flex flex-col gap-1">
            {DOSSIERS.map((d) => {
              const Icone = d.id === "recus" ? Inbox : d.id === "envoyes" ? Send : d.id === "indesirables" ? ShieldAlert : d.id === "bloques" ? ShieldX : d.id === "archives" ? Archive : Trash2;
              const actif = dossier === d.id;
              return (
                <button key={d.id} type="button" aria-pressed={actif} aria-label={d.id === "recus" && nonLus ? `${d.libelle}, ${nonLus} non lu${nonLus > 1 ? "s" : ""}` : undefined} onClick={() => choisirDossier(d.id)} className={`pressable flex min-h-11 items-center gap-3 rounded-full px-4 text-left text-[15px] font-bold ${actif ? "bg-accent text-on-accent" : "text-ink/75 hover:bg-(--voile-1) hover:text-ink"}`}>
                  <Icone size={18} aria-hidden="true" className="shrink-0" />
                  <span className="flex-1">{d.libelle}</span>
                  {d.id === "recus" && nonLus ? <span className="text-[14px] font-extrabold tabular-nums">{nonLus}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4 lg:min-h-0">
          <div className="contents xl:hidden">
            <PageTitle>Messages</PageTitle>
          </div>
          {/* Greg, 12 décembre 2026 : les filtres en haut, puis la recherche, puis les dossiers (avant : l'inverse). */}
          {/* Quatre puces, « Tout » d'abord (Greg, 11 décembre 2026) : rien d'autre, pas de menu de tri. */}
          {dossier === "recus" ? <Puces label="Filtrer les messages" choix={FILTRES} valeur={filtre} onChange={setFiltre} entieres /> : null}
          <Recherche valeur={q} onChange={setQ} placeholder="Chercher un chantier, un négoce, un mot" />
          {/* Sur téléphone, les cinq dossiers défilent sur une ligne (Greg, 11 décembre 2026). */}
          <div className="contents xl:hidden">
            <Puces label="Dossiers" choix={dossiers} valeur={dossier} onChange={choisirDossier} aLaLigneSurOrdinateur />
          </div>
          {selection ? (
            <div role="toolbar" aria-label="Sélection" className={`sticky top-2 z-20 flex items-center gap-2 px-2 py-1 ${CARTE}`}>
              <button type="button" onClick={() => setSelection(null)} className="pressable inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[15px] font-extrabold">
                <X size={18} aria-hidden="true" />
                Annuler
              </button>
              <span role="status" className="flex-1 text-center text-[14px] font-bold">
                {selection.size} sélectionné{selection.size > 1 ? "s" : ""}
              </span>
              <button type="button" onClick={() => setSelection(toutChoisi ? new Set() : new Set(visibles))} className="pressable inline-flex min-h-11 items-center rounded-full px-3 text-right text-[14px] leading-tight font-extrabold">
                {toutChoisi ? "Tout désélectionner" : "Tout sélectionner"}
              </button>
            </div>
          ) : null}
          <div className={`flex min-w-0 flex-col gap-4 lg:-mx-1 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1 lg:pb-2 ${selection ? "pb-24 lg:pb-24" : ""}`}>
            {!pret ? null : dossier === "recus" ? (
              <Recus data={vue.data} error={vue.error} reload={vue.reload} chantiers={chantiersF} autres={autresF} total={chantiers.length + autres.length} nAClasser={nAClasser} q={q} ouverts={ouverts} setOuverts={setOuverts} ouvrir={ouvrir} actif={ouvert} nonLuDe={nonLuDe} epingle={epingle} filtre={filtre} setFiltre={setFiltre} />
            ) : dossier === "envoyes" ? (
              <Envoyes res={envoyes} items={envoyesF} q={q} ouvrir={ouvrir} actif={ouvert} />
            ) : dossier === "indesirables" || dossier === "bloques" ? (
              <Indesirables res={indesirables} items={indesF} q={q} ouvrir={ouvrir} actif={ouvert} bloques={dossier === "bloques"} />
            ) : (
              <>
                <p className="text-[15px] text-muted">{mode === "archives" ? "Les fils archivés restent trouvables dans la recherche des Reçus." : `Gardés ${JOURS_CORBEILLE} jours, puis effacés. Un fil lié à une commande ou à un achat groupé n'arrive jamais ici : il est archivé.`}</p>
                {!vue.data || !envoyes.data || !indesirables.data ? (
                  <EtatEcran erreur={vue.error ?? envoyes.error ?? indesirables.error} onReessayer={() => (vue.reload(), envoyes.reload(), indesirables.reload())} />
                ) : vide ? (
                  cherche ? (
                    <RienNeCorrespond q={q} />
                  ) : (
                    <div className={`flex flex-col gap-1 p-5 ${CARTE}`}>
                      <p className="text-[17px] font-extrabold">{mode === "archives" ? "Aucun message archivé" : "La corbeille est vide"}</p>
                    </div>
                  )
                ) : (
                  <>
                    {chantiers.length || autres.length ? <Recus data={vue.data} error={null} reload={vue.reload} chantiers={chantiers} autres={autres} total={chantiers.length + autres.length} nAClasser={0} q={q} ouverts={ouverts} setOuverts={setOuverts} ouvrir={ouvrir} actif={ouvert} nonLuDe={nonLuDe} epingle={epingle} /> : null}
                    {envoyesF.length ? (
                      <section aria-label="Envoyés" className="flex flex-col gap-3">
                        <TitreSection>Envoyés</TitreSection>
                        <Envoyes res={envoyes} items={envoyesF} q={q} ouvrir={ouvrir} actif={ouvert} />
                      </section>
                    ) : null}
                    {indesF.length ? (
                      <section aria-label="Indésirables" className="flex flex-col gap-3">
                        <TitreSection>Indésirables</TitreSection>
                        <Indesirables res={indesirables} items={indesF} q={q} ouvrir={ouvrir} actif={ouvert} sansIntro />
                      </section>
                    ) : null}
                  </>
                )}
              </>
            )}
          </div>
        </div>
        {ordi ? (
          <section aria-label="Message ouvert" className="hidden min-h-0 min-w-0 flex-col gap-4 overflow-y-auto rounded-[20px] border border-line bg-surface p-6 lg:flex xl:p-8">
            {ouvert === null ? (
              <div className="m-auto flex max-w-xs flex-col items-center gap-3 text-center">
                <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-(--voile-2) text-muted">
                  <MailOpen size={26} />
                </span>
                <p className="text-[16px] text-muted">Choisis un message pour le lire ici.</p>
              </div>
            ) : (
              <div className="mx-auto flex w-full max-w-[46rem] flex-col gap-4">
                {ouvert.sorte === "negoce" ? (
                  <ReponseNegoce key={ouvert.id} id={ouvert.id} panneau />
                ) : ouvert.sorte === "envoye" ? (
                  <MessageEnvoye key={ouvert.id} id={ouvert.id} panneau />
                ) : ouvert.sorte === "mission" ? (
                  <Conversation key={ouvert.id} id={ouvert.id} />
                ) : (
                  <MessageDuSite key={ouvert.id} id={ouvert.id} />
                )}
              </div>
            )}
          </section>
        ) : null}
      </div>
      {selection ? (
        <div role="toolbar" aria-label="Actions sur la sélection" className="fixed inset-x-0 bottom-0 z-[70] grid grid-cols-3 gap-1 border-t border-line bg-surface px-2 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)] shadow-card lg:inset-x-auto lg:right-8 lg:bottom-6 lg:w-[30rem] lg:rounded-[20px] lg:border lg:pb-2">
          <BoutonBarre icone={mode === "corbeille" ? Undo2 : Trash2} texte={mode === "corbeille" ? "Restaurer" : "Supprimer"} disabled={!selection.size} onClick={() => gesteSelection(mode === "corbeille" ? "restaurer" : "supprimer")} danger={mode !== "corbeille"} />
          <BoutonBarre icone={mode === "archives" ? ArchiveRestore : Archive} texte={mode === "archives" ? "Remettre" : "Archiver"} disabled={!selection.size} onClick={() => gesteSelection(mode === "archives" ? "desarchiver" : "archiver")} />
          <BoutonBarre icone={selectionNonLue ? MailOpen : Mail} texte={selectionNonLue ? "Lu" : "Non lu"} disabled={!selection.size} onClick={() => gesteSelection(selectionNonLue ? "lu" : "nonlu")} />
        </div>
      ) : null}
      {toast ? (
        <div key={toast.id} role="status" className={`fixed inset-x-4 z-[70] mx-auto flex max-w-[30rem] items-center gap-3 rounded-[20px] bg-ink px-4 py-2 text-ground shadow-card lg:right-8 lg:left-auto lg:mx-0 ${selection ? "bottom-24 lg:bottom-28" : "bottom-[calc(var(--nav-height)+var(--nav-gap)+12px)] lg:bottom-6"}`}>
          <span className="min-w-0 flex-1 text-[15px] font-semibold">{toast.texte}</span>
          {toast.annuler ? (
            <button
              type="button"
              onClick={() => {
                const a = toast.annuler!;
                setToast(null);
                a();
              }}
              className="pressable min-h-11 shrink-0 rounded-full px-3 text-[15px] font-extrabold underline underline-offset-4"
            >
              Annuler
            </button>
          ) : null}
        </div>
      ) : null}
    </FilsContexte.Provider>
  );
}

function BoutonBarre({ icone: Icone, texte, onClick, disabled, danger = false }: { icone: typeof Trash2; texte: string; onClick: () => void; disabled: boolean; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`pressable flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-[16px] text-[14px] font-extrabold disabled:opacity-40 ${danger ? "text-[#c62828]" : "text-ink"}`}>
      <Icone size={20} aria-hidden="true" />
      {texte}
    </button>
  );
}

/** Après le chargement, on revient au défilement d'avant (une seule fois). */
function useDefilementRetrouve(charge: boolean) {
  useEffect(() => {
    if (!charge) return;
    const y = lireEtat()?.defilement ?? 0;
    if (y > 0) window.requestAnimationFrame(() => window.scrollTo(0, y));
  }, [charge]);
}

/**
 * LE FIL OUVERT VIT DANS L'ADRESSE (recette du 25 décembre 2026, ordinateur) : « /messages?fil=negoce:<id> ». Rafraîchir
 * garde le fil ouvert, « Précédent » revient à la liste sans quitter Messages, l'adresse copiée rouvre le même fil.
 */
const SORTES_FIL = ["negoce", "envoye", "mission", "site"] as const;
function filDeLAdresse(): Ouvert {
  const v = new URLSearchParams(window.location.search).get("fil");
  const m = v ? /^([a-z]+):([^/?#:]+)$/.exec(v) : null;
  return m && (SORTES_FIL as readonly string[]).includes(m[1]!) ? { sorte: m[1] as (typeof SORTES_FIL)[number], id: m[2]! } : null;
}
const adresseDuFil = (o: NonNullable<Ouvert>) => `/messages?fil=${o.sorte}:${encodeURIComponent(o.id)}`;
/** L'écran du même fil sur téléphone. */
const ecranDuFil = (o: NonNullable<Ouvert>) => (o.sorte === "mission" ? `/messages/${o.id}` : `/messages/${o.sorte}/${o.id}`);
const filDansLHistorique = () => !!(window.history.state as { fil?: boolean } | null)?.fil;

const ouvertDe = (href: string): NonNullable<Ouvert> | null => {
  const m = /^\/messages\/(negoce|envoye|site)\/([^/?#]+)$/.exec(href) ?? /^\/messages\/([^/?#]+)$/.exec(href);
  if (!m) return null;
  return m.length === 3 ? { sorte: m[1] as "negoce" | "envoye" | "site", id: m[2]! } : { sorte: "mission", id: m[1]! };
};


/** L'aperçu d'une ligne ne montre pas les astérisques du gras d'un e-mail (« Bonjour *Jean* » se lit « Bonjour Jean »). */
const sansGras = (t: string) => t.replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, "$1");

type Ouvrir = (o: NonNullable<Ouvert>) => (ev: React.MouseEvent) => void;

/** « arelier » : les e-mails que Mobiiz n'a pas su relier à une demande (le bandeau « Voir », Greg, 11 décembre 2026). */
type Filtre = "tout" | "nonlus" | "negoces" | "clients" | "arelier";
const FILTRES: readonly { id: Filtre; libelle: string }[] = [
  { id: "tout", libelle: "Tout" },
  { id: "nonlus", libelle: "Non lus" },
  { id: "negoces", libelle: "Négoces" },
  { id: "clients", libelle: "Clients" },
];

/**
 * NON LU, UNE VRAIE PASTILLE (Greg, 12 décembre 2026 : « on ne voit pas les messages non lus ») : avant, un petit point
 * jaune à gauche, presque invisible sur la carte claire → une pastille noire au point jaune (pas de rouge, Greg, 12 décembre 2026), posée sur le rond de l'expéditeur
 * (le nombre de réponses non lues pour un chantier), le titre et l'heure en gras.
 */
function AvecPastille({ nonLu, nombre, children }: { nonLu: boolean; nombre?: number; children: ReactNode }) {
  return (
    <span className="relative shrink-0 self-center">
      {children}
      {nonLu ? (
        <span data-non-lu aria-hidden="true" className="absolute -top-1 -right-1 flex h-[20px] min-w-[20px] items-center justify-center rounded-full bg-ink px-1 text-[11px] leading-none font-extrabold text-accent tabular-nums ring-2 ring-surface">
          {nombre && nombre > 1 ? nombre : <span className="size-2 rounded-full bg-accent" />}
        </span>
      ) : null}
    </span>
  );
}

/** La barre noire d'un fil non lu, sur le bord gauche de sa carte (comme la barre bleue d'Outlook) ; Greg, 12 décembre 2026 : pas de rouge, le jaune seul se voit mal sur la carte claire. */
const BarreNonLu = ({ nonLu }: { nonLu: boolean }) =>
  nonLu ? <span data-barre-non-lu aria-hidden="true" className="pointer-events-none absolute inset-y-3.5 left-[7px] w-[5px] rounded-full bg-ink" /> : null;

/** RÉPONDU (Greg, 12 décembre 2026) : la petite flèche d'Outlook, à gauche du rond, quand l'artisan a répondu. */
const FlecheRepondu = ({ repondu }: { repondu?: boolean }) => (
  <span className="flex w-4 shrink-0 justify-center self-center">{repondu ? <Reply data-repondu size={16} strokeWidth={2.5} aria-hidden="true" className="text-muted" /> : null}</span>
);

type Entree = { cle: string; le: string; nonLu: boolean } & ({ chantier: ChantierRecu; autre?: undefined } | { autre: ElementBoite; chantier?: undefined });

/**
 * UNE SEULE LISTE (Greg, 11 décembre 2026 : « comme Outlook, en restant ultra simple ») : chantiers et autres messages
 * mêlés, le dernier message reçu en haut, les fils épinglés tout en haut ; plus de titres « Négoces » / « Autres messages ».
 */
function Recus({ data: tout, error, reload, chantiers, autres, total, nAClasser, q, ouverts, setOuverts, ouvrir, actif, nonLuDe, epingle, filtre = "tout", setFiltre }: { setFiltre?: (f: Filtre) => void; data: VueMessagerie | null; error: ApiError | null; reload: () => void; chantiers: ChantierRecu[]; autres: ElementBoite[]; total: number; nAClasser: number; q: string; ouverts: string[]; setOuverts: (v: string[]) => void; ouvrir: Ouvrir; actif: Ouvert; nonLuDe: (cle: string, serveur: boolean) => boolean; epingle: (cle: string) => boolean; filtre?: Filtre }) {
  if (!tout) return <EtatEcran erreur={error} onReessayer={reload} />;
  const maintenant = new Date();
  const toutes: Entree[] = [
    ...chantiers.map((c): Entree => ({ cle: `chantier:${c.projectId}`, le: c.le, nonLu: nonLuDe(`chantier:${c.projectId}`, c.nonLu), chantier: c })),
    ...autres.map((i): Entree => ({ cle: i.cle, le: i.le, nonLu: nonLuDe(i.cle, i.nonLu), autre: i })),
  ];
  const entrees = toutes.sort((a, b) => Number(epingle(b.cle)) - Number(epingle(a.cle)) || Date.parse(b.le) - Date.parse(a.le));
  const aClasser = nAClasser;
  const basculer = (id: string) => setOuverts(ouverts.includes(id) ? ouverts.filter((x) => x !== id) : [...ouverts, id]);
  // D (Greg, 11 décembre 2026) : un bandeau, jamais un autre écran ; « Voir » filtre la liste sur ces e-mails.
  const bandeau =
    aClasser > 0 && setFiltre ? (
      <div role="region" aria-label="E-mails à relier" className={`flex items-center gap-3 border-2 border-accent px-4 py-3 ${CARTE}`}>
        <p className="min-w-0 flex-1 text-[15px] font-bold">
          {filtre === "arelier" ? "Seulement les e-mails à relier à une demande" : `${aClasser} e-mail${aClasser > 1 ? "s" : ""} que Mobiiz n'a pas su relier à une demande`}
        </p>
        <button type="button" onClick={() => setFiltre(filtre === "arelier" ? "tout" : "arelier")} className="pressable min-h-11 shrink-0 px-2 text-[15px] font-extrabold text-[#0b6b43] underline underline-offset-4">
          {filtre === "arelier" ? "Tout voir" : "Voir"}
        </button>
      </div>
    ) : null;
  if (q.trim() && total === 0) return <RienNeCorrespond q={q} />;
  if (entrees.length === 0)
    return (
      <>
        {bandeau}
        <div className={`flex flex-col gap-1 p-5 ${CARTE}`}>
          <p className="text-[17px] font-extrabold">{filtre === "nonlus" ? "Aucun message non lu" : filtre === "negoces" ? "Aucun message de négoce" : filtre === "clients" ? "Aucune demande de client" : filtre === "arelier" ? "Aucun e-mail à relier" : "Aucun message pour le moment"}</p>
          {filtre === "tout" ? <p className="text-[15px] text-muted">Les réponses de tes négoces arrivent ici, rangées par chantier.</p> : null}
        </div>
      </>
    );
  return (
    <>
      {/* Greg, 12 novembre 2026 : ce qui demande une action se lit d'abord. */}
      {bandeau}
      <ul aria-label="Messages reçus" className="flex flex-col gap-3">
        {entrees.map((e) => {
          const nl = e.nonLu;
          // Greg, 12 décembre 2026 (« je n'arrive toujours pas à différencier les non-lus ») : non lu = barre noire à gauche,
          // titre en gras et texte foncé ; lu = titre normal, plus pâle.
          const poids = nl ? "font-extrabold text-ink" : "font-normal text-ink/70";
          if (e.chantier) {
            const c = e.chantier;
            const deplie = ouverts.includes(c.projectId) || (!!q.trim() && !correspond(q, c.nom, c.sujet));
            return (
              <li key={e.cle} data-fil-non-lu={nl ? "" : undefined} className={CARTE}>
                <Fil cle={e.cle} libelle={c.sujet} nonLu={nl} className={`rounded-t-[20px] ${deplie ? "" : "rounded-b-[20px]"}`}>
                  <button type="button" aria-expanded={deplie} onClick={() => basculer(c.projectId)} className="pressable relative flex w-full items-center gap-2.5 py-3.5 pr-1 pl-1.5 text-left">
                    <BarreNonLu nonLu={nl} />
                    <FlecheRepondu repondu={c.repondu} />
                    <AvecPastille nonLu={nl} nombre={c.negoces.filter((n) => nonLuDe(`negoce:${n.href?.split("/").pop()}`, n.nonLu)).length}>
                      <Pastille sorte="negoce" />
                    </AvecPastille>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-baseline gap-2">
                        <span className={`min-w-0 flex-1 truncate text-[16px] ${poids}`}>{c.sujet}</span>
                        <span className={`shrink-0 text-[13px] tabular-nums ${nl ? "font-extrabold text-ink" : "text-muted"}`}>{dateDuFil(c.le, maintenant)}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-[14px] text-muted">
                          {c.repondus} réponse{c.repondus > 1 ? "s" : ""} sur {c.consultes}
                        </span>
                        <ChevronDown size={18} aria-hidden="true" className={`shrink-0 text-muted transition-transform ${deplie ? "rotate-180" : ""}`} />
                      </span>
                    </span>
                  </button>
                </Fil>
                {deplie ? (
                  <ul aria-label={`Négoces consultés pour ${c.nom}`} className="flex flex-col overflow-hidden rounded-b-[20px] border-t border-line">
                    {c.negoces.map((n) => {
                      const contenu = (
                        <>
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="flex items-center gap-2">
                              {n.repondu ? <Reply data-repondu size={15} strokeWidth={2.5} aria-label="Répondu" className="shrink-0 text-muted" /> : null}
                              <span className={`min-w-0 truncate text-[15px] ${nonLuDe(`negoce:${n.href?.split("/").pop()}`, n.nonLu) ? "font-extrabold" : "font-semibold"}`}>{n.negoce}</span>
                              {n.pdf ? <span className="shrink-0 rounded-md bg-(--voile-2) px-1.5 text-[12px] font-bold">PDF</span> : null}
                              {n.etat === "commande" ? <span className="shrink-0 rounded-md bg-accent px-1.5 text-[12px] font-bold text-on-accent">Commandé</span> : null}
                            </span>
                            <span className={`text-[14px] break-words ${n.etat === "attente" ? "text-muted italic" : "text-muted"}`}>{n.etat === "attente" ? "En attente" : coupeAuMot(sansGras(n.extrait), 90)}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-2">
                            {n.etat !== "attente" ? <span className="text-[13px] text-muted tabular-nums">{dateDuFil(n.le, maintenant)}</span> : null}
                            {nonLuDe(`negoce:${n.href?.split("/").pop()}`, n.nonLu) ? <Point /> : null}
                          </span>
                        </>
                      );
                      const o = n.href ? ouvertDe(n.href) : null;
                      return (
                        <li key={n.recipientId} className="border-b border-line last:border-b-0">
                          {n.href ? (
                            <Link
                              href={n.href}
                              onClick={o ? ouvrir(o) : undefined}
                              aria-current={o && actif?.sorte === o.sorte && actif.id === o.id ? "true" : undefined}
                              aria-label={`${n.negoce}${n.etat === "commande" ? ", commandé" : ""}${n.nonLu ? ", non lu" : ""}`}
                              className="pressable flex items-start gap-3 px-4 py-3 aria-[current]:bg-(--voile-2)"
                            >
                              {contenu}
                            </Link>
                          ) : (
                            <div className="flex items-start gap-3 px-4 py-3 opacity-80">{contenu}</div>
                          )}
                        </li>
                      );
                    })}
                    <li className="flex flex-wrap gap-2 px-4 py-3">
                      <Link href={`/chantiers/${c.projectId}`} className="pressable inline-flex min-h-11 items-center rounded-full border border-ink/35 px-4 text-[15px] font-extrabold">
                        Voir la demande
                      </Link>
                    </li>
                  </ul>
                ) : null}
              </li>
            );
          }
          const i = e.autre;
          const o = ouvertDe(i.href);
          // B (Greg, 11 décembre 2026) : un e-mail non relié est un message normal, avec la pastille « ? » ; il se lit sans rien classer.
          const emailNonRelie = i.sorte === "negoce";
          const aClasserIci = emailNonRelie && !!i.aClasser;
          const titre = emailNonRelie ? i.titre : i.sorte === "site" ? i.titre : i.sujet ? i.sujet : i.titre;
          return (
            <li key={e.cle} data-fil-non-lu={nl ? "" : undefined}>
              <Fil cle={i.cle} libelle={titre} nonLu={nl} indesirable={emailNonRelie} className={CARTE}>
                <Link
                  href={i.href}
                  onClick={o ? ouvrir(o) : undefined}
                  aria-current={o && actif?.sorte === o.sorte && actif.id === o.id ? "true" : undefined}
                  aria-label={`${i.sorte === "mission" ? "Mission" : i.sorte === "mobiiz" ? "Mobiiz" : i.sorte === "site" ? "Client" : aClasserIci ? "E-mail à relier à une demande" : "E-mail"}, ${i.titre}${nl ? ", non lu" : ""}${i.repondu ? ", répondu" : ""}`}
                  className="pressable relative flex items-center gap-2.5 py-3.5 pr-1 pl-1.5 aria-[current]:bg-(--voile-2)"
                >
                  <BarreNonLu nonLu={nl} />
                  <FlecheRepondu repondu={i.repondu} />
                  <AvecPastille nonLu={nl}>
                    <Pastille sorte={aClasserIci ? "aclasser" : emailNonRelie ? "message" : i.sorte} />
                  </AvecPastille>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className={`min-w-0 flex-1 truncate text-[16px] ${poids}`}>{titre}</span>
                      <span className={`shrink-0 text-[13px] tabular-nums ${nl ? "font-extrabold text-ink" : "text-muted"}`}>{dateDuFil(i.le, maintenant)}</span>
                    </span>
                    {i.sorte === "site" ? <EtiquetteClient /> : null}
                    <span className={`line-clamp-2 text-[14px] break-words ${nl ? "font-semibold text-ink" : "text-muted"}`}>
                      {i.sorte === "mission" ? `${i.titre} · ` : emailNonRelie && i.sujet ? `${i.sujet} · ` : ""}
                      {coupeAuMot(sansGras(i.extrait), 90)}
                    </span>
                  </span>
                </Link>
              </Fil>
            </li>
          );
        })}
      </ul>
    </>
  );
}

type Ressource<T> = { data: T | null; error: ApiError | null; reload: () => void };

function Envoyes({ res, items, q, ouvrir, actif }: { res: Ressource<{ items: EnvoiVue[] }>; items: EnvoiVue[]; q: string; ouvrir: Ouvrir; actif: Ouvert }) {
  const { data, error, reload } = res;
  if (!data) return <EtatEcran erreur={error} onReessayer={reload} />;
  const maintenant = new Date();
  if (q.trim() && !items.length) return <RienNeCorrespond q={q} />;
  if (items.length === 0)
    return (
      <div className={`flex flex-col gap-1 p-5 ${CARTE}`}>
        <p className="text-[17px] font-extrabold">Rien d&apos;envoyé pour le moment</p>
        <p className="text-[15px] text-muted">Tes demandes de prix, tes bons de commande et tes réponses aux négoces apparaîtront ici.</p>
      </div>
    );
  return (
    <ul aria-label="Messages envoyés" className="flex flex-col gap-3">
      {items.map((m) => (
        <li key={m.id}>
          <Fil cle={`envoye:${m.id}`} libelle={`${m.libelle} à ${nomSeul(m.destinataire)}`} nonLu={false} lisible={false} className={CARTE}>
            <Link href={`/messages/envoye/${m.id}`} onClick={ouvrir({ sorte: "envoye", id: m.id })} aria-current={actif?.sorte === "envoye" && actif.id === m.id ? "true" : undefined} className="pressable flex items-start gap-3 p-4 pr-1 aria-[current]:bg-(--voile-2)">
              <Pastille sorte="envoye" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[14px] font-bold text-muted">{m.libelle}</span>
                <span className="min-w-0 truncate text-[16px] font-extrabold">À {nomSeul(m.destinataire)}</span>
                <span className="text-[14px] break-words text-muted">{m.chantier ? titreCourt(m.chantier, 60) : coupeAuMot(m.objet, 70)}</span>
              </span>
              <span className="shrink-0 text-[13px] text-muted">{dateDuFil(m.le, maintenant)}</span>
            </Link>
          </Fil>
        </li>
      ))}
    </ul>
  );
}

const nomSeul = (d: string) => /^\s*"?([^"<]+?)"?\s*</.exec(d)?.[1]?.trim() || d;

function Indesirables({ res, items, q, ouvrir, actif, sansIntro = false, bloques = false }: { res: Ressource<{ items: IndesirableVue[] }>; items: IndesirableVue[]; q: string; ouvrir: Ouvrir; actif: Ouvert; sansIntro?: boolean; bloques?: boolean }) {
  const { data, error, reload } = res;
  if (!data) return <EtatEcran erreur={error} onReessayer={reload} />;
  const maintenant = new Date();
  return (
    <>
      {sansIntro ? null : bloques ? (
        <p className="text-[15px] text-muted">Les e-mails que Mobiiz juge dangereux. Ne les ouvre que si tu connais l&apos;expéditeur. Effacés au bout de 30 jours.</p>
      ) : (
        <p className="text-[15px] text-muted">Les messages que tu as signalés comme indésirables. Rien n&apos;est supprimé.</p>
      )}
      {items.length === 0 && !q.trim() ? (
        <div className={`flex flex-col gap-1 p-5 ${CARTE}`}>
          <p className="text-[17px] font-extrabold">{bloques ? "Aucun e-mail bloqué" : "Aucun indésirable"}</p>
        </div>
      ) : items.length === 0 ? (
        <RienNeCorrespond q={q} />
      ) : (
        <ul aria-label="Messages indésirables" className="flex flex-col gap-3">
          {items.map((m) => (
            <li key={m.id}>
              <Fil cle={`negoce:${m.id}`} libelle={m.expediteur} nonLu={false} lisible={false} className={CARTE}>
                <Link href={`/messages/negoce/${m.id}`} onClick={ouvrir({ sorte: "negoce", id: m.id })} aria-current={actif?.sorte === "negoce" && actif.id === m.id ? "true" : undefined} className="pressable flex items-start gap-3 p-4 pr-1 aria-[current]:bg-(--voile-2)">
                  <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-(--voile-2)">
                    <Mail size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="min-w-0 truncate text-[16px] font-extrabold">{m.expediteur}</span>
                    <span className="text-[14px] break-words text-muted">{coupeAuMot(sansGras(m.objet || m.extrait), 70)}</span>
                    <span className="text-[13px] font-bold text-warn">{m.raison}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-muted">{dateDuFil(m.le, maintenant)}</span>
                </Link>
              </Fil>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Un message envoyé au nom de l'artisan, en lecture seule. */
export function MessageEnvoye({ id, panneau = false }: { id: string; panneau?: boolean }) {
  const fetcher = useCallback((signal: AbortSignal) => api<EnvoiVue & { texte: string; repondA: string | null; fichiers?: { id: string; nom: string }[] }>(`/v1/messagerie/envoyes/${id}`, { signal }), [id]);
  const { data: m, error, reload } = useResource(fetcher);
  if (!m) return <EtatEcran erreur={error} onReessayer={reload} retour={panneau ? undefined : { href: "/messages", libelle: "Revenir aux messages" }} />;
  const quand = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(new Date(m.le));
  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-[14px] font-bold text-muted">{m.libelle} · envoyé le {quand}</p>
        <h1 className="font-display text-[24px] leading-[1.15] font-extrabold break-words">À {nomSeul(m.destinataire)}</h1>
        <p className="text-[15px] break-words text-muted">{sansPrefixeMobiiz(m.objet).trim()}</p>
      </header>
      <section aria-label="Texte envoyé" className={`p-4 ${CARTE}`}>
        <CorpsEmail texte={m.texte} />
      </section>
      {m.pieces.length ? (
        <ul aria-label="Pièces jointes envoyées" className="flex flex-col gap-2">
          {m.pieces.map((p) => {
            // Le bon de commande est gardé tel qu'il est parti au négoce (1er janvier 2027) : un toucher le rouvre. Les
            // autres pièces (la demande de prix, qui se relit dans l'aperçu du chantier) ne disent que leur nom.
            const garde = (m.fichiers ?? []).find((f) => f.nom === p);
            return (
              <li key={p} className={CARTE}>
                {garde ? (
                  <button
                    type="button"
                    aria-label={`Ouvrir ${p}`}
                    onClick={() => openFile({ url: `/v1/messagerie/envoyes/${encodeURIComponent(m.id)}/fichiers/${encodeURIComponent(garde.id)}`, title: p, fileName: p })}
                    className="pressable flex min-h-12 w-full items-center gap-3 p-3 text-left"
                  >
                    <FileText size={20} aria-hidden="true" className="shrink-0" />
                    <span className="min-w-0 flex-1 text-[15px] font-bold break-words">{p}</span>
                    <span className="shrink-0 text-[14px] font-extrabold underline underline-offset-4">Ouvrir</span>
                  </button>
                ) : (
                  <span className="flex items-center gap-3 p-3">
                    <FileText size={20} aria-hidden="true" className="shrink-0" />
                    <span className="min-w-0 text-[15px] font-bold break-words">{p}</span>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {m.projectId ? (
        <Link href={`/chantiers/${m.projectId}`} className="pressable inline-flex min-h-12 items-center justify-center rounded-full border border-ink/35 px-5 text-[15px] font-extrabold">
          Voir la demande{m.chantier ? ` · ${titreCourt(m.chantier, 40)}` : ""}
        </Link>
      ) : null}
    </>
  );
}
