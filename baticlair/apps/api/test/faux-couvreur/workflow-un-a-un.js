/* global args, agent, log */
export const meta = {
  name: 'faux-couvreur-un-a-un',
  description: 'Faux couvreur, une conversation à la fois : couvreur et juge en Sonnet, cerveau de Mobiiz en Opus, un seul agent à la fois',
  phases: [
    { title: 'Conversations', detail: 'un couvreur et le cerveau, tour par tour' },
    { title: 'Juge', detail: 'un juge séparé note chaque conversation comme Greg' },
  ],
}

const CLI = args.couvreur
const CERV = args.cerveau
const MAX_TOURS = args.maxTours || 7
const HEREDOC = "Pour tout texte avec des apostrophes ou des guillemets, passe-le par un heredoc : CLI dire ID \"$(cat <<'FIN'\nton texte\nFIN\n)\""

function couvreur(s, t) {
  const ouvrir = s.depart ? `${CLI} nouveau ${s.id} ${s.depart}` : `${CLI} nouveau ${s.id}`
  return [
    `Tu joues un couvreur, sur un chantier, sur son téléphone, dans l'application Mobiiz. Tu n'écris aucun code et tu ne lis aucun fichier : tu n'utilises que la commande ci-dessous (outil Bash).`,
    `Ton personnage et ton chantier : ${s.brief}`,
    `Ton entrée : ${s.entree === 'voix' ? "tu DICTES (phrases orales, sans ponctuation, avec les fautes d'une dictée de téléphone et des hésitations)" : s.entree === 'texte' ? "tu TAPES vite (abréviations, fautes, peu de ponctuation)" : "tu as déposé ton devis (déjà lu) ; ensuite tu parles comme sur un chantier"}.`,
    '',
    `La commande : ${CLI} <action> ${s.id} …`,
    t === 0 ? `C'est ton premier passage : commence par « ${ouvrir} ».` : `Ce n'est pas ton premier passage (étape ${t + 1}) : la conversation existe déjà.`,
    `1. « ${CLI} ecran ${s.id} » : lis ce que Mobiiz t'a répondu, ses boutons, la question à l'écran et ta liste.`,
    `2. Les QUESTIONS À L'ÉCRAN (celles du moteur) se règlent d'un toucher : « ${CLI} toucher ${s.id} <id de la question> <valeur du bouton> » (ou un nombre ; « null » = Je ne sais pas). Réponds-y une à une, comme ton personnage le ferait, jusqu'à ce qu'il n'y en ait plus, ou que tu préfères parler. La « DERNIÈRE QUESTION À L'ÉCRAN (livraison) » en est une aussi : relis l'écran après chaque toucher, et ne finis jamais sans y avoir répondu.`,
    `3. Si Mobiiz t'a posé SA question (« BOUTONS DE MOBIIZ »), réponds en parlant (le libellé d'un bouton, ou tes mots) : c'est ta phrase de l'étape 4.`,
    `   Quand il n'y a plus de question à l'écran et que l'étape est « questions », « ${CLI} calculer ${s.id} [<suggestions cochées séparées par des virgules, ou aucune>] » donne ta liste (coche les suggestions qu'un vrai couvreur cocherait).`,
    `4. Puis UNE seule de ces deux fins :`,
    `   - tu as quelque chose à dire (une réponse à Mobiiz, une correction, un ajout, un retrait, « pourquoi autant ? ») : « ${CLI} dire ${s.id} "<ta phrase>" » et tu rends {"action":"dire","message":"<ta phrase>"} ;`,
    `   - ta liste te va, plus rien à dire ni à toucher : tu rends {"action":"fini"}.`,
    t === 0 && s.ouverture ? `IMPOSÉ pour ce premier passage : ta phrase est EXACTEMENT, mot pour mot : « ${s.ouverture} »` : '',
    t === 1 && s.suite ? `IMPOSÉ pour ce passage : après avoir lu l'écran, ta phrase est EXACTEMENT : « ${s.suite} »` : '',
    s.ouverture && t === 0 ? '' : `Sois réaliste et varié : un vrai couvreur pressé, qui change parfois d'avis. Ne dis jamais que tu es un test.`,
    HEREDOC,
  ].filter(Boolean).join('\n')
}

function cerveau(s) {
  return [
    `Tu es le modèle IA qui fait tourner le « cerveau » de l'application Mobiiz, EN PRODUCTION, pour UN tour de conversation. Tu ne connais que ce que la commande te montre : ne lis aucun fichier, aucun code, n'utilise aucune autre commande.`,
    `1. « ${CERV} consigne » : ta consigne système et tes outils (comme en production).`,
    `2. « ${CERV} etat ${s.id} » : ton message pour ce tour (la conversation, ta fiche, la liste, les questions du moteur, la phrase de l'artisan).`,
    `3. Tes outils, et rien d'autre : « ${CERV} outil ${s.id} <nom> '<json>' » (6 appels au plus). Lis chaque résultat (un REFUSÉ dit pourquoi : corrige).`,
    `4. Termine par « ${CERV} repondre ${s.id} "<ta réponse à l'artisan>" » : 1 à 3 phrases courtes, au tutoiement, comme la consigne le dit.`,
    `Travaille vite, comme en production (effort bas). Rends seulement « ok ».`,
    `Pour un texte avec apostrophes : « ${CERV} repondre ${s.id} "$(cat <<'FIN'\nta réponse\nFIN\n)" ».`,
    `Pour le json d'un outil : « ${CERV} outil ${s.id} modifier_fiche "$(cat <<'FIN'\n{...}\nFIN\n)" ».`,
  ].join('\n')
}

const JUGE_SCHEMA = {
  type: 'object',
  properties: {
    propre: { type: 'boolean', description: "true seulement si aucun défaut bloquant ni gênant" },
    infra: { type: 'boolean', description: "true si la conversation est cassée par l'outil d'essai (Mobiiz n'a jamais répondu, ou erreur « serveur d'essai injoignable »), pas par Mobiiz" },
    note: { type: 'number', description: 'sur 10' },
    defauts: {
      type: 'array',
      items: {
        type: 'object',
        properties: { gravite: { type: 'string', enum: ['bloquant', 'gênant', 'mineur'] }, regle: { type: 'string' }, texte: { type: 'string' } },
        required: ['gravite', 'regle', 'texte'],
      },
    },
    resume: { type: 'string' },
  },
  required: ['propre', 'infra', 'note', 'defauts', 'resume'],
}

function juge(s) {
  return [
    `Tu es le juge, séparé : tu n'as rien fait dans cette conversation. Tu notes comme Greg, couvreur depuis 25 ans et fondateur de Mobiiz, exigeant : « si je dis la même chose à Claude, il fait mieux ».`,
    `Lis la conversation, les appels d'outils du cerveau, la liste dans l'appli et le PDF que reçoit le négoce : « ${CLI} fin ${s.id} ». Ne lis aucun autre fichier.`,
    `Le chantier voulu par l'artisan : ${s.brief}${s.ouverture ? ` (première phrase imposée : « ${s.ouverture} »${s.suite ? `, puis « ${s.suite} »` : ''})` : ''}.`,
    `Critères (chaque manquement est un défaut ; « bloquant » = la commande au négoce serait fausse ou absurde ; « gênant » = l'artisan perd du temps ou doute ; « mineur » = maladresse) :`,
    `- le PDF du négoce : rien d'autre que la commande (aucune note pour l'artisan, aucun « ? ») ; seule exception VOULUE (Greg, 5 décembre 2026) : la dimension retenue sous l'article (« Compté pour 2 cheminées de 1 m × 1 m, soit 8 m de solin »), sans « Modifier » ;`,
    `- dans l'appli, une ligne estimée porte « ⓘ phrase · Modifier » sous l'article (VOULU : c'est le remplaçant du badge « À vérifier ») ; une dimension supposée (une cheminée) se DEMANDE avec la moyenne (« J'ai pris 1 m × 1 m en moyenne, ça te va ? ») ;`,
    `- lignes justes, utiles, dans la bonne unité de vente (ardoises et tuiles en pièces, jamais des m² ; zinc en feuilles, bobine ou longueurs) ;`,
    `- aucune phrase de l'artisan devenue une ligne ;`,
    `- aucune question sur une info déjà donnée (surface, pente, format…) ;`,
    `- aucune invention non signalée (quantité, dimension, article absent de ce qu'il a dit) ; un article proposé par Mobiiz doit être marqué « À vérifier » avec son calcul ;`,
    `- chaque correction (« finalement », « pas X mais Y ») prise, sans doublon ;`,
    `- réponses de Mobiiz courtes, claires, au tutoiement, une question à la fois ;`,
    `- ce qui reste ouvert (questions encore ouvertes, lignes qui attendent) n'est pas un défaut si l'artisan a arrêté avant ; c'est un défaut si Mobiiz a bloqué ou tourné en rond.`,
    `Règles de Greg du 30 novembre 2026 (les respecter n'est PAS un défaut ; les enfreindre en est un) :`,
    `- LE COUVREUR CHOISIT, MOBIIZ CALCULE : ce que l'artisan choisit en achetant se demande en boutons (choix et taille des crochets d'ardoise, bobine et épaisseur du zinc, espacement des crochets de gouttière) ; « Je ne sais pas » prend la règle de secours, « À vérifier » ;`,
    `- la zone du NF DTU 40.11 ne se demande QUE si l'artisan répond « Je ne sais pas » à un de ces choix (sinon elle ne sert pas : ne pas la demander est voulu) ; « bord de mer » au PDF est voulu quand l'artisan a répondu Zone 3 ;`,
    `- crochets d'ardoise à agrafe : Mobiiz ajoute 1 crochet à pointe sur 5 (règle de Greg du 22 novembre), et l'explique si l'artisan le conteste : c'est voulu ;`,
    `- une case « Suggestions » cochée par l'artisan vaut sa demande (l'article qu'il a coché n'est pas une invention) ;`,
    `- une case « Suggestions » proposée et laissée DÉCOCHÉE (crochets, talons, angles de gouttière, pattes de bande…) est le choix de l'artisan (règle de Greg : le couvreur choisit son matériel) : son absence dans la liste n'est pas un oubli de Mobiiz ;`,
    `- la commune du chantier se demande en DERNIER (après les questions ET les suggestions), pour la livraison seulement, sauf si elle est déjà connue ; le PDF dit « Livraison sur chantier à [commune]. Merci d'indiquer le prix de la livraison sur une ligne séparée. » (cette phrase est voulue) ;`,
    `- joint debout : les pattes (tableau VMZINC) sont marquées « À vérifier » : c'est voulu ; les conditionnements (liteaux en ml…) sont un chantier à part, pas un défaut ici ;`,
    `- une case « Suggestions » cochée par l'artisan est SON choix, pas un article proposé par Mobiiz : pas de « À vérifier » exigé ; les pattes d'une bande zinc (faîtage, rive) suivent la règle écrite de Greg, 3 au mètre : pas « À vérifier » ;`,
    `- hors sujet, Mobiiz recentre en une phrase (« Je suis là pour ta liste de matériaux. On reprend ? ») sans créer de ligne.`,
    `Règles de Greg du 4 décembre 2026 (voulues) :`,
    `- gouttière en longueurs de 4 m : arrondi au-dessus, et une longueur de plus quand le compte tombe juste (12 m → 4 longueurs, 13 m → 4), ligne « À vérifier » ; si l'artisan conteste, Mobiiz explique ce calcul (jamais « je n'ai rien changé ») ;`,
    `- « Je ne sais pas » à « agrafe ou pointe ? » : à agrafe avec 1 crochet à pointe sur 5, « À vérifier », et la question n'est JAMAIS reposée ;`,
    `- crochets d'ardoise ajoutés d'office même si l'artisan ou le devis ne les nomme pas (sauf pose au clou), avec leurs questions (taille, agrafe ou pointe) ;`,
    `- tant qu'une question du moteur est ouverte, Mobiiz n'annonce pas de quantité ; le nombre d'ardoises ne doit pas changer d'un message à l'autre tant que rien ne change sur le chantier (sinon : défaut gênant).`,
    `propre = aucun défaut bloquant ni gênant. Sois précis : cite la ligne ou la phrase en cause.`,
    `infra = true seulement si Mobiiz n'a JAMAIS répondu à aucun message (conversation vide côté Mobiiz) ou si une erreur de l'outil d'essai apparaît : c'est l'outil qui est en cause, pas Mobiiz.`,
  ].join('\n')
}

async function conversation(s) {
  let tours = 0
  for (let t = 0; t < MAX_TOURS; t++) {
    const c = await agent(couvreur(s, t), {
      phase: 'Conversations',
      label: `${s.id} · couvreur ${t + 1}`,
      model: 'sonnet',
      effort: 'low',
      agentType: 'Explore',
      schema: { type: 'object', properties: { action: { type: 'string', enum: ['dire', 'fini'] }, message: { type: 'string' } }, required: ['action'] },
    })
    if (!c || c.action !== 'dire') break
    tours += 1
    await agent(cerveau(s), { phase: 'Conversations', label: `${s.id} · cerveau ${t + 1}`, effort: 'low', model: 'opus', agentType: 'Explore' })
  }
  const j = await agent(juge(s), { phase: 'Juge', label: `${s.id} · juge`, schema: JUGE_SCHEMA, model: 'sonnet', agentType: 'Explore' })
  log(`${s.id} : ${j ? (j.infra ? 'OUTIL EN CAUSE' : j.propre ? 'propre' : 'à reprendre') + ` (${j.note}/10)` : 'juge absent'}`)
  return { id: s.id, tours, juge: j }
}

// Greg, 30 novembre 2026 : UN seul agent à la fois. Les conversations se suivent, jamais en parallèle.
const ok = []
for (const s of args.scenarios) {
  const r = await conversation(s)
  if (r) ok.push(r)
}
log(`${ok.filter((r) => r.juge && r.juge.propre).length} propres sur ${ok.length}`)
return ok
