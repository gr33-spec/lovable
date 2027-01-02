"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Check, FileText, Phone, Upload } from "lucide-react";
import {
  Button,
  Card,
  ErrorNotice,
  Field,
  PageTitle,
  SectionTitle,
  Skeleton,
} from "@/components/ui";
import { api, ApiError, messageErreur } from "@/lib/api";
import { euros, jourFr, type PageChiffrage } from "@/lib/recentrage";
import { AbonnementZone } from "@/components/negoce/abonnement-zone";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/** L'unité en toutes lettres (Greg, 11 décembre 2026 : jamais « u ») : « 4 pièces », « 562 m », « 2 rouleaux ». */
const PIECE = /^(u|u\.|unite|unité|unités|unites|pce|pces|pc|pcs|p|piece|pièce|pieces|pièces)$/i;
const unite = (u: string, q = 2) => {
  const t = u.trim();
  if (t === "" || PIECE.test(t)) return q > 1 ? "pièces" : "pièce";
  if (t === "ml") return "m";
  if (t === "m2") return "m²";
  return t;
};
/** L'unité du prix à côté du champ : « € / pièce », « € / m », « € / rouleau ». */
const parUnite = (u: string) => {
  const t = unite(u, 1);
  if (/^(m|m²|m³|kg|l|t)$/i.test(t)) return `€ / ${t}`;
  const singulier = t.replace(/^(\S+?)(aux|x|s)\b/, (_m, r: string, fin: string) => (fin === "aux" ? `${r}au` : r));
  return `€ / ${singulier}`;
};
/** « 1 ardoise », « 1 pièce », « 1 rouleau » : l'unité au singulier, pour la question sur un prix unitaire. */
const uneUnite = (u: string) => parUnite(u).replace(/^€ \/ /, "");
const DEVIS_MAX = 10 * 1024 * 1024;
/** Une photo HEIC (iPhone) : par son type, sinon par son nom (certains navigateurs ne donnent aucun type). */
const estHeic = (f: File) => /^image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

/**
 * Une photo HEIC convertie en JPEG dans le navigateur (Safari sait la lire), sans rien installer : dessinée dans une toile de
 * 2 400 px de côté au plus (assez pour lire un devis), puis enregistrée en JPEG.
 */
async function heicEnJpeg(f: File): Promise<File> {
  const image = await createImageBitmap(f);
  const echelle = Math.min(1, 2400 / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  const ctx = toile.getContext("2d");
  if (!ctx) throw new Error("toile");
  ctx.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  const blob = await new Promise<Blob | null>((ok) => toile.toBlob(ok, "image/jpeg", 0.88));
  if (!blob) throw new Error("jpeg");
  return new File([blob], f.name.replace(/\.hei[cf]$/i, "") + ".jpg", { type: "image/jpeg" });
}

/** Un envoi de plus de 3 Mo part en morceaux (Vercel refuse toute requête de plus de 4,5 Mo). */
const MORCEAU = 3 * 1024 * 1024;
const idEnvoi = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
const lireNombre = (s: string) =>
  s.trim() === "" ? null : Number(s.replace(/\s/g, "").replace(",", "."));

/**
 * LE CHIFFRAGE EN LIGNE, SANS COMPTE (Greg, 25 octobre 2026) : le négoce reçoit un e-mail au nom de l'artisan avec un lien
 * sécurisé ; ici, un prix par ligne, la livraison, le délai et la validité (7 jours au moins). Une grille partielle passe.
 * Trois gestes (6 novembre 2026) : « Je vais répondre », « J'ai besoin d'une précision », « Je ne peux pas chiffrer ». Après la première réponse, l'invitation à créer son compte. Une commande reçue se
 * confirme ici. Vouvoiement ; jamais le prix d'un autre négoce.
 */
const centimes = (n: number) => Math.round(Number((n * 100).toPrecision(12))) / 100;
/** Un prix unitaire s'écrit avec ses décimales (1,275 €) : le négoce relit ce qu'il a saisi, pas un arrondi. */
const prixUnitaire = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} €`;

/** « 25 décembre 2026 à 14:02 », à l'heure de Paris. */
function quandFr(iso: string): string {
  const d = new Date(iso);
  const jour = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(d).replace(/^1 /, "1er ");
  const heure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" }).format(d);
  return `${jour} à ${heure}`;
}

export default function ChiffrerPage() {
  const { jeton } = useParams<{ jeton: string }>();
  const [page, setPage] = useState<PageChiffrage | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [prix, setPrix] = useState<Record<string, string>>({});
  const [livraison, setLivraison] = useState("");
  const [delai, setDelai] = useState("");
  const [validite, setValidite] = useState("30");
  // Greg, 7 novembre 2026 : le coût réellement livré, sans formulaire compliqué (tout facultatif).
  const [livraisons, setLivraisons] = useState<"unique" | "plusieurs">(
    "unique",
  );
  const [minimum, setMinimum] = useState("");
  const [dechargement, setDechargement] = useState("");
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Greg, 30 novembre 2026 : la case des conditions, obligatoire à chaque version majeure.
  const [conditions, setConditions] = useState(false);
  // « Avertir sans imposer » (1er janvier 2027) : les prix unitaires que le serveur demande de confirmer avant l'envoi.
  const [aConfirmer, setAConfirmer] = useState<{ cle: string; designation: string; quantite: number; unite: string; prixHt: number; totalHt: number }[] | null>(null);
  const [modifier, setModifier] = useState(false);
  // Greg, 11 décembre 2026 : le devis PDF d'abord ; la saisie ligne par ligne repliée (plan B), les options repliées.
  const [planB, setPlanB] = useState(false);
  const [options, setOptions] = useState(false);
  const [fichier, setFichier] = useState<File | null>(null);
  const [mot, setMot] = useState("");
  const [erreurDepot, setErreurDepot] = useState<string | null>(null);
  const [depot, setDepot] = useState(false);
  const [nouveauDevis, setNouveauDevis] = useState(false);
  const [survol, setSurvol] = useState(false);
  const [dejaParti, setDejaParti] = useState(false);
  const [avance, setAvance] = useState<string | null>(null);
  const enCours = useRef(false);
  const choix = useRef<HTMLInputElement>(null);
  // Deux liens discrets sous l'action principale (avant : trois boutons « Votre réponse », dont « Je vais répondre »).
  const [geste, setGeste] = useState<"precision" | "refus" | null>(null);
  const [texte, setTexte] = useState("");
  const chemin = `/v1/public/chiffrer/${encodeURIComponent(jeton)}`;

  function charger() {
    api<PageChiffrage>(chemin)
      .then((p) => {
        setPage(p);
        if (p.reponse) {
          setPrix(
            Object.fromEntries(
              Object.entries(p.reponse.prix).map(([k, v]) => [
                k,
                String(v).replace(".", ","),
              ]),
            ),
          );
          setLivraison(String(p.reponse.livraisonHt).replace(".", ","));
          setDelai(
            p.reponse.delaiJours == null ? "" : String(p.reponse.delaiJours),
          );
          setValidite(String(p.reponse.validiteJours ?? 30));
          setLivraisons(
            p.reponse.livraisons === "plusieurs" ? "plusieurs" : "unique",
          );
          setMinimum(
            p.reponse.minimumCommandeHt == null
              ? ""
              : String(p.reponse.minimumCommandeHt).replace(".", ","),
          );
          setDechargement(p.reponse.dechargement ?? "");
        }
      })
      .catch((e) =>
        setError(
          e instanceof ApiError ? e : new ApiError("internal_error", 500),
        ),
      );
  }
  useEffect(charger, [chemin]);
  // REJEU DU 25 DÉCEMBRE 2026 : après un envoi (devis, prix, refus, question), la confirmation pouvait rester au-dessus
  // de l'écran (iPhone, 1366 × 768, demi-fenêtre, zoom 150 %). Son titre est amené à l'écran et reçoit le focus (les
  // lecteurs d'écran le lisent) ; sans glissement sous « réduire les animations ».
  const annonce = useRef<"devis" | "prix" | "refus" | "precision" | null>(null);
  useEffect(() => {
    const quoi = annonce.current;
    if (!quoi || !page) return;
    annonce.current = null;
    const titre = document.querySelector<HTMLElement>(`[data-confirmation="${quoi}"]`);
    if (!titre) return;
    titre.focus({ preventScroll: true });
    titre.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [page]);
  // Échap sur « précision » ou « refus » : le focus revient au bouton qui avait ouvert le panneau.
  const boutonPrecision = useRef<HTMLButtonElement>(null);
  const boutonRefus = useRef<HTMLButtonElement>(null);
  // Recette du 25 décembre 2026 : un fichier lâché à côté de la zone ne remplace plus jamais la page par le PDF ; lâché
  // n'importe où sur la page, il est pris comme le devis quand la zone de dépôt est affichée.
  const deposerIci = useRef<(f: File | null) => void>(() => undefined);
  useEffect(() => {
    deposerIci.current = (f) => void choisir(f);
  });
  useEffect(() => {
    const avecFichier = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const survole = (e: DragEvent) => {
      if (avecFichier(e)) e.preventDefault();
    };
    const lache = (e: DragEvent) => {
      if (!avecFichier(e)) return;
      e.preventDefault();
      setSurvol(false);
      if (choix.current) deposerIci.current(e.dataTransfer?.files?.[0] ?? null);
    };
    window.addEventListener("dragover", survole);
    window.addEventListener("drop", lache);
    return () => {
      window.removeEventListener("dragover", survole);
      window.removeEventListener("drop", lache);
    };
  }, []);

  async function envoyer(event: React.FormEvent<HTMLFormElement> | null, confirme = false) {
    event?.preventDefault();
    if (!page) return;
    const v = lireNombre(validite) ?? 0;
    if (v < page.validiteMin)
      return setErreur(`Validité de ${page.validiteMin} jours au moins.`);
    // Recette du 13 novembre 2026 (G11) : « abc » ou « -5 » ne partent pas, et se disent en clair, ligne nommée.
    const faux = page.lignes.find((l) => {
      const n = lireNombre(prix[l.cle] ?? "");
      return n != null && !(Number.isFinite(n) && n > 0);
    });
    if (faux)
      return setErreur(`Le prix de « ${faux.designation} » doit être un nombre plus grand que 0. Laissez la case vide si vous ne fournissez pas cet article.`);
    // La livraison se dit toujours : vide, elle était comptée « offerte » sans que le négoce l'ait écrit.
    if (lireNombre(livraison) == null) return setErreur("Indiquez le prix de la livraison (0 si elle est offerte).");
    // Un délai « 2,5 » donnait un message technique : il se donne en jours entiers.
    const d = lireNombre(delai);
    if (d != null && !Number.isInteger(d)) return setErreur("Le délai se donne en jours entiers (par exemple 3).");
    for (const [nom, saisi] of [["La livraison", livraison], ["Le délai", delai], ["Le minimum de commande", minimum]] as const) {
      const n = lireNombre(saisi);
      if (n != null && !(Number.isFinite(n) && n >= 0))
        return setErreur(`${nom} doit être un nombre, 0 ou plus.`);
    }
    if (!Number.isFinite(v)) return setErreur(`Validité de ${page.validiteMin} jours au moins.`);
    const corps = Object.fromEntries(
      Object.entries(prix)
        .map(([k, s]) => [k, lireNombre(s)])
        .filter(([, n]) => n != null && Number.isFinite(n)),
    );
    if (Object.keys(corps).length === 0)
      return setErreur("Indiquez au moins un prix.");
    if (page.conditions?.aAccepter && !conditions)
      return setErreur("Cochez « J'accepte les conditions » pour envoyer votre offre.");
    setPending(true);
    setErreur(null);
    try {
      const reponse = await api<{ fait: boolean; aConfirmer?: { cle: string; designation: string; quantite: number; unite: string; prixHt: number; totalHt: number }[] }>(chemin, {
        method: "POST",
        body: {
          ...(confirme ? { prixConfirmes: true } : {}),
          prix: corps,
          livraisonHt: lireNombre(livraison) ?? 0,
          delaiJours: lireNombre(delai),
          validiteJours: v,
          livraisons,
          minimumCommandeHt: lireNombre(minimum),
          dechargement: dechargement.trim() || null,
          ...(page.conditions?.aAccepter ? { conditionsAcceptees: conditions } : {}),
        },
      });
      // Un prix unitaire hors d'échelle : rien n'est parti, le négoce confirme ou corrige (jamais un refus).
      if (!reponse.fait && reponse.aConfirmer?.length) return setAConfirmer(reponse.aConfirmer);
      setAConfirmer(null);
      setModifier(false);
      annonce.current = "prix";
      charger();
    } catch (e) {
      setAConfirmer(null);
      setErreur(
        messageErreur(e, {
          validite_trop_courte: `Validité de ${page.validiteMin} jours au moins.`,
          aucun_prix: "Indiquez au moins un prix.",
          conditions_a_accepter: "Cochez « J'accepte les conditions » pour envoyer votre offre.",
        }, { vous: true }),
      );
    } finally {
      setPending(false);
    }
  }

  async function choisir(choisi: File | null) {
    setErreurDepot(null);
    if (!choisi) return;
    let f = choisi;
    // PHOTO D'IPHONE EN HEIC (Greg, 12 décembre 2026) : prise à l'appareil, Safari la convertit déjà en JPEG (le champ
    // n'accepte que PDF, JPEG et PNG) ; une photo HEIC choisie dans « Fichiers » arrive telle quelle : on la convertit ici.
    if (estHeic(f)) {
      setAvance("Préparation de la photo…");
      const jpeg = await heicEnJpeg(f).catch(() => null);
      setAvance(null);
      if (!jpeg) {
        setFichier(null);
        return setErreurDepot("Cette photo (format HEIC) n'a pas pu être lue. Prenez la photo directement depuis ce bouton, ou envoyez une capture d'écran du devis.");
      }
      f = jpeg;
    }
    if (f.size === 0) {
      setFichier(null);
      return setErreurDepot("Ce fichier est vide. Choisissez-en un autre.");
    }
    if (f.size > DEVIS_MAX) {
      setFichier(null);
      return setErreurDepot("Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger, ou répondez à l'e-mail avec le devis en pièce jointe.");
    }
    setFichier(f);
  }

  /** « Envoyer mon devis » : un seul envoi, même au double clic (bouton bloqué ici, verrou côté serveur). */
  /**
   * « Envoyer mon devis » : un seul envoi, même au double clic (bouton bloqué ici, verrou côté serveur).
   * CAUSE DU 12 DÉCEMBRE 2026 (iPhone de Greg) : Vercel refuse toute requête de plus de 4,5 Mo avant l'API ; au-delà de
   * 3 Mo, le fichier part donc en morceaux de 3 Mo, recollés par le serveur.
   */
  async function deposer() {
    if (enCours.current) return;
    if (!fichier) return setErreurDepot("Choisissez votre devis (PDF ou photo).");
    enCours.current = true;
    setDepot(true);
    setErreurDepot(null);
    setAvance(null);
    try {
      const corps = new FormData();
      if (mot.trim()) corps.append("mot", mot.trim());
      if (fichier.size <= MORCEAU) {
        corps.append("devis", fichier, fichier.name);
      } else {
        const envoi = idEnvoi();
        const morceaux = Math.ceil(fichier.size / MORCEAU);
        for (let rang = 0; rang < morceaux; rang++) {
          setAvance(`Envoi… ${Math.round((rang / morceaux) * 100)} %`);
          const m = new FormData();
          m.append("envoi", envoi);
          m.append("rang", String(rang));
          m.append("morceau", fichier.slice(rang * MORCEAU, (rang + 1) * MORCEAU), "morceau");
          await api(`${chemin}/devis/morceau`, { method: "POST", body: m });
        }
        corps.append("envoi", envoi);
        corps.append("morceaux", String(morceaux));
        corps.append("nom", fichier.name);
      }
      setAvance("Envoi… 100 %");
      const fait = await api<{ deja?: boolean }>(`${chemin}/devis`, { method: "POST", body: corps });
      // Recette du 25 décembre 2026 : la page dit vrai. Le même fichier renvoyé dans la minute n'est pas reparti.
      setDejaParti(!!fait?.deja);
      setFichier(null);
      setMot("");
      setNouveauDevis(false);
      annonce.current = "devis";
      charger();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError("internal_error", 500);
      setErreurDepot(
        err.status === 413
          ? "Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger, ou répondez à l'e-mail avec le devis en pièce jointe."
          : err.status === 0
            ? "Pas de connexion internet : réessayez dès que le réseau revient. Votre fichier reste choisi."
            : err.status >= 500 || err.code === "internal_error"
              ? "Un problème est survenu de notre côté. Vos données sont conservées, réessayez dans un instant."
              : messageErreur(
                  err,
                  {
                    deja_commande: "La commande est déjà passée.",
                    fichier_refuse: "Format non accepté : envoyez un PDF ou une photo (JPEG ou PNG).",
                    fichier_trop_lourd: "Fichier trop lourd : 10 Mo maximum. Envoyez un PDF plus léger, ou répondez à l'e-mail avec le devis en pièce jointe.",
                    fichier_requis: "Choisissez votre devis (PDF ou photo).",
                    envoi_incomplet: "L'envoi a été interrompu. Réessayez dans un instant.",
                  },
                  { vous: true },
                ),
      );
      // Greg, 12 décembre 2026 : un négoce qui échoue ne réessaiera pas ; une panne (pas un refus expliqué) est signalée à
      // l'admin, sans le lien de la demande (seulement sa fin, pour la retrouver).
      if (err.status === 0 || err.status === 413 || err.status >= 500)
        void api("/v1/public/signalements", {
          method: "POST",
          body: {
            origine: "negoce",
            page: `/chiffrer/…${jeton.slice(-6)}`,
            message: `Dépôt de devis échoué chez ${page?.negoce ?? "un négoce"} (demande de ${page?.artisan ?? "?"}) : ${err.status === 413 ? "fichier refusé avant l'API (413)" : err.status === 0 ? "pas de réseau" : `erreur ${err.status}`}. Fichier « ${fichier.name.slice(0, 80)} », ${(fichier.size / 1048576).toFixed(1)} Mo, type ${fichier.type || "inconnu"}.`,
            contexte: navigator.userAgent.slice(0, 300),
          },
        }).catch(() => undefined);
    } finally {
      enCours.current = false;
      setDepot(false);
      setAvance(null);
    }
  }

  async function action(
    quoi: "refuser" | "reprendre" | "confirmer" | "precision",
    corps?: Record<string, string | null>,
  ) {
    setPending(true);
    setErreur(null);
    try {
      await api(`${chemin}/${quoi}`, {
        method: "POST",
        ...(corps ? { body: corps } : {}),
      });
      setGeste(null);
      setTexte("");
      annonce.current = quoi === "refuser" ? "refus" : quoi === "precision" ? "precision" : null;
      charger();
    } catch (e) {
      setErreur(messageErreur(e, {}, { vous: true }));
    } finally {
      setPending(false);
    }
  }

  if (error) return <ErrorNotice error={error} vous />;
  if (!page)
    return <Skeleton card="h-72" lines={4} label="Chargement de la demande…" />;

  const fini = (s: string) => {
    const n = lireNombre(s);
    return n != null && Number.isFinite(n) && n > 0 ? n : 0;
  };
  /** Le total HT d'une ligne pendant la saisie (null tant qu'aucun prix valable n'y est tapé). */
  const totalLigne = (l: { cle: string; quantite: number }) => (fini(prix[l.cle] ?? "") > 0 && l.quantite > 0 ? centimes(fini(prix[l.cle] ?? "") * l.quantite) : null);
  // Recette n° 2 du 14 novembre 2026 : la somme des lignes arrondies au centime, comme chez l'artisan et sur le bon.
  const total =
    centimes(page.lignes.reduce((s, l) => s + centimes(fini(prix[l.cle] ?? "") * l.quantite), 0)) +
    fini(livraison);
  // Recette du 13 novembre 2026 (G12) : après l'envoi, le négoce relit ce qu'il a envoyé (total, livraison, délai).
  const envoye = page.reponse
    ? {
        articles: centimes(page.lignes.reduce((s, l) => s + centimes((page.reponse!.prix[l.cle] ?? 0) * l.quantite), 0)),
        chiffres: page.lignes.filter((l) => page.reponse!.prix[l.cle] != null).length,
      }
    : null;
  // Recette du 25 décembre 2026 : la commande est partie chez un autre négoce : la demande est close pour celui-ci.
  const ouverte = !page.close && !page.commande && !page.attribuee;
  // Le plan B : déplié par le négoce, ou pour modifier une offre déjà saisie.
  const formulaire =
    ((planB && (page.etat === "a_chiffrer" || page.etat === "refuse")) || modifier) &&
    ouverte;
  const devisParti = !!page.devis && !nouveauDevis;
  const telephone = page.demande?.telephone ?? null;
  const date = page.demande?.date ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(new Date(page.demande.date)).replace(/^1 /, "1er ") : null;

  return (
    <div data-page-negoce className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <PageTitle>
          {page.but === "commander"
            ? "Demande de prix avant commande"
            : "Demande de prix"}
        </PageTitle>
        <p className="text-[16px] leading-relaxed text-muted">
          {page.artisan} vous demande un prix. Aucun compte nécessaire.
        </p>
      </div>

      {/* LE CHANTIER EN BREF (Greg, 11 décembre 2026) : la ville, la description courte, la date, le téléphone, le PDF
          de la demande, et la liste des articles en dessous. */}
      <section aria-label="Le chantier">
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-1">
            {page.ville ? (
              <p className="text-[17px] font-extrabold">Livraison à {page.ville}</p>
            ) : null}
            {(page.demande?.description ?? []).map((t) => (
              <p key={t} className="text-[15px] leading-snug">{t}</p>
            ))}
            <p className="text-[14px] text-muted">
              {date ? `Demande du ${date}` : null}
              {page.dateBesoin ? `${date ? " · " : ""}pour le ${jourFr(page.dateBesoin)}` : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {page.demande?.pdf ? (
              <a
                href={`/v1/public/chiffrer/${encodeURIComponent(jeton)}/demande.pdf`}
                target="_blank"
                rel="noopener"
                className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[15px] font-bold"
              >
                <FileText size={18} aria-hidden />
                Voir la demande (PDF)
              </a>
            ) : null}
            {telephone ? (
              <a
                href={`tel:${telephone.replace(/[^\d+]/g, "")}`}
                aria-label={`Appeler ${page.artisan} : ${telephone}`}
                className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[15px] font-bold"
              >
                <Phone size={18} aria-hidden />
                {telephone}
              </a>
            ) : null}
          </div>
          <ul aria-label="Les articles demandés" className="flex flex-col divide-y divide-line border-t border-line">
            {page.lignes.map((l) => (
              <li key={l.cle} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
                <span className="min-w-0">{l.designation}</span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {l.quantite.toLocaleString("fr-FR")} {unite(l.unite, l.quantite)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      {page.commande ? (
        <Card className="flex flex-col gap-3 p-4" aria-label="Commande">
          <SectionTitle>
            Commande reçue le {jourFr(page.commande.le)}
          </SectionTitle>
          <p className="text-[15px] text-muted">
            {page.artisan} a retenu votre offre. Le bon de commande est dans
            votre e-mail.
          </p>
          {page.commande.suivi === "recue" ? (
            <Button onClick={() => void action("confirmer")} pending={pending}>
              Confirmer la commande
            </Button>
          ) : (
            <p className="text-[15px] font-semibold text-ok">
              {page.commande.suivi === "livree"
                ? "Livrée."
                : "Confirmée. Merci."}
            </p>
          )}
        </Card>
      ) : null}

      {page.attribuee && !page.commande ? (
        <p role="status" className="rounded-xl bg-ground p-4 text-[15px]">
          {/* Rejeu du 25 décembre 2026 : « Merci pour votre réponse » seulement à un négoce qui a répondu. */}
          Cette demande est close.{page.devis || page.reponse || page.precision || page.etat !== "a_chiffrer" ? " Merci pour votre réponse." : ""}
        </p>
      ) : null}

      {page.close && !page.attribuee && !page.commande && page.etat === "a_chiffrer" && !page.devis ? (
        <p className="rounded-xl bg-ground p-4 text-[15px]">
          Cette demande est close : la date de besoin est passée.
        </p>
      ) : null}

      {/* APRÈS LE DÉPÔT : « Devis envoyé », sobre. */}
      {devisParti ? (
        <section aria-label="Devis envoyé">
          <Card className="flex flex-col items-center gap-2 p-6 text-center">
            <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-accent text-on-accent">
              <Check size={28} strokeWidth={2.6} aria-hidden />
            </span>
            <h2 data-confirmation="devis" tabIndex={-1} className="text-[22px] font-extrabold leading-tight outline-none">Devis envoyé à {page.artisan}</h2>
            <p className="text-[16px] text-muted">{page.artisan} vous recontacte directement.</p>
            {page.devis ? (
              <p className="max-w-full break-words text-[14px] text-muted" data-testid="devis-envoye-detail">
                {page.devis.nom ? `${page.devis.nom} · ` : ""}
                {page.devis.depose ? "envoyé" : "reçu"} le {quandFr(page.devis.le)}
              </p>
            ) : null}
            {dejaParti ? (
              <p role="status" className="text-[14px] text-muted">Ce fichier était déjà envoyé : il n&apos;est pas reparti une seconde fois.</p>
            ) : null}
            {ouverte ? (
              <button
                type="button"
                onClick={() => setNouveauDevis(true)}
                className="mt-2 min-h-11 text-[15px] font-semibold underline underline-offset-4"
              >
                Envoyer une version corrigée
              </button>
            ) : null}
          </Card>
        </section>
      ) : null}

      {/* Greg, 13 décembre 2026 : après le devis, « Recevoir les prochaines demandes… » en un geste. Recette du
          25 décembre 2026 : SOUS « Devis envoyé », qui reste en haut de l'écran sur un petit téléphone (avant : au-dessus). */}
      {page.abonnement ? <AbonnementZone jeton={jeton} proposition={page.abonnement} /> : null}

      {page.precision ? (
        <section aria-label="Votre question">
          <Card className="flex flex-col gap-1.5 p-4">
            <p data-confirmation="precision" tabIndex={-1} className="text-[14px] font-semibold text-muted outline-none">
              Votre question
            </p>
            <p className="text-[15px]">« {page.precision.question} »</p>
            {page.precision.reponse ? (
              <p className="text-[15px] font-semibold">
                Réponse de {page.artisan} : « {page.precision.reponse} »
              </p>
            ) : (
              <p className="text-[14px] text-muted">
                {page.artisan} a reçu votre question ; sa réponse
                s&apos;affichera ici et vous arrivera par e-mail.
              </p>
            )}
          </Card>
        </section>
      ) : null}

      {page.etat === "refuse" && !devisParti ? (
        <div data-confirmation="refus" tabIndex={-1} className="flex flex-col gap-2 rounded-xl bg-ground p-4 text-[15px] outline-none">
          <p>
            Vous avez indiqué ne pas chiffrer cette demande
            {page.refusMotif ? ` (« ${page.refusMotif} »)` : ""}.{ouverte ? " Vous pouvez changer d'avis tant qu'elle n'est pas close, ou envoyer votre devis ci-dessous." : ""}
          </p>
          {ouverte ? (
            <Button variant="secondary" className="self-start" disabled={pending} onClick={() => void action("reprendre")}>
              Revenir sur mon refus
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* L'ACTION PRINCIPALE : déposer son devis PDF (ou une photo). */}
      {ouverte && !devisParti && !page.reponse ? (
        <section aria-label="Votre devis" className="flex flex-col gap-3">
          <Card className="flex flex-col gap-4 p-4 sm:p-6">
            <h2 id="titre-devis" className="text-[20px] font-extrabold leading-tight">
              Envoyez votre devis
            </h2>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setSurvol(true);
              }}
              onDragLeave={() => setSurvol(false)}
              className={`flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-5 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${survol ? "border-accent bg-accent/10" : "border-line bg-ground"}`}
            >
              <input
                ref={choix}
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                className="sr-only"
                onChange={(e) => {
                  void choisir(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              {fichier ? (
                <>
                  <FileText size={28} aria-hidden />
                  <span className="max-w-full truncate text-[16px] font-bold">{fichier.name}</span>
                  <span className="text-[14px] text-muted underline underline-offset-4">Changer de fichier</span>
                </>
              ) : (
                <>
                  <Upload size={28} aria-hidden />
                  <span className="text-[17px] font-extrabold">Déposer mon devis PDF</span>
                  <span className="text-[14px] text-muted">
                    <span className="souris-seulement">Glissez le fichier ici, ou cliquez pour le choisir. </span>
                    PDF ou photo, 10 Mo au plus.
                  </span>
                </>
              )}
            </label>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="mot" className="text-[14px] font-semibold">
                Un mot pour l&apos;artisan (facultatif)
              </label>
              <textarea {...TEXTE_LIBRE}
                id="mot"
                value={mot}
                onChange={(e) => setMot(e.target.value)}
                maxLength={1000}
                rows={2}
                placeholder="Ex. : disponible sous 5 jours, livraison offerte."
                className="rounded-xl border border-line bg-surface p-3 text-[16px] outline-none focus-visible:border-accent"
              />
            </div>
            {erreurDepot ? (
              <p role="alert" className="text-[15px] font-semibold text-danger">
                {erreurDepot}
              </p>
            ) : null}
            <Button onClick={() => void deposer()} pending={depot} disabled={depot} className="w-full">
              Envoyer mon devis
            </Button>
            {nouveauDevis ? (
              <button
                type="button"
                disabled={depot}
                onClick={() => {
                  // « Envoyer une version corrigée » se quitte : le devis déjà envoyé reste tel quel.
                  setNouveauDevis(false);
                  setFichier(null);
                  setErreurDepot(null);
                }}
                className="min-h-11 self-center text-[15px] font-semibold underline underline-offset-4"
              >
                Annuler
              </button>
            ) : null}
            {avance ? (
              <p role="status" className="text-center text-[14px] text-muted tabular-nums">{avance}</p>
            ) : null}
            <p className="text-center text-[13px] text-muted">
              En déposant votre devis, vous acceptez les{" "}
              <a href="/conditions-negoce" target="_blank" rel="noopener" className="underline underline-offset-4">
                conditions
              </a>
              .
            </p>
            <p className="text-center text-[14px] text-muted">
              Ou répondez simplement à l&apos;e-mail avec votre devis en pièce jointe.
            </p>
          </Card>

          {page.etat === "a_chiffrer" ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap justify-center gap-x-6 gap-y-1">
                <button
                  type="button"
                  ref={boutonPrecision}
                  aria-expanded={geste === "precision"}
                  onClick={() => (setGeste(geste === "precision" ? null : "precision"), setTexte(""), setErreur(null))}
                  disabled={pending}
                  className="min-h-11 text-[15px] font-semibold underline underline-offset-4"
                >
                  J&apos;ai besoin d&apos;une précision
                </button>
                <button
                  type="button"
                  ref={boutonRefus}
                  aria-expanded={geste === "refus"}
                  onClick={() => (setGeste(geste === "refus" ? null : "refus"), setTexte(""), setErreur(null))}
                  disabled={pending}
                  className="min-h-11 text-[15px] font-semibold text-muted underline underline-offset-4"
                >
                  Je ne peux pas chiffrer
                </button>
              </div>
              {geste ? (
                <Card className="p-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (geste === "precision") {
                        if (texte.trim().length < 3)
                          return setErreur("Écrivez votre question.");
                        void action("precision", { question: texte.trim() });
                      } else
                        void action("refuser", { motif: texte.trim() || null });
                    }}
                    onKeyDown={(e) => {
                      // Recette du 25 décembre 2026 : Échap referme le panneau.
                      if (e.key !== "Escape") return;
                      (geste === "precision" ? boutonPrecision : boutonRefus).current?.focus();
                      setGeste(null);
                      setTexte("");
                      setErreur(null);
                    }}
                    className="flex flex-col gap-2"
                  >
                    <label htmlFor="geste-texte" className="text-[14px] font-semibold">
                      {geste === "precision" ? "Votre question" : "Pourquoi ? (facultatif)"}
                    </label>
                    <textarea {...TEXTE_LIBRE}
                      id="geste-texte"
                      value={texte}
                      onChange={(e) => setTexte(e.target.value)}
                      maxLength={geste === "precision" ? 1000 : 300}
                      rows={3}
                      placeholder={
                        geste === "precision"
                          ? "Ex. : les liteaux, traités classe 2 ou classe 4 ?"
                          : "Ex. : article pas en stock, hors de notre secteur…"
                      }
                      className="rounded-xl border border-line bg-surface p-3 text-[16px] outline-none focus-visible:border-accent"
                    />
                    {erreur ? (
                      <p role="alert" className="text-[15px] font-semibold text-danger">
                        {erreur}
                      </p>
                    ) : null}
                    <Button type="submit" variant="secondary" pending={pending}>
                      {geste === "precision" ? "Envoyer ma question" : "Confirmer : je ne chiffre pas"}
                    </Button>
                  </form>
                </Card>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {page.reponse && !formulaire && !page.commande ? (
        <Card className="flex flex-col gap-2 p-4">
          <p data-confirmation="prix" tabIndex={-1} className="text-[15px] font-semibold text-ok outline-none">
            Votre offre est envoyée, valable jusqu&apos;au{" "}
            {jourFr(page.reponse.valideJusquau)}.
          </p>
          {envoye ? (
            <dl aria-label="Votre offre" className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[15px]">
              <dt className="text-muted">Articles chiffrés</dt>
              <dd className="text-right font-semibold">{envoye.chiffres} sur {page.lignes.length}</dd>
              <dt className="text-muted">Articles HT</dt>
              <dd className="text-right font-semibold">{euros(envoye.articles)}</dd>
              <dt className="text-muted">Livraison HT</dt>
              <dd className="text-right font-semibold">{euros(page.reponse.livraisonHt)}</dd>
              <dt className="font-bold">Total livré HT</dt>
              <dd className="text-right font-bold">{euros(envoye.articles + page.reponse.livraisonHt)}</dd>
              <dt className="text-muted">Délai</dt>
              <dd className="text-right font-semibold">{page.reponse.delaiJours != null ? `${page.reponse.delaiJours} jour${page.reponse.delaiJours > 1 ? "s" : ""}` : "Non précisé"}</dd>
            </dl>
          ) : null}
          {!page.close ? (
            <Button variant="secondary" onClick={() => setModifier(true)}>
              Modifier mon offre
            </Button>
          ) : null}
        </Card>
      ) : null}

      {/* LE PLAN B, replié : la saisie des prix ligne par ligne. */}
      {ouverte && !page.reponse && !devisParti && (page.etat === "a_chiffrer" || page.etat === "refuse") ? (
        <button
          type="button"
          aria-expanded={planB}
          onClick={() => setPlanB((v) => !v)}
          className="self-center min-h-11 text-[15px] font-semibold underline underline-offset-4"
        >
          Pas de devis PDF ? Saisir mes prix ici
        </button>
      ) : null}

      {formulaire ? (
        <form onSubmit={(e) => void envoyer(e)} className="flex flex-col gap-4" aria-label="Saisir mes prix">
        <section aria-label="Les articles" className="flex flex-col gap-2">
          <SectionTitle>Vos prix (unitaire HT)</SectionTitle>
          <Card className="divide-y divide-line">
            {page.lignes.map((l) => (
              <div
                key={l.cle}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px] font-semibold">
                    {l.designation}
                  </span>
                  <span className="text-[13px] text-muted">
                    {l.quantite.toLocaleString("fr-FR")} {unite(l.unite, l.quantite)}
                  </span>
                  {/* Recette n° 2 du 14 novembre 2026 (« 620 € la pièce part sans alerte ») : le total de la ligne se lit
                      pendant la saisie. Un prix tapé pour le lot au lieu de l'unité saute aux yeux, sans rien montrer
                      des autres négoces. */}
                  {formulaire && totalLigne(l) != null ? (
                    <span role="status" aria-label={`Total de ${l.designation}`} className="text-[13px] font-semibold tabular-nums">
                      {l.quantite.toLocaleString("fr-FR")} × {prixUnitaire(lireNombre(prix[l.cle] ?? "")!)} = {euros(totalLigne(l)!)} HT
                    </span>
                  ) : null}
                </span>
                {formulaire ? (
                  <label className="flex shrink-0 items-center gap-1">
                    <span className="sr-only">
                      Prix unitaire HT de {l.designation}
                    </span>
                    <input
                      inputMode="decimal"
                      data-prix={l.cle}
                      value={prix[l.cle] ?? ""}
                      onChange={(e) => (setAConfirmer(null), setPrix((p) => ({ ...p, [l.cle]: e.target.value })))}
                      placeholder="—"
                      className="min-h-11 w-24 rounded-xl border border-line bg-surface px-3 text-right text-[16px] outline-none focus-visible:border-accent"
                    />
                    <span className="w-[4.5rem] text-[13px] leading-tight text-muted">{parUnite(l.unite)}</span>
                  </label>
                ) : (
                  <span className="shrink-0 text-[15px] font-semibold">
                    {page.reponse?.prix[l.cle] != null
                      ? prixUnitaire(page.reponse.prix[l.cle]!)
                      : "Non chiffré"}
                  </span>
                )}
              </div>
            ))}
          </Card>
          {formulaire ? (
            <p className="text-[13px] text-muted">
              Laissez vide un article que vous ne fournissez pas.
            </p>
          ) : null}
        </section>

        {formulaire ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field
                id="livraison"
                label="Livraison HT (€)"
                hint="0 si elle est offerte."
                inputMode="decimal"
                value={livraison}
                onChange={(e) => setLivraison(e.target.value)}
              />
              <Field
                id="delai"
                label="Délai (jours)"
                inputMode="numeric"
                value={delai}
                onChange={(e) => setDelai(e.target.value)}
              />
              <Field
                id="validite"
                label={`Validité (jours, ${page.validiteMin} au moins)`}
                inputMode="numeric"
                value={validite}
                onChange={(e) => setValidite(e.target.value)}
              />
            </div>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1 text-[14px] font-semibold">
                Livraison
              </legend>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["unique", "En une fois"],
                    ["plusieurs", "En plusieurs fois"],
                  ] as const
                ).map(([v, label]) => (
                  <label
                    key={v}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[15px] ${livraisons === v ? "border-ink font-semibold" : "border-line"}`}
                  >
                    <input
                      type="radio"
                      name="livraisons"
                      value={v}
                      checked={livraisons === v}
                      onChange={() => setLivraisons(v)}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              type="button"
              aria-expanded={options}
              onClick={() => setOptions((o) => !o)}
              className="self-start text-[15px] font-semibold underline underline-offset-4"
            >
              Minimum de commande, déchargement
            </button>
            {options ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                id="minimum"
                label="Minimum de commande HT (€), s'il existe"
                inputMode="decimal"
                value={minimum}
                onChange={(e) => setMinimum(e.target.value)}
              />
              <Field
                id="dechargement"
                label="Contrainte de déchargement (facultatif)"
                placeholder="Ex. : grue, hayon, accès 3,5 t"
                value={dechargement}
                onChange={(e) => setDechargement(e.target.value)}
              />
            </div>
            ) : null}
            <p className="text-[14px] text-muted">
              {(() => {
                const n = page.lignes.filter(
                  (l) => lireNombre(prix[l.cle] ?? "") != null,
                ).length;
                return `${n} article${n > 1 ? "s" : ""} chiffré${n > 1 ? "s" : ""} sur ${page.lignes.length}`;
              })()}
            </p>
            <p className="text-[16px] font-extrabold">
              Total livré : {euros(total)} HT
            </p>
            {erreur ? (
              <p role="alert" className="text-[15px] font-semibold text-danger">
                {erreur}
              </p>
            ) : null}
            {page.conditions?.aAccepter ? (
              <label className="flex min-h-11 items-start gap-3 text-[15px]">
                <input type="checkbox" className="mt-1 size-5 shrink-0" checked={conditions} onChange={(e) => setConditions(e.target.checked)} required />
                <span>
                  J&apos;accepte les{" "}
                  <a href="/conditions-negoce" target="_blank" rel="noopener" className="font-bold underline underline-offset-4">
                    conditions
                  </a>{" "}
                  (version du {page.conditions.version.split("-").reverse().join("/")}).
                </span>
              </label>
            ) : null}
            {aConfirmer ? (
              <div role="alertdialog" aria-label="Prix à confirmer" data-prix-a-confirmer className="flex flex-col gap-3 rounded-xl border border-warn bg-ground p-4">
                {aConfirmer.map((l) => (
                  <p key={l.cle} className="text-[15px] font-semibold">
                    Ce prix unitaire paraît élevé : {prixUnitaire(l.prixHt)} HT pour 1 {uneUnite(l.unite)} de « {l.designation} », soit {euros(l.totalHt)} HT pour {l.quantite.toLocaleString("fr-FR")} {unite(l.unite, l.quantite)}. C&apos;est bien le prix pour 1 {uneUnite(l.unite)} ?
                  </p>
                ))}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button type="button" pending={pending} onClick={() => void envoyer(null, true)} className="w-full">
                    Oui, envoyer mon offre
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      const cle = aConfirmer[0]?.cle;
                      setAConfirmer(null);
                      document.querySelector<HTMLInputElement>(`[data-prix="${cle}"]`)?.focus();
                    }}
                  >
                    Corriger mon prix
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="submit" pending={pending} className="w-full">
                Envoyer mon offre
              </Button>
            )}
          </>
        ) : null}
      </form>
      ) : null}
      <p className="text-[13px] text-muted">
        Votre prix n&apos;est vu que par {page.artisan}. Aucun autre négoce ne
        le voit, et rien ne vous est facturé.
      </p>
    </div>
  );
}
