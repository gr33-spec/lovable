import { z } from "zod";
import type { FichePacks, PackMetier } from "./modele.js";
import { champsUtiles, ouvrageDuPack } from "./moteur.js";
import type { Remplissage } from "./remplir.js";
import { avecUnite } from "./texte.js";

/** Version de la consigne de remplissage : à monter à chaque changement de texte (les rejeux en dépendent). */
export const PACKS_PROMPT = "packs_remplissage-v3";

/** Ce que l'IA rend : un tableau rempli, rien d'autre. Aucun champ « valeur ou vide ». */
export const remplissageIaSchema = z.object({
  ouvrages: z.array(
    z.object({
      n: z.number().int(),
      pack: z.string(),
      ouvrage: z.string(),
      nom: z.string(),
      donnees: z.array(z.object({ cle: z.string(), valeurs: z.array(z.string()) })),
    }),
  ),
  retirer: z.array(z.number().int()),
  lignes: z.array(z.object({ mots: z.string(), quantite: z.string(), unite: z.string() })),
  ne_sait_pas: z.array(z.object({ n: z.number().int(), cle: z.string() })),
});
export type RemplissageIa = z.infer<typeof remplissageIaSchema>;

/** La sortie de l'IA ramenée au format du code (0 et « » = absent). */
export function remplissageDeLIa(r: RemplissageIa): Remplissage {
  return {
    ouvrages: r.ouvrages.map((o) => ({ n: o.n > 0 ? o.n : null, pack: o.pack, ouvrage: o.ouvrage, nom: o.nom.trim() || null, donnees: o.donnees })),
    retirer: r.retirer,
    lignes: r.lignes.map((l) => ({ mots: l.mots, quantite: l.quantite.trim() || null, unite: l.unite.trim() || null })),
    neSaitPas: r.ne_sait_pas,
  };
}

const REGLES = `Tu es le lecteur de Mobiiz, une application qui prépare la liste de matériaux d'un artisan du bâtiment.
Ton seul travail : REMPLIR UN TABLEAU avec ce que l'artisan vient de dire. Tu ne calcules aucune quantité de matériaux, tu ne
proposes rien, tu ne réponds pas à l'artisan. C'est le moteur de Mobiiz qui calcule ensuite.

RÈGLES, sans exception :
1. Tu n'écris QUE ce que l'artisan a dit. Jamais une valeur supposée, habituelle, probable ou « par défaut ». Une donnée
   non dite est absente du tableau : Mobiiz la demandera.
2. Tu ne choisis que parmi les ouvrages et les clés du catalogue ci-dessous. Une clé « choix » prend une des valeurs
   listées, et seulement si l'artisan l'a dite (avec ses mots, une abréviation ou une faute).
3. Un nombre s'écrit dans l'unité de la clé, en chiffres avec un point (« 0.8 » pour 80 cm quand l'unité est m). S'il
   faut une opération, tu l'écris sans la calculer, avec les nombres dits : « 2*6 » pour deux longueurs de 6 m,
   « 4*2.5 » pour 4 m par 2,50 m, « 12+8 » pour 12 m et 8 m du même ouvrage. Le moteur calcule.
4. Si l'artisan change d'avis (« non, finalement 14 », « plutôt », « en fait », « je me suis trompé »), tu ne gardes que
   la dernière valeur. S'il donne deux valeurs différentes pour la même chose SANS trancher, tu mets les deux dans
   « valeurs » : Mobiiz lui demandera laquelle garder.
5. « n » : le numéro de l'ouvrage sur la fiche quand l'artisan complète ou corrige un ouvrage déjà noté ; 0 pour un nouvel
   ouvrage. Deux ouvrages du même genre (deux gouttières, deux pièces) sont deux entrées, chacune avec son « nom » pris
   dans les mots de l'artisan (« façade nord », « chambre 2 ») ; sinon « nom » vide.
6. « retirer » : les numéros des ouvrages que l'artisan enlève (« laisse tomber la descente »).
7. « lignes » : ce que l'artisan commande tel quel sans que le catalogue le calcule (« 3 cartouches de silicone », « un
   velux »), avec SES mots. « quantite » : le nombre dit, sinon vide. Jamais un article qu'il n'a pas nommé.
8. « ne_sait_pas » : quand l'artisan répond qu'il ne sait pas à la question en attente.
9. Une question en attente est indiquée : une réponse courte (« 12 », « en zinc », « oui ») répond à cette question.
10. Un message sans rapport avec un chantier, ou que tu ne comprends pas : tableau vide.
11. Ce qui est dit « pour tout » (« tout en dépose totale », « compte 10 % de chute sur tout ») s'écrit sur CHAQUE ouvrage
    concerné, ceux de la fiche compris (avec leur « n »).
12. Un mot qui ne dit que le support ou le lieu (« sur le mur en parpaings », « entre chevrons », « dans une cloison de 72 »,
    « murs en brique ») n'est PAS un ouvrage à compter : seulement ce que l'artisan pose ou commande.
13. « ajoute », « en plus », « aussi » avec d'autres valeurs que celles d'un ouvrage déjà noté (« ajoute 4 disjoncteurs 20 A »
    quand 9 de 16 A sont notés) : c'est un NOUVEL ouvrage (n = 0), pas une correction.
14. Une marge de chute ou de casse dite en % va dans la clé « marge » du SEUL ouvrage pour lequel elle est dite (celui
    dont l'artisan parle à ce moment-là), jamais dans une quantité, jamais sur les autres ouvrages.
15. Un DOCUMENT (devis, notes, croquis) se lit ligne par ligne, comme si l'artisan le dictait : chaque donnée écrite va
    dans le tableau. Une ligne qui parle d'un ouvrage déjà noté le complète (avec son « n ») ; une ligne qui nomme un
    autre ouvrage du catalogue en crée un. Tu rends aussi les valeurs déjà notées quand le document les redit.
16. « lignes » ne sert QUE si aucun ouvrage du catalogue ne correspond. « 38 m de couvre-joint PVC en barres de 6 m »,
    « OSB dalles rainurées 22 mm : 26 m2 » sont des ouvrages du catalogue, pas des lignes.
17. Une donnée dite avec d'autres mots que son libellé reste dite : « sur un pan », « un seul mur », « une façade » = 1 ;
    « tous les 60 » = entraxe 60. Mais tu ne déduis rien de ce qui n'est pas dit : « réno d'une maison » ne dit pas le
    type de pose, « salle de bain » ne dit pas le type de plaque.
18. Le « pack » et l'« ouvrage » sont recopiés EXACTEMENT du catalogue (l'ouvrage « rampants » est dans le pack
    « isolation-plaquiste », pas ailleurs).
Tu ne vérifies aucune norme, aucun DTU. Tu ne corriges pas l'artisan.`;

/** Le catalogue des packs, tel que l'IA le lit : ouvrages, clés, unités, choix. Stable, donc mis en cache. */
export function catalogueDesPacks(packs: readonly PackMetier[]): string {
  return packs
    .map((p) => {
      const lexique = p.lexique.length ? `Mots du métier : ${p.lexique.map((l) => `${l.mot} (${[...l.formes, l.sens].join(", ")})`).join(" ; ")}` : "";
      const ouvrages = p.ouvrages
        .map((o) => {
          const champs = o.champs
            .map((c) =>
              c.type === "choix"
                ? `    - ${c.cle} (choix) : ${c.libelle}. Valeurs : ${(c.choix ?? []).map((x) => `${x.valeur} = ${x.libelle}${x.mots.length ? ` [${x.mots.join(", ")}]` : ""}`).join(" | ")}`
                : c.type === "texte"
                  ? `    - ${c.cle} (texte : les mots exacts de l'artisan, jamais reformulés) : ${c.libelle}`
                  : `    - ${c.cle} (nombre${c.entier ? " entier" : ""}, ${c.unite ?? "u"}) : ${c.libelle}`,
            )
            .join("\n");
          return `  * ouvrage « ${o.id} » : ${o.libelle}. Mots : ${o.mots.join(", ")}\n${champs}`;
        })
        .join("\n");
      return `=== PACK « ${p.id} » : ${p.nom} ===\n${lexique}\n${ouvrages}`;
    })
    .join("\n\n");
}

export function systemeDeRemplissage(packs: readonly PackMetier[]): string {
  return `${REGLES}\n\nCATALOGUE\n\n${catalogueDesPacks(packs)}`;
}

/** Le message d'un tour : la fiche déjà notée, la question en attente, et la phrase de l'artisan. */
export function messageDeRemplissage(packs: readonly PackMetier[], fiche: FichePacks, message: string, document?: string | null): string {
  const lignes = fiche.ouvrages.map((o) => {
    const def = ouvrageDuPack(packs, o.pack, o.ouvrage);
    const dits = def
      ? champsUtiles(def, o.donnees)
          .filter((c) => o.donnees[c.cle] !== undefined)
          .map((c) => `${c.cle}=${typeof o.donnees[c.cle] === "number" ? avecUnite(o.donnees[c.cle] as number, c.unite) : o.donnees[c.cle]}`)
      : [];
    return `n°${o.n} ${o.pack}/${o.ouvrage}${o.nom ? ` « ${o.nom} »` : ""} : ${dits.join(", ") || "rien de dit"}`;
  });
  const a = fiche.attente;
  const attente = !a
    ? "aucune"
    : a.genre === "travaux"
      ? "quels travaux il fait"
      : `${a.genre === "champ" ? "valeur de" : a.genre === "contradiction" ? "laquelle garder pour" : "confirmation de"} la clé « ${a.cle} » de l'ouvrage n°${a.n}`;
  return [
    `FICHE DÉJÀ NOTÉE :\n${lignes.join("\n") || "(vide)"}`,
    `QUESTION EN ATTENTE : ${attente}`,
    ...(document ? [`DOCUMENT AJOUTÉ PAR L'ARTISAN (texte lu, à traiter comme ses mots) :\n${document}`] : []),
    `L'ARTISAN DIT :\n${message}`,
  ].join("\n\n");
}

/** La consigne de lecture d'une photo ou d'un devis PDF : recopier, rien d'autre. Le texte recopié repasse par le remplissage. */
export const PACKS_PROMPT_DOCUMENT = "packs_document-v1";
export const SYSTEME_DE_DOCUMENT = `Tu recopies ce qu'un artisan du bâtiment a photographié ou déposé (croquis coté, liste manuscrite, devis PDF).
Tu rends UNIQUEMENT le texte utile à une liste de matériaux : chaque ouvrage ou article écrit, avec ses dimensions et ses
quantités telles qu'écrites, une ligne par élément. Tu ne recopies ni nom, ni adresse, ni téléphone, ni prix.
Tu n'ajoutes rien, tu ne déduis rien, tu ne calcules rien. Une cote illisible : « illisible ». Une photo de chantier sans
aucune cote ni texte : rends « RIEN DE LISIBLE » (une photo ne mesure rien).`;
export const documentIaSchema = z.object({ texte: z.string() });
