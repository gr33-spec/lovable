#!/bin/bash
# bash rejeu-complet.sh <nom> : serveur en rejeu strict (aucune IA), les 239 cas, puis la note. Dossier : DOSSIER_BANC (défaut /tmp/banc-mobiiz).
S=${DOSSIER_BANC:-/tmp/banc-mobiiz}; N=$1; PORT=${PORT:-4400}
cd "$(dirname "${BASH_SOURCE[0]}")/../../.."
PGPASSWORD=postgres psql -U postgres -h localhost -qc "drop database if exists baticlair_banc_$N" 
if lsof -ti tcp:$PORT >/dev/null; then echo "port $PORT pris"; exit 1; fi
rm -rf $S/$N $S/$N-cerveau; mkdir -p $S $S/$N
PORT=$PORT BASE_BANC=baticlair_banc_$N bash test/passe-lancement/outils/serveur-banc.sh ${MODE:-rejeu} $S/$N-cerveau > $S/$N-serveur.log 2>&1 &
SP=$!
for i in $(seq 1 120); do curl -s -o /dev/null localhost:$PORT/v1/health && break; sleep 2; done
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/baticlair_banc_$N PARALLELE=${PARALLELE:-6} node scripts/banc-conversation.mjs $S/$N http://localhost:$PORT test/passe-lancement/scenarios/*.json > $S/$N-pilote.log 2>&1
node scripts/noter-passe.mjs $S/$N > $S/$N-notes.txt 2>&1
for p in $(lsof -ti tcp:$PORT); do kill $p; done; kill $SP 2>/dev/null
echo "manques: $(cat $S/$N-cerveau/manques.jsonl 2>/dev/null | wc -l)"; tail -15 $S/$N-notes.txt
