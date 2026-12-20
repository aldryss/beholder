# ADR 0003 — Crédits à l'analyse plutôt qu'abonnement au MVP

- Statut : accepté
- Date : 2026-12

## Contexte

Usage très irrégulier : quelques analyses par mois pour un collectionneur, des centaines avant un envoi pour un revendeur. Le seul coût variable est l'analyse photo.

## Décision

Packs de crédits (paiement unique), 1 crédit par analyse photo ; tout le reste gratuit. Registre de crédits (`CreditEntry`) comme source de vérité, solde en cache mis à jour dans la même transaction, débit conditionnel.

## Conséquences

- Facturation alignée sur la valeur et le coût ; pas de résiliation à gérer.
- Remboursement automatique en cas d'échec : confiance de l'utilisateur.
- V1 : abonnement « Dealer » pour les gros volumes, une fois les prix automatiques disponibles (sa vraie valeur ajoutée).
