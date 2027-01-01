#!/bin/bash
# LA PREUVE À LA VRAIE IA, EN UNE COMMANDE (Greg, 1er janvier 2027) : bash apps/api/scripts/preuve-vraie-ia.sh
# À lancer quand le crédit Anthropic de test est rechargé. Cinq passages du workflow « Vraie lecture » (banc de la conversation),
# chacun avec son plafond, vérifié avant chaque appel : 2,90 au plus en tout.
#   1 à 3 : les 5 dictées de l'examen, trois fois (stabilité) ; 4 : les sessions de Greg, les cas ajoutés, ceux qui étaient sous 10 ;
#   5 : le reste du banc, tant que le plafond le permet.
set -e
BRANCHE=${1:-claude/saas-achat-artisans-prompt-1lyihx}
lancer() { gh api -X POST repos/gr33-spec/lovable/actions/workflows/lecture-reelle.yml/dispatches -f ref="$BRANCHE" -f "inputs[conversation]=true" -f "inputs[chantiers]=$1" -f "inputs[budget]=$2"; echo "lancé : $1 (plafond $2)"; }
for i in 1 2 3; do lancer "E0*" 0.25; done
lancer "G*,N*,W0*,M*,T11,T23,L04,L12,A09,F06,K06,C28" 1.15
lancer "C*,F0*,K*,L*,A*,T*,V*" 1.00
