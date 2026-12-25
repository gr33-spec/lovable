"use client";

import { useDateSession } from "@/lib/date-session";
import { Check, Plus, Package, Search, Sparkles, Timer, X } from "lucide-react";
import { AjoutRapide, type ReferenceCatalogue } from "@/components/ag-v1-ajout-rapide";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CARTE, LigneZone } from "@/components/ag-v1-commun";
import { lignesMesBesoins, MesBesoinsEnCours } from "@/components/ag-v1-mes-besoins";
import { Button, PageTitle, Skeleton } from "@/components/ui";
import { CarteAction } from "@/components/ux-kit";
import { api, messageErreur, newActionKey } from "@/lib/api";
import { CommentCaMarche, useMaintenant } from "@/components/ag-suivi";
import { PHRASE_GROUPE_EN_BREF, reboursCloture } from "@baticlair/domain";
import { dansNJours, nomDArticle, photoArticle, SIGNATURE, titreCourt, zoneLisible, type AchatV1, type BesoinV1, type EtatV1 } from "@/lib/ag-v1";
import { useResource } from "@/lib/use-resource";
import { VignetteGroupe } from "@/components/vignette-groupe";
import { useFermerAuRetour } from "@/lib/fermer-au-retour";

/**
 * Le lien de « Rejoindre » d'un achat : le parcours direct prérempli avec SON produit exact. `achat` verrouille le produit
 * (Greg, 8 novembre 2026 : « je dois pouvoir ajouter des choses mais pas les modifier si c'étaient de vraies demandes
 * d'autres artisans ») : on ajoute sa quantité, on ne change jamais le produit des autres.
 */
export const lienAchat = (a: AchatV1) => `/achats-groupes?ajouter=1&type=${encodeURIComponent(a.type)}&${Object.entries(a.attributs).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}&reception=${a.reception}&achat=${encodeURIComponent(a.id)}`;

/** Au-delà de 15 articles au catalogue, une recherche (Greg, 5 décembre 2026) ; en dessous, la liste suffit. */
export const RECHERCHE_DES = 15;

/**
 * Mon besoin pour cette référence du catalogue (même produit, mêmes caractéristiques) DANS LE GROUPÉ ENCORE OUVERT, s'il
 * existe. RÈGLE CHANGÉE (recette du 25 décembre 2026) : avant, un besoin d'une session finie (négoces consultés, offre
 * reçue) disait encore « Déjà ajouté » et empêchait d'ajouter l'article au groupé suivant → seul un besoin de la session
 * ouverte compte ; l'ancien reste visible, avec son état, dans « Mes besoins en cours ».
 */
export function monBesoinPour(r: { type: string; attributs: Record<string, string> }, besoins: readonly BesoinV1[]): BesoinV1 | null {
  const ouvert = (b: BesoinV1) => b.etat !== "retire" && (!b.session || b.session.statut === "ouverte");
  return besoins.find((b) => ouvert(b) && b.achat.type === r.type && Object.entries(r.attributs).every(([k, v]) => b.achat.attributs[k] === v)) ?? null;
}


/**
 * L'ONGLET « GROUPÉS », ULTRA SIMPLE (Greg, 7 décembre 2026 : « trop de texte » ; « pouvoir modifier mes quantités » ; « voir
 * mes besoins en haut »). Dans l'ordre : mes besoins (la quantité sur place), une phrase honnête et « Proposer un article »,
 * puis un petit catalogue rangé par famille (Ardoise, Bois…) : chaque article a sa photo, son nom, le prochain groupé
 * (« dans 9 jours ») et « Ajouter », qui ouvre UN écran (combien, où, la case). Le fonctionnement se lit dans « Comment ça
 * marche ? », replié. RÈGLE CHANGÉE : avant, « Prochain achat groupé : … » et sa phrase en tête, une liste sans photo, et
 * « Ajouter » ouvrait le parcours en cinq écrans. Les règles du serveur ne changent pas (sessions, minimum, anonymat).
 */
export function AccueilAchatsGroupesV1({ etat }: { etat: EtatV1 }) {
  const dateSession = useDateSession();
  const [choix, setChoix] = useState(false);
  const [cherche, setCherche] = useState("");
  const [ajout, setAjout] = useState<{ reference: ReferenceCatalogue; cloture: string | null; precisions?: Record<string, string> } | null>(null);
  const [proposer, setProposer] = useState(false);
  const [ajoute, setAjoute] = useState<string | null>(null);
  const fetcher = useCallback((s: AbortSignal) => api<{ achats: AchatV1[]; sessions?: SessionFamille[] }>("/v1/ag/achats", { signal: s }), []);
  const { data } = useResource(fetcher);
  const { data: mes, reload: rechargerMes } = useResource(useCallback((s: AbortSignal) => api<{ aFaire: BesoinV1[]; enCours: BesoinV1[] }>("/v1/ag/besoins", { signal: s }).catch(() => ({ aFaire: [], enCours: [] })), []));
  const mesBesoins = useMemo(() => (mes ? [...mes.aFaire, ...mes.enCours] : []), [mes]);
  const mesLignes = lignesMesBesoins(mesBesoins);
  const params = useSearchParams();
  const ajoutes = params.get("ajoutes");
  const [confirmation, setConfirmation] = useState(true);
  useEffect(() => {
    if (!ajoutes && !ajoute) return;
    const t = window.setTimeout(() => {
      setConfirmation(false);
      setAjoute(null);
    }, 6000);
    return () => window.clearTimeout(t);
  }, [ajoutes, ajoute]);
  const fermerChoix = useCallback(() => setChoix(false), []);
  const fermerAjout = useCallback(() => setAjout(null), []);
  const fermerProposer = useCallback(() => setProposer(false), []);
  const familles = data?.sessions ?? [];
  const references = familles.flatMap((f) => f.references.map((r) => ({ ...r, famille: f })));
  const sansAccent = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const mots = sansAccent(cherche).split(/\s+/).filter(Boolean);
  const avecRecherche = references.length >= RECHERCHE_DES;
  // Une phrase pour toutes les familles quand elles ont le même rythme et le même minimum ; sinon, une par famille.
  const unePhrase = familles.length > 0 && familles.every((f) => f.rythme === familles[0]!.rythme && f.minimum === familles[0]!.minimum);
  const phraseDe = (f: SessionFamille) => `${f.rythme}. Les négoces sont consultés dès ${f.minimum} artisans, sinon ton besoin passe à la session suivante.`;
  const lieuConnu = mesBesoins.find((b) => b.etat !== "retire")?.lieu ?? null;
  // Venu d'un lien vers un article (« Rejoindre » de l'accueil, une ancienne adresse) : l'écran « Combien ? » s'ouvre sur lui.
  const [lienLu, setLienLu] = useState(false);
  const [horsCatalogue, setHorsCatalogue] = useState(false);
  const typeDuLien = params.get("ajouter") === "1" ? params.get("type") : null;
  if (typeDuLien && !lienLu && data) {
    setLienLu(true);
    const f = familles.find((x) => x.references.some((r) => r.type === typeDuLien && Object.entries(r.attributs).every(([k, v]) => params.get(k) === v)));
    const r = f?.references.find((x) => x.type === typeDuLien && Object.entries(x.attributs).every(([k, v]) => params.get(k) === v));
    if (f && r && !monBesoinPour(r, mesBesoins)) setAjout({ reference: r, cloture: f.prochaineCloture, precisions: Object.fromEntries(params.entries()) });
    else if (!r) setHorsCatalogue(true);
  }

  return (
    <div className="flex flex-col gap-4 lg:w-full lg:max-w-[44rem] lg:pb-24">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <PageTitle>Achats groupés</PageTitle>
            {familles.length ? <CommentCaMarche minimum={Math.min(...familles.map((f) => f.minimum))} delaiJoursOuvres={familles[0]!.delaiJoursOuvres ?? 3} /> : null}
          </div>
          {/* Sur ordinateur : un bouton normal dans l'en-tête (Greg, 15 novembre 2026). */}
          <button type="button" onClick={() => setChoix(true)} className="pressable hidden min-h-12 items-center gap-2 rounded-full bg-accent px-5 text-[16px] font-extrabold text-on-accent lg:inline-flex">
            <Plus size={20} aria-hidden="true" /> Ajouter au groupé
          </button>
        </div>
        {etat.zone ? <p className="text-[13px] text-muted">{zoneLisible(etat.zone)}</p> : null}
        {/* Gratuit et anonyme, dit en clair dès l'onglet (recette du 25 décembre 2026 ; avant : seulement dans « Comment ça marche »). */}
        <p className="text-[14.5px] leading-snug font-semibold" data-testid="groupe-en-bref">{PHRASE_GROUPE_EN_BREF}</p>
        {familles.length ? <ReboursEnTete cloture={familles.map((f) => f.prochaineCloture).sort()[0]!} phrase={unePhrase ? phraseDe(familles[0]!) : null} /> : null}
      </div>
      <VignetteGroupe />
      {(ajoutes && confirmation) || ajoute ? (
        <p role="status" className="inline-flex items-center gap-2 self-start rounded-2xl bg-ok-bg px-3 py-1.5 text-[14px] font-semibold text-ok">
          <Check size={16} aria-hidden="true" className="reussite shrink-0" /> {ajoute ?? (Number(ajoutes) > 1 ? `${ajoutes} besoins ajoutés` : "Besoin ajouté")}
        </p>
      ) : null}
      {horsCatalogue ? (
        <p role="status" className="rounded-2xl bg-warn-bg px-3 py-2 text-[14px] font-semibold text-ink">
          Cet article n&apos;est pas dans le prochain groupé de ton département. Tu peux le proposer plus bas.
        </p>
      ) : null}
      {!etat.zone ? <LigneZone zone={null} /> : null}
      {/* Greg, 5 puis 7 décembre 2026 : mes besoins TOUJOURS en haut, une ligne par article, la quantité sur place. */}
      <MesBesoinsEnCours besoins={mesBesoins} onChange={rechargerMes} />
      {/* Greg, 7 puis 8 décembre 2026 : le message honnête (ce qu'il y a, ce qui arrive), et de quoi demander ce qui manque. */}
      <section aria-label="Le catalogue grandit" className="flex flex-col gap-2 rounded-2xl border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-[15px] leading-snug font-semibold">On démarre avec l&apos;ardoise et le bois. D&apos;autres articles arrivent bientôt{"\u00a0"}: dis-nous lesquels tu veux voir.</p>
        <button type="button" onClick={() => setProposer(true)} className="pressable min-h-11 shrink-0 self-start rounded-full border border-ink/20 px-4 text-[14px] font-extrabold sm:self-auto">
          Proposer un article
        </button>
      </section>
      {data === null ? (
        <Skeleton card="h-24" lines={0} label="Chargement des achats groupés…" />
      ) : etat.zone && references.length === 0 ? (
        <p className={`${CARTE} p-4 text-[15px] text-muted`}>Aucun achat groupé n&apos;est ouvert dans ton département pour l&apos;instant.</p>
      ) : references.length ? (
        <>
          {avecRecherche ? (
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-surface px-4 focus-within:border-accent">
              <Search size={20} aria-hidden="true" className="shrink-0 text-muted" />
              <span className="sr-only">Chercher un matériau</span>
              <input type="search" enterKeyHint="search" value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Chercher un matériau" className="min-h-11 min-w-0 grow bg-transparent text-[16px] outline-none placeholder:text-muted" />
            </label>
          ) : null}
          {familles.map((f) => {
            const refs = f.references.filter((r) => mots.every((m) => sansAccent(r.libelle).includes(m)));
            if (!refs.length) return null;
            return (
              <section key={f.id} aria-label={f.nom} className="flex flex-col gap-1.5">
                <h2 className="text-[15px] font-bold text-muted">{f.nom}</h2>
                <ul aria-label={`Articles : ${f.nom}`} className={`${CARTE} flex flex-col divide-y divide-line`}>
                  {refs.map((r) => {
                    const mien = monBesoinPour(r, mesBesoins);
                    const totalMien = mien ? (mesLignes.find((l) => l.achatId === mien.achat.id)?.total ?? mien.quantite.saisie) : 0;
                    // Greg, 7 décembre 2026 : plus de photo ; le matériau en gros et en gras, dessous sa précision, puis la session
                    // (une photo revient seulement si elle est ajoutée à `photoArticle`).
                    const photo = photoArticle(r.type, r.attributs);
                    const nom = nomDArticle(r.libelle);
                    const contenu = (
                      <>
                        {photo ? (
                          // eslint-disable-next-line @next/next/no-img-element -- photo locale déjà réduite, sans optimiseur
                          <img src={photo} alt="" width={56} height={56} loading="lazy" className="size-14 shrink-0 rounded-2xl object-cover" />
                        ) : null}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-[21px] leading-tight font-extrabold tracking-[-0.02em] break-words">{nom.materiau}</span>
                          {nom.precision ? <span className="mt-0.5 text-[15px] leading-snug font-semibold">{nom.precision}</span> : null}
                          <span className="mt-1 flex items-center gap-1 text-[13.5px] text-muted">
                            <Timer size={14} aria-hidden="true" className="shrink-0" />
                            {`Groupé du ${dateSession(f.prochaineCloture)} · ${dansNJours(f.prochaineCloture)}`}
                          </span>
                          {mien ? <span className="mt-0.5 text-[13.5px] font-semibold text-ok">{`Déjà ajouté · ${totalMien.toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} ${mien.quantite.reference.pluriel}`}</span> : null}
                        </span>
                      </>
                    );
                    return (
                      <li key={r.id}>
                        {mien ? (
                          <Link href={`/achats-groupes/besoins/${mien.id}`} className="pressable flex min-h-20 items-center gap-3 px-4 py-3.5">
                            {contenu}
                            <Check size={20} aria-label="Déjà ajouté" className="shrink-0 text-ok" />
                          </Link>
                        ) : (
                          <div className="flex min-h-20 items-center gap-3 px-4 py-3.5">
                            {contenu}
                            <button type="button" onClick={() => setAjout({ reference: r, cloture: f.prochaineCloture })} aria-label={`Ajouter : ${titreCourt(r.libelle)}`} className="pressable inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-accent px-4 text-[14px] font-extrabold text-on-accent">
                              <Plus size={16} aria-hidden="true" /> Ajouter
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {!unePhrase ? <p className="text-[13px] text-muted">{phraseDe(f)}</p> : null}
              </section>
            );
          })}
        </>
      ) : null}
      <p className="pt-2 text-center text-[13px] text-muted">{SIGNATURE}</p>
      {choix ? <ChoixAjout onFermer={fermerChoix} /> : null}
      {ajout ? (
        <AjoutRapide
          reference={ajout.reference}
          cloture={ajout.cloture}
          {...(ajout.precisions ? { precisions: ajout.precisions } : {})}
          etat={etat}
          lieuConnu={lieuConnu}
          onFermer={fermerAjout}
          onAjoute={(_b, texte) => {
            setAjout(null);
            setAjoute(texte);
            rechargerMes();
          }}
        />
      ) : null}
      {proposer ? <ProposerArticle onFermer={fermerProposer} /> : null}
    </div>
  );
}

/**
 * « PROPOSER UN ARTICLE » (Greg, 7 décembre 2026) : quelques mots, et c'est tout. L'admin les lit (Articles les plus
 * fréquents), avec le département seulement.
 */
function ProposerArticle({ onFermer }: { onFermer: () => void }) {
  useFermerAuRetour(true, onFermer);
  const [texte, setTexte] = useState("");
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoye, setEnvoye] = useState(false);
  const [cle] = useState(newActionKey);
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => {
    champ.current?.focus();
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);
  async function envoyer() {
    if (texte.trim().length < 2) return;
    setPending(true);
    setErreur(null);
    try {
      await api("/v1/ag/propositions", { method: "POST", body: { texte: texte.trim() }, idempotencyKey: cle });
      setEnvoye(true);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div role="dialog" aria-modal="true" aria-label="Proposer un article" onClick={(e) => e.stopPropagation()} className="feuille-monte flex w-full max-w-lg flex-col gap-3 rounded-t-[28px] bg-ground p-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-ink lg:rounded-[28px]">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[18px] font-extrabold">Proposer un article</p>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 shrink-0 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {envoye ? (
          <>
            <p role="status" className="text-[16px] font-semibold">
              Merci pour ton retour{"\u00a0"}! On s&apos;en sert pour choisir les prochains articles.
            </p>
            <Button className="w-full" onClick={onFermer}>
              Fermer
            </Button>
          </>
        ) : (
          <>
            <label htmlFor="ag-proposition" className="text-[15px] font-semibold">
              Quel article aimerais-tu voir dans les prochains groupés{"\u00a0"}?
            </label>
            <input ref={champ} id="ag-proposition" value={texte} maxLength={200} onChange={(e) => setTexte(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void envoyer()} enterKeyHint="send" className="min-h-12 rounded-xl border border-line bg-surface px-3 text-[16px] outline-none focus:border-accent" />
            {erreur ? (
              <p role="alert" className="text-[15px] font-semibold text-danger">
                {erreur}
              </p>
            ) : null}
            <Button className="w-full" pending={pending} disabled={texte.trim().length < 2} onClick={() => void envoyer()}>
              Envoyer
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Les deux façons d'ajouter un matériau (Greg, 8 novembre 2026 : « soit par la liste, soit par l'IA » ; le catalogue est retiré, il y manquera toujours des produits). */
function ChoixAjout({ onFermer }: { onFermer: () => void }) {
  const routeur = useRouter();
  const { quitter } = useFermerAuRetour(true, onFermer);
  // Un choix remplace l'étape de la feuille : le retour ramène à l'écran d'avant, pas à la feuille.
  const ouvrir = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (!a?.getAttribute("href")) return;
    e.preventDefault();
    quitter();
    routeur.replace(a.getAttribute("href")!);
  };
  // Au clavier (passe mobile, 15 novembre 2026) : « Échap » ferme, le premier bouton prend le focus à l'ouverture.
  const fermer = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    fermer.current?.focus();
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);
  return (
    <div className="voile-fondu fixed top-0 left-0 z-[60] flex h-[100dvh] w-full items-end justify-center bg-black/50 lg:items-center" onClick={onFermer}>
      <div role="dialog" aria-modal="true" aria-label="Ajouter au groupé" onClickCapture={ouvrir} onClick={(e) => e.stopPropagation()} className="feuille-monte flex w-full max-w-lg flex-col gap-3 rounded-t-[28px] bg-ground p-4 pb-[calc(16px+env(safe-area-inset-bottom))] text-ink lg:rounded-[28px]">
        <div className="flex items-center justify-between">
          <p className="text-[18px] font-extrabold">Ajouter au groupé</p>
          <button ref={fermer} type="button" onClick={onFermer} aria-label="Fermer" className="grid size-11 place-items-center rounded-full">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {/* Lot A : deux actions de même poids, deux à quatre mots chacune, une ligne d'explication au plus. */}
        <CarteAction href="/achats-groupes/quantitatif" icone={Package} titre="Choisir une liste" sous="Dans un quantitatif que tu as déjà." />
        <CarteAction href="/achats-groupes/publier" icone={Sparkles} titre="Créer mon besoin" sous="À la main ou avec l'aide de Mobiiz." />
      </div>
    </div>
  );
}

/** Une famille du catalogue des sessions (Greg, 29 novembre 2026), telle que l'artisan la voit. */
interface SessionFamille {
  id: string;
  nom: string;
  prochaineCloture: string;
  rythme: string;
  minimum: number;
  /** Le délai de réponse des négoces, réglé dans l'admin. */
  delaiJoursOuvres?: number;
  references: { id: string; libelle: string; type: string; attributs: Record<string, string>; unite: string }[];
}

/** En tête de « Groupés » : le compte à rebours du prochain groupé (Greg, 15 décembre 2026). */
function ReboursEnTete({ cloture, phrase }: { cloture: string; phrase: string | null }) {
  const maintenant = useMaintenant();
  const r = reboursCloture(new Date(cloture), maintenant);
  return (
    <div className="mt-1 flex flex-col gap-0.5 rounded-2xl bg-surface px-4 py-3 shadow-card" data-testid="rebours-groupe">
      <p className="text-[16px] font-extrabold">{r ? `Prochain groupé · ${r.charAt(0).toLowerCase()}${r.slice(1)}` : "Prochain groupé : clôture en cours"}</p>
      {phrase ? <p className="text-[13px] text-muted">{phrase}</p> : null}
    </div>
  );
}
