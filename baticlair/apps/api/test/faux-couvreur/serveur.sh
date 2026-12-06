#!/bin/bash
# Serveur d'essai du faux couvreur (port 4100, base baticlair_fc, IA réelle de Mobiiz coupée).
# Relais du cerveau : CERVEAU_RELAIS (par défaut /tmp/fc-relais). Chemins tirés de l'emplacement de ce fichier.
ICI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ICI/../.."
export NODE_ENV=test CATALOGUE_SYNCHRO_AUTO=on PORT=4100 DATABASE_URL=postgresql://postgres:postgres@localhost:5432/baticlair_fc
export AUTH_SECRET=fc-secret-fc-secret-fc-secret-00000000 API_PUBLIC_URL=http://localhost:3000 WEB_APP_URL=http://localhost:3000
export EMAIL_PROVIDER=capture CRON_SECRET=fc-cron-secret-0000000 EMAIL_DOMAINE=mobiiz.test REPONSES_DOMAINE=reponses.example.com
export AI_PROVIDER=fake ASSISTANT_IA=on RATE_LIMIT=off LOG_LEVEL=warn LECTURES_IA_GRATUIT_TOTAL=1000 BUDGET_IA_JOUR=1000
export CERVEAU_RELAIS="${CERVEAU_RELAIS:-/tmp/fc-relais}"
export FAUX_COUVREUR_LECTURES="$ICI/../../../../packages/domain/test/lectures"
unset BATICLAIR_ANTHROPIC_KEY ANTHROPIC_API_KEY
npx prisma migrate deploy >/dev/null 2>&1
exec npx tsx src/main.ts
