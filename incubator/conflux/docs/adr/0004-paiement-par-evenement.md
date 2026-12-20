# ADR 0004 — Paiement unique par événement

- Statut : accepté
- Date : 2026-12

## Contexte

Les conventions ont 1 à 3 éditions par an, un budget voté par édition, souvent une association loi 1901 qui préfère une facture ponctuelle à un abonnement.

## Décision

Stripe Checkout en mode paiement, un achat par événement, offre débloquée jusqu'à l'archivage. Free pour les très petits événements (acquisition, et démonstration avant achat).

## Conséquences

- Revenu non récurrent : la rétention se mesure au **réachat à l'édition suivante** (dupliquer un événement avec remise en V1).
- Pas de gestion d'abonnement, de relance ou de résiliation.
- Montée de gamme au MVP = achat de l'offre supérieure au prix plein ; paiement de la différence en V1.
