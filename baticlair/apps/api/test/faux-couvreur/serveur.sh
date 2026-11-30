#!/bin/bash
cd /home/user/cerveau/baticlair/apps/api
export NODE_ENV=test CATALOGUE_SYNCHRO_AUTO=on PORT=4100 DATABASE_URL=postgresql://postgres:postgres@localhost:5432/baticlair_fc
export AUTH_SECRET=fc-secret-fc-secret-fc-secret-00000000 API_PUBLIC_URL=http://localhost:3000 WEB_APP_URL=http://localhost:3000
export EMAIL_PROVIDER=capture CRON_SECRET=fc-cron-secret-0000000 EMAIL_DOMAINE=mobiiz.test REPONSES_DOMAINE=reponses.example.com
export AI_PROVIDER=fake ASSISTANT_IA=on RATE_LIMIT=off LOG_LEVEL=warn LECTURES_IA_GRATUIT_TOTAL=1000 BUDGET_IA_JOUR=1000
export CERVEAU_RELAIS=/tmp/claude-0/-home-user-lovable/b47d3cff-6ecf-5a0f-9a71-2342a1956b8c/scratchpad/fc-relais
export FAUX_COUVREUR_LECTURES=/home/user/lovable/baticlair/packages/domain/test/lectures
unset BATICLAIR_ANTHROPIC_KEY ANTHROPIC_API_KEY
npx prisma migrate deploy >/dev/null 2>&1
exec npx tsx src/main.ts
