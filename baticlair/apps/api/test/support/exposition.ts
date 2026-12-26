import { expect } from "vitest";
import type { Agent } from "./test-app.js";

/**
 * L'EXPOSITION DU CHANTIER (Greg, 30 novembre 2026) : en couverture, la zone du NF DTU 40.11 n'est jamais devinée (ni par
 * la commune, ni par l'adresse) ; elle se demande une fois, en quatre boutons, et la liste ne part pas sans réponse
 * (« Je ne sais pas » compris). Les tests écrits avant cette règle répondent ici comme l'artisan, avec la zone que donnait
 * leur commune : leurs quantités et leurs vérifications restent les mêmes.
 */
export const EXPOSITION = "chantier:exposition";
export const QUESTION_EXPOSITION = `engine:${EXPOSITION}`;
// RÈGLE CHANGÉE (Greg, 9 décembre 2026) : trois boutons (protégé, normal, exposé), la zone vient de la commune. Les anciennes
// valeurs (« 1 » à « 4 », zone et situation) restent lues : les tests d'avant gardent leurs quantités.
export type Exposition = "protegee" | "normale" | "exposee" | "1" | "2" | "3" | "4" | null;

type Takeoff = { id: string; purchase?: { canValidate?: boolean }; view?: { decisions?: { key: string; question?: { key: string; options?: { value: string }[] } | null }[] } };

/**
 * LE COUVREUR CHOISIT (Greg, 30 novembre 2026) : la taille des crochets, la bobine, l'épaisseur, l'espacement des crochets
 * de gouttière se demandent. Les tests écrits avant répondent « Je ne sais pas » : la règle de secours calcule, comme avant.
 */
// RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la taille des crochets d'ardoise et l'espacement des crochets de gouttière ne se
// demandent plus (valeurs de la région, ⓘ) ; ils sortent de cette liste.
export const CHOIX = ["param:largeur_bobine", "param:epaisseur_zinc"];
/**
 * Crochets d'ardoise d'office (Greg, 4 décembre 2026) : « agrafe ou pointe ? » se pose aussi sur les devis qui n'écrivent
 * pas les crochets. Les tests d'avant répondent « À agrafe » quand la question est là.
 */
const TYPE_CROCHET = "param:type_crochet@crochets-ardoise";

/** Les choix encore ouverts : « Je ne sais pas » (la règle de secours), par la route des réponses du quantitatif lu. */
export async function choixParDefaut(agent: Agent, takeoffId: string): Promise<void> {
  for (const cle of CHOIX) {
    const res = await agent.post(`/v1/takeoffs/${takeoffId}/answers`).send({ key: cle, value: null });
    if (res.status !== 200) throw new Error(`Choix ${cle} : ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
    const t = (res.body.takeoff ?? res.body) as Takeoff;
    if (cle === CHOIX[CHOIX.length - 1] && (t.view?.decisions ?? []).some((d) => d.key === `engine:${TYPE_CROCHET}`)) {
      const r = await agent.post(`/v1/takeoffs/${takeoffId}/answers`).send({ key: "param:type_crochet", value: "1" });
      if (r.status !== 200) throw new Error(`Type de crochet : ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    }
  }
}

/** La question est posée (ses quatre boutons), puis réglée par la route des réponses du quantitatif lu (takeoff). */
export async function repondreALExposition(agent: Agent, takeoffId: string, valeur: Exposition = "3"): Promise<void> {
  await choixParDefaut(agent, takeoffId);
  const res = await agent.post(`/v1/takeoffs/${takeoffId}/answers`).send({ key: EXPOSITION, value: valeur });
  if (res.status !== 200) throw new Error(`Exposition : ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  const apres = (res.body.takeoff ?? res.body) as Takeoff;
  expect((apres.view?.decisions ?? []).map((d) => d.key)).not.toContain(QUESTION_EXPOSITION);
}

/** La question figure parmi celles d'un quantitatif (porte /v1/quantitatifs), avec ses quatre boutons. */
export function attendreLaQuestionDeLExposition(questions: { id: string; boutons?: { valeur: string }[] }[]): void {
  const q = questions.find((x) => x.id === QUESTION_EXPOSITION);
  expect(q?.boutons?.map((b) => b.valeur)).toEqual(["protegee", "normale", "exposee"]);
}

/** Répond par la porte /v1/quantitatifs (l'écran des questions). */
export async function expositionDuQuantitatif<T = unknown>(agent: Agent, quantitatifId: string, valeur: Exposition = "3"): Promise<T> {
  // RÈGLE CHANGÉE (Greg, 6 décembre 2026) : la taille des crochets ne se demande plus ; la zone se demande d'emblée (elle règle
  // le recouvrement du NF DTU 40.11). Avant : « Je ne sais pas » aux crochets, puis la zone.
  const res = await agent.post(`/v1/quantitatifs/${quantitatifId}/reponses`).send({ reponses: [{ question: QUESTION_EXPOSITION, valeur }] });
  if (res.status !== 200 && res.status !== 201) throw new Error(`Exposition : ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  expect((res.body as { questions: { id: string }[] }).questions.map((q) => q.id)).not.toContain(QUESTION_EXPOSITION);
  return res.body as T;
}
