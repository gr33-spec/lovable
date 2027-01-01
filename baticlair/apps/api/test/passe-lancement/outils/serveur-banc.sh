#!/bin/bash
# LE SERVEUR DU BANC, SANS AUCUNE DÉPENSE IA (passe avant lancement, 1er janvier 2027). Port 4100, base locale `baticlair_banc`.
#   bash serveur-banc.sh rejeu            → rejoue les réponses du cerveau gardées dans `../memoire` (aucun agent, aucun appel).
#   bash serveur-banc.sh agents <dossier> → une réponse absente est demandée dans <dossier> (un agent joue le cerveau, voir
#                                            `cerveau-suivant.sh`) puis gardée dans `../memoire`.
# Les devis, listes et photos sont lus de la même façon (`lecteur-par-fichiers.ts`) : gardés dans `../memoire`, ou joués par un agent.
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:-rejeu}"; DOSSIER="${2:-/tmp/cerveau-banc}"
cd "$ICI/../../.."
export NODE_ENV=test CATALOGUE_SYNCHRO_AUTO=on PORT="${PORT:-4100}" DATABASE_URL=postgresql://postgres:postgres@localhost:5432/${BASE_BANC:-baticlair_banc}
export AUTH_SECRET=banc-secret-banc-secret-banc-secret-0000 API_PUBLIC_URL=http://localhost:3000 WEB_APP_URL=http://localhost:3000
export EMAIL_PROVIDER=capture CRON_SECRET=banc-cron-secret-000000 EMAIL_DOMAINE=mobiiz.test REPONSES_DOMAINE=reponses.example.com
export AI_PROVIDER=fake ASSISTANT_IA=on RATE_LIMIT=off LOG_LEVEL=warn LECTURES_IA_GRATUIT_TOTAL=1000 BUDGET_IA_JOUR=1000
export FAUX_COUVREUR_LECTURES="$ICI/../../../../../packages/domain/test/lectures"
export CERVEAU_FICHIERS="$DOSSIER" LECTEUR_FICHIERS="$DOSSIER" CERVEAU_MEMOIRE="${CERVEAU_MEMOIRE:-$ICI/../memoire}" CERVEAU_MEMOIRE_SANS_CONSIGNE=1
[ "$MODE" = rejeu ] && export CERVEAU_REJEU=1
unset BATICLAIR_ANTHROPIC_KEY ANTHROPIC_API_KEY OPENAI_API_KEY
mkdir -p "$DOSSIER"
PGPASSWORD=postgres psql -U postgres -h localhost -tc "select 1 from pg_database where datname='${BASE_BANC:-baticlair_banc}'" | grep -q 1 || PGPASSWORD=postgres psql -U postgres -h localhost -qc "create database ${BASE_BANC:-baticlair_banc}"
npx prisma migrate deploy >/dev/null 2>&1
exec npx tsx src/main.ts
