import type { Metadata } from "next";
import Link from "next/link";
import { LiensLegaux } from "@/components/legal";
import { ReponseAnnee, TarifsFormules } from "@/components/tarifs-formules";
import { ButtonLink } from "@/components/ui";
import { NOM_APP } from "@/lib/nom";
import { TARIFS } from "../../../../../../packages/domain/src/groupe/tarifs";

// Référencement (Greg, 28 novembre 2026) : un titre qui dit les trois formules, sans « Mobiiz » en double ; adresse canonique.
export const metadata: Metadata = {
  title: { absolute: `Tarifs : Gratuit et Pro · ${NOM_APP}` },
  description: TARIFS.enUneLigne,
  alternates: { canonical: "/tarifs" },
};

/**
 * LA PAGE TARIFS (Greg, 27 octobre 2026, 2e message, point 34 ; RÈGLE CHANGÉE le 28 novembre 2026, offre de lancement) :
 * Gratuit (tout l'outil, achats groupés compris, 3 analyses offertes) et Pro (19,90 € HT par mois pendant l'offre de
 * lancement, prix normal 29,90 € barré, prix garanti tant que l'abonné le reste). Pro Max est masqué au lancement.
 * Avant (15 novembre) : Gratuit, Pro 29 € et Pro Max 49 €, la commande groupée réservée à Pro après la première.
 * Aucun nombre d'analyses par mois n'est dit : la limite d'usage est dite en une phrase, sans chiffre. Les mots et les prix
 * viennent de `TARIFS` et `OFFRES` (domaine), les mêmes que la landing et l'app. Avant : Découverte, Essentiel, Pro.
 */
const PHRASE_TARIFS = TARIFS.enUneLigne;

const ETAPES = [
  { titre: "Commence gratuitement", texte: "Inscription en deux minutes, sans carte bancaire." },
  { titre: "Rejoins les achats groupés", texte: "Ton besoin rejoint ceux des artisans de ton métier dans ton département. C'est gratuit." },
  { titre: "Passe à Pro quand ça te sert", texte: "Au mois ou à l'année, sans engagement. Sinon, tu restes en Gratuit : tes listes, tes négoces et les achats groupés restent à toi." },
] as const;

const FAQ = [
  // La réponse du domaine répond à « C'est gratuit ? » (« Oui : … ») ; ici la question est « Qu'est-ce qui… », sans « Oui ».
  { q: "Qu'est-ce qui est gratuit ?", r: TARIFS.question.r.replace(/^Oui : (.)/, (_, l: string) => l.toUpperCase()) },
  { q: "Qu'est-ce que Pro ajoute ?", r: "L'accès complet : Mobiiz lit tes devis et ta voix et prépare ta liste, ton site en ligne, tout l'historique de « Mes prix », et chaque nouvelle fonction. Rien n'est jamais facturé en plus de l'abonnement." },
  { q: "Que veut dire « prix garanti » ?", r: "Si tu t'abonnes pendant l'offre de lancement, ton prix est garanti tant que ton abonnement reste actif, c'est-à-dire sans interruption. Si tu résilies puis reviens plus tard, c'est le prix du moment qui s'applique." },
  TARIFS.limite,
  // Recette du 13 novembre 2026 (G1) : l'année (deux mois offerts), au prix de l'offre en cours (lu au serveur).
  { q: TARIFS.annee.q, r: <ReponseAnnee /> },
  // G8 : « Mes prix » en Gratuit ne garde que trois mois, la page Tarifs le dit.
  { q: "Je retrouve mes anciens prix ?", r: "Oui, dans « Mes prix ». En Gratuit, tu vois les prix reçus sur les trois derniers mois ; avec Pro, tu vois tout ton historique." },
  { q: "Un gros devis compte double ?", r: "Parmi tes 3 analyses offertes, un devis de plus de 150 lignes compte pour 2 ; tu le vois avant que l'analyse parte. Un devis de plus de 20 pages n'est pas analysé." },
  { q: "Comment je résilie ?", r: "En deux clics dans « Mon abonnement ». Tu gardes l'accès jusqu'à la fin de la période payée, puis rien n'est plus prélevé. Tu peux annuler ta résiliation jusqu'à cette date." },
  { q: "Est-ce que j'ai des factures ?", r: "Oui, une à chaque paiement, émise par BATI INVEST, avec la TVA. Elles sont toutes dans « Mes factures »." },
  { q: "Un achat groupé, ça m'engage à quoi ?", r: "À rien. Tu ajoutes ton besoin, tu reçois l'offre d'un négoce, livraison comprise, et tu décides : tu commandes directement chez lui, ou non." },
] as const satisfies readonly { q: string; r: React.ReactNode }[];

/**
 * LA DA DE LA LANDING (Greg, 31 octobre 2026, soir : « pas belle avec le marron, classe et premium en conservant la DA ») :
 * noir profond, ivoire, jaune Mobiiz en accent seul ; cartes en verre sombre à filet fin, prix en grand ; une lueur jaune
 * très douce derrière le titre. Les mots et les prix restent ceux du domaine.
 */
export default function TarifsPage() {
  const h2 = "font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] text-[#FBF8F3] sm:text-[48px]";
  const carte = "rounded-[24px] border border-white/[0.08] bg-gradient-to-b from-white/[0.055] to-white/[0.015] shadow-[0_30px_70px_rgba(0,0,0,0.45)]";
  const [avant, apres] = PHRASE_TARIFS.split(" : ");
  return (
    <div className="relative overflow-x-clip bg-[#0C0A08]">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(254,210,6,0.1),rgba(254,210,6,0))] blur-2xl" />
      <main className="relative mx-auto flex w-full max-w-5xl flex-col gap-16 px-4 pt-8 pb-16 sm:gap-24 sm:px-6 sm:pt-16">
        <section aria-labelledby="tarifs" className="flex flex-col gap-5">
          <span className="text-[13px] font-extrabold tracking-[0.18em] text-accent uppercase">Simple et sans engagement</span>
          <h1 id="tarifs" className="font-display text-[52px] leading-[0.95] font-extrabold tracking-[-0.045em] text-[#FBF8F3] sm:text-[80px]">
            Tarifs
          </h1>
          <p className="max-w-[40ch] text-[19px] leading-[1.5] text-[#FBF8F3]/75 sm:text-[22px]">
            <strong className="font-extrabold text-accent">{avant} :</strong> {apres}
          </p>
          {/* Recette « public » (25 décembre 2026) : un bouton d'action dès le haut de la page, le même que sur l'accueil
              (avant : le seul bouton était tout en bas, à plusieurs écrans de défilement). */}
          <ButtonLink href="/commencer" variant="accent" className="min-h-14 self-start rounded-full px-9 text-[16px] shadow-[0_18px_45px_rgba(254,210,6,0.25)]">
            Essayer gratuitement
          </ButtonLink>
        </section>

        <TarifsFormules />

        <section aria-label="Les trois étapes">
          <ol className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-5">
            {ETAPES.map((e, i) => (
              <li key={e.titre} className={`flex flex-col gap-4 p-6 sm:p-7 ${carte}`}>
                <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full bg-accent font-display text-[19px] font-extrabold text-[#0C0A08] tabular-nums shadow-[0_0_30px_rgba(254,210,6,0.35)]">
                  {i + 1}
                </span>
                <div className="flex flex-col gap-2">
                  <h2 className="text-[20px] leading-snug font-extrabold tracking-[-0.02em] text-[#FBF8F3]">{e.titre}</h2>
                  <p className="text-[15.5px] leading-relaxed text-[#FBF8F3]/65">{e.texte}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="negoces" className="relative flex flex-col gap-3 overflow-hidden rounded-[28px] bg-accent p-7 text-[#0C0A08] sm:p-12">
          <span aria-hidden="true" className="absolute -right-16 -bottom-20 h-56 w-56 rounded-full bg-[#0C0A08]/10" />
          <h2 id="negoces" className="relative font-display text-[34px] leading-[1.05] font-extrabold tracking-[-0.035em] sm:text-[48px]">
            Gratuit pour les négoces
          </h2>
          <p className="relative max-w-[52ch] text-[17px] leading-relaxed">Une liste propre, prête à chiffrer ligne par ligne, et des demandes de prix regroupées sur lesquelles vous positionner. Sans abonnement, sans engagement.</p>
        </section>

        <section aria-labelledby="faq" className="grid grid-cols-1 gap-8 md:grid-cols-[0.8fr_1.2fr] md:gap-12">
          <h2 id="faq" className={h2}>
            Questions
          </h2>
          <dl className="flex flex-col divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {FAQ.map((f) => (
              <div key={f.q} className="flex flex-col gap-2 py-5">
                <dt className="text-[17px] font-bold text-[#FBF8F3]">{f.q}</dt>
                <dd className="text-[15.5px] leading-relaxed text-[#FBF8F3]/65">{f.r}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="flex flex-col items-center gap-4 text-center">
          <ButtonLink href="/commencer" variant="accent" className="min-h-14 rounded-full px-9 text-[16px] shadow-[0_18px_45px_rgba(254,210,6,0.25)]">
            Commencer gratuitement
          </ButtonLink>
          <Link href="/" className="min-h-11 content-center text-[15px] font-semibold text-[#FBF8F3]/60 underline underline-offset-4 hover:text-[#FBF8F3]">
            Retour à l&apos;accueil
          </Link>
        </section>

        <footer className="border-t border-white/[0.08] pt-8">
          <LiensLegaux clair />
        </footer>
      </main>
    </div>
  );
}
