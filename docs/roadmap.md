# Slabsense — Roadmap

## MVP (ce dépôt)

- Worker de vision : détection, redressement, centrage en mm, usure des coins et bords, contrôle qualité photo
- Modèle `heuristic-v0` par société (PSA, BGS, CGC, SGC), défauts déclarés
- Espérance de gain, probabilité de perte, choix du niveau de service, envois groupés
- Boucle de retour (notes obtenues) et précision affichée
- Crédits, packs Stripe, remboursements automatiques

## V1 (≈ 8 semaines)

| Priorité | Élément |
|---|---|
| P0 | Corpus de 300 photos réelles annotées (mesures au pied à coulisse) pour valider/ajuster le worker |
| P0 | Tarifs des sociétés vérifiés et administrables, alerte de fraîcheur |
| P0 | Stockage S3, limitation de débit, réinitialisation de mot de passe |
| P1 | Prix automatiques (fournisseur de ventes conclues : PriceCharting, 130point, Cardmarket selon licences) |
| P1 | Abonnement « Dealer » : analyses illimitées + prix automatiques |
| P1 | Demi-notes (BGS/CGC 9.5) et sous-notes BGS |
| P1 | Guide de prise de vue dans le navigateur (cadre, détection de flou en direct) |
| P2 | Calibration du modèle par société sur les retours consentis |

## V2

- Modèle appris (surface, coins) entraîné sur les retours consentis
- Application mobile avec capture guidée
- Import en masse (photos de planches de 9 cartes)
- Suivi des soumissions via les numéros de commande des sociétés

## Critères MVP → V1

- 50 utilisateurs actifs, dont 10 revendeurs
- 200 retours de notes saisis
- Erreur de centrage < 2 points sur le corpus réel
