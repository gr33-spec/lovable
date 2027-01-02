"use client";

import { useState } from "react";
import { DepartementsForm, OffreForm, offreValide, type OffreSaisie } from "@/components/negoce/paliers-form";
import { Button, Card } from "@/components/ui";
import { api, messageErreur } from "@/lib/api";

export interface PropositionAbonnement {
  question: string;
  consentement: string;
  email: string;
  departements: string[];
}

/**
 * « RECEVOIR LES PROCHAINES DEMANDES DES ARTISANS DE VOTRE SECTEUR ? » (Greg, 13 décembre 2026) : sur la page de
 * chiffrage, une fois le devis déposé ou les prix saisis. L'e-mail est déjà connu ; le négoce choisit ses départements
 * (celui du chantier coché d'office) et ses métiers, coche le consentement (RGPD), et c'est tout : il entre ensuite dans
 * son espace par lien magique. « Non merci » referme la carte.
 */
export function AbonnementZone({ jeton, proposition }: { jeton: string; proposition: PropositionAbonnement }) {
  const [departements, setDepartements] = useState<string[]>(proposition.departements);
  const [offre, setOffre] = useState<OffreSaisie>({ offre: "generaliste", familles: [] });
  const [consentement, setConsentement] = useState(false);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  const [ferme, setFerme] = useState(false);
  if (ferme) return null;
  if (fait)
    return (
      <p role="status" className="rounded-xl bg-ok-bg p-4 text-[15px] font-semibold text-ok">
        {fait}
      </p>
    );
  async function oui() {
    setPending(true);
    setErreur(null);
    try {
      const r = await api<{ phrase: string }>(`/v1/public/chiffrer/${encodeURIComponent(jeton)}/abonnement`, {
        method: "POST",
        body: { departements, offre: offre.offre, ...(offre.offre === "specialiste" ? { familles: offre.familles } : {}), consentement: true },
      });
      setFait(r.phrase);
    } catch (e) {
      setErreur(messageErreur(e, { deja_inscrit: "Votre adresse reçoit déjà les demandes de votre secteur.", opposition: "Cette adresse a demandé à ne plus être contactée." }));
    } finally {
      setPending(false);
    }
  }
  return (
    <Card className="flex flex-col gap-4 p-4" aria-label="Recevoir les prochaines demandes">
      <p className="text-[17px] leading-snug font-extrabold">{proposition.question}</p>
      <p className="text-[14px] text-muted">Avec votre adresse {proposition.email}. Sans mot de passe : un lien de connexion vous suffit.</p>
      <DepartementsForm valeur={departements} onChange={setDepartements} />
      <OffreForm valeur={offre} onChange={setOffre} />
      <label className="flex items-start gap-3 text-[15px]">
        <input type="checkbox" checked={consentement} onChange={(e) => setConsentement(e.currentTarget.checked)} className="mt-1 size-5 shrink-0 accent-accent" />
        <span>{proposition.consentement}</span>
      </label>
      {erreur ? (
        <p role="alert" className="rounded-xl bg-danger-bg p-3 text-[14px] font-semibold text-danger">
          {erreur}
        </p>
      ) : null}
      <Button onClick={() => void oui()} pending={pending} disabled={pending || !consentement || departements.length === 0 || !offreValide(offre)}>
        Oui, recevoir les demandes
      </Button>
      <Button variant="ghost" onClick={() => setFerme(true)}>
        Non merci
      </Button>
    </Card>
  );
}
