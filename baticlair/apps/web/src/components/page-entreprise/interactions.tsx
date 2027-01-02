"use client";

// VITESSE DES SITES (Greg, 9 décembre 2026) : jamais le paquet « @baticlair/domain » entier dans le code du visiteur
// (référentiels, catalogue : 8 Mo) ; seulement son sous-paquet léger « page-entreprise ».
import { lienAppel, villeLisible } from "@baticlair/domain/page-entreprise";
import { Camera, Check, Flag, MapPin, Phone, Send, Share2, UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { PhotoRefusee, reduireImage } from "@/lib/reduire-image";
import { Turnstile, TURNSTILE_ACTIF } from "@/components/turnstile";
import Link from "next/link";
import { TEXTE_LIBRE } from "@/lib/texte-libre";

/**
 * Les deux gestes d'un visiteur sur une page publique : écrire à l'entreprise (son e-mail n'est jamais montré, le message
 * part par Mobiiz) et « Signaler cette page ». Aucun compte, aucun cookie ; le défi anti-robots apparaît quand Turnstile
 * est branché. Dans l'aperçu de l'éditeur, rien ne part.
 */
async function envoyer(url: string, corps: unknown, captcha: string | null): Promise<{ ok: true } | { ok: false; phrase: string }> {
  try {
    // Avec une photo, le formulaire part en multipart (le navigateur pose lui-même l'en-tête).
    const multipart = corps instanceof FormData;
    const res = await fetch(url, { method: "POST", headers: { ...(multipart ? {} : { "content-type": "application/json" }), accept: "application/json", ...(captcha ? { "x-captcha-response": captcha } : {}) }, body: multipart ? corps : JSON.stringify(corps) });
    if (res.ok) return { ok: true };
    const d = (await res.json().catch(() => null)) as { error?: { details?: { phrase?: string } | { path: string }[] } } | null;
    const details = d?.error?.details;
    const phrase = details && !Array.isArray(details) && details.phrase ? details.phrase : res.status === 429 ? "Trop de messages envoyés. Réessayez plus tard ou appelez directement." : Array.isArray(details) ? "Vérifiez les champs : nom (2 lettres au moins) et message (5 caractères au moins)." : "Le message n'est pas parti. Réessayez dans un instant.";
    return { ok: false, phrase };
  } catch {
    return { ok: false, phrase: "Pas de connexion. Réessayez dans un instant." };
  }
}

/**
 * LE FORMULAIRE DE DEMANDE (Greg, 6 décembre 2026) : nom, téléphone, e-mail, commune, message et UNE photo facultative
 * (10 Mo au plus, réduite dans le navigateur, sans métadonnées), l'anti-robots quand il est branché, une mention courte.
 * « Appeler » reste à côté d'« Envoyer ma demande ». La demande arrive dans la messagerie Mobiiz de l'artisan, qui répond
 * depuis son adresse Mobiiz.
 */
export function ContactPage({ adresse, nom, telephone = null, apercu = false }: { adresse: string; nom: string; telephone?: string | null; apercu?: boolean }) {
  const [etat, setEtat] = useState<"saisie" | "envoi" | "envoye">("saisie");
  const [erreur, setErreur] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoEnCours, setPhotoEnCours] = useState(false);
  const [essai, setEssai] = useState(false);
  useEffect(() => () => (photo ? URL.revokeObjectURL(photo.url) : undefined), [photo]);
  if (etat === "envoye") {
    return (
      // Greg, 11 décembre 2026 : avant, une petite coche à gauche et une phrase énorme en orange (on aurait dit une erreur).
      // Une coche ronde centrée, un titre court, une ligne normale ; aux couleurs du modèle (`--jaune` = ses boutons).
      <div className="pe-merci" role="status">
        <span className="pe-merci-coche" aria-hidden="true">
          <Check size={26} strokeWidth={2.6} />
        </span>
        <p className="pe-merci-titre">Demande envoyée</p>
        <p className="pe-merci-texte">{nom} vous recontacte directement.</p>
      </div>
    );
  }
  async function choisirPhoto(fichier: File | undefined) {
    if (!fichier) return;
    setErreur(null);
    setPhotoEnCours(true);
    try {
      const blob = await reduireImage(fichier, 2000, 0.85);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setErreur(e instanceof PhotoRefusee ? e.message.replace(/\bEssaie\b/, "Essayez") : "Cette photo n'a pas pu être lue. Essayez avec une autre.");
    } finally {
      setPhotoEnCours(false);
    }
  }
  return (
    <form
      className="pe-form"
      onSubmit={async (e) => {
        e.preventDefault();
        // L'aperçu se comporte comme le site (Greg, 8 décembre 2026), mais rien ne part.
        if (apercu) {
          setEssai(true);
          return;
        }
        const f = new FormData(e.currentTarget);
        const v = (k: string) => String(f.get(k) ?? "").trim() || null;
        if (!v("telephone") && !v("email")) {
          setErreur("Laissez un téléphone ou un e-mail pour qu'on vous réponde.");
          return;
        }
        setEtat("envoi");
        setErreur(null);
        const champs = { nom: v("nom"), telephone: v("telephone"), email: v("email"), commune: v("commune"), message: v("message") };
        let corps: unknown = champs;
        if (photo) {
          const envoi = new FormData();
          for (const [k, val] of Object.entries(champs)) if (val) envoi.append(k, val);
          envoi.append("photo", photo.blob, "photo.jpg");
          corps = envoi;
        }
        const r = await envoyer(`/v1/public/pages/${adresse}/contact`, corps, captcha);
        if (r.ok) setEtat("envoye");
        else {
          setEtat("saisie");
          setErreur(r.phrase);
        }
      }}
    >
      <label>
        <span>Votre nom</span>
        <input name="nom" required minLength={2} maxLength={80} autoComplete="name" />
      </label>
      <div className="pe-form-deux">
        <label>
          <span>Téléphone</span>
          <input name="telephone" type="tel" inputMode="tel" maxLength={25} autoComplete="tel" />
        </label>
        <label>
          <span>E-mail</span>
          <input name="email" type="email" maxLength={200} autoComplete="email" />
        </label>
      </div>
      <label>
        <span>Commune du chantier (facultatif)</span>
        <input name="commune" maxLength={80} autoComplete="address-level2" />
      </label>
      <label>
        <span>Votre projet</span>
        <textarea {...TEXTE_LIBRE} name="message" required minLength={5} maxLength={2000} rows={4} />
      </label>
      {photo ? (
        <div className="pe-form-photo-choisie">
          {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local de la photo choisie (adresse blob:) */}
          <img src={photo.url} alt="La photo jointe" />
          <span>Photo jointe</span>
          <button type="button" className="pe-form-photo-retirer" onClick={() => setPhoto(null)} aria-label="Retirer la photo">
            <X size={18} aria-hidden="true" /> Retirer
          </button>
        </div>
      ) : (
        <label className="pe-form-photo">
          <Camera size={20} aria-hidden="true" />
          <span>{photoEnCours ? "Préparation de la photo…" : "Ajouter une photo (facultatif)"}</span>
          <input type="file" accept="image/*" disabled={photoEnCours} onChange={(e) => void choisirPhoto(e.target.files?.[0])} aria-label="Ajouter une photo (facultatif)" />
        </label>
      )}
      {TURNSTILE_ACTIF && !apercu ? <Turnstile onToken={setCaptcha} /> : null}
      {erreur ? (
        <p className="pe-erreur" role="alert">
          {erreur}
        </p>
      ) : null}
      <div className="pe-form-actions">
        <button type="submit" className="pe-btn pe-btn-plein" disabled={etat === "envoi" || photoEnCours} aria-busy={etat === "envoi" || undefined}>
          <Send size={18} aria-hidden="true" /> {etat === "envoi" ? "Envoi…" : "Envoyer ma demande"}
        </button>
        {telephone ? (
          <a href={lienAppel(telephone)} className="pe-btn pe-form-appeler">
            <Phone size={18} aria-hidden="true" /> Appeler
          </a>
        ) : null}
      </div>
      {essai ? (
        <p className="pe-note pe-note-apercu" role="status">
          Ceci est un aperçu, rien n&apos;est envoyé.
        </p>
      ) : null}
      <p className="pe-note">
        Vos coordonnées, votre message et votre photo vont à {nom} seulement, pour vous répondre, et sont gardés 12 mois dans son espace Mobiiz. Contre les abus, nous gardons 30 jours l&apos;heure de l&apos;envoi et une empreinte chiffrée de votre adresse IP.{" "}
        <Link href="/confidentialite">En savoir plus</Link>.
      </p>
    </form>
  );
}

const MOTIFS = [
  { id: "contenu", libelle: "Contenu choquant ou trompeur" },
  { id: "usurpation", libelle: "Cette page usurpe une entreprise" },
  { id: "photos", libelle: "Photos qui ne lui appartiennent pas ou montrent des personnes" },
  { id: "arnaque", libelle: "Arnaque ou démarchage abusif" },
  { id: "autre", libelle: "Autre" },
];

export function SignalerPage({ adresse, apercu = false, court = false }: { adresse: string; apercu?: boolean; court?: boolean }) {
  const [fait, setFait] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [essai, setEssai] = useState(false);
  if (fait) return <p className="pe-note" role="status">Merci, l&apos;équipe Mobiiz va regarder cette page.</p>;
  return (
    <details className="pe-signaler">
      <summary>
        {court ? "Signaler" : <><Flag size={14} aria-hidden="true" /> Signaler cette page</>}
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (apercu) {
            setEssai(true);
            return;
          }
          const f = new FormData(e.currentTarget);
          const r = await envoyer(`/v1/public/pages/${adresse}/signalement`, { motif: f.get("motif"), precision: String(f.get("precision") ?? "").trim() || null }, null);
          if (r.ok) setFait(true);
          else setErreur(r.phrase);
        }}
      >
        <fieldset>
          <legend>Pourquoi ?</legend>
          {MOTIFS.map((m, i) => (
            <label key={m.id} className="pe-radio">
              <input type="radio" name="motif" value={m.id} defaultChecked={i === 0} /> {m.libelle}
            </label>
          ))}
        </fieldset>
        <label>
          <span>Précision (facultatif)</span>
          <textarea {...TEXTE_LIBRE} name="precision" maxLength={1000} rows={2} />
        </label>
        {erreur ? <p className="pe-erreur">{erreur}</p> : null}
        {essai ? <p className="pe-note pe-note-apercu" role="status">Ceci est un aperçu, rien n&apos;est envoyé.</p> : null}
        <button type="submit" className="pe-btn pe-btn-contour">
          Envoyer le signalement
        </button>
      </form>
    </details>
  );
}

/** Une ligne de fiche contact (vCard 3.0) : virgules, points-virgules et retours échappés. */
const vc = (t: string) => t.replace(/\\/g, "\\\\").replace(/([,;])/g, "\\$1").replace(/\r?\n/g, "\\n");

/**
 * « Enregistrer le contact » et « Partager » (finitions du 28 novembre 2026, vues chez les créateurs de sites d'artisans) :
 * le visiteur garde l'entreprise dans les contacts de son téléphone (fiche .vcf faite dans son navigateur : le nom, le
 * métier, le téléphone, l'adresse seulement si l'artisan l'affiche, le lien de la page ; jamais l'e-mail), ou l'envoie à un
 * proche (le partage du téléphone, sinon le lien copié). Rien ne passe par le serveur, rien à entretenir. Dans l'aperçu de
 * l'éditeur, ils marchent aussi (Greg, 8 décembre 2026 : l'aperçu se comporte comme le site).
 */
export function GarderLeContact({ adresse, nom, activite, telephone, adressePostale }: { adresse: string; nom: string; activite: string | null; telephone: string | null; adressePostale: string | null; /** Gardé pour les appels existants : l'aperçu marche comme le site. */ apercu?: boolean }) {
  const [copie, setCopie] = useState(false);
  const lienPage = () => `${window.location.origin}/e/${adresse}`;
  const enregistrer = () => {
    const lignes = ["BEGIN:VCARD", "VERSION:3.0", `FN:${vc(nom)}`, `ORG:${vc(nom)}`];
    if (activite) lignes.push(`TITLE:${vc(activite)}`);
    if (telephone) lignes.push(`TEL;TYPE=WORK,VOICE:${telephone.replace(/[^\d+]/g, "")}`);
    if (adressePostale) lignes.push(`ADR;TYPE=WORK:;;${vc(adressePostale)};;;;`);
    lignes.push(`URL:${lienPage()}`, "END:VCARD");
    const url = URL.createObjectURL(new Blob([lignes.join("\r\n")], { type: "text/vcard;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${adresse}.vcf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const partager = async () => {
    const lien = lienPage();
    if (navigator.share) {
      try {
        await navigator.share({ title: nom, text: activite ? `${nom}, ${activite.toLowerCase()}` : nom, url: lien });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(lien);
      setCopie(true);
      setTimeout(() => setCopie(false), 2500);
    } catch {
      window.prompt("Copiez ce lien :", lien);
    }
  };
  return (
    <div className="pe-garder">
      {telephone ? (
        <button type="button" className="pe-garder-btn" onClick={enregistrer}>
          <UserPlus size={18} strokeWidth={2.1} aria-hidden="true" /> Enregistrer le contact
        </button>
      ) : null}
      <button type="button" className="pe-garder-btn" onClick={partager}>
        {copie ? <Check size={18} strokeWidth={2.4} aria-hidden="true" /> : <Share2 size={18} strokeWidth={2.1} aria-hidden="true" />} {copie ? "Lien copié" : "Partager"}
      </button>
    </div>
  );
}

/**
 * « Afficher mon adresse » (Greg, 8 décembre 2026 : « rien ne se passe avec le curseur ») : avant, l'adresse ne paraissait
 * que dans les mentions légales repliées du pied de page et dans la fiche contact ; maintenant, quand l'artisan l'allume,
 * elle est dans la rubrique Contact de chaque modèle, écrite lisiblement (« 1 rue des Ardoisiers 22500 Paimpol »),
 * et ouvre la carte pour s'y rendre.
 */
export function AdresseEntreprise({ adresse, className = "" }: { adresse: string; className?: string }) {
  const texte = villeLisible(adresse.trim());
  return (
    <a className={`pe-adresse ${className}`.trim()} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texte)}`} target="_blank" rel="noopener nofollow">
      <MapPin size={20} strokeWidth={2} aria-hidden="true" />
      <span>
        <span className="pe-adresse-etiquette">Adresse</span>
        <span className="pe-adresse-texte">{texte}</span>
      </span>
    </a>
  );
}
