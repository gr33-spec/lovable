import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

/**
 * LA BARRE VOCALE ET LE BRUIT DE FOND (Greg, 27 décembre 2026, iPhone, un dessin animé derrière lui). Un double du transport temps réel
 * joue OpenAI : ce que « captent » les micros se choisit ici, avec la force de chaque voix.
 */
const CAPTURES = process.env.CAPTURES_BARRE;
const capture = (page: Page, nom: string) => (CAPTURES ? page.screenshot({ path: path.join(CAPTURES, `${nom}.png`) }) : null);

async function ouvrirLesQuestions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { envoyes: Record<string, unknown>[]; recevoir?: (e: Record<string, unknown>) => void; voix: number; mobiiz: number; __transportVoix: () => unknown; __dessinOnde: string };
    w.envoyes = [];
    w.voix = 0;
    w.mobiiz = 0;
    w.__dessinOnde = "soie";
    w.__transportVoix = () => ({
      envoyer: (e: Record<string, unknown>) => w.envoyes.push(e),
      surEvenement: (f: (e: Record<string, unknown>) => void) => void (w.recevoir = f),
      micro: () => undefined,
      niveau: () => 0.6,
      force: (de: string) => (de === "artisan" ? w.voix : w.mobiiz),
      fermer: () => undefined,
    });
  });
  await page.route("**/v1/voix/etat", async (r) => r.fulfill({ response: await r.fetch(), status: 200, json: { conversation: true } }));
  await page.goto("/connexion");
  const projetId = await page.evaluate(async () => {
    const json = { "content-type": "application/json" };
    const poster = async (url: string, corps: unknown) => {
      const r = await fetch(url, { method: "POST", headers: { ...json, "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(corps) });
      if (!r.ok) throw new Error(`${url} ${r.status} ${await r.text()}`);
      return r.json();
    };
    await poster("/v1/auth/sign-up/email", { name: "Greg", email: `barre-${crypto.randomUUID()}@example.fr`, password: "motdepasse-1234" });
    const e = (await poster("/v1/companies", { name: "Couverture Essai", trades: ["roofing"], departement: "22" })) as { id: string };
    localStorage.setItem("baticlair.companyId", e.id);
    // Le seul chemin (27 décembre 2026) : la conversation, lue au fil de l'eau ; sa « fin » porte le chantier.
    const r = await fetch("/v1/quantitatifs/parler", { method: "POST", headers: { ...json, "x-company-id": e.id }, body: JSON.stringify({ canal: "texte", texte: "Couverture ardoise 32×22, 60 m²\nFaîtage zinc 10 m\nGouttière zinc dév. 25, 12 m\n1 descente zinc 3 m" }) });
    const evenements = (await r.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string; quantitatif?: { projetId: string } });
    const fin = evenements.find((x) => x.type === "fin");
    if (!fin?.quantitatif) throw new Error(`/parler ${r.status} ${JSON.stringify(evenements).slice(0, 300)}`);
    return fin.quantitatif.projetId;
  });
  await page.goto(`/chantiers/${projetId}`);
  const discussion = page.getByRole("dialog", { name: "Conversation du chantier" });
  await expect(discussion).toBeVisible({ timeout: 30_000 });
  return discussion;
}
/** Une voix dans la pièce : sa force, puis ce que la transcription en écrit. */
let numero = 0;
async function entendre(page: Page, texte: string, force: number) {
  const id = `v${++numero}`;
  await page.evaluate((f) => {
    const w = window as unknown as { voix: number; recevoir: (e: Record<string, unknown>) => void };
    w.voix = f;
    w.recevoir({ type: "input_audio_buffer.speech_started" });
  }, force);
  await page.waitForTimeout(500 + texte.length * 30);
  await page.evaluate(
    ({ id, texte }) => {
      const w = window as unknown as { voix: number; recevoir: (e: Record<string, unknown>) => void };
      w.voix = 0;
      w.recevoir({ type: "input_audio_buffer.speech_stopped" });
      w.recevoir({ type: "input_audio_buffer.committed", item_id: id });
      w.recevoir({ type: "conversation.item.input_audio_transcription.completed", item_id: id, transcript: texte });
    },
    { id, texte },
  );
  await page.waitForTimeout(500);
}
const lues = (page: Page) => page.evaluate(() => (window as unknown as { envoyes: { response?: { instructions?: string } }[] }).envoyes.flatMap((e) => e.response?.instructions?.match(/« ([\s\S]+) »$/)?.[1] ?? []));
/** Mobiiz a fini de parler (toutes ses phrases, une par une) : l'écoute est rendue. */
const finiDeParler = async (page: Page) => {
  for (let avant = -1, n = (await lues(page)).length; avant !== n; ) {
    avant = n;
    await page.evaluate(() => (window as unknown as { recevoir: (e: Record<string, unknown>) => void }).recevoir({ type: "response.done", response: { output: [] } }));
    await page.evaluate(() => (window as unknown as { recevoir: (e: Record<string, unknown>) => void }).recevoir({ type: "output_audio_buffer.stopped" }));
    await page.waitForTimeout(900);
    n = (await lues(page)).length;
  }
};

test.describe("la conversation à voix haute, comme ChatGPT", () => {
  test.use({ serviceWorkers: "block" });

  test("la voix n'est qu'un lecteur : elle dit le texte écrit, et lui seul ; pause et son coupé ne la bloquent jamais @safari", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __transportVoix: () => Record<string, unknown>; __lus: string[]; __finir?: () => void; __double?: boolean };
      w.__lus = [];
      let base: () => Record<string, unknown>;
      Object.defineProperty(w, "__transportVoix", {
        configurable: true,
        set: (f: typeof base) => (base = f),
        get: () => () => ({
          ...base(),
          lire: (texte: string, s: { debut: () => void; fin: () => void }) => {
            w.__lus.push(texte);
            // Une voix ne finit jamais avant d'avoir commencé.
            const parti = new Promise<void>((ok) => setTimeout(() => (s.debut(), ok()), 50));
            w.__finir = () => void parti.then(s.fin);
          },
        }),
      });
    });
    const discussion = await ouvrirLesQuestions(page);
    await discussion.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
    const barre = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    const dits = () => page.evaluate(() => (window as unknown as { __lus: string[] }).__lus);
    const finir = async () => {
      for (let n = -1; n !== (await dits()).length; ) {
        n = (await dits()).length;
        await page.evaluate(() => (window as unknown as { __finir?: () => void }).__finir?.());
        await page.waitForTimeout(900);
      }
    };
    await expect.poll(() => dits().then((x) => x.length)).toBe(1);
    await finir();
    await expect(barre.getByText("Je t'écoute", { exact: true })).toBeVisible();
    await entendre(page, "Ajoute deux descentes en zinc de 3 mètres.", 0.5);
    await expect.poll(() => dits().then((x) => x.length), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
    await finir();
    // Ce qui est dit est ce qui est écrit dans la conversation ; le modèle de voix n'est jamais sollicité.
    const ecrit = (await discussion.locator("[data-fil-voix]").innerText()).replace(/\s+/g, " ");
    for (const t of (await dits()).slice(1)) expect(ecrit).toContain(t.replace(/\s+/g, " "));
    expect(await lues(page)).toEqual([]);
    // En pleine phrase : pause, puis reprise ; il répond toujours.
    const n = (await dits()).length;
    await entendre(page, "Ajoute aussi un écran sous-toiture.", 0.5);
    await expect.poll(() => dits().then((x) => x.length), { timeout: 20_000 }).toBeGreaterThan(n);
    await barre.getByRole("button", { name: "Mettre la conversation en pause" }).click();
    await barre.getByRole("button", { name: "Reprendre la conversation" }).click();
    await barre.getByRole("button", { name: "Couper la voix de Mobiiz" }).click();
    await barre.getByRole("button", { name: "Rendre la voix de Mobiiz" }).click();
    await page.waitForTimeout(700);
    const m = (await dits()).length;
    await entendre(page, "Et dix mètres de faîtage zinc.", 0.5);
    await expect.poll(() => dits().then((x) => x.length), { timeout: 20_000 }).toBeGreaterThan(m);
  });

  test("le rythme suit la conversation : le chantier se raconte sans être coupé, puis une réponse courte part après 0,6 s", async ({ page }) => {
    await ouvrirLesQuestions(page);
    await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
    await page.getByRole("button", { name: "Parler avec Mobiiz" }).last().click();
    await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toBeVisible();
    const ecoute = () =>
      page.evaluate(() => {
        type Tour = { type?: string; eagerness?: string; silence_duration_ms?: number };
        const e = (window as unknown as { envoyes: { session?: { audio?: { input?: { turn_detection?: Tour | null } } } }[] }).envoyes;
        const t = e.flatMap((x) => (x.session?.audio?.input?.turn_detection ? [x.session.audio.input.turn_detection] : [])).at(-1);
        return `${t?.type} ${t?.eagerness ?? t?.silence_duration_ms}`;
      });
    await finiDeParler(page);
    await expect.poll(ecoute).toBe("semantic_vad auto");
    await entendre(page, "Une toiture en tuiles de cent mètres carrés.", 0.5);
    await expect(page.getByText(/Quel modèle de tuile/).first()).toBeVisible({ timeout: 30_000 });
    await finiDeParler(page);
    await expect.poll(ecoute).toBe("server_vad 420");
  });

  test("une réponse courte mal entendue n'est jamais oubliée en silence : il redemande", async ({ page }) => {
    await ouvrirLesQuestions(page);
    await page.goto("/chantiers/nouveau?mode=assistant&entree=voix");
    await page.getByRole("button", { name: "Parler avec Mobiiz" }).last().click();
    await expect(page.getByRole("dialog", { name: "Conversation avec Mobiiz" })).toBeVisible();
    await finiDeParler(page);
    await entendre(page, "La gouttière zinc demi-ronde de 25.", 0.5);
    await expect(page.getByText(/Combien de mètres de gouttière/).first()).toBeVisible({ timeout: 30_000 });
    await finiDeParler(page);
    await entendre(page, "Elle est bluffeuse.", 0.5);
    await expect.poll(async () => (await lues(page)).join(" ")).toContain("Je n'ai pas bien entendu. Tu me le redis ?");
    await finiDeParler(page);
    // Le service n'a pas su écrire sa voix du tout : même chose, jamais un silence.
    await page.evaluate(() => {
      const w = window as unknown as { voix: number; recevoir: (e: Record<string, unknown>) => void };
      w.voix = 0.5;
      w.recevoir({ type: "input_audio_buffer.speech_started" });
    });
    await page.waitForTimeout(700);
    await page.evaluate(() => {
      const w = window as unknown as { voix: number; recevoir: (e: Record<string, unknown>) => void };
      w.voix = 0;
      w.recevoir({ type: "input_audio_buffer.speech_stopped" });
      w.recevoir({ type: "input_audio_buffer.committed", item_id: "perdu" });
      w.recevoir({ type: "conversation.item.input_audio_transcription.failed", item_id: "perdu" });
    });
    await expect.poll(async () => (await lues(page)).filter((x) => x.startsWith("Je n'ai pas bien entendu")).length).toBe(2);
  });

  test("la télé derrière lui : rien d'affiché, aucune réponse ; ses mots à lui passent @safari", async ({ page }) => {
    test.setTimeout(120_000);
    const discussion = await ouvrirLesQuestions(page);
    await discussion.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
    const barre = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    await expect.poll(() => lues(page).then((x) => x.length)).toBe(1);
    await finiDeParler(page);
    // Les trois phrases de Greg, avant même qu'il ait parlé (Mobiiz ne connaît pas encore la force de sa voix).
    for (const t of ["Oh merde !", "J'ai besoin de", "Voici le contexte."]) await entendre(page, t, 0.12);
    expect(await lues(page)).toHaveLength(1);
    // Sa voix, au téléphone.
    await entendre(page, "Oui, c'est bon.", 0.5);
    await expect.poll(() => lues(page).then((x) => x.length), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
    await finiDeParler(page);
    await entendre(page, "La gouttière, elle est nantaise.", 0.5);
    await expect(discussion.getByText("La gouttière, elle est nantaise.")).toBeVisible();
    await expect.poll(() => lues(page).then((x) => x.length), { timeout: 20_000 }).toBeGreaterThanOrEqual(3);
    // Sa réponse est lue phrase par phrase : on attend la dernière.
    for (let n = 0; n !== (await lues(page)).length; ) {
      n = (await lues(page)).length;
      await finiDeParler(page);
      await page.waitForTimeout(1_200);
    }
    const avant = (await lues(page)).length;
    // Le dessin animé continue, plus faible que lui : même un « Oui ! » ou un « Non, non ! » n'est pas le sien.
    const tele = ["Oui !", "Non, non !", "Attention, il arrive !", "Je suis le plus fort du monde !", "Il est huit heures, bonjour à tous.", "Tu viens manger ?"];
    for (const t of tele) await entendre(page, t, 0.12);
    for (const t of [...tele, "Oh merde !", "J'ai besoin de", "Voici le contexte."]) await expect(page.getByText(t, { exact: true })).toHaveCount(0);
    expect(await lues(page)).toHaveLength(avant);
    // Pendant que Mobiiz parle, la télé ne le coupe pas.
    await page.evaluate(() => (window as unknown as { recevoir: (e: Record<string, unknown>) => void }).recevoir({ type: "output_audio_buffer.started" }));
    const envois = await page.evaluate(() => (window as unknown as { envoyes: unknown[] }).envoyes.length);
    await page.evaluate(() => void ((window as unknown as { voix: number }).voix = 0.12));
    await page.waitForTimeout(1_500);
    expect(await page.evaluate((n) => (window as unknown as { envoyes: { type: string }[] }).envoyes.slice(n).map((e) => e.type).filter((t) => t !== "input_audio_buffer.clear"), envois)).toEqual([]);
    await page.evaluate(() => void ((window as unknown as { voix: number }).voix = 0));
    await finiDeParler(page);
    // Une phrase entière, dite aussi fort que lui, sans rapport : une question, une fois ; « non » et plus rien.
    await entendre(page, "On part à quelle heure demain matin ?", 0.5);
    expect((await lues(page)).slice(avant)).toEqual(["C'est à moi que tu parles ?"]);
    await expect(page.getByText("On part à quelle heure demain matin ?")).toHaveCount(0);
    await finiDeParler(page);
    await entendre(page, "Non.", 0.5);
    await entendre(page, "Il faut qu'on passe prendre du pain.", 0.5);
    expect((await lues(page)).slice(avant)).toHaveLength(1);
    await expect(barre.getByText("Je t'écoute", { exact: true })).toBeVisible();
  });

  test("une barre compacte tout en bas, sur une rangée, à la place de la saisie ; rien de caché, rien de coupé @safari", async ({ page }, info) => {
    test.setTimeout(150_000);
    const discussion = await ouvrirLesQuestions(page);
    const saisie = discussion.locator("[data-barre-questions]");
    await expect(saisie).toBeVisible();
    await discussion.getByRole("button", { name: "Parler avec Mobiiz", exact: true }).click();
    const barre = page.getByRole("dialog", { name: "Conversation avec Mobiiz" });
    await expect(barre.getByRole("button", { name: "Mettre la conversation en pause" })).toBeVisible();
    await expect(saisie).toBeHidden();
    await expect.poll(() => lues(page).then((x) => x.length)).toBe(1);
    await finiDeParler(page);
    await entendre(page, "Oui, c'est bon.", 0.5);
    await finiDeParler(page);
    await page.evaluate(() => (window as unknown as { recevoir: (e: Record<string, unknown>) => void }).recevoir({ type: "input_audio_buffer.speech_started" }));
    const depart = page.viewportSize()!;
    const tailles = info.project.name.includes("ordinateur") || depart.width >= 1024 ? [[1024, 768], [1440, 900]] : [[320, 568], [360, 640], [375, 667], [390, 664], [430, 932], [768, 1024]];
    for (const [width, height] of tailles as [number, number][]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const b = (await barre.boundingBox())!;
      expect(b.height, `${width}`).toBeLessThanOrEqual(80);
      expect(Math.abs(b.y + b.height - height)).toBeLessThanOrEqual(1);
      // Une rangée : l'onde, l'état, trois boutons de 44 px, dans l'ordre, sans se toucher ni déborder.
      const morceaux = [barre.locator("[data-resonance]"), barre.locator("p[aria-live]"), ...["Mettre la conversation en pause", "Couper la voix de Mobiiz", "Fermer la conversation"].map((name) => barre.getByRole("button", { name }))];
      let droite = 0;
      for (const m of morceaux) {
        const r = (await m.boundingBox())!;
        expect(r.x).toBeGreaterThanOrEqual(droite);
        droite = r.x + r.width;
        expect(r.y).toBeGreaterThanOrEqual(b.y - 1);
        expect(r.y + r.height).toBeLessThanOrEqual(b.y + b.height + 1);
      }
      expect(droite).toBeLessThanOrEqual(width);
      // Le texte de l'état est entier.
      expect(await barre.locator("p[aria-live]").evaluate((p) => p.scrollWidth <= p.clientWidth && p.scrollHeight <= p.clientHeight + 1)).toBe(true);
      // La dernière chose de la conversation est au-dessus de la barre.
      const fil = discussion.locator("[data-fil-voix]");
      await fil.evaluate((f) => f.scrollTo({ top: f.scrollHeight }));
      const dernier = await fil.evaluate((f) => f.lastElementChild!.getBoundingClientRect().bottom);
      expect(dernier).toBeLessThanOrEqual(b.y + 1);
      // L'en-tête tient dans la largeur, « Mon chantier » compris.
      const chantier = discussion.locator("header button", { hasText: "Mon chantier" });
      if (width < 1024) {
        const r = (await chantier.boundingBox())!;
        expect(r.x + r.width, `« Mon chantier » à ${width}`).toBeLessThanOrEqual(width - 8);
        const logo = (await discussion.locator("header img").first().boundingBox())!;
        expect(logo.x + logo.width).toBeLessThanOrEqual(r.x);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await capture(page, `questions-${width}`);
    }
    await page.setViewportSize(depart);
    // Le grand mode, d'un toucher sur l'onde ; un geste vers le bas le referme ; la conversation est toujours là.
    await barre.getByRole("button", { name: "Agrandir la conversation" }).click();
    await expect(barre.getByLabel("Écrire à Mobiiz")).toBeVisible();
    await page.waitForTimeout(500);
    await capture(page, `grand-${depart.width}`);
    const o = (await barre.locator("[data-resonance]").boundingBox())!;
    expect(o.width).toBeGreaterThan(depart.width >= 1024 ? 400 : depart.width * 0.7);
    await page.mouse.move(o.x + o.width / 2, o.y + 10);
    await page.mouse.down();
    await page.mouse.move(o.x + o.width / 2, o.y + 160, { steps: 6 });
    await page.mouse.up();
    await expect(barre.getByLabel("Écrire à Mobiiz")).toHaveCount(0);
    await expect(barre.getByRole("button", { name: "Agrandir la conversation" })).toBeVisible();
    // Le retour du téléphone referme le grand mode, sans quitter la conversation.
    await barre.getByRole("button", { name: "Agrandir la conversation" }).click();
    await page.goBack();
    await expect(barre.getByRole("button", { name: "Agrandir la conversation" })).toBeVisible();
    await barre.getByRole("button", { name: "Fermer la conversation" }).click();
    await expect(barre).toHaveCount(0);
    await expect(saisie).toBeVisible();
  });
});
