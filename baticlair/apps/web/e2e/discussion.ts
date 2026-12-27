import { expect, type Locator, type Page } from "@playwright/test";

/**
 * LA CONVERSATION DU CHANTIER, POUR LES PARCOURS (Greg, 27 décembre 2026 : un seul écran). Une question à la fois, ses boutons sous
 * elle ; « Je ne sais pas » la laisse au négoce ; les oublis se proposent en une phrase ; puis « Voir ma liste ».
 * RÈGLE CHANGÉE : avant, une discussion des questions, une carte des habitudes, une carte « Suggestions », « Calculer ma liste ».
 */
export const conversation = (page: Page) => page.getByRole("dialog", { name: "Conversation du chantier" });
/** Les réponses toutes prêtes de la question posée (le groupe porte la question). */
export const boutonsDeLaQuestion = (page: Page) => conversation(page).getByRole("group", { name: /^Réponses à : / });
export const voirMaListe = (page: Page) => conversation(page).getByRole("button", { name: "Voir ma liste", exact: true });
export const questionPosee = async (page: Page): Promise<string | null> => ((await boutonsDeLaQuestion(page).count()) ? ((await boutonsDeLaQuestion(page).first().getAttribute("aria-label", { timeout: 2_000 }).catch(() => null)) ?? "").replace(/^Réponses à : /, "") || null : null);

/** Écrit dans la barre du bas et envoie. */
export async function ecrireDansLaDiscussion(page: Page, texte: string) {
  await conversation(page).getByRole("textbox", { name: "Ton message" }).fill(texte);
  await conversation(page).getByRole("button", { name: "Envoyer le message" }).click();
}

/** Le nom du bouton à toucher ; `true` : la fonction a répondu elle-même ; rien : le choix par défaut. */
type Choix = string | RegExp | true | null | undefined;

/**
 * Répond jusqu'à « Voir ma liste ». `choisir` reçoit la question ; sans choix : « Je façonne » sur un façonnage, une mesure écrite
 * (« 5 ») quand elle n'a pas de bouton, « Non, c'est bon » aux oublis, sinon « Je ne sais pas ». Rend les questions posées, une fois chacune.
 */
export async function repondreAuxQuestions(page: Page, choisir: (question: string, boutons: Locator) => Choix | Promise<Choix> = () => null): Promise<string[]> {
  const posees: string[] = [];
  await expect(conversation(page)).toBeVisible({ timeout: 60_000 });
  for (let i = 0; i < 30; i++) {
    await expect.poll(async () => (await questionPosee(page)) !== null || (await voirMaListe(page).isVisible()), { timeout: 30_000 }).toBe(true);
    const question = await questionPosee(page);
    if (!question) return posees;
    posees.push(question);
    const boutons = boutonsDeLaQuestion(page);
    const voulu = await choisir(question, boutons);
    if (voulu !== true) {
      const faconne = boutons.getByRole("button", { name: /^Je façonne|^Je les plie|moi-même/ });
      const chiffre = boutons.getByRole("button", { name: /^\d/ });
      if (voulu) await boutons.getByRole("button", { name: voulu }).first().click();
      else if (/^Je t'ajoute aussi/.test(question)) await boutons.getByRole("button", { name: "Non, c'est bon" }).click();
      else if (await faconne.count()) await faconne.first().click();
      else if (/^(?:Longueur|Hauteur|Combien de mètres)/.test(question)) {
        if (await chiffre.count()) await chiffre.first().click();
        else await ecrireDansLaDiscussion(page, "5");
      } else await boutons.getByRole("button", { name: "Je ne sais pas", exact: true }).click();
    }
    await expect.poll(async () => (await questionPosee(page)) !== question, { timeout: 30_000 }).toBe(true);
  }
  throw new Error("La conversation ne finit pas : plus de 30 questions.");
}

/** « Voir ma liste » : la page des fournitures. */
export async function calculerEtVoirMaListe(page: Page) {
  await voirMaListe(page).click({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Page des fournitures" })).toBeVisible({ timeout: 60_000 });
}

/** Les parcours qui ne regardent pas la conversation : tout par défaut, jusqu'à la liste. */
export async function jusquALaListe(page: Page, choisir?: Parameters<typeof repondreAuxQuestions>[1]) {
  const posees = await repondreAuxQuestions(page, choisir);
  await calculerEtVoirMaListe(page);
  return posees;
}

/**
 * Pour un parcours qui prépare sa liste par l'API (sans passer par l'écran) : les oublis possibles sont refusés
 * (`suggestions:choisies` = « aucune »), comme « Non, c'est bon ».
 */
export async function continuerSansSuggestionParApi(page: Page, quantitatifId: string, attendues?: readonly string[]) {
  const r = await page.evaluate(
    async ({ id }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const headers = { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) };
      const lu = (await (await fetch(`/v1/quantitatifs/${id}?ecran=1`, { headers })).json()) as { ecran?: { suggestions?: { label: string }[] } };
      if ((lu.ecran?.suggestions ?? []).length === 0) return { proposees: [] as string[], status: 200, restantes: 0 };
      const res = await fetch(`/v1/quantitatifs/${id}/reponses`, { method: "POST", headers, body: JSON.stringify({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] }) });
      const apres = (await (await fetch(`/v1/quantitatifs/${id}?ecran=1`, { headers })).json()) as { ecran?: { suggestions?: { label: string }[] } };
      return { proposees: (lu.ecran?.suggestions ?? []).map((s) => s.label), status: res.status, restantes: (apres.ecran?.suggestions ?? []).length };
    },
    { id: quantitatifId },
  );
  if (attendues) expect(r.proposees).toEqual([...attendues]);
  expect(r.status).toBeLessThan(300);
  expect(r.restantes).toBe(0);
}
