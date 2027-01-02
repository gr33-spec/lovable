"use client";

import { ArrowLeft, ImageOff, Images, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { api, type ApiError } from "@/lib/api";
import { envoyerPhoto, GaleriePhotos, type PhotoEditeur } from "./editeur-photos";
import { rafraichirPagePublique } from "./rafraichir";
import { BlocAvantApres } from "./editeur-avant-apres";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/** Un chantier de l'éditeur : son titre et ses détails facultatifs (Greg, 5 décembre 2026). */
export interface ChantierEditeur {
  id: string;
  titre: string;
  commune?: string | null;
  annee?: number | null;
  typeTravaux?: string | null;
  descriptif?: string | null;
  /** « Montrer un avant / après » (10 décembre 2026) : éteint par défaut. */
  avantApres?: boolean;
}

/** Les détails d'un chantier, tels que l'artisan les tape (l'année reste un texte jusqu'à l'envoi). */
export interface DetailsTapes {
  commune: string;
  annee: string;
  typeTravaux: string;
  descriptif: string;
}
export const detailsTapesDe = (r: ChantierEditeur | null): DetailsTapes => ({ commune: r?.commune ?? "", annee: r?.annee ? String(r.annee) : "", typeTravaux: r?.typeTravaux ?? "", descriptif: r?.descriptif ?? "" });
/** Ce qui part au serveur : un champ vide retire le détail. */
export const detailsEnvoyes = (d: DetailsTapes) => ({
  commune: d.commune.trim() || null,
  annee: /^\d{4}$/.test(d.annee.trim()) ? Number(d.annee.trim()) : null,
  typeTravaux: d.typeTravaux.trim() || null,
  descriptif: d.descriptif.trim() || null,
});

/**
 * Les détails d'un chantier, tous facultatifs (Greg, 5 décembre 2026) : ils s'affichent dans la fiche qui s'ouvre au
 * toucher de la photo, sur le site.
 */
export function ChampsDetailsChantier({ valeurs, onChange, onQuitter, sansDescriptif = false, erreurAnnee = null }: { valeurs: DetailsTapes; onChange: (v: DetailsTapes) => void; onQuitter?: (champ: keyof DetailsTapes) => void; /** Le refus de l'année, dit sous son champ (recette du 1er janvier 2027, G7). */ erreurAnnee?: string | null; /** Avant / après allumé : le descriptif devient sa « description courte », sous les deux photos. */ sansDescriptif?: boolean }) {
  const champ = "min-h-12 rounded-xl border border-line bg-surface px-3 text-[16px] font-normal";
  const maj = (k: keyof DetailsTapes) => (e: { target: { value: string } }) => onChange({ ...valeurs, [k]: e.target.value });
  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <legend className="pb-1 text-[15px] font-bold">Détails du chantier (facultatif)</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <label className="flex min-w-0 flex-col gap-1.5 text-[14px] font-bold">
          Commune
          <input value={valeurs.commune} onChange={maj("commune")} onBlur={() => onQuitter?.("commune")} maxLength={60} placeholder="Paimpol" className={champ} />
        </label>
        <label className="flex flex-col gap-1.5 text-[14px] font-bold">
          Année
          <input value={valeurs.annee} onChange={maj("annee")} onBlur={() => onQuitter?.("annee")} inputMode="numeric" maxLength={4} placeholder="2024" aria-invalid={erreurAnnee ? true : undefined} className={`${champ} ${erreurAnnee ? "border-danger" : ""}`} />
        </label>
      </div>
      {erreurAnnee ? (
        <p role="alert" data-testid="erreur-annee" className="text-[14px] font-semibold text-danger">
          {erreurAnnee}
        </p>
      ) : null}
      <label className="flex flex-col gap-1.5 text-[14px] font-bold">
        Type de travaux
        <input value={valeurs.typeTravaux} onChange={maj("typeTravaux")} onBlur={() => onQuitter?.("typeTravaux")} maxLength={60} placeholder="Rénovation de toiture" className={champ} />
      </label>
      {sansDescriptif ? null : <label className="flex flex-col gap-1.5 text-[14px] font-bold">
        Court descriptif
        <textarea {...TEXTE_LIBRE} value={valeurs.descriptif} onChange={maj("descriptif")} onBlur={() => onQuitter?.("descriptif")} maxLength={400} rows={3} placeholder="Ce que tu as fait, en deux ou trois phrases." className="rounded-xl border border-line bg-surface px-3 py-2 text-[16px] font-normal" />
      </label>}
    </fieldset>
  );
}

/** Sur ordinateur, les détails d'un chantier s'enregistrent champ par champ, en quittant la case. */
export function DetailsChantierDirect({ chantier, onEnregistrer, sansDescriptif = false }: { chantier: ChantierEditeur; onEnregistrer: (corps: Record<string, string | number | null>) => void; sansDescriptif?: boolean }) {
  const [valeurs, setValeurs] = useState<DetailsTapes>(() => detailsTapesDe(chantier));
  const [message, setMessage] = useState<string | null>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <ChampsDetailsChantier
        valeurs={valeurs}
        onChange={setValeurs}
        sansDescriptif={sansDescriptif}
        onQuitter={(k) => {
          if (k === "annee" && valeurs.annee.trim() && !/^\d{4}$/.test(valeurs.annee.trim())) {
            setMessage("Écris l'année en quatre chiffres (par exemple 2024).");
            return;
          }
          setMessage(null);
          const avant = detailsEnvoyes(detailsTapesDe(chantier))[k];
          const apres = detailsEnvoyes(valeurs)[k];
          if (apres !== avant) onEnregistrer({ [k]: apres });
        }}
      />
      {message ? <p role="alert" className="text-[14px] font-semibold text-danger">{message}</p> : null}
    </div>
  );
}

/**
 * Sur ordinateur, l'avant / après d'un chantier s'enregistre tout de suite : l'interrupteur au toucher, la description
 * courte en quittant la case (comme les détails).
 */
export function AvantApresDirect({ chantier, photos, actif, stockage, onEnregistrer, onChange, onErreur }: { chantier: ChantierEditeur; photos: PhotoEditeur[]; actif: boolean; stockage: boolean; onEnregistrer: (corps: Record<string, string | number | boolean | null>) => void; onChange: () => void | Promise<void>; onErreur: (m: string | null) => void }) {
  const [descriptif, setDescriptif] = useState(chantier.descriptif ?? "");
  return (
    <BlocAvantApres
      allume={!!chantier.avantApres}
      onBasculer={(v) => onEnregistrer({ avantApres: v })}
      realisationId={chantier.id}
      obtenirId={async () => chantier.id}
      photos={photos}
      actif={actif}
      stockage={stockage}
      titre={chantier.titre}
      descriptif={descriptif}
      onDescriptif={setDescriptif}
      onDescriptifQuitte={() => {
        const v = descriptif.trim() || null;
        if (v !== (chantier.descriptif ?? null)) onEnregistrer({ descriptif: v });
      }}
      onChange={onChange}
      onErreur={onErreur}
    />
  );
}

interface PageChantiers {
  realisations: ChantierEditeur[];
  photos: PhotoEditeur[];
  choix: { stockagePhotos: boolean; limites: { photos: number } };
}

/** L'avertissement sur les photos des clients : dans la fiche, là où l'on ajoute les photos. */
export const AVERTISSEMENT_PHOTOS =
  "Mets seulement tes propres photos de chantiers. Avant de publier une photo prise chez un client, demande-lui son accord ; évite les personnes reconnaissables, les plaques d'immatriculation, les numéros de rue et les intérieurs qui permettent de situer un domicile.";

const photosDe = (page: PageChantiers, id: string | null) => page.photos.filter((p) => p.role === "galerie" && p.statut !== "erreur" && (p.realisationId ?? null) === id);

/**
 * CHANTIERS, SUR TÉLÉPHONE (Greg, 29 novembre 2026, version finale) : seulement la liste des chantiers, en cartes (première
 * photo, titre, nombre de photos), avec « + Nouveau chantier » en haut. Le bouton, ou une carte, ouvre une fiche à part :
 * titre, photos (légende facultative, réorganisables), « Enregistrer » et « Annuler » ; « Supprimer ce chantier » en bas
 * d'un chantier existant, avec confirmation.
 */
export function ChantiersTelephone({ page, actif, accord, onErreur, onChange, chantierInitial }: { chantierInitial?: string | null; page: PageChantiers; actif: boolean; accord: React.ReactNode; onErreur: (m: string | null) => void; onChange: () => void | Promise<void> }) {
  const [fiche, setFiche] = useState<{ id: string | null } | null>(() => chantierInitial === undefined ? null : { id: chantierInitial });
  const sansChantier = photosDe(page, null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <Button className="w-full" onClick={() => setFiche({ id: null })}>
        <Plus size={18} aria-hidden="true" /> Nouveau chantier
      </Button>
      {page.realisations.length === 0 ? <p className="text-[15px] text-muted">Aucun chantier pour l&apos;instant. Un chantier, c&apos;est un titre et quelques photos.</p> : null}
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-label="Mes chantiers">
        {page.realisations.map((r) => {
          const photos = photosDe(page, r.id);
          const premiere = photos.find((p) => p.statut === "prete")?.variantes[0]?.webp ?? null;
          return (
            <li key={r.id}>
              <button type="button" onClick={() => setFiche({ id: r.id })} aria-label={`Modifier le chantier « ${r.titre} »`} className="pressable flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-surface p-2 text-left shadow-card ring-1 ring-ink/5">
                <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-black/10 text-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {premiere ? <img src={premiere} alt="" className="size-full object-cover" /> : <ImageOff size={22} aria-hidden="true" />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[16px] leading-snug font-extrabold">{r.titre}</span>
                  <span className="flex items-center gap-1 text-[14px] text-muted">
                    <Images size={14} aria-hidden="true" /> {photos.length} photo{photos.length > 1 ? "s" : ""}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {sansChantier.length ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl border border-dashed border-line p-3">
          <span className="text-[14px] font-bold">Photos sans chantier</span>
          <GaleriePhotos photos={page.photos} realisationId={null} total={page.photos.filter((p) => p.role === "galerie" && p.statut !== "erreur").length} max={page.choix.limites.photos} actif={false} stockage={page.choix.stockagePhotos} onErreur={onErreur} onChange={() => void onChange()} />
        </div>
      ) : null}
      {fiche ? <FicheChantier page={page} id={fiche.id} actif={actif} accord={accord} onErreur={onErreur} onChange={onChange} onFermer={() => setFiche(null)} /> : null}
    </div>
  );
}

function FicheChantier({ page, id: id0, actif, accord, onErreur, onChange, onFermer }: { page: PageChantiers; id: string | null; actif: boolean; accord: React.ReactNode; onErreur: (m: string | null) => void; onChange: () => void | Promise<void>; onFermer: () => void }) {
  const existant = id0 ? (page.realisations.find((r) => r.id === id0) ?? null) : null;
  // Un nouveau chantier n'existe au serveur qu'à la première photo (il faut un chantier pour la ranger) ou à « Enregistrer ».
  const [id, setId] = useState<string | null>(id0);
  const [creeIci, setCreeIci] = useState(false);
  const [titre, setTitre] = useState(existant?.titre ?? "");
  const [details, setDetails] = useState<DetailsTapes>(() => detailsTapesDe(existant));
  const [avantApres, setAvantApres] = useState(!!existant?.avantApres);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // G7 (recette du 1er janvier 2027). RÈGLE CHANGÉE : avant, le refus de l'année s'affichait derrière la fiche, en bas de
  // l'étape, et y restait après correction → dans la fiche, sous le champ « Année », effacé dès qu'on la corrige.
  const [erreurAnnee, setErreurAnnee] = useState<string | null>(null);
  const total = page.photos.filter((p) => p.role === "galerie" && p.statut !== "erreur").length;
  const nom = titre.trim();

  const dialogue = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialogue.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const erreur = (e: unknown, repli: string) => {
    const phrase = (e as ApiError).phrase ?? repli;
    setMessage(phrase);
    onErreur(phrase);
  };

  /**
   * Le chantier existe au serveur (créé avec son titre) : il faut un chantier pour y ranger une photo. Deux photos
   * choisies coup sur coup (« Avant » puis « Après ») attendent la même création : jamais deux chantiers.
   */
  const creation = useRef<Promise<string | null> | null>(null);
  function assurer(): Promise<string | null> {
    if (id) return Promise.resolve(id);
    if (!creation.current) creation.current = creer().then((r) => {
      if (!r) creation.current = null;
      return r;
    });
    return creation.current;
  }
  async function creer(): Promise<string | null> {
    if (!nom) {
      setMessage("Écris d'abord le titre du chantier.");
      return null;
    }
    try {
      const r = await api<{ realisation: { id: string } }>("/v1/ma-page/realisations", { method: "POST", body: { titre: nom } });
      setId(r.realisation.id);
      setCreeIci(true);
      await onChange();
      return r.realisation.id;
    } catch (e) {
      erreur(e, "Le chantier n'a pas été créé. Réessaie.");
      return null;
    }
  }

  async function enregistrer() {
    if (!nom) {
      setMessage("Écris le titre du chantier.");
      return;
    }
    setPending(true);
    try {
      const annee = details.annee.trim();
      const max = new Date().getFullYear() + 1;
      if (annee && !/^\d{4}$/.test(annee)) {
        setErreurAnnee("Écris l'année en quatre chiffres (par exemple 2024).");
        return;
      }
      if (annee && (Number(annee) < 1900 || Number(annee) > max)) {
        setErreurAnnee(`L'année du chantier va de 1900 à ${max}.`);
        return;
      }
      setMessage(null);
      if (!id) {
        const r = await api<{ realisation: { id: string } }>("/v1/ma-page/realisations", { method: "POST", body: { titre: nom, ...detailsEnvoyes(details) } });
        if (avantApres) await api(`/v1/ma-page/realisations/${r.realisation.id}`, { method: "PATCH", body: { avantApres } });
      } else await api(`/v1/ma-page/realisations/${id}`, { method: "PATCH", body: { titre: nom, ...detailsEnvoyes(details), avantApres } });
      await onChange();
      void rafraichirPagePublique();
      // Enregistré : un ancien refus affiché derrière la fiche ne reste pas.
      onErreur(null);
      onFermer();
    } catch (e) {
      // Le refus du serveur sur l'année se dit aussi sous son champ, jamais derrière la fiche.
      const phrase = (e as ApiError).phrase;
      if (phrase && /^L'année du chantier/.test(phrase)) setErreurAnnee(phrase);
      else erreur(e, "Le chantier n'a pas été enregistré. Réessaie.");
    } finally {
      setPending(false);
    }
  }

  /** « Annuler » : rien n'est gardé de cette fiche ; un chantier né ici (pour ses photos) repart avec elles. */
  async function annuler() {
    if (creeIci && id) {
      await api(`/v1/ma-page/realisations/${id}`, { method: "DELETE" }).catch(() => undefined);
      await onChange();
    }
    onFermer();
  }

  async function supprimer() {
    if (!id || !window.confirm(`Supprimer « ${existant?.titre ?? nom} » et ses photos ? C'est définitif.`)) return;
    setPending(true);
    try {
      await api(`/v1/ma-page/realisations/${id}`, { method: "DELETE" });
      await onChange();
      void rafraichirPagePublique();
      onFermer();
    } catch (e) {
      erreur(e, "Le chantier n'a pas été supprimé. Réessaie.");
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog ref={dialogue} aria-label="Fiche du chantier" className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col bg-ground text-ink open:flex" onCancel={(event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!pending) void annuler();
    }}>
      <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 pt-[max(8px,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={() => void annuler()} disabled={pending} className="pressable flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2.5 text-[15px] font-bold">
          <ArrowLeft size={19} aria-hidden="true" /> Annuler
        </button>
        <h2 className="min-w-0 flex-1 truncate text-center text-[17px] font-extrabold">{existant ? "Modifier le chantier" : "Nouveau chantier"}</h2>
        <span className="w-[88px] shrink-0" aria-hidden="true" />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto overscroll-contain px-4 pt-4 pb-6">
        <label className="flex flex-col gap-1.5 text-[15px] font-bold">
          Titre du chantier
          <input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={80} placeholder="Toiture ardoise · Paimpol" className="min-h-12 rounded-xl border border-line bg-surface px-3 text-[16px] font-normal" />
        </label>
        {/* G7 (recette du 1er janvier 2027). RÈGLE CHANGÉE : avant, les photos étaient tout en bas de la fiche, après les détails
            et l'avant / après (on enregistrait un chantier à « 0 photo ») → juste sous le titre, avec leur case d'accord. */}
        <p className="rounded-xl bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)] px-3 py-2 text-[14px]">{AVERTISSEMENT_PHOTOS}</p>
        {accord}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <span className="text-[15px] font-bold">{avantApres ? "Autres photos du chantier (facultatif)" : "Photos"}</span>
          {id ? (
            <GaleriePhotos photos={page.photos} realisationId={id} total={total} max={page.choix.limites.photos} actif={actif} stockage={page.choix.stockagePhotos} onErreur={(m) => (m ? erreur({ phrase: m }, m) : setMessage(null))} onChange={() => void onChange()} />
          ) : actif ? (
            <label className="pressable flex min-h-13 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 text-[15px] font-bold">
              <Plus size={18} aria-hidden="true" /> Ajouter des photos de ce chantier
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={async (e) => {
                  const fichiers = Array.from(e.target.files ?? []).slice(0, Math.max(0, page.choix.limites.photos - total));
                  e.target.value = "";
                  if (!fichiers.length) return;
                  setPending(true);
                  try {
                    const rid = await assurer();
                    if (!rid) return;
                    for (const f of fichiers) {
                      const err = await envoyerPhoto(f, "galerie", rid);
                      if (err) setMessage(err);
                      await onChange();
                    }
                  } finally {
                    setPending(false);
                  }
                }}
              />
            </label>
          ) : (
            <p className="text-[14px] text-muted">{page.choix.stockagePhotos ? "Coche la case juste au-dessus pour ajouter tes photos." : "L'envoi de photos n'est pas encore ouvert sur ce site."}</p>
          )}
        </div>
        <BlocAvantApres
          allume={avantApres}
          onBasculer={setAvantApres}
          realisationId={id}
          obtenirId={assurer}
          photos={page.photos}
          actif={actif}
          stockage={page.choix.stockagePhotos}
          titre={nom}
          descriptif={details.descriptif}
          onDescriptif={(v) => setDetails((d) => ({ ...d, descriptif: v }))}
          onChange={onChange}
          onErreur={(m) => (m ? erreur({ phrase: m }, m) : setMessage(null))}
        />
        <ChampsDetailsChantier
          valeurs={details}
          onChange={(v) => {
            if (v.annee !== details.annee) setErreurAnnee(null);
            setDetails(v);
          }}
          sansDescriptif={avantApres}
          erreurAnnee={erreurAnnee}
        />
        {message ? (
          <p role="alert" className="text-[15px] font-semibold text-danger">
            {message}
          </p>
        ) : null}
        {existant ? (
          <button type="button" onClick={() => void supprimer()} disabled={pending} className="pressable mt-4 flex min-h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-bold text-danger">
            <Trash2 size={18} aria-hidden="true" /> Supprimer ce chantier
          </button>
        ) : null}
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-line bg-surface px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <Button variant="secondary" onClick={() => void annuler()} disabled={pending}>
          Annuler
        </Button>
        <Button pending={pending} onClick={() => void enregistrer()}>
          Enregistrer
        </Button>
      </div>
    </dialog>
  );
}
