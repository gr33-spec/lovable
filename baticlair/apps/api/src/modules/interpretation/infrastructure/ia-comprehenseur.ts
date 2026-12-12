import { COMPREHENSION_SYSTEM, PROMPT_DICTEE_SYSTEME, dossierDeLaFiche, type ComprehensionWire, type VueDeFiche } from "@baticlair/domain";
import { z } from "zod";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { FabriqueIa, LecteurIa } from "../../../platform/ai/lecteur-ia.js";
import { ETIQUETTE_COMPREHENSION, ETIQUETTE_DICTEE, type Comprehenseur } from "../application/comprehension.service.js";

const modification = z.object({
  type: z.enum(["donnee", "mesure", "mots", "ajouter", "retirer", "retirer_article", "quantite_article"]),
  cle: z.string().max(200),
  valeur: z.string().max(200),
  unite: z.string().max(20),
  element: z.string().max(80),
  quantite: z.string().max(20),
  mots: z.string().max(200),
  texte: z.string().max(300),
  article: z.string().max(300),
});

export const comprehensionSchema = z.object({
  modifications: z.array(modification).max(12),
  doute: z.object({ question: z.string().max(300), boutons: z.array(z.object({ label: z.string().max(80), modifications: z.array(modification).max(6) })).max(4) }),
});

/** La fiche chantier par l'IA : la fiche et la phrase seules (jamais un nom de client ni un document). */
export class IaComprehenseur implements Comprehenseur {
  readonly provider: string;
  private readonly reader: LecteurIa;

  constructor(ia: FabriqueIa, model: string) {
    this.reader = ia({ model, effort: "low" });
    this.provider = this.reader.provider;
  }

  comprendre(vue: VueDeFiche, phrase: string): Promise<ReadAttempt<ComprehensionWire>> {
    return this.reader.read({
      system: COMPREHENSION_SYSTEM,
      schema: comprehensionSchema,
      document: { numberedText: dossierDeLaFiche(vue, phrase), imagePdf: null, imagePages: [] },
      documentName: "fiche chantier et phrase de l'artisan",
      tag: ETIQUETTE_COMPREHENSION,
    }) as Promise<ReadAttempt<ComprehensionWire>>;
  }

  /** La dictée seule (jamais un nom de client ni un document) ; le modèle la récrit, le code vérifie ses nombres. */
  remettreAuPropre(texte: string): Promise<ReadAttempt<{ texte: string }>> {
    return this.reader.read({
      system: PROMPT_DICTEE_SYSTEME,
      schema: z.object({ texte: z.string().max(2400) }),
      document: { numberedText: `Ce que l'artisan a dicté (texte brut de la reconnaissance vocale) :\n${texte}`, imagePdf: null, imagePages: [] },
      documentName: "dictée de l'artisan",
      tag: ETIQUETTE_DICTEE,
    }) as Promise<ReadAttempt<{ texte: string }>>;
  }
}
