/**
 * Données structurées de Mobiiz (Greg, 28 novembre 2026, référencement) : `Organization` et `WebSite`, seulement sur la
 * landing. Rien que des faits visibles ailleurs sur le site (nom, éditeur des mentions légales, adresse de contact, logo) :
 * aucun avis, aucune note, aucune promesse. Google s'en sert pour le nom du site et le logo dans ses résultats. Aucun
 * import : lu par la landing et par le test `scripts/indexation.test.mjs`.
 */
export interface DonneesLanding {
  nom: string;
  editeur: string;
  email: string;
  accroche: string;
  description: string;
  /** Les questions de la landing, mot pour mot (`FAQPage`). */
  faq?: readonly { q: string; r: string }[];
}

export function donneesOrganisation(origine: string, d: DonneesLanding) {
  const racine = `${origine}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${racine}#organisation`,
        name: d.nom,
        legalName: d.editeur,
        url: racine,
        logo: `${origine}/marque/icone-1024.png`,
        email: d.email,
        slogan: d.accroche,
        areaServed: "FR",
      },
      {
        // L'application elle-même (Greg, 8 décembre 2026, référencement de lancement ; RÈGLE CHANGÉE le 12 décembre 2026 :
        // avant `WebApplication` → `SoftwareApplication` ; RÈGLE CHANGÉE le même jour : les prix ne sont plus sur la landing,
        // donc plus d'`Offer` ici). Jamais une note ni un avis.
        "@type": "SoftwareApplication",
        "@id": `${racine}#application`,
        name: d.nom,
        url: racine,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, iPhone, Android",
        inLanguage: "fr-FR",
        description: d.description,
        audience: { "@type": "BusinessAudience", audienceType: "Artisans du bâtiment" },
        publisher: { "@id": `${racine}#organisation` },
      },
      {
        "@type": "WebSite",
        "@id": `${racine}#site`,
        name: d.nom,
        url: racine,
        inLanguage: "fr-FR",
        publisher: { "@id": `${racine}#organisation` },
      },
      ...(d.faq?.length
        ? [
            {
              "@type": "FAQPage",
              "@id": `${racine}#questions`,
              mainEntity: d.faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.r } })),
            },
          ]
        : []),
    ],
  };
}
