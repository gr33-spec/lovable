/**
 * LE CATALOGUE DU CERVEAU (Greg, 28 décembre 2026 : « le cerveau ne doit plus écrire de lignes en texte libre pour le moteur »).
 * La même dictée donnait 4,0, 8,8, 6,2 puis 8,8 sur 10 : le cerveau écrivait ses lignes avec d'autres mots à chaque passage, et le
 * moteur relisait ce texte. RÈGLE CHANGÉE : il choisit un IDENTIFIANT dans cette liste fermée et remplit des champs nommés ; le
 * code écrit lui-même la ligne que le moteur lit (toujours la même pour le même identifiant et les mêmes champs).
 * Un identifiant inconnu ou un champ inconnu est refusé, et le cerveau recommence.
 */
export type EtatDePose = "dit" | "deduit" | "defaut" | "attente";

export interface PoseDuCerveau {
  id: string;
  quantite: string | null;
  unite: string | null;
  /** La longueur de chacun (« deux descentes de 3 m »). */
  longueur: string | null;
  etat: EtatDePose;
  /** « gauche », « droite », « avant », « arrière » : deux poses du même article sur deux côtés s'additionnent. */
  cote: string | null;
  champs: Record<string, string>;
  /** « Celui-là je le prends tout fait », « la noue je la plie » : le façonnage de CETTE pièce, quand il diffère du reste. */
  facon?: "je_faconne" | "tout_fait" | null;
}

interface Entree {
  /** La ligne que lit le moteur ; `{champ}` est remplacé par sa valeur, ou retiré avec ce qui l'entoure dans les crochets. */
  ligne: string;
  /** Ce que le cerveau lit pour choisir. */
  quoi: string;
  unites: readonly string[];
}

const M2 = ["m²"] as const;
const M = ["m", "m de chaque côté"] as const;
const PIECES = ["pièces", "boîtes"] as const;
const LIBRE = ["m²", "m", "m de chaque côté", "pièces", "boîtes", "rouleaux", "kg", "longueurs", "feuilles"] as const;

/** Les identifiants de la couverture et de la zinguerie. L'ordre est celui du comptoir. */
export const CATALOGUE_COUVERTURE: Readonly<Record<string, Entree>> = {
  toit_ardoise: { ligne: "Couverture ardoise naturelle[ {format}]", quoi: "toit en ardoise naturelle (format : 32x22…)", unites: M2 },
  toit_ardoise_fibro: { ligne: "Couverture ardoise fibres-ciment[ {format}]", quoi: "toit en ardoise fibres-ciment", unites: M2 },
  toit_tuile_plate: { ligne: "Couverture tuiles plates terre cuite[ {modele}]", quoi: "toit en tuiles plates (petite tuile traditionnelle)", unites: M2 },
  toit_tuile: { ligne: "Couverture tuiles mécaniques à emboîtement terre cuite[ {modele}]", quoi: "toit en tuiles mécaniques, à emboîtement (modele : HP10, Volnay… seulement s'il est dit)", unites: M2 },
  toit_tuile_canal: { ligne: "Couverture tuiles canal[ {modele}]", quoi: "toit en tuiles canal", unites: M2 },
  toit_zinc_joint_debout: { ligne: "Couverture zinc joint debout[ {aspect}][ bobine {largeur}][ ép. {epaisseur}]", quoi: "toit en zinc à joint debout (aspect : naturel… ; largeur de bobine : 650 ou 500 ; epaisseur : 0,65…)", unites: M2 },
  toit_zinc_tasseaux: { ligne: "Couverture zinc à tasseaux[ {aspect}][ bobine {largeur}][ ép. {epaisseur}]", quoi: "toit en zinc à tasseaux, avec couvre-joints", unites: M2 },
  toit_bac_acier: { ligne: "Couverture bac acier[ {modele}]", quoi: "toit en bac acier", unites: M2 },
  ardoises_piece: { ligne: "Ardoises[ {format}]", quoi: "des ardoises comptées à la pièce (réparation)", unites: PIECES },
  // Passe du 31 décembre 2026 (T21, T07, E01) : trois articles courants que le cerveau ne savait pas poser (il prenait le plus proche).
  rang_egout: { ligne: "Ardoises pour reprise du rang d'égout[ {format}]", quoi: "reprise du rang d'égout, doublis en ardoises (quantite : la longueur d'égout)", unites: M },
  liteaux: { ligne: "Liteaux[ {section}]", quoi: "liteaux (section : 27x40…)", unites: M },
  contre_liteaux: { ligne: "Contre-liteaux[ {section}]", quoi: "contre-liteaux, contre-lattes", unites: M },
  ecran: { ligne: "Écran de sous-toiture[ {modele}]", quoi: "écran sous-toiture (modele : HPV…)", unites: ["m²", "rouleaux"] },
  volige: { ligne: "Volige[ {essence}][ {section}]", quoi: "volige (essence : sapin… ; section : 18x200, 18 mm…)", unites: M2 },
  natte: { ligne: "Natte structurée sous zinc", quoi: "natte sous le zinc", unites: M2 },
  faitage: { ligne: "Faîtières[ {matiere}]", quoi: "faîtage en faîtières (matiere : terre cuite…) : UNE seule pose pour tout le faîtage", unites: M },
  faitage_zinc: { ligne: "Faîtage zinc", quoi: "faîtage en zinc", unites: M },
  tuiles_de_rive: { ligne: "Tuiles de rive", quoi: "tuiles de rive, tuiles à rabat", unites: M },
  rive_zinc: { ligne: "Bande de rive zinc", quoi: "rives en zinc : UNE seule pose, tous les côtés ensemble", unites: M },
  // Session de Greg du 26 décembre 2026 : « habillage de rive sur la partie faîtage » et « habillage de rive gauche » sont deux pièces.
  habillage: { ligne: "Habillage zinc[ {partie}]", quoi: "habillage en zinc, seulement s'il dit « habillage » (une gouttière « sur bandeau » n'en demande pas ; partie : « côté faîtage », « rive gauche »… ses mots) : une pose PAR habillage, avec sa longueur (le long du faîtage = la longueur du toit ; le long d'une rive = un rampant)", unites: M },
  noue: { ligne: "Noue zinc", quoi: "noue", unites: M },
  aretier: { ligne: "Arêtier[ {matiere}]", quoi: "arêtier (matiere : zinc, ardoise)", unites: M },
  egout: { ligne: "Bande d'égout zinc", quoi: "bande d'égout", unites: M },
  solin: { ligne: "Solin zinc", quoi: "solin contre un mur", unites: M },
  solin_mortier: { ligne: "Mortier pour solin", quoi: "solin AU MORTIER (jamais un solin zinc ; quantite : la longueur du solin)", unites: M },
  closoir: { ligne: "Closoir ventilé", quoi: "closoir de faîtage ou d'arêtier", unites: M },
  porte_solin: { ligne: "Bande porte-solin", quoi: "bande porte-solin", unites: M },
  abergement: { ligne: "Abergement de cheminée en zinc[ {dimensions}]", quoi: "abergement, entourage de cheminée (quantite : le nombre de cheminées ; dimensions : la taille de la cheminée s'il la dit, « 80 par 60 » = 80x60)", unites: ["pièces"] },
  gouttiere: { ligne: "Gouttière[ {matiere}][ {modele}][ dév. {developpe}]", quoi: "gouttière (matiere : zinc, PVC… ; modele : demi-ronde, nantaise, havraise ; developpe : 25, 33)", unites: M },
  crochets_gouttiere: { ligne: "Crochets de gouttière", quoi: "crochets de gouttière", unites: PIECES },
  naissance: { ligne: "Naissances de gouttière", quoi: "naissances", unites: ["pièces"] },
  talon: { ligne: "Talons de gouttière", quoi: "talons, fonds de gouttière", unites: ["pièces"] },
  descente: { ligne: "Descente[ {matiere}][ Ø{diametre}]", quoi: "descentes (quantite : leur nombre ; longueur : la hauteur de chacune ; matiere ; diametre : 80, 100)", unites: ["pièces"] },
  coude: { ligne: "Coudes de descente", quoi: "coudes de descente", unites: ["pièces"] },
  collier: { ligne: "Colliers de descente", quoi: "colliers de descente", unites: ["pièces"] },
  cuvette: { ligne: "Cuvettes de descente", quoi: "cuvette, jambon en tête de descente", unites: ["pièces"] },
  dauphin: { ligne: "Dauphins", quoi: "dauphin en pied de descente", unites: ["pièces"] },
  fenetre: { ligne: "Fenêtre de toit[ {taille}]", quoi: "fenêtre de toit, Velux (taille : 78x98, MK04…) ; son raccord vient avec elle, ne le pose pas", unites: ["pièces"] },
  // Greg, 1er janvier 2027 : la sortie de toit vient avec ses pièces (platine ou embase, chapeau), comptées d'office par le moteur.
  sortie_toit: { ligne: "Sortie de toit[ pour {usage}][ Ø{diametre}]", quoi: "sortie de toit (diametre : 125… ; usage : ventilation ou conduit de fumée, seulement s'il l'a dit). Sa platine ou son embase et son chapeau viennent avec elle, ne les pose pas", unites: ["pièces"] },
  sortie_ventilation: { ligne: "Sortie de ventilation[ Ø{diametre}]", quoi: "sortie de VENTILATION, sortie de VMC (il a dit « ventilation » ou « VMC »)", unites: ["pièces"] },
  chatiere: { ligne: "Chatières", quoi: "chatières", unites: ["pièces"] },
  crochets_ardoise: { ligne: "Crochets d'ardoise[ {matiere}][ {type}][ {taille} cm]", quoi: "crochets d'ardoise (matiere : inox… ; type : à agrafe, à pointe ; taille : 9, 10, 11)", unites: PIECES },
  fixations_tuiles: { ligne: "Fixations de tuiles", quoi: "fixations, crochets de tuiles", unites: PIECES },
  pointes: { ligne: "Pointes", quoi: "« les pointes », « les pointes qui vont bien », sans dire de quoi : toutes celles du bois et des pattes, une seule pose", unites: [] },
  pointes_liteaux: { ligne: "Pointes pour liteaux", quoi: "pointes des liteaux", unites: ["boîtes", "kg"] },
  pointes_contre_liteaux: { ligne: "Pointes pour contre-liteaux", quoi: "pointes des contre-liteaux", unites: ["boîtes", "kg"] },
  pointes_pattes: { ligne: "Pointes annelées pour pattes de joint debout", quoi: "pointes des pattes du joint debout (« les pointes » dites avec les pattes)", unites: ["pièces", "boîtes", "kg"] },
  pointes_volige: { ligne: "Pointes pour voliges", quoi: "pointes de volige", unites: ["boîtes", "kg"] },
  bobine: { ligne: "Bobines du joint debout", quoi: "il veut le zinc du joint debout en bobines (il profile lui-même)", unites: [] },
  pattes: { ligne: "Pattes", quoi: "« les pattes », « 300 pattes », sans dire fixes ni coulissantes : une seule pose, son nombre remplace le calcul", unites: PIECES },
  pattes_fixes: { ligne: "Pattes fixes zinc joint debout", quoi: "pattes fixes du joint debout", unites: PIECES },
  pattes_coulissantes: { ligne: "Pattes coulissantes zinc joint debout", quoi: "pattes coulissantes du joint debout", unites: PIECES },
  tasseaux: { ligne: "Tasseaux bois pour zinc à tasseaux", quoi: "tasseaux du zinc à tasseaux", unites: M },
  couvre_joints: { ligne: "Couvre-joints zinc pour tasseaux", quoi: "couvre-joints", unites: M },
  fixations_tasseaux: { ligne: "Fixations des tasseaux", quoi: "fixations des tasseaux", unites: PIECES },
  pattes_zinc: { ligne: "Pattes de fixation zinc", quoi: "pattes de fixation du zinc (tasseaux)", unites: PIECES },
  feuilles_zinc: { ligne: "Feuilles de zinc", quoi: "feuilles de zinc 2 × 1 m", unites: ["feuilles", "pièces"] },
  autre: { ligne: "{nom}", quoi: "un VRAI article à commander qui n'est pas dans cette liste (nom : ses mots). Jamais une consigne, une mesure, une pièce du bâtiment ni « accessoires »", unites: LIBRE },
};

const ETATS: readonly EtatDePose[] = ["dit", "deduit", "defaut", "attente"];
const CHAMPS_COMMUNS = ["g", "id", "quantite", "unite", "longueur", "etat", "cote"];
/** Les pièces de zinc qui se plient, ou s'achètent toutes faites. */
const PIECES_PLIEES = ["faitage_zinc", "rive_zinc", "habillage", "noue", "aretier", "egout", "solin", "porte_solin", "abergement"];
const champsDe = (e: Entree) => [...e.ligne.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);
const txt = (x: unknown): string => (typeof x === "string" ? x.trim() : typeof x === "number" ? String(x) : "");
/** Ce qui n'est jamais un article (examen final : « Souche de cheminée », « Fermettes espacées de 60 cm », « Accessoires de finition »). */
const PAS_UN_ARTICLE = /\b(?:accessoires?|finitions?|divers|fermettes?|chevrons?|entraxe|souches?|pente|versants?|pans?|rampants?|dimensions?|chantier|maison|batiment|b[âa]timent)\b/i;

const PATTES_SEULES = /^(?:les |des )?pattes?(?: (?:pour|de|du|a|au) (?:le |la |du )?(?:joint debout|zinc|toit|toiture|bac|bacs))?$/i;

/** Un geste `pose` du cerveau, validé : l'identifiant existe, chaque champ est connu. Sinon la raison du refus, qu'il relira. */
export function poseLue(x: Record<string, unknown>): PoseDuCerveau | { refus: string } {
  // « 300 pattes » posées en « autre » (banc G08, 1er janvier 2027 : « pattes pour joint debout » faisait une ligne EN PLUS des pattes
  // calculées) : c'est l'article « pattes », dont le nombre dit remplace le calcul.
  if (txt(x.id) === "autre" && PATTES_SEULES.test(txt(x.nom).normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) {
    const { nom: _nom, ...reste } = x;
    x = { ...reste, id: "pattes" };
  }
  const id = txt(x.id);
  const e = CATALOGUE_COUVERTURE[id];
  if (!e) return { refus: `pose « ${id || "?"} » : cet identifiant n'est pas dans le catalogue (prends-en un de la liste, ou "autre" avec "nom")` };
  const permis = champsDe(e);
  const facon = txt(x.facon);
  const inconnus = Object.keys(x).filter((k) => !CHAMPS_COMMUNS.includes(k) && !permis.includes(k) && k !== "facon");
  if (inconnus.length) return { refus: `pose ${id} : champ inconnu « ${inconnus.join(", ")} » (champs de ${id} : ${permis.join(", ") || "aucun"})` };
  const etat = (txt(x.etat) || "dit") as EtatDePose;
  if (!ETATS.includes(etat)) return { refus: `pose ${id} : état « ${txt(x.etat)} » inconnu (dit, deduit, defaut, attente)` };
  const unite = txt(x.unite) || null;
  if (unite && e.unites.length > 0 && !e.unites.includes(unite)) return { refus: `pose ${id} : unité « ${unite} » refusée (${e.unites.join(", ")})` };
  const champs: Record<string, string> = {};
  for (const k of permis) if (txt(x[k])) champs[k] = txt(x[k]).slice(0, 80);
  // « 0,80 par 0,60 » s'écrit en centimètres : « 0,80 » à côté de « zinc » se lirait comme une épaisseur.
  if (champs.dimensions) champs.dimensions = champs.dimensions.replace(/\s*(?:cm|m)\b/gi, "").split(/\s*(?:[x×*]|sur|par)\s*/i).map((d) => Number(d.replace(",", "."))).map((d) => (d > 0 && d < 10 ? Math.round(d * 100) : d)).filter((d) => d > 0).join("x");
  // « 200 par 18 » et « 18 par 200 » sont la même section : l'épaisseur d'abord.
  const cotes = /^(\d+)\s*[x×*]\s*(\d+)(.*)$/i.exec(champs.section ?? "");
  if (cotes && Number(cotes[1]) > Number(cotes[2])) champs.section = `${cotes[2]}x${cotes[1]}${cotes[3]}`;
  if (id === "autre" && (!champs.nom || PAS_UN_ARTICLE.test(champs.nom))) return { refus: `pose autre « ${champs.nom ?? ""} » : ce n'est pas un article à commander (une consigne va dans le geste "chantier", le reste ne se note pas)` };
  return { id, quantite: etat === "attente" ? null : txt(x.quantite) || null, unite: etat === "attente" ? null : unite, longueur: txt(x.longueur).replace(/\s*m[èe]?t?r?e?s?$/i, "") || null, etat, cote: txt(x.cote).toLowerCase() || null, champs, ...(PIECES_PLIEES.includes(id) && (facon === "je_faconne" || facon === "tout_fait") ? { facon } : {}) };
}

/** La ligne que lit le moteur : toujours la même pour le même identifiant et les mêmes champs. */
export function ligneDeLaPose(p: PoseDuCerveau): string {
  const e = CATALOGUE_COUVERTURE[p.id]!;
  return e.ligne
    .replace(/\[([^\]]*)\]/g, (_, bloc: string) => {
      const k = /\{(\w+)\}/.exec(bloc)?.[1];
      return k && p.champs[k] ? bloc.replace(`{${k}}`, p.champs[k]!) : "";
    })
    .replace(/\{(\w+)\}/g, (_, k: string) => p.champs[k] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Les champs d'une ligne déjà notée, relus par le gabarit de son identifiant ; `null` : ce n'est pas cet article. */
export function champsDeLaLigne(id: string, designation: string): Record<string, string> | null {
  const e = CATALOGUE_COUVERTURE[id];
  if (!e || id === "autre") return null;
  const brut = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  // Un champ ne mange pas le mot du suivant : « bobine 650 » n'est pas l'aspect du zinc (M02 : « quartz » et la largeur se perdaient).
  const reperes = [...e.ligne.matchAll(/\[\s*([^{\]]*[^{\]\s])\s*\{/g)].map((m) => brut(m[1]!));
  const pasRepere = reperes.length ? `(?!(?:${reperes.join("|")})(?![\\p{L}]))` : "";
  const valeur = (k: string) => `(?<${k}>${pasRepere}\\S+(?:\\s+${pasRepere}\\S+)*?)`;
  const motif = e.ligne
    .split(/(\[[^\]]*\])/)
    .map((bloc) => (bloc.startsWith("[") ? `(?:${bloc.slice(1, -1).split(/(\{\w+\})/).map((x) => (/^\{\w+\}$/.test(x) ? valeur(x.slice(1, -1)) : brut(x))).join("")})?` : brut(bloc)))
    .join("");
  const m = new RegExp(`^${motif}$`, "iu").exec(designation.trim());
  return m ? Object.fromEntries(Object.entries(m.groups ?? {}).filter((x): x is [string, string] => !!x[1])) : null;
}
export const ligneDesChamps = (id: string, champs: Record<string, string>): string => ligneDeLaPose({ id, quantite: null, unite: null, longueur: null, etat: "dit", cote: null, champs });

/** Le même article : même identifiant, mêmes champs (le regroupement se fait là, jamais sur les mots). */
export const cleDeLaPose = (p: PoseDuCerveau): string => `${p.id}|${Object.keys(p.champs).sort().map((k) => `${k}=${p.champs[k]!.toLowerCase()}`).join("|")}`;

/** LES CASES DU CHANTIER : ses mesures et ses consignes, jamais des lignes de la liste. */
export interface ChantierDuCerveau {
  longueur: string | null;
  rampant: string | null;
  pans: string | null;
  /** La surface AU SOL (l'emprise de la maison), quand il ne connaît que celle-là : jamais la surface du toit. */
  surface_sol?: string | null;
  entraxe_cm: string | null;
  pointes_par_volige: string | null;
  commune: string | null;
  faconnage: "je_faconne" | "tout_fait" | null;
}
const CHAMPS_CHANTIER = ["g", "longueur", "rampant", "pans", "surface_sol", "entraxe_cm", "pointes_par_volige", "commune", "faconnage"];
export function chantierLu(x: Record<string, unknown>): ChantierDuCerveau | { refus: string } {
  const inconnus = Object.keys(x).filter((k) => !CHAMPS_CHANTIER.includes(k));
  if (inconnus.length) return { refus: `chantier : champ inconnu « ${inconnus.join(", ")} » (${CHAMPS_CHANTIER.slice(1).join(", ")})` };
  const f = txt(x.faconnage);
  if (f && f !== "je_faconne" && f !== "tout_fait") return { refus: `chantier : faconnage « ${f} » inconnu (je_faconne, tout_fait)` };
  const nombre = (k: string) => txt(x[k]).replace(/\s*(?:m[èe]?t?r?e?s?|m²|m2|cm)$/i, "") || null;
  return { longueur: nombre("longueur"), rampant: nombre("rampant"), pans: nombre("pans"), surface_sol: nombre("surface_sol"), entraxe_cm: nombre("entraxe_cm"), pointes_par_volige: nombre("pointes_par_volige"), commune: txt(x.commune) || null, faconnage: (f || null) as ChantierDuCerveau["faconnage"] };
}

/** Le catalogue, dans la consigne. */
export function blocCatalogue(): string {
  return Object.entries(CATALOGUE_COUVERTURE)
    .map(([id, e]) => `- ${id}${champsDe(e).length ? ` [${champsDe(e).join(", ")}]` : ""} : ${e.quoi}${e.unites.length ? ` · ${e.unites.join(" | ")}` : ""}`)
    .join("\n");
}
