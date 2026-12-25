import { Packs } from "@baticlair/domain";
import type { ReadAttempt } from "../../../platform/ai/document-reader.js";
import type { LecteurIa } from "../../../platform/ai/lecteur-ia.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { notFound } from "../../../platform/errors/domain-error.js";
import type { ReglagePacks } from "../../../platform/reglages/reglage-packs.js";
import type { BudgetInterpretation } from "../../interpretation/index.js";
import type { TenantContext } from "../../tenancy/index.js";

export const TACHE_PACKS = "packs_remplissage";
export const TACHE_PACKS_DOCUMENT = "packs_document";

export interface DocumentDePack {
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
  bytes: Uint8Array;
}

export interface ReponseDePack {
  fiche: Packs.FichePacks;
  reponse: string;
  question: Packs.QuestionDePack | null;
  liste: Packs.ListeDePacks;
  /** Qui a lu la phrase : « bouton » (réponse directe, zéro IA), « ia », ou « code » (IA éteinte, en panne ou plafond atteint). */
  lecteur: "bouton" | "ia" | "code";
}

/**
 * LES PACKS MÉTIER, CÔTÉ SERVEUR. Rien n'est enregistré : la fiche vit dans l'écran d'essai et revient à chaque tour (aucune
 * table, aucune migration). L'IA ne fait que remplir ; `appliquerLeTour` revalide tout et le moteur calcule.
 * CACHÉ : chaque appel vérifie l'interrupteur et le compte de test ; sinon 404, comme si la route n'existait pas.
 */
export class PacksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reglage: ReglagePacks,
    private readonly lecteur: LecteurIa | null,
    private readonly budget: BudgetInterpretation | null,
    private readonly budgetDocument: BudgetInterpretation | null,
    private readonly journal: (e: { lecteur: string; refus: number; status?: string }) => void = () => undefined,
  ) {}

  /** Le compte voit-il les packs ? Fermé par défaut ; l'e-mail doit être vérifié et dans la liste des comptes de test. */
  async visible(tenant: Pick<TenantContext, "userId">): Promise<boolean> {
    const ouverture = await this.reglage.ouverture();
    if (!ouverture.actif) return false;
    const user = await this.prisma.user.findUnique({ where: { id: tenant.userId }, select: { email: true, emailVerified: true } });
    return Packs.packsVisibles(ouverture, { email: user?.email, emailVerifie: user?.emailVerified === true });
  }

  /** 404 pour tout compte qui n'est pas un compte de test : rien ne dit qu'un métier caché existe. */
  async exiger(tenant: Pick<TenantContext, "userId">): Promise<void> {
    if (!(await this.visible(tenant))) throw notFound("Route");
  }

  catalogue(): { id: string; nom: string; accueil: string; ouvrages: { id: string; libelle: string }[] }[] {
    return Packs.PACKS.map((p) => ({ id: p.id, nom: p.nom, accueil: p.accueil, ouvrages: p.ouvrages.map((o) => ({ id: o.id, libelle: o.libelle })) }));
  }

  async tour(tenant: TenantContext, ficheRecue: Packs.FichePacks, message: string, document: string | null = null): Promise<ReponseDePack> {
    await this.exiger(tenant);
    const fiche = ficheSaine(ficheRecue);
    const direct = document ? null : Packs.lireSansIa(Packs.PACKS, fiche, message);
    if (direct) return this.rendre(Packs.appliquerLeTour(Packs.PACKS, fiche, message, direct), "bouton");
    const parIa = await this.remplirParLIa(tenant, fiche, message, document);
    const texte = document ? `${message}\n${document}` : message;
    if (parIa) return this.rendre(Packs.appliquerLeTour(Packs.PACKS, fiche, message, Packs.affinerLeRemplissage(Packs.PACKS, fiche, texte, parIa), document), "ia");
    return this.rendre(Packs.appliquerLeTour(Packs.PACKS, fiche, message, Packs.remplirParLeCode(Packs.PACKS, fiche, texte), document), "code");
  }

  /** Une photo (croquis coté, liste écrite) ou un devis PDF ajouté en route : l'IA le recopie, puis c'est un tour comme un autre. */
  async document(tenant: TenantContext, fiche: Packs.FichePacks, doc: DocumentDePack, message: string): Promise<ReponseDePack & { lu: boolean }> {
    await this.exiger(tenant);
    const texte = await this.lireLeDocument(tenant, doc);
    if (!texte) {
      const saine = ficheSaine(fiche);
      return { fiche: saine, reponse: "Je n'arrive pas à lire ce document pour l'instant. Dis-moi ce qu'il y a dessus, je continue avec toi.", question: saine.attente ? Packs.questionDe(Packs.PACKS, saine, saine.attente) : null, liste: Packs.calculerLaListe(Packs.PACKS, saine), lecteur: "code", lu: false };
    }
    return { ...(await this.tour(tenant, fiche, message || "Voici un document.", texte)), lu: true };
  }

  private rendre(t: Packs.TourDePack, lecteur: ReponseDePack["lecteur"]): ReponseDePack {
    this.journal({ lecteur, refus: t.refus.length });
    return { fiche: t.fiche, reponse: t.reponse, question: t.question, liste: t.liste, lecteur };
  }

  private async remplirParLIa(tenant: TenantContext, fiche: Packs.FichePacks, message: string, document: string | null): Promise<Packs.Remplissage | null> {
    if (!this.lecteur || !this.budget || !(await this.budget.autorise())) return null;
    let attempt: ReadAttempt<Packs.RemplissageIa> | null = null;
    try {
      attempt = (await this.lecteur.read({
        system: Packs.systemeDeRemplissage(Packs.PACKS),
        schema: Packs.remplissageIaSchema,
        document: { numberedText: Packs.messageDeRemplissage(Packs.PACKS, fiche, message, document), imagePdf: null, imagePages: [] },
        documentName: "tour de conversation",
        tag: Packs.PACKS_PROMPT,
      })) as ReadAttempt<Packs.RemplissageIa>;
    } catch {
      attempt = null;
    }
    await this.budget.enregistrer({ companyId: tenant.companyId, userId: tenant.userId, attempt, provider: this.lecteur.provider }).catch(() => undefined);
    return attempt?.status === "success" && attempt.output ? Packs.remplissageDeLIa(attempt.output) : null;
  }

  private async lireLeDocument(tenant: TenantContext, doc: DocumentDePack): Promise<string | null> {
    if (!this.lecteur || !this.budgetDocument || !(await this.budgetDocument.autorise())) return null;
    let attempt: ReadAttempt<{ texte: string }> | null = null;
    try {
      attempt = (await this.lecteur.read({
        system: Packs.SYSTEME_DE_DOCUMENT,
        schema: Packs.documentIaSchema,
        document: doc.mediaType === "application/pdf" ? { numberedText: "", imagePdf: doc.bytes, imagePages: [] } : { numberedText: "", imagePdf: null, imagePages: [], images: [{ mediaType: doc.mediaType, bytes: doc.bytes }] },
        documentName: "document ajouté par l'artisan",
        tag: Packs.PACKS_PROMPT_DOCUMENT,
      })) as ReadAttempt<{ texte: string }>;
    } catch {
      attempt = null;
    }
    await this.budgetDocument.enregistrer({ companyId: tenant.companyId, userId: tenant.userId, attempt, provider: this.lecteur.provider }).catch(() => undefined);
    const texte = attempt?.status === "success" ? (attempt.output?.texte ?? "").trim() : "";
    return texte && !/RIEN DE LISIBLE/i.test(texte) ? texte.slice(0, 6000) : null;
  }
}

/** La fiche revient de l'écran : on ne garde que ce que les packs connaissent (jamais un ouvrage ou une clé inventés côté client). */
export function ficheSaine(f: Packs.FichePacks): Packs.FichePacks {
  const ouvrages = f.ouvrages.flatMap((o) => {
    const def = Packs.ouvrageDuPack(Packs.PACKS, o.pack, o.ouvrage);
    if (!def) return [];
    const cles = new Set(def.champs.map((c) => c.cle));
    const donnees: Record<string, number | string> = {};
    for (const [cle, v] of Object.entries(o.donnees)) {
      const champ = def.champs.find((c) => c.cle === cle);
      if (!champ) continue;
      if (champ.type === "nombre" ? typeof v === "number" && Number.isFinite(v) && v >= 0 : champ.type === "texte" ? typeof v === "string" && v.trim().length > 0 && v.length <= 60 : (champ.choix ?? []).some((c) => c.valeur === v)) donnees[cle] = v;
    }
    return [{ n: o.n, pack: o.pack, ouvrage: o.ouvrage, ...(o.nom ? { nom: o.nom.slice(0, 60) } : {}), donnees, inconnus: o.inconnus.filter((c) => cles.has(c)), confirmes: o.confirmes.filter((c) => cles.has(c)) }];
  });
  const numeros = new Set(ouvrages.map((o) => o.n));
  const a = f.attente;
  const attente = !a ? null : a.genre === "travaux" ? a : numeros.has(a.n) ? a : null;
  const suivant = Math.max(f.suivant, 1, ...ouvrages.map((o) => o.n + 1), ...f.lignes.map((l) => l.n + 1));
  return { ouvrages, lignes: f.lignes.map((l) => ({ n: l.n, mots: l.mots.slice(0, 120), quantite: l.quantite, unite: l.unite })), attente, ...(f.doutes?.length ? { doutes: f.doutes.filter((d) => numeros.has(d.n)) } : {}), suivant };
}
