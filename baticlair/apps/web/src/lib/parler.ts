import type { LigneDuTableau, QuestionDeMobiiz } from "@baticlair/domain";
import { getActiveCompanyId, type Quantitatif } from "@/lib/api";

/**
 * LE SEUL CHEMIN DE CE QUE DIT L'ARTISAN (`POST /v1/quantitatifs/parler`, Greg, 27 décembre 2026) : la réponse est une suite
 * d'événements, un objet JSON par ligne, lue au fil de l'eau. La conversation et les boutons du contrôle avant l'envoi passent ici.
 */
export type Evenement =
  | { type: "dit"; texte: string; /** La clé du son de cette phrase, quand il vient avec elle. */ son?: string }
  | { type: "son"; cle: string; pcm?: string; fin?: true }
  | { type: "ligne"; texte: string }
  | { type: "tableau"; lignes: LigneDuTableau[]; question: QuestionDeMobiiz | null; fini: boolean }
  | { type: "fin"; quantitatif: Quantitatif }
  | { type: "erreur"; raison: string; phrase: string };

export type CorpsParler = {
  id?: string;
  texte: string;
  canal?: "voix" | "texte";
  /** La voix de Mobiiz part avec sa phrase (événements « son »). */
  sonore?: boolean;
  touche?: { cle: string; valeur: string | null };
  ouvre?: boolean;
  projetId?: string;
  fil?: { de: "artisan" | "mobiiz"; texte: string }[];
};

/** Le serveur n'a pas pris la phrase : la phrase à montrer, écrite pour l'artisan. */
export class PhraseNonPassee extends Error {}

/** Envoie une phrase ou une réponse touchée ; `recevoir` : chaque événement, dès qu'il arrive. Lève `PhraseNonPassee` sur un refus. */
export async function parlerAuServeur(corps: CorpsParler, recevoir: (e: Evenement) => void): Promise<void> {
  const r = await fetch("/v1/quantitatifs/parler", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...(getActiveCompanyId() ? { "x-company-id": getActiveCompanyId()! } : {}) },
    body: JSON.stringify(corps),
  });
  if (!r.ok || !r.body) {
    const e = (await r.json().catch(() => null)) as { error?: { code?: string; details?: { phrase?: string } } } | null;
    throw new PhraseNonPassee(e?.error?.details?.phrase ?? (r.status === 429 ? "Doucement, laisse-moi une seconde. Redis-le-moi." : "Je n'ai pas pu t'entendre. Redis-le-moi, rien n'est perdu."));
  }
  const lecteur = r.body.getReader();
  const texteur = new TextDecoder();
  let reste = "";
  for (;;) {
    const { value, done } = await lecteur.read();
    reste += texteur.decode(value, { stream: !done });
    for (let i = reste.indexOf("\n"); i >= 0; i = reste.indexOf("\n")) {
      const l = reste.slice(0, i).trim();
      reste = reste.slice(i + 1);
      if (l) recevoir(JSON.parse(l) as Evenement);
    }
    if (done) break;
  }
}

/**
 * Un bouton d'un doute du chantier (le contrôle avant l'envoi), touché sur la liste : le code applique ce qu'il vaut, sans appel à
 * l'IA. Rend le quantitatif recalculé ; lève une erreur si rien n'est revenu.
 */
export async function toucherLeDoute(quantitatifId: string, libelle: string): Promise<Quantitatif> {
  const recu: { quantitatif: Quantitatif | null; phrase: string | null } = { quantitatif: null, phrase: null };
  await parlerAuServeur({ id: quantitatifId, texte: libelle, canal: "texte", touche: { cle: "doute", valeur: libelle } }, (e) => {
    if (e.type === "fin") recu.quantitatif = e.quantitatif;
    else if (e.type === "erreur") recu.phrase = e.phrase;
  });
  if (recu.phrase !== null || !recu.quantitatif) throw new PhraseNonPassee(recu.phrase ?? "Le réseau a coupé. Redis-le-moi, rien n'est perdu.");
  return recu.quantitatif;
}
