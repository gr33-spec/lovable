import { expect, type Locator, type Page } from "@playwright/test";

/**
 * LA DISCUSSION DES QUESTIONS (Greg, 16 novembre 2026) : un seul écran, une question à la fois, ses boutons sous la bulle.
 * `choisir` reçoit le texte de la question posée et rend le nom du bouton à toucher ; sans choix : « Je façonne » sur un
 * façonnage (obligatoire), sinon la valeur marquée « par défaut », sinon « Je ne sais pas ». S'arrête quand « Calculer ma
 * liste » est proposé dans le fil (sans le toucher).
 */
export const zoneDesQuestions = (page: Page) => page.getByRole("region", { name: "Les questions" });
/** Les boutons de la question posée (le groupe porte le texte de la question). */
export const boutonsDeLaQuestion = (page: Page) => zoneDesQuestions(page).locator('[role="group"]:not([aria-label$="MOBIIZ"])');
/** La question de l'égout (Greg, 21 novembre 2026), posée quand le devis d'ardoise n'écrit pas de gouttière : « Oui » / « Non ». */
export const QUESTION_EGOUT = "Égout et coupes compris ?";

/** La carte des habitudes (Greg, 6 décembre 2026) : « Je pars sur tes habitudes, tu confirmes ? », avant les vraies questions. */
export const carteHabitudes = (page: Page) => page.getByRole("list", { name: "Mes habitudes" });
export const calculerMaListe = (page: Page) => page.getByRole("button", { name: "Calculer ma liste", exact: true });

/** Le calcul est fini : le récapitulatif (« Voir ma liste ») ou la page des fournitures. */
const listePrete = (page: Page) => page.getByRole("button", { name: "Voir ma liste", exact: true }).or(page.getByRole("region", { name: "Page des fournitures" }));
/** Le nom du bouton à toucher ; `true` : la fonction a répondu elle-même (au clavier) ; rien : le choix par défaut. */
type Choix = string | RegExp | Locator | true | null | undefined;

/**
 * L'étape « Suggestions » (Greg, 17 novembre 2026) : la carte à cases. Règle changée le 18 novembre 2026 : elle arrive à la
 * fin, après la dernière question et avant « Calculer ma liste » (avant : après la lecture, avant les questions).
 */
export const carteSuggestions = (page: Page) => page.getByRole("group", { name: "Suggestions", exact: true });

/**
 * Passe l'étape « Suggestions » quand elle est là : coche les cases voulues (par défaut les naissances de la gouttière, ce
 * que la liste ajoutait d'office avant l'étape), puis « Continuer ».
 */
export async function passerLesSuggestions(page: Page, cocher: readonly (string | RegExp)[] = [/^Naissances \(une par descente\)/]) {
  const carte = carteSuggestions(page);
  if (!(await carte.isVisible())) return;
  // Le « Continuer » automatique (`continuerQuandLesSuggestionsSOuvrent`) attend pendant qu'on coche : sinon il touchait
  // « Continuer » au milieu du clic sur une case (course vue le 29 novembre 2026). Il revient juste après.
  const automatique = avecContinuerAutomatique.has(page);
  if (automatique) await page.removeLocatorHandler(boutonContinuer(page));
  try {
    await cocherEtContinuer(page, carte, cocher);
  } finally {
    if (automatique) await installerContinuer(page);
  }
}

async function cocherEtContinuer(page: Page, carte: Locator, cocher: readonly (string | RegExp)[]) {
  // Règle changée (Greg, 21 novembre 2026) : la sortie de ventilation, quand elle est proposée, porte ce nom exact, décochée.
  const ventilation = carte.getByRole("checkbox", { name: /^Sortie de ventilation/ });
  if ((await ventilation.count()) > 0) {
    await expect(ventilation).toHaveCount(1);
    // Greg, 11 décembre 2026 : une case dit sa quantité déjà calculée (« … 1 pièce ») après son nom.
    await expect(carte.getByRole("checkbox", { name: new RegExp(`^${SORTIE_DE_VENTILATION.replace(/[()]/g, "\\$&")}`) })).not.toBeChecked();
  }
  for (const nom of cocher) {
    // Comme l'artisan : on touche la ligne (large), pas la case elle-même.
    const c = carte.getByRole("checkbox", { name: nom });
    if ((await c.count()) > 0 && !(await c.first().isChecked())) await carte.locator("label").filter({ hasText: nom }).first().click();
  }
  await carte.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(carte).toBeHidden({ timeout: 15_000 });
}

/**
 * Pour les parcours qui ne regardent pas l'étape « Suggestions » (Greg, 22 novembre 2026) : quand la carte s'ouvre (la fiche
 * propose maintenant des cases dans des listes qui n'en avaient pas, pointes de liteaux par exemple), on touche
 * « Continuer » sans rien cocher, comme un artisan pressé : la liste reste telle que le devis la dit. À ne pas poser dans
 * un parcours qui teste la carte elle-même.
 */
export async function continuerQuandLesSuggestionsSOuvrent(page: Page) {
  avecContinuerAutomatique.add(page);
  await installerContinuer(page);
}

const avecContinuerAutomatique = new WeakSet<Page>();
const boutonContinuer = (page: Page) => carteSuggestions(page).getByRole("button", { name: "Continuer", exact: true });
async function installerContinuer(page: Page) {
  await page.addLocatorHandler(boutonContinuer(page), async (bouton) => {
    await bouton.click();
  });
}

export async function repondreAuxQuestions(
  page: Page,
  choisir: (question: string, boutons: Locator) => Choix | Promise<Choix> = () => null,
  // `true` : s'arrête dès que la carte « Suggestions » est là, sans y toucher (pour la regarder).
  arretAuxSuggestions = false,
): Promise<string[]> {
  const boutons = boutonsDeLaQuestion(page);
  const calculer = calculerMaListe(page);
  const posees: string[] = [];
  for (let i = 0; i < 60; i++) {
    // La question de la commune (Greg, 6 décembre 2026) n'a aucun bouton : son groupe est vide, donc invisible ; on le
    // compte au lieu d'attendre qu'il se voie.
    await expect
      .poll(async () => (await boutons.count()) > 0 || (await calculer.or(carteSuggestions(page)).or(listePrete(page)).or(carteHabitudes(page)).first().isVisible()), { timeout: 15_000 })
      .toBe(true);
    // La carte des habitudes : sans choix du parcours, l'artisan confirme d'un toucher.
    if (await carteHabitudes(page).isVisible()) {
      await page.getByRole("button", { name: "Oui, c'est bon", exact: true }).click();
      await expect(carteHabitudes(page)).toHaveCount(0);
      continue;
    }
    if (await carteSuggestions(page).isVisible()) {
      if (arretAuxSuggestions) return posees;
      await passerLesSuggestions(page);
      continue;
    }
    if (await calculer.isVisible()) return posees;
    // Règle changée (Greg, 21 novembre 2026) : un devis sans question peut avoir l'étape « Suggestions » seule (la sortie de
    // ventilation) ; après « Continuer », le calcul part tout seul et le récapitulatif arrive, sans « Calculer ma liste ».
    // Règle changée (Greg, 28 novembre 2026) : de même après la dernière réponse, quand plus rien ne manque.
    if ((await listePrete(page).first().isVisible()) && (await boutons.count()) === 0) return posees;
    // Entre deux états (la dernière réponse part, « Calculer ma liste » arrive) il n'y a plus de question à lire : on
    // regarde à nouveau l'écran au lieu d'attendre une question qui ne viendra pas (cause trouvée le 18 novembre 2026).
    const lue = await boutons.getAttribute("aria-label", { timeout: 2_000 }).catch(() => null);
    if (lue === null) continue;
    const question = lue;
    posees.push(question);
    const reponses = zoneDesQuestions(page).getByRole("button", { name: /^Modifier ma réponse/ });
    const avant = await reponses.count();
    const messagesMobiiz = zoneDesQuestions(page).getByRole("group", { name: "Message de MOBIIZ" });
    const dits = await messagesMobiiz.count();
    const voulu = await choisir(question, boutons);
    if (voulu === true) {
      // La question suivante arrive, ou « Calculer ma liste » quand c'était la dernière ; ou Mobiiz a répondu (« Noté : … »,
      // ou un refus du serveur qui repose la même question).
      await expect
        .poll(async () => ((await boutons.count()) === 0 ? null : await boutons.getAttribute("aria-label")) !== question || (await messagesMobiiz.count()) > dits)
        .toBe(true);
      continue;
    }
    // Règle changée (Greg, 21 novembre 2026) : sans gouttière écrite, l'égout se demande (avant : aucune question).
    // Sans choix du parcours, l'artisan répond « Oui » (ses m² comprennent déjà l'égout et les coupes) : rien n'est ajouté.
    if (!voulu && question === QUESTION_EGOUT) {
      await boutons.getByRole("button", { name: "Oui", exact: true }).click();
      await expect.poll(async () => (await reponses.count()) === avant + 1 || (await listePrete(page).first().isVisible()), { timeout: 15_000 }).toBe(true);
      continue;
    }
    // Greg, 23 novembre 2026 : « Je ne sais pas » au développé fait demander « Combien de feuilles ? » ; sans choix du
    // parcours, l'artisan dit un nombre (2), pour que la liste ait ses feuilles.
    if (!voulu && /combien de feuilles/i.test(question)) {
      await boutons.getByRole("button", { name: "2", exact: true }).click();
      await expect.poll(async () => (await reponses.count()) === avant + 1 || (await listePrete(page).first().isVisible()), { timeout: 15_000 }).toBe(true);
      continue;
    }
    // Le rampant (check UX, point 9, Greg, 8 décembre 2026) : une mesure n'est jamais devinée ; « Je ne sais pas » laisse les
    // ardoises à préciser. Sans choix du parcours, l'artisan donne la sienne (le premier bouton).
    if (!voulu && /^Longueur du rampant/.test(question)) {
      // Sans bouton chiffré (les bacs), l'artisan écrit sa mesure.
      const chiffre = boutons.getByRole("button", { name: /\d/ });
      if ((await chiffre.count()) > 0) await chiffre.first().click();
      else await ecrireDansLaDiscussion(page, "6");
      await expect
        .poll(async () => (await reponses.count()) > avant || (await messagesMobiiz.count()) > dits || (await listePrete(page).first().isVisible()) || ((await boutons.count()) === 0 ? null : await boutons.getAttribute("aria-label")) !== question, { timeout: 15_000 })
        .toBe(true);
      continue;
    }
    // La commune (Greg, 6 décembre 2026 : plus de « Je ne sais pas ») : elle ne sert qu'à la livraison ; sans choix du
    // parcours, l'artisan l'écrit.
    if (!voulu && question === "Commune du chantier ?") {
      await ecrireDansLaDiscussion(page, "Rennes");
      await expect(zoneDesQuestions(page).getByText("Noté : Rennes.")).toBeVisible();
      continue;
    }
    const faconne = boutons.getByRole("button", { name: /^Je façonne/ });
    const defaut = boutons.getByRole("button", { name: /par défaut$/ });
    const bouton = voulu && typeof voulu === "object" && "click" in voulu ? voulu : voulu ? boutons.getByRole("button", { name: voulu as string | RegExp }).first() : (await faconne.count()) > 0 ? faconne.first() : (await defaut.count()) > 0 ? defaut.first() : boutons.getByRole("button", { name: "Je ne sais pas", exact: true });
    await bouton.click();
    // La réponse devient un message de l'artisan ; la question suivante (ou « Calculer ma liste ») arrive. Quand rien ne
    // manque plus, la liste s'ouvre seule (Greg, 28 novembre 2026) : la discussion se ferme.
    await expect.poll(async () => (await reponses.count()) === avant + 1 || (await listePrete(page).first().isVisible()), { timeout: 15_000 }).toBe(true);
  }
  throw new Error("La discussion ne finit pas : plus de 60 questions.");
}

/** Écrit une réponse dans la barre du bas et l'envoie. */
export async function ecrireDansLaDiscussion(page: Page, texte: string) {
  const barre = page.getByRole("dialog", { name: "Questions de Mobiiz" });
  await barre.getByRole("textbox").fill(texte);
  await barre.getByRole("button", { name: "Envoyer le message" }).click();
}

/**
 * « Calculer ma liste », puis le récapitulatif de la discussion et « Voir ma liste » (Greg, 16 novembre 2026). Si le calcul
 * rouvre une question (deuxième vague) ou est refusé, rien n'est touché : l'appelant continue la discussion.
 */
export async function calculerEtVoirMaListe(page: Page) {
  // Sans aucune question posée, le calcul est parti tout seul après l'étape « Suggestions » : il n'y a rien à toucher.
  await expect(calculerMaListe(page).or(listePrete(page)).first()).toBeVisible({ timeout: 60_000 });
  await lancerLeCalcul(page);
  // Greg, 23 novembre 2026 : un « Je ne sais pas » au développé fait revenir « Combien de feuilles ? » au calcul ; on y
  // répond, puis on recalcule (une fois).
  await revenirAuxFeuilles(page);
  await voirMaListe(page);
}

/** Après « Calculer ma liste » : si « Combien de feuilles ? » revient, on y répond (2) et on relance le calcul. */
export async function revenirAuxFeuilles(page: Page) {
  const voir = page.getByRole("button", { name: "Voir ma liste", exact: true });
  const boutons = boutonsDeLaQuestion(page);
  await expect(voir.or(boutons).or(page.getByRole("region", { name: "Récapitulatif" })).or(page.getByRole("region", { name: "Page des fournitures" })).first()).toBeVisible({ timeout: 120_000 });
  if (!(await boutons.isVisible()) || !/combien de feuilles/i.test((await boutons.getAttribute("aria-label")) ?? "")) return;
  await repondreAuxQuestions(page);
  await lancerLeCalcul(page);
}

/**
 * « Calculer ma liste » quand il est là. Règle changée (Greg, 28 novembre 2026 : « si rien ne manque, la liste s'ouvre
 * directement ») : les cases « Suggestions » passées et plus aucune question, le calcul part tout seul ; le bouton peut
 * disparaître avant le toucher.
 */
export async function lancerLeCalcul(page: Page) {
  const c = calculerMaListe(page);
  if (!(await c.isVisible())) return;
  await c.click({ timeout: 5_000 }).catch(() => undefined);
}

/** Le récapitulatif, quand il arrive : « Voir ma liste ». */
export async function voirMaListe(page: Page) {
  const voir = page.getByRole("button", { name: "Voir ma liste", exact: true });
  // Le calcul peut prendre plus d'une minute quand les parcours tournent en parallèle (un « Je ne sais pas » au développé
  // ouvre « Combien de feuilles ? », Greg, 23 novembre 2026 : le serveur rejoue l'écran pour chaque réponse).
  await expect(voir.or(boutonsDeLaQuestion(page)).or(page.getByRole("region", { name: "Page des fournitures" })).first()).toBeVisible({ timeout: 120_000 });
  if (await voir.isVisible()) await voir.click();
}

/**
 * Règle changée (Greg, 21 novembre 2026) : toute couverture dont le devis n'écrit pas de sortie de toit propose la case
 * « Sortie de ventilation (VMC, extraction d'air) ». Avant : une liste sans gouttière n'avait pas d'étape « Suggestions ».
 */
export const SORTIE_DE_VENTILATION = "Sortie de ventilation (VMC, extraction d'air)";

/**
 * L'étape « Suggestions » avec la seule sortie de ventilation, passée comme le ferait l'artisan : rien de coché, « Continuer ».
 * Vérifie que la carte ne propose que cette case, sous son nom exact.
 */
export async function continuerSansSortieDeVentilation(page: Page) {
  // L'étape « Suggestions » d'une liste de couverture (sortie de ventilation, pointes de liteaux…) : l'artisan ne coche rien et
  // continue ; rien n'est coché d'office.
  const carte = carteSuggestions(page);
  // La carte peut déjà être passée (`continuerQuandLesSuggestionsSOuvrent` la ferme dès qu'elle s'ouvre) : rien à faire.
  if (!(await carte.waitFor({ state: "visible", timeout: 6_000 }).then(() => true, () => false))) return;
  const cases = carte.getByRole("checkbox");
  // L'autre aide peut fermer la carte pendant qu'on la lit : une case partie ne compte pas, une case cochée d'office, si.
  const cochees = await Promise.all(Array.from({ length: await cases.count() }, (_, i) => cases.nth(i).isChecked({ timeout: 1_000 }).catch(() => false)));
  expect(cochees.some(Boolean)).toBe(false);
  const continuer = carte.getByRole("button", { name: "Continuer", exact: true });
  if (await continuer.isVisible()) await continuer.click().catch(() => undefined);
  await expect(carte).toBeHidden({ timeout: 15_000 });
}

/**
 * La même étape pour un parcours qui prépare sa liste par l'API (sans passer par l'écran) : les cases proposées sont lues
 * (`?ecran=1`), comparées à celles attendues, puis « rien de coché » est répondu (`suggestions:choisies` = « aucune »).
 */
export async function continuerSansSuggestionParApi(page: Page, quantitatifId: string, attendues?: readonly string[]) {
  const r = await page.evaluate(
    async ({ id }) => {
      const companyId = localStorage.getItem("baticlair.companyId");
      const headers = { "content-type": "application/json", accept: "application/json", ...(companyId ? { "x-company-id": companyId } : {}) };
      const lu = (await (await fetch(`/v1/quantitatifs/${id}?ecran=1`, { headers })).json()) as { ecran?: { suggestions?: { label: string }[] } };
      // Aucune case proposée (une liste sans liteaux ni couverture mesurée) : pas d'étape, rien à répondre.
      if ((lu.ecran?.suggestions ?? []).length === 0) return { proposees: [] as string[], status: 200, restantes: 0 };
      const res = await fetch(`/v1/quantitatifs/${id}/reponses`, { method: "POST", headers, body: JSON.stringify({ reponses: [{ question: "suggestions:choisies", valeur: "aucune" }] }) });
      const apres = (await (await fetch(`/v1/quantitatifs/${id}?ecran=1`, { headers })).json()) as { ecran?: { suggestions?: { label: string }[] } };
      return { proposees: (lu.ecran?.suggestions ?? []).map((s) => s.label), status: res.status, restantes: (apres.ecran?.suggestions ?? []).length };
    },
    { id: quantitatifId },
  );
  // Les cases proposées (s'il y en a) sont toutes refusées ; une liste donnée doit être exactement celle proposée.
  if (attendues) expect(r.proposees).toEqual([...attendues]);
  expect(r.status).toBeLessThan(300);
  expect(r.restantes).toBe(0);
}

/**
 * La carte des habitudes (Greg, 6 décembre 2026), quand le parcours veut la régler lui-même : attend la carte ou la
 * première question ; `autre` (« Pente du toit ») sort cette ligne de la carte par « Modifier » puis « Autre », pour qu'elle
 * se pose comme une vraie question ; puis « Oui, c'est bon ».
 */
export async function passerLaCarteDesHabitudes(page: Page, autre?: string) {
  const carte = carteHabitudes(page);
  await expect(carte.or(boutonsDeLaQuestion(page)).first()).toBeAttached({ timeout: 60_000 });
  if (!(await carte.isVisible())) return;
  if (autre) {
    await carte.getByRole("button", { name: new RegExp(`^Modifier : ${autre} : `) }).click();
    await carte.getByRole("button", { name: "Autre", exact: true }).click();
  }
  if ((await carte.count()) > 0) {
    await page.getByRole("button", { name: "Oui, c'est bon", exact: true }).click();
    await expect(carte).toHaveCount(0);
  }
}
