"use client";

import { Check, Flag, Send, Share2, UserPlus } from "lucide-react";
import { useState } from "react";
import { Turnstile, TURNSTILE_ACTIF } from "@/components/turnstile";
import Link from "next/link";

/**
 * Les deux gestes d'un visiteur sur une page publique : écrire à l'entreprise (son e-mail n'est jamais montré, le message
 * part par Mobiiz) et « Signaler cette page ». Aucun compte, aucun cookie ; le défi anti-robots apparaît quand Turnstile
 * est branché. Dans l'aperçu de l'éditeur, rien ne part.
 */
async function envoyer(url: string, corps: unknown, captcha: string | null): Promise<{ ok: true } | { ok: false; phrase: string }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", ...(captcha ? { "x-captcha-response": captcha } : {}) }, body: JSON.stringify(corps) });
    if (res.ok) return { ok: true };
    const d = (await res.json().catch(() => null)) as { error?: { details?: { phrase?: string } | { path: string }[] } } | null;
    const details = d?.error?.details;
    const phrase = details && !Array.isArray(details) && details.phrase ? details.phrase : res.status === 429 ? "Trop de messages envoyés. Réessayez plus tard ou appelez directement." : Array.isArray(details) ? "Vérifiez les champs : nom (2 lettres au moins) et message (5 caractères au moins)." : "Le message n'est pas parti. Réessayez dans un instant.";
    return { ok: false, phrase };
  } catch {
    return { ok: false, phrase: "Pas de connexion. Réessayez dans un instant." };
  }
}

export function ContactPage({ adresse, nom, apercu = false }: { adresse: string; nom: string; apercu?: boolean }) {
  const [etat, setEtat] = useState<"saisie" | "envoi" | "envoye">("saisie");
  const [erreur, setErreur] = useState<string | null>(null);
  const [captcha, setCaptcha] = useState<string | null>(null);
  if (etat === "envoye") {
    return (
      <p className="pe-merci" role="status">
        <Check size={20} aria-hidden="true" /> Merci, votre demande est bien partie chez {nom}. Vous serez recontacté directement.
      </p>
    );
  }
  return (
    <form
      className="pe-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (apercu) return;
        const f = new FormData(e.currentTarget);
        const v = (k: string) => String(f.get(k) ?? "").trim() || null;
        if (!v("telephone") && !v("email")) {
          setErreur("Laissez un téléphone ou un e-mail pour qu'on vous réponde.");
          return;
        }
        setEtat("envoi");
        setErreur(null);
        const r = await envoyer(`/v1/public/pages/${adresse}/contact`, { nom: v("nom"), telephone: v("telephone"), email: v("email"), commune: v("commune"), message: v("message") }, captcha);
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
        <textarea name="message" required minLength={5} maxLength={2000} rows={4} />
      </label>
      {TURNSTILE_ACTIF && !apercu ? <Turnstile onToken={setCaptcha} /> : null}
      {erreur ? (
        <p className="pe-erreur" role="alert">
          {erreur}
        </p>
      ) : null}
      <button type="submit" className="pe-btn pe-btn-plein" disabled={etat === "envoi" || apercu} aria-busy={etat === "envoi" || undefined}>
        <Send size={18} aria-hidden="true" /> {etat === "envoi" ? "Envoi…" : "Envoyer ma demande"}
      </button>
      {apercu ? (
        <p className="pe-note pe-note-apercu" role="note">
          Dans l&apos;aperçu, rien ne part. Pour essayer le formulaire, publie ton site et ouvre-le en ligne.
        </p>
      ) : null}
      <p className="pe-note">
        Votre message et vos coordonnées sont envoyés à {nom} seulement, pour vous répondre : par e-mail et dans son espace Mobiiz, où ils sont gardés 12 mois. Pour bloquer les abus, nous gardons 30 jours l&apos;heure de l&apos;envoi et une empreinte chiffrée de votre adresse IP.{" "}
        {apercu ? "En savoir plus" : <Link href="/confidentialite">En savoir plus</Link>}.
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

export function SignalerPage({ adresse, apercu = false }: { adresse: string; apercu?: boolean }) {
  const [fait, setFait] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  if (fait) return <p className="pe-note" role="status">Merci, l&apos;équipe Mobiiz va regarder cette page.</p>;
  return (
    <details className="pe-signaler">
      <summary>
        <Flag size={14} aria-hidden="true" /> Signaler cette page
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (apercu) return;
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
          <textarea name="precision" maxLength={1000} rows={2} />
        </label>
        {erreur ? <p className="pe-erreur">{erreur}</p> : null}
        <button type="submit" className="pe-btn pe-btn-contour" disabled={apercu}>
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
 * l'éditeur, les boutons se montrent mais rien ne part.
 */
export function GarderLeContact({ adresse, nom, activite, telephone, adressePostale, apercu = false }: { adresse: string; nom: string; activite: string | null; telephone: string | null; adressePostale: string | null; apercu?: boolean }) {
  const [copie, setCopie] = useState(false);
  const lienPage = () => `${window.location.origin}/e/${adresse}`;
  const enregistrer = () => {
    if (apercu) return;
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
    if (apercu) return;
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
