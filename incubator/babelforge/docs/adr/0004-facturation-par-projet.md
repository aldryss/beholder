# ADR 0004 — Abonnement Stripe rattaché au projet

- Statut : accepté
- Date : 2026-12

## Contexte

Positionnement « prix par jeu, bénévoles illimités ». Clients dans le monde entier (TVA UE/UK, sales tax US).

## Décision

- L'abonnement est porté par `Project` (customer et subscription Stripe sur le projet).
- Stripe Checkout + Billing Portal : aucune page de paiement maison.
- Stripe Tax pour le calcul des taxes, prix multi-devises USD/EUR.

## Conséquences

- Un studio à 3 jeux a 3 abonnements. Si la demande apparaît, ajouter une entité `Organization` facturée (V2) sans casser le modèle : l'offre du projet devient dérivée de celle de l'organisation.
- Stripe facture 0,5 % pour Stripe Tax en plus des frais de paiement : accepté face au coût d'une conformité fiscale multi-pays.
