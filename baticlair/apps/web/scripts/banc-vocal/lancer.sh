#!/usr/bin/env bash
# LE BANC VOCAL COMPLET, EN UNE COMMANDE. IL DÉPENSE DU CRÉDIT (Anthropic et OpenAI, voir l'estimation affichée) : seulement avec l'accord de Greg.
#   baticlair/apps/web/scripts/banc-vocal/lancer.sh [branche]
# Quatre parties en même temps, environ vingt minutes ; chaque partie s'arrête d'elle-même à son plafond. Résultats : artefacts « banc-vocal-N ».
set -euo pipefail
cd "$(dirname "$0")/../.."
node scripts/conversation-reelle.mjs cout
branche="${1:-claude/saas-achat-artisans-prompt-1lyihx}"
gh api -X POST repos/gr33-spec/lovable/actions/workflows/lecture-reelle.yml/dispatches -f ref="$branche" -f 'inputs[banc_vocal]=true' -f 'inputs[budget]=1.2'
echo "Banc lancé sur $branche."
