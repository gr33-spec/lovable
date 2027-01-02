"use client";

import { EtapesCommentCaMarche } from "@/components/ag-suivi";
import { MINIMUM_ARTISANS_DEFAUT, REGLAGES_SESSIONS_DEFAUT } from "@baticlair/domain";
import { ChevronRight, Mail } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ResumeAbonnement } from "@/components/abonnement";
import { AdresseMobiizCard } from "@/components/adresse-mobiiz";
import { EditeurApparence, Logo } from "@/components/apparence-editeur";
import { rafraichirPagePublique } from "@/components/page-entreprise/rafraichir";
import { ChangerMotDePasse } from "@/components/changer-mot-de-passe";
import { DossierProfessionnel, GuideEtChantierFictif, OuLireLesReponses, ProfilPublicEditeur, ReglagesNotifications } from "@/components/compte-missions";
import { ButtonLink } from "@/components/ui";
import { EnTeteRubrique } from "@/components/en-tete-rubrique";
import { CarteIdentite } from "@/components/envoi-negoces";
import { CommunauteProfil } from "@/components/communaute-accueil";
import { CeTelephone } from "@/components/installation";
import { PartnerKeysCard } from "@/components/partner-keys-card";
import { CarteSiretAchatGroupe, LienMesPrix } from "@/components/profil-achat-groupe";
import { CompanyProfileCard, EmailsActifs, MemoryCard, MetiersCard, MyData, TradesCard } from "@/components/profil-cartes";
import { viderCacheAppareil } from "@/components/service-worker";
import { Badge, Button, Card, ErrorNotice } from "@/components/ui";
import { AIDES } from "@/lib/aide";
import { api, ApiError, messageErreur } from "@/lib/api";
import { EDITEUR, PAGES_LEGALES } from "@/lib/legal";
import { NOM_APP } from "@/lib/nom";
import { useRubriquesMasquees } from "@/lib/missions";
import { ligneProfil, type RubriqueProfil } from "@/lib/rubriques-profil";
import { useSession } from "@/lib/session";

/**
 * UNE RUBRIQUE DE « PROFIL ET PARAMÈTRES » (Greg, 1er novembre 2026) : une flèche retour, le titre, puis les cartes
 * d'avant, rangées par sujet. Aucune logique n'est réécrite ici : chaque carte garde ses routes et ses droits.
 */
export default function RubriquePage() {
  const { rubrique } = useParams<{ rubrique: string }>();
  const trouvee = ligneProfil(rubrique);
  const masquees = useRubriquesMasquees();
  // Une rubrique sortie du MVP (Greg, 12 novembre 2026) ne s'ouvre pas non plus par son ancienne adresse.
  const ligne = trouvee?.masquable && masquees[trouvee.masquable] ? null : trouvee;
  if (!ligne) {
    return (
      <>
        <EnTeteRubrique titre={trouvee ? "Rubrique indisponible" : "Rubrique introuvable"} />
        {trouvee ? <p className="text-[15px] text-muted">Cette rubrique n&apos;est pas proposée pour le moment.</p> : null}
        <Link href="/compte" className="text-[15px] font-semibold text-accent-text">
          Revenir à Profil et paramètres
        </Link>
      </>
    );
  }
  // Apparence a son propre écran (onglets, aperçu, enregistrement) : son retour demande confirmation s'il reste un changement.
  if (ligne.id === "apparence") return <EditeurApparence />;
  return (
    <>
      <EnTeteRubrique titre={ligne.id === "guide" && !masquees.chantierFictif ? "Guide et chantier fictif" : ligne.titre} />
      <div className="grid grid-cols-1 gap-4 lg:max-w-3xl">
        <Contenu id={ligne.id} />
      </div>
    </>
  );
}

function Contenu({ id }: { id: Exclude<RubriqueProfil, "apparence"> }) {
  const { me, company } = useSession();
  const router = useRouter();
  const editeur = !!company && company.role !== "viewer";
  switch (id) {
    case "informations":
      return <Informations />;
    case "entreprise":
      return (
        <>
          <ChoixEntreprise />
          {/* « Mon entreprise » d'abord (Greg, 8 décembre 2026) : nom, adresse, SIRET, téléphone, e-mail et logo, une seule source. */}
          {editeur ? <CompanyProfileCard signatureName={me.user.name} /> : null}
          {editeur ? <Logo onChange={() => void rafraichirPagePublique()} /> : null}
          <CarteIdentite />
          <CarteSiretAchatGroupe />
          {editeur && company ? <TradesCard initial={company.trades} /> : null}
          <MetiersCard />
          <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span>
              <span className="block text-[16px] font-bold">Mon site</span>
              <span className="block text-[14px] text-muted">Ton site à partager se règle dans l&apos;onglet « Mon site ».</span>
            </span>
            <ButtonLink href="/mon-site" variant="secondary">
              Ouvrir Mon site
            </ButtonLink>
          </Card>
        </>
      );
    case "profil-public":
      return <ProfilPublicEditeur />;
    case "documents":
      return <DossierProfessionnel />;
    case "guide":
      return <GuideEtChantierFictif />;
    case "inviter":
      return <CommunauteProfil />;
    case "notifications":
      return (
        <>
          <ReglagesNotifications />
          <CeTelephone />
          <Card className="flex flex-col gap-1 p-4">
            <h2 className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">E-mails</h2>
            <EmailsActifs />
            <p className="text-[13px] text-muted">Coupés, seuls les bons de commande partent encore.</p>
          </Card>
        </>
      );
    case "abonnement":
      return (
        <>
          <ResumeAbonnement />
          {/* Greg, 10 novembre 2026 : l'abonnement, les factures et les reçus de paiement au même endroit. */}
          <ButtonLink href="/abonnement" variant="secondary">
            Voir mes factures et reçus de paiement
          </ButtonLink>
        </>
      );
    case "adresse":
      return (
        <>
          {company ? <AdresseMobiizCard /> : null}
          <OuLireLesReponses />
          <LienMesPrix />
        </>
      );
    case "connexions":
      return <PartnerKeysCard />;
    case "preferences":
      return editeur ? (
        <MemoryCard />
      ) : (
        <Card className="p-4 text-[15px] text-muted">Seul un membre qui peut modifier l&apos;entreprise peut effacer ce que {NOM_APP} a appris.</Card>
      );
    case "donnees":
      return (
        <>
          <MyData avecEmails={false} onDeleted={() => router.replace("/connexion?compte=supprime")} />
          {/* La remise à zéro de ce que Mobiiz a retenu reste toujours disponible ici, rubrique « Mémoire » affichée ou non. */}
          {editeur ? <MemoryCard /> : null}
        </>
      );
    case "aide":
      return <Aide />;
  }
}

/** Nom, e-mail, sa confirmation (le renvoi du lien), et la déconnexion : repris tels quels de l'ancien Profil. */
function Informations() {
  const router = useRouter();
  const { me, features } = useSession();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function resendVerification() {
    setSending(true);
    setError(null);
    try {
      await api("/v1/auth/send-verification-email", { method: "POST", body: { email: me.user.email, callbackURL: "/" } });
      setSent(true);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError("internal_error", 500));
    } finally {
      setSending(false);
    }
  }

  async function signOut() {
    setLeaving(true);
    try {
      await api("/v1/auth/sign-out", { method: "POST", body: {} });
    } finally {
      await viderCacheAppareil();
      router.replace("/connexion");
    }
  }

  return (
    <>
      {error ? <ErrorNotice error={error} /> : null}
      <Card className="flex flex-col gap-3 p-4">
        {/* Un compte créé par `/commencer` n'a pas de nom de personne : pas de ligne « Nom » vide. */}
        {me.user.name.trim() ? (
          <div className="flex flex-col">
            <span className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">Nom</span>
            <span className="text-[16px] font-bold">{me.user.name}</span>
          </div>
        ) : null}
        <div className="flex flex-col">
          <span className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">E-mail</span>
          <span className="text-[16px] break-all">{me.user.email}</span>
        </div>
        {me.user.emailVerified ? (
          <Badge tone="ok">✓ E-mail confirmé</Badge>
        ) : features.email ? (
          <div className="flex flex-col gap-2">
            <Badge tone="warn">E-mail à confirmer</Badge>
            {sent ? (
              <p role="status" className="text-sm font-semibold text-ok">
                E-mail envoyé. Ouvre le lien qu&apos;il contient.
              </p>
            ) : (
              <Button variant="secondary" pending={sending} onClick={() => void resendVerification()}>
                Renvoyer l&apos;e-mail de confirmation
              </Button>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted">La confirmation par e-mail sera activée prochainement.</p>
        )}
        {features.email ? <CorrigerEmail actuel={me.user.email} /> : null}
      </Card>
      <ChangerMotDePasse />
      <Button variant="secondary" pending={leaving} onClick={() => void signOut()}>
        Se déconnecter
      </Button>
    </>
  );
}

/**
 * CORRIGER SON E-MAIL (Greg, 26 décembre 2026) : la nouvelle adresse reçoit un lien ; l'ancienne reste active tant qu'il
 * n'est pas ouvert, puis les demandes qui attendaient partent toutes seules.
 */
function CorrigerEmail({ actuel }: { actuel: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [adresse, setAdresse] = useState("");
  const [envoyeA, setEnvoyeA] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    const nouvelle = adresse.trim().toLowerCase();
    if (nouvelle === actuel.toLowerCase()) return setRefus("C'est déjà ton adresse.");
    setPending(true);
    setRefus(null);
    try {
      await api("/v1/auth/change-email", { method: "POST", body: { newEmail: nouvelle, callbackURL: "/" } });
      setEnvoyeA(nouvelle);
    } catch (err) {
      setRefus(err instanceof ApiError && err.status === 429 ? "Trop d'essais. Réessaie dans une heure." : err instanceof ApiError && err.status === 400 ? "Vérifie cette adresse : elle n'est pas correcte." : messageErreur(err));
    } finally {
      setPending(false);
    }
  }
  if (envoyeA)
    return (
      <div role="status" className="flex flex-col gap-1 rounded-xl bg-ground p-3 text-[15px]">
        <p className="font-semibold">
          Lien envoyé à <span className="break-all">{envoyeA}</span>. Ouvre-le pour confirmer.
        </p>
        <p className="text-muted">En attendant, {actuel} reste ton adresse. Rien reçu ? Regarde tes spams : l&apos;adresse est peut-être mal tapée, ou déjà utilisée par un autre compte.</p>
        <button type="button" onClick={() => setEnvoyeA(null)} className="min-h-11 self-start font-semibold underline underline-offset-4">
          Changer cette adresse
        </button>
      </div>
    );
  if (!ouvert)
    return (
      <button type="button" onClick={() => setOuvert(true)} className="min-h-11 self-start text-[15px] font-semibold underline underline-offset-4">
        Corriger mon e-mail
      </button>
    );
  return (
    <form onSubmit={(e) => void envoyer(e)} className="flex flex-col gap-2">
      <label htmlFor="nouvel-email" className="text-[15px] font-semibold">
        Ta nouvelle adresse e-mail
      </label>
      <input id="nouvel-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={adresse} onChange={(e) => (setAdresse(e.target.value), setRefus(null))} aria-invalid={!!refus} aria-describedby="nouvel-email-aide" className="min-h-12 rounded-xl border border-line bg-surface px-4 text-[16px]" />
      <p id="nouvel-email-aide" role={refus ? "alert" : undefined} className={`text-[14px] ${refus ? "font-semibold text-danger" : "text-muted"}`}>
        {refus ?? "On t'envoie un lien pour la confirmer. Jusque-là, rien ne change."}
      </p>
      <Button type="submit" variant="secondary" pending={pending} disabled={!adresse.trim()} className="self-start">
        Envoyer le lien
      </Button>
    </form>
  );
}

/** Plusieurs entreprises : le choix de l'entreprise active (repris de l'ancien Profil). */
function ChoixEntreprise() {
  const { me, company, chooseCompany } = useSession();
  return (
    <Card className="flex flex-col gap-2 p-4">
      <span className="text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">ENTREPRISE</span>
      {me.companies.length > 1 ? (
        <div role="radiogroup" aria-label="Entreprise active" className="flex flex-col gap-2">
          {me.companies.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={c.id === company?.id}
              onClick={() => chooseCompany(c.id)}
              className={`min-h-12 rounded-2xl px-4 text-left font-bold ${c.id === company?.id ? "bg-ink text-white" : "bg-ground"}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : (
        <span className="text-[15px] font-bold">{company?.name}</span>
      )}
    </Card>
  );
}

/** Aide et contact : les réponses courtes de l'aide (les mêmes que le « ? »), l'adresse de contact et les pages légales. */
function Aide() {
  return (
    <>
      <Card className="flex flex-col gap-4 p-4">
        {Object.values(AIDES).map((a) => (
          <section key={a.titre} aria-label={a.titre} className="flex flex-col gap-1">
            <h2 className="text-[15px] font-bold">{a.titre}</h2>
            {a.lignes.filter(Boolean).map((l) => (
              <p key={l} className="text-[14px] leading-snug text-muted">
                {l}
              </p>
            ))}
          </section>
        ))}
        {/* Le même texte que « Comment ça marche » de Groupés (Greg, 15 décembre 2026) ; ici, les réglages par défaut. */}
        <section aria-label="Achats groupés" className="flex flex-col gap-2">
          <h2 className="text-[15px] font-bold">Achats groupés</h2>
          <EtapesCommentCaMarche minimum={MINIMUM_ARTISANS_DEFAUT} delaiJoursOuvres={REGLAGES_SESSIONS_DEFAUT.delaiNegocesJoursOuvres} />
        </section>
      </Card>
      <a href={`mailto:${EDITEUR.contact}`} className="pressable flex min-h-14 items-center gap-3 rounded-xl bg-surface px-4 shadow-card">
        <Mail size={20} aria-hidden="true" className="text-muted" />
        <span className="flex grow flex-col">
          <span className="text-[16px] font-semibold">Nous écrire</span>
          <span className="text-[13px] text-muted">{EDITEUR.contact}</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="text-muted" />
      </a>
      <nav aria-label="Pages légales" className="flex flex-wrap gap-x-4 gap-y-1">
        {PAGES_LEGALES.map((p) => (
          <Link key={p.href} href={p.href} className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-text">
            {p.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
