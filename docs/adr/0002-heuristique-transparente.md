# ADR 0002 — Un modèle heuristique transparent avant tout apprentissage

- Statut : accepté
- Date : 2026-12

## Contexte

Aucun jeu de données « photo → note obtenue » n'est disponible au lancement. Un réseau de neurones entraîné sur peu de données produirait des notes précises en apparence et fausses en pratique — dangereux quand l'utilisateur engage de l'argent.

## Décision

`heuristic-v0` : plafonds explicites (centrage d'après les standards publiés, usure, défauts déclarés) et distribution de probabilité dont la largeur dépend de la qualité des photos. Chaque estimation affiche ses facteurs limitants et sa confiance. Chaque retour de note stocke la prédiction et la version du modèle.

## Conséquences

- Le centrage, critère le plus objectif, est traité rigoureusement ; la surface ne l'est pas (déclarative).
- La boucle de retour constitue le jeu de données (avec consentement) pour une calibration puis un modèle appris.
- Le discours produit reste honnête : « estimation », jamais « note ».
