#!/bin/bash
# LE CERVEAU JOUÉ PAR UN AGENT (banc sans crédit IA) : donne la prochaine demande du serveur de banc à traiter.
#   bash cerveau-suivant.sh <dossier CERVEAU_FICHIERS> [secondes d'attente, 240 par défaut] [conversation|lecture]
# « conversation » (par défaut) : les tours de la conversation (consigne : `consigne.txt`). « lecture » : les lectures de devis, de
# listes et de photos (`L<n>.demande.json`, qui nomme sa consigne, son schéma et ses pièces).
# Affiche le chemin de la demande (`<n>.demande.json`) et celui où écrire la réponse (`<n>.reponse.txt`), ou « RIEN » si
# aucune demande n'arrive dans le délai, ou « FIN » quand le fichier `FIN` existe. Une demande n'est donnée qu'à un seul agent.
D="$1"; ATTENTE="${2:-240}"; GENRE="${3:-conversation}"; DEBUT=$(date +%s)
while true; do
  [ -f "$D/FIN" ] && { echo FIN; exit 0; }
  for f in "$D"/*.demande.json; do
    [ -e "$f" ] || continue
    n="${f%.demande.json}"
    case "$(basename "$f")" in L*) [ "$GENRE" = lecture ] || continue ;; *) [ "$GENRE" = lecture ] && continue ;; esac
    [ -e "$n.reponse.txt" ] && continue
    if mkdir "$n.pris" 2>/dev/null; then echo "DEMANDE $f"; echo "REPONSE $n.reponse.txt"; exit 0; fi
  done
  [ $(( $(date +%s) - DEBUT )) -ge "$ATTENTE" ] && { echo RIEN; exit 0; }
  sleep 1
done
