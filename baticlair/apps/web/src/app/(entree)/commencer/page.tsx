"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, MailCheck } from "lucide-react";
import { CarteFrance } from "@/components/onboarding/carte-france";
import { Turnstile, TURNSTILE_ACTIF } from "@/components/turnstile";
import { Button, ErrorNotice, Field } from "@/components/ui";
import { api, ApiError, newActionKey, setActiveCompanyId } from "@/lib/api";
import { VERSION_CGU } from "@/lib/legal";
import { metierInscription, METIERS_INSCRIPTION, type MetierInscription } from "@/lib/metiers-inscription";
import { choisirDepartement as retenirDepartement } from "@/lib/regions/departement-choisi";
import { PHRASE_METIER_FERME } from "../../../../../../packages/domain/src/inscription/essai";
import { portableValide } from "../../../../../../packages/domain/src/groupe/identite-artisan";
import { PHRASE_TELEPHONE_SMS } from "../../../../../../packages/domain/src/groupe/securite-groupe";
import { garderInvitation, suivreInvitationGardee } from "@/lib/invitation-gardee";
import { garderInscription, lireInscription, oublierInscription } from "@/lib/inscription-gardee";
import { codeInvitationValide, CONSENTEMENT_LISTE_ATTENTE, estOuvert, publicDe } from "../../../../../../packages/domain/src/inscription/liste-attente";


/**
 * LE NOUVEL ONBOARDING, « ESSAIE D'ABORD » (Greg, 19 novembre 2026 ; RÈGLE CHANGÉE : avant, « Commencer » menait à un
 * formulaire nom, entreprise, métier, e-mail, mot de passe) :
 *   1. la carte de France : il touche sa région, puis son département (zoom animé, retour à la France possible) ;
 *   2. son métier, « Couvreur » en premier, jamais choisi d'office ; un métier pas encore ouvert entre aussi (« Mobiiz démarre avec les couvreurs », liste d'attente d'office) ;
 *   3. juste avant le premier essai : le nom de l'entreprise, l'e-mail, le mot de passe choisi et le portable (Greg, 8 décembre 2026 ; avant : e-mail et portable seuls, mot de passe aléatoire) ;
 *   4. l'e-mail à vérifier, comme avant (il protège les analyses), puis le nouveau quantitatif.
 * Le SIRET n'est demandé qu'au moment d'envoyer aux négoces, de grouper ou de commander. Le compte n'a pas de mot de
 * passe choisi : un mot de passe aléatoire, jamais montré, et « Mot de passe oublié » pour se reconnecter ailleurs.
 * L'ancienne inscription (`/inscription`) reste en place, plus liée depuis la landing.
 */
type Etape = "carte" | "metier" | "compte" | "email";
/** Combien de temps on attend la réponse « déjà un compte ? » avant de montrer la carte (réseau lent, 3G). */
const ATTENTE_COMPTE_MS = 6000;
/** Le bouton « Continuer » du métier ne répond pas pendant ce temps après l'arrivée sur l'écran (double toucher). */
const GARDE_DOUBLE_TOUCHER_MS = 600;
// ONBOARDING AVANT TOUT (Greg, 8 décembre 2026 ; avant : le nouveau quantitatif, et l'onboarding par-dessus) : l'e-mail
// confirmé mène à l'accueil, où l'onboarding s'ouvre avant tout autre écran ; son dernier écran propose le premier quantitatif.
const APRES_VERIFICATION = "/";

export default function Commencer() {
  const router = useRouter();
  const [etape, setEtape] = useState<Etape>("carte");
  const [departement, setDepartement] = useState<{ code: string; nom: string } | null>(null);
  // RÈGLE CHANGÉE (Greg, 11 décembre 2026, retour d'un artisan : « l'écran du métier est passé tout seul ») : avant,
  // « Couvreur » était choisi d'office, un double toucher sur « Continuer » de la carte passait le métier, et la réponse
  // tardive « déjà un compte » (réseau lent) emmenait l'artisan ailleurs depuis l'écran du métier. Maintenant : aucun métier
  // d'office (sauf celui de l'adresse, `?metier=`, et alors l'écran du métier ne s'affiche pas) ; un choix explicite pour
  // continuer ; « Continuer » ignoré un court instant à l'arrivée ; un compte déjà connu ne voit jamais ces écrans.
  const [metier, setMetier] = useState<string | null>(null);
  const [metierDeLAdresse, setMetierDeLAdresse] = useState(false);
  const [connu, setConnu] = useState<"attente" | "nouveau">("attente");
  const [email, setEmail] = useState("");
  const [visibles, setVisibles] = useState<readonly string[] | null>(null);

  // Déjà connecté avec son entreprise (son métier est connu) : l'app directement, sans jamais montrer la carte ni le
  // métier. Les écrans n'apparaissent qu'une fois la réponse arrivée ; au-delà de 6 secondes (réseau très lent), la carte
  // s'affiche et la réponse tardive est ignorée : on ne quitte jamais un écran sans l'avoir choisi.
  useEffect(() => {
    const c = new AbortController();
    const limite = window.setTimeout(() => {
      c.abort();
      setConnu("nouveau");
    }, ATTENTE_COMPTE_MS);
    api<{ companies: unknown[] }>("/v1/me", { signal: c.signal }).then(
      (me) => {
        window.clearTimeout(limite);
        if (me.companies.length) router.replace("/");
        else setConnu("nouveau");
      },
      () => {
        window.clearTimeout(limite);
        if (!c.signal.aborted) setConnu("nouveau");
      },
    );
    return () => {
      window.clearTimeout(limite);
      c.abort();
    };
  }, [router]);

  // RIEN N'EST PERDU (recette « nouvel artisan », 25 décembre 2026 ; avant : rafraîchir, ou revenir des CGU, remettait la
  // carte à vide) : le département et le métier sont relus du stockage de l'onglet (`lib/inscription-gardee`), l'étape de
  // l'historique du navigateur (elle survit au rafraîchissement). Relu avant que la carte s'affiche (« Un instant… »).
  useEffect(() => {
    const garde = lireInscription();
    const e = (window.history.state as { etapeCommencer?: Etape } | null)?.etapeCommencer;
    /* eslint-disable react-hooks/set-state-in-effect */
    if (garde.departement) setDepartement(garde.departement);
    if (garde.metier && metierInscription(garde.metier)) setMetier(garde.metier);
    // Sans le département gardé, on repart vraiment de la carte : sinon, toucher un département passait seul à l'étape d'après.
    if (garde.departement && (e === "metier" || e === "compte")) setEtape(e);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Le métier de l'adresse (pages par métier, `?metier=`) : déjà connu, son écran ne s'affiche pas.
  useEffect(() => {
    const m = metierInscription(new URLSearchParams(window.location.search).get("metier"));
    if (!m) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMetier(m.id);
    setMetierDeLAdresse(true);
  }, []);

  // Chantier 05 : arrivé par un lien d'invitation (« /commencer?invitation=… ») : le code est gardé 30 jours (`lib/invitation-gardee`).
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("invitation")?.trim().toLowerCase();
    if (!code || !codeInvitationValide(code)) return;
    garderInvitation(code);
  }, []);

  /**
   * RETOURS (Greg, 8 décembre 2026 ; avant : la flèche du navigateur quittait l'inscription et revenir remettait l'étape 1 à
   * vide) : chaque étape est une étape de l'historique ; le retour ramène à l'étape d'avant, avec ce qui était choisi. Après
   * la création du compte, l'écran « Vérifie ton e-mail » remplace l'étape (on ne revient pas au formulaire).
   */
  const allerA = (suivante: Etape, remplacer = false) => {
    const { feuille: _feuille, zoomCarte: _zoom, ...etat } = (window.history.state ?? {}) as Record<string, unknown>;
    void _feuille;
    void _zoom;
    if (remplacer) window.history.replaceState({ ...etat, etapeCommencer: suivante }, "");
    else window.history.pushState({ ...etat, etapeCommencer: suivante }, "");
    setEtape(suivante);
  };
  useEffect(() => {
    const retour = () => {
      const e = (window.history.state as { etapeCommencer?: Etape } | null)?.etapeCommencer ?? "carte";
      setEtape((avant) => (avant === "email" ? avant : e));
    };
    window.addEventListener("popstate", retour);
    return () => window.removeEventListener("popstate", retour);
  }, []);

  // Chaque étape remonte en haut de l'écran.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [etape]);

  const etapes: readonly Etape[] = metierDeLAdresse ? ["carte", "compte"] : ["carte", "metier", "compte"];
  // Une étape dont il manque le choix d'avant (stockage refusé, lien direct) : on repart de la carte, jamais d'un écran vide.
  const etapeVue: Etape = (etape === "metier" && !departement) || (etape === "compte" && !(departement && metier)) ? "carte" : etape;
  const numero = etapes.indexOf(etapeVue);
  const choisi = METIERS_INSCRIPTION.find((m) => m.id === metier) ?? null;
  if (connu === "attente")
    return (
      <p role="status" className="py-16 text-center text-[17px] font-semibold text-muted">
        Un instant…
      </p>
    );
  return (
    <>
      {numero >= 0 ? (
        <div className="flex items-center gap-3">
          {numero > 0 ? (
            <button
              type="button"
              onClick={() => window.history.back()}
              className="pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-4 text-[14px] font-semibold"
            >
              <ArrowLeft size={16} aria-hidden="true" /> Retour
            </button>
          ) : null}
          <p className="text-[13px] font-semibold tracking-wide text-muted uppercase" aria-live="polite">
            Étape {numero + 1} sur {etapes.length}
          </p>
        </div>
      ) : null}

      {etapeVue === "carte" ? (
        <section className="flex flex-col gap-4" aria-labelledby="t-carte">
          <h1 id="t-carte" className="text-[30px] leading-tight font-extrabold tracking-tight">
            On commence par chez toi.
          </h1>
          <CarteFrance
            onZoom={setVisibles}
            departement={departement?.code ?? null}
            onDepartement={(code, nom) => {
              setDepartement({ code, nom });
              garderInscription({ departement: { code, nom } });
              retenirDepartement(code);
            }}
          />
          {departement && visibles?.includes(departement.code) ? (
            <div className="mzo-barre">
              <p className="flex items-center gap-2 text-[16px] font-bold">
                <span className="mzo-coche" aria-hidden="true">
                  <Check size={14} strokeWidth={3} />
                </span>
                {departement.nom} ({departement.code})
              </p>
              <Button onClick={() => allerA(metierDeLAdresse ? "compte" : "metier")}>Continuer</Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {etapeVue === "metier" ? (
        <EtapeMetier
          metier={metier}
          onMetier={(id) => {
            setMetier(id);
            garderInscription({ metier: id });
          }}
          onContinuer={() => allerA("compte")}
          choisi={choisi}
        />
      ) : null}

      {etapeVue === "compte" && departement && metier ? (
        <EtapeCompte
          departement={departement.code}
          metier={metier}
          onFait={(e) => {
            oublierInscription();
            setEmail(e);
            allerA("email", true);
          }}
        />
      ) : null}

      {etapeVue === "email" ? <EtapeEmail email={email} /> : null}
    </>
  );
}

function EtapeMetier({
  metier,
  onMetier,
  onContinuer,
  choisi,
}: {
  metier: string | null;
  onMetier: (id: string) => void;
  onContinuer: () => void;
  choisi: MetierInscription | null;
}) {
  const [tous, setTous] = useState(false);
  // Le toucher qui a amené ici (« Continuer » de la carte, au même endroit) ne passe jamais cet écran.
  const [pret, setPret] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setPret(true), GARDE_DOUBLE_TOUCHER_MS);
    return () => window.clearTimeout(t);
  }, []);
  const [premier, ...autres] = METIERS_INSCRIPTION;
  const montres = tous ? autres : autres.filter((m, i) => i < 9 || m.id === metier);
  return (
    <section className="flex flex-col gap-4" aria-labelledby="t-metier">
      <h1 id="t-metier" className="text-[30px] leading-tight font-extrabold tracking-tight">
        Ton métier ?
      </h1>
      <button
        type="button"
        aria-pressed={metier === premier!.id}
        onClick={() => onMetier(premier!.id)}
        className={`pressable flex min-h-16 items-center gap-3 rounded-2xl border px-4 py-3 text-left ${metier === premier!.id ? "mzo-choisi" : "border-line bg-surface text-ink"}`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full border border-current" aria-hidden="true">
          {metier === premier!.id ? <Check size={16} strokeWidth={3} /> : null}
        </span>
        <span className="flex flex-col">
          <span className="text-[18px] font-extrabold">{premier!.nom}</span>
          <span className="text-[13px] opacity-75">{premier!.detail}</span>
        </span>
      </button>
      <p className="text-[13px] font-semibold text-muted">Ou un autre métier :</p>
      <div className="flex flex-wrap gap-2">
        {montres.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={metier === m.id}
            onClick={() => onMetier(m.id)}
            className={`pressable inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-[15px] font-semibold ${metier === m.id ? "mzo-choisi" : "border-line bg-surface text-ink"}`}
          >
            {metier === m.id ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : null}
            {m.nom}
          </button>
        ))}
        {!tous && autres.length > montres.length ? (
          <button
            type="button"
            onClick={() => setTous(true)}
            className="pressable inline-flex min-h-11 items-center rounded-full border border-dashed border-line px-4 text-[15px] font-semibold text-accent-text"
          >
            Voir les {autres.length - montres.length} autres
          </button>
        ) : null}
      </div>
      {choisi && !choisi.ouvert ? (
        <p role="status" className="mzo-rodage">
          {PHRASE_METIER_FERME}
        </p>
      ) : null}
      <div className="mzo-barre">
        <p className="text-[16px] font-bold">{choisi ? choisi.nom : "Choisis ton métier"}</p>
        <Button onClick={onContinuer} disabled={!pret || !choisi}>
          Continuer
        </Button>
      </div>
    </section>
  );
}

function EtapeCompte({ departement, metier, onFait }: { departement: string; metier: string; onFait: (email: string) => void }) {
  // Ce qui est tapé est gardé le temps de l'onglet (rafraîchir, précédent / suivant, détour par les CGU) ; le mot de passe,
  // lui, n'est JAMAIS gardé : il se retape. Cet écran ne s'affiche que dans le navigateur (après « Un instant… »).
  const [garde] = useState(lireInscription);
  const [nom, setNom] = useState(garde.nom ?? "");
  const [email, setEmail] = useState(garde.email ?? "");
  const [motDePasseSaisi, setMotDePasseSaisi] = useState("");
  const [telephone, setTelephone] = useState(garde.telephone ?? "");
  const [cgu, setCgu] = useState(garde.cgu ?? false);
  // Chantier 05 : la liste d'attente, sur un choix explicite (jamais cochée d'office), seulement si pas encore ouvert.
  const [prevenir, setPrevenir] = useState(garde.prevenir ?? false);
  useEffect(() => {
    garderInscription({ nom, email, telephone, cgu, prevenir });
  }, [nom, email, telephone, cgu, prevenir]);
  const enAttente = !estOuvert(metier, departement);
  // Un métier pas encore ouvert (Greg, 11 décembre 2026) : inscrit d'office sur la liste d'attente de son métier, l'écran le
  // dit ; un couvreur d'un département pas encore ouvert garde la case à cocher.
  const metierFerme = !metierInscription(metier)?.ouvert;
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [erreur, setErreur] = useState<ApiError | null>(null);
  const [faute, setFaute] = useState<"nom" | "email" | "motDePasse" | "portable" | null>(null);
  const compteCree = useRef(false);
  const cle = useRef(newActionKey());

  async function envoyer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    if (!nom.trim()) return setFaute("nom");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setFaute("email");
    if (motDePasseSaisi.length < 10) return setFaute("motDePasse");
    if (!portableValide(telephone)) return setFaute("portable");
    setFaute(null);
    setPending(true);
    try {
      if (!compteCree.current) {
        // RÈGLE CHANGÉE (Greg, 8 décembre 2026) : l'artisan choisit son mot de passe ici (avant : un mot de passe aléatoire,
        // jamais montré, et « Mot de passe oublié » pour revenir).
        await api("/v1/auth/sign-up/email", {
          method: "POST",
          body: { name: "", email: email.trim(), password: motDePasseSaisi, callbackURL: APRES_VERIFICATION },
          captcha,
        });
        compteCree.current = true;
      }
      const c = await api<{ id: string }>("/v1/companies", {
        method: "POST",
        body: { name: nom.trim(), trades: [metier], departement, telephone: telephone.trim(), parcours: "essai" },
        idempotencyKey: cle.current,
      });
      setActiveCompanyId(c.id);
      await api("/v1/me/cgu", { method: "POST", body: { version: VERSION_CGU } });
      if (metierFerme || (enAttente && prevenir)) await api("/v1/communaute/liste-attente", { method: "POST", body: { consentement: true } }).catch(() => undefined);
      await suivreInvitationGardee();
      // RÈGLE CHANGÉE (Greg, 7 décembre 2026) : le petit tour s'ouvre à la toute première connexion, avant le premier essai
      // (« On fait un essai ? » ouvre le quantitatif) ; avant, il était noté « vu » ici et ne s'ouvrait jamais.
      onFait(email.trim());
    } catch (x) {
      setErreur(x instanceof ApiError ? x : new ApiError("internal_error", 500));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="t-compte">
      <h1 id="t-compte" className="text-[30px] leading-tight font-extrabold tracking-tight">
        Et on essaie.
      </h1>
      <p className="text-[16px] leading-relaxed text-muted">
        Quatre infos, rien d&apos;autre. Ton SIRET ne te sera demandé qu&apos;au moment d&apos;envoyer une liste à tes négoces ou d&apos;entrer dans un groupé.
      </p>
      <form onSubmit={(e) => void envoyer(e)} className="flex flex-col gap-4" noValidate>
        {erreur ? <ErrorNotice error={erreur} /> : null}
        {erreur?.code === "USER_ALREADY_EXISTS" || erreur?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ? (
          <Link href="/connexion" className="font-semibold text-accent-text underline">
            Me connecter
          </Link>
        ) : null}
        <Field
          id="nom-entreprise"
          autoComplete="organization"
          label="Nom de ton entreprise"
          placeholder="Toitures Martin"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          error={faute === "nom" ? "Écris le nom de ton entreprise." : undefined}
          hint="Il s'affiche sur ton site, tes PDF et tes demandes aux négoces."
        />
        <Field
          id="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          label="Ton e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={faute === "email" ? "Vérifie ton adresse e-mail." : undefined}
          hint="Pour te connecter. On t'envoie un lien pour le vérifier."
        />
        <Field
          id="mot-de-passe"
          type="password"
          autoComplete="new-password"
          label="Choisis ton mot de passe"
          value={motDePasseSaisi}
          onChange={(e) => setMotDePasseSaisi(e.target.value)}
          error={faute === "motDePasse" ? "10 caractères au moins." : undefined}
          hint="10 caractères au moins. Tu t'en sers pour te connecter."
        />
        <Field
          id="portable"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          label="Ton portable"
          placeholder="06 12 34 56 78"
          value={telephone}
          onChange={(e) => setTelephone(e.target.value)}
          error={faute === "portable" ? "Il me faut un portable (06 ou 07)." : undefined}
          hint={`Pour que tes négoces puissent t'appeler. ${PHRASE_TELEPHONE_SMS}`}
        />
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[15px] leading-snug">
          <input type="checkbox" checked={cgu} onChange={(e) => setCgu(e.target.checked)} className="mt-0.5 size-6 shrink-0 rounded accent-accent" />
          {/* Les deux liens s'ouvrent dans un nouvel onglet (le formulaire reste là) ; l'interligne leur laisse à chacun sa
              ligne au doigt, sans qu'un lien recouvre l'autre (recette « nouvel artisan », 25 décembre 2026). */}
          <span className="leading-8">
            J&apos;accepte les{" "}
            <Link href="/cgu" target="_blank" rel="noopener" className="font-semibold text-accent-text underline">
              conditions générales d&apos;utilisation
            </Link>{" "}
            et la{" "}
            <Link href="/confidentialite" target="_blank" rel="noopener" className="font-semibold text-accent-text underline">
              politique de confidentialité
            </Link>
            .
          </span>
        </label>
        {metierFerme ? (
          <p className="text-[15px] leading-snug text-muted" data-testid="liste-attente-d-office">
            Tu es inscrit sur la liste d&apos;attente des {metierInscription(metier)?.pluriel ?? "artisans de ton métier"} : un e-mail dès que c&apos;est ouvert, et un lien pour te désinscrire.
          </p>
        ) : enAttente ? (
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-[15px] leading-snug">
            <input type="checkbox" checked={prevenir} onChange={(e) => setPrevenir(e.target.checked)} className="mt-0.5 size-6 shrink-0 rounded accent-accent" />
            <span>
              <strong>Préviens-moi quand Mobiiz ouvre pour {publicDe(metier, departement)}.</strong> {CONSENTEMENT_LISTE_ATTENTE.texte}
            </span>
          </label>
        ) : null}
        <Turnstile onToken={setCaptcha} />
        <Button type="submit" pending={pending} disabled={!cgu || (TURNSTILE_ACTIF && !captcha)}>
          Essayer Mobiiz
        </Button>
        <p className="text-center text-[15px]">
          Déjà un compte ?{" "}
          <Link href="/connexion" className="font-semibold text-accent-text">
            Se connecter
          </Link>
        </p>
      </form>
    </section>
  );
}

/** L'e-mail à vérifier : le lien ouvre le nouveau quantitatif ; cet écran suit tout seul quand c'est fait. */
function EtapeEmail({ email }: { email: string }) {
  const router = useRouter();
  const [renvoye, setRenvoye] = useState(false);
  useEffect(() => {
    let fini = false;
    const regarder = async () => {
      const me = await api<{ user: { emailVerified: boolean } }>("/v1/me").catch(() => null);
      if (!fini && me?.user.emailVerified) router.replace(APRES_VERIFICATION);
    };
    const id = window.setInterval(() => void regarder(), 3000);
    return () => {
      fini = true;
      window.clearInterval(id);
    };
  }, [router]);
  async function renvoyer() {
    await api("/v1/auth/send-verification-email", { method: "POST", body: { email, callbackURL: APRES_VERIFICATION } }).catch(() => undefined);
    setRenvoye(true);
  }
  return (
    <section className="flex flex-col gap-4" aria-labelledby="t-email">
      <span className="mzo-coche mzo-coche-grande" aria-hidden="true">
        <MailCheck size={26} />
      </span>
      <h1 id="t-email" className="text-[30px] leading-tight font-extrabold tracking-tight">
        Vérifie ton e-mail.
      </h1>
      <p className="text-[16px] leading-relaxed">
        On vient d&apos;envoyer un lien à <strong className="break-all">{email}</strong>. Ouvre-le : tu arrives sur ton accueil, et Mobiiz te montre en quelques écrans ce qu&apos;il fait pour toi.
      </p>
      <p className="text-[15px] text-muted">La vérification protège tes analyses de devis. Tu peux déjà saisir une liste à la main en attendant.</p>
      <Button variant="secondary" onClick={() => router.replace(APRES_VERIFICATION)}>
        Commencer sans attendre
      </Button>
      <button
        type="button"
        onClick={() => void renvoyer()}
        disabled={renvoye}
        className="min-h-11 self-start text-[15px] font-semibold text-accent-text underline disabled:no-underline disabled:opacity-70"
      >
        {renvoye ? "Lien renvoyé." : "Je n'ai rien reçu : renvoyer le lien"}
      </button>
      <p className="text-[13px] text-muted">
        Pour te reconnecter sur un autre appareil : « Mot de passe oublié » sur la page de connexion t&apos;envoie un lien.
      </p>
    </section>
  );
}
